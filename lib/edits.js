// Every way a page can change a note. Each one goes through vault.editFile(), which handles
// saving one at a time and undo, and answers with a { status } that lib/actions.js turns into
// a reply. Each works from the file as it is right now and touches only what it was asked to.
import path from 'node:path';
import { changeAbilities, changeBullet, changeMilestones, changeNoteLine, pairFieldsProblem, setPairFieldsLine, setPairStatusLine } from './bullets.js';
import { currentTargets } from './targets.js';
import { parseLink } from './markdown.js';
import { nameProblem, readSourceFile } from './files.js';
import { BUCKETS, MOST_COLORS, PAIR_STATUSES, findAbilities, findPairLine, readLines, readMilestone, readVerdict } from './noteshape.js';
import { getProp, isCharacter, newNoteText, splitColors, splitFrontmatter, withColorsProp } from './props.js';
import { checkAbilities, readAbility } from './abilities.js';
import { advancementProblems, readAdvancement } from './ladder.js';
import { changeTask } from './tasks.js';
import { decideWallLine, pitchesIn, settlePitch as settlePitchIn } from './walls.js';
import { isWikiData } from './wikidata.js';

/** @typedef {import('./vault.js').Vault} Vault */
/** @typedef {import('./types.js').EditResult} EditResult */
/** @typedef {import('./types.js').Magic} Magic */
/** @typedef {import('./types.js').PairStatus} PairStatus */
/** @typedef {import('./bullets.js').ListTarget} ListTarget */
/** @typedef {import('./bullets.js').PairFields} PairFields */

/** @param {Vault} vault */
const colorNames = (vault) => Object.keys(vault.config.colorWords || {});
/** Color names match however they're capitalised. @param {string} a @param {string} b */
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * A line of a note, short enough to name it in a list of changes.
 * @param {string | null | undefined} text
 */
function shorten(text) {
  const plain = String(text ?? '').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '').replace(/\s+/g, ' ').trim();
  return plain.length > 70 ? `${plain.slice(0, 70).replace(/\s+\S*$/, '')}…` : plain;
}

/**
 * @param {string} action
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} text
 */
function bulletLabel(action, raw, text) {
  if (action === 'remove') return `Deleted: ${shorten(raw)}`;
  if (action === 'edit') return `Edited: ${shorten(text)}`;
  return `Added: ${shorten(text)}`;
}

/**
 * Changes just the part of a note under its properties. `change` gets the body and returns a new one, or { body, ...extra }, or null.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} label
 * @param {(body: string) => string | ({ body: string } & import('./types.js').EditLocation) | null} change
 * @param {boolean} [characterOnly]
 * @returns {Promise<EditResult>}
 */
function rewriteBody(vault, id, label, change, characterOnly = false) {
  return vault.editFile(id, label, (current) => {
    const { body, props, error } = splitFrontmatter(current.text);
    const character = isCharacter({ type: getProp(props, 'type') });
    if (error) return { status: 'unreadable' };
    if (characterOnly && !character) return { status: 'gone' };
    const head = current.text.slice(0, current.text.length - body.length);
    const out = change(body);
    if (out === null) return null;
    const { body: next, ...extra } = typeof out === 'string' ? { body: out } : out;
    const text = head + next;
    // Removing a first item can turn two thematic breaks into frontmatter.
    if (splitFrontmatter(text).body !== next) return null;
    if (character && text !== current.text) {
      const refusal = refuseIfBroken(vault, current.text, text);
      if (refusal) return refusal;
    }
    return { text, ...extra };
  });
}

/**
 * Everything wrong with a character's climb and their abilities, as their note's text stands:
 * the same list their page warns about, with what each problem is.
 * @param {Vault} vault
 * @param {string} text  the whole note
 * @returns {import('./types.js').Checked}
 */
