// The notes-as-data layer, against a throwaway vault.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Vault } from '../lib/vault.js';
import { tempVault } from './helpers.js';
import { powersFor } from '../lib/magic.js';
import { pitchesIn, readWallLine, settlePitch } from '../lib/walls.js';
import { settlePitch as settlePitchInNote } from '../lib/edits.js';
import { noteView } from '../lib/views.js';
import { search } from '../lib/search.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1', Purple: '#8a55c9' };

const FILES = {
  'Canon/Magic.md': `---
Type: Canon
---
# Magic

## The Six Colors

- **Red:** warmth. Sparks and embers.
- **Green:** roots. Sap and spores.
- **Blue:** echoes. Songs and faces.
- **Purple:** tides. Near and far.

## Solo Bounds

### Red

**Max**
- Dries a net.

**Wall**
- Saving a summer is Red + Purple.
- Nothing answers at sea. Not Red + Blue.
- Long crossings usually need Green.

### Green

**Nature**
- Sleeps in winter.

**Max**
- Wakes a root.

**Wall**
- Moss wants shade. Green + Red grows without it.

## Pairs

Read as: spark → result.

- **Red + Green:** feed roots with heat → Sunloam, growth paid for in daylight. (Reviewed.)
  - Thaws a field.
  - Grows by lamplight.
- **Red + Purple:** light in two places → Afterglow.
- **Red + Blue:** color a thought → Canticle, a tune that glows in the dark. (On hold. Needs another pass.)
- **Green + Blue:** a responsive vine → Tendril.
- **Green + Purple:** a delayed bud → Wintering, life slowed between seasons.
- **Blue + Purple:** a distant echo → Sounding.

## Open Questions

- Does Green dream in January?
- Do Blue + Purple echoes fade?
`,
  'Canon/Combos.md': `# Combos

**Sort**
- Main (for the harbor): Beaconwood, Low Water
- Shelf (spare parts): Whale Road, Ghost, Litany

## Main

### Beaconwood (Red + Green + Blue)
A buoy that answers back.
- At first: gather driftwood.
- In time: a whole channel of them.
- Verdict: keep

### Low Water (Red + Blue + Purple)
Every puddle holds the same moon.
- At first: one cup of it.

## Shelf

### Whale Road (Green + Blue + Purple)
Knows the way home.
- Price: louder storms.
- Just a loose note with no label.
- Verdict: later

### Long Summer (Red + Green + Purple)
Fruit out of season.
`,
  'Canon/Ties.md': `# Ties

## Group

- **[[Characters/Mira|Mims]] & [[Characters/Nilo|Nilo]]:** they share one lantern.
- **Mims / Nilo:** they row at night.
- **Nilo's debt to the ferry:** he pays in rope.
- **Not a relationship:** nobody here.
`,
  'Characters/Mira.md': `---
Type: Character
Colors: [Red, Green]
---
# Mira

Rents a boat from Nilo. She mends sails.
`,
  'Characters/Nilo.md': `---
Type: Character
Colors: green, BLUE, purple
---
# Nilo

Never learned to swim.
`,
  'Characters/Idra.md': `---
Type: Character
Colors:
---
# Idra

Sings.
`,
  'Characters/Bad.md': `---
Type: Character
Colors: [Red, Red, Plaid]
---
# Bad

Nothing.
`,
  'Places.md': '# Places\n\nFerries run on Blue + Purple now.\n\nThe Red door is only a door.\n',
};

let root;
let vault;
let cleanup;

before(async () => {
  ({ root, vault, cleanup } = await tempVault(FILES, { colorWords: COLORS }));
});
after(() => cleanup());

const color = (name) => vault.magic.colors.find((c) => c.name === name);
const pair = (key) => vault.magic.pairs.find((p) => p.key === key);
const triple = (name) => vault.magic.triples.find((t) => t.name === name);

