import { test, expect, gate, button, link, heading, mira, quay, openLive, put, startEditing, treeNote, warning, crumbs, outlineLink, showPairs, rail, side } from './fixtures.js';

/** @param {HTMLElement | SVGElement} a */
function follow(a) {
  if (!(a instanceof HTMLAnchorElement)) throw Error('Expected a link');
  a.click();
}

/** @param {HTMLElement | SVGElement} el */
function selection(el) {
  if (!(el instanceof HTMLInputElement)) throw Error('Expected an input');
  return [el.selectionStart, el.selectionEnd, el.selectionDirection];
}

/** @param {import('@playwright/test').Page} page */
const ability = page => page.locator('[data-abilities]');
/** @param {import('@playwright/test').Page} page */
const version = page => ability(page).getByLabel('Their own version', { exact: false });
/** @param {import('@playwright/test').Page} page */
const editAbility = page => button(ability(page).getByRole('listitem').filter({ hasText: 'Wicklight' }), 'Edit').click();

test('the sidebar and the drawer keep a draft, selection and navigation entry', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  await editAbility(page);
  const field = version(page);
  await field.fill('Through the fog');
  await field.evaluate(el => {
    if (el instanceof HTMLInputElement) el.setSelectionRange(2, 6, 'backward');
  });
  const node = await field.elementHandle();
  const entry = () => page.evaluate(() => [location.href, history.length, history.state]);
  const before = await entry();
  const fold = button(rail(page), 'Full menu');
  const width = async () => (await rail(page).boundingBox())?.width ?? 0;
  const full = await width();
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(width).toBeLessThan(full / 2);
  await expect(fold).toBeFocused();
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await page.setViewportSize({ width: 767, height: 720 });
  await expect(rail(page)).toBeHidden();
  const menu = button(page, 'Full menu');
  await menu.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.locator('[aria-current="page"]')).toHaveText('Mira Fen');
  await expect(drawer.locator('[aria-current="page"]')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(field).toHaveValue('Through the fog');
  await page.setViewportSize({ width: 1279, height: 720 });
  await expect(rail(page)).toBeVisible();
  const details = page.locator('.rail .note-details');
  await expect(details.locator('summary')).toBeVisible();
  if (await details.evaluate(el => el.hasAttribute('open'))) await details.locator('summary').click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(details.locator('.outline a').first()).toBeVisible();
  expect(await field.evaluate((el, old) => el === old, node)).toBe(true);
  expect(await field.evaluate(selection)).toEqual([2, 6, 'backward']);
  expect(await entry()).toEqual(before);
  expect(await wiki.history()).toEqual([]);
});

