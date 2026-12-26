import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { tempVault } from './helpers.js';
import { world, settings } from '../dev/world.js';
import { noteView, browse, dayView } from '../lib/views.js';
import { renderBase } from '../lib/bases.js';
import { editMilestone } from '../lib/edits.js';

const mira = 'Characters/Watch/Mira Fen';
const file = mira + '.md';

async function model(t, files = world()) {
  const result = await tempVault(files, settings);
  t.after(result.cleanup);
  return result;
}

test('days that cannot be represented exactly stay visible as problems', async t => {
  const files = world();
  const day = '9007199254740993';
  files[file] = files[file].replace('Day 60:', 'Day ' + day + ':').replace('Day 30:', 'Day ' + day + ':');
  const { vault } = await model(t, files);
  const person = vault.magic.people.find(p => p.id === mira);
  assert.ok(person.problems.some(problem => problem.includes(day) && problem.includes('Drank Blue')));
  assert.ok(person.problems.some(problem => problem.includes(day) && problem.includes('Wicklight')));
  const projected = dayView(vault, 12).people.find(p => p.id === mira);
  assert.ok(projected.steps.every(s => Number.isSafeInteger(s.day)));
});

test('an unfinished Base is isolated on startup, during an edit and after repair', async t => {
  const { vault, root } = await model(t, { 'Note.md': 'Hello', 'List.base': 'views:\n  -\n' });
  const table = () => vault.notes.get('List.base');
  assert.ok(vault.notes.has('Note'));
  assert.ok(table().warnings.length);
  await fs.writeFile(path.join(root, 'Note.md'), 'Changed while editing Base');
  await fs.writeFile(path.join(root, 'List.base'), 'views: [{sort: [null]}]');
  await vault.refresh();
  assert.match(vault.notes.get('Note').html, /Changed/);
  assert.ok(table().warnings.length);
  await fs.writeFile(path.join(root, 'List.base'), 'views: [{type: table}]');
  await vault.refresh();
  assert.deepEqual(table().warnings, []);
  assert.match(table().html, /Note/);
});

test('a failed rebuild publishes nothing and retries the same change on the next scan', async t => {
  const { vault, root } = await model(t);
  const before = vault.version;
  const body = vault.bodies.get(mira);
  const changes = [];
  vault.onChange(c => changes.push(c));
  await fs.writeFile(path.join(root, file), world()[file].replace('Drank Blue.', 'Drank Blue. Across the bay.'));
  vault.onStage = stage => { if (stage === 'graph') throw Error('interrupted'); };
  await assert.rejects(vault.refresh(), /interrupted/);
  assert.equal(vault.bodies.get(mira), body);
  assert.doesNotMatch(vault.notes.get(mira).html, /Across the bay/);
  assert.equal(vault.version, before);
  assert.deepEqual(changes, []);
  vault.onStage = undefined;
  await vault.refresh();
  assert.match(vault.bodies.get(mira), /Across the bay/);
  assert.ok(vault.magic.people.find(p => p.id === mira).milestones.some(m => m.raw.includes('Across the bay')));
  assert.equal(vault.version, before + 1);
  assert.equal(changes.length, 1);
});

function busy(t, method, target) {
  const read = fs[method];
  return t.mock.method(fs, method, async (name, ...args) => {
    if (name === target) throw Object.assign(Error('busy'), { code: 'EBUSY' });
    return read(name, ...args);
  }).mock;
}

test('an unavailable directory retains the subtree until a successful listing confirms deletion', async t => {
  const { vault, root } = await model(t);
  const fault = busy(t, 'readdir', path.join(root, 'Characters'));
  await fs.unlink(path.join(root, file));
  await fs.writeFile(path.join(root, 'Other.md'), 'Still available.');
  assert.deepEqual((await vault.refresh()).removed, []);
  assert.ok(vault.notes.has(mira));
  assert.ok(vault.notes.has('Other'));
  assert.equal(vault.cast.people.length, 11);
  assert.deepEqual(vault.readErrors, [{ path: 'Characters', message: 'EBUSY' }]);
  fault.restore();
  assert.deepEqual((await vault.refresh()).removed, [mira]);
  assert.equal(vault.notes.has(mira), false);
  assert.deepEqual(vault.readErrors, []);
});

test('a file read warning publishes once and clears on retry', async t => {
  const { vault, root } = await model(t);
  const target = path.join(root, file);
  const changes = [];
  vault.onChange(c => changes.push(c));
  await fs.appendFile(target, '\nNew paragraph.');
  const fault = busy(t, 'readFile', target);
  await vault.refresh();
  await vault.refresh();
  assert.deepEqual(vault.readErrors, [{ path: file, message: 'EBUSY' }]);
  assert.doesNotMatch(vault.bodies.get(mira), /New paragraph/);
  assert.equal(changes.length, 1);
  fault.restore();
  await vault.refresh();
  assert.deepEqual(vault.readErrors, []);
  assert.match(vault.bodies.get(mira), /New paragraph/);
  assert.equal(changes.length, 2);
});

test('section and block embeds respect fences, and percent signs are ordinary text', async t => {
  const { vault } = await model(t, {
    'Source.md': '# Source\n\n## Public\nStart.\n\n~~~\n## Literal\n~~~\nFinal.\n## Next\nOutside.\n\n%%\n## Draft\nShown passage.\n\n- Shown block. ^open\n%%',
    'Heading.md': '![[Source#Draft]]',
    'Block.md': '![[Source#^open]]',
    'Visible.md': '![[Source#Public]]',
  });
  assert.match(vault.notes.get('Heading').html, /Shown passage/);
  assert.match(vault.notes.get('Block').html, /Shown block/);
  assert.match(vault.notes.get('Visible').html, /Start[\s\S]*Literal[\s\S]*Final/);
  assert.doesNotMatch(vault.notes.get('Visible').html, /Outside/);
});

