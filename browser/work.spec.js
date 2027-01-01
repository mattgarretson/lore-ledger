// The work pages: Open items, pair review, Finished, Notes to write and Recent changes.
import { test, expect, button, link, heading, put, quay } from './fixtures.js';

test('Open items keeps decisions and unchecked tasks apart', async ({ page }) => {
  await page.goto('/open');
  await expect(heading(page, 'Decisions still to make')).toBeVisible();
  await expect(heading(page, 'Unchecked tasks')).toBeVisible();
  await expect(link(page, 'Give me a random one')).toBeVisible();
  await expect(link(page, 'Finished')).toBeVisible();
});

test('review keeps the evidence beside the pair and can jump to the verdict', async ({ page, wiki }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/review?pair=red%2Bblue');
  await expect(page.getByText('Opened by name. It isn’t in the not reviewed pile.')).toBeVisible();
  const [left, right] = await page.locator('.review-card .halves').first().locator(':scope > *').evaluateAll(cols => cols.map(c => c.getBoundingClientRect().x));
  expect(right).toBeGreaterThan(left ?? Infinity);
  await button(page, 'Go to the verdict ↓').click();
  await expect(page.getByLabel('Note on this review')).toBeFocused();
  await expect(page.getByLabel('Note on this review')).toBeInViewport();
  expect(await wiki.history()).toEqual([]);
});

test('after a verdict, Undo says what it puts back', async ({ page }) => {
  await page.goto('/review');
  await put(page, 'pair', () => button(page, 'Put on hold').click());
  await expect(page.locator('.pick-undo')).toContainText('It restores that pair’s verdict and note, nothing else.');
});

test('Finished jumps between done and set aside', async ({ page }) => {
  await page.goto('/archive');
  await link(page, /^Don’t care \(\d+\)$/).click();
  await expect(heading(page, 'Don’t care')).toBeInViewport();
});

test('a note to write links to each place that asks for it', async ({ page }) => {
  await page.goto('/wanted');
  await link(page.locator('.wanted-rows'), 'Salt Choir').click();
  await expect(heading(page, 'Salt Choir')).toBeVisible();
});

test('Recent changes explains Undo and Redo and says which can’t be undone', async ({ page, wiki }) => {
  await page.goto('/changes');
  await expect(heading(page, 'No changes yet')).toBeVisible();
  await expect(page.getByText('Saves made here will be listed.')).toBeVisible();
  await page.goto('/n/' + quay);
  await button(page, 'Add a bullet').click();
  await page.locator('textarea[data-inline-edit]').fill('One more net');
  await put(page, 'note-bullet', () => page.locator('textarea[data-inline-edit]').press('Enter'));
  await page.goto('/changes');
  await expect(page.locator('.undo-note')).toContainText('Redo brings that change back');
  await expect(button(page, 'Undo')).toBeVisible();
  await wiki.outside(quay, text => text.replace('One more net', 'Changed on the phone'));
  await page.reload();
  await expect(page.locator('.no-undo')).toHaveText('Can’t be undone now');
  await expect(button(page, 'Undo')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 720 } });
  for (const route of ['/open', '/review', '/pick', '/archive', '/wanted', '/changes']) {
    test(`${route} fits`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });
  }
});
