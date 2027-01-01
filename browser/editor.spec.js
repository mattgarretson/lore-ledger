import { rename, writeFile } from 'node:fs/promises';
import { test, expect, quay, button, link, openLive, put, message } from './fixtures.js';

/** @param {import('@playwright/test').Page} page */
const editor = page => page.getByRole('textbox', { name: 'Text of Bell Quay' });
/** @param {import('@playwright/test').Page} page */
const save = page => button(page, 'Save');
/** @param {import('@playwright/test').Page} page */
const undo = page => button(page.getByRole('main'), 'Undo');
/** @param {import('@playwright/test').Page} page */
const redo = page => button(page.getByRole('main'), 'Redo');

test('keyboard save renders, publishes one backup, and Recent changes undoes and redoes exact bytes', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  await link(page, 'Edit source').click();
  const original = await wiki.read(quay);
  const next = original + '\n**Crossing closed**\n';
  await editor(page).fill(next);
  await put(page, 'source', async () => {
    await editor(page).press('Control+s');
    await editor(page).press('Control+s');
  });
  await expect(save(page)).toBeDisabled();
  expect(await wiki.read(quay)).toBe(next);
  expect(await wiki.history()).toHaveLength(1);
  await link(page, 'Close').click();
  await expect(page.getByText('Crossing closed')).toBeVisible();
  await link(page, 'Recent changes').click();
  await put(page, 'undo', () => undo(page).click());
  await expect(redo(page)).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  await expect(page.locator('.changes')).toContainText('undone just now');
  expect(await wiki.read(quay)).toBe(original);
  await put(page, 'undo', () => redo(page).click());
  await expect(undo(page)).toBeVisible();
  await expect(redo(page)).toHaveCount(0);
  expect(await wiki.read(quay)).toBe(next);
  expect(await wiki.history()).toHaveLength(1);
});

test('a stale Recent changes page cannot undo a phone edit', async ({ page, wiki }) => {
  await page.goto('/edit/' + quay);
  await editor(page).fill('Saved here.');
  await put(page, 'source', () => save(page).click());
  await link(page, 'Recent changes').click();
  await expect(undo(page)).toBeVisible();
  const phone = await wiki.outside(quay, text => text + ' Plus a new paragraph.', false);
  await put(page, 'undo', () => undo(page).click(), 409);
  await expect(undo(page)).toHaveCount(0);
  await expect(message(page)).toContainText('Not undone. That note has changed since');
  expect(await wiki.read(quay)).toBe(phone);
  expect(await wiki.history()).toHaveLength(1);
});

test('a stale Recent changes page cannot redo over a phone edit', async ({ page, wiki }) => {
  await page.goto('/edit/' + quay);
  await editor(page).fill('Saved here.');
  await put(page, 'source', () => save(page).click());
  await link(page, 'Recent changes').click();
  await put(page, 'undo', () => undo(page).click());
  await expect(redo(page)).toBeVisible();
  const phone = await wiki.outside(quay, text => text + ' Plus a new paragraph.', false);
  await put(page, 'undo', () => redo(page).click(), 409);
  await expect(message(page)).toContainText('Not redone. That note has changed since');
  await expect(page.locator('.no-undo')).toHaveText('Can’t be redone now');
  expect(await wiki.read(quay)).toBe(phone);
});

test('two tabs follow clean changes, keep drafts, and recheck the version chosen for overwrite', async ({ page, context, wiki }) => {
  await openLive(page, '/edit/' + quay);
  await wiki.outside(quay, () => 'First tide');
  await expect(editor(page)).toHaveValue('First tide');
  await editor(page).fill('Draft');
  const second = await context.newPage();
  await second.goto('/edit/' + quay);
  await editor(second).fill('Second tide');
  await put(second, 'source', () => save(second).click());
  await expect(page.getByRole('alert').filter({ hasText: 'changed somewhere else' })).toBeVisible();
  await expect(editor(page)).toHaveValue('Draft');
  // Both versions show at once, side by side, with the choices after them.
  const other = page.getByLabel('The other version of this note');
  await expect(other).toHaveValue('Second tide');
  await expect(other).toBeInViewport();
  await expect(other).toHaveAttribute('readonly', '');
  const left = await editor(page).boundingBox(), right = await other.boundingBox();
  expect(left?.y).toBe(right?.y);
  expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThan(right?.x ?? 0);
  await other.focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Save mine over it')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Use the other version')).toBeFocused();
  await wiki.outside(quay, () => 'Third tide', false);
  const overwrite = button(page, 'Save mine over it');
  await put(page, 'source', () => overwrite.click(), 409);
  await expect(other).toHaveValue('Third tide');
  expect(await wiki.read(quay)).toBe('Third tide');
  expect(await wiki.history()).toHaveLength(1);
  await button(page, 'Use the other version').click();
  await expect(editor(page)).toHaveValue('Third tide');
  await editor(page).fill('Final draft');
  await wiki.outside(quay, () => 'Fourth tide');
  await expect(overwrite).toBeVisible();
  await put(page, 'source', () => overwrite.click());
  await expect(editor(second)).toHaveValue('Final draft');
  expect(await wiki.read(quay)).toBe('Final draft');
});

