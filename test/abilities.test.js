// Abilities: Type: Ability notes, the Abilities section in a character's note, and the checks
// between them and the ladder.
import { attachedBlock } from '../lib/targets.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findAbilities, readLines } from '../lib/noteshape.js';
import { dayView, noteView } from '../lib/views.js';
import { tempVault } from './helpers.js';

const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
const COLORS = Object.fromEntries(NAMES.map((n) => [n, '#888888']));

const MAGIC = '# Magic\n\n## Solo Bounds\n\n### Red\n\n**Max**\n- Fire.\n\n## Pairs\n\n- **Red + Purple:** light in two places → Afterglow.\n- **Red + Blue:** heat → Canticle.\n';
const ABILITY = (props) => `---\nType: Ability\n${props}\n---\n\nWhat it does.\n`;
const CHAR = (colors, advancement, abilities) =>
  `---\nType: Character\nColors: [${colors}]\n---\n\n# Someone\n\n## Advancement\n\n${advancement.join('\n')}\n\n## Abilities\n\n${abilities.join('\n')}\n`;

const CLIMB = ['- Day 10: Drank Red.', '- Day 20: Red at soft cap.', '- Day 30: Drank Purple.', '- Day 40: Purple at soft cap.', '- Day 50: Built the Red + Purple dual system.'];

let vault;
let cleanup;
before(async () => {
  ({ vault, cleanup } = await tempVault({
    'Magic.md': MAGIC,
    'Abilities/Flare.md': ABILITY('Colors: [Red]'),
    'Abilities/Twin Lamp.md': ABILITY('Colors: [Red, Purple]'),
    'Abilities/Far Candle.md': ABILITY('Colors: [Red, Purple]\nNeeds: seasoning\nLed by: Red'),
    'Abilities/Drift.md': ABILITY('Colors: [Red, Purple]\nNeeds: seasoning\nLed by: Purple'),
    'Abilities/Odd.md': ABILITY('Colors: [Red, Plaid]\nNeeds: solo\nLed by: Blue'),
    'Places/Port.md': '# Port\n',
    'Ana.md': CHAR('Red, Purple', CLIMB, [
      '- Day 15: [[Flare]]. Hers comes out blue at the edges.',
      '- ~Day 35: [[Far Candle]]',
      '- Day 55: [[Twin Lamp]], mostly at dusk.',
      '- [[Not Written Yet]]',
    ]),
    'Bo.md': CHAR('Red, Purple', CLIMB, [
      '- Day 5: [[Flare]].',
      '- Day 35: [[Drift]].',
      '- Day 45: [[Twin Lamp]].',
      '- Day 60: [[Port]].',
      '- Day 60: [[Abilities/Odd|Odd]].',
      '- Picked up something.',
    ]),
  }, { colorWords: COLORS }));
});
after(() => cleanup());

test('a theme can be a word, a few with commas, a list or a link, and capitals don’t split one', async (t) => {
  const themed = (props) => ABILITY(`Colors: [Red]\n${props}`);
  const w = await tempVault({
    'A.md': themed('Theme: Fire'),
    'B.md': themed('theme: " fire,  Loud   noise, FIRE,"'),
    'C.md': themed('Theme: ["[[Places/Port|Fire]]", "[[Salt, mostly]]", 7]'),
    'D.md': themed('Theme: [[Fire]]'),
    'E.md': themed('Theme:'),
    'F.md': themed('Theme: {a: }'),
    'G.md': themed('Needs: solo'),
  }, { colorWords: COLORS });
  t.after(w.cleanup);
  assert.deepEqual(Object.fromEntries(w.vault.magic.abilities.map((a) => [a.title, a.themes])), {
    A: ['Fire'], B: ['Fire', 'Loud noise'], C: ['Fire', 'Salt, mostly', '7'], D: ['Fire'], E: [], F: ['a:'], G: [],
  });
  // Nothing written there is a mistake.
  assert.deepEqual([...w.vault.notes.values()].flatMap((n) => n.warnings), []);
});

const ability = (title) => vault.magic.abilities.find((a) => a.title === title);
const person = (id) => vault.magic.people.find((p) => p.id === id);

test('the Abilities section is read with or without a day, keeping the rest of the line', () => {
  const { entries, odd } = findAbilities(readLines('## Abilities\n\n- Day 4: [[A]]. Mine is louder.\n- ~Day 5: [[B|bee]]\n- [[C]], loosely\n- Something else\n  - [[D]] under a bullet\n'));
  assert.deepEqual(entries.map((e) => [e.day, e.approx, e.link, e.rest]), [[4, false, 'A', 'Mine is louder.'], [5, true, 'B|bee', ''], [null, false, 'C', 'loosely']]);
  assert.deepEqual(odd.map((l) => l.text), ['- Something else']);
});