function characterProblems(vault, text) {
  const names = colorNames(vault);
  const { props, body } = splitFrontmatter(text);
  /** @type {string[]} */
  const held = [];
  for (const part of splitColors(getProp(props, 'colors'))) {
    const name = names.find((n) => same(n, part));
    if (name && !held.includes(name)) held.push(name);
  }
  const { milestones, unread } = readAdvancement(body, names);
  const abilities = vault.magic?.abilities ?? [];
  const own = checkAbilities(body, { resolve: (t) => vault.resolveId(t), abilityOf: (id) => abilities.find((a) => a.id === id), held, milestones, names });
  const climb = advancementProblems(milestones, held, names);
  const unreadable = unread.map((line) => ({
    text: `Advancement: “${line}” isn’t a readable milestone.`,
    keys: [`unread milestone ${line}`],
  }));
  return { found: [...climb.found, ...unreadable, ...own.found], masked: [...climb.masked, ...own.masked] };
}

/**
 * What a change would newly break in a character's climb or abilities. A note that's already
 * wrong can still be edited: only problems this change adds are counted, so a save is never
 * refused for something that was there before it.
 * @param {Vault} vault
 * @param {string} before
 * @param {string} after
 * @returns {import('./types.js').EditOutcome}  a refusal, or null if nothing new breaks
 */
function refuseIfBroken(vault, before, after) {
  // Matched by what's wrong, never by the words or the day. Partly fixing a problem rewords it,
  // and can show the one that was behind it; moving it changes its day. None of those is new.
  const was = characterProblems(vault, before);
  const old = [...was.found.flatMap((p) => p.keys), ...was.masked];
  /** @type {string[]} */
  const added = [];
  for (const problem of characterProblems(vault, after).found) {
    let isNew = false;
    for (const key of problem.keys) {
      const at = old.indexOf(key);
      if (at === -1) isNew = true;
      else old.splice(at, 1);
    }
    if (isNew) added.push(problem.text.replace(/^(Advancement|Abilities), /, ''));
  }
  return added.length ? { status: 'breaks-ladder', problems: added } : null;
}

/**
 * The raw text of a note, always fresh from disk. Null if there's no such note or file.
 * @param {Vault} vault
 * @param {string} id
 * @returns {Promise<import('./types.js').SourceView | null>}
 */
export async function readSource(vault, id) {
  const note = vault.notes.get(id);
  if (!note) return null;
  const current = await readSourceFile(path.join(vault.root, note.path));
  return current && { id, title: note.title, path: note.path, rev: current.rev, text: current.text };
}

/**
 * Save a note, but only if the file is still the version the editor started
 * from (`rev`). If something else changed it, nothing is written and the caller
 * gets the other version back. Only notes the scan found can ever be written.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} text
 * @param {string} rev
 * @returns {Promise<EditResult>}
 */
export async function writeSource(vault, id, text, rev) {
  const next = text.replace(/\r\n?/g, '\n');
  const result = await vault.editFile(id, 'Edited the note', (current) => {
    // Already says exactly this, e.g. a repeat save after a lost response.
    if (current.text === next) return { text: next };
    if (current.rev !== rev) return { status: 'conflict', rev: current.rev, text: current.text };
    return { text: next };
  }, { allowBase: true });
  return result.status === 'saved' ? { ...result, warnings: vault.notes.get(id)?.warnings ?? [] } : result;
}

/**
 * Mark a checkbox done, don't care or open again, and/or set its review notes.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} raw
 * @param {'done' | 'drop' | 'reopen' | 'note'} action
 * @param {string | undefined} notes
 * @param {string} scope
 * @param {string[] | undefined} expectedNotes
 * @returns {Promise<EditResult>}
 */
export async function updateTask(vault, id, raw, action, notes, scope, expectedNotes) {
  if (notes?.includes('%%')) return { status: 'has-comment' };
  if (action === 'note' && notes === undefined) return { status: 'changed' };
  const label = { done: 'Marked done', drop: 'Moved to don’t care', reopen: 'Reopened', note: 'Added review notes' }[action];
  return rewriteBody(vault, id, `${label}: ${shorten(raw)}`, (body) => changeTask(body, raw, action, notes, scope, expectedNotes, (text) => currentTargets(vault, id, text)));
}

