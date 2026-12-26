// Snapshot requests before the external write. A watcher rebuild must not rebase an old editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';

const config = { colorWords: { Red: '#a00', Blue: '#00a', Green: '#0a0' } };
const pairLine = '- **Red + Blue:** first → Canticle, night music. (On hold. Check.)';
const magic = '## Solo Bounds\n### Red\n**Wall**\n- Light.\n## Pairs\n' + pairLine + '\n  - Detail.\n';
const character = '---\nType: Character\nColors: [Red, Blue, Green]\n---\n';
const start = character + '## Advancement\n- Day 370: Drank Red.\n';
const abilities = { 'Flare.md': '---\nType: Ability\nColors: [Red]\n---\n', 'Glow.md': '---\nType: Ability\nColors: [Red]\n---\n' };

async function fixture(t, text, extra = {}) {
  const w = await tempWiki({ 'N.md': text, ...extra }, config);
  t.after(w.stop);
  const file = path.join(w.root, 'N.md');
  const read = () => readFile(file, 'utf8');
  const send = (route, body) => w.put(route, { id: 'N', ...body });
  return {
    ...w, send, read,
    person: () => w.vault.magic.people.find((p) => p.id === 'N'),
    async external(next, refresh = true) {
      await writeFile(file, next);
      if (refresh) await w.vault.refresh();
    },
    async refused(route, request, status = 409) {
      const before = await read();
      const history = await w.vault.history.list();
      const res = await send(route, request);
      const body = await res.json();
      assert.equal(res.status, status, JSON.stringify(body));
      assert.equal(await read(), before);
      assert.deepEqual(await w.vault.history.list(), history);
      return body;
    },
  };
}

test('adding to a structured list keeps a wrapped paragraph with its original bullet and undoes exactly', async t => {
  const original = magic.replace('- Light.', '- Light.\nUnless it rains.').replaceAll('\n', '\r\n');
  const w = await fixture(t, original);
  const list = { id: 'N', kind: 'color', color: 'Red', bucket: 'wall' };
  const res = await w.send('bullet', { list, action: 'add', text: 'Another limit.' });
  assert.equal(res.status, 200);
  const { change } = await res.json();
  assert.equal(await w.read(), original.replace('Unless it rains.', 'Unless it rains.\r\n- Another limit.'));
  assert.match(w.vault.notes.get('N').html, /Light\.<br>\s*Unless it rains\.<\/li>/);
  assert.equal((await w.vault.history.list()).length, 1);
  assert.equal((await w.send('undo', { change })).status, 200);
  assert.equal(await w.read(), original);
  assert.deepEqual((await w.vault.recentChanges()).map(c => [c.undone, c.canUndo]), [[true, true]]);
});

test('a structured bullet cannot turn into a thematic break on add or edit', async t => {
  const w = await fixture(t, magic + '\n## Open Questions\n- When?\n');
  for (const [target, raw] of [
    [{ kind: 'color', color: 'Red', bucket: 'wall' }, 'Light.'],
    [{ kind: 'pair', key: 'red+blue' }, 'Detail.'],
    [{ kind: 'questions' }, 'When?'],
  ]) {
    const list = { id: 'N', ...target };
    await w.refused('bullet', { list, action: 'edit', raw, text: '---' });
    await w.refused('bullet', { list, action: 'add', text: '---' });
  }
});

const pair = { key: 'red+blue', expected: pairLine };
const rename = { ...pair, name: 'Beacon', early: 'first', gist: 'night music.' };
test('a pair description changed externally cannot be overwritten by a name edit', async (t) => {
  const w = await fixture(t, magic);
  await w.external(magic.replace('night music', 'new text'));
  await w.refused('pair-fields', rename);
});

test('pair field edits preserve a concurrent verdict, sub-bullets and other prose', async (t) => {
  const w = await fixture(t, magic);
  const next = magic.replace('On hold. Check.', 'Reviewed. New.').replace('Detail.', 'Changed.') + '\nProse.\n';
  await w.external(next);
  assert.equal((await w.send('pair-fields', rename)).status, 200);
  assert.equal(await w.read(), next.replace('Canticle', 'Beacon'));
});

