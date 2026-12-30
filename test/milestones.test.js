// Adding, changing and removing milestones from a character's page. Runs against a throwaway
// vault, never the real one.
import { attachedBlock } from '../lib/targets.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { changeMilestones } from '../lib/bullets.js';
import { tempWiki } from './helpers.js';

/* ---------- the line changes themselves ---------- */

const BODY = `# Ana

Some words.

## Advancement

- Day 10: Drank Red.
  - From the chapel well.
- Day 30: Red at soft cap.

## Later

Other things.
`;

test('a new milestone goes in day order, and its words are tidied', () => {
  assert.equal(
    changeMilestones(BODY, { action: 'add', day: 20, approx: true, words: '  Red   around 40%. ' }),
    BODY.replace('- Day 30:', '- ~Day 20: Red around 40%.\n- Day 30:'),
  );
  assert.equal(changeMilestones(BODY, { action: 'add', day: 5, words: 'Drank Blue.' }), BODY.replace('- Day 10:', '- Day 5: Drank Blue.\n- Day 10:'));
  assert.equal(changeMilestones(BODY, { action: 'add', day: 30, words: 'Drank Blue.' }), BODY.replace('soft cap.\n', 'soft cap.\n- Day 30: Drank Blue.\n'));
});

test('a milestone after one with notes under it goes after the notes', () => {
  const out = changeMilestones(BODY, { action: 'add', day: 15, words: 'Red around 20%.' });
  assert.match(out, /- Day 10: Drank Red\.\n {2}- From the chapel well\.\n- Day 15: Red around 20%\.\n- Day 30/);
});

test('a note with no Advancement heading gets one at the end', () => {
  assert.equal(changeMilestones('# Ana\n\nWords.\n', { action: 'add', day: 1, words: 'Drank Red.' }), '# Ana\n\nWords.\n\n## Advancement\n\n- Day 1: Drank Red.\n');
  assert.equal(changeMilestones('# Ana\n\nWords.', { action: 'add', day: 1, words: 'Drank Red.' }), '# Ana\n\nWords.\n\n## Advancement\n\n- Day 1: Drank Red.\n');
  assert.equal(changeMilestones('', { action: 'add', day: 1, words: 'Drank Red.' }), '## Advancement\n\n- Day 1: Drank Red.\n');
});

test('an empty Advancement heading keeps its blank line', () => {
  assert.equal(changeMilestones('## Advancement\n\n## Later\n', { action: 'add', day: 1, words: 'Drank Red.' }), '## Advancement\n\n- Day 1: Drank Red.\n## Later\n');
  assert.equal(changeMilestones('## Advancement\n## Later\n', { action: 'add', day: 1, words: 'Drank Red.' }), '## Advancement\n\n- Day 1: Drank Red.\n## Later\n');
});

test('changing a milestone moves it into day order, with its notes', () => {
  const out = changeMilestones(BODY, { action: 'edit', line: 6, block: attachedBlock(BODY.split('\n'), 6), raw: '- Day 10: Drank Red.', day: 40, words: 'Drank Red.' });
  assert.equal(out, BODY.replace('- Day 10: Drank Red.\n  - From the chapel well.\n', '').replace('soft cap.\n', 'soft cap.\n- Day 40: Drank Red.\n  - From the chapel well.\n'));
});

test('removing a milestone takes its notes with it and leaves the rest', () => {
  assert.equal(changeMilestones(BODY, { action: 'remove', line: 6, block: attachedBlock(BODY.split('\n'), 6), raw: '- Day 10: Drank Red.' }), BODY.replace('- Day 10: Drank Red.\n  - From the chapel well.\n', ''));
});

