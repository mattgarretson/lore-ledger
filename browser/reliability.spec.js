import { test, expect, noLive, mira, quay, openLive, startEditing } from './fixtures.js';

for (const [url, title, count, sample] of /** @type {const} */ ([
  ['/browse/Group/Watch', 'Watch', 11, 'Mira Fen'],
  ['/tag/draft', '#draft', 1, 'Salt Choir'],
  ['/tag/plot/bell', '#plot/bell', 1, 'Salt Choir'],
  ['/folder/Characters/Watch', 'Watch', 11, 'Mira Fen'],
])) {
  test(url + ' shows only matching notes and survives Back', async ({ page }) => {
    await page.goto(url);
    const rows = page.locator('main .row strong');
    await expect(page.locator('main h1')).toHaveText(title);
    await expect(rows).toHaveCount(count);
    await rows.filter({ hasText: sample }).click();
    await expect(page.locator('main h1')).toHaveText(sample);
    await page.goBack();
    await expect(page.locator('main h1')).toHaveText(title);
    await expect(rows).toHaveCount(count);
  });
}

test.describe('file identities in lookup results', () => {
  test.use({ files: {
    'Maps/North/Fog.md': '---\nType: Place\nRoute/Name: tide/ebb\n---\n# Fog\n\nNorth bank.',
    'Maps/South/Fog.md': '---\nType: Place\nRoute/Name: tide/ebb\n---\n# Fog\n\nSouth bank.',
    'Maps/Crew.base': 'views: []\n',
    'Maps/Crew.base.md': '# Crew\n\nAn ordinary note.',
  } });
  test('encoded filters preserve both slashes and duplicate names resolve to the intended note', async ({ page }) => {
    await page.goto('/browse/Route%2FName/tide%2Febb');
    await expect(page.locator('.lookup .eyebrow')).toHaveText('Route/Name');
    await expect(page.locator('main h1')).toHaveText('tide/ebb');
    await expect(page.locator('.lookup .meta')).toHaveText('2 notes');
    const rows = page.locator('.index-rows .row');
    await expect(rows.locator('strong')).toHaveText(['Fog', 'Fog']);
    const south = rows.filter({ hasText: 'Maps/South/Fog.md' });
    await expect(south).toContainText('South bank.');
    await south.click();
    await expect(page).toHaveURL(/\/n\/Maps\/South\/Fog$/);
    await page.goto('/folder/Maps');
    await expect(page.locator('.lookup .meta')).toHaveText('3 notes · 1 table');
    await expect(rows.getByText('Maps/Crew.base', { exact: true })).toHaveCount(1);
    await expect(rows.getByText('Maps/Crew.base.md', { exact: true })).toHaveCount(1);
    await page.goto('/browse/Route/Name/tide/ebb');
    await expect(page.locator('main')).toContainText('doesn’t exist');
  });
});

test('an invalid day in a note leaves the day view usable', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text.replace('Day 60:', 'Day 9007199254740993:'));
  await page.goto('/day/12');
  await expect(page.locator('.day-cards')).toBeVisible();
});

test('a partial index can be retried at the same version', async ({ page }) => {
  await noLive(page);
  await page.route('**/api/index', async route => {
    const response = await route.fetch();
    const json = await response.json();
    delete json.tags;
    await route.fulfill({ response, json });
  });
  await page.goto('/');
  await expect(page.locator('#read-error')).toBeVisible();
  await page.unroute('**/api/index');
  await page.locator('[data-retry]').click();
  await expect(page.locator('.home-head h1')).toBeVisible();
});

test('an aliased missing ability links to the same destination in both modes', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text + '\n- [[Abilities/Unknown Gift|Unwritten]]. More.\n');
  await page.goto('/n/' + mira);
  for (const editing of [false, true]) {
    if (editing) await startEditing(page);
    const link = page.locator('[data-abilities] a.wanted');
    await expect(link).toHaveText('Unwritten');
    await expect(link).toHaveAttribute('href', '/n/Abilities/Unknown%20Gift');
  }
});

