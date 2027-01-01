import { test, expect, link, button, heading, mira, quay, openLive, startEditing, side, rail, showPairs } from './fixtures.js';
import { problems } from '../dev/world.js';

test('the rail groups available routes and keeps focus and the folder tree across updates', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  const nav = rail(page);
  // Everything above the source notes, which are the one group that folds.
  await expect(nav.locator('.gu-sidebar__group:not(:has(.gu-sidebar__title button))').locator('.gu-sidebar__title, .gu-row__text')).toHaveText([
    'Overview', 'World', 'Cast', 'Colors', 'Abilities', 'On a day', 'Work', 'Open items', 'Notes to write', 'Recent changes',
  ]);
  const selected = nav.locator('[aria-current="page"]');
  await expect(selected).toHaveText('Mira Fen');
  await expect(selected).toBeInViewport();
  const watch = button(nav, /^Watch/);
  await expect(watch).toHaveAttribute('aria-expanded', 'true');
  const linkToMira = link(nav, 'Mira Fen');
  // Folders glide open, and the list follows once they have.
  await page.waitForTimeout(600);
  await linkToMira.focus();
  const top = (await linkToMira.boundingBox())?.y;
  await wiki.outside(mira, text => text + '\n- [ ] Listen for the bell\n');
  await expect(side(page, 'Open items')).toContainText('2');
  await expect(linkToMira).toBeFocused();
  expect((await linkToMira.boundingBox())?.y).toBe(top);
  await nav.locator('.gu-app__brand').click();
  await expect(page).toHaveURL(wiki.url + '/');
  await page.reload();
  await expect(watch).toHaveAttribute('aria-expanded', 'true');
  await expect(selected.locator('.gu-row__text')).toHaveText('Overview');
});

test.describe('small vault navigation', () => {
  test.use({ files: { 'Notes/First.md': '# A different title\n' }, colorWords: {} });
  test('a file keeps its name in the tree and empty groups stay out of the rail', async ({ page }) => {
    await page.goto('/n/Notes/First');
    const nav = rail(page);
    await expect(nav.locator('[aria-current]')).toHaveText('First');
    await expect(side(page, 'Open items')).toContainText('0');
    await expect(side(page, 'Notes to write')).toHaveCount(0);
    await expect(nav.getByText('World', { exact: true })).toHaveCount(0);
  });
});

test.describe('navigation with problems', () => {
  test.use({ files: problems() });
  test('an invalid ability shows its written lead and warnings without guessing a combination', async ({ page }) => {
    await page.goto('/n/Faults/Bad gift');
    await expect(page.getByRole('alert')).toContainText('Led by is Blue');
    await expect(page.locator('.ability-requirements dd')).toHaveText(['Red', 'seasoning', 'Blue']);
    await expect(page.locator('.ability-requirements')).not.toContainText('Blue leading');
    await expect(page.locator('.prose')).toContainText('This note is empty.');
  });

  test('open tasks and issues have distinct labels', async ({ page }) => {
    await page.goto('/');
    const open = rail(page).locator('a[href="/open"]');
    await expect(open.getByRole('img')).toHaveAccessibleName(/^\d+ issues? to fix$/);
    await expect(open).toHaveText(/^Open items\s*\d+$/);
    // The same count, where a phone can see it without opening the menu.
    const issues = page.locator('.home-fix');
    await expect(issues).toContainText((await open.getByRole('img').getAttribute('aria-label')) ?? 'no count');
    await issues.getByRole('link').click();
    await expect(page.locator('#needs-fixing')).toBeInViewport();
  });
});

