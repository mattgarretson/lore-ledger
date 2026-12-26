// Search: Ctrl K or /, with recent notes before you've typed anything.
import { $, api, esc, noteUrl, store, stored } from './shared.js';
import { index, notesById } from './data.js';
import { hidePreview } from './preview.js';

/** @typedef {{title:string, meta:string, section?:string, snippet?:string, url:string}} Item */
/** @typedef {{label:string, items:Item[]}} Group */
/** @type {(url:string)=>void} */
let go = () => {};
/** @param {typeof go} navigate */
export const initPalette = (navigate) => { go = navigate; };

const palette = /** @type {HTMLDialogElement} */ ($('#palette'));
const paletteQ = /** @type {HTMLInputElement} */ ($('#palette-q'));
const paletteList = $('#palette-list');
const message = $('.palette-empty', palette);
const retry = $('.palette-retry', palette);
/** @type {Item[]} */
let paletteItems = [];
let paletteSel = 0;
/** @type {number | undefined} */
let searchTimer;
/** @type {AbortController | undefined} */
let search;
let searchToken = 0;

/** @param {Group[]} groups @param {string} [emptyMessage] */
function drawPalette(groups, emptyMessage = 'No recent notes yet.') {
  paletteQ.removeAttribute('aria-activedescendant');
  paletteItems = groups.flatMap(group => group.items);
  paletteSel = 0;
  message.textContent = paletteItems.length ? '' : emptyMessage;
  retry.hidden = true;
  let n = -1;
  /** @param {Item} item */
  function option(item) {
    n++;
    return `<div class="palette-item" role="option" id="palette_option_${n}" data-i="${n}" aria-selected="${n === 0}">
      <span class="palette-title"><span>${esc(item.title)}</span><small>${esc(item.meta)}</small></span>
      ${item.section ? `<span class="search-section">${esc(item.section)}</span>` : ''}
      ${item.snippet ? `<span class="search-snippet">${item.snippet}</span>` : ''}
    </div>`;
  }
  paletteList.innerHTML = groups.filter(group => group.items.length).map(({ label, items }, i) =>
    `<div role="group" aria-labelledby="palette_group_${i}">
       <div class="palette-group" id="palette_group_${i}">${esc(label)}</div>
       ${items.map(option).join('')}
     </div>`).join('');
  paletteList.scrollTop = 0;
  if (paletteItems.length) paletteQ.setAttribute('aria-activedescendant', 'palette_option_0');
}

/** @param {number} i */
function selectPalette(i) {
  if (!paletteItems.length) return;
  paletteSel = (i + paletteItems.length) % paletteItems.length;
  paletteList.querySelectorAll('.palette-item').forEach((el) => {
    const on = Number(el.getAttribute('data-i')) === paletteSel;
    el.setAttribute('aria-selected', String(on));
    if (on) {
      el.scrollIntoView({ block: 'nearest' });
      paletteQ.setAttribute('aria-activedescendant', el.id);
    }
  });
}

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
  /** @param {import('../lib/types.js').NoteSummary} n */
  const toItem = (n) => ({ title: n.title, meta: noteMeta(n), url: noteUrl(n.id) });
  return [
    { label: 'Recently viewed', items: seen.map(toItem) },
    { label: 'Recently edited', items: edited.map(toItem) },
  ];
}

async function runSearch() {
  const q = paletteQ.value.trim();
  const token = ++searchToken;
  if (!q) {
    drawPalette(recentItems());
    return;
  }
  search = new AbortController();
  const response = await api(`/api/search?q=${encodeURIComponent(q)}`, { signal: search.signal }).catch(() => null);
  if (!palette.open || token !== searchToken) return;
  const results = response?.body.results;
  if (!response?.ok || !Array.isArray(results) || !results.every(r =>
    typeof r?.title === 'string' && typeof r.folder === 'string'
    && (typeof r.url === 'string' || (r.url == null && typeof r.id === 'string'))
    && (r.hit == null || (typeof r.hit.section === 'string' && (r.hit.slug == null || typeof r.hit.slug === 'string')
      && (r.hit.snippet == null || typeof r.hit.snippet === 'string'))))) {
    drawPalette([], 'Search couldn’t load.');
    retry.hidden = false;
    return;
  }
  const items = results.map(r => {
    const note = notesById.get(r.id);
    return {
      title: r.title, meta: note ? noteMeta(note) : r.folder,
      section: r.hit?.section, snippet: r.hit?.snippet,
      url: r.url ?? noteUrl(r.id, r.hit?.slug),
    };
  });
  drawPalette([
    { label: 'Best match', items: items.slice(0, 1) },
    { label: 'More results', items: items.slice(1) },
  ], `Nothing in the vault matches “${q}”.`);
}

function stopSearch() {
  clearTimeout(searchTimer);
  searchToken++;
  search?.abort();
}
// A native close event can arrive after a shortcut has reopened the dialog.
palette.addEventListener('close', () => { if (!palette.open) stopSearch(); });
function fitPalette() {
  if (palette.open && visualViewport) palette.style.setProperty('--available', visualViewport.height + 'px');
}
visualViewport?.addEventListener('resize', fitPalette);
function openPalette() {
  if (!index) return;
  if (palette.open) return paletteQ.focus();
  stopSearch();
  hidePreview();
  $('#ancestors:popover-open')?.hidePopover();
  paletteQ.value = '';
  palette.showModal();
  fitPalette();
  runSearch();
}
function choosePalette(i = paletteSel) {
  const item = paletteItems[i];
  if (!item) return;
  palette.close();
  go(item.url);
}

paletteQ.addEventListener('input', (e) => {
  stopSearch();
  drawPalette([], 'Searching…');
  if (!(e instanceof InputEvent && e.isComposing)) searchTimer = setTimeout(runSearch, 70);
});
paletteQ.addEventListener('compositionend', () => {
  stopSearch();
  if (palette.open) searchTimer = setTimeout(runSearch, 70);
});
paletteQ.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); selectPalette(paletteSel + 1); }
  if (e.key === 'ArrowUp') { e.preventDefault(); selectPalette(paletteSel - 1); }
  if (e.key === 'Enter') { e.preventDefault(); choosePalette(); }
});
paletteList.addEventListener('click', (e) => {
  const option = e.target instanceof Element && e.target.closest('.palette-item');
  if (option) choosePalette(Number(option.getAttribute('data-i')));
});
palette.addEventListener('click', (e) => {
  if (e.target === palette) palette.close();
});
$('.palette-close', palette).addEventListener('click', () => palette.close());
retry.addEventListener('click', () => {
  paletteQ.focus();
  drawPalette([], 'Searching…');
  runSearch();
});
$('#search-btn').addEventListener('click', openPalette);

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

export const paletteIsOpen = () => palette.open;

/** @param {{id:string}} note */
export function rememberNote(note) {
  const others = stored('wiki-recent').filter((id) => id !== note.id);
  store('wiki-recent', [note.id, ...others].slice(0, 12));
}
