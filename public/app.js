// One router for string templates, DOM editors and Preact. Loaders return
// synchronous view factories. Only the winning factory touches the document.
import { $, api, folderCrumbs, main, noteUrl, setPage, storeText, toast } from './shared.js';
import { alreadyHave, connect, index, isSaving, isSubmitting, leavePage, loadNote, modelRead, notesById, readTasks, refreshData, validStamp, validSummary, world } from './data.js';
import { addressOf, disposeAll, matchPage, navigation } from './navigation.js';
import { positionPage, rememberPosition } from './position.js';
import { restoreInline } from './inline-edit.js';
import { needsGuard, onDraftClose, pageDrafts } from './drafts.js';
import { recoverDrafts } from './draft-recovery.js';
import { loadDay } from './day.js';
import { missingReviews, viewReview } from './review.js';
import { editorNoticeChange, hasUnsavedChanges, isEditing, loadEditor } from './editor.js';
import { viewArchive, viewPick } from './triage.js';
import { viewNew } from './new-note.js';
import { closeDrawer, initSidebar, markCurrent, renderSidebar } from './sidebar.js';
import { initPalette, paletteIsOpen, rememberNote } from './palette.js';
import { hidePreview, initPreview } from './preview.js';

import { viewCast } from './cast.js';
import { viewColor, viewColors } from './colors.js';
import { comboPreview, reviewCard, viewCombo } from './combo.js';
import { needsFixingItems } from './world-parts.js';
import { viewChanges, viewHome, viewList, viewMissing, viewNote, viewOpenItems, viewWanted } from './pages.js';

/** @typedef {import('./navigation.js').Scope} Scope */
/** @typedef {import('./navigation.js').View} View */
/** @typedef {import('./navigation.js').Cleanup} Cleanup */
/** @typedef {()=>View|null} Mount */
/** @typedef {import('./navigation.js').Route & {when?:()=>boolean,
 *   load:(scope:Scope, rest:string)=>Mount|Promise<Mount>}} Page */
/** @typedef {import('../lib/types.js').Snapshot & {changed?:string[], removed?:string[]}} Change */

const hasMagic = () => Boolean(world.magic);

/** @returns {View} */
function notFound() {
  setPage('Not found', [{ label: 'Not found' }]);
  return { html: '<p class="message">That page doesn’t exist. <a href="/">Back to the overview</a>.</p>' };
}

