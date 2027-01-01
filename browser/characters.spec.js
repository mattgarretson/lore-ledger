import { test, expect, button, mira, openLive, put, startEditing } from './fixtures.js';

const plan = 'Characters/Watch/Pella Rush';
/** @param {import('@playwright/test').Page} page */
const climb = page => page.locator('[data-advancement]');
/** @param {import('@playwright/test').Page} page */
const skills = page => page.locator('[data-abilities]');
/** @param {import('@playwright/test').Locator} panel @param {string|RegExp} text */
const entry = (panel, text) => panel.getByRole('listitem').filter({ hasText: text });
/** @param {import('@playwright/test').Page} page @param {string} route @param {import('@playwright/test').Locator} target @param {number} [code] */
const change = (page, route, target, code) => put(page, route, () => target.click(), code);
/** @param {import('@playwright/test').Page} page */
const version = page => skills(page).getByLabel('Their own version', { exact: false });
/** @param {import('@playwright/test').Page} page */
const commentary = page => climb(page).getByLabel('Note, if any');
/** What a list in the form offers. With one choice it's plain words, not a list. @param {import('@playwright/test').Locator} field */
const offers = field => field.evaluate(el => el instanceof HTMLSelectElement ? [...el.options].map(o => o.text) : [el.textContent]);
/** Fill in someone's first drink, which is the only thing that can be added. @param {import('@playwright/test').Locator} panel @param {string} color @param {string} day */
const firstDrink = async (panel, color, day) => {
  await panel.getByLabel('Day', { exact: true }).fill(day);
  await expect(panel.getByLabel('What happened')).toHaveText('First drink');
  await expect(panel.getByLabel('Color', { exact: true })).toHaveText(color);
};

test('plan membership and swap persist, but a drunk color cannot be removed', async ({ page, wiki }) => {
  await page.goto('/n/' + plan);
  await startEditing(page);
  const before = await wiki.read(plan);
  await expect(button(page, 'Orange, drunk first')).toHaveAttribute('aria-pressed', 'true');
  await change(page, 'colors', button(page, 'Green'));
  await change(page, 'color-order', button(page, 'Swap Yellow and Green'));
  await change(page, 'colors', button(page, 'Yellow, drunk third'));
  await expect(button(page, 'Swap Orange and Green')).toBeVisible();
  expect(await wiki.read(plan)).toBe(before.replace('Orange, Yellow', 'Orange, Green'));
  await page.goto('/n/' + mira);
  await startEditing(page);
  const untouched = await wiki.read(mira);
  await change(page, 'colors', button(page, 'Red, drunk first'), 409);
  await expect(page.locator('#toast')).toContainText(/ladder/);
  expect(await wiki.read(mira)).toBe(untouched);
  expect(await wiki.history()).toHaveLength(3);
});

test('milestone refusal retains input, then add and delete update the derived standing', async ({ page, wiki }) => {
  await page.goto('/n/' + plan);
  await startEditing(page);
  const panel = climb(page);
  const before = await wiki.read(plan);
  await button(panel, '+ Add a milestone').click();
  await firstDrink(panel, 'Orange', '40');
  await commentary(page).fill('Below the tower.');
  // Their plan changes on another device while the form is open, so what it offers is out of date.
  await wiki.outside(plan, text => text.replace('Orange, Yellow', 'Yellow, Orange'));
  await change(page, 'milestone', button(panel, 'Add milestone'), 409);
  await expect(panel.getByRole('alert')).toContainText(/Colors/);
  await expect(commentary(page)).toHaveValue('Below the tower.');
  expect(await wiki.read(plan)).toBe(before.replace('Orange, Yellow', 'Yellow, Orange'));
  await wiki.outside(plan, () => before);
  await change(page, 'milestone', button(panel, 'Add milestone'));
  await expect(entry(panel, 'Drank Orange.')).toBeVisible();
  expect(await wiki.read(plan)).toContain('- Day 40: Drank Orange. Below the tower.');
  const state = async () => {
    /** @type {import('../lib/types.js').DayView} */
    const view = await (await page.request.get('/api/day?day=40')).json();
    return view.people.find(p => p.id === plan)?.state.step;
  };
  expect(await state()).toBe(1);
  await change(page, 'milestone', button(entry(panel, 'Drank Orange.'), 'Delete'));
  await expect(panel.getByText(/No milestones yet/)).toBeVisible();
  expect(await state()).toBe(0);
  expect(await wiki.read(plan)).not.toContain('Drank Orange');
});

