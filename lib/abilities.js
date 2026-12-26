// Abilities: notes with Type: Ability, and what someone needs on the ladder to use one.
// An ability note says what it does and what it needs; how well a person does it comes from
// their own levels on that day, which the milestones already give.
import { keyFor, stateOn } from './ladder.js';
import { linkNames, parseLink } from './markdown.js';
import { ABILITY_NEEDS, findAbilities, readLines } from './noteshape.js';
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
        found.push({ text: `${at}: ${ability.title} is already listed. Put how it changed in the first line instead.`, keys: [about('twice')] });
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
      seen.add(ability.id);
    }
    return { entry, target: link.target, display: link.display, ability };
  });
  return { found, masked, problems: found.map((p) => p.text), lines };
}
