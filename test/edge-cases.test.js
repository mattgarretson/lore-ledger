// Notes written in ways the first versions didn't expect, found in a review: other bullet
// markers, notes under notes, repeat doses, comments typed into a form, and where new lines land.
// Runs against throwaway vaults, never the real one.
import { attachedBlock } from '../lib/targets.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { checkAdvancement, readAdvancement, stateOn } from '../lib/ladder.js';
import { readLadderSteps, readLines, readMilestone, readScale } from '../lib/noteshape.js';
import { changeAbilities, changeMilestones } from '../lib/bullets.js';
import { readCalendar, readSettings } from '../lib/wikidata.js';
import { dayView } from '../lib/views.js';
import { tempVault, tempWiki } from './helpers.js';

const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
const COLORS = Object.fromEntries(NAMES.map((n) => [n, '#888888']));
const milestones = (lines) => readAdvancement(`## Advancement\n\n${lines.join('\n')}\n`, NAMES).milestones;

/* ---------- reading ---------- */

test('milestones written with *, + or a closing-hash heading read; numbered ones are flagged', () => {
  const read = readAdvancement('## Advancement ##\n\n* Day 1: Drank Red.\n+ Day 2: Red at soft cap.\n1. Day 3: Drank Blue.\n', NAMES);
  assert.deepEqual(read.milestones.map((m) => m.day), [1, 2]);
  assert.equal(read.unread.length, 1, 'the numbered line is flagged, not skipped');
});

test('notes under a ladder step or a Scale line aren’t read as steps or tiers', () => {
  const steps = readLadderSteps(readLines('## The Ladder\n\n1. One\n2. Two\n   1. a note\n   2. another\n3. Three\n'));
  assert.deepEqual(steps, ['One', 'Two', 'Three']);
  const scale = readScale(readLines('## Scale\n\n- Solo: a whole pier.\n  - Pair: just a note\n- Pair: a row of piers.\n'));
  assert.equal(scale.pair, 'a row of piers');
});

test('a repeat dose doesn’t reset the bar, and a stray “started” after “finished” is flagged', () => {
  const twice = milestones(['- Day 1: Drank Red.', '- Day 5: Red at soft cap.', '- Day 10: Drank Red.']);
  const red = stateOn(twice, 12, NAMES).colors[0];
  assert.equal(red.softCap, true);
  assert.notEqual(red.level, 0);

  const back = milestones(['- Day 1: Drank Red.', '- Day 2: Red at soft cap.', '- Day 3: Drank Blue.', '- Day 4: Blue at soft cap.', '- Day 5: Built the Red + Blue dual system.', '- Day 6: Finished the first consolidation.', '- Day 7: Started the first consolidation.']);
  assert.equal(stateOn(back, 8, NAMES).consolidating, null, 'it stays finished');
  assert.match(checkAdvancement(back, ['Red', 'Blue'], NAMES).join(), /first consolidation was already finished/);
});

test('one unplanned drink is flagged once, not again as the wrong order', () => {
  const said = checkAdvancement(milestones(['- Day 1: Drank Green.', '- Day 2: Green at soft cap.', '- Day 3: Drank Red.']), ['Red', 'Blue'], NAMES);
  assert.equal(said.filter((p) => /Green isn’t under Colors/.test(p)).length, 1);
  assert.equal(said.filter((p) => /Red is drunk/.test(p)).length, 0);
});

test('a color name is matched as written, not as a pattern', () => {
  assert.equal(readMilestone('Drank Rex.', ['Re.']), null);
});

test('an ability listed twice shows once on its page and on the day page', async () => {
  const { vault, cleanup } = await tempVault({
    'Flare.md': '---\nType: Ability\nColors: [Red]\n---\n',
    'Ana.md': '---\nType: Character\nColors: [Red]\n---\n\n## Advancement\n\n- Day 1: Drank Red.\n\n## Abilities\n\n- Day 1: [[Flare]]\n- Day 2: [[Flare|my flare]]\n',
  }, { colorWords: COLORS });
  try {
    assert.equal(vault.magic.abilities.find((a) => a.title === 'Flare').users.length, 1);
    assert.deepEqual(dayView(vault, 5).people[0].abilities.map((a) => a.title), ['Flare']);
    assert.match(vault.magic.people[0].problems.join(), /already listed/);
  } finally {
    await cleanup();
  }
});

/* ---------- the wiki folder ---------- */

test('Settings checks every color name, whatever form the list takes', () => {
  const read = readSettings({ Colors: { 'Red (warm': '#ff0000', Blue: '#0000ff' } });
  assert.deepEqual(read.colorWords, { Blue: '#0000ff' });
  assert.match(read.problems.join(), /should be a name made of letters/);
  assert.match(readSettings({ Colors: { Red: 1122 } }).problems.join(), /reads as a number/);
  assert.deepEqual(readSettings({ Colors: [{ Red: '#ff0000' }, { Blue: '#0000ff' }] }).colorWords, { Red: '#ff0000', Blue: '#0000ff' });
  assert.deepEqual(readSettings({ Colors: 'Red #ff0000, Blue 0000ff' }).colorWords, { Red: '#ff0000', Blue: '#0000ff' });
});

