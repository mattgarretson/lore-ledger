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
/** The sidebar, as it stands on a wide screen. @param {Page} page */
export const rail = page => page.locator('.gu-app__side');
/** One page's link in the sidebar. Some say how many after their name, and what needs fixing before it. @param {Page} page @param {string} label */
export const side = (page, label) => rail(page).getByRole('link', { name: new RegExp('^(\\d+ issues? to fix )?' + label + '( \\d+)?$') });
/** A note's own link among the source notes, whether or not its folder is open. @param {Page} page @param {string} id */
export const treeNote = (page, id) => rail(page).locator(`a[href="/n/${id.split('/').map(encodeURIComponent).join('/')}"]`);
/** What the wiki says after doing something, and a warning, which stays beside it. @param {Page} page */
export const message = page => page.locator('.gu-toast:not([data-leaving], [data-tone="warning"])');
/** @param {Page} page */
export const warning = page => page.locator('.gu-toast[data-tone="warning"]:not([data-leaving])');
/** The button that opens a bullet's own menu. @param {import('@playwright/test').Locator} row */
export const bulletMenu = row => row.locator(':scope > .bullet-tools button[aria-haspopup="menu"]');
/** @param {Root} root @param {string|RegExp} name */
export const menuItem = (root, name) => root.getByRole('menuitem', { name, exact: true });
/** A menu unrolls as it opens, and what hasn't unrolled yet can't be pressed. Nobody's quick enough to
 * try, except a test. @param {Page | import('@playwright/test').Locator} root @param {string} name */
const pick = async (root, name) => {
  await root.getByRole('menu').evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished)));
  await menuItem(root, name).click();
};
/** Pick something from a bullet's menu. @param {import('@playwright/test').Locator} row @param {string} name */
export const bulletTool = async (row, name) => {
  await bulletMenu(row).click();
  await pick(row, name);
};
/** The path at the top of a page. @param {Page} page */
export const crumbs = page => page.getByRole('navigation', { name: 'Breadcrumb' });
/** The link in "On this page" that goes to a section. @param {Page} page @param {string} id */
export const outlineLink = (page, id) => page.locator(`.outline a[href="#${id}"]`);
/** How the pairs are shown on Colors. @param {Page} page @param {'Cards'|'List'|'Grid'} view */
export const showPairs = async (page, view) => {
  await page.getByRole('radio', { name: view, exact: true }).click();
  await expect(page.locator(`[data-pair-view="${view.toLowerCase()}"]`)).toBeVisible();
};
/** The pairs as a list, one row each. @param {Page} page */
export const pairRows = page => page.locator('[data-pair-view="list"] .gu-items > li:visible');
/** The New menu, and what it offers. @param {Page} page @param {string} kind */
export const startNew = async (page, kind = 'Something else') => {
  await button(page, 'New').click();
  await pick(page, kind);
};
/** A field by its exact label. One that has to be filled in has a star after its name.
 * @param {Root} root @param {string} name */
export const field = (root, name) => root.getByLabel(new RegExp(`^${name}( \\*)?$`));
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
