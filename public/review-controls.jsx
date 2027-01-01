import { useRef, useState } from 'preact/hooks';
import { Alert, Button, LinkButton, Textarea } from './entis/index.js';
import { Buttons } from './components.js';

/** @typedef {import('./drafts.js').DraftState & {value:string}} ReviewDraft */
/** The editor owns draft lookup and comparison. Only repaint when the serial
 * or feedback changes. Typing should never rebuild the rest of the card.
 * @param {{id:string, label:string, rows:number, placeholder:string, busy:boolean,
 * original:string, find:()=>ReviewDraft|undefined, edit:(value:string)=>void, discard?:()=>void}} props */
export function ReviewNote({ id, label, rows, placeholder, busy, original, find, edit, discard }) {
  const box = useRef(/** @type {HTMLTextAreaElement|null} */ (null));
  const [, redraw] = useState(0);
  const draft = find();
  const issue = draft?.issue;
  /** @param {{ currentTarget: HTMLTextAreaElement }} event */
  function input(event) {
    if (busy || !box.current || event.currentTarget !== box.current) return;
    edit(box.current.value);
    // Entis draws the box again after every key, with whatever it was last told is in it.
    redraw(n => n + 1);
  }
  const reset = () => {
    if (!box.current || busy) return;
    discard?.();
    redraw(n => n + 1);
    box.current?.focus();
  };
  return <>
    <Textarea id={id} ref={box} label={label} rows={rows} placeholder={placeholder} readOnly={busy} data-draft={draft?.serial}
      value={draft?.value ?? original} onChange={input} error={issue ? `${issue} Your text is still here to copy.` : undefined} />
    {discard && draft && <Buttons><Button size="sm" variant="ghost" disabled={busy} onClick={reset}>Discard review draft</Button></Buttons>}
  </>;
}

/** @param {{label:string, message:string, busy:boolean, undo:()=>void, about?:string}} props
 *   about  what the button puts back, when the message alone doesn't say */
export const UndoBar = ({ label, message, busy, undo, about }) => (<Alert tone="success" className="pick-undo" title={message}
  action={<Button size="sm" variant="secondary" disabled={busy} onClick={undo}>{label}</Button>}>{about}</Alert>);

/** Links to the same page about something narrower. @param {{ label: string, links: { href: string, label: string, on?: boolean }[] }} props */
export const PickFrom = ({ label, links }) => (<nav class="buttons" aria-label={label}>{links.map((l) => (<LinkButton key={l.href} size="sm" variant={l.on ? 'secondary' : 'ghost'}
  href={l.href} aria-current={l.on ? 'true' : undefined}>{l.label}</LinkButton>))}</nav>);

/** Follow a replaced card only if the user hasn't moved on during the request.
 * @param {HTMLElement} host @param {string} selector */
export function focusResult(host, selector) {
  if (document.activeElement === document.body || host.contains(document.activeElement)) {
    const target = host.querySelector(selector);
    if (!(target instanceof HTMLElement)) return;
    // Headings are Entis's own, so they only take the keyboard when it's sent to them.
    if (target.matches('h1, h2, h3')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
}
