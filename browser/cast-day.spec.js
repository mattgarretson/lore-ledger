// The Cast page and On a day: what a day records, and tables that stay readable when narrow.
import { test, expect, button, link, heading, mira, quay } from './fixtures.js';
import { world } from '../dev/world.js';

/** @typedef {import('@playwright/test').Page} Page */

/** @param {Page} page */
const summary = page => page.getByRole('region', { name: 'What happened' });
/** @param {Page} page */
const chartTop = async page => (await page.locator('.day-chart').boundingBox())?.y;

test('each day says what is recorded on it, and the chart stays where it is', async ({ page, wiki }) => {
  await page.goto('/day/180');
  await expect(summary(page)).toContainText('Idra Sole learned Second Sunrise');
  await expect(summary(page)).toContainText('Step 10');
  const top = await chartTop(page);
  await button(page, /Earlier event/).click();
  await expect(summary(page)).toContainText('Teo Mallow: Drank Green.');
  expect(await chartTop(page)).toBe(top);
  await page.getByRole('spinbutton').fill('179');
  await expect(summary(page)).toContainText('Nothing is recorded on this day.');
  expect(await chartTop(page)).toBe(top);
  await page.getByRole('spinbutton').fill('0');
  await expect(heading(page, 'Day 0')).toBeVisible();
  const more = button(summary(page), /Show all \d+/);
  await expect(summary(page).getByRole('listitem')).toHaveCount(1);
  expect(await chartTop(page)).toBe(top);
  await more.click();
  expect(await summary(page).getByRole('listitem').count()).toBeGreaterThan(1);
  await button(summary(page), 'Show fewer').click();
  await expect(summary(page).getByRole('listitem')).toHaveCount(1);
  expect(await wiki.history()).toEqual([]);
});

test('each climb is filled with the colors drunk by then, which the table spells out', async ({ page }) => {
  await page.goto('/day/180');
  const row = page.locator('.day-chart svg > g').filter({ hasText: 'Idra Sole' });
  /** The fills over one day, from the bottom up. @param {number} day */
  const fillsOn = day => row.evaluate((g, day) => {
    const ticks = [...document.querySelectorAll('.day-chart .day-tick')].map(t => [Number(t.textContent), Number(t.getAttribute('x'))]);
    const [a = [0, 0], b = [0, 0]] = ticks;
    const x = Number(a[1]) + (day - Number(a[0])) * (Number(b[1]) - Number(a[1])) / (Number(b[0]) - Number(a[0]));
    return [...g.querySelectorAll('.day-fill')].filter(r => {
      const left = Number(r.getAttribute('x'));
      return left <= x && x < left + Number(r.getAttribute('width'));
    }).sort((p, q) => Number(q.getAttribute('y')) - Number(p.getAttribute('y'))).map(r => r.getAttribute('fill'));
  }, day);
  const [red, blue, purple] = ['#d64533', '#2f7fd1', '#8a55c9'];
  expect(await fillsOn(10)).toEqual([blue]);
  expect(await fillsOn(30)).toEqual([blue, purple]);
  expect(await fillsOn(120)).toEqual([blue, purple, red]);
  await expect(page.locator('.day-chart svg > g').filter({ hasText: 'Nilo Quill' }).locator('.day-fill, .day-line')).toHaveCount(0);
  await page.getByText('The chart as a table').click();
  const cells = page.locator('.day-table tr').filter({ hasText: 'Idra Sole' }).locator('td');
  await expect(cells.last()).toHaveText('Day 0: Blue · Day 19: Purple · Day 67: Red');
  await expect(page.locator('.day-table tr').filter({ hasText: 'Nilo Quill' }).locator('td').last()).toHaveText('None yet');
});

test('color buttons line up down the Cast table, picked or not', async ({ page }) => {
  await page.goto('/cast');
  await expect(page.locator('.cast-roster .color-toggle').first()).toBeVisible();
  const columns = await page.locator('.cast-roster tbody tr').evaluateAll(rows => rows.map(row =>
    [...row.querySelectorAll('.color-toggle')].map(b => Math.round(b.getBoundingClientRect().left)).join()));
  expect(columns.length).toBeGreaterThan(5);
  expect(new Set(columns).size).toBe(1);
});

