// Small things a review of the redesign found: menus, outlines, messages and narrow screens.
import { test, expect, noLive, button, mira, quay, openLive, put, startEditing } from './fixtures.js';
import { world } from '../dev/world.js';

/** @typedef {import('@playwright/test').Page} Page */

/** @param {Page} page @param {string} words */
const row = (page, words) => page.locator('li[data-text="' + words + '"]');
/** @param {import('@playwright/test').Locator} item */
const openTools = async item => {
  await item.hover();
  await item.locator(':scope > .bullet-tools .bullet-more').click();
};

test('closing a bullet’s menu takes back a first press on Delete', async ({ page, wiki }) => {
  await page.goto('/n/' + quay);
  const item = row(page, 'Oil the winch');
  await openTools(item);
  await button(item, 'Delete').click();
  await expect(button(item, 'Delete it from the note?')).toBeVisible();
  await page.keyboard.press('Escape');
  await openTools(item);
  await expect(button(item, 'Delete')).toBeVisible();
  await expect(button(item, 'Delete it from the note?')).toHaveCount(0);
  expect(await wiki.history()).toEqual([]);
});

test.describe('a nested bullet in a list with blank lines', () => {
  const note = world()[quay + '.md'] + '\n## Loose\n\n- First net\n\n- Second net\n\n  - Small knot\n';
  test.use({ files: { ...world(), [quay + '.md']: note } });

  test('Cancel returns to that bullet, and the menu button adds no line', async ({ page }) => {
    await page.goto('/n/' + quay);
    const small = row(page, 'Small knot');
    await openTools(small);
    await button(small, 'Add below').click();
    await button(page, 'Cancel').click();
    await expect(small.locator(':scope > .bullet-tools .bullet-more')).toBeFocused();
    const first = row(page, 'First net');
    const words = await first.locator(':scope > p').boundingBox();
    const more = await first.locator('.bullet-more').boundingBox();
    expect(more?.y ?? Infinity).toBeLessThan((words?.y ?? 0) + (words?.height ?? 0));
  });
});

for (const [name, sections] of Object.entries({
  'level-one headings': '# Advancement\n\n- Day 12: First drink, Red.\n\n# Abilities\n\n- [[Glass Thread]]. A ring.\n',
  'one section inside the other': '## Abilities\n\n- [[Glass Thread]]. A ring.\n\n### Advancement\n\n- Day 12: First drink, Red.\n',
  'lowercase headings': '## advancement\n\n- Day 12: First drink, Red.\n\n## abilities\n\n- [[Glass Thread]]. A ring.\n',
})) {
  test.describe(name, () => {
    const story = 'A long story about the harbor and everyone who keeps it. '.repeat(20);
    test.use({ files: { ...world(), [mira + '.md']: `---\nType: Character\n---\n# Mira Fen\n\n${story}\n\n${sections}` } });

    test('each section is listed once and its link lands on the panel', async ({ page }) => {
      await page.goto('/n/' + mira);
      for (const list of [page.locator('.outline'), page.locator('.section-jumps')]) {
        for (const text of [/^advancement$/i, /^abilities$/i]) {
          const item = list.getByRole('link', { name: text });
          await expect(item).toHaveCount(1);
          const id = (await item.getAttribute('href'))?.slice(1);
          await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
        }
      }
    });
  });
}

test.describe('with no magic system', () => {
  const story = 'A long story about the harbor and everyone who keeps it. '.repeat(20);
  test.use({ files: { [mira + '.md']: `---\nType: Character\n---\n# Mira Fen\n\n${story}\n` }, colorWords: {} });

  test('a long page shows no empty Jump to row', async ({ page }) => {
    await page.goto('/n/' + mira);
    await expect(page.locator('h1')).toHaveText('Mira Fen');
    await expect(page.locator('.section-jumps')).toHaveCount(0);
  });
});

