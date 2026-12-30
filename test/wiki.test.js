// Runs against a throwaway vault in the temp folder, never the real one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { mkdir, rm, writeFile, stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Vault } from '../lib/vault.js';
import { splitFrontmatter } from '../lib/props.js';
import { createApp } from '../lib/app.js';
import { tempWiki } from './helpers.js';
import { browse, indexView, noteView, tree } from '../lib/views.js';
import { search } from '../lib/search.js';

let root;
let vault;
let server;
let base;
let stop;

const FILES = {
  'Characters/Mira Fen.md': `---
Type: Character
Status: Settled
Full name: Mira Fen
aliases: [The Keeper]
Neighbor: "[[Nilo Quill]]"
---

# Mira Fen

## Background

Buys rope from [[Characters/Nilo Quill|Nilo]]. Painted the [[Places/Lighthouse#The Gallery|gallery]] and can read the Nilometer.
Mira wrote this line herself.

- [ ] Name her boat
- [x] Pick her birthday
`,
  'Characters/Nilo Quill.md': `---
Type: Character
Status: Settled
---
# Nilo Quill

Plain mention of Mira in this paragraph, without a link.
This paragraph mentions The Keeper by her alias.

Linked and named in one paragraph: [[Mira Fen]] and also Mira.

The setting of the sun was slow.
`,
  'Places/Lighthouse.md': `---
Type: Place
---
# Lighthouse

## The Gallery

Red + Purple happens up here. ==Highlighted== text. %%A secret comment%%
This line has an id ^rail-note

\`\`\`
%%kept in code%%
\`\`\`

> [!warning] Mind the lamp
> It stays hot until noon.

> [!note]- Folded
> Hidden until opened.

![[Characters/Nilo Quill#Nope]]
![[missing image.png]]

Links to [[Nothing Here]] and [[characters/mira fen]] and [standard](Characters/Nilo%20Quill.md).
`,
  'Setting.md': `# Setting\n\nJust the setting. See [[Lighthouse]] and [[Lighthouse#^rail-note|the note]].\n`,
  'Bad Props.md': `---\nType: [unclosed\nStatus: : :\n---\n# Bad Props\n\nStill readable.\n`,
  'Tagged.md': `Body with #plot/twist and #2024 and C#.\n`,
  'Index.base': `views:\n  - type: table\n    name: People\n    filters:\n      and:\n        - file.folder.contains("Characters")\n        - Type == "Character"\n        - file.hasCustomThing()\n    order:\n      - file.name\n      - Status\n`,
  '.obsidian/hidden.md': `# Should never appear\n`,
  '.trash/Deleted.md': `# Should never appear\n`,
  'Assets/map.png': 'not really a png',
  'secrets.txt': 'not servable',
};

before(async () => {
  ({ root, vault, base, stop, server } = await tempWiki(FILES, { aliasProperties: ['Full name'], colorWords: { Red: '#d64533', Purple: '#8a55c9' } }, { host: '127.0.0.1' }));
  await mkdir(path.join(root, 'Empty Folder'));
  await vault.refresh();
});

after(() => stop());

const note = (id) => noteView(vault, id);

test('frontmatter is parsed, and broken frontmatter never loses the note', () => {
  assert.equal(note('Characters/Mira Fen').props.Status, 'Settled');
  const bad = note('Bad Props');
  assert.ok(bad.html.includes('Still readable'));
  assert.match(bad.warnings[0], /couldn’t be read/);
  assert.deepEqual(splitFrontmatter('no frontmatter').props, {});
  assert.equal(splitFrontmatter('﻿---\r\nA: 1\r\n---\r\nbody').props.A, 1);
});

test('dot folders and non-note files stay out', () => {
  assert.equal(note('.obsidian/hidden'), null);
  assert.equal(note('.trash/Deleted'), null);
  assert.equal(note('secrets'), null);
});

test('links resolve by path, by bare name, and case-insensitively', () => {
  assert.equal(vault.resolveId('Characters/Mira Fen'), 'Characters/Mira Fen');
  assert.equal(vault.resolveId('Mira Fen'), 'Characters/Mira Fen');
  assert.equal(vault.resolveId('characters/mira fen.md'), 'Characters/Mira Fen');
  assert.equal(vault.resolveId('Nobody'), null);
});

