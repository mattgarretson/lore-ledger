// Chipping away at open items: one random item at a time, plus the archive of
// everything finished or dropped. All of it is stored in the notes themselves.

import { h } from 'preact';
import { html } from 'htm/preact';
import { mountRoot, useAction, PageHead, preactView } from './components.js';
import { ReviewNote, UndoBar, focusResult } from './review-controls.js';
import { $, encPath, noteUrl, setPage } from './shared.js';
import { index, readTasks, save, showFailure } from './data.js';
import { DraftBook } from './drafts.js';

/** @typedef {import('../lib/types.js').TaskItem} TaskItem */
/** @typedef {import('../lib/types.js').TaskUpdate} TaskUpdate */
/** @typedef {Pick<TaskUpdate, 'id' | 'scope' | 'raw'> & { notes?: string[] }} Target */
/** @type {DraftBook<Target, string>} */
const reviews = new DraftBook('task review', value => value);
/** @typedef {Target & {message:string}} Reopen */
/** @type {Reopen | null} */
let undo = null; // the most recent done or don't care, until the next choice

/** @param {Pick<Target, 'id' | 'scope'>} t */
const keyOf = (t) => `${t.id}\u0000${t.scope}`;

/** @param {Target} target @param {TaskUpdate['action']} action @param {string} [notes] @param {Parameters<typeof save>[2]} [options] */
function send({ id, raw, scope, notes: expectedNotes }, action, notes, options) {
  /** @type {TaskUpdate} */
  const update = { id, raw, scope, action, ...(notes === undefined ? {} : { notes, expectedNotes }) };
  return save('/api/task', update, { quiet: true, redraw: false, ...options });
}

/** @param {TaskItem} t */
const noteList = (t) =>
  t.notesHtml?.length ? `<ul class="review-notes">${t.notesHtml.map((n) => `<li>${n}</li>`).join('')}</ul>` : '';

/** @typedef {import('./drafts.js').Draft<Target, string>} TaskDraft */
/** @typedef {import('./navigation.js').Scope} Scope */

/** Select once per list read. Neither typing nor a pending-state render should roll again.
 * @param {TaskItem[]} tasks @param {string|null} from @param {Set<string>} skipped
 * @param {string|null} last @param {string|null} keep */
function pick(tasks, from, skipped, last, keep) {
  const usable = tasks.filter(/** @returns {t is TaskItem & Target} */ (t) => !!t.raw);
  const open = usable.filter(t => !t.checked);
  const inScope = from ? open.filter(t => t.id === from) : open;
  let pool = inScope.filter(t => !skipped.has(keyOf(t)));
  const lapped = !pool.length && inScope.length > 1;
  if (!pool.length) {
    inScope.forEach(t => skipped.delete(keyOf(t)));
    pool = inScope;
  }
  const fresh = pool.length > 1 ? pool.filter(t => keyOf(t) !== last) : pool;
  const task = (keep ? inScope.find(t => keyOf(t) === keep) : undefined) ?? fresh.at(Math.floor(Math.random() * fresh.length));
  const done = usable.filter(t => t.checked && !t.dropped).length;
  const dropped = usable.filter(t => t.dropped).length;
  /** @type {Map<string, {title:string, count:number}>} */
  const sources = new Map();
  for (const { id, title } of open) sources.set(id, { title, count: (sources.get(id)?.count ?? 0) + 1 });
  return { task, sources, from, lapped, done, dropped, count: open.length };
}

/** @param {{selection:ReturnType<typeof pick>, draft?:TaskDraft, previous:Reopen|null,
 * next:(saved:boolean, keep?:string|null)=>Promise<void>, skipped:Set<string>}} props */