for (const [what, next] of [['wording', 'night music'], ['verdict', 'On hold'], ['note', 'Check.']]) {
  test('a review checks the original ' + what, async (t) => {
    const w = await fixture(t, magic);
    await w.external(magic.replace(next, what === 'verdict' ? 'Reviewed' : 'Different'));
    await w.refused('pair', { ...pair, status: 'reviewed', note: 'mine' });
  });
}

test('local verdict Undo checks the result of its own save, even after refresh', async (t) => {
  const w = await fixture(t, magic);
  const saved = await (await w.send('pair', { ...pair, status: 'reviewed' })).json();
  const undo = { ...pair, expected: saved.raw, status: 'on hold', note: 'Check.' };
  const after = await w.read();
  await w.external(after.replace('Reviewed.', 'Reviewed. New.'));
  await w.refused('pair', undo);
  await w.external(after + 'More prose.\n');
  assert.equal((await w.send('pair', undo)).status, 200);
  assert.equal(await w.read(), magic + 'More prose.\n');
});

test('a new source note claiming the same pair or list cannot attract a stale request', async (t) => {
  const w = await fixture(t, magic);
  await writeFile(path.join(w.root, 'A.md'), magic);
  await w.vault.refresh();
  await w.refused('pair-fields', rename);
  await w.refused('bullet', { list: { id: 'N', kind: 'color', color: 'Red', bucket: 'wall' }, action: 'remove', raw: 'Light.' });
  assert.equal(await readFile(path.join(w.root, 'A.md'), 'utf8'), magic);
});

test('reordering checks original drinking order even for the same set', async (t) => {
  const w = await fixture(t, character);
  await w.external(character.replace('Red, Blue, Green', 'Green, Red, Blue'));
  await w.refused('color-order', { expected: ['Red', 'Blue', 'Green'], colors: ['Blue', 'Red', 'Green'] });
});

test('a stale character control cannot change a note that has changed type', async (t) => {
  const w = await fixture(t, character);
  await w.external(character.replace('Character', 'Place'), false);
  await w.refused('colors', { color: 'Red', on: false }, 404);
  await w.refused('milestone', { action: 'add', day: 1, words: 'Drank Red.' }, 404);
});

test('YAML comments, even on the edited property, survive a color toggle', async (t) => {
  const text = character.replace('Colors: [Red, Blue, Green]', 'Colors: [Red, Blue]  # keep\n  # handwritten\nStory: "a # b"');
  const w = await fixture(t, text);
  assert.equal((await w.send('colors', { color: 'Green', on: true })).status, 200);
  assert.equal(await w.read(), text.replace('Red, Blue]', 'Red, Blue, Green]'));
});

const task = '- [ ] Check';
const todo = '## First\n' + task + '\n  - Review: old\n  - Detail\n    - [ ] Child\n      - Review: theirs\n';
const taskRequest = (w) => {
  const { raw, scope, notes } = w.vault.tasks[0];
  return { raw, scope, expectedNotes: notes, action: 'done' };
};

test('status-only and reopen preserve current notes, nested tasks and other lines', async (t) => {
  const w = await fixture(t, todo);
  const request = taskRequest(w);
  const phone = todo.replace('old', 'new');
  await w.external(phone);
  const result = await (await w.send('task', request)).json();
  assert.equal(await w.read(), phone.replace('[ ]', '[x]'));
  await w.external((await w.read()).replace('new', 'newer'));
  assert.equal((await w.send('task', { raw: result.raw, scope: result.scope, action: 'reopen' })).status, 200);
  assert.equal(await w.read(), phone.replace('new', 'newer'));
});

test('task note writes compare what was loaded including an empty original', async (t) => {
  const w = await fixture(t, todo);
  const request = taskRequest(w);
  await w.external(todo.replace('old', 'phone'));
  await w.refused('task', { ...request, notes: '' });
  await w.refused('task', { ...request, notes: 'mine' });
  await w.refused('task', { ...request, expectedNotes: [], notes: 'mine' });
});

