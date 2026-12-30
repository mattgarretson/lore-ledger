// The advancement ladder: reading milestones, where they put a character on a day, and what's
// out of order. Runs against throwaway vaults, never the real one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkAdvancement, readAdvancement, stateOn } from '../lib/ladder.js';
import { readMilestone } from '../lib/noteshape.js';
import { powersFor } from '../lib/magic.js';
import { noteView } from '../lib/views.js';
import { tempVault } from './helpers.js';

const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
const COLORS = Object.fromEntries(NAMES.map((n) => [n, '#888888']));
const read = (words) => readMilestone(words, NAMES);
const milestones = (lines) => readAdvancement(`## Advancement\n\n${lines.join('\n')}\n`, NAMES).milestones;

/* ---------- what a milestone can say ---------- */

test('every kind of milestone reads', () => {
  assert.deepEqual(read('Drank Red.').event, { kind: 'drank', color: 'Red' });
  assert.deepEqual(read('red at soft cap').event, { kind: 'soft cap', color: 'Red' });
  assert.deepEqual(read('Red reached its soft cap.').event, { kind: 'soft cap', color: 'Red' });
  assert.deepEqual(read('Purple around 20%.').event, { kind: 'level', color: 'Purple', percent: 20 });
  assert.deepEqual(read('Green + Purple capillaries weaving.').event, { kind: 'capillaries', colors: ['Green', 'Purple'], level: 'weaving' });
  assert.deepEqual(read('Green + Purple capillaries wildly overgrown.').event, { kind: 'capillaries', colors: ['Green', 'Purple'], level: 'wildly overgrown' });
  assert.deepEqual(read('Pruned the Green + Purple capillaries.').event, { kind: 'pruned', colors: ['Green', 'Purple'] });
  assert.deepEqual(read('Built the Purple + Green dual system.').event, { kind: 'dual', colors: ['Purple', 'Green'] });
  assert.deepEqual(read('Started the first consolidation.').event, { kind: 'consolidation', which: 'first', phase: 'started' });
  assert.deepEqual(read('Finished the final consolidation.').event, { kind: 'consolidation', which: 'final', phase: 'finished' });
  assert.deepEqual(read('Managing all six systems.').event, { kind: 'six systems' });
  assert.deepEqual(read('Built the tri-color system.').event, { kind: 'tri system' });
});

test('what follows the milestone is the writer’s own note', () => {
  assert.equal(read('Drank Red. From the well behind the chapel.').rest, 'From the well behind the chapel.');
  assert.equal(read('Drank Red, from the chapel well').rest, 'from the chapel well');
  assert.equal(read('Drank Red — on a dare.').rest, '— on a dare.');
  assert.equal(read('Drank Red').rest, '');
});

test('words that only start like a milestone are not one', () => {
  assert.equal(read('Drank Redwine.'), null);
  assert.equal(read('Drank Plaid.'), null);
  assert.equal(read('Thought about drinking Red.'), null);
  assert.equal(read('Red + Purple capillaries sort of there.'), null);
});

test('milestones are read from the Advancement heading only, with their day', () => {
  const body = [
    '# Someone',
    '- Day 1: Drank Blue. Not under Advancement, so not read.',
    '## Advancement',
    'Some words first.',
    '- Day 380: Drank Red.',
    '  - A note under it, the writer’s own.',
    '- ~Day 402: Red at soft cap.',
    '- Day ~410: Drank Purple.',
    '- Before anything happened.',
    '- Day 420: Ate lunch.',
    '### Something under it',
    '- Day 425: Purple around 30%.',
    '## Later',
    '- Day 500: Drank Green.',
  ].join('\n');
  const { milestones: list, unread } = readAdvancement(body, NAMES);
  assert.deepEqual(list.map((m) => [m.day, m.approx, m.kind]), [[380, false, 'drank'], [402, true, 'soft cap'], [410, true, 'drank'], [425, false, 'level']]);
  assert.deepEqual(unread, ['Before anything happened.', 'Day 420: Ate lunch.']);
  assert.equal(list[0].raw, '- Day 380: Drank Red.');
  assert.equal(list[0].line, 4);
});