test('a conflict leaves the cursor alone, and narrow screens stack the versions with a way between', async ({ page, wiki }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLive(page, '/edit/' + quay);
  await editor(page).fill('The bell rang twice.');
  await editor(page).evaluate(el => { if (el instanceof HTMLTextAreaElement) el.setSelectionRange(4, 8); });
  const node = await editor(page).elementHandle();
  await wiki.outside(quay, () => 'From the phone');
  const other = page.getByLabel('The other version of this note');
  await expect(other).toHaveValue('From the phone');
  await expect(editor(page)).toBeFocused();
  expect(await editor(page).evaluate((el, old) => el === old, node)).toBe(true);
  expect(await editor(page).evaluate(el => el instanceof HTMLTextAreaElement && [el.selectionStart, el.selectionEnd])).toEqual([4, 8]);
  expect((await other.boundingBox())?.y).toBeGreaterThan((await editor(page).boundingBox())?.y ?? 0);
  await button(page, 'Go to the other version').click();
  await expect(other).toBeFocused();
  await expect(other).toBeInViewport();
  await button(page, 'Back to your draft').click();
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue('The bell rang twice.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await wiki.read(quay)).toBe('From the phone');
});

test('Wide view widens the page without touching the draft', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/edit/' + quay);
  await editor(page).fill('Keep this.');
  const width = async () => (await editor(page).boundingBox())?.width ?? 0;
  const narrow = await width();
  await button(page, 'Wide view').click();
  await expect(button(page, 'Wide view')).toHaveAttribute('aria-pressed', 'true');
  expect(await width()).toBeGreaterThan(narrow + 100);
  await expect(editor(page)).toHaveValue('Keep this.');
  await expect(save(page)).toBeEnabled();
});

test('a renamed source disables saves, retains copyable text and guards navigation', async ({ page, wiki }) => {
  await openLive(page, '/edit/' + quay);
  await editor(page).fill('Keep this');
  const file = wiki.file(quay);
  await rename(file, file + '.moved.md');
  await wiki.vault.refresh();
  await expect(page.getByRole('alert').filter({ hasText: 'moved or deleted' })).toBeVisible();
  await expect(save(page)).toBeDisabled();
  page.once('dialog', dialog => dialog.dismiss());
  await link(page, 'Close').click();
  await expect(editor(page)).toHaveValue('Keep this');
  expect(await wiki.history()).toEqual([]);
});

test('connection and recovery failures leave the original file and draft intact', async ({ page, wiki }) => {
  await page.goto('/edit/' + quay);
  const before = await wiki.read(quay);
  await editor(page).fill('Not yet saved');
  await page.route('**/api/source', route => route.abort(), { times: 1 });
  await save(page).click();
  await expect(page.getByText(/couldn’t confirm the save/)).toBeVisible();
  await expect(editor(page)).toHaveValue('Not yet saved');
  expect(await wiki.read(quay)).toBe(before);
  // A real mkdir failure. Only this disposable vault is affected.
  await writeFile(wiki.vault.history.folder, 'occupied');
  await put(page, 'source', () => save(page).click(), 500);
  await expect(page.getByText(/recovery copy/)).toBeVisible();
  await expect(editor(page)).toHaveValue('Not yet saved');
  await expect(save(page)).toBeEnabled();
  expect(await wiki.read(quay)).toBe(before);
});

test.describe('opening the editor at a section', () => {
  const filler = Array.from({ length: 60 }, (_, i) => 'Filler ' + i + '.').join('\n\n');
  test.use({ colorWords: {}, files: {
    'Log.md': `---\nType: Log\nMood: calm\n---\n# Log\n\n${filler}\n\n\`\`\`\n## Tide\n\`\`\`\n\n## Tide\n\nfirst\n\n${filler}\n\n## The **bold** [[Log|part]] ##\n\nbold\n\n## Tide\n\nsecond\n`,
  } });
  for (const [at, start] of [['tide', '## Tide\n\nfirst'], ['tide-2', '## Tide\n\nsecond'], ['the-bold-part', '## The **bold**']]) {
    test('the cursor starts at ' + at, async ({ page }) => {
      await page.goto('/edit/Log?at=' + at);
      const box = page.getByLabel('Text of Log');
      await expect.poll(() => box.evaluate((/** @type {HTMLTextAreaElement} */ el) => el.value.slice(el.selectionStart))).toMatch(new RegExp('^' + start?.replace(/[*[\]]/g, '\\$&')));
      expect(await box.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
    });
  }
});
