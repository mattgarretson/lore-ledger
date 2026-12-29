// Targeted changes to a note body. Writers take LF text and return null when
// the requested change is no longer safe. The vault restores the file's line endings.
import { createMarkdown } from './markdown.js';
import { attachedBlock, listTargets } from './targets.js';
import {
  ABILITY_PARTS,
  LIST_ITEM,
  blockEnd,
  findAbilityPart,
  isAdvancementHeading,
  isSoloBounds,
  findAbilities,
  findAdvancement,
  findColorList,
  findPairDetails,
  findPairLine,
  findSectionList,
  isAbilitiesHeading,
  isQuestionsHeading,
  pairWording,
  readLines,
  readVerdict,
  safeToRewrite,
  writeVerdict,
} from './noteshape.js';

/**
 * Which list in a note a bullet change is for. Built by locateList() in lib/edits.js.
 * @typedef {{ kind: 'color', color: string, bucket: string }
 *   | { kind: 'pair', colors: string[] }
 *   | { kind: 'triple', section: string | undefined }
 *   | { kind: 'questions' }} ListTarget
 */

/** What a pair's line says, as the review page sends it. @typedef {{ name: string, early?: string, gist?: string }} PairFields */

/** @param {unknown} text */
const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * Where a list's bullets are, and the line a new one goes after.
 * @param {ReturnType<typeof readLines>} lines
 * @param {ListTarget} list
 */
function findList(lines, list) {
  if (list.kind !== 'triple' && !lines.some((l) => l.heading && isSoloBounds(l.heading.text))) return null;
  if (list.kind === 'color') {
    const labels = lines.filter((l) => l.isLabel && isSoloBounds(l.h2) && l.section === list.color && l.label === list.bucket);
    return labels.length === 1 ? findColorList(lines, list.color, list.bucket) : null;
  }
  if (list.kind === 'pair') return findPairDetails(lines, list.colors);
  const matches = list.kind === 'questions' ? isQuestionsHeading : (/** @type {string} */ text) => text === list.section;
  if (lines.filter((l) => l.heading && matches(l.heading.text)).length !== 1) return null;
  return findSectionList(lines, matches);
}

/**
 * Add, edit or remove one bullet. `raw` is the bullet as it was when you read it.
 * @param {string} body
 * @param {ListTarget} list
 * @param {string} action
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} text
 * @param {(source: string) => ReturnType<typeof import('./targets.js').currentTargets>} targets
 * @returns {string | null}
 */
export function changeBullet(body, list, action, raw, text, targets) {
  const lines = body.split('\n');
  const found = findList(readLines(body), list);
  if (!found) return null;
  // Joining pasted lines mustn't collapse spacing inside Markdown or aliases.
  const value = (text ?? '').split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean).join(' ');
  // The structured reader and Markdown must agree on the saved list item.
  // For example, "- ---" looks like a bullet to the former but renders as a rule.
  /** @param {number} at @param {string} marker @param {number} [originalEnd] */
  function checked(at, marker, originalEnd) {
    const next = lines.join('\n');
    const item = targets(next).get(at);
    if (!item?.safe || item.end !== (originalEnd ?? at + 1)) return null;
    const saved = findList(readLines(next), list)?.bullets.find(b => b.line.i === at);
    return saved?.marker === marker && saved.words === value ? next : null;
  }
  if (action === 'add') {
    if (!value) return null;
    const marker = found.bullets[0]?.marker ?? (list.kind === 'pair' ? '  - ' : '- ');
    const last = found.bullets.at(-1);
    // Markdown can keep an unindented continuation in the preceding paragraph.
    // Preserve that range as well as any indented attachments.
    const previous = targets(body).get(found.after);
    if (last && !previous) return null;
    const at = Math.max(previous?.end ?? found.after + 1, last ? blockEnd(lines, last.line.i) : found.after + 1);
    lines.splice(at, 0, `${marker}${value}`);
    return checked(at, marker);
  }
  const matches = found.bullets.filter((b) => b.words === raw);
  if (matches.length !== 1) return null;
  const [bullet] = matches;
  if (!bullet) return null;
  const item = targets(body).get(bullet.line.i);
  if (!item?.safe) return null;
  if (action === 'remove') {
    if (item.block || blockEnd(lines, bullet.line.i) !== bullet.line.i + 1) return null;
    lines.splice(bullet.line.i, 1);
    return lines.join('\n');
  }
  if (action !== 'edit' || !value || item.wrapped) return null;
  lines[bullet.line.i] = `${bullet.marker}${value}`;
  return checked(bullet.line.i, bullet.marker, item.end);
}