/**
 * Swap one wall line. A line that ends up with nothing left in it goes.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} section
 * @param {string} raw
 * @param {string | null} next
 * @param {string} label
 * @returns {Promise<EditResult>}
 */
async function rewriteWallLine(vault, id, section, raw, next, label) {
  if (hasRivals(vault)) return { status: 'two-magic-notes' };
  if (next === null || vault.magic?.system?.id !== id) return { status: 'changed' };
  const wall = /** @type {const} */ ({ kind: 'color', color: section, bucket: 'wall' });
  return rewriteBody(vault, id, label, (body) =>
    changeBullet(body, wall, next ? 'edit' : 'remove', raw, next, (source) => currentTargets(vault, id, source)));
}

/**
 * Pick the colors for a wall line that says "is a combo".
 * @param {Vault} vault
 * @param {string} id
 * @param {string} section
 * @param {string} raw
 * @param {string[]} colors
 * @returns {Promise<EditResult>}
 */
export async function decideCombo(vault, id, section, raw, colors) {
  const names = colorNames(vault);
  if (vault.notes.get(id)?.isBase ?? true) return { status: 'gone' };
  const sizeOk = colors.length >= 2 && colors.length <= MOST_COLORS;
  const valid = sizeOk && new Set(colors).size === colors.length && colors.every((c) => names.includes(c));
  if (!valid || !colors.includes(section)) return { status: 'bad-colors' };
  const ordered = [section, ...names.filter((n) => n !== section && colors.includes(n))];
  const label = `Set ${ordered.join(' + ')} on: ${shorten(raw)}`;
  return rewriteWallLine(vault, id, section, raw, decideWallLine(raw, section, names, ordered), label);
}

/**
 * Accept or reject one idea inside a wall line's "(Pitch: ...)".
 * @param {Vault} vault
 * @param {string} id
 * @param {string} section
 * @param {string} raw
 * @param {string} clause
 * @param {boolean} accept
 * @returns {Promise<EditResult>}
 */
export async function settlePitch(vault, id, section, raw, clause, accept) {
  const ideas = pitchesIn(raw, section, colorNames(vault));
  if (!clause || ideas.filter((idea) => idea.clause === clause).length !== 1 || raw.split(clause).length !== 2) return { status: 'changed' };
  const label = `${accept ? 'Accepted' : 'Rejected'} a pitch: ${shorten(clause)}`;
  return rewriteWallLine(vault, id, section, raw, settlePitchIn(raw, clause, accept), label);
}

/**
 * With two magic notes there's no telling which one a change is meant for.
 * @param {Vault} vault
 */
const hasRivals = (vault) => Boolean(vault.magic?.rivals.length);

/**
 * Which note a list the wiki builds pages from lives in, and how to find it there.
 * @param {Magic} magic
 * @param {Record<string, unknown>} list  as the page sent it
 * @returns {{ id: string | undefined, target: ListTarget } | null}
 */
function locateList(magic, list) {
  if (list.kind === 'color') {
    if (typeof list.color !== 'string' || typeof list.bucket !== 'string' || !BUCKETS.includes(list.bucket)) return null;
    const id = magic.colors.find((c) => c.name === list.color)?.source?.id;
    return { id, target: { kind: 'color', color: list.color, bucket: list.bucket } };
  }
  if (list.kind === 'pair') {
    const pair = magic.pairs.find((p) => p.key === list.key);
    return { id: pair?.source.id, target: { kind: 'pair', colors: pair?.colors ?? [] } };
  }
  if (list.kind === 'triple') {
    const triple = magic.triples.find((t) => t.key === list.key);
    return { id: triple?.source.id, target: { kind: 'triple', section: triple?.source.section } };
  }
  if (list.kind === 'questions') return { id: magic.system?.id, target: { kind: 'questions' } };
  return null;
}

/**
 * Add, edit or remove a bullet in one of the lists the wiki builds pages from.
 * @param {Vault} vault
 * @param {Record<string, unknown>} list
 * @param {string} action
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} text
 * @returns {Promise<EditResult>}
 */
