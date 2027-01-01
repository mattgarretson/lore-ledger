// A character's climb up the ladder: the milestones under "Advancement" in their note, where
// that puts them on any given day, and anything out of order. Nothing here refuses a milestone:
// some out-of-order events may be plot points, so they're only flagged.
import { byDay, climbProblems, keyFor } from '../public/ladder-rules.js';
import { attachedBlock } from './targets.js';
import { CAPILLARY_LEVELS, MOST_COLORS, SOFT_CAP, findAdvancement, readLines, readMilestone } from './noteshape.js';

export { keyFor };

/** @typedef {import('./noteshape.js').MilestoneEvent} MilestoneEvent */
/** @typedef {import('./types.js').Milestone} Milestone */
/** @typedef {Milestone & { words: string }} ParsedMilestone */
/** @typedef {import('./types.js').LadderState} LadderState */
/** @typedef {import('./types.js').ColorProgress} ColorProgress */
/** @typedef {import('./types.js').PairProgress} PairProgress */

const ceilingLevels = new Set(CAPILLARY_LEVELS.filter((l) => l.ceiling).map((l) => l.key));

/**
 * Reads a note's milestones, in the order written, and says which lines couldn't be read.
 * @param {string} body  the note without its properties
 * @param {string[]} names  the color names
 * @returns {{ milestones: ParsedMilestone[], unread: string[] }}
 */
export function readAdvancement(body, names) {
  const found = findAdvancement(readLines(body));
  const lines = body.split(/\r?\n/);
  if (!found) return { milestones: [], unread: [] };
  /** @type {ParsedMilestone[]} */
  const milestones = [];
  const unread = found.odd.map((l) => l.text.replace(/^-\s+/, '').trim());
  for (const entry of found.entries) {
    const read = readMilestone(entry.words, names);
    if (!read) {
      unread.push(entry.line.text.replace(/^-\s+/, '').trim());
      continue;
    }
    milestones.push({ day: entry.day, approx: entry.approx, ...read.event, words: entry.words, note: read.rest, raw: entry.line.raw, line: entry.line.i, section: entry.line.section, block: attachedBlock(lines, entry.line.i) });
  }
  return { milestones, unread };
}

/** The same events drive both the current state and every step on the chart. */
class Progress {
  /** @type {string[]} */
  drunk = [];
  /** @type {Set<string>} */
  softCapped = new Set();
  /** @type {Set<string>} */
  duals = new Set();
  /** @type {Record<'first' | 'final', 'started' | 'finished' | null>} */
  consolidation = { first: null, final: null };
  sixSystems = false;
  triSystem = false;
  dualCount = 0;

  /** @param {string[]} names */
  constructor(names) {
    this.names = names;
  }

  /** Count a dual only once both colors have been drunk, even if the
   * milestones were entered out of sequence. @param {Milestone} m */
  advance(m) {
    if (m.kind === 'drank' && !this.drunk.includes(m.color)) {
      for (const other of this.drunk) {
        if (this.duals.has(keyFor(this.names, [other, m.color]))) this.dualCount++;
      }
      this.drunk.push(m.color);
    } else if (m.kind === 'soft cap') this.softCapped.add(m.color);
    else if (m.kind === 'dual') {
      const key = keyFor(this.names, m.colors);
      if (this.duals.has(key)) return;
      this.duals.add(key);
      if (new Set(m.colors).size === 2 && m.colors.every(c => this.drunk.includes(c))) this.dualCount++;
    } else if (m.kind === 'consolidation') {
      // Once finished, a stray "started" is flagged but can't undo it.
      if (this.consolidation[m.which] !== 'finished') this.consolidation[m.which] = m.phase;
    } else if (m.kind === 'six systems') this.sixSystems = true;
    else if (m.kind === 'tri system') this.triSystem = true;
  }

  /** @param {number} index */
  capped(index) {
    const color = this.drunk[index];
    return color !== undefined && this.softCapped.has(color);
  }

  // Out-of-order events still count toward the furthest step reached.
  get step() {
    if (this.triSystem) return 10;
    if (this.sixSystems) return 9;
    if (this.dualCount >= 3) return 8;
    if (this.dualCount >= 2) return 7;
    if (this.capped(2)) return 6;
    if (this.consolidation.first === 'finished') return 5;
    if (this.dualCount >= 1) return 4;
    if (this.capped(1)) return 3;
    return Math.min(this.drunk.length, 2);
  }
}

/** Advance in time order, return the annotated rows in note order.
 * @param {ParsedMilestone[]} milestones @param {string[]} names */
export function milestoneSteps(milestones, names) {
  const progress = new Progress(names);
  const rows = milestones.map(m => ({ ...m, step: 0 }));
  for (const row of byDay(rows)) {
    progress.advance(row);
    row.step = progress.step;
  }
  return rows;
}