/* ---------- where it puts someone ---------- */

const CLIMB = milestones([
  '- Day 380: Drank Green.',
  '- Day 402: Green at soft cap.',
  '- Day 410: Drank Purple.',
  '- Day 430: Purple around 20%.',
  '- Day 455: Green + Purple capillaries weaving.',
  '- Day 520: Purple at soft cap.',
  '- Day 540: Built the Green + Purple dual system.',
  '- Day 541: Started the first consolidation.',
  '- Day 566: Finished the first consolidation.',
  '- Day 600: Drank Red.',
]);
const on = (day) => stateOn(CLIMB, day, NAMES);

test('the step follows the milestones day by day', () => {
  assert.deepEqual([379, 380, 405, 410, 520, 540, 541, 566, 600].map((d) => on(d).step), [0, 1, 1, 2, 3, 4, 4, 5, 5]);
  assert.equal(on(541).consolidating, 'first');
  assert.equal(on(566).consolidating, null);
  assert.equal(on(Infinity).drunk.join(), 'Green,Purple,Red');
});

test('before fusion the first color leads; after, the pair is fused', () => {
  const seasoning = on(455).pairs[0];
  assert.equal(seasoning.key, 'green+purple');
  assert.equal(seasoning.stage, 'seasoning');
  assert.equal(seasoning.lead, 'Green');
  assert.equal(seasoning.capillaries, 'weaving');
  assert.equal(on(540).pairs[0].stage, 'fused');
  // Color three starts seasoning with both the others when it's drunk.
  assert.deepEqual(on(600).pairs.map((p) => [p.key, p.stage, p.lead]), [['green+purple', 'fused', 'Green'], ['red+green', 'seasoning', 'Green'], ['red+purple', 'seasoning', 'Purple']]);
});

test('a color’s level is a line between what’s known, and stays put after', () => {
  const purple = (day) => on(day).colors.find((c) => c.name === 'Purple');
  assert.deepEqual([purple(410).level, purple(410).exact], [0, true]);
  assert.equal(purple(420).level, 10);
  assert.deepEqual([purple(430).level, purple(430).exact], [20, true]);
  assert.equal(purple(520).level, 85);
  assert.deepEqual([purple(700).level, purple(700).exact], [85, false]);
  assert.equal(on(450).colors.find((c) => c.name === 'Green').softCap, true);
});

test('the aversion lifts at the first soft cap and after the first consolidation', () => {
  assert.equal(on(379).ready, true, 'nobody has drunk anything yet');
  assert.equal(on(390).ready, false);
  assert.equal(on(402).ready, true);
  assert.equal(on(410).ready, false);
  assert.equal(on(566).ready, true);
  assert.equal(on(600).ready, false, 'three is the top');
});

test('overgrown capillaries are a ceiling until pruned', () => {
  const list = milestones([
    '- Day 1: Drank Red.', '- Day 2: Red at soft cap.', '- Day 3: Drank Blue.',
    '- Day 4: Red + Blue capillaries overgrown.', '- Day 9: Pruned the Red + Blue capillaries.',
  ]);
  assert.equal(stateOn(list, 5, NAMES).atCeiling, true);
  assert.equal(stateOn(list, 5, NAMES).pairs[0].atCeiling, true);
  assert.equal(stateOn(list, 9, NAMES).atCeiling, false);
  assert.equal(stateOn(list, 9, NAMES).pairs[0].capillaries, 'ideal');
});

