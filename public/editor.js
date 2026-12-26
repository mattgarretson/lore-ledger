// Editing a note's real file. The server refuses to save over a version you
// haven't seen, so this page's main job is never to lose what you've typed.

import { $, COULD_NOT_SAVE, api, esc, folderCrumbs, noteUrl, setPage } from './shared.js';
import { forgetNotes, loadNote, save as submit } from './data.js';

/** @typedef {import('../lib/types.js').Revision} Revision */
/** @type {{ box: HTMLTextAreaElement, dirty: () => boolean, recheck: () => Promise<void> } | null} */
let current = null;
/** Whether the editor is using the wider page, remembered until the wiki is reloaded. */
let wide = false;

/** @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ok: true, body: import('../lib/types.js').SourceView} | {ok: false, error: string, status: number}>} */
async function source(id, signal) {
  const res = await api(`/api/source?id=${encodeURIComponent(id)}`, { signal });
  if (!res.ok) return { ok: false, status: res.status, error: String(res.body.error || 'This note can’t be edited.') };
  const { title, path, text, rev } = res.body;
  if (res.body.id !== id || typeof title !== 'string' || typeof path !== 'string' || typeof rev !== 'string'
      || !/^[a-f0-9]{64}$/.test(rev) || (text !== null && typeof text !== 'string')) throw Error('Incomplete source');
  return { ok: true, body: { id, title, path, text, rev } };
}

export const isEditing = () => current !== null;
export const hasUnsavedChanges = () => Boolean(current?.dirty());
export const editorNoticeChange = () => current?.recheck();

/** Where a heading sits in the file, so a link can open the editor at that section. Its line is
 * counted from the end of the properties, as the server reads them. Its words can't be searched
 * for: the page shows "The **bold** part" without the stars, and two headings can say the same.
 * @param {string} text @param {import('../lib/types.js').Heading} heading */
function offsetOfHeading(text, heading) {
  if (heading.line < 0) return null;
  let at = /^---[ \t]*\n[\s\S]*?(?<=\n)---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0;
  for (let i = 0; i < heading.line; i++) {
    const end = text.indexOf('\n', at);
    if (end < 0) return null;
    at = end + 1;
  }
  // The file may have changed since the page was read, and then this is some other line.
  const word = /[\p{L}\p{N}]+/u.exec(heading.text)?.[0] ?? '';
  return text.slice(at).split('\n', 1)[0]?.includes(word) ? at : null;
}

/** @param {string} id @param {import('./navigation.js').Scope} scope */
export async function loadEditor(id, scope) {
  const res = await source(id, scope.signal);
  if (!res.ok && res.status >= 500) throw Error(res.error);
  return () => {
    if (!res.ok) {
      setPage('Edit', [{ label: 'Edit' }]);
      return { html: `<p class="message">${esc(res.error)} <a href="${esc(noteUrl(id))}">Back to the note</a>.</p>` };
    }
    return viewEdit(res.body, scope);
  };
}

/** @param {import('../lib/types.js').SourceView} body @param {import('./navigation.js').Scope} scope */
function viewEdit(body, scope) {
  const { id, title, path } = body;
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  setPage(`Editing ${title}`, [...folderCrumbs(folder), { label: title, href: noteUrl(id) }, { label: 'Edit' }]);

  if (body.text === null) {
    return { html: `<p class="message">This file isn’t plain text the wiki can safely edit, so it’s been left alone. <a href="${esc(noteUrl(id))}">Back to the note</a>.</p>` };
  }

  // The textarea stays in one place for the life of the page. A conflict only reveals what's
  // around it, so the cursor, selection and browser undo survive.
  const html = `<div class="editor${wide ? ' is-wide' : ''}">
    <header class="editor-bar">
      <div class="editor-name"><h1>${esc(title)}</h1><span>${esc(path)}</span></div>
      <span class="editor-status" role="status" data-status></span>
      <button type="button" class="button-plain" data-width aria-pressed="${wide}">Wide view</button>
      <button type="button" class="button-solid" data-save>Save</button>
      <a class="button-link" href="${esc(noteUrl(id))}">Close</a>
    </header>
    <div data-warnings></div>
    <section class="editor-conflict" data-conflict role="alert" hidden>
      <h2 data-conflict-title></h2>
      <p data-conflict-text></p>
      <button type="button" class="button-plain editor-jump" data-to-other>Go to the other version</button>
    </section>
    <div class="editor-panes">
      <div class="editor-pane">
        <div class="editor-pane-head" data-compare hidden><h2>Your draft</h2><span>Editable</span></div>
        <textarea class="editor-text" data-text aria-label="Text of ${esc(title)}" spellcheck="true"></textarea>
      </div>
      <div class="editor-pane" data-compare data-other-box hidden>
        <div class="editor-pane-head"><h2>Other version</h2><span>Read only</span></div>
        <textarea class="editor-other" readonly data-other aria-label="The other version of this note"></textarea>
        <button type="button" class="button-plain editor-jump" data-to-draft>Back to your draft</button>
      </div>
    </div>
    <section class="editor-choice" data-compare data-conflict-actions hidden>
      <h2>Choose which version to keep</h2>
      <p id="editor-choice-help">Saving yours replaces the other version with your draft. Using the other version replaces your draft with it.</p>
      <div class="editor-actions" role="group" aria-describedby="editor-choice-help">
        <button type="button" class="button-plain" data-overwrite>Save mine over it</button>
        <button type="button" class="button-plain" data-take>Use the other version</button>
      </div>
    </section>
  </div>`;

  const initial = { ...body, text: body.text };
  return { html, wire: () => mountEditor(initial, scope) };
}

