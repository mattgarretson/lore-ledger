import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { tempVault, tempWiki, noteTarget } from './helpers.js';
import { decodeSource, encodeSource } from '../lib/files.js';
import { renderNote } from '../lib/markdown.js';
import { splitFrontmatter, withColorsProp } from '../lib/props.js';
import { changeTask } from '../lib/tasks.js';
import { currentTargets } from '../lib/targets.js';
import { ACTIONS } from '../lib/actions.js';
import { readWallLine } from '../lib/walls.js';

test('one large paragraph can produce more spans than the argument limit', async t => {
  const count = 24000;
  const w = await tempVault({ 'Log.md': 'Red + Blue. '.repeat(count) + 'End.' }, { colorWords: { Red: '#a00', Blue: '#00a' } });
  t.after(w.cleanup);
  const html = w.vault.notes.get('Log')?.html;
  assert.ok(html);
  assert.equal(html.match(/class="combo"/g)?.length, count);
  assert.match(html, /End\.<\/p>/);
});

test('overlapping color names agree in both orders and never use inherited properties', async t => {
  const colorWords = { Red: '#a00', 'Red Gold': '#fc0', Blue: '#00a' };
  const w = await tempVault({ 'Log.md': 'Red Gold + Blue. Blue + Red Gold.\n### constructor' }, { colorWords });
  t.after(w.cleanup);
  const html = w.vault.notes.get('Log')?.html;
  assert.ok(html);
  assert.equal(html.match(/data-combo="red gold\+blue"/g)?.length, 2);
  assert.doesNotMatch(html, /native code/);
  const [wall] = readWallLine('Needs Blue + Red Gold.', 'Blue', Object.keys(colorWords));
  assert.deepEqual(wall?.colors, ['Blue', 'Red Gold']);
});

test('nested and adjacent callouts keep titles, content, and paragraph anchors in order', async t => {
  const w = await tempVault({ 'Log.md': '> [!note] A\n> Outer\n>\n> > [!tip] B\n> > Inner\n\nAfter.\n\n^ref\n\n> [!note] C\n> Last' });
  t.after(w.cleanup);
  const html = w.vault.notes.get('Log')?.html;
  assert.ok(html);
  assert.match(html, /title">A<.*Outer.*title">B<.*Inner.*id="block-ref">After\..*title">C<.*Last/s);
});

const seed = 0x5a17c0de;
test('seed ' + seed + ' — Markdown round trips and checkbox locality', async t => {
  const w = await tempVault({});
  t.after(w.cleanup);
  const { vault } = w;
  let state = seed;
  /** @param {string[]} values */
  function pick(values) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return values[Math.floor(state / 2 ** 32 * values.length)] ?? '';
  }
  const fragments = [
    '## Tide', '## Tide\n### Tide', '%% folded\n- [ ] Hidden\n%%', '%% open', '%%', '~~~js\n- [ ] fenced\n~~~',
    '~~~md', '~~~', '    - indented', '# 星', '>', '> [!note]- Tide\n> - [ ] Wet', '- - deep', '- Parent\n\t- Child',
    '1. numbered\n   1. more', '\tcode', '[[open|', '#tags', '***', '- [x] ok', '- [ ] twin', '---', '\u00a0',
    '[[A|👩🏾‍🔬]]', 'e\u0301 🧭', '[^f]: one', 'a[^f]', '![[A#^b]]', 'a | b\n---|---\nc|d', '___', '', ' ',
  ];
  let changed = 0;
  const endings = ['\r\n', '\n'];
  for (let i = 0; i < 2500; i++) {
    const where = 'seed ' + seed + ', case ' + i;
    const raw = pick(['-', '+', '*', '1.', '12)']) + ' [ ] Probe ' + i + pick([' %%private%%', ' 字', ' [[open', '  ', '']);
    const body = [pick(fragments), pick(fragments), '', '## Tide', raw, '  - Review: kept', '', pick(fragments), pick(fragments), ''].join('\n');
    const head = '---\nType: Character\nColors: [Red] # keep\nExtra: ' + pick(['yes', '{a: 1}', '[', '&x [*x]', '"🎵"', 'null', '红']) + '\n---\n';
    const text = head + body;
    const original = pick(['\uFEFF', '']) + text.replace(/\n/g, () => pick(endings));
    const buf = Buffer.from(original);
    const source = { ...decodeSource(buf), buf };
    assert.equal(source.text, text, where);
    assert.deepEqual(encodeSource(source, text), buf, where);
    const parsed = splitFrontmatter(text);
    assert.equal(parsed.body, body, where);
    if (!parsed.error && i % 5 === 0) {
      assert.equal(withColorsProp(text, ['Red', 'Blue']), text.replace('[Red]', '[Red, Blue]'), where);
    }
    const view = renderNote(vault.md, body, vault.makeEnv('Probe'), { sourceLines: true });
    const at = body.split('\n').indexOf(raw);
    const task = view.tasks.find(row => row.line === at);
    if (!task) continue;
    const out = changeTask(body, raw, 'done', undefined, task.scope, undefined, s => currentTargets(vault, 'Probe', s));
    assert.ok(out, where);
    const expected = original.replace('[ ] Probe', '[x] Probe');
    assert.deepEqual(encodeSource(source, head + out.body), Buffer.from(expected), where);
    changed++;
  }
  assert.ok(changed > 1200, 'exercise visible tasks as well as malformed and hidden ones');
});