/**
 * Edit only an item Markdown actually shows. Scope includes the original
 * heading and ancestors. The line number is a hint, never authority to write.
 * @param {string} body
 * @param {string} action
 * @param {number} lineNumber
 * @param {string} raw
 * @param {string | undefined} text
 * @param {string} scope
 * @param {string | undefined} block
 * @param {Map<number, import('./targets.js').Target>} targets
 */
export function changeNoteLine(body, action, lineNumber, raw, text, scope, block, targets) {
  const lines = body.split('\n');
  const hinted = targets.get(lineNumber);
  const target = hinted?.scope === scope ? hinted : [...targets.values()].find((t) => t.scope === scope);
  const item = LIST_ITEM.exec(raw);
  if (!target?.safe || target.raw !== raw || !item) return null;
  const { at, end } = target;
  const [, indent, bullet, gap, box] = item;
  if (!bullet || !gap || indent === undefined) return null;
  // Joining pasted lines mustn't collapse spacing inside Markdown or aliases.
  const value = (text ?? '').split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean).join(' ');
  if (action === 'remove') {
    // Markdown may fold an unindented paragraph into the list item. Its
    // ownership is ambiguous, so leave that deletion to the source editor.
    if (end > blockEnd(lines, at)) return null;
    if (target.block !== block || readLines(body).slice(at, end).some((l) => l.hidden || !safeToRewrite(l))) return null;
    lines.splice(at, end - at);
    return { body: lines.join('\n'), line: at };
  }
  if (!value) return null;
  if (action === 'edit') {
    if (target.wrapped) return null;
    lines[at] = `${indent}${bullet}${gap}${box ?? ''}${value}`;
    return { body: lines.join('\n'), line: at };
  }
  let marker;
  if (action === 'below') {
    const number = /^(\d+)([.)])$/.exec(bullet);
    marker = `${indent}${number ? `${Number(number[1]) + 1}${number[2]}` : bullet}${gap}${box ? '[ ] ' : ''}`;
  } else if (action === 'under') {
    const firstChild = target.children.map((child) => LIST_ITEM.exec(child.raw)).find(Boolean);
    marker = firstChild
      ? `${firstChild[1]}${firstChild[2]}${firstChild[3]}${firstChild[4] ? '[ ] ' : ''}`
      : `${indent}${' '.repeat(bullet.length + gap.length)}- `;
  } else {
    return null;
  }
  lines.splice(end, 0, `${marker}${value}`);
  return { body: lines.join('\n'), line: end };
}

/**
 * A pair's line, if it's there and can be rewritten safely.
 * @param {string} body
 * @param {string[]} colors
 */
function editablePair(body, colors) {
  const top = findPairLine(readLines(body), colors);
  return top && safeToRewrite(top.line) ? top : null;
}

/**
 * The note's body with a pair's verdict set at the end of its line, replacing any it had. Null if the pair has no line.
 * @param {string} body
 * @param {string[]} colors
 * @param {string} status
 * @param {string} [note]
 * @returns {string | null}
 */
export function setPairStatusLine(body, colors, status, note = '') {
  const top = editablePair(body, colors);
  if (!top) return null;
  const lines = body.split('\n');
  const verdict = writeVerdict(status, note);
  if (verdict.includes('%%') || readVerdict(readVerdict(top.rest).rest).written) return null;
  const label = top.line.text.slice(0, top.line.text.length - top.rest.length);
  const bare = `${label}${readVerdict(top.rest).rest}`.trimEnd();
  lines[top.line.i] = `${bare}${verdict ? ` ${verdict}` : ''}`;
  return lines.join('\n');
}

/**
 * What's wrong with a pair's new wording, if it wouldn't read back correctly.
 * @param {PairFields} fields
 * @returns {string | null}
 */
export function pairFieldsProblem({ name, early, gist }) {
  const arrow = /→|->/;
  if (!clean(name)) return 'A pair needs a name.';
  if (/[,.]/.test(name)) return 'A pair’s name can’t have a comma or period in it, because that’s where the name ends when it’s read back.';
  if ([name, early, gist].some((field) => arrow.test(field ?? ''))) return 'The arrow is what separates these, so it can’t be inside one of them.';
  return null;
}

