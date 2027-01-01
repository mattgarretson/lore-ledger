import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { button, expect, heading, link, mira, openLive, put, startEditing, test, rail, message, startNew, field } from './fixtures.js';

/** Pick a kind. The round button itself is out of sight under its name, which is what gets pressed.
 * @param {import('./fixtures.js').Page} page @param {string} kind */
const choose = (page, kind) => page.getByRole('radio', { name: kind, exact: true }).check({ force: true });
/** @param {import('./fixtures.js').Page} page */
const form = page => page.locator('form.new-note');
/** @param {{root:string}} wiki @param {string} rel */
const bytes = (wiki, rel) => readFile(path.join(wiki.root, rel), 'utf8');

test('an idea for a color goes from its page into the vault and back', async ({ page, wiki }) => {
  await page.goto('/colors/green');
  await link(page, 'New ability').click();
  await expect(heading(page, 'New ability')).toBeVisible();
  await expect(page.getByLabel('Name')).toBeFocused();
  await expect(button(page, 'Green')).toHaveAttribute('aria-pressed', 'true');
  // A name is all it needs.
  await page.keyboard.type('Moss Road');
  await put(page, 'new-note', () => page.keyboard.press('Enter'));

  await expect(page).toHaveURL(/\/colors\/green#color-abilities$/);
  await expect(link(page.locator('#color-abilities'), 'Moss Road')).toBeInViewport();
  expect(await bytes(wiki, 'Abilities/Moss Road.md')).toBe('---\nType: Ability\nColors: [Green]\nNeeds: solo\n---\n# Moss Road\n');

  await put(page, 'undo', () => button(message(page), 'Undo').click());
  await expect(link(page.locator('#color-abilities'), 'Moss Road')).toHaveCount(0);
  await expect(bytes(wiki, 'Abilities/Moss Road.md')).rejects.toThrow('ENOENT');
  await put(page, 'undo', () => button(message(page), 'Redo').click());
  await expect(link(page.locator('#color-abilities'), 'Moss Road')).toBeVisible();
});

test.describe('a color nothing uses yet', () => {
  test.use({ files: {
    'Magic.md': '## Solo Bounds\n### Red\n**At its max**\n- Heat.\n### Blue\n**At its max**\n- Thought.\n## Pairs\n- **Red + Blue:** hum → Canticle, night music.\n',
  }, colorWords: { Red: '#d64533', Blue: '#2f7fd1' } });
  test('still has somewhere to put its first ability', async ({ page, wiki }) => {
    await page.goto('/colors/red');
    const section = page.locator('#color-abilities');
    await expect(section).toContainText('Nothing uses Red yet.');
    await link(section, 'New ability').click();
    await page.getByLabel('Name').fill('Wick');
    await expect(form(page)).toContainText('Makes Abilities/Wick.md in a new folder');
    await put(page, 'new-note', () => button(page, 'Create ability').click());
    await expect(link(section, 'Wick')).toBeVisible();
    expect(await bytes(wiki, 'Abilities/Wick.md')).toContain('Colors: [Red]');
  });
});

test.describe('abilities with themes', () => {
  /** Not the light and dark button. @param {import('./fixtures.js').Page} page */
  const themeBox = page => page.getByRole('combobox', { name: 'Themes' });
  /** Each theme heading on a color's page with what's under it. @param {import('./fixtures.js').Page} page */
  const groups = page => page.locator('#color-abilities .part').evaluateAll(all => all.map(g =>
    [g.querySelector('header')?.textContent, ...[...g.querySelectorAll('.gu-item__title')].map(a => a.textContent)].join(' | ')));
  /** @param {string} props */
  const red = props => `---\nType: Ability\nColors: [Red]\n${props}---\nHot.\n`;
  test.use({ files: {
    'Magic.md': '## Solo Bounds\n### Red\n**At its max**\n- Heat.\n### Blue\n**At its max**\n- Thought.\n## Pairs\n- **Red + Blue:** hum → Canticle, night music.\n',
    'Abilities/Candle.md': red('Theme: Fire\n'),
    'Abilities/Alarm.md': '---\nType: Ability\nColors: [Blue]\nTheme: Sound\n---\nWakes you.\n',
    'Abilities/Thunder.md': red('Theme: [Mistral, Sound]\n'),
    'Abilities/Odd job.md': red(''),
    'Abilities/Hush.md': '---\nType: Ability\nColors: [Blue]\nTheme: Quiet\n---\nShh.\n',
  }, colorWords: { Red: '#d64533', Blue: '#2f7fd1' } });

  test('are grouped on their color’s page, and a new one joins its group', async ({ page, wiki }) => {
    await page.goto('/colors/red');
    const section = page.locator('#color-abilities');
    await expect.poll(() => groups(page)).toEqual(['Fire1 | Candle', 'Mistral1 | Thunder', 'Sound1 | Thunder', 'No theme yet1 | Odd job']);

    await link(section, 'New ability').click();
    await page.getByLabel('Name').fill('Warm hands');
    // Red's own themes come first. Three of the four have one, so it isn't also asked for as a detail.
    expect(await page.locator('#themes option').evaluateAll(all => all.map(o => o.getAttribute('value')))).toEqual(['Fire', 'Mistral', 'Sound', 'Quiet']);
    await expect(themeBox(page)).toHaveCount(1);
    await themeBox(page).fill(' fire ');
    await put(page, 'new-note', () => page.keyboard.press('Enter'));
    await expect(link(section, 'Warm hands')).toBeVisible();
    expect(await bytes(wiki, 'Abilities/Warm hands.md')).toContain('Colors: [Red]\nNeeds: solo\nTheme: Fire\n---\n');
    await expect.poll(async () => (await groups(page))[0]).toBe('Fire2 | Candle | Warm hands');
  });

  test('can have two, picked from the ones its color has', async ({ page, wiki }) => {
    await page.goto('/colors/red');
    await link(page, 'New ability').click();
    await page.getByLabel('Name').fill('Foghorn');
    const picks = page.getByRole('group', { name: 'Themes you already have' });
    // Quiet is only used by Blue, so it's suggested while typing instead.
    await expect(picks.getByRole('button')).toHaveText(['Fire', 'Mistral', 'Sound']);
    for (const name of ['Fire', 'Mistral', 'Sound']) await button(picks, name).click();
    await expect(themeBox(page)).toHaveValue('Fire, Mistral, Sound');
    await button(picks, 'Fire').click();
    await expect(button(picks, 'Fire')).toHaveAttribute('aria-pressed', 'false');
    await expect(themeBox(page)).toHaveValue('Mistral, Sound');

    // Typing does the same, and after a comma it suggests what's left.
    await themeBox(page).fill('mist, sound,');
    await expect(button(picks, 'Sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(picks, 'Mistral')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#themes option[value="mist, sound, Quiet"]')).toHaveCount(1);
    await expect(page.locator('#themes option[value$="Sound"]')).toHaveCount(0);
    await themeBox(page).fill('Mist, sound');
    await put(page, 'new-note', () => page.keyboard.press('Enter'));
    await expect.poll(() => groups(page)).toEqual(['Fire1 | Candle', 'Mist1 | Foghorn', 'Mistral1 | Thunder', 'Sound2 | Foghorn | Thunder', 'No theme yet1 | Odd job']);
    expect(await bytes(wiki, 'Abilities/Foghorn.md')).toContain('Theme: [Mist, Sound]\n');
  });

  test('can have more than one, and a kind picked instead leaves it out', async ({ page, wiki }) => {
    await page.goto('/new?type=Ability&colors=Red&name=Crackle');
    await themeBox(page).fill('Embers, sound,');
    await put(page, 'new-note', () => button(page, 'Create ability').click());
    await expect(heading(page, 'Crackle')).toBeVisible();
    expect(await bytes(wiki, 'Abilities/Crackle.md')).toContain('Theme: [Embers, Sound]\n');

    await page.goto('/new?type=Ability&name=Bram');
    await themeBox(page).fill('Fire');
    await choose(page, 'Character');
    await expect(themeBox(page)).toHaveCount(0);
    await put(page, 'new-note', () => button(page, 'Create character').click());
    await expect(heading(page, 'Bram')).toBeVisible();
    expect(await bytes(wiki, 'Characters/Bram.md')).not.toContain('Theme');
  });
});

test('two colors ask how they work together', async ({ page, wiki }) => {
  await page.goto('/combo/green+blue');
  await link(page, 'New ability').click();
  await page.getByLabel('Name').fill('Tide Root');
  await expect(page.getByLabel('Fused')).toBeChecked();
  await page.getByLabel('Blue leads, with some Green').check();
  await page.getByLabel('What does it do?').fill('Hears [[Tide song]] through the roots.');
  await put(page, 'new-note', () => button(page, 'Create ability').click());
  await expect(page).toHaveURL(/\/combo\//);
  await expect(link(page, 'Tide Root')).toBeVisible();
  expect(await bytes(wiki, 'Abilities/Tide Root.md'))
    .toBe('---\nType: Ability\nColors: [Green, Blue]\nNeeds: seasoning\nLed by: Blue\n---\n# Tide Root\n\nHears [[Tide song]] through the roots.\n');
});

test('an ability made for someone comes back to their page ready to add', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  await button(panel, 'Add an ability').click();
  await link(panel, 'Make a new one').click();
  await expect(page.getByText('For Mira Fen.')).toBeVisible();
  await expect(page.getByText('What are you adding?')).toHaveCount(0);
  await page.getByLabel('Name').fill('Bell Warmth');
  await button(page, 'Red').click();
  await put(page, 'new-note', () => button(page, 'Create ability').click());

  await expect(field(panel, 'Ability')).toHaveValue('Abilities/Bell Warmth');
  await expect(field(panel, 'Day')).toBeFocused();
  await put(page, 'ability', () => button(panel, 'Add ability').click());
  await expect(link(panel, 'Bell Warmth')).toBeVisible();
  expect(await wiki.read(mira)).toContain('- [[Bell Warmth]]\n');
  // It was offered once. The next visit is an ordinary one.
  await page.reload();
  await expect(link(panel, 'Bell Warmth')).toBeVisible();
  await expect(panel.locator('form')).toHaveCount(0);
});

test('a character gets the details the others have, in their own drinking order', async ({ page, wiki }) => {
  await page.goto('/cast');
  await link(page, 'New character').click();
  await field(page, 'Name').fill('Tam Oriel');
  await button(page, 'Blue').click();
  await button(page, 'Red').click();
  await expect(button(page, '1. Blue')).toBeVisible();
  await expect(button(page, '2. Red')).toBeVisible();
  await page.getByLabel('Trade').fill('Rope: splicing');
  await page.getByLabel('Age at beginning').fill('31');
  await put(page, 'new-note', () => button(page, 'Create character').click());
  await expect(heading(page, 'Tam Oriel')).toBeVisible();
  await expect(button(page, 'Edit character')).toBeVisible();
  expect(await bytes(wiki, 'Characters/Watch/Tam Oriel.md'))
    .toBe('---\nType: Character\nColors: [Blue, Red]\nTrade: "Rope: splicing"\nAge at beginning: 31\n---\n# Tam Oriel\n');
});

test('a note that was only linked to can be written from its page', async ({ page, wiki }) => {
  await page.goto('/wanted');
  await link(page, 'The Seventh Buoy').click();
  await link(page, 'Write it now').click();
  await expect(field(page, 'Name')).toHaveValue('The Seventh Buoy');
  await choose(page, 'Location');
  await expect(page.getByLabel('Folder')).toHaveCount(0);
  await button(page, 'Change folder').click();
  await expect(page.getByLabel('Folder')).toBeFocused();
  await page.getByLabel('Folder').selectOption('Coast/West');
  await put(page, 'new-note', () => button(page, 'Create location').click());
  await expect(heading(page, 'The Seventh Buoy')).toBeVisible();
  await expect(page.getByText('Linked from')).toBeVisible();
  expect(await bytes(wiki, 'Coast/West/The Seventh Buoy.md')).toBe('---\nType: Location\n---\n# The Seventh Buoy\n');
});

test('any other kind, in a folder of its own', async ({ page, wiki }) => {
  await page.goto('/');
  await startNew(page);
  await expect(button(page, 'Create note')).toBeDisabled();
  await choose(page, 'Something else');
  await page.getByLabel('What kind is it?').fill('Vehicle');
  await field(page, 'Name').fill('Night Tram');
  await expect(form(page)).toContainText('Makes Vehicles/Night Tram.md in a new folder');
  await button(page, 'Change folder').click();
  await page.getByLabel('Folder').selectOption('New folder…');
  await page.getByLabel('Its name').fill('Things/Trams');
  await put(page, 'new-note', () => button(page, 'Create vehicle').click());
  await expect(heading(page, 'Night Tram')).toBeVisible();
  expect(await bytes(wiki, 'Things/Trams/Night Tram.md')).toBe('---\nType: Vehicle\n---\n# Night Tram\n');
});

test('a taken name is caught while typing, and one that syncs in later keeps what was typed', async ({ page, wiki }) => {
  await openLive(page, '/new?type=Ability&colors=Red');
  await page.getByLabel('Name').fill('wicklight');
  await expect(form(page)).toContainText('There’s already a note called Wicklight.');
  await expect(button(page, 'Create ability')).toBeDisabled();

  await page.getByLabel('Name').fill('Ember Step');
  await page.getByLabel('What does it do?').fill('Walk on coals.');
  const file = path.join(wiki.root, 'Log/Ember Step.md');
  await writeFile(file, 'From my phone.\n');
  const history = await wiki.history();
  await put(page, 'new-note', () => button(page, 'Create ability').click(), 400);
  await expect(page.getByRole('alert').filter({ hasText: 'already a note called Ember Step, in Log' })).toBeVisible();
  await expect(page.getByLabel('What does it do?')).toHaveValue('Walk on coals.');
  expect(await readFile(file, 'utf8')).toBe('From my phone.\n');
  expect(await wiki.history()).toEqual(history);
});

test('leaving asks only once something has been typed', async ({ page }) => {
  await page.goto('/new');
  await choose(page, 'Character');
  await rail(page).locator('.gu-app__brand').click();
  await expect(page).toHaveURL(/\/$/);

  await startNew(page);
  await field(page, 'Name').fill('Half');
  page.once('dialog', dialog => dialog.dismiss());
  await rail(page).locator('.gu-app__brand').click();
  await expect(field(page, 'Name')).toHaveValue('Half');
});

test('a lost reply keeps the form and never makes the note twice', async ({ page, wiki }) => {
  await page.goto('/new?type=Ability&colors=Red');
  await page.getByLabel('Name').fill('Ember Step');
  let sent = 0;
  await page.route('**/api/new-note', async route => {
    sent++;
    await route.fetch();
    await route.abort();
  });
  await button(page, 'Create ability').click();
  await expect(page.getByRole('alert').filter({ hasText: 'couldn’t confirm' })).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Ember Step');
  expect(sent).toBe(1);
  expect(await bytes(wiki, 'Abilities/Ember Step.md')).toContain('# Ember Step');
  expect(await wiki.history()).toHaveLength(1);
});

test.describe('on another device', () => {
  test.use({ reader: true });
  test('there’s no way to make one', async ({ page }) => {
    await page.goto('/colors/red');
    await expect(page.locator('#color-abilities')).toContainText('Wicklight');
    await expect(button(page, 'New')).toHaveCount(0);
    await expect(page.locator('a[href^="/new"]')).toHaveCount(0);
    await page.goto('/new');
    await expect(page.getByText('New notes can only be made on the computer running the wiki.')).toBeVisible();
  });
});
