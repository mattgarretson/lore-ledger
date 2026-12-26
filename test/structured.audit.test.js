import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { noteTarget, tempWiki } from './helpers.js';
import { changeAbilities, changeMilestones, setPairStatusLine } from '../lib/bullets.js';
import { attachedBlock } from '../lib/targets.js';
import { decideWallLine, settlePitch } from '../lib/walls.js';
import { pairWording, readVerdict } from '../lib/noteshape.js';

test('a date-only ability edit keeps the sign, spacing, alias and exact trailing Markdown', async t => {
  const raw = '* Day 2: [[Fire|熾]] — -3 points  below  zero.  ';
  const original = '\uFEFF---\r\nType: Character\r\nColors: [Red]\r\n---\r\n## Advancement\r\n- Day 1: Drank Red.\r\n## Abilities\r\n' + raw + '\r\n';
  const ability = '---\nType: Ability\nColors: [Red]\n---\n';
  const w = await tempWiki({ 'A.md': original, 'Fire.md': ability, 'Ab%%hidden%%cd.md': ability, 'Abcd.md': ability }, { colorWords: { Red: '#a00' } });
  t.after(w.stop);
  const row = () => w.vault.magic?.people.find(p => p.id === 'A')?.abilities[0];
  const item = row();
  assert.ok(item);
  assert.equal(item.note, '-3 points  below  zero.');
  const read = () => readFile(path.join(w.root, 'A.md'), 'utf8');
  const edit = { action: 'edit', id: 'A', raw, section: item.section, line: item.line, note: item.note };
  const refused = await w.put('ability', { ...edit, day: 2, ability: 'Ab%%hidden%%cd' });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).status, 'bad-link');
  assert.equal(await read(), original);
  assert.deepEqual(await w.vault.recentChanges(), []);
  const moved = await w.put('ability', { ...edit, day: 3, ability: 'Fire' });
  assert.equal(moved.status, 200);
  assert.equal(await read(), original.replace('Day 2', 'Day 3'));
  assert.equal(row()?.note, item.note);
  assert.equal((await w.put('undo', { change: (await moved.json()).change })).status, 200);
  assert.equal(await read(), original);
  const changed = await w.put('ability', { ...edit, ability: 'Fire', day: 2, note: '.75  degrees' });
  assert.equal(changed.status, 200);
  assert.equal(row()?.note, '.75  degrees');
  const next = row();
  assert.ok(next);
  const negative = await w.put('ability', { ...edit, raw: next.raw, ability: 'Fire', day: 2, note: '-.75  degrees' });
  assert.equal(negative.status, 200);
  assert.equal(row()?.note, '-.75  degrees');
  const words = 'Red around 5%!Tight  note.';
  const inserted = await w.put('milestone', { action: 'add', id: 'A', day: 2, words });
  assert.equal(inserted.status, 200);
  assert.ok((await read()).includes('- Day 2: ' + words + '\r\n'));
});

test('seed 10107 — dated changes move exactly one whole item or refuse an ambiguous sibling', () => {
  let state = 10107;
  /** @template T @param {T[]} values */
  const pick = values => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = values[(state >>> 8) % values.length];
    assert.ok(value !== undefined);
    return value;
  };
  for (let i = 0; i < 2048; i++) {
    const ability = pick([true, false]);
    const heading = ability ? 'Abilities' : 'Advancement';
    const marker = pick(['* ', '+ ', '- ', '-  ']);
    const tail = pick([' — -3.4', '; -.9  units', '. .75', ' 🦉  星 ', ' - [[Hill|山]]', '  `space  inside`  ', '', '. A,  B.  ']);
    const child = pick(['', '  - Note\n', '  Text  here\n']);
    const lead = '## ' + heading + '\n' + pick(['', '\n', '### Chapter\n', 'A sentence.\n']);
    const prior = '- Day 1: ' + (ability ? '[[Wind]]' : 'Drank Red.') + '\n';
    const later = '- Day 4: ' + (ability ? '[[Rain]]' : 'Red around 5%.') + '\n';
    const raw = marker + 'Day 2: ' + (ability ? '[[Fire|熾]]' : 'Red around 4%.') + tail;
    const end = '\n## Other\n- Not involved\n%% hidden %%\n';
    const body = lead + prior + raw + '\n' + child + later + end;
    const line = lead.split('\n').length;
    const day = pick([3, 4, 5]);
    const original = { line, raw, day, block: attachedBlock(body.split('\n'), line) };
    const result = ability
      ? changeAbilities(body, { ...original, action: 'edit', link: 'Fire|熾', tail })
      : changeMilestones(body, { ...original, action: 'edit', words: ('Red around 4%.' + tail).trim() });
    const edited = raw.replace('Day 2', 'Day ' + day) + '\n' + child;
    // A two-space bullet is a sibling when the parent's text starts at column four.
    const ambiguous = marker === '-  ' && child === '  - Note\n';
    const expected = lead + prior + (day === 3 ? edited + later : later + edited) + end;
    assert.equal(result, ambiguous ? null : expected, 'seed 10107, case ' + i);
  }
});