test('the whole climb reaches the top', () => {
  const list = milestones([
    '- Day 1: Drank Red.', '- Day 2: Red at soft cap.', '- Day 3: Drank Blue.', '- Day 4: Blue at soft cap.',
    '- Day 5: Built the Red + Blue dual system.', '- Day 6: Finished the first consolidation.',
    '- Day 7: Drank Purple.', '- Day 8: Purple at soft cap.', '- Day 9: Built the Red + Purple dual system.',
    '- Day 10: Built the Blue + Purple dual system.', '- Day 11: Managing all six systems.',
    '- Day 12: Built the tri-color system.', '- Day 13: Finished the final consolidation.',
  ]);
  assert.deepEqual([6, 8, 9, 10, 11, 12].map((d) => stateOn(list, d, NAMES).step), [5, 6, 7, 8, 9, 10]);
  assert.equal(stateOn(list, 11, NAMES).triple.stage, 'working');
  assert.deepEqual(stateOn(list, 12, NAMES).triple, { key: 'red+blue+purple', stage: 'fused' });
  assert.equal(stateOn(list, 12, NAMES).complete, false);
  assert.equal(stateOn(list, 13, NAMES).complete, true);
  assert.deepEqual(checkAdvancement(list, ['Red', 'Blue', 'Purple'], NAMES), []);
});

/* ---------- what's out of order ---------- */

const problems = (lines, planned = ['Green', 'Purple', 'Red']) => checkAdvancement(milestones(lines), planned, NAMES);

test('a climb in order has nothing to say', () => {
  assert.deepEqual(checkAdvancement(CLIMB, ['Green', 'Purple', 'Red'], NAMES), []);
});

test('drinking too early, out of plan or twice is flagged', () => {
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Drank Purple.']).join(), /before Green reached its soft cap/);
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Green at soft cap.', '- Day 3: Drank Purple.', '- Day 4: Purple at soft cap.', '- Day 5: Drank Red.']).join(), /before the first consolidation is finished/);
  assert.match(problems(['- Day 1: Drank Blue.']).join(), /Blue isn’t under Colors/);
  assert.match(problems(['- Day 1: Drank Purple.']).join(), /Purple is drunk first, but Colors lists it second/);
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Drank Green.']).join(), /already drunk/);
});

test('steps done before what they need are flagged', () => {
  assert.match(problems(['- Day 1: Purple at soft cap.']).join(), /Purple hasn’t been drunk yet/);
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Built the Green + Purple dual system.']).join(), /Purple hasn’t been drunk yet/);
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Green at soft cap.', '- Day 3: Drank Purple.', '- Day 4: Built the Green + Purple dual system.']).join(), /Purple hasn’t reached the soft cap/);
  assert.match(problems(['- Day 1: Finished the first consolidation.']).join(), /after the first dual system/);
  assert.match(problems(['- Day 1: Managing all six systems.']).join(), /all three dual systems/);
  assert.match(problems(['- Day 1: Built the tri-color system.']).join(), /after managing all six/);
  assert.match(problems(['- Day 1: Finished the final consolidation.']).join(), /after the tri-color system/);
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Green + Green capillaries weaving.']).join(), /two different colors/);
});

test('fusing over overgrown capillaries, and pruning what isn’t overgrown, are flagged', () => {
  const start = ['- Day 1: Drank Green.', '- Day 2: Green at soft cap.', '- Day 3: Drank Purple.', '- Day 4: Purple at soft cap.'];
  assert.match(problems([...start, '- Day 5: Green + Purple capillaries overgrown.', '- Day 6: Built the Green + Purple dual system.']).join(), /still overgrown. They need pruning/);
  assert.deepEqual(problems([...start, '- Day 5: Green + Purple capillaries overgrown.', '- Day 6: Pruned the Green + Purple capillaries.', '- Day 7: Built the Green + Purple dual system.']), []);
  assert.match(problems([...start, '- Day 5: Pruned the Green + Purple capillaries.']).join(), /nothing to prune/);
});

test('milestones written out of day order are flagged, and read in day order', () => {
  const list = milestones(['- Day 5: Green at soft cap.', '- Day 1: Drank Green.']);
  assert.match(checkAdvancement(list, ['Green'], NAMES).join(), /Day 1: comes after Day 5/);
  assert.equal(stateOn(list, 5, NAMES).colors[0].softCap, true);
  assert.doesNotMatch(checkAdvancement(list, ['Green'], NAMES).join(), /hasn’t been drunk/);
});

