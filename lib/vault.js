// Reads the vault and builds the wiki's index: notes, link graph, backlinks and plain-text
// mentions. Also the one way a file changes: editFile(), which keeps the old version for undo.
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collator, createMarkdown, renderNote, excerpt, slugify, noteHref, esc, linkHtml, parseLink, escapeRegex } from './markdown.js';
import { renderBase } from './bases.js';
import { createFile, decodeSource, encodeSource, noteId, readSourceFile, removeFile, replaceFile } from './files.js';
import { History } from './history.js';
import { CALENDAR_ID, SETTINGS_ID, isWikiData, readCalendar, readSettings } from './wikidata.js';
import { buildMagic } from './magic.js';
import { asList, getProp, isCharacter, splitFrontmatter, uniqueTags } from './props.js';
import { capture, panelSections, readLines } from './noteshape.js';
import { buildCast } from './cast.js';

const NOTE_EXT = new Set(['.md', '.base']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif']);
const ATTACHMENT_EXT = new Set([...IMAGE_EXT, '.pdf']);

/**
 * @typedef {import('./types.js').Note} Note
 * @typedef {import('./types.js').Ref} Ref
 * @typedef {import('./types.js').Props} Props
 * @typedef {import('./types.js').Config} Config
 * @typedef {import('./types.js').Magic} Magic
 * @typedef {import('./types.js').Cast} Cast
 * @typedef {import('./types.js').SourceFile} SourceFile
 * @typedef {import('./types.js').EditResult} EditResult
 * @typedef {import('./types.js').EditOutcome} EditOutcome
 * @typedef {import('./markdown.js').Mentions} Mentions
 * @typedef {import('./markdown.js').RenderEnv} RenderEnv
 * @typedef {import('./markdown.js').EmbedMeta} EmbedMeta
 */

/**
 * Which notes a refresh found changed or gone, by id.
 * @typedef {{ changed: string[], removed: string[] }} RefreshSummary
 */

/**
 * A note's file as read, before it's parsed.
 * @typedef {{ mtimeMs: number, ctimeMs: number, size: number, text: string }} CachedFile
 * @typedef {{ rel: string, id: string, isBase: boolean, props: Props, body: string, error: string | null, entry: CachedFile }} ParsedFile
 */

/** Notes that refer to a note: target id -> source id -> the refs. @typedef {Map<string, Map<string, Ref[]>>} RefIndex */

/**
 * What each unwritten note is called in Notes to write, by its links in lower case. [[Quay]], [[quay]]
 * and [[Coast/Quay]] would all open the same note, so they share the fullest name. If there's a
 * [[Hills/Quay]] as well, a plain [[Quay]] could mean either, so it stays by itself.
 * @param {string[]} links
 */
function unwrittenNames(links) {
  /** @type {Map<string, string>} */
  const names = new Map();
  /** @type {Map<string, string[]>} */
  const byName = new Map();
  for (const link of links) {
    const lower = link.toLowerCase();
    if (names.has(lower)) continue;
    names.set(lower, link);
    const last = lower.slice(lower.lastIndexOf('/') + 1);
    byName.set(last, [...byName.get(last) ?? [], lower]);
  }
  const spelled = new Map(names);
  for (const lower of names.keys()) {
    const longer = (byName.get(lower.slice(lower.lastIndexOf('/') + 1)) ?? []).filter((other) => other.endsWith('/' + lower));
    const [fullest] = longer.toSorted((a, b) => b.length - a.length);
    if (fullest && longer.every((other) => other === fullest || fullest.endsWith('/' + other))) names.set(lower, spelled.get(fullest) ?? lower);
  }
  return names;
}

/** @param {string} p */
const toPosix = (p) => p.split(path.sep).join('/');

export class Vault {
  /**
   * @param {string} root
   * @param {Config} [config]
   */
  constructor(root, config = {}) {
    // Use the folder's true long path: short forms like LONGNA~1 crash Node's
    // Windows file watcher.
    try {
      this.root = realpathSync.native(root);
    } catch {
      this.root = root;
    }
    this.name = path.basename(this.root);
    this.boot = randomUUID();
    /** @type {Config} the settings the wiki was started with */
    this.baseConfig = config;
    /** @type {Config} those, with the colors from wiki/Settings if it lists any */
    this.config = config;
    /** @type {import('./types.js').Calendar} from wiki/Calendar */
    this.calendar = { dayZero: null, periods: [] };
    this.md = createMarkdown();
    /** @type {Map<string, CachedFile>} */
    this.cache = new Map(); // relative path -> { mtimeMs, size, text }
    /** @type {Map<string, Note>} */
    this.notes = new Map();
    /** Writes that still need a fresh read, even with unchanged file metadata. @type {Map<string, symbol>} */
    this.invalidated = new Map();
    /** @type {string[]} */
    this.folders = [];
    /** @type {Map<string, string>} lower-case path -> path as written */
    this.attachments = new Map();
    this.attachmentNames = '';
    /** @type {{ path: string, message: string }[]} */
    this.readErrors = [];
    this.version = 0;
    /** @type {Set<(summary: RefreshSummary) => void>} */
    this.listeners = new Set();
    /** @type {Promise<RefreshSummary> | null} */
    this.refreshing = null;
    this.refreshAgain = false;
    /** @type {Map<string, string>} id -> body, without its properties */
    this.bodies = new Map();
    /** @type {Map<string, string>} lower-case id -> id */
    this.byPath = new Map();
    /** @type {Map<string, string[]>} lower-case file name -> ids, shortest path first */
    this.byName = new Map();
    /** @type {Mentions | null} */
    this.mentions = null;
    /** @type {RefIndex} */
    this.linkedFrom = new Map();
    /** @type {RefIndex} */
    this.mentionedIn = new Map();
    /** @type {Map<string, number>} "key\u0000value" -> how many notes have it */
    this.propertyValues = new Map();
    /** @type {import('./types.js').TaskItem[]} */
    this.tasks = [];
    /** @type {RefIndex} links to notes that don't exist, by what the link said */
    this.wanted = new Map();
    /** @type {Magic | null} */
    this.magic = null;
    /** @type {Cast} */
    this.cast = { people: [], relationships: [], gaps: [] };
    /** @type {Map<string, Promise<unknown>>} */
    this.queues = new Map();
    this.history = new History(this.root);
    /** Optional end-of-stage marks for the synthetic benchmark. @type {((stage: string) => void) | undefined} */
    this.onStage = undefined;
  }

  /** @param {(summary: RefreshSummary) => void} fn */
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * @param {string} [dir]
   * @param {string[]} [files]
   * @param {string[]} [folders]
   * @param {{path:string, message:string}[]} [errors]
   * @returns {Promise<{ files: string[], folders: string[], errors: {path:string, message:string}[] }>}
   */
  async walk(dir = '', files = [], folders = [], errors = []) {
    let entries;
    try {
      entries = await fs.readdir(path.join(this.root, dir), { withFileTypes: true });
    } catch (error) {
      // A folder unavailable during sync says nothing about the files below it.
      errors.push({ path: dir || '.', message: /** @type {NodeJS.ErrnoException} */ (error).code || 'Unavailable' });
      return { files, folders, errors };
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        folders.push(rel);
        await this.walk(rel, files, folders, errors);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
    return { files, folders, errors };
  }

  /**
   * Re-read whatever changed on disk and rebuild. Calls never overlap.
   * @returns {Promise<RefreshSummary>}
   */
  async refresh() {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    this.refreshing = (async () => {
      try {
        let result = await this.refreshOnce();
        while (this.refreshAgain) {
          this.refreshAgain = false;
          const more = await this.refreshOnce();
          result = {
            changed: [...new Set([...result.changed, ...more.changed])],
            removed: [...new Set([...result.removed, ...more.removed])],
          };
        }
        return result;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** @returns {Promise<RefreshSummary>} */
  async refreshOnce() {
    const { files, folders, errors } = await this.walk();
    const cache = new Map(this.cache);
    const forced = new Map(this.invalidated);
    this.onStage?.('walk');
    /** @type {Set<string>} */
    const seen = new Set();
    /** @type {string[]} */
    const changed = [];
    /** @type {Map<string, string>} */
    const attachments = new Map();
    for (const error of errors) {
      const prefix = error.path === '.' ? '' : error.path + '/';
      for (const rel of cache.keys()) if (rel.startsWith(prefix)) seen.add(rel);
      for (const rel of this.folders) if (rel.startsWith(prefix)) folders.push(rel);
      for (const [key, rel] of this.attachments) if (rel.startsWith(prefix)) attachments.set(key, rel);
    }

    await Promise.all(
      files.map(async (rel) => {
        const ext = path.extname(rel).toLowerCase();
        if (ATTACHMENT_EXT.has(ext)) {
          attachments.set(rel.toLowerCase(), rel);
          return;
        }
        if (!NOTE_EXT.has(ext)) return;
        seen.add(rel);
        const full = path.join(this.root, rel);
        try {
          const stat = await fs.stat(full);
          const prev = forced.has(rel) ? undefined : cache.get(rel);
          if (prev && prev.mtimeMs === stat.mtimeMs && prev.ctimeMs === stat.ctimeMs && prev.size === stat.size) return;
          const text = (await fs.readFile(full, 'utf8')).replace(/\r(?!\n)/g, '\n');
          cache.set(rel, { mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, size: stat.size, text });
          changed.push(rel);
        } catch (err) {
          // Mid-sync or not downloaded from iCloud yet: keep the last good copy.
          errors.push({ path: rel, message: /** @type {NodeJS.ErrnoException} */ (err).code || /** @type {Error} */ (err).message });
          if (this.cache.has(rel)) return;
          seen.delete(rel);
        }
      }),
    );

    const removed = [...this.cache.keys()].filter((rel) => !seen.has(rel));
    removed.forEach((rel) => cache.delete(rel));
    errors.sort((a, b) => a.path.localeCompare(b.path));
    const warningsChanged = JSON.stringify(errors) !== JSON.stringify(this.readErrors);
    const foldersChanged = folders.slice().sort().join('\n') !== this.folders.slice().sort().join('\n');
    const attachmentNames = [...attachments.keys()].sort().join('\n');
    const dirty = changed.length || removed.length || foldersChanged || attachmentNames !== this.attachmentNames;
    if (dirty || this.version === 0) {
      this.onStage?.('read');
      // build() creates new maps and projections synchronously. Only publish its own
      // fields after every stage succeeds. A failed scan keeps the old cache for retry.
      /** @type {Vault} */
      const next = Object.create(this);
      Object.assign(next, { cache, folders, attachments, attachmentNames });
      next.build();
      Object.assign(this, next);
      for (const rel of [...changed, ...removed]) {
        if (this.invalidated.get(rel) === forced.get(rel)) this.invalidated.delete(rel);
      }
    }
    this.readErrors = errors;
    const publish = dirty || warningsChanged || this.version === 0;
    if (publish) this.version++;
    const summary = { changed: changed.map(noteId), removed: removed.map(noteId) };
    if (this.version > 1 && publish) {
      for (const fn of this.listeners) fn(summary);
    }
    return summary;
  }

  /**
   * Obsidian-style resolution: exact path, then by name (shortest path wins).
   * @param {string} target
   * @returns {string | null}
   */
  resolveId(target) {
    const lower = noteId(toPosix(target).replace(/^\.?\//, '').trim()).toLowerCase();
    if (!lower) return null;
    const found = this.lookupId(lower);
    // Existing short wikilinks can still point to a Markdown note named
    // Table.base if there is no actual Base at that address.
    if (!found && /\.base(?:\.md)*$/.test(lower)) return this.lookupId(lower + '.md');
    return found;
  }

  /** @param {string} lower */
  lookupId(lower) {
    const exact = this.byPath.get(lower);
    if (exact) return exact;
    const candidates = this.byName.get(/** @type {string} */ (lower.split('/').pop())) || [];
    const matching = lower.includes('/')
      ? candidates.filter((id) => id.toLowerCase().endsWith('/' + lower))
      : candidates;
    return matching[0] ?? null;
  }

  /**
   * @param {string} target
   * @returns {string | null | undefined}
   */
  resolveAttachment(target) {
    const lower = toPosix(target).replace(/^\.?\//, '').toLowerCase();
    if (this.attachments.has(lower)) return this.attachments.get(lower);
    const leaf = lower.split('/').pop();
    /** @type {string | null} */
    let best = null;
    for (const [key, rel] of this.attachments) {
      if (key.split('/').pop() === leaf && (!best || rel.length < best.length)) best = rel;
    }
    return best;
  }

  /**
   * A line of a note's text as HTML, for pages that gather lines from several notes.
   * @param {string} text
   * @returns {string}
   */
  renderInline(text) {
    return this.md.renderInline(text, this.makeEnv(null));
  }

  /**
   * @param {string | null} selfId
   * @param {number} [depth]
   * @returns {RenderEnv}
   */
  makeEnv(selfId, depth = 0) {
    return {
      selfId,
      colorWords: this.config.colorWords,
      // Settings notes don't count as mentioning anyone.
      mentions: depth === 0 && !(selfId && isWikiData(selfId)) ? this.mentions : null,
      resolve: (target, heading) => {
        const id = target ? this.resolveId(target) : selfId;
        const slug = heading ? (heading.startsWith('^') ? 'block-' + heading.slice(1).toLowerCase() : slugify(heading)) : null;
        return { id, slug, href: noteHref(/** @type {string} */ (id || target), slug) };
      },
      renderEmbed: (meta) => this.renderEmbed(meta, selfId, depth),
      hasAttachment: (target) => Boolean(this.resolveAttachment(target)),
    };
  }

  /**
   * @param {EmbedMeta} meta
   * @param {string | null} selfId
   * @param {number} depth
   * @returns {string}
   */
  renderEmbed(meta, selfId, depth) {
    const attachment = this.resolveAttachment(meta.target);
    if (attachment && !meta.toId) {
      const src = '/file/' + attachment.split('/').map(encodeURIComponent).join('/');
      const ext = path.extname(attachment).toLowerCase();
      if (IMAGE_EXT.has(ext)) {
        const width = /^\d+/.exec(meta.alias || '')?.[0];
        const alt = meta.alias && !width ? meta.alias : '';
        return `<img class="embed-image" src="${esc(src)}" alt="${esc(alt)}" loading="lazy"${width ? ` width="${width}"` : ''}>`;
      }
      return `<a class="external" href="${esc(src)}" target="_blank" rel="noopener">${esc(/** @type {string} */ (attachment.split('/').pop()))}</a>`;
    }
    if (!meta.toId) {
      return `<a class="wl wanted" href="${esc(noteHref(meta.target))}" data-note="${esc(meta.target)}">${esc(meta.display)}</a>`;
    }
    // A table has no text to show, and a note can't show itself or go on forever.
    if (depth >= 2 || meta.toId === selfId || meta.toId.toLowerCase().endsWith('.base')) {
      return `<a class="wl" href="${esc(noteHref(meta.toId, meta.slug))}" data-note="${esc(meta.toId)}">${esc(meta.display)}</a>`;
    }
    // Select a range only after reading the full code-fence context.
    const source = this.bodies.get(meta.toId) ?? '';
    const block = meta.heading?.startsWith('^') ? meta.heading.slice(1) : null;
    // Missing targets fall back to the complete note.
    const env = this.makeEnv(meta.toId, depth + 1);
    const part = meta.slug ? excerpt(this.md, source, env, meta.slug) ?? source : source;
    const rendered = renderNote(this.md, part, env, { embedded: true });
    const heading = block || !meta.heading ? meta.display : meta.heading;
    const href = esc(noteHref(meta.toId, meta.slug));
    return `<div class="embed"><a class="embed-source wl" href="${href}" data-note="${esc(meta.toId)}">${esc(heading)}</a>${rendered.html}</div>`;
  }

  build() {
    /** @type {Map<string, Note>} */
    const notes = new Map();
    this.byPath = new Map();
    this.byName = new Map();
    this.bodies = new Map();
    /** @type {ParsedFile[]} */
    const parsed = [...this.cache.entries()].map(([rel, entry]) => {
      const isBase = rel.toLowerCase().endsWith('.base');
      const id = noteId(rel);
      const { props, body, error } = isBase ? { props: {}, body: entry.text, error: null } : splitFrontmatter(entry.text);
      return { rel, id, isBase, props, body, error, entry };
    });
    parsed.sort((a, b) => collator.compare(a.id, b.id));

    for (const p of parsed) {
      this.byPath.set(p.id.toLowerCase(), p.id);
      this.bodies.set(p.id, p.body);
      const leaf = /** @type {string} */ (p.id.split('/').pop()).toLowerCase();
      if (!this.byName.has(leaf)) this.byName.set(leaf, []);
      /** @type {string[]} */ (this.byName.get(leaf)).push(p.id);
    }
    // Shortest path wins when two notes share a filename.
    for (const list of this.byName.values()) list.sort((a, b) => a.length - b.length || collator.compare(a, b));

    // wiki/Settings can name the colors, in place of config.json. Read first: rendering uses them.
    const settingsFile = parsed.find((p) => p.id.toLowerCase() === SETTINGS_ID);
    const settings = settingsFile ? readSettings(settingsFile.props) : { colorWords: null, problems: [] };
    this.config = settings.colorWords ? { ...this.baseConfig, colorWords: settings.colorWords } : this.baseConfig;

    this.onStage?.('properties');
    this.mentions = this.buildMentions(parsed);
    this.onStage?.('names');

    for (const p of parsed) {
      const name = path.posix.parse(p.rel).name;
      const folder = p.id.includes('/') ? p.id.slice(0, p.id.lastIndexOf('/')) : '';
      // The rest of a Note is filled in just below.
      const note = /** @type {Note} */ (/** @type {Partial<Note>} */ ({
        id: p.id,
        path: p.rel,
        name,
        folder,
        isBase: p.isBase,
        props: p.props,
        type: p.isBase ? 'Table' : (String(getProp(p.props, 'Type') ?? '') || null),
        mtime: p.entry.mtimeMs,
        warnings: [...(p.error ? [`The properties at the top of this note couldn’t be read: ${p.error}`] : []), ...(p === settingsFile ? settings.problems : [])],
        tags: [],
        aliases: asList(getProp(p.props, 'aliases') ?? getProp(p.props, 'alias')),
      }));
      if (p.isBase) {
        Object.assign(note, { title: name, html: '', prose: null, headings: [], refs: [], tasks: [], blocks: [], words: 0 });
      } else {
        // A character's page shows their Advancement and Abilities in its own panels.
        const leaveOut = isCharacter(note) ? panelSections(readLines(p.body)) : undefined;
        const { prose, ...rendered } = renderNote(this.md, p.body, this.makeEnv(p.id), { sourceLines: true, leaveOut });
        // Keep the heading's capitalisation unless it's the all-caps variant.
        const h1 = rendered.title;
        const title = h1 && h1 !== h1.toUpperCase() ? h1 : name;
        Object.assign(note, rendered, { title, prose: prose ?? null });
        const bodyLines = p.body.split(/\r?\n/);
        note.tasks = rendered.tasks.map((task) => {
          const { notes } = task;
          const env = this.makeEnv(p.id);
          return {
            ...task,
            raw: task.line === null ? null : bodyLines[task.line] ?? null,
            notes,
            notesHtml: notes.map((n) => this.md.renderInline(n, env)),
          };
        });
        note.tags = uniqueTags([...asList(getProp(p.props, 'tags')).map((t) => t.replace(/^#/, '')), ...rendered.tags]);
        note.words = (p.body.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
        this.addPropertyLinks(note);
      }
      const firstBlock = note.blocks[0]?.text ?? '';
      note.excerpt = firstBlock.length > 170 ? firstBlock.slice(0, 170).replace(/\s+\S*$/, '') + '…' : firstBlock;
      notes.set(p.id, note);
    }
    this.notes = notes;
    this.onStage?.('render');

    const calendarFile = parsed.find((p) => p.id.toLowerCase() === CALENDAR_ID);
    if (calendarFile) {
      const { calendar, problems } = readCalendar(calendarFile.props, calendarFile.body);
      this.calendar = calendar;
      for (const problem of problems) notes.get(calendarFile.id)?.warnings.push(problem);
    } else {
      this.calendar = { dayZero: null, periods: [] };
    }

    for (const note of notes.values()) {
      if (note.isBase) {
        const out = renderBase(/** @type {CachedFile} */ (this.cache.get(note.path)).text, [...notes.values()],
          (row, text) => linkHtml(text, this.makeEnv(row.id).resolve));
        note.html = out.html;
        for (const warning of out.warnings) note.warnings.push(warning);
      }
    }
    this.buildLinkGraph();
    this.buildPropertyValues();
    // The wiki/ folder is settings, not writing: its checkboxes aren't open items.
    this.tasks = [...notes.values()]
      .filter((n) => !isWikiData(n.id))
      .flatMap((n) => n.tasks.map((t) => ({ ...t, id: n.id, title: n.title })));
    // A note written in an unexpected way must never take the whole wiki down.
    this.onStage?.('graph');
    try {
      this.magic = buildMagic(this);
    } catch (err) {
      console.error('Could not read the magic notes:', err);
      this.magic = null;
    }
    this.onStage?.('magic');
    try {
      this.cast = buildCast(this);
    } catch (err) {
      console.error('Could not read the cast:', err);
      this.cast = { people: [], relationships: [], gaps: [] };
    }
    this.onStage?.('cast');
  }

  /**
   * Links written as property values ("Parent: [[Mira Fen]]") count as links too.
   * @param {Note} note
   */
  addPropertyLinks(note) {
    for (const [key, value] of Object.entries(note.props)) {
      for (const item of asList(value)) {
        for (const m of item.matchAll(/\[\[([^\]]+)\]\]/g)) {
          const link = parseLink(capture(m, 1));
          const { id: toId } = this.makeEnv(note.id).resolve(link.target, link.heading);
          note.refs.push({
            toId,
            raw: link.target,
            kind: 'link',
            section: 'Properties',
            slug: null,
            snippet: `${esc(key)}: <mark>${esc(link.display)}</mark>`,
            blockIndex: `prop:${key}`,
          });
        }
      }
    }
  }

  /**
   * Names that count as a plain-text mention of a note. Comes from each note's
   * title, explicit aliases, configured properties, and the display text you
   * already use when linking to it ([[Mira Fen|Mira]] teaches "Mira").
   * A single word that also appears in lowercase in the vault ("setting") is an
   * ordinary word, not a name, so it's skipped unless declared in `aliases`.
   * @param {ParsedFile[]} parsed
   * @returns {Mentions | null}
   */
  buildMentions(parsed) {
    /** @type {Set<string>} */
    const lowercaseWords = new Set();
    const writing = parsed.filter(p => !p.isBase && !isWikiData(p.id)).map(p => ({
      ...p, body: readLines(p.body).map(line => line.text.replace(/(`+).*?\1/g, '')).join('\n'),
    }));
    for (const p of writing) {
      for (const m of p.body.matchAll(/\p{L}+/gu)) if (m[0] === m[0].toLowerCase()) lowercaseWords.add(m[0]);
    }
    /** @param {string} term */
    const isCommonWord = (term) => !/\s/.test(term) && lowercaseWords.has(term.toLowerCase());
    /** @type {Map<string, string>} */
    const map = new Map();
    /** @type {Set<string>} */
    const conflicts = new Set();
    /**
     * @param {unknown} term
     * @param {string} id
     * @param {{ force?: boolean }} [options]
     */
    const add = (term, id, { force = false } = {}) => {
      const t = String(term ?? '').trim();
      if (t.length < 3 || /[[\]|#]/.test(t)) return;
      if (!force && (isCommonWord(t) || !/^\p{Lu}/u.test(t))) return;
      if (map.has(t) && map.get(t) !== id) conflicts.add(t);
      map.set(t, id);
    };
    for (const p of writing) {
      add(path.posix.parse(p.rel).name, p.id);
      const h1 = /^#\s+(.+?)\s*$/m.exec(p.body)?.[1];
      if (h1) add(h1, p.id);
      for (const alias of asList(getProp(p.props, 'aliases') ?? getProp(p.props, 'alias'))) add(alias, p.id, { force: true });
      for (const key of this.config.aliasProperties || []) add(getProp(p.props, key), p.id);
    }
    for (const p of writing) {
      for (const m of p.body.matchAll(/\[\[([^\]|#]+)\|([^\]]+)\]\]/g)) {
        const id = this.resolveId(capture(m, 1));
        if (id) add(m[2], id);
      }
    }
    conflicts.forEach((t) => map.delete(t));
    if (!map.size) return null;
    // Search scores every note. Group its names once, after resolving conflicts.
    /** @type {Map<string, string[]>} */
    const byId = new Map();
    for (const [term, id] of map) {
      const terms = byId.get(id) ?? [];
      terms.push(term);
      byId.set(id, terms);
    }
    const terms = [...map.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
    return { map, byId, re: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${terms.join('|')})(?![\\p{L}\\p{N}_])`, 'gu') };
  }

  buildLinkGraph() {
    this.linkedFrom = new Map();
    this.mentionedIn = new Map();
    this.wanted = new Map();
    /**
     * @param {RefIndex} bucket
     * @param {string} toId
     * @param {Note} source
     * @param {Ref} ref
     */
    const push = (bucket, toId, source, ref) => {
      if (!bucket.has(toId)) bucket.set(toId, new Map());
      const sources = /** @type {Map<string, Ref[]>} */ (bucket.get(toId));
      if (!sources.has(source.id)) sources.set(source.id, []);
      /** @type {Ref[]} */ (sources.get(source.id)).push(ref);
    };
    const unwritten = unwrittenNames([...this.notes.values()].filter((n) => !isWikiData(n.id))
      .flatMap((n) => n.refs.flatMap((r) => (!r.toId && r.raw ? [r.raw] : []))));
    for (const note of this.notes.values()) {
      /** @type {Set<string>} */
      const seen = new Set();
      const linkedBlocks = new Set(
        note.refs.filter((r) => r.kind === 'link' && r.toId).map((r) => `${r.toId}|${r.blockIndex}`),
      );
      note.outgoing = new Set();
      for (const ref of note.refs) {
        if (!ref.toId) {
          if (ref.raw && !isWikiData(note.id)) push(this.wanted, unwritten.get(ref.raw.toLowerCase()) ?? ref.raw, note, ref);
          continue;
        }
        if (ref.kind === 'link') note.outgoing.add(ref.toId);
        if (ref.toId === note.id) continue;
        const dedupe = `${ref.kind}|${ref.toId}|${ref.blockIndex}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        if (ref.kind === 'mention') {
          // A paragraph that already links the note isn't also a "mention".
          if (linkedBlocks.has(`${ref.toId}|${ref.blockIndex}`)) continue;
          push(this.mentionedIn, ref.toId, note, ref);
        } else {
          push(this.linkedFrom, ref.toId, note, ref);
        }
      }
    }
  }

  buildPropertyValues() {
    this.propertyValues = new Map();
    for (const note of this.notes.values()) {
      for (const [key, value] of Object.entries(note.props)) {
        for (const item of asList(value)) {
          const k = `${key.toLowerCase()}\u0000${item}`;
          this.propertyValues.set(k, (this.propertyValues.get(k) || 0) + 1);
        }
      }
    }
  }

  /**
   * The one way the wiki changes a file. Changes to the same file wait their turn, each works
   * from the file as it is right now, and the old version is kept for undo. `edit` gets the
   * file's { text, rev } and returns { text, ...anything to pass back }, or { status } to stop
   * there, or null if what it was asked to change isn't there.
   * @param {string} id
   * @param {string} label
   * @param {(current: import('./types.js').ReadableFile) => EditOutcome} edit
   * @param {{ allowBase?: boolean }} [options]
   * @returns {Promise<EditResult>}
   */
  async editFile(id, label, edit, { allowBase = false } = {}) {
    const note = this.notes.get(id);
    if (!note || (note.isBase && !allowBase)) return { status: 'gone' };
    return this.withFile(note, async (current, full) => {
      if (current.text === null) return { status: 'unreadable' };
      const out = edit(/** @type {import('./types.js').ReadableFile} */ (current));
      if (out === null) return { status: 'changed' };
      if ('status' in out) return out;
      const { text, ...extra } = out;
      if (text === current.text) return { status: 'saved', rev: current.rev, ...extra };
      const buf = encodeSource(current, text);
      const { rev: afterRev, text: roundTrip } = decodeSource(buf);
      // Don't confirm a save that changed the submitted text during encoding.
      if (roundTrip !== text) return { status: 'unreadable' };
      const swap = await this.replaceKeepingCopy(note, current, full, buf, { label, afterRev });
      if (!swap) return { status: 'backup-failed' };
      if ('found' in swap) {
        const { found } = swap;
        if (!found) return { status: 'gone' };
        if (found.text === null) return { status: 'unreadable' };
        return allowBase ? { status: 'conflict', rev: found.rev, text: found.text } : { status: 'changed' };
      }

      /** @type {EditResult} */
      const result = { status: 'saved', rev: afterRev, ...extra };
      if (swap.published) result.change = swap.change;
      else result.warning = `Saved. Undo is unavailable. The recovery copy is .wiki-history/${swap.change}.old.`;
      return this.afterWrite(note, result);
    });
  }

  /**
   * Make a note that isn't there yet. There's nothing to keep a copy of, but it's recorded like
   * any other change, so Undo can take it away again.
   * @param {string} rel  its path, ending in .md
   * @param {string} text
   * @param {string} label
   * @returns {Promise<EditResult>}
   */
  async createNote(rel, text, label) {
    const buf = Buffer.from(text, 'utf8');
    const { rev: afterRev, text: roundTrip } = decodeSource(buf);
    if (roundTrip !== text) return { status: 'unreadable' };
    const note = { id: noteId(rel), title: path.posix.parse(rel).name, path: rel };
    return this.oneAtATime(rel, () => this.placeNote(note, buf, { label, afterRev }));
  }

  /**
   * Put a new note's file in place, for a new note and for redoing one.
   * @param {Pick<Note, 'id' | 'title' | 'path'>} note
   * @param {Uint8Array} buf
   * @param {{ label: string, afterRev: string, redid?: string }} details
   * @returns {Promise<EditResult>}
   */
  async placeNote(note, buf, details) {
    let change;
    try {
      change = await this.history.add({ ...details, ...note, before: '', created: true });
    } catch (err) {
      console.error('Could not prepare a record of the new note', err);
    }
    if (!change) return { status: 'backup-failed' };
    /** @type {string[]} */
    const made = [];
    let placed = false;
    try {
      if (!(await this.makeFolder(path.posix.dirname(note.path), made))) return { status: 'gone' };
      placed = await createFile(path.join(this.root, note.path), buf);
      if (!placed) return { status: 'exists' };
    } finally {
      if (!placed) {
        await this.history.discard(change);
        // Only ones made just now, and only while they're empty.
        for (const folder of made.reverse()) await fs.rmdir(folder).catch(() => {});
      }
    }
    /** @type {EditResult} */
    const result = { status: 'saved', id: note.id, rev: details.afterRev };
    if (await this.publishChange(change)) result.change = change;
    else result.warning = 'Saved. Undo is unavailable for this new note.';
    return this.afterWrite(note, result);
  }

  /**
   * Make sure a new note's folder is there, adding the ones just made to `made`. False if part of
   * the way isn't a real folder, like one that has been swapped for a link out of the vault.
   * @param {string} folder
   * @param {string[]} made
   */
  async makeFolder(folder, made) {
    let at = this.root;
    for (const part of folder === '.' ? [] : folder.split('/')) {
      at = path.join(at, part);
      try {
        await fs.mkdir(at);
        made.push(at);
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'EEXIST') throw err;
        if (!(await fs.lstat(at)).isDirectory()) return false;
      }
    }
    return true;
  }

  /**
   * How every write to a note that exists ends, Undo and Redo included: keep a copy of the file as
   * it is now, then swap in the new bytes, or take the file away if there are none. Null if no copy
   * could be kept, and `found` is what was there instead if the file had changed or gone. Neither
   * touches the note.
   * @param {Note} note
   * @param {SourceFile} current
   * @param {string} full
   * @param {Buffer | null} buf
   * @param {{ label: string, afterRev?: string, undid?: string, redid?: string, created?: boolean }} details
   * @returns {Promise<{ found: SourceFile | null } | { change: string, published: boolean } | null>}
   */
  async replaceKeepingCopy(note, current, full, buf, details) {
    let change;
    try {
      change = await this.history.add({ ...details, id: note.id, title: note.title, path: note.path, before: current.buf });
    } catch (err) {
      console.error('Could not prepare recovery copy', err);
    }
    if (!change) return null;
    let replaced = false;
    try {
      const found = buf ? await replaceFile(full, buf, current.rev) : await removeFile(full, current.rev);
      if (found !== undefined) return { found };
      replaced = true;
    } finally {
      if (!replaced) await this.history.discard(change);
    }

    return { change, published: await this.publishChange(change) };
  }

  /** The file is already changed by now. Cleanup or indexing errors must never invite a retry.
   * @param {string} change */
  async publishChange(change) {
    try {
      await this.history.publish(change);
      return true;
    } catch (err) {
      console.error('Could not publish recovery copy', err);
      return false;
    }
  }

  /** @param {Pick<Note, 'path'>} note @param {import('./types.js').Saved} result
   * @param {boolean} [removed]  the write took the file away */
  async afterWrite(note, result, removed = false) {
    // A replacement can have exactly the same length and filesystem timestamp. A file that's gone has nothing to re-read.
    if (removed) this.invalidated.delete(note.path);
    else this.invalidated.set(note.path, Symbol());
    try {
      await this.refresh();
      if (this.invalidated.has(note.path) || this.cache.has(note.path) === removed) throw Error('Could not re-read the saved note');
    } catch (err) {
      console.error('Could not refresh after saving', err);
      result.warning = [result.warning, 'Saved. The wiki couldn’t refresh the note. Reload before editing again.'].filter(Boolean).join(' ');
    }
    return result;
  }

  /**
   * Waits its turn on a note's file, then runs `job` on the file as it is right now.
   * @param {Note} note
   * @param {(current: SourceFile, full: string) => Promise<EditResult>} job
   * @returns {Promise<EditResult>}
   */
  withFile(note, job) {
    return this.oneAtATime(note.path, async () => {
      const full = path.join(this.root, note.path);
      const current = await readSourceFile(full);
      return current ? job(current, full) : { status: 'gone' };
    });
  }

  /**
   * Runs jobs for the same file strictly one after another, so none works from a stale copy.
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} job
   * @returns {Promise<T>}
   */
  oneAtATime(key, job) {
    const run = (this.queues.get(key) ?? Promise.resolve()).catch(() => {}).then(job);
    this.queues.set(key, run);
    const clear = () => {
      if (this.queues.get(key) === run) this.queues.delete(key);
    };
    run.then(clear, clear);
    return run;
  }

  /** The wiki's own recent changes, newest first, and which of them can still be undone, or
   * redone if they've been undone.
   * @returns {Promise<import('./types.js').RecentChange[]>} */
  async recentChanges() {
    const entries = await this.history.review();
    return Promise.all(entries.map(async ({ entry, latest }) => {
      const { name, id, title, label, at, afterRev } = entry;
      const note = this.notes.get(id);
      // Redoing a new note puts back a file that was taken away, so there has to be room for it.
      const remakes = !!entry.created && !!entry.undid;
      let canUndo = false;
      if (latest && (remakes || note?.path === entry.path)) {
        const current = await readSourceFile(path.join(this.root, entry.path)).catch(() => undefined);
        canUndo = (remakes ? current === null : !!current && current.rev === afterRev) && !!(await this.history.verifiedCopy(entry));
      }
      return { change: name, id, title, label, at, undone: !!entry.undid, canUndo };
    }));
  }

  /**
   * Puts a note back how it was before a change, as long as nothing has changed it since. An undo
   * is kept as a change too, so undoing one of those is Redo.
   * @param {string} name
   * @returns {Promise<EditResult>}
   */
  async undoChange(name) {
    const entry = await this.history.read(name);
    if (!entry) return { status: 'gone' };
    const redo = entry.undid !== undefined;
    // Repeated contents (A → B → A → B) mustn't unlock an older change.
    const stillNext = async () => {
      const latest = (await this.history.review()).find(row => row.latest && row.entry.name === name)?.entry;
      return latest?.path === entry.path && latest.id === entry.id && latest.beforeRev === entry.beforeRev && latest.afterRev === entry.afterRev;
    };
    // Its copy is the note's own text now, or the note is gone. The new record holds the way back.
    const retire = async () => {
      try {
        await this.history.remove(name);
        return [];
      } catch (err) {
        console.error('Could not retire history entry', err);
        return ['The old history entry couldn’t be removed.'];
      }
    };

    if (entry.created && entry.undid !== undefined) {
      const { id, title, path: rel, label, undid: redid } = entry;
      return this.oneAtATime(rel, async () => {
        if (!(await stillNext())) return { status: 'changed' };
        const copy = await this.history.verifiedCopy(entry);
        if (!copy) return { status: 'bad-copy' };
        const result = await this.placeNote({ id, title, path: rel }, copy, { label, afterRev: decodeSource(copy).rev, redid });
        if (result.status !== 'saved') return result;
        const warnings = await retire();
        if (warnings.length) result.warning = [result.warning ?? 'Redone.', ...warnings].join(' ');
        return result;
      });
    }

    const note = this.notes.get(entry.id);
    if (!note || note.path !== entry.path) return { status: 'gone' };
    return this.withFile(note, async (current, full) => {
      if (!(await stillNext()) || current.rev !== entry.afterRev) return { status: 'changed' };
      const copy = await this.history.verifiedCopy(entry);
      if (!copy) return { status: 'bad-copy' };
      const swap = await this.replaceKeepingCopy(note, current, full, entry.created ? null : copy, {
        label: entry.label, created: entry.created, afterRev: entry.created ? undefined : decodeSource(copy).rev,
        ...(redo ? { redid: entry.undid } : { undid: entry.redid ?? name }),
      });
      if (!swap) return { status: 'backup-failed' };
      if ('found' in swap) return { status: swap.found ? 'changed' : 'gone' };
      /** @type {EditResult} */
      const result = { status: 'saved', id: entry.id, label: entry.label };
      const warnings = [];
      if (swap.published) result.change = swap.change;
      else warnings.push(`${redo ? 'Undo' : 'Redo'} is unavailable. The text it replaced is .wiki-history/${swap.change}.old.`);
      warnings.push(...await retire());
      if (warnings.length) result.warning = [redo ? 'Redone.' : 'Undone.', ...warnings].join(' ');
      return this.afterWrite(note, result, entry.created);
    });
  }

  /**
   * Watch for changes two ways. A watcher process gives near-instant updates; a
   * slow poll catches anything it misses, since iCloud doesn't always raise file
   * events and the watcher can crash. Either way refresh() only re-reads changes.
   * @param {{ pollMs?: number, debounceMs?: number, restartMs?: number, onWatcherExit?: ((code: number | null) => void) | null }} [options]
   * @returns {() => void}  stops watching
   */
  watch({ pollMs = 10000, debounceMs = 350, restartMs = 5000, onWatcherExit = null } = {}) {
    let stopped = false;
    /** @type {NodeJS.Timeout | undefined} */
    let debounce;
    /** @type {NodeJS.Timeout | undefined} */
    let restart;
    /** @type {import('node:child_process').ChildProcess | null} */
    let child = null;
    const script = fileURLToPath(new URL('./watcher.js', import.meta.url));
    const schedule = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => this.refresh().catch(() => {}), debounceMs);
    };
    const start = () => {
      child = fork(script, [this.root], { silent: true });
      child.on('message', schedule);
      child.on('error', () => {});
      child.on('exit', (code) => {
        if (stopped) return;
        onWatcherExit?.(code);
        restart = setTimeout(start, restartMs);
        restart.unref?.();
      });
    };
    start();
    const poll = setInterval(() => this.refresh().catch(() => {}), pollMs);
    poll.unref?.();
    return () => {
      stopped = true;
      clearTimeout(debounce);
      clearTimeout(restart);
      clearInterval(poll);
      child?.kill();
    };
  }
}
