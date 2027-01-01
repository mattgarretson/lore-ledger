// Chipping away at open items: one random item at a time, plus the archive of
// everything finished or dropped. All of it is stored in the notes themselves.

import { h } from 'preact';
import { Alert, Button, Empty, LinkButton, Prose, Text } from './entis/index.js';
import { Buttons, Entries, Entry, Html, mountRoot, useAction, PageHead, preactView, Section } from './components.js';
import { PickFrom, ReviewNote, UndoBar, focusResult } from './review-controls.js';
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

/** What was found out about an item so far. @param {{ of: TaskItem }} props */
const Notes = ({ of: { notesHtml } }) => (notesHtml?.length ? <Prose className="review-notes"><ul>{notesHtml.map((n) => <li dangerouslySetInnerHTML={{ __html: n }}></li>)}</ul></Prose> : null);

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
  if (!task) return <>{bar}{from && count
    ? <Empty kind="list" title="Nothing left from this note" action={<LinkButton size="sm" variant="secondary" href="/pick">Pick from everything</LinkButton>} />
    : <Empty kind="list" title="Nothing open" action={<LinkButton size="sm" variant="secondary" href="/archive">See what you finished</LinkButton>}>Every box in the vault has been dealt with.</Empty>}</>;
  return <>{bar}
    <div aria-busy={busy}><Section title="The item" hideTitle class="pick-card">
      <Text kind="note"><a class="gu-link" href={noteUrl(task.id, task.slug)} data-note={task.id}>{task.title}{task.section && ' › ' + task.section}</a></Text>
      <div class="gu-prose pick-text" dangerouslySetInnerHTML={{ __html: task.html }}></div>
      {lapped && <Text kind="note">You’ve been through them all, so these are coming around again.</Text>}
      {draft && (!task.notesReadOnly || draft.dirty) ? h(ReviewNote, { id: 'pick-notes', label: 'Review notes', rows: 5, busy,
        placeholder: 'What did you find out? These stay with the item.', original: draft.initial,
        find: () => draft, edit: value => draft.update(value) })
        : <><div data-draft={draft?.serial}><Notes of={task} /></div>
          {draft?.issue && <Alert tone="danger">{draft.issue}</Alert>}
          {draft
            ? <Text kind="note">These review notes span multiple lines. <a class="gu-link" href={'/edit/' + encPath(task.id)}>Edit source</a> to change them.</Text>
            : <Text kind="note">Marking items only works on the computer running the wiki.</Text>}</>}
      <Buttons>
        {draft && <><Button variant="primary" disabled={busy} onClick={() => act('done')}>Mark done</Button>
          <Button variant="secondary" disabled={busy} onClick={() => act('drop')}>Don’t care</Button></>}
        <Button variant={draft ? 'ghost' : 'secondary'} data-act="skip" disabled={busy} onClick={() => act('skip')}>Another one</Button>
      </Buttons>
    </Section></div></>;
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
    html: '<div class="sheet" data-picker></div>',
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
          render(<Alert tone="danger" action={<Button size="sm" variant="secondary" data-retry="">Try again</Button>}>{saved && 'Saved. '}The task list couldn’t refresh.</Alert>);
        }
        scope.redrawn();
        focusResult(host, host.querySelector('#pick-notes') ? '#pick-notes' : '.pick-undo button, .pick-card a, [data-retry], .gu-empty a');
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
        render(<>
          <PageHead title="Random item" meta={<><span>{count} open</span><a class="gu-link" href="/archive">{done} done</a>
            <a class="gu-link" href="/archive#dont-care">{dropped} don’t care</a><a class="gu-link" href="/open">See the whole list</a></>} />
          {sources.size > 1 && (<PickFrom label="Pick from" links={[{ href: '/pick', label: `All (${count})`, on: !from },
            ...[...sources].map(([id, source]) => ({ href: '/pick?from=' + encodeURIComponent(id), label: `${source.title} (${source.count})`, on: from === id }))]} />)}
          {h(TaskCard, { key: ++serial, selection, draft, previous: undo, next, skipped })}
        </>);
      }
      show(initial, null);
    },
  };
}

/** The way back to open, for an item that was finished. @param {{ task: TaskItem }} props */
function Reopener({ task: t }) {
  const reopen = async (/** @type {{ currentTarget: HTMLButtonElement }} */ { currentTarget: b }) => {
    if (!t.raw) return;
    b.disabled = true;
    const res = await send({ id: t.id, raw: t.raw, scope: t.scope }, 'reopen', undefined, { redraw: true, refreshOnFail: true });
    if (b.isConnected) b.disabled = false;
    if (!res.ok) showFailure(res);
  };
  return <Button size="sm" variant="secondary" data-reopen="" data-scope={t.scope} data-id={t.id} data-raw={t.raw ?? undefined} onClick={reopen}>Reopen</Button>;
}

/** @param {TaskItem[]} tasks */
export function viewArchive(tasks) {
  const { canEdit } = index;
  setPage('Finished items', [{ label: 'Open items', href: '/open' }, { label: 'Finished' }]);
  const closed = tasks.filter(t => t.raw && t.checked);
  const done = closed.filter((t) => !t.dropped);
  const dropped = closed.filter((t) => t.dropped);
  const section = (/** @type {string} */ id, /** @type {string} */ title, /** @type {TaskItem[]} */ list, /** @type {string} */ empty) =>
    (<Section id={id} title={title} lead={list.length || undefined}>{list.length
      ? (<Entries label={title} class="archive-list">{list.map((t) => (<Entry key={t.id + t.scope} title={<Html html={t.html} />}
        text={<a class="gu-link" href={noteUrl(t.id, t.slug)} data-note={t.id}>{t.title}{t.section ? ` › ${t.section}` : ''}</a>} actions={canEdit && <Reopener task={t} />}>
        {t.notesHtml?.length > 0 && <Notes of={t} />}</Entry>))}</Entries>)
      : <Text kind="note">{empty}</Text>}</Section>);
  return preactView('', <>
    <PageHead title="Finished" meta={<><a class="gu-link" href="/pick">Pick another</a><a class="gu-link" href="/open">See what’s open</a></>} />
    <PickFrom label="Jump to" links={[{ href: '#done', label: `Done (${done.length})` }, { href: '#dont-care', label: `Don’t care (${dropped.length})` }]} />
    {section('done', 'Done', done, 'Nothing marked done yet.')}
    {section('dont-care', 'Don’t care', dropped, 'Nothing set aside as don’t care.')}
  </>);
}