test.describe('a character with no colors', () => {
  test.use({ files: { ...world(), [mira + '.md']: '---\nType: Character\n---\n# Mira Fen\n' } });

  test('the hint follows edit mode', async ({ page }) => {
    await page.goto('/n/' + mira);
    const card = page.locator('.status-card');
    await expect(card).toContainText('Press Edit character');
    await startEditing(page);
    await expect(card).toContainText('Pick them below');
    await expect(card).not.toContainText('Press Edit character');
  });
});

test.describe('a form that couldn’t be put back', () => {
  test.use({ files: { ...world(), [mira + '.md']: '---\nType: Character\n---\n# Mira Fen\n\n- Keeps a spare wick\n- Sleeps by the door\n' } });

  test('Done editing says what to do with it', async ({ page, wiki }) => {
    await openLive(page, '/n/' + mira);
    await startEditing(page);
    const item = row(page, 'Keeps a spare wick');
    await openTools(item);
    await button(item, 'Edit').click();
    await item.getByRole('textbox').fill('Half written');
    await wiki.outside(mira, text => text.replace('- Keeps a spare wick', '- Keeps a spare wick\n- Keeps a spare wick'));
    await button(page, '+ Add a bullet').click();
    const draft = page.locator('textarea[data-inline-edit]').last();
    await draft.fill('Something else');
    await put(page, 'note-bullet', () => draft.press('Enter'));
    await expect(page.locator('.stranded textarea')).toHaveValue('Half written');
    // Saving starts another empty bullet, which is nothing anyone typed.
    await page.locator('textarea[data-inline-edit]:not([readonly])').last().press('Escape');
    await page.locator('[data-edit-mode]').click();
    const note = page.locator('[data-edit-note]');
    await expect(note).toContainText('couldn’t be put back');
    await expect(note).not.toContainText('Save or cancel');
    await button(page.locator('.stranded'), 'Dismiss').click();
    await expect(note).toBeEmpty();
  });
});

test('a warning about a save stays through later messages and saves', async ({ page, wiki }) => {
  await noLive(page);
  await page.goto('/n/' + quay);
  await button(page, '+ Add a bullet').click();
  const draft = page.locator('textarea[data-inline-edit]');
  await draft.fill('Just once');
  await page.route('**/api/index', route => route.abort());
  await put(page, 'note-bullet', () => draft.press('Enter'));
  const warning = page.locator('#save-warning');
  await expect(warning).toContainText(/Saved.*reload/);
  await page.unroute('**/api/index');
  const item = row(page, 'Oil the winch');
  await openTools(item);
  await button(item, 'Edit').click();
  await draft.fill('Oil both winches');
  await put(page, 'note-bullet', () => draft.press('Enter'));
  await expect(page.locator('#toast')).toContainText('Saved to Bell Quay.md');
  await expect(warning).toContainText(/Saved.*reload/);
  await button(warning, 'Close this message').click();
  await expect(warning).toBeHidden();
  expect(await wiki.history()).toHaveLength(2);
});

test.describe('a long pair name on a phone', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  test('leaves room for what’s said about it', async ({ page }) => {
    await page.goto('/n/' + mira);
    const item = page.locator('.card-list li').first();
    await item.locator('.card-name').evaluate(el => { el.textContent = 'The Extraordinarily Longwinded Tidewater Lantern Pair'; });
    expect((await item.locator('.holder-note').boundingBox())?.width).toBeGreaterThan(110);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test('messages name the note: the one a color’s list is saved in, and one changed somewhere else', async ({ page, wiki }) => {
  await openLive(page, '/colors/red');
  const toast = page.locator('#toast');
  await button(page, '+ Add a bullet').first().click();
  const draft = page.locator('textarea[data-inline-edit]');
  await draft.fill('Warms the oil');
  await put(page, 'bullet', () => draft.press('Enter'));
  await expect(toast).toContainText('Saved to The Six Wells.md.');
  await openLive(page, '/');
  await wiki.outside(quay, text => text + '\nThe lamp is out.\n');
  await expect(toast).toHaveText(/^Bell Quay updated/);
});