test('heading and block links go to the right anchor', () => {
  const html = note('Characters/Mira Fen').html;
  assert.match(html, /href="\/n\/Places\/Lighthouse#the-gallery"/);
  assert.match(note('Places/Lighthouse').html, /id="the-gallery"/);
  assert.match(note('Setting').html, /href="\/n\/Places\/Lighthouse#block-rail-note"/);
  assert.match(note('Places/Lighthouse').html, /id="block-rail-note"/);
  assert.doesNotMatch(note('Places/Lighthouse').html, /\^rail-note/);
});

test('backlinks list each source with its context', () => {
  const nilo = note('Characters/Nilo Quill');
  const fromMira = nilo.linkedFrom.find((s) => s.id === 'Characters/Mira Fen');
  assert.ok(fromMira);
  assert.equal(fromMira.items[0].section, 'Background');
  assert.match(fromMira.items[0].snippet, /<mark>Nilo<\/mark>/);
  assert.ok(nilo.linkedFrom.some((s) => s.id === 'Places/Lighthouse'), 'standard markdown links count');
  assert.ok(note('Places/Lighthouse').linkedFrom.some((s) => s.id === 'Setting'));
});

test('a link written as a property value counts as a backlink', () => {
  const props = note('Characters/Nilo Quill').linkedFrom.find((s) => s.id === 'Characters/Mira Fen');
  assert.ok(props.items.some((i) => i.section === 'Properties'));
  const neighbor = note('Characters/Mira Fen').propsView.find((p) => p.key === 'Neighbor');
  assert.equal(neighbor.items[0].text, 'Nilo Quill');
  assert.equal(neighbor.items[0].link.id, 'Characters/Nilo Quill');
});

test('plain-text mentions use learned names and declared aliases', () => {
  const mira = note('Characters/Mira Fen');
  const fromNilo = mira.mentionedIn.find((s) => s.id === 'Characters/Nilo Quill');
  assert.ok(fromNilo, 'Mira is mentioned by name in the Nilo note');
  assert.ok(fromNilo.items.some((i) => i.snippet.includes('<mark>The Keeper</mark>')));
  // A paragraph that links her isn't repeated as a mention too.
  assert.ok(!fromNilo.items.some((i) => i.snippet.includes('Linked and named')));
  assert.match(note('Characters/Nilo Quill').html, /class="mention"/);
});

test('mentions avoid ordinary words, partial words and self-references', () => {
  const mira = note('Characters/Mira Fen').html;
  assert.ok(!(vault.mentionedIn.get('Setting')?.size), '"setting" appears lowercase, so it is a common word');
  assert.match(mira, /can read the Nilometer/, 'Nilo inside a longer word isn’t a mention');
  assert.match(mira, /Mira wrote this line/, 'a note does not link to itself');
});

test('links to notes that do not exist are collected', () => {
  const wanted = indexView(vault).wanted;
  const item = wanted.find((w) => w.name === 'Nothing Here');
  assert.ok(item);
  assert.equal(item.sources[0].id, 'Places/Lighthouse');
  assert.match(note('Places/Lighthouse').html, /class="wl wanted"[^>]*>Nothing Here/);
});

test('Obsidian syntax renders', () => {
  const html = note('Places/Lighthouse').html;
  assert.match(html, /<mark>Highlighted<\/mark>/);
  assert.match(html, /secret comment/, 'percent signs are ordinary text');
  assert.match(html, /%%kept in code%%/);
  assert.match(html, /class="callout callout-warning"/);
  assert.match(html, /<div class="callout-title">Mind the lamp<\/div>/);
  assert.match(html, /<details class="callout callout-note"/);
  assert.match(html, /<summary class="callout-title">Folded<\/summary>/);
  assert.match(html, /class="hue" style="--c:#d64533">Red</);
  assert.match(html, /class="embed"/);
});

test('tags are found, without numbers or mid-word hashes', () => {
  assert.deepEqual(note('Tagged').tags, ['plot/twist']);
  assert.equal(browse(vault, { tag: 'plot' }).length, 1);
});