test('same-day edit stays above its sibling and carries commentary, ability alias survives redraw', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const before = await wiki.read(mira);
  await button(entry(skills(page), 'Wicklight'), 'Edit').click();
  await version(page).fill('Only when singing.');
  await button(entry(climb(page), 'Drank Red.'), 'Edit').click();
  await commentary(page).fill('At dawn.');
  await change(page, 'milestone', button(climb(page), 'Save change'));
  await expect(entry(climb(page), 'At dawn.')).toBeVisible();
  await expect(version(page)).toHaveValue('Only when singing.');
  await change(page, 'ability', button(skills(page), 'Save change'));
  await expect(entry(skills(page), 'Only when singing.')).toBeVisible();
  expect(await wiki.read(mira)).toBe(before.replace('In the lamp room.', 'At dawn.').replace('A pinprick under her nail.', 'Only when singing.'));
});

test('date-only edits save the original Markdown wording', async ({ page, wiki }) => {
  const skill = '- Day 30: [[Wicklight|Thumb star]] — -3 points  below  zero.  ';
  const milestone = '- Day 12:  Drank RED! At `a  b`.  ';
  const before = await wiki.outside(mira, text => text.replace(/- Day 30:.*/, skill)
    .replace('- Day 12: Drank Red. In the lamp room.', milestone));
  await page.goto('/n/' + mira);
  await startEditing(page);
  await button(entry(skills(page), 'Wicklight'), 'Edit').click();
  await expect(version(page)).toHaveValue('-3 points  below  zero.');
  await skills(page).getByLabel('Day', { exact: true }).fill('31');
  const moved = skill.replace('30', '31');
  await change(page, 'ability', button(skills(page), 'Save change'));
  await button(entry(climb(page), 'Drank RED!'), 'Edit').click();
  await climb(page).getByLabel('Day', { exact: true }).fill('11');
  const earlier = milestone.replace('12', '11');
  await change(page, 'milestone', button(climb(page), 'Save change'));
  expect(await wiki.read(mira)).toBe(before.replace(skill, moved).replace(milestone, earlier));
});

test('acquisition must follow the drink, a later dated addition appears on the timeline', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const panel = skills(page);
  await button(panel, '+ Add an ability').click();
  await panel.getByLabel('Ability', { exact: true }).selectOption('Abilities/Undertone');
  const day = panel.getByLabel('Day', { exact: true });
  await day.fill('45');
  await version(page).fill('Under water.');
  await change(page, 'ability', button(panel, 'Add ability'), 409);
  await expect(panel.getByRole('alert')).toContainText(/drunk/);
  await expect(version(page)).toHaveValue('Under water.');
  await day.fill('186');
  await panel.getByLabel('Roughly').check();
  await change(page, 'ability', button(panel, 'Add ability'));
  await expect(entry(panel, 'Under water.')).toBeVisible();
  expect(await wiki.read(mira)).toContain('~Day 186: [[Undertone]]. Under water.');
  /** @type {import('../lib/types.js').DayView} */
  const view = await (await page.request.get('/api/day')).json();
  expect(view.day).toBe(186);
  expect(view.people.find(p => p.id === mira)?.abilities.map(a => a.title)).toContain('Undertone');
  expect(await wiki.history()).toHaveLength(1);
});