test('a day links to the exact ability and its date opens the day again', async ({ page }) => {
  await page.goto('/day/180');
  await link(summary(page), 'Idra Sole').click();
  const row = page.locator('.ability-rows > li').filter({ hasText: 'Second Sunrise' });
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await expect(page.locator('[data-outline="abilities"]')).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('.ability-rows a[href="/day/0"]')).toHaveText(/Day 0/);
  await expect(link(page.locator('.status-card'), 'Low Water')).toHaveAttribute('href', /^\/combo\//);
  await expect(page.locator('.card-day').first()).toHaveAttribute('href', '/day/46');
  await page.reload();
  await expect(row).toBeFocused();
  await row.locator('.adv-day').click();
  await expect(summary(page)).toContainText('Idra Sole learned Second Sunrise');
});

test('two milestones on one day lead to distinct rows, even after adding prose', async ({ page, wiki }) => {
  await page.goto('/day/12');
  await button(summary(page), /Show all/).click();
  const links = link(summary(page), 'Mira Fen');
  await expect(links).toHaveCount(2);
  expect(await links.first().getAttribute('href')).not.toBe(await links.last().getAttribute('href'));
  await links.last().click();
  const row = page.locator('[data-advancement] .adv-list > li').filter({ hasText: 'Red around 3%' });
  await expect(row).toBeFocused();
  await wiki.outside(mira, text => text.replace('## Advancement', 'Extra prose.\n\n## Advancement'));
  await page.reload();
  await expect(row).toBeFocused();
  await expect(row.locator('.adv-day')).toHaveAttribute('href', '/day/12');
  await row.locator('.adv-day').click();
  await expect(heading(page, 'Day 12')).toBeVisible();
});

test('a day that fails to load never gets another day’s events', async ({ page }) => {
  await page.goto('/day/180');
  await page.route('**/api/day?day=90', route => route.abort(), { times: 1 });
  await page.getByRole('spinbutton').fill('90');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(summary(page)).toContainText('On Day 180');
  await expect(summary(page)).not.toContainText('On this day');
});

test.describe('abilities that can’t be taken at their word', () => {
  test.use({ files: { ...world(), [mira + '.md']: '---\nType: Character\nColors: [Red]\n---\n# Mira Fen\n\n## Abilities\n\n- [[Undertone]]. No day yet.\n- Day 71: [[Nothing Here]].\n- ~Day 87: [[Second Sunrise]].\n' } });

  test('only a dated link to an ability counts, and an impossible one is only “recorded”', async ({ page }) => {
    await page.goto('/day/71');
    await expect(summary(page)).toContainText('Nothing is recorded');
    await page.goto('/day/87');
    await expect(summary(page)).toContainText('~Mira Fen has recorded Second Sunrise');
    await expect(link(summary(page), 'Needs fixing')).toBeVisible();
    await link(summary(page), 'Mira Fen').click();
    await expect(page.locator('.ability-rows a[href="/day/87"]')).toContainText('~Day 87');
    await expect(page.locator('.ability-rows > li').first().locator('a.adv-day')).toHaveCount(0);
  });
});

test('the cast links to its passages and keeps unwritten pairs folded away', async ({ page }) => {
  await page.goto('/cast');
  await expect(page.locator('.gap-list')).toBeHidden();
  await link(page, /View relationship passages/).click();
  await expect(heading(page, 'Every relationship')).toBeInViewport();
  await page.getByText(/^Not written yet \(\d+\)$/).click();
  await expect(page.locator('.gap-list')).toBeVisible();
  await page.goto('/n/' + quay);
  await page.goto('/cast');
  await expect(page.locator('.gap-list')).toBeVisible();
});

test.describe('ages in the cast', () => {
  /** @param {string} props */
  const character = props => `---\nType: Character\n${props}\n---\n`;
  test.use({ files: {
    ...world(),
    'Characters/Ana Age.md': character('Age: 37\nAge at beginning: 26'),
    'Characters/Bram Age.md': character('age: 52\nAge at beginning:'),
    'Characters/Sam Age.md': character('AGE AT BEGINNING: 0'),
  } });

  test('use Age at beginning, including zero, and fall back to Age', async ({ page }) => {
    await page.goto('/cast');
    const age = (/** @type {string} */ name) => page.getByRole('row').filter({ has: link(page, name) }).locator('.cast-age');
    await expect(age('Ana Age')).toHaveText('Age 26 at beginning');
    await expect(age('Bram Age')).toHaveText('Age 52');
    await expect(age('Sam Age')).toHaveText('Age 0 at beginning');
  });
});