test('editing and clearing parent review notes leaves child reviews and indentation alone', async (t) => {
  const w = await fixture(t, todo);
  assert.deepEqual(w.vault.tasks[0].notes, ['old']);
  const edit = (notes) => w.send('task', { ...taskRequest(w), action: 'note', notes });
  assert.equal((await edit('first\nsecond')).status, 200);
  assert.equal(await w.read(), todo.replace('old', 'first\n  - Review: second'));
  assert.equal((await edit('')).status, 200);
  assert.equal(await w.read(), todo.replace('  - Review: old\n', ''));
});

test('review notes with percent signs show as text and survive marking and reopening', async t => {
  const original = '- [ ] Check\n  - Review: before %%private%% after\n';
  const w = await fixture(t, original);
  const row = w.vault.tasks[0];
  assert.deepEqual(row.notes, ['before %%private%% after']);
  assert.match(row.notesHtml.join(' '), /%%private%%/);
  assert.equal(row.notesReadOnly, true);
  await w.refused('task', { ...taskRequest(w), notes: row.notes.join('\n') + '\nnew' }, 400);
  assert.equal(await w.read(), original);
  const res = await w.send('task', { raw: row.raw, scope: row.scope, action: 'done' });
  assert.equal(res.status, 200);
  assert.equal(await w.read(), original.replace('[ ]', '[x]'));
  const { raw, scope } = await res.json();
  assert.equal((await w.send('task', { raw, scope, action: 'reopen' })).status, 200);
  assert.equal(await w.read(), original);
});

test('percent signs added after opening a review cannot be overwritten with the old visible text', async t => {
  const w = await fixture(t, todo);
  const request = taskRequest(w);
  await w.external(todo.replace('old', 'ol%%private%%d'), false);
  await w.refused('task', { ...request, notes: 'mine' });
});

test('a duplicate checkbox appearing later invalidates an ambiguous status request', async (t) => {
  const w = await fixture(t, todo);
  const request = taskRequest(w);
  await w.external(todo + task + '\n');
  await w.refused('task', request);
});

test('identical tasks in different sections are independently editable', async (t) => {
  const w = await fixture(t, todo + '## Second\n' + task + '\n');
  const { raw, scope } = w.vault.tasks.at(-1);
  assert.equal((await w.send('task', { raw, scope, action: 'drop' })).status, 200);
  assert.equal(await w.read(), todo + '## Second\n- [-] Check\n');
});

function bullet(w, raw) {
  const { html } = w.vault.notes.get('N');
  const row = [...html.matchAll(/<li [^>]*data-src="(\d+)"[^>]*>/g)].find(([tag]) => tag.includes('data-raw="' + raw + '"'));
  assert.ok(row, raw);
  const attr = (key) => row[0].match(new RegExp('data-' + key + '="([^"]+)"'))?.[1];
  return { line: Number(row[1]), raw, scope: attr('scope'), block: attr('block') };
}

const note = '# N\n\n- first\n- last\n';
for (const [kind, hidden] of [
  ['fence', '# N\n```md\n- first\n```\n'],
  ['long fence', '# N\n````\n- first\n```\n- last\n````\n'],
  ['tilde fence', '# N\n~~~\n- first\n~~~\n'],
  ['changed heading', '# Elsewhere\n\n- first\n'],
  ['duplicate', note + '- first\n'],
]) {
  test('same-index bullet under a ' + kind + ' is protected', async (t) => {
    const w = await fixture(t, note);
    const target = bullet(w, '- first');
    await w.external(hidden);
    await w.refused('note-bullet', { ...target, action: 'edit', text: 'mine' });
  });
}

test('a fresh nested block can be deleted, a changed one cannot', async (t) => {
  const w = await fixture(t, note);
  const target = bullet(w, '- first');
  const phone = note.replace('first', 'first\n\n  handwritten\n  - [[H|Alias]]');
  await w.external(phone);
  await w.refused('note-bullet', { ...target, action: 'remove' });
  assert.equal((await w.send('note-bullet', { ...bullet(w, '- first'), action: 'remove' })).status, 200);
  assert.equal(await w.read(), '# N\n\n- last\n');
});

