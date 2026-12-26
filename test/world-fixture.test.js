import test from 'node:test';
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { dayView } from '../lib/views.js';
import { dataset, profiles } from '../dev/dataset.js';
import { world, problems, settings } from '../dev/world.js';
import { tempVault } from './helpers.js';

async function load(t, files) {
  const { vault, cleanup } = await tempVault(files, settings);
  t.after(cleanup);
  assert.deepEqual(vault.readErrors, []);
  return vault;
}

test('Salt Choir reads without warnings and covers the climb, leads and timeline', async (t) => {
  const v = await load(t, world());
  const m = v.magic;
  assert.deepEqual([...v.notes.values()].flatMap(n => n.warnings), []);
  assert.deepEqual(m.issues, []);
  assert.equal(m.colors.length, 6);
  assert.ok(m.colors.every(c => c.max.length && c.wall.length && c.nature.length));
  assert.equal(m.ladder.steps.length, 10);
  assert.ok(Object.values(m.scale).every(Boolean));
  assert.deepEqual([m.pairs.length, m.triples.length, m.abilities.length, m.people.length], [15, 20, 11, 11]);
  assert.deepEqual(new Set(m.pairs.map(p => p.status)), new Set(['reviewed', 'on hold', 'unreviewed']));
  assert.deepEqual([m.pitches.length, m.questions.length, m.undecided.length], [2, 3, 2]);
  const now = name => m.people.find(p => p.title === name).now;
  assert.equal(now('Mira Fen').pairs[0].lead, 'Red');
  assert.equal(now('Senn Vale').pairs[0].lead, 'Blue');
  assert.ok(now('Senn Vale').atCeiling);
  assert.equal(now('Ada Rill').pairs[0].stage, 'fused');
  assert.equal(now('Jory Fennel').consolidating, 'first');
  assert.equal(now('Vey Moss').step, 7);
  assert.ok(now('Idra Sole').complete);
  assert.equal(dayView(v, null).day, 180);
  assert.ok(v.cast.relationships.length >= 4);
  assert.equal(v.tasks.length, 3);
  assert.match(v.notes.get('Crew.base').html, /Mira Fen/);
  assert.equal(v.calendar.periods.length, 3);
});

test('an embedded attachment is only wanted when missing', async (t) => {
  const v = await load(t, world());
  assert.match(v.notes.get('Coast/East/Bell Quay').html, /file\/Art\/tide-mark.svg/);
  assert.deepEqual([...v.wanted.keys()], ['The Seventh Buoy']);
  await unlink(path.join(v.root, 'Art/tide-mark.svg'));
  await v.refresh();
  assert.ok(v.wanted.has('tide-mark.svg'));
});

test('faults are opt-in and produce the intended parser diagnostics', async (t) => {
  const v = await load(t, problems());
  assert.match(v.magic.issues.join(' '), /two lines.*Two entries claim/);
  const drift = v.notes.get('Faults/Drift').warnings.join(' ');
  for (const text of ['Grey', 'listed twice', 'stops at three', 'soft cap', 'read as a milestone', 'already listed', 'start with a link']) {
    assert.ok(drift.includes(text), text);
  }
  assert.equal(v.notes.get('Faults/Bad gift').warnings.length, 2);
  assert.match(v.notes.get('Faults/Broken').warnings[0], /properties/);
  assert.ok(v.wanted.has('Missing Harmony'));
  assert.equal(v.byName.get('fog').length, 2);
  assert.ok(!v.mentions.map.has('Haze'));
});

test('all scales have the advertised Markdown count, and a seed reproduces the same corpus', async t => {
  for (const [size, n] of Object.entries(profiles)) {
    assert.equal(Object.keys(dataset(size)).filter(file => file.endsWith('.md')).length, n);
  }
  const files = dataset('small', 42);
  assert.deepEqual(dataset('small', 42), files);
  assert.notDeepEqual(dataset('small', 43), files);
  const v = await load(t, files);
  assert.deepEqual(v.magic.issues, []);
  assert.deepEqual([...v.wanted.keys()], ['The Seventh Buoy']);
  assert.ok(v.cast.people.length > 11);
});