test('tasks are collected across the vault', () => {
  const tasks = vault.tasks;
  assert.equal(tasks.filter((t) => !t.checked).length, 1);
  assert.equal(tasks.filter((t) => t.checked).length, 1);
  assert.match(note('Characters/Mira Fen').html, /type="checkbox" disabled checked/);
});

test('.base files become tables, and unknown filters are reported', () => {
  const table = note('Index.base');
  assert.match(table.html, /Mira Fen/);
  assert.match(table.html, /Settled/);
  assert.doesNotMatch(table.html, /Lighthouse/);
  assert.match(table.warnings[0], /file\.hasCustomThing/);
});

test('search ranks titles first and lands on the matching section', () => {
  assert.equal(search(vault, 'mira')[0].id, 'Characters/Mira Fen');
  assert.equal(search(vault, 'the keeper')[0].id, 'Characters/Mira Fen');
  const gallery = search(vault, 'gallery').find((r) => r.id === 'Places/Lighthouse');
  assert.equal(gallery.hit.slug, 'the-gallery');
  assert.equal(search(vault, 'zzznothing').length, 0);
  assert.ok(search(vault, 'birthday boat').length > 0, 'every word must match, in any order');
});

test('empty folders are shown', () => {
  assert.ok(tree(vault).folders.some((f) => f.name === 'Empty Folder' && f.count === 0));
});

test('live refresh sees edits, new notes and deletions, and heals broken links', async () => {
  const seen = [];
  const off = vault.onChange((c) => seen.push(c));
  const before = vault.version;

  await writeFile(path.join(root, 'Nothing Here.md'), '# Nothing Here\n\nNow it exists.\n');
  await vault.refresh();
  assert.ok(vault.version > before);
  assert.ok(!indexView(vault).wanted.some((w) => w.name === 'Nothing Here'));
  assert.ok(note('Nothing Here').linkedFrom.some((s) => s.id === 'Places/Lighthouse'));
  assert.deepEqual(seen.at(-1).changed, ['Nothing Here']);

  const v = vault.version;
  await vault.refresh();
  assert.equal(vault.version, v, 'no changes means no rebuild');

  await rm(path.join(root, 'Nothing Here.md'));
  await vault.refresh();
  assert.ok(indexView(vault).wanted.some((w) => w.name === 'Nothing Here'));
  assert.deepEqual(seen.at(-1).removed, ['Nothing Here']);
  off();
});

test('file changes are picked up within moments, without waiting for the poll', async () => {
  const v = new Vault(root, {});
  await v.refresh();
  const stop = v.watch({ pollMs: 600000, debounceMs: 50 });
  try {
    await new Promise((r) => setTimeout(r, 800)); // let the watcher process start
    const changed = new Promise((resolve) => v.onChange(resolve));
    await writeFile(path.join(root, 'Watched.md'), '# Watched\n');
    const change = await Promise.race([
      changed,
      new Promise((_, reject) => setTimeout(() => reject(new Error('no change event in 5s')), 5000)),
    ]);
    assert.deepEqual(change.changed, ['Watched']);
  } finally {
    stop();
    await rm(path.join(root, 'Watched.md'));
    await vault.refresh();
  }
});

test('a crashed watcher leaves the wiki running, and polling still sees changes', async () => {
  const v = new Vault(root, {});
  await v.refresh();
  // A folder that isn't there makes the watcher process die on every system. The short Windows
  // paths that used to abort it don't on every version of Node, so they can't be relied on here.
  const real = v.root;
  v.root = path.join(real, 'not-there');
  let exited;
  const exit = new Promise(resolve => { exited = resolve; });
  const stop = v.watch({ pollMs: 200, debounceMs: 20, restartMs: 60000, onWatcherExit: exited });
  v.root = real; // the watcher has its copy; polling needs the real folder
  try {
    const timeout = new Promise(resolve => setTimeout(resolve, 5000, 'still running').unref());
    assert.equal(await Promise.race([exit, timeout]), 1, 'the watcher process should have died');
    const changed = new Promise((resolve) => v.onChange(resolve));
    await writeFile(path.join(root, 'Polled.md'), '# Polled\n');
    await Promise.race([
      changed,
      new Promise((_, reject) => setTimeout(() => reject(new Error('no change seen in 5s')), 5000)),
    ]);
    assert.ok(v.notes.has('Polled'));
  } finally {
    stop();
    await rm(path.join(root, 'Polled.md'));
    await vault.refresh();
  }
});

