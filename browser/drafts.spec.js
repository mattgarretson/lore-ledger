import { test, expect, gate, button, link, mira, quay, system, openLive, put, startEditing } from './fixtures.js';

/** @param {import('@playwright/test').Page} page */
const climb = page => page.locator('[data-advancement]');
/** @param {import('@playwright/test').Page} page */
const skills = page => page.locator('[data-abilities]');
/** @param {import('@playwright/test').Page} page */
const comment = page => climb(page).getByLabel('Note, if any');
/** @param {import('@playwright/test').Page} page */
const version = page => skills(page).getByLabel('Their own version', { exact: false });
/** @param {import('@playwright/test').Locator} panel @param {string|RegExp} words */
const edit = (panel, words) => button(panel.getByRole('listitem').filter({ hasText: words }), 'Edit').click();
const review = '/review?pair=red%2Borange';

test('a ladder refusal belongs to the form and survives an independent save', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  await button(skills(page), '+ Add an ability').click();
  await skills(page).getByLabel('Ability', { exact: true }).selectOption('Abilities/Undertone');
  await skills(page).getByLabel('Day', { exact: true }).fill('45');
  await version(page).fill('Before the tide.');
  await put(page, 'ability', () => button(skills(page), 'Add ability').click(), 409);
  const error = skills(page).getByRole('alert');
  await expect(error).toContainText(/drunk/);
  await edit(climb(page), 'Drank Red.');
  await comment(page).fill('At dawn.');
  await put(page, 'milestone', () => button(climb(page), 'Save change').click());
  await expect(climb(page).getByText('Drank Red. At dawn.')).toBeVisible();
  await expect(version(page)).toHaveValue('Before the tide.');
  await expect(error).toContainText(/drunk/);
  await version(page).fill('After the tide.');
  await expect(error).toHaveCount(0);
  expect(await wiki.history()).toHaveLength(1);
});

test('two additions at the same anchor remain separate across a redraw', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  const before = await wiki.read(quay);
  const row = page.locator('li[data-text="Patch the stair"]');
  const boxes = page.locator('[data-inline-edit]');
  for (const text of ['First plan', 'Second plan']) {
    await row.hover();
    await row.locator(':scope > .bullet-tools .bullet-more').click();
    await button(row, 'Add below').click();
    await boxes.first().fill(text);
  }
  await button(page, '+ Add a bullet').click();
  await boxes.last().fill('Saved separately');
  await put(page, 'note-bullet', () => boxes.last().press('Enter'));
  await expect(page.locator('li[data-text="Saved separately"]')).toBeVisible();
  await expect(boxes).toHaveCount(3);
  expect(await boxes.evaluateAll(items => items.map(b => {
    if (!(b instanceof HTMLTextAreaElement)) throw Error('Expected a bullet draft');
    return b.value;
  }).sort())).toEqual(['', 'First plan', 'Second plan']);
  expect(await wiki.read(quay)).toBe(before + '- Saved separately\n');
  expect(await wiki.history()).toHaveLength(1);
});

test('switching a grid panel cannot silently erase an inline draft', async ({ page, wiki }) => {
  await page.goto('/colors?pair=red%2Borange');
  const panel = page.locator('[data-pair-panel]');
  await button(panel, '+ Add a bullet').click();
  await panel.getByRole('textbox').fill('Keep the kiln hot');
  await button(panel, 'Close').click();
  await expect(panel).toHaveClass(/is-showing/);
  await expect(panel.getByRole('textbox')).toHaveValue('Keep the kiln hot');
  await button(panel, 'Cancel').click();
  await button(panel, 'Close').click();
  await expect(panel).toBeHidden();
  expect(await wiki.history()).toEqual([]);
});