/** @returns {Page[]} */
function pages() {
  /** @param {Scope} scope @param {string} rest @returns {Promise<Mount>} */
  async function list({ address, signal }, rest) {
    const [type, key, value] = address.parts ?? [];
    if (!key || (type !== 'tag' && type !== 'folder' && type !== 'browse')) return notFound;
    const query = new URLSearchParams();
    if (type === 'browse') {
      if (!value) return notFound;
      query.set('key', key);
      query.set('value', value);
    } else query.set(type, rest);
    const { ok, body } = await modelRead('/api/browse?' + query, signal);
    const { notes } = body;
    if (!ok || !Array.isArray(notes) || !notes.every(validSummary)) throw Error('Incomplete list');
    const title = type === 'tag' ? '#' + rest : type === 'folder' ? rest.split('/').at(-1) ?? rest : value ?? rest;
    const eyebrow = type === 'tag' ? 'Tag' : type === 'folder' ? 'Folder' : key;
    const crumbsFor = type === 'folder' ? folderCrumbs(rest) : [{ label: type === 'tag' ? 'Tags' : key }, { label: title }];
    // A folder that holds one kind of note asks for another of those.
    const types = new Set(notes.map(n => n.type));
    const only = types.size === 1 ? notes[0]?.type ?? undefined : undefined;
    const kind = type === 'browse' && key.toLowerCase() === 'type' ? value : type === 'folder' ? only : undefined;
    const making = kind || (type === 'folder' && !/^wiki(\/|$)/i.test(rest))
      ? { label: kind ? `New ${kind.toLowerCase()}` : 'New note here', type: kind, folder: type === 'folder' ? rest : undefined } : undefined;
    return () => viewList({ title, eyebrow, crumbsFor, notes, making, plain: !!kind, folder: type === 'folder' ? rest : undefined });
  }

  /** @param {Scope} scope @param {string} key @returns {Promise<Mount>} */
  async function detail({ address, signal }, key) {
    const { ok, body, status } = await modelRead('/api/passages?key=' + encodeURIComponent(key), signal);
    if (status === 404) return notFound;
    const { elsewhere } = body;
    if (!ok || !Array.isArray(elsewhere) || !elsewhere.every(p => typeof p?.html === 'string' && typeof p.from?.id === 'string')) throw Error('Incomplete passages');
    const view = address.path.startsWith('/combo/') ? viewCombo : viewColor;
    return () => view(key, elsewhere);
  }

  return [
    { path: '/', side: 'home', link: { label: 'Overview', order: 0 }, load: () => viewHome },
    { path: '/colors', side: 'colors', when: hasMagic, link: { label: 'Colors', group: 'World', order: 2, show: hasMagic }, load: () => viewColors },
    { prefix: '/colors/', side: 'colors', when: hasMagic, load: detail },
    { prefix: '/combo/', side: 'colors', when: hasMagic, load: detail },
    { path: '/cast', side: 'cast', link: { label: 'Cast', group: 'World', order: 1, show: () => world.cast.people.length > 0 }, load: () => viewCast },
    { path: '/day', side: 'day', when: hasMagic, link: { label: 'On a day', group: 'World', order: 3, show: () => !!world.magic?.people.length }, load: scope => loadDay('', scope) },
    { prefix: '/day/', side: 'day', when: hasMagic, load: (scope, rest) => loadDay(rest, scope) },
    { path: '/open', side: 'open',
      link: { label: 'Open items', group: 'Work', order: 1, count: () => index.openTaskCount, unit: 'task', alert: () => needsFixingItems(world.magic).count },
      load: async scope => {
        const rows = await readTasks(scope.signal);
        return () => viewOpenItems(rows);
      } },
    { path: '/archive', side: 'open', load: async scope => {
      const rows = await readTasks(scope.signal);
      return () => viewArchive(rows);
    } },
    // Random item and Review pairs are buttons on Open items, so the sidebar marks Open items for them.
    { path: '/pick', side: 'open',
      load: async scope => {
        const rows = await readTasks(scope.signal);
        return () => viewPick(scope, rows);
      } },
    { path: '/review', side: 'open', when: hasMagic,
      load: scope => () => viewReview(scope, reviewCard) },
    { path: '/wanted', side: 'wanted', link: { label: 'Notes to write', group: 'Work', order: 2, show: () => !!index.wanted.length, count: () => index.wanted.length }, load: () => viewWanted },
    { path: '/changes', side: 'changes', link: { label: 'Recent changes', group: 'Work', order: 3, show: () => index.canEdit },
      load: async ({ signal }) => {
        const { ok, body } = await api('/api/changes', { signal });
        const { changes } = body;
        if (!ok || !Array.isArray(changes) || !changes.every(c => typeof c?.id === 'string' && typeof c.change === 'string'
            && typeof c.label === 'string' && Number.isFinite(c.at) && typeof c.undone === 'boolean' && typeof c.canUndo === 'boolean')) throw Error('Incomplete history');
        return () => viewChanges(changes);
      } },
    { path: '/new', load: scope => () => viewNew(scope) },
    { prefix: '/edit/', load: (scope, id) => loadEditor(id, scope) },
    { prefix: '/n/', load: async (scope, id) => {
      const res = await loadNote(id);
      return () => {
        if (!res.ok) return viewMissing(res.body.missing);
        rememberNote(res.body);
        if (res.body.id !== id) scope.replace(noteUrl(res.body.id) + location.search + location.hash);
        return viewNote(res.body);
      };
    } },
    { prefix: '/browse/', load: list },
    { prefix: '/tag/', load: list },
    { prefix: '/folder/', load: list },
  ];
}

function okToLeave() {
  if (isSubmitting()) {
    toast('Please wait for the save to finish.');
    return false;
  }
  const drafts = pageDrafts();
  if ((hasUnsavedChanges() || drafts.some(d => d.guarded))
      && !confirm('You have unsaved changes on this page. Leave without saving them?')) return false;
  return true;
}
addEventListener('beforeunload', e => {
  if (isSubmitting() || needsGuard() || hasUnsavedChanges()) e.preventDefault();
});


