// Abilities: notes with Type: Ability, and what someone needs on the ladder to use one.
// An ability note says what it does and what it needs; how well a person does it comes from
// their own levels on that day, which the milestones already give.
import { keyFor, stateOn } from './ladder.js';
import { linkNames, parseLink } from './markdown.js';
import { ABILITY_NEEDS, SOFT_CAP, findAbilities, findGrowth, readLines, stageWords } from './noteshape.js';
import { asList, getProp, splitColors } from './props.js';

/** @typedef {import('./types.js').LadderState} LadderState */
/** @typedef {import('./types.js').Note} Note */

/**
 * What an ability note's properties say it needs, and anything wrong with them.
 * @param {Pick<Note, 'props'>} note
 * @param {string[]} names  the color names, in their usual order
 * @returns {{ colors: string[], needs: 'solo' | 'seasoning' | 'fused', ledBy: string | null, problems: string[] }}
 */
export function readAbility(note, names) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const colors = [];
  for (const part of splitColors(getProp(note.props, 'colors'))) {
    const name = names.find((n) => n.toLowerCase() === part.toLowerCase());
    if (!name) problems.push(`"${part}" under Colors isn’t one of the colors (${names.join(', ')}).`);
    else if (!colors.includes(name)) colors.push(name);
  }
  if (!colors.length) problems.push('Colors is empty, so nobody can be checked against this ability. List the colors it uses.');

  const written = String(getProp(note.props, 'needs') ?? '').trim().toLowerCase();
  // Left out, one color is solo and two or three are fused: the plain reading of a combo.
  const needs = /** @type {'solo' | 'seasoning' | 'fused'} */ (ABILITY_NEEDS.find((n) => n === written) ?? (colors.length > 1 ? 'fused' : 'solo'));
  if (written && !ABILITY_NEEDS.some((n) => n === written)) problems.push(`Needs says "${written}", but it can only be solo, seasoning or fused.`);
  if (colors.length) {
    if (needs === 'solo' && colors.length !== 1) problems.push(`Needs is solo, but Colors lists ${colors.length}. A solo ability uses one color.`);
    if (needs === 'seasoning' && colors.length !== 2) problems.push(`Needs is seasoning, which is one color seasoned with a second, but Colors lists ${colors.length}.`);
    if (needs === 'fused' && colors.length === 1) problems.push('Needs is fused, but Colors lists one color. Fused needs a pair or the triple.');
  }

  const leadWritten = String(getProp(note.props, 'led by') ?? '').trim();
  const ledBy = names.find((n) => n.toLowerCase() === leadWritten.toLowerCase()) ?? null;
  if (needs === 'seasoning' && !leadWritten) problems.push('A seasoning ability needs Led by: which of its two colors leads.');
  else if (leadWritten && !ledBy) problems.push(`Led by says "${leadWritten}", which isn’t one of the colors.`);
  else if (ledBy && !colors.includes(ledBy)) problems.push(`Led by is ${ledBy}, which isn’t under this ability’s Colors.`);
  else if (ledBy && needs !== 'seasoning') problems.push('Led by only matters for a seasoning ability, so it isn’t read here.');

  return { colors, needs, ledBy: needs === 'seasoning' ? ledBy : null, problems };
}

/**
 * What an ability deals with, like fire: one theme, several with commas, or a list. It only groups
 * abilities on a page, so there's nothing in it to get wrong.
 * @param {import('./types.js').Props} props
 * @returns {string[]}
 */
export const readThemes = (props) => asList(getProp(props, 'theme'))
  // Commas inside a [[link]] belong to it.
  .flatMap((written) => written.match(/(?:\[\[.*?\]\]|[^,])+/g) ?? [])
  .map((theme) => linkNames(theme).replace(/\s+/g, ' ').trim())
  .filter(Boolean);

/**
 * What keeps someone from an ability on the day `state` is for: the first reason, in words, and
 * everything it doesn't meet, as keys. Null if they can use it.
 * @param {{ colors: string[], needs: string, ledBy: string | null }} ability
 * @param {LadderState} state
 * @param {string[]} names  the color names, in their usual order
 * @returns {{ why: string, keys: string[], masked: string[] } | null}
 */