test('a moved bullet edit keeps new children and unrelated prose', async (t) => {
  const w = await fixture(t, note);
  const target = bullet(w, '- first');
  const phone = note.replace('# N', '# N\n\nnew prose').replace('first', 'first\n  - new child');
  await w.external(phone);
  assert.equal((await w.send('note-bullet', { ...target, action: 'edit', text: 'changed' })).status, 200);
  assert.equal(await w.read(), phone.replace('first', 'changed'));
});

test('ordinary bullets cannot bypass advancement or ability validation', async (t) => {
  const w = await fixture(t, start + '## Abilities\n- [[Flare]]\n', abilities);
  const bad = await w.refused('note-bullet', { ...bullet(w, '- Day 370: Drank Red.'), action: 'below', text: 'Day 371: Drank Blue.' });
  assert.match(bad.error, /soft cap/);
  const early = await w.refused('note-bullet', { ...bullet(w, '- [[Flare]]'), action: 'edit', text: 'Day 1: [[Flare]]' });
  assert.match(early.error, /drunk/);
});

test('plain edits still work alongside old problems and source saves remain unrestricted', async (t) => {
  const w = await fixture(t, start + '- Day 371: Drank Blue.\n## More\n- first\n');
  assert.equal((await w.send('note-bullet', { ...bullet(w, '- first'), action: 'edit', text: 'fine' })).status, 200);
  const source = await (await fetch(w.base + '/api/source?id=N')).json();
  const res = await w.send('source', { ...source, text: source.text + '\n## Abilities\n- strange\n' });
  assert.equal(res.status, 200);
  assert.ok((await res.json()).warnings.some((p) => p.includes('Abilities')));
});

test('same-day milestone edits keep file order and attached notes', async (t) => {
  const text = start + '  - details\n- Day 370: Red around 2%.\n';
  const w = await fixture(t, text);
  const { line, raw, block } = w.person().milestones[0];
  assert.equal((await w.send('milestone', { line, raw, block, action: 'edit', day: 370, approx: true, words: 'Drank Red. Here.' })).status, 200);
  assert.equal(await w.read(), text.replace('Day 370: Drank Red.', '~Day 370: Drank Red. Here.'));
});

for (const when of ['', 'Day 380: ']) {
  test('ability edits preserve order, marker and wikilink alias — ' + (when || 'undated'), async (t) => {
    const text = start + '## Abilities\n* ' + when + '[[Flare|Spark]]. old\n  notes\n- ' + when + '[[Glow]]\n';
    const w = await fixture(t, text, abilities);
    const { line, raw, block } = w.person().abilities[0];
    const res = await w.send('ability', { line, raw, block, action: 'edit', day: when ? 380 : null, ability: 'Flare', note: 'new' });
    assert.equal(res.status, 200);
    assert.equal(await w.read(), text.replace('old', 'new'));
  });
}

for (const kind of ['milestone', 'ability']) {
  test(kind + ' deletion and relocation check all attached lines', async (t) => {
    const text = start + '  - detail\n## Abilities\n- Day 380: [[Flare]]\n  - detail\n';
    const w = await fixture(t, text, abilities);
    const { line, raw, block } = (kind === 'milestone' ? w.person().milestones : w.person().abilities)[0];
    await w.external(text.replaceAll('detail', 'phone'));
    await w.refused(kind, { line, raw, block, action: 'edit', day: 372, words: 'Drank Red.', ability: 'Flare' });
    await w.refused(kind, { line, raw, block, action: 'remove' });
  });
}

test('ambiguous magic bullets and removing parents with attached notes are refused', async (t) => {
  const w = await fixture(t, magic);
  const request = { list: { id: 'N', kind: 'color', color: 'Red', bucket: 'wall' }, action: 'remove', raw: 'Light.' };
  await w.external(magic.replace('Light.', 'Light.\n- Light.'));
  await w.refused('bullet', request);
  await w.external(magic.replace('Light.', 'Light.\n  handwritten'));
  await w.refused('bullet', request);
});

test('navigation includes dated acquisitions, once each, without adding ladder steps', async (t) => {
  const w = await fixture(t, start + '- ~Day 420: Red at soft cap.\n## Abilities\n- Day 410: [[Flare]]\n- ~Day 440: [[Glow]]\n', {
    ...abilities, 'Other.md': character + '## Advancement\n- Day 0: Drank Red.\n## Abilities\n- Day 0: [[Flare]]\n- [[Glow]]\n',
  });
  const view = await (await fetch(w.base + '/api/day')).json();
  assert.equal(view.day, 440);
  assert.deepEqual(view.days, [0, 370, 410, 420, 440]);
  assert.deepEqual(view.people.find((p) => p.id === 'N').steps, [{ day: 370, step: 1 }]);
});