export async function editBullet(vault, list, action, raw, text) {
  if (!vault.magic) return { status: 'gone' };
  const place = locateList(vault.magic, list);
  if (!place) return { status: 'bad-request' };
  // Checked second, as a triple in a note of its own is still in no doubt.
  if (!place.id) return { status: hasRivals(vault) ? 'two-magic-notes' : 'gone' };
  if (place.id !== list.id || (place.target.kind === 'triple' && place.target.section !== list.section)) return { status: 'changed' };
  if (text?.includes('%%')) return { status: 'has-comment' };
  const { id, target } = place;
  return rewriteBody(vault, id, bulletLabel(action, raw, text), (body) =>
    changeBullet(body, target, action, raw, text, (source) => currentTargets(vault, id, source)));
}

/**
 * Add, edit or remove a bullet in any note, by the line it's on.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} action
 * @param {number} line
 * @param {string} raw
 * @param {string | undefined} text
 * @param {string} scope
 * @param {string | undefined} block
 * @returns {Promise<EditResult>}
 */
export async function editNoteLine(vault, id, action, line, raw, text, scope, block) {
  if (text?.includes('%%')) return { status: 'has-comment' };
  return rewriteBody(vault, id, bulletLabel(action, raw, text), (body) => {
    const targets = currentTargets(vault, id, body);
    const out = changeNoteLine(body, action, line, raw, text, scope, block, targets);
    if (!out || action === 'remove') return out;
    const saved = currentTargets(vault, id, out.body).get(out.line);
    // The next box in a run of additions must follow this item even if
    // another edit shifts the lines between the PUT and the page read.
    const original = [...targets.values()].find(t => t.scope === scope);
    if (!saved?.safe || !original) return null;
    const parent = action === 'under' ? original.at : original.parent;
    const end = action === 'edit' ? original.end : out.line + 1;
    return saved.parent === parent && saved.end === end ? { ...out, scope: saved.scope } : null;
  });
}

/**
 * Change what a pair is called and how it's described.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} key
 * @param {string} expected
 * @param {PairFields} fields
 * @returns {Promise<EditResult>}
 */
export async function setPairFields(vault, id, key, expected, fields) {
  const pair = vault.magic?.pairs.find((p) => p.key === key);
  if (!pair) return { status: hasRivals(vault) ? 'two-magic-notes' : 'gone' };
  if (id !== pair.source.id) return { status: 'changed' };
  if (Object.values(fields).some((s) => s?.includes('%%'))) return { status: 'has-comment' };
  const problem = pairFieldsProblem(fields);
  if (problem) return { status: 'bad-fields', problem };
  return rewriteBody(vault, pair.source.id, `Reworded ${pair.colors.join(' + ')}`, (body) => {
    const current = findPairLine(readLines(body), pair.colors);
    // The description form doesn't touch the verdict, so a newer verdict can stay.
    if (!current || readVerdict(current.line.raw).rest !== readVerdict(expected).rest) return null;
    return setPairFieldsLine(body, pair.colors, fields);
  });
}

/**
 * Record a review verdict on a pair, at the end of its line in the note.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} key
 * @param {string} expected
 * @param {string} status  one of PAIR_STATUSES, already checked by lib/actions.js
 * @param {string} note
 * @returns {Promise<EditResult>}
 */
export async function setPairStatus(vault, id, key, expected, status, note) {
  const pair = vault.magic?.pairs.find((p) => p.key === key);
  if (!pair) return { status: hasRivals(vault) ? 'two-magic-notes' : 'gone' };
  if (id !== pair.source.id) return { status: 'changed' };
  if (note.includes('%%')) return { status: 'has-comment' };
  const { done } = /** @type {PairStatus} */ (PAIR_STATUSES.find((s) => s.key === status));
  /** @param {string} body @returns {import('./types.js').PairRewrite | null} */
  const update = (body) => {
    const current = findPairLine(readLines(body), pair.colors);
    if (!current || current.line.raw !== expected) return null;
    const next = setPairStatusLine(body, pair.colors, status, note);
    if (next === null) return null;
    const raw = next.split('\n')[current.line.i];
    return raw ? { body: next, raw } : null;
  };
  return rewriteBody(vault, pair.source.id, `${pair.colors.join(' + ')} ${done}`, update);
}

