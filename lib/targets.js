// The renderer and the two ordinary list writers use the same markdown-it token
// ranges. A line number alone can't distinguish moved items, code or repeated text.
import { createHash } from 'node:crypto';
import { blockEnd, readLines, REVIEW, safeToRewrite } from './noteshape.js';

/** @param {unknown} value */
const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('base64url');

/** @param {string[]} lines @param {number} i */
export function attachedBlock(lines, i) {
  const end = blockEnd(lines, i);
  return end > i + 1 ? fingerprint(lines.slice(i, end)) : undefined;
}

/**
 * @typedef {object} Target
 * @property {number} at
 * @property {number | undefined} parent  line of the enclosing item
 * @property {number} end  exclusive, excluding trailing separator lines
 * @property {string} raw
 * @property {string} scope
 * @property {string | undefined} block
 * @property {boolean} safe
 * @property {boolean} wrapped
 * @property {boolean} task
 * @property {string | undefined} review  the review paragraph's words
 * @property {Target[]} children
 */

/** @param {string} body @param {import('markdown-it').Token[]} tokens */
export function listTargets(body, tokens) {
  const lines = readLines(body);
  /** @type {Map<number, Target>} */
  const items = new Map();
  /** @type {Target[]} */
  const parents = [];
  /** @type {string[]} */
  const headings = [];
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const [i, token] of tokens.entries()) {
    if (token.type === 'list_item_close') parents.pop();
    if (!token.map) continue;
    const [at, limit] = token.map;
    const line = lines[at];
    if (!line) continue;
    if (token.type === 'heading_open' && !parents.length) {
      headings.length = Number(token.tag.slice(1)) - 1;
      headings.push(line.raw);
    }
    if (token.type !== 'list_item_open') continue;
    let end = Math.min(limit, lines.length);
    // markdown-it includes trailing blank lines in its ranges, but a closing code fence isn't blank.
    while (end > at + 1) {
      const tail = lines[end - 1];
      if (!tail || tail.text.trim() || tail.code) break;
      end--;
    }
    const paragraph = tokens[i + 1]?.map;
    const words = tokens[i + 2];
    const task = !!words?.meta?.task && words.map?.[0] === at && !line.hidden;
    let review = REVIEW.exec(line.text)?.[1];
    if (review !== undefined && paragraph && paragraph[1] > at + 1) {
      const rest = lines.slice(at + 1, paragraph[1]).map(l => l.text.trim()).filter(Boolean);
      review = [review.trimEnd(), ...rest].filter(Boolean).join(' ');
    }
    const continuation = task && paragraph ? lines.slice(at + 1, paragraph[1]).map((l) => l.raw) : [];
    const scope = fingerprint([headings, parents.map((p) => p.raw), line.raw, continuation]);
    counts.set(scope, (counts.get(scope) ?? 0) + 1);
    /** @type {Target} */
    const item = {
      at, end, parent: parents.at(-1)?.at, raw: line.raw, scope,
      block: end > at + 1 ? fingerprint(lines.slice(at, end).map((l) => l.raw)) : undefined,
      // "- - words" starts two items at one address.
      safe: safeToRewrite(line) && !line.hidden && !items.has(at),
      wrapped: !!paragraph && paragraph[1] - paragraph[0] > 1,
      task, review,
      children: [],
    };
    parents.at(-1)?.children.push(item);
    items.set(at, item);
    parents.push(item);
  }
  // Exact duplicates under the same parents have no durable identity. Only
  // disambiguate by position while the original body is still byte-for-byte equal (LF).
  let revision;
  for (const item of items.values()) {
    if (counts.get(item.scope) !== 1) {
      revision ??= fingerprint(body.replaceAll('\r\n', '\n'));
      item.scope = fingerprint([item.scope, revision, item.at]);
    }
  }
  return items;
}

/** @param {import('./vault.js').Vault} vault @param {string} id @param {string} body */
export function currentTargets(vault, id, body) {
  return listTargets(body, vault.md.parse(body, vault.makeEnv(id)));
}

/**
 * Only direct review children belong to this task. A review with %% in it is
 * left to the source editor, since the forms refuse to save percent signs.
 * @param {Target} task
 */
export function readReviews(task) {
  const rows = [];
  const notes = [];
  for (const child of task.children) {
    if (child.review === undefined) continue;
    rows.push(child);
    notes.push(child.review);
  }
  return { rows, notes, readOnly: rows.some(row => !row.safe || row.wrapped) || notes.some(n => n.includes('%%')) };
}
