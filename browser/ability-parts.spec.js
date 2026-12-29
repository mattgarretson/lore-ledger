import { test, expect, button, put, startEditing } from './fixtures.js';

const orrin = 'Characters/Watch/Orrin Pike';

test('a new ability made for someone starts with their color, and writes its effects, growth and limitations', async ({ page, wiki }) => {
  await page.goto('/new?type=Ability&for=' + encodeURIComponent(orrin));
  const form = page.locator('form.new-note');
  await form.locator('[data-name]').fill('Lampfall');
  // Orrin plans Violet and Orange, so the other colors are marked as outside the plan.
  await expect(form.locator('.color-toggle.outside-plan')).toHaveCount(4);
  await button(form, 'Violet').click();
  await form.getByLabel('Sight: what it’s like').fill('A violet haze first');
  await form.getByLabel('At first: what it can do').fill('One lamp');
  await button(form, '+ Another stage').click();
  await form.getByLabel('Stage 4 level').fill('40');
  await form.getByLabel('Around 40%: what it can do').fill('A whole room');
  await form.getByLabel('Limitations').fill('Only indoors');
  await put(page, 'new-note', () => button(form, 'Create ability').click());
  await expect(page).toHaveURL(/Orrin%20Pike/);
  const text = await wiki.read('Abilities/Lampfall');
  expect(text).toContain('## Effects\n\n- Sight: A violet haze first\n');
  expect(text).toContain('## Growth\n\n- At first: One lamp\n- Around 40%: A whole room\n');
  expect(text).toContain('## Limitations\n\n- Only indoors\n');
});

test('a progress note goes under the ability, after the earlier ones', async ({ page, wiki }) => {
  await page.goto('/n/' + orrin);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  const growth = panel.locator('.ability-growth');
  await expect(growth.locator('div').filter({ hasText: 'Skill' }).locator('dd')).toHaveText('~50%, as of Day 40');
  await expect(growth).toContainText('Can do now');
  await expect(growth).toContainText('Across the harbor mouth.');
  // What the ability does, from its own note, without opening it.
  await expect(panel.locator('.ability-summary')).toHaveText('Step across the wake without getting wet.');
  const before = await wiki.read(orrin);
  await button(panel, 'Add progress').click();
  await panel.getByLabel('Day', { exact: true }).fill('70');
  // There's no saving a milestone without their skill.
  await expect(button(panel, 'Add progress').last()).toBeDisabled();
  await panel.locator('.percent-input').fill('55');
  await panel.getByLabel('What changed').fill('Barely a splash now.');
  await put(page, 'ability-progress', () => button(panel, 'Add progress').click());
  await expect(panel.locator('.ability-progress li').filter({ hasText: 'Barely a splash now.' })).toContainText('Day 70');
  expect(await wiki.read(orrin)).toBe(before.replace('  - Day 40: Around 50%. The slap is down to a whisper.', '  - Day 40: Around 50%. The slap is down to a whisper.\n  - Day 70: Around 55%. Barely a splash now.'));
  expect(await wiki.history()).toHaveLength(1);
});

test('a growth stage added from the ability’s page lands in order in its section', async ({ page, wiki }) => {
  await page.goto('/n/Abilities/Skipwake');
  const parts = page.locator('[data-ability-parts]');
  // Effects and Limitations are already there, with their own add buttons.
  await expect(button(parts, '+ Add an effect')).toHaveCount(0);
  await button(parts, '+ Add a growth stage').click();
  await parts.getByLabel('Stage', { exact: true }).selectOption('around');
  await parts.getByRole('spinbutton').fill('20');
  await parts.getByLabel('What can it do by then?').fill('Across a dock.');
  await put(page, 'ability-part', () => button(parts, 'Add it').click());
  await expect(page.locator('.prose')).toContainText('Around 20%: Across a dock.');
  expect(await wiki.read('Abilities/Skipwake')).toContain('- At first: A boat length, with a long shimmer first.\n- Around 20%: Across a dock.\n- Around 50%:');
});

test('a progress note from before they could use the ability is refused, and the file is left alone', async ({ page, wiki }) => {
  await page.goto('/n/' + orrin);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  const before = await wiki.read(orrin);
  await button(panel, 'Add progress').click();
  await panel.getByLabel('Day', { exact: true }).fill('1');
  await panel.locator('.percent-input').fill('21');
  await panel.getByLabel('What changed').fill('Too early.');
  await put(page, 'ability-progress', () => button(panel, 'Add progress').click(), 409);
  await expect(panel.getByRole('alert')).toContainText('Violet hasn’t been drunk yet');
  await expect(panel.getByLabel('What changed')).toHaveValue('Too early.');
  expect(await wiki.read(orrin)).toBe(before);
  expect(await wiki.history()).toHaveLength(0);
});

