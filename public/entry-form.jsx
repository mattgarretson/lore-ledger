// Both character panels offer one form at a time. Reconcile its *placement*
// with today's list, but always send the target captured when Edit was clicked.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Alert, Button, Checkbox, ConfirmPopover, Fieldset, TextField } from './entis/index.js';
import { useAction } from './components.js';
import { focusHeading } from './position.js';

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
  const panel = useRef(/** @type {HTMLDivElement | null} */ (null));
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
        : previous.current.target ? null : '.entry-add button';
      const button = selector && panel.current?.querySelector(selector);
      if (button instanceof HTMLElement) button.focus();
      else focusHeading(panel.current);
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

/** @param {Event} e */
export const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;

/**
 * The box every form on a character's or an ability's page sits in: what it's for, its fields,
 * what went wrong, and the way to save it or close it.
 * @param {{ label: string, title: string, session: import('./drafts.js').DraftState, was?: string, refused: string,
 *   form: Pick<ReturnType<typeof useEntryForm>, 'busy' | 'close' | 'onKeyDown'>, send: (e: Event) => unknown,
 *   sendLabel: string, ready: boolean, missing?: string | false, children: import('preact').ComponentChildren }} props
 *   was      the line it started from
 *   refused  what to say above the server's reasons
 *   missing  what's still needed before it can be saved
 */
export function EntryBox({ label, title, session, was, refused, form, send, sendLabel, ready, missing, children }) {
  const { busy, close, onKeyDown } = form;
  return (<form aria-label={label} class="entry-form" data-draft={session.serial} inert={busy} aria-busy={busy}
    aria-describedby={session.issue ? 'issue-' + session.serial : undefined} onSubmit={send} onKeyDown={onKeyDown}>
    <Fieldset variant="box" legend={title} hint={<>{was && <>Was <code>{was}</code>. </>}{session.dirty ? 'Unsaved changes' : was ? 'No changes' : `Saves to ${fileName(session.note)}`}</>}
      actions={<><Button type="submit" variant="primary" size="sm" disabled={!ready || busy}>{session.pending ? 'Saving…' : sendLabel}</Button>
        <Button variant="ghost" size="sm" onClick={close}>Cancel</Button></>}>
      {children}
      <EntryFeedback session={session} title={refused} />
      {missing && <p class="entry-missing">{missing}</p>}
    </Fieldset>
  </form>);
}

/** A day in the story, and whether it's only roughly then.
 * @param {{ label?: string, roughly?: string, day: string, approx: boolean, optional?: boolean, placeholder?: string, set: (change: { day?: string, approx?: boolean }) => void, children?: import('preact').ComponentChildren }} props */
export const DayFields = ({ label = 'Day', roughly = 'Roughly', day, approx, optional, placeholder, set, children }) => (<div class="entry-row">
  <TextField label={label} type="number" min="0" step="1" inputMode="numeric" className="short" required={!optional} placeholder={placeholder} value={day}
    onChange={(/** @type {Event} */ e) => set({ day: valueOf(e) })} />
  <Checkbox label={roughly} checked={approx} disabled={optional && day === ''} onChange={(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} />
  {children}</div>);

/** Delete for one entry. With notes under it, those go too, so it asks first.
 * @param {{ ask: string | false | null | undefined | 0, onDelete: () => unknown }} props */
export const DeleteButton = ({ ask, onDelete }) => (ask
  ? <ConfirmPopover label="Delete" variant="ghost" title={ask} confirmLabel="Delete it" onConfirm={onDelete} />
  : <Button size="sm" variant="ghost" onClick={onDelete}>Delete</Button>);

/** @param {{session:import('./drafts.js').DraftState, title:string}} props */
export function EntryFeedback({ session, title }) {
  const problems = session.failure?.problems;
  if (!session.issue && !problems?.length) return null;
  return (<Alert tone="danger" id={'issue-' + session.serial}
    title={problems?.length ? title : session.issue.startsWith('Not saved. ') ? 'Not saved.' : undefined}>
    {problems?.length ? <ul>{problems.map(p => <li>{p}</li>)}</ul> : session.issue.replace(/^Not saved\. /, '')}
  </Alert>);
}
