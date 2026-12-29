// The shape of the notes, in one place, used both to read them and to change them. So the
// wiki can't show you one line and then edit another: a code block is out of reach of reading
// and of every change. %% is ordinary text here, never a comment.
// The browser's type check reaches this file through lib/types.js, so it needs the plugin's types.
/// <reference path="./plugins.d.ts" />

import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';

/** @typedef {import('./types.js').PairStatus} PairStatus */

/** Required groups only. Optional captures are checked by their callers.
 * @param {RegExpExecArray} match @param {number} index */
export function capture(match, index) {
  const value = match[index];
  if (value === undefined) throw new Error('Missing required capture ' + index);
  return value;
}

/** One definition for indented attachments on structured lines, including interior blanks.
 * @param {string[]} lines @param {number} i */
export function blockEnd(lines, i) {
  const indent = lines[i]?.search(/\S/);
  if (indent === undefined) return lines.length;
  let end = i + 1;
  for (let j = i + 1; j < lines.length; j++) {
    const line = lines[j];
    if (!line?.trim()) continue;
    if (line.search(/\S/) <= indent) break;
    end = j + 1;
  }
  return end;
}

/**
 * One line of a note, as readLines() sees it.
 * @typedef {object} Line
 * @property {number} i
 * @property {string} raw
 * @property {string} text
 * @property {boolean} hidden
 * @property {boolean} code
 * @property {{ level: number, text: string } | null} heading
 * @property {string} section
 * @property {string} h2
 * @property {string | null} label
 * @property {boolean} isLabel
 */

/**
 * A heading and the lines under it, as parseSections() makes them.
 * @typedef {object} Section
 * @property {number} level
 * @property {string} text
 * @property {string} parent
 * @property {string[]} lines
 */

/** A bullet line, split into its marker and its words. @typedef {{ line: Line, marker: string, words: string }} Bullet */

/** A "- **A + B:** ..." line under Pairs, with its sub-bullets. @typedef {{ line: Line, label: string, rest: string, details: Bullet[] }} PairEntry */

/** A list to add to: its bullets and the line new ones go after. @typedef {{ bullets: Bullet[], after: number }} ListSpot */

/** The top of the ladder: nobody holds more colors than this, and no combo has more. */
export const MOST_COLORS = 3;

/** @param {string} s */
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Prefer a complete name like Red Gold over its prefix Red. @param {string[]} names */
export const colorPattern = names => names.toSorted((a, b) => b.length - a.length).map(escapeRegex).join('|');

/**
 * What a pair's review can say. `written` is how it appears on the pair's line in the note,
 * and a status with none isn't written at all. A status with `pile` gets its own stack on the
 * review page and its own block on Open items, and `first` is the pile it opens on. `tint` colors
 * its tag. Adding a line here is all a new status needs.
 */
/** @type {PairStatus[]} */
export const PAIR_STATUSES = [
  { key: 'reviewed', written: 'Reviewed', label: 'Reviewed', mark: '✓', action: 'Mark reviewed', done: 'marked reviewed', primary: true, tint: '#3f9d5a' },
  { key: 'on hold', written: 'On hold', label: 'On hold', mark: '‖', action: 'Put on hold', done: 'put on hold', pile: 'hold', openTitle: 'Pairs on hold', showNote: true, empty: 'Nothing on hold.', tint: '#e08a1e' },
  { key: 'unreviewed', written: null, label: 'Not reviewed', mark: '', action: 'Back to not reviewed', done: 'back to not reviewed', pile: 'unreviewed', first: true, openTitle: 'Pairs not reviewed yet', clearsNote: true, empty: 'Every pair has been looked at.' },
];
const WRITTEN = /** @type {(PairStatus & { written: string })[]} */ (PAIR_STATUSES.filter((s) => s.written));
const writtenWords = WRITTEN.map((s) => s.written).join('|');
const VERDICT = new RegExp(`^\\(\\s*(${writtenWords})(?=[.\\s)])\\.?\\s*([^()]*)\\)\\.?\\s*$`, 'i');

/**
 * Splits a pair's line into what it says and its verdict.
 * @param {string} rest
 * @returns {{ rest: string, status: string, note: string, written: string }}
 */
export function readVerdict(rest) {
  const start = rest.lastIndexOf('(');
  const m = start < 0 ? null : VERDICT.exec(rest.slice(start));
  if (!m) return { rest, status: 'unreviewed', note: '', written: '' };
  const { key } = /** @type {PairStatus} */ (WRITTEN.find((s) => s.written.toLowerCase() === capture(m, 1).toLowerCase()));
  return { rest: rest.slice(0, start).trimEnd(), status: key, note: capture(m, 2).trim(), written: m[0].trim() };
}

/** Parse the three editable fields without losing their separators. Unusual
 * lines with more than one arrow are readable but left to the source editor.
 * @param {string} rest  pair text without the verdict */
