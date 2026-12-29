// An ability note's Growth stages, the dated notes someone keeps under an ability they use, and
// which stage each of them has reached.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findAbilities, findGrowth, learnedWords, readGrowthStage, readLearned, readLines, readProgressLevel } from '../lib/noteshape.js';
import { dayView } from '../lib/views.js';
import { abilityChoices, summaryOf } from '../lib/abilities.js';
import { tempVault } from './helpers.js';

const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet'];
const COLORS = Object.fromEntries(NAMES.map((n) => [n, '#888888']));

const MAGIC = '# Magic\n\n## Solo Bounds\n\n### Red\n\n**Max**\n- Fire.\n\n## Pairs\n\n- **Red + Violet:** light in two places → Afterglow.\n';
const ABILITY = (props, body = '') => `---\nType: Ability\n${props}\n---\n\nWhat it does.\n${body}`;
const CHAR = (advancement, abilities) =>
  `---\nType: Character\nColors: [Violet, Red]\n---\n\n# Someone\n\n## Advancement\n\n${advancement.join('\n')}\n\n## Abilities\n\n${abilities.join('\n')}\n`;

const CLIMB = ['- Day 10: Drank Violet.', '- Day 20: Violet around 40%.', '- Day 30: Violet at soft cap.', '- Day 40: Drank Red.', '- Day 60: Red at soft cap.', '- Day 70: Built the Red + Violet dual system.'];

const HUSH = '\n## Effects\n\n- Sight: A violet haze first.\n- Sound: A hum.\n\n## Growth\n\n- At first: One voice.\n- Around 40%: A whole room.\n- At soft cap: A whole street.\n- Past soft cap: Without the haze.\n\n## Limitations\n\n- Only what they can carry.\n';

let vault;
let cleanup;
before(async () => {
  ({ vault, cleanup } = await tempVault({
    'Magic.md': MAGIC,
    'Abilities/Hush.md': ABILITY('Colors: [Violet]', HUSH),
    'Abilities/Bend.md': ABILITY('Colors: [Red, Violet]\nNeeds: seasoning\nLed by: Violet',
      '\n## Growth\n\n- At first: A flicker.\n- At soft cap: A steady beam.\n- Red at first: Barely warm.\n- Red around 50%: Hot enough to light paper.\n'),
    'Abilities/Beacon.md': ABILITY('Colors: [Red, Violet]\nNeeds: fused', '\n## Growth\n\n- At first: Holds for a blink.\n- Around 30%: Holds for a breath.\n- At soft cap: Holds all day.\n'),
    'Abilities/Messy.md': ABILITY('Colors: [Red, Violet]\nNeeds: fused', '\n## Growth\n\n- Eventually: everything.\n- Red at first: no.\n- Around 100%: never.\n'),
    'Jory.md': CHAR(CLIMB, [
      '- Day 12: [[Hush]]. Shaky at first.',
      '  - Day 25: Down to a soft hum.',
      '  - Something undated she keeps in mind.',
      '  - Day 50: Steady now.',
      '    - Day 55: nested deeper, so not one of them',
      '- Day 45: [[Bend]]',
      '- Day 75: [[Beacon]]',
      '  - Day 85: Around 30%. Can keep it lit.',
      '  - Day 95: At soft cap.',
    ]),
    'Odd.md': CHAR(CLIMB, [
      '- Day 40: [[Hush]]',
      '  - Day 20: Before she had it.',
      '  - Day 50: Around 40%. Not how solo works.',
      '- Day 75: [[Beacon]]',
      '  - Day 80: Around 100%.',
    ]),
  }, { colorWords: COLORS }));
});
after(() => cleanup());

const person = (id) => vault.magic.people.find((p) => p.id === id);
const theirs = (id, title) => person(id).abilities.find((a) => a.name === title);
const ability = (title) => vault.magic.abilities.find((a) => a.title === title);

test('a Growth line starts with its stage, and may name a color first', () => {
  assert.deepEqual(readGrowthStage('At first: one voice', NAMES), { color: null, percent: 0, past: false, label: 'At first', rest: 'one voice' });
  assert.deepEqual(readGrowthStage('around 40 %: a room', NAMES), { color: null, percent: 40, past: false, label: 'Around 40%', rest: 'a room' });
  assert.deepEqual(readGrowthStage('Violet at soft cap:', NAMES), { color: 'Violet', percent: 85, past: false, label: 'At soft cap', rest: '' });
  assert.deepEqual(readGrowthStage('beyond the soft cap: more', NAMES), { color: null, percent: 85, past: true, label: 'Past soft cap', rest: 'more' });
  assert.equal(readGrowthStage('Eventually: everything', NAMES), null);
  assert.equal(readGrowthStage('At first without a colon', NAMES), null);
  const { stages, odd } = findGrowth(readLines('## Growth\n\n- At first: a.\n  - a note under it\n- Later: b.\n\n## Other\n\n- At first: not growth.\n'), NAMES);
  assert.deepEqual(stages.map((s) => s.rest), ['a.']);
  assert.deepEqual(odd.map((l) => l.text), ['- Later: b.']);
});