test('colors that share a first letter get longer initials', async ({ page }) => {
  await page.goto('/cast');
  // Opening an address only waits for the empty page. The notes come after it.
  await expect(heading(page, 'Cast')).toBeVisible();
  const initials = await page.evaluate(async () => {
    // The paths are the browser's, so they are kept from the type checker.
    const paths = ['/data.js', '/world-parts.js'];
    const [{ world }, { colorInitials }] = await Promise.all(paths.map(path => import(path)));
    if (world.magic) world.magic.names = ['Blue', 'Black', 'Red'];
    return colorInitials().map((/** @type {string[]} */ [, initial]) => initial);
  });
  expect(initials).toEqual(['Blu', 'Bla', 'R']);
});

test.describe('a reader', () => {
  test.use({ reader: true });
  test('reads the planned order as numbers and words', async ({ page }) => {
    await page.goto('/cast');
    const row = page.getByRole('row').filter({ has: link(page, 'Mira Fen') });
    await expect(row.locator('.plan-list li')).toHaveText([/1\s*Red/, /2\s*Blue/]);
    await expect(row.locator('.color-toggle')).toHaveCount(0);
    await expect(page.getByText('save immediately')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await button(page, 'Details for Mira Fen').click();
    await expect(row.locator('.plan-list')).toBeVisible();
    await expect(row.locator('.color-toggle')).toHaveCount(0);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test('Cast expands in place and keeps the same controls when resized', async ({ page }) => {
    await page.goto('/cast');
    const row = page.locator('.cast-roster tbody tr').filter({ has: link(page, 'Mira Fen') });
    const details = button(row, 'Details for Mira Fen');
    await expect(row.locator('.cast-now')).toContainText('Step 2 of 10');
    await expect(row.locator('.cast-plan')).toBeHidden();
    await details.click();
    await expect(row.locator('.cast-age')).toContainText('29 at beginning');
    await expect(row.locator('.num')).toContainText('2 of 10');
    await expect(row.locator('.cast-plan .color-toggle:visible')).toHaveCount(6);
    // Wide enough for a whole color name on one line.
    expect((await row.locator('.cast-plan .color-toggle').nth(1).boundingBox())?.width).toBeGreaterThan(80);
    const wrap = page.locator('.cast-scroll');
    expect(await wrap.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(details).toBeHidden();
    await expect(row.locator('.cast-step')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 720 });
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await details.click();
    await expect(row.locator('.cast-plan')).toBeHidden();
  });

  test('the day page fits', async ({ page }) => {
    await page.goto('/day/180');
    await expect(summary(page)).toContainText('Second Sunrise');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test('a day being typed isn’t shown until it’s finished, and Enter or the arrows don’t wait', async ({ page }) => {
  await page.goto('/day/50');
  const field = page.getByRole('spinbutton');
  await expect(page.locator('main h1')).toHaveText('Day 50');
  await page.evaluate(() => {
    const seen = /** @type {string[]} */ ([]);
    Object.assign(window, { seen });
    const note = () => { const now = document.querySelector('main h1')?.textContent ?? ''; if (seen.at(-1) !== now) seen.push(now); };
    note();
    new MutationObserver(note).observe(document.querySelector('main') ?? document.body, { subtree: true, childList: true, characterData: true });
  });
  await field.press('ControlOrMeta+a');
  await field.pressSequentially('106', { delay: 150 });
  await expect(page).toHaveURL(/day\/106$/);
  await field.press('ArrowUp');
  await expect(page.locator('main h1')).toHaveText('Day 107', { timeout: 500 });
  await field.press('ControlOrMeta+a');
  await field.pressSequentially('77');
  await field.press('Enter');
  await expect(page.locator('main h1')).toHaveText('Day 77', { timeout: 500 });
  await field.fill('');
  await field.blur();
  await expect(field).toHaveValue('77');
  expect(await page.evaluate(() => Reflect.get(window, 'seen'))).toEqual(['Day 50', 'Day 106', 'Day 107', 'Day 77']);
});

test('a list of one type leaves out the type and the file, and a folder still says where a note is', async ({ page }) => {
  for (const address of ['/browse/Type/Ability', '/folder/Abilities']) {
    await page.goto(address);
    const row = page.locator('.index-rows .row').first();
    await expect(row.locator('strong')).toHaveText('Ember Ear');
    await expect(row).not.toContainText('Ability');
    await expect(row).not.toContainText('.md');
  }
  await page.goto('/folder/Coast');
  await expect(page.locator('.index-rows')).toContainText('Coast/East/Bell Quay.md');
});
