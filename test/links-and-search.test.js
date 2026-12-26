// What counts as a link, how links read in tables, and what search treats as the same word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { search } from '../lib/search.js';
import { browse, indexView, missingView, noteView } from '../lib/views.js';
import { tempVault, tempWiki } from './helpers.js';

/** @param {import('node:test').TestContext} t @param {Parameters<typeof tempVault>[0]} files */
async function model(t, files) {
  const made = await tempVault(files);
  t.after(made.cleanup);
  return made.vault;
}

test('a missed space or a file name is not a website', async (t) => {
  const vault = await model(t, {
    'Typo.md': 'He left.No one saw. It was gone.It rained. See Note.md and config.sh.',
    'Real.md': 'Read https://example.com/tides and [the chart](https://example.com/chart), or write to keeper@example.com.',
  });
  assert.doesNotMatch(vault.notes.get('Typo')?.html ?? '', /<a /);
  const html = vault.notes.get('Real')?.html ?? '';
  assert.match(html, /<a href="https:\/\/example\.com\/tides" target="_blank"/);
  assert.match(html, /<a href="https:\/\/example\.com\/chart"/);
  assert.match(html, /<a href="mailto:keeper@example\.com"/);
});

test('search ignores accents and the style of apostrophe, whichever way round', async (t) => {
  const vault = await model(t, {
    'Curly.md': 'She said she doesn’t know José at the café.',
    'Straight.md': "He doesn't know Jose at the cafe.",
    // The same é, stored as a plain e followed by its accent.
    'Split.md': 'The old cafe\u0301 is shut, and he doesn’t mind.',
  });
  const found = (/** @type {string} */ q) => search(vault, q).map((r) => r.title).sort();
  for (const q of ["doesn't", 'doesn’t', 'DOESN‘T', 'café', 'cafe', 'cafe\u0301']) {
    assert.deepEqual(found(q), ['Curly', 'Split', 'Straight'], q);
  }
  assert.deepEqual(found('jose'), ['Curly', 'Straight']);
  assert.deepEqual(found('caff'), []);
});

test('search follows a note as it changes', async (t) => {
  const made = await tempVault({ 'Bell.md': 'The café is open.' });
  t.after(made.cleanup);
  assert.equal(search(made.vault, 'cafe').length, 1);
  await writeFile(path.join(made.root, 'Bell.md'), 'The naïve keeper left the harbor for good.');
  await made.vault.refresh();
  assert.equal(search(made.vault, 'cafe').length, 0);
  assert.equal(search(made.vault, 'naive')[0]?.hit?.snippet, 'The <mark>naïve</mark> keeper left the harbor for good.');
});

test('the marked words in a result are the ones written, accents and all', async (t) => {
  const vault = await model(t, {
    'Split.md': 'E\u0301te\u0301 at the cafe\u0301 by the pier.',
    'Joined.md': 'Été at the café by the pier.',
  });
  const snippet = (/** @type {string} */ q, /** @type {string} */ id) => search(vault, q).find((r) => r.id === id)?.hit?.snippet;
  assert.equal(snippet('cafe', 'Split'), 'E\u0301te\u0301 at the <mark>cafe\u0301</mark> by the pier.');
  assert.equal(snippet('cafe', 'Joined'), 'Été at the <mark>café</mark> by the pier.');
  assert.equal(snippet('by the pier', 'Split'), 'E\u0301te\u0301 at the cafe\u0301 <mark>by the pier</mark>.');
});

