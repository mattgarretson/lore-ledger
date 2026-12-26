// How a color's wall lines are read: which of the six things each sentence does, which
// part of the line belongs to it, and how pitches and undecided combos get settled.
import { colorPattern, MOST_COLORS } from './noteshape.js';

/** The patterns built for one set of color names. @typedef {ReturnType<typeof buildGrammar>} Grammar */

/**
 * One thing a sentence of a wall line points at. See readWallLine.
 * @typedef {{ kind: 'combo', colors: string[], how: 'named' | 'words', color?: undefined }
 *   | { kind: 'solo', color: string, colors?: undefined, how?: undefined }
 *   | { kind: 'ruledOut', colors: string[], how?: undefined, color?: undefined }
 *   | { kind: 'undecided', colors?: undefined, how?: undefined, color?: undefined }} Read
 */

/** A Read with the part of the line that belongs to it. @typedef {Read & { text: string, lead: string }} WallRead */

/** One idea inside "(Pitch: ...)". @typedef {{ clause: string, text: string, reads: Read[] }} Pitch */

/** @param {string} s */
export const stripMarkup = (s) =>
  s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/(^|\s)\*([^*\s][^*]*)\*/g, '$1$2')
    .trim();

const PITCH = /\(\s*pitch:\s*([^()]*?)\s*\)/gi;
/** @param {string} s */
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** @param {string} s */
const sentencesOf = (s) => s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
/** @param {string} s */
const endWithStop = (s) => s.replace(/[\s,;:]+$/, '').replace(/([^.!?])$/, '$1.');

/** @type {{key: string, grammar: Grammar} | undefined} */
let cached;
/**
 * The patterns for a set of color names. Built once, since the names rarely change.
 * @param {string[]} names
 * @returns {Grammar}
 */
export function wallGrammar(names) {
  const key = JSON.stringify(names);
  if (cached?.key !== key) cached = { key, grammar: buildGrammar(names) };
  return cached.grammar;
}

/** @param {string[]} names */
function buildGrammar(names) {
  const color = `(?<![\\p{L}\\p{N}])(?:${colorPattern(names)})(?![\\p{L}\\p{N}])`;
  const combo = `${color}(?:\\s*\\+\\s*${color})+`;
  const either = `(?:${combo}|${color})`;
  const hedge = '(?:(?:[Mm]aybe|[Pp]robably|[Pp]erhaps|[Pp]ossibly|[Nn]ot|[Nn]or)\\s+)*';
  const entry = `${hedge}(?:${either}|[Bb]oth)`;
  const separator = '\\s*,?\\s*(?:(?:or|and|nor)\\s+)?';
  // Handed off only if the color ends the thought: "is a Blue combo" still points at a pair.
  const soloList = `(${color}(?:\\s*(?:,|\\bor\\b)\\s*(?:or\\s+)?${color})*)(?:['’]s\\s+\\p{L}+)?(?=\\s*(?:[.,;:!?)]|$|\\bbecause\\b|\\bsince\\b))`;
  return {
    color,
    either,
    entry,
    comboRe: new RegExp(combo, 'gu'),
    colorRe: new RegExp(color, 'gu'),
    // "Not Yellow + Blue" rules a combo out, so outside the walls it mustn't count as pointing at it.
    negated: new RegExp(`\\bnot\\s+${color}(?:\\s*\\+\\s*${color})*`, 'giu'),
    // The negative has to sit right against the color: "with no fence is Green + Yellow" rules nothing out.
    denied: new RegExp(
      `(?<![\\p{L}\\p{N}])(?:not|nor|never|no|isn['’]t|aren['’]t|(?:doesn|don)['’]t (?:need|take|use))\\s+(?:(?:a|an|the|solo)\\s+)*(${either}(?:\\s*(?:,|\\bor\\b|\\bnor\\b)\\s*(?:or\\s+)?${either})*)`,
      'giu',
    ),
    handedOff: new RegExp(
      `(?<![\\p{L}\\p{N}])(?:(?:is|are|that['’]s|belongs? to|goes? to|falls? to|stays? with)\\s+(?:(?:usually|always|really|just|still|purely|strictly|all)\\s+)*(?:solo\\s+)?${soloList}|solo\\s+(${color})|(${color})\\s+(?:alone|on its own))`,
      'gu',
    ),
    joined: new RegExp(`(${color})\\s+and\\s+(${color})`, 'gu'),
    run: new RegExp(`${entry}(?:${separator}${entry})+`, 'u'),
    entries: new RegExp(entry, 'gu'),
    // What's left of a piece once its colors and connecting words are gone. Nothing left means no subject of its own.
    connectors: new RegExp(`${either}|\\b(?:maybe|probably|perhaps|possibly|not|nor|or|and|both)\\b|\\+|[().,;:!?]`, 'giu'),
    subject: new RegExp(`^(.+?\\s(?:is|are))\\s+(?:(?:maybe|probably|usually)\\s+)?${either}`, 'u'),
    undecided: /\b(?:combos?|combinations?|fusions?)\b|\b(?:a|some|another|which)\s+(?:pair|triple)\b/i,
  };
}

