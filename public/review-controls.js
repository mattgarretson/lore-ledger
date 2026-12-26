import { html } from 'htm/preact';
import { useRef, useState } from 'preact/hooks';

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
  /** @param {InputEvent} event */
  function input(event) {
    if (busy || !box.current || event.currentTarget !== box.current) return;
    edit(box.current.value);
    const next = find();
    if (next !== draft || next?.issue !== issue) redraw(n => n + 1);
  }
  const reset = () => {
    if (!box.current || busy) return;
    discard?.();
    redraw(n => n + 1);
    box.current?.focus();
  };
  return html`
    <label class="pick-label" for=${id}>${label}</label>
    <textarea id=${id} ref=${box} rows=${rows} placeholder=${placeholder} readOnly=${busy}
      data-draft=${draft?.serial} value=${draft?.value ?? original} onInput=${input}
      aria-describedby=${issue ? id + '-error' : undefined}></textarea>
    ${discard && draft && html`<button type="button" class="button-plain" disabled=${busy} onClick=${reset}>Discard review draft</button>`}
    ${issue && html`<p class="pick-message" id=${id + '-error'} role="alert">${issue} Your text is still here to copy.</p>`}`;
}

/** @param {{label:string, message:string, busy:boolean, undo:()=>void, about?:string}} props
 *   about  what the button puts back, when the message alone doesn't say */
export function UndoBar({ label, message, busy, undo, about }) {
  return html`<p class="pick-undo"><span><span role="status">${message}</span>${about && html` <small>${about}</small>`}</span>
    <button type="button" class="button-plain" disabled=${busy} onClick=${undo}>${label}</button></p>`;
}

/** Follow a replaced card only if the user hasn't moved on during the request.
 * @param {HTMLElement} host @param {string} selector */
export function focusResult(host, selector) {
  if (document.activeElement === document.body || host.contains(document.activeElement)) {
    const target = host.querySelector(selector);
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  }
}