test('a level of 100% is flagged: the hard cap is never reached', () => {
  assert.match(problems(['- Day 1: Drank Green.', '- Day 2: Green around 100%.']).join(), /never quite reached/);
});

/* ---------- across the vault ---------- */

const MAGIC = `# Magic

## The Ladder

1. One
2. Two
3. Three
4. Four
5. Five
6. Six
7. Seven
8. Eight
9. Nine
10. Ten

## Solo Bounds

### Red

**Max**
- Fire.

## Pairs

- **Green + Purple:** a delayed bud → Wintering, life slowed between seasons.
- **Red + Green:** warm roots → Sunloam, growth paid for in daylight.
- **Red + Purple:** light in two places → Afterglow.

## Main

### Long Summer (Red + Green + Purple)
Fruit out of season.
`;
const NOTE = (colors, advancement) => `---\nType: Character\nColors: [${colors}]\n---\n\n# Someone\n\n## Advancement\n\n${advancement.join('\n')}\n`;

let vault;
let cleanup;
before(async () => {
  ({ vault, cleanup } = await tempVault({
    'Magic.md': MAGIC,
    'Ana.md': NOTE('Green, Purple, Red', CLIMB.map((m) => m.raw).slice(0, 7)),
    'Bo.md': NOTE('Red, Purple', ['- Day 1: Drank Red.', '- Day 2: Red at soft cap.', '- Day 3: Drank Purple.', '- Day 4: Red + Purple capillaries overgrown.', '- Day 5: Did a dance.']),
    'Cy.md': NOTE('Red, Green', []),
  }, { colorWords: COLORS }));
});
after(() => cleanup());

const holder = (combo, id) => combo.holders.find((h) => h.id === id);

test('people carry their milestones and where they stand as far as written', () => {
  const ana = vault.magic.people.find((p) => p.id === 'Ana');
  assert.equal(ana.milestones.length, 7);
  assert.equal(ana.now.step, 4);
  assert.equal(vault.magic.people.find((p) => p.id === 'Cy').now.step, 0);
});

test('holders say how far along each person is', () => {
  const pair = (key) => vault.magic.pairs.find((p) => p.key === key);
  assert.equal(holder(pair('green+purple'), 'Ana').stage, 'fused');
  assert.deepEqual(holder(pair('red+purple'), 'Bo'), { id: 'Bo', title: 'Someone', stage: 'seasoning', lead: 'Red', capillaries: 'overgrown', atCeiling: true });
  assert.equal(holder(pair('red+green'), 'Cy').stage, 'planned');
  assert.equal(holder(pair('red+green'), 'Ana').stage, 'planned', 'Ana hasn’t drunk Red yet');
  const color = (name) => vault.magic.colors.find((c) => c.name === name);
  assert.equal(holder(color('Red'), 'Bo').stage, 'soft cap');
  assert.equal(holder(color('Purple'), 'Bo').stage, 'growing');
  assert.equal(holder(color('Red'), 'Ana').stage, 'planned');
  assert.equal(holder(vault.magic.triples[0], 'Ana').stage, 'planned');
});

test('milestones aren’t repeated as passages that name a color or pair', () => {
  const pair = vault.magic.pairs.find((p) => p.key === 'red+purple');
  assert.equal(pair.elsewhere.filter((e) => e.from.section === 'Advancement').length, 0);
  assert.equal(vault.magic.colors.find((c) => c.name === 'Red').elsewhere.filter((e) => e.from.section === 'Advancement').length, 0);
});

test('a character’s powers say the step they’re on, named from the magic note', () => {
  const powers = powersFor(vault.magic, 'Ana');
  assert.equal(powers.stepName, 'Four');
  assert.deepEqual(powers.pairs.map((p) => [p.name, p.stage]), [['Sunloam', 'planned'], ['Afterglow', 'planned'], ['Wintering', 'fused']]);
  assert.equal(powersFor(vault.magic, 'Cy').stepName, 'Not a drinker yet');
});