/**
 * A color's rough level on a day: a straight line between the points known about it (0% when
 * drunk, the soft cap when reached, any "around N%"). After the last point it stays put.
 * @param {{ day: number, percent: number }[]} points  in day order
 * @param {number} day
 * @returns {{ level: number | null, exact: boolean }}
 */
export function levelOn(points, day) {
  const last = points.findLast((p) => p.day <= day);
  if (!last) return { level: null, exact: false };
  const next = points.find((p) => p.day > day);
  if (last.day === day || !next) return { level: last.percent, exact: last.day === day };
  const share = (day - last.day) / (next.day - last.day);
  return { level: Math.round(last.percent + (next.percent - last.percent) * share), exact: false };
}

/**
 * Where a character stands on `day`, from their milestones up to and including it.
 * `day` may be Infinity: as far as written.
 * @param {Milestone[]} milestones
 * @param {number} day
 * @param {string[]} names  the color names, in their usual order
 * @returns {LadderState}
 */
export function stateOn(milestones, day, names) {
  const all = byDay(milestones);
  const progress = new Progress(names);
  /** @type {Map<string, { day: number, percent: number }[]>} */
  const points = new Map();
  /** @type {Map<string, string>} */
  const capillaries = new Map();

  // Points for the level estimate come from every milestone, so a later one can be leaned toward.
  // Only the first drink counts as 0%: a repeat dose does nothing, so it mustn't reset the bar.
  const drankAlready = new Set();
  for (const m of all) {
    if (m.kind !== 'drank' && m.kind !== 'soft cap' && m.kind !== 'level') continue;
    if (m.kind === 'drank') {
      if (drankAlready.has(m.color)) continue;
      drankAlready.add(m.color);
    }
    const percent = m.kind === 'drank' ? 0 : m.kind === 'soft cap' ? SOFT_CAP : m.percent;
    if (!points.has(m.color)) points.set(m.color, []);
    points.get(m.color)?.push({ day: m.day, percent });
  }
  for (const m of all) {
    if (m.day > day) break;
    progress.advance(m);
    if (m.kind === 'capillaries') capillaries.set(keyFor(names, m.colors), m.level);
    else if (m.kind === 'pruned') capillaries.set(keyFor(names, m.colors), 'ideal');
  }
  const { drunk, softCapped, duals, consolidation, sixSystems, triSystem, step } = progress;

  /** @type {ColorProgress[]} */
  const colors = drunk.map((name) => {
    const drankOn = all.find((m) => m.kind === 'drank' && m.color === name)?.day ?? null;
    const { level, exact } = levelOn(points.get(name) ?? [], day);
    return { name, drankOn, softCap: softCapped.has(name), level, exact };
  });
  /** @type {PairProgress[]} */
  const pairs = [];
  drunk.forEach((a, i) => {
    for (const b of drunk.slice(i + 1)) {
      const key = keyFor(names, [a, b]);
      const level = capillaries.get(key) ?? null;
      const fused = duals.has(key);
      pairs.push({ key, colors: [a, b], stage: fused ? 'fused' : 'seasoning', lead: a, capillaries: level, atCeiling: !fused && level !== null && ceilingLevels.has(level) });
    }
  });
  const triple = drunk.length >= MOST_COLORS ? { key: keyFor(names, drunk.slice(0, MOST_COLORS)), stage: triSystem ? 'fused' : 'working' } : null;

  const complete = consolidation.final === 'finished';

  // Ready for another color: the aversion lifts at color one's soft cap and after the first consolidation.
  const ready = (drunk.length === 0) || (drunk.length === 1 && progress.capped(0)) || (drunk.length === 2 && consolidation.first === 'finished');

  return {
    day,
    step,
    complete,
    drunk,
    colors,
    pairs,
    triple: triple && { key: triple.key, stage: /** @type {'working' | 'fused'} */ (triple.stage) },
    consolidating: consolidation.first === 'started' ? 'first' : consolidation.final === 'started' ? 'final' : null,
    sixSystems,
    ready: ready && drunk.length < MOST_COLORS,
    atCeiling: pairs.some((p) => p.atCeiling),
  };
}

/** What the ladder allows, for the rules the browser shares. */
const RULES = { mostColors: MOST_COLORS, ceilings: CAPILLARY_LEVELS.filter((l) => l.ceiling).map((l) => l.key) };

/**
 * Everything out of order or impossible in a character's milestones, in plain words.
 * @param {Milestone[]} milestones  in the order written
 * @param {string[]} planned  their Colors property, in drinking order
 * @param {string[]} names
 * @returns {string[]}
 */
export const checkAdvancement = (milestones, planned, names) => advancementProblems(milestones, planned, names).found.map((p) => p.text);

/**
 * The same, with what each problem is, so a save can tell a new one from an old one reworded.
 * @param {Milestone[]} milestones  in the order written
 * @param {string[]} planned
 * @param {string[]} names
 * @returns {import('./types.js').Checked}
 */
export const advancementProblems = (milestones, planned, names) => climbProblems(milestones, planned, names, RULES);
