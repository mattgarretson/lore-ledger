// Giving characters colors. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { withColorsProp } from '../lib/props.js';
import { tempWiki } from './helpers.js';
import { powersFor } from '../lib/magic.js';
import { noteView } from '../lib/views.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1', Purple: '#8a55c9' };
const MAGIC = `# Magic

## The Six Colors

- **Red:** warmth.
- **Green:** roots.
- **Blue:** echoes.
- **Purple:** tides.

## Solo Bounds

### Red

**Max**
- Fire.

## Pairs

- **Red + Green:** warm roots → Sunloam, growth paid for in daylight.
- **Red + Blue:** heat → Canticle, night music.

## Main

### Beaconwood (Red + Green + Blue)
A boat to finish.
`;
const NILO = '---\nType: Character\nStatus: Settled\nGroup: Watch\nColors:\n---\n\n# Nilo\n\nQuiet.\n';
const ID = 'Nilo';

let root;
let vault;
let base;
let stop;
const file = () => path.join(root, 'Nilo.md');
const set = (color, on, id = ID, headers = {}) =>
  fetch(`${base}/api/colors`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ id, color, on }),
  });
const write = async (text) => {
  await writeFile(file(), text);
  await vault.refresh();
};

before(async () => {
  ({ root, vault, base, stop } = await tempWiki({ 'Magic.md': MAGIC, 'Place.md': '---\nType: Place\n---\n# Place\n', 'Nilo.md': NILO }, { colorWords: COLORS }, { host: '127.0.0.1' }));
});
after(() => stop());
beforeEach(() => write(NILO));

test('adding a color changes only the Colors line', async () => {
  assert.equal((await set('Red', true)).status, 200);
  assert.equal(await readFile(file(), 'utf8'), NILO.replace('Colors:\n', 'Colors: [Red]\n'));
});

test('two colors read as their pair, three as their triple', async () => {
  await set('Green', true);
  await set('Red', true);
  assert.match(await readFile(file(), 'utf8'), /Colors: \[Green, Red\]\n/, 'kept in the order they were added');
  const two = powersFor(vault.magic, ID);
  assert.deepEqual(two.colors, ['Green', 'Red']);
  assert.deepEqual(two.pairs.map((p) => p.name), ['Sunloam']);
  assert.deepEqual(vault.magic.pairs.find((p) => p.name === 'Sunloam').holders.map((h) => h.id), [ID]);
  assert.deepEqual(two.next.map((n) => n.name), ['Beaconwood']);

  await set('Blue', true);
  const three = powersFor(vault.magic, ID);
  assert.deepEqual(three.triples.map((t) => t.name), ['Beaconwood']);
  assert.deepEqual(three.pairs.map((p) => p.name).sort(), ['Canticle', 'Sunloam']);
});

test('colors are read in the order written, which is the order they are drunk', async () => {
  await write(NILO.replace('Colors:\n', 'Colors: [Blue, Red]\n'));
  assert.deepEqual(vault.magic.people.find((p) => p.id === ID).colors, ['Blue', 'Red']);
  assert.deepEqual(powersFor(vault.magic, ID).colors, ['Blue', 'Red']);
  // Pairs are the same pair whichever color comes first.
  assert.deepEqual(powersFor(vault.magic, ID).pairs.map((p) => p.name), ['Canticle']);
});

test('removing a color keeps the others in order', async () => {
  for (const c of ['Blue', 'Red', 'Green']) await set(c, true);
  await set('Red', false);
  assert.match(await readFile(file(), 'utf8'), /Colors: \[Blue, Green\]\n/);
});

const order = (colors, id = ID, headers = {}) =>
  fetch(`${base}/api/color-order`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ id, colors, expected: vault.magic.people.find((p) => p.id === id)?.colors ?? [] }),
  });

test('putting colors in a new order rewrites only the Colors line', async () => {
  await write(NILO.replace('Colors:\n', 'Colors: [Red, Blue]\n'));
  assert.equal((await order(['Blue', 'Red'])).status, 200);
  assert.equal(await readFile(file(), 'utf8'), NILO.replace('Colors:\n', 'Colors: [Blue, Red]\n'));
  assert.deepEqual(powersFor(vault.magic, ID).colors, ['Blue', 'Red']);
});

test('a new order must be the colors they already have', async () => {
  await write(NILO.replace('Colors:\n', 'Colors: [Red, Blue]\n'));
  const before = await readFile(file(), 'utf8');
  assert.equal((await order(['Green', 'Red'])).status, 409, 'a different color');
  assert.equal((await order(['Red'])).status, 409, 'one missing');
  assert.equal((await order(['Red', 'Blue', 'Green'])).status, 409, 'one extra');
  assert.equal((await order(['Red', 'Red'])).status, 400, 'a repeat');
  assert.equal((await order(['Plaid', 'Red'])).status, 400, 'not a color');
  assert.equal((await order(['Blue', 'Red'], 'Place')).status, 404);
  assert.equal((await order(['Blue', 'Red'], ID, { origin: 'https://evil.example' })).status, 403);
  assert.equal(await readFile(file(), 'utf8'), before);
});