/**
 * Add or remove one color on a character, changing only that line of the properties.
 * @param {Vault} vault
 * @param {string} id
 * @param {string} color
 * @param {boolean} on
 * @returns {Promise<EditResult>}
 */
export async function setColor(vault, id, color, on) {
  const note = vault.notes.get(id);
  if (!note || note.isBase) return { status: 'gone' };
  const names = colorNames(vault);
  if (!names.includes(color)) return { status: 'bad-color' };
  return vault.editFile(id, `${on ? 'Gave' : 'Took away'} ${color}`, (current) => {
    const { props, error } = splitFrontmatter(current.text);
    if (error) return { status: 'unreadable' };
    if (!isCharacter({ type: getProp(props, 'type') })) return { status: 'gone' };
    const parts = splitColors(getProp(props, 'colors'));
    if (parts.some((p) => same(p, color)) === on) return { text: current.text };
    if (on && parts.filter((p) => names.some((n) => same(n, p))).length >= MOST_COLORS) return { status: 'full' };
    // Colors are listed in the order they're drunk, so a new one goes last. Anything
    // unrecognised stays where it is, so its warning still shows.
    const list = on ? [...parts, color] : parts.filter((p) => !same(p, color));
    const next = withColorsProp(current.text, list);
    if (next === null) return { status: 'unreadable' };
    return refuseIfBroken(vault, current.text, next) ?? { text: next };
  });
}

/**
 * Add, change or remove a milestone under a character's Advancement heading. What it says must
 * read as a milestone, so the wiki never writes a line it can't read back.
 * @param {Vault} vault
 * @param {string} id
 * @param {import('./bullets.js').MilestoneChange} change
 * @returns {Promise<EditResult>}
 */
export async function editMilestone(vault, id, change) {
  const note = vault.notes.get(id);
  if (!note || note.isBase) return { status: 'gone' };
  const names = colorNames(vault);
  let commentary = '';
  if (change.action !== 'remove') {
    const { day, words } = change;
    if (!Number.isSafeInteger(day) || /** @type {number} */ (day) < 0) return { status: 'bad-day' };
    // An unpaired %% would hide everything after it in Obsidian.
    if (String(words ?? '').includes('%%')) return { status: 'has-comment' };
    const parsed = readMilestone(String(words ?? ''), names);
    if (!parsed) return { status: 'bad-milestone' };
    commentary = parsed.rest;
  }
  const what = change.action === 'remove' ? shorten(change.raw) : `Day ${change.day}: ${shorten(change.words)}`;
  const label = { add: 'Added a milestone', edit: 'Changed a milestone', remove: 'Removed a milestone' }[change.action];
  // The climb has rules (soft cap before the next color, colors as planned, steps in order), so
  // a milestone that breaks one isn't written. Lines typed in Obsidian can't be stopped, and
  // are flagged instead.
  return rewriteBody(vault, id, `${label}: ${what}`, (body) => changeMilestones(body, change, commentary), true);
}

/**
 * Put a character's colors in a new order: the order they're drunk in. `colors` must be the
 * same colors they already have, so a change made elsewhere in the meantime isn't undone.
 * @param {Vault} vault
 * @param {string} id
 * @param {string[]} colors
 * @param {string[]} expected
 * @returns {Promise<EditResult>}
 */
