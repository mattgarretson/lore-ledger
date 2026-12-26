// What counts as a code block must be the same for reading, showing and saving. %% is plain text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { tempWiki } from './helpers.js';

const colorWords = { Red: '#a00', Blue: '#00a' };
const tick = '```';

/** Markdown that comes before a %% line and a milestone. @type {Record<string, string>} */
const LEADS = {
  'inline code starting a line': tick + 'code' + tick + ' is inline here',
  'percent signs in inline code': 'Type `%%` to hide text.',
  'percent signs in a longer code span': 'Type ``a ` %% b`` to hide text.',
  'percent signs in code across two lines': 'Type `first\n%% second` to hide text.',
  'a fence in a list': '- ' + tick + '\n  code %%\n  ' + tick,
  'a fence in a nested list': '- outer\n  - ' + tick + '\n    code %%\n    ' + tick,
  'a fence in a numbered list': '12. ' + tick + '\n    code %%\n    ' + tick,
  'an unclosed fence that ends with its list': '- ' + tick + '\n  code %%',
  'a fence in a quote': '> ' + tick + '\n> code %%\n> ' + tick,
  'an indented example of a fence': 'Example:\n\n    ' + tick + '\n    %%',
  'percent signs around a backtick': '%% a ` mark %% and `%%` in code',
  'code in a list continued past percent signs': '- item\n%%\naside\n%%\n\n    ' + tick + '\n    code %%\n    ' + tick,
  'plain words': 'Nothing special.',
};

for (const [name, lead] of Object.entries(LEADS)) {
  test('%% shows as text and milestones stay readable after ' + name, async (t) => {
    const original = `\uFEFF---\nType: Character\nColors: [Red]\n---\n\n${lead}\n\n%%The admiral is the traitor%%\n\n## Advancement\n\n- Day 1: Drank Red.\n`.replaceAll('\n', '\r\n');
    const w = await tempWiki({ 'Ana.md': original }, { colorWords });
    t.after(w.stop);
    assert.match(w.vault.notes.get('Ana')?.html ?? '', /%%The admiral is the traitor%%/);
    assert.match(await (await fetch(w.base + '/api/search?q=traitor')).text(), /admiral/);
    assert.equal(w.vault.magic?.people[0]?.milestones.length, 1);

    const added = await w.put('milestone', { id: 'Ana', action: 'add', day: 2, words: 'Red at soft cap.' });
    assert.equal(added.status, 200);
    const file = path.join(w.root, 'Ana.md');
    assert.equal(await readFile(file, 'utf8'), original + '- Day 2: Red at soft cap.\r\n');
    assert.equal((await w.put('undo', { change: (await added.json()).change })).status, 200);
    assert.equal(await readFile(file, 'utf8'), original);
  });
}

test('inline code at the top of the magic note doesn’t blank it out', async (t) => {
  const w = await tempWiki({ 'M.md': tick + 'aside' + tick + ' first\n\n## Solo Bounds\n\n### Red\n\n**Max**\n- Fire.\n' }, { colorWords });
  t.after(w.stop);
  assert.equal(w.vault.magic?.system?.id, 'M');
  assert.equal(w.vault.magic?.colors[0]?.max.length, 1);
});

test('percent signs show as text in an embed', async (t) => {
  const w = await tempWiki({ 'A.md': '## Part\n\nType `%%` here. %%not hidden%%\n', 'B.md': '![[A#Part]]\n' });
  t.after(w.stop);
  const html = w.vault.notes.get('B')?.html ?? '';
  assert.match(html, /<code>%%<\/code>/);
  assert.match(html, /%%not hidden%%/);
});
