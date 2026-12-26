// The sidebar: links from the table of pages, then the folders of notes.
import { $, esc, noteUrl, plural, store, stored } from './shared.js';
import { index, notesById } from './data.js';
import { hidePreview } from './preview.js';

import { addressOf, matchPage } from './navigation.js';

/** @typedef {import('./navigation.js').Route} Route */
/** @type {Route[]} */
let pages = [];
const sidebar = $('#sidebar');
const frame = $('#nav-frame');
const menu = $('#menu-btn');
const narrow = matchMedia('(max-width: 820px)');
let railVisible = true;
let drawerOpen = false;

// Resizing closes the temporary drawer without changing the desktop choice.
function syncNavigation() {
  const visible = narrow.matches ? drawerOpen : railVisible;
  const inside = sidebar.contains(document.activeElement);
  frame.hidden = !visible;
  document.body.classList.toggle('nav-open', drawerOpen);
  if (drawerOpen) {
    frame.setAttribute('role', 'dialog');
    frame.setAttribute('aria-modal', 'true');
    frame.setAttribute('aria-label', 'Navigation');
  } else {
    frame.removeAttribute('role');
    frame.removeAttribute('aria-modal');
    frame.removeAttribute('aria-label');
  }
  for (const el of [$('.workspace'), $('.skip'), $('.toasts')]) el.inert = drawerOpen;
  menu.setAttribute('aria-expanded', String(visible));
  menu.title = visible ? 'Hide navigation' : 'Show navigation';
  menu.setAttribute('aria-label', menu.title);
  if (!visible && inside) menu.focus({ preventScroll: true });
  if (visible) revealCurrent();
}

export function closeDrawer() {
  if (!drawerOpen) return;
  drawerOpen = false;
  syncNavigation();
  menu.focus({ preventScroll: true });
}

/** @param {Route[]} list */
export function initSidebar(list) {
  pages = list;
  syncNavigation();
  menu.addEventListener('click', () => {
    hidePreview();
    if (narrow.matches) drawerOpen = true;
    else railVisible = !railVisible;
    syncNavigation();
    if (drawerOpen) sidebar.querySelector('a')?.focus({ preventScroll: true });
  });
  $('#scrim').addEventListener('click', closeDrawer);
  sidebar.addEventListener('click', e => {
    if (e.target instanceof Element && e.target.closest('[data-close-drawer]')) closeDrawer();
  });
  narrow.addEventListener('change', () => {
    $('#ancestors')?.toggleAttribute('popover', narrow.matches);
    drawerOpen = false;
    syncNavigation();
  });
  // Let the browser dismiss the path before a panel underneath handles Escape.
  $('#crumbs').addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#ancestors')?.matches(':popover-open')) e.stopPropagation();
  });
  document.addEventListener('keydown', e => {
    if (!drawerOpen || e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDrawer();
    } else if (e.key === 'Tab') {
      // Closed details may still return layout rectangles for their hidden links.
      const first = $('.wordmark', sidebar);
      const last = [...sidebar.querySelectorAll('summary, a')].findLast(el =>
        !el.matches('details:not([open]) > :not(summary) *'));
      if (e.target === document.body || e.target === (e.shiftKey ? first : last)) {
        e.preventDefault();
        const target = e.shiftKey ? last : first;
        if (target instanceof HTMLElement) target.focus();
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      // An editor underneath the modal cannot be submitted from the drawer.
      e.preventDefault();
    }
  });
}

const openFolders = new Set(stored('wiki-folders'));

/** @param {import('../lib/types.js').FolderNode} node */
function renderTreeNode(node) {
  let html = '<ul>';
  for (const folder of node.folders) {
    const empty = folder.count === 0;
    const open = !empty && openFolders.has(folder.path);
    html += `<li><details class="${empty ? 'empty-folder' : ''}" data-folder="${esc(folder.path)}"${open ? ' open' : ''}>
      <summary>${esc(folder.name)}${empty ? '<span class="count">empty</span>' : `<span class="count">${folder.count}</span>`}</summary>
      ${empty ? '' : renderTreeNode(folder)}</details></li>`;
  }
  for (const id of node.notes) {
    const note = notesById.get(id);
    if (!note) continue;
    html += `<li><a class="${note.isBase ? 'is-base' : ''}" href="${esc(noteUrl(id))}" data-tree-note="${esc(id)}">${esc(note.name)}</a></li>`;
  }
  return html + '</ul>';
}

