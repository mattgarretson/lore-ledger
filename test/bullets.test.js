// Editing lists and pairs in place. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { noteTarget, tempWiki } from './helpers.js';
import { noteView } from '../lib/views.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1' };
const MAGIC = `---
Type: Canon
---
# Magic

## Solo Bounds

### Red

**Max**
- Dries a net.

**Wall**
- Saving a summer is Red + Blue.
- Nothing floats twice.

### Green

**Nature**
- Slow.

**Wall**
- Nothing floats twice.

## Pairs

- **Red + Green:** warm roots → Sunloam, growth paid for in daylight. (Reviewed. Solid.)
  - Thaws a field.
- **Red + Blue:** color a thought → Canticle, night music.

- **Green + Blue:** a responsive vine → Tendril.

## Main

### Beaconwood (Red + Green + Blue)
Rings for everyone.
- At first: nudges.
- Verdict: keep it

## Open Questions

- Who lit the first lamp?
- Does Red sleep?

## After

- Not a question.
`;

let root;
let vault;
let base;
let stop;
const file = () => path.join(root, 'Magic.md');
const text = () => readFile(file(), 'utf8');
const pair = (key) => vault.magic.pairs.find((p) => p.key === key);
const color = (name) => vault.magic.colors.find((c) => c.name === name);
const put = (route, body, headers = {}) =>
  fetch(`${base}/api/${route}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const bullet = (list, action, raw, value) => put('bullet', { list: { id: 'Magic', section: 'Beaconwood (Red + Green + Blue)', ...list }, action, raw, text: value });

before(async () => {
  ({ root, vault, base, stop } = await tempWiki({ 'Magic.md': MAGIC }, { colorWords: COLORS }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), MAGIC);
  await vault.refresh();
});

test('adding goes to the end of exactly that list', async () => {
  const wall = { kind: 'color', color: 'Red', bucket: 'wall' };
  assert.equal((await bullet(wall, 'add', null, 'New limit.')).status, 200);
  assert.equal(await text(), MAGIC.replace('- Nothing floats twice.\n\n### Green', '- Nothing floats twice.\n- New limit.\n\n### Green'));
  assert.equal(color('Red').wall.at(-1).text, 'New limit.');
  assert.equal(color('Green').wall.length, 1);
  await bullet({ kind: 'color', color: 'Red', bucket: 'max' }, 'add', null, 'Toasts bread.');
  assert.deepEqual(color('Red').max.map((b) => b.text), ['Dries a net.', 'Toasts bread.']);
});

test('a new wall line is read like any other', async () => {
  await bullet({ kind: 'color', color: 'Red', bucket: 'wall' }, 'add', null, 'A long crossing needs Blue.');
  assert.ok(pair('red+blue').fromWalls.some((p) => p.text === 'A long crossing needs Blue.'));
});

test('a pair takes sub-bullets, indented, and one with none starts its list', async () => {
  await bullet({ kind: 'pair', key: 'red+green' }, 'add', null, 'Smells of rain.');
  assert.deepEqual(pair('red+green').details.map((d) => d.text), ['Thaws a field.', 'Smells of rain.']);
  assert.equal(pair('red+green').status, 'reviewed');
  await bullet({ kind: 'pair', key: 'red+blue' }, 'add', null, 'Hums at dusk.');
  assert.deepEqual(pair('red+blue').details.map((d) => d.text), ['Hums at dusk.']);
  assert.ok((await text()).includes('→ Canticle, night music.\n  - Hums at dusk.\n'));
  assert.deepEqual(pair('green+blue').details, [], 'the next pair is untouched');
});

test('triples and open questions take bullets too', async () => {
  await bullet({ kind: 'triple', key: 'red+green+blue' }, 'add', null, 'Price: high.');
  const beaconwood = vault.magic.triples.find((t) => t.name === 'Beaconwood');
  assert.equal(beaconwood.fields.at(-1).label, 'Price');
  assert.equal(beaconwood.verdict.text, 'keep it', 'the verdict still reads');
  await bullet({ kind: 'questions' }, 'add', null, 'Who put it out?');
  assert.deepEqual(vault.magic.questions.map((q) => q.text), ['Who lit the first lamp?', 'Does Red sleep?', 'Who put it out?']);
  assert.ok((await text()).includes('- Who put it out?\n\n## After'));
});

test('editing and deleting change one line, matched by what it said', async () => {
  const wall = { kind: 'color', color: 'Red', bucket: 'wall' };
  await bullet(wall, 'edit', 'Nothing floats twice.', 'Nothing floats at night.');
  assert.equal(await text(), MAGIC.replace('- Nothing floats twice.\n\n### Green', '- Nothing floats at night.\n\n### Green'));
  assert.equal(color('Green').wall[0].text, 'Nothing floats twice.', 'same words under another color are left alone');
  await bullet(wall, 'remove', 'Nothing floats at night.');
  assert.equal(await text(), MAGIC.replace('- Nothing floats twice.\n\n### Green', '\n### Green'));
});

test('text is kept to one line and blank does nothing', async () => {
  const wall = { kind: 'color', color: 'Red', bucket: 'wall' };
  await bullet(wall, 'add', null, '  two\nlines  ');
  assert.ok((await text()).includes('- two lines\n'));
  await writeFile(file(), MAGIC);
  await vault.refresh();
  assert.equal((await bullet(wall, 'add', null, '   ')).status, 409);
  assert.equal((await bullet(wall, 'edit', 'Nothing floats twice.', '')).status, 409);
  assert.equal(await text(), MAGIC);
});

test('a bullet changed elsewhere or a list that is not there is left alone', async () => {
  assert.equal((await bullet({ kind: 'color', color: 'Red', bucket: 'wall' }, 'edit', 'Older wording.', 'x')).status, 409);
  assert.equal((await bullet({ kind: 'color', color: 'Red', bucket: 'nature' }, 'add', null, 'x')).status, 409);
  assert.equal((await bullet({ kind: 'color', color: 'Puce', bucket: 'wall' }, 'add', null, 'x')).status, 404);
  assert.equal((await bullet({ kind: 'pair', key: 'red+red' }, 'add', null, 'x')).status, 404);
  assert.equal((await bullet({ kind: 'nope' }, 'add', null, 'x')).status, 400);
  assert.equal((await put('bullet', { action: 'add' })).status, 400);
  assert.equal(await text(), MAGIC);
});

test('editing a pair keeps its colors, verdict and sub-bullets', async () => {
  const res = await put('pair-fields', { id: 'Magic', expected: pair('red+green').expected, key: 'red+green', name: 'Hotbed', early: 'hotter roots', gist: 'daylight for the roots' });
  assert.equal(res.status, 200);
  assert.ok((await text()).includes("- **Red + Green:** hotter roots → Hotbed, daylight for the roots. (Reviewed. Solid.)\n  - Thaws a field.\n"));
  const p = pair('red+green');
  assert.equal(p.name, 'Hotbed');
  assert.equal(p.early.text, 'hotter roots');
  assert.equal(p.gist.text, 'Daylight for the roots.');
  assert.equal(p.status, 'reviewed');
  assert.equal(p.statusNote.text, 'Solid.');
  assert.equal(p.details.length, 1);
});

test('what you typed for a pair round-trips, with or without a description', async () => {
  const p = pair('red+blue');
  assert.deepEqual([p.name, p.raw.early, p.raw.gist], ['Canticle', 'color a thought', 'night music.']);
  await put('pair-fields', { id: 'Magic', expected: pair('red+blue').expected, key: 'red+blue', name: p.name, early: p.raw.early, gist: p.raw.gist });
  assert.equal(await text(), MAGIC);
  await put('pair-fields', { id: 'Magic', expected: pair('red+blue').expected, key: 'red+blue', name: 'Canticle', early: 'color a thought', gist: '' });
  assert.ok((await text()).includes('- **Red + Blue:** color a thought → Canticle.\n'));
  assert.equal(pair('red+blue').gist, null);
});

test('wording that would not read back is refused', async () => {
  for (const fields of [
    { name: '', early: 'x', gist: 'y' },
    { name: 'Hot, cold', early: 'x', gist: 'y' },
    { name: 'A.B', early: 'x', gist: 'y' },
    { name: 'Fine', early: 'a → b', gist: 'y' },
    { name: 'Fine', early: 'x', gist: 'a -> b' },
  ]) {
    assert.equal((await put('pair-fields', { id: 'Magic', expected: pair('red+blue').expected, key: 'red+blue', ...fields })).status, 400, JSON.stringify(fields));
  }
  assert.equal(await text(), MAGIC);
});

test('windows line endings survive', async () => {
  await writeFile(file(), MAGIC.replace(/\n/g, '\r\n'));
  await vault.refresh();
  await bullet({ kind: 'pair', key: 'red+green' }, 'add', null, 'Smells of rain.');
  await put('pair-fields', { id: 'Magic', expected: pair('red+blue').expected, key: 'red+blue', name: 'Canticle', early: 'x', gist: 'y' });
  const now = await text();
  assert.ok(now.includes('  - Smells of rain.\r\n'));
  assert.ok(!/[^\r]\n/.test(now));
});

test('other sites can not edit', async () => {
  const headers = { origin: 'https://evil.example' };
  assert.equal((await put('bullet', { list: { kind: 'questions' }, action: 'add', text: 'x' }, headers)).status, 403);
  assert.equal((await put('pair-fields', { id: 'Magic', expected: pair('red+blue').expected, key: 'red+blue', name: 'x', early: '', gist: '' }, headers)).status, 403);
  assert.equal((await fetch(`${base}/api/bullet`)).status, 405);
  assert.equal(await text(), MAGIC);
});

test('wall parts know their whole line, so it can be edited', () => {
  const part = pair('red+blue').fromWalls[0];
  assert.deepEqual(part.line, { color: 'Red', raw: 'Saving a summer is Red + Blue.' });
});

/* ---------- any note's page ---------- */
const NOTE = `---
Type: Character
---
# Nilo

## Traits

- Quiet.
- Careful.
  - With ropes.
  - With lamps.
- Punctual.

%% hidden %%

1. First
2. Second

- [ ] Call Pella
- [x] Call Idra

> - Quoted bullet

- Wraps over
  two lines
`;
const notePath = () => path.join(root, 'Nilo.md');
const noteText = () => readFile(notePath(), 'utf8');
const noteBullet = (body, headers) => put('note-bullet', { id: 'Nilo', ...noteTarget(vault, 'Nilo', body.line, body.raw), ...body }, headers);
const setNote = async (text = NOTE) => {
  await writeFile(notePath(), text);
  await vault.refresh();
};
const lineOf = (text) => NOTE.split('---\n')[2].split('\n').findIndex((l) => l === text);
const said = (raw) => ({ line: lineOf(raw), raw });

test('bullets on a note page say which line they came from', async () => {
  await setNote();
  const { html } = noteView(vault, 'Nilo');
  assert.match(html, new RegExp(`<li data-src="${lineOf('- Quiet.')}" data-raw="- Quiet\\." data-text="Quiet\\." data-scope="[^"]+">`));
  assert.match(html, /data-raw="  - With ropes\."/);
  assert.match(html, /data-raw="- \[ \] Call Pella" data-text="Call Pella"/);
  assert.ok(!html.includes('Quoted bullet" data-'), 'a list in a quote is left out');
  assert.match(html, /data-raw="- Wraps over" data-text="Wraps over" data-src-long="1"/);
});