test('a labelled bullet in a character’s own note is gathered once, and nothing around it is lost', async (t) => {
  const vault = await model(t, {
    'Cast/Marta Vale.md': `---
Type: Character
aliases: [Marta]
---
Marta grew up here.

## People

- **Marta & Orren:** Marta trusts Orren with everything. Nilo warned her about Orren.
- **Orren & Marta:** Orren owes her.
  Orren never pays.
- **Nilo & Orren:** Marta watches them both.

Orren keeps the bell.
`,
    'Cast/Orren Reed.md': '---\nType: Character\naliases: [Orren]\n---\nQuiet.',
    'Cast/Nilo Quill.md': '---\nType: Character\naliases: [Nilo]\n---\nLoud.',
    'Notes.md': '- **Marta & Orren:** From another note.',
  });
  const words = (/** @type {string} */ a, /** @type {string} */ b) => vault.cast.relationships
    .find((r) => r.a.title === a && r.b.title === b)?.entries.map((e) => e.html.replace(/<[^>]+>/g, '')).sort();
  assert.deepEqual(words('Marta Vale', 'Orren Reed'), [
    'From another note.',
    'Marta trusts Orren with everything. Nilo warned her about Orren.',
    'Nilo &amp; Orren: Marta watches them both.',
    'Orren keeps the bell.',
    'Orren never pays.',
    'Orren owes her.',
  ]);
  // The same bullet can still say something about a third person.
  assert.deepEqual(words('Marta Vale', 'Nilo Quill'), [
    'Nilo &amp; Orren: Marta watches them both.',
    'Nilo warned her about Orren.',
  ]);
});

test('links in properties work in tables, and never show their brackets', async (t) => {
  const vault = await model(t, {
    'Cast/Marta.md': '---\nType: Character\nHome: "[[Places/Harbor|the harbor]]"\nNear: "By [[Harbor]] & [[ ]]"\nKnows: ["[[Orren]]", "<b>Nobody</b>"]\nAge: 30\n---\n',
    'Cast/Orren.md': '---\nType: Character\nHome: "[[Port]]"\nKnows: [Tam, null]\n---\n',
    'Places/Harbor.md': 'Salt.',
    'T.base': `views:
  - type: table
    filters: Type == "Character"
    groupBy: { property: Home }
    order: [file.name, Near, Knows, Age, Missing]
  - type: table
    filters: Type == "Character"
    order: [Home]
`,
  });
  const html = vault.notes.get('T.base')?.html ?? '';
  assert.doesNotMatch(html, /\[\[(?! \]\])/);
  assert.match(html, /<h2 id="the-harbor">the harbor <small>1<\/small><\/h2>/);
  assert.match(html, /<td>By <a class="wl" href="\/n\/Places\/Harbor" data-note="Places\/Harbor">Harbor<\/a> &amp; \[\[ \]\]<\/td>/);
  assert.match(html, /<td><a class="wl" href="\/n\/Cast\/Orren" data-note="Cast\/Orren">Orren<\/a>, &lt;b&gt;Nobody&lt;\/b&gt;<\/td><td>30<\/td><td>—<\/td>/);
  assert.match(html, /<td><a class="wl wanted" href="\/n\/Port" data-note="Port" aria-description="Note not written yet">Port<\/a><\/td>/);

  assert.match(html, /<td>Tam, <\/td>/, 'an empty item in a list stays empty');

  // The overview's tables draw from the index.
  const notes = new Map(indexView(vault).notes.map((n) => [n.id, n]));
  assert.deepEqual(notes.get('Cast/Orren')?.shown, { Home: [{ text: 'Port', link: { href: '/n/Port', id: 'Port', wanted: true } }] });
  assert.deepEqual(notes.get('Cast/Marta')?.shown?.Home, [{ text: 'the harbor', link: { href: '/n/Places/Harbor', id: 'Places/Harbor', wanted: false } }]);
  assert.equal(notes.get('Places/Harbor')?.shown, undefined);
  assert.equal(noteView(vault, 'Cast/Orren')?.propsView.find((p) => p.key === 'Home')?.items[0]?.text, 'Port');
});

test('pictures and PDFs in the vault are served, and sound and video files are not', async (t) => {
  const w = await tempWiki({ 'Map.png': 'x', 'Tides.pdf': 'x', 'Bell.mp3': 'x', 'Pier.mp4': 'x' });
  t.after(w.stop);
  const status = async (/** @type {string} */ file) => (await fetch(`${w.base}/file/${file}`)).status;
  assert.deepEqual(await Promise.all(['Map.png', 'Tides.pdf', 'Bell.mp3', 'Pier.mp4'].map(status)), [200, 200, 404, 404]);
});

