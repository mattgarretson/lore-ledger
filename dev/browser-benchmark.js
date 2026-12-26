// The only target is a new, private Salt Choir server. No watcher or persistent profile.
import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { tempWiki } from '../test/helpers.js';
import { dataset, profiles } from './dataset.js';
import { timings } from './statistics.js';
import { settings } from './world.js';

const { values } = parseArgs({ options: {
  size: { type: 'string', default: 'small' }, seed: { type: 'string', default: '731' },
  runs: { type: 'string', default: '3' }, warmup: { type: 'string', default: '1' },
  json: { type: 'boolean' },
} });
const runs = Number(values.runs), warmup = Number(values.warmup), seed = Number(values.seed);
if (!Object.hasOwn(profiles, values.size) || ![runs, warmup, seed].every(Number.isSafeInteger) || runs < 1 || warmup < 0) {
  throw Error('Use --size small|medium|large|stress --runs N --warmup N --seed N [--json]');
}
const profile = /** @type {keyof typeof profiles} */ (values.size);
const files = dataset(profile, seed);
const viewport = { width: 1366, height: 768 };
const browser = await chromium.launch({ headless: true });
const machine = { node: process.version, os: os.platform(), release: os.release(), arch: os.arch(),
  cpu: os.cpus()[0]?.model, cores: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30),
  chromium: browser.version(), viewport };