test('a milestone that moved, changed or isn’t a milestone is left alone', () => {
  assert.equal(changeMilestones(BODY, { action: 'remove', line: 7, raw: '- Day 10: Drank Red.' }), null);
  assert.equal(changeMilestones(BODY, { action: 'remove', line: 6, raw: '- Day 10: Drank Blue.' }), null);
  assert.equal(changeMilestones(BODY, { action: 'remove', line: 2, raw: 'Some words.' }), null);
  const percent = BODY.replace('- Day 30: Red at soft cap.', '- Day 30: Red at soft cap. %%check this%%');
  assert.equal(changeMilestones(percent, { action: 'remove', line: 8, raw: '- Day 30: Red at soft cap. %%check this%%' }), BODY.replace('- Day 30: Red at soft cap.\n', ''), 'percent signs are ordinary text');
});

/* ---------- through the wiki ---------- */

const COLORS = { Red: '#d64533', Blue: '#2f7fd1' };
const MAGIC = '# Magic\n\n## Solo Bounds\n\n### Red\n\n**Max**\n- Fire.\n\n## Pairs\n\n- **Red + Blue:** heat → Canticle, night music.\n';
const ANA = '---\nType: Character\nColors: [Red, Blue]\n---\n\n# Ana\n\nWords.\n';

let root;
let vault;
let base;
let put;
let stop;
const file = () => path.join(root, 'Ana.md');
const milestone = (body) => put('milestone', { id: 'Ana', ...body });

before(async () => {
  ({ root, vault, base, put, stop } = await tempWiki({ 'Magic.md': MAGIC, 'Ana.md': ANA, 'Place.md': '# Place\n' }, { colorWords: COLORS }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), ANA);
  await vault.refresh();
});
const ana = () => vault.magic.people.find((p) => p.id === 'Ana');

test('adding milestones through the wiki writes them and moves the character up', async () => {
  assert.equal((await milestone({ action: 'add', day: 380, words: 'Drank Red. From the chapel well.' })).status, 200);
  assert.equal((await milestone({ action: 'add', day: 395, approx: true, words: 'Red at soft cap.' })).status, 200);
  assert.equal(await readFile(file(), 'utf8'), `${ANA}\n## Advancement\n\n- Day 380: Drank Red. From the chapel well.\n- ~Day 395: Red at soft cap.\n`);
  assert.equal(ana().now.step, 1);
  assert.equal(ana().now.ready, true);
});

test('changing and removing a milestone through the wiki, with undo', async () => {
  await milestone({ action: 'add', day: 380, words: 'Drank Red.' });
  const m = ana().milestones[0];
  assert.equal((await milestone({ action: 'edit', line: m.line, raw: m.raw, day: 381, words: 'Drank Red.' })).status, 200);
  assert.match(await readFile(file(), 'utf8'), /- Day 381: Drank Red\.\n$/);
  const changed = ana().milestones[0];
  const res = await milestone({ action: 'remove', line: changed.line, raw: changed.raw });
  assert.equal(res.status, 200);
  assert.doesNotMatch(await readFile(file(), 'utf8'), /Day 381/);
  assert.equal((await put('undo', { change: (await res.json()).change })).status, 200);
  assert.match(await readFile(file(), 'utf8'), /- Day 381: Drank Red\./);
});

test('what doesn’t read as a milestone, a bad day, or a stale line is refused', async () => {
  assert.equal((await milestone({ action: 'add', day: 1, words: 'Ate lunch.' })).status, 400);
  assert.equal((await milestone({ action: 'add', day: 1, words: 'Drank Plaid.' })).status, 400);
  assert.equal((await milestone({ action: 'add', day: -1, words: 'Drank Red.' })).status, 400);
  assert.equal((await milestone({ action: 'add', day: 1.5, words: 'Drank Red.' })).status, 400);
  assert.equal((await milestone({ action: 'add', words: 'Drank Red.' })).status, 400);
  assert.equal((await milestone({ action: 'remove', line: 3, raw: '- Day 1: Drank Red.' })).status, 409);
  assert.equal((await put('milestone', { id: 'Place', action: 'add', day: 1, words: 'Drank Red.' })).status, 404);
  assert.equal((await milestone({ action: 'add', day: 1, words: 'Drank Red.' }, )).status, 200);
  assert.equal((await put('milestone', { id: 'Ana', action: 'add', day: 2, words: 'Drank Blue.' }, { origin: 'https://evil.example' })).status, 403);
  assert.doesNotMatch(await readFile(file(), 'utf8'), /Blue\.|lunch|Plaid/);
});

