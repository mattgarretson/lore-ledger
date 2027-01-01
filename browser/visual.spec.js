import { test, expect, mira, quay, openLive, startEditing, button, message, bulletTool, menuItem, field as labelled } from './fixtures.js';

// Windows Chromium is the reference renderer. Other platforms still run the
// interaction and overflow assertions without comparing different system fonts.
test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });
test.beforeEach(async ({ wiki }) => { wiki.vault.name = 'Salt Choir'; });

/** @param {import('@playwright/test').Page} page @param {string} name */
async function capture(page, name) {
  await expect(page.locator('main')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.platform === 'win32') {
    // Compare the open form even when the reading view has also changed.
    await expect.soft(page).toHaveScreenshot(name + '.png', { animations: 'disabled', maxDiffPixelRatio: 0.001 });
  }
}

for (const [size, width, colorScheme] of /** @type {const} */ ([['desktop', 1366, 'light'], ['phone', 390, 'dark']])) {
  test.describe(size, () => {
    test.use({ viewport: { width, height: 844 }, colorScheme });

    test('character and open milestone form', async ({ page, wiki }) => {
      await wiki.outside(mira, text => text + '\n- [[Unwritten Gift]]. The shore lights up when the bells fall silent.\n');
      await page.goto('/n/' + mira);
      await expect(page.locator('[data-abilities] .wanted')).toBeVisible();
      await capture(page, size + '-character');
      await startEditing(page);
      await button(page, 'Add a milestone').click();
      const field = page.locator('[data-advancement]').getByLabel('What happened');
      await expect(field).toBeVisible();
      await field.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await capture(page, size + '-form');
    });

    test('source conflict with an unsaved draft', async ({ page, wiki }) => {
      await openLive(page, '/edit/' + quay);
      await page.getByRole('textbox', { name: 'Text of Bell Quay' }).fill('The bell rang twice.\n\nKeep this draft.');
      await wiki.outside(quay, () => 'An edit from another device.');
      await expect(button(page, 'Use the other version')).toBeVisible();
      await capture(page, size + '-conflict');
    });
  });
}

test('small screen with stale data, an empty section and a long missing link', async ({ page, wiki }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await wiki.outside(quay, () => '# Bell Quay\n\n## The crossing\n\n## Leads\n\n[[The last person to hear the bells before the tide returned]]');
  wiki.vault.readErrors = [{ path: 'Characters/Watch', message: 'EBUSY' }];
  await page.goto('/n/' + quay);
  await expect(page.locator('#read-warnings')).toBeVisible();
  await expect(page.locator('main h1')).toHaveText('Bell Quay');
  const missing = page.getByRole('link', { name: 'The last person to hear the bells before the tide returned' });
  await expect(missing).toHaveAccessibleDescription('Note not written yet');
  await expect(missing).toHaveCSS('text-decoration-style', 'dotted');
  // Past the way to the content, then along the top bar: the name, Search and New.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(button(page, 'Full menu')).toBeFocused();
  await capture(page, 'small-warning');
});

test('the saved theme takes precedence over the system and keeps an active draft intact', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/edit/' + quay);
  const field = page.getByRole('textbox', { name: 'Text of Bell Quay' });
  const toggle = button(page, 'Change theme');
  await expect(field).toHaveCSS('background-color', 'rgb(63, 64, 66)');
  await toggle.click();
  await expect(field).toHaveCSS('background-color', 'rgb(222, 222, 221)');
  await page.reload();
  await expect(field).toHaveCSS('background-color', 'rgb(222, 222, 221)');
  await field.fill('Keep this sentence.');
  await toggle.click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(field).toHaveCSS('background-color', 'rgb(63, 64, 66)');
  await expect(field).toHaveValue('Keep this sentence.');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Wide view')).toBeFocused();
  await page.keyboard.press('Tab');
  const save = button(page, 'Save');
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS('outline-width', '2px');
  await expect(save).toHaveCSS('outline-offset', '2px');
  await page.emulateMedia({ forcedColors: 'active' });
  // High contrast picks its own color for the ring, as long as there is one.
  await expect(save).toHaveCSS('outline-style', 'solid');
  await expect(save).toHaveCSS('outline-width', '2px');
});

