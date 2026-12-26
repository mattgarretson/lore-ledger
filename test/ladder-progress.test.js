// A change that fixes part of what's wrong isn't a new problem, however the warning is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';

const colorWords = { Red: '#a00', Blue: '#00a', Green: '#0a0', Orange: '#e80' };
const ABILITIES = {
  'Chord.md': '---\nType: Ability\nColors: [Red, Blue]\n---\n',
  'Lead.md': '---\nType: Ability\nColors: [Red, Blue]\nNeeds: seasoning\nLed by: Blue\n---\n',
  'Triad.md': '---\nType: Ability\nColors: [Red, Blue, Green]\n---\n',
};
/** @param {string} colors @param {string[]} climb @param {string[]} [abilities] */
const person = (colors, climb, abilities = []) =>
  ['---', 'Type: Character', `Colors: [${colors}]`, '---', '', '## Advancement', '', ...climb.map((l) => '- ' + l),
    '', '## Abilities', '', ...abilities.map((l) => '- ' + l), ''].join('\n');
/** @param {number} day @param {string} words */
const add = (day, words) => /** @type {[string, object]} */ (['milestone', { action: 'add', day, words }]);
/** @param {string} color */
const plan = (color, on = true) => /** @type {[string, object]} */ (['colors', { color, on }]);

/** @type {[string, string, [string, object]][]} */
const PROGRESS = [
  ['planning one of two missing colors', person('', [], ['[[Chord]]']), plan('Red')],
  ['planning the last missing color', person('Red', [], ['[[Chord]]']), plan('Blue')],
  ['drinking one of two missing colors', person('Red, Blue', [], ['[[Chord]]']), add(1, 'Drank Red.')],
  ['the same, with a day on the ability', person('Red, Blue', [], ['Day 100: [[Chord]]']), add(1, 'Drank Red.')],
  ['drinking the last color before fusing', person('Red, Blue', ['Day 1: Drank Red.', 'Day 2: Red at soft cap.'], ['[[Chord]]']), add(3, 'Drank Blue.')],
  ['drinking the last color before the triple', person('Red, Blue, Green', ['Day 1: Drank Red.', 'Day 2: Red at soft cap.', 'Day 3: Drank Blue.', 'Day 4: Blue at soft cap.', 'Day 5: Built the Red + Blue dual system.', 'Day 6: Finished the first consolidation.'], ['[[Triad]]']), add(7, 'Drank Green.')],
  ['drinking a color that turns out not to lead', person('Red, Blue', ['Day 1: Drank Red.', 'Day 2: Red at soft cap.'], ['[[Lead]]']), add(3, 'Drank Blue.')],
  ['drinking one color of a premature dual', person('Red, Blue', ['Day 9: Built the Red + Blue dual system.']), add(1, 'Drank Red.')],
  ['drinking the second color of a premature dual', person('Red, Blue', ['Day 1: Drank Red.', 'Day 2: Red at soft cap.', 'Day 9: Built the Red + Blue dual system.']), add(3, 'Drank Blue.')],
  ['capping one color of a premature dual', person('Red, Blue', ['Day 1: Drank Red.', 'Day 3: Drank Blue.', 'Day 9: Built the Red + Blue dual system.']), add(2, 'Red at soft cap.')],
  ['planning a color that was already drunk', person('Red', ['Day 1: Drank Blue.']), plan('Blue')],
  ['planning a drink that puts another out of place', person('Red', ['Day 1: Drank Blue.', 'Day 2: Blue at soft cap.', 'Day 3: Drank Red.']), plan('Blue')],
];
for (const [name, original, [route, body]] of PROGRESS) {
  test('allowed as progress: ' + name, async (t) => {
    const w = await tempWiki({ ...ABILITIES, 'Ana.md': original }, { colorWords });
    t.after(w.stop);
    const res = await w.put(route, { id: 'Ana', ...body });
    const answer = await res.json();
    assert.equal(res.status, 200, answer.error);
    const file = path.join(w.root, 'Ana.md');
    assert.notEqual(await readFile(file, 'utf8'), original);
    assert.equal((await w.vault.history.list()).length, 1);
    assert.equal((await w.put('undo', { change: answer.change })).status, 200);
    assert.equal(await readFile(file, 'utf8'), original);
  });
}

/** @param {string} text @param {string} raw @param {object} [change] */
const change = (text, raw, change = { action: 'remove' }) =>
  /** @type {[string, object]} */ (['milestone', { line: text.split('---\n').at(-1)?.split('\n').indexOf(raw), raw, ...change }]);
const FUSED = person('Red, Blue', ['Day 1: Drank Red.', 'Day 2: Red at soft cap.', 'Day 3: Drank Blue.', 'Day 4: Blue at soft cap.', 'Day 5: Built the Red + Blue dual system.'], ['Day 6: [[Chord]]']);
const ONE = person('Red, Blue', ['Day 1: Drank Red.'], ['[[Chord]]']);
const LED = person('Blue, Red', ['Day 1: Drank Blue.', 'Day 2: Blue at soft cap.', 'Day 3: Drank Red.'], ['[[Lead]]']);

/** @type {[string, string, [string, object], RegExp][]} */
const BROKEN = [
  ['removing one drunk color when another is already missing', ONE, change(ONE, '- Day 1: Drank Red.'), /Red and Blue haven’t been drunk/],
  ['taking away one color when another is already missing', person('Red', [], ['[[Chord]]']), plan('Red', false), /Red and Blue, which aren’t under Colors/],
  ['removing a dual an ability needs', FUSED, change(FUSED, '- Day 5: Built the Red + Blue dual system.'), /dual system isn’t built yet/],
  ['moving a cap past the dual that needs it', FUSED, change(FUSED, '- Day 4: Blue at soft cap.', { action: 'edit', day: 9, words: 'Blue at soft cap.' }), /Blue hasn’t reached the soft cap/],
  ['a second, separate copy of an existing problem', person('Red', ['Day 1: Blue at soft cap.']), add(2, 'Blue around 20%.'), /Day 2: Blue hasn’t been drunk/],
  ['a different color with the same kind of problem', person('Red', ['Day 1: Blue at soft cap.']), add(2, 'Green at soft cap.'), /Green hasn’t been drunk/],
  ['drinking the second color too soon', person('Red, Blue', ['Day 1: Drank Red.'], ['[[Chord]]']), add(2, 'Drank Blue.'), /before Red reached its soft cap/],
  ['losing the lead an ability needs', LED, change(LED, '- Day 1: Drank Blue.', { action: 'edit', day: 4, words: 'Drank Blue.' }), /Red leads for them|lists it/],
];
for (const [name, original, [route, body], reason] of BROKEN) {
  test('still refused: ' + name, async (t) => {
    const w = await tempWiki({ ...ABILITIES, 'Ana.md': original }, { colorWords });
    t.after(w.stop);
    const res = await w.put(route, { id: 'Ana', ...body });
    const answer = await res.json();
    assert.equal(res.status, 409);
    assert.equal(answer.status, 'breaks-ladder');
    assert.match(answer.error, reason);
    assert.equal(await readFile(path.join(w.root, 'Ana.md'), 'utf8'), original);
    assert.deepEqual(await w.vault.history.list(), []);
  });
}