test('a pair note stays recoverable when its definition vanishes during navigation', async ({ page, wiki }) => {
  await openLive(page, review);
  await page.getByLabel('Note on this review').fill('Keep my verdict');
  await link(page, 'Overview').click();
  await expect(page).toHaveURL(wiki.url + '/');
  const changed = await wiki.outside(system, text => text.split('\n').filter(line => !line.includes('stores heat.')).join('\n'));
  await expect(page.locator('.stranded textarea')).toHaveValue(/Keep my verdict/);
  await button(page, 'Dismiss').click();
  await expect(page.locator('.stranded')).toHaveCount(0);
  expect(await wiki.read(system)).toBe(changed);
  expect(await wiki.history()).toEqual([]);
});

test('two tabs and a changed milestone retain the original comparison through remount', async ({ context, page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  const before = await wiki.read(mira);
  await edit(climb(page), 'Drank Red.');
  await comment(page).fill('Mine at dawn.');
  const other = await context.newPage();
  await other.goto('/n/' + mira);
  await startEditing(other);
  await expect(comment(other)).toHaveCount(0);
  await edit(skills(other), 'Wicklight');
  await version(other).fill('A new flame.');
  const live = page.waitForResponse(r => r.url().endsWith('/api/world'));
  await put(other, 'ability', () => button(skills(other), 'Save change').click());
  await live;
  await expect(comment(page)).toHaveValue('Mine at dawn.');
  const external = await wiki.outside(mira, text => text.replace('In the lamp room.', 'From the phone.'));
  expect(external).toBe(before.replace('A pinprick under her nail.', 'A new flame.').replace('In the lamp room.', 'From the phone.'));
  // A successful, unrelated scoped write forces a full page remount here.
  await put(page, 'colors', () => button(page, 'Green').click());
  await expect(button(page, 'Green, drunk third')).toBeVisible();
  await expect(climb(page).getByText(/original milestone moved or changed/)).toBeVisible();
  await expect(comment(page)).toHaveValue('Mine at dawn.');
  const history = await wiki.history();
  expect(history).toHaveLength(2);
  const save = button(climb(page), 'Save change');
  const request = page.waitForRequest(r => r.url().endsWith('/api/milestone'));
  const reply = await put(page, 'milestone', () => save.click(), 409);
  expect((await request).postDataJSON().raw).toContain('In the lamp room.');
  expect(reply.status).toBe('changed');
  await expect(climb(page).getByRole('alert')).toContainText(/changed/);
  await expect(comment(page)).toHaveValue('Mine at dawn.');
  expect(await wiki.read(mira)).toBe(external.replace('[Red, Blue]', '[Red, Blue, Green]'));
  expect(await wiki.history()).toEqual(history);
  await button(climb(page), 'Cancel').click();
  await expect(comment(page)).toHaveCount(0);
  await edit(climb(page), 'From the phone.');
  await expect(comment(page)).toHaveValue('From the phone.');
});

for (const mode of ['never sent', 'lost after replacement', 'incomplete confirmation']) {
  test('uncertain addition — ' + mode, async ({ page, wiki }) => {
    await openLive(page, '/n/' + quay);
    const before = await wiki.read(quay);
    await button(page, '+ Add a bullet').click();
    const draft = page.locator('textarea[data-inline-edit]');
    await draft.fill('Once only');
    let requests = 0;
    await page.route('**/api/note-bullet', async route => {
      requests++;
      if (mode === 'never sent') return route.abort();
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      expect((await response.json()).status).toBe('saved');
      if (mode === 'lost after replacement') return route.abort();
      await route.fulfill({ json: { status: 'saved' } });
    });
    await draft.press('Enter');
    await expect(page.getByRole('alert')).toContainText('couldn’t confirm');
    await expect(draft).toHaveValue('Once only');
    const dialog = page.waitForEvent('dialog');
    page.once('dialog', d => d.dismiss());
    await draft.press('Enter');
    expect((await dialog).message()).toContain('already');
    expect(requests).toBe(1);
    expect(await wiki.read(quay)).toBe(mode === 'never sent' ? before : before + '- Once only\n');
    expect(await wiki.history()).toHaveLength(mode === 'never sent' ? 0 : 1);
    await draft.press('Escape');
    await expect(draft).toHaveCount(0);
  });
}

// Hold a real response after replacement. No timer or simulated disk changes.
/** @param {import('@playwright/test').Page} page @param {string} suffix */
async function delayPut(page, suffix) {
  /** @type {(status:number) => void} */
  let committed;
  /** @type {Promise<number>} */
  const ready = new Promise(resolve => { committed = resolve; });
  const { wait: paused, release } = gate();
  let count = 0;
  await page.route('**/api/' + suffix, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    count++;
    const response = await route.fetch();
    committed(response.status());
    await paused;
    await route.fulfill({ response });
  });
  return { ready, release, count: () => count };
}

