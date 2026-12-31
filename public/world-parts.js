// Pieces the pages built from the notes as data all draw with: links, chips and lists you can
// change in place. Nothing here is a page of its own.
import { bulletMenu, bulletTool, esc, encPath, noteUrl } from './shared.js';
import { world } from './data.js';
import { shortDate } from './calendar.js';

/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('../lib/types.js').From} From */
/** @typedef {{kind:'color', color:string, bucket:string}|{kind:'pair'|'triple',key:string}|{kind:'questions'}} List */

/** Magic-only templates run after the route or containing panel has checked availability. */
function magicData() {
  if (!world.magic) throw Error('Missing magic');
  return world.magic;
}

/** @param {string} name */
export const hex = (name) => magicData().hexes[name];

/**
 * Colors drawn as one shape, as a CSS background. Where two are fused they interlock evenly.
 * Before that the one drunk first leads, so its round end pushes into the next.
 * @param {(string | undefined)[]} colors  left to right. One the settings don’t know is grey.
 * @param {('fused'|'leads')[]} [joins]  one for each place two colors meet
 */
export function joined(colors, joins = []) {
  const known = colors.map(c => c ?? 'var(--surface)');
  if (known.length < 2) return known[0] ?? 'transparent';
  const wide = 60;
  const circle = (/** @type {string | undefined} */ color, /** @type {number} */ at, /** @type {number} */ top, /** @type {number} */ tall) =>
    `radial-gradient(circle closest-side, ${color} calc(100% - .5px), transparent) ${((at - wide / 2) / (100 - wide)) * 100}% ${top}% / ${wide}% ${tall}% no-repeat`;
  const part = 100 / known.length;
  const seams = known.slice(1).flatMap((right, i) => (joins[i] === 'leads'
    ? [circle(known[i], part * (i + 1), 50, 100)]
    : [circle(known[i], part * (i + 1), 0, 50), circle(right, part * (i + 1), 100, 50)]));
  return [...seams, `linear-gradient(90deg, ${known.map((c, i) => `${c} ${part * i}% ${part * (i + 1)}%`).join(', ')})`].join(', ');
}
/** @param {string} k */
export const pairByKey = (k) => magicData().pairs.find((p) => p.key === k);
/** @param {string} k */
export const tripleByKey = (k) => magicData().triples.find((t) => t.key === k);
/** @param {string} k */
export const colorByKey = (k) => magicData().colors.find((c) => c.key === k);
/** @param {string[]} list */
export const keyOf = (list) => [...list].sort((a, b) => magicData().names.indexOf(a) - magicData().names.indexOf(b)).join('+').toLowerCase();

/** @param {string} name */
export const chip = (name) => `<a class="hue-link" href="/colors/${name.toLowerCase()}" data-color="${esc(name.toLowerCase())}">${hue(name)}</a>`;

/** @param {string} name */
export const hue = (name) => `<span class="hue" style="--c:${esc(hex(name))}">${esc(name)}</span>`;

/** @param {string} key */
const statusOf = (key) => magicData().statuses.find((s) => s.key === key);
/** @param {string} key */
export const statusLabel = (key) => statusOf(key)?.label ?? key;

/** @param {From} from */
export const source = (from) => {
  const where = from.section ? `${from.title} › ${from.section}` : from.title;
  return `<a class="from" href="${esc(noteUrl(from.id, from.slug))}">${esc(where)}</a>`;
};
/** @param {From} from */
export const editUrl = (from) => `/edit/${encPath(from.id)}?at=${encodeURIComponent(from.slug ?? '')}`;

/** Each color with the fewest first letters that no other color starts with, for tight tables.
 * @returns {[string, string][]} */
export function colorInitials() {
  const names = magicData().names;
  return names.map((name) => {
    let size = 1;
    const shared = () => names.some((other) => other !== name && other.toLowerCase().startsWith(name.slice(0, size).toLowerCase()));
    // A space on the end wouldn't show, so "Red Gold" reads on to "Red G" beside "Red".
    while (size < name.length && (name[size - 1] === ' ' || shared())) size++;
    return [name, name.slice(0, size)];
  });
}

/* ---------- lists you can change in place ---------- */
/** Which list in which note, for the editor to change. Null when nothing can be changed.
 * @param {List} list */
export function listTarget(list) {
  if (!world.canEdit) return null;
  const triple = list.kind === 'triple' ? tripleByKey(list.key)?.source : undefined;
  return JSON.stringify(list.kind === 'triple' ? { ...list, id: triple?.id, section: triple?.section }
    : { ...list, id: magicData().system?.id });
}
export const bulletTools = ({ edit = 'Edit', remove = true } = {}) =>
  world.canEdit
    ? bulletMenu(bulletTool('data-bullet-edit', edit) + (remove ? bulletTool('data-bullet-remove', 'Delete') : ''))
    : '';

/**
 * How far along someone is with a color, pair or triple, furthest first. What each stage means
 * is in the README's "How advancement gets read".
 */
