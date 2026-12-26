// Making a note from the wiki: what gets written, what's refused, and Undo and Redo of a whole file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { tempWiki } from './helpers.js';
import { newNoteText } from '../lib/props.js';

const colorWords = { Red: '#a00', Blue: '#00a', Green: '#0a0', Violet: '#80a' };
const files = {
  'People/Watch/Mira.md': '---\nType: Character\nColors: [Red]\n---\n# Mira\n\nSings. [[Ember Step]]\n\n## Abilities\n\n- [[Ember Step]]\n',
  'Abilities/Wicklight.md': '---\nType: Ability\nColors: [Red]\nNeeds: solo\n---\n# Wicklight\n\nGlow.\n',
  'Places/Quay.md': '---\nType: Location\n---\nWet.\n',
  'wiki/Calendar.md': '---\nDay 0: 2032-03-17\n---\n',
};
const blank = { name: 'Ember Step', folder: 'Abilities', type: 'Ability', colors: ['Red'], needs: 'solo', ledBy: '', props: [], text: '' };

/** @param {import('node:test').TestContext} t */
async function fixture(t) {
  const w = await tempWiki(files, { colorWords });
  t.after(w.stop);
  const everything = async () => (await fs.readdir(w.root, { recursive: true })).filter((f) => !f.startsWith('.wiki-history')).sort();
  return {
    ...w, everything,
    read: (/** @type {string} */ rel) => fs.readFile(path.join(w.root, rel), 'utf8'),
    /** @param {object} change @param {number} [status] */
    async make(change, status = 200) {
      const res = await w.put('new-note', { ...blank, ...change });
      const body = await res.json();
      assert.equal(res.status, status, JSON.stringify(body));
      return body;
    },
    /** @param {string} change @param {number} [status] */
    async undo(change, status = 200) {
      const res = await w.put('undo', { change });
      const body = await res.json();
      assert.equal(res.status, status, JSON.stringify(body));
      return body;
    },
  };
}

test('a new ability is written in the usual layout, and everything that wanted it finds it', async (t) => {
  const w = await fixture(t);
  assert.ok(w.vault.wanted.has('Ember Step'));
  const made = await w.make({ name: '  Ember   Step ', text: '\r\n\r\nWalk on coals.\r\nSlowly.  \n\n' });
  assert.equal(made.id, 'Abilities/Ember Step');
  assert.equal(await w.read('Abilities/Ember Step.md'), '---\nType: Ability\nColors: [Red]\nNeeds: solo\n---\n# Ember Step\n\nWalk on coals.\nSlowly.\n');
  assert.equal(w.vault.wanted.has('Ember Step'), false);
  assert.equal(w.vault.magic?.abilities.find((a) => a.id === made.id)?.users[0]?.id, 'People/Watch/Mira');
  const [change] = await w.vault.recentChanges();
  assert.deepEqual([change?.label, change?.canUndo, change?.undone], ['New ability: Ember Step', true, false]);
});

test('seasoning keeps who leads, and a pair lists its colors in their usual order', async (t) => {
  const w = await fixture(t);
  await w.make({ colors: ['Blue', 'Red'], needs: 'seasoning', ledBy: 'Blue' });
  assert.equal(await w.read('Abilities/Ember Step.md'), '---\nType: Ability\nColors: [Red, Blue]\nNeeds: seasoning\nLed by: Blue\n---\n# Ember Step\n');
});

test('a new character keeps their drinking order and their other details', async (t) => {
  const w = await fixture(t);
  await w.make({
    name: 'Nilo', folder: 'People/Watch', type: 'Character', colors: ['Blue', 'Red'], needs: '',
    props: [{ key: 'Age', value: '33' }, { key: 'Home', value: '[[Quay]]' }, { key: 'Motto', value: 'Wait: not yet' }, { key: 'Themes', value: ['rope', 'salt, mostly'] }, { key: 'Trade', value: '  ' }],
  });
  assert.equal(await w.read('People/Watch/Nilo.md'),
    '---\nType: Character\nColors: [Blue, Red]\nAge: 33\nHome: "[[Quay]]"\nMotto: "Wait: not yet"\nThemes: [rope, "salt, mostly"]\n---\n# Nilo\n');
  assert.deepEqual(w.vault.magic?.people.find((p) => p.title === 'Nilo')?.colors, ['Blue', 'Red']);
});

test('the name is only a heading where notes like it have one, and a plain note needs no properties', async (t) => {
  const w = await fixture(t);
  await w.make({ name: 'Pier', folder: 'places', type: 'Location', colors: [], needs: '', text: 'Dry.' });
  // The folder keeps the spelling it already has.
  assert.equal(await w.read('Places/Pier.md'), '---\nType: Location\n---\nDry.\n');
  await w.make({ name: 'Idea', folder: '', type: '', colors: [], needs: '', text: 'Bells?' });
  assert.equal(await w.read('Idea.md'), '# Idea\n\nBells?\n');
});