test('moving a milestone after an independent save still compares the original attached notes', async ({ page, wiki }) => {
  await openLive(page, '/n/' + mira);
  await startEditing(page);
  await button(entry(climb(page), 'Drank Red.'), 'Edit').click();
  await climb(page).getByLabel('Day', { exact: true }).fill('11');
  await commentary(page).fill('Keep my draft.');
  const phone = await wiki.outside(mira, text => text.replace('cold for a week', 'cold for a month'));
  await change(page, 'colors', button(page, 'Green'));
  await expect(button(page, 'Green, drunk third')).toBeVisible();
  await expect(commentary(page)).toHaveValue('Keep my draft.');
  await change(page, 'milestone', button(climb(page), 'Save change'), 409);
  await expect(commentary(page)).toHaveValue('Keep my draft.');
  expect(await wiki.read(mira)).toBe(phone.replace('[Red, Blue]', '[Red, Blue, Green]'));
  expect(await wiki.history()).toHaveLength(1);
});

/** @param {import('@playwright/test').Page} page */
const card = page => page.getByRole('region', { name: 'Latest standing' });

test('the status card shows where someone stands, and follows a saved milestone', async ({ page }) => {
  await openLive(page, '/n/' + mira);
  const mine = card(page);
  await expect(mine.getByRole('img', { name: 'Step 2 of 10' })).toBeVisible();
  await expect(mine).toContainText('Drink the second color');
  await expect(mine.getByRole('listitem').filter({ hasText: 'Canticle' })).toContainText('seasoning, led by Red');
  await expect(entry(skills(page), 'Wicklight')).toContainText('Day 30');
  await expect(skills(page).getByRole('button')).toHaveText(['+ Add an ability']);
  await expect(mine).toContainText('Biggest shot A color at soft cap');
  // Her own words come first, then her standing, abilities and milestones.
  const tops = await page.locator('.prose, .status-card, [data-abilities], [data-advancement]')
    .evaluateAll(parts => parts.map(part => part.getBoundingClientRect().top));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  const next = mine.locator('.card-next');
  await expect(next).toContainText('A third color would make');
  for (const name of ['Score', 'Litany', 'Beaconwood', 'Low Water']) await expect(next.getByRole('link', { name })).toBeVisible();
  // Her milestones are in their own panel, not repeated in the prose.
  await expect(page.locator('.prose')).not.toContainText('Drank Red');

  await page.goto('/n/' + plan);
  await startEditing(page);
  const theirs = card(page);
  await expect(theirs).toContainText('Not a drinker yet');
  await expect(theirs).toContainText('Planned');
  const panel = climb(page);
  await button(panel, '+ Add a milestone').click();
  await firstDrink(panel, 'Orange', '40');
  await change(page, 'milestone', button(panel, 'Add milestone'));
  await expect(theirs.getByRole('img', { name: 'Step 1 of 10' })).toBeVisible();
  await expect(theirs.getByRole('listitem').filter({ hasText: 'Yellow' })).toContainText('not yet');
});

test('latest standing shows fusion days, with notes under an ability and no next color at three', async ({ page, wiki }) => {
  const jory = 'Characters/Watch/Jory Fennel';
  await wiki.outside(jory, text => text.replace('All ten fingers together.', 'All ten fingers together.\n  - Learned it from the lamplighters.'));
  await page.goto('/n/' + jory);
  const theirs = card(page);
  await expect(theirs.getByRole('listitem').filter({ hasText: 'Canticle' })).toContainText('fused, dual system Day 123');
  await expect(entry(skills(page), 'Wicklight').locator('.adv-notes')).toContainText('Learned it from the lamplighters.');
  await expect(theirs).toContainText('In the first consolidation.');
  await expect(theirs.locator('.card-next')).toHaveCount(0);
});

