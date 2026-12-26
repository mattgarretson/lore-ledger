import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';

test('same-byte Base and Markdown names stay distinct through links, saves, removal and legacy Undo', async t => {
  const md = 'Log/Table.base.md';
  const table = 'Log/Table.base';
  const original = '# Same bytes\n';
  const w = await tempWiki({ [md]: original, 'Index.md': '[[Table.base]] and [[Table.base.md]]' });
  t.after(w.stop);
  const file = (/** @type {string} */ name) => path.join(w.root, name);
  const source = async (/** @type {string} */ id) => (await fetch(w.base + '/api/source?id=' + encodeURIComponent(id))).json();
  assert.equal(w.vault.resolveId('Table.base'), md);
  const draft = await source(md);
  assert.equal(draft.path, md);
  await writeFile(file(table), original);
  const { changed } = await w.vault.refresh();
  assert.deepEqual(changed, [table]);
  assert.equal(w.vault.resolveId('Table.base'), table);
  assert.equal(w.vault.resolveId('Table.base.md'), md);
  assert.equal(w.vault.notes.get(md)?.name, 'Table.base');
  assert.deepEqual([...w.vault.notes.get('Index')?.outgoing ?? []], [table, md]);
  const result = await w.put('source', { ...draft, text: 'Markdown only' });
  assert.equal(result.status, 200);
  assert.equal(await readFile(file(table), 'utf8'), original);
  assert.equal(await readFile(file(md), 'utf8'), 'Markdown only');
  const { change } = await result.json();
  const metadata = path.join(w.vault.history.folder, change + '.json');
  const old = JSON.parse(await readFile(metadata, 'utf8'));
  await writeFile(metadata, JSON.stringify({ ...old, id: table }));
  assert.equal((await w.put('undo', { change })).status, 200);
  assert.equal(await readFile(file(md), 'utf8'), original);
  assert.equal(await readFile(file(table), 'utf8'), original);
  await unlink(file(md));
  assert.deepEqual((await w.vault.refresh()).removed, [md]);
  assert.equal((await w.put('source', { ...draft, text: 'From stale Markdown editor' })).status, 404);
  assert.equal(await readFile(file(table), 'utf8'), original);
  // The undo is still on record under the right note, but there's nothing left to redo it in.
  assert.deepEqual((await w.vault.recentChanges()).map(c => [c.id, c.undone, c.canUndo]), [[md, true, false]]);
});

test('unsupported YAML stays local to its note and remains repairable', async t => {
  const cases = ['tags: &a [*a]', 'Type: {toString: no}', 'key: "[[\\uD800]]"', 'foo: .inf'];
  const files = Object.fromEntries(cases.map((value, i) => [i + '.md', '---\n' + value + '\n---\nBody']));
  const w = await tempWiki({ ...files, 'Good.md': '---\nAliases: &a [Alpha]\nTags: *a\n---\nOkay' });
  t.after(w.stop);
  for (const i of cases.keys()) {
    const res = await fetch(w.base + '/api/note?id=' + i);
    assert.equal(res.status, 200);
    assert.match(JSON.stringify(await res.json()), /Body/);
    assert.match(w.vault.notes.get(String(i))?.warnings.join() ?? '', /properties/);
    const source = await (await fetch(w.base + '/api/source?id=' + i)).json();
    assert.equal(source.text, files[i + '.md']);
  }
  assert.deepEqual(w.vault.notes.get('Good')?.tags, ['Alpha']);
});

test('invalid request text cannot silently replace characters in the source', async t => {
  const w = await tempWiki({ 'A.md': 'Original' });
  t.after(w.stop);
  const source = await (await fetch(w.base + '/api/source?id=A')).json();
  assert.equal((await w.put('source', { ...source, text: 'broken\uDC00' })).status, 422);
  const bytes = Buffer.from(JSON.stringify({ ...source, text: 'x!' }));
  bytes[bytes.lastIndexOf('!')] = 255;
  const bad = await fetch(w.base + '/api/source', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: bytes });
  assert.equal(bad.status, 400);
  assert.equal(await readFile(path.join(w.root, 'A.md'), 'utf8'), 'Original');
  assert.deepEqual(await w.vault.recentChanges(), []);
});

test('malformed addresses leave the server running and close unhooks the model', async t => {
  const w = await tempWiki({});
  t.after(w.stop);
  t.after(() => assert.equal(w.vault.listeners.size, 0));
  const status = await new Promise((resolve, reject) => {
    request(w.base, { path: '//' }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end();
  });
  assert.equal(status, 400);
  assert.equal((await fetch(w.base + '/api/index')).status, 200);
});

test('old Mac and mixed newlines agree across rendering, editing and Undo', async t => {
  const original = '\uFEFF# Sailor\r- One\r- Two\r\n- Three\n';
  const w = await tempWiki({ 'Boat.md': original });
  t.after(w.stop);
  const html = w.vault.notes.get('Boat')?.html ?? '';
  const scope = /data-raw="- Two"[^>]*data-scope="([^"]+)"/.exec(html)?.[1];
  assert.ok(scope);
  const res = await w.put('note-bullet', { id: 'Boat', action: 'edit', line: 2, scope, raw: '- Two', text: 'Deux' });
  assert.equal(res.status, 200);
  const read = () => readFile(path.join(w.root, 'Boat.md'), 'utf8');
  assert.equal(await read(), original.replace('Two', 'Deux'));
  assert.equal((await w.put('undo', { change: (await res.json()).change })).status, 200);
  assert.equal(await read(), original);
});
