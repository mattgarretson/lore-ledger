import { listTargets, readReviews } from './targets.js';
import { capture, colorPattern, LIST_ITEM, MOST_COLORS } from './noteshape.js';

// Markdown -> HTML plus everything the wiki needs to know about a note
// (links with context, headings, tasks, searchable blocks).
// Handles the Obsidian flavour: [[wikilinks]], ![[embeds]], #tags, callouts,
// task lists, ==highlights== and ^block-ids. %% is ordinary text.
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import mark from 'markdown-it-mark';

/**
 * @typedef {import('markdown-it').Token} Token
 * @typedef {import('markdown-it').StateInline} StateInline
 * @typedef {import('markdown-it').StateCore} StateCore
 * @typedef {import('./types.js').Rendered} Rendered
 */

/** @typedef {EmbedMeta | {kind:'wiki', toId:string|null, raw:string} | {kind:'mention', toId:string, raw?:never}} LinkMeta */

/**
 * The plain-text names that link to notes, and one pattern that finds them all.
 * @typedef {{ map: Map<string, string>, byId: Map<string, string[]>, re: RegExp }} Mentions
 */

/**
 * What a wikilink's [[...]] says.
 * @typedef {{ target: string, heading: string | null, alias: string | null, display: string }} ParsedLink
 */

/**
 * An ![[embed]], as the renderer hands it to renderEmbed().
 * @typedef {ParsedLink & { kind: 'embed', toId: string | null, slug: string | null, raw: string }} EmbedMeta
 */

/**
 * What a note is rendered with. Only resolve() is required.
 * @typedef {object} RenderEnv
 * @property {(target: string, heading: string | null) => { id: string | null, slug: string | null, href: string }} resolve
 * @property {string | null} [selfId]
 * @property {Record<string, string>} [colorWords]
 * @property {Mentions | null} [mentions]
 * @property {(meta: EmbedMeta) => string} [renderEmbed]
 * @property {(target: string) => boolean} [hasAttachment]
 * @property {Set<string>} [tags]
 */

/** What renderNote() was given, which markdown-it hands on without knowing its shape.
 * @param {import('markdown-it').Env | undefined} env */
const given = (env) => /** @type {RenderEnv} */ (env);

const esc = MarkdownIt().utils.escapeHtml;
export { esc };
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export { escapeRegex } from './noteshape.js';

// Note fragments share a document with the shell and reference sections.
const reserved = new Set(['main', 'sidebar', 'scrim', 'menu-btn', 'crumbs', 'demo-badge', 'search-btn', 'theme-btn',
  'read-warnings', 'read-error', 'palette', 'palette-q', 'palette-list', 'preview', 'toast', 'linked-from', 'mentioned-in']);

/** @param {unknown} s */
export function slugify(s) {
  const slug = String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section';
  return reserved.has(slug) || slug.startsWith('block-') ? 'heading-' + slug : slug;
}

/**
 * @param {string} id
 * @param {string | null} [slug]
 */
export const noteHref = (id, slug) =>
  '/n/' + id.split('/').map(encodeURIComponent).join('/') + (slug ? '#' + slug : '');

/** @param {string} tag */
export const tagHref = (tag) => '/tag/' + tag.split('/').map(encodeURIComponent).join('/');

/**
 * Split the inside of [[...]] into its target, heading and display text.
 * @param {string} inner
 * @returns {ParsedLink}
 */
export function parseLink(inner) {
  const pipe = inner.search(/(?<!\\)\|/);
  const dest = (pipe < 0 ? inner : inner.slice(0, pipe)).replace(/\\$/, '').trim();
  const alias = pipe < 0 ? null : inner.slice(pipe + 1).trim();
  const hash = dest.indexOf('#');
  const target = hash < 0 ? dest : dest.slice(0, hash).trim();
  // [[Note#A#B]] points at B, nested under A.
  const heading = hash < 0 ? null : /** @type {string} */ (dest.slice(hash + 1).split('#').pop()).trim() || null;
  const short = /** @type {string} */ (target.split('/').pop()).replace(/\.md$/i, '');
  const fallback = heading ? (short ? `${short} › ${heading}` : heading) : short;
  return { target, heading, alias, display: alias || fallback };
}

