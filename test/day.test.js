// The "On a day" page's data: the Scale section, everyone's standing on a day, and /api/day.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readLines, readScale } from '../lib/noteshape.js';
import { dayView } from '../lib/views.js';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stateOn } from '../lib/ladder.js';
import { tempVault, tempWiki } from './helpers.js';

const NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet'];
const COLORS = Object.fromEntries(NAMES.map((n) => [n, '#888888']));

const MAGIC = `# Magic

## The Ladder

1. One
2. Two
3. Three
4. Four
5. Five
6. Six
7. Seven
8. Eight
9. Nine
10. Ten

## Solo Bounds

### Red

**Max**
- Fire.

## Pairs

- **Green + Violet:** a delayed bud → Wintering, life slowed between seasons.
- **Red + Violet:** light in two places → Afterglow.

## Scale

How far one ring carries.

- One color at its cap: a whole pier.
- **Two colors, fused:** as far as the bell carries.
- A triple: every boat in the bay.
- Gulls don’t count.
`;

const NOTE = (colors, advancement) => `---\nType: Character\nColors: [${colors}]\n---\n\n# Someone\n\n## Advancement\n\n${advancement.join('\n')}\n`;

let wiki;
before(async () => {
  wiki = await tempWiki({
    'Magic.md': MAGIC,
    'Ana.md': NOTE('Green, Violet, Red', [
      '- Day 380: Drank Green.',
      '- Day 402: Green at soft cap.',
      '- Day 410: Drank Violet.',
      '- Day 455: Green + Violet capillaries weaving.',
      '- Day 520: Violet at soft cap.',
      '- Day 540: Built the Green + Violet dual system.',
    ]),
    'Bo.md': NOTE('Red, Violet', ['- Day 1: Drank Red.', '- Day 2: Did a dance.']),
    'Cy.md': NOTE('Red, Green', []),
  }, { colorWords: COLORS });
});
after(() => wiki.stop());

test('the Scale section is read by tier, from the words before the colon', () => {
  assert.deepEqual(wiki.vault.magic.scale, { solo: 'a whole pier', pair: 'as far as the bell carries', triple: 'every boat in the bay' });
  assert.deepEqual(readScale(readLines('# Magic\n\nNo scale here.\n')), { solo: null, pair: null, triple: null });
});

test('a day shows where each person stood then, not where they end up', () => {
  const view = dayView(wiki.vault, 405);
  const ana = view.people.find((p) => p.id === 'Ana');
  assert.deepEqual(ana.state.drunk, ['Green']);
  assert.equal(ana.tier, 'solo', 'Green is at soft cap by Day 402');
  const bo = view.people.find((p) => p.id === 'Bo');
  assert.deepEqual(bo.state.drunk, ['Red']);
  assert.equal(bo.tier, null);
  const cy = view.people.find((p) => p.id === 'Cy');
  assert.equal(cy.state.step, 0);
  assert.equal(cy.stepName, 'Not a drinker yet');
  assert.equal(dayView(wiki.vault, 600).people.find((p) => p.id === 'Ana').tier, 'pair', 'the dual system is built by Day 540');
  assert.equal(dayView(wiki.vault, 0).people.find((p) => p.id === 'Ana').state.step, 0);
});

test('steps keep note order, count each dual once and use the last event of each day', async t => {
  const events = [
    '- Day 20: Drank Green.',
    '- Day 5: Built the Green + Violet dual system.',
    '- Day 10: Drank Violet.',
    '- Day 20: Built the Violet + Green dual system.',
    '- Day 30: Drank Red.',
    '- Day 30: Red at soft cap.',
    '- Day 30: Built the Violet + Red dual system.',
    '- Day 31: Red around 91%.',
  ];
  const note = () => NOTE('Violet, Green, Red', events);
  const { vault, root, cleanup } = await tempVault({ 'Magic.md': MAGIC, 'Ana.md': note() }, { colorWords: COLORS });
  t.after(cleanup);
  const rows = vault.magic.people.find(p => p.id === 'Ana').milestones;
  assert.deepEqual(rows.map(m => m.step), [4, 0, 1, 4, 4, 6, 7, 7]);
  for (const [i, m] of rows.entries()) {
    const prefix = rows.filter((other, j) => other.day < m.day || (other.day === m.day && j <= i));
    assert.equal(m.step, stateOn(prefix, Infinity, NAMES).step);
  }
  const chart = () => dayView(vault, 10).people.find(p => p.id === 'Ana').steps;
  const expected = [{ day: 5, step: 0 }, { day: 10, step: 1 }, { day: 20, step: 4 }, { day: 30, step: 7 }];
  assert.deepEqual(chart(), expected);
  events.push('- Day 30: Built the Red + Green dual system.');
  await writeFile(path.join(root, 'Ana.md'), note());
  await vault.refresh();
  assert.deepEqual(chart(), [...expected.slice(0, -1), { day: 30, step: 8 }]);
});

test('the chart gets each day a step changed, and nothing else', () => {
  const ana = dayView(wiki.vault, 0).people.find((p) => p.id === 'Ana');
  assert.equal(ana.steps[0].day, 380);
  assert.ok(ana.steps[0].step >= 1);
  for (let i = 1; i < ana.steps.length; i++) {
    assert.ok(ana.steps[i].day > ana.steps[i - 1].day);
    assert.notEqual(ana.steps[i].step, ana.steps[i - 1].step);
  }
  assert.equal(ana.steps.at(-1).step, wiki.vault.magic.people.find((p) => p.id === 'Ana').now.step);
  assert.deepEqual(dayView(wiki.vault, 0).people.find((p) => p.id === 'Cy').steps, []);
});

test('/api/day answers for a day, and for no day picks the latest milestone', async () => {
  const some = await (await fetch(`${wiki.base}/api/day?day=405`)).json();
  assert.equal(some.day, 405);
  assert.deepEqual(some.days, [1, 380, 402, 410, 455, 520, 540], 'Bo’s Day 2 line isn’t a milestone');
  assert.equal(some.stepNames.length, 10);
  const latest = await (await fetch(`${wiki.base}/api/day`)).json();
  assert.equal(latest.day, 540);
  for (const bad of ['-3', '1.5', 'soon']) {
    const res = await fetch(`${wiki.base}/api/day?day=${bad}`);
    assert.equal(res.status, 400, bad);
  }
});

test('without the magic system there is no day page to fill', async () => {
  const bare = await tempWiki({ 'Note.md': '# Hi\n' });
  try {
    assert.equal((await fetch(`${bare.base}/api/day?day=3`)).status, 404);
  } finally {
    await bare.stop();
  }
});