test('colors read their domain, max, walls and nature', () => {
  const red = color('Red');
  assert.equal(red.label, 'warmth');
  assert.equal(red.detail, 'Sparks and embers.');
  assert.equal(red.max.length, 1);
  assert.equal(red.wall.length, 3);
  assert.equal(color('Green').nature[0].text, 'Sleeps in winter.');
});

test('the six colors list links each color to its page, and nothing else', () => {
  const html = noteView(vault, 'Canon/Magic').html;
  const list = html.slice(html.indexOf('id="the-six-colors"'), html.indexOf('</ul>'));
  for (const name of ['Red', 'Green', 'Blue', 'Purple']) {
    assert.match(list, new RegExp(`<a class="mention" href="/colors/${name.toLowerCase()}" data-color="${name.toLowerCase()}"><span class="hue"[^>]*>${name}</span></a>`));
  }
  assert.equal(html.match(/data-color=/g).length, 4);
});

test('pairs read their name, discovery, status and details', () => {
  const m = pair('red+green');
  assert.equal(m.name, 'Sunloam');
  assert.equal(m.gist.text, "Growth paid for in daylight.");
  assert.equal(m.early.text, 'feed roots with heat');
  assert.equal(m.status, 'reviewed');
  assert.deepEqual(m.details.map((d) => d.text), ['Thaws a field.', 'Grows by lamplight.']);
  assert.equal(pair('red+purple').name, 'Afterglow');
  assert.equal(pair('red+purple').status, 'unreviewed');
  assert.equal(pair('red+blue').status, 'on hold');
  assert.equal(pair('red+blue').statusNote.text, 'Needs another pass.');
});

test('triples read their tier, summary, fields and verdict', () => {
  const j = triple('Beaconwood');
  assert.equal(j.tier, 'Main');
  assert.deepEqual(j.colors, ['Red', 'Green', 'Blue']);
  assert.equal(j.summary.text, 'A buoy that answers back.');
  assert.equal(j.verdict.text, 'keep');
  assert.deepEqual(j.fields.map((f) => f.label), ['At first', 'In time']);
  const e = triple('Whale Road');
  assert.deepEqual(e.fields.map((f) => f.label), ['Price', null]);
  assert.equal(vault.magic.tierNotes.Main, 'for the harbor');
});

test('combos match in any order', () => {
  const ref = pair('red+green').fromWalls;
  assert.ok(ref.some((p) => p.text.includes('Green + Red grows without it')));
});

test('a limit routes to the color it names, in both directions', () => {
  const toPurple = color('Red').partners.find((p) => p.color === 'Purple');
  assert.ok(toPurple.needs.some((w) => w.text.includes('Saving a summer')));
  const green = color('Red').partners.find((p) => p.color === 'Green');
  assert.ok(green.needs.some((w) => w.text.includes('Long crossings')));
  assert.ok(green.neededBy.some((w) => w.text.includes('Moss wants shade')));
});

test('"Not Red + Blue" never counts as pointing at Red + Blue', () => {
  const toBlue = color('Red').partners.find((p) => p.color === 'Blue');
  assert.ok(!toBlue.needs.some((w) => w.text.includes('Nothing answers')));
  assert.ok(!pair('red+blue').fromWalls.some((p) => p.text.includes('Nothing answers')));
});

test('a wall saying "Not Red + Blue" lands under Ruled out for that pair only', () => {
  assert.deepEqual(pair('red+blue').ruledOut.map((p) => p.text), ['Nothing answers at sea. Not Red + Blue.']);
  assert.equal(pair('red+blue').ruledOut[0].from.section, 'Red');
  assert.deepEqual(pair('red+purple').ruledOut, [], 'a wall that points at a pair does not rule it out');
  assert.ok(pair('red+purple').fromWalls.length);
});

