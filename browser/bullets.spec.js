import { test, expect, gate, quay, button, openLive, put } from './fixtures.js';

/** @param {import('@playwright/test').Page} page @param {string} words */
const row = (page, words) => page.locator('li[data-text="' + words + '"]');
/** @param {import('@playwright/test').Page} page */
const draft = page => page.locator('textarea[data-inline-edit]');
/** @param {import('@playwright/test').Page} page @param {()=>Promise<unknown>} act @param {number} [code] */
const send = (page, act, code) => put(page, 'note-bullet', act, code);
/** @param {import('@playwright/test').Locator} item */
async function openTools(item) {
  await item.hover({ position: { x: 12, y: 6 } });
  await item.locator(':scope > .bullet-tools .bullet-more').click();
}
/** @param {import('@playwright/test').Locator} item @param {string} name */
async function tool(item, name) {
  await openTools(item);
  await button(item, name).click();
}

test('add, cancel the next entry, edit, nest and delete with confirmation', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  const before = await wiki.read(quay);
  await button(page, '+ Add a bullet').click();
  const box = draft(page);
  await box.fill('Cut rope');
  await send(page, async () => {
    await box.press('Enter');
    await page.keyboard.press('Enter');
  });
  await expect(box).toHaveValue('');
  await box.fill('Discard me');
  await box.press('Escape');
  expect(await wiki.read(quay)).toBe(before + '- Cut rope\n');
  await tool(row(page, 'Cut rope'), 'Edit');
  await box.fill('Tie rope');
  await send(page, () => button(page, 'Save').click());
  await tool(row(page, 'Tie rope'), 'Add sub-bullet');
  await box.fill('Double knot');
  await send(page, () => box.press('Enter'));
  await expect(row(page, 'Tie rope')).toContainText('Double knot');
  expect(await wiki.read(quay)).toMatch(/- Tie rope\n[ \t]+- Double knot/);
  await box.press('Escape');
  // The same tools work from the keyboard.
  const more = row(page, 'Tie rope').locator(':scope > .bullet-tools .bullet-more');
  await more.press('Enter');
  await page.keyboard.press('Escape');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeFocused();
  await more.press('Enter');
  await row(page, 'Tie rope').locator(':scope > .bullet-tools [data-nb="remove"]').press('Enter');
  await send(page, () => button(page, 'Delete it and what’s under it?').click());
  await expect(row(page, 'Tie rope')).toHaveCount(0);
  expect(await wiki.read(quay)).toBe(before);
  expect(await wiki.history()).toHaveLength(4);
});

test('a live paragraph change and another inline save preserve the draft and its target', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  const first = row(page, 'Patch the stair');
  const last = row(page, 'Mend the net');
  await tool(first, 'Edit');
  await first.getByRole('textbox').fill('Keep stairs');
  const phone = await wiki.outside(quay, text => text.replace('## Low tide', 'New paragraph.\n\n## Low tide'));
  await tool(last, 'Edit');
  await last.getByRole('textbox').fill('New nets');
  await send(page, () => button(last, 'Save').click());
  await expect(row(page, 'New nets')).toBeVisible();
  await expect(first.getByRole('textbox')).toHaveValue('Keep stairs');
  await send(page, () => button(first, 'Save').click());
  await expect(row(page, 'Keep stairs')).toBeVisible();
  expect(await wiki.read(quay)).toBe(phone.replace('Mend the net', 'New nets').replace('Patch the stair', 'Keep stairs'));
});

test('stale bullet wording and newly attached children prevent destructive changes', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  await tool(row(page, 'Oil the winch'), 'Edit');
  await draft(page).fill('My change');
  const phone = await wiki.outside(quay, text => text.replace('Oil the winch', 'Grease it').replace('Mend the net', 'Mend the net\n  - New detail'), false);
  await send(page, () => draft(page).press('Enter'), 409);
  await expect(draft(page)).toHaveValue('My change');
  await tool(row(page, 'Mend the net'), 'Delete');
  await send(page, () => button(page, 'Delete it from the note?').click(), 409);
  await expect(row(page, 'New detail')).toBeVisible();
  await expect(draft(page)).toHaveValue('My change');
  expect(await wiki.history()).toEqual([]);
  expect(await wiki.read(quay)).toBe(phone);
});

