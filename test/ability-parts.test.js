// Writing an ability's Effects, Growth and Limitations, and someone's dated progress under an
// ability they use: the bytes, history and Undo, and that a refusal leaves the file alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { tempWiki } from './helpers.js';

const colorWords = { Red: '#a00', Blue: '#00a', Green: '#0a0', Purple: '#80a' };
const MAGIC = '# Magic\n\n## Solo Bounds\n\n### Red\n\n**Max**\n- Fire.\n\n## Pairs\n\n- **Red + Purple:** light in two places → Afterglow.\n';
const HUSH = '---\nType: Ability\nColors: [Purple]\n---\n# Hush\n\nMake a room go quiet.\n\n## Growth\n\n- At first: One voice.\n- At soft cap: A whole street.\n\n## Notes\n\nMine.\n';
const JORY = [
  '---', 'Type: Character', 'Colors: [Purple, Red]', '---', '# Jory', '',
  '## Advancement', '',
  '- Day 10: Drank Purple.', '- Day 30: Purple at soft cap.', '- Day 40: Drank Red.', '- Day 60: Red at soft cap.', '- Day 70: Built the Red + Purple dual system.', '',
  '## Abilities', '',
  '- Day 12: [[Hush]]. Shaky at first.',
  '    - Day 50: Steady now.',
  '    - Something she keeps in mind.',
  '- Day 75: [[Beacon]]',
  '',
  '## After', '', 'More.', '',
].join('\n');
const files = {
  'Magic.md': MAGIC,
  'Abilities/Hush.md': HUSH,
  'Abilities/Beacon.md': '---\nType: Ability\nColors: [Red, Purple]\nNeeds: fused\n---\n# Beacon\n\nLight a far tower.\n',
  'Abilities/Bend.md': '---\nType: Ability\nColors: [Red, Purple]\nNeeds: seasoning\nLed by: Purple\n---\nBend light.\n',
  'Jory.md': JORY,
};

/** @param {import('node:test').TestContext} t */
async function fixture(t) {
  const w = await tempWiki(files, { colorWords });
  t.after(w.stop);
  const read = (/** @type {string} */ rel) => fs.readFile(path.join(w.root, rel), 'utf8');
  /** @param {string} route @param {object} body @param {number} [status] */
  const send = async (route, body, status = 200) => {
    const res = await w.put(route, body);
    const reply = await res.json();
    assert.equal(res.status, status, JSON.stringify(reply));
    return reply;
  };
  return { ...w, read, send };
}

test('a new ability can start with its effects, growth and limitations', async (t) => {
  const w = await fixture(t);
  const made = await w.send('new-note', {
    name: 'Lampfall', folder: 'Abilities', type: 'Ability', colors: ['Purple'], needs: 'solo', ledBy: '', props: [], text: 'Every lamp goes dark.',
    parts: [
      { part: 'Effects', kind: 'Sight', text: 'The lamps turn purple first.' },
      { part: 'Effects', kind: ' Sound ', text: 'A  hum.' },
      { part: 'Growth', stage: 'past', percent: null, color: null, text: 'Holds all night.' },
      { part: 'Growth', stage: 'first', percent: null, color: null, text: 'One lamp.' },
      { part: 'Growth', stage: 'around', percent: 40, color: null, text: 'A whole room.' },
      { part: 'Limitations', text: 'Only indoors.' },
    ],
  });
  assert.equal(await w.read('Abilities/Lampfall.md'), [
    '---', 'Type: Ability', 'Colors: [Purple]', 'Needs: solo', '---', '# Lampfall', '', 'Every lamp goes dark.', '',
    '## Effects', '', '- Sight: The lamps turn purple first.', '- Sound: A hum.', '',
    '## Growth', '', '- At first: One lamp.', '- Around 40%: A whole room.', '- Past soft cap: Holds all night.', '',
    '## Limitations', '', '- Only indoors.', '',
  ].join('\n'));
  const lampfall = w.vault.magic?.abilities.find((a) => a.id === made.id);
  assert.deepEqual(lampfall?.growth.map((s) => s.label), ['At first', 'Around 40%', 'Past soft cap']);
  assert.deepEqual(w.vault.notes.get('Abilities/Lampfall')?.warnings, []);
});