test('new source input survives a delayed Ctrl+S and saves against the returned revision', async ({ page, wiki }) => {
  await openLive(page, '/edit/' + quay);
  const box = page.getByLabel('Text of Bell Quay');
  const delay = await delayPut(page, 'source');
  await box.fill('Version one');
  await box.press('Control+s');
  expect(await delay.ready).toBe(200);
  await box.fill('Version two');
  await box.press('Control+s');
  // It appears after a moment, and would cover the next message.
  await expect(page.locator('#toast')).toHaveText('Saving…');
  await link(page, 'Close').click();
  await expect(page.locator('#toast')).toContainText(/wait/);
  expect(await wiki.read(quay)).toBe('Version one');
  delay.release();
  await expect(button(page, 'Save')).toBeEnabled();
  await expect(box).toHaveValue('Version two');
  expect(delay.count()).toBe(1);
  await put(page, 'source', () => box.press('Control+s'));
  expect(await wiki.read(quay)).toBe('Version two');
  expect(await wiki.history()).toHaveLength(2);
});

test('a busy form does not consume another submission or newer input', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  const before = await wiki.read(mira);
  await edit(climb(page), 'Drank Red.');
  await comment(page).fill('At sunrise.');
  await edit(skills(page), 'Wicklight');
  await version(page).fill('First thought.');
  const delay = await delayPut(page, 'milestone');
  await button(climb(page), 'Save change').click();
  expect(await delay.ready).toBe(200);
  await expect(climb(page).locator('form')).toHaveJSProperty('inert', true);
  await button(skills(page), 'Save change').click();
  await expect(skills(page).getByRole('alert')).toContainText('in progress');
  await version(page).fill('Second thought.');
  delay.release();
  await expect(climb(page).getByText('Drank Red. At sunrise.')).toBeVisible();
  await expect(version(page)).toHaveValue('Second thought.');
  expect(await wiki.history()).toHaveLength(1);
  expect(delay.count()).toBe(1);
  await put(page, 'ability', () => button(skills(page), 'Save change').click());
  expect(await wiki.read(mira)).toBe(before.replace('In the lamp room.', 'At sunrise.').replace('A pinprick under her nail.', 'Second thought.'));
  expect(await wiki.history()).toHaveLength(2);
});

test('an ambiguous note row after redraw becomes copy-only and stays guarded', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  const row = page.locator('li[data-text="Patch the stair"]');
  await row.hover();
  await row.locator(':scope > .bullet-tools .bullet-more').click();
  await button(row, 'Edit').click();
  await row.getByRole('textbox').fill('Private draft');
  const outside = await wiki.outside(quay, text => text.replace('- Patch the stair', '- Patch the stair\n- Patch the stair'));
  await button(page, '+ Add a bullet').click();
  const box = page.locator('textarea[data-inline-edit]').last();
  await box.fill('New nets');
  await put(page, 'note-bullet', () => box.press('Enter'));
  const copy = page.locator('.stranded textarea');
  await expect(copy).toHaveValue('Private draft');
  await expect(copy).toHaveJSProperty('readOnly', true);
  await expect(row).toHaveCount(2);
  await expect(row.getByRole('textbox')).toHaveCount(0);
  page.once('dialog', d => d.dismiss());
  await link(page, 'Overview').click();
  await expect(copy).toBeVisible();
  await button(page, 'Dismiss').click();
  await link(page, 'Overview').click();
  await expect(page).toHaveURL(wiki.url + '/');
  expect(await wiki.read(quay)).toBe(outside + '- New nets\n');
  expect(await wiki.history()).toHaveLength(1);
});