test.describe('read-only character pages', () => {
  test.use({ reader: true, viewport: { width: 390, height: 844 } });

  test('ability plans and subheadings are readable before the first drink', async ({ page, wiki }) => {
    await wiki.outside(plan, text => text + '\n## Abilities\n\n### Foreshadowing\n\nA possible trick for later.\n');
    await page.goto('/n/' + plan);
    await expect(card(page)).toContainText('Not a drinker yet');
    await expect(skills(page).locator('#abilities')).toBeVisible();
    await expect(skills(page).locator('#foreshadowing')).toBeVisible();
    await expect(skills(page)).toContainText('A possible trick for later.');
    await expect(page.locator('.standing-summary')).toHaveText('Not a drinker yet Plans Orange, then Yellow');
    await expect(page.locator('[data-edit-mode]')).toHaveCount(0);
  });

  test('milestone words render links, formatting and percent signs as text', async ({ page, wiki }) => {
    const before = await wiki.outside(mira, text => text.replace('In the lamp room.',
      'At [[Bell Quay|the quay]] in **secret**. %%Spoiler%%'));
    await page.goto('/n/' + mira);
    const row = entry(climb(page), 'Drank Red.');
    await expect(row.getByRole('link', { name: 'the quay' })).toHaveAttribute('href', '/n/Coast/East/Bell%20Quay');
    await expect(row.locator('strong')).toHaveText('secret');
    await expect(row).toContainText('%%Spoiler%%');
    await expect(row).toContainText('The wick went cold for a week.');
    expect(await wiki.read(mira)).toBe(before);
  });
});

test('a listed ability stays visible before a first drink, with one anchor in either mode', async ({ page, wiki }) => {
  await wiki.outside(plan, text => text + '\n## Abilities\n\n- [[Glass Thread]]. Wears it as a ring.\n  - Taught by the guild.\n');
  await page.goto('/n/' + plan);
  await expect(skills(page).getByRole('link', { name: 'Glass Thread' })).toBeVisible();
  await expect(skills(page)).toContainText('Wears it as a ring.');
  await expect(skills(page)).toContainText('Taught by the guild.');
  await expect(skills(page)).toContainText('Undated');
  await startEditing(page);
  await expect(skills(page).locator('#abilities')).toBeVisible();
  await expect(page.locator('#abilities')).toHaveCount(1);
  await button(page, 'Done editing').click();
  await expect(skills(page).locator('#abilities')).toBeVisible();
  await expect(page.locator('#abilities')).toHaveCount(1);
});

test('Edit and Delete are plain words until their row is pointed at or reached by keyboard', async ({ page }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  const row = entry(climb(page), 'Drank Blue.');
  const edit = button(row, 'Edit');
  const clear = 'rgba(0, 0, 0, 0)';
  await page.mouse.move(0, 0);
  await expect(edit).toBeVisible();
  await expect(edit).toHaveCSS('border-top-color', clear);
  await row.hover();
  await expect(edit).not.toHaveCSS('border-top-color', clear);
  await page.mouse.move(0, 0);
  await expect(edit).toHaveCSS('border-top-color', clear);
  await edit.focus();
  await expect(button(row, 'Delete')).not.toHaveCSS('border-top-color', clear);
});

