// Recording a verdict on a pair. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';
import { setPairStatusLine } from '../lib/bullets.js';

const COLORS = { Red: '#d64533', Green: '#3f9d5a', Blue: '#2f7fd1' };
const MAGIC = `---
Type: Canon
---
# Magic

## Solo Bounds

### Red

**Wall**
- Red + Blue is mentioned here.

## Pairs

- **Red + Green:** warm roots → Sunloam, growth paid for in daylight. (Reviewed.)
  - Thaws a field.
- **Red + Blue:** color a thought → Canticle, night music. (On hold. Needs a pass.)
- **Green + Blue:** a responsive vine → Tendril.

## Later

- **Green + Blue:** a lookalike outside Pairs.
`;

let root;
let vault;
let base;
let stop;
let put;
const file = () => path.join(root, 'Magic.md');
const pair = (key) => vault.magic.pairs.find((p) => p.key === key);
const send = (body, headers) => put('pair', { id: 'Magic', expected: pair(body.key)?.expected ?? '', ...body }, headers);

before(async () => {
  ({ root, vault, base, stop, put } = await tempWiki({ 'Magic.md': MAGIC }, { colorWords: COLORS }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), MAGIC);
  await vault.refresh();
});

test('a verdict lands at the end of the pair line and only there', async () => {
  assert.equal(pair('green+blue').status, 'unreviewed');
  assert.equal((await send({ key: 'green+blue', status: 'reviewed' })).status, 200);
  assert.equal(await readFile(file(), 'utf8'), MAGIC.replace('→ Tendril.\n', '→ Tendril. (Reviewed.)\n'));
  assert.equal(pair('green+blue').status, 'reviewed');
  assert.equal(pair('green+blue').name, 'Tendril');
});

test('a note reads back, and replacing a verdict replaces its note', async () => {
  await send({ key: 'red+blue', status: 'reviewed', note: 'Solid after all.' });
  assert.equal(pair('red+blue').status, 'reviewed');
  assert.equal(pair('red+blue').statusNote.text, 'Solid after all.');
  assert.ok((await readFile(file(), 'utf8')).includes('night music. (Reviewed. Solid after all.)\n'));
  await send({ key: 'red+blue', status: 'on hold', note: 'Solid after all.' });
  assert.equal(pair('red+blue').status, 'on hold');
  assert.equal(pair('red+blue').name, 'Canticle');
});

test('back to not reviewed clears it, and undoing restores the same line', async () => {
  await send({ key: 'red+blue', status: 'unreviewed' });
  assert.equal(pair('red+blue').status, 'unreviewed');
  assert.equal(pair('red+blue').statusNote, null);
  await send({ key: 'red+blue', status: 'on hold', note: 'Needs a pass.' });
  assert.equal(await readFile(file(), 'utf8'), MAGIC);
});

test('notes can not break how the line reads back', async () => {
  await send({ key: 'green+blue', status: 'reviewed', note: 'Fine (mostly)\nreally → yes' });
  assert.equal(pair('green+blue').status, 'reviewed');
  assert.equal(pair('green+blue').name, 'Tendril');
  assert.equal(pair('green+blue').statusNote.text, 'Fine mostly really → yes');
});

test('a pair written in the other order is still found, and sub-bullets stay', () => {
  const body = '## Pairs\n\n- **Blue + Red:** x → Canticle.\n  - Detail.\n';
  assert.equal(setPairStatusLine(body, ['Red', 'Blue'], 'reviewed'), '## Pairs\n\n- **Blue + Red:** x → Canticle. (Reviewed.)\n  - Detail.\n');
  assert.equal(setPairStatusLine('## Other\n\n- **Blue + Red:** x.\n', ['Red', 'Blue'], 'reviewed'), null);
});

test('windows line endings survive', async () => {
  await writeFile(file(), MAGIC.replace(/\n/g, '\r\n'));
  await vault.refresh();
  await send({ key: 'green+blue', status: 'reviewed' });
  const text = await readFile(file(), 'utf8');
  assert.ok(text.includes('→ Tendril. (Reviewed.)\r\n'));
  assert.ok(!/[^\r]\n/.test(text));
});

test('bad requests and other sites change nothing', async () => {
  assert.equal((await send({ key: 'green+blue', status: 'amazing' })).status, 400);
  assert.equal((await send({ key: 'red+red', status: 'reviewed' })).status, 404);
  assert.equal((await send({ status: 'reviewed' })).status, 400);
  assert.equal((await send({ key: 'green+blue', status: 'reviewed' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/pair`)).status, 405);
  assert.equal(await readFile(file(), 'utf8'), MAGIC);
});

test('every script the page loads is served as a script', async () => {
  // A .jsx file is served as the .js it's built into.
  const scripts = (await readdir(new URL('../public/', import.meta.url))).filter((f) => /\.jsx?$/.test(f)).map((f) => f.replace(/x$/, ''));
  assert.ok(scripts.includes('app.js'));
  for (const name of scripts) {
    const res = await fetch(`${base}/${name}`);
    assert.match(res.headers.get('content-type'), /javascript/, name);
  }
});

test('everything the scripts import from each other exists', async () => {
  const folder = new URL('../public/', import.meta.url);
  // The Entis parts are served as one script, which public/entis/index.ts names the parts of.
  const entis = 'entis/index.js';
  const files = (await readdir(folder)).filter((f) => /\.jsx?$/.test(f));
  // Imports name the address a script is served at, which for a .jsx file ends in .js.
  const fileAt = new Map([...files.map((f) => [f.replace(/x$/, ''), f]), [entis, 'entis/index.ts']]);
  const read = (name) => readFile(new URL(name, folder), 'utf8');
  for (const name of files) {
    const text = await read(name);
    for (const [, list, target] of text.matchAll(/import \{([^}]*)\} from '\.\/([^']+)'/g)) {
      assert.ok(fileAt.has(target), `${name} imports ${target}`);
      const other = await read(fileAt.get(target));
      const exported = target === entis ? [...other.matchAll(/export \{([^}]*)\}/g)].map(([, names]) => names.replaceAll(',', ' ').replace(/\s+/g, ' ')) : other.match(/export (?:async )?(?:const|let|function|class) ([\w$]+)|export \{ ([\w$]+) \}/g) ?? [];
      for (const specifier of list.split(',').map((w) => w.trim()).filter(Boolean)) {
        const [word] = specifier.split(/\s+as\s+/);
        assert.ok(exported.some((e) => e.split(' ').includes(word)), `${name} imports ${word} from ${target}`);
      }
    }
  }
});