async function trial() {
  const wiki = await tempWiki(files, { ...settings, demo: true }, { host: '127.0.0.1' });
  try {
    assert.equal(wiki.vault.notes.size, profiles[profile] + 1);
    const page = await browser.newPage({ viewport });
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Time the parser/DOM setter only. No production instrumentation.
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      if (!descriptor?.set) throw Error('Missing HTML setter');
      const write = descriptor.set;
      Object.defineProperty(Element.prototype, 'innerHTML', { ...descriptor, set(value) {
        const start = performance.now();
        write.call(this, value);
        if (this.id === 'main' || this.id === 'sidebar') performance.measure(this.id, { start });
      } });
    });
    /** @type {Record<string, number>} */
    const ms = {};
    /** @type {Record<string, number>} */
    const counts = {};
    /** @param {string} key @param {string} selector @param {number} start */
    async function ready(key, selector, start) {
      await page.waitForFunction(s => document.querySelector(s), selector);
      const result = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const end = performance.now();
        return { end, dom: document.querySelectorAll('main *').length };
      });
      ms[key] = result.end - start;
      counts[key + 'Nodes'] = result.dom;
    }
    /** @param {string} key @param {string} link @param {string} selector */
    async function visit(key, link, selector) {
      const start = await page.evaluate(link => {
        const a = document.querySelector(link);
        if (!(a instanceof HTMLElement)) throw Error(link);
        const start = performance.now();
        a.click();
        return start;
      }, link);
      await ready(key, selector, start);
    }
    await page.goto(wiki.base);
    await ready('overview', '.home-grid', 0);
    await page.locator('html[data-live]').waitFor({ state: 'attached' });
    const initial = await page.evaluate(() => {
      const entries = /** @type {PerformanceResourceTiming[]} */ (performance.getEntriesByType('resource'));
      return entries.map(r => ({ path: new URL(r.name).pathname, bytes: r.encodedBodySize, duration: r.duration }));
    });
    counts.startupBytes = initial.reduce((sum, r) => sum + r.bytes, 0);
    for (const name of ['index', 'world']) {
      const r = initial.find(r => r.path === '/api/' + name);
      assert.ok(r?.bytes);
      counts[name + 'Bytes'] = r.bytes;
      ms[name + 'Resource'] = r.duration;
    }
    const mira = '[data-tree-note="Characters/Watch/Mira Fen"]';
    await visit('character', mira, '.character-page .status-card');
    await visit('colors', '[data-side=colors]', '.pair-cell');
    await visit('cachedCharacter', mira, '.character-page #advancement');
    await visit('cast', '[data-side=cast]', '.rel-matrix');
    await visit('open', '[data-side=open]', '.task-list');
    await visit('quay', '[data-tree-note="Coast/East/Bell Quay"]', 'li[data-text="Oil the winch"]');
    const file = path.join(wiki.root, 'Coast/East/Bell Quay.md');
    await appendFile(file, '\n## Another tide\n');
    const outsideAt = await page.evaluate(() => performance.now());
    const start = performance.now();
    await wiki.vault.refresh();
    ms.rebuild = performance.now() - start;
    await ready('external', '#another-tide', outsideAt);
    const saveAt = await page.evaluate(() => {
      const row = document.querySelector('li[data-text="Oil the winch"]');
      if (!row) throw Error('Missing fixture');
      /** @type {HTMLButtonElement} */ (row.querySelector('[data-nb=edit]')).click();
      const box = /** @type {HTMLTextAreaElement} */ (row.querySelector('textarea'));
      box.value = 'Grease the winch';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      const start = performance.now();
      /** @type {HTMLButtonElement} */ (row.querySelector('[data-save]')).click();
      return start;
    });
    await ready('save', 'li[data-text="Grease the winch"]', saveAt);
    assert.equal((await wiki.vault.history.list()).length, 1);
    await visit('timeline', '[data-side=day]', '.day-cards');
    await page.waitForURL(/\/day\/\d+$/);
    const oldCards = await page.locator('.day-cards').elementHandle();
    const changeAt = await page.evaluate(() => {
      const start = performance.now();
      /** @type {HTMLButtonElement} */ (document.querySelector('.day-jumps button')).click();
      return start;
    });
    await page.waitForFunction(old => !old.isConnected, oldCards);
    await ready('previousDay', '.day-cards', changeAt);
    const stats = await page.evaluate(() => {
      const entries = /** @type {PerformanceResourceTiming[]} */ (performance.getEntriesByType('resource'));
      const measures = performance.getEntriesByType('measure');
      return { paths: entries.map(r => new URL(r.name).pathname), measures: measures.map(m => [m.name, m.duration]) };
    });
    for (const key of ['main', 'sidebar']) {
      const draws = stats.measures.filter(([id]) => id === key);
      counts[key + 'Writes'] = draws.length;
      ms[key + 'HTML'] = draws.reduce((sum, [, duration]) => sum + Number(duration), 0);
    }
    for (const key of ['world', 'index', 'note', 'day']) counts[key + 'Reads'] = stats.paths.filter(p => p === '/api/' + key).length;
    // Separate parse diagnostic after the workflow, excluding transfer and text decoding.
    ms.parseWorld = await page.evaluate(async () => {
      const raw = await (await fetch('/api/world', { headers: { 'X-Wiki-View': 'summary' } })).text();
      const start = performance.now();
      const parsed = JSON.parse(raw);
      if (!parsed.cast) throw Error('Missing world');
      return performance.now() - start;
    });
    // Keep the original workflow and its request counters comparable. Probe
    // the review interfaces afterwards, without saving anything else.
    await visit('openForPick', '[data-side=open]', 'main a[href="/pick"]');
    await visit('pick', 'main a[href="/pick"]', '#pick-notes');
    const skipAt = await page.evaluate(() => performance.now());
    for (let i = 0; i < 5; i++) {
      const serial = await page.locator('#pick-notes').getAttribute('data-draft');
      await page.locator('[data-act=skip]').evaluate(b => { if (b instanceof HTMLButtonElement) b.click(); });
      await page.waitForFunction(old => {
        const next = document.querySelector('#pick-notes')?.getAttribute('data-draft');
        return next && next !== old;
      }, serial);
    }
    ms.fiveSkips = await page.evaluate(() => performance.now()) - skipAt;
    await visit('openForReview', '[data-side=open]', 'main a[href="/review"]');
    await visit('review', 'main a[href="/review"]', '#review-note');
    const probe = await page.evaluate(async () => {
      const start = performance.now();
      for (let i = 0; i < 30; i++) {
        const before = document.querySelector('.review-name')?.textContent;
        document.querySelector('[data-next]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await Promise.resolve();
        if (!before || before === document.querySelector('.review-name')?.textContent) throw Error('Card did not advance');
      }
      const switches = performance.now() - start;
      const box = document.querySelector('#review-note');
      if (!(box instanceof HTMLTextAreaElement)) throw Error('Missing review field');
      const typing = performance.now();
      for (let i = 0; i < 100; i++) {
        box.value += 'x';
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await Promise.resolve();
      }
      if (!box.isConnected || !box.value.endsWith('x'.repeat(100))) throw Error('Review field reset');
      return { switches, inputs: performance.now() - typing,
        tasks: performance.getEntriesByType('resource').filter(r => new URL(r.name).pathname === '/api/tasks').length };
    });
    ms.thirtyPairs = probe.switches;
    ms.hundredInputs = probe.inputs;
    counts.taskReads = probe.tasks;
    assert.equal((await wiki.vault.history.list()).length, 1);
    assert.deepEqual(errors, []);
    return { counts, ms };
  } finally {
    try { await Promise.all(browser.contexts().map(c => c.close())); }
    finally { await wiki.stop(); }
  }
}

/** @type {Awaited<ReturnType<typeof trial>>[]} */
const samples = [];
try {
  for (let i = -warmup; i < runs; i++) {
    console.error(profile, i < 0 ? 'warmup' : 'sample', i < 0 ? i + warmup + 1 : i + 1);
    const result = await trial();
    if (i >= 0) samples.push(result);
  }
} finally {
  await browser.close();
}
assert.ok(samples[0]);
const milliseconds = timings(samples);
const report = { format: 1, machine, profile, seed, runs, warmup, counts: samples[0].counts };
if (values.json) console.log(JSON.stringify({ ...report, milliseconds, samples }, null, 2));
else {
  console.log(report);
  console.table(milliseconds);
}