test('embeds do not offer editing', async () => {
  await setNote();
  await writeFile(path.join(root, 'Host.md'), '# Host\n\n![[Nilo#Traits]]\n');
  await vault.refresh();
  assert.ok(!noteView(vault, 'Host').html.includes('data-src'));
  await rm(path.join(root, 'Host.md'));
  await vault.refresh();
});

test('edit changes the words and keeps the bullet, indent and checkbox', async () => {
  await setNote();
  assert.equal((await noteBullet({ action: 'edit', ...said('  - With ropes.'), text: 'With all ropes.' })).status, 200);
  assert.ok((await noteText()).includes('\n  - With all ropes.\n'));
  await setNote();
  await noteBullet({ action: 'edit', ...said('- [x] Call Idra'), text: 'Phone Idra' });
  assert.ok((await noteText()).includes('\n- [x] Phone Idra\n'));
});

test('add below goes after anything nested and matches the list', async () => {
  await setNote();
  const res = await noteBullet({ action: 'below', ...said('- Careful.'), text: 'Tall.' });
  assert.equal(await noteText(), NOTE.replace('  - With lamps.\n', '  - With lamps.\n- Tall.\n'));
  assert.equal((await res.json()).line, lineOf('  - With lamps.') + 1);
  await setNote();
  await noteBullet({ action: 'below', ...said('2. Second'), text: 'Third' });
  assert.ok((await noteText()).includes('2. Second\n3. Third\n'));
  await setNote();
  await noteBullet({ action: 'below', ...said('- [x] Call Idra'), text: 'Call Jory' });
  assert.ok((await noteText()).includes('- [x] Call Idra\n- [ ] Call Jory\n'), 'new boxes start unchecked');
});