// Derive expected bytes by a single literal substitution in a handwritten
// fixture. Neither the parser nor the writer supplies the expected result.
test('each PUT undoes and redoes to the exact bytes and preserves a concurrent unrelated edit', async t => {
  const pair = '- **Red + Blue:** first → Canticle, night music.';
  const wall = 'Diving is a combo.';
  const pitch = 'Hot. (Pitch: snow is Red + Blue.)';
  const magic = ['## Solo Bounds', '### Red', '**Wall**', '- ' + wall, '- ' + pitch, '## Pairs', pair, '  - Detail.'];
  const person = ['---', 'Type: Character', 'Colors: [Red, Blue] # keep', '---', '## Tide', '- [ ] Find', '- Story', '## Advancement', '- Day 0: Drank Red.', '## Abilities', '- Day 2: [[Fire]]'];
  const make = (/** @type {string[]} */ lines) => '\uFEFF' + lines.join('\r\n') + '\r\n\n%% Ω %%\n';
  const w = await tempWiki({
    'Q.md': make(person.slice(0, 7)), 'M.md': make(magic), 'P.md': make(person), 'Fire.md': '---\nType: Ability\nColors: [Red]\n---\n',
    'Flare.md': make(['---', 'Type: Ability', 'Colors: [Red]', '---', '## Growth', '- At first: Warm.']),
  }, { colorWords: { Red: '#a00', Blue: '#00a', Green: '#0a0' } });
  t.after(w.stop);
  // A new note has no earlier bytes to go back to. test/new-note.test.js takes it there and back.
  const covered = new Set(['/api/undo', '/api/new-note']);
  /** @param {string} id @param {keyof import('../lib/types.js').SaveRequests} route
   * @param {object} action @param {string} from @param {string} to */
  async function run(id, route, action, from, to) {
    const file = path.join(w.root, id + '.md');
    const before = await readFile(file, 'utf8');
    assert.equal(before.split(from).length, 2, route);
    const res = await w.put(route.slice(5), { id, ...action });
    const reply = await res.json();
    assert.equal(res.status, 200, route + JSON.stringify(reply));
    assert.deepEqual(await readFile(file), Buffer.from(before.replace(from, to)), route);
    assert.deepEqual(await w.vault.history.oldVersion(reply.change), Buffer.from(before), route);
    // There, back and there again, so the next case starts from the original.
    let { change } = reply;
    for (const text of [before, before.replace(from, to), before]) {
      const step = await w.put('undo', { change });
      assert.equal(step.status, 200, route);
      assert.deepEqual(await readFile(file), Buffer.from(text), route);
      ({ change } = await step.json());
    }
    const rows = await w.vault.recentChanges();
    assert.deepEqual([rows[0]?.change, rows[0]?.canUndo], [change, true], route);
    assert.ok(rows.every(row => row.undone), route);
    covered.add(route);
  }
  const task = noteTarget(w.vault, 'P', 1, '- [ ] Find');
  const bullet = noteTarget(w.vault, 'P', 2, '- Story');
  for (const id of ['M', 'P', 'Q']) {
    const file = path.join(w.root, id + '.md');
    await writeFile(file, (await readFile(file, 'utf8')).replace('Ω', '📘 external'));
  }
  const key = 'red+blue';
  const section = 'Red';
  await run('P', '/api/task', { ...task, action: 'done' }, '[ ] Find', '[x] Find');
  await run('P', '/api/note-bullet', { ...bullet, action: 'edit', text: 'Été' }, '- Story', '- Été');
  await run('P', '/api/colors', { color: 'Green', on: true }, '[Red, Blue]', '[Red, Blue, Green]');
  await run('Q', '/api/color-order', { colors: ['Blue', 'Red'], expected: ['Red', 'Blue'] }, '[Red, Blue]', '[Blue, Red]');
  await run('P', '/api/milestone', { action: 'add', day: 1, words: 'Red at 5%.' }, 'Drank Red.', 'Drank Red.\r\n- Day 1: Red at 5%.');
  await run('P', '/api/ability', { action: 'edit', section: 'Abilities', raw: '- Day 2: [[Fire]]', line: 6, ability: 'Fire', day: 2, note: 'Once.' }, '[[Fire]]', '[[Fire]]. Once.');
  await run('P', '/api/ability-progress', { action: 'add', section: 'Abilities', raw: '- Day 2: [[Fire]]', line: 6, day: 3, approx: false, level: null, note: 'Brighter.' }, '[[Fire]]', '[[Fire]]\r\n\t- Day 3: Brighter.');
  await run('Flare', '/api/ability-part', { line: { part: 'Growth', stage: 'around', percent: 40, color: null, text: 'Hot.' } }, '- At first: Warm.', '- At first: Warm.\r\n- Around 40%: Hot.');
  await run('M', '/api/pair', { key, expected: pair, status: 'reviewed' }, pair, pair + ' (Reviewed.)');
  await run('M', '/api/pair-fields', { key, expected: pair, name: 'Beacon' }, 'Canticle', 'Beacon');
  await run('M', '/api/bullet', { list: { id: 'M', kind: 'pair', key }, action: 'edit', raw: 'Detail.', text: 'Changed.' }, 'Detail.', 'Changed.');
  await run('M', '/api/combo', { raw: wall, section, colors: ['Red', 'Blue'] }, wall, 'Diving is Red + Blue.');
  await run('M', '/api/pitch', { raw: pitch, section, clause: 'snow is Red + Blue', accept: false }, pitch, 'Hot.');
  const src = await (await fetch(w.base + '/api/source?id=P')).json();
  await run('P', '/api/source', { rev: src.rev, text: src.text.replace('Story', 'Tale') }, 'Story', 'Tale');
  assert.deepEqual([...covered].sort(), Object.keys(ACTIONS).sort());
});
