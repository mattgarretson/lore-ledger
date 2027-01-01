// Search: Ctrl K or /, with recent notes before you've typed anything. The server looks through
// every note, so what it finds is shown in its order.
import { render } from 'preact';
import { Button, Command, Dialog, Empty, file, Icon, user, zap } from './entis/index.js';
import { Mark } from './components.js';
import { $, api, noteUrl, store, stored } from './shared.js';
import { index, notesById, world } from './data.js';
import { hidePreview } from './preview.js';

/** @typedef {{ title: string, note?: string, url: string, group: string, type?: string | null, find?: string }} Found */
/** @type {(url:string)=>void} */
let go = () => {};
/** @param {typeof go} navigate */
export const initPalette = (navigate) => { go = navigate; };

const host = $('#palette');
let open = false;
/** Counts openings, so each one starts with an empty box. */
let times = 0;
/** @type {Found[]} */
let found = [];
let message = '';
let failed = false;
/** @type {number | undefined} */
let searchTimer;
/** @type {AbortController | undefined} */
let search;
let searchToken = 0;

/** @param {Found[]} items @param {string} [instead]  what to say when there are none */
function show(items, instead = 'No recent notes yet.') {
  found = items;
  message = instead;
  draw();
}

/** What stands in front of a result: a color or pair's own colors, or what kind of note it is. @param {Found} item */
function Sign({ url, type }) {
  const [, kind, key] = /^\/(colors|combo)\/(.+)$/.exec(url) ?? [];
  const combo = [...world.magic?.pairs ?? [], ...world.magic?.triples ?? []].find((x) => kind === 'combo' && x.key === decodeURIComponent(key ?? ''));
  const color = world.magic?.colors.find((c) => kind === 'colors' && c.key === decodeURIComponent(key ?? ''));
  if (combo || color) return <Mark names={combo?.colors ?? (color ? [color.name] : [])} decorative />;
  return <Icon of={type === 'Character' ? user : type === 'Ability' ? zap : file} />;
}

function Palette() {
  const again = () => {
    host.querySelector('input')?.focus();
    failed = false;
    show([], 'Searching…');
    runSearch();
  };
  const typed = (/** @type {InputEvent} */ e) => {
    stopSearch();
    failed = false;
    show([], 'Searching…');
    if (!e.isComposing) searchTimer = setTimeout(runSearch, 70);
  };
  const composed = () => {
    stopSearch();
    if (open) searchTimer = setTimeout(runSearch, 70);
  };
  return (<Dialog open={open} onClose={closePalette} title="Search" size="lg" motion="fade" className="palette">
    <div onInput={typed} onCompositionEnd={composed}><Command key={times} label="Search the vault" placeholder="A note, a color or a few words"
      items={found.map((item, i) => ({
        id: 'r' + i, label: item.title, group: item.group, note: item.note, icon: <Sign {...item} />,
        // The server has already decided these match, whatever the words in them.
        keywords: item.find, onSelect: () => choose(item),
      }))}
      empty={failed ? <Empty kind="search" bare headingLevel={0} title={message} action={<Button size="sm" variant="secondary" onClick={again}>Try again</Button>} /> : message} /></div>
  </Dialog>);
}
const draw = () => render(<Palette />, host);

// Two files in one folder can share a display heading. Keep the filename
// visible whenever the title alone wouldn't identify the path.
/** @param {import('../lib/types.js').NoteSummary} note */
function noteMeta(note) {
  return note.title !== note.name ? note.id : note.folder || note.type || 'Vault root';
}

// Search and Overview share the same browser history. Missing notes don't
// use a slot, and reading the list never writes it back to storage.
export function recentlyViewed() {
  return [...new Set(stored('wiki-recent'))].map(id => notesById.get(id)).filter(n => n !== undefined).slice(0, 5);
}

export function recentlyEdited() {
  return index.notes.filter(n => !n.isBase).sort((a, b) => b.mtime - a.mtime);
}

function recentItems() {
  const seen = recentlyViewed();
  const edited = recentlyEdited().filter(n => !seen.includes(n)).slice(0, 5);
  /** @param {string} group @returns {(n: import('../lib/types.js').NoteSummary) => Found} */
  const toItem = (group) => (n) => ({ title: n.title, note: noteMeta(n), url: noteUrl(n.id), group, type: n.type });
  return [...seen.map(toItem('Recently viewed')), ...edited.map(toItem('Recently edited'))];
}

/** The words of a passage, without what marks the match in it. @param {string} [html] */
function plain(html = '') {
  const box = document.createElement('template');
  box.innerHTML = html;
  return box.content.textContent ?? '';
}

async function runSearch() {
  const q = (host.querySelector('input')?.value ?? '').trim();
  const token = ++searchToken;
  if (!q) return show(recentItems());
  search = new AbortController();
  const response = await api(`/api/search?q=${encodeURIComponent(q)}`, { signal: search.signal }).catch(() => null);
  if (!open || token !== searchToken) return;
  const results = response?.body.results;
  if (!response?.ok || !Array.isArray(results) || !results.every(r =>
    typeof r?.title === 'string' && typeof r.folder === 'string'
    && (typeof r.url === 'string' || (r.url == null && typeof r.id === 'string'))
    && (r.hit == null || (typeof r.hit.section === 'string' && (r.hit.slug == null || typeof r.hit.slug === 'string')
      && (r.hit.snippet == null || typeof r.hit.snippet === 'string'))))) {
    failed = true;
    return show([], 'Search couldn’t load.');
  }
  show(results.map((r, i) => {
    const note = notesById.get(r.id);
    return {
      title: r.hit?.section ? `${r.title} › ${r.hit.section}` : r.title, group: i ? 'More results' : 'Best match', find: q, type: note?.type,
      note: [note ? noteMeta(note) : r.folder, plain(r.hit?.snippet)].filter(Boolean).join(' · '),
      url: r.url ?? noteUrl(r.id, r.hit?.slug),
    };
  }), `Nothing in the vault matches “${q}”.`);
}

function stopSearch() {
  clearTimeout(searchTimer);
  searchToken++;
  search?.abort();
}

/** Where the cursor was before, and what was selected. The browser gives the box back without it.
 * @type {{ box: HTMLInputElement | HTMLTextAreaElement, from: number | null, to: number | null } | null} */
let place = null;

export function openPalette() {
  if (!index) return;
  if (open) return host.querySelector('input')?.focus();
  const box = document.activeElement;
  place = box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement ? { box, from: box.selectionStart, to: box.selectionEnd } : null;
  stopSearch();
  hidePreview();
  open = true;
  failed = false;
  times++;
  show(recentItems());
}
function closePalette() {
  open = false;
  stopSearch();
  draw();
  const last = place;
  place = null;
  // Entis gives the keyboard back once its box has faded, so this waits for that.
  last?.box.addEventListener('focus', () => {
    if (last.from !== null) last.box.setSelectionRange(last.from, last.to);
  }, { once: true });
}
/** @param {Found} item */
function choose(item) {
  closePalette();
  // The box gives the keyboard back first, so a page that won't be left still has it.
  requestAnimationFrame(() => requestAnimationFrame(() => go(item.url)));
}

document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
    return;
  }
  const typing = e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);
  if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    openPalette();
  }
  if (e.key === 'Escape') hidePreview();
});

export const paletteIsOpen = () => open;

/** @param {{id:string}} note */
export function rememberNote(note) {
  const others = stored('wiki-recent').filter((id) => id !== note.id);
  store('wiki-recent', [note.id, ...others].slice(0, 12));
}