export function whyNot(ability, state, names) {
  const { colors, needs, ledBy } = ability;
  if (!colors.length) return null;
  const notDrunk = colors.filter((c) => !state.drunk.includes(c));
  const pair = colors.length === 2 ? state.pairs.find((p) => p.key === keyFor(names, colors)) : undefined;
  /** @type {{ why: string, keys: string[] }[]} */
  const unmet = [];
  if (notDrunk.length) {
    unmet.push({
      why: `${notDrunk.join(' and ')} ${notDrunk.length > 1 ? 'haven’t' : 'hasn’t'} been drunk yet`,
      keys: notDrunk.map((c) => `undrunk ${c}`),
    });
  }
  // Until both are drunk there's no telling who leads, so that isn't met either.
  if (needs === 'seasoning' && colors.length === 2 && ledBy && pair?.stage !== 'fused' && pair?.lead !== ledBy) {
    unmet.push({ why: `it’s led by ${ledBy}, but ${pair?.lead} leads for them until the ${colors.join(' + ')} pair is fused`, keys: ['lead'] });
  }
  if (needs === 'fused' && colors.length === 2 && pair?.stage !== 'fused') {
    unmet.push({ why: `the ${colors.join(' + ')} dual system isn’t built yet`, keys: ['dual'] });
  }
  if (needs === 'fused' && colors.length === 3 && state.triple?.stage !== 'fused') {
    unmet.push({ why: 'the tri-color system isn’t built yet', keys: ['tri'] });
  }
  const [first, ...rest] = unmet;
  return first ? { ...first, masked: rest.flatMap((u) => u.keys) } : null;
}

/**
 * What an ability needs to be checked: the parts of an Ability that matter here.
 * @typedef {{ id: string, title: string, colors: string[], needs: string, ledBy: string | null }} AbilityRule
 */

/**
 * A character's Abilities section, each line matched to its ability note and checked against
 * their plan and their climb on its day. The page's warnings and the ability form's refusals
 * both come from here, so they always agree.
 * @param {string} body  the note without its properties
 * @param {{ resolve: (target: string) => string | null, abilityOf: (id: string) => AbilityRule | undefined, held: string[], milestones: import('./types.js').Milestone[], names: string[] }} how
 * @returns {import('./types.js').Checked & { problems: string[], lines: { entry: import('./noteshape.js').AbilityLine, target: string, display: string, ability: AbilityRule | undefined }[] }}
 */
export function checkAbilities(body, { resolve, abilityOf, held, milestones, names }) {
  const { entries, odd } = findAbilities(readLines(body));
  /** @type {import('./types.js').Problem[]} */
  const found = odd.map(line => {
    const words = line.text.replace(/^[-*+]\s+/, '');
    const day = /^~?\s*Day\s+~?\s*(\d+):/i.exec(words);
    const text = day && !Number.isSafeInteger(Number(day[1]))
      ? `Abilities: the day in “${words}” is too large to read exactly.`
      : `Abilities: “${words}” doesn’t start with a link to an ability.`;
    return { text, keys: [`unread ability ${words}`] };
  });
  /** @type {string[]} */
  const masked = [];
  const seen = new Set();
  const lines = entries.map((entry) => {
    const link = parseLink(entry.link);
    const id = resolve(link.target);
    const ability = id ? abilityOf(id) : undefined;
    const at = entry.day === null ? 'Abilities' : `Abilities, Day ${entry.day}`;
    // A link to a note not written yet is a placeholder: it shows under Notes to write instead.
    if (id && !ability) found.push({ text: `${at}: ${link.display} isn’t an ability note. Give that note Type: Ability.`, keys: [`not ability ${id}`] });
    // An ability is picked up once; how it grows goes in its line, not a second one.
    if (ability) {
      const about = (/** @type {string} */ key) => `ability ${ability.id}: ${key}`;
      const blocked = whyNot(ability, stateOn(milestones, entry.day ?? Infinity, names), names);
      const unplanned = ability.colors.filter((c) => !held.includes(c));
      if (seen.has(ability.id)) {
        found.push({ text: `${at}: ${ability.title} is already listed. Put how it changed under the first one, as a dated note indented below it.`, keys: [about('twice')] });
        for (const key of blocked?.keys ?? []) masked.push(about(key));
      } else if (unplanned.length) {
        found.push({
          text: `${at}: ${ability.title} uses ${unplanned.join(' and ')}, which ${unplanned.length > 1 ? 'aren’t' : 'isn’t'} under Colors.`,
          keys: unplanned.map((c) => about(`unplanned ${c}`)),
        });
        for (const key of blocked?.keys ?? []) masked.push(about(key));
      } else if (blocked) {
        found.push({
          text: `${at}: ${ability.title} can’t be used ${entry.day === null ? 'yet, as far as their milestones go' : 'by then'}: ${blocked.why}.`,
          keys: blocked.keys.map(about),
        });
      }
      for (const key of blocked?.masked ?? []) masked.push(about(key));
      for (const problem of progressProblems(ability, entry, about, (day) => whyNot(ability, stateOn(milestones, day, names), names))) found.push(problem);
      const tried = entry.learned?.firstTried ?? null;
      if (tried !== null) {
        const at = `Abilities, Day ${tried}`;
        const undrunk = ability.colors.filter((c) => !stateOn(milestones, tried, names).drunk.includes(c));
        if (entry.day !== null && tried > entry.day) {
          found.push({ text: `${at}: they first tried ${ability.title} after the day they learned it, Day ${entry.day}.`, keys: [about('tried late')] });
        } else if (undrunk.length) {
          found.push({ text: `${at}: they first tried ${ability.title} before drinking ${undrunk.join(' and ')}.`, keys: [about('tried undrunk')] });
        }
      }
      seen.add(ability.id);
    }
    return { entry, target: link.target, display: link.display, ability };
  });
  return { found, masked, problems: found.map((p) => p.text), lines };
}