test('an ability’s properties say what it needs, with sensible defaults', () => {
  assert.deepEqual([ability('Flare').needs, ability('Flare').key], ['solo', 'red']);
  assert.deepEqual([ability('Twin Lamp').needs, ability('Twin Lamp').key, ability('Twin Lamp').ledBy], ['fused', 'red+purple', null]);
  assert.deepEqual([ability('Far Candle').needs, ability('Far Candle').ledBy], ['seasoning', 'Red']);
  const odd = vault.notes.get('Abilities/Odd').warnings.join(' ');
  assert.match(odd, /"Plaid" under Colors isn’t one of the colors/);
  assert.match(odd, /Led by is Blue, which isn’t under this ability’s Colors/);
});

test('someone who meets what each ability needs on its day has nothing flagged', () => {
  assert.deepEqual(person('Ana').problems, []);
  assert.deepEqual(person('Ana').abilities.map((a) => [a.name, a.day, a.id]), [
    ['Flare', 15, 'Abilities/Flare'], ['Far Candle', 35, 'Abilities/Far Candle'], ['Twin Lamp', 55, 'Abilities/Twin Lamp'], ['Not Written Yet', null, null],
  ]);
  assert.match(person('Ana').abilities[0].html, /blue at the edges/);
});

test('abilities picked up before the ladder allows, or that aren’t abilities, are flagged', () => {
  const said = person('Bo').problems.join('\n');
  assert.match(said, /Abilities, Day 5: Flare can’t be used by then: Red hasn’t been drunk yet\./);
  assert.match(said, /Abilities, Day 35: Drift can’t be used by then: it’s led by Purple, but Red leads for them until the Red \+ Purple pair is fused\./);
  assert.match(said, /Abilities, Day 45: Twin Lamp can’t be used by then: the Red \+ Purple dual system isn’t built yet\./);
  assert.match(said, /Abilities, Day 60: Port isn’t an ability note\. Give that note Type: Ability/);
  assert.match(said, /Abilities: “Picked up something\.” doesn’t start with a link/);
  assert.equal(person('Bo').problems.filter((p) => /Odd/.test(p)).length, 0, 'a broken ability is flagged on its own page, not on everyone who uses it');
  assert.ok(vault.notes.get('Bo').warnings.some((w) => /Drift/.test(w)));
});

test('an ability that uses a color they haven’t planned is flagged', async () => {
  const { vault: other, cleanup: done } = await tempVault({
    'Magic.md': MAGIC,
    'Abilities/Flare.md': ABILITY('Colors: [Red]'),
    'Cy.md': CHAR('Blue', ['- Day 1: Drank Blue.'], ['- Day 3: [[Flare]]']),
  }, { colorWords: COLORS });
  try {
    assert.match(other.magic.people[0].problems.join(), /Flare uses Red, which isn’t under Colors/);
  } finally {
    await done();
  }
});

test('an ability’s page lists who uses it, and the day page lists what each could do then', () => {
  assert.deepEqual(ability('Flare').users.map((u) => [u.id, u.day]), [['Ana', 15], ['Bo', 5]]);
  assert.equal(noteView(vault, 'Abilities/Twin Lamp').ability.users.length, 2);
  assert.equal(noteView(vault, 'Ana').ability, null);
  const on = (day) => dayView(vault, day).people.find((p) => p.id === 'Ana').abilities.map((a) => a.title);
  assert.deepEqual(on(14), []);
  assert.deepEqual(on(40), ['Flare', 'Far Candle']);
  assert.deepEqual(on(60), ['Flare', 'Far Candle', 'Twin Lamp']);
});

test('links to abilities that aren’t written yet show under Notes to write', () => {
  assert.ok([...vault.wanted.keys()].some((k) => /not written yet/i.test(k)));
});

/* ---------- writing abilities ---------- */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { changeAbilities } from '../lib/bullets.js';
import { tempWiki } from './helpers.js';