function TaskCard({ selection, draft, previous, next, skipped }) {
  const { task, lapped, count, from } = selection;
  const { busy, run } = useAction();

  /** @param {'skip'|'done'|'drop'} action */
  const act = action => run(async current => {
    if (!task) return;
    const edited = draft && draft.value.trim() !== draft.initial.trim();
    const saving = !!draft && (edited || action !== 'skip');
    if (draft && saving) {
      // Omitting both fields lets a mark-only update preserve newer notes.
      const res = await send(draft.target, action === 'skip' ? 'note' : action,
        edited ? draft.value : undefined, { draft });
      if (!current() || !res.ok || draft.open) return;
      const { id } = draft.target;
      if (action === 'skip' && res.scope) skipped.add(keyOf({ id, scope: res.scope }));
      undo = action !== 'skip' && res.raw && res.scope ? {
        id, raw: res.raw, scope: res.scope, message: action === 'done' ? 'Marked done.' : 'Moved to don’t care.',
      } : null;
    } else {
      draft?.discard();
      undo = null;
    }
    if (action === 'skip') skipped.add(keyOf(task));
    await next(saving);
  });

  const reopen = () => run(async current => {
    if (!previous || (draft?.guarded && !confirm('You have notes typed for this item. Reopen the previous item and lose them?'))) return;
    const res = await send(previous, 'reopen');
    if (!current()) return;
    if (!res.ok) return showFailure(res);
    draft?.discard();
    undo = null;
    await next(true, res.scope ? keyOf({ id: previous.id, scope: res.scope }) : null);
  });

  const bar = previous && h(UndoBar, { label: 'Reopen', message: previous.message, busy, undo: reopen });
  if (!task) return html`${bar}<p class="message" tabindex="-1">${from && count
    ? html`Nothing left from this note. <a href="/pick">Pick from everything</a>.`
    : html`Nothing open. Every box in the vault has been dealt with. <a href="/archive">See what you finished</a>.`}</p>`;
  return html`${bar}
    <article class="pick-card" aria-busy=${String(busy)}>
      <p class="pick-source"><a href=${noteUrl(task.id, task.slug)} data-note=${task.id}>${task.title}${task.section && ' › ' + task.section}</a></p>
      <div class="pick-text" dangerouslySetInnerHTML=${{ __html: task.html }}></div>
      ${lapped && html`<p class="hub-sub">You’ve been through them all, so these are coming around again.</p>`}
      ${draft && (!task.notesReadOnly || draft.dirty) ? h(ReviewNote, { id: 'pick-notes', label: 'Review notes', rows: 5, busy,
        placeholder: 'What did you find out? These stay with the item.', original: draft.initial,
        find: () => draft, edit: value => draft.update(value) })
        : html`<div data-draft=${draft?.serial} dangerouslySetInnerHTML=${{ __html: noteList(task) }}></div>
          ${draft?.issue && html`<p role="alert" class="pick-message">${draft.issue}</p>`}
          ${draft
            ? html`<p class="hub-sub">These review notes span multiple lines. <a href=${'/edit/' + encPath(task.id)}>Edit source</a> to change them.</p>`
            : html`<p class="hub-sub">Marking items only works on the computer running the wiki.</p>`}`}
      <div class="pick-actions">
        ${draft && html`<button type="button" class="button-solid" disabled=${busy} onClick=${() => act('done')}>Mark done</button>
          <button type="button" class="button-plain" disabled=${busy} onClick=${() => act('drop')}>Don’t care</button>`}
        <button type="button" class=${draft ? 'button-plain pick-skip' : 'button-plain'} data-act="skip" disabled=${busy} onClick=${() => act('skip')}>Another one</button>
      </div>
    </article>`;
}

