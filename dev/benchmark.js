import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Vault } from '../lib/vault.js';
import { currentTargets } from '../lib/targets.js';
import { editNoteLine, editMilestone, readSource, writeSource } from '../lib/edits.js';
import { indexView, dayView } from '../lib/views.js';
import { search } from '../lib/search.js';
import { dataset, profiles } from './dataset.js';
import { temporaryFiles } from './fixtures.js';
import { summary, timings } from './statistics.js';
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
const markdown = Object.keys(files).filter(p => p.endsWith('.md'));
const machine = { node: process.version, os: os.platform(), release: os.release(), arch: os.arch(),
  cpu: os.cpus()[0]?.model, cores: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30) };

/** One fresh temporary tree and model per trial. Disk caches are NOT flushed. */
async function trial() {
  const { root, cleanup } = await temporaryFiles(files);
  try {
    global.gc?.();
    /** @type {Record<string, number>} */
    const ms = {};
    /** @template T @param {string} key @param {() => T} job */
    async function time(key, job) {
      const start = performance.now();
      const result = await job();
      ms[key] = performance.now() - start;
      return result;
    }
    /** @param {string} prefix */
    function stages(prefix) {
      let last = performance.now();
      return (/** @type {string} */ stage) => {
        const now = performance.now();
        ms[prefix + '.' + stage] = now - last;
        last = now;
      };
    }

    const v = await time('fresh', async () => {
      const vault = new Vault(root, settings);
      vault.onStage = stages('fresh');
      await vault.refresh();
      vault.onStage = undefined;
      return vault;
    });
    assert.equal(v.notes.size, markdown.length + 1);
    assert.deepEqual(v.readErrors, []);
    assert.deepEqual(v.magic?.issues, []);
    assert.deepEqual([...v.notes.values()].flatMap(n => n.warnings), []);
    assert.equal(v.cast.people.length, v.magic?.people.length);
    const notes = [...v.notes.values()];
    const counts = {
      markdown: markdown.length, bytes: Object.entries(files).reduce((n, [p, file]) => p.endsWith('.md') ? n + Buffer.byteLength(file) : n, 0),
      characters: v.cast.people.length, abilities: v.magic.abilities.length, relationships: v.cast.relationships.length,
      gaps: v.cast.gaps.length, milestones: v.magic.people.reduce((n, p) => n + p.milestones.length, 0),
      links: notes.reduce((n, p) => n + p.refs.filter(r => r.kind === 'link').length, 0),
      mentions: notes.reduce((n, p) => n + p.refs.filter(r => r.kind === 'mention').length, 0),
      tasks: v.tasks.length,
    };
    global.gc?.();
    const memory = process.memoryUsage();
    assert.equal((await time('unchanged', () => v.refresh())).changed.length, 0);
    const logs = markdown.filter(p => p.startsWith('Journeys/'));
    assert.ok(logs[1]);
    await appendFile(path.join(root, logs[1]), '\nA skiff returned.\n');
    v.onStage = stages('one');
    assert.equal((await time('one', () => v.refresh())).changed.length, 1);
    v.onStage = undefined;
    await Promise.all(logs.slice(0, 5).map(p => appendFile(path.join(root, p), '\n[[Bell Quay]] at dusk.\n')));
    assert.equal((await time('five', () => v.refresh())).changed.length, 5);

    await time('rebuild', () => v.build());
    await time('indexJSON', () => JSON.stringify(indexView(v)));
    const world = await time('worldJSON', () => JSON.stringify({ magic: v.magic, cast: v.cast, boot: v.boot, version: v.version }));
    await time('day', () => dayView(v, 90));
    await time('search', () => search(v, 'lantern'));
    await time('resolve1000', () => {
      for (let i = 0; i < 1000; i++) {
        const file = markdown[i % markdown.length];
        assert.ok(file);
        v.resolveId(path.basename(file, '.md'));
      }
    });
    const id = 'Coast/East/Bell Quay';
    const target = [...currentTargets(v, id, v.bodies.get(id) ?? '').values()].find(t => t.raw === '- Oil the winch');
    assert.ok(target);
    // Structured PUTs refresh their inputs before calling the writer.
    const bullet = await time('bullet', async () => {
      await v.refresh();
      return editNoteLine(v, id, 'edit', target.at, target.raw, 'Grease the winch', target.scope, target.block);
    });
    const milestone = await time('milestone', async () => {
      await v.refresh();
      return editMilestone(v, 'Characters/Watch/Teo Mallow', { action: 'add', day: 181, words: 'Green around 7%.' });
    });
    const source = await readSource(v, 'Salt Choir');
    assert.ok(source?.text);
    const full = await time('source', () => writeSource(v, source.id, source.text + '\nA new tide.\n', source.rev));
    for (const result of [bullet, milestone, full]) {
      assert.equal(result.status, 'saved');
      assert.ok('change' in result && result.change && !result.warning);
    }
    assert.equal((await time('recent3', () => v.recentChanges())).length, 3);
    assert.ok('change' in full && full.change);
    const change = full.change;
    assert.equal((await time('undo', () => v.undoChange(change))).status, 'saved');
    assert.equal((await readSource(v, source.id))?.text, source.text);
    // Older snapshots of the same note isolate metadata cost without 47 extra rebuilds.
    // The undo above left a record of its own.
    for (let i = 0; i < 47; i++) {
      const name = await v.history.add({ ...source, label: 'Prior tide', before: 'Older tide ' + i, afterRev: source.rev });
      assert.ok(name);
      await v.history.publish(name);
    }
    assert.equal((await time('recent50', () => v.recentChanges())).length, 50);
    return { counts: { ...counts, worldBytes: Buffer.byteLength(world) }, memory, ms };
  } finally {
    await cleanup();
  }
}

/** @type {Awaited<ReturnType<typeof trial>>[]} */
const samples = [];
for (let i = -warmup; i < runs; i++) {
  console.error(`${profile} ${i < 0 ? 'warmup' : 'sample'} ${i < 0 ? warmup + i + 1 : i + 1}`);
  const result = await trial();
  if (i >= 0) samples.push(result);
}
assert.ok(samples[0]);
const milliseconds = timings(samples);
const heapMiB = summary(samples.map(s => s.memory.heapUsed / 2 ** 20));
const report = { format: 1, at: new Date().toISOString(), machine, profile, seed, runs, warmup, counts: samples[0].counts, heapMiB, milliseconds };
if (values.json) console.log(JSON.stringify({ ...report, samples }, null, 2));
else {
  console.log({ ...report, milliseconds: 'below' });
  console.table(Object.fromEntries(Object.entries(milliseconds).map(([key, row]) => [key,
    Object.fromEntries(Object.entries(row).map(([stat, value]) => [stat, +value.toFixed(2)]))])));
}