test('a long outline follows deep links and keyboard jumps across duplicate headings and history', async ({ page, wiki }) => {
  const sections = Array.from({ length: 40 }, (_, i) =>
    '## Crossing ' + i + '\n\nThe boat passed at low tide.\n\n> The second watch saw the lanterns.').join('\n\n');
  await wiki.outside(quay, () => sections + '\n\n##### Crossing 27\n\nAnother watch.');
  await page.setViewportSize({ width: 1440, height: 720 });
  await page.goto('/n/' + quay + '#crossing-27');
  const current = page.locator('.outline [aria-current="location"]');
  await expect(current).toHaveAttribute('href', '#crossing-27');
  await expect(current).toBeInViewport();
  await expect(page.locator('#crossing-27')).toBeInViewport();
  const duplicate = outlineLink(page, 'crossing-27-2');
  await duplicate.press('Enter');
  await expect(page.locator('#crossing-27-2')).toBeFocused();
  await expect(current).toHaveAttribute('href', '#crossing-27-2');
  await page.goBack();
  await expect(current).toHaveAttribute('href', '#crossing-27');
  await page.goForward();
  await expect(page.locator('#crossing-27-2')).toBeInViewport();
  expect(await page.locator('#crossing-27-2').evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(56);
});

test('note details survive live refresh and resize without remounting a bullet draft', async ({ page, wiki }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLive(page, '/n/' + quay);
  const details = page.locator('.note-details');
  await details.locator('summary').click();
  await link(details, 'Nilo Quill').first().focus();
  await wiki.outside(quay, text => text.replace('last dry stop', 'final stop'));
  await expect(page.locator('.prose')).toContainText('final stop');
  await expect(details).toHaveJSProperty('open', true);
  await expect(link(details, 'Nilo Quill').first()).toBeFocused();
  await button(page, 'Add a bullet').click();
  const draft = page.getByLabel('Bullet text');
  await draft.fill('Watch the tide');
  const node = await draft.elementHandle();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.source-page > .rail .outline a').first()).toBeVisible();
  await page.setViewportSize({ width: 1279, height: 800 });
  await expect(page.locator('article > .rail')).toBeVisible();
  await expect(details).toHaveJSProperty('open', true);
  await expect(draft).toBeFocused();
  expect(await draft.evaluate((el, prior) => el === prior, node)).toBe(true);
  await expect(draft).toHaveValue('Watch the tide');
  expect(await wiki.history()).toEqual([]);
});

test('a phone keeps the path’s folder destinations, and Escape from search leaves the pair open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/n/' + quay);
  await link(crumbs(page), 'East').click();
  await expect(heading(page, 'East')).toBeVisible();
  await page.goBack();
  await expect(crumbs(page)).toContainText('Bell Quay');
  await page.setViewportSize({ width: 821, height: 720 });
  await expect(link(crumbs(page), 'East')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/colors?pair=red%2Borange');
  const panel = page.locator('#pair-panel');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('combobox', { name: 'Search the vault' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/pair=red%2Borange/);
});

// Hold a real GET after the server has answered. A superseded load may cancel the transport.
/** @param {import('@playwright/test').Page} page @param {string} pattern */
async function hold(page, pattern, fail = false) {
  const { wait: ready, release: arrive } = gate();
  const { wait: paused, release } = gate();
  const { wait: done, release: finished } = gate();
  await page.route(pattern, async route => {
    const response = await route.fetch();
    arrive();
    await paused;
    try {
      if (fail) await route.abort();
      else await route.fulfill({ response });
    } finally { finished(); }
  }, { times: 1 });
  return { ready, release: () => { release(); return done; } };
}

test('refusing Back and Forward preserves both neighbors, the form and selection', async ({ page, wiki }) => {
  await page.goto('/colors');
  await treeNote(page, 'Characters/Watch/Mira Fen').evaluate(follow);
  await heading(page, 'Mira Fen').waitFor();
  await side(page, 'Cast').click();
  await page.goBack();
  await startEditing(page);
  await editAbility(page);
  const field = version(page);
  await field.fill('New and private');
  await field.evaluate(el => {
    if (!(el instanceof HTMLInputElement)) throw Error('Expected an input');
    el.setSelectionRange(2, 6, 'backward');
  });
  const size = await page.evaluate(() => history.length);
  for (const move of /** @type {const} */ (['goBack', 'goForward', 'goBack'])) {
    const prompt = page.waitForEvent('dialog');
    page.once('dialog', d => d.dismiss());
    await page[move]();
    await prompt;
    await expect(page).toHaveURL(/Mira%20Fen$/);
    expect(await page.evaluate(() => history.length)).toBe(size);
    await expect(field).toBeFocused();
    expect(await field.evaluate(selection)).toEqual([2, 6, 'backward']);
  }
  page.once('dialog', d => d.accept());
  await page.goForward();
  await expect(heading(page, 'Cast')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Mira Fen')).toBeVisible();
  await expect(field).toHaveCount(0);
  await page.goBack();
  await expect(heading(page, 'Colors')).toBeVisible();
  expect(await wiki.history()).toEqual([]);
});

test('a deferred burst reconciles after the last form closes, without another event', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await editAbility(page);
  await version(page).fill('Hold this');
  const climb = page.locator('[data-advancement]');
  await button(climb, 'Add a milestone').click();
  for (const text of ['Phone one', 'Phone two']) {
    const read = page.waitForResponse(r => r.url().endsWith('/api/world'));
    await wiki.outside(mira, s => s.replace(/In the lamp room|Phone one/, text));
    await read;
  }
  await button(climb, 'Cancel').click();
  await expect(version(page)).toHaveValue('Hold this');
  await expect(climb).toContainText('In the lamp room');
  await button(ability(page), 'Cancel').click();
  await expect(climb).toContainText('Phone two');
});

test('a forced remount restores only the still active draft field', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await editAbility(page);
  const pause = await hold(page, '**/api/index');
  await put(page, 'colors', () => button(page, 'Green').click());
  await pause.ready;
  await version(page).fill('New text');
  await version(page).evaluate(el => {
    if (!(el instanceof HTMLInputElement)) throw Error('Expected an input');
    el.setSelectionRange(1, 5, 'backward');
  });
  await pause.release();
  await expect(button(page, 'Green, drunk third')).toBeVisible();
  await expect(version(page)).toBeFocused();
  expect(await version(page).evaluate(selection)).toEqual([1, 5, 'backward']);
  expect(await wiki.read(mira)).toContain('[Red, Blue, Green]');
  expect(await wiki.history()).toHaveLength(1);
});

