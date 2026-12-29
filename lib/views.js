// What the pages are sent: the vault's notes and links, shaped for reading.
import { relationshipsFor } from './cast.js';
import { growthOn, ownLevel, whyNot } from './abilities.js';
import { stateOn } from './ladder.js';
import { powersFor, stepName, tierOf } from './magic.js';
import { collator, linkNames, parseLink } from './markdown.js';
import { asList, propKey, tagMatches } from './props.js';

/** @typedef {import('./vault.js').Vault} Vault */
/** @typedef {import('./types.js').Note} Note */
/** @typedef {import('./types.js').Ref} Ref */

/**
 * A folder in the sidebar's tree, with the ids of the notes right in it.
 * @typedef {object} TreeNode
 * @property {string} name
 * @property {string} path
 * @property {TreeNode[]} folders
 * @property {string[]} notes
 * @property {number} [count]  notes in it and every folder under it
 */

/** What to look for on the browse page. @typedef {{ key?: string, value?: string, tag?: string, folder?: string }} BrowseQuery */

/**
 * The properties a table can't show just as they are: the ones that link to notes, or have more
 * properties inside them. Most notes have none, so there's nothing to send for those.
 * @param {Vault} vault
 * @param {Note} note
 * @returns {Record<string, import('./types.js').PropertyItem[]> | undefined}
 */