test('a progress note may start with a level', () => {
  assert.deepEqual(readProgressLevel('Around 30%. Can keep it lit.'), { level: 30, softCap: false, rest: 'Can keep it lit.' });
  assert.deepEqual(readProgressLevel('At soft cap.'), { level: 85, softCap: true, rest: '' });
  assert.deepEqual(readProgressLevel('At 30 paces she can see it.'), { level: null, softCap: false, rest: 'At 30 paces she can see it.' });
});

test('dated notes directly under a listed ability are its progress, in the order written', () => {
  const { entries } = findAbilities(readLines('## Abilities\n\n- Day 1: [[A]]\n  - Day 3: Around 20%. Better.\n  - Not dated.\n    - Day 9: deeper\n  - ~Day 5: later\n- [[B]]\n'));
  assert.deepEqual(entries[0].progress.map((p) => [p.day, p.approx, p.level, p.rest]), [[3, false, 20, 'Better.'], [5, true, null, 'later']]);
  assert.deepEqual(entries[1].progress, []);
});

test('an ability note keeps its Growth stages, and says what it can’t read', () => {
  assert.deepEqual(ability('Hush').growth.map((s) => [s.label, s.html]), [
    ['At first', 'One voice.'], ['Around 40%', 'A whole room.'], ['At soft cap', 'A whole street.'], ['Past soft cap', 'Without the haze.'],
  ]);
  assert.deepEqual(vault.notes.get('Abilities/Hush').warnings, []);
  assert.deepEqual(vault.notes.get('Abilities/Bend').warnings, []);
  const said = vault.notes.get('Abilities/Messy').warnings;
  assert.equal(said.length, 2);
  assert.match(said.join('\n'), /“Eventually: everything\.” doesn’t start with a stage/);
  assert.match(said.join('\n'), /“Around 100%” is never quite reached/);
});

test('every ability has its own level, from 0% when picked up, whatever their colors are at', () => {
  const hush = theirs('Jory', 'Hush');
  assert.deepEqual(hush.progress.map((p) => [p.day, p.html]), [[25, 'Down to a soft hum.'], [50, 'Steady now.']]);
  // Violet is at its soft cap, but nothing says she's practiced Hush, so she's where it starts.
  assert.equal(hush.level, 0);
  assert.deepEqual(hush.growth, [{ color: null, level: 0, stage: { label: 'At first', html: 'One voice.' } }]);
  // How strong she was when she learned it: Violet was on its way from 0% on Day 10 to 40% on Day 20.
  assert.deepEqual(hush.learnedAt, [{ color: 'Violet', level: 8 }]);
  const user = ability('Hush').users.find((u) => u.id === 'Jory');
  assert.deepEqual([user.growth, user.learnedAt], [hush.growth, hush.learnedAt]);
});

test('a stage naming one of its colors follows their level in that color', () => {
  assert.deepEqual(theirs('Jory', 'Bend').growth, [
    { color: null, level: 0, stage: { label: 'At first', html: 'A flicker.' } },
    { color: 'Red', level: 85, stage: { label: 'Around 50%', html: 'Hot enough to light paper.' } },
  ]);
  assert.deepEqual(theirs('Jory', 'Bend').learnedAt, [{ color: 'Red', level: 21 }, { color: 'Violet', level: 85 }]);
});

test('skill is the level last written, from 0% when picked up', () => {
  const beacon = theirs('Jory', 'Beacon');
  assert.equal(beacon.level, 85);
  assert.deepEqual(beacon.growth, [{ color: null, level: 85, stage: { label: 'At soft cap', html: 'Holds all day.' } }]);
  // Between notes it stays at the last level written: skill doesn't grow at any set rate.
  const on = (day) => dayView(vault, day).people.find((p) => p.id === 'Jory').abilities.find((a) => a.title === 'Beacon');
  assert.deepEqual([on(80).level, on(80).since], [0, 75]);
  assert.equal(on(80).growth[0].stage.label, 'At first');
  assert.deepEqual([on(90).level, on(90).since], [30, 85]);
  assert.deepEqual([theirs('Jory', 'Beacon').level, theirs('Jory', 'Beacon').since], [85, 95]);
  assert.equal(on(85).growth[0].stage.label, 'Around 30%');
  assert.equal(on(85).latest, 'Can keep it lit.');
  assert.equal(on(80).latest, '');
});

test('On a day stops on dated progress notes and shows each stage as it was', () => {
  const view = dayView(vault, 25);
  assert.ok(view.days.includes(25) && view.days.includes(95));
  const hush = view.people.find((p) => p.id === 'Jory').abilities.find((a) => a.title === 'Hush');
  assert.deepEqual(hush.growth, [{ color: null, level: 0, stage: { label: 'At first', html: 'One voice.' } }]);
  assert.equal(hush.latest, 'Down to a soft hum.');
});