test('malformed paths and fragments leave navigation usable', async ({ page }) => {
  await page.goto('/n/bad%zz');
  await expect(page.locator('main')).toContainText('doesn’t exist');
  await side(page, 'Colors').click();
  await expect(heading(page, 'Colors')).toBeVisible();
  await page.goto('/n/' + quay + '#bad%zz');
  await expect(heading(page, 'Bell Quay')).toBeVisible();
});

for (const fail of [false, true]) {
  test('the latest note owns all page effects after a late ' + (fail ? 'failure' : 'success'), async ({ page }) => {
    await page.goto('/cast');
    const pause = await hold(page, '**/api/note?id=*Mira*', fail);
    await link(page.locator('.cast-table'), 'Mira Fen').evaluate(follow);
    await pause.ready;
    await treeNote(page, 'Coast/East/Bell Quay').evaluate(follow);
    await heading(page, 'Bell Quay').waitFor();
    await pause.release();
    await expect(page).toHaveTitle(/^Bell Quay/);
    await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText('Bell Quay');
    await expect(rail(page).locator('[aria-current]')).toHaveText('Bell Quay');
    await expect(page).toHaveURL(/Bell%20Quay$/);
    await link(page, 'Edit source').click();
    await expect(page.getByLabel('Text of Bell Quay')).toBeVisible();
  });
}

test('hash traversal keeps draft identity, while full traversal restores scroll both ways', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  await editAbility(page);
  await version(page).fill('stay here');
  const identity = await ability(page).locator('form').getAttribute('data-draft');
  if (!identity) throw Error('Missing draft identity');
  await page.evaluate(() => scrollTo(0, 140));
  await outlineLink(page, 'advancement').evaluate(follow);
  await expect(page).toHaveURL(/#advancement$/);
  await page.goBack();
  await expect(page).toHaveURL(/Mira%20Fen$/);
  await expect(version(page)).toHaveValue('stay here');
  await expect(ability(page).locator('form')).toHaveAttribute('data-draft', identity);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(140);
  await page.goForward();
  await expect(page).toHaveURL(/#advancement$/);
  await button(ability(page), 'Cancel').click();
  await page.evaluate(() => scrollTo(0, 250));
  await side(page, 'Colors').evaluate(follow);
  await heading(page, 'Colors').waitFor();
  await page.evaluate(() => scrollTo(0, 95));
  await page.goBack();
  await heading(page, 'Mira Fen').waitFor();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(250);
  await page.goForward();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(95);
  expect(await wiki.history()).toEqual([]);
});

test.describe('unusual names', () => {
  test.use({ files: {
    "A/Maë's #1 + 50%.md": "# First\n\n## Arrival\n\nRight place.",
    "B/Maë's #1 + 50%.md": '# Second\n\nOther folder.',
  } });
  test('exact paths and canonical casing keep query and hash, missing notes follow creation', async ({ page, wiki }) => {
    await openLive(page, "/n/a/Ma%C3%AB's%20%231%20+%2050%25?mode=read#arrival");
    await expect(page.locator('.prose')).toContainText('Right place');
    await expect(page).toHaveURL(/\/n\/A\/.*%2B.*%25\?mode=read#arrival$/);
    await rail(page).locator('a[href^="/n/B/"]').evaluate(follow);
    await expect(page.locator('.prose')).toContainText('Other folder');
    await openLive(page, '/n/Vanished');
    await expect(page.locator('main')).toContainText('Not written yet');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(wiki.root + '/Vanished.md', '# Returned\n\nNow available.');
    await wiki.vault.refresh();
    await expect(page.locator('.prose')).toContainText('Now available');
  });
});

test('a confirmed addition cannot reopen a form on a different visit to the same note', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  const before = await wiki.read(quay);
  const pause = await hold(page, '**/api/index');
  await button(page, 'Add a bullet').click();
  const box = page.locator('textarea[data-inline-edit]');
  await box.fill('Only once');
  await put(page, 'note-bullet', () => box.press('Enter'));
  await pause.ready;
  await side(page, 'Cast').click();
  await expect(heading(page, 'Cast')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/Bell%20Quay$/);
  await pause.release();
  await expect(page.locator('li[data-text="Only once"]')).toHaveCount(1);
  await expect(box).toHaveCount(0);
  expect(await wiki.read(quay)).toBe(before + '- Only once\n');
  expect(await wiki.history()).toHaveLength(1);
});

test('save and its event share a refresh, while a later external snapshot still reaches the page', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await heading(page, 'Mira Fen').waitFor();
  const pause = await hold(page, '**/api/world');
  let reads = 0;
  page.on('request', req => { if (req.url().endsWith('/api/world')) reads++; });
  await put(page, 'colors', () => button(page, 'Green').click());
  await pause.ready;
  // Into her opening paragraph: her note ends in Abilities, which her page shows in a panel.
  const outside = await wiki.outside(mira, text => text.replace('her brother.', 'her brother. Phone after save.'));
  await pause.release();
  await expect(page.locator('.prose')).toContainText('Phone after save.');
  await expect(button(page, 'Green, drunk third')).toBeVisible();
  expect(reads).toBe(2);
  expect(outside).toContain('[Red, Blue, Green]');
  expect(await wiki.history()).toHaveLength(1);
});

