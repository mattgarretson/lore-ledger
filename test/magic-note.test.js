// A copy of the magic note must never be read or edited in place of the real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';

const colorWords = { Red: '#a00', Blue: '#00a', Green: '#0a0' };
/** @param {string} word */
const magic = (word) => `# Magic

## Solo Bounds

### Red

**Max**
- ${word} heat.

**Wall**
- Calling a storm is a combo. (Pitch: ${word} haze is Red + Blue.)

## Pairs

- **Red + Blue:** ${word} → Canticle, night music.

## Main

### Trio (Red + Blue + Green)
- Cost: ${word}.

## Open questions

- ${word} question?
`;

for (const copy of ['Archive/M old', 'M 2', 'Z backup']) {
  test(`with a second magic note at ${copy}, neither is read or edited`, async (t) => {
    const w = await tempWiki({ 'M.md': magic('NEW') }, { colorWords });
    t.after(w.stop);
    const before = w.vault.magic;
    assert.ok(before?.pairs[0] && before.triples[0]);
    const pair = before.pairs[0];
    const triple = before.triples[0];

    // The page was open before the copy arrived, so it still names the real note.
    const file = path.join(w.root, copy + '.md');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, magic('OLD'));
    const wall = '- Calling a storm is a combo. (Pitch: NEW haze is Red + Blue.)';
    const raw = wall.slice(2);
    /** @type {[string, object][]} */
    const changes = [
      ['bullet', { list: { kind: 'color', color: 'Red', bucket: 'max', id: 'M' }, action: 'add', text: 'More.' }],
      ['bullet', { list: { kind: 'questions', id: 'M' }, action: 'add', text: 'More?' }],
      ['bullet', { list: { kind: 'triple', key: triple.key, id: 'M', section: triple.source.section }, action: 'add', text: 'More.' }],
      ['pair', { id: 'M', key: pair.key, expected: pair.expected, status: 'reviewed' }],
      ['pair-fields', { id: 'M', key: pair.key, expected: pair.expected, name: 'Beacon', gist: 'night music.' }],
      ['combo', { id: 'M', section: 'Red', raw, colors: ['Red', 'Blue'] }],
      ['pitch', { id: 'M', section: 'Red', raw, clause: 'NEW haze is Red + Blue', accept: true }],
    ];
    for (const [route, body] of changes) {
      const res = await w.put(route, body);
      const answer = await res.json();
      assert.equal(res.status, 409, route);
      assert.equal(answer.status, 'two-magic-notes', route);
      assert.match(answer.error, /more than one magic note/i);
    }
    const now = w.vault.magic;
    assert.equal(now?.system, null);
    assert.doesNotMatch(JSON.stringify(now), /(OLD|NEW) (heat|haze|question)/);
    assert.deepEqual(now?.pairs, []);
    assert.deepEqual(now?.triples, []);
    assert.equal(now?.issues.length, 1);
    assert.ok(now?.issues[0]?.includes('“M”') && now.issues[0].includes(`“${copy}”`));
    assert.equal(await readFile(path.join(w.root, 'M.md'), 'utf8'), magic('NEW'));
    assert.equal(await readFile(file, 'utf8'), magic('OLD'));
    assert.deepEqual(await w.vault.history.list(), []);

    await unlink(file);
    await w.vault.refresh();
    assert.equal(w.vault.magic?.system?.id, 'M');
  });
}

test('a note that only mentions a Solo Bounds heading is not a rival', async (t) => {
  const w = await tempWiki({ 'A plan.md': '## Solo Bounds\n\nRethink these.\n', 'M.md': magic('NEW') }, { colorWords });
  t.after(w.stop);
  assert.equal(w.vault.magic?.system?.id, 'M');
});

test('an archive in a dot folder is not a rival', async (t) => {
  const w = await tempWiki({ 'M.md': magic('NEW'), '.archive/M.md': magic('OLD') }, { colorWords });
  t.after(w.stop);
  assert.equal(w.vault.magic?.system?.id, 'M');
});

test('a bullet that looks like a sort list, without the brackets, doesn’t blank the magic system', async (t) => {
  const w = await tempWiki({ 'M.md': magic('soft'), 'Tam.md': '- Allies: Tam, Oren\n' }, { colorWords });
  t.after(w.stop);
  assert.ok(w.vault.magic, 'the magic system is there');
  assert.equal(w.vault.magic.system?.id, 'M');
  assert.equal(w.vault.magic.triples.length, 1);
});

test('of two entries for one triple, the first is shown and edited, and the warning says so', async (t) => {
  const w = await tempWiki({ 'M.md': magic('hot'), 'Z.md': '### Later (Green + Red + Blue)\n- Cost: later.\n' }, { colorWords });
  t.after(w.stop);
  const [triple, ...rest] = w.vault.magic?.triples ?? [];
  assert.equal(rest.length, 0);
  assert.equal(triple?.name, 'Trio');
  assert.ok(w.vault.magic?.issues.includes('Two entries claim Red + Blue + Green: Trio and Later. The first one is used.'));
  const res = await w.put('bullet', { list: { kind: 'triple', key: triple.key, id: 'M', section: triple.source.section }, action: 'add', text: 'Risk: high.' });
  assert.equal(res.status, 200);
  assert.match(await readFile(path.join(w.root, 'M.md'), 'utf8'), /- Cost: hot\.\n- Risk: high\./);
  assert.equal(await readFile(path.join(w.root, 'Z.md'), 'utf8'), '### Later (Green + Red + Blue)\n- Cost: later.\n');
});