test('repeated headings in character panels have one outline target per heading in either mode', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text.replace('## Advancement', '## Origins\n\nStarted here.\n\n## Advancement')
    + '\n### Origins\n\nLater.\n');
  await page.goto('/n/' + mira);
  const check = async () => {
    const links = page.locator('.outline a');
    // Two Origins headings and Advancement, plus Latest standing, Relationships and both kinds of reference.
    await expect(links).toHaveCount(8);
    const ids = await links.evaluateAll(items => items.map(a => new URL(a.getAttribute('href') ?? '', location.href).hash));
    expect(ids).toContain('#origins-2');
    for (const id of ids) await expect(page.locator(id)).toHaveCount(1);
  };
  await check();
  await startEditing(page);
  await check();
});

test('outline links stay on the host when an embed or shell ID matches', async ({ page, wiki }) => {
  await wiki.outside(quay, () => '## First\n\n![[Salt Choir]]\n\n## Leads\nOwn content.\n\n## Main\nMore.');
  await page.goto('/n/' + quay);
  await expect(page.locator('.outline a')).toHaveCount(3);
  for (const name of ['Leads', 'Main']) {
    const link = page.locator('.outline').getByText(name, { exact: true });
    const href = await link.getAttribute('href');
    if (!href) throw Error('Missing outline destination');
    await expect(page.locator(href)).toHaveCount(1);
    await expect(page.locator('.prose > h2' + href)).toHaveText(name);
  }
});

test('an empty Abilities heading has a target before and after Edit', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text.split('## Advancement')[0] + '## Friends\nThe watch.\n\n## Abilities\n');
  await page.goto('/n/' + mira);
  await expect(page.locator('.outline a[href="#abilities"]')).toHaveCount(1);
  await expect(page.locator('#abilities')).toHaveCount(1);
  await startEditing(page);
  await expect(page.locator('#abilities')).toHaveCount(1);
});

test('phone drawer skips hidden links, restores focus, and releases the page when resized', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  const menu = page.locator('#menu-btn');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sidebar a').first()).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#sidebar .source-notes > summary')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sidebar a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  await page.locator('#scrim').click({ position: { x: 370, y: 200 } });
  await expect(menu).toBeFocused();
  await menu.click();
  await page.setViewportSize({ width: 1200, height: 844 });
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
});

for (const key of ['wiki-folders', 'wiki-recent']) {
  test('invalid ' + key + ' preferences do not prevent loading', async ({ page }) => {
    await page.addInitScript(k => localStorage.setItem(k, location.search.slice(1) === 'mixed' ? '[1,null]' : '{}'), key);
    for (const suffix of ['', '?mixed']) {
      await page.goto('/n/' + mira + suffix);
      await expect(page.locator('main h1')).toHaveText('Mira Fen');
    }
  });
}

test('a malformed day keeps the previous cards until a valid retry', async ({ page }) => {
  await page.goto('/day/180');
  const field = page.getByRole('spinbutton');
  await expect(page.locator('.day-cards')).toBeVisible();
  await page.route('**/api/day?day=90', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.people[0].steps = null;
    await route.fulfill({ response, json });
  }, { times: 1 });
  await field.fill('90');
  await expect(page.getByRole('alert')).toContainText('Day 180');
  await expect(page.locator('.day-cards')).toBeVisible();
  await page.getByRole('button', { name: 'Try this day again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(field).toHaveValue('90');
});

test('a live read warning appears and clears without losing the active draft', async ({ page, wiki }) => {
  await openLive(page, '/edit/' + quay);
  const editor = page.getByRole('textbox', { name: 'Text of Bell Quay' });
  await editor.fill('Keep this draft.');
  const { vault } = wiki;
  const walk = vault.walk;
  vault.walk = async () => ({ files: [], folders: [], errors: [{ path: '.', message: 'EBUSY' }] });
  await vault.refresh();
  await expect(page.locator('#read-warnings')).toContainText('out of date');
  vault.walk = walk;
  await vault.refresh();
  await expect(page.locator('#read-warnings')).toBeHidden();
  await expect(editor).toHaveValue('Keep this draft.');
});