test('ability lines go in day order, undated ones last, with notes under them carried along', () => {
  const body = '# A\n\n## Abilities\n\n- Day 10: [[One]]\n  - an aside\n- Day 30: [[Three]]\n- [[Someday]]\n';
  const add = (day, link, note = '') => changeAbilities(body, { action: 'add', day, link, note });
  assert.equal(add(20, 'Two', 'Hers is quieter'), '# A\n\n## Abilities\n\n- Day 10: [[One]]\n  - an aside\n- Day 20: [[Two]]. Hers is quieter\n- Day 30: [[Three]]\n- [[Someday]]\n');
  assert.match(add(5, 'Zero'), /## Abilities\n\n- Day 5: \[\[Zero\]\]\n- Day 10/);
  assert.match(add(null, 'Later'), /- \[\[Someday\]\]\n- \[\[Later\]\]\n$/);
  assert.equal(changeAbilities('# A\n\nWords.\n', { action: 'add', day: 3, approx: true, link: 'X', note: ', loosely' }), '# A\n\nWords.\n\n## Abilities\n\n- ~Day 3: [[X]], loosely\n');
  const moved = changeAbilities(body, { action: 'edit', line: 4, block: attachedBlock(body.split('\n'), 4), raw: '- Day 10: [[One]]', day: 40, link: 'One' });
  assert.match(moved, /- Day 30: \[\[Three\]\]\n- Day 40: \[\[One\]\]\n  - an aside\n- \[\[Someday\]\]/);
  assert.equal(changeAbilities(body, { action: 'remove', line: 4, block: attachedBlock(body.split('\n'), 4), raw: '- Day 10: [[One]]' }), '# A\n\n## Abilities\n\n- Day 30: [[Three]]\n- [[Someday]]\n');
  assert.equal(changeAbilities(body, { action: 'remove', line: 4, raw: '- Day 11: [[One]]' }), null);
});

const BARE = '---\nType: Character\nColors: [Red, Purple]\n---\n\n# Dee\n\n## Advancement\n\n- Day 10: Drank Red.\n- Day 20: Red at soft cap.\n';

test('the ability form writes lines through the wiki, and refuses what they couldn’t use yet', async () => {
  const wiki = await tempWiki({
    'Magic.md': MAGIC,
    'Abilities/Flare.md': ABILITY('Colors: [Red]'),
    'Abilities/Twin Lamp.md': ABILITY('Colors: [Red, Purple]'),
    'Places/Port.md': '# Port\n',
    'Dee.md': BARE,
  }, { colorWords: COLORS });
  const file = path.join(wiki.root, 'Dee.md');
  const send = (body) => wiki.put('ability', { id: 'Dee', ...body });
  try {
    assert.equal((await send({ action: 'add', ability: 'Abilities/Flare', day: 15, note: 'Mostly sparks.' })).status, 200);
    assert.match(await readFile(file, 'utf8'), /## Abilities\n\n- Day 15: \[\[Flare\]\]\. Mostly sparks\.\n$/);

    const early = await send({ action: 'add', ability: 'Abilities/Flare', day: 5 });
    assert.equal(early.status, 409);
    assert.match((await early.json()).error, /Day 5: Flare can’t be used by then: Red hasn’t been drunk yet/);
    const fused = await send({ action: 'add', ability: 'Abilities/Twin Lamp' });
    assert.equal(fused.status, 409, 'no day: checked as far as the milestones go');
    assert.match((await fused.json()).error, /Twin Lamp can’t be used yet, as far as their milestones go: Purple hasn’t been drunk yet/);
    assert.equal((await send({ action: 'add', ability: 'Places/Port', day: 30 })).status, 400);
    assert.equal((await send({ action: 'add', ability: 'Abilities/Flare', day: 1.5 })).status, 400);

    const twice = await send({ action: 'add', ability: 'Abilities/Flare', day: 40 });
    assert.equal(twice.status, 409);
    assert.match((await twice.json()).error, /Flare is already listed/);
    const flare = wiki.vault.magic.people[0].abilities[0];
    assert.equal(flare.note, 'Mostly sparks.');
    assert.equal((await send({ action: 'edit', line: flare.line, raw: flare.raw, ability: 'Abilities/Flare', day: 25, approx: true, note: '' })).status, 200);
    assert.match(await readFile(file, 'utf8'), /- ~Day 25: \[\[Flare\]\]\n$/);

    // Taking away what an ability needs is refused, from the milestones or the plan.
    const drank = wiki.vault.magic.people[0].milestones[0];
    const res = await wiki.put('milestone', { id: 'Dee', action: 'remove', line: drank.line, raw: drank.raw });
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /Flare can’t be used by then: Red hasn’t been drunk yet/);
    assert.equal((await wiki.put('colors', { id: 'Dee', color: 'Red', on: false })).status, 409);

    const now = wiki.vault.magic.people[0].abilities[0];
    assert.equal((await send({ action: 'remove', line: now.line, raw: now.raw })).status, 200);
    assert.doesNotMatch(await readFile(file, 'utf8'), /Flare/);
  } finally {
    await wiki.stop();
  }
});

test('an ability’s link is its name, unless another note shares the name', async () => {
  const wiki = await tempWiki({
    'Magic.md': MAGIC,
    'Abilities/Flare.md': ABILITY('Colors: [Red]'),
    'Notes/Flare.md': '# Flare\n\nThe band.\n',
    'Dee.md': BARE,
  }, { colorWords: COLORS });
  try {
    assert.equal((await wiki.put('ability', { id: 'Dee', action: 'add', ability: 'Abilities/Flare', day: 15 })).status, 200);
    const text = await readFile(path.join(wiki.root, 'Dee.md'), 'utf8');
    const link = /\[\[([^\]]+)\]\]/.exec(text)[1];
    assert.equal(wiki.vault.resolveId(link), 'Abilities/Flare');
  } finally {
    await wiki.stop();
  }
});