/** @param {Read} read */
const readId = (read) => JSON.stringify([read.kind, read.color ?? [...(read.colors ?? [])].sort()]);

/**
 * Everything one sentence points at, with no repeats.
 * @param {string} sentence
 * @param {string} self
 * @param {string[]} names
 * @param {Grammar} g
 * @returns {Read[]}
 */
function readSentence(sentence, self, names, g) {
  const parse = (/** @type {string} */ s) => s.split('+').map((p) => p.trim());
  const usable = (/** @type {string[]} */ list) => list.length >= 2 && list.length <= MOST_COLORS && new Set(list).size === list.length && list.every((c) => names.includes(c));
  /** @type {Read[]} */
  const reads = [];
  const add = (/** @type {Read} */ read) => {
    if (!reads.some((r) => readId(r) === readId(read))) reads.push(read);
  };
  let rest = stripMarkup(sentence).replace(g.denied, (_, list) => {
    for (const m of list.matchAll(new RegExp(g.either, 'gu'))) {
      const colors = m[0].includes('+') ? parse(m[0]) : [self, m[0]];
      if (usable(colors)) add({ kind: 'ruledOut', colors });
    }
    return ' ';
  });
  rest = rest.replace(g.comboRe, (m) => {
    if (usable(parse(m))) add({ kind: 'combo', colors: parse(m), how: 'named' });
    return ' ';
  });
  rest = rest.replace(g.handedOff, (_, list, solo, alone) => {
    for (const m of (list ?? solo ?? alone).matchAll(g.colorRe)) if (m[0] !== self) add({ kind: 'solo', color: m[0] });
    return ' ';
  });
  // Whatever color is left leans on this one. "Red and Violet" together, or "Red, Violet or both", also means all three.
  rest = rest.replace(g.joined, (_m, a, b) => {
    if (usable([self, a, b])) add({ kind: 'combo', colors: [self, a, b], how: 'words' });
    return ' ';
  });
  const others = [...new Set([...rest.matchAll(g.colorRe)].map((m) => m[0]))].filter((c) => c !== self);
  for (const other of others) add({ kind: 'combo', colors: [self, other], how: 'words' });
  if (others.length === 2 && /\bboth\b/i.test(rest)) add({ kind: 'combo', colors: [self, ...others], how: 'words' });
  if (!reads.length && g.undecided.test(rest)) add({ kind: 'undecided' });
  return reads;
}

/**
 * The words of a sentence that belong to each thing it points at. Each gets its own
 * clause ("caulking is Orange + Green, gilding is Orange + Red"), or its own turn in a
 * list ("is Orange + Blue, or maybe Orange + Violet"). If neither fits, they share the sentence.
 * @param {string} sentence
 * @param {Read[]} reads
 * @param {string} self
 * @param {string[]} names
 * @param {Grammar} g
 * @returns {string[]}
 */