test('Overview starts with edits, then the latest days of the story, tables and colors', async ({ page }) => {
  await page.goto('/');
  const home = page.getByRole('main');
  await expect(heading(home, 'Recently edited')).toHaveCount(1);
  await expect(home.locator('.home-lead h2')).toHaveText('Recently edited');
  await expect(home.locator('.gu-pagehead .facts span').first()).toHaveText('33 notes');
  await expect(home.getByRole('listitem').filter({ has: page.locator('a[data-note="Crew.base"]') })).toContainText('Crew.base');
  await expect(home.locator('.home-fix')).toHaveCount(0);
  const events = home.locator('.home-story li');
  await expect(events).toHaveCount(5);
  await expect(events.first()).toHaveText(/Idra Sole\s*Day 180\s*Learned Second Sunrise/);
  await expect(events.nth(1)).toHaveText(/Teo Mallow\s*Day 174\s*Drank Green\./);
  await link(events.nth(1), 'Teo Mallow').click();
  await expect(page.locator('[data-advancement] .gu-timeline__event').filter({ hasText: 'Drank Green.' })).toBeFocused();
  await page.goBack();
  await link(events.first(), 'Day 180').click();
  await expect(heading(page, 'Day 180')).toBeVisible();
  await page.goBack();
  await expect(home.locator('.home-colors article a')).toHaveCount(6);
  await link(home, 'Pairs and triples').click();
  await expect(heading(home, 'Colors')).toBeVisible();
});

test('an address that names a note on Open items opens that note’s tasks', async ({ page }) => {
  await page.goto('/open#Log%2FWatch%20ledger');
  await expect(page.locator('[data-fold="tasks:Log/Watch ledger"] details')).toHaveJSProperty('open', true);
});

test('every page starts at the same left edge, however wide the window', async ({ page }) => {
  // Fourteen pages in one test. A slow computer needs longer than the usual 30 seconds.
  test.slow();
  // The page slides to its new edge when the window changes size, unless it's asked to keep still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const widths = [1100, 1440, 1920];
  /** Each page's edge at each width. @type {Record<string, number[]>} */
  const edges = {};
  for (const route of ['/', '/cast', '/colors', '/colors/red', '/combo/red%2Bblue', '/day', '/open', '/pick', '/review', '/wanted', '/changes', '/tag/draft', '/n/' + mira, '/n/' + quay]) {
    await page.goto(route);
    await expect(page.locator('main h1').first()).toBeVisible();
    edges[route] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      edges[route].push(await page.locator('#main > *').first().evaluate(el => Math.round(el.getBoundingClientRect().left)));
    }
  }
  expect(new Set(Object.values(edges).map(String)).size, JSON.stringify(edges)).toBe(1);
});

test('a long vault name shows in full beside the colors', async ({ page, wiki }) => {
  wiki.vault.name = 'Harbor Superstition';
  await page.goto('/');
  const name = rail(page).locator('.gu-app__brand em');
  await expect(name).toHaveText('Harbor Superstition');
  await expect(page).toHaveTitle('Harbor Superstition · Lore Ledger');
  expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
});

test('Overview and search use the same five available recent notes without loading any note bodies', async ({ page }) => {
  const ids = ['Gone', quay, mira, quay, 'Salt Choir', 'Crew.base', 'Abilities/Wicklight', 'Coast/West/Brine Orchard'];
  await page.addInitScript(list => localStorage.setItem('wiki-recent', JSON.stringify(list)), ids);
  /** @type {string[]} */
  const reads = [];
  page.on('request', r => { if (r.url().includes('/api/note?')) reads.push(r.url()); });
  await page.goto('/');
  const lead = page.locator('.home-lead');
  const titles = ['Bell Quay', 'Mira Fen', 'Salt Choir', 'Crew', 'Wicklight'];
  await expect(lead.locator('.gu-item__title')).toHaveText(titles);
  await expect(lead.locator('.gu-item__about').first()).toContainText('last dry stop');
  await expect(lead.locator('.gu-badge').first()).toHaveText('Location');
  await page.keyboard.press('/');
  await expect(page.getByRole('group', { name: 'Recently viewed' }).locator('.gu-row__text')).toHaveText(titles);
  expect(reads).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('wiki-recent'))).toBe(JSON.stringify(ids));
  await page.keyboard.press('Escape');
  await lead.getByText('Mira Fen', { exact: true }).click();
  await expect(heading(page, 'Mira Fen')).toBeVisible();
  await page.goBack();
  await expect(lead.locator('.gu-item__title')).toHaveText(['Mira Fen', 'Bell Quay', ...titles.slice(2)]);
});