test('after a failed note read, retry only reads and the committed addition stays retired', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  await button(page, 'Add a bullet').click();
  const box = page.locator('textarea[data-inline-edit]');
  await box.fill('Safe cargo');
  await page.route('**/api/note?*', route => route.fulfill({ json: {} }), { times: 1 });
  await put(page, 'note-bullet', () => box.press('Enter'));
  await expect(warning(page)).toContainText(/Saved.*refresh/);
  await expect(box).toHaveCount(0);
  await button(page, 'Try again').click();
  await expect(page.locator('li[data-text="Safe cargo"]')).toHaveCount(1);
  expect((await wiki.read(quay)).match(/Safe cargo/g)).toHaveLength(1);
  expect(await wiki.history()).toHaveLength(1);
});

test('an incomplete initial model has a read-only retry and live updates recover', async ({ page, wiki }) => {
  await page.route('**/api/world', route => route.fulfill({ json: { magic: null } }));
  await openLive(page, '/n/' + quay);
  await expect(page.locator('main')).toContainText('couldn’t load');
  // The first live update reads again too. Once that has failed as well, only the button is left.
  await page.evaluate(async () => (await import('/data.js')).refreshData().catch(() => {}));
  await page.unroute('**/api/world');
  await button(page, 'Try again').click();
  await expect(heading(page, 'Bell Quay')).toBeVisible();
  await wiki.outside(quay, text => text + '\nRecovered.\n');
  await expect(page.locator('.prose')).toContainText('Recovered.');
});

test('SSE hello reconciles a missed change after a server generation reset', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  await heading(page, 'Bell Quay').waitFor();
  wiki.server.closeClients();
  await wiki.outside(quay, text => text + '\nAfter restart.\n');
  // Same ephemeral port, real reconnect, distinct boot and reused version.
  wiki.vault.boot = crypto.randomUUID();
  wiki.vault.version = 1;
  // The browser waits a few seconds before it reconnects.
  await expect(page.locator('.prose')).toContainText('After restart.', { timeout: 15_000 });
});

test('local day changes replace history, obsolete days cannot win, blur reconciles live changes', async ({ page, wiki }) => {
  await openLive(page, '/cast');
  await side(page, 'On a day').click();
  const field = page.getByRole('spinbutton');
  await expect(page).toHaveURL(/day\/180$/);
  const pause = await hold(page, '**/api/day?day=80');
  await field.fill('80');
  await pause.ready;
  await field.fill('90');
  await expect(page).toHaveURL(/day\/90$/);
  await page.locator('.day-cards').waitFor();
  await pause.release();
  await expect(heading(page, 'Day 90')).toBeVisible();
  const read = page.waitForResponse(r => r.url().endsWith('/api/world'));
  await wiki.outside(mira, text => text.replace('Day 30:', 'Day 200:'));
  await read;
  await expect(field).toBeFocused();
  await field.blur();
  await expect(page.locator('.day-history')).toContainText('Day 200');
  await page.goBack();
  await expect(heading(page, 'Cast')).toBeVisible();
  await page.goForward();
  await expect(heading(page, 'Day 90')).toBeVisible();
});