const stripe = () =>
  `<div class="stripe" aria-hidden="true">${Object.values(index.colorWords).map((c) => `<i style="background:${esc(c)}"></i>`).join('')}</div>`;
export { stripe };

/** @param {Route} route */
function sideLink({ side, path, link }) {
  if (!link || (link.show && !link.show())) return '';
  const count = link.count?.();
  const number = count === undefined ? '' : `<span class="num">${link.unit ? plural(count, link.unit) : count}</span>`;
  const alerts = link.alert?.() ?? 0;
  const description = plural(alerts, 'issue') + ' to fix';
  const alert = alerts ? `<span class="side-alert" role="img" aria-label="${description}" title="${description}"><b aria-hidden="true">!</b>${alerts}</span>` : '';
  return `<a class="side-link" href="${path}" data-side="${side}">${esc(link.label)}${alert}${number}</a>`;
}

function sideLinks() {
  // The first matching route still wins. Only sort the links shown in the rail.
  const links = pages.filter(p => p.link).sort((a, b) => (a.link?.order ?? 0) - (b.link?.order ?? 0));
  return [undefined, 'World', 'Work'].map(group => {
    const items = links.filter(p => p.link?.group === group).map(sideLink).join('');
    return items && group ? `<h2>${group}</h2>${items}` : items;
  }).join('');
}

let previous = '';
export function renderSidebar() {
  const top = sidebar.scrollTop;
  const html = `
    <div class="side-head">
      <a class="wordmark" href="/">${stripe()}<strong>${esc(index.vaultName)}</strong></a>
      <button type="button" class="icon-btn" data-close-drawer aria-label="Close navigation">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M5 15L15 5"/></svg>
      </button>
    </div>
    <div class="side-links">${sideLinks()}</div>
    <details class="source-notes" data-folder="/"${openFolders.has('/') ? ' open' : ''}>
      <summary>Source notes<span class="count">${index.notes.length}</span></summary>
      <div class="tree">${renderTreeNode(index.tree)}</div>
    </details>`;
  if (html === previous) return;
  const focused = document.activeElement;
  const restore = focused instanceof HTMLElement && sidebar.contains(focused);
  const folder = restore && focused.closest('details')?.dataset.folder;
  const target = !restore ? '.wordmark'
    : focused.dataset.side ? `[data-side="${CSS.escape(focused.dataset.side)}"]`
    : focused.dataset.treeNote ? `[data-tree-note="${CSS.escape(focused.dataset.treeNote)}"]`
    : folder ? `[data-folder="${CSS.escape(folder)}"] > summary`
    : focused.matches('button') ? '[data-close-drawer]' : '.wordmark';
  sidebar.innerHTML = html;
  previous = html;
  markCurrent(false);
  sidebar.scrollTop = top;
  if (restore || (drawerOpen && document.activeElement === document.body)) {
    ($(target, sidebar) ?? $('.wordmark', sidebar)).focus({ preventScroll: true });
  }
}

function revealCurrent() {
  const current = sidebar.querySelector('[aria-current="page"]');
  if (frame.hidden || !current || current.closest('details:not([open])')) return;
  const rect = current.getBoundingClientRect();
  const top = $('.side-head', sidebar).getBoundingClientRect().bottom;
  const bottom = sidebar.getBoundingClientRect().bottom - 12;
  sidebar.scrollTop += Math.min(0, rect.top - top) + Math.max(0, rect.bottom - bottom);
}

export function markCurrent(reveal = true) {
  const address = addressOf(new URL(location.href));
  sidebar.querySelectorAll('[aria-current]').forEach(el => el.removeAttribute('aria-current'));
  const page = matchPage(pages, address);
  if (page?.side) $(`[data-side="${page.side}"]`, sidebar)?.setAttribute('aria-current', 'page');
  if (address.parts && (page?.prefix === '/n/' || page?.prefix === '/edit/')) {
    const id = address.parts.slice(1).join('/');
    const a = sidebar.querySelector(`[data-tree-note="${CSS.escape(id)}"]`);
    if (!a) return;
    a.setAttribute('aria-current', 'page');
    if (!reveal) return;
    for (let d = a.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
  }
  if (reveal) revealCurrent();
}

$('#sidebar').addEventListener('toggle', e => {
  if (!(e.target instanceof HTMLDetailsElement)) return;
  const folder = e.target.dataset.folder;
  if (!folder) return;
  if (e.target.open) openFolders.add(folder);
  else openFolders.delete(folder);
  store('wiki-folders', [...openFolders]);
}, true);