test('lines that don’t read and out-of-order milestones show on the note and in the issues', () => {
  const warnings = noteView(vault, 'Bo').warnings.join('\n');
  assert.match(warnings, /“Day 5: Did a dance\.” wasn’t read as a milestone/);
  assert.doesNotMatch(warnings, /Day 3/);
  assert.deepEqual(vault.magic.issues.filter((i) => i.startsWith('Someone:')), []);
  assert.deepEqual(vault.magic.ladder.steps.slice(0, 2), ['One', 'Two']);
});

test('a ladder list that isn’t ten steps falls back to the wiki’s wording, and says so', async () => {
  const { vault: other, cleanup: done } = await tempVault({ 'Magic.md': MAGIC.replace('10. Ten\n', '') }, { colorWords: COLORS });
  try {
    assert.match(other.magic.issues.join(), /has 9 steps, but the wiki expects 10/);
    assert.equal(other.magic.ladder.steps[0], 'Drink color one and grow its veins to the soft cap');
  } finally {
    await done();
  }
});

/* ---------- the character page ---------- */

test('each milestone says the step its character is on once it has happened', async (t) => {
  const { vault: other, cleanup: done } = await tempVault({
    'Magic.md': MAGIC,
    'Idra.md': NOTE('Red, Blue', [
      '- Day 370: Drank Red.',
      '- Day 380: Red at soft cap.',
      '- Day 385: Drank Blue.',
      '- Day 386: Red + Blue capillaries weaving.',
      '- Day 400: Blue at soft cap.',
      '- Day 402: Red + Blue capillaries overgrown.',
      '- Day 404: Pruned the Red + Blue capillaries.',
      '- Day 405: Built the Red + Blue dual system.',
      '- Day 406: Started the first consolidation.',
      '- ~Day 420: Finished the first consolidation.',
      '- Day 432: Red around 90%.',
    ]),
    // Same-day milestones count in the order written; the rest go by day, however they're written.
    'Mo.md': NOTE('Red, Purple', ['- Day 9: Drank Purple.', '- Day 5: Drank Red.', '- Day 5: Red at soft cap.', '- Day 5: Red around 90%.']),
  }, { colorWords: COLORS });
  t.after(done);
  const steps = (id) => other.magic.people.find((p) => p.id === id).milestones.map((m) => [m.day, m.step]);
  assert.deepEqual(steps('Idra'), [[370, 1], [380, 1], [385, 2], [386, 2], [400, 3], [402, 3], [404, 3], [405, 4], [406, 4], [420, 5], [432, 5]]);
  assert.deepEqual(steps('Mo'), [[9, 2], [5, 1], [5, 1], [5, 1]]);
});

const CHARACTER = `---
Type: Character
Colors: [Red]
---

# Ana

Grew up by the [[Chapel]].[^1]

## Advancement

- Day 10: Drank Red.
  - From the chapel well.

### Asides

Notes on her climb.

- Did a dance.

## Abilities

- Day 12: [[Spark]]. Small ones.
  - Only in the rain.
- Something without a link.

## Later

- She left town.

## Advancement

- Day 99: Written under a second heading, so not read.

[^1]: The old one.
`;

