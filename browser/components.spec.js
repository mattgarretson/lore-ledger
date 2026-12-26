import { test, expect, noLive, gate, button, mira, openLive, put, system, startEditing } from './fixtures.js';

const review = '/review?pair=red%2Borange';
const ledger = 'Log/Watch ledger';
/** @param {import('@playwright/test').Page} page */
const verdict = page => page.getByLabel('Note on this review');
/** @param {import('@playwright/test').Page} page */
const notes = page => page.getByLabel('Review notes');

test('Escape during composition leaves a character draft intact and real Escape returns focus', async ({ page }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  const add = button(panel, '+ Add an ability');
  await add.press('Enter');
  const note = panel.getByLabel('Their own version', { exact: false });
  await note.fill('unfinished');
  await note.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await expect(note).toHaveValue('unfinished');
  await note.press('Escape');
  await expect(add).toBeFocused();
  await add.press('Enter');
  await expect(panel.getByLabel('Ability', { exact: true })).toBeFocused();
  await expect(note).toHaveValue('');
});

test('closing a bookmarked Colors panel returns to a matching grid link', async ({ page }) => {
  await page.goto('/colors?pair=red%2Borange');
  await button(page, 'Close').press('Escape');
  await expect(page.locator('.matrix [data-combo="red+orange"]').first()).toBeFocused();
});

test('a task action moves keyboard focus to the result and Reopen returns it to the item', async ({ page, wiki }) => {
  await page.goto('/pick');
  const original = await wiki.read(ledger);
  await put(page, 'task', () => button(page, 'Mark done').press('Enter'));
  await expect(button(page, 'Reopen')).toBeFocused();
  await put(page, 'task', () => page.keyboard.press('Enter'));
  await expect(notes(page)).toBeFocused();
  expect(await wiki.read(ledger)).toBe(original);
  expect(await wiki.history()).toHaveLength(2);
});