test('inserting a dated item leaves wrapped prose with its owner', () => {
  const body = '## Advancement\n- Day 1: Drank Red.\nUnindented note.\n- Day 4: Red at 10%.\n';
  assert.equal(changeMilestones(body, { action: 'add', day: 2, words: 'Red at 5%.' }),
    body.replace('- Day 4', '- Day 2: Red at 5%.\n- Day 4'));
  const skills = '## Abilities\n- [[Fire]]\nUnindented note.\n';
  assert.equal(changeAbilities(skills, { action: 'add', link: 'Wind' }), skills + '- [[Wind]]\n');
});

test('a new date in the same position retains subheadings and prose', () => {
  const raw = '- Day 1: Drank Red.';
  const body = '## Advancement\n### Chapter 1\n' + raw + '\n\nUnrelated.\n';
  assert.equal(changeMilestones(body, { action: 'edit', line: 2, raw, day: 2, words: 'Drank Red.' }),
    body.replace('Day 1', 'Day 2'));
});

test('moving or deleting a dated entry cannot take a sibling or strand wrapped prose', () => {
  for (const [heading, raw] of [['Advancement', '- Day 1: Drank Red.'], ['Abilities', '- Day 1: [[Blaze]]']]) {
    assert.ok(heading && raw);
    for (const tail of [' - Sibling', ' - [ ] Other task', 'other words', '  - Nested\n - Sibling']) {
      /** @type {string} */
      const body = '## ' + heading + '\n' + raw + '\n' + tail + '\n';
      /** @type {{line: number, raw: string, block: string | undefined}} */
      const original = { raw, line: 1, block: attachedBlock(body.split('\n'), 1) };
      /** @type {typeof changeMilestones | typeof changeAbilities} */
      const change = heading === 'Advancement' ? changeMilestones : changeAbilities;
      assert.equal(change(body, { ...original, action: 'remove' }), null, body);
      assert.equal(change(body, { ...original, action: 'edit', day: 2, words: 'Drank Red.', link: 'Blaze' }), null, body);
    }
  }
});

test('ambiguous Markdown never reaches history or disk', async t => {
  const files = {
    'First.md': '- First\n---\nTitle: ordinary prose\n---\nBody',
    'Nested.md': '- First\n  - Child\n- Last\n',
    'Hero.md': '---\nType: Character\nColors: [Red]\n---\n## Advancement\n- Day 1: Drank Red.\n - Sibling\n',
  };
  const w = await tempWiki(files, { colorWords: { Red: '#a00' } });
  t.after(w.stop);
  for (const id of ['First', 'Nested']) {
    const target = noteTarget(w.vault, id, 0, '- First');
    const action = id === 'First' ? 'remove' : 'edit';
    assert.equal((await w.put('note-bullet', { id, ...target, action, text: '- Second' })).status, 409);
  }
  const m = w.vault.magic?.people.find(p => p.id === 'Hero')?.milestones[0];
  assert.ok(m?.block);
  assert.equal((await w.put('milestone', { id: 'Hero', ...m, action: 'remove' })).status, 409);
  for (const [file, original] of Object.entries(files)) {
    assert.equal(await readFile(path.join(w.root, file), 'utf8'), original);
  }
  assert.deepEqual(await w.vault.recentChanges(), []);
});

test('pair verdicts cannot eat similar words or leave an earlier verdict active', () => {
  const pair = '## Pairs\n- **Red + Blue:** old -> Canticle, a call.';
  const colors = ['Red', 'Blue'];
  for (const aside of [' (On holding hands.)', ' (Reviewedly)', ' (Reviewedness matters.)']) {
    assert.equal(readVerdict(pair + aside).status, 'unreviewed');
    assert.equal(setPairStatusLine(pair + aside, colors, 'reviewed'), pair + aside + ' (Reviewed.)');
  }
  assert.equal(setPairStatusLine(pair + ' (Reviewed.) (On hold.)', colors, 'unreviewed'), null);
  assert.equal(setPairStatusLine(pair, colors, 'reviewed', '%(%)'), null);
  const gap = ' '.repeat(16000);
  const words = 'first' + gap + '->\tName, description.';
  const { early, arrow, discovery } = pairWording(words);
  assert.equal(early + arrow + discovery, words);
  assert.equal(readVerdict(words + gap + '(On hold. Later.)').rest, words);
});

test('wall decisions keep unrelated asides and punctuation in other pitches', () => {
  for (const aside of [' (Which town was first?)', ' (which Vale learned)', ' (ask Ana?)']) {
    const s = 'Drifting is a combo' + aside + '.';
    assert.equal(decideWallLine(s, 'Red', ['Red', 'Blue'], ['Red', 'Blue']), s.replace('a combo', 'Red + Blue'));
  }
  const raw = 'Wait. (Pitch: fire... maybe. Ice? Mist.)';
  assert.equal(settlePitch(raw, 'Ice', false), 'Wait. (Pitch: fire... maybe. Mist.)');
  assert.equal(settlePitch(raw, 'Mist', false), 'Wait. (Pitch: fire... maybe. Ice?)');
});