test('Undo takes the note away, Redo brings back the same bytes, and edits in between still unwind', async (t) => {
  const w = await fixture(t);
  const before = await w.everything();
  const made = await w.make({ text: 'Coals.' });
  const first = await w.read('Abilities/Ember Step.md');

  const source = await (await fetch(w.base + '/api/source?id=' + encodeURIComponent(made.id))).json();
  const edit = await (await w.put('source', { id: made.id, rev: source.rev, text: source.text + 'More.\n' })).json();
  // Not while something came after it.
  await w.undo(made.change, 409);
  await w.undo(edit.change);
  assert.equal(await w.read('Abilities/Ember Step.md'), first);

  const gone = await w.undo(made.change);
  assert.equal(gone.warning, undefined);
  assert.deepEqual(await w.everything(), before);
  assert.equal(w.vault.notes.has(made.id), false);
  assert.ok(w.vault.wanted.has('Ember Step'));
  const row = (await w.vault.recentChanges()).find((c) => c.change === gone.change);
  assert.deepEqual([row?.undone, row?.canUndo], [true, true]);

  const back = await w.undo(gone.change);
  assert.equal(back.warning, undefined);
  assert.equal(await w.read('Abilities/Ember Step.md'), first);
  assert.equal(w.vault.notes.has(made.id), true);
  // And away again, from the redone one. The edit's Redo is still in line after the note's.
  const again = await w.undo(back.change);
  const last = await w.undo(again.change);
  assert.equal(await w.read('Abilities/Ember Step.md'), first);
  assert.ok(last.change);
  const redoEdit = (await w.vault.recentChanges()).find((c) => c.undone && c.canUndo);
  assert.ok(redoEdit);
  await w.undo(redoEdit.change);
  assert.equal(await w.read('Abilities/Ember Step.md'), first + 'More.\n');
});

test('Undo leaves a note alone once anything else has changed it, and Redo never lands on another file', async (t) => {
  const w = await fixture(t);
  const made = await w.make({});
  const file = path.join(w.root, 'Abilities/Ember Step.md');
  const first = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, first + 'From my phone.\n');
  await w.undo(made.change, 409);
  assert.equal(await fs.readFile(file, 'utf8'), first + 'From my phone.\n');

  await fs.writeFile(file, first);
  await w.vault.refresh();
  const gone = await w.undo(made.change);
  await fs.writeFile(file, 'Someone else’s.');
  await w.undo(gone.change, 409);
  assert.equal(await fs.readFile(file, 'utf8'), 'Someone else’s.');
  const row = (await w.vault.recentChanges()).find((c) => c.change === gone.change);
  assert.equal(row?.canUndo, false);
});

