// Real dates for story days, from wiki/Calendar in the vault. Until that note gives a Day 0,
// every function here answers with nothing, and pages show day numbers alone.
import { index } from './data.js';

/** Number entries within a day in source order. Edits on other days or above
 * the section don't move the target. Heading slugs never contain underscores.
 * @param {'ability'|'milestone'} kind @param {{day:number|null}[]} entries */
export function eventAnchors(kind, entries) {
  /** @type {Map<number, number>} */
  const counts = new Map();
  return entries.map(({ day }) => {
    if (day === null) return undefined;
    const order = (counts.get(day) ?? 0) + 1;
    counts.set(day, order);
    return `${kind}_${day}_${order}`;
  });
}

const SHORT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The real date of a story day, or null if Day 0 isn't set. Worked in UTC so no day slips. @param {number} day @param {import('../lib/types.js').Calendar} [calendar] */
export function dateOn(day, calendar = index?.calendar) {
  const zero = calendar?.dayZero;
  if (!zero) return null;
  const [y, m, d] = zero.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return null;
  const date = new Date(Date.UTC(y, m - 1, d + day));
  // Hundreds of thousands of years out, there's no date to show, and formatting one would throw.
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Sep 13, 2032", or '' without a calendar. @param {number} day @param {import('../lib/types.js').Calendar} [calendar] */
export const shortDate = (day, calendar = index?.calendar) => {
  const date = dateOn(day, calendar);
  return date ? SHORT.format(date) : '';
};

/** "Monday, September 13, 2032", or '' without a calendar. @param {number} day @param {import('../lib/types.js').Calendar} [calendar] */
export const longDate = (day, calendar = index?.calendar) => {
  const date = dateOn(day, calendar);
  return date ? LONG.format(date) : '';
};

/**
 * The season, as the northern half of the world has them: winter is December to February, and so on.
 * @param {number} day @param {import('../lib/types.js').Calendar} [calendar]
 */
export function seasonOn(day, calendar = index?.calendar) {
  const date = dateOn(day, calendar);
  if (!date) return '';
  return ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'][date.getUTCMonth()];
}

/** The named period a day falls in, from the calendar's Periods list, or ''. @param {number} day @param {import('../lib/types.js').Calendar} [calendar] */
export function periodOn(day, calendar = index?.calendar) {
  let name = '';
  for (const p of calendar?.periods ?? []) if (p.day <= day) name = p.name;
  return name;
}

/** Everything known about a day, joined: "Monday, September 13, 2032 · fall · Homecoming". @param {number} day @param {import('../lib/types.js').Calendar} [calendar] */
export const aboutDay = (day, calendar = index?.calendar) => [longDate(day, calendar), seasonOn(day, calendar), periodOn(day, calendar)].filter(Boolean).join(' · ');