/**
 * Rewrite "early → Name, what it is." on a pair's line. Its verdict and sub-bullets stay.
 * @param {string} body
 * @param {string[]} colors
 * @param {PairFields} fields
 * @returns {string | null}
 */
export function setPairFieldsLine(body, colors, { name, early, gist }) {
  const top = editablePair(body, colors);
  if (!top) return null;
  const lines = body.split('\n');
  const { rest } = readVerdict(top.rest);
  if (rest.split(/→|->/).length > 2) return null;
  const old = pairWording(rest);
  if (old.discovery && !old.name) return null;
  const prefix = top.line.raw.slice(0, top.line.raw.length - top.rest.length);
  const verdict = top.rest.slice(rest.length);
  const start = early === undefined || early === old.early ? old.early : clean(early);
  const what = gist === undefined || gist === old.gist ? old.gist : clean(gist);
  const arrow = old.arrow ?? (start ? ' → ' : '→ ');
  // In particular a rename leaves punctuation, aliases and spacing elsewhere alone.
  const discovery = old.name && old.discovery && what === old.gist
    ? clean(name) + old.discovery.slice(old.name.length)
    : what ? `${clean(name)}, ${what.replace(/([^.!?])$/, '$1.')}` : `${clean(name)}.`;
  const wording = start + arrow + discovery;
  if (readVerdict(wording).written) return null;
  lines[top.line.i] = prefix + wording + verdict;
  return lines.join('\n');
}

/* ---------- milestones under Advancement ---------- */

/**
 * A milestone change, as the character page sends it. `line` and `raw` say which milestone, for
 * edit and remove; `day`, `approx` and `words` say what it should read, for add and edit.
 * @typedef {{ action: 'add' | 'edit' | 'remove', line?: number, raw?: string, block?: string, section?: string, day?: number, approx?: boolean, words?: string }} MilestoneChange
 */

/** How a milestone is written. @param {number} day @param {boolean} approx @param {string} words */
export const milestoneLine = (day, approx, words) => `- ${approx ? '~' : ''}Day ${day}: ${clean(words)}`;

/**
 * Where a first bullet goes in a section with no bullets: after any words under the heading or
 * straight under the heading. `next` gets the blank lines it needs.
 * @param {string[]} lines
 * @param {number} headingAt
 * @param {string[]} next  the lines to insert, changed in place
 */
