import { test, expect, button, openLive, put, system } from './fixtures.js';

const ledger = 'Log/Watch ledger';
/** @param {import('@playwright/test').Page} page */
const notes = page => page.getByLabel('Review notes');
/** @param {import('@playwright/test').Page} page */
const verdict = page => page.getByLabel('Note on this review');
const review = '/review?pair=red%2Borange';

test('review notes, status-only edits, Reopen and clearing preserve the surrounding ledger', async ({ page, wiki }) => {
  await openLive(page, '/pick');
  const original = await wiki.read(ledger);
  /** @param {string} label */
  const act = label => put(page, 'task', () => button(page, label).click());
  await expect(notes(page)).toHaveValue('Compare the dawn list.');
  await notes(page).fill('First light\nAsk the pilot');
  await act('Another one');
  const edited = original.replace('Compare the dawn list.', 'First light\n  - Review: Ask the pilot');
  expect(await wiki.read(ledger)).toBe(edited);
  await expect(notes(page)).toHaveValue('First light\nAsk the pilot');
  const latest = await wiki.outside(ledger, text => text.replace('First light', 'Phone'));
  await act('Mark done');
  await expect(button(page, 'Reopen')).toBeVisible();
  expect(await wiki.read(ledger)).toBe(latest.replace('[ ]', '[x]'));
  await act('Reopen');
  await expect(notes(page)).toHaveValue('Phone\nAsk the pilot');
  await notes(page).clear();
  await act('Don’t care');
  const cleared = original.replace('  - Review: Compare the dawn list.\n', '');
  expect(await wiki.read(ledger)).toBe(cleared.replace('[ ]', '[-]'));
  await act('Reopen');
  await expect(notes(page)).toHaveValue('');
  expect(await wiki.read(ledger)).toBe(cleared);
});

test('reviews with percent signs show them as text through Mark done, Finished and Reopen', async ({ page, wiki }) => {
  const original = await wiki.outside(ledger, text => text.replace('Compare the dawn list.',
    'Dawn %%private%% list.\n  - Review: Before %%hidden%% after.'));
  await page.goto('/pick');
  const reviews = page.locator('main .review-notes');
  await expect(reviews).toContainText('Before %%hidden%% after.');
  await expect(notes(page)).toHaveCount(0);
  await put(page, 'task', () => button(page, 'Mark done').click());
  await expect(button(page, 'Reopen')).toBeVisible();
  await page.goto('/archive');
  const row = page.locator('.archive-list > li').filter({ hasText: 'Dawn' });
  await expect(row).toContainText('Before %%hidden%% after.');
  await put(page, 'task', () => button(row, 'Reopen').click());
  expect(await wiki.read(ledger)).toBe(original);
});

test('a newer review note conflicts with a draft', async ({ page, wiki }) => {
  await openLive(page, '/pick');
  await notes(page).fill('My guess');
  const phone = await wiki.outside(ledger, text => text.replace('Compare the dawn list.', 'Already checked.'));
  await put(page, 'task', () => button(page, 'Mark done').click(), 409);
  await expect(notes(page)).toHaveAccessibleDescription(/changed somewhere else/);
  await expect(notes(page)).toHaveValue('My guess');
  expect(await wiki.read(ledger)).toBe(phone);
  expect(await wiki.history()).toEqual([]);
});

test('hold, undo only the verdict over unrelated prose, then mark reviewed', async ({ page, wiki }) => {
  await page.goto(review);
  const before = await wiki.read(system);
  await verdict(page).fill('Ask the guild.');
  await put(page, 'pair', () => button(page, 'Put on hold').click());
  await expect(button(page, 'Undo verdict')).toBeVisible();
  expect(await wiki.read(system)).toBe(before.replace('stores heat.', 'stores heat. (On hold. Ask the guild.)'));
  await wiki.outside(system, text => text + '\nMore prose.\n', false);
  await put(page, 'pair', () => button(page, 'Undo verdict').click());
  await expect(verdict(page)).toHaveValue('');
  expect(await wiki.read(system)).toBe(before + '\nMore prose.\n');
  await put(page, 'pair', () => button(page, 'Mark reviewed').click());
  await expect(page.getByText('Kiln marked reviewed.')).toBeVisible();
  expect(await wiki.read(system)).toContain('stores heat. (Reviewed.)');
  expect(await wiki.history()).toHaveLength(3);
});

test('a conflicting verdict leaves the draft and external decision alone', async ({ page, wiki }) => {
  await openLive(page, review);
  await verdict(page).fill('Mine');
  const phone = await wiki.outside(system, text => text.replace('stores heat.', 'stores heat. (Reviewed. Other.)'));
  await put(page, 'pair', () => button(page, 'Put on hold').click(), 409);
  await expect(verdict(page)).toHaveAccessibleDescription(/changed/);
  await expect(verdict(page)).toHaveValue('Mine');
  expect(await wiki.read(system)).toBe(phone);
  expect(await wiki.history()).toEqual([]);
});

test('pair wording keeps a newer verdict and all details', async ({ page, wiki }) => {
  await openLive(page, review);
  await button(page, 'Edit name and description').click();
  await page.getByLabel('What it becomes').fill('glass that sings.');
  const phone = await wiki.outside(system, text => text.replace('stores heat.', 'stores heat. (On hold. Check.)'));
  await put(page, 'pair-fields', () => button(page, 'Save').click());
  await page.goto('/combo/red+orange');
  await expect(page.getByText(/Glass that sings/i)).toBeVisible();
  expect(await wiki.read(system)).toBe(phone.replace('stores heat', 'sings'));
});
