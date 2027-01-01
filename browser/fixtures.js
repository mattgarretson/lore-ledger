import { test as base, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from '../test/helpers.js';
import { world, settings } from '../dev/world.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {Page | import('@playwright/test').Locator} Root */
/** @typedef {Awaited<ReturnType<typeof tempWiki>>} Wiki */
/** @typedef {{files:Parameters<typeof tempWiki>[0], colorWords:Record<string,string>, reader:boolean, wiki:Wiki & {
 *   url:string, file:(id:string)=>string, read:(id:string)=>Promise<string>,
 *   outside:(id:string, change:(text:string)=>string, refresh?:boolean)=>Promise<string>,
 *   history:Wiki['vault']['history']['list']
 * }}} Fixtures */

export { expect };

/** A one-shot signal for holding a real response in flight. */
export function gate() {
  /** @type {() => void} */
  let release;
  /** @type {Promise<void>} */
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release: () => release() };
}
export const quay = 'Coast/East/Bell Quay';
export const mira = 'Characters/Watch/Mira Fen';
export const system = 'Canon/The Six Wells';
/** @param {Root} root @param {string|RegExp} name */
export const button = (root, name) => root.getByRole('button', { name, exact: true });
/** @param {Root} root @param {string|RegExp} name */
export const link = (root, name) => root.getByRole('link', { name, exact: true });
/** @param {Root} page @param {string|RegExp} name */
export const heading = (page, name) => page.getByRole('heading', { name, exact: true });
/** A character's page shows its editing controls, apart from adding, only in edit mode. It starts off,
 * and stays as it's left until the tab reloads.
 * @param {Page} page */
export const startEditing = async page => {
  await page.locator('[data-edit-mode][aria-pressed="false"]').click();
  await expect(page.locator('[data-edit-mode]')).toHaveAttribute('aria-pressed', 'true');
};

/** @type {ReturnType<typeof base.extend<Fixtures>>} */
export const test = base.extend({
  files: [world(), { option: true }],
  colorWords: [settings.colorWords, { option: true }],
  reader: [false, { option: true }],
  wiki: async ({ files, colorWords, reader }, use) => {
    const wiki = await tempWiki(files, { ...settings, colorWords, demo: true }, { host: '127.0.0.1', allowAnyHost: reader });
    try {
      /** @param {string} id */
      const file = id => {
        const note = wiki.vault.notes.get(id);
        if (!note) throw Error('Unknown fixture: ' + id);
        return path.join(wiki.root, note.path);
      };
      /** @param {string} id */
      const read = id => readFile(file(id), 'utf8');
      // Sync the real index explicitly so tests control when SSE fires.
      // With refresh=false the next save races the watcher, as on a phone edit.
      /** @param {string} id @param {(text:string)=>string} change */
      const outside = async (id, change, refresh = true) => {
        const text = change(await read(id));
        await writeFile(file(id), text);
        if (refresh) await wiki.vault.refresh();
        return text;
      };
      const url = reader ? wiki.base.replace('127.0.0.1', 'reader.test') : wiki.base;
      await use({ ...wiki, file, read, outside, url, history: () => wiki.vault.history.list() });
    } finally {
      await wiki.stop();
    }
  },
  baseURL: async ({ wiki }, use) => use(wiki.url),
  page: async ({ page }, use) => {
    /** @type {string[]} */
    const errors = [];
    page.context().on('weberror', event => errors.push(event.error().message));
    await use(page);
    expect(errors, 'uncaught browser exceptions').toEqual([]);
  },
});

// Wait for the first live hello before simulating an outside edit. It usually arrives through a
// shared worker, whose requests the page can't be asked about.
/** @param {Page} page @param {string} route */
export async function openLive(page, route) {
  await page.goto(route);
  await page.locator('html[data-live]').waitFor({ state: 'attached' });
}

/** Turn live updates off, before opening the page. One that lands after a read failed on purpose
 * reads again by itself, which takes away the button a test was about to press.
 * @param {Page} page */
export async function noLive(page) {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'SharedWorker'); });
  await page.route('**/api/events', route => route.abort());
}

/** Do something that saves, and check the answer. A page turns a second save away until it has
 * redrawn from the one before, and a slow machine can still be drawing when the test moves on.
 * @param {Page} page @param {string} route @param {()=>Promise<unknown>} act */
export async function put(page, route, act, status = 200) {
  // Not waitForFunction: it takes a promise as a yes, whatever the promise turns out to say.
  await expect.poll(() => page.evaluate(async () => (await import('/data.js')).isSaving()), { timeout: 15000 }).toBe(false);
  const reply = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/api/' + route));
  await act();
  const res = await reply;
  const body = await res.json();
  expect(res.status(), JSON.stringify(body)).toBe(status);
  return body;
}