function firstSpot(lines, headingAt, next) {
  let words = null;
  for (let j = headingAt + 1; j < lines.length; j++) {
    const line = lines[j];
    if (line === undefined || /^#{1,6}\s/.test(line)) break;
    if (line.trim()) words = j;
  }
  if (words !== null) {
    next.unshift('');
    return words + 1;
  }
  let at = headingAt + 1;
  // Keep the blank line that usually follows a heading, but never step past the file's last newline.
  if (lines[at] === '' && at + 1 < lines.length) at++;
  else next.unshift('');
  return at;
}

/**
 * Puts `next` in at `at`, with a blank line after it if words follow straight on, so they
 * don't run into the new bullet.
 * @param {string[]} lines
 * @param {number} at
 * @param {string[]} next
 */
function insertBlock(lines, at, next) {
  const after = lines[at];
  if (after !== undefined && after.trim() && !/^\s*(?:[-*+]|\d+[.)])\s|^#{1,6}\s/.test(after)) next.push('');
  // A large block can exceed the engine's argument limit.
  const tail = lines.splice(at);
  for (const line of next) lines.push(line);
  for (const line of tail) lines.push(line);
}

// A single leading space can make a sibling look attached to the domain
// scanner. Require Markdown to agree before moving or deleting any lines.
const markdown = createMarkdown();
/** @param {string} body @param {number} at */
function datedItem(body, at) {
  /** @type {import('markdown-it').Token[]} */
  const tokens = [];
  markdown.block.parse(body, markdown, {}, tokens);
  return listTargets(body, tokens).get(at);
}

/**
 * Add, change or remove one milestone, keeping them in day order: a new or changed one goes after
 * the last milestone on or before its day. A note with no Advancement heading gets one at the
 * end. Notes under a milestone (its indented lines) move and go with it. Null if the milestone
 * to change isn't where the page last saw it.
 * @param {string} body
 * @param {MilestoneChange} change
 * @param {string} [commentary] The free text after the parsed event.
 * @returns {string | null}
 */
export function changeMilestones(body, change, commentary = '') {
  const words = change.words ?? '';
  const day = change.day ?? 0;
  const approx = change.approx ?? false;
  const original = change.raw?.slice(change.raw.indexOf(':') + 1);
  let line = milestoneLine(day, approx, words);
  if (change.action === 'edit' && original && original.trim() === words.trim()) {
    line = `- ${approx ? '~' : ''}Day ${day}:${original}`;
  } else if (commentary && words.endsWith(commentary)) {
    const event = words.slice(0, -commentary.length).trimEnd();
    const tail = words.slice(event.length).replace(/\r\n?|[\n\u2028\u2029]/g, ' ').trimEnd();
    line = milestoneLine(day, approx, event) + tail;
  }
  return changeDated(body, 'Advancement', change, line);
}

/* ---------- abilities under Abilities ---------- */

/**
 * An ability change, as the character page sends it. `line` and `raw` say which line, for edit
 * and remove; `day` (null for none), `approx`, `link` and `note` say what it should read.
 * @typedef {{ action: 'add' | 'edit' | 'remove', line?: number, raw?: string, block?: string, section?: string, day?: number | null, approx?: boolean, link?: string, note?: string, tail?: string }} AbilityChange
 */

/** How an ability line is written. @param {number | null} day @param {boolean} approx @param {string} link @param {string} note @param {string} [originalTail] */
export function abilityLine(day, approx, link, note, originalTail) {
  const own = note.replace(/\r\n?|[\n\u2028\u2029]/g, ' ').trim();
  // "Hers is quieter" follows a full stop; a note that starts with its own comma keeps it.
  const tail = originalTail ?? (!own ? '' : /^[.,;:](?!\d)/.test(own) ? `${own[0]} ${own.slice(1).trim()}` : `. ${own}`);
  return `- ${day === null ? '' : `${approx ? '~' : ''}Day ${day}: `}[[${link}]]${tail}`;
}

/**
 * Add, change or remove one line under a character's Abilities heading. Lines with a day stay in
 * day order; lines without one go last. A note with no Abilities heading gets one at the end.
 * Indented notes under a line go with it. Null if the line isn't where the page last saw it, or
 * is in code.
 * @param {string} body
 * @param {AbilityChange} change
 * @returns {string | null}
 */
export function changeAbilities(body, change) {
  return changeDated(body, 'Abilities', change, abilityLine(change.day ?? null, change.approx ?? false, change.link ?? '', change.note ?? '', change.tail));
}

/**
 * Both forms edit one dated list. Equal dates (including two null dates) retain file
 * order. Only a move or a deletion touches the attached text and needs its fingerprint.
 * @param {string} body
 * @param {'Advancement' | 'Abilities'} kind
 * @param {MilestoneChange | AbilityChange} change
 * @param {string} replacement
 */
function changeDated(body, kind, { action, line, raw, block, section, day = null }, replacement) {
  const lines = body.split('\n');
  const read = readLines(body);
  const matches = kind === 'Advancement' ? isAdvancementHeading : isAbilitiesHeading;
  const headings = read.filter((l) => l.heading && matches(l.heading.text));
  if (headings.length > 1) return null;
  /** @param {typeof read} source */
  const find = (source) => kind === 'Advancement' ? findAdvancement(source) : findAbilities(source);
  const current = find(read);
  /** @param {{day:number|null}} entry */
  const precedes = entry => day === null || (entry.day !== null && entry.day <= day);
  /** @type {string[]} */
  let carried = [];
  if (action !== 'add') {
    if (line === undefined || !raw) return null;
    const candidates = current?.entries.filter((e) => e.line.raw === raw) ?? [];
    if (candidates.length !== 1) return null;
    const entry = candidates[0];
    if (!entry || !current) return null;
    const at = entry.line.i;
    if (!safeToRewrite(entry.line) || (section !== undefined ? entry.line.section !== section : at !== line)) return null;
    const item = datedItem(body, at);
    if (!item?.safe || item.parent !== undefined) return null;
    const marker = /^[-*+]\s+/.exec(raw)?.[0] ?? '- ';
    replacement = marker + replacement.slice(2);
    const inPlace = () => {
      lines[at] = replacement;
      const result = lines.join('\n');
      return find(readLines(result))?.entries.some(e => e.line.i === at && e.line.raw === replacement && safeToRewrite(e.line)) ? result : null;
    };
    if (action === 'edit' && day === entry.day) return inPlace();
    if (attachedBlock(lines, at) !== block) return null;
    const end = blockEnd(lines, at);
    if (item.end !== end) return null;
    if (read.slice(at + 1, end).some((l) => l.hidden || !safeToRewrite(l))) return null;
    if (action === 'edit') {
      // A new date needn't move an entry across prose or a subheading.
      const prior = current.entries.filter(e => e !== entry && precedes(e)).at(-1);
      if (prior === current.entries.filter(e => e.line.i < at).at(-1)) return inPlace();
    }
    carried = lines.slice(at + 1, end);
    lines.splice(at, end - at);
    if (action === 'remove') return lines.join('\n');
  }

  const next = [replacement, ...carried];
  const heading = headings[0];
  if (!heading) {
    const base = !body || body.endsWith('\n') ? body : body + '\n';
    const gap = !base || base.endsWith('\n\n') ? '' : '\n';
    const result = `${base}${gap}## ${kind}\n\n${replacement}\n`;
    return find(readLines(result))?.entries.some((e) => e.line.raw === replacement) ? result : null;
  }
  const source = action === 'add' ? body : lines.join('\n');
  const found = action === 'add' ? current : find(readLines(source));
  if (!found) return null;
  const { entries, odd } = found;
  const anchor = entries.filter(precedes).at(-1)?.line.i ?? (entries.length ? undefined : odd.at(-1)?.i);
  let at;
  if (anchor !== undefined) {
    // An unindented continuation still belongs to the preceding Markdown item.
    const item = datedItem(source, anchor);
    if (!item || item.parent !== undefined) return null;
    at = Math.max(item.end, blockEnd(lines, anchor));
  } else at = entries[0]?.line.i ?? firstSpot(lines, heading.i, next);
  const inserted = at + next.indexOf(replacement);
  insertBlock(lines, at, next);
  const result = lines.join('\n');
  const saved = datedItem(result, inserted);
  if (!saved?.safe || saved.parent !== undefined || saved.end !== inserted + 1 + carried.length) return null;
  return find(readLines(result))?.entries.some((e) => e.line.i === inserted && e.line.raw === replacement) ? result : null;
}

/**
 * Add a line to an ability note's Effects, Growth or Limitations, making the section if it isn't
 * there yet, in the order the wiki keeps them. Lines that `order` can place go before the first
 * one that sorts after them, so Growth stays in order of how far along each stage is. Others go
 * at the end. Null if the result wouldn't read back as that line in that section.
 * @param {string} body
 * @param {import('./noteshape.js').AbilityPart} part
 * @param {string} words  the line, without its bullet
 * @param {(words: string) => number[] | null} order
 * @returns {string | null}
 */
export function addPartLine(body, part, words, order) {
  const lines = body.split('\n');
  const read = readLines(body);
  const named = (/** @type {string} */ text) => text.trim().toLowerCase() === part.toLowerCase();
  // Two sections with one name: there's no telling which one is meant.
  if (read.filter((l) => l.heading && named(l.heading.text)).length > 1) return null;
  const bullet = `- ${words}`;
  const found = findAbilityPart(read, part);
  /** @param {number[]} a @param {number[]} b */
  const after = (a, b) => {
    for (let i = 0; i < a.length; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
    return false;
  };
  if (found) {
    const mine = order(words);
    const later = mine && found.bullets.find((b) => {
      const theirs = order(b.text.replace(/^\S+\s+/, ''));
      return theirs !== null && after(theirs, mine);
    });
    const last = found.bullets.at(-1);
    /** @type {string[]} */
    const next = [bullet];
    let at;
    if (later) at = later.i;
    else if (last) {
      const item = datedItem(body, last.i);
      if (!item || item.parent !== undefined) return null;
      at = Math.max(item.end, blockEnd(lines, last.i));
    } else at = firstSpot(lines, found.heading.i, next);
    insertBlock(lines, at, next);
  } else {
    const parts = ABILITY_PARTS.map((p) => findAbilityPart(read, p));
    const mineAt = ABILITY_PARTS.indexOf(part);
    const before = parts.slice(0, mineAt).findLast((p) => p !== null);
    const following = parts.slice(mineAt + 1).find((p) => p !== null);
    const level = (before ?? following)?.heading.heading?.level ?? 2;
    const heading = `${'#'.repeat(level)} ${part}`;
    const at = before ? before.span.to : following ? following.span.from : lines.length;
    if (at >= lines.length || (at === lines.length - 1 && lines[at] === '')) {
      // At the end: after a blank line, ending with a newline.
      const base = !body || body.endsWith('\n') ? body : body + '\n';
      const gap = !base || base.endsWith('\n\n') ? '' : '\n';
      const result = `${base}${gap}${heading}\n\n${bullet}\n`;
      return readsBack(result, part, bullet) ? result : null;
    }
    const next = [heading, '', bullet, ''];
    if (at > 0 && lines[at - 1]?.trim()) next.unshift('');
    insertBlock(lines, at, next);
  }
  const result = lines.join('\n');
  return readsBack(result, part, bullet) ? result : null;
}

/** Whether `bullet` is a top-level item of its own in that part of the note.
 * @param {string} body @param {import('./noteshape.js').AbilityPart} part @param {string} bullet */
function readsBack(body, part, bullet) {
  const line = findAbilityPart(readLines(body), part)?.bullets.find((b) => b.raw === bullet);
  if (!line) return false;
  const item = datedItem(body, line.i);
  return Boolean(item?.safe && item.parent === undefined && item.end === line.i + 1);
}

/**
 * A change to the dated notes under an ability someone lists: add one, or change or delete one
 * the page showed. `raw` and `block` are the note's line and what's indented under it, as the
 * page saw them.
 * @typedef {{ action: 'add', written: string, day: number }
 *   | { action: 'edit', raw: string, block?: string, written: string, day: number }
 *   | { action: 'remove', raw: string, block?: string }} ProgressChange
 */

/**
 * Add, change or delete a dated note indented under an ability someone lists, keeping them in day
 * order: a new or moved one goes after the others on or before its day, indented the way that
 * ability's other notes are, or the way the note indents lists. What's indented under a note moves
 * and goes with it. Null if the ability's line or the note isn't where the page saw it, or the
 * result wouldn't read back under the ability.
 * @param {string} body
 * @param {{ raw: string, section: string }} target  the ability's line as the page saw it
 * @param {ProgressChange} change
 * @returns {string | null}
 */
export function changeProgressLine(body, target, change) {
  const lines = body.split('\n');
  const read = readLines(body);
  const candidates = findAbilities(read).entries.filter((e) => e.line.raw === target.raw && e.line.section === target.section);
  const entry = candidates.length === 1 ? candidates[0] : undefined;
  if (!entry || !safeToRewrite(entry.line)) return null;
  const item = datedItem(body, entry.line.i);
  if (!item?.safe || item.parent !== undefined) return null;

  /** @type {string[]} */
  let carried = [];
  let shape = '';
  let source = body;
  if (change.action !== 'add') {
    const matches = entry.progress.filter((p) => p.line.raw === change.raw);
    const note = matches.length === 1 ? matches[0] : undefined;
    if (!note || !safeToRewrite(note.line)) return null;
    const at = note.line.i;
    const end = blockEnd(lines, at);
    // What's indented under it moves or goes with it, so it has to be what the page showed.
    if (attachedBlock(lines, at) !== change.block) return null;
    if (read.slice(at + 1, end).some((l) => l.hidden || !safeToRewrite(l))) return null;
    const own = datedItem(body, at);
    if (!own?.safe || own.parent !== entry.line.i) return null;
    shape = /^(\s*[-*+])\s+/.exec(note.line.raw)?.[1] ?? '';
    if (change.action === 'edit' && change.day === note.day) {
      lines[at] = `${shape} ${change.written}`;
      const result = lines.join('\n');
      const again = findAbilities(readLines(result)).entries.find((e) => e.line.i === entry.line.i);
      return again?.progress.some((p) => p.line.i === at && p.line.raw === lines[at]) ? result : null;
    }
    carried = lines.slice(at + 1, end);
    lines.splice(at, end - at);
    if (change.action === 'remove') {
      const result = lines.join('\n');
      const again = findAbilities(readLines(result)).entries.find((e) => e.line.i === entry.line.i);
      return again?.line.raw === entry.line.raw ? result : null;
    }
    source = lines.join('\n');
  }
  return placeProgress(source, entry.line.i, change.written, change.day, shape, carried);
}

/**
 * Put a dated note under the ability on line `at`, after its others on or before `day`.
 * @param {string} body @param {number} at @param {string} written @param {number} day
 * @param {string} shape  the indent and bullet to use, or '' to follow the others
 * @param {string[]} carried  what goes indented under it
 * @returns {string | null}
 */
function placeProgress(body, at, written, day, shape, carried) {
  const lines = body.split('\n');
  const read = readLines(body);
  const entry = findAbilities(read).entries.find((e) => e.line.i === at);
  const item = entry && datedItem(body, at);
  if (!entry || !item?.safe) return null;
  const end = Math.max(item.end, blockEnd(lines, at));
  if (!shape) shape = childShape(read, at, end).shape;
  const line = `${shape} ${written}`;
  const prior = entry.progress.filter((p) => p.day <= day).at(-1);
  const following = entry.progress.find((p) => p.day > day);
  const place = prior ? blockEnd(lines, prior.line.i) : following ? following.line.i : end;
  insertBlock(lines, place, [line, ...carried]);
  const result = lines.join('\n');
  const saved = datedItem(result, place);
  if (!saved?.safe || saved.parent !== at) return null;
  const again = findAbilities(readLines(result)).entries.find((e) => e.line.i === at);
  return again?.progress.some((p) => p.line.i === place && p.line.raw === line) ? result : null;
}

/**
 * How a note indented under line `at` starts: like the ones already there, or the way the note
 * indents lists elsewhere, or a tab. Also where the first one is, if there are any.
 * @param {import('./noteshape.js').Line[]} read @param {number} at @param {number} end
 * @returns {{ shape: string, first: number | null }}
 */
function childShape(read, at, end) {
  const children = read.slice(at + 1, end).filter((l) => !l.hidden && /^\s+(?:[-*+]|\d+[.)])\s/.test(l.text));
  const shallowest = children.reduce((best, l) => !best || l.text.search(/\S/) < best.text.search(/\S/) ? l : best, /** @type {import('./noteshape.js').Line | null} */ (null));
  const elsewhere = read.find((l) => !l.hidden && /^\s+[-*+]\s/.test(l.text));
  const indent = /^\s+/.exec(shallowest?.text ?? elsewhere?.text ?? '')?.[0] ?? '\t';
  return { shape: `${indent}${/^\s*([-*+])\s/.exec(shallowest?.text ?? '')?.[1] ?? '-'}`, first: children[0]?.i ?? null };
}

/**
 * Write, change or take out the "Learned:" note under the ability on line `at`. A new one goes
 * first under it. `was` is the line as the page saw it, or undefined if it saw none, so a change
 * made elsewhere isn't overwritten. Null if that doesn't match, or it wouldn't read back.
 * @param {string} body
 * @param {number} at
 * @param {string} text  what goes after "Learned:", or '' to take it out
 * @param {string | undefined} was
 * @returns {string | null}
 */
export function setLearnedLine(body, at, text, was) {
  const lines = body.split('\n');
  const read = readLines(body);
  const entry = findAbilities(read).entries.find((e) => e.line.i === at);
  const item = entry && datedItem(body, at);
  if (!entry || !item?.safe || entry.learned?.line.raw !== was) return null;
  const current = entry.learned;
  if (current) {
    if (!safeToRewrite(current.line)) return null;
    if (!text) {
      // Something indented under it would go too, and the page didn't show it as part of this.
      if (blockEnd(lines, current.line.i) > current.line.i + 1) return null;
      lines.splice(current.line.i, 1);
    } else {
      lines[current.line.i] = `${/^(\s*[-*+])\s+/.exec(current.line.raw)?.[1] ?? '-'} Learned: ${text}`;
    }
  } else {
    if (!text) return body;
    const end = Math.max(item.end, blockEnd(lines, at));
    const { shape, first } = childShape(read, at, end);
    insertBlock(lines, first ?? end, [`${shape} Learned: ${text}`]);
  }
  const result = lines.join('\n');
  const again = findAbilities(readLines(result)).entries.find((e) => e.line.i === at);
  if (!again) return null;
  if (!text) return again.learned === null ? result : null;
  const saved = again.learned && datedItem(result, again.learned.line.i);
  return saved?.safe && saved.parent === at && again.learned?.line.raw.trim().endsWith(`Learned: ${text}`) ? result : null;
}
