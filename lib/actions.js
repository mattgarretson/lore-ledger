// Everything a page can ask the wiki to change. Adding one is one entry here plus its function
// in lib/edits.js; lib/app.js handles who's allowed, the JSON and the error answers for all of them.
//   needs     what the request must contain, checked before anything happens
//   missing   what to say if it doesn't
//   run       does it, and answers with a { status }
//   problems  status -> [http code, message], for anything but "saved" that PROBLEMS doesn't cover
import * as edits from './edits.js';
import { PAIR_STATUSES } from './noteshape.js';

/** @typedef {import('./vault.js').Vault} Vault */
/** @typedef {import('./types.js').EditResult} EditResult */

/** @typedef {Record<string, (v:unknown)=>boolean>} Checks */
/** @template {Checks} T
 * @typedef {{ [K in keyof T]: T[K] extends (v:unknown) => v is infer U ? U : unknown }} Checked
 */

/** @typedef {[number] | [number, string]} Problem */
/** @typedef {object} Action
 * @property {string} missing
 * @property {(body:unknown) => ((vault:Vault)=>Promise<EditResult>) | null} prepare
 * @property {Record<string, Problem>} problems
 * @property {(vault: Vault, url: URL) => Promise<[number, object]>} [read]
 */

/** Bind each handler to exactly the fields its runtime checks accept.
 * @template {Checks} T
 * @param {Omit<Action,'prepare'> & {needs:T, run:(vault:Vault, body:Checked<T>)=>Promise<EditResult>}} spec
 * @returns {Action}
 */
function action({ needs, run, ...details }) {
  /** @param {unknown} body @returns {body is Checked<T>} */
  const valid = body => object(body) && Object.entries(needs).every(([key, ok]) => ok(body[key]));
  return { ...details, prepare: body => valid(body) ? vault => run(vault, body) : null };
}

/** @param {unknown} v @returns {v is string} */
const str = (v) => typeof v === 'string';
/** @param {unknown} v @returns {v is boolean} */
const bool = (v) => typeof v === 'boolean';
/** @param {unknown} v @returns {v is Record<string,unknown>} */
const object = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** @param {unknown} v @returns {v is string|undefined} */
const optional = (v) => v === undefined || typeof v === 'string';
/** @param {unknown} v @returns {v is string|null|undefined} */
const nullable = (v) => v === undefined || v === null || typeof v === 'string';
/** @param {unknown} v @returns {v is string[]} */
const strings = (v) => Array.isArray(v) && v.every(str);
/** @template {string} T @param {T[]} list @returns {(v:unknown)=>v is T} */
function oneOf(...list) {
  /** @param {unknown} v @returns {v is T} */
  function matches(v) { return list.some(item => item === v); }
  return matches;
}
/** @param {unknown} v @returns {v is number} */
// Safe integers only: 1e21 is a whole number too, but it would be written as "1e+21".
const lineNumber = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** @param {unknown} v @returns {v is number|undefined} */
const optionalNumber = (v) => v === undefined || lineNumber(v);
/** @param {unknown} v @returns {v is number|null|undefined} */
const optionalDay = (v) => v === undefined || v === null || lineNumber(v);
/** @param {unknown} v @returns {v is boolean|undefined} */
const optionalBool = (v) => v === undefined || typeof v === 'boolean';
/** @param {unknown} v @returns {v is string[]|undefined} */
const optionalStrings = v => v === undefined || strings(v);
/** @param {unknown} v @returns {v is { key: string, value: string | string[] }[]} */
const properties = v => Array.isArray(v) && v.every(p => object(p) && str(p.key) && (str(p.value) || strings(p.value)));
const growthStep = oneOf('first', 'around', 'soft cap', 'past');
/** @param {unknown} p @returns {p is import('./types.js').PartLine} */
const partLine = p => object(p) && str(p.text) && (
  (p.part === 'Effects' && str(p.kind))
  || (p.part === 'Growth' && growthStep(p.stage) && (p.percent === null || lineNumber(p.percent)) && (p.color === null || str(p.color)))
  || p.part === 'Limitations');