/** @param {Scope} scope @param {TaskItem[]} initial @returns {import('./navigation.js').View} */
export function viewPick(scope, initial) {
  setPage('Random item', [{ label: 'Open items', href: '/open' }, { label: 'Random item' }]);
  const from = scope.address.params.get('from');
  /** @type {Set<string>} */
  const skipped = new Set();
  /** @type {string|null} */
  let last = null;
  let holding = false;
  let serial = 0;
  return {
    html: '<div class="wide pick" data-picker></div>',
    busy: () => holding,
    cleanup: ({ leaving }) => { if (leaving) undo = null; },
    wire(root) {
      const host = $('[data-picker]', root);
      const render = mountRoot(scope, host);
      /** @param {boolean} saved @param {string|null} [keep] */
      async function next(saved, keep = null) {
        holding = true;
        const tasks = await readTasks(scope.signal).catch(() => null);
        if (!scope.isCurrent()) return;
        if (tasks) show(tasks, keep);
        else {
          holding = false;
          render(html`<p role="alert" class="message">${saved && 'Saved. '}The task list couldn’t refresh. <button type="button" data-retry>Try again</button></p>`);
        }
        scope.redrawn();
        focusResult(host, host.querySelector('#pick-notes') ? '#pick-notes' : '.pick-undo button, .pick-source a, [data-retry], .message');
      }
      /** @param {TaskItem[]} tasks @param {string|null} keep */
      function show(tasks, keep) {
        const selection = pick(tasks, from, skipped, last, keep);
        const { task, done, dropped, count, sources } = selection;
        holding = !!task;
        last = task ? keyOf(task) : null;
        let draft;
        if (task && index.canEdit) {
          const { id, raw, scope, notes } = task;
          draft = reviews.find(id, t => t.scope === scope && t.raw === raw)
            ?? reviews.create(id, { id, raw, scope, notes }, notes.join('\n'));
        }
        render(html`
          <header class="note-head"><h1>Random item</h1>
            <div class="meta"><span>${count} open</span><a href="/archive">${done} done</a>
              <a href="/archive#dont-care">${dropped} don’t care</a><a href="/open">See the whole list</a></div>
          </header>
          ${sources.size > 1 && html`<nav class="pick-from" aria-label="Pick from">
            <a href="/pick" aria-current=${!from ? 'true' : undefined}>All <small>${count}</small></a>
            ${[...sources].map(([id, source]) => html`<a key=${id} href=${'/pick?from=' + encodeURIComponent(id)}
              aria-current=${from === id ? 'true' : undefined}>${source.title} <small>${source.count}</small></a>`)}
          </nav>`}
          ${h(TaskCard, { key: ++serial, selection, draft, previous: undo, next, skipped })}`);
      }
      show(initial, null);
    },
  };
}

/** @param {{ task: TaskItem, canEdit: boolean }} props */
function Finished({ task: t, canEdit }) {
  const reopen = async (/** @type {Event} */ e) => {
    const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
    if (!t.raw) return;
    b.disabled = true;
    const res = await send({ id: t.id, raw: t.raw, scope: t.scope }, 'reopen', undefined, { redraw: true, refreshOnFail: true });
    if (b.isConnected) b.disabled = false;
    if (!res.ok) showFailure(res);
  };
  return html`<li>
    <div class="archive-text" dangerouslySetInnerHTML=${{ __html: t.html }}></div>
    ${t.notesHtml?.length > 0 && html`<ul class="review-notes">${t.notesHtml.map((n) => html`<li dangerouslySetInnerHTML=${{ __html: n }}></li>`)}</ul>`}
    <p class="archive-foot"><a class="from" href=${noteUrl(t.id, t.slug)} data-note=${t.id}>${t.title}${t.section ? ` › ${t.section}` : ''}</a>
    ${canEdit && html`<button type="button" class="button-plain" data-reopen="" data-scope=${t.scope} data-id=${t.id} data-raw=${t.raw} onClick=${reopen}>Reopen</button>`}</p>
  </li>`;
}

/** @param {TaskItem[]} tasks */
export function viewArchive(tasks) {
  const { canEdit } = index;
  setPage('Finished items', [{ label: 'Open items', href: '/open' }, { label: 'Finished' }]);
  const closed = tasks.filter(t => t.raw && t.checked);
  const done = closed.filter((t) => !t.dropped);
  const dropped = closed.filter((t) => t.dropped);
  const section = (/** @type {string} */ id, /** @type {string} */ title, /** @type {TaskItem[]} */ list, /** @type {string} */ empty) =>
    html`<section class="hub-section" id=${id}><h2 class="hub-h">${title} <small>${list.length}</small></h2>${list.length
      ? html`<ul class="archive-list">${list.map((t) => html`<${Finished} task=${t} canEdit=${canEdit} />`)}</ul>`
      : html`<p class="none">${empty}</p>`}</section>`;
  return preactView('wide pick', html`
    <${PageHead} title="Finished" meta=${html`<a href="/pick">Pick another</a><a href="/open">See what’s open</a>`} />
    <nav class="section-jumps" aria-label="Jump to"><span>Jump to</span><a href="#done">Done (${done.length})</a><a href="#dont-care">Don’t care (${dropped.length})</a></nav>
    ${section('done', 'Done', done, 'Nothing marked done yet.')}
    ${section('dont-care', 'Don’t care', dropped, 'Nothing set aside as don’t care.')}`);
}