test('a detached review control cannot replace the retained note on a later visit', async ({ page }) => {
  await page.goto(review);
  await verdict(page).fill('Keep this.');
  const old = await verdict(page).elementHandle();
  await page.locator('[data-side=cast]').click();
  await page.locator('.rel-matrix').waitFor();
  await old.evaluate(box => {
    if (!(box instanceof HTMLTextAreaElement)) throw Error('Expected a review field');
    box.value = 'Obsolete event';
    box.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await page.goBack();
  await expect(verdict(page)).toHaveValue('Keep this.');
});

test('keyboard Next pair moves to the next heading and discard returns to the field', async ({ page }) => {
  await page.goto(review);
  await verdict(page).fill('retain');
  await button(page, 'Next pair').press('Enter');
  await expect(page.locator('.review-name')).toBeFocused();
  await expect(verdict(page)).not.toHaveValue('retain');
  await verdict(page).fill('temporary');
  await button(page, 'Discard review draft').press('Enter');
  await expect(verdict(page)).toBeFocused();
});

test('a refused verdict preserves the independent wording subtree and reports its error by name', async ({ page, wiki }) => {
  await openLive(page, review);
  await button(page, 'Edit name and description').click();
  const name = page.getByLabel('Name', { exact: true });
  const original = await name.elementHandle();
  await name.fill('Sun kiln');
  await verdict(page).fill('Compare temperatures');
  await button(page, 'Put on hold').click();
  await expect(page.locator('#toast')).toContainText('Save or cancel');
  expect(await original.evaluate(el => el.isConnected)).toBe(true);
  await expect(name).toHaveValue('Sun kiln');
  await name.press('Escape');
  await expect(button(page, 'Edit name and description')).toBeFocused();
  const after = await wiki.outside(system, text => text.replace('stores heat.', 'stores light.'));
  await put(page, 'pair', () => button(page, 'Put on hold').click(), 409);
  await expect(verdict(page)).toHaveAccessibleDescription(/changed/);
  await expect(verdict(page)).toHaveValue('Compare temperatures');
  expect(await wiki.read(system)).toBe(after);
  expect(await wiki.history()).toEqual([]);
});

for (const kind of ['pair', 'task']) {
  test(kind + ' review keeps uncertain text after a committed write and refuses automatic replay', async ({ page, wiki }) => {
    const pair = kind === 'pair';
    await openLive(page, pair ? review : '/pick');
    const field = pair ? verdict(page) : notes(page);
    const action = button(page, pair ? 'Put on hold' : 'Mark done');
    const id = pair ? system : ledger;
    const before = await wiki.read(id);
    let writes = 0;
    await page.route('**/api/' + kind, async route => {
      writes++;
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      if (pair) await route.abort();
      else await route.fulfill({ json: { status: 'saved' } });
    });
    await field.fill('Check the tide.');
    await action.click();
    await expect(field).toHaveAccessibleDescription(/couldn’t confirm/);
    await expect(field).toHaveValue('Check the tide.');
    const prompt = page.waitForEvent('dialog');
    page.once('dialog', d => d.dismiss());
    await action.click();
    expect((await prompt).message()).toContain('already');
    expect(writes).toBe(1);
    expect(await wiki.history()).toHaveLength(1);
    expect(await wiki.read(id)).toBe(pair
      ? before.replace('stores heat.', 'stores heat. (On hold. Check the tide.)')
      : before.replace('[ ]', '[x]').replace('Compare the dawn list.', 'Check the tide.'));
  });
}

test('repeated visits and same-turn verdict clicks send one request and freeze only this card', async ({ page, wiki }) => {
  await page.goto(review);
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-side=cast]').click();
    await page.locator('.rel-matrix').waitFor();
    await page.goBack();
    await verdict(page).waitFor();
  }
  const before = await wiki.read(system);
  const { wait, release } = gate();
  let requests = 0;
  await page.route('**/api/pair', async route => {
    requests++;
    const response = await route.fetch();
    await wait;
    await route.fulfill({ response });
  });
  await verdict(page).fill('Once.');
  const finish = button(page, 'Mark reviewed');
  const pending = page.waitForRequest('**/api/pair');
  await finish.evaluate(b => {
    if (!(b instanceof HTMLButtonElement)) throw Error('Expected a button');
    b.click();
    b.click();
  });
  await pending;
  try {
    await expect(button(page, 'Next pair')).toBeDisabled();
    await expect(verdict(page)).toHaveJSProperty('readOnly', true);
    // It appears after a moment, and would cover the next message.
    await expect(page.locator('#toast')).toHaveText('Saving…');
    await page.locator('[data-side=cast]').click();
    await expect(page.locator('#toast')).toContainText('wait');
  } finally { release(); }
  await expect(button(page, 'Undo verdict')).toBeVisible();
  expect(requests).toBe(1);
  expect(await wiki.read(system)).toBe(before.replace('stores heat.', 'stores heat. (Reviewed. Once.)'));
  expect(await wiki.history()).toHaveLength(1);
});

test('failed post-verdict publication retires the form and retry only reads', async ({ page, wiki }) => {
  await noLive(page);
  await page.goto(review);
  const before = await wiki.read(system);
  await verdict(page).fill('One decision.');
  await page.route('**/api/world', route => route.abort());
  await put(page, 'pair', () => button(page, 'Mark reviewed').click());
  await expect(page.locator('main')).toContainText(/Saved.*couldn’t refresh/);
  await expect(verdict(page)).toHaveCount(0);
  await page.unroute('**/api/world');
  await button(page.locator('main'), 'Try again').click();
  await expect(button(page, 'Undo verdict')).toBeVisible();
  expect(await wiki.read(system)).toBe(before.replace('stores heat.', 'stores heat. (Reviewed. One decision.)'));
  expect(await wiki.history()).toHaveLength(1);
});