/**
 * What's wrong with the dated notes under someone's ability: one from before they picked it up,
 * one from a day the ladder says they couldn't use it yet (which catches an ability with no day
 * of its own), or a level that's never reached.
 * @param {AbilityRule} ability
 * @param {import('./noteshape.js').AbilityLine} entry
 * @param {(key: string) => string} about  makes a problem key for this ability
 * @param {(day: number) => { why: string } | null} blockedOn  why they couldn't use it that day
 * @returns {import('./types.js').Problem[]}
 */
function progressProblems(ability, entry, about, blockedOn) {
  /** @type {import('./types.js').Problem[]} */
  const found = [];
  for (const p of entry.progress) {
    const at = `Abilities, Day ${p.day}`;
    if (entry.day !== null && p.day < entry.day) {
      found.push({ text: `${at}: that note on ${ability.title} comes before they picked it up on Day ${entry.day}.`, keys: [about('progress early')] });
    } else {
      const blocked = blockedOn(p.day);
      if (blocked) found.push({ text: `${at}: that note on ${ability.title} is from before they could use it: ${blocked.why}.`, keys: [about('progress blocked')] });
    }
    if (p.level !== null && p.level >= 100) found.push({ text: `${at}: ${ability.title} at 100% is never quite reached.`, keys: [about('full level')] });
  }
  return found;
}

/**
 * Someone's own skill with an ability on a day, apart from how strong their colors are: 0% when
 * they picked it up, then the latest level written in their dated notes under it. Skill doesn't
 * grow at any set rate, so nothing is guessed between notes. `since` is the day it was written.
 * @param {{ day: number | null, progress: { day: number, level: number | null }[] }} entry
 * @param {number} day  may be Infinity: as far as written
 * @returns {{ level: number | null, since: number | null }}
 */
export function ownLevel(entry, day) {
  const points = entry.progress.flatMap((p) => p.level === null ? [] : [{ day: p.day, level: p.level }]);
  if (entry.day !== null) points.unshift({ day: entry.day, level: 0 });
  // Same-day notes count in the order written, so the last one on a day wins.
  const last = points.map((p, i) => ({ ...p, i })).filter((p) => p.day <= day).sort((a, b) => a.day - b.day || a.i - b.i).at(-1);
  return last ? { level: last.level, since: last.day } : { level: null, since: null };
}

/**
 * Their level in each of an ability's colors on the day they picked it up, from their milestones:
 * how strong they were overall when they learned it. Empty if it has no day.
 * @param {{ colors: string[] }} ability
 * @param {{ day: number | null }} entry
 * @param {import('./types.js').Milestone[]} milestones
 * @param {string[]} names
 * @returns {{ color: string, level: number | null }[]}
 */
export function learnedAt(ability, entry, milestones, names) {
  if (entry.day === null) return [];
  const state = stateOn(milestones, entry.day, names);
  return ability.colors.map((color) => {
    const held = state.colors.find((c) => c.name === color);
    return { color, level: held ? Math.max(held.level ?? 0, held.softCap ? SOFT_CAP : 0) : null };
  });
}

