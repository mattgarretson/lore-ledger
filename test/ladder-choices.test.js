// What the milestone form offers (public/ladder-rules.js) against what a save allows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { possibleOn, whyNotThen } from '../public/ladder-rules.js';
import { advancementProblems, readAdvancement } from '../lib/ladder.js';
import { CAPILLARY_LEVELS, MOST_COLORS } from '../lib/noteshape.js';

const names = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
const planned = ['Red', 'Blue', 'Purple'];
const levels = CAPILLARY_LEVELS.map((l) => l.key);
const rules = { mostColors: MOST_COLORS, ceilings: CAPILLARY_LEVELS.filter((l) => l.ceiling).map((l) => l.key) };
/** A whole climb, one line at a time. */
const CLIMB = [
  'Day 1: Drank Red.', 'Day 10: Red at soft cap.', 'Day 11: Drank Blue.', 'Day 20: Blue at soft cap.',
  'Day 21: Red + Blue capillaries overgrown.', 'Day 22: Pruned the Red + Blue capillaries.', 'Day 23: Built the Red + Blue dual system.',
  'Day 24: Started the first consolidation.', 'Day 30: Finished the first consolidation.', 'Day 31: Drank Purple.', 'Day 40: Purple at soft cap.',
  'Day 41: Built the Red + Purple dual system.', 'Day 42: Built the Blue + Purple dual system.', 'Day 43: Managing all six systems.',
  'Day 44: Built the tri-color system.', 'Day 45: Started the final consolidation.', 'Day 50: Finished the final consolidation.',
];
const read = (lines) => {
  const { milestones, unread } = readAdvancement(`## Advancement\n\n${lines.map((l) => `- ${l}`).join('\n')}\n`, names);
  assert.deepEqual(unread, []);
  return milestones;
};
const climbOf = (lines, original = null) => ({ milestones: read(lines), planned, names, rules, levels, original });
const say = (e) => [e.kind, e.which, e.phase, e.color, e.colors?.join('+'), e.level].filter(Boolean).join(' ');
const offered = (lines, day) => possibleOn(climbOf(lines), day).map(say);

test('before the first drink, drinking the first planned color is the only thing offered', () => {
  assert.deepEqual(offered([], 0), ['drank Red']);
  assert.deepEqual(possibleOn({ ...climbOf([]), planned: [] }, 0), []);
});

test('the next line of a full climb is offered at every step, and its repeat never is', () => {
  CLIMB.forEach((line, i) => {
    const before = CLIMB.slice(0, i);
    const [next] = read([line]);
    assert.ok(offered(before, next.day).includes(say(next)), `${line} should be offered`);
    if (next.kind !== 'capillaries') assert.ok(!offered([...before, line], next.day + 1).includes(say(next)), `${line} should not be offered twice`);
  });
});

test('everything offered would save, on every day of every stage', () => {
  let tried = 0;
  for (let i = 0; i <= CLIMB.length; i++) {
    const climb = climbOf(CLIMB.slice(0, i));
    for (const day of [0, 1, 5, 10, 15, 21, 23, 35, 43, 60]) {
      for (const event of possibleOn(climb, day)) {
        const at = climb.milestones.findLastIndex((m) => m.day <= day) + 1;
        const after = climb.milestones.toSpliced(at, 0, { ...climb.milestones[0], ...event, day });
        assert.deepEqual(advancementProblems(after, planned, names).found.map((p) => p.text), [], `${say(event)} on Day ${day} after ${i} lines`);
        tried++;
      }
    }
  }
  assert.ok(tried > 200);
});

test('what doesn’t fit is turned down with the reason, in the save’s own words', () => {
  const climb = climbOf(CLIMB.slice(0, 1));
  assert.match(whyNotThen(climb, { kind: 'drank', color: 'Blue' }, 5), /^Day 5: Blue is drunk before Red reached its soft cap/);
  assert.match(whyNotThen(climb, { kind: 'consolidation', which: 'first', phase: 'finished' }, 5), /comes after the first dual system/);
  assert.match(whyNotThen(climbOf(CLIMB.slice(0, 7)), { kind: 'consolidation', which: 'first', phase: 'finished' }, 25), /hasn’t started yet/);
  assert.match(whyNotThen(climbOf(CLIMB.slice(0, 2)), { kind: 'soft cap', color: 'Red' }, 12), /already in their milestones/);
});

test('changing a milestone never offers what later ones would break on, and always allows what it says', () => {
  const climb = climbOf(CLIMB);
  for (const original of climb.milestones) assert.equal(whyNotThen({ ...climb, original }, original, original.day), null);
  const [red] = climb.milestones;
  assert.deepEqual(possibleOn({ ...climb, original: red }, 1).map(say), ['drank Red']);
  assert.ok(whyNotThen({ ...climb, original: red }, red, 15));
});

test('a mistake that was already there isn’t held against something new', () => {
  const climb = climbOf(['Day 9: Red at soft cap.', 'Day 3: Drank Red.', 'Day 4: Drank Red.']);
  assert.equal(whyNotThen(climb, { kind: 'level', color: 'Red', percent: 40 }, 6), null);
});