/** Every [[link]] in a line of plain text, like a property's value. */
const WIKILINKS = /\[\[([^\]]+)\]\]/g;

/** A property's value as it reads, with each [[link]] shown as its name. @param {string} text */
export const linkNames = (text) => text.replace(WIKILINKS, (_m, inner) => parseLink(inner).display);

/**
 * A property's value as HTML, with each [[link]] in it working.
 * @param {string} text
 * @param {RenderEnv['resolve']} resolve
 */
export function linkHtml(text, resolve) {
  let html = '';
  let at = 0;
  for (const m of text.matchAll(WIKILINKS)) {
    // Empty brackets are only brackets, as they are in a note.
    if (!capture(m, 1).trim()) continue;
    const link = parseLink(capture(m, 1));
    const { id, href } = resolve(link.target, link.heading);
    html += `${esc(text.slice(at, m.index))}<a class="${id ? 'wl' : 'wl wanted'}" href="${esc(href)}" data-note="${esc(id || link.target)}"${id ? '' : ' aria-description="Note not written yet"'}>${esc(link.display)}</a>`;
    at = m.index + m[0].length;
  }
  return html + esc(text.slice(at));
}

/**
 * @param {StateInline} state
 * @param {boolean} silent
 */
function wikilinkRule(state, silent) {
  const { src, pos } = state;
  if (src[pos] !== '[' || src[pos + 1] !== '[') return false;
  const end = src.indexOf(']]', pos + 2);
  if (end < 0) return false;
  const inner = src.slice(pos + 2, end);
  if (!inner.trim() || inner.includes('\n')) return false;
  if (!silent) {
    const link = parseLink(inner);
    const hit = given(state.env).resolve(link.target, link.heading);
    const open = state.push('link_open', 'a', 1);
    open.attrs = [
      ['href', hit.href],
      ['class', hit.id ? 'wl' : 'wl wanted'],
      ['data-note', hit.id || link.target],
    ];
    if (!hit.id) open.attrs.push(['aria-description', 'Note not written yet']);
    if (hit.slug) open.attrs.push(['data-slug', hit.slug]);
    open.meta = { kind: 'wiki', toId: hit.id, raw: link.target, slug: hit.slug, alias: link.alias };
    state.push('text', '', 0).content = link.display;
    state.push('link_close', 'a', -1);
  }
  state.pos = end + 2;
  return true;
}

/**
 * @param {StateInline} state
 * @param {boolean} silent
 */
function embedRule(state, silent) {
  const { src, pos } = state;
  if (!src.startsWith('![[', pos)) return false;
  const end = src.indexOf(']]', pos + 3);
  if (end < 0) return false;
  const inner = src.slice(pos + 3, end);
  if (!inner.trim() || inner.includes('\n')) return false;
  if (!silent) {
    const link = parseLink(inner);
    const hit = given(state.env).resolve(link.target, link.heading);
    const token = state.push('wiki_embed', '', 0);
    token.meta = { ...link, kind: 'embed', toId: hit.id, slug: hit.slug, raw: link.target };
  }
  state.pos = end + 2;
  return true;
}

/**
 * @param {StateInline} state
 * @param {boolean} silent
 */