test.describe('links in Overview tables', () => {
  test.use({ colorWords: {}, files: {
    'Cast/Marta.md': '---\nType: Character\nHome: "[[Harbor|the harbor]]"\nGroups: [Watch, Pier]\n---\nHere.\n',
    'Cast/Orren.md': '---\nType: Character\nHome: "[[Port]]"\nGroups: [Watch]\n---\nThere.\n',
    'Harbor.md': 'Salt.\n',
  } });
  test('a property that links to a note is a link, written or not', async ({ page }) => {
    await page.goto('/');
    const table = page.getByRole('region', { name: 'Characters' });
    await expect(table.locator('tbody tr').first().locator('td')).toHaveText(['the harbor', 'Watch, Pier']);
    await expect(link(table, 'Port')).toHaveClass('wl wanted');
    await link(table, 'the harbor').click();
    await expect(heading(page, 'Harbor')).toBeVisible();
  });
});

test.describe('phone Overview', () => {
  test.use({ reader: true, hasTouch: true, viewport: { width: 320, height: 720 } });
  test('the story comes before the inventory, history stays private and wide tables pan locally', async ({ page }) => {
    await page.goto('/n/' + mira);
    await expect(heading(page, 'Mira Fen')).toBeVisible();
    await page.goto('/');
    await expect(heading(page, 'Recently viewed')).toBeVisible();
    await expect(page.locator('a[href="/changes"]')).toHaveCount(0);
    const order = await page.locator('.home-lead h2, .home-side h2, .gu-panes h2').evaluateAll(headings => headings
      .sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map(h => h.textContent));
    expect(order.slice(0, 3)).toEqual(['Recently viewed', 'Latest in the story', 'Recently edited']);
    expect(order.at(-1)).toBe('Tags');
    await page.locator('.home-lead a').last().focus();
    await page.keyboard.press('Tab');
    const day = page.locator('.home-story a').first();
    await expect(day).toBeFocused();
    const table = page.getByRole('region', { name: 'Characters', exact: true }).last();
    await expect(table).toHaveAttribute('tabindex', '0');
    await expect(table.getByRole('columnheader')).toHaveCount(4);
    await table.focus();
    await table.press('ArrowRight');
    await expect.poll(() => table.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await expect(table.getByRole('rowheader').first()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await day.focus();
    // Wide enough for the sidebar, but still one column: the story stays near the top.
    await page.setViewportSize({ width: 1280, height: 960 });
    await expect(page.locator('.home-lead + .home-story a').first()).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 960 });
    await expect(table).not.toHaveAttribute('tabindex', '0');
    await expect(page.locator('.home-side .home-story a').first()).toBeFocused();
    await expect(heading(page, 'Recently viewed')).toHaveCount(1);
  });
});

test.describe('empty index', () => {
  test.use({ files: {}, colorWords: {} });
  test('stale visits fall back to the empty inventory and an empty lookup offers a way back', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('wiki-recent', '["Gone"]'));
    await page.goto('/folder/Absent');
    await expect(page.locator('.lookup .facts')).toHaveText('0 notes');
    await link(page, 'Back to the overview').click();
    await expect(page.locator('.home-lead')).toContainText('no notes');
    await expect(heading(page, 'Recently viewed')).toHaveCount(0);
    await expect(page.locator('.home-colors')).toHaveCount(0);
    await expect(page.locator('.home-story, .home-fix')).toHaveCount(0);
  });
});

