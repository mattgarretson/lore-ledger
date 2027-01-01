// The rules of the climb, in one place: the server checks every save against them, and the milestone
// form uses the same check to offer only what can happen next. So the form can't offer something the
// save would then refuse. Nothing here may use Node or the page.

/** @typedef {import('../lib/noteshape.js').MilestoneEvent} MilestoneEvent */
/** @typedef {MilestoneEvent & { day: number }} DatedEvent */
/** @typedef {import('../lib/types.js').Checked} Checked */
/** `ceilings` are the capillary levels that need pruning. @typedef {{ mostColors: number, ceilings: string[] }} Rules */

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const ordinal = (/** @type {number} */ i) => ORDINALS[i] ?? `number ${i + 1}`;

/**
 * The colors' canonical key for a pair or triple, as used everywhere else: "red+purple".
 * @param {string[]} names
 * @param {string[]} colors
 */
export const keyFor = (names, colors) =>
  [...colors].sort((a, b) => names.indexOf(a) - names.indexOf(b)).map((c) => c.toLowerCase()).join('+');

/** Stable sort keeps the written order for same-day milestones.
 * @template {{ day: number }} T
 * @param {T[]} list */
export const byDay = list => list.toSorted((a, b) => a.day - b.day);

/**
 * Everything out of order or impossible in a character's milestones, and what each problem is.
 * @param {DatedEvent[]} milestones  in the order written
 * @param {string[]} planned  their Colors property, in drinking order
 * @param {string[]} names
 * @param {Rules} rules
 * @returns {Checked}
 */
export function climbProblems(milestones, planned, names, rules) {
  const ceilingLevels = new Set(rules.ceilings);
  /** @type {import('../lib/types.js').Problem[]} */
  const found = [];
  /** @type {string[]} */
  const masked = [];
  const warn = (/** @type {DatedEvent} */ m, /** @type {string} */ text, /** @type {string[]} */ ...keys) =>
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
  const both = (/** @type {DatedEvent} */ m, /** @type {string[]} */ colors) => {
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
      if (drunk.length >= rules.mostColors) {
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

/**
 * The problems that weren't there before. Matched by what's wrong, never by the words or the day:
 * partly fixing a problem rewords it, and can show the one that was behind it, and moving it changes
 * its day. None of those is new.
 * @param {Checked} was @param {Checked} now
 */
export function newProblems(was, now) {
  const old = [...was.found.flatMap((p) => p.keys), ...was.masked];
  return now.found.filter((problem) => {
    let isNew = false;
    for (const key of problem.keys) {
      const at = old.indexOf(key);
      if (at === -1) isNew = true;
      else old.splice(at, 1);
    }
    return isNew;
  });
}

/** Whether two milestones say the same thing happened, levels aside. @param {string[]} names @param {MilestoneEvent} a @param {MilestoneEvent} b */
function sameThing(names, a, b) {
  const words = (/** @type {MilestoneEvent} */ m) => [m.kind, 'color' in m ? m.color : '', 'colors' in m ? keyFor(names, m.colors) : '', m.kind === 'consolidation' ? `${m.which} ${m.phase}` : ''].join('|');
  return words(a) === words(b);
}

/** The colors they'd started by a day, in the order they drank them.
 * @param {DatedEvent[]} milestones @param {number} day */
export const drunkBy = (milestones, day) =>
  [...new Set(byDay(milestones).flatMap((m) => m.kind === 'drank' && m.day <= day ? [m.color] : []))];

/**
 * A climb, and the milestone in it that's being changed, if one is.
 * @typedef {{ milestones: DatedEvent[], planned: string[], names: string[], rules: Rules, levels: string[], original?: DatedEvent | null }} Climb
 */

/**
 * Why something can't happen on a day, in plain words, or null if it can. Besides what a save would
 * refuse, this turns down what's allowed but says nothing: reaching the same soft cap twice,
 * finishing what hasn't started, or growing capillaries a pair no longer has.
 * @param {Climb} climb @param {MilestoneEvent} event @param {number} day
 * @returns {string | null}
 */
export function whyNotThen({ milestones, planned, names, rules, original }, event, day) {
  const others = milestones.filter((m) => m !== original);
  const next = { ...event, day };
  const at = original?.day === day ? milestones.indexOf(original) : others.findLastIndex((m) => m.day <= day) + 1;
  // Where it goes in the list is the save's business, so being out of order isn't held against it.
  const check = (/** @type {DatedEvent[]} */ list) => {
    const { found, masked } = climbProblems(list, planned, names, rules);
    return { found: found.filter((p) => !p.keys.includes('order')), masked };
  };
  const [problem] = newProblems(check(milestones), check(others.toSpliced(at, 0, next)));
  if (problem) return problem.text.replace(/^Advancement, /, '');
  // What it already says can stay, whatever the day.
  if (original && sameThing(names, original, event)) return null;
  const said = `Day ${day}: `;
  /** @param {(m: DatedEvent) => boolean} test */
  const already = (test) => others.some(test);
  if (event.kind === 'soft cap' && already((m) => m.kind === 'soft cap' && m.color === event.color)) return `${said}${event.color}’s soft cap is already in their milestones.`;
  if ((event.kind === 'six systems' || event.kind === 'tri system') && already((m) => m.kind === event.kind)) return `${said}that’s already in their milestones.`;
  if (event.kind === 'consolidation') {
    const { which, phase } = event;
    if (already((m) => m.kind === 'consolidation' && m.which === which && m.phase === phase)) return `${said}the ${which} consolidation has already ${phase}.`;
    if (phase === 'finished' && !already((m) => m.kind === 'consolidation' && m.which === which && m.phase === 'started' && m.day <= day)) return `${said}the ${which} consolidation hasn’t started yet by then.`;
  }
  if (event.kind === 'capillaries' || event.kind === 'pruned') {
    const key = keyFor(names, event.colors);
    if (already((m) => m.kind === 'dual' && m.day <= day && keyFor(names, m.colors) === key)) return `${said}the ${event.colors.join(' + ')} dual system was already built by then.`;
  }
  return null;
}

/**
 * Every milestone that could happen on a day. A rough power level stands for all of them.
 * @param {Climb} climb @param {number} day
 * @returns {MilestoneEvent[]}
 */
export function possibleOn(climb, day) {
  const drunk = drunkBy(climb.milestones.filter((m) => m !== climb.original), day);
  const pairs = drunk.flatMap((a, i) => drunk.slice(i + 1).map((b) => /** @type {[string, string]} */ ([a, b])));
  /** @type {MilestoneEvent[]} */
  const all = [
    ...climb.planned.map((color) => /** @type {const} */ ({ kind: 'drank', color })),
    ...drunk.map((color) => /** @type {const} */ ({ kind: 'soft cap', color })),
    ...drunk.map((color) => /** @type {const} */ ({ kind: 'level', color, percent: 50 })),
    ...pairs.flatMap((colors) => climb.levels.map((level) => /** @type {const} */ ({ kind: 'capillaries', colors, level }))),
    ...pairs.map((colors) => /** @type {const} */ ({ kind: 'pruned', colors })),
    ...pairs.map((colors) => /** @type {const} */ ({ kind: 'dual', colors })),
    ...(/** @type {const} */ (['first', 'final'])).flatMap((which) => (/** @type {const} */ (['started', 'finished'])).map((phase) => /** @type {const} */ ({ kind: 'consolidation', which, phase }))),
    { kind: 'six systems' },
    { kind: 'tri system' },
  ];
  return all.filter((event) => whyNotThen(climb, event, day) === null);
}