test('a refusal says why and leaves the vault and its history untouched', async (t) => {
  const w = await fixture(t);
  const before = await w.everything();
  /** @type {[object, RegExp][]} */
  const cases = [
    [{ name: ' ' }, /name first/],
    [{ name: 'Who? Me' }, /can’t have any of these/],
    [{ name: 'A [[b]]' }, /can’t have any of these/],
    [{ name: '../Out' }, /can’t have any of these/],
    [{ name: 'Con' }, /Windows/],
    [{ name: 'nul.txt' }, /Windows/],
    [{ name: '.hidden' }, /full stop/],
    [{ name: 'Etc.' }, /full stop/],
    [{ name: 'Ember.md' }, /ending/],
    [{ name: 'x'.repeat(121) }, /too long/],
    [{ name: 'bell\u0007' }, /hidden character/],
    [{ name: 'wicklight' }, /already a note called Wicklight, in Abilities/],
    [{ name: 'Mira', folder: '' }, /already a note called Mira, in People\/Watch/],
    [{ folder: '../Out' }, /folder can’t be made/],
    [{ folder: 'C:/Windows' }, /folder can’t be made/],
    [{ folder: '.obsidian' }, /folder can’t be made/],
    [{ folder: 'Wiki' }, /wiki’s own settings/],
    [{ colors: [] }, /Colors is empty/],
    [{ colors: ['Mauve'] }, /aren’t all colors/],
    [{ colors: ['Red', 'red'] }, /listed twice/],
    [{ colors: ['Red', 'Blue', 'Green', 'Violet'] }, /more than 3/],
    [{ colors: ['Red', 'Blue'] }, /Needs is solo/],
    [{ colors: ['Red', 'Blue'], needs: 'seasoning' }, /Led by/],
    [{ needs: 'magic' }, /can only be/],
    [{ type: 'Location' }, /Only characters and abilities/],
    [{ props: [{ key: 'type', value: 'Character' }] }, /already taken/],
    [{ props: [{ key: 'Age', value: '3' }, { key: 'Age', value: '4' }] }, /simpler words/],
    [{ text: 'half \ud83d' }, /character in there/],
    [{ name: 'Fern', type: '', colors: [], needs: '', props: [], folder: 7 }, /missing/],
    [{ props: [{ key: 'Age', value: 3 }] }, /missing/],
  ];
  for (const [change, words] of cases) {
    const body = await w.make(change, 400);
    assert.match(body.error, words, JSON.stringify(change));
  }
  const climb = await w.make({ type: 'Character', needs: '', text: '## Advancement\n\n- Day 2: Drank Blue.' }, 409);
  assert.match(climb.error, /ladder.*Blue isn’t under Colors/);
  assert.deepEqual(await w.everything(), before);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('two saves of the same name make one note', async (t) => {
  const w = await fixture(t);
  const replies = await Promise.all(['One.', 'Two.'].map((text) => w.put('new-note', { ...blank, text })));
  // The second is turned away by its name or by the file itself, whichever is noticed first.
  assert.equal(replies.filter((r) => r.status === 200).length, 1);
  assert.ok(replies.every((r) => [200, 400, 409].includes(r.status)));
  assert.equal((await w.vault.history.list()).length, 1);
  assert.match(await w.read('Abilities/Ember Step.md'), /# Ember Step\n\n(One|Two)\.\n$/);
});

test('a file the wiki hasn’t seen yet is never written over', async (t) => {
  const w = await fixture(t);
  const file = path.join(w.root, 'Abilities/Ember Step.md');
  // It syncs in after the checks, just before the note is written.
  const add = w.vault.history.add.bind(w.vault.history);
  t.mock.method(w.vault.history, 'add', async (/** @type {Parameters<typeof add>[0]} */ change) => {
    await fs.writeFile(file, 'From my phone.');
    return add(change);
  });
  const body = await w.make({}, 409);
  assert.match(body.error, /already a file/);
  assert.equal(await fs.readFile(file, 'utf8'), 'From my phone.');
  assert.deepEqual(await w.vault.history.list(), []);
});

test('a new folder is made with its first note, and taken back if the note can’t be written', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = await fixture(t);
  const before = await w.everything();
  const open = fs.open;
  const broken = t.mock.method(fs, 'open', async (/** @type {Parameters<typeof open>} */ ...args) => {
    const handle = await open(...args);
    if (String(args[0]).endsWith('Skiff.md')) handle.sync = async () => { throw Error('disk full'); };
    return handle;
  });
  const boat = { name: 'Skiff', folder: 'Things/Boats', type: 'Vehicle', colors: [], needs: '' };
  await w.make(boat, 500);
  assert.deepEqual(await w.everything(), before);
  assert.deepEqual(await w.vault.history.list(), []);
  broken.mock.restore();
  await w.make(boat);
  assert.equal(await w.read('Things/Boats/Skiff.md'), '---\nType: Vehicle\n---\n# Skiff\n');
});

test('without room for a record, nothing is made', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = await fixture(t);
  const before = await w.everything();
  t.mock.method(w.vault.history, 'add', async () => { throw Error('no space'); });
  const body = await w.make({}, 500);
  assert.equal(body.status, 'backup-failed');
  assert.deepEqual(await w.everything(), before);
});

test('a folder swapped for a link never sends a new note outside the vault', async (t) => {
  const w = await fixture(t);
  const outside = await fs.mkdtemp(path.join(path.dirname(w.root), 'outside-'));
  t.after(() => fs.rm(outside, { recursive: true, force: true }));
  await fs.rm(path.join(w.root, 'Places'), { recursive: true });
  await fs.symlink(outside, path.join(w.root, 'Places'), 'junction');
  await w.make({ name: 'Pier', folder: 'Places', type: 'Location', colors: [], needs: '' }, 409);
  assert.deepEqual(await fs.readdir(outside), []);
  assert.deepEqual(await w.vault.history.list(), []);
});

test('only this computer can make one', async (t) => {
  const w = await fixture(t);
  const before = await w.everything();
  const res = await w.put('new-note', blank, { origin: 'http://elsewhere.example' });
  assert.equal(res.status, 403);
  assert.equal((await fetch(w.base + '/api/new-note')).status, 405);
  assert.deepEqual(await w.everything(), before);
});

test('property values read back as they were typed', () => {
  for (const value of ['24', '007', '1e3', 'null', 'true', 'no', '2032-03-17', 'a # b', 'a: b', '- x', '"x"', '’tis', '*x*', '{a}', '@me', 'ends:', '[[A|B]]', '~5', 'Éa']) {
    assert.ok(newNoteText([['Key', value], ['List', [value, 'b']]], 'Body.\n'), value);
  }
  assert.equal(newNoteText([], '---\nType: Ability\n---\n'), null);
});
