// Found by the review before the last checkpoint: covered boxes, spaced color names, held sizes
// and places lost on a redraw.
import { test, expect, button, link, quay, openLive, put } from './fixtures.js';
import { world, settings } from '../dev/world.js';

const system = 'Canon/The Six Wells';
/** @typedef {import('@playwright/test').Page} Page */

test('the pair panel says when unsaved text is waiting behind it', async ({ page, wiki }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await openLive(page, '/colors?pair=red%2Borange');
  const panel = page.locator('[data-pair-panel]');
  const row = panel.getByRole('listitem').filter({ hasText: 'salt pans' });
  await row.hover();
  await row.locator('.bullet-more').click();
  await button(row, 'Edit').click();
  await panel.locator('textarea').fill('Keep my words');
  await wiki.outside(system, text => text.split('\n').filter(line => !line.includes('salt pans')).join('\n'));
  await put(page, 'bullet', () => panel.locator('textarea').press('Enter'), 409);
  await button(panel, '+ Add a bullet').click();
  await panel.locator('textarea').last().fill('Another thing');
  await put(page, 'bullet', () => panel.locator('textarea').last().press('Enter'));
  const stranded = page.locator('.stranded');
  await expect(stranded.locator('textarea')).toHaveValue('Keep my words');
  await expect(panel.getByRole('alert').filter({ hasText: 'couldn’t be put back' })).toBeVisible();
  expect(await stranded.evaluate(el => el.hasAttribute('inert'))).toBe(true);
  // An empty box may have opened for the next bullet; it has nothing to lose.
  for (const box of await panel.locator('textarea').all()) await box.press('Escape');
  await button(panel, 'Close this to copy it').click();
  await expect(panel).toBeHidden();
  await expect(stranded.locator('textarea')).toBeFocused();
});

test.describe('color names with a space', () => {
  const files = Object.fromEntries(Object.entries(world()).map(([name, text]) => [name, text.replaceAll('Orange', 'Red Gold')]));
  const colorWords = { ...settings.colorWords, 'Red Gold': settings.colorWords.Orange ?? '' };
  delete (/** @type {Record<string, string>} */ (colorWords)).Orange;
  test.use({ files, colorWords });

  test('filter the pairs and triples, and get initials of their own', async ({ page }) => {
    await page.goto('/colors');
    await button(page, 'List').click();
    await page.getByLabel('Include').selectOption('Red Gold');
    await expect(page.locator('.pair-list li:visible')).toHaveCount(5);
    await page.getByLabel('Include').selectOption('Red');
    await expect(page.locator('.pair-list li:visible')).toHaveCount(5);
    await button(page.locator('.filter'), 'Red Gold').last().click();
    await expect(page.locator('.triple-list > li:visible')).toHaveCount(10);
    await page.goto('/cast');
    await expect(page.locator('.cast-roster [data-set-color="Red Gold"] .cast-initial').first()).toHaveText('Red G');
  });
});

test('letting go of the chart lets the day’s list show in full', async ({ page }) => {
  await page.goto('/day/12');
  const summary = page.getByRole('region', { name: 'What happened' });
  await button(summary, /Show all/).click();
  await page.getByRole('spinbutton').fill('13');
  await expect(summary).toContainText('Nothing is recorded');
  const chart = await page.locator('.day-chart svg').boundingBox();
  const marker = await page.locator('.day-marker line').boundingBox();
  if (!chart || !marker) throw Error('Missing chart');
  await page.mouse.move(marker.x, chart.y + 60);
  await page.mouse.down();
  // Drag back to Day 12 and let its events arrive before letting go.
  const perDay = (marker.x - (await page.locator('.day-tick').first().evaluate(el => el.getBoundingClientRect().x + el.getBoundingClientRect().width / 2))) / 13;
  await page.mouse.move(marker.x - perDay, chart.y + 60);
  await expect(summary).not.toContainText('Updating');
  await expect(summary).not.toContainText('Nothing is recorded');
  await page.mouse.up();
  await expect.poll(() => summary.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
});

test('a live change keeps the keyboard on Colors', async ({ page, wiki }) => {
  await openLive(page, '/colors');
  await button(page, 'List').click();
  await page.getByLabel('Include').focus();
  await wiki.outside(system, text => text.replace('stores heat', 'stores light'));
  await expect(page.locator('.pair-list [data-combo="red+orange"]')).toHaveCount(1);
  await expect(page.getByLabel('Include')).toBeFocused();
  await button(page, 'Grid').click();
  await page.locator('.matrix [data-combo="red+orange"]').first().click();
  const full = link(page.locator('[data-pair-panel]'), 'Full page');
  await full.focus();
  await wiki.outside(system, text => text.replace('stores light', 'stores warmth'));
  await expect(page.locator('[data-pair-panel]')).toContainText('stores warmth');
  await expect(full).toBeFocused();
});

test.describe('the cast on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a color change keeps both expanded rows and the keyboard in place', async ({ page }) => {
    await page.goto('/cast');
    await button(page, 'Details for Ada Rill').click();
    await button(page, 'Details for Mira Fen').click();
    const toggle = page.locator('[data-set-color="Green"][data-for$="Mira Fen"]');
    await toggle.focus();
    // The narrow save message takes up space above the page. Check the button on screen.
    const before = await toggle.evaluate(el => el.getBoundingClientRect().top);
    await put(page, 'colors', () => toggle.press('Enter'));
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toBeFocused();
    await expect(page.locator('.cast-details[aria-expanded="true"]')).toHaveCount(2);
    expect(Math.abs(await toggle.evaluate(el => el.getBoundingClientRect().top) - before)).toBeLessThan(1);
  });
});

test.describe('a very long name', () => {
  const name = 'Characters/Watch/' + 'Unbrokenlongname'.repeat(5);
  test.use({ files: { ...world(), [name + '.md']: '---\nType: Character\n---\n[[Mira Fen]] owes them a favor.\n' }, });

  test('wraps in the cast table and doesn’t widen a phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/cast');
    await expect(page.locator('.cast-roster')).toBeVisible();
    const name = page.locator('.cast-roster tbody .cast-name').filter({ hasText: 'Unbroken' });
    const details = button(page, /Details for Unbroken/);
    const box = await name.boundingBox();
    const buttonBox = await details.boundingBox();
    if (!box || !buttonBox) throw Error('Missing cast controls');
    expect(box.height).toBeGreaterThan(44);
    expect(box.x + box.width).toBeLessThan(buttonBox.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test('a note that only embeds a passage says so instead of showing an empty bar', async ({ page }) => {
  await page.goto('/n/' + quay);
  await expect(page.locator('.snippet').filter({ hasText: 'Shown inside this note' })).toHaveCount(1);
  for (const snippet of await page.locator('.snippet').all()) expect((await snippet.innerText()).trim()).not.toBe('');
});