test.describe('duplicate titles', () => {
  test.use({ files: {
    'East/First.md': '# Lighthouse\n\n## The lamp\n\nThe lamp burns blue.',
    'East/Second.md': '# Lighthouse\n\n## The lamp\n\nThe lamp burns red.',
  } });
  test('keyboard selection wraps across search groups and opens the exact file and heading', async ({ page }) => {
    await page.goto('/n/East/First');
    // Search needs the notes, and only lists this one as viewed once it's showing.
    await expect(heading(page, 'Lighthouse')).toBeVisible();
    await button(page, 'Search').click();
    const search = page.getByRole('combobox');
    await expect(page.getByRole('group', { name: 'Recently viewed' })).toContainText('East/First');
    await expect(page.getByRole('group', { name: 'Recently edited' })).toContainText('East/Second');
    await search.fill('The lamp');
    const options = page.getByRole('option');
    await expect(options).toHaveCount(2);
    await expect(options.first().locator('.gu-row__text mark')).toHaveText(['The', 'lamp']);
    await search.press('ArrowUp');
    await expect(options.last()).toHaveAttribute('aria-selected', 'true');
    await search.press('ArrowDown');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    if ((await options.first().innerText()).includes('East/First')) await search.press('ArrowDown');
    const selected = page.getByRole('option', { selected: true });
    await expect(selected).toContainText('East/Second');
    await expect(search).toHaveAttribute('aria-activedescendant', String(await selected.getAttribute('id')));
    await search.press('Enter');
    await expect(page).toHaveURL(/East\/Second#the-lamp$/);
    await expect(heading(page, 'The lamp')).toBeInViewport();
    await page.keyboard.press('/');
    await expect(page.getByRole('option').first()).toContainText('East/Second');
    await page.mouse.click(4, 4);
    await expect(search).toBeHidden();
  });
});

test.describe('narrow touch search', () => {
  test.use({ reader: true, hasTouch: true, viewport: { width: 320, height: 720 } });
  test('a reader can dismiss search, tap a marked result and follow the first tap without a preview', async ({ page }) => {
    await page.goto('/n/Salt%20Choir');
    await expect(heading(page, 'Salt Choir')).toBeVisible();
    await button(page, 'Search').tap();
    const search = page.getByRole('combobox');
    await search.fill('x'.repeat(100));
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('status')).toContainText('Nothing in the vault');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await button(dialog, 'Close').tap();
    await expect(button(page, 'Search')).toBeFocused();
    await link(page.getByRole('main'), 'the old pier').tap();
    await expect(page).toHaveURL(/Bell%20Quay#low-tide$/);
    await expect(page.locator('#preview')).toBeHidden();
    await button(page, 'Search').tap();
    await search.fill('green glass');
    const match = page.getByRole('option', { name: /^Bell Quay/ });
    await expect(match).toContainText('The tower');
    await expect(match.locator('mark')).toHaveText(['green', 'glass']);
    await match.locator('mark').first().tap();
    await expect(page).toHaveURL(/Bell%20Quay#the-tower$/);
    await expect(heading(page, 'The tower')).toBeInViewport();
    await expect(link(page, 'Edit source')).toHaveCount(0);
  });
});

test('previews follow keyboard focus and stay out of character editing and pointer drags', async ({ page }) => {
  await page.clock.install();
  await page.goto('/colors');
  await showPairs(page, 'Grid');
  const kiln = page.locator('.matrix [data-combo="red+orange"]').first();
  // The mouse was used last, so the keyboard has to be what brings the focus here.
  await page.keyboard.press('Tab');
  await kiln.focus();
  const card = page.locator('#preview');
  await expect(card).toContainText('Kiln');
  await expect(card).toBeVisible();
  await kiln.press('Escape');
  await expect(card).toBeHidden();
  await expect(kiln).toBeFocused();
  await page.mouse.move(2, 2);
  await page.mouse.down();
  await kiln.hover();
  await page.clock.fastForward(500);
  await expect(card).toBeHidden();
  await page.mouse.up();
  await page.goto('/n/' + mira);
  await startEditing(page);
  const quay = page.locator('main a[data-note$="Bell Quay"]').first();
  await quay.hover();
  await page.clock.fastForward(500);
  await expect(card).toBeHidden();
  await button(page, 'Done editing').click();
  await quay.hover();
  await expect(card).toBeVisible();
  await expect(card).toContainText('Bell Quay');
});

test('browse, follow an aliased heading link, go back and forward, search and close the palette', async ({ page, wiki }) => {
  await page.goto('/');
  await expect(heading(page, wiki.vault.name)).toBeVisible();
  const nav = rail(page);
  await button(nav, 'Source notes').click();
  await button(nav, /^Coast/).click();
  await button(nav, /^East/).click();
  await link(nav, 'Bell Quay').click();
  await expect(heading(page, 'Bell Quay')).toBeVisible();
  await expect(page.getByText('Demo', { exact: true })).toBeVisible();
  await expect(link(page, 'Open in Obsidian')).toHaveCount(0);
  await expect(page.locator('img[src$="tide-mark.svg"]')).toHaveJSProperty('complete', true);
  await link(nav, 'Salt Choir').click();
  await link(page.getByRole('main'), 'the old pier').click();
  await expect(page).toHaveURL(/Bell%20Quay#low-tide$/);
  await expect(heading(page, 'Low tide')).toBeInViewport();
  await page.goBack();
  await expect(heading(page, 'Salt Choir')).toBeVisible();
  await page.goForward();
  await expect(heading(page, 'Bell Quay')).toBeVisible();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search the vault' });
  await search.fill('Brine Orchard');
  await page.getByRole('option', { name: /^Brine Orchard/ }).first().click();
  await expect(heading(page, 'Brine Orchard')).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await link(nav, 'Colors').click();
  await expect(heading(page, 'Colors')).toBeVisible();
});

test('ability requirements precede the effect and each dated version stays with its user', async ({ page }) => {
  await page.goto('/n/Abilities/Humming Coal');
  const needs = page.locator('.ability-requirements');
  await expect(needs).toContainText('Red leading, seasoned with Blue');
  await expect(link(needs, 'Red')).toHaveAttribute('href', '/colors/red');
  await expect(page.locator('.prose')).toContainText('Heat rises and falls');
  await expect(page.locator('article > .ability-requirements ~ .prose ~ .part').first()).toContainText('Who uses it');
  await page.goto('/n/Abilities/Wicklight');
  const uses = page.locator('.ability-uses > li');
  await expect(uses).toHaveCount(2);
  await expect(uses.filter({ hasText: 'Mira Fen' })).toContainText(/pinprick.*Day 30.*2032/s);
  await expect(uses.filter({ hasText: 'Jory Fennel' })).toContainText(/All ten fingers.*Day 24/s);
});

test('base tables keep filters and warnings while panning with the name pinned', async ({ page, wiki }) => {
  await wiki.outside('Crew.base', text => text.replace('    name: Watch bill', '    name: Watch bill\n    filters: file.hasCustomThing()'));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/n/Crew.base');
  await expect(page.getByRole('alert')).toContainText('file.hasCustomThing');
  const grid = page.getByRole('region', { name: 'Crew, table 1' });
  await expect(grid.getByRole('row')).toHaveCount(12);
  await expect(grid.getByRole('columnheader')).toHaveText(['Name', 'Group', 'Colors', 'Trade']);
  await expect(grid).toHaveAttribute('tabindex', '0');
  await expect(page.locator('.scroll-hint')).toBeVisible();
  const name = link(grid, 'Ada Rill');
  const x = await name.evaluate(el => el.getBoundingClientRect().x);
  await grid.focus();
  await grid.press('ArrowRight');
  await expect.poll(() => grid.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await grid.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  expect(await name.evaluate(el => el.getBoundingClientRect().x)).toBeCloseTo(x);
  await expect(grid.getByRole('cell', { name: 'Orchard keeper' })).toBeInViewport();
  await expect(page.locator('.bullet-tools')).toHaveCount(0);
  await expect(link(page, 'Edit source')).toHaveAttribute('href', '/edit/Crew.base');
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(page.locator('.scroll-hint')).toBeHidden();
});

test('linked passages, mentions and unwritten targets preserve their exact source sections', async ({ page, wiki }) => {
  await wiki.outside('Salt Choir', text => text + '\n## Sightings\n\nBell Quay is silent.\n');
  await page.goto('/n/' + quay);
  const refs = page.locator('#linked-from');
  const mentions = page.locator('#mentioned-in');
  await expect(link(refs, 'Salt Choir')).toHaveCount(1);
  await expect(link(mentions, 'Salt Choir')).toBeVisible();
  await mentions.locator('.gu-linkrows li').filter({ hasText: 'silent' }).getByRole('link').click();
  await expect(page).toHaveURL(/Salt%20Choir#sightings$/);
  await expect(heading(page, 'Sightings')).toBeInViewport();
  await page.goto('/n/The Seventh Buoy');
  await expect(page.locator('.missing-note')).toContainText('hasn’t been written');
  await expect(link(page, 'Create it in Obsidian')).toHaveCount(0);
  await page.locator('.missing-note .gu-linkrows a').first().click();
  await expect(page).toHaveURL(/Salt%20Choir#crossing-order$/);
  await expect(heading(page, 'Crossing order')).toBeInViewport();
});

test('Cast ages and timeline include ability-only stops with no extra step', async ({ page }) => {
  await page.goto('/cast');
  /** @param {string} name */
  const row = name => page.getByRole('row').filter({ has: link(page, name) });
  await expect(row('Mira Fen')).toContainText('29 at beginning');
  await expect(row('Nilo Quill').getByRole('cell', { name: '33', exact: true })).toBeVisible();
  await side(page, 'On a day').click();
  await expect(heading(page, 'Day 180')).toBeVisible();
  const card = page.locator('.day-card').filter({ has: heading(page, 'Idra Sole') });
  await expect(link(card, 'Second Sunrise')).toBeVisible();
  await expect(card).toContainText(/top/i);
  await page.getByRole('button', { name: /Earlier event/ }).click();
  await expect(heading(page, 'Day 174')).toBeVisible();
  await expect(card).toContainText(/top/i);
  await expect(link(card, 'Second Sunrise')).toHaveCount(0);
  await page.getByRole('button', { name: /Later event/ }).click();
  await expect(link(card, 'Second Sunrise')).toBeVisible();
  await page.goto('/day/0');
  await expect(heading(page, 'Day 0')).toBeVisible();
  await expect(link(card, 'Undertone')).toBeVisible();
  await expect(page.getByRole('button', { name: /Earlier event/ })).toBeDisabled();
});

test.describe('empty timeline', () => {
  test.use({ files: { 'Pilot.md': '---\nType: Character\n---\n# Pilot\n' } });
  test('Day 0 with no events', async ({ page }) => {
    await page.goto('/day');
    await expect(page.getByText(/No dated milestones/)).toBeVisible();
    await expect(heading(page, 'Day 0')).toBeVisible();
    await expect(page.getByRole('button', { name: /Later event/ })).toBeDisabled();
  });
});

test.describe('a reader on a nonlocal hostname', () => {
  test.use({ reader: true });
  test('a phone reader reaches the prose before expanding properties, tags and outgoing links', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/n/Salt Choir');
    await expect(page.locator('.prose > p').first()).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.rail .props')).toBeHidden();
    await expect(link(page, 'Edit source')).toHaveCount(0);
    await expect(page.locator('.prose .embed-source').first()).toContainText('Bell Quay › The tower');
    await expect(page.locator('.prose .embed .bullet-tools')).toHaveCount(0);
    await expect(page.locator('.prose .footnotes')).toContainText('Orrin');
    await page.getByText('Details and outline', { exact: true }).click();
    await expect(page.locator('.props')).toContainText('The drowned coast');
    await expect(link(page.locator('.rail'), 'Bell Quay')).toBeVisible();
    await link(page.locator('.rail'), '#plot/bell').click();
    await expect(page).toHaveURL(/\/tag\/plot\/bell$/);
    await expect(page.locator('.index-rows .gu-item__title')).toHaveText('Salt Choir');
  });

  test('inspect characters and day view but cannot edit or fetch source', async ({ page, wiki }) => {
    await page.goto('/n/' + mira);
    await expect(heading(page, 'Mira Fen')).toBeVisible();
    await expect(page.getByText('Read only', { exact: true })).toBeVisible();
    await expect(side(page, 'Recent changes')).toHaveCount(0);
    await expect(link(page, 'Edit source')).toHaveCount(0);
    await expect(page.locator('[data-edit-mode]')).toHaveCount(0);
    await expect(button(page, 'Add a milestone')).toHaveCount(0);
    await expect(page.locator('[data-set-color], .bullet-tools, [data-undo-change]')).toHaveCount(0);
    await link(page, 'On a day').click();
    await expect(heading(page, 'Day 180')).toBeVisible();
    const codes = await page.evaluate(async () => [
      (await fetch('/api/source?id=Salt%20Choir')).status,
      (await fetch('/api/colors', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' })).status,
    ]);
    expect(codes).toEqual([403, 403]);
    expect(await wiki.history()).toEqual([]);
  });
});
