// Saves that can't overwrite each other, undo, and changes that can't reach hidden text.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PAIR_STATUSES, readLines, readVerdict, writeVerdict } from '../lib/noteshape.js';
import { noteTarget, tempVault, tempWiki } from './helpers.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1' };
const NOTE = '# N\n\n- one\n- two\n- three\n';
const MAGIC = `# Magic

## Solo Bounds

### Red

**Wall**
- Plain limit.
- Has a %%quiet%% marker.

\`\`\`
## Pairs
- **Red + Blue:** in a code block → Coded.
\`\`\`

## Pairs

- **Red + Blue:** real → Canticle.
- **Red + Green:** warm roots → Sunloam. (Reviewed. Solid.)
`;

let root;
let vault;
let base;
let stop;
let put;
const noteFile = () => path.join(root, 'N.md');
const magicFile = () => path.join(root, 'Magic.md');
const edit = (line, raw, text) => put('note-bullet', { id: 'N', action: 'edit', ...noteTarget(vault, 'N', line, raw), text });
const changes = async () => (await (await fetch(`${base}/api/changes`)).json()).changes;

before(async () => {
  ({ root, vault, base, stop, put } = await tempWiki({ 'N.md': NOTE, 'Magic.md': MAGIC }, { colorWords: COLORS }));
});
after(() => stop());
beforeEach(async () => {
  await rm(path.join(root, '.wiki-history'), { recursive: true, force: true });
  await writeFile(noteFile(), NOTE);
  await writeFile(magicFile(), MAGIC);
  await vault.refresh();
});

test('saves to one note at the same moment all land', async () => {
  const answers = await Promise.all([edit(2, '- one', 'ONE'), edit(3, '- two', 'TWO'), edit(4, '- three', 'THREE')]);
  assert.deepEqual(answers.map((r) => r.status), [200, 200, 200]);
  assert.equal(await readFile(noteFile(), 'utf8'), '# N\n\n- ONE\n- TWO\n- THREE\n');
});

test('a change that changes nothing leaves the file alone and keeps no copy', async () => {
  const { mtimeMs } = await stat(noteFile());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await edit(2, '- one', 'one')).status, 200);
  assert.equal((await stat(noteFile())).mtimeMs, mtimeMs);
  assert.deepEqual(await changes(), []);
});

test('undo puts the note back, newest change first, all the way', async () => {
  const first = await (await edit(2, '- one', 'ONE')).json();
  const second = await (await edit(3, '- two', 'TWO')).json();
  assert.ok(first.change && second.change);

  const list = await changes();
  assert.deepEqual(list.map((c) => c.label), ['Edited: TWO', 'Edited: ONE']);
  assert.deepEqual(list.map((c) => c.canUndo), [true, false]);

  assert.equal((await put('undo', { change: first.change })).status, 409);
  assert.equal(await readFile(noteFile(), 'utf8'), '# N\n\n- ONE\n- TWO\n- three\n');

  assert.equal((await put('undo', { change: second.change })).status, 200);
  assert.equal(await readFile(noteFile(), 'utf8'), '# N\n\n- ONE\n- two\n- three\n');
  assert.equal((await changes())[0].canUndo, true);
  assert.equal((await put('undo', { change: first.change })).status, 200);
  assert.equal(await readFile(noteFile(), 'utf8'), NOTE);
  assert.deepEqual((await changes()).filter((c) => !c.undone), []);
});

test('redo brings undone changes back, last undone first, and they can be undone again', async () => {
  const states = [NOTE, NOTE.replace('one', 'ONE'), NOTE.replace('one', 'ONE').replace('two', 'TWO')];
  const undoable = async () => (await changes()).filter((c) => c.canUndo).map((c) => [c.undone, c.label]);
  await edit(2, '- one', 'ONE');
  await edit(3, '- two', 'TWO');
  // The whole way back and forward twice, so a redone change is also undone and redone.
  for (let round = 0; round < 2; round++) {
    for (const [at, undone] of [[1, false], [0, false], [1, true], [2, true]]) {
      const step = (await changes()).find((c) => c.canUndo && c.undone === undone);
      assert.equal((await put('undo', { change: step.change })).status, 200);
      assert.equal(await readFile(noteFile(), 'utf8'), states[at]);
      if (at === 1) assert.deepEqual(await undoable(), undone
        ? [[false, 'Edited: ONE'], [true, 'Edited: TWO']] : [[true, 'Edited: TWO'], [false, 'Edited: ONE']]);
    }
  }
  assert.deepEqual((await changes()).map((c) => [c.label, c.undone, c.canUndo]),
    [['Edited: TWO', false, true], ['Edited: ONE', false, false]]);
});