export async function orderColors(vault, id, colors, expected) {
  const note = vault.notes.get(id);
  if (!note || note.isBase) return { status: 'gone' };
  const names = colorNames(vault);
  if (new Set(colors).size !== colors.length || !colors.every((c) => names.includes(c))) return { status: 'bad-color' };
  return vault.editFile(id, `Put colors in order: ${colors.join(', ')}`, (current) => {
    const { props, error } = splitFrontmatter(current.text);
    if (error) return { status: 'unreadable' };
    if (!isCharacter({ type: getProp(props, 'type') })) return { status: 'gone' };
    const parts = splitColors(getProp(props, 'colors'));
    const known = parts.filter((p) => names.some((n) => same(n, p)));
    const sameSet = known.length === colors.length && colors.every((c) => known.some((p) => same(p, c)));
    if (!sameSet || expected.length !== known.length || !expected.every((c, i) => known[i] !== undefined && same(c, known[i]))) return null;
    if (colors.every((c, i) => known[i] !== undefined && same(c, known[i]))) return { text: current.text };
    // Unrecognised entries keep their warning, after the real colors.
    const list = [...colors, ...parts.filter((p) => !known.includes(p))];
    const next = withColorsProp(current.text, list);
    if (next === null) return { status: 'unreadable' };
    return refuseIfBroken(vault, current.text, next) ?? { text: next };
  });
}

/**
 * Add, change or remove an ability under a character's Abilities heading. The ability must be a
 * note with Type: Ability, and a change that breaks the ladder (an ability before they could
 * use it) isn't written, like a milestone.
 * @param {Vault} vault
 * @param {string} id
 * @param {{ action: 'add' | 'edit' | 'remove', line?: number, raw?: string, block?: string, section?: string, ability?: string, day?: number | null, approx?: boolean, note?: string }} change
 * @returns {Promise<EditResult>}
 */
export async function editAbility(vault, id, change) {
  const note = vault.notes.get(id);
  if (!note || note.isBase) return { status: 'gone' };
  /** @type {import('./bullets.js').AbilityChange} */
  const written = { action: change.action, line: change.line, raw: change.raw, block: change.block, section: change.section };
  let what = shorten(change.raw);
  if (change.action !== 'remove') {
    const ability = vault.magic?.abilities.find((a) => a.id === change.ability);
    if (!ability) return { status: 'not-ability' };
    const day = change.day ?? null;
    if (day !== null && (!Number.isSafeInteger(day) || day < 0)) return { status: 'bad-day' };
    if ((change.note ?? '').includes('%%')) return { status: 'has-comment' };
    // The shortest link that still finds it: its name, unless another note has the same name.
    const link = vault.resolveId(ability.title) === ability.id ? ability.title : ability.id;
    // A filename containing a link delimiter can silently point to another note.
    if (link.includes(']') || link.includes('%%') || /[\r\n]/.test(link)
        || vault.resolveId(parseLink(link).target) !== ability.id) return { status: 'bad-link' };
    Object.assign(written, { day, approx: Boolean(change.approx && day !== null), link, note: change.note ?? '' });
    what = `${day === null ? '' : `Day ${day}: `}${ability.title}`;
  }
  const label = { add: 'Added an ability', edit: 'Changed an ability', remove: 'Removed an ability' }[change.action];
  return rewriteBody(vault, id, `${label}: ${what}`, (body) => {
    if (change.action === 'edit') {
      const original = findAbilities(readLines(body)).entries.find((e) => e.line.raw === change.raw && (change.section === undefined ? e.line.i === change.line : e.line.section === change.section));
      if (original && vault.resolveId(parseLink(original.link).target) === change.ability) written.link = original.link;
      if (original && (change.note === undefined || change.note === original.rest)) {
        // Moving an entry is not a request to reformat its punctuation,
        // replace whitespace inside Markdown, or remove a hard break.
        written.tail = original.line.raw.slice(original.line.raw.indexOf(']]') + 2);
      }
    }
    return changeAbilities(body, written);
  }, true);
}

/**
 * A folder as it's already spelled, or as it will be if it isn't there yet.
 * @param {Vault} vault
 * @param {string} folder
 * @returns {{ folder: string } | { problem: string }}
 */
function folderFor(vault, folder) {
  let at = '';
  for (const part of folder.split('/').map((p) => p.trim()).filter(Boolean)) {
    const next = at ? `${at}/${part}` : part;
    const found = vault.folders.find((f) => same(f, next));
    const problem = found ? null : nameProblem(part);
    if (problem) return { problem: `That folder can’t be made. ${problem}` };
    at = found ?? next;
  }
  return { folder: at };
}

/**
 * Whether notes like this one open with their name as a heading. Obsidian shows the file's name
 * above a note, so some people leave it out. Follows most notes of the same type.
 * @param {Vault} vault
 * @param {string} type
 */
