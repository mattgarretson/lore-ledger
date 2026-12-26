import { $, main } from './shared.js';

// Run after wire/mount. A copy box is only a view of the same draft. It
// remains guarded across subsequent redraws until explicitly dismissed.
/** @param {import('./drafts.js').DraftState[]} drafts */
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
    panel.innerHTML = `<p><strong></strong> <span></span></p><textarea class="bullet-input" data-inline-edit readonly rows="4"></textarea>
      <div class="pick-actions"><button type="button" class="button-plain" data-stranded-copy>Copy text</button>
      <button type="button" class="button-plain" data-stranded-dismiss>Dismiss</button></div>`;
    const file = draft.note.split('/').pop() + '.md';
    const what = draft.kind === 'combo' ? 'color choice' : draft.kind;
    $('strong', panel).textContent = `Unsaved ${what} from ${file}.`;
    $('span', panel).textContent = `The page changed, so there’s nowhere to put this. Copy it, then check ${file} before typing it in again. ${draft.issue}`;
    const box = /** @type {HTMLTextAreaElement} */ ($('textarea', panel));
    box.setAttribute('aria-label', `Unsaved ${what} from ${file}`);
    box.value = draft.copy();
    const copy = $('[data-stranded-copy]', panel);
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(box.value);
        copy.textContent = 'Copied';
      } catch {
        // Without clipboard permission, leave it selected ready to copy by hand.
        box.select();
      }
    };
    $('[data-stranded-dismiss]', panel).onclick = () => { if (draft.discard()) panel.remove(); };
    main.prepend(panel);
  }
}