test('leaving during a next-task read cancels the old card without stealing the next visit', async ({ page, wiki }) => {
  await page.goto('/pick');
  await notes(page).waitFor();
  const { wait, release } = gate();
  const request = page.waitForRequest('**/api/tasks');
  await page.route('**/api/tasks', async route => {
    await wait;
    await route.abort();
  }, { times: 1 });
  await button(page, 'Another one').click();
  await request;
  const cancelled = page.waitForEvent('requestfailed', r => r.url().endsWith('/api/tasks'));
  await page.locator('[data-side=cast]').click();
  await page.locator('.rel-matrix').waitFor();
  release();
  await cancelled;
  await page.goBack();
  await notes(page).fill('New visit');
  await expect(notes(page)).toHaveValue('New visit');
  expect(await wiki.history()).toEqual([]);
});

test('a calendar publication waits for the character panel even across local rerenders', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  const panel = page.locator('[data-advancement]');
  const date = panel.locator('.day-date').first();
  await expect(date).toContainText('2032');
  await button(page.locator('[data-abilities]'), '+ Add an ability').click();
  const publication = page.waitForResponse('**/api/index');
  await wiki.outside('wiki/Calendar', t => t.replace('2032-', '2042-'));
  await publication;
  await expect.poll(() => page.evaluate(async () => (await import('/data.js')).index.calendar.dayZero)).toMatch(/^2042/);
  await button(panel, '+ Add a milestone').click();
  await expect(date).toContainText('2032');
  await button(panel, 'Cancel').click();
  await button(page.locator('[data-abilities]'), 'Cancel').click();
  await expect(date).toContainText('2042');
});

test('retrying a failed day locally updates the cards and keeps keyboard focus', async ({ page }) => {
  await page.goto('/day/180');
  const field = page.getByRole('spinbutton');
  await page.route('**/api/day?day=90', route => route.abort(), { times: 1 });
  await field.fill('90');
  await expect(page.getByRole('alert')).toContainText('Day 180');
  await button(page, 'Try this day again').press('Enter');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.day-cards')).toBeVisible();
  await expect(field).toBeFocused();
  await expect(page).toHaveURL(/day\/90$/);
});

test.describe('read-only review cards', () => {
  test.use({ reader: true });
  test('both show content without editing controls', async ({ page, wiki }) => {
    await page.goto('/pick');
    await expect(page.getByText('Compare the dawn list.')).toBeVisible();
    await expect(notes(page)).toHaveCount(0);
    await expect(button(page, 'Mark done')).toHaveCount(0);
    await button(page, 'Another one').click();
    await page.locator('[data-side=open]').click();
    await page.getByRole('link', { name: 'Review pairs', exact: true }).click();
    await expect(page.locator('.review-name')).toBeVisible();
    await expect(verdict(page)).toHaveCount(0);
    await expect(button(page, 'Edit name and description')).toHaveCount(0);
    await expect(button(page, 'Mark reviewed')).toHaveCount(0);
    expect(await wiki.history()).toEqual([]);
  });
});

test('a final input immediately followed by native submit saves the same version it retires', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const before = await wiki.read(mira);
  for (const [selector, entry, label, route] of /** @type {const} */ ([
    ['[data-abilities]', 'Wicklight', 'Their own version', 'ability'],
    ['[data-advancement]', 'Drank Red.', 'Note, if any', 'milestone'],
  ])) {
    const panel = page.locator(selector);
    const row = panel.getByRole('listitem').filter({ hasText: entry });
    await button(row, 'Edit').click();
    const field = panel.getByLabel(label, { exact: false });
    await field.focus();
    await put(page, route, () => field.evaluate(el => {
      if (!(el instanceof HTMLInputElement) || !el.form) throw Error('Expected a form field');
      el.value = 'At first light.';
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      el.form.requestSubmit();
    }));
    await expect(row).toContainText('At first light.');
    await expect(panel.getByRole('heading')).toBeFocused();
  }
  expect(await wiki.read(mira)).toBe(before.replace('A pinprick under her nail.', 'At first light.')
    .replace('In the lamp room.', 'At first light.'));
  expect(await wiki.history()).toHaveLength(2);
});
