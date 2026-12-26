// The vault's wiki/ folder: Settings (the colors), Calendar (real dates), and staying out of
// mentions, Notes to write and Open items.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCalendar, readSettings } from '../lib/wikidata.js';
import { indexView } from '../lib/views.js';
import { tempVault } from './helpers.js';

const CONFIG = { colorWords: { Red: '#111111', Blue: '#222222' } };

test('wiki/Settings names the colors, in place of config.json', async () => {
  const { vault, cleanup } = await tempVault({
    'wiki/Settings.md': '---\nColors:\n  - "Red #d64533"\n  - "Blue #2F7FD1"\n  - Violet 8a55c9\n---\n\nThe wiki’s own settings.\n',
    'Note.md': '# Note\n\nSomething violet happened.\n',
  }, CONFIG);
  try {
    assert.deepEqual(vault.config.colorWords, { Red: '#d64533', Blue: '#2f7fd1', Violet: '#8a55c9' });
    assert.deepEqual(vault.baseConfig.colorWords, CONFIG.colorWords, 'config.json’s colors are kept as the fallback');
    assert.deepEqual(indexView(vault).colorWords, vault.config.colorWords);
    assert.deepEqual(vault.magic.names, ['Red', 'Blue', 'Violet']);
  } finally {
    await cleanup();
  }
});

test('without colors in wiki/Settings, or with only bad ones, config.json’s colors are used', async () => {
  assert.equal(readSettings({}).colorWords, null);
  const bad = readSettings({ Colors: ['Red', 'Blue #zzz'] });
  assert.equal(bad.colorWords, null);
  assert.match(bad.problems.join(' '), /Red under Colors has no hex color\. If you wrote one, put the whole item in quotes/);
  assert.match(bad.problems.join(' '), /config\.json are used/);
  assert.match(readSettings({ colors: ['Red #fff', 'red #000'] }).problems.join(), /red is listed twice/);
  assert.deepEqual(readSettings({ Colors: { Red: '#D64533', Blue: '2f7fd1' } }).colorWords, { Red: '#d64533', Blue: '#2f7fd1' });
  // Without a #, only six digits are a color: a short word made of a to f stays part of the name.
  assert.deepEqual(readSettings({ Colors: ['Blue bed', 'Red #bad', 'Green 3f9d5a'] }).colorWords, { Red: '#bad', Green: '#3f9d5a' });
  assert.match(readSettings({ Colors: ['Blue bed'] }).problems.join(), /Blue bed under Colors has no hex color/);
  assert.equal(readSettings({ Colors: { Red: 'bad' } }).colorWords, null);
  const { vault, cleanup } = await tempVault({ 'wiki/Settings.md': '---\nColors:\n  - Teal #008080\n---\n' }, CONFIG);
  try {
    assert.deepEqual(vault.config.colorWords, CONFIG.colorWords);
    assert.match(vault.notes.get('wiki/Settings').warnings.join(), /Teal under Colors has no hex color/, 'the unquoted # was read as a comment');
  } finally {
    await cleanup();
  }
});

test('wiki/Calendar gives Day 0 a real date, and periods a day each', () => {
  const { calendar, problems } = readCalendar({ 'Day 0': '2032-03-17' }, '# Calendar\n\n## Periods\n\n- Day 90: Act 1 starts.\n- Day 0: The drowning\n- Act 2 someday\n\n## Notes\n\n- Day 9: not a period\n');
  assert.deepEqual(calendar, { dayZero: '2032-03-17', periods: [{ day: 0, name: 'The drowning' }, { day: 90, name: 'Act 1 starts' }] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /“Act 2 someday” should start with the day/);
  assert.match(readCalendar({ 'Day 0': '2032-02-30' }, '').problems.join(), /should be a date written like 2032-03-17/);
  for (const rolled of ['2032-13-01', '2032-00-10']) {
    const read = readCalendar({ 'Day 0': rolled }, '');
    assert.equal(read.calendar.dayZero, null, `${rolled} isn’t a date`);
    assert.match(read.problems.join(), /should be a date written like 2032-03-17/);
  }
  assert.match(readCalendar({}, '').problems.join(), /Add a "Day 0" property/);
});

test('the calendar reaches the pages, and its problems show on the note', async () => {
  const { vault, cleanup } = await tempVault({ 'wiki/Calendar.md': '---\nDay 0: 2032-03-17\n---\n\n## Periods\n\n- Day 90: Act 1\n' }, CONFIG);
  try {
    assert.deepEqual(indexView(vault).calendar, { dayZero: '2032-03-17', periods: [{ day: 90, name: 'Act 1' }] });
    assert.deepEqual(vault.notes.get('wiki/Calendar').warnings, []);
  } finally {
    await cleanup();
  }
  const { vault: none, cleanup: done } = await tempVault({ 'Note.md': '# Note\n' }, CONFIG);
  try {
    assert.deepEqual(indexView(none).calendar, { dayZero: null, periods: [] });
  } finally {
    await done();
  }
});

test('notes in wiki/ stay out of mentions, Notes to write and Open items', async () => {
  const { vault, cleanup } = await tempVault({
    'wiki/Calendar.md': '---\nDay 0: 2032-03-17\n---\n\n# Calendar\n\nMira Fen starts here. See [[Nowhere Yet]].\n\n- [ ] set the dates\n',
    'Mira Fen.md': '# Mira Fen\n\nShe mentions the Calendar once.\n',
    'Other.md': '# Other\n\nMira Fen was here.\n\n- [ ] a real task\n',
  }, CONFIG);
  try {
    assert.equal(vault.wanted.has('Nowhere Yet'), false);
    assert.deepEqual(vault.tasks.map((t) => t.id), ['Other']);
    assert.deepEqual([...(vault.mentionedIn.get('Mira Fen')?.keys() ?? [])], ['Other']);
    assert.equal(vault.mentionedIn.has('wiki/Calendar'), false, 'a settings note’s name isn’t a mention');
  } finally {
    await cleanup();
  }
});