function tagRule(state, silent) {
  const { src, pos } = state;
  if (src[pos] !== '#') return false;
  if (pos > 0 && !/[\s([{]/.test(src.charAt(pos - 1))) return false;
  const m = /^#([\p{L}\p{N}_/-]+)/u.exec(src.slice(pos));
  if (!m?.[1] || /^\d+$/.test(m[1])) return false;
  if (!silent) {
    const tag = m[1];
    given(state.env).tags?.add(tag);
    const open = state.push('link_open', 'a', 1);
    open.attrs = [['href', tagHref(tag)], ['class', 'tag']];
    open.meta = { kind: 'tag' };
    state.push('text', '', 0).content = '#' + tag;
    state.push('link_close', 'a', -1);
  }
  state.pos += m[0].length;
  return true;
}

/**
 * Turn "> [!type] Title" blockquotes into callouts.
 * @param {StateCore} state
 */
function calloutRule(state) {
  const { tokens } = state;
  /** @type {Token[]} */
  const expanded = [];
  let start = 0;
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i];
    const paragraph = tokens[i + 1];
    const inline = tokens[i + 2];
    const close = tokens[i + 3];
    if (open?.type !== 'blockquote_open' || !paragraph || inline?.type !== 'inline' || !inline.children || !close) continue;
    const m = /^\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)/.exec(inline.content);
    if (!m) continue;
    const [, type, fold, title] = m;
    if (!type) continue;
    const first = inline.children[0];
    if (first?.type !== 'text' || !first.content.startsWith('[!')) continue;
    // Drop the marker and title from the paragraph; everything after the first
    // line is the callout's body.
    const breakAt = inline.children.findIndex((c) => c.type === 'softbreak' || c.type === 'hardbreak');
    inline.children = breakAt < 0 ? [] : inline.children.slice(breakAt + 1);
    const empty = inline.children.length === 0;
    paragraph.hidden = empty;
    close.hidden = empty;

    const foldable = Boolean(fold);
    open.tag = foldable ? 'details' : 'div';
    open.attrSet('class', `callout callout-${type.toLowerCase()}`);
    if (fold === '+') open.attrSet('open', '');
    let depth = 0;
    for (let j = i; j < tokens.length; j++) {
      const token = tokens[j];
      if (token?.type === 'blockquote_open') depth++;
      if (token?.type === 'blockquote_close' && --depth === 0) {
        token.tag = open.tag;
        break;
      }
    }
    const label = title || type.charAt(0).toUpperCase() + type.slice(1);
    const titleTag = foldable ? 'summary' : 'div';
    const head = new state.Token('html_block', '', 0);
    head.content = `<${titleTag} class="callout-title">${esc(label)}</${titleTag}>\n`;
    // Insert titles in one pass instead of shifting the rest of the
    // document for every callout.
    while (start <= i) {
      const previous = tokens[start++];
      if (previous) expanded.push(previous);
    }
    expanded.push(head);
  }
  if (start) state.tokens = expanded.concat(tokens.slice(start));
}

/** @param {StateCore} state */
function taskRule(state) {
  const { tokens } = state;
  for (const [i, item] of tokens.entries()) {
    const inline = tokens[i + 2];
    if (item.type !== 'list_item_open' || inline?.type !== 'inline' || !inline.children) continue;
    const first = inline.children?.[0];
    const m = first?.type === 'text' && /^\[([ xX/-])\]\s+/.exec(first.content);
    if (!m) continue;
    const checked = m[1] !== ' ';
    if (m[1] === '-') item.attrJoin('class', 'task-dropped');
    first.content = first.content.slice(m[0].length);
    const box = new state.Token('html_inline', '', 0);
    box.content = `<input type="checkbox" disabled${checked ? ' checked' : ''}> `;
    inline.children.unshift(box);
    inline.meta = { ...inline.meta, task: { checked, dropped: m[1] === '-' } };
    item.attrJoin('class', 'task');
  }
}

/**
 * Strip a trailing " ^block-id" and anchor it on the block.
 * @param {StateCore} state
 */
function blockIdRule(state) {
  const { tokens } = state;
  for (const [i, token] of tokens.entries()) {
    if (token.type !== 'inline') continue;
    const last = token.children?.at(-1);
    if (last?.type !== 'text') continue;
    const m = /(?:^|\s)\^([\w-]+)$/.exec(last.content);
    if (!m) continue;
    let owner = tokens[i - 1];
    // A tight list doesn't emit its paragraph tag. A marker in its own
    // paragraph refers to the preceding block, including a whole list.
    if (owner?.hidden && tokens[i - 2]?.type === 'list_item_open') owner = tokens[i - 2];
    else if (owner?.type === 'paragraph_open' && token.content.trim() === '^' + m[1]) {
      let prior;
      for (let j = i - 2; j >= 0; j--) {
        const candidate = tokens[j];
        if (candidate?.level === owner.level && candidate.map && candidate.nesting !== -1) {
          prior = candidate;
          break;
        }
      }
      if (prior) {
        owner.hidden = true;
        const close = tokens[i + 1];
        if (close) close.hidden = true;
        owner = prior;
      }
    }
    if (!owner || !m[1]) continue;
    last.content = last.content.slice(0, m.index);
    owner.attrSet('id', 'block-' + m[1].toLowerCase());
  }
}

