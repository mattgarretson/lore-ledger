// Search across notes, and across the color, pair and triple pages.
import { collator, snippet } from './markdown.js';
import { asList } from './props.js';

/**
 * @typedef {import('./vault.js').Vault} Vault
 * @typedef {import('./types.js').Note} Note
 * @typedef {import('./types.js').Block} Block
 * @typedef {import('./types.js').Magic} Magic
 */

/**
 * One search result: a note, or a color, pair or triple page (which has a url and no id).
 * @typedef {object} SearchResult
 * @property {string | null} id
 * @property {string} title
 * @property {string | null} [type]
 * @property {string} folder
 * @property {string} [url]
 * @property {number} score
 * @property {{ section: string, slug: string | null, snippet: string | null } | null} hit
 */

/**
 * Text as search compares it: lower case, without accents, and with every apostrophe and quote mark
 * straight. Obsidian and phones type curly ones, and the search box usually doesn't.
 * @param {string} text
 */
function fold(text) {
  // Most passages are plain letters, or only have curly quotes and dashes.
  if (!/[^\x00-\x7f]/.test(text)) return text.toLowerCase();
  const straight = text.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
  if (!/[^\x00-\x7f–—…]/.test(straight)) return straight.toLowerCase();
  return straight.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll('ς', 'σ');
}

/** @param {Note} note */
const foldNote = (note) => ({
  title: fold(note.title),
  name: fold(note.name),
  props: fold(Object.values(note.props).flatMap(asList).join(' ')),
  headings: note.headings.map((h) => fold(h.text)),
  blocks: note.blocks.map((b) => ({ ...b, lower: fold(b.text) })),
});
/** Every key typed searches the whole vault, so a note is only folded once. A rebuild makes new
 * notes, which leaves nothing here to go out of date. @type {WeakMap<Note, ReturnType<typeof foldNote>>} */
const foldedNotes = new WeakMap();

/**
 * Where a folded word sits in the text as written, which can be longer than its folded form.
 * @param {string} text
 * @param {string} word
 * @returns {[number, number]}
 */
function locate(text, word) {
  let folded = '';
  /** @type {number[]} */
  const at = [];
  let i = 0;
  for (const char of text) {
    const part = fold(char);
    for (let n = 0; n < part.length; n++) at.push(i);
    folded += part;
    i += char.length;
  }
  const start = folded.indexOf(word);
  return start < 0 ? [0, 0] : [at[start] ?? 0, at[start + word.length] ?? text.length];
}

/**
 * @param {Vault} vault
 * @param {Note} note
 * @param {string[]} terms
 * @param {string} phrase
 * @returns {{ score: number, title: string, result: () => SearchResult } | null}  the result is only made if it's shown
 */
function scoreNote(vault, note, terms, phrase) {
  const folded = foldedNotes.get(note) ?? foldNote(note);
  foldedNotes.set(note, folded);
  const { title, name, props, headings, blocks } = folded;
  const aliases = [...note.aliases, ...(vault.mentions?.byId.get(note.id) ?? [])].map(fold);
  const haystack = [title, name, ...aliases, props, ...headings, ...blocks.map((b) => b.lower)].join('\n');
  if (!terms.every((t) => haystack.includes(t))) return null;

  let score = 0;
  if (title === phrase || name === phrase) score += 1000;
  else if (title.startsWith(phrase) || name.startsWith(phrase)) score += 500;
  else if (title.includes(phrase) || name.includes(phrase)) score += 300;
  if (aliases.includes(phrase)) score += 600;
  else if (aliases.some((a) => a.startsWith(phrase))) score += 400;
  if (props.includes(phrase)) score += 40;

  // Find the best passage: the whole phrase if it occurs, else the most terms.
  /** @type {(Block & { lower: string }) | null} */
  let best = null;
  let bestRank = 0;
  for (const block of blocks) {
    const rank = (block.lower.includes(phrase) ? 10 : 0) + terms.filter((t) => block.lower.includes(t)).length;
    if (rank > bestRank) {
      best = block;
      bestRank = rank;
    }
    if (terms[0]) score += block.lower.split(terms[0]).length - 1;
  }
  /** @param {Block & { lower: string }} block */
  const passage = (block) => {
    const lookFor = /** @type {string} */ (block.lower.includes(phrase) ? phrase : terms.find((t) => block.lower.includes(t)));
    return snippet(block.text, ...locate(block.text, lookFor), 70);
  };
  // A matching heading is the best place to land; otherwise go to the passage.
  const heading = note.headings.find((_h, i) => headings[i]?.includes(phrase));
  if (heading) score += 120;
  /** @returns {SearchResult['hit']} */
  const hit = () => {
    if (heading) {
      const inside = blocks.find((b) => b.slug === heading.slug && terms.some((t) => b.lower.includes(t)));
      return { section: heading.text, slug: heading.slug, snippet: inside ? passage(inside) : null };
    }
    return best && { section: best.section, slug: best.slug, snippet: passage(best) };
  };
  return { score, title: note.title, result: () => ({ id: note.id, title: note.title, type: note.type, folder: note.folder, score, hit: hit() }) };
}

/**
 * Colors, pairs and triples are pages too, so they're findable by name.
 * @param {Magic | null} magic
 * @param {string[]} terms
 * @param {string} phrase
 * @returns {SearchResult[]}
 */
function searchHubs(magic, terms, phrase) {
  if (!magic) return [];
  /**
   * @param {{ name: string, colors: string[], key: string }} x
   * @param {string} words
   */
  const combo = (x, words) => ({ title: x.name, meta: x.colors.join(' + '), url: `/combo/${x.key}`, also: `${x.colors.join(' ')} ${words}` });
  const entries = [
    ...magic.colors.map((c) => ({ title: c.name, meta: `Color · ${c.label}`, url: `/colors/${c.key}`, also: `${c.label} ${c.detail}` })),
    ...magic.pairs.map((p) => combo(p, `${p.gist?.text ?? ''} ${p.early?.text ?? ''}`)),
    ...magic.triples.map((t) => combo(t, t.summary?.text ?? '')),
  ];
  /** @type {SearchResult[]} */
  const out = [];
  for (const entry of entries) {
    const title = fold(entry.title);
    const hay = fold(`${title} ${entry.meta} ${entry.also}`);
    if (!terms.every((t) => hay.includes(t))) continue;
    const score = title === phrase ? 2000 : title.startsWith(phrase) ? 900 : title.includes(phrase) ? 500 : 60;
    out.push({ id: null, title: entry.title, folder: entry.meta, url: entry.url, score, hit: null });
  }
  return out;
}

/**
 * @param {Vault} vault
 * @param {string} query
 * @returns {SearchResult[]}
 */
export function search(vault, query, limit = 25) {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const phrase = terms.join(' ');
  const found = [...vault.notes.values()].map((note) => scoreNote(vault, note, terms, phrase)).filter((x) => x !== null);
  for (const hub of searchHubs(vault.magic, terms, phrase)) found.push({ score: hub.score, title: hub.title, result: () => hub });
  return found.sort((a, b) => b.score - a.score || collator.compare(a.title, b.title)).slice(0, limit).map((x) => x.result());
}