test('one Advancement list tags step changes, keeps notes under rows, below the abilities', async ({ page, wiki }) => {
  // A paragraph written in her Advancement section, outside any milestone.
  await wiki.outside(mira, text => text.replace('- Day 54:', 'Counted by the lamp keeper.\n\n- Day 54:'));
  await page.goto('/n/' + mira);
  await startEditing(page);
  const panel = climb(page);
  const rows = panel.locator('.adv-list > li');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText('Step 1');
  await expect(rows.nth(1)).not.toContainText('Step');
  await expect(entry(panel, 'Drank Blue.')).toContainText('Step 2');
  await expect(entry(panel, 'Drank Blue.').locator('.adv-dots')).toHaveText('Blue');
  await expect(entry(panel, 'Drank Red.').locator('.adv-notes')).toContainText('The wick went cold for a week.');
  await expect(panel.locator('.adv-extra')).toContainText('Counted by the lamp keeper.');
  await expect(page.locator('.prose')).not.toContainText('Counted by the lamp keeper.');
  // Abilities come before the milestones, and "On this page" lands on each.
  await expect(page.locator('[data-abilities] + [data-advancement]')).toHaveCount(1);
  await expect(skills(page).getByRole('heading', { name: /^Abilities/ })).toBeVisible();
  await page.locator('[data-outline]').filter({ hasText: 'Advancement' }).click();
  await expect(page).toHaveURL(/#advancement$/);
  await expect(panel.getByRole('heading', { name: /^Advancement/ })).toBeInViewport();
});

test('a character page reads clean until Edit, which lasts through a save and leaving the page', async ({ page, wiki }) => {
  await wiki.outside(plan, text => text.replace('cannot see through.', 'cannot see through.\n\n- Keeps a spare pane.'));
  await page.goto('/n/' + plan);
  const toggle = page.locator('[data-edit-mode]');
  const panel = climb(page);
  await expect(toggle).toHaveText('Edit character');
  await expect(page.locator('li[data-text="Keeps a spare pane."]')).toBeVisible();
  await expect(button(page, '+ Add a bullet')).toBeHidden();
  // Adding is the one thing that never waits for edit mode.
  await expect(button(panel, '+ Add a milestone')).toBeVisible();
  await expect(button(skills(page), '+ Add an ability')).toBeVisible();
  await expect(page.locator('[data-set-color]')).toHaveCount(0);
  await startEditing(page);
  await expect(toggle).toHaveText('Done editing');
  await expect(button(page, '+ Add a bullet')).toBeVisible();
  await expect(page.locator('[data-set-color]')).not.toHaveCount(0);
  await button(panel, '+ Add a milestone').click();
  await firstDrink(panel, 'Orange', '40');
  await change(page, 'milestone', button(panel, 'Add milestone'));
  await expect(entry(panel, 'Drank Orange.')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(button(panel, '+ Add a milestone')).toBeVisible();
  // Off to another note and back, by link and by the browser's Back.
  await page.locator('.prose').getByRole('link', { name: 'Nilo Quill' }).click();
  await expect(page.locator('main h1')).toHaveText('Nilo Quill');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.goBack();
  await expect(page.locator('main h1')).toHaveText('Pella Rush');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(button(entry(panel, 'Drank Orange.'), 'Delete')).toBeVisible();
  await button(page, 'Done editing').click();
  await page.goBack();
  await page.goForward();
  await expect(page.locator('main h1')).toHaveText('Pella Rush');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await startEditing(page);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('the form offers only what can happen next, from a button by the name, without edit mode', async ({ page, wiki }) => {
  await page.goto('/n/' + plan);
  const panel = climb(page);
  const form = panel.getByRole('form', { name: 'Milestone entry' });
  await button(page, 'New milestone').click();
  await expect(panel.getByLabel('Day', { exact: true })).toBeFocused();
  await expect(button(form, 'Add milestone')).toBeInViewport();
  await firstDrink(panel, 'Orange', '40');
  await change(page, 'milestone', button(form, 'Add milestone'));
  expect(await wiki.read(plan)).toContain('- Day 40: Drank Orange.');
  await expect(page.locator('[data-edit-mode]')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(entry(panel, 'Drank Orange.'), 'Edit')).toHaveCount(0);

  await button(panel, '+ Add a milestone').click();
  const what = form.getByLabel('What happened');
  expect(await offers(what)).toEqual(['Reached a soft cap', 'Rough power level']);
  await expect(what).toHaveValue('soft cap');
  await panel.getByLabel('Day', { exact: true }).fill('60');
  await change(page, 'milestone', button(form, 'Add milestone'));
  await button(panel, '+ Add a milestone').click();
  expect(await offers(what)).toEqual(['First drink of a second color', 'Rough power level']);
  await expect(form.getByLabel('Color', { exact: true })).toHaveText('Yellow');
  // An earlier day: the second drink can't be that early, and the form says why before Save does.
  await panel.getByLabel('Day', { exact: true }).fill('50');
  await expect(form.getByRole('status')).toContainText('Yellow is drunk before Orange reached its soft cap');
  await what.selectOption('level');
  await expect(form.getByRole('status')).toHaveCount(0);
  await form.getByLabel('Around').fill('35');
  await change(page, 'milestone', button(form, 'Add milestone'));
  expect(await wiki.read(plan)).toMatch(/Day 40: Drank Orange\.\n- Day 50: Orange around 35%\.\n- Day 60: Orange at soft cap\./);
});

test('New ability opens its form without edit mode, and comes back to an open one', async ({ page, wiki }) => {
  await page.goto('/n/' + mira);
  const pick = skills(page).getByLabel('Ability', { exact: true });
  await button(page, 'New ability').click();
  await expect(pick).toBeFocused();
  await pick.selectOption('Abilities/Undertone');
  await button(page, 'New ability').click();
  await expect(pick).toBeFocused();
  await expect(pick).toHaveValue('Abilities/Undertone');
  await change(page, 'ability', button(skills(page), 'Add ability'));
  expect(await wiki.read(mira)).toContain('[[Undertone]]');
  expect(await wiki.history()).toHaveLength(1);
});

test('with no colors planned, New milestone goes to picking them', async ({ page, wiki }) => {
  const nilo = 'Characters/Watch/Nilo Quill';
  await page.goto('/n/' + nilo);
  await button(page, 'New milestone').click();
  const red = button(page.locator('.card-plan'), 'Red');
  await expect(red).toBeFocused();
  await change(page, 'colors', red);
  await button(page, 'New milestone').click();
  await firstDrink(climb(page), 'Red', '3');
  await change(page, 'milestone', button(climb(page), 'Add milestone'));
  expect(await wiki.read(nilo)).toContain('- Day 3: Drank Red.');
});

test('a milestone being changed keeps its own choice after another save, and says nothing is wrong', async ({ page }) => {
  await page.goto('/n/' + mira);
  await startEditing(page);
  await button(entry(climb(page), 'Drank Red.'), 'Edit').click();
  await change(page, 'colors', button(page, 'Green'));
  await climb(page).getByLabel('Day', { exact: true }).fill('11');
  // Longer than the form waits for a typed day.
  await page.waitForTimeout(700);
  await expect(climb(page).getByLabel('What happened')).toHaveText('First drink');
  await expect(climb(page).getByRole('form').getByRole('status')).toHaveCount(0);
});

test('Done editing closes an untouched form but keeps typed input open', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text.replace('her brother.', 'her brother.\n\n- Keeps a spare wick.'));
  await page.goto('/n/' + mira);
  await startEditing(page);
  const toggle = page.locator('[data-edit-mode]');
  const panel = climb(page);
  const before = await wiki.read(mira);
  await button(panel, '+ Add a milestone').click();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(panel.getByLabel('Day', { exact: true })).toHaveCount(0);
  await startEditing(page);
  await button(panel, '+ Add a milestone').click();
  await commentary(page).fill('Half a thought.');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-edit-note]')).toContainText('One form is still open. Save or cancel it first');
  await expect(commentary(page)).toHaveValue('Half a thought.');
  await button(panel, 'Cancel').click();
  await button(page, '+ Add a bullet').click();
  await page.locator('[data-inline-edit]').fill('Unsaved bullet');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-inline-edit]')).toHaveValue('Unsaved bullet');
  expect(await wiki.read(mira)).toBe(before);
  expect(await wiki.history()).toEqual([]);
});

