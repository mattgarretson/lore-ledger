// A note's properties: the YAML block at the top of the file, and what the wiki reads from it.
import YAML from 'yaml';

/** @typedef {import('./types.js').Props} Props */

/**
 * One value of a property, in words. Properties inside it read as "height: tall, age: 30".
 * @param {unknown} v
 * @returns {string}
 */
export const valueText = (v) => {
  if (Array.isArray(v)) return v.map(valueText).join(', ');
  if (!v || typeof v !== 'object') return String(v);
  return Object.entries(v).map(([key, part]) => `${key}: ${part == null ? '' : valueText(part)}`.trim()).join(', ');
};

/**
 * A property's value or values, as a list of strings.
 * @param {unknown} v
 * @returns {string[]}
 */
export const asList = (v) => (v == null ? [] : Array.isArray(v) ? v.map(valueText) : [valueText(v)]);

/** Tags that differ only in capitals are one tag, as in Obsidian. The first spelling is kept.
 * @param {string[]} tags */
export const uniqueTags = (tags) => tags.filter((t, i) => tags.findIndex((other) => other.toLowerCase() === t.toLowerCase()) === i);

/** Whether a tag is the one asked for, or nested under it. @param {string} tag @param {string} asked */
export const tagMatches = (tag, asked) => `${tag.toLowerCase()}/`.startsWith(`${asked.toLowerCase()}/`);

/**
 * @param {Props} props
 * @param {string} name
 */
export const propKey = (props, name) => Object.keys(props).find((k) => k.toLowerCase() === name.toLowerCase());
/**
 * @param {Props} props
 * @param {string} name
 * @returns {unknown}  as free-form as the YAML
 */
export const getProp = (props, name) => {
  const key = propKey(props, name);
  return key === undefined ? undefined : props[key];
};

/**
 * The one definition of a character, for the cast, the colors and the color buttons alike.
 * @param {{ type?: unknown }} note
 */
export const isCharacter = (note) => String(note.type ?? '').toLowerCase() === 'character';

/**
 * A Colors property, however it was written: a list, "Red, Blue", "Red + Blue" or nothing.
 * @param {unknown} raw
 * @returns {string[]}
 */
export const splitColors = (raw) =>
  (raw == null ? [] : Array.isArray(raw) ? raw : String(raw).split(/[,+/&]|\band\b/)).map((s) => String(s).trim()).filter(Boolean);

// Properties travel through JSON and may be displayed as text or used in links.
// YAML also permits cycles, non-finite numbers and escaped lone surrogates.
/** @param {unknown} value @param {Set<object>} parents */
function checkValue(value, parents) {
  if (value && typeof value === 'object') {
    if (parents.has(value)) throw Error('A property refers back to itself.');
    parents.add(value);
    for (const [key, part] of Object.entries(value)) {
      checkValue(key, parents);
      checkValue(part, parents);
    }
    parents.delete(value);
  } else if (typeof value === 'string' && /[\uD800-\uDFFF]/u.test(value)) {
    throw Error('A property contains an incomplete character.');
  } else if (typeof value === 'number' && !Number.isFinite(value)) {
    throw Error('A property contains a number outside the supported range.');
  }
}

/**
 * @param {string} text
 * @returns {{ props: Props, body: string, error: string | null }}
 */
export function splitFrontmatter(text) {
  const src = text.replace(/^﻿/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)(?<=\n)---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { props: {}, body: src, error: null };
  try {
    const parsed = YAML.parse(m[1] ?? '');
    const props = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    checkValue(props, new Set());
    // One that can't be turned into text at all would stop a page later on.
    for (const value of Object.values(props).flat()) String(value);
    return { props, body: src.slice(m[0].length), error: null };
  } catch (err) {
    return { props: {}, body: src.slice(m[0].length), error: /** @type {Error} */ (err).message.split('\n')[0] ?? 'Invalid YAML' };
  }
}

/** A property's value as someone would type it, in quotes only when YAML would misread it bare.
 * @param {string} text @param {boolean} [inList] */