test('negated unknown Base filters keep possible matches and respect decisive conditions', async t => {
  const { vault } = await model(t);
  const unknown = 'file.unknownFilter()';
  for (const [filters, keep] of [
    ['!' + unknown, true], [{ not: [unknown] }, true],
    [{ and: [unknown, 'Group == "Absent"'] }, false],
    [{ not: [{ or: [unknown, 'Group == "Watch"'] }] }, false],
  ]) {
    const table = renderBase(JSON.stringify({ filters }), [vault.notes.get(mira)]);
    assert.ok(table.warnings.length);
    assert.equal(table.html.includes('Mira Fen'), keep);
  }
});

test('embed ranges resolve heading suffixes and standalone, tight-list and inline block IDs', async t => {
  const { vault } = await model(t, {
    'T.md': '## Dock\nFirst.\n\n## Dock\nSecond.\n\n## End\n- One. ^first\n- Two. ^second\n\nParagraph.\n\n^clue\n\nAfter. ^last',
    'Section.md': '![[T#Dock-2]]',
    'List.md': '![[T#^second]]',
    'Single.md': '![[T#^clue]]',
    'Inline.md': '![[T#^last]]',
  });
  const html = id => vault.notes.get(id).html;
  assert.match(html('T'), /<li id="block-second"/);
  assert.match(html('Section'), /Second\./);
  assert.doesNotMatch(html('Section'), /First\.|One\./);
  assert.match(html('List'), /Two\./);
  assert.doesNotMatch(html('List'), /One\.|Paragraph\./);
  assert.match(html('Single'), /Paragraph\./);
  assert.doesNotMatch(html('Single'), /Two\.|After\./);
  assert.match(html('Inline'), /After\./);
  assert.doesNotMatch(html('Inline'), /Paragraph\./);
});

test('fenced examples cannot teach aliases or suppress real mentions', async t => {
  const { vault } = await model(t, {
    'T.md': '# Target',
    'Draft.md': '~~~\n[[T|Old Name]]\ntarget\n~~~\n[[T|Real Name]]',
    'Story.md': 'Old Name. Real Name. Target.',
  });
  const html = vault.notes.get('Story').html;
  assert.match(html, /Old Name\./);
  assert.doesNotMatch(html, />Old Name</);
  assert.match(html, />Real Name<\/a>/);
  assert.match(html, />Target<\/a>/);
});

test('property navigation preserves fragments and counts property names case-insensitively', async t => {
  const { vault } = await model(t, {
    'A.md': '---\nGroup: Watch\nPlace: ["[[B#Dock|Home]]", "[[B#^stamp]]", "[[#Here]]"]\n---\n## Here',
    'B.md': '---\ngroup: Watch\n---\n## Dock\nAt sea. ^stamp',
  });
  const [group, places] = noteView(vault, 'A').propsView;
  assert.equal(browse(vault, {key:'Group', value:'Watch'}).length, 2);
  assert.equal(group.items[0].browse, true);
  assert.deepEqual(places.items.map(item => item.link.href), ['/n/B#dock','/n/B#block-stamp','/n/A#here']);
  assert.equal(places.items[0].text, 'Home');
  assert.equal(places.items[2].link.wanted, false);
});

test('unsupported Base operands warn while an absent ordinary property remains comparable', async t => {
  const { vault } = await model(t, { 'Clue.md': 'Clue' });
  const table = filters => renderBase(JSON.stringify({ filters }), [vault.notes.get('Clue')]);
  for (const expression of ['file.size == 42', 'file.someFunction() == "x"', 'file.size.contains("7")', 'Group == this.group']) {
    const result = table(expression);
    assert.ok(result.warnings.length);
    assert.match(result.html, /Clue/);
  }
  const known = table('Group == "Watch"');
  assert.deepEqual(known.warnings, []);
  assert.doesNotMatch(known.html, /Clue/);
});

for (const inner of ['Abilities', 'Advancement']) {
  test('nested ' + inner + ' stays separate during milestone changes and undo', async t => {
    const files = world();
    const [intro, panels] = files[file].split('## Advancement');
    const [climb, skills] = panels.split('## Abilities');
    files[file] = intro + (inner === 'Abilities' ? '## Advancement' + climb + '### Abilities' + skills
      : '## Abilities' + skills + '\n### Advancement' + climb);
    const { vault, root } = await model(t, files);
    const person = () => vault.magic.people.find(p => p.id === mira);
    const original = person().abilities.map(a => a.raw);
    assert.equal(original.length, 2);
    const saved = [];
    for (const action of ['add', 'edit', 'remove']) {
      const target = person().milestones.find(m => m.raw.includes('Blue around 56%.'));
      const result = await editMilestone(vault, mira, { ...target, action, day: action === 'add' ? 100 : 93, words: 'Blue around 56%.' });
      assert.equal(result.status, 'saved');
      saved.push(result.change);
      assert.deepEqual(person().abilities.map(a => a.raw), original);
      assert.deepEqual(vault.notes.get(mira).warnings, []);
    }
    for (const change of saved.reverse()) assert.equal((await vault.undoChange(change)).status, 'saved');
    assert.equal(await fs.readFile(path.join(root, file), 'utf8'), files[file]);
  });
}
