import { test, expect, quay, openLive, button, put } from './fixtures.js';

test('eight open tabs still load, save and all hear about changes', async ({ page, context, wiki }) => {
  test.setTimeout(90_000);
  const tabs = [page];
  for (let i = 1; i < 8; i++) tabs.push(await context.newPage());
  for (const tab of tabs) {
    await tab.goto('/n/' + quay, { timeout: 8000 });
    await expect(tab.locator('.prose')).toBeVisible();
  }
  const status = await page.evaluate(async id =>
    (await fetch('/api/source?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(4000) })).status, quay);
  expect(status).toBe(200);

  await wiki.outside(quay, text => text + '\nHeard in every tab.\n');
  for (const tab of tabs) {
    await tab.bringToFront();
    await expect(tab.locator('.prose')).toContainText('Heard in every tab.');
  }

  // Whichever tab closes, including the first, the others keep hearing.
  await page.close();
  await wiki.outside(quay, text => text + '\nAfter the first closed.\n');
  for (const tab of tabs.slice(1)) await expect(tab.locator('.prose')).toContainText('After the first closed.');

  const last = tabs[7];
  if (!last) throw Error('Missing tab');
  await last.goto('/edit/' + quay);
  const source = last.getByRole('textbox', { name: 'Text of Bell Quay' });
  await source.fill((await source.inputValue()) + '\nSaved with many tabs open.\n');
  await put(last, 'source', () => button(last, 'Save').click());
  expect(await wiki.read(quay)).toContain('Saved with many tabs open.');
});

test('without shared workers, a hidden tab lets go of live updates and catches up when shown', async ({ page, wiki }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'SharedWorker'); });
  await openLive(page, '/n/' + quay);
  /** @param {DocumentVisibilityState} state */
  const show = state => page.evaluate(state => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await show('hidden');
  await expect(page.locator('html')).not.toHaveAttribute('data-live');
  await wiki.outside(quay, text => text + '\nWhile hidden.\n');
  await show('visible');
  await expect(page.locator('.prose')).toContainText('While hidden.');
});

test('if the shared worker can’t load, the tab listens for itself', async ({ page, wiki }) => {
  await page.addInitScript(() => {
    const Real = SharedWorker;
    Reflect.set(window, 'SharedWorker', function missing() { return new Real('/not-there.js', { type: 'module' }); });
  });
  await openLive(page, '/n/' + quay);
  await wiki.outside(quay, text => text + '\nWithout the worker.\n');
  await expect(page.locator('.prose')).toContainText('Without the worker.');
});

test('a tab opened later hears changes made after a restart', async ({ page, context, wiki }) => {
  await openLive(page, '/n/' + quay);
  const later = await context.newPage();
  await openLive(later, '/n/' + quay);
  wiki.server.closeClients();
  await wiki.outside(quay, text => text + '\nWhile disconnected.\n');
  for (const tab of [page, later]) {
    await expect(tab.locator('.prose')).toContainText('While disconnected.', { timeout: 15_000 });
  }
});

test.describe('reading over the network', () => {
  test.use({ reader: true });
  test('eight readers on plain HTTP can all load', async ({ page, context }) => {
    const tabs = [page];
    for (let i = 1; i < 8; i++) tabs.push(await context.newPage());
    for (const tab of tabs) {
      await tab.goto('/n/' + quay, { timeout: 8000 });
      await expect(tab.locator('html[data-live]')).toBeAttached();
    }
    expect(await page.evaluate(() => isSecureContext)).toBe(false);
  });
});