test('a delayed editor heading lookup cannot steal focus or keep a stale save shortcut', async ({ page, wiki }) => {
  const pause = await hold(page, '**/api/note?*');
  await page.goto('/edit/' + quay + '?at=low-tide');
  await pause.ready;
  await link(page, 'Close').click();
  await side(page, 'Colors').click();
  await heading(page, 'Colors').waitFor();
  await page.keyboard.press('Control+k');
  await pause.release();
  await expect(page.getByRole('combobox', { name: 'Search the vault' })).toBeFocused();
  await page.keyboard.press('Escape');
  await treeNote(page, 'Coast/East/Bell Quay').evaluate(follow);
  await link(page, 'Edit source').click();
  const box = page.getByLabel('Text of Bell Quay');
  await box.fill('New watch');
  let writes = 0;
  page.on('request', req => { if (req.method() === 'PUT') writes++; });
  await put(page, 'source', () => box.press('Control+s'));
  await expect(page.locator('[data-status]')).toHaveText('Saved');
  expect(writes).toBe(1);
  expect(await wiki.read(quay)).toBe('New watch');
  expect(await wiki.history()).toHaveLength(1);
});

test('search keeps source selection and draft through composition, retry and refused navigation', async ({ page, wiki }) => {
  await page.goto('/edit/' + quay);
  const box = page.getByLabel('Text of Bell Quay');
  await box.fill('Low tide');
  await box.press('/');
  await expect(box).toHaveValue('Low tide/');
  await box.selectText();
  await box.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search the vault' });
  await expect(search).toBeFocused();
  await page.route('**/api/search?*', route => route.fulfill({ json: { results: [null] } }), { times: 1 });
  await search.fill('Mira Fen');
  await expect(page.getByRole('option')).toHaveCount(0);
  await button(page, 'Try again').click();
  await expect(search).toBeFocused();
  await expect(page.getByRole('option', { selected: true })).toContainText('Mira Fen');
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await search.press('Control+k');
  await expect(search).toHaveValue('Mira Fen');
  await search.press('Control+s');
  page.once('dialog', d => d.dismiss());
  await search.press('Enter');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('Low tide/');
  expect(await box.evaluate(el => el instanceof HTMLTextAreaElement && [el.selectionStart, el.selectionEnd])).toEqual([0, 9]);
  expect(await wiki.history()).toEqual([]);
});

test('search opens over the phone’s menu, and each one hands the keyboard back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/n/' + quay);
  const folder = link(crumbs(page), 'East');
  await folder.focus();
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Search the vault' });
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(folder).toBeFocused();
  await button(page, 'Full menu').click();
  const first = page.getByRole('dialog').getByRole('link').first();
  await first.press('Control+k');
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(first).toBeFocused();
  await first.press('Escape');
  await expect(button(page, 'Full menu')).toBeFocused();
});