function start() {
  const routes = pages();
  const warning = $('#read-error');
  /** @type {AbortController | undefined} */
  let loading;
  /** @type {Cleanup[]} */
  let mounted = [];
  /** @type {View | undefined} */
  let active;
  let deferred = false;
  let frame = 0;
  const nav = navigation({ allow: okToLeave, enter, anchor: y => { closeDrawer(); positionPage(y); } });

  // The visible card is an intentional stable review session. Its next
  // action reads the fresh task list. Source checks the actual file in place.
  const busy = () => isSaving() || active?.busy?.() || paletteIsOpen() || pageDrafts().length > 0 ||
    document.activeElement?.matches('[data-inline-edit]');

  function resume() {
    if (!deferred || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!deferred || loading || isSaving()) return;
      if (isEditing()) {
        deferred = false;
        editorNoticeChange();
      } else if (!busy()) {
        void draw('live');
      }
    });
  }

  /** @param {number} [restore] */
  function enter(restore) {
    leavePage();
    pageDrafts().forEach(d => d.discard());
    loading?.abort();
    disposeAll(mounted, true);
    active = undefined;
    hidePreview();
    closeDrawer();
    setPage('Loading…', []);
    main.replaceChildren();
    main.textContent = 'Loading…';
    markCurrent(false);
    void draw('enter', restore);
  }

  /** @param {'enter'|'live'|'save'|'retry'} reason @param {number} [restore] */
  async function draw(reason, restore) {
    const entering = reason === 'enter';
    loading?.abort();
    const controller = new AbortController();
    loading = controller;
    const { signal } = controller;
    const address = addressOf(new URL(location.href));
    /** @type {Cleanup[]} */
    const resources = [() => controller.abort()];
    /** @type {Scope} */
    const scope = {
      address, signal, isCurrent: () => !signal.aborted,
      dispose: fn => {
        if (signal.aborted) disposeAll([fn], true);
        else resources.push(fn);
      },
      go: url => { if (!signal.aborted) nav.go(url); },
      replace: url => { if (!signal.aborted) nav.replace(url); },
      redraw: () => { if (!signal.aborted) { deferred = true; resume(); } },
      redrawn: () => {
        if (signal.aborted) return;
        deferred = false;
        recoverDrafts([...pageDrafts(), ...missingReviews()]);
      },
      resume,
    };
    main.setAttribute('aria-busy', 'true');
    let replacing = false;
    try {
      if (!index) await refreshData();
      if (signal.aborted) return;
      deferred = false;
      const page = matchPage(routes, address);
      const rest = address.parts?.slice(1).join('/') ?? '';
      const mount = page && (!page.when || page.when()) ? await page.load(scope, rest) : notFound;
      if (signal.aborted) return;
      // A form, gesture or new local URL may have appeared during this read.
      const moved = address.path !== location.pathname || address.params.toString() !== new URLSearchParams(location.search).toString();
      if ((reason === 'live' && busy()) || (!entering && moved)) {
        deferred = true;
        return;
      }
      const reposition = entering ? null : rememberPosition();
      replacing = true;
      hidePreview();
      const cleaned = disposeAll(mounted, false);
      mounted = resources;
      const view = mount() ?? notFound();
      active = view;
      if (view.cleanup) scope.dispose(view.cleanup);
      if (view.html !== undefined) main.innerHTML = view.html;
      const unwire = view.wire?.(main, scope);
      if (unwire) scope.dispose(unwire);
      restoreInline();
      recoverDrafts([...pageDrafts(), ...missingReviews()]);
      markCurrent(entering);
      document.title += ' · ' + (document.title === index.vaultName ? 'Lore Ledger' : index.vaultName);
      if (reposition) reposition();
      else positionPage(restore);
      warning.hidden = cleaned;
      return cleaned;
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      warning.hidden = false;
      if (entering || replacing) {
        disposeAll(mounted, false);
        active = undefined;
        setPage('Couldn’t load', [{ label: 'Couldn’t load' }]);
        main.innerHTML = '<p class="message">The wiki couldn’t load that page. <a href="/">Back to the overview</a>.</p>';
        recoverDrafts([...pageDrafts(), ...(world ? missingReviews() : [])]);
      }
      return false;
    } finally {
      if (mounted !== resources) disposeAll(resources, false);
      if (loading === controller) {
        loading = undefined;
        main.removeAttribute('aria-busy');
        resume();
      }
    }
  }

  /** @type {Change | undefined} */
  let waiting;
  /** @param {Change} change */
  async function changed(change) {
    if (alreadyHave(change)) return;
    if (isSaving()) {
      if (!waiting || waiting.boot !== change.boot || waiting.version < change.version) waiting = change;
      return;
    }
    try {
      await refreshData(change);
      if (!$('#toast').hidden || busy() || isEditing() || !Array.isArray(change.changed)) return;
      const names = change.changed.map(id => notesById.get(id)?.title).filter(name => name !== undefined);
      if (names.length > 1) toast(names.length + ' notes updated');
      else if (names[0]) toast(names[0] + ' updated');
      else if (change.removed?.length) toast('The vault changed');
    } catch { warning.hidden = false; }
  }

  connect({
    readFailed: () => { warning.hidden = false; },
    afterLoad() {
      $('#demo-badge').hidden = !index.demo;
      $('#reader-status').hidden = index.canEdit;
      $('#new-btn').hidden = !index.canEdit;
      hidePreview();
      const unavailable = $('#read-warnings');
      const paths = index.readErrors.map(error => error.path);
      const more = paths.length > 3 ? ' and ' + (paths.length - 3) + ' more' : '';
      unavailable.hidden = !paths.length;
      unavailable.textContent = paths.length
        ? 'Some notes may be missing or out of date. The wiki will keep checking. Couldn’t read ' + paths.slice(0, 3).join(', ') + more
        : '';
      renderSidebar();
      deferred = true;
      resume();
    },
    async redrawPage() {
      if (isEditing()) return editorNoticeChange();
      if (await draw('save') === false) throw Error('Page refresh failed');
    },
    whenSavesFinish() {
      const change = waiting;
      waiting = undefined;
      if (change) void changed(change);
      resume();
    },
  });
  initSidebar(routes);
  initPreview(comboPreview, () => isEditing() || isSaving() || paletteIsOpen() ||
    pageDrafts().length > 0 || !!main.querySelector('.edit-mode-on, textarea:is(:focus, [data-draft])'));
  initPalette(nav.go);
  onDraftClose(resume);
  for (const event of ['focusout', 'pointerup', 'pointercancel', 'lostpointercapture', 'close']) {
    document.addEventListener(event, resume, true);
  }
  document.addEventListener('click', async e => {
    if (!(e.target instanceof Element && e.target.closest('[data-retry]')) || loading || isSaving()) return;
    const owner = mounted;
    try {
      await refreshData();
      if (owner !== mounted || loading) return;
      if (isEditing()) {
        deferred = false;
        await editorNoticeChange();
        warning.hidden = true;
      } else if (!active?.busy?.() && !paletteIsOpen() && !isSaving()) await draw('retry');
      else {
        deferred = true;
        resume();
      }
    } catch { warning.hidden = false; }
  });

  followChanges(data => {
    try {
      const change = JSON.parse(data);
      if (!validStamp(change)) return;
      // The browser tests wait for this: a shared worker's connection isn't visible from the page.
      document.documentElement.dataset.live = '';
      void changed(change);
    } catch { warning.hidden = false; }
  });
  enter();
}

