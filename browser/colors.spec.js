// The Colors page: its key, the pairs as a list or a grid, the pair panel and the triple filter.
import { test, expect, button, link, heading, openLive, showPairs, pairRows } from './fixtures.js';

const panelOf = (/** @type {import('@playwright/test').Page} */ page) => page.locator('[data-pair-panel]');
const system = 'Canon/The Six Wells';

test('a wide screen starts on cards; every view shows each pair once and the list narrows by color', async ({ page, wiki }) => {
  await page.goto('/colors');
  await expect(page.locator('[data-pair-view="cards"] article:visible')).toHaveCount(15);
  await expect(page.locator('.color-key > li')).toHaveCount(6);
  await showPairs(page, 'Grid');
  await expect(page.locator('.matrix [data-combo]')).toHaveCount(15);
  await expect(pairRows(page)).toHaveCount(0);
  await showPairs(page, 'List');
  const rows = pairRows(page);
  await expect(rows).toHaveCount(15);
  await page.getByLabel('Include', { exact: true }).selectOption('Red');
  await expect(rows).toHaveCount(5);
  // Narrowing the pairs leaves the triples alone.
  await expect(page.locator('.triples > li:visible')).toHaveCount(20);
  expect(await wiki.history()).toEqual([]);
});

test('the list opens the same panel, and closing it returns to whichever view is showing', async ({ page }) => {
  await page.goto('/colors');
  await showPairs(page, 'List');
  const row = page.locator('[data-pair-view="list"] [data-combo="red+orange"]');
  await row.click();
  await expect(panelOf(page)).toContainText('stores heat');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(/pair=red%2Borange/);
  await showPairs(page, 'Grid');
  await expect(panelOf(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panelOf(page)).toBeHidden();
  await expect(page.locator('.matrix [data-combo="red+orange"]').first()).toBeFocused();
});

test('the view, color and filter someone chose survive a change made elsewhere', async ({ page, wiki }) => {
  await openLive(page, '/colors');
  await showPairs(page, 'List');
  await page.getByLabel('Include', { exact: true }).selectOption('Red');
  await wiki.outside(system, text => text.replace('stores heat', 'stores light'));
  await expect(page.locator('[data-pair-view="list"] [data-combo="red+orange"]')).toHaveCount(1);
  await page.locator('[data-pair-view="list"] [data-combo="red+orange"]').click();
  await expect(panelOf(page)).toContainText('stores light');
  await expect(pairRows(page)).toHaveCount(5);
  await expect(page.getByLabel('Include', { exact: true })).toHaveValue('Red');
});

test('an unsaved bullet keeps the panel open while the view and color change', async ({ page, wiki }) => {
  await page.goto('/colors?pair=red%2Borange');
  const panel = panelOf(page);
  await button(panel, 'Add a bullet').click();
  const draft = panel.locator('textarea');
  await draft.fill('Half written');
  await showPairs(page, 'List');
  await page.getByLabel('Include', { exact: true }).selectOption('Blue');
  await showPairs(page, 'Grid');
  await expect(draft).toHaveValue('Half written');
  await button(panel, 'Close').click();
  await expect(panel).toBeVisible();
  expect(await wiki.history()).toEqual([]);
});

test('a triple filter with nothing to show offers the way back', async ({ page }) => {
  await page.goto('/colors');
  for (const name of ['Red', 'Orange', 'Yellow', 'Green']) await button(page.locator('.filter'), name).click();
  await expect(page.getByText('No triple has all of those.')).toBeVisible();
  await button(page, 'Show all triples').click();
  await expect(page.locator('.triples > li:visible')).toHaveCount(20);
  await expect(page.getByText('No triple has all of those.')).toBeHidden();
});

test('a color page jumps to its sections', async ({ page }) => {
  await page.goto('/colors/red');
  await link(page.locator('.outline'), 'Triples').click();
  await expect(heading(page, 'Triples')).toBeInViewport();
});

test.describe('on a narrower window', () => {
  test.use({ viewport: { width: 1000, height: 800 } });

  test('the panel covers the page, which can’t be reached behind it', async ({ page }) => {
    await page.goto('/colors');
    await showPairs(page, 'Grid');
    const cell = page.locator('.matrix [data-combo="red+orange"]').first();
    await cell.click();
    await expect(panelOf(page)).toBeVisible();
    expect(await page.locator('.color-key').evaluate(el => el.hasAttribute('inert'))).toBe(true);
    await button(panelOf(page), 'Close').click();
    expect(await page.locator('.color-key').evaluate(el => el.hasAttribute('inert'))).toBe(false);
    await expect(cell).toBeFocused();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test('starts on the list, and the grid keeps its row names while it pans', async ({ page }) => {
    await page.goto('/colors');
    await expect(pairRows(page)).toHaveCount(15);
    await expect(page.locator('.matrix')).toBeHidden();
    await showPairs(page, 'Grid');
    const name = page.locator('.matrix tbody th').first();
    await name.scrollIntoViewIfNeeded();
    const before = (await name.boundingBox())?.x;
    await page.locator('.matrix .gu-table__scroll').evaluate(el => { el.scrollLeft = el.scrollWidth; });
    expect((await name.boundingBox())?.x).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('a long source name doesn’t widen the page', async ({ page }) => {
    await page.goto('/combo/red+orange+yellow');
    await expect(heading(page, 'Stained Glass')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