test('short Windows paths are expanded before watching', () => {
  const v = new Vault(root, {});
  assert.ok(!v.root.includes('~') || !process.env.TEMP?.includes('~'), v.root);
});

test('hanging up on a picture part way is quiet', async (t) => {
  const wiki = await tempWiki({ 'pic.png': 'x'.repeat(200000) });
  t.after(wiki.stop);
  const logged = t.mock.method(console, 'error', () => {});
  const { port } = new URL(wiki.base);
  // As a browser does when you leave a page. The moment varies, so one lands while the file is opening.
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => {
      const socket = connect(Number(port), '127.0.0.1', () => {
        socket.write(`GET /file/pic.png HTTP/1.1\r\nHost: localhost:${port}\r\n\r\n`, () => setTimeout(() => socket.destroy(), i % 4));
      });
      socket.on('error', () => {});
      socket.on('close', resolve);
    });
  }
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(logged.mock.callCount(), 0);
});

test('the wiki never modifies vault files', async () => {
  const target = path.join(root, 'Characters/Mira Fen.md');
  const beforeStat = await stat(target);
  const beforeText = await readFile(target, 'utf8');
  await vault.refresh();
  await fetch(`${base}/api/index`);
  await fetch(`${base}/api/note?id=${encodeURIComponent('Characters/Mira Fen')}`);
  const afterStat = await stat(target);
  assert.equal(afterStat.mtimeMs, beforeStat.mtimeMs);
  assert.equal(await readFile(target, 'utf8'), beforeText);
  assert.equal((await fetch(`${base}/api/index`, { method: 'POST' })).status, 405);
});

test('API returns notes, missing notes and events', async () => {
  const ok = await fetch(`${base}/api/note?id=${encodeURIComponent('Setting')}`);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).title, 'Setting');

  const short = await (await fetch(`${base}/api/note?id=${encodeURIComponent('mira fen')}`)).json();
  assert.equal(short.id, 'Characters/Mira Fen');

  const miss = await fetch(`${base}/api/note?id=${encodeURIComponent('Nothing Here')}`);
  assert.equal(miss.status, 404);
  const body = await miss.json();
  assert.equal(body.missing.sources[0].id, 'Places/Lighthouse');
  assert.match(body.missing.obsidianUrl, /^obsidian:\/\/new/);
});

test('only scanned attachments are served; nothing escapes the vault', async () => {
  assert.equal((await fetch(`${base}/file/Assets/map.png`)).status, 200);
  for (const attempt of [
    '/file/secrets.txt',
    '/file/.obsidian/hidden.md',
    '/file/..%2f..%2f..%2fwindows%2fwin.ini',
    '/file/..%2f..%2fpackage.json',
    '/file/%E0%A4%A',
  ]) {
    const res = await fetch(base + attempt);
    assert.ok([400, 404].includes(res.status), `${attempt} -> ${res.status}`);
  }
  // URLs collapse encoded dots before routing, so this asks for /package.json,
  // which isn't a file the server exposes. It must get the app page, not the file.
  const dotted = await fetch(`${base}/file/%2e%2e/%2e%2e/package.json`);
  assert.match(dotted.headers.get('content-type'), /text\/html/);
  assert.doesNotMatch(await dotted.text(), /"dependencies"/);
  const page = await fetch(`${base}/..%2f..%2fpackage.json`);
  assert.match(page.headers.get('content-type'), /text\/html/, 'unknown paths just load the app');
});

test('requests with a foreign Host header are refused', async () => {
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.address().port, path: '/api/index', headers: { host: 'evil.example.com' } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 403);
});

test('--lan mode accepts requests addressed to the computer on the network', async () => {
  const lan = createApp(vault, { allowAnyHost: true });
  await new Promise((resolve) => lan.listen(0, '127.0.0.1', resolve));
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: lan.address().port, path: '/api/health', headers: { host: '192.168.1.20:4317' } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 200);
  await new Promise((resolve) => lan.close(resolve));
});