test('ordinary editors refuse typed percent signs and indented code', async (t) => {
  const w = await fixture(t, note);
  const target = bullet(w, '- first');
  await w.refused('note-bullet', { ...target, action: 'edit', text: 'start %% hiding' }, 400);
  const hidden = '    - first';
  await w.external(note.replace('- first', hidden));
  assert.doesNotMatch(w.vault.notes.get('N').html, /data-raw="[^"]*first/);
  await w.refused('note-bullet', { ...target, raw: hidden, action: 'edit', text: 'mine' });
});

test('a bullet with percent signs in it is ordinary text', async (t) => {
  const shown = '- first %%not secret%%';
  const w = await fixture(t, note.replace('- first', shown));
  assert.equal((await w.send('note-bullet', { ...bullet(w, shown), action: 'edit', text: 'mine' })).status, 200);
  assert.equal(await w.read(), note.replace('- first', '- mine'));
});

test('moved nested text under a different parent is not the same target', async (t) => {
  const text = '- one\n  - nested\n- two\n';
  const w = await fixture(t, text);
  const target = bullet(w, '  - nested');
  await w.external('- one\n- two\n  - nested\n');
  await w.refused('note-bullet', { ...target, action: 'remove' });
});

test('a wrapped task checks all the wording that was reviewed', async (t) => {
  const text = '- [ ] Look at\n  the well.\n';
  const w = await fixture(t, text);
  const request = taskRequest(w);
  await w.external(text.replace('well', 'house'));
  await w.refused('task', request);
});

test('review notes with attached content cannot be silently removed', async (t) => {
  const w = await fixture(t, todo);
  await w.external(todo.replace('old', 'old\n    - extra detail'));
  await w.refused('task', { ...taskRequest(w), notes: '' });
});

test('ambiguous and incomplete wall decisions are refused', async (t) => {
  const w = await fixture(t, magic);
  const raw = 'Light is a combo. Heat is a combo.';
  await w.external(magic.replace('Light.', raw));
  await w.refused('combo', { section: 'Red', raw, colors: ['Red', 'Blue'] });
  const pitch = '(Pitch: humming is Red + Blue.)';
  await w.external(magic.replace('Light.', pitch));
  await w.refused('pitch', { section: 'Red', raw: pitch, clause: 'humming', accept: false });
});

test('a name-only change preserves the arrow, spacing, description and verdict', async (t) => {
  const expected = '-  **Red + Blue:**   first  ->  Canticle,  [[Some|words]]!   (Reviewed.)';
  const w = await fixture(t, magic.replace(pairLine, expected));
  const before = await w.read();
  assert.equal((await w.send('pair-fields', { key: pair.key, expected, name: 'Other' })).status, 200);
  assert.equal(await w.read(), before.replace('Canticle', 'Other'));
});

test('frontmatter must open at the start and close on its own line', async (t) => {
  const text = '---\nType: Character\nDescription: |\n  prefix---\nColors: [Red]\n---\nSome text.\n---\n- first\n---\n';
  const w = await fixture(t, text);
  assert.deepEqual(w.person().colors, ['Red']);
  assert.equal((await w.send('colors', { color: 'Blue', on: true })).status, 200);
  assert.equal(await w.read(), text.replace('[Red]', '[Red, Blue]'));
  await w.external('Prose\n---\nType: Character\n---\n');
  assert.equal(w.person(), undefined);
});

test('complex YAML with comments inside a color sequence is left for the source editor', async (t) => {
  const text = character.replace('[Red, Blue, Green]', '\n  - Red # keep\n  - Blue');
  const w = await fixture(t, text);
  await w.refused('colors', { color: 'Green', on: true }, 422);
});