test('only the last undone change can be redone', async () => {
  const first = await (await edit(2, '- one', 'ONE')).json();
  const second = await (await edit(3, '- two', 'TWO')).json();
  const { change: older } = await (await put('undo', { change: second.change })).json();
  await put('undo', { change: first.change });
  const before = await changes();
  assert.equal((await put('undo', { change: older })).status, 409);
  assert.equal(await readFile(noteFile(), 'utf8'), NOTE);
  assert.deepEqual(await changes(), before);
});

test('a new save ends redo but keeps the replaced text, and older changes can still be undone', async () => {
  await edit(2, '- one', 'ONE');
  const second = await (await edit(3, '- two', 'TWO')).json();
  const replaced = await readFile(noteFile(), 'utf8');
  const { change: undone } = await (await put('undo', { change: second.change })).json();
  let { change } = await (await edit(4, '- three', 'THREE')).json();
  // The note matches the undo again once the new save is undone, and that still mustn't unlock it.
  // Nor may redoing the new save, which came after it.
  for (let step = 0; step < 3; step++) {
    const now = await readFile(noteFile(), 'utf8');
    assert.equal((await changes()).find((c) => c.change === undone).canUndo, false);
    assert.equal((await put('undo', { change: undone })).status, 409);
    assert.equal(await readFile(noteFile(), 'utf8'), now);
    ({ change } = await (await put('undo', { change })).json());
  }
  assert.equal(String(await vault.history.oldVersion(undone)), replaced);
  const first = (await changes()).find((c) => c.label === 'Edited: ONE');
  assert.equal(first.canUndo, true);
  assert.equal((await put('undo', { change: first.change })).status, 200);
  assert.equal(await readFile(noteFile(), 'utf8'), NOTE);
});

test('redo won’t overwrite a change made somewhere else', async () => {
  const saved = await (await edit(2, '- one', 'ONE')).json();
  const { change } = await (await put('undo', { change: saved.change })).json();
  await writeFile(noteFile(), 'Edited in Obsidian.\n');
  await vault.refresh();
  assert.equal((await changes())[0].canUndo, false);
  assert.equal((await put('undo', { change })).status, 409);
  assert.equal(await readFile(noteFile(), 'utf8'), 'Edited in Obsidian.\n');
});

test('undo restores a deleted bullet and everything under it', async () => {
  await writeFile(noteFile(), '# N\n\n- one\n  - under\n- two\n');
  await vault.refresh();
  const { change } = await (await put('note-bullet', { id: 'N', action: 'remove', ...noteTarget(vault, 'N', 2, '- one') })).json();
  assert.equal(await readFile(noteFile(), 'utf8'), '# N\n\n- two\n');
  await put('undo', { change });
  assert.equal(await readFile(noteFile(), 'utf8'), '# N\n\n- one\n  - under\n- two\n');
});

test('undo won’t overwrite a change made somewhere else', async () => {
  const { change } = await (await edit(2, '- one', 'ONE')).json();
  await writeFile(noteFile(), 'Edited in Obsidian.\n');
  await vault.refresh();
  assert.equal((await changes())[0].canUndo, false);
  assert.equal((await put('undo', { change })).status, 409);
  assert.equal(await readFile(noteFile(), 'utf8'), 'Edited in Obsidian.\n');
});

test('undo refuses names that aren’t changes, and old versions stay out of the wiki', async () => {
  assert.equal((await put('undo', { change: '../N' })).status, 404);
  assert.equal((await put('undo', {})).status, 400);
  await edit(2, '- one', 'ONE');
  assert.ok((await readdir(root)).includes('.wiki-history'));
  await vault.refresh();
  assert.deepEqual([...vault.notes.keys()].sort(), ['Magic', 'N']);
  assert.equal((await fetch(`${base}/api/undo`)).status, 405);
});

test('only the last hundred changes are kept', async () => {
  for (let i = 0; i < 105; i++) {
    const name = await vault.history.add({ id: 'N', title: 'N', path: 'N.md', label: `${i}`, before: Buffer.from('x'), afterRev: 'r' });
    await vault.history.publish(name);
  }
  const list = await vault.history.list();
  assert.equal(list.length, 100);
  assert.equal(list[0].label, '104');
  assert.equal((await readdir(vault.history.folder)).filter((f) => f.endsWith('.old')).length, 100);
});