test('a stage can follow one of the ability’s colors instead of their skill with it', async (t) => {
  const w = await fixture(t);
  await w.send('new-note', {
    name: 'Flare Bend', folder: 'Abilities', type: 'Ability', colors: ['Red', 'Purple'], needs: 'seasoning', ledBy: 'Red', props: [], text: '',
    parts: [
      { part: 'Growth', stage: 'around', percent: 20, color: 'Purple', text: 'A slight bend.' },
      { part: 'Growth', stage: 'first', percent: null, color: null, text: 'A spark.' },
    ],
  });
  assert.match(await w.read('Abilities/Flare Bend.md'), /## Growth\n\n- At first: A spark\.\n- Purple around 20%: A slight bend\.\n$/);
});

test('a new note with parts it can’t have is refused, and nothing is made', async (t) => {
  const w = await fixture(t);
  const base = { name: 'Lampfall', folder: 'Abilities', type: 'Ability', colors: ['Purple'], needs: 'solo', ledBy: '', props: [], text: '' };
  const refused = async (change, pattern) => {
    const reply = await w.send('new-note', { ...base, ...change }, 400);
    assert.match(reply.error, pattern);
  };
  await refused({ parts: [{ part: 'Effects', kind: 'Sight: bright', text: 'x' }] }, /kind of effect to a word or two/);
  await refused({ parts: [{ part: 'Effects', kind: 'Sight', text: '  ' }] }, /Write something/);
  await refused({ parts: [{ part: 'Growth', stage: 'around', percent: 100, color: null, text: 'x' }] }, /1 to 99/);
  await refused({ parts: [{ part: 'Growth', stage: 'first', percent: null, color: 'Red', text: 'x' }] }, /doesn’t use Red/);
  await refused({ parts: [{ part: 'Limitations', text: 'a %% b' }] }, /percent signs/);
  await refused({ type: 'Location', colors: [], needs: '', parts: [{ part: 'Limitations', text: 'x' }] }, /Only abilities/);
  await refused({ text: '## Growth\n\n- At first: mine', parts: [{ part: 'Growth', stage: 'past', percent: null, color: null, text: 'x' }] }, /its own Growth heading/);
  assert.equal(w.vault.notes.has('Abilities/Lampfall'), false);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('a line added from an ability’s page goes in its section, in order, and can be undone', async (t) => {
  const w = await fixture(t);
  const before = await w.read('Abilities/Hush.md');
  const added = await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Growth', stage: 'around', percent: 40, color: null, text: 'A whole room.' } });
  assert.match(await w.read('Abilities/Hush.md'), /- At first: One voice\.\n- Around 40%: A whole room\.\n- At soft cap: A whole street\.\n\n## Notes/);
  // A section that isn't there yet is made where the wiki keeps it: Effects before Growth.
  await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Effects', kind: 'Sound', text: 'A hum.' } });
  await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Limitations', text: 'Only indoors.' } });
  assert.equal(await w.read('Abilities/Hush.md'), [
    '---', 'Type: Ability', 'Colors: [Purple]', '---', '# Hush', '', 'Make a room go quiet.', '',
    '## Effects', '', '- Sound: A hum.', '',
    '## Growth', '', '- At first: One voice.', '- Around 40%: A whole room.', '- At soft cap: A whole street.', '',
    '## Limitations', '', '- Only indoors.', '',
    '## Notes', '', 'Mine.', '',
  ].join('\n'));
  const [last] = await w.vault.recentChanges();
  assert.equal(last?.label, 'Added to Limitations: Only indoors.');
  assert.ok(added.change);
  // Undo takes the latest away. The first can't be undone under newer changes to the same file.
  await w.send('undo', { change: last?.change });
  assert.doesNotMatch(await w.read('Abilities/Hush.md'), /Limitations/);
  assert.notEqual(await w.read('Abilities/Hush.md'), before);
});

test('adding to an ability is refused for a note that isn’t one, or a line that can’t be written', async (t) => {
  const w = await fixture(t);
  const before = await w.read('Abilities/Hush.md');
  await w.send('ability-part', { id: 'Jory', line: { part: 'Limitations', text: 'x' } }, 404);
  await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Growth', stage: 'first', percent: null, color: 'Red', text: 'x' } }, 400);
  await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Effects', kind: '', text: 'x' } }, 400);
  await w.send('ability-part', { id: 'Abilities/Hush', line: { part: 'Sideways', text: 'x' } }, 400);
  assert.equal(await w.read('Abilities/Hush.md'), before);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('a progress note goes under its ability, in day order, indented like the others', async (t) => {
  const w = await fixture(t);
  const hush = () => w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const target = (a) => ({ id: 'Jory', raw: a.raw, section: a.section, line: a.line });
  await w.send('ability-progress', { action: 'add', ...target(hush()), day: 25, approx: true, level: null, note: 'Down to  a soft hum.' });
  await w.send('ability-progress', { action: 'add', ...target(hush()), day: 60, approx: false, level: 40, note: 'Solid.' });
  assert.match(await w.read('Jory.md'), /- Day 12: \[\[Hush\]\]\. Shaky at first\.\n    - ~Day 25: Down to a soft hum\.\n    - Day 50: Steady now\.\n    - Day 60: Around 40%\. Solid\.\n    - Something she keeps in mind\.\n- Day 75: \[\[Beacon\]\]\n/);
  assert.deepEqual(hush()?.progress.map((p) => p.day), [25, 50, 60]);
  assert.equal(hush()?.level, 40, 'a level on any ability is their skill with it');

  // A fused ability's level, under an ability with no notes yet: indented like the note's other lists.
  const beacon = w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Beacon');
  await w.send('ability-progress', { action: 'add', ...target(beacon), day: 85, approx: false, level: 30, note: 'Keeps it lit.' });
  await w.send('ability-progress', { action: 'add', ...target(w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Beacon')), day: 95, approx: false, level: 'soft cap', note: '' });
  assert.match(await w.read('Jory.md'), /- Day 75: \[\[Beacon\]\]\n    - Day 85: Around 30%\. Keeps it lit\.\n    - Day 95: At soft cap\.\n\n## After/);
  assert.equal(w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Beacon')?.level, 85);
  const [last] = await w.vault.recentChanges();
  assert.equal(last?.label, 'Added progress: Day 95: At soft cap.');
  await w.send('undo', { change: last?.change });
  assert.doesNotMatch(await w.read('Jory.md'), /Day 95/);
});

test('a progress note that breaks a rule, or whose ability moved, is refused and changes nothing', async (t) => {
  const w = await fixture(t);
  const before = await w.read('Jory.md');
  const hush = w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const target = { id: 'Jory', raw: hush?.raw, section: hush?.section, line: hush?.line };
  const early = await w.send('ability-progress', { action: 'add', ...target, day: 5, approx: false, level: null, note: 'Before.' }, 409);
  assert.match(early.error, /comes before they picked it up on Day 12/);
  await w.send('ability-progress', { action: 'add', ...target, day: 20, approx: false, level: 100, note: '' }, 400);
  await w.send('ability-progress', { action: 'add', ...target, day: 20, approx: false, level: null, note: '' }, 400);
  await w.send('ability-progress', { action: 'add', ...target, day: 20, approx: false, level: null, note: 'Around 30%. Steadier.' }, 400);
  await w.send('ability-progress', { action: 'add', ...target, day: 20, approx: false, level: null, note: 'a %% b' }, 400);
  await w.send('ability-progress', { action: 'add', ...target, raw: '- Day 13: [[Hush]]. Shaky at first.', day: 20, approx: false, level: null, note: 'x' }, 409);
  assert.equal(await w.read('Jory.md'), before);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('a progress note can be changed in place, or moved with what’s under it when its day changes', async (t) => {
  const w = await fixture(t);
  const hush = () => w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const where = () => ({ id: 'Jory', raw: hush()?.raw, section: hush()?.section, line: hush()?.line });
  const note = (day) => hush()?.progress.find((p) => p.day === day);
  // Same day: rewritten where it is, keeping its indent.
  await w.send('ability-progress', { ...where(), action: 'edit', progress: { raw: note(50)?.raw, block: note(50)?.block }, day: 50, approx: false, level: 40, note: 'Calmer.' });
  assert.match(await w.read('Jory.md'), /- Day 12: \[\[Hush\]\]\. Shaky at first\.\n    - Day 50: Around 40%\. Calmer\.\n    - Something she keeps in mind\.\n/);
  // Give it something indented under it, then move it earlier: what's under it goes too.
  const text = (await w.read('Jory.md')).replace('    - Day 50: Around 40%. Calmer.\n', '    - Day 50: Around 40%. Calmer.\n        - Mostly at night.\n');
  await fs.writeFile(path.join(w.root, 'Jory.md'), text);
  await w.vault.refresh();
  await w.send('ability-progress', { ...where(), action: 'add', day: 20, approx: false, level: null, note: 'First try.' });
  await w.send('ability-progress', { ...where(), action: 'edit', progress: { raw: note(50)?.raw, block: note(50)?.block }, day: 15, approx: true, level: 40, note: 'Calmer.' });
  assert.match(await w.read('Jory.md'), /- Day 12: \[\[Hush\]\]\. Shaky at first\.\n    - ~Day 15: Around 40%\. Calmer\.\n        - Mostly at night\.\n    - Day 20: First try\.\n    - Something she keeps in mind\.\n- Day 75/);
  assert.equal(note(15)?.notesHtml.includes('Mostly at night.'), true);
  // The ability's own notes don't repeat the progress notes.
  assert.doesNotMatch(hush()?.notesHtml ?? '', /Calmer|First try/);
  assert.match(hush()?.notesHtml ?? '', /Something she keeps in mind/);
});

test('a progress note can be deleted, with what’s under it, and a flagged one can be taken out', async (t) => {
  const w = await fixture(t);
  const before = await w.read('Jory.md');
  const hush = () => w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const where = () => ({ id: 'Jory', raw: hush()?.raw, section: hush()?.section, line: hush()?.line });
  // A note written elsewhere from before she could use it: the page flags it, and deleting it fixes that.
  await fs.writeFile(path.join(w.root, 'Jory.md'), before.replace('    - Day 50: Steady now.\n', '    - Day 5: Around 21%.\n    - Day 50: Steady now.\n'));
  await w.vault.refresh();
  assert.equal(w.vault.magic?.people[0]?.problems.length, 1);
  const early = hush()?.progress.find((p) => p.day === 5);
  await w.send('ability-progress', { ...where(), action: 'remove', progress: { raw: early?.raw, block: early?.block } });
  assert.equal(await w.read('Jory.md'), before);
  assert.deepEqual(w.vault.magic?.people[0]?.problems, []);
  const [last] = await w.vault.recentChanges();
  assert.equal(last?.label, 'Removed progress: Day 5: Around 21%.');
});

test('changing or deleting a progress note that changed since the page showed it is refused', async (t) => {
  const w = await fixture(t);
  const hush = w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const where = { id: 'Jory', raw: hush?.raw, section: hush?.section, line: hush?.line };
  const note = hush?.progress.find((p) => p.day === 50);
  // Something was indented under it in the meantime, so deleting it would take more than was shown.
  await fs.writeFile(path.join(w.root, 'Jory.md'), JORY.replace('    - Day 50: Steady now.\n', '    - Day 50: Steady now.\n        - Added in Obsidian.\n'));
  await w.vault.refresh();
  const before = await w.read('Jory.md');
  await w.send('ability-progress', { ...where, action: 'remove', progress: { raw: note?.raw, block: note?.block } }, 409);
  await w.send('ability-progress', { ...where, action: 'edit', progress: { raw: note?.raw, block: note?.block }, day: 60, approx: false, level: null, note: 'x' }, 409);
  await w.send('ability-progress', { ...where, action: 'edit', progress: { raw: '    - Day 51: Not there.' }, day: 50, approx: false, level: null, note: 'x' }, 409);
  // Moving it before she could use the ability breaks a rule.
  const now = w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush')?.progress.find((p) => p.day === 50);
  const rule = await w.send('ability-progress', { ...where, action: 'edit', progress: { raw: now?.raw, block: now?.block }, day: 5, approx: false, level: null, note: 'Steady now.' }, 409);
  assert.match(rule.error, /comes before they picked it up/);
  await w.send('ability-progress', { ...where, action: 'edit', day: 50, approx: false, level: null, note: 'x' }, 400);
  assert.equal(await w.read('Jory.md'), before);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('how they learned it is written under the ability, changed in place, and taken out', async (t) => {
  const w = await fixture(t);
  const beacon = () => w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Beacon');
  const change = (learned, extra = {}) => w.send('ability', {
    id: 'Jory', action: 'edit', raw: beacon()?.raw, line: beacon()?.line, section: beacon()?.section, block: beacon()?.block,
    ability: 'Abilities/Beacon', day: 75, approx: false, note: '', learned, learnedWas: beacon()?.learnedHow?.raw, ...extra,
  });
  await change({ way: 'taught', who: 'Jory', firstTried: 72, approx: false, note: 'Three  nights of practice first.' });
  assert.match(await w.read('Jory.md'), /- Day 75: \[\[Beacon\]\]\n    - Learned: Taught by \[\[Jory\]\]\. First tried Day 72\. Three nights of practice first\.\n\n## After/);
  const how = beacon()?.learnedHow;
  assert.deepEqual([how?.way, how?.who?.id, how?.firstTried, how?.note], ['taught', 'Jory', 72, 'Three nights of practice first.']);
  // Not shown twice: it isn't one of the ability's other notes.
  assert.doesNotMatch(beacon()?.notesHtml ?? '', /Learned/);
  await change({ way: 'heard', who: null, firstTried: null, approx: false, note: '' });
  assert.match(await w.read('Jory.md'), /    - Learned: Worked it out after hearing of someone using it\.\n/);
  await change(null);
  assert.equal(await w.read('Jory.md'), JORY);
  assert.equal((await w.vault.recentChanges()).length, 3);
});

test('a first try after the day it worked, or before drinking its colors, is refused', async (t) => {
  const w = await fixture(t);
  const before = await w.read('Jory.md');
  const hush = w.vault.magic?.people[0]?.abilities.find((a) => a.name === 'Hush');
  const send = (learned, status) => w.send('ability', {
    id: 'Jory', action: 'edit', raw: hush?.raw, line: hush?.line, section: hush?.section, block: hush?.block,
    ability: 'Abilities/Hush', day: 12, approx: false, note: 'Shaky at first.', learned, learnedWas: undefined,
  }, status);
  assert.match((await send({ way: 'alone', who: null, firstTried: 20, approx: false, note: '' }, 400)).error, /after the day they learned it, Day 12/);
  assert.match((await send({ way: 'alone', who: null, firstTried: 5, approx: false, note: '' }, 409)).error, /first tried Hush before drinking Purple/);
  // The page saw a Learned note that isn't there.
  await w.send('ability', {
    id: 'Jory', action: 'edit', raw: hush?.raw, line: hush?.line, section: hush?.section, block: hush?.block,
    ability: 'Abilities/Hush', day: 12, approx: false, note: 'Shaky at first.', learned: null, learnedWas: '    - Learned: Taught.',
  }, 409);
  assert.equal(await w.read('Jory.md'), before);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('with a Learned note, listing an ability twice still says why, and someone without a note keeps their link', async (t) => {
  const K = '---\nType: Character\nColors: [Purple]\n---\n# K\n\n## Advancement\n\n- Day 4: Drank Purple.\n\n## Abilities\n\n- Day 10: [[Hush]]. Mine.\n  - Learned: Taught by [[Nobody Yet|Nob]]. Hard.\n  - Day 20: Around 30%. Better.\n';
  const w = await tempWiki({ 'Hush.md': '---\nType: Ability\nColors: [Purple]\n---\nGo.\n', 'K.md': K }, { colorWords });
  t.after(w.stop);
  const a = () => w.vault.magic?.people[0]?.abilities[0];
  const how = a()?.learnedHow;
  assert.deepEqual(how?.who, { id: null, name: 'Nob', link: 'Nobody Yet|Nob', target: 'Nobody Yet' });
  // The form sends how they learned it with every save.
  const dup = await w.put('ability', { id: 'K', action: 'add', ability: 'Hush', day: 30, approx: false, note: '', learned: null });
  assert.equal(dup.status, 409);
  assert.match((await dup.json()).error, /Hush is already listed/);
  const dupHow = await w.put('ability', { id: 'K', action: 'add', ability: 'Hush', day: 30, approx: false, note: '', learned: { way: 'alone', who: null, firstTried: null, approx: false, note: '' } });
  assert.match((await dupHow.json()).error, /Hush is already listed/);
  // Changing how they learned it keeps a person with no note yet, sent as their link.
  const res = await w.put('ability', { id: 'K', action: 'edit', raw: a()?.raw, line: a()?.line, section: a()?.section, block: a()?.block, ability: 'Hush', day: 10, approx: false, note: 'Mine.',
    learned: { way: 'taught', who: 'Nobody Yet|Nob', firstTried: 8, approx: false, note: 'Hard.' }, learnedWas: how?.raw });
  assert.equal(res.status, 200);
  assert.match(await fs.readFile(path.join(w.root, 'K.md'), 'utf8'), /  - Learned: Taught by \[\[Nobody Yet\|Nob\]\]\. First tried Day 8\. Hard\.\n/);
  const bad = await w.put('ability', { id: 'K', action: 'edit', raw: a()?.raw, line: a()?.line, section: a()?.section, block: a()?.block, ability: 'Hush', day: 10, approx: false, note: 'Mine.',
    learned: { way: 'taught', who: 'Some]]one', firstTried: null, approx: false, note: '' }, learnedWas: a()?.learnedHow?.raw });
  assert.equal(bad.status, 400);
});