function piecesOf(sentence, reads, self, names, g) {
  if (reads.length < 2) return reads.map(() => sentence);
  const hasWords = (/** @type {string} */ s) => s.replace(g.connectors, ' ').trim() !== '';

  const clauses = sentence.split(/[,;]\s+/);
  const pointing = clauses.filter((c) => new RegExp(g.color, 'u').test(c));
  if (pointing.length === reads.length && pointing.every(hasWords)) {
    const byClause = reads.map((read) => pointing.find((c) => readSentence(c, self, names, g).some((r) => readId(r) === readId(read))));
    if (byClause.every(Boolean) && new Set(byClause).size === reads.length) return byClause.map((c) => capitalize(endWithStop(/** @type {string} */ (c))));
  }

  const run = g.run.exec(sentence);
  if (!run) return reads.map(() => sentence);
  // The run is made of entries, so it always has some.
  const items = /** @type {RegExpMatchArray} */ (run[0].match(g.entries));
  const tokenFor = (/** @type {Read} */ read) => {
    const words = (/** @type {string} */ item) => item.match(g.colorRe) ?? [];
    let token;
    if (read.kind === 'solo') token = items.find((i) => words(i).length === 1 && words(i)[0] === read.color);
    else if (read.how === 'words' && read.colors.length === 3) {
      if (items.some((i) => /both/i.test(i))) token = read.colors.filter((c) => c !== self).join(' and ');
    } else {
      const wanted = [.../** @type {string[]} */ (read.colors)].sort().join();
      token = items.find((i) => {
        const found = words(i);
        return (found.length === 1 ? [self, found[0]] : found).sort().join() === wanted;
      });
    }
    if (token && read.kind === 'ruledOut') return `not ${token.replace(/^(?:not|nor)\s+/i, '')}`;
    return token;
  };
  const tokens = reads.map(tokenFor);
  if (!tokens.every(Boolean)) return reads.map(() => sentence);
  const before = sentence.slice(0, run.index);
  let after = sentence.slice(run.index + run[0].length);
  // "Yellow + Red, perhaps Yellow + Violet, sails through it": the closing comma goes with the list.
  if (run[0].includes(',')) after = after.replace(/^,\s*/, ' ');
  return tokens.map((token) => capitalize(before + token + after));
}

/**
 * A piece that can't stand alone borrows from what came before: "That's Violet + Yellow."
 * @param {string} piece
 * @param {string[]} sentences
 * @param {number} at
 * @param {string} self
 * @param {string[]} names
 * @param {Grammar} g
 * @returns {{ text: string, lead: string }}
 */
function withContext(piece, sentences, at, self, names, g) {
  const previous = sentences[at - 1];
  if (!previous) return { text: piece, lead: '' };
  if (piece.replace(g.connectors, ' ').trim() === '') {
    const subject = g.subject.exec(stripMarkup(previous));
    if (subject) return { text: `${subject[1]} ${piece.charAt(0).toLowerCase()}${piece.slice(1)}`, lead: '' };
    return { text: piece, lead: previous };
  }
  const backRef = /^(?:\S+\s+){0,2}?(?:that|this|it|they|them|these|those)\b|\b(?:it|them|that|this|these|those)[.!?]?$|\bboth\b/i;
  if (backRef.test(stripMarkup(piece))) return { text: piece, lead: previous };
  // "Sails through the fog" is about whichever earlier sentence set up the fog.
  for (const [, word] of stripMarkup(piece).matchAll(/\bthe\s+(\p{L}+)/giu)) {
    const said = new RegExp(`\\b${word}\\b`, 'i');
    for (let i = at - 1; i >= 0; i--) {
      const lead = sentences[i];
      if (lead && said.test(lead) && !readSentence(lead, self, names, g).length) return { text: piece, lead };
    }
  }
  return { text: piece, lead: '' };
}

/**
 * What one line of a color's wall says, sentence by sentence, since one line often
 * does several things. Each result is one of:
 *   { kind: 'combo', colors, how: 'named' }   "Working in fog is Yellow + Green."
 *   { kind: 'combo', colors, how: 'words' }   "A long crossing usually needs Orange."
 *   { kind: 'solo', color }                   "Every echo is Blue."
 *   { kind: 'ruledOut', colors }              "Not Yellow + Blue."
 *   { kind: 'undecided' }                     "Ringing a bell underwater is a combo."
 * and carries `text`, the part of the line that belongs to it, plus `lead`, any earlier
 * sentence needed to make sense of that part. A combo of three colors is a triple. No
 * results means a plain limit. Anything in "(Pitch: ...)" isn't settled, so it's left to pitchesIn.
 * @param {string} text
 * @param {string} self
 * @param {string[]} names
 * @returns {WallRead[]}
 */
export function readWallLine(text, self, names) {
  const g = wallGrammar(names);
  const sentences = sentencesOf(text.replace(PITCH, ' '));
  return sentences.flatMap((sentence, at) => {
    const reads = readSentence(sentence, self, names, g);
    const pieces = piecesOf(sentence, reads, self, names, g);
    return reads.map((read, i) => ({ ...read, ...withContext(pieces[i] ?? sentence, sentences, at, self, names, g) }));
  });
}

/**
 * The ideas inside "(Pitch: ...)". Each can be accepted or rejected alone: `clause` is its exact wording.
 * @param {string} text
 * @param {string} self
 * @param {string[]} names
 * @returns {Pitch[]}
 */