test('a character’s prose leaves out Advancement and Abilities, which their page shows in panels', async (t) => {
  const { vault: other, cleanup: done } = await tempVault({
    'Magic.md': MAGIC,
    'Ana.md': CHARACTER,
    'Spark.md': '---\nType: Ability\nColors: [Red]\nNeeds: solo\n---\n# Spark\n',
    'Place.md': CHARACTER.replace('Type: Character', 'Type: Place'),
  }, { colorWords: COLORS });
  t.after(done);
  const page = noteView(other, 'Ana');
  assert.match(page.prose, /Grew up by the/);
  assert.match(page.prose, /She left town/);
  assert.doesNotMatch(page.prose, /Drank Red|chapel well|Asides|Notes on her climb|Did a dance|Small ones|Only in the rain|without a link/);
  assert.doesNotMatch(page.prose, /<h2[^>]*>Abilities/);
  // Only the first Advancement heading is read, so a second one stays in the prose.
  assert.match(page.prose, /Written under a second heading/);
  assert.match(page.prose, /The old one/, 'footnotes at the end stay');
  // A bullet left in the prose still points at its own line, for editing in place.
  const body = CHARACTER.split('---\n').slice(2).join('---\n');
  const line = body.split('\n').indexOf('- She left town.');
  assert.match(page.prose, new RegExp(`data-src="${line}"[^>]*data-raw="- She left town\\."`));
  // Everything else still comes from the whole note: previews, headings and links.
  assert.match(page.html, /Drank Red/);
  assert.deepEqual(page.headings.map((h) => h.text), ['Advancement', 'Asides', 'Abilities', 'Later', 'Advancement']);
  assert.ok(noteView(other, 'Spark').linkedFrom.some((g) => g.id === 'Ana'));
  // Other notes keep every section.
  assert.equal(noteView(other, 'Place').prose, null);
  assert.equal(noteView(other, 'Spark').prose, null);
  // What isn't a row still shows: notes under their row, and everything else after the list.
  const ana = other.magic.people.find((p) => p.id === 'Ana');
  assert.match(ana.milestones[0].notesHtml, /<li>From the chapel well\.<\/li>/);
  assert.match(ana.abilities[0].notesHtml, /<li>Only in the rain\.<\/li>/);
  assert.match(ana.extra.advancement, /Asides[\s\S]*Notes on her climb[\s\S]*Did a dance/);
  assert.doesNotMatch(ana.extra.advancement, /Drank Red|chapel well|Spark/);
  assert.match(ana.extra.abilities, /Something without a link/);
  assert.doesNotMatch(ana.extra.abilities, /Small ones|Only in the rain|She left town/);
});

test('milestones render visible words in the note’s context and retain the original line for edits', async (t) => {
  const raw = '* Day ~10: Drank Red. %%private%% See [[#Later|later]]. <b>plain</b>';
  const { vault: other, cleanup: done } = await tempVault({
    'Magic.md': MAGIC,
    'Ana.md': NOTE('Red', [raw, '', '## Later', 'After the storm.']),
  }, { colorWords: COLORS });
  t.after(done);
  const [row] = other.magic.people.find(p => p.id === 'Ana').milestones;
  assert.equal(row.raw, raw);
  assert.equal(row.approx, true);
  assert.match(row.html, /^Drank Red\./);
  assert.match(row.html, /href="\/n\/Ana#later"/);
  assert.match(row.html, /&lt;b&gt;plain&lt;\/b&gt;/);
  assert.match(row.html, /%%private%%/, 'percent signs are ordinary text');
  assert.doesNotMatch(row.html, /Day ~10/);
});

test('without the magic system, a character’s page keeps every section in the prose', async (t) => {
  // With no color names there's no magic system, and no panels to show those sections in.
  const { vault: other, cleanup: done } = await tempVault({ 'Ana.md': CHARACTER }, { colorWords: {} });
  t.after(done);
  assert.equal(other.magic, null);
  assert.equal(noteView(other, 'Ana').prose, null);
});

test('an Abilities section inside Advancement shows once, in its own place', async (t) => {
  const { vault: other, cleanup: done } = await tempVault({
    'Magic.md': MAGIC,
    'Ana.md': NOTE('Red', ['- Day 10: Drank Red.', '', '### Abilities', '', '- Day 12: [[Spark]].', '', 'Learned slowly.']),
    'Spark.md': '---\nType: Ability\nColors: [Red]\nNeeds: solo\n---\n# Spark\n',
  }, { colorWords: COLORS });
  t.after(done);
  const ana = other.magic.people.find((p) => p.id === 'Ana');
  assert.equal(ana.extra.advancement, '');
  assert.match(ana.extra.abilities, /Learned slowly/);
});