/** @param {import('../lib/types.js').SourceView & {text:string}} body @param {import('./navigation.js').Scope} scope */
function mountEditor(body, { isCurrent, address, signal, dispose }) {
  const { id } = body;
  const at = address.params.get('at');
  const box = /** @type {HTMLTextAreaElement} */ ($('[data-text]'));
  const otherBox = /** @type {HTMLTextAreaElement} */ ($('[data-other]'));
  const take = /** @type {HTMLButtonElement} */ ($('[data-take]'));
  const status = $('[data-status]');
  const saveBtn = /** @type {HTMLButtonElement} */ ($('[data-save]'));
  const conflict = $('[data-conflict]');
  const editor = $('.editor');
  const widthBtn = $('[data-width]');
  /** Show or hide everything that only exists while there are two versions. @param {boolean} on */
  const compare = (on) => {
    for (const part of editor.querySelectorAll('[data-compare]')) part.toggleAttribute('hidden', !on);
    editor.classList.toggle('has-conflict', on);
    widthBtn.toggleAttribute('hidden', on);
  };

  let saved = body.text; // what the file says, as far as we know
  let rev = body.rev;
  let saving = false;
  /** @type {Revision | null} the version found on disk, while a conflict is showing */
  let other = null;
  let gone = false;
  let checkNumber = 0;
  let stale = false; // something changed while a save was running

  box.value = saved;
  const dirty = () => box.value !== saved;

  /** @param {string} [message] */
  const paint = (message) => {
    saveBtn.disabled = saving || gone || other !== null || !dirty();
    status.textContent = message ?? (saving ? 'Saving…' : dirty() ? 'Unsaved changes' : 'No changes');
    status.classList.toggle('is-unsaved', status.textContent === 'Not saved');
  };

  /** @param {string[]} [list] */
  const showWarnings = (list = []) => {
    $('[data-warnings]').innerHTML = list.map((w) => `<p class="warning">${esc(w)}</p>`).join('');
  };

  const clearConflict = () => {
    other = null;
    conflict.hidden = true;
    compare(false);
  };

  /** @param {Revision} found */
  const showConflict = (found) => {
    other = found;
    gone = false;
    $('[data-conflict-title]').textContent = 'This note changed somewhere else';
    $('[data-conflict-text]').textContent = 'Another device or app saved a different version while you were editing. Nothing has been overwritten. Compare the two, copy across anything you need, then choose which to keep.';
    // Setting the same text again would jump a reader back to the top.
    if (otherBox.value !== found.text) otherBox.value = found.text;
    $('[data-to-other]').hidden = false;
    conflict.hidden = false;
    compare(true);
    paint('Not saved');
  };

  const showGone = () => {
    gone = true;
    other = null;
    $('[data-conflict-title]').textContent = 'This note was moved or deleted';
    $('[data-conflict-text]').textContent = 'The file is no longer where it was, so saving is turned off. Your text is still below; copy anything you want to keep.';
    $('[data-to-other]').hidden = true;
    conflict.hidden = false;
    compare(false);
    paint('Not saved');
  };

  /** Look at the file again: on a live update, and after a save that overlapped one. */
  const recheck = async () => {
    if (saving) {
      stale = true;
      return;
    }
    const request = ++checkNumber;
    const check = await source(id, signal).catch(() => null);
    if (!check || current?.box !== box || saving || request !== checkNumber) return;
    if (!check.ok) {
      if (check.status === 404) showGone();
      return;
    }
    gone = false;
    if (check.body.text === null) return;
    if (check.body.rev === rev) {
      // Usually word of our own save, so "Saved" stays on screen.
      if (!conflict.hidden) {
        clearConflict();
        paint();
      }
      return;
    }
    if (check.body.text === box.value) {
      saved = check.body.text;
      rev = check.body.rev;
      clearConflict();
      paint();
    } else if (dirty()) {
      showConflict({ text: check.body.text, rev: check.body.rev });
    } else {
      // Nothing of yours to lose, so just follow the file.
      const { selectionStart, selectionEnd, selectionDirection, scrollTop } = box;
      saved = check.body.text;
      rev = check.body.rev;
      box.value = saved;
      box.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      box.scrollTop = scrollTop;
      clearConflict();
      paint('Updated from another device');
    }
  };

  const save = async (baseRev = rev) => {
    if (saving || gone || !isCurrent()) return;
    const text = box.value;
    checkNumber++;
    saving = true;
    take.disabled = true;
    stale = false;
    paint();
    /** @type {import('../lib/types.js').SourceUpdate} */
    const update = { id, text, rev: baseRev };
    const result = await submit('/api/source', update, {
      quiet: true, redraw: false,
      onSaved(reply) {
        // Advance by exactly the submitted text. The textarea stays writable
        // during the request and may already contain the next change.
        if (reply.rev === undefined || current?.box !== box) return;
        saved = text;
        rev = reply.rev;
        clearConflict();
        forgetNotes();
        showWarnings(reply.warnings);
      },
    });
    saving = false;
    if (current?.box !== box) return;
    take.disabled = false;
    if (!result.reached) {
      paint(result.error);
      return;
    }
    if (result.ok && result.rev !== undefined) {
      paint(dirty() ? undefined : result.warning ?? 'Saved');
      if (stale) recheck();
    } else if (result.status === 'conflict' && typeof result.text === 'string' && typeof result.rev === 'string') {
      showConflict({ text: result.text, rev: result.rev });
    } else if (result.code === 404 && result.status === 'gone') {
      showGone();
    } else {
      paint(result.error === COULD_NOT_SAVE ? 'That didn’t save. Your text is still here, so try again.' : result.error);
    }
  };

  box.addEventListener('input', () => {
    showWarnings();
    paint();
  });
  saveBtn.addEventListener('click', () => save());
  widthBtn.addEventListener('click', () => {
    wide = !wide;
    editor.classList.toggle('is-wide', wide);
    widthBtn.setAttribute('aria-pressed', String(wide));
  });
  $('[data-to-other]').addEventListener('click', () => {
    otherBox.focus({ preventScroll: true });
    $('[data-other-box]').scrollIntoView();
  });
  $('[data-to-draft]').addEventListener('click', () => {
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  });
  $('[data-overwrite]').addEventListener('click', () => {
    if (other) save(other.rev);
  });
  take.addEventListener('click', () => {
    if (!other) return;
    saved = other.text;
    rev = other.rev;
    box.value = saved;
    clearConflict();
    paint();
    box.focus();
  });

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (!e.isComposing && !e.defaultPrevented && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!saveBtn.disabled) save();
    }
  };
  document.addEventListener('keydown', onKey, { signal });
  dispose(() => { if (current?.box === box) current = null; });
  current = { box, dirty, recheck };
  paint();

  if (document.querySelector('dialog[open]')) return;
  box.focus({ preventScroll: true });
  box.setSelectionRange(0, 0);
  // Optional lookup must neither delay cleanup nor move a cursor the author has used.
  if (!at) return;
  let touched = false;
  for (const type of ['input', 'pointerdown', 'keydown', 'blur', 'scroll']) {
    box.addEventListener(type, () => { touched = true; }, { once: true, signal });
  }
  loadNote(id).then(note => {
    if (!isCurrent() || touched || dirty() || document.activeElement !== box || box.selectionEnd || !note.ok) return;
    const heading = note.body.headings.find(h => h.slug === at);
    const caret = heading && offsetOfHeading(saved, heading);
    if (!caret) return;
    box.value = saved.slice(0, caret);
    const top = box.scrollHeight;
    box.value = saved;
    box.setSelectionRange(caret, caret);
    box.scrollTop = Math.max(0, top - 40);
  }).catch(() => {}); // A heading is optional.
}