test('a new order keeps unrecognised entries, after the colors', async () => {
  await write(NILO.replace('Colors:\n', 'Colors: [Red, Plaid, blue]\n'));
  assert.equal((await order(['Blue', 'Red'])).status, 200);
  assert.match(await readFile(file(), 'utf8'), /Colors: \[Blue, Red, Plaid\]\n/);
});

test('removing the last color leaves the property empty, not gone', async () => {
  await set('Red', true);
  await set('Red', false);
  assert.equal(await readFile(file(), 'utf8'), NILO);
});

test('a fourth color is refused', async () => {
  for (const c of ['Red', 'Green', 'Blue']) await set(c, true);
  const res = await set('Purple', true);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /three/);
  assert.doesNotMatch(await readFile(file(), 'utf8'), /Purple/);
});

test('adding a color twice or removing one they lack changes nothing', async () => {
  await set('Red', true);
  const once = await readFile(file(), 'utf8');
  assert.equal((await set('Red', true)).status, 200);
  assert.equal((await set('Blue', false)).status, 200);
  assert.equal(await readFile(file(), 'utf8'), once);
});

test('a character with no Colors property gets one', async () => {
  await write('---\nType: Character\n---\n# Nilo\n');
  await set('Blue', true);
  assert.equal(await readFile(file(), 'utf8'), '---\nType: Character\nColors: [Blue]\n---\n# Nilo\n');
});

test('the list form Obsidian writes is understood and replaced whole', async () => {
  await write('---\nType: Character\ncolors:\n  - red\n  - Blue\nGroup: Watch\n---\n# Nilo\n');
  await set('Green', true);
  assert.equal(await readFile(file(), 'utf8'), '---\nType: Character\ncolors: [red, Blue, Green]\nGroup: Watch\n---\n# Nilo\n');
  await set('Red', false);
  assert.equal(await readFile(file(), 'utf8'), '---\nType: Character\ncolors: [Blue, Green]\nGroup: Watch\n---\n# Nilo\n');
});

test('a typo in Colors stays put so its warning still shows', async () => {
  await write('---\nType: Character\nColors: [Plaid]\n---\n# Nilo\n');
  await set('Red', true);
  assert.match(await readFile(file(), 'utf8'), /Colors: \[Plaid, Red\]/);
  assert.match(noteView(vault, ID).warnings.join(), /Plaid/);
});

test('it works from the file as it is now, keeping edits from elsewhere', async () => {
  // The wiki hasn't noticed this change arrive yet.
  await writeFile(file(), NILO.replace('Quiet.', 'Written on the phone.').replace('Colors:\n', 'Colors: [Blue]\n'));
  await set('Red', true);
  const text = await readFile(file(), 'utf8');
  assert.match(text, /Written on the phone/);
  assert.match(text, /Colors: \[Blue, Red\]/);
});

test('Windows line endings and a BOM survive', async () => {
  await write('﻿---\r\nType: Character\r\nColors:\r\n---\r\n# Nilo\r\n');
  await set('Red', true);
  assert.equal(await readFile(file(), 'utf8'), '﻿---\r\nType: Character\r\nColors: [Red]\r\n---\r\n# Nilo\r\n');
});

test('broken properties are left alone', async () => {
  const broken = '---\nType: [oops\nColors:\n---\n# Nilo\n';
  await writeFile(file(), broken);
  // The wiki's last good copy still knows Nilo is a character.
  assert.equal((await set('Red', true)).status, 422);
  assert.equal(await readFile(file(), 'utf8'), broken);
});

test('only characters and real colors are accepted', async () => {
  assert.equal((await set('Plaid', true)).status, 400);
  assert.equal((await set('Red', true, 'Place')).status, 404);
  assert.equal((await set('Red', true, '../outside')).status, 404);
  assert.equal(await readFile(file(), 'utf8'), NILO);
  assert.doesNotMatch(await readFile(path.join(root, 'Place.md'), 'utf8'), /Colors/);
});

test('another website can not change colors, and bad requests are refused', async () => {
  assert.equal((await set('Red', true, ID, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/colors`)).status, 405);
  const noFlag = await fetch(`${base}/api/colors`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: ID, color: 'Red' }),
  });
  assert.equal(noFlag.status, 400);
  assert.equal(await readFile(file(), 'utf8'), NILO);
});

test('a change that would disturb anything else is refused', () => {
  assert.equal(withColorsProp('No properties here.\n', ['Red']), null);
  assert.equal(withColorsProp('---\nColors: "unclosed\n---\n', ['Red']), null);
});