function written(text, inList = false) {
  if (/^[\p{L}\p{N}]/u.test(text) && !(inList && /[,[\]{}]/.test(text))) {
    try {
      if (String(YAML.parse(text) ?? '') === text) return text;
    } catch { /* it needs the quotes */ }
  }
  return JSON.stringify(text);
}

/**
 * A new note's text: its properties, then its body. Null if they wouldn't read back as given.
 * @param {[string, string | string[]][]} entries
 * @param {string} body
 * @returns {string | null}
 */
export function newNoteText(entries, body) {
  const lines = entries.map(([key, value]) =>
    `${/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(key) ? key : JSON.stringify(key)}: ${Array.isArray(value) ? `[${value.map((v) => written(v, true)).join(', ')}]` : written(value)}`);
  const text = (lines.length ? `---\n${lines.join('\n')}\n---\n` : '') + body;
  const back = splitFrontmatter(text);
  const flat = (/** @type {[string, unknown][]} */ list) => JSON.stringify(list.map(([key, value]) => [key, Array.isArray(value), asList(value)]));
  return !back.error && back.body === body && flat(Object.entries(back.props)) === flat(entries) ? text : null;
}

/**
 * The note's text with its Colors property set to `list` and nothing else touched.
 * Handles "Colors: [Red]" and the indented list form Obsidian writes. Returns null
 * if the result wouldn't read back as exactly that change.
 * @param {string} text
 * @param {string[]} list
 * @returns {string | null}
 */
export function withColorsProp(text, list) {
  const open = /^---[ \t]*\n/.exec(text);
  const close = open && /(^|\n)---[ \t]*(?:\n|$)/.exec(text.slice(open[0].length));
  if (!close) return null;
  const head = text.slice(0, open[0].length);
  const block = text.slice(open[0].length, open[0].length + close.index);
  const tail = text.slice(open[0].length + close.index);
  const doc = YAML.parseDocument(block);
  if (doc.errors.length || !YAML.isMap(doc.contents)) return null;
  const keys = doc.contents.items.filter((p) => YAML.isScalar(p.key) && /^colors$/i.test(String(p.key.value)));
  if (keys.length > 1) return null;
  const value = list.map((c) => (/^[\p{L}\p{N} _-]+$/u.test(c) && !/^(?:true|false|null|\d+)$/i.test(c) ? c : JSON.stringify(c))).join(', ');
  const replacement = list.length ? ` [${value}]` : '';
  let changed;
  if (keys[0]) {
    const { key, value: node } = keys[0];
    if (!YAML.isScalar(key) || !key.range || !(YAML.isScalar(node) || YAML.isSeq(node)) || !node.range) return null;
    // Use the YAML value range only. Comments after the value belong to the
    // author. A comment inside a sequence can't safely be assigned to a new item.
    const colon = block.indexOf(':', key.range[1]);
    if (colon < 0 || block.slice(key.range[1], colon).trim()) return null;
    let end = node.range[1];
    while (end > colon + 1 && /\s/.test(block.charAt(end - 1))) end--;
    const replaced = block.slice(colon + 1, end);
    if (/(?:^|\s)#/.test(replaced) || node.anchor || node.tag) return null;
    if (YAML.isSeq(node) && node.items.some((n) => !YAML.isScalar(n) || n.anchor || n.tag || typeof n.value !== 'string')) return null;
    changed = block.slice(0, colon + 1) + replacement + block.slice(end);
  } else {
    changed = `${block}\nColors:${replacement}`;
  }
  const next = `${head}${changed}${tail}`;

  /** @param {Props} props */
  const without = (props) => JSON.stringify(Object.entries(props).filter(([k]) => k.toLowerCase() !== 'colors'));
  const before = splitFrontmatter(text);
  const after = splitFrontmatter(next);
  if (before.error || after.error || before.body !== after.body || without(before.props) !== without(after.props)) return null;
  return JSON.stringify(splitColors(getProp(after.props, 'colors'))) === JSON.stringify(list) ? next : null;
}
