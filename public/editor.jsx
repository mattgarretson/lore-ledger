// Editing a note's real file. The server refuses to save over a version you
// haven't seen, so this page's main job is never to lose what you've typed.

import { render } from 'preact';
import { Alert, Button, Empty, LinkButton, Text, Textarea } from './entis/index.js';
import { Buttons, PageHead, preactView, Section } from './components.js';
import { $, COULD_NOT_SAVE, api, folderCrumbs, noteUrl, setPage } from './shared.js';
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

/** @param {string} why @param {string} id */
const cannot = (why, id) => preactView('', <Empty kind="files" title={why} action={<LinkButton size="sm" variant="secondary" href={noteUrl(id)}>Back to the note</LinkButton>} />);

/** @param {string} id @param {import('./navigation.js').Scope} scope */
export async function loadEditor(id, scope) {
  const res = await source(id, scope.signal);
  if (!res.ok && res.status >= 500) throw Error(res.error);
  return () => {
    if (!res.ok) {
      setPage('Edit', [{ label: 'Edit' }]);
      return cannot(res.error, id);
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
    return cannot('This file isn’t plain text the wiki can safely edit, so it’s been left alone.', id);
  }
  const initial = { ...body, text: body.text };
  return {
    html: '<div class="sheet source-editor" data-editor></div>',
    wire: () => mountEditor(initial, scope),
  };
}

/**
 * @typedef {object} Look  everything the page shows besides what's in the boxes
 * @property {string} status
 * @property {boolean} canSave
 * @property {boolean} saving
 * @property {string[]} warnings
 * @property {{ title: string, text: string } | null} problem
 * @property {string | null} other  the other version's text, while there are two
 * @property {{ save: () => void, width: () => void, toOther: () => void, toDraft: () => void, overwrite: () => void, take: () => void, input: () => void }} on
 */

/** The box the note is written in stays the same one for the life of the page. A conflict only shows
 * what's around it, so the cursor, selection and browser undo survive.
 * @param {{ body: import('../lib/types.js').SourceView, look: Look }} props */
function Editor({ body: { id, title, path, text }, look: { status, canSave, saving, warnings, problem, other, on } }) {
  const two = other !== null;
  return <>
    <PageHead title={title} meta={<><span>{path}</span><span role="status" data-status="">{status}</span></>}>
      {!two && <Button variant="secondary" aria-pressed={wide} onClick={on.width}>Wide view</Button>}
      <Button variant="primary" disabled={!canSave} onClick={on.save}>Save</Button>
      <LinkButton variant="ghost" href={noteUrl(id)}>Close</LinkButton></PageHead>
    {warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
    {problem && <Alert tone="danger" title={problem.title} action={two && <Button size="sm" variant="secondary" className="to-other" onClick={on.toOther}>Go to the other version</Button>}>{problem.text}</Alert>}
    <div class="versions" data-two={two ? '' : undefined}>
      <Textarea key="mine" label={`Text of ${title}`} hideLabel={!two} className="source-text" data-text="" spellcheck value={text ?? ''} onChange={on.input} />
      {two && (<div class="sheet" key="other"><Textarea label="The other version of this note" className="source-text" data-other="" readOnly value={other} />
        <Buttons><Button size="sm" variant="secondary" className="to-draft" onClick={on.toDraft}>Back to your draft</Button></Buttons></div>)}
    </div>
    {two && (<Section title="Choose which version to keep">
      <Text>Saving yours replaces the other version with your draft. Using the other version replaces your draft with it.</Text>
      <Buttons><Button variant="secondary" disabled={saving} onClick={on.overwrite}>Save mine over it</Button>
        <Button variant="secondary" disabled={saving} onClick={on.take}>Use the other version</Button></Buttons></Section>)}
  </>;
}

/** @param {import('../lib/types.js').SourceView & {text:string}} body @param {import('./navigation.js').Scope} scope */
function mountEditor(body, { isCurrent, address, signal, dispose }) {
  const { id } = body;
  const at = address.params.get('at');
  const host = $('[data-editor]');
  /** @type {Look} */
  const look = { status: 'No changes', canSave: false, saving: false, warnings: [], problem: null, other: null, on: {
    save: () => save(), toOther: () => {
      const otherBox = $('[data-other]', host);
      otherBox.focus({ preventScroll: true });
      otherBox.scrollIntoView({ block: 'center' });
    }, toDraft: () => {
      box.focus({ preventScroll: true });
      box.scrollIntoView({ block: 'nearest' });
    }, overwrite: () => { if (other) save(other.rev); }, take: () => take(),
    width: () => { wide = !wide; draw(); },
    input: () => {
      look.warnings = [];
      paint();
    },
  } };
  /** Entis draws the box again after each key, so it's always told what's in it. @param {string} text */
  const show = (text) => {
    document.body.classList.toggle('wide-page', wide || look.other !== null);
    render(<Editor body={{ ...body, text }} look={{ ...look }} />, host);
  };
  dispose(() => {
    document.body.classList.remove('wide-page');
    render(null, host);
  });
  show(body.text);
  const box = /** @type {HTMLTextAreaElement} */ ($('[data-text]', host));
  const draw = () => show(box.value);

  let saved = body.text; // what the file says, as far as we know
  let rev = body.rev;
  let saving = false;
  /** @type {Revision | null} the version found on disk, while a conflict is showing */
  let other = null;
  let gone = false;
  let checkNumber = 0;
  let stale = false; // something changed while a save was running

  const dirty = () => box.value !== saved;

  /** @param {string} [message] */
  const paint = (message) => {
    look.canSave = !(saving || gone || other !== null || !dirty());
    look.saving = saving;
    look.status = message ?? (saving ? 'Saving…' : dirty() ? 'Unsaved changes' : 'No changes');
    look.other = other?.text ?? null;
    draw();
  };

  const clearConflict = () => {
    other = null;
    look.problem = null;
  };

  /** @param {Revision} found */
  const showConflict = (found) => {
    other = found;
    gone = false;
    look.problem = { title: 'This note changed somewhere else', text: 'Another device or app saved a different version while you were editing. Nothing has been overwritten. Compare the two, copy across anything you need, then choose which to keep.' };
    paint('Not saved');
  };

  const showGone = () => {
    gone = true;
    other = null;
    look.problem = { title: 'This note was moved or deleted', text: 'The file is no longer where it was, so saving is turned off. Your text is still below; copy anything you want to keep.' };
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
      if (look.problem) {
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
        look.warnings = reply.warnings ?? [];
      },
    });
    saving = false;
    if (current?.box !== box) return;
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

  const take = () => {
    if (!other) return;
    saved = other.text;
    rev = other.rev;
    box.value = saved;
    clearConflict();
    paint();
    box.focus();
  };

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (!e.isComposing && !e.defaultPrevented && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (look.canSave) save();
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