test('confirmed addition followed by failed refresh cannot be submitted again', async ({ page, wiki }) => {
  await openLive(page, '/n/' + quay);
  await button(page, '+ Add a bullet').click();
  await draft(page).fill('Just once');
  await page.route('**/api/index', route => route.abort());
  await send(page, () => draft(page).press('Enter'));
  await expect(draft(page)).toHaveCount(0);
  await expect(page.locator('#save-warning')).toContainText(/Saved.*refresh/);
  expect((await wiki.read(quay)).match(/Just once/g)).toHaveLength(1);
  expect(await wiki.history()).toHaveLength(1);
  await page.unroute('**/api/index');
  await page.reload();
  await expect(row(page, 'Just once')).toHaveCount(1);
});

test.describe('bullet tools on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('one tap shows them, nothing is covered, and Cancel returns to the button', async ({ page, wiki }) => {
    await page.goto('/n/' + quay);
    const item = row(page, 'Oil the winch');
    const more = item.locator(':scope > .bullet-tools .bullet-more');
    expect((await more.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(button(item, 'Edit')).toBeHidden();
    await more.tap();
    const menu = await item.locator('.bullet-menu').boundingBox();
    const next = await row(page, 'Mend the net').boundingBox();
    expect((menu?.y ?? 0) + (menu?.height ?? 0)).toBeLessThanOrEqual(next?.y ?? 0);
    await button(item, 'Edit').tap();
    await expect(page.locator('.bullet-editor-head')).toContainText('Saves to Bell Quay.md');
    await button(page, 'Cancel').tap();
    await expect(more).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await wiki.history()).toEqual([]);
  });
});

test('the message after a save undoes it, then redoes and undoes it again', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  const original = await wiki.read(quay);
  await button(page, '+ Add a bullet').click();
  await draft(page).fill('First in');
  await send(page, () => draft(page).press('Enter'));
  await draft(page).press('Escape');
  const added = await wiki.read(quay);
  const message = page.locator('#toast');
  await expect(message).toContainText('Undo puts the whole file back.');
  for (const press of ['Undo', 'Redo', 'Undo']) {
    const text = press === 'Undo' ? original : added;
    await put(page, 'undo', () => button(message, press).click());
    await expect(message).toContainText(press === 'Undo' ? 'Undone.' : 'Redone.');
    await expect(row(page, 'First in')).toHaveCount(text === added ? 1 : 0);
    expect(await wiki.read(quay)).toBe(text);
  }
  await expect(button(message, 'Redo')).toBeVisible();
});

test('a refusal replaces an earlier Saved message, says Not saved and stays put', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  await button(page, '+ Add a bullet').click();
  await draft(page).fill('First in');
  await send(page, () => draft(page).press('Enter'));
  const message = page.locator('#toast');
  await expect(message).toContainText('Saved to Bell Quay.md');
  await expect(button(message, 'Undo')).toBeVisible();
  await draft(page).press('Escape');
  await wiki.outside(quay, text => text.replace('Oil the winch', 'Grease it'), false);
  await openTools(row(page, 'Oil the winch'));
  await button(row(page, 'Oil the winch'), 'Delete').click();
  await send(page, () => button(page, 'Delete it from the note?').click(), 409);
  await expect(message).toHaveRole('alert');
  await expect(message).toContainText(/^Not saved\./);
  await expect(message).not.toContainText('Saved to');
  await button(message, 'Close this message').click();
  await expect(message).toBeHidden();
});

test('a slow save says Saving, and a stranded draft can be copied', async ({ page, context, wiki }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openLive(page, '/n/' + quay);
  await openTools(row(page, 'Patch the stair'));
  await button(row(page, 'Patch the stair'), 'Edit').click();
  await draft(page).fill('Private draft');
  await wiki.outside(quay, text => text.replace('- Patch the stair', '- Patch the stair\n- Patch the stair'));
  await button(page, '+ Add a bullet').click();
  await draft(page).last().fill('New nets');
  const slow = gate();
  await page.route('**/api/note-bullet', async route => { await slow.wait; await route.continue(); });
  await send(page, async () => {
    await draft(page).last().press('Enter');
    await expect(page.locator('#toast')).toHaveText('Saving…');
    await expect(page.locator('.bullet-editor [data-save]').last()).toHaveText('Saving…');
    slow.release();
  });
  const kept = page.locator('.stranded');
  await expect(kept).toContainText('Unsaved bullet from Bell Quay.md.');
  await button(kept, 'Copy text').click();
  await expect(button(kept, 'Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Private draft');
});
