// Deciding a combo a wall left open. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';
import { decideWallLine } from '../lib/walls.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1', Purple: '#8a55c9' };
const NAMES = Object.keys(COLORS);
const MAGIC = `---
Type: Canon
---
# Magic

## Solo Bounds

### Red

**Max**
- Calling a storm is a combo.

**Wall**
- Fire only.

### Green

**Max**
- Wakes roots.

**Wall**
- Nothing floats twice.
- Ringing a bell underwater is a combo.
- Talking to fog is a combo (TBD).
- Try a Blue combo. Calling a storm is a combo.

## Other

- Ringing a bell underwater is a combo.

## Pairs

- **Green + Blue:** a responsive vine → Tendril.
`;

let root;
let vault;
let base;
let stop;
const file = () => path.join(root, 'Magic.md');
const decide = (raw, colors, section = 'Green', headers = {}) =>
  fetch(`${base}/api/combo`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ id: 'Magic', section, raw, colors }),
  });

before(async () => {
  ({ root, vault, base, stop } = await tempWiki({ 'Magic.md': MAGIC }, { colorWords: COLORS }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), MAGIC);
  await vault.refresh();
});

test('the wording around the combo stays, and a note about it being undecided goes', () => {
  const go = (raw, colors = ['Green', 'Blue']) => decideWallLine(raw, 'Green', NAMES, colors);
  assert.equal(go('Ringing a bell underwater is a combo.'), 'Ringing a bell underwater is Green + Blue.');
  assert.equal(go('Talking to fog is a combo (TBD).'), 'Talking to fog is Green + Blue.');
  assert.equal(go('Talking to fog is a combo, which one undecided.'), 'Talking to fog is Green + Blue.');
  assert.equal(go('Talking to fog is a combo (in calm weather).'), 'Talking to fog is Green + Blue (in calm weather).');
  assert.equal(go('Which combo does fog take?'), 'Which combo does fog take (Green + Blue)?');
  assert.equal(go('Tall masts take a two-color combo.', ['Green', 'Blue', 'Purple']), 'Tall masts take Green + Blue + Purple.');
});

test('a combo decision preserves the subject even when it starts with an article', () => {
  for (const subject of ['Moving an island', 'Lighting a wick', 'Growing another tree', 'Heating some water']) {
    const before = subject + ' is a combo.';
    assert.equal(decideWallLine(before, 'Purple', NAMES, ['Purple', 'Blue']), subject + ' is Purple + Blue.');
  }
});

test('only the undecided sentence changes', () => {
  assert.equal(decideWallLine('Try a Blue combo. Calling a storm is a combo.', 'Green', NAMES, ['Green', 'Purple']), 'Try a Blue combo. Calling a storm is Green + Purple.');
  assert.equal(decideWallLine('Nothing floats twice.', 'Green', NAMES, ['Green', 'Blue']), null);
});

test('deciding rewrites only that line and it leaves the undecided list', async () => {
  assert.equal(vault.magic.undecided.length, 3);
  const res = await decide('Ringing a bell underwater is a combo.', ['Green', 'Blue']);
  assert.equal(res.status, 200);
  assert.equal(
    await readFile(file(), 'utf8'),
    MAGIC.replace('**Wall**\n- Nothing floats twice.\n- Ringing a bell underwater is a combo.', '**Wall**\n- Nothing floats twice.\n- Ringing a bell underwater is Green + Blue.'),
  );
  assert.ok(!vault.magic.undecided.some((u) => u.text.startsWith('Ringing')));
  const pair = vault.magic.pairs.find((p) => p.key === 'green+blue');
  assert.ok(pair.fromWalls.some((p) => p.text === 'Ringing a bell underwater is Green + Blue.'));
});

test('windows line endings survive', async () => {
  await writeFile(file(), MAGIC.replace(/\n/g, '\r\n'));
  await vault.refresh();
  assert.equal((await decide('Talking to fog is a combo (TBD).', ['Green', 'Blue'])).status, 200);
  const text = await readFile(file(), 'utf8');
  assert.ok(text.includes('- Talking to fog is Green + Blue.\r\n'));
  assert.ok(!/[^\r]\n/.test(text));
});

test('a line changed elsewhere, or outside that wall, is left alone', async () => {
  assert.equal((await decide('Gone by now is a combo.', ['Green', 'Blue'])).status, 409);
  assert.equal((await decide('Calling a storm is a combo.', ['Red', 'Blue'], 'Red')).status, 409, 'that line is under Max');
  assert.equal(await readFile(file(), 'utf8'), MAGIC);
});

test('the colors have to make a combo with this wall in it', async () => {
  const raw = 'Ringing a bell underwater is a combo.';
  for (const colors of [['Green'], ['Red', 'Blue'], ['Green', 'Green'], ['Green', 'Puce'], ['Green', 'Red', 'Blue', 'Purple']]) {
    assert.equal((await decide(raw, colors)).status, 400, colors.join());
  }
  assert.equal(await readFile(file(), 'utf8'), MAGIC);
});

const pitch = (body, headers = {}) =>
  fetch(`${base}/api/pitch`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ id: 'Magic', section: 'Green', ...body }),
  });
const withPitch = () => MAGIC.replace('- Nothing floats twice.', '- Nothing floats twice. (Pitch: harbor gossip is Green + Blue, slow tides are Green + Purple.)');
const PITCHED = 'Nothing floats twice. (Pitch: harbor gossip is Green + Blue, slow tides are Green + Purple.)';

test('accepting and rejecting a pitch rewrites only that line', async () => {
  await writeFile(file(), withPitch());
  await vault.refresh();
  const accepted = await pitch({ raw: PITCHED, clause: 'harbor gossip is Green + Blue', accept: true });
  assert.equal(accepted.status, 200);
  const line = 'Nothing floats twice. Harbor gossip is Green + Blue. (Pitch: slow tides are Green + Purple.)';
  assert.equal(await readFile(file(), 'utf8'), MAGIC.replace('- Nothing floats twice.', `- ${line}`));
  assert.equal((await pitch({ raw: line, clause: 'slow tides are Green + Purple', accept: false })).status, 200);
  assert.equal(await readFile(file(), 'utf8'), MAGIC.replace('- Nothing floats twice.', '- Nothing floats twice. Harbor gossip is Green + Blue.'));
});

test('a pitch changed elsewhere is left alone, and other sites can not settle one', async () => {
  await writeFile(file(), withPitch());
  await vault.refresh();
  const body = { raw: PITCHED, clause: 'harbor gossip is Green + Blue', accept: true };
  assert.equal((await pitch({ ...body, raw: 'Nothing floats twice. (Pitch: older wording is Green + Blue.)', clause: 'older wording is Green + Blue' })).status, 409);
  assert.equal((await pitch({ ...body, clause: 'not in it' })).status, 409);
  assert.equal((await pitch(body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await pitch({ raw: PITCHED })).status, 400);
  assert.equal(await readFile(file(), 'utf8'), withPitch());
});

test('other sites and malformed requests can not decide', async () => {
  const raw = 'Ringing a bell underwater is a combo.';
  assert.equal((await decide(raw, ['Green', 'Blue'], 'Green', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/combo`)).status, 405);
  const bad = await fetch(`${base}/api/combo`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"id":"Magic"}' });
  assert.equal(bad.status, 400);
  assert.equal(await readFile(file(), 'utf8'), MAGIC);
});