test('a busy note doesn’t push out another note’s last few copies', async (t) => {
  const w = await tempVault({ 'Quiet.md': 'q', 'Busy.md': 'b' });
  t.after(w.cleanup);
  const { history } = w.vault;
  const change = async (id, label) => {
    const name = await history.add({ id, title: id, path: id + '.md', label, before: Buffer.from(label), afterRev: 'r' });
    await history.publish(name);
  };
  for (let i = 0; i < 8; i++) await change('Quiet', `q${i}`);
  for (let i = 0; i < 103; i++) await change('Busy', `b${i}`);
  const kept = async (h) => {
    const list = await h.list();
    const labels = (id) => list.filter((e) => e.id === id).map((e) => e.label);
    assert.deepEqual(labels('Quiet'), ['q7', 'q6', 'q5', 'q4', 'q3']);
    assert.equal(labels('Busy').length, 100);
    assert.equal((await readdir(h.folder)).filter((f) => f.endsWith('.old')).length, 105);
  };
  await kept(history);
  // The same after starting the wiki again, when nothing about older changes is remembered.
  const again = new w.vault.history.constructor(w.root);
  await again.prune();
  await kept(again);
});

test('a pair in a code block is neither read nor changed', async () => {
  const pair = vault.magic.pairs.find((p) => p.key === 'red+blue');
  assert.equal(pair.name, 'Canticle');
  assert.equal((await put('pair', { id: 'Magic', expected: pair.expected, key: 'red+blue', status: 'reviewed' })).status, 200);
  assert.equal(await readFile(magicFile(), 'utf8'), MAGIC.replace('real → Canticle.', 'real → Canticle. (Reviewed.)'));
  assert.equal((await put('pair-fields', { id: 'Magic', expected: vault.magic.pairs.find((p) => p.key === 'red+blue').expected, key: 'red+blue', name: 'Beacon', early: 'x', gist: 'y' })).status, 200);
  const text = await readFile(magicFile(), 'utf8');
  assert.ok(text.includes('in a code block → Coded.\n'));
  assert.ok(text.includes('- **Red + Blue:** x → Beacon, y. (Reviewed.)'));
});

test('a wall line with percent signs is ordinary text', async () => {
  const red = vault.magic.colors.find((c) => c.name === 'Red');
  assert.deepEqual(red.wall.map((w) => w.text), ['Plain limit.', 'Has a %%quiet%% marker.']);
  const wall = { id: 'Magic', kind: 'color', color: 'Red', bucket: 'wall' };
  assert.equal((await put('bullet', { list: wall, action: 'edit', raw: 'Has a %%quiet%% marker.', text: 'Gone' })).status, 200);
  assert.equal(await readFile(magicFile(), 'utf8'), MAGIC.replace('Has a %%quiet%% marker.', 'Gone'));
  await put('bullet', { list: wall, action: 'add', text: 'New limit.' });
  assert.ok((await readFile(magicFile(), 'utf8')).includes('- Gone\n- New limit.\n'));
});

test('verdicts read and write from the one table', () => {
  for (const { key, written } of PAIR_STATUSES.filter((s) => s.written)) {
    const line = `x → Y. ${writeVerdict(key, 'Some (odd) note')}`;
    const read = readVerdict(line);
    assert.equal(read.status, key);
    assert.equal(read.note, 'Some odd note');
    assert.equal(read.rest, 'x → Y.');
    assert.ok(read.written.startsWith(`(${written}.`));
  }
  assert.equal(writeVerdict('unreviewed', 'ignored'), '');
  assert.equal(readVerdict('x → Y. (Maybe later.)').status, 'unreviewed');
});

test('where a line sits in a note', () => {
  const lines = readLines('# T\n\n## Solo Bounds\n\n### Red\n\n**Wall**\n- a\r\n```\n- b\n```\n%% c %%\n- d %%e%%\n');
  const at = (word) => lines.find((l) => l.raw.includes(word));
  assert.equal(at('- a').label, 'wall');
  assert.equal(at('- a').section, 'Red');
  assert.equal(at('- a').h2, 'Solo Bounds');
  assert.equal(at('- b').hidden, true);
  assert.equal(at('c %%').hidden, false, 'percent signs are ordinary text');
  assert.equal(at('- d').hidden, false);
  assert.equal(at('- d').text.trim(), '- d %%e%%');
});
