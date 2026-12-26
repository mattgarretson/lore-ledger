import assert from 'node:assert/strict';
import test from 'node:test';
import { tempVault } from './helpers.js';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { search } from '../lib/search.js';

test('name matching starts fresh on every text token, inline pass and rebuild', async t => {
  const { vault, cleanup } = await tempVault({
    'Tern.md': '---\naliases: [Étoile]\n---\nTern Tern and Étoile.\n',
    'Tern Bay.md': '# Tern Bay\n',
    'Report.md': 'Tern Bay and Tern, **Tern**.\n\nÉtoile, Étoile. Tern2 xTern Tern_Bay.\n\nTern\n',
  });
  t.after(cleanup);
  const expected = ['Tern Bay', 'Tern', 'Tern', 'Tern', 'Tern', 'Tern'];
  for (let pass = 0; pass < 2; pass++) {
    const report = vault.notes.get('Report');
    const tern = vault.notes.get('Tern');
    assert.ok(report && tern);
    assert.deepEqual(report.refs.filter(r => r.kind === 'mention').map(r => r.toId), expected);
    assert.doesNotMatch(tern.html, /class="mention"/);
    for (const text of ['Tern Bay, Tern', 'Tern **Étoile**', 'Tern and Tern']) {
      assert.equal(vault.renderInline(text).match(/class="mention"/g)?.length, 2);
    }
    vault.build();
  }
});

test('search forgets learned aliases when a second link makes them ambiguous', async t => {
  const w = await tempVault({ 'A.md': '', 'B.md': '', 'Log.md': '[[A|Captain Tide]]' });
  t.after(w.cleanup);
  const hits = () => search(w.vault, 'Captain Tide').map(hit => hit.id);
  assert.equal(hits()[0], 'A');
  await writeFile(path.join(w.root, 'Log.md'), '[[A|Captain Tide]] and [[B|Captain Tide]]');
  await w.vault.refresh();
  assert.deepEqual(hits(), ['Log']);
});

test('punctuation in an alias matches literal text only', async t => {
  const w = await tempVault({
    'Port.md': '---\naliases: ["P.Q. (Old)"]\n---\n',
    'Log.md': 'P.Q. (Old) and PxQy Old',
  });
  t.after(w.cleanup);
  const html = w.vault.notes.get('Log')?.html ?? '';
  assert.match(html, />P\.Q\. \(Old\)<\/a> and PxQy Old/);
});