/** @param {unknown} v @returns {v is import('./types.js').PartLine[] | undefined} */
const optionalParts = v => v === undefined || (Array.isArray(v) && v.length <= 100 && v.every(partLine));
/** @param {unknown} v @returns {v is number | 'soft cap' | null} */
const progressLevel = v => v === null || v === 'soft cap' || lineNumber(v);
/** @param {unknown} v @returns {v is { raw: string, block?: string } | undefined} */
const optionalProgress = v => v === undefined || (object(v) && str(v.raw) && optional(v.block));
/** @param {unknown} v @returns {v is import('./types.js').LearnedAsk | null | undefined} */
const optionalLearned = v => v === undefined || v === null || (object(v) && str(v.way) && (v.who === null || str(v.who))
  && (v.firstTried === null || lineNumber(v.firstTried)) && bool(v.approx) && str(v.note));
/** @param {unknown} v @returns {v is number | 'soft cap' | null | undefined} */
const optionalLevel = v => v === undefined || progressLevel(v);

const taskAction = oneOf('done', 'drop', 'reopen', 'note');
const noteAction = oneOf('edit', 'remove', 'below', 'under');
const entryAction = oneOf('add', 'edit', 'remove');
const pairStatus = oneOf(...PAIR_STATUSES.map(s => s.key));

/**
 * What most changes answer when the note has gone or can't be read.
 * @type {Record<string, Problem>}
 */
const PROBLEMS = {
  'backup-failed': [500, 'The wiki couldn’t keep a recovery copy, so nothing was saved. Check available space and access to .wiki-history, then try again.'],
  'bad-copy': [409, 'The recovery copy is missing or damaged. The note was left alone.'],
  changed: [409, 'The note changed while saving. Check the latest version and try again.'],
  gone: [404, 'That note is no longer there.'],
  unreadable: [422, 'This file isn’t plain text the wiki can safely edit, so it was left alone.'],
};
const COMMENT_MARK = 'Two percent signs (%%) start a hidden comment in Obsidian, which would hide the rest of the note, so nothing was saved. Use Edit to add a comment.';
const LINE_MOVED = 'That line or its surroundings changed, or it can’t be safely edited here. Nothing was saved. Check the note and use Edit if needed.';

PROBLEMS['breaks-ladder'] = [409];
PROBLEMS['has-comment'] = [400, COMMENT_MARK];
PROBLEMS['two-magic-notes'] = [409, 'There’s more than one magic note, so the wiki can’t tell which to change and nothing was saved. Open items names them under Needs fixing.'];