test('a bad name in Settings doesn’t take the wiki down', async () => {
  const { vault, cleanup } = await tempVault({ 'wiki/Settings.md': '---\nColors:\n  "Red (warm": "#ff0000"\n  Blue: "#0000ff"\n---\n', 'A.md': 'Some Blue text.\n' }, { colorWords: COLORS });
  try {
    assert.deepEqual(vault.config.colorWords, { Blue: '#0000ff' });
    assert.ok(vault.notes.get('A'));
  } finally {
    await cleanup();
  }
});

test('Calendar periods skip code, read lines between percent signs, and keep going past a smaller heading', () => {
  const body = '## Periods\r\n\r\n- Day 90: Act 1.\r\n%%\r\n- Day 400: Draft act\r\n%%\r\n```\r\n# not a heading\r\n```\r\n- Day 600: Act 2\r\n### Notes on acts\r\n- Day 700: Act 3\r\n## Other\r\n- Day 800: not a period\r\n';
  assert.deepEqual(readCalendar({ 'Day 0': '2032-03-17' }, body).calendar.periods.map((p) => p.day), [90, 400, 600, 700]);
});

/* ---------- where new lines land ---------- */

const add = (body, day) => changeMilestones(body, { action: 'add', day, words: 'Drank Red' });

test('a new milestone doesn’t take over another line’s notes, or run into words after it', () => {
  assert.equal(add('## Advancement\n\n- Something odd\n  - its sub\n\nEnd\n', 5), '## Advancement\n\n- Something odd\n  - its sub\n- Day 5: Drank Red\n\nEnd\n');
  assert.equal(add('## Advancement\n\nShe climbs slowly.\n\n## Next\n', 5), '## Advancement\n\nShe climbs slowly.\n\n- Day 5: Drank Red\n\n## Next\n');
  assert.equal(add('# A\n\n## Advancement\n', 5), '# A\n\n## Advancement\n\n- Day 5: Drank Red\n', 'the file keeps its last newline');
  assert.equal(changeAbilities('# A\n\n## Abilities\n', { action: 'add', day: 5, link: 'Zap' }), '# A\n\n## Abilities\n\n- Day 5: [[Zap]]\n');
  assert.equal(changeAbilities('## Abilities\n\nShe has few.\n', { action: 'add', day: null, link: 'Zap' }), '## Abilities\n\nShe has few.\n\n- [[Zap]]\n');
});

test('a moved milestone takes its notes along, even after a blank line', () => {
  const body = '## Advancement\n\n- Day 1: Drank Red\n\n  more about day 1\n- Day 9: Red at soft cap\n';
  const out = changeMilestones(body, { action: 'edit', line: 2, block: attachedBlock(body.split('\n'), 2), raw: '- Day 1: Drank Red', day: 12, words: 'Drank Red' });
  assert.equal(out, '## Advancement\n\n- Day 9: Red at soft cap\n- Day 12: Drank Red\n\n  more about day 1\n');
});

/* ---------- what the forms refuse ---------- */

test('%% typed into a form, or a day too big to write, isn’t saved', async () => {
  const ANA = '---\nType: Character\nColors: [Red, Blue]\n---\n\n## Advancement\n\n- Day 1: Drank Red.\n\n%%todo%%\n';
  const { root, put, stop } = await tempWiki({ 'Ana.md': ANA, 'Flare.md': '---\nType: Ability\nColors: [Red]\n---\n' }, { colorWords: COLORS });
  try {
    let res = await put('milestone', { id: 'Ana', action: 'add', day: 2, words: 'Red at 20%, then %% hmm' });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /hidden comment/);
    res = await put('ability', { id: 'Ana', action: 'add', ability: 'Flare', day: 3, note: 'her own %% version' });
    assert.equal(res.status, 400);
    res = await put('milestone', { id: 'Ana', action: 'add', day: 1e21, words: 'Red at 40%' });
    assert.equal(res.status, 400);
    assert.equal(await readFile(path.join(root, 'Ana.md'), 'utf8'), ANA);
  } finally {
    await stop();
  }
});

test('moving a milestone that was already wrong isn’t refused as breaking something new', async () => {
  const ANA = '---\nType: Character\nColors: [Red, Blue]\n---\n\n## Advancement\n\n- Day 1: Drank Red.\n- Day 5: Drank Blue.\n- Day 50: Red at soft cap.\n';
  const { put, stop } = await tempWiki({ 'Ana.md': ANA }, { colorWords: COLORS });
  try {
    const res = await put('milestone', { id: 'Ana', action: 'edit', line: 4, raw: '- Day 5: Drank Blue.', day: 6, words: 'Drank Blue.' });
    assert.equal(res.status, 200, await res.clone().text());
  } finally {
    await stop();
  }
});
