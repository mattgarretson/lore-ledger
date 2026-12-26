// The vault's wiki/ folder: notes that are the wiki's own settings, not writing. They're read
// as data (properties, plus a list or two) and left out of mentions, Notes to write and Open
// items. See README "The wiki folder".
import { capture, readLines } from './noteshape.js';
import { getProp } from './props.js';

export const WIKI_FOLDER = 'wiki';
export const SETTINGS_ID = 'wiki/settings';
export const CALENDAR_ID = 'wiki/calendar';

/** Whether a note is in the wiki/ folder. @param {string} id */
export const isWikiData = (id) => id.toLowerCase().startsWith(`${WIKI_FOLDER}/`);

/**
 * The colors from wiki/Settings, in their usual order. Either a list, quoted because YAML reads
 * " #" as the start of a comment:
 *   Colors:
 *     - "Red #d64533"
 * or one line per color: "Colors:" then "  Red: '#d64533'". Null if the note lists none, so
 * config.json's colors are used instead.
 * @param {import('./types.js').Props} props
 * @returns {{ colorWords: Record<string, string> | null, problems: string[] }}
 */
export function readSettings(props) {
  /** @type {string[]} */
  const problems = [];
  const written = getProp(props, 'colors');
  if (written === undefined || written === null || written === '') return { colorWords: null, problems };
  /** @type {[string, unknown][]} */
  const pairs = [];
  // One line with commas ("Red d64533, Blue 2f7fd1") is a list too.
  const items = Array.isArray(written) ? written : typeof written === 'string' ? written.split(',') : [written];
  for (const item of items) {
    if (item && typeof item === 'object') {
      // "Red: '#d64533'", as a list item or as the whole value.
      for (const pair of Object.entries(item)) pairs.push(pair);
      continue;
    }
    // Without a #, only six digits count as a color: "Blue bed" is a name, not Blue #bed.
    const m = /^\s*(\p{L}[\p{L} '-]*?)[\s:=(]+(#[0-9a-f]{6}|#[0-9a-f]{3}|[0-9a-f]{6})\)?\s*$/iu.exec(String(item ?? ''));
    pairs.push(m ? [capture(m, 1), capture(m, 2)] : [String(item ?? ''), '']);
  }
  /** @type {Record<string, string>} */
  const colorWords = {};
  for (const [rawName, rawHex] of pairs) {
    const name = rawName.trim();
    const hex = typeof rawHex === 'string' ? rawHex.trim() : '';
    const color = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex) ?? /^()([0-9a-f]{6})$/i.exec(hex);
    // Names are matched as words all over the wiki, so only letters, spaces, ' and - are allowed.
    if (!/^\p{L}[\p{L} '-]*$/u.test(name)) {
      problems.push(`"${name}" under Colors should be a name made of letters, like Red or Deep Blue, then a hex color, like "Red #d64533".`);
    } else if (typeof rawHex === 'number') {
      problems.push(`${name}’s color reads as a number. Put it in quotes with a #, like ${name}: "#${String(rawHex).padStart(6, '0')}".`);
    } else if (!color) {
      problems.push(`${name} under Colors has no hex color. If you wrote one, put the whole item in quotes, like "${name} #d64533": without quotes, everything after # is skipped.`);
    } else if (Object.keys(colorWords).some((n) => n.toLowerCase() === name.toLowerCase())) {
      problems.push(`${name} is listed twice under Colors.`);
    } else {
      colorWords[name] = `#${(color[2] ?? capture(color, 1)).toLowerCase()}`;
    }
  }
  if (!Object.keys(colorWords).length) {
    problems.push('No colors could be read here, so the colors from config.json are used.');
    return { colorWords: null, problems };
  }
  return { colorWords, problems };
}

/**
 * The calendar from wiki/Calendar: which real date Day 0 is ("Day 0: 2032-03-17" in its
 * properties), and optional periods listed under a Periods heading ("- Day 90: Act 1.").
 * @param {import('./types.js').Props} props
 * @param {string} body
 * @returns {{ calendar: import('./types.js').Calendar, problems: string[] }}
 */
export function readCalendar(props, body) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string | null} */
  let dayZero = null;
  const written = getProp(props, 'day 0');
  if (written !== undefined && written !== null && written !== '') {
    const text = written instanceof Date ? written.toISOString().slice(0, 10) : String(written).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    // Date.UTC rolls a 13th month into next January, so check the date comes back as written.
    const real = m && new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (real && real.toISOString().slice(0, 10) === text) dayZero = text;
    else problems.push(`"Day 0" should be a date written like 2032-03-17, not "${text}".`);
  } else {
    problems.push('Add a "Day 0" property with the real date Day 0 falls on, like 2032-03-17, and every page will show dates next to day numbers.');
  }

  /** @type {{ day: number, name: string }[]} */
  const periods = [];
  /** @type {number | null} the Periods heading's level, while inside it */
  let periodsLevel = null;
  for (const line of readLines(body)) {
    // Comments and code blocks aren't read, here or anywhere.
    if (line.hidden) continue;
    if (line.heading) {
      // A smaller heading inside Periods is part of it.
      if (periodsLevel !== null && line.heading.level > periodsLevel) continue;
      periodsLevel = /^periods$/i.test(line.heading.text) ? line.heading.level : null;
      continue;
    }
    if (periodsLevel === null || !/^[-*+]\s+\S/.test(line.text)) continue;
    const m = /^[-*+]\s+~?\s*Day\s+~?\s*(\d+)\s*:\s*(.+?)\s*$/i.exec(line.text);
    if (m && Number.isSafeInteger(Number(m[1]))) periods.push({ day: Number(m[1]), name: capture(m, 2).replace(/[.;]$/, '') });
    else problems.push(`Under Periods, “${line.text.replace(/^[-*+]\s+/, '')}” should start with the day, like "- Day 90: Act 1."`);
  }
  periods.sort((a, b) => a.day - b.day);
  return { calendar: { dayZero, periods }, problems };
}