test('a sub-bullet nests under its bullet', async () => {
  await setNote();
  await noteBullet({ action: 'under', ...said('- Quiet.'), text: 'Too quiet.' });
  assert.ok((await noteText()).includes('- Quiet.\n  - Too quiet.\n- Careful.'));
  await setNote();
  await noteBullet({ action: 'under', ...said('- Careful.'), text: 'With oars.' });
  assert.ok((await noteText()).includes('  - With lamps.\n  - With oars.\n- Punctual.'));
  await setNote();
  await noteBullet({ action: 'under', ...said('2. Second'), text: 'Detail' });
  assert.ok((await noteText()).includes('2. Second\n   - Detail\n'));
});

test('deleting takes what is nested under it and nothing else', async () => {
  await setNote();
  await noteBullet({ action: 'remove', ...said('- Careful.') });
  assert.equal(await noteText(), NOTE.replace('- Careful.\n  - With ropes.\n  - With lamps.\n', ''));
  await setNote();
  await noteBullet({ action: 'remove', ...said('  - With ropes.') });
  assert.equal(await noteText(), NOTE.replace('  - With ropes.\n', ''));
});

test('a line that moved is still found, a changed or repeated one is left alone', async () => {
  await setNote(NOTE.replace('## Traits\n', '## Traits\n\nA new paragraph.\n'));
  const before = await noteText();
  assert.equal((await noteBullet({ action: 'edit', ...said('- Punctual.'), text: 'Never late.' })).status, 200);
  assert.ok((await noteText()).includes('\n- Never late.\n'));
  await setNote(before);
  assert.equal((await noteBullet({ action: 'edit', line: 0, raw: '- Never said this.', text: 'x' })).status, 409);
  await setNote('# Nilo\n\n- Same.\n- Same.\n- Other.\n');
  assert.equal((await noteBullet({ action: 'edit', line: 4, raw: '- Same.', text: 'x' })).status, 409);
  assert.equal((await noteBullet({ action: 'edit', line: 2, raw: '- Same.', text: 'x' })).status, 200, 'the line it named is still right');
  assert.equal(await noteText(), '# Nilo\n\n- x\n- Same.\n- Other.\n');
});

