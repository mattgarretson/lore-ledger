// Joins what's written about the cast across notes into a relationship web.
// Reads "**Mira & Nilo:** ..." style bullets anywhere, plus sentences in one
// character's note that name another.
import { isWikiData } from './wikidata.js';
import { escapeRegex } from './markdown.js';
import { LABEL_BULLET, parseSections } from './noteshape.js';
import { isCharacter } from './props.js';

/** @typedef {import('./types.js').Note} Note */
/** @typedef {import('./types.js').Cast} Cast */
/** @typedef {import('./types.js').From} From */
/** @typedef {import('./types.js').Theme} Theme */
/** @typedef {import('./types.js').Who} Who */
/** @typedef {import('./types.js').Relationship} Relationship */
/** @typedef {import('./types.js').RelationshipEntry} RelationshipEntry */

/** @param {string} a @param {string} b */
const pairKey = (a, b) => [a, b].sort().join('\u0000');

/**
 * @param {import('./vault.js').Vault} vault
 * @returns {Cast}
 */
export function buildCast(vault) {
  /** @type {Note[]} */
  const notes = [...vault.notes.values()].filter((n) => !n.isBase && !isWikiData(n.id));
  const people = notes.filter(isCharacter);
  const ids = new Set(people.map((p) => p.id));

  /** @type {Map<string, string>} */
  const terms = new Map();
  for (const [term, id] of vault.mentions?.map ?? []) if (ids.has(id)) terms.set(term, id);
  const namesRe = terms.size
    ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${[...terms.keys()].sort((a, b) => b.length - a.length).map(escapeRegex).join('|')})(?![\\p{L}\\p{N}_])`, 'gu')
    : null;
  /** @param {string} text @returns {string[]} */
  const named = (text) => (namesRe ? [...new Set([...text.matchAll(namesRe)].map((m) => /** @type {string} */ (terms.get(m[0]))))] : []);

  /** @param {string} text @returns {string} */
  const render = (text) => vault.renderInline(text);
  /** @param {string} s */
  const plainLinks = (s) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  /** @param {string} s */
  const stem = (s) => s.trim().replace(/['’]s$/, '');

  /** @type {Map<string, RelationshipEntry[]>} */
  const entries = new Map();
  /** @param {string} a @param {string} b @param {RelationshipEntry} entry */
  const add = (a, b, entry) => {
    const key = pairKey(a, b);
    if (!entries.has(key)) entries.set(key, []);
    /** @type {RelationshipEntry[]} */ (entries.get(key)).push(entry);
  };
  /** @type {Map<string, Theme[]>} */
  const themes = new Map(people.map((p) => [p.id, []]));

  for (const note of notes) {
    // In a character's own note: the line of each "**Them & Someone:**" bullet, and who Someone is.
    /** @type {Map<number, string>} */
    const labelled = new Map();
    let line = -1;
    for (const [i, sec] of parseSections(vault.bodies.get(note.id) ?? '').entries()) {
      if (i) line++; // The heading's own line.
      /** @type {From} */
      const from = {
        id: note.id,
        title: note.title,
        section: sec.text,
        slug: note.headings.find((h) => h.text === sec.text)?.slug ?? null,
      };
      for (const words of sec.lines) {
        line++;
        const m = LABEL_BULLET.exec(words);
        if (!m?.[1] || !m[2]) continue;
        const label = plainLinks(m[1]);
        const sides = label.split(/\s*[&/]\s*/);
        const a = sides[0] && terms.get(stem(sides[0]));
        const b = sides[1] && terms.get(stem(sides[1]));
        if (sides.length === 2 && a && b) {
          if (a !== b) {
            add(a, b, { html: render(m[2]), from });
            if (a === note.id || b === note.id) labelled.set(line, a === note.id ? b : a);
          }
          continue;
        }
        const who = named(label);
        if (who.length === 1 && who[0] && !ids.has(note.id)) {
          themes.get(who[0])?.push({ label, html: render(m[2]), from });
        }
      }
    }
    if (!ids.has(note.id)) continue;
    // A character's own note: pull out each sentence naming someone else.
    for (const block of note.blocks) {
      const told = block.line === null ? undefined : labelled.get(block.line);
      let end = 0;
      for (const sentence of block.text.split(/(?<=[.!?])\s+/)) {
        end = block.text.indexOf(sentence, end) + sentence.length;
        for (const other of named(sentence)) {
          if (other === note.id) continue;
          // The bullet's label already gathered everything on its line for these two.
          if (other === told && end <= block.firstLine) continue;
          add(note.id, other, {
            html: render(sentence),
            from: { id: note.id, title: note.title, section: block.section, slug: block.slug },
          });
        }
      }
    }
  }

  /** @param {Note} a @param {Note} b */
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  const list = [...people].sort(byTitle);
  /** @type {Relationship[]} */
  const relationships = [];
  /** @type {{ a: Who, b: Who }[]} */
  const gaps = [];
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      const found = entries.get(pairKey(a.id, b.id));
      /** @param {Note} p @returns {Who} */
      const ref = (p) => ({ id: p.id, title: p.title });
      if (found) relationships.push({ a: ref(a), b: ref(b), entries: found });
      else gaps.push({ a: ref(a), b: ref(b) });
    }
  });

  return {
    people: list.map((p) => ({
      id: p.id,
      title: p.title,
      props: p.props,
      themes: themes.get(p.id) ?? [],
    })),
    relationships,
    gaps,
  };
}

/**
 * @param {Cast} cast
 * @param {string} id
 * @returns {{ with: Who, entries: RelationshipEntry[] }[]}
 */
export function relationshipsFor(cast, id) {
  return cast.relationships
    .filter((r) => r.a.id === id || r.b.id === id)
    .map((r) => ({ with: r.a.id === id ? r.b : r.a, entries: r.entries }));
}