test('a delayed section preview cannot replace the next link or reopen over search', async ({ page }) => {
  await page.goto('/n/Salt%20Choir');
  const main = page.getByRole('main');
  const pier = link(main, 'the old pier');
  const card = page.getByRole('tooltip');
  const pending = await hold(page, '**/api/note?id=*Bell*');
  await pier.hover();
  await pending.ready;
  await link(main, 'Quiet Guild').first().hover();
  await pending.release();
  await expect(card.locator('.gu-card__title')).toHaveText('Quiet Guild');
  await pier.hover();
  await expect(card).toContainText('Low tide');
  await expect(card).toContainText('The drowned do it every night.');
  await expect(card).not.toContainText('The tower');
  await expect(card.locator('[id]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  const slow = await hold(page, '**/api/note?id=*Mira*');
  await link(main, 'Mira').first().hover();
  await slow.ready;
  await page.keyboard.press('/');
  await slow.release();
  await expect(page.getByRole('combobox', { name: 'Search the vault' })).toBeFocused();
  await expect(page.locator('#preview')).toBeHidden();
});

test('palette holds back a dependent embed refresh and a slow older search cannot replace results', async ({ page, wiki }) => {
  await openLive(page, '/n/Salt%20Choir');
  await expect(page.locator('.prose')).toContainText('green glass');
  const search = page.getByRole('combobox', { name: 'Search the vault' });
  await page.keyboard.press('Control+k');
  const pause = await hold(page, '**/api/search?q=lantern');
  await search.fill('lantern');
  await pause.ready;
  await search.fill('Mira Fen');
  const option = page.getByRole('option', { name: /^Mira Fen/ }).first();
  await expect(option).toBeVisible();
  await pause.release();
  const read = page.waitForResponse(r => r.url().endsWith('/api/world'));
  await wiki.outside(quay, s => s.replace('green glass', 'cobalt glass'));
  await read;
  await expect(option).toBeVisible();
  await expect(search).toBeFocused();
  await expect(page.locator('.prose')).toContainText('green glass');
  await search.press('Escape');
  await expect(page.locator('.prose')).toContainText('cobalt glass');
});

test('grid state survives a live redraw, modified click opens the full detail without navigating', async ({ page, wiki, context }) => {
  await openLive(page, '/colors');
  await showPairs(page, 'Grid');
  const filter = page.locator('[data-filter=Red]');
  await filter.click();
  const cell = page.locator('.matrix [data-combo="red+orange"]').first();
  await cell.click();
  const panel = page.locator('[data-pair-panel]');
  await expect(panel).toContainText('stores heat');
  await wiki.outside('Canon/The Six Wells', text => text.replace('stores heat', 'stores light'));
  await expect(panel).toContainText('stores light');
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/pair=red%2Borange/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/colors$/);
  const created = context.waitForEvent('page');
  await cell.click({ modifiers: ['ControlOrMeta'] });
  const tab = await created;
  await expect(tab).toHaveURL(/combo\/red\+orange$/);
  await expect(heading(tab, 'Kiln')).toBeVisible();
  await expect(page).toHaveURL(/\/colors$/);
  await tab.close();
});

test('a partial mount failure after a committed write keeps the other draft recoverable', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await editAbility(page);
  await version(page).fill('private version');
  // Throw once in note wiring after Preact has mounted, before the heading spy is installed.
  await page.evaluate(() => {
    const original = Element.prototype.querySelectorAll;
    Element.prototype.querySelectorAll = function (/** @type {string} */ selector) {
      if (selector === '.prose table') {
        Element.prototype.querySelectorAll = original;
        throw Error('interrupted mount');
      }
      return original.call(this, selector);
    };
  });
  await put(page, 'colors', () => button(page, 'Green').click());
  await expect(warning(page)).toContainText(/Saved.*refresh/);
  await expect(page.locator('.stranded textarea')).toHaveValue(/private version/);
  await button(page, 'Try again').click();
  await expect(version(page)).toHaveValue('private version');
  await expect(page.locator('[data-draft]')).toHaveCount(1);
  await expect(button(page, 'Green, drunk third')).toBeVisible();
  expect(await wiki.read(mira)).not.toContain('private version');
  expect(await wiki.history()).toHaveLength(1);
});

test('guarded clicks return focus, and a pinned review remains addressable after Back', async ({ page }) => {
  await page.goto('/review?pair=red%2Borange');
  const box = page.getByLabel('Note on this review');
  await box.fill('keep verdict');
  await button(page, 'Edit name and description').click();
  const gist = page.getByLabel('What it becomes');
  await gist.fill('keep description');
  page.once('dialog', d => d.dismiss());
  await side(page, 'Overview').click();
  await expect(gist).toBeFocused();
  await expect(gist).toHaveValue('keep description');
  await expect(box).toHaveValue('keep verdict');
  page.once('dialog', d => d.accept());
  await side(page, 'Overview').click();
  await page.locator('.home-lead').waitFor();
  await page.goBack();
  await expect(page).toHaveURL(/review\?pair=red%2Borange/);
  await expect(box).toHaveValue('keep verdict');
  await expect(gist).toBeHidden();
  await button(page, 'Edit name and description').click();
  await expect(gist).not.toHaveValue('keep description');
});

test('dragging the slider defers an external redraw, then releases it with no additional change', async ({ page, wiki }) => {
  await openLive(page, '/day/90');
  const bounds = await page.getByRole('slider').boundingBox();
  if (!bounds) throw Error('Missing slider');
  await page.mouse.move(bounds.x + 260, bounds.y + bounds.height / 2);
  await page.mouse.down();
  const read = page.waitForResponse(r => r.url().endsWith('/api/world'));
  await wiki.outside(mira, text => text.replace('Day 30:', 'Day 205:'));
  await read;
  await expect(page.locator('.day-cards')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.day-history')).toContainText('Day 205');
});
