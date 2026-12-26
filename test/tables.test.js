// What a .base table shows: dates, tags, limits, and columns the wiki can't fill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utimes } from 'node:fs/promises';
import path from 'node:path';
import { tempVault } from './helpers.js';

const people = {
  'Ann.md': '---\nType: Person\nRole: Main\ntags: [Harbor/East]\n---\n',
  'Bo.md': '---\nType: Person\nRole: Main\ntags: [watch]\n---\n',
  'Cy.md': '---\nType: Person\nRole: Side\n---\nOn the #harbor wall.\n',
};

/** @param {import('node:test').TestContext} t @param {string} views */
async function table(t, views) {
  const made = await tempVault({ ...people, 'T.base': `filters: Type == "Person"\nviews:\n${views}` });
  t.after(made.cleanup);
  const read = () => {
    const note = made.vault.notes.get('T.base');
    assert.ok(note);
    return { html: note.html, warnings: note.warnings, names: [...note.html.matchAll(/data-note="([^"]+)"/g)].map((m) => m[1]) };
  };
  return { ...made, read };
}

test('the modified date reads as a date, and sorts as one', async (t) => {
  const { root, vault, read } = await table(t, '  - { type: table, order: [file.name, file.mtime], sort: [{ property: file.mtime, direction: DESC }] }');
  await utimes(path.join(root, 'Ann.md'), new Date(2020, 2, 3, 9, 5), new Date(2020, 2, 3, 9, 5));
  await utimes(path.join(root, 'Bo.md'), new Date(2021, 2, 3, 9, 5), new Date(2021, 2, 3, 9, 5));
  await vault.refresh();
  const { html, names, warnings } = read();
  assert.deepEqual(names, ['Cy', 'Bo', 'Ann']);
  assert.match(html, /<th>Modified<\/th>/);
  assert.match(html, /<td>[^<]*2020[^<]*<\/td>/);
  assert.doesNotMatch(html, /\d{10}/);
  assert.deepEqual(warnings, []);
});

test('a view’s limit is kept, after sorting and before grouping', async (t) => {
  const { read } = await table(t, `  - { type: table, limit: 2, order: [file.name], sort: [{ property: file.name, direction: DESC }], groupBy: { property: Role } }
  - { type: table, limit: nonsense, order: [file.name] }`);
  const [limited, whole] = read().html.split('<h2>').slice(1);
  assert.deepEqual([...(limited ?? '').matchAll(/data-note="([^"]+)"/g)].map((m) => m[1]), ['Cy', 'Bo']);
  assert.match(limited ?? '', />Main <small>1<\/small>/);
  assert.equal((whole ?? '').match(/data-note=/g)?.length, 3);
});

test('a column the wiki can’t fill stays blank and is named once', async (t) => {
  const { read } = await table(t, `  - { type: table, order: [file.name, formula.age, file.ctime, Missing] }
  - { type: table, order: [file.name, formula.age], sort: [{ property: file.links }] }`);
  const { html, warnings } = read();
  assert.match(html, /<th>age<\/th><th>ctime<\/th><th>Missing<\/th>/);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /blank.*: formula\.age, file\.ctime, file\.links$/);
});

test('tags show as links, and tag filters ignore capitals and include nested tags', async (t) => {
  const { read } = await table(t, `  - { type: table, filters: 'file.hasTag("harbor")', order: [file.name, file.tags] }
  - { type: table, filters: 'file.tags.contains("#Harbor")', order: [file.name] }`);
  const { html, names, warnings } = read();
  assert.deepEqual(names, ['Ann', 'Cy', 'Cy']);
  assert.match(html, /<td><a class="tag" href="\/tag\/Harbor\/East">#Harbor\/East<\/a><\/td>/);
  assert.deepEqual(warnings, []);
});

test('group headings never share an id with each other or with the page around them', async (t) => {
  const { read } = await table(t, `  - { type: table, order: [file.name], groupBy: { property: Role } }
  - { type: table, order: [file.name], groupBy: { property: Role } }`);
  assert.deepEqual([...read().html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]), ['heading-main', 'side', 'heading-main-2', 'side-2']);
});