export function pitchesIn(text, self, names) {
  const g = wallGrammar(names);
  /** @type {Pitch[]} */
  const out = [];
  for (const [, inside] of text.matchAll(PITCH)) {
    if (!inside) continue;
    for (const sentence of sentencesOf(inside)) {
      const bare = sentence.replace(/[.!?]+$/, '');
      const parts = bare.split(/[,;]\s+/);
      const separate = parts.length > 1 && parts.every((p) => readSentence(p, self, names, g).length && p.replace(g.connectors, ' ').trim() !== '');
      for (const clause of separate ? parts : [bare]) {
        out.push({ clause, text: capitalize(endWithStop(clause)), reads: readSentence(clause, self, names, g) });
      }
    }
  }
  return out;
}

/**
 * Settles one pitched idea. Accepting makes it a plain sentence of the line, which then
 * reads like any other. Rejecting removes it. Other ideas in the same pitch stay pitched.
 * Null if the line doesn't pitch that idea.
 * @param {string} raw
 * @param {string} clause
 * @param {boolean} accept
 * @returns {string | null}
 */
export function settlePitch(raw, clause, accept) {
  for (const match of raw.matchAll(PITCH)) {
    const [all, inside] = match;
    if (!inside?.includes(clause)) continue;
    const label = /** @type {RegExpExecArray} */ (/^\(\s*pitch:\s*/i.exec(all))[0];
    // Only the separators touching this clause belong to the edit. Other
    // sentences may contain ellipses or punctuation of their own.
    const at = inside.indexOf(clause);
    const prior = inside.slice(0, at);
    const rest = inside.slice(at + clause.length);
    const following = rest.replace(/^[,;.!?]+\s*/, '');
    const left = following ? prior + following
      : prior.trimEnd().replace(/[,;]$/, () => rest);
    const replacement = [accept ? capitalize(endWithStop(clause)) : '', left && !/^[.!?]+$/.test(left) ? `${label}${left})` : ''].filter(Boolean).join(' ');
    const before = raw.slice(0, match.index);
    const after = raw.slice(match.index + all.length);
    // Close the gap left by a rejection without touching spaces elsewhere.
    if (!replacement && /\s$/.test(before)) return (before + after.trimStart()).trim();
    return (before + replacement + after).trim();
  }
  return null;
}

/**
 * Names the colors in a wall line that says "is a combo", leaving the rest of the line
 * as written. Null if the line has no undecided sentence, or wouldn't read correctly after.
 * @param {string} raw
 * @param {string} self
 * @param {string[]} names
 * @param {string[]} colors
 * @returns {string | null}
 */
export function decideWallLine(raw, self, names, colors) {
  const parts = raw.split(/((?<=[.!?])\s+)/);
  const candidates = parts.filter((part) => {
    const reads = readWallLine(part, self, names);
    return reads.length === 1 && reads[0]?.kind === 'undecided';
  });
  if (candidates.length !== 1) return null;
  const [sentence] = candidates;
  if (!sentence) return null;
  const at = parts.indexOf(sentence);
  const named = colors.join(' + ');
  // Modifiers like “two-color” belong to the phrase. Never cross another
  // article, or “an island is a combo” would lose “an island is” as well.
  const phrase = /\b(?:an?|some|another)\s+(?:(?:two|three|2|3)[- ]colou?r\s+)?(?:combos?|combinations?|fusions?|pair|triple)\b(,?\s*(?:which one\s+)?(?:is\s+)?(?:TBD|undecided)\b|\s*\([^()]*\))?/i;
  parts[at] = phrase.test(sentence)
    ? sentence.replace(phrase, (_all, tail = '') => {
        // A note about being undecided goes once it's decided. Any other aside stays.
        const keep = tail.trim().startsWith('(') && !/^\s*\(\s*(?:(?:which(?: one)?\s*)?(?:TBD|undecided)?[.?]*)\s*\)$/i.test(tail);
        return named + (keep ? tail : '');
      })
    : sentence.replace(/([.!?]*)(\s*)$/, ` (${named})$1$2`);
  const out = parts.join('');
  const after = readWallLine(parts[at], self, names);
  const want = [...colors].sort().join();
  const landed = after.some((r) => r.kind === 'combo' && [...r.colors].sort().join() === want);
  return landed && !after.some((r) => r.kind === 'undecided') ? out : null;
}