test('a character page leaves colors to the card and quiets its references, the sidebar loses two links', async ({ page }) => {
  await page.goto('/n/' + mira);
  const rail = page.locator('.rail .props');
  await expect(rail.locator('dt').filter({ hasText: 'Group' })).toBeVisible();
  await expect(rail.locator('dt').filter({ hasText: /^Colors$/ })).toHaveCount(0);
  await expect(page.locator('.outline').getByRole('link', { name: 'Advancement' })).toHaveAttribute('href', '#advancement');
  await expect(page.locator('#advancement')).toBeVisible();
  for (const id of ['#linked-from', '#mentioned-in']) await expect(page.locator(id)).toHaveClass(/refs-quiet/);
  await expect(page.locator('.refs').filter({ hasText: 'Relationships' })).toHaveClass(/refs-quiet/);
  const sidebar = page.locator('#sidebar');
  for (const name of ['Random item', 'Review pairs']) await expect(sidebar.getByRole('link', { name })).toHaveCount(0);
  await page.goto('/review');
  await expect(sidebar.locator('[aria-current="page"]')).toContainText('Open items');
  await page.goto('/n/Bell Quay');
  await expect(page.locator('#linked-from')).not.toHaveClass(/refs-quiet/);
});

test('On this page follows the page in either mode', async ({ page, wiki }) => {
  await wiki.outside(mira, text => text.replace('Still saving a seat for her brother.', 'Still saving a seat for her brother.\n\n## Early life\n\nGrew up over the lamp room.') + '\n## Debts\n\nOwes the ferryman.\n');
  await page.goto('/n/' + mira);
  const outline = page.locator('.outline a');
  const order = ['Early life', 'Debts', 'Latest standing', 'Abilities', 'Advancement', 'Relationships', 'Linked from', 'Also mentioned in'];
  await expect(outline).toHaveText(order);
  for (const link of await outline.all()) await expect(page.locator(await link.getAttribute('href') ?? '')).toHaveCount(1);
  await expect(page.locator('#abilities')).toContainText('Abilities');
  await expect(page.locator('#advancement')).toContainText('Advancement');
  await startEditing(page);
  await expect(outline).toHaveText(order);
  await expect(page.locator('#abilities')).toHaveCount(1);
  await expect(skills(page).locator('#abilities')).toBeVisible();
});