test('dated forms cannot silently insert into an open fence', async (t) => {
  const w = await fixture(t, character, abilities);
  await w.external(character + '~~~js\nexample\n');
  await w.refused('milestone', { action: 'add', day: 5, words: 'Drank Red.' });
  await w.refused('ability', { action: 'add', day: 10, ability: 'Flare' });
});

test('an unrelated paragraph above a dated entry does not prevent editing it', async (t) => {
  const w = await fixture(t, start);
  const { line, raw, section } = w.person().milestones[0];
  const phone = start.replace('## Advancement', 'Earlier paragraph.\n\n## Advancement');
  await w.external(phone);
  assert.equal((await w.send('milestone', { action: 'edit', line, raw, section, day: 370, words: 'Drank Red. Extra.' })).status, 200);
  assert.equal(await w.read(), phone.replace('Red.\n', 'Red. Extra.\n'));
});

test('ability requirements are refreshed before a structured character save', async (t) => {
  const w = await fixture(t, start, abilities);
  await writeFile(path.join(w.root, 'Flare.md'), abilities['Flare.md'].replace('Red', 'Blue'));
  const result = await w.refused('ability', { action: 'add', ability: 'Flare', day: 380 });
  assert.match(result.error, /Blue/);
});

test('an ability-only timeline includes Day 0 and ignores undated links and missing notes', async (t) => {
  const w = await fixture(t, character + '## Abilities\n- Day 0: [[Glow]]\n- Day 99: [[Missing]]\n- [[Flare]]\n', abilities);
  const view = await (await fetch(w.base + '/api/day')).json();
  assert.deepEqual(view.days, [0]);
  assert.equal(view.day, 0);
  assert.deepEqual(view.people[0].steps, []);
});

test('ordinary deletion leaves an unindented paragraph attached by Markdown for Edit', async (t) => {
  const w = await fixture(t, '- first\nHandwritten paragraph.\n- last\n');
  await w.refused('note-bullet', { ...bullet(w, '- first'), action: 'remove' });
});

for (const [kind, replacement] of [
  ['indented code', '\n    - Light.'],
  ['duplicate label', '- Light.\n\n**Wall**\n- Another wall.'],
  ['unindented continuation', '- Light.\nA handwritten detail.'],
]) {
  test('magic bullet deletion refuses ' + kind, async (t) => {
    const w = await fixture(t, magic);
    const list = { id: 'N', kind: 'color', color: 'Red', bucket: 'wall' };
    await w.external(magic.replace('- Light.', replacement));
    await w.refused('bullet', { list, action: 'remove', raw: 'Light.' });
  });
}

test('wall decisions preserve spacing inside unrelated text and aliases', async (t) => {
  const phrase = 'See [[N|some  words]].  ';
  const combo = phrase + 'Light is a combo.';
  const w = await fixture(t, magic.replace('Light.', combo));
  assert.equal((await w.send('combo', { section: 'Red', raw: combo, colors: ['Red', 'Blue'] })).status, 200);
  assert.equal(await w.read(), magic.replace('Light.', phrase + 'Light is Red + Blue.'));
  const pitch = phrase + '(Pitch: light is Red + Blue.)';
  await w.external(magic.replace('Light.', pitch));
  assert.equal((await w.send('pitch', { section: 'Red', raw: pitch, clause: 'light is Red + Blue', accept: true })).status, 200);
  assert.equal(await w.read(), magic.replace('Light.', phrase + 'Light is Red + Blue.'));
});

test('a selected ability must read back as that exact note', async (t) => {
  const w = await fixture(t, start, { ...abilities, 'Flare#Hot.md': abilities['Flare.md'] });
  await w.refused('ability', { action: 'add', day: 380, ability: 'Flare#Hot' }, 400);
});

test('a duplicate of the original pair line prevents a stale review or description edit', async (t) => {
  const w = await fixture(t, magic);
  await w.external(magic + pairLine + '\n');
  await w.refused('pair', { ...pair, status: 'reviewed' });
  await w.refused('pair-fields', rename);
});

test('a proposed color change cannot erase anchors on individual YAML values', async (t) => {
  const text = character.replace('[Red, Blue, Green]', '[&first Red, Blue]');
  const w = await fixture(t, text);
  await w.refused('colors', { color: 'Green', on: true }, 422);
});
