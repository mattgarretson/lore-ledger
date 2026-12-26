// Things that went wrong once, so they stay fixed. Runs against a throwaway vault, never the real one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { answerFor } from '../lib/actions.js';
import { noteView } from '../lib/views.js';
import { tempWiki } from './helpers.js';

const COLORS = { Red: '#d64533', Blue: '#2f7fd1' };
const MAGIC = `# Magic

## Solo Bounds

### Red

**Wall**
- (Pitch: whistling at sea is Red + Blue.)
- Plain limit.

## Pairs

- **Red + Blue:** first → Canticle.
- **Red + Blue:** second → Beacon.

## Pairs

- **Blue + Red:** a later section → Echo.
`;
const FILES = {
  'Magic.md': MAGIC,
  'Tasks.md': '# Tasks\n\n1. [ ] numbered\n2) [ ] other\n- [ ] dashed\n',
  'Colorless.md': '---\nType: Character\n---\n# Colorless\n',
  'Sword.md': '---\nType: Item\nColors: Red\n---\n# Sword\n',
  'Held.md': '---\nType: Character\nColors: Red\n---\n# Held\n',
  'Long.md': '# Long\n\nFirst paragraph.\n\nThe quoted one.\nStill the same one. ^quote\n\nLast paragraph.\n',
  'Embeds.md': '# Embeds\n\n![[Long#^quote]]\n\n![[Table.base]]\n',
  'Table.base': 'views:\n  - type: table\n    name: Everything\n',
  'Folder/Inside.md': '# Inside\n\nWords.\n',
  'a.png': 'one',
};

let root;
let vault;
let stop;
let send;
const put = async (route, body) => {
  const res = await send(route, body);
  return { status: res.status, body: await res.json() };
};

before(async () => {
  ({ root, vault, stop, put: send } = await tempWiki(FILES, { colorWords: COLORS }));
});
after(() => stop());

test('rejecting the only idea on a wall line removes the line', async () => {
  const raw = '(Pitch: whistling at sea is Red + Blue.)';
  const answer = await put('pitch', { id: 'Magic', section: 'Red', raw, clause: 'whistling at sea is Red + Blue', accept: false });
  assert.equal(answer.status, 200);
  const text = await readFile(path.join(root, 'Magic.md'), 'utf8');
  assert.ok(text.includes('**Wall**\n- Plain limit.\n'));
  assert.equal((await put('undo', { change: answer.body.change })).status, 200);
  assert.equal(await readFile(path.join(root, 'Magic.md'), 'utf8'), MAGIC);
});

test('checkboxes in numbered lists can be marked done', async () => {
  for (const [raw, done] of [['1. [ ] numbered', '1. [x] numbered'], ['2) [ ] other', '2) [x] other'], ['- [ ] dashed', '- [x] dashed']]) {
    const answer = await put('task', { id: 'Tasks', raw, scope: vault.tasks.find((t) => t.raw === raw).scope, action: 'done' });
    assert.equal(answer.status, 200, raw);
    assert.ok((await readFile(path.join(root, 'Tasks.md'), 'utf8')).includes(`${done}\n`));
  }
});

test('a character is a character everywhere, with or without colors', () => {
  const people = vault.magic.people.map((p) => p.title).sort();
  assert.deepEqual(people, ['Colorless', 'Held']);
  assert.deepEqual(vault.cast.people.map((p) => p.title).sort(), ['Colorless', 'Held']);
  assert.deepEqual(vault.magic.people.find((p) => p.title === 'Colorless').colors, []);
  assert.deepEqual(vault.magic.colors.find((c) => c.name === 'Red').holders.map((h) => h.title), ['Held']);
});

test('reading and changing a pair agree on which line it is', async () => {
  const pair = vault.magic.pairs.find((p) => p.key === 'red+blue');
  assert.equal(pair.name, 'Canticle');
  assert.ok(vault.magic.issues.some((i) => i.includes('has two lines')));
  const answer = await put('pair', { id: 'Magic', expected: pair.expected, key: 'red+blue', status: 'reviewed' });
  const text = await readFile(path.join(root, 'Magic.md'), 'utf8');
  assert.ok(text.includes('first → Canticle. (Reviewed.)\n'));
  assert.ok(text.includes('second → Beacon.\n') && text.includes('a later section → Echo.\n'));
  await put('undo', { change: answer.body.change });
});

test('a save that fails leaves no change in the list', async () => {
  await assert.rejects(
    vault.editFile('Folder/Inside', 'Doomed', (current) => {
      rmSync(path.join(root, 'Folder'), { recursive: true });
      return { text: `${current.text}more\n` };
    }),
  );
  assert.ok(!(await vault.history.list()).some((c) => c.label === 'Doomed'));
  await vault.refresh();
});

test('embedding a block shows that block, and embedding a table only links it', () => {
  const { html } = noteView(vault, 'Embeds');
  assert.ok(html.includes('The quoted one.'));
  assert.ok(!html.includes('First paragraph') && !html.includes('Last paragraph'));
  assert.ok(!html.includes('views:'));
  assert.ok(html.includes('data-note="Table.base"'));
});

test('swapping an attachment for another with a new name is noticed', async () => {
  const seen = vault.version;
  await rename(path.join(root, 'a.png'), path.join(root, 'b.png'));
  await vault.refresh();
  assert.ok(vault.version > seen);
  assert.equal(vault.resolveAttachment('b.png'), 'b.png');
  await rm(path.join(root, 'b.png'));
  await writeFile(path.join(root, 'a.png'), 'one');
  await vault.refresh();
});

test('an answer nobody planned for never reads as a success', () => {
  assert.equal(answerFor({ problems: {} }, { status: 'saved' })[0], 200);
  assert.equal(answerFor({ problems: {} }, { status: 'something-new' })[0], 500);
  assert.equal(answerFor({ problems: {} }, { status: 'gone' })[0], 404);
  assert.equal(answerFor({ problems: { gone: [410, 'Mine.'] } }, { status: 'gone' })[1].error, 'Mine.');
});

test('a bullet change has to name a line and a real action', async () => {
  const send = (fields) => put('note-bullet', { id: 'Long', scope: 'missing', raw: 'x', action: 'edit', line: 2, text: 'y', ...fields });
  assert.equal((await send({ line: undefined })).status, 400);
  assert.equal((await send({ line: -1 })).status, 400);
  assert.equal((await send({ action: 'explode' })).status, 400);
  assert.equal((await send({})).status, 409);
});