test('progress notes are checked: not before it was picked up, and never at 100%', () => {
  assert.deepEqual(person('Jory').problems, []);
  const said = person('Odd').problems.join('\n');
  assert.match(said, /Abilities, Day 20: that note on Hush comes before they picked it up on Day 40\./);
  assert.doesNotMatch(said, /Day 50/, 'a level on a solo ability is their skill with it');
  assert.match(said, /Abilities, Day 80: Beacon at 100% is never quite reached\./);
});

test('a progress note from before they could use the ability is flagged, even with no day on the ability', async (t) => {
  const w = await tempVault({
    'Magic.md': MAGIC,
    'Abilities/Hush.md': ABILITY('Colors: [Violet]', HUSH),
    'Orrin.md': CHAR(['- Day 4: Drank Violet.'], ['- [[Hush]]. Lands facing west.', '  - Day 1: Around 21%.', '  - Day 9: Around 30%.']),
  }, { colorWords: COLORS });
  t.after(w.cleanup);
  const problems = w.vault.magic.people[0].problems;
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Abilities, Day 1: that note on Hush is from before they could use it: Violet hasn’t been drunk yet\./);
});

test('an ability’s summary is the first paragraph of its note, after any title', () => {
  assert.equal(ability('Hush').summary, 'What it does.');
  assert.equal(summaryOf('# Hush\n\nMake a room\ngo quiet, *fast*.\n\nMore.\n'), 'Make a room go quiet, *fast*.');
  assert.equal(summaryOf('## Growth\n\n- At first: x\n'), '');
  assert.equal(summaryOf('- a list first\n'), '');
});

test('a Learned note reads its way, who, first try and the rest', () => {
  assert.deepEqual(readLearned('Taught by [[Mira Fen|Mira]]. First tried ~Day 390. Three nights of practice.'),
    { way: 'taught', who: 'Mira Fen|Mira', firstTried: 390, approx: true, rest: 'Three nights of practice.' });
  assert.deepEqual(readLearned('Worked it out alone.'), { way: 'alone', who: null, firstTried: null, approx: false, rest: '' });
  assert.deepEqual(readLearned('worked it out after hearing of someone using it. Then practiced.'), { way: 'heard', who: null, firstTried: null, approx: false, rest: 'Then practiced.' });
  assert.deepEqual(readLearned('From a dream.'), { way: 'other', who: null, firstTried: null, approx: false, rest: 'From a dream.' });
  assert.equal(learnedWords({ way: 'heard', who: 'Ada', firstTried: 3, approx: false, rest: 'x' }), 'Worked it out after hearing of [[Ada]] using it. First tried Day 3. x');
});

test('notes indented under a Learned or progress note still show, with it, on both pages', async (t) => {
  const w = await tempVault({
    'Magic.md': MAGIC,
    'Abilities/Hush.md': ABILITY('Colors: [Violet]'),
    'K.md': CHAR(['- Day 4: Drank Violet.'], ['- Day 10: [[Hush]]', '  - Learned: Worked it out alone.', '    - In the rain, she says.', '  - Day 20: Around 30%.', '    - Mostly at night.', '  - Her own aside.']),
  }, { colorWords: COLORS });
  t.after(w.cleanup);
  const mine = w.vault.magic.people[0].abilities[0];
  assert.match(mine.learnedHow.notesHtml, /In the rain, she says\./);
  assert.match(mine.progress[0].notesHtml, /Mostly at night\./);
  assert.match(mine.notesHtml, /Her own aside\./);
  assert.doesNotMatch(mine.notesHtml, /rain|night|Learned|Day 20/);
  const user = w.vault.magic.abilities.find((a) => a.title === 'Hush').users[0];
  assert.match(user.learnedHow.notesHtml, /In the rain/);
  assert.match(user.progress[0].notesHtml, /Mostly at night/);
});

test('the abilities offered are the ones in their colors: usable now with the first day, or not yet with why', () => {
  const choices = Object.fromEntries(person('Jory').choices.map((c) => [vault.magic.abilities.find((a) => a.id === c.id).title, [c.blocked, c.from]]));
  assert.deepEqual(choices, {
    Hush: [null, 10],
    // Led by Violet, which she drank first, so from the day she drank Red.
    Bend: [null, 40],
    Beacon: [null, 70],
    Messy: [null, 70],
  });
  const early = abilityChoices(vault.magic.abilities, ['Violet', 'Red'], [{ day: 10, kind: 'drank', color: 'Violet' }], NAMES);
  assert.deepEqual(early.find((c) => c.id === 'Abilities/Beacon'), { id: 'Abilities/Beacon', blocked: 'Red hasn’t been drunk yet', from: null });
});