test('note bullets refuse bad requests, blanks and other sites', async () => {
  await setNote();
  const quiet = said('- Quiet.');
  assert.equal((await noteBullet({ action: 'edit', ...quiet, text: '  ' })).status, 409);
  assert.equal((await noteBullet({ action: 'explode', ...quiet, text: 'x' })).status, 400);
  assert.equal((await noteBullet({ action: 'edit', line: 'two', raw: quiet.raw, text: 'x' })).status, 400);
  assert.equal((await noteBullet({ action: 'edit', line: 0, raw: 'Not a bullet', text: 'x' })).status, 409);
  assert.equal((await put('note-bullet', { id: 'Ghost', scope: 'missing', action: 'edit', ...quiet, text: 'x' })).status, 404);
  assert.equal((await noteBullet({ action: 'edit', ...quiet, text: 'x' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/note-bullet`)).status, 405);
  assert.equal(await noteText(), NOTE);
});

test('note bullets keep windows line endings', async () => {
  await setNote(NOTE.replace(/\n/g, '\r\n'));
  await noteBullet({ action: 'below', ...said('- Quiet.'), text: 'Tall.' });
  const now = await noteText();
  assert.ok(now.includes('- Quiet.\r\n- Tall.\r\n'));
  assert.ok(!/[^\r]\n/.test(now));
  await rm(notePath());
  await vault.refresh();
});