/* ---------- live updates ---------- */

/**
 * Passes on every live update, over one connection shared by every tab. A browser without shared
 * workers gets a connection for each tab that can be seen, and a tab catches up when it's shown.
 * @param {(data: string) => void} receive
 */
function followChanges(receive) {
  let shared = typeof SharedWorker === 'function';
  /** @type {SharedWorker | undefined} */
  let worker;
  /** @type {EventSource | undefined} */
  let own;
  const stop = () => {
    worker?.port.postMessage('leaving');
    worker?.port.close();
    own?.close();
    worker = undefined;
    own = undefined;
    delete document.documentElement.dataset.live;
  };
  const start = () => {
    if (shared) {
      if (worker) return;
      try {
        worker = new SharedWorker('/live-worker.js', { type: 'module' });
      } catch {
        shared = false;
        return start();
      }
      worker.onerror = () => {
        shared = false;
        stop();
        start();
      };
      worker.port.onmessage = e => receive(e.data);
    } else if (!own && document.visibilityState === 'visible') {
      own = new EventSource('/api/events');
      for (const type of ['hello', 'changed']) {
        own.addEventListener(type, e => receive(/** @type {MessageEvent<string>} */ (e).data));
      }
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (shared) return;
    if (document.visibilityState === 'visible') start();
    else stop();
  });
  // Also when it's only being kept for Back, as it hears nothing then. Coming back starts again.
  addEventListener('pagehide', stop);
  addEventListener('pageshow', e => { if (e.persisted) start(); });
  start();
}

/* ---------- chrome ---------- */
$('#theme-btn').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const next = dark ? 'light' : 'dark';
  root.dataset.theme = next;
  storeText('wiki-theme', next);
});
start();