test('links to an unwritten note are one entry however they’re capitalised', async (t) => {
  const vault = await model(t, { 'A.md': 'See [[Foo Place]].', 'B.md': 'See [[foo place]] and [[FOO PLACE|there]].', 'C.md': '[[Other]]' });
  assert.deepEqual(indexView(vault).wanted.map((w) => [w.name, w.sources.map((s) => s.id)]), [['Foo Place', ['A', 'B']], ['Other', ['C']]]);
  for (const asked of ['Foo Place', 'foo place']) {
    const missing = missingView(vault, asked);
    assert.equal(missing.name, 'Foo Place');
    assert.deepEqual(missing.sources.map((s) => [s.id, s.items.length]), [['A', 1], ['B', 2]]);
  }
});

test('tags that differ only in capitals are one tag', async (t) => {
  const vault = await model(t, { 'A.md': 'About #Harbor and #harbor.', 'B.md': '---\ntags: [harbor]\n---\n', 'C.md': '#HARBOR/East', 'D.md': '#harbormaster' });
  assert.deepEqual(vault.notes.get('A')?.tags, ['Harbor']);
  assert.deepEqual(indexView(vault).tags, [{ tag: 'Harbor', count: 2 }, { tag: 'HARBOR/East', count: 1 }, { tag: 'harbormaster', count: 1 }]);
  for (const tag of ['Harbor', 'harbor']) assert.deepEqual(browse(vault, { tag }).map((n) => n.id), ['A', 'B', 'C']);
});

test('no page or file can be shown inside another website', async (t) => {
  const w = await tempWiki({ 'A.md': 'Hi', 'Map.png': 'x' });
  t.after(w.stop);
  for (const address of ['/', '/n/A', '/app.js', '/api/index', '/file/Map.png', '/file/Gone.png']) {
    assert.equal((await fetch(w.base + address)).headers.get('x-frame-options'), 'DENY', address);
  }
});

test('a link that leaves out folders joins the full one, unless it could mean two notes', async (t) => {
  const vault = await model(t, {
    'A.md': 'See [[port]] and [[Quay]].',
    'B.md': 'See [[Coast/East/Port]].',
    'C.md': 'See [[East/Port]] and [[Coast/Quay]] and [[Hills/Quay]].',
    'D.md': 'See [[Seaport]].',
  });
  assert.deepEqual(indexView(vault).wanted.map((w) => [w.name, w.sources.map((s) => s.id).join()]).sort(), [
    ['Coast/East/Port', 'A,B,C'], ['Coast/Quay', 'C'], ['Hills/Quay', 'C'], ['Quay', 'A'], ['Seaport', 'D'],
  ]);
  for (const asked of ['port', 'East/Port', 'Coast/East/Port']) assert.equal(missingView(vault, asked).name, 'Coast/East/Port');
  assert.equal(missingView(vault, 'Quay').name, 'Quay');
  assert.deepEqual(missingView(vault, 'ort').sources, []);
});

test('properties inside a property read as words everywhere', async (t) => {
  const vault = await model(t, {
    'A.md': '---\nType: Person\nLook: { height: tall, eyes: [grey, green], scar: null }\nKin: [{ sister: "[[B]]" }, Tam]\n---\n',
    'T.base': 'views:\n  - { type: table, filters: \'Type == "Person"\', order: [Look, Kin] }\n',
  });
  assert.match(vault.notes.get('T.base')?.html ?? '', /<td>height: tall, eyes: grey, green, scar:<\/td><td>sister: <a class="wl wanted" href="\/n\/B"[^>]*>B<\/a>, Tam<\/td>/);
  const shown = indexView(vault).notes.find((n) => n.id === 'A')?.shown;
  assert.deepEqual(shown?.Look, [{ text: 'height: tall, eyes: grey, green, scar:', link: null }]);
  assert.deepEqual(shown?.Kin?.map((item) => item.text), ['sister: B', 'Tam']);
  assert.equal(noteView(vault, 'A')?.propsView.find((p) => p.key === 'Look')?.items[0]?.text, 'height: tall, eyes: grey, green, scar:');
  assert.equal(search(vault, 'tall')[0]?.id, 'A');
});