test.describe('narrow touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 720 } });

  test('tables keep names legible and the milestone form fits the viewport', async ({ page }) => {
    await page.goto('/cast');
    const roster = page.locator('.cast-table');
    await expect(roster.getByRole('link', { name: 'Mira Fen' })).toBeVisible();
    expect(await roster.locator('tbody tr').first().evaluate(row => row.clientHeight)).toBeLessThan(120);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.goto('/n/' + mira);
    await startEditing(page);
    await button(page, 'Add a milestone').tap();
    const form = page.getByRole('form', { name: 'Milestone entry' });
    await expect(form.getByLabel('What happened')).toBeVisible();
    const controls = form.locator('select, input:not([type=checkbox]), button');
    for (const field of await controls.all()) {
      const bounds = await field.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      if (await field.evaluate(el => el.matches('input, select'))) {
        await expect(field).toHaveCSS('font-size', '16px');
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test.describe('the redesigned views', () => {
  test.use({ viewport: { width: 1366, height: 844 }, colorScheme: 'light' });

  test('a selected pair beside the grid', async ({ page }) => {
    await page.goto('/colors?pair=red%2Borange');
    await expect(page.locator('[data-pair-panel]')).toContainText('stores heat');
    await capture(page, 'pair-panel');
  });

  test('what happened on a day', async ({ page }) => {
    await page.goto('/day/180');
    await expect(page.locator('.day-summary')).toContainText('Second Sunrise');
    await capture(page, 'day-event');
  });

  test('two unfinished forms listed by Done editing', async ({ page }) => {
    await page.goto('/n/' + mira);
    await startEditing(page);
    await button(page, 'Add a milestone').click();
    await page.locator('[data-advancement]').getByRole('textbox').last().fill('At the bell.');
    await button(page, 'Add an ability').click();
    await labelled(page.locator('[data-abilities]'), 'Ability').selectOption('Abilities/Undertone');
    await page.locator('[data-edit-mode]').click();
    await expect(page.locator('[data-edit-note] button')).toHaveCount(2);
    await page.evaluate(() => scrollTo(0, 0));
    await capture(page, 'open-forms');
  });

  test('a refusal straight after a save', async ({ page, wiki }) => {
    await page.goto('/n/' + quay);
    await button(page, 'Add a bullet').click();
    const draft = page.locator('textarea[data-inline-edit]');
    await draft.fill('First in');
    await draft.press('Enter');
    await expect(message(page)).toContainText('Saved to Bell Quay.md');
    await draft.press('Escape');
    await wiki.outside(quay, text => text.replace('Oil the winch', 'Grease it'), false);
    const row = page.locator('li[data-text="Oil the winch"]');
    await row.hover();
    await bulletTool(row, 'Delete');
    await menuItem(page, 'Delete it from the note?').click();
    await expect(message(page)).toContainText('Not saved.');
    await page.mouse.move(0, 0);
    await capture(page, 'refusal');
  });
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });

  test('the pairs as a list', async ({ page }) => {
    await page.goto('/colors');
    await page.locator('[data-pair-view="list"]').scrollIntoViewIfNeeded();
    await capture(page, 'phone-pairs');
  });

  test('a cast member expanded', async ({ page }) => {
    await page.goto('/cast');
    await button(page, 'Details for Mira Fen').click();
    await page.locator('.cast-table tr', { hasText: 'Mira Fen' }).first().evaluate(row => row.scrollIntoView({ block: 'center' }));
    await page.mouse.move(0, 0);
    await capture(page, 'phone-cast-expanded');
  });
});

test.describe('a phone reading from another device', () => {
  test.use({ reader: true, viewport: { width: 390, height: 844 }, colorScheme: 'light' });

  test('a character, read only', async ({ page }) => {
    await page.goto('/n/' + mira);
    await expect(page.locator('#latest_standing')).toBeVisible();
    await expect(page.locator('[data-edit-mode]')).toHaveCount(0);
    await capture(page, 'phone-reader');
  });
});
