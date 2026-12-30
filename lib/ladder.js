// A character's climb up the ladder: the milestones under "Advancement" in their note, where
// that puts them on any given day, and anything out of order. Nothing here refuses a milestone:
// some out-of-order events may be plot points, so they're only flagged.
import { attachedBlock } from './targets.js';
import { CAPILLARY_LEVELS, MOST_COLORS, SOFT_CAP, findAdvancement, readLines, readMilestone } from './noteshape.js';

/** @typedef {import('./noteshape.js').MilestoneEvent} MilestoneEvent */
/** @typedef {import('./types.js').Milestone} Milestone */
/** @typedef {Milestone & { words: string }} ParsedMilestone */
/** @typedef {import('./types.js').LadderState} LadderState */
/** @typedef {import('./types.js').ColorProgress} ColorProgress */
/** @typedef {import('./types.js').PairProgress} PairProgress */

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const ordinal = (/** @type {number} */ i) => ORDINALS[i] ?? `number ${i + 1}`;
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

/**
 * The colors' canonical key for a pair or triple, as used everywhere else: "red+purple".
 * @param {string[]} names
 * @param {string[]} colors
 */
export const keyFor = (names, colors) =>
  [...colors].sort((a, b) => names.indexOf(a) - names.indexOf(b)).map((c) => c.toLowerCase()).join('+');

/** Stable sort keeps the written order for same-day milestones.
 * @template {Milestone} T
 * @param {T[]} list */
