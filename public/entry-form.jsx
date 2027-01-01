// Both character panels offer one form at a time. Reconcile its *placement*
// with today's list, but always send the target captured when Edit was clicked.
import { useAction } from './components.js';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/** @typedef {import('../lib/types.js').EntryTarget} EntryTarget */

/** @template {EntryTarget} T
 * @template V
 * @param {import('./drafts.js').DraftBook<T | null,V>} book
 * @param {string} id @param {T[]} rows */
export function useEntryPanel(book, id, rows) {
  const [held, setSession] = useState(() => book.find(id));
  // A form closed from outside, like an untouched one on Done editing, is no longer shown.
  const session = held?.open ? held : undefined;
  const original = session?.target;
  const matches = original ? rows.filter(row => row.section === original.section && row.raw === original.raw) : [];
  const editing = matches.length === 1 ? matches[0] : null;

  // Only local transitions move focus. Restored drafts defer to position.js.
  const panel = useRef(/** @type {HTMLElement|null} */ (null));
  const opening = useRef(false);
  const previous = useRef(session);
  const returnLine = useRef(/** @type {number|undefined} */ (undefined));
  useLayoutEffect(() => {
    if (opening.current) {
      const first = panel.current?.querySelector('form input, form select');
      if (first instanceof HTMLElement) {
        first.focus();
        // Its button can be far up the page, and the browser only brings the field itself into view.
        const form = first.closest('form');
        form?.scrollIntoView({ block: form.offsetHeight > innerHeight * .8 ? 'start' : 'nearest' });
      }
    } else if (previous.current && !session && document.activeElement === document.body) {
      const selector = returnLine.current !== undefined ? '[data-entry-edit="' + returnLine.current + '"]'
        : previous.current.target ? '.panel-head' : '.bullet-add';
      const button = panel.current?.querySelector(selector) ?? panel.current?.querySelector('.panel-head');
      if (button instanceof HTMLElement) button.focus();
    }
    returnLine.current = editing?.line;
    previous.current = session;
    opening.current = false;
  }, [session, editing]);

  /** @param {T | null} target @param {V} fields */
  function start(target, fields) {
    if (!panel.current) return;
    opening.current = true;
    setSession(book.find(id) ?? book.create(id, target, fields));
  }
  return { panel, session, start, editing, missing: !!original && !editing, done: () => setSession(undefined) };
}

/** @template {EntryTarget} T
 * @template V
 * @param {import('./drafts.js').Draft<T | null,V>} session @param {() => void} done */
export function useEntryForm(session, done) {
  const [, render] = useState(0);
  const redraw = () => render(n => n + 1);
  const { busy, run, current } = useAction();

  /** @param {Partial<V>} change */
  function set(change) {
    if (!current()) return;
    session.update({ ...session.value, ...change });
    redraw();
  }
  const close = () => { if (current() && session.discard()) done(); };

  /** Input and submit can happen before Preact rerenders. Build the request
   * from the same fields whose version save() captures synchronously.
   * @param {(edit: import('../lib/types.js').EntryEdit, fields:V) => Promise<import('./shared.js').SaveReply|void>|void} send */
  const submit = send => run(async () => {
    if (!session.open || session.pending) return;
    const original = session.target;
    await send(original ? {
      action: 'edit', raw: original.raw, line: original.line, section: original.section, block: original.block,
    } : { action: 'add' }, session.value);
    if (current() && !session.open) done();
  });
  /** @param {KeyboardEvent} event */
  const onKeyDown = event => {
    if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented && !busy) {
      event.preventDefault();
      close();
    }
  };
  return { draft: session.value, original: session.target, busy: busy || session.pending || !session.open,
    onKeyDown, set, close, submit };
}

/** The file a form writes to, as it's named on disk. @param {string} note */
export const fileName = (note) => `${note.split('/').pop()}.md`;

/** What a form is for, whether it's been typed in, and the line it started from.
 * @param {{session:import('./drafts.js').DraftState, title:string, was?:string}} props */
export function EntryHead({ session, title, was }) {
  return <>
    <div class="adv-form-head"><strong>{title}</strong><span>{session.dirty ? 'Unsaved changes' : was ? 'No changes' : ''}</span></div>
    {was && <p class="adv-was">Was <code>{was}</code></p>}
  </>;
}

/** @param {{session:import('./drafts.js').DraftState, title:string}} props */
export function EntryFeedback({ session, title }) {
  const problems = session.failure?.problems;
  if (!session.issue && !problems?.length) return null;
  return (<div class="adv-refused" id={'issue-' + session.serial} role="alert">
    {problems?.length ? <><strong>{title}</strong><ul>{problems.map(p => <li>{p}</li>)}</ul></>
      : session.issue.startsWith('Not saved. ') ? <><strong>Not saved.</strong> {session.issue.slice(11)}</> : session.issue}
  </div>);
}