/**
 * Which Growth stage someone has reached. Stages that don't name a color follow their own level
 * with the ability. A stage naming one of its colors follows their level in that color, like what a
 * seasoning does as that color grows. Only the ones with stages written come back: their own
 * level first, then each color in the ability's order.
 * @param {{ colors: string[], growth: (import('./noteshape.js').GrowthStage & { html?: string })[] }} ability
 * @param {import('./types.js').LadderState} state  theirs, on the day
 * @param {number | null} own  their own level with the ability that day
 * @returns {import('./types.js').GrowthNow[]}
 */
export function growthOn(ability, state, own) {
  return [null, ...ability.colors].flatMap((color) => {
    const stages = ability.growth.filter((s) => s.color === color);
    if (!stages.length) return [];
    const held = color === null ? undefined : state.colors.find((c) => c.name === color);
    const level = color === null ? own : held ? Math.max(held.level ?? 0, held.softCap ? SOFT_CAP : 0) : null;
    const reached = level === null ? [] : stages.filter((s) => s.past ? level > s.percent : level >= s.percent);
    const stage = reached.reduce((best, s) => !best || s.percent > best.percent || (s.percent === best.percent && s.past && !best.past) ? s : best, /** @type {(typeof stages)[number] | null} */ (null));
    return [{ color, level, stage: stage && { label: stage.label, html: stage.html ?? '' } }];
  });
}

/**
 * An ability note's Growth stages, and what's wrong with them for its page.
 * @param {string} body
 * @param {{ colors: string[], needs: string, ledBy: string | null }} ability
 * @param {string[]} names
 * @returns {{ growth: import('./noteshape.js').GrowthStage[], problems: string[] }}
 */
export function readGrowth(body, ability, names) {
  const { stages, odd } = findGrowth(readLines(body), names);
  const problems = odd.map((line) => `Growth: “${line.text.replace(/^\S+\s+/, '')}” doesn’t start with a stage, like “At first:”, “Around 40%:”, “At soft cap:” or “Past soft cap:”.`);
  /** @type {import('./noteshape.js').GrowthStage[]} */
  const growth = [];
  for (const { line, ...stage } of stages) {
    if (stage.percent >= 100) problems.push(`Growth: “${stageWords(stage)}” is never quite reached.`);
    else if (stage.color && !ability.colors.includes(stage.color)) problems.push(`Growth: “${stageWords(stage)}” names ${stage.color}, which this ability doesn’t use.`);
    else growth.push(stage);
  }
  return { growth, problems };
}

/**
 * What an ability does, in short: the first paragraph of its note before any section, for pages
 * that list it without showing the whole note. Empty if it starts with something else.
 * @param {string} body
 * @returns {string}
 */
export function summaryOf(body) {
  /** @type {string[]} */
  const words = [];
  for (const line of readLines(body)) {
    if (line.heading) {
      // A title at the top isn't what it does. Any other heading ends the opening.
      if (line.heading.level === 1 && !words.length) continue;
      break;
    }
    if (line.hidden) break;
    if (!line.text.trim()) {
      if (words.length) break;
      continue;
    }
    // A list, quote or table isn't a sentence to show on its own.
    if (!words.length && /^\s*(?:[-*+>|]|\d+[.)])\s?/.test(line.text)) break;
    words.push(line.text.trim());
  }
  return words.join(' ');
}

/**
 * The abilities someone could pick up, for the form that adds one: each ability that only uses
 * colors in their plan, whether they could use it as far as their milestones go (and if not, why),
 * and the first day they could have. Abilities using a color outside their plan aren't offered.
 * @param {AbilityRule[]} abilities
 * @param {string[]} held  their planned colors
 * @param {import('./types.js').Milestone[]} milestones
 * @param {string[]} names
 * @returns {import('./types.js').AbilityChoice[]}
 */
export function abilityChoices(abilities, held, milestones, names) {
  const days = [...new Set(milestones.map((m) => m.day))].sort((a, b) => a - b);
  const now = stateOn(milestones, Infinity, names);
  return abilities.filter((a) => a.colors.length && a.colors.every((c) => held.includes(c))).map((a) => {
    const blocked = whyNot(a, now, names);
    // The first day on which nothing stood in the way. Before it, it was never usable.
    const from = blocked ? null : days.find((day) => !whyNot(a, stateOn(milestones, day, names), names)) ?? null;
    return { id: a.id, blocked: blocked ? blocked.why : null, from };
  });
}