const byDay = list => list.toSorted((a, b) => a.day - b.day);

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
export function advancementProblems(milestones, planned, names) {
  /** @type {import('./types.js').Problem[]} */
  const found = [];
  /** @type {string[]} */
  const masked = [];
  const warn = (/** @type {Milestone} */ m, /** @type {string} */ text, /** @type {string[]} */ ...keys) =>
    found.push({ text: `Advancement, Day ${m.day}: ${text}`, keys });
  milestones.forEach((m, i) => {
    const before = milestones[i - 1];
    if (before && m.day < before.day) warn(m, `comes after Day ${before.day} in the list. Milestones are read in day order, so check which is right.`, 'order');
  });

  /** @type {string[]} */
  const drunk = [];
  const softCapped = new Set();
  /** @type {Map<string, string>} */
  const capillaries = new Map();
  const duals = new Set();
  let firstDone = false;
  /** @type {Set<string>} */
  const finished = new Set();
  const plannedSoFar = () => drunk.filter((c) => planned.includes(c)).length;
  let sixSystems = false;
  let triSystem = false;
  const both = (/** @type {Milestone} */ m, /** @type {string[]} */ colors) => {
    if (colors[0] === colors[1]) {
      warn(m, `a pair needs two different colors, not ${colors[0]} twice.`, `same twice ${colors[0]}`);
      return false;
    }
    const missing = colors.filter((c) => !drunk.includes(c));
    if (missing.length) warn(m, `${missing.join(' and ')} ${missing.length > 1 ? 'haven’t' : 'hasn’t'} been drunk yet by then.`, ...missing.map((c) => `undrunk ${c}`));
    return true;
  };

  for (const m of byDay(milestones)) {
    if (m.kind === 'drank') {
      if (drunk.includes(m.color)) {
        warn(m, `${m.color} was already drunk. A repeat dose does nothing.`, `repeat ${m.color}`);
        continue;
      }
      const unplanned = `unplanned ${m.color}`;
      const place = `place ${m.color}`;
      // Its place can't be known while it, or one drunk before it, is missing from Colors.
      if (!planned.includes(m.color) || drunk.some((c) => !planned.includes(c))) masked.push(place);
      if (drunk.length >= MOST_COLORS) {
        warn(m, `that’s a fourth color, but the ladder stops at three.`, 'fourth');
        if (!planned.includes(m.color)) masked.push(unplanned);
        else if (planned[plannedSoFar()] !== m.color) masked.push(place);
      }
      else if (!planned.includes(m.color)) warn(m, `${m.color} isn’t under Colors in this note’s properties. Add it to Colors first.`, unplanned);
      // Counted among planned colors only, so one unplanned drink isn't blamed twice.
      else if (planned[plannedSoFar()] !== m.color) warn(m, `${m.color} is drunk ${ordinal(plannedSoFar())}, but Colors lists it ${ordinal(planned.indexOf(m.color))}. Change the order in Colors first.`, place);
      if (drunk.length === 1 && !softCapped.has(drunk[0])) warn(m, `${m.color} is drunk before ${drunk[0]} reached its soft cap. The aversion stops anyone drinking again before then.`, 'second early');
      if (drunk.length === 2 && !firstDone) warn(m, `${m.color} is drunk before the first consolidation is finished. A third system shouldn’t fit yet.`, 'third early');
      drunk.push(m.color);
    } else if (m.kind === 'soft cap' || m.kind === 'level') {
      if (!drunk.includes(m.color)) warn(m, `${m.color} hasn’t been drunk yet by then.`, `undrunk ${m.color}`);
      if (m.kind === 'soft cap') softCapped.add(m.color);
      if (m.kind === 'level' && m.percent >= 100) warn(m, `100% is never quite reached.`, `full ${m.color}`);
    } else if (m.kind === 'capillaries' || m.kind === 'pruned') {
      if (!both(m, m.colors)) continue;
      const key = keyFor(names, m.colors);
      if (m.kind === 'pruned' && !ceilingLevels.has(capillaries.get(key) ?? '')) warn(m, `the ${m.colors.join(' + ')} capillaries weren’t overgrown, so there was nothing to prune.`, `nothing to prune ${key}`);
      capillaries.set(key, m.kind === 'pruned' ? 'ideal' : m.level);
    } else if (m.kind === 'dual') {
      if (!both(m, m.colors)) continue;
      const key = keyFor(names, m.colors);
      if (duals.has(key)) warn(m, `the ${m.colors.join(' + ')} dual system was already built.`, `built ${key}`);
      const level = capillaries.get(key);
      if (level && ceilingLevels.has(level)) warn(m, `the ${m.colors.join(' + ')} capillaries are still ${level}. They need pruning before the dual system can be built.`, `overgrown ${key}`);
      const unCapped = m.colors.filter((c) => drunk.includes(c) && !softCapped.has(c));
      if (unCapped.length) warn(m, `${unCapped.join(' and ')} ${unCapped.length > 1 ? 'haven’t' : 'hasn’t'} reached the soft cap yet.`, ...unCapped.map((c) => `uncapped ${c}`));
      // Not being drunk is all that's said about a color, though it can't be at its soft cap either.
      for (const c of m.colors) if (!drunk.includes(c) && !softCapped.has(c)) masked.push(`uncapped ${c}`);
      duals.add(key);
    } else if (m.kind === 'consolidation') {
      if (m.which === 'first' && !duals.size) warn(m, `the first consolidation comes after the first dual system is built.`, 'first without dual');
      if (m.which === 'final' && !triSystem) warn(m, `the final consolidation comes after the tri-color system is built.`, 'final without tri');
      if (m.phase === 'started' && finished.has(m.which)) warn(m, `the ${m.which} consolidation was already finished, so it can’t start again.`, `restarted ${m.which}`);
      if (m.phase === 'finished') finished.add(m.which);
      if (m.which === 'first' && m.phase === 'finished') firstDone = true;
    } else if (m.kind === 'six systems') {
      if (duals.size < 3) warn(m, `managing all six systems needs all three dual systems built first.`, 'six without duals');
      sixSystems = true;
    } else if (m.kind === 'tri system') {
      if (!sixSystems) warn(m, `the tri-color system comes after managing all six systems.`, 'tri without six');
      triSystem = true;
    }
  }
  return { found, masked };
}
