import { render } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { Alert, Button, Textarea } from './entis/index.js';
import { Buttons } from './components.js';
import { main } from './shared.js';

/** @typedef {import('./drafts.js').DraftState} DraftState */

/** @param {{ draft: DraftState, done: () => void }} props */
function Stranded({ draft, done }) {
  const box = useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  const [copied, setCopied] = useState(false);
  const file = draft.note.split('/').pop() + '.md';
  const what = `Unsaved ${draft.kind === 'combo' ? 'color choice' : draft.kind} from ${file}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(box.current?.value ?? '');
      setCopied(true);
    } catch {
      // Without clipboard permission, leave it selected ready to copy by hand.
      box.current?.select();
    }
  };
  return (<Alert tone="warning" role="group" aria-label={what} title={what + '.'}>
    <p>The page changed, so there’s nowhere to put this. Copy it, then check {file} before typing it in again. {draft.issue}</p>
    <Textarea ref={box} label={what} hideLabel data-inline-edit="" readOnly rows={4} value={draft.copy()} />
    <Buttons><Button size="sm" variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy text'}</Button>
      <Button size="sm" variant="ghost" onClick={() => { if (draft.discard()) done(); }}>Dismiss</Button></Buttons>
  </Alert>);
}

// Run after wire/mount. A copy box is only a view of the same draft. It
// remains guarded across subsequent redraws until explicitly dismissed.
/** @param {DraftState[]} drafts */
export function recoverDrafts(drafts) {
  for (const draft of drafts) {
    if (main.querySelector(`[data-draft="${draft.serial}"]`)) continue;
    if (!draft.guarded) {
      draft.discard();
      continue;
    }
    const panel = document.createElement('div');
    panel.className = 'stranded';
    panel.dataset.draft = String(draft.serial);
    render(<Stranded draft={draft} done={() => { render(null, panel); panel.remove(); }} />, panel);
    main.prepend(panel);
  }
}