test('the next addition follows the inserted row when a phone edit shifts its line', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  const delay = await delayPut(page, 'note-bullet');
  const box = page.locator('textarea[data-inline-edit]');
  await button(page, '+ Add a bullet').click();
  await box.fill('First arrival');
  await box.press('Enter');
  expect(await delay.ready).toBe(200);
  const latest = await wiki.outside(quay, text => text.replace('- Mend the net', '- Phone\n- Mend the net'));
  delay.release();
  await expect(box).toHaveValue('');
  await box.fill('Second arrival');
  await put(page, 'note-bullet', () => box.press('Enter'));
  expect(await wiki.read(quay)).toBe(latest + '- Second arrival\n');
  expect(await wiki.history()).toHaveLength(2);
});

test('review across cards keeps its comparison and supports deliberate discard after conflict', async ({ page, wiki }) => {
  await openLive(page, review);
  const box = page.getByLabel('Note on this review');
  await box.fill('First thoughts');
  await button(page, 'Next pair').click();
  await expect(box).toHaveValue('');
  const refresh = page.waitForResponse(r => r.url().endsWith('/api/world'));
  const phone = await wiki.outside(system, text => text.replace('stores heat.', 'holds warmth.'));
  await refresh;
  await link(page, 'Overview').click();
  await expect(page).toHaveURL(wiki.url + '/');
  await link(page, 'Colors').click();
  await page.getByRole('link', { name: /^Red \+ Orange: Kiln/ }).first().click();
  await link(page.locator('[data-pair-panel]'), 'Review').click();
  await expect(box).toHaveValue('First thoughts');
  await expect(page.locator('.review-card')).toContainText('holds warmth');
  await box.fill('Second thoughts');
  await put(page, 'pair', () => button(page, 'Mark reviewed').click(), 409);
  await expect(box).toHaveValue('Second thoughts');
  expect(await wiki.read(system)).toBe(phone);
  expect(await wiki.history()).toEqual([]);
  await button(page, 'Discard review draft').click();
  await expect(box).toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('pair fields and a verdict draft keep separate originals across a detail save', async ({ page, wiki }) => {
  await openLive(page, review);
  await button(page, 'Edit name and description').click();
  const gist = page.getByLabel('What it becomes');
  const note = page.getByLabel('Note on this review');
  await gist.fill('glass that sings.');
  await note.fill('Hold it.');
  const outside = await wiki.outside(system, text => text.replace('stores heat.', 'holds warmth.'));
  await button(page, '+ Add a bullet').click();
  const box = page.locator('textarea.bullet-input');
  await box.fill('Extra detail');
  await put(page, 'bullet', () => box.press('Enter'));
  await expect(box).toHaveValue('');
  await box.press('Escape');
  await expect(gist).toHaveValue('glass that sings.');
  await expect(note).toHaveValue('Hold it.');
  await put(page, 'pair-fields', () => button(page, 'Save').click(), 409);
  await expect(gist).toHaveValue('glass that sings.');
  await expect(page.locator('[data-pair-edit-message]')).toContainText(/changed/);
  await button(page, 'Cancel').click();
  await put(page, 'pair', () => button(page, 'Put on hold').click(), 409);
  await expect(note).toHaveValue('Hold it.');
  expect(await wiki.read(system)).toBe(outside.replace('how it cools.', 'how it cools.\n  - Extra detail'));
  expect(await wiki.history()).toHaveLength(1);
});

test('losing the whole character panel leaves a guarded copy across another redraw', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await edit(skills(page), 'Wicklight');
  await version(page).fill('Only on the water.');
  const other = await wiki.outside(mira, text => text.replace('Type: Character', 'Type: Place'), false);
  await put(page, 'colors', () => button(page, 'Green').click(), 404);
  const copy = page.locator('.stranded textarea');
  await expect(copy).toHaveValue(/Only on the water/);
  await expect(skills(page)).toHaveCount(0);
  const add = button(page, '+ Add a bullet').first();
  await add.click();
  const box = page.locator('.prose textarea');
  await box.fill('Second redraw.');
  await put(page, 'note-bullet', () => box.press('Enter'));
  await expect(page.locator('li[data-text="Second redraw."]')).toBeVisible();
  await expect(copy).toHaveValue(/Only on the water/);
  expect(await wiki.read(mira)).toContain('Second redraw.');
  expect(await wiki.read(mira)).not.toContain('Only on the water.');
  expect(other).toContain('Type: Place');
  expect(await wiki.history()).toHaveLength(1);
});

test('combo picks remain independent when another wall decision saves', async ({ page, wiki }) => {
  await page.goto('/open');
  await page.getByText(/Combos with no colors picked/).click();
  const red = page.locator('[data-decide][data-section="Red"]');
  const violet = page.locator('[data-decide][data-section="Violet"]');
  await button(red, 'Orange').click();
  await button(violet, 'Blue').click();
  await put(page, 'combo', () => red.locator('[data-decide-save]').click());
  await expect(red).toHaveCount(0);
  await expect(button(violet, 'Blue')).toHaveAttribute('aria-pressed', 'true');
  await put(page, 'combo', () => violet.locator('[data-decide-save]').click());
  await expect(violet).toHaveCount(0);
  const text = await wiki.read(system);
  expect(text).toContain('Saving sunlight for winter is Red + Orange.');
  expect(text).toContain('Moving an island is Violet + Blue.');
  expect(await wiki.history()).toHaveLength(2);
});

test('a task save remains confirmed when loading the next card fails', async ({ page, wiki }) => {
  const ledger = 'Log/Watch ledger';
  await page.goto('/pick');
  const original = await wiki.read(ledger);
  await page.getByLabel('Review notes').fill('At sunset.');
  await page.route('**/api/tasks', route => route.abort());
  await put(page, 'task', () => button(page, 'Mark done').click());
  await expect(page.locator('main')).toContainText(/Saved.*couldn’t refresh/);
  await expect(button(page, 'Mark done')).toHaveCount(0);
  expect(await wiki.read(ledger)).toBe(original.replace('Compare the dawn list.', 'At sunset.').replace('[ ]', '[x]'));
  expect(await wiki.history()).toHaveLength(1);
});

test('Done editing names every unfinished form and jumps to it without losing the others', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const before = await wiki.read(mira);
  const skills = page.locator('[data-abilities]'), climb = page.locator('[data-advancement]');
  await edit(skills, 'Wicklight');
  const version = skills.getByLabel('Their own version', { exact: false });
  await version.fill('Through the fog');
  await version.evaluate(el => { if (el instanceof HTMLInputElement) el.setSelectionRange(2, 6); });
  await edit(climb, 'Drank Red.');
  const words = climb.getByLabel('Note, if any');
  await words.fill('At dawn.');
  await button(page, 'Done editing').click();
  const blocked = page.locator('[data-edit-note]');
  await expect(blocked).toContainText('2 forms are still open');
  await expect(blocked.getByRole('button')).toHaveText(['Ability: Wicklight, Day 30', 'Milestone: Day 12']);
  await button(blocked, 'Ability: Wicklight, Day 30').click();
  await expect(version).toBeFocused();
  expect(await version.evaluate(el => el instanceof HTMLInputElement && [el.selectionStart, el.selectionEnd])).toEqual([2, 6]);
  await expect(words).toHaveValue('At dawn.');
  await button(climb, 'Cancel').click();
  await expect(blocked.getByRole('button')).toHaveText(['Ability: Wicklight, Day 30']);
  await button(skills, 'Cancel').click();
  await expect(blocked).toBeEmpty();
  expect(await wiki.read(mira)).toBe(before);
});