test('"Not" outside the walls does not rule anything out', async () => {
  const target = path.join(root, 'Canon/Magic.md');
  await writeFile(path.join(root, 'Aside.md'), '# Aside\n\nCertainly not Blue + Purple, says Nilo.\n');
  await writeFile(target, FILES['Canon/Magic.md'].replace('- Sleeps in winter.', '- Sleeps in winter.\n\n## Other\n\nNot Green + Blue.\n\n### Green Again\n'));
  await vault.refresh();
  assert.deepEqual(pair('blue+purple').ruledOut, []);
  assert.deepEqual(pair('green+blue').ruledOut, []);
  await rm(path.join(root, 'Aside.md'));
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

const SIX = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
const reads = (self, line) =>
  readWallLine(line, self, SIX).map((r) =>
    r.kind === 'solo' ? `solo ${r.color}` : r.kind === 'undecided' ? 'undecided' : `${r.kind === 'ruledOut' ? 'out' : r.how} ${[...r.colors].sort().join('+')}`,
  );

test('a wall line is read for each of the six things it can do', () => {
  assert.deepEqual(reads('Yellow', 'Working in fog is Yellow + Green.'), ['named Green+Yellow']);
  assert.deepEqual(reads('Red', 'A long, windless crossing usually needs Orange.'), ['words Orange+Red']);
  assert.deepEqual(reads('Purple', 'No tune of its own. Every echo is Blue.'), ['solo Blue']);
  assert.deepEqual(reads('Yellow', 'Not Yellow + Blue.'), ['out Blue+Yellow']);
  assert.deepEqual(reads('Green', 'A reef that hums at dusk is Green + Blue + Purple.'), ['named Blue+Green+Purple']);
  assert.deepEqual(reads('Green', 'Ringing a bell underwater is a combo.'), ['undecided']);
  assert.deepEqual(reads('Green', 'Nothing floats twice.'), []);
});

test('one wall line can do several things, sentence by sentence', () => {
  assert.deepEqual(
    reads('Green', 'A long crossing usually needs Orange. Purple shortens any crossing. One crew in every harbor is Green + Orange + Purple.'),
    ['words Green+Orange', 'words Green+Purple', 'named Green+Orange+Purple'],
  );
  assert.deepEqual(
    reads('Orange', 'Not Orange + Yellow. Weaving mist is Orange + Blue, or maybe Orange + Purple.'),
    ['out Orange+Yellow', 'named Blue+Orange', 'named Orange+Purple'],
  );
});

test('pointing at a pair in words, against handing off and mentioning itself', () => {
  assert.deepEqual(reads('Orange', 'Wet sails drag, so calm days want Green.'), ['words Green+Orange']);
  assert.deepEqual(reads('Blue', 'A second verse perhaps takes Yellow.'), ['words Blue+Yellow']);
  assert.deepEqual(reads('Red', 'Try a lantern, or some Orange combo.'), ['words Orange+Red'], 'a colored combo names its partner');
  assert.deepEqual(reads('Purple', 'Rust on a hinge is Orange.'), ['solo Orange']);
  assert.deepEqual(reads('Red', 'A nest belongs to Green, feathers and all.'), ['solo Green']);
  assert.deepEqual(reads('Orange', 'Blowing glass is solo Orange.'), []);
  assert.deepEqual(reads('Green', 'Painting fog is solo Purple.'), ['solo Purple']);
  assert.deepEqual(reads('Green', "Nobody borrows Green's own garden."), []);
  assert.deepEqual(reads('Blue', 'Blue alone hums at dusk. A rested Blue hums longer.'), []);
});

test('needing two colors at once points at the triple too', () => {
  assert.deepEqual(reads('Yellow', 'Raising a mast needs Red, Purple or both.'), ['words Red+Yellow', 'words Purple+Yellow', 'words Purple+Red+Yellow']);
  assert.deepEqual(reads('Yellow', 'Raising a mast needs Red and Purple.'), ['words Purple+Red+Yellow']);
});

test('ruling out only happens when the negative sits right against the color', () => {
  assert.deepEqual(reads('Green', 'A garden with no fence is Green + Yellow.'), ['named Green+Yellow']);
  assert.deepEqual(reads('Green', 'Not Orange.'), ['out Green+Orange']);
  assert.deepEqual(reads('Green', "Doesn't need Orange."), ['out Green+Orange']);
  assert.deepEqual(reads('Green', 'Not Green + Orange or Green + Purple.'), ['out Green+Orange', 'out Green+Purple']);
  assert.deepEqual(reads('Green', 'Not Green + Yellow + Purple.'), ['out Green+Purple+Yellow']);
});

test('a combo with its colors named is not undecided', () => {
  assert.deepEqual(reads('Orange', 'A singing bottle is a combo, Orange + Blue.'), ['named Blue+Orange']);
});

test('wall lines reach the pages they point at, and only those', async () => {
  const target = path.join(root, 'Canon/Magic.md');
  await writeFile(
    target,
    FILES['Canon/Magic.md'].replace(
      '- Long crossings usually need Green.',
      '- Long crossings usually need Green.\n- Moss is Green.\n- Calling a storm is a combo.\n- A reef that hums at dusk is Red + Green + Blue.\n- Not Red + Blue + Purple.',
    ),
  );
  await vault.refresh();
  assert.ok(pair('red+green').fromWalls.some((p) => p.text === 'Long crossings usually need Green.'), 'a pair pointed at in words');
  assert.deepEqual(color('Green').handedTo.map((p) => p.text), ['Moss is Green.']);
  assert.equal(color('Green').handedTo[0].from.section, 'Red');
  assert.ok(!pair('red+green').fromWalls.some((p) => p.text === 'Moss is Green.'), 'a hand-off is not a pair');
  const toGreen = color('Red').partners.find((p) => p.color === 'Green');
  assert.ok(!toGreen.needs.some((w) => w.text === 'Moss is Green.'), 'a hand-off is not needing a partner');
  assert.ok(!toGreen.needs.some((w) => w.text.includes('Red + Green + Blue')), 'a triple is not needing a partner');
  assert.deepEqual(vault.magic.undecided.map((u) => [u.text, u.color]), [['Calling a storm is a combo.', 'Red']]);
  assert.ok(triple('Beaconwood').fromWalls.some((p) => p.text.includes('A reef that hums')));
  assert.deepEqual(triple('Low Water').ruledOut.map((p) => p.text), ['Not Red + Blue + Purple.']);
  assert.deepEqual(color('Red').wall.at(-1).reads.map((r) => [r.kind, r.key]), [['ruledOut', 'red+blue+purple']]);
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

test('a combo named under Max is a mention, not a limit pointing at it', async () => {
  const target = path.join(root, 'Canon/Magic.md');
  await writeFile(target, FILES['Canon/Magic.md'].replace('- Dries a net.', '- Dries a net, better as Red + Blue.'));
  await vault.refresh();
  assert.ok(!pair('red+blue').fromWalls.some((p) => p.text.includes('Dries a net')));
  assert.ok(pair('red+blue').elsewhere.some((p) => p.text.includes('Dries a net')));
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

const parts = (self, line) =>
  readWallLine(line, self, SIX).map((r) => (r.lead ? `[${r.lead}] ${r.text}` : r.text));

test('each thing a line points at gets only its own part', () => {
  assert.deepEqual(parts('Green', 'A long crossing needs Orange. Purple shortens any crossing. One crew in every harbor is Green + Orange + Purple.'), [
    'A long crossing needs Orange.',
    'Purple shortens any crossing.',
    'One crew in every harbor is Green + Orange + Purple.',
  ]);
  assert.deepEqual(parts('Green', 'Drying nets is Green + Yellow or Green + Orange.'), ['Drying nets is Green + Yellow.', 'Drying nets is Green + Orange.']);
  assert.deepEqual(parts('Yellow', 'Raising a mast needs Red, Purple or both.'), ['Raising a mast needs Red.', 'Raising a mast needs Purple.', 'Raising a mast needs Red and Purple.']);
  assert.deepEqual(parts('Orange', 'Caulking is Orange + Green, gilding is Orange + Red.'), ['Caulking is Orange + Green.', 'Gilding is Orange + Red.']);
});

test('a part keeps the sentence it depends on', () => {
  assert.deepEqual(parts('Yellow', 'Ferries stop for fog and festivals. Yellow + Blue sails through the fog. Yellow + Red, perhaps Yellow + Purple, sails through the festivals.'), [
    '[Ferries stop for fog and festivals.] Yellow + Blue sails through the fog.',
    '[Ferries stop for fog and festivals.] Yellow + Red sails through the festivals.',
    '[Ferries stop for fog and festivals.] Perhaps Yellow + Purple sails through the festivals.',
  ]);
  assert.deepEqual(parts('Purple', "Nobody outruns the moon. That's Purple + Yellow."), ["[Nobody outruns the moon.] That's Purple + Yellow."]);
  assert.deepEqual(parts('Red', 'Burns until the tide turns. After that is Red + Green.'), ['[Burns until the tide turns.] After that is Red + Green.']);
  assert.deepEqual(parts('Green', 'Sleeps all winter. Working in fog is Green + Yellow.'), ['Working in fog is Green + Yellow.'], 'stands alone');
});

test('a bare rule-out takes its subject from the sentence before', () => {
  assert.deepEqual(parts('Orange', 'Weaving mist is Orange + Blue, or maybe Orange + Purple.'), ['Weaving mist is Orange + Blue.', 'Weaving mist is maybe Orange + Purple.']);
  assert.deepEqual(parts('Yellow', 'Never at noon. Naming a storm is Yellow + Blue or Yellow + Red. Not Yellow + Green.'), [
    'Naming a storm is Yellow + Blue.',
    'Naming a storm is Yellow + Red.',
    'Naming a storm is not Yellow + Green.',
  ]);
  assert.deepEqual(parts('Yellow', 'Nothing answers at sea. Not Yellow + Green.'), ['[Nothing answers at sea.] Not Yellow + Green.']);
  assert.deepEqual(parts('Yellow', 'Not Yellow + Green or Yellow + Red.'), ['Not Yellow + Green.', 'Not Yellow + Red.']);
});

test('when a sentence can not be divided, its targets share it', () => {
  const line = 'Rowing needs Green while singing needs Blue.';
  assert.deepEqual(parts('Red', line), [line, line]);
});

test('markup survives in the part', () => {
  assert.deepEqual(parts('Red', 'Wants **two** lanterns and Green. Purple keeps lanterns *lit*.'), ['Wants **two** lanterns and Green.', 'Purple keeps lanterns *lit*.']);
});

test('pages and partner cards get the part, and the whole line stays on the color', async () => {
  const target = path.join(root, 'Canon/Magic.md');
  const line = 'Long crossings need Green. Saving a summer is Red + Purple.';
  await writeFile(target, FILES['Canon/Magic.md'].replace('- Long crossings usually need Green.', `- ${line}`));
  await vault.refresh();
  assert.ok(pair('red+green').fromWalls.some((p) => p.text === 'Long crossings need Green.'));
  assert.ok(pair('red+purple').fromWalls.some((p) => p.text === 'Saving a summer is Red + Purple.'));
  assert.ok(!pair('red+green').fromWalls.some((p) => p.text.includes('Saving a summer')));
  const toGreen = color('Red').partners.find((p) => p.color === 'Green');
  assert.deepEqual(toGreen.needs.map((w) => w.text), ['Long crossings need Green.']);
  assert.ok(color('Red').wall.some((w) => w.text === line));
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

const PITCHED = "Echoes. (Pitch: mooring is Orange + Blue, weaving is Purple + Blue.)";

test('a pitch is not settled, and each idea in it stands alone', () => {
  assert.deepEqual(readWallLine(PITCHED, 'Blue', SIX), []);
  assert.deepEqual(pitchesIn(PITCHED, 'Blue', SIX).map((p) => [p.clause, p.text]), [
    ['mooring is Orange + Blue', 'Mooring is Orange + Blue.'],
    ['weaving is Purple + Blue', 'Weaving is Purple + Blue.'],
  ]);
  assert.deepEqual(pitchesIn('Limit. (Pitch: maybe nobody can.)', 'Blue', SIX).map((p) => p.reads), [[]], 'a pitch with no colors is still a pitch');
  assert.deepEqual(pitchesIn('Plain limit.', 'Blue', SIX), []);
});

test('accepting makes an idea a sentence of the line, rejecting removes it', () => {
  const accepted = settlePitch(PITCHED, 'mooring is Orange + Blue', true);
  assert.equal(accepted, 'Echoes. Mooring is Orange + Blue. (Pitch: weaving is Purple + Blue.)');
  assert.deepEqual(reads('Blue', accepted), ['named Blue+Orange']);
  assert.equal(settlePitch(PITCHED, 'weaving is Purple + Blue', false), 'Echoes. (Pitch: mooring is Orange + Blue.)');
  assert.equal(settlePitch(accepted, 'weaving is Purple + Blue', false), 'Echoes. Mooring is Orange + Blue.');
  assert.equal(settlePitch('Echoes. (Pitch: weaving is Purple + Blue.) Also tired.', 'weaving is Purple + Blue', true), 'Echoes. Weaving is Purple + Blue. Also tired.');
  assert.equal(settlePitch(PITCHED, 'something else', true), null);
});

test('a pitched idea shows as pitched until it is accepted', async () => {
  const target = path.join(root, 'Canon/Magic.md');
  await writeFile(target, FILES['Canon/Magic.md'].replace('- Long crossings usually need Green.', '- Hot. (Pitch: whistling at sea is Red + Blue.)'));
  await vault.refresh();
  assert.deepEqual(vault.magic.pitches.map((p) => [p.text, p.color, p.keys]), [['Whistling at sea is Red + Blue.', 'Red', ['red+blue']]]);
  assert.deepEqual(pair('red+blue').pitched.map((p) => p.text), ['Whistling at sea is Red + Blue.']);
  assert.ok(!pair('red+blue').fromWalls.some((p) => p.text.includes('Whistling at sea')));
  assert.deepEqual(color('Red').partners.find((p) => p.color === 'Blue').needs, []);
  await settlePitchInNote(vault, 'Canon/Magic', 'Red', 'Hot. (Pitch: whistling at sea is Red + Blue.)', 'whistling at sea is Red + Blue', true);
  assert.deepEqual(vault.magic.pitches, []);
  assert.ok(pair('red+blue').fromWalls.some((p) => p.text === 'Whistling at sea is Red + Blue.'));
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

test('open questions land on the colors and combos they name', () => {
  assert.ok(color('Green').questions.some((q) => q.text.includes('January')));
  assert.ok(pair('blue+purple').questions.some((q) => q.text.includes('echoes')));
});

test('passages in other notes are found', () => {
  assert.ok(pair('blue+purple').elsewhere.some((p) => p.from.id === 'Places' && p.text.includes('Ferries')));
  assert.ok(color('Blue').elsewhere.some((p) => p.from.id === 'Places'));
});

test('Colors accepts a list, a comma string or nothing, in any case', () => {
  const held = (id) => vault.magic.people.find((p) => p.id === id).colors;
  assert.deepEqual(held('Characters/Mira'), ['Red', 'Green']);
  assert.deepEqual(held('Characters/Nilo'), ['Green', 'Blue', 'Purple']);
  assert.deepEqual(held('Characters/Idra'), []);
});

test('holders join onto colors, pairs and triples', () => {
  const titles = (x) => x.holders.map((h) => h.title);
  assert.ok(titles(color('Red')).includes('Mira'));
  assert.deepEqual(titles(pair('red+green')).filter((t) => t !== 'Bad'), ['Mira']);
  assert.deepEqual(titles(triple('Whale Road')), ['Nilo']);
  assert.deepEqual(titles(triple('Beaconwood')), []);
});

test('bad Colors values warn on the note instead of breaking anything', () => {
  const warnings = noteView(vault, 'Characters/Bad').warnings.join(' ');
  assert.match(warnings, /"Plaid"/);
  assert.match(warnings, /Red is listed twice/);
});

test('a character page knows their powers and where the next color leads', () => {
  const two = powersFor(vault.magic, 'Characters/Mira');
  assert.deepEqual(two.pairs.map((p) => p.name), ['Sunloam']);
  assert.deepEqual(two.next.map((n) => `${n.add}:${n.name}`).sort(), ['Blue:Beaconwood', 'Purple:Long Summer']);
  const three = powersFor(vault.magic, 'Characters/Nilo');
  assert.deepEqual(three.triples.map((t) => t.name), ['Whale Road']);
  assert.equal(three.next.length, 0);
  assert.equal(powersFor(vault.magic, 'Places'), null);
});

test('things that do not line up are reported', () => {
  const issues = vault.magic.issues.join('\n');
  assert.match(issues, /"Ghost", but no combo has that name/);
  assert.match(issues, /Long Summer|Litany/);
  assert.match(issues, /No entry for the triple Red \+ Blue \+ Purple|Litany/);
});

test('relationships join labelled bullets and character notes', () => {
  const rel = vault.cast.relationships.find((r) => r.a.title === 'Mira' && r.b.title === 'Nilo');
  assert.equal(rel.entries.length, 3);
  assert.ok(rel.entries.some((e) => e.html.includes('share one lantern')));
  assert.ok(rel.entries.some((e) => e.html.includes('row at night')));
  assert.ok(rel.entries.some((e) => e.html.includes('Rents a boat')));
  assert.ok(!rel.entries.some((e) => e.html.includes('mends sails')), 'only sentences naming them');
});

test('pairs with nothing written are listed as gaps', () => {
  const gap = vault.cast.gaps.map((g) => `${g.a.title}/${g.b.title}`);
  assert.ok(gap.includes('Idra/Nilo'));
  assert.ok(!gap.includes('Mira/Nilo'));
});

test('a single named character becomes a theme, not a relationship', () => {
  const nilo = vault.cast.people.find((p) => p.title === 'Nilo');
  assert.equal(nilo.themes[0].label, "Nilo's debt to the ferry");
});

test('color combos in any note link to their page; repeats do not', async () => {
  const html = noteView(vault, 'Places').html;
  assert.match(html, /<a class="combo" href="\/combo\/blue\+purple"/);
  await writeFile(path.join(root, 'Odd.md'), 'Red + Red does nothing.\n');
  await vault.refresh();
  assert.doesNotMatch(noteView(vault, 'Odd').html, /class="combo"/);
  await rm(path.join(root, 'Odd.md'));
  await vault.refresh();
});

test('hub pages come up in search', () => {
  assert.equal(search(vault, 'sunloam')[0].url, '/combo/red+green');
  assert.equal(search(vault, 'beaconwood')[0].url, '/combo/red+green+blue');
  assert.equal(search(vault, 'green')[0].url, '/colors/green');
});

test('editing a note updates the hub data', async () => {
  const before = color('Red').max.length;
  const target = path.join(root, 'Canon/Magic.md');
  await writeFile(target, FILES['Canon/Magic.md'].replace('- Dries a net.', '- Dries a net.\n- Toasts bread.'));
  await vault.refresh();
  assert.equal(color('Red').max.length, before + 1);
  await writeFile(target, FILES['Canon/Magic.md']);
  await vault.refresh();
});

test('a vault with no magic notes still works', async () => {
  const empty = await mkdtemp(path.join(tmpdir(), 'wiki-empty-'));
  await writeFile(path.join(empty, 'Note.md'), '# Note\n');
  const v = new Vault(empty, { colorWords: COLORS });
  await v.refresh();
  assert.equal(v.magic.pairs.length, 0);
  assert.match(v.magic.issues.join(' '), /Solo Bounds/);
  assert.equal(noteView(v, 'Note').title, 'Note');
  await rm(empty, { recursive: true, force: true });
});