export function pairWording(rest) {
  const marker = /→|->/.exec(rest);
  const early = marker ? rest.slice(0, marker.index).trimEnd() : rest;
  const tail = marker ? rest.slice(marker.index + marker[0].length) : '';
  const discovery = marker ? tail.trimStart() : undefined;
  const arrow = marker ? rest.slice(early.length, rest.length - (discovery?.length ?? 0)) : undefined;
  const named = discovery && /^([^,.]+)([,.]?\s*)(.*)$/.exec(discovery);
  return {
    early, arrow, discovery,
    name: named ? capture(named, 1).trim() : '',
    gist: named ? capture(named, 3) : '',
  };
}

/**
 * How a verdict is written at the end of a pair's line. Nothing, for a status that isn't written.
 * @param {string} status
 * @param {string} [note]
 */
export function writeVerdict(status, note = '') {
  const { written } = /** @type {PairStatus} */ (PAIR_STATUSES.find((s) => s.key === status));
  if (!written) return '';
  // Parentheses would end the verdict early when it's read back, so they can't be part of the note.
  const clean = note.replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  return `(${written}.${clean ? ` ${clean}` : ''})`;
}

// Only for finding fences. Guessing at them a line at a time disagreed with the page about lists
// and quotes. Footnotes are the one plugin here that changes what counts as a block.
const blocks = new MarkdownIt({ html: false }).use(footnote);

/** The lines inside fenced code, as Markdown sees them.
 * @param {string[]} lines */