test('a milestone that breaks the ladder or the plan isn’t written, and says why', async () => {
  const before = await readFile(file(), 'utf8');
  const refused = async (body, reason) => {
    const res = await milestone(body);
    assert.equal(res.status, 409, body.words ?? body.action);
    const answer = await res.json();
    assert.equal(answer.status, 'breaks-ladder');
    assert.match(answer.problems.join(' '), reason);
    assert.match(answer.error, /^Nothing was saved/);
  };
  await refused({ action: 'add', day: 6, words: 'Blue at soft cap.' }, /Day 6: Blue hasn’t been drunk yet/);
  await refused({ action: 'add', day: 6, words: 'Drank Blue.' }, /Blue is drunk first, but Colors lists it second\. Change the order in Colors first/);
  assert.equal(await readFile(file(), 'utf8'), before);

  await milestone({ action: 'add', day: 10, words: 'Drank Red.' });
  await refused({ action: 'add', day: 12, words: 'Drank Blue.' }, /before Red reached its soft cap/);
  await refused({ action: 'add', day: 12, words: 'Drank Red.' }, /already drunk/);
  await refused({ action: 'add', day: 12, words: 'Built the Red + Blue dual system.' }, /Blue hasn’t been drunk/);
  await milestone({ action: 'add', day: 20, words: 'Red at soft cap.' });
  // Taking away what later lines need is refused too.
  const drank = ana().milestones.find((m) => m.kind === 'drank');
  await refused({ action: 'remove', line: drank.line, raw: drank.raw }, /Day 20: Red hasn’t been drunk yet/);
  await refused({ action: 'edit', line: drank.line, raw: drank.raw, day: 25, words: 'Drank Red.' }, /Day 20: Red hasn’t been drunk yet/);
  assert.equal(ana().milestones.length, 2);
});

test('a note that’s already wrong can still be edited; only new problems are refused', async () => {
  await writeFile(file(), `${ANA}\n## Advancement\n\n- Day 1: Drank Blue.\n`);
  await vault.refresh();
  assert.match(ana().problems.join(), /Blue is drunk first/);
  assert.equal((await milestone({ action: 'add', day: 5, words: 'Blue at soft cap.' })).status, 200);
  const blue = ana().milestones[0];
  assert.equal((await milestone({ action: 'remove', line: blue.line, raw: blue.raw })).status, 409, 'Day 5 still needs Blue');
});

test('the color buttons can’t take away or reorder a color already drunk', async () => {
  await milestone({ action: 'add', day: 10, words: 'Drank Red.' });
  const res = await put('colors', { id: 'Ana', color: 'Red', on: false });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /Red isn’t under Colors/);
  assert.equal((await put('color-order', { id: 'Ana', expected: ana().colors, colors: ['Blue', 'Red'] })).status, 409);
  assert.equal((await put('colors', { id: 'Ana', color: 'Blue', on: false })).status, 200, 'Blue isn’t drunk yet, so the plan can change');
  assert.deepEqual(ana().colors, ['Red']);
});

/* ---------- the browser libraries ---------- */

test('Preact and htm are served from where npm put them, and nothing else from node_modules', async () => {
  for (const name of ['preact', 'preact-hooks', 'preact-jsx-runtime', 'htm', 'htm-preact']) {
    const res = await fetch(`${base}/vendor/${name}.js`);
    assert.equal(res.status, 200, name);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
  const other = await fetch(`${base}/vendor/yaml.js`);
  assert.match(other.headers.get('content-type'), /html/, 'an unknown address is just the app page');
  const sneaky = await fetch(`${base}/vendor/../package.json`);
  assert.doesNotMatch(await sneaky.text(), /"dependencies"/);
});