export const STAGES = {
  color: [['soft cap', 'At the soft cap'], ['growing', 'Growing toward it'], ['planned', 'Planned']],
  pair: [['fused', 'Fused: dual system built'], ['seasoning', 'Seasoning: both drunk, not fused yet'], ['planned', 'Planned']],
  triple: [['fused', 'Tri-color system built'], ['working', 'All three drunk'], ['planned', 'Planned']],
};

/** The step a character is on, as the magic note names it. */
/** @param {import('../lib/types.js').LadderState} now */
export function stepName(now) {
  if (now.complete) return 'At the top of the ladder';
  if (!now.step) return 'Not a drinker yet';
  return magicData().ladder.steps[now.step - 1] ?? `Step ${now.step}`;
}

/** Accept and reject for one pitched idea. Rejecting deletes your words, so it asks twice. */
/** @param {import('../lib/types.js').Pitch} p */
export function pitchButtons(p) {
  if (!world.canEdit) return '';
  return `<span class="pitch-actions" data-pitch data-id="${esc(p.from.id)}" data-section="${esc(p.color)}" data-raw="${esc(p.raw)}" data-clause="${esc(p.clause)}">
    <button type="button" class="pitch-button is-accept" data-pitch-accept>Accept</button>
    <button type="button" class="pitch-button" data-pitch-reject>Reject</button>
  </span>`;
}

/** @param {import('../lib/types.js').ComboBrief} x */
export const comboLink = (x) => `<a href="/combo/${esc(x.key)}" data-combo="${esc(x.key)}">${esc(x.name)}</a>`;
/* ---------- abilities ---------- */

/** What an ability needs, in words, with links to the colors or the combo. */
/** @param {import('../lib/types.js').Ability} a */
export function abilityNeeds(a) {
  const first = a.colors[0];
  if (!first) return 'No colors listed yet';
  if (a.needs === 'solo') return `${chip(first)} alone`;
  if (a.needs === 'seasoning') {
    const lead = a.ledBy ?? first;
    const other = a.colors.find((c) => c !== lead);
    // Its note may list only one color; that's warned about on the note, and must not break the page.
    return other ? `${chip(lead)} leading, seasoned with ${chip(other)}` : `${chip(lead)} leading, seasoned with a second color not listed yet`;
  }
  const combo = a.colors.length === 2 ? pairByKey(a.key) : tripleByKey(a.key);
  const colors = a.colors.map(chip).join('/');
  return combo ? `Fused, ${comboLink(combo)} (${colors})` : `Fused, ${colors}`;
}

/** The day an ability was picked up, as written. */
/** @param {import('../lib/types.js').AbilityUse} u */
export const abilityDay = (u) => (u.day === null ? '' : `${u.approx ? '~' : ''}Day ${u.day}${shortDate(u.day) ? `, ${shortDate(u.day)}` : ''}`);

/** The abilities that use exactly these colors, or every one touching a color. */
/** @param {string} key */
export const abilitiesWith = (key) => magicData().abilities.filter((a) => a.key === key);
/** @param {string} name */
export const abilitiesTouching = (name) => magicData().abilities.filter((a) => a.colors.includes(name));
/** Abilities under each of their themes, by name, with the ones that have none last. */
/** @param {import('../lib/types.js').Ability[]} list */
export const byTheme = (list) => [
  ...[...new Set(list.flatMap((a) => a.themes))].sort((a, b) => a.localeCompare(b)).map((theme) => ({ theme, list: list.filter((a) => a.themes.includes(theme)) })),
  { theme: '', list: list.filter((a) => !a.themes.length) },
].filter((group) => group.list.length > 0);

/** Colors joined up, as in Red + Blue, each one a link to its page. */
/** @param {string[]} colors */
export const chips = (colors) => colors.map(chip).join('<span class="plus">+</span>');
/** How many have drunk a color, and how many more are planned to. */
/** @param {Magic['colors'][number]} c */
export const heldBy = (c) => {
  const drunk = c.holders.filter((h) => h.stage !== 'planned').length;
  const planned = c.holders.length - drunk;
  if (!c.holders.length) return 'Nobody yet';
  return [drunk && `Drunk by ${drunk}`, planned && `${planned} planned`].filter(Boolean).join(' · ');
};

/* ---------- the review statuses, from the server's table ---------- */
const firstStatus = () => magicData().statuses.find((s) => s.first);
/** Pairs nobody has looked at yet. */
export const pairsToReview = () => world.magic?.pairs.filter((p) => p.status === firstStatus()?.key) ?? [];

/**
 * What goes under Needs fixing on Open items: each character with something that doesn't add up,
 * then anything else the magic notes disagree on. The sidebar's red count is the same number.
 * @param {Magic|null} magic
 */
export function needsFixingItems(magic) {
  if (!magic) return { people: [], other: [], count: 0 };
  const people = magic.people.filter((p) => p.problems.length);
  const theirs = new Set(magic.people.flatMap((p) => p.problems.map((pr) => `${p.title}: ${pr}`)));
  const other = magic.issues.filter((i) => !theirs.has(i));
  return { people, other, count: people.reduce((n, p) => n + p.problems.length, 0) + other.length };
}