function opensWithName(vault, type) {
  const notes = [...vault.notes.values()].filter((n) => !n.isBase && !isWikiData(n.id));
  const alike = notes.filter((n) => same(n.type ?? '', type));
  const bodies = (alike.length ? alike : notes).map((n) => vault.bodies.get(n.id) ?? '').filter((b) => b.trim());
  return bodies.filter((b) => /^\s*# \S/.test(b)).length * 2 >= bodies.length;
}

/** The properties a new note's colors and needs go in, so they can't be sent as something else too. */
const OWN_PROPS = ['type', 'colors', 'needs', 'led by'];

/**
 * Make a new note. It's held to the same rules as a change to one: what goes in the properties has
 * to read back, and it can't start out with something for Needs fixing.
 * @param {Vault} vault
 * @param {import('./types.js').NewNote} asked
 * @returns {Promise<EditResult>}
 */
export async function createNote(vault, asked) {
  const refuse = (/** @type {string} */ problem) => ({ status: /** @type {const} */ ('bad-fields'), problem });
  const tidy = (/** @type {string} */ text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
  const name = tidy(asked.name);
  const type = tidy(asked.type);
  const badName = nameProblem(name);
  if (badName) return refuse(badName);
  const place = folderFor(vault, asked.folder.normalize('NFC'));
  if ('problem' in place) return refuse(place.problem);
  const id = place.folder ? `${place.folder}/${name}` : name;
  if (isWikiData(id)) return refuse('The wiki folder is for the wiki’s own settings. Pick another folder.');
  // Two notes with one name would leave every [[link]] to it guessing, and could take over links to the older one.
  const twin = vault.notes.get(vault.resolveId(name) ?? '');
  if (twin) return refuse(`There’s already a note called ${twin.name}${twin.folder ? `, in ${twin.folder}` : ''}. Links couldn’t tell the two apart, so pick another name.`);

  const names = colorNames(vault);
  const character = isCharacter({ type });
  const ability = same(type, 'ability');
  const colors = asked.colors.map((c) => names.find((n) => same(n, c)));
  if (colors.length && !character && !ability) return refuse('Only characters and abilities have colors.');
  if (colors.includes(undefined) || new Set(colors).size !== colors.length) return refuse('Those aren’t all colors, or one is listed twice.');
  if (colors.length > MOST_COLORS) return refuse(`That’s more than ${MOST_COLORS} colors, and the ladder stops there.`);

  /** @type {[string, string | string[]][]} */
  const entries = type ? [['Type', type]] : [];
  const held = colors.filter((c) => c !== undefined);
  if (held.length) entries.push(['Colors', ability ? held.toSorted((a, b) => names.indexOf(a) - names.indexOf(b)) : held]);
  if (ability && asked.needs) entries.push(['Needs', asked.needs]);
  if (ability && asked.ledBy) entries.push(['Led by', asked.ledBy]);
  for (const { key, value } of asked.props) {
    const label = tidy(key);
    if (!label || OWN_PROPS.includes(label.toLowerCase())) return refuse('One of those details has a name that’s already taken.');
    const kept = Array.isArray(value) ? value.map(tidy).filter(Boolean) : tidy(value);
    if (kept.length) entries.push([label, kept]);
  }
  if (ability && names.length) {
    const [problem] = readAbility({ props: Object.fromEntries(entries) }, names).problems;
    if (problem) return refuse(problem);
  }

  const written = asked.text.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  const body = [opensWithName(vault, type) ? `# ${name}` : '', written].filter(Boolean).join('\n\n');
  const text = newNoteText(entries, body && `${body}\n`);
  if (text === null) return refuse('The wiki couldn’t write those details in a way it could read back. Try simpler words.');
  const refusal = character ? refuseIfBroken(vault, '', text) : null;
  if (refusal) return /** @type {EditResult} */ (refusal);
  return vault.createNote(`${id}.md`, text, `New ${type ? type.toLowerCase() : 'note'}: ${name}`);
}