function shownProperties(vault, note) {
  const nested = (/** @type {unknown} */ value) => [value].flat().some((v) => v && typeof v === 'object');
  const special = Object.entries(note.props).map(([key, value]) => ({ key, value, items: asList(value) }))
    .filter(({ value, items }) => nested(value) || items.some((item) => /\[\[/.test(item)));
  if (!special.length) return undefined;
  return Object.fromEntries(special.map(({ key, items }) => [key, items.map((item) => ({ text: linkNames(item), link: propertyLink(vault, note.id, item) }))]));
}

/**
 * @param {Vault} vault
 * @param {Note} note
 */
function summary(vault, note) {
  return {
    id: note.id,
    title: note.title,
    name: note.name,
    folder: note.folder,
    type: note.type,
    isBase: note.isBase,
    props: note.props,
    shown: shownProperties(vault, note),
    tags: note.tags,
    mtime: note.mtime,
    words: note.words,
    excerpt: note.excerpt,
    openTasks: note.tasks.filter((t) => !t.checked).length,
    linkedFromCount: vault.linkedFrom.get(note.id)?.size || 0,
    mentionedInCount: vault.mentionedIn.get(note.id)?.size || 0,
  };
}

/** @param {Vault} vault */
export function tree(vault) {
  /** @type {TreeNode} */
  const root = { name: vault.name, path: '', folders: [], notes: [] };
  const nodes = new Map([['', root]]);
  /** @type {(folder: string) => TreeNode} */
  const ensure = (folder) => {
    if (nodes.has(folder)) return /** @type {TreeNode} */ (nodes.get(folder));
    const cut = folder.lastIndexOf('/');
    const parent = ensure(cut < 0 ? '' : folder.slice(0, cut));
    /** @type {TreeNode} */
    const node = { name: folder.slice(cut + 1), path: folder, folders: [], notes: [] };
    parent.folders.push(node);
    nodes.set(folder, node);
    return node;
  };
  vault.folders.forEach(ensure);
  for (const note of vault.notes.values()) ensure(note.folder).notes.push(note.id);
  /** @type {(node: TreeNode) => number} */
  const count = (node) => {
    node.folders.sort((a, b) => collator.compare(a.name, b.name));
    node.notes.sort((a, b) => {
      const A = /** @type {Note} */ (vault.notes.get(a));
      const B = /** @type {Note} */ (vault.notes.get(b));
      return Number(B.isBase) - Number(A.isBase) || collator.compare(A.title, B.title);
    });
    node.count = node.notes.length + node.folders.reduce((sum, f) => sum + count(f), 0);
    return node.count;
  };
  count(root);
  return root;
}

/** @param {Vault} vault */
function tagCounts(vault) {
  /** By its lower case form, and shown as first written. @type {Map<string, { tag: string, count: number }>} */
  const counts = new Map();
  for (const note of vault.notes.values()) {
    for (const tag of note.tags) {
      const found = counts.get(tag.toLowerCase());
      if (found) found.count++;
      else counts.set(tag.toLowerCase(), { tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => collator.compare(a.tag, b.tag));
}

/** @param {Vault} vault */
export function indexView(vault) {
  return {
    version: vault.version,
    boot: vault.boot,
    vaultName: vault.name,
    demo: vault.baseConfig.demo === true,
    colorWords: vault.config.colorWords || {},
    calendar: vault.calendar,
    tree: tree(vault),
    notes: [...vault.notes.values()].map((n) => summary(vault, n)),
    openTaskCount: vault.tasks.filter((t) => !t.checked).length,
    tags: tagCounts(vault),
    wanted: [...vault.wanted.entries()].map(([name, sources]) => ({
      name,
      sources: [...sources.keys()].map((id) => ({ id, title: /** @type {Note} */ (vault.notes.get(id)).title })),
    })),
    readErrors: vault.readErrors,
  };
}

/**
 * The notes a set of links comes from, and the passages in each.
 * @param {Vault} vault
 * @param {Map<string, Ref[]>} sources  note id -> its links
 */
function sourcesOf(vault, sources) {
  return [...sources.entries()].map(([from, items]) => {
    const source = /** @type {Note} */ (vault.notes.get(from));
    return {
      id: from,
      title: source.title,
      type: source.type,
      items: items.map(({ section, slug, snippet }) => ({ section, slug, snippet })),
    };
  });
}

/**
 * @param {Vault} vault
 * @param {Map<string, Map<string, Ref[]>>} bucket  linkedFrom or mentionedIn
 * @param {string} id
 */
function backlinkList(vault, bucket, id) {
  const sources = bucket.get(id);
  if (!sources) return [];
  return sourcesOf(vault, sources).sort((a, b) => b.items.length - a.items.length || collator.compare(a.title, b.title));
}

/**
 * @param {Vault} vault
 * @param {string} source
 * @param {string} item
 */
function propertyLink(vault, source, item) {
  const m = /^\s*\[\[([^\]]+)\]\]\s*$/.exec(item);
  if (!m) return null;
  const link = parseLink(m[1] ?? '');
  const { id, href } = vault.makeEnv(source).resolve(link.target, link.heading);
  return { href, id: id ?? link.target, wanted: !id };
}

/**
 * @param {Vault} vault
 * @param {string} id
 * @returns {import('./types.js').NotePage|null}
 */
export function noteView(vault, id) {
  const note = vault.notes.get(id);
  if (!note) return null;
  const outgoing = [...note.outgoing]
    .filter((other) => other !== id)
    .map((other) => ({ id: other, title: /** @type {Note} */ (vault.notes.get(other)).title, type: /** @type {Note} */ (vault.notes.get(other)).type }))
    .sort((a, b) => collator.compare(a.title, b.title));
  const propsView = Object.entries(note.props).map(([key, value]) => {
    const items = asList(value).map((item) => ({
      text: linkNames(item),
      link: propertyLink(vault, id, item),
      browse: !/\[\[/.test(item) && (vault.propertyValues.get(`${key.toLowerCase()}\u0000${item}`) || 0) > 1,
    }));
    return { key, items };
  });
  return {
    ...summary(vault, note),
    html: note.html,
    // Only when their panels can show those sections: without the magic system they stay in the prose.
    prose: vault.magic?.people.some((p) => p.id === id) ? note.prose : null,
    headings: note.headings,
    tasks: note.tasks,
    warnings: note.warnings,
    linkedFrom: backlinkList(vault, vault.linkedFrom, id),
    mentionedIn: backlinkList(vault, vault.mentionedIn, id),
    outgoing,
    propsView,
    powers: powersFor(vault.magic, id),
    ability: vault.magic?.abilities.find((a) => a.id === id) ?? null,
    isCharacter: vault.cast.people.some((p) => p.id === id),
    relationships: relationshipsFor(vault.cast, id),
    themes: vault.cast.people.find((p) => p.id === id)?.themes ?? [],
    obsidianUrl: `obsidian://open?vault=${encodeURIComponent(vault.name)}&file=${encodeURIComponent(note.id)}`,
  };
}

/**
 * For a link to a note that doesn't exist yet.
 * @param {Vault} vault
 * @param {string} name
 * @returns {import('./types.js').Missing}
 */
export function missingView(vault, name) {
  const lower = name.toLowerCase();
  const names = [...vault.wanted.keys()];
  // A link without its folders may be listed under one that has them.
  const raw = names.find((w) => w.toLowerCase() === lower) ?? names.find((w) => w.toLowerCase().endsWith('/' + lower));
  const obsidianUrl = `obsidian://new?vault=${encodeURIComponent(vault.name)}&file=${encodeURIComponent(raw ?? name)}`;
  if (raw === undefined) return { name, sources: [], obsidianUrl };
  return { name: raw, sources: sourcesOf(vault, /** @type {Map<string, Ref[]>} */ (vault.wanted.get(raw))), obsidianUrl };
}

/**
 * @param {Vault} vault
 * @param {BrowseQuery} query
 */
export function browse(vault, { key, value, tag, folder }) {
  let list = [...vault.notes.values()];
  if (tag) list = list.filter((n) => n.tags.some((t) => tagMatches(t, tag)));
  if (key) {
    list = list.filter((n) => {
      const k = propKey(n.props, key);
      return k !== undefined && asList(n.props[k]).includes(/** @type {string} */ (value));
    });
  }
  if (folder !== undefined) list = list.filter((n) => n.folder === folder || n.folder.startsWith(folder + '/'));
  return list.map((n) => summary(vault, n)).sort((a, b) => collator.compare(a.title, b.title));
}


/**
 * Everyone's standing on one day, plus the step history the chart draws.
 * @param {Vault} vault
 * @param {number | null} asked  null for the latest milestone or dated ability
 * @returns {import('./types.js').DayView | null}
 */
export function dayView(vault, asked) {
  const magic = vault.magic;
  if (!magic) return null;
  // Acquisitions are useful stops even after the final step change. A missing
  // link is a placeholder, and undated abilities don't invent a Day 0 event.
  const dates = magic.people.flatMap((p) => [
    ...p.milestones.map((m) => m.day),
    ...p.abilities.flatMap((a) => a.id && a.day !== null ? [a.day] : []),
    ...p.abilities.flatMap((a) => a.id ? a.progress.map((n) => n.day) : []),
  ]);
  const days = [...new Set(dates)].filter(Number.isSafeInteger).sort((a, b) => a - b);
  const day = asked ?? days.at(-1) ?? 0;
  const people = magic.people.map((p) => {
    const state = stateOn(p.milestones, day, magic.names);
    /** @type {{ day: number, step: number }[]} */
    const steps = [];
    // The last entry on each day wins. Milestones retain the note's order.
    const endOfDay = new Map(p.milestones.map(m => [m.day, m.step]));
    for (const [d, step] of [...endOfDay].sort(([a], [b]) => a - b)) {
      if (steps.at(-1)?.step !== step) steps.push({ day: d, step });
    }
    // The abilities they'd picked up by then and could use that day.
    const shown = new Set();
    const abilities = p.abilities.flatMap((a) => {
      const ability = magic.abilities.find((x) => x.id === a.id);
      // Listed twice by mistake, it still shows once.
      if (!ability || shown.has(ability.id) || (a.day !== null && a.day > day) || whyNot(ability, state, magic.names)) return [];
      shown.add(ability.id);
      const { level, since } = ownLevel(a, day);
      const latest = a.progress.filter((n) => n.day <= day).reduce((last, n) => !last || n.day >= last.day ? n : last, /** @type {(typeof a.progress)[number] | null} */ (null));
      return [{ id: ability.id, title: ability.title, level, since, growth: growthOn(ability, state, level), latest: latest?.html ?? '' }];
    });
    return { id: p.id, title: p.title, colors: p.colors, state, stepName: stepName(magic, state), tier: tierOf(state), steps, abilities };
  });
  return { day, days, people, stepNames: magic.ladder.steps, scale: magic.scale, hexes: magic.hexes };
}