test('a progress note can be changed and deleted from the character’s page', async ({ page, wiki }) => {
  await page.goto('/n/' + orrin);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  const before = await wiki.read(orrin);
  const row = () => panel.locator('.ability-progress li').filter({ hasText: 'whisper' });
  await button(row(), 'Edit').click();
  await expect(panel.getByLabel('What changed')).toHaveValue('The slap is down to a whisper.');
  await expect(panel.getByRole('spinbutton').last()).toHaveValue('50');
  await panel.getByLabel('What changed').fill('The slap is a whisper now.');
  await put(page, 'ability-progress', () => button(panel, 'Save change').click());
  await expect(row()).toContainText('The slap is a whisper now.');
  expect(await wiki.read(orrin)).toBe(before.replace('The slap is down to a whisper.', 'The slap is a whisper now.'));
  await put(page, 'ability-progress', () => button(row(), 'Delete').click());
  await expect(row()).toHaveCount(0);
  expect(await wiki.read(orrin)).toBe(before.replace('  - Day 40: Around 50%. The slap is down to a whisper.\n', ''));
  expect(await wiki.history()).toHaveLength(2);
});

test('the ability form says how they learned it, and the page shows it', async ({ page, wiki }) => {
  await page.goto('/n/' + orrin);
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  await button(panel, 'Edit').first().click();
  await panel.getByLabel('How they learned it', { exact: true }).selectOption('taught');
  await panel.getByLabel('Taught by').selectOption({ label: 'Ada Rill' });
  await panel.getByLabel('First tried on').fill('6');
  await panel.getByLabel('How it went').fill('Fell in the harbor twice.');
  await put(page, 'ability', () => button(panel, 'Save change').click());
  await expect(panel.locator('.ability-how')).toContainText('Learned: Taught by Ada Rill. First tried Day 6. Fell in the harbor twice.');
  expect(await wiki.read(orrin)).toContain('- [[Skipwake]]. Always lands facing west.\n  - Learned: Taught by [[Ada Rill]]. First tried Day 6. Fell in the harbor twice.\n  - Day 40:');
});

test('adding an ability offers only what their colors allow, and says when they got those colors', async ({ page }) => {
  await page.goto('/n/Characters/Watch/Jory%20Fennel');
  await startEditing(page);
  const panel = page.locator('[data-abilities]');
  await button(panel, '+ Add an ability').click();
  const pick = panel.getByLabel('Ability', { exact: true });
  // Nothing is picked for them.
  await expect(pick).toHaveValue('');
  expect(await pick.locator('optgroup').evaluateAll((groups) => groups.map((g) => g.getAttribute('label')))).toEqual(['Can use now', 'Eligible in future']);
  // Wicklight and Harbor Chorus are already theirs, so they aren't offered twice.
  expect(await pick.locator('optgroup[label="Can use now"] option').count()).toBe(3);
  await expect(pick.locator('option', { hasText: 'Wicklight' })).toHaveCount(0);
  const orange = pick.locator('optgroup[label="Eligible in future"] option');
  await expect(orange).toHaveCount(1);
  await expect(orange).toBeDisabled();
  await expect(orange).toContainText('Glass Thread');
  await expect(orange).toContainText('Orange hasn’t been drunk yet');
  // Another color's abilities aren't offered at all.
  await expect(pick.locator('option', { hasText: 'Rootcall' })).toHaveCount(0);
  // A fused ability they have names its pair's colors.
  await expect(panel.getByRole('listitem').filter({ hasText: 'Always in a minor key' }).locator('.ability-needs')).toHaveText('Fused, Canticle (Red/Blue)');
  await pick.selectOption('Abilities/Humming Coal');
  await expect(panel.locator('.ability-when')).toHaveText('Drank Red on Day 5 · Blue on Day 38 · could use it from Day 38.');
  await panel.getByLabel('Day', { exact: true }).fill('30');
  await expect(panel.getByRole('status').filter({ hasText: 'first day' })).toHaveText('Day 30 is before Day 38, the first day they could use it.');
  await expect(panel.locator('.adv-preview')).toHaveCount(0);
});
