// Working through open items. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';
import { changeTask } from '../lib/tasks.js';
import { noteView } from '../lib/views.js';

const NOTE = `---
Type: Supplies
---
# Supplies

## Count these first
- [ ] Lamp oil stock
- [ ] Winter salt
  - Existing detail
- [ ] Gulls %%a comment%%

%%a comment
over two lines%%

> - [ ] Quoted item

Counted already:
- [x] Old thing
`;

let root;
let vault;
let base;
let stop;
const file = () => path.join(root, 'Supplies.md');
const put = (payload, headers = {}) =>
  fetch(`${base}/api/task`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });
const tasks = async () => (await (await fetch(`${base}/api/tasks`)).json()).tasks;
const task = async (word) => (await tasks()).find((t) => t.html.includes(word));
const act = async (word, action, notes) => {
  const t = await task(word);
  return put({ id: t.id, raw: t.raw, scope: t.scope, expectedNotes: t.notes, action, notes });
};

before(async () => {
  ({ root, vault, base, stop } = await tempWiki({ 'Supplies.md': NOTE }, { host: '127.0.0.1' }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), NOTE);
  await vault.refresh();
});

test('each checkbox knows its real line in the file', async () => {
  const list = await tasks();
  assert.deepEqual(list.map((t) => t.raw), [
    '- [ ] Lamp oil stock',
    '- [ ] Winter salt',
    '- [ ] Gulls %%a comment%%',
    '> - [ ] Quoted item',
    '- [x] Old thing',
  ]);
  assert.equal(list[0].section, 'Count these first');
});

test('marking done ticks the box and keeps the notes under it', async () => {
  assert.equal((await act('Lamp', 'done', 'Eleven jars left\n\nTwo are cracked')).status, 200);
  assert.equal(
    await readFile(file(), 'utf8'),
    NOTE.replace('- [ ] Lamp oil stock\n', '- [x] Lamp oil stock\n  - Review: Eleven jars left\n  - Review: Two are cracked\n'),
  );
  const t = await task('Lamp');
  assert.equal(t.checked, true);
  assert.equal(t.dropped, false);
  assert.deepEqual(t.notes, ['Eleven jars left', 'Two are cracked']);
  assert.match(noteView(vault, 'Supplies').html, /Eleven jars left/);
});

test('don’t care stays in the note, leaves the open list, and keeps notes', async () => {
  const openBefore = (await tasks()).filter((t) => !t.checked).length;
  await act('Gulls', 'drop', 'Not this year');
  assert.match(await readFile(file(), 'utf8'), /- \[-\] Gulls %%a comment%%\n {2}- Review: Not this year\n/);
  const list = await tasks();
  assert.equal(list.filter((t) => !t.checked).length, openBefore - 1);
  const t = list.find((x) => x.html.includes('Gulls'));
  assert.equal(t.dropped, true);
  assert.deepEqual(t.notes, ['Not this year']);
  assert.match(noteView(vault, 'Supplies').html, /task-dropped/);
});

test('reopening brings it back with its notes', async () => {
  await act('Lamp', 'done', 'Found it');
  await act('Lamp', 'reopen');
  assert.equal(
    await readFile(file(), 'utf8'),
    NOTE.replace('- [ ] Lamp oil stock\n', '- [ ] Lamp oil stock\n  - Review: Found it\n'),
  );
  const t = await task('Lamp');
  assert.equal(t.checked, false);
  assert.deepEqual(t.notes, ['Found it']);
});

test('saving notes alone leaves the item open, and replaces earlier notes', async () => {
  await act('Lamp', 'note', 'First thought');
  await act('Lamp', 'note', 'Second thought');
  const text = await readFile(file(), 'utf8');
  assert.match(text, /- \[ \] Lamp oil stock\n {2}- Review: Second thought\n/);
  assert.doesNotMatch(text, /First thought/);
});

test('emptying the notes removes them; nothing else under the item moves', async () => {
  await act('Winter', 'done', 'Two barrels');
  assert.match(await readFile(file(), 'utf8'), /- \[x\] Winter salt\n {2}- Existing detail\n {2}- Review: Two barrels\n/);
  await act('Winter', 'reopen', '');
  assert.equal(await readFile(file(), 'utf8'), NOTE);
});

test('items in a quote keep their quote marks', async () => {
  await act('Quoted', 'done', 'Fine');
  assert.match(await readFile(file(), 'utf8'), /> - \[x\] Quoted item\n> {3}- Review: Fine\n/);
  assert.deepEqual((await task('Quoted')).notes, ['Fine']);
});

test('an item changed elsewhere is left alone', async () => {
  const t = await task('Lamp');
  const phone = NOTE.replace('Lamp oil stock', 'Lamp oil stock, edited on the phone');
  await writeFile(file(), phone);
  const res = await put({ id: t.id, raw: t.raw, scope: t.scope, expectedNotes: t.notes, action: 'done', notes: 'Mine' });
  assert.equal(res.status, 409);
  assert.equal(await readFile(file(), 'utf8'), phone);
});

test('it works from the file as it is now, keeping other edits', async () => {
  const t = await task('Lamp');
  await writeFile(file(), NOTE.replace('Old thing', 'Old thing, edited on the phone'));
  await put({ id: t.id, raw: t.raw, scope: t.scope, expectedNotes: t.notes, action: 'done' });
  const text = await readFile(file(), 'utf8');
  assert.match(text, /- \[x\] Lamp oil stock/);
  assert.match(text, /edited on the phone/);
});

test('Windows line endings survive', async () => {
  await writeFile(file(), '---\r\nType: Supplies\r\n---\r\n- [ ] One\r\n- [ ] Two\r\n');
  await vault.refresh();
  await act('One', 'done', 'Note');
  assert.equal(await readFile(file(), 'utf8'), '---\r\nType: Supplies\r\n---\r\n- [x] One\r\n  - Review: Note\r\n- [ ] Two\r\n');
});

test('bad requests and other websites are refused', async () => {
  const raw = '- [ ] Lamp oil stock';
  assert.equal((await put({ id: 'Supplies', raw, action: 'explode' })).status, 400);
  assert.equal((await put({ id: 'Supplies', raw, action: 'done', notes: 5 })).status, 400);
  assert.equal((await put({ id: 'Nope', scope: 'missing', raw, action: 'done' })).status, 404);
  assert.equal((await put({ id: 'Supplies', scope: 'missing', raw: '# Supplies', action: 'done' })).status, 409);
  assert.equal((await put({ id: 'Supplies', raw, action: 'done' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/task`)).status, 405);
  assert.equal(await readFile(file(), 'utf8'), NOTE);
});

test('a heading or other line can never be treated as an item', () => {
  assert.equal(changeTask('# Title\n- plain bullet\n', '- plain bullet', 'done'), null);
});