/**
 * A paragraph holding only an embed shouldn't wrap block content in <p>.
 * @param {StateCore} state
 */
function embedParagraphRule(state) {
  const { tokens } = state;
  for (let i = 1; i + 1 < tokens.length; i++) {
    const inline = tokens[i];
    const open = tokens[i - 1];
    const close = tokens[i + 1];
    if (open && close && inline?.type === 'inline' && inline.children?.length === 1 && inline.children[0]?.type === 'wiki_embed') {
      open.hidden = true;
      close.hidden = true;
    }
  }
}

/**
 * Automatic links for plain-text names, and colour swatches for the story's
 * colour words. Mentions skip headings and anything already inside a link.
 * @param {StateCore} state
 */
function decorateRule(state) {
  const { Token } = state;
  const env = given(state.env);
  const hues = env.colorWords || {};
  const hueNames = Object.keys(hues);
  const pattern = colorPattern(hueNames);
  const comboRe = hueNames.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?:\\s*\\+\\s*(?:${pattern}))+(?![\\p{L}\\p{N}])`, 'gu')
    : null;
  const wordRe = hueNames.length ? new RegExp(pattern, 'g') : null;

  /** @param {string} word */
  const hueToken = (word) => {
    const t = new Token('html_inline', '', 0);
    t.content = `<span class="hue" style="--c:${hues[word]}">${esc(word)}</span>`;
    t.meta = { text: word };
    return t;
  };
  /** @param {string} content */
  const textToken = (content) => {
    const t = new Token('text', '', 0);
    t.content = content;
    return t;
  };

  /**
   * @param {string} content
   * @returns {Token[]}
   */
  const splitMentions = (content) => {
    const { mentions } = env;
    if (!mentions) return [textToken(content)];
    const { re } = mentions;
    /** @type {Token[]} */
    const out = [];
    let at = 0;
    // matchAll clones the vault-wide expression for every token. With thousands
    // of names that dominates rendering. buildMentions supplies a global pattern
    // of nonempty literals. This synchronous loop always consumes it to the end.
    re.lastIndex = 0;
    for (let m = re.exec(content); m; m = re.exec(content)) {
      const toId = mentions.map.get(m[0]);
      if (!toId || toId === env.selfId) continue;
      if (m.index > at) out.push(textToken(content.slice(at, m.index)));
      const open = new Token('link_open', 'a', 1);
      open.attrs = [['href', noteHref(toId)], ['class', 'mention'], ['data-note', toId]];
      open.meta = { kind: 'mention', toId };
      out.push(open, textToken(m[0]), new Token('link_close', 'a', -1));
      at = m.index + m[0].length;
    }
    if (at < content.length) out.push(textToken(content.slice(at)));
    return out.length ? out : [textToken(content)];
  };

  /**
   * @param {string} content
   * @returns {Token[]}
   */
  const splitHues = (content) => {
    if (!comboRe) return [textToken(content)];
    /** @type {Token[]} */
    const out = [];
    let at = 0;
    for (const m of content.matchAll(comboRe)) {
      if (m.index > at) out.push(textToken(content.slice(at, m.index)));
      // A valid combo links to its page; "Red + Red" stays plain text.
      const words = [...m[0].matchAll(/** @type {RegExp} */ (wordRe))].map((w) => w[0]);
      const linked = new Set(words).size === words.length && words.length <= MOST_COLORS;
      if (linked) {
        const key = [...words].sort((a, b) => hueNames.indexOf(a) - hueNames.indexOf(b)).join('+').toLowerCase();
        const open = new Token('html_inline', '', 0);
        open.content = `<a class="combo" href="/combo/${key}" data-combo="${key}">`;
        out.push(open);
      }
      let inner = 0;
      for (const w of m[0].matchAll(/** @type {RegExp} */ (wordRe))) {
        if (w.index > inner) out.push(textToken(m[0].slice(inner, w.index)));
        out.push(hueToken(w[0]));
        inner = w.index + w[0].length;
      }
      if (linked) {
        const close = new Token('html_inline', '', 0);
        close.content = '</a>';
        out.push(close);
      }
      at = m.index + m[0].length;
    }
    if (at < content.length) out.push(textToken(content.slice(at)));
    return out.length ? out : [textToken(content)];
  };

  state.tokens.forEach((inline, index) => {
    if (inline.type !== 'inline' || !inline.children) return;
    const inHeading = state.tokens[index - 1]?.type === 'heading_open';
    /** @type {Token[]} */
    const next = [];
    let linkDepth = 0;
    inline.children.forEach((child, i) => {
      if (child.type === 'link_open') linkDepth++;
      if (child.type === 'link_close') linkDepth--;
      if (child.type !== 'text' || !child.content) {
        next.push(child);
        return;
      }
      if (linkDepth > 0) {
        next.push(child);
        return;
      }
      // A heading or bold label that is exactly one colour ("### Red", "**Red:**").
      const solo = /^([\p{L}]+)(:?)$/u.exec(child.content);
      const isLabel = inHeading ? /** @type {Token[]} */ (inline.children).length === 1 : /** @type {Token[]} */ (inline.children)[i - 1]?.type === 'strong_open';
      if (solo?.[1] && Object.hasOwn(hues, solo[1]) && isLabel) {
        next.push(hueToken(solo[1]));
        if (solo[2]) next.push(textToken(solo[2]));
        return;
      }
      const pieces = inHeading ? [textToken(child.content)] : splitMentions(child.content);
      for (const piece of pieces) {
        if (piece.type === 'text') {
          for (const part of splitHues(piece.content)) next.push(part);
        } else next.push(piece);
      }
    });
    inline.children = next;
  });
}

export function createMarkdown() {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks: true });
  // Like Obsidian, only link addresses that start with http:// and the like. Guessing at bare
  // names turned a missed space ("left.No one") or a file name ("Note.md") into a website.
  md.linkify.set({ fuzzyLink: false });
  md.use(footnote).use(mark);
  md.inline.ruler.before('link', 'wikilink', wikilinkRule);
  md.inline.ruler.before('image', 'wiki_embed', embedRule);
  md.inline.ruler.before('emphasis', 'wiki_tag', tagRule);
  md.core.ruler.after('text_join', 'obsidian_blockid', blockIdRule);
  md.core.ruler.after('obsidian_blockid', 'obsidian_callout', calloutRule);
  md.core.ruler.after('obsidian_callout', 'obsidian_task', taskRule);
  md.core.ruler.after('obsidian_task', 'obsidian_embed', embedParagraphRule);
  md.core.ruler.after('obsidian_embed', 'obsidian_decorate', decorateRule);
  md.renderer.rules.wiki_embed = (tokens, idx, _opts, env) => tokens[idx] ? given(env).renderEmbed?.(/** @type {EmbedMeta} */ (tokens[idx].meta)) ?? '' : '';

  const defaultOpen = md.renderer.rules.link_open || ((t, i, o, _e, self) => self.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
    const token = tokens[idx];
    if (token && /^[a-z][a-z0-9+.-]*:/i.test(String(token.attrGet('href') ?? ''))) {
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
      token.attrJoin('class', 'external');
    }
    return defaultOpen(tokens, idx, opts, env, self);
  };
  return md;
}

/**
 * Plain text of an inline token's children, with the spans each link occupies and where the
 * first line of it ends.
 * @param {Token[] | null} [children]
 */
function flatten(children = []) {
  let text = '';
  /** @type {number | null} */
  let firstLine = null;
  /** @type {{ meta: LinkMeta, start: number, end: number }[]} */
  const links = [];
  /** @type {{ meta: LinkMeta, start: number } | null} */
  let open = null;
  for (const c of children ?? []) {
    if (c.type === 'text' || c.type === 'code_inline') text += c.content;
    else if (c.type === 'html_inline' && c.meta?.text) text += c.meta.text;
    else if (c.type === 'softbreak' || c.type === 'hardbreak') {
      firstLine ??= text.length;
      text += ' ';
    } else if (c.type === 'image') text += c.content;
    else if (c.type === 'link_open' && c.meta?.kind && c.meta.kind !== 'tag') open = { meta: /** @type {LinkMeta} */ (c.meta), start: text.length };
    else if (c.type === 'link_close' && open) {
      links.push({ ...open, end: text.length });
      open = null;
    } else if (c.type === 'wiki_embed') {
      links.push({ meta: /** @type {LinkMeta} */ (c.meta), start: text.length, end: text.length });
    }
  }
  return { text, links, firstLine: firstLine ?? text.length };
}

/** Use the same visible headings and duplicate numbering in outlines and embeds.
 * @param {Token[]} tokens @param {(line:number)=>string|undefined} [original] */
function headingIds(tokens, original) {
  /** @type {Map<Token, import('./types.js').Heading>} */
  const headings = new Map();
  const used = new Set();
  /** @type {Map<string,number>} */
  const counts = new Map();
  for (const [i, t] of tokens.entries()) {
    if (t.type !== 'heading_open') continue;
    const text = flatten(tokens[i + 1]?.children).text.trim();
    const line = t.map?.[0] ?? -1;
    const base = slugify(text);
    let slug = original?.(line) ?? base;
    let n = counts.get(base) ?? 1;
    while (used.has(slug)) slug = `${base}-${++n}`;
    counts.set(base, n);
    used.add(slug);
    headings.set(t, { level: Number(t.tag.slice(1)), text, slug, line });
  }
  return headings;
}

/** Select from full-note Markdown ranges before rendering the excerpt.
 * @param {import('markdown-it').MarkdownIt} md @param {string} body @param {RenderEnv} env @param {string} slug */
export function excerpt(md, body, env, slug) {
  const source = body;
  const tokens = md.parse(source, env);
  const lines = source.split('\n');
  if (slug.startsWith('block-')) {
    const range = tokens.find(t => t.attrGet('id') === slug)?.map;
    return range ? lines.slice(...range).join('\n') : null;
  }
  if (tokens[0]?.tag === 'h1' && tokens[0].type === 'heading_open') tokens.splice(0, 3);
  const headings = headingIds(tokens);
  for (const [token, h] of headings) {
    if (h.slug !== slug || !token.map) continue;
    const next = [...headings.values()].find(other => other.line > h.line && other.level <= h.level);
    return lines.slice(token.map[1], next?.line).join('\n');
  }
  return null;
}

/**
 * A short HTML excerpt with [start, end) marked.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {number} [radius]
 */
export function snippet(text, start, end, radius = 110) {
  let from = Math.max(0, start - radius);
  let to = Math.min(text.length, end + radius);
  if (from > 0) {
    const space = text.indexOf(' ', from);
    if (space >= 0 && space < start) from = space + 1;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to);
    if (space > end) to = space;
  }
  return (
    (from > 0 ? '… ' : '') +
    esc(text.slice(from, start)) +
    (end > start ? `<mark>${esc(text.slice(start, end))}</mark>` : '') +
    esc(text.slice(end, to)) +
    (to < text.length ? ' …' : '')
  );
}

/**
 * Parse a note body. env needs resolve(); mentions, colorWords, renderEmbed are optional.
 * @param {import('markdown-it').MarkdownIt} md
 * @param {string} body
 * @param {RenderEnv} env
 * @param {{ sourceLines?: boolean, headingSlug?: (line:number)=>string|undefined, embedded?:boolean, leaveOut?: { from: number, to: number }[] }} [options]
 *   leaveOut  body line ranges to also render the note without, as `prose`. Everything else
 *             (headings, links, tasks) still comes from the whole note.
 * @returns {Rendered}
 */
export function renderNote(md, body, env, { sourceLines = false, headingSlug, embedded = false, leaveOut } = {}) {
  env.tags = new Set();
  const tokens = md.parse(body, env);
  const targets = listTargets(body, tokens);

  /** @type {Omit<Rendered, 'html'> & { html?: string }} */
  const out = { title: null, headings: [], refs: [], tasks: [], blocks: [], tags: [] };
  if (!headingSlug && tokens[0]?.type === 'heading_open' && tokens[0].tag === 'h1' && tokens[1]?.type === 'inline') {
    out.title = flatten(tokens[1].children).text.trim();
    tokens.splice(0, 3);
  }

  const headings = headingIds(tokens, headingSlug);
  let section = '';
  /** @type {string | null} */
  let sectionSlug = null;
  for (const [i, t] of tokens.entries()) {
    // Only expose controls on the source note, outside embeds.
    if (t.type === 'list_item_open' && sourceLines && t.map) {
      const item = targets.get(t.map[0]);
      const line = item?.raw ?? '';
      const parts = LIST_ITEM.exec(line);
      if (parts && item?.safe) {
        t.attrSet('data-src', String(t.map[0]));
        t.attrSet('data-raw', line);
        t.attrSet('data-text', capture(parts, 5));
        if (item.wrapped) t.attrSet('data-src-long', '1');
        t.attrSet('data-scope', item.scope);
        if (item.block) t.attrSet('data-block', item.block);
      }
    } else if (t.type === 'heading_open') {
      const heading = headings.get(t);
      if (!heading) continue;
      t.attrSet('id', heading.slug);
      out.headings.push(heading);
      section = heading.text;
      sectionSlug = heading.slug;
    } else if (t.type === 'fence' || t.type === 'code_block') {
      out.blocks.push({ text: t.content, section, slug: sectionSlug, line: t.map?.[0] ?? null, firstLine: 0 });
    } else if (t.type === 'inline') {
      const { text, links, firstLine } = flatten(t.children);
      if (tokens[i - 1]?.type !== 'heading_open' && text.trim()) {
        out.blocks.push({ text, section, slug: sectionSlug, line: t.map?.[0] ?? null, firstLine });
      }
      const task = /** @type {{ checked: boolean, dropped: boolean } | undefined} */ (t.meta?.task);
      if (task) {
        const children = /** @type {Token[]} */ (t.children).filter((c) => !(c.type === 'html_inline' && c.content.startsWith('<input')));
        const item = targets.get(t.map?.[0] ?? -1);
        const reviews = item && readReviews(item);
        out.tasks.push({
          scope: item?.scope ?? '',
          notes: reviews?.notes ?? [],
          notesReadOnly: reviews?.readOnly ?? false,
          checked: task.checked,
          dropped: task.dropped,
          line: t.map?.[0] ?? null,
          html: md.renderer.render(children, md.options, env),
          section,
          slug: sectionSlug,
        });
      }
      for (const link of links) {
        // An image or PDF has no note id, but isn't a note to write.
        const { meta } = link;
        if (meta.kind === 'embed' && !meta.toId && env.hasAttachment?.(meta.target)) continue;
        out.refs.push({
          toId: link.meta.toId ?? null,
          raw: link.meta.raw ?? null,
          kind: link.meta.kind === 'mention' ? 'mention' : 'link',
          section,
          slug: sectionSlug,
          snippet: snippet(text, link.start, link.end),
          blockIndex: i,
        });
      }
    }
  }

  // Embedded fragments link back to the source. Their IDs must never take
  // precedence over a destination in the host note.
  if (embedded) for (const token of tokens) {
    if (token.attrs) token.attrs = token.attrs.filter(([name]) => name !== 'id');
  }
  out.html = md.renderer.render(tokens, md.options, env);
  if (leaveOut) {
    // Top-level blocks know their source lines; everything inside one follows its block.
    // A top-level block with no line, like the footnote list at the end, is always kept.
    let skip = false;
    const kept = tokens.filter((t) => {
      if (t.level === 0 && t.map) {
        const start = t.map[0];
        skip = leaveOut.some((s) => start >= s.from && start < s.to);
      } else if (t.level === 0 && t.nesting !== -1) skip = false;
      return !skip;
    });
    out.prose = md.renderer.render(kept, md.options, env);
  }
  out.tags = [...env.tags];
  return /** @type {Rendered} */ (out);
}