/** @type {Record<string, Action>} */
export const ACTIONS = /** @satisfies {Record<keyof import('./types.js').SaveRequests, Action>} */ ({
  '/api/source': action({
    // The one action you can also GET: the note's text, for the editor.
    read: async (vault, url) => {
      const source = await edits.readSource(vault, url.searchParams.get('id') || '');
      return source ? [200, source] : [404, { error: 'There is no such note.' }];
    },
    needs: { id: str, text: str, rev: str },
    missing: 'A save needs id, text and rev.',
    run: (vault, b) => edits.writeSource(vault, b.id, b.text, b.rev),
    // The editor shows its own messages for these.
    problems: { conflict: [409], gone: [404], unreadable: [422] },
  }),
  '/api/task': action({
    needs: { id: str, raw: str, scope: str, action: taskAction, notes: optional, expectedNotes: optionalStrings },
    missing: 'Missing item or original text. Reload the page and try again.',
    run: (vault, b) => edits.updateTask(vault, b.id, b.raw, b.action, b.notes, b.scope, b.expectedNotes),
    problems: { changed: [409, 'This item was changed somewhere else, so nothing was saved.'] },
  }),
  '/api/note-bullet': action({
    needs: { id: str, action: noteAction, line: lineNumber, raw: str, scope: str, block: optional, text: optional },
    missing: 'Missing bullet or original text. Reload the page and try again.',
    run: (vault, b) => edits.editNoteLine(vault, b.id, b.action, b.line, b.raw, b.text, b.scope, b.block),
    problems: { changed: [409, LINE_MOVED] },
  }),
  '/api/bullet': action({
    needs: { list: object, action: entryAction, raw: nullable, text: nullable },
    missing: 'A bullet change needs list and action.',
    run: (vault, b) => edits.editBullet(vault, b.list, b.action, b.raw, b.text),
    problems: {
      'bad-request': [400, 'That isn’t a list the wiki can change.'],
      gone: [404, 'That list is no longer in the note.'],
      changed: [409, LINE_MOVED],
    },
  }),
  '/api/pair-fields': action({
    needs: { id: str, expected: str, key: str, name: str, early: optional, gist: optional },
    missing: 'Missing pair or original wording. Reload the page and try again.',
    run: (vault, b) => edits.setPairFields(vault, b.id, b.key, b.expected, { name: b.name, early: b.early, gist: b.gist }),
    problems: {
      'bad-fields': [400],
      gone: [404, 'That pair is no longer in the note.'],
      changed: [409, 'That pair changed or can’t be identified safely. Nothing was saved.'],
    },
  }),
  '/api/pair': action({
    needs: { id: str, expected: str, key: str, status: pairStatus, note: optional },
    missing: 'A review needs the original pair and a valid status. Reload the page and try again.',
    run: (vault, b) => edits.setPairStatus(vault, b.id, b.key, b.expected, b.status, b.note ?? ''),
    problems: {
      gone: [404, 'That pair is no longer in the note.'],
      changed: [409, 'That pair changed or can’t be identified safely. Nothing was saved. Use Edit instead.'],
    },
  }),
  '/api/pitch': action({
    needs: { id: str, section: str, raw: str, clause: str, accept: bool },
    missing: 'A pitch decision needs id, section, raw, clause and accept.',
    run: (vault, b) => edits.settlePitch(vault, b.id, b.section, b.raw, b.clause, b.accept),
    problems: { changed: [409, 'This line was changed somewhere else, so nothing was saved. Use Edit instead.'] },
  }),
  '/api/combo': action({
    needs: { id: str, section: str, raw: str, colors: strings },
    missing: 'A decision needs id, section, raw and colors.',
    run: (vault, b) => edits.decideCombo(vault, b.id, b.section, b.raw, b.colors),
    problems: {
      'bad-colors': [400, 'A combo is this color plus one or two others.'],
      changed: [409, 'This line was changed somewhere else, or can’t be reworded safely, so nothing was saved. Use Edit instead.'],
    },
  }),
  '/api/colors': action({
    needs: { id: str, color: str, on: bool },
    missing: 'A color change needs id, color and on.',
    run: (vault, b) => edits.setColor(vault, b.id, b.color, b.on),
    problems: {
      gone: [404, 'That character’s note is no longer there.'],
      'bad-color': [400, 'That isn’t one of the colors.'],
      full: [409, 'They already have three colors, and the ladder stops there.'],
      unreadable: [422, 'The properties at the top of this note can’t be read, so it was left alone. Fix them with Edit.'],
    },
  }),
  '/api/milestone': action({
    needs: { id: str, action: entryAction, line: optionalNumber, raw: optional, block: optional, section: optional, day: optionalNumber, approx: optionalBool, words: optional },
    missing: 'A milestone change needs id and action, with line and raw to change one, and day and words to say what it reads.',
    run: (vault, b) => edits.editMilestone(vault, b.id, { action: b.action, line: b.line, raw: b.raw, block: b.block, section: b.section, day: b.day, approx: b.approx, words: b.words }),
    problems: {
      gone: [404, 'That character’s note is no longer there.'],
      'bad-day': [400, 'A milestone needs a day: a whole number, 0 or more.'],
      'bad-milestone': [400, 'That doesn’t read as a milestone, so it wasn’t saved.'],
      changed: [409, 'That milestone changed somewhere else, or has a comment in it, so nothing was saved. Use Edit instead.'],
    },
  }),
  '/api/ability': action({
    needs: { id: str, action: entryAction, line: optionalNumber, raw: optional, block: optional, section: optional, ability: optional, day: optionalDay, approx: optionalBool, note: optional, learned: optionalLearned, learnedWas: optional },
    missing: 'An ability change needs id and action, with line and raw to change one, and ability to say which.',
    run: (vault, b) => edits.editAbility(vault, b.id, { action: b.action, line: b.line, raw: b.raw, block: b.block, section: b.section, ability: b.ability, day: b.day, approx: b.approx, note: b.note, learned: b.learned, learnedWas: b.learnedWas }),
    problems: {
      gone: [404, 'That character’s note is no longer there.'],
      'not-ability': [400, 'That isn’t an ability note, so nothing was saved.'],
      'bad-link': [400, 'A wiki link to this name would lead somewhere else. Check the ability’s filename in Obsidian.'],
      'bad-fields': [400],
      'bad-day': [400, 'A day is a whole number, 0 or more.'],
      changed: [409, 'That line changed somewhere else, or has a comment in it, so nothing was saved. Use Edit instead.'],
    },
  }),
  '/api/color-order': action({
    needs: { id: str, expected: strings, colors: strings },
    missing: 'A new order needs the original and new colors. Reload the page and try again.',
    run: (vault, b) => edits.orderColors(vault, b.id, b.colors, b.expected),
    problems: {
      gone: [404, 'That character’s note is no longer there.'],
      'bad-color': [400, 'Those aren’t all colors, or one is listed twice.'],
      changed: [409, 'Their colors were changed somewhere else, so nothing was saved.'],
      unreadable: [422, 'The properties at the top of this note can’t be read, so it was left alone. Fix them with Edit.'],
    },
  }),
  '/api/ability-part': action({
    needs: { id: str, line: partLine },
    missing: 'Something is missing from that line. Reload the page and try again.',
    run: (vault, b) => edits.addAbilityPart(vault, b.id, b.line),
    problems: {
      'bad-fields': [400],
      'not-ability': [404, 'That note isn’t an ability any more, so nothing was saved.'],
      changed: [409, 'That part of the note has two headings with the same name, or changed in a way the wiki can’t safely add to. Nothing was saved. Use Edit source instead.'],
    },
  }),
  '/api/ability-progress': action({
    needs: { id: str, raw: str, section: str, line: lineNumber, action: entryAction, progress: optionalProgress, day: optionalNumber, approx: optionalBool, level: optionalLevel, note: optional },
    missing: 'A progress note needs the ability’s line, a day and what happened. Reload the page and try again.',
    run: async (vault, b) => {
      const { id, raw, section, line, action, progress, day, approx, level, note } = b;
      const target = { id, raw, section, line };
      if (action === 'remove') return progress ? edits.editAbilityProgress(vault, id, { ...target, action, progress }) : { status: 'bad-request' };
      if (day === undefined || approx === undefined || level === undefined || note === undefined) return { status: 'bad-request' };
      const fields = { day, approx, level, note };
      if (action === 'add') return edits.editAbilityProgress(vault, id, { ...target, action, ...fields });
      return progress ? edits.editAbilityProgress(vault, id, { ...target, action, progress, ...fields }) : { status: 'bad-request' };
    },
    problems: {
      gone: [404, 'That character’s note is no longer there.'],
      'bad-fields': [400],
      'bad-day': [400, 'A day is a whole number, 0 or more.'],
      'bad-level': [400, 'A level is a whole number under 100.'],
      'bad-request': [400, 'Something is missing from that progress note. Reload the page and try again.'],
      changed: [409, 'That ability’s line changed somewhere else, so nothing was saved. Check the note and try again.'],
    },
  }),
  '/api/new-note': action({
    needs: { name: str, folder: str, type: str, colors: strings, needs: str, ledBy: str, props: properties, text: str, parts: optionalParts },
    missing: 'Something is missing from that new note. Reload the page and try again.',
    run: (vault, b) => edits.createNote(vault, b),
    problems: {
      'bad-fields': [400],
      exists: [409, 'There’s already a file with that name in that folder. It was left alone, and nothing was saved.'],
      gone: [409, 'That folder can’t be used any more, so nothing was saved. Pick another one.'],
      unreadable: [400, 'There’s a character in there that a note can’t keep, so nothing was saved.'],
      'backup-failed': [500, 'The wiki couldn’t get ready to undo this, so nothing was saved. Check available space and access to .wiki-history, then try again.'],
    },
  }),
  '/api/undo': action({
    needs: { change: str },
    missing: 'An undo needs change.',
    run: (vault, b) => vault.undoChange(b.change),
    problems: {
      gone: [404, 'That change, or its note, is no longer there.'],
      exists: [409, 'There’s a note with that name again now, so it was left alone.'],
      // Redo comes through here too, so this suits both.
      changed: [409, 'That note has changed since, so it was left alone to keep what came after.'],
    },
  }),
});

/**
 * What to answer for an action's result: [http code, body].
 * @param {Action} action
 * @param {EditResult} result
 * @returns {[number, object]}
 */
export function answerFor(action, result) {
  if (result.status === 'saved') return [200, result];
  // Nothing was saved, so an answer nobody planned for must not read as a success.
  const [code, message] = action.problems[result.status] ?? PROBLEMS[result.status] ?? [500, 'Something went wrong, so nothing was saved.'];
  let error = message;
  if (result.status === 'bad-fields') error = result.problem;
  if (result.status === 'breaks-ladder') {
    const reason = result.problems.length > 1 ? 'that would break these rules' : 'that would break a rule';
    error = `Nothing was saved, because ${reason} of the ladder: ${result.problems.join(' ')}`;
  }
  return [code, error === undefined ? result : { ...result, error }];
}