test.describe('a character on a phone', () => {
  test.use({ reader: true, viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the name, standing line and first sentence come before the details', async ({ page, wiki }) => {
    await page.goto('/n/' + mira);
    await expect(page.locator('.standing-summary')).toHaveText('Step 2 of 10 Red leads Blue');
    await expect(page.locator('.prose p').first()).toBeInViewport({ ratio: 1 });
    const next = card(page).locator('details.card-next');
    await expect(next.getByRole('link', { name: 'Score' })).toBeHidden();
    await next.getByText('What a third color would make').tap();
    await expect(next.getByRole('link', { name: 'Score' })).toBeVisible();
    await page.getByText('Details and outline').tap();
    await page.locator('.outline').getByRole('link', { name: 'Advancement' }).tap();
    await expect(page.locator('#advancement')).toBeInViewport();
    await expect(page.locator('.section-jumps')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await wiki.history()).toEqual([]);
  });

  test('a long story offers jumps to the sections below it', async ({ page, wiki }) => {
    await wiki.outside(mira, text => text.replace('her brother.', 'her brother.\n\n' + 'The lamps went out along the quay. '.repeat(30)));
    await page.goto('/n/' + mira);
    const jumps = page.getByRole('navigation', { name: 'Jump to' });
    await expect(jumps.getByRole('link')).toHaveText(['Latest standing', 'Abilities', 'Advancement']);
    await jumps.getByRole('link', { name: 'Latest standing' }).tap();
    await expect(page.locator('#latest_standing')).toBeInViewport();
  });
});