function findFences(lines) {
  /** @type {Set<number>} */
  const fenced = new Set();
  if (!lines.some((line) => /```|~~~/.test(line))) return fenced;
  /** @type {import('markdown-it').Token[]} */
  const tokens = [];
  // Markdown takes a lone carriage return as a line break, which would shift every line after it.
  blocks.block.parse(lines.join('\n').replaceAll('\r', ' '), blocks, {}, tokens);
  for (const { type, map } of tokens) {
    if (type === 'fence' && map) for (let i = map[0]; i < map[1]; i++) fenced.add(i);
  }
  return fenced;
}

/** @typedef {{ raw: string, code: boolean }} ScannedLine */

// One rebuild reads the same note several times, and parsing it is most of the cost.
/** @type {Map<string, ScannedLine[]>} */
const scans = new Map();
const MOST_SCANS = 1000;

/** The one answer to what's code, for reading, showing and saving.
 * @param {string} body
 * @returns {ScannedLine[]} */
function scanLines(body) {
  const known = scans.get(body);
  if (known) return known;
  const lines = body.split(/\r?\n/);
  const fenced = findFences(lines);
  const out = lines.map((raw, i) => ({ raw, code: fenced.has(i) }));
  if (scans.size >= MOST_SCANS) scans.clear();
  scans.set(body, out);
  return out;
}

/**
 * Every line of a note, with where it sits:
 *   raw      the line as written
 *   text     the line as read: blank if it's code
 *   hidden   in a code block
 *   heading  { level, text } if this line is one
 *   section  the nearest heading's text, h2 the nearest heading of level 1 or 2
 *   label    the **Label** on its own line this comes under, in lower case, if any
 * @param {string} body
 * @returns {Line[]}
 */
export function readLines(body) {
  let h2 = '';
  let section = '';
  /** @type {string | null} */
  let label = null;
  return scanLines(body).map(({ raw, code }, i) => {
    const hidden = code;
    const text = code ? '' : raw;
    // "## Advancement ##" is the same heading: markdown drops closing hashes.
    const m = hidden ? null : /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(text);
    const heading = m ? { level: capture(m, 1).length, text: capture(m, 2) } : null;
    if (heading) {
      if (heading.level <= 2) h2 = heading.text;
      section = heading.text;
      label = null;
    }
    const isLabel = /^\s*\*\*(.+?)\*\*\s*$/.exec(text);
    if (isLabel) label = capture(isLabel, 1).toLowerCase();
    return { i, raw, text, hidden, code, heading, section, h2, label, isLabel: Boolean(isLabel) };
  });
}

/**
 * Every heading with the lines under it, up to the next heading of any level.
 * @param {string} body
 */
export function parseSections(body) {
  /** @type {Section[]} */
  const out = [{ level: 0, text: '', parent: '', lines: [] }];
  for (const line of readLines(body)) {
    if (line.heading) {
      const { level, text } = line.heading;
      out.push({ level, text, parent: level > 2 ? line.h2 : '', lines: [] });
    } else {
      /** @type {Section} */ (out.at(-1)).lines.push(line.text);
    }
  }
  return out;
}

export const BULLET = /^(\s*-\s+)(.*)$/;
const SUB_BULLET = /^(\s+-\s+)(.*)$/;
const PAIR_LINE = /^-\s*\*\*(.+?):\*\*\s*(.*)$/;
/** "- **Label:** words", anywhere: a color in The Six Colors, or two people in a cast note. */
export const LABEL_BULLET = /^\s*-\s*\*\*(.+?):\*\*\s*(.*)$/;
/** One line of a list as written: indent, bullet or number, its spacing, any checkbox, then the words. */
export const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])(\s+)(\[.\]\s+)?(.*)$/;
/** A checkbox line, split around its mark, in any kind of list a checkbox shows in. */
export const TASK = /^([\s>]*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s.*)$/;
/** A review note kept under a checkbox. */
export const REVIEW = /^[\s>]*[-*+] Review:\s?(.*)$/;
/** A heading naming a combo: "Name (A + B + C)". */
export const COMBO_HEADING = /^(.+?)\s*\(([^()]*\+[^()]*)\)$/;
/** "Label: words" inside a triple's entry. */
export const FIELD = /^([A-Z][\w /'-]{1,28}):\s+(.*)$/;
/** A list sorting combos into a tier: "- Main (for the harbor): Beaconwood, Low Water". */
export const SORT_LIST = /^-\s*([A-Z]\w+)\s*(?:\(([^)]*)\))?:\s*(.+)$/;

/** The lists each color has under Solo Bounds. */
export const BUCKETS = ['max', 'wall', 'nature'];

/** @param {string} text */
const isSoloBounds = (text) => /^solo bounds$/i.test(text);
/** @param {Section} sec @param {string[]} names */
export const isColorSection = (sec, names) => isSoloBounds(sec.parent) && names.includes(sec.text);
/** @param {string} text */
export const isPairsHeading = (text) => /^pairs$/i.test(text);
/** @param {string} text */
export const isQuestionsHeading = (text) => /^open questions$/i.test(text);
/** @param {string} text */
export const isSixColorsHeading = (text) => /^the six colors$/i.test(text);
export { isSoloBounds };

/**
 * @param {Line} line
 * @param {RegExp} [regex]
 * @returns {Bullet | null}
 */
const asBullet = (line, regex = BULLET) => {
  const m = regex.exec(line.text);
  return m ? { line, marker: capture(m, 1), words: capture(m, 2) } : null;
};

/**
 * A color's list under Solo Bounds (`bucket`: max, wall, nature), and the line new bullets go after.
 * @param {Line[]} lines
 * @param {string} color
 * @param {string} bucket
 * @returns {ListSpot | null}
 */
export function findColorList(lines, color, bucket) {
  const inList = lines.filter((l) => !l.heading && l.section === color && isSoloBounds(l.h2) && l.label === bucket);
  const labelLine = inList.find((l) => l.isLabel);
  if (!labelLine) return null;
  const bullets = inList.filter((l) => !l.isLabel).map((l) => asBullet(l)).filter((b) => b !== null);
  return { bullets, after: (bullets.at(-1)?.line ?? labelLine).i };
}

/**
 * The note's first Pairs section: its heading and every "- **A + B:** ..." line in it, each
 * with its sub-bullets. Reading and changing pairs both start here, so they can't disagree.
 * @param {Line[]} lines
 * @returns {{ title: string, entries: PairEntry[] } | null}
 */
export function readPairSection(lines) {
  const start = lines.find((l) => l.heading && isPairsHeading(l.heading.text));
  if (!start) return null;
  /** @type {PairEntry[]} */
  const entries = [];
  /** @type {PairEntry | null} */
  let current = null;
  for (const line of lines.slice(start.i + 1)) {
    if (line.heading) break;
    const m = PAIR_LINE.exec(line.text);
    if (m) {
      current = { line, label: capture(m, 1), rest: capture(m, 2), details: [] };
      entries.push(current);
    } else if (current && line.text.trim()) {
      const bullet = asBullet(line, SUB_BULLET);
      if (bullet) current.details.push(bullet);
      else current = null;
    }
  }
  return { title: /** @type {{ text: string }} */ (start.heading).text, entries };
}

/**
 * A pair's own line under Pairs, however its colors are ordered.
 * @param {Line[]} lines
 * @param {string[]} colors
 * @returns {PairEntry | null}
 */
export function findPairLine(lines, colors) {
  const wanted = [...colors].sort().join();
  const sameColors = (/** @type {PairEntry} */ entry) => entry.label.split('+').map((c) => c.trim()).sort().join() === wanted;
  const matches = readPairSection(lines)?.entries.filter(sameColors) ?? [];
  const first = matches[0];
  if (!first) return null;
  // The reader shows the first definition and warns on duplicates. If two
  // definitions have the same wording, even a comparison cannot identify it.
  const wording = readVerdict(first.rest).rest;
  return matches.slice(1).some((e) => readVerdict(e.rest).rest === wording) ? null : first;
}

/**
 * A pair's sub-bullets, and the line new ones go after.
 * @param {Line[]} lines
 * @param {string[]} colors
 * @returns {ListSpot | null}
 */
export function findPairDetails(lines, colors) {
  const top = findPairLine(lines, colors);
  return top && { bullets: top.details, after: (top.details.at(-1)?.line ?? top.line).i };
}

/**
 * The bullets of a whole section, by heading. New ones go after the last, or after any words under the heading.
 * @param {Line[]} lines
 * @param {(text: string) => boolean} isIt
 * @returns {ListSpot | null}
 */
export function findSectionList(lines, isIt) {
  const start = lines.find((l) => l.heading && isIt(l.heading.text));
  if (!start) return null;
  /** @type {Bullet[]} */
  const bullets = [];
  let after = start.i;
  for (const line of lines.slice(start.i + 1)) {
    if (line.heading) break;
    const bullet = asBullet(line);
    if (bullet) {
      bullets.push(bullet);
      after = line.i;
    } else if (line.text.trim() && !bullets.length) {
      after = line.i;
    }
  }
  return { bullets, after };
}

/** A line in code reads as blank, so it's never rewritten as if it were words. */
/** @param {{ raw: string, text: string }} line */
export const safeToRewrite = (line) => line.raw === line.text;

/* ---------- advancement: the ladder and each character's milestones ---------- */

/**
 * The ten steps of the ladder, by what each one means. The names shown come from the numbered
 * list under "The Ladder" in the magic note; `fallback` is used if that list can't be read.
 * @typedef {{ key: string, fallback: string }} LadderStep
 * @type {LadderStep[]}
 */
export const LADDER = [
  { key: 'first color', fallback: 'Drink color one and grow its veins to the soft cap' },
  { key: 'second color', fallback: 'Drink color two and grow a second, separate system to the soft cap' },
  { key: 'first dual', fallback: 'Build a dual system that carries both colors' },
  { key: 'first consolidation', fallback: 'First consolidation' },
  { key: 'third color', fallback: 'Drink color three and grow its system' },
  { key: 'second dual', fallback: 'Build the second dual system' },
  { key: 'third dual', fallback: 'Build the third dual system' },
  { key: 'six systems', fallback: 'Learn to manage all six systems' },
  { key: 'tri system', fallback: 'Build the tri-color system' },
  { key: 'final consolidation', fallback: 'Final consolidation' },
];

/** Where a color's soft cap sits, as a rough percentage of its maximum. */
export const SOFT_CAP = 85;

/**
 * How grown the capillaries between two colors are, in order. A level with `ceiling` holds the
 * drinker back until they prune it.
 * @typedef {{ key: string, label: string, ceiling?: boolean }} CapillaryLevel
 * @type {CapillaryLevel[]}
 */
export const CAPILLARY_LEVELS = [
  { key: 'threading', label: 'Threading' },
  { key: 'weaving', label: 'Weaving' },
  { key: 'ideal', label: 'Ideal' },
  { key: 'overgrown', label: 'Overgrown', ceiling: true },
  { key: 'wildly overgrown', label: 'Wildly overgrown', ceiling: true },
];

export const isLadderHeading = (/** @type {string} */ text) => /^the ladder$/i.test(text);
export const isAdvancementHeading = (/** @type {string} */ text) => /^advancement$/i.test(text);
export const isScaleHeading = (/** @type {string} */ text) => /^scale$/i.test(text);

/**
 * How big things get at each tier, from the bullets under "Scale" in the magic note:
 * "- Maxed solo color: a whole pier." The words before the colon say which tier.
 * @typedef {{ solo: string | null, pair: string | null, triple: string | null }} Scale
 */

/** Which tier a Scale bullet's label is about. */
const SCALE_TIERS = /** @type {const} */ ([
  ['triple', /\b(triples?|three)\b/i],
  ['pair', /\b(pairs?|duals?|two)\b/i],
  ['solo', /\b(solo|single|one color)\b/i],
]);

/**
 * @param {Line[]} lines
 * @returns {Scale}
 */
export function readScale(lines) {
  /** @type {Scale} */
  const scale = { solo: null, pair: null, triple: null };
  const found = findSectionList(lines, isScaleHeading);
  for (const bullet of found?.bullets ?? []) {
    // An indented bullet is a note under the one above, not a tier of its own.
    if (/^\s/.test(bullet.marker)) continue;
    const m = /^(?:\*\*)?([^:*]+?)(?:\*\*)?\s*:(?:\*\*)?\s*(.+)$/.exec(bullet.words);
    if (!m) continue;
    const tier = SCALE_TIERS.find(([, re]) => re.test(capture(m, 1)));
    if (tier && !scale[tier[0]]) scale[tier[0]] = capture(m, 2).trim().replace(/[.;]$/, '');
  }
  return scale;
}

/** A step of the ladder as listed: "1. Drink color one…". Indented items are notes under a step. */
const NUMBERED = /^\d+[.)]\s+(.*)$/;

/**
 * The step names from the numbered list under "The Ladder", in order. Empty if there's no list.
 * @param {Line[]} lines
 * @returns {string[]}
 */
export function readLadderSteps(lines) {
  const start = lines.find((l) => l.heading && isLadderHeading(l.heading.text));
  if (!start) return [];
  /** @type {string[]} */
  const steps = [];
  for (const line of lines.slice(start.i + 1)) {
    if (line.heading) break;
    const m = NUMBERED.exec(line.text);
    if (m) steps.push(capture(m, 1).trim());
  }
  return steps;
}

/**
 * A top-level list item, however it's marked: "-", "*", "+" or "1.". Only dashes and the others
 * are read as milestones and abilities; a numbered one is flagged, so nothing is skipped silently.
 */
const TOP_BULLET = /^(?:[-*+]|\d+[.)])\s+\S/;

/** A milestone line: "- Day 412: Drank Red.", with "~" before or after "Day" for "around then". */
const DAY_LINE = /^[-*+]\s+(~?)\s*Day\s+(~?)\s*(\d+)\s*:\s*(.*)$/i;

/**
 * A milestone line, as written.
 * @typedef {object} MilestoneLine
 * @property {Line} line
 * @property {number} day
 * @property {boolean} approx  written with "~": around that day
 * @property {string} words     everything after "Day N:"
 */

/**
 * The milestones under a note's "Advancement" heading: its top-level bullets, down to the next
 * heading of the same level or higher. Bullets that don't start with a day come back as `odd`,
 * so the note can say they weren't read. Sub-bullets and other text are the writer's own.
 * @param {Line[]} lines
 * @returns {{ heading: Line, entries: MilestoneLine[], odd: Line[], after: number } | null}
 */
export function findAdvancement(lines) {
  const heading = lines.find((l) => l.heading && isAdvancementHeading(l.heading.text));
  if (!heading?.heading) return null;
  /** @type {MilestoneLine[]} */
  const entries = [];
  /** @type {Line[]} */
  const odd = [];
  let after = heading.i;
  for (const line of panelRows(lines, heading, isAbilitiesHeading)) {
    if (line.hidden || !TOP_BULLET.test(line.text)) continue;
    after = line.i;
    const m = DAY_LINE.exec(line.text);
    if (m && Number.isSafeInteger(Number(m[3]))) entries.push({ line, day: Number(m[3]), approx: Boolean(m[1] || m[2]), words: capture(m, 4).trim() });
    else odd.push(line);
  }
  return { heading, entries, odd, after };
}

/**
 * Where the first section under a matching heading starts and ends: from its heading down to
 * the next heading of the same level or higher. Found the same way as findAdvancement and
 * findAbilities find theirs, so it's always the section they read.
 * @param {Line[]} lines
 * @param {(text: string) => boolean} isIt
 * @returns {{ from: number, to: number } | null}  `to` is the first line after the section
 */
export function sectionSpan(lines, isIt) {
  const heading = lines.find((l) => l.heading && isIt(l.heading.text));
  if (!heading?.heading) return null;
  const level = heading.heading.level;
  const next = lines.find((l) => l.i > heading.i && l.heading && l.heading.level <= level);
  return { from: heading.i, to: next ? next.i : lines.length };
}

/**
 * The parts of a character's note that their page shows in its own panels instead of as prose:
 * the Advancement and Abilities sections.
 * @param {Line[]} lines
 */
export const panelSections = (lines) =>
  [sectionSpan(lines, isAdvancementHeading), sectionSpan(lines, isAbilitiesHeading)].filter((s) => s !== null);

/** Skip the other panel if nested, resuming at its next sibling.
 * @param {Line[]} lines @param {Line} heading @param {(text:string)=>boolean} other
 */
function* panelRows(lines, heading, other) {
  if (!heading.heading) return;
  const inner = sectionSpan(lines, other);
  for (const line of lines.slice(heading.i + 1)) {
    if (line.heading && line.heading.level <= heading.heading.level) break;
    if (inner && inner.from > heading.i && line.i >= inner.from && line.i < inner.to) continue;
    yield line;
  }
}

/* ---------- abilities ---------- */

export const isAbilitiesHeading = (/** @type {string} */ text) => /^abilities$/i.test(text);

/** What an ability needs from whoever uses it. See README "Abilities". */
export const ABILITY_NEEDS = /** @type {const} */ (['solo', 'seasoning', 'fused']);

/** "- Day 395: [[Thornwall]]. Their own take…", the day being optional. */
const ABILITY_LINE = /^[-*+]\s+(?:(~?)\s*Day\s+(~?)\s*(\d+)\s*:\s*)?\[\[([^\]]+)\]\](.*)$/i;

/** "  - Day 90: Around 30%. Barely any smoke now.", indented under an ability they list. */
const PROGRESS_LINE = /^\s+[-*+]\s+(~?)\s*Day\s+(~?)\s*(\d+)\s*:\s*(.*)$/i;

/** A level at the start of a progress note. What may follow it is the same as after a milestone. */
const PROGRESS_LEVEL = /^(?:(?:around|about|at\s+about|at)\s+(\d{1,3})\s*%|(?:at|reached)\s+(?:its\s+|the\s+)?soft\s+cap)(?=$|[.,;:!?)]|\s+[—–-]\s)/i;

/**
 * A level a progress note starts with, like "Around 30%." or "At soft cap.", and the words after it.
 * @param {string} words
 * @returns {{ level: number | null, softCap: boolean, rest: string }}
 */
export function readProgressLevel(words) {
  const m = PROGRESS_LEVEL.exec(words);
  if (!m) return { level: null, softCap: false, rest: words };
  return { level: m[1] === undefined ? SOFT_CAP : Number(m[1]), softCap: m[1] === undefined, rest: words.slice(m[0].length).replace(/^[.,;:!?]?\s*/, '') };
}

/**
 * A dated note on how someone's version of an ability has come along, indented under its line.
 * @typedef {object} ProgressLine
 * @property {Line} line
 * @property {number} day
 * @property {boolean} approx
 * @property {number | null} level  "Around 30%" or "At soft cap" at its start: their skill with the ability
 * @property {boolean} softCap  written as "At soft cap"
 * @property {string} rest  the words after the day, and after the level if there is one
 */

/**
 * An ability as a character lists it.
 * @typedef {object} AbilityLine
 * @property {Line} line
 * @property {number | null} day  null if no day is written
 * @property {boolean} approx
 * @property {string} link   what's inside the [[ ]]
 * @property {string} rest   what follows the link: the character's own version, not read
 * @property {ProgressLine[]} progress  dated notes indented under it, in the order written
 * @property {LearnedLine | null} learned  the "Learned:" note indented under it, if there is one
 */

/** How someone came to an ability, as a "Learned:" note can say it. */
export const LEARNED_WAYS = /** @type {const} */ (['taught', 'alone', 'heard', 'other']);
/** @typedef {typeof LEARNED_WAYS[number]} LearnedWay */

/** "  - Learned: Taught by [[Mira Fen]]. First tried Day 390. Three nights of practice first." */
const LEARNED_LINE = /^\s+[-*+]\s+Learned:\s*(.*)$/i;

/**
 * The "Learned:" note under an ability someone lists: how they came to it, who from, the day they
 * first tried it, and anything else about how it went.
 * @typedef {object} LearnedLine
 * @property {Line} line
 * @property {LearnedWay} way
 * @property {string | null} who  what's inside the [[ ]] for who taught them or who they heard of
 * @property {number | null} firstTried
 * @property {boolean} approx  the first try written with "~"
 * @property {string} rest  what's after those, as written
 */

/**
 * The words after "Learned:", read into their parts. A way it doesn't know is "other", with
 * everything kept as the rest.
 * @param {string} words
 * @returns {Omit<LearnedLine, 'line'>}
 */
export function readLearned(words) {
  let rest = words.trim();
  /** @type {LearnedWay} */
  let way = 'other';
  /** @type {string | null} */
  let who = null;
  const end = '(?:[.,;:!?]\\s*|\\s*$)';
  /** @type {[LearnedWay, RegExp][]} */
  const forms = [
    ['taught', new RegExp(`^taught(?:\\s+by\\s+\\[\\[([^\\]]+)\\]\\])?${end}`, 'i')],
    ['alone', new RegExp(`^worked\\s+it\\s+out\\s+alone${end}`, 'i')],
    ['heard', new RegExp(`^worked\\s+it\\s+out\\s+after\\s+hearing\\s+of\\s+(?:\\[\\[([^\\]]+)\\]\\]|someone)\\s+using\\s+it${end}`, 'i')],
  ];
  for (const [kind, form] of forms) {
    const m = form.exec(rest);
    if (!m) continue;
    way = kind;
    who = m[1] ?? null;
    rest = rest.slice(m[0].length);
    break;
  }
  const tried = new RegExp(`^first\\s+tried\\s+(~?)\\s*Day\\s+(~?)\\s*(\\d+)${end}`, 'i').exec(rest);
  const firstTried = tried && Number.isSafeInteger(Number(tried[3])) ? Number(tried[3]) : null;
  if (tried && firstTried !== null) rest = rest.slice(tried[0].length);
  return { way, who, firstTried, approx: Boolean(tried && firstTried !== null && (tried[1] || tried[2])), rest: rest.trim() };
}

/**
 * The words a "Learned:" note has after "Learned:", as the wiki writes them. Empty if there's
 * nothing to say.
 * @param {{ way: LearnedWay, who: string | null, firstTried: number | null, approx: boolean, rest: string }} learned
 */
export function learnedWords({ way, who, firstTried, approx, rest }) {
  const how = way === 'taught' ? (who ? `Taught by [[${who}]].` : 'Taught.')
    : way === 'alone' ? 'Worked it out alone.'
    : way === 'heard' ? `Worked it out after hearing of ${who ? `[[${who}]]` : 'someone'} using it.` : '';
  const tried = firstTried === null ? '' : `First tried ${approx ? '~' : ''}Day ${firstTried}.`;
  return [how, tried, rest.trim()].filter(Boolean).join(' ');
}

/**
 * The "Learned:" note directly under a listed ability, if there is one.
 * @param {Line[]} lines @param {string[]} raws @param {number} at
 * @returns {LearnedLine | null}
 */
function learnedUnder(lines, raws, at) {
  const under = lines.slice(at + 1, blockEnd(raws, at)).filter((l) => !l.hidden && /^\s+(?:[-*+]|\d+[.)])\s/.test(l.text));
  const indent = Math.min(...under.map((l) => l.text.search(/\S/)));
  for (const line of under) {
    if (line.text.search(/\S/) !== indent) continue;
    const m = LEARNED_LINE.exec(line.text);
    if (m) return { line, ...readLearned(capture(m, 1)) };
  }
  return null;
}

/**
 * The dated notes directly under a listed ability: list items at the first indent below it that
 * start with a day. Others under it are the writer's own notes.
 * @param {Line[]} lines @param {string[]} raws @param {number} at
 * @returns {ProgressLine[]}
 */
function progressUnder(lines, raws, at) {
  const under = lines.slice(at + 1, blockEnd(raws, at)).filter((l) => !l.hidden && /^\s+(?:[-*+]|\d+[.)])\s/.test(l.text));
  const indent = Math.min(...under.map((l) => l.text.search(/\S/)));
  /** @type {ProgressLine[]} */
  const out = [];
  for (const line of under) {
    if (line.text.search(/\S/) !== indent) continue;
    const m = PROGRESS_LINE.exec(line.text);
    if (!m || !Number.isSafeInteger(Number(m[3]))) continue;
    const { level, softCap, rest } = readProgressLevel(capture(m, 4).trim());
    out.push({ line, day: Number(m[3]), approx: Boolean(m[1] || m[2]), level, softCap, rest });
  }
  return out;
}

/**
 * The abilities listed under a character's "Abilities" heading. Each line starts with a link,
 * after the day if there is one. Lines that don't are returned as `odd`.
 * @param {Line[]} lines
 * @returns {{ entries: AbilityLine[], odd: Line[] }}
 */
export function findAbilities(lines) {
  /** @type {AbilityLine[]} */
  const entries = [];
  /** @type {Line[]} */
  const odd = [];
  const heading = lines.find((l) => l.heading && isAbilitiesHeading(l.heading.text));
  if (!heading?.heading) return { entries, odd };
  const raws = lines.map((l) => l.raw);
  for (const line of panelRows(lines, heading, isAdvancementHeading)) {
    if (line.hidden || !TOP_BULLET.test(line.text)) continue;
    const m = ABILITY_LINE.exec(line.text);
    if (!m || (m[3] !== undefined && !Number.isSafeInteger(Number(m[3])))) odd.push(line);
    else {
      // Strip separators without eating a signed quantity or leading decimal.
      const rest = capture(m, 5).replace(/^(?:\s|[.,;:](?!\d)|[—–-](?![.,]?\d))+/, '').trim();
      entries.push({ line, day: m[3] === undefined ? null : Number(m[3]), approx: Boolean(m[1] || m[2]), link: capture(m, 4), rest, progress: progressUnder(lines, raws, line.i), learned: learnedUnder(lines, raws, line.i) });
    }
  }
  return { entries, odd };
}

/* ---------- an ability note's own sections ---------- */

/** What an ability note can say about itself besides what it does, in the order the wiki writes them. */
export const ABILITY_PARTS = /** @type {const} */ (['Effects', 'Growth', 'Limitations']);
/** @typedef {typeof ABILITY_PARTS[number]} AbilityPart */

/**
 * Where a Growth line starts to apply: from `percent` up, or just above it for "Past soft cap".
 * @typedef {object} GrowthStage
 * @property {string | null} color  named at its start, for a seasoning ability's other color
 * @property {number} percent
 * @property {boolean} past
 * @property {string} label  as the wiki writes it, without the color: "Around 40%"
 * @property {string} rest   what it can do by then
 */

/**
 * How a Growth line starts, after any color: "At first", "Around 40%", "At soft cap" or "Past soft cap".
 * Each form gives its percent, whether it's past that, and its label.
 * @type {[string, (m: RegExpExecArray) => [number, boolean, string]][]}
 */
const STAGE_FORMS = [
  ['at\\s+(?:the\\s+)?(?:first|start|beginning)', () => [0, false, 'At first']],
  ['(?:around|about|at\\s+about|at)\\s+(\\d{1,3})\\s*%', (m) => [Number(m[2]), false, `Around ${Number(m[2])}%`]],
  ['(?:at|reached)\\s+(?:its\\s+|the\\s+)?soft\\s+cap', () => [SOFT_CAP, false, 'At soft cap']],
  ['(?:past|beyond|above)\\s+(?:its\\s+|the\\s+)?soft\\s+cap', () => [SOFT_CAP, true, 'Past soft cap']],
];

/**
 * One Growth line's words: the stage, and what the ability can do by then. Null if it doesn't
 * start with a stage.
 * @param {string} words  after the bullet
 * @param {string[]} names  the color names
 * @returns {GrowthStage | null}
 */
export function readGrowthStage(words, names) {
  const color = names.length ? `(?:(${colorPattern(names)})\\s+)?` : '()?';
  for (const [form, make] of STAGE_FORMS) {
    const m = new RegExp(`^${color}${form}\\s*:\\s*(.*)$`, 'i').exec(words.trim());
    if (!m) continue;
    const [percent, past, label] = make(m);
    const named = m[1] === undefined ? null : names.find((n) => n.toLowerCase() === m[1]?.toLowerCase()) ?? null;
    return { color: named, percent, past, label, rest: (m.at(-1) ?? '').trim() };
  }
  return null;
}

/** The words a Growth line starts with, as the wiki writes it. @param {Pick<GrowthStage, 'color' | 'label'>} stage */
export const stageWords = (stage) => stage.color ? `${stage.color} ${stage.label.toLowerCase()}` : stage.label;

/**
 * The first section of an ability note with this part's name, and the bullets at its top level.
 * @param {Line[]} lines
 * @param {AbilityPart} part
 * @returns {{ heading: Line, bullets: Line[], span: { from: number, to: number } } | null}
 */
export function findAbilityPart(lines, part) {
  const isIt = (/** @type {string} */ text) => text.trim().toLowerCase() === part.toLowerCase();
  const span = sectionSpan(lines, isIt);
  const heading = span && lines[span.from];
  if (!span || !heading) return null;
  const bullets = lines.slice(span.from + 1, span.to).filter((l) => !l.hidden && TOP_BULLET.test(l.text));
  return { heading, bullets, span };
}

/**
 * The stages under an ability note's Growth heading. Bullets that don't start with one are `odd`.
 * @param {Line[]} lines
 * @param {string[]} names
 * @returns {{ stages: (GrowthStage & { line: Line })[], odd: Line[] }}
 */
export function findGrowth(lines, names) {
  /** @type {(GrowthStage & { line: Line })[]} */
  const stages = [];
  /** @type {Line[]} */
  const odd = [];
  for (const line of findAbilityPart(lines, 'Growth')?.bullets ?? []) {
    const stage = /^[-*+]\s/.test(line.text) ? readGrowthStage(line.text.replace(/^[-*+]\s+/, ''), names) : null;
    if (stage) stages.push({ ...stage, line });
    else odd.push(line);
  }
  return { stages, odd };
}

/**
 * What one milestone says happened.
 * @typedef {{ kind: 'drank', color: string }
 *   | { kind: 'soft cap', color: string }
 *   | { kind: 'level', color: string, percent: number }
 *   | { kind: 'capillaries', colors: string[], level: string }
 *   | { kind: 'pruned', colors: string[] }
 *   | { kind: 'dual', colors: string[] }
 *   | { kind: 'consolidation', which: 'first' | 'final', phase: 'started' | 'finished' }
 *   | { kind: 'six systems' }
 *   | { kind: 'tri system' }} MilestoneEvent
 */

/**
 * Reads the start of a milestone's words: what happened. Whatever follows it is the writer's
 * own note and isn't read. Null if the words don't start with anything the wiki knows.
 * @param {string} words
 * @param {string[]} names  the color names
 * @returns {{ event: MilestoneEvent, rest: string } | null}
 */
export function readMilestone(words, names) {
  // A name with brackets or dots in it (for example from local settings) must match as written.
  const color = `(${colorPattern(names)})`;
  const pair = `${color}\\s*\\+\\s*${color}`;
  const levels = CAPILLARY_LEVELS.map((l) => l.key.replace(/ /g, '\\s+')).join('|');
  const canon = (/** @type {string} */ s) => names.find((n) => n.toLowerCase() === s.toLowerCase()) ?? s;
  /** What may follow what happened: the end, punctuation, or a dash before more words. */
  const end = '(?=$|[.,;:!?)]|\\s+[—–-]\\s)';
  /** @type {[string, (m: RegExpExecArray) => MilestoneEvent][]} */
  const forms = [
    [`drank\\s+${color}`, (m) => ({ kind: 'drank', color: canon(capture(m, 1)) })],
    [`${color}\\s+(?:at|reached)\\s+(?:its\\s+|the\\s+)?soft\\s+cap`, (m) => ({ kind: 'soft cap', color: canon(capture(m, 1)) })],
    [`${color}\\s+(?:around|about|at\\s+about|at)\\s+(\\d{1,3})\\s*%`, (m) => ({ kind: 'level', color: canon(capture(m, 1)), percent: Number(m[2]) })],
    [`${pair}\\s+capillaries\\s+(${levels})`, (m) => ({ kind: 'capillaries', colors: [canon(capture(m, 1)), canon(capture(m, 2))], level: capture(m, 3).toLowerCase().replace(/\s+/g, ' ') })],
    [`pruned\\s+(?:the\\s+)?${pair}\\s+capillaries`, (m) => ({ kind: 'pruned', colors: [canon(capture(m, 1)), canon(capture(m, 2))] })],
    [`built\\s+(?:the\\s+|a\\s+)?${pair}\\s+dual\\s+system`, (m) => ({ kind: 'dual', colors: [canon(capture(m, 1)), canon(capture(m, 2))] })],
    [`(started|finished)\\s+(?:the\\s+)?(first|final)\\s+consolidation`, (m) => ({
      kind: 'consolidation',
      phase: /** @type {'started' | 'finished'} */ (capture(m, 1).toLowerCase()),
      which: /** @type {'first' | 'final'} */ (capture(m, 2).toLowerCase()),
    })],
    [`managing\\s+all\\s+six\\s+systems`, () => ({ kind: 'six systems' })],
    [`built\\s+(?:the\\s+|a\\s+)?tri-?colou?r\\s+system`, () => ({ kind: 'tri system' })],
  ];
  for (const [form, make] of forms) {
    const m = new RegExp(`^${form}${end}`, 'i').exec(words);
    if (m) return { event: make(m), rest: words.slice(m[0].length).replace(/^[.,;:!?]?\s*/, '') };
  }
  return null;
}
