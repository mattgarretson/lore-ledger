// The page may disappear after any save. These records outlive its DOM nodes.
// Reattach by the original source and scope, never by replaying clicks.
import { render } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button, ConfirmPopover, Icon, Menu, more, plus, Text, Textarea, TextField, ToggleGroup, trash } from './entis/index.js';
import { main, rememberFold, toast } from './shared.js';
import { currentVisit, save, showFailure, undoChange, world } from './data.js';
import { DraftBook, pageDrafts } from './drafts.js';

/** @typedef {import('../lib/types.js').SaveRequests} Requests */
/** @typedef {import('../lib/types.js').ListAddress} ListAddress */
/** @typedef {import('../lib/types.js').NoteTarget} NoteTarget */
/** @typedef {{ list: ListAddress, raw?: string } | (NoteTarget & { action: 'edit' | 'below' | 'under' | 'bottom' })} Bullet */
/** @typedef {import('./drafts.js').Draft<Bullet, string>} BulletDraft */
/** @typedef {import('../lib/types.js').PairTarget} PairTarget */
/** @typedef {{ name: string, early: string, gist: string }} Fields */
/** @typedef {Pick<Requests['/api/combo'], 'id' | 'section' | 'raw'>} Wall */

/** @type {DraftBook<Bullet, string>} */
const bullets = new DraftBook('bullet', text => text);
/** @type {DraftBook<PairTarget, Fields>} */
const wording = new DraftBook('pair wording', fields => Object.values(fields).join('\n'));
/** @type {DraftBook<Wall, string[]>} */
const decisions = new DraftBook('combo', colors => colors.join(' + '));

/** A panel or review card can replace its own markup without using the router.
 * @param {HTMLElement} root */
export function canReplace(root, discardClean = true) {
  const owned = pageDrafts().filter(d => root.querySelector(`[data-draft="${d.serial}"]`));
  if (owned.some(d => d.guarded)) {
    toast('Save or cancel the open edit first.');
    return false;
  }
  if (discardClean) for (const d of owned) d.discard();
  return true;
}

/** @param {Event} e @param {string} selector */
function clicked(e, selector) {
  const button = e.target instanceof Element && e.target.closest(selector);
  return button instanceof HTMLButtonElement ? button : null;
}

/** For something a button does at once, with nowhere of its own to say that it failed.
 * @template {keyof Requests} K @param {K} url @param {Requests[K]} body */
async function saveNow(url, body) {
  const res = await save(url, body, { refreshOnFail: true });
  if (!res.ok) showFailure(res);
  return res;
}

/* ---------- a bullet's own menu ---------- */
/** @typedef {'edit' | 'below' | 'under' | 'remove'} RowAction */
/** @typedef {{ actions: [RowAction, string][], question: string }} RowTools */

/** Delete asks a second time in the menu itself, which stays open for the answer.
 * @param {RowTools & { run: (action: RowAction) => void }} props */
function RowMenu({ actions, question, run }) {
  const [sure, setSure] = useState(false);
  const box = useRef(/** @type {HTMLSpanElement | null} */ (null));
  // Opening the menu again starts over.
  const again = (/** @type {Event} */ e) => {
    if (e.target instanceof Element && e.target.closest('[aria-haspopup]')) setSure(false);
  };
  return (<span ref={box} onClickCapture={again} onKeyDownCapture={again}><Menu className="bullet-menu" name="Actions for this bullet"
    label={<Icon of={more} label="Actions for this bullet" />} caret={false} variant="ghost" size="sm" align="end"
    items={actions.map(([id, label]) => (id === 'remove'
      ? { id, label: sure ? question : label, tone: 'danger', icon: <Icon of={trash} />, line: actions.length > 1, stay: !sure,
        onSelect: () => (sure ? run(id) : setSure(true)) }
      : { id, label, onSelect: () => run(id) }))} /></span>);
}

/** Puts the real controls where HTML from the server only has room for them: bullets' menus, answers
 * to pitches and the colors of an undecided combo. Returns what takes them away again.
 * @param {ParentNode} root */
export function dressBullets(root) {
  /** @type {Element[]} */
  const hosts = [];
  for (const host of root.querySelectorAll('[data-tools]:empty, [data-pitch]:empty, [data-decide]:empty')) {
    if (!(host instanceof HTMLElement)) continue;
    hosts.push(host);
    if (host.dataset.tools) render(<RowMenu {...JSON.parse(host.dataset.tools)} run={(action) => rowAction(host, action)} />, host);
    else if ('pitch' in host.dataset) render(<Pitch box={host} />, host);
    else render(<Decide box={host} />, host);
  }
  return () => hosts.forEach((host) => render(null, host));
}

/** @param {HTMLElement} host @param {RowAction} action */
function rowAction(host, action) {
  const row = host.closest('[data-bullet]');
  if (!(row instanceof HTMLElement)) return;
  if (row.closest('.prose[data-note-id]')) noteAction(row, action);
  else listAction(row, action === 'remove' ? 'remove' : 'edit');
}

/* ---------- the box a bullet is written in ---------- */

/** @param {{ what: string, draft: BulletDraft, saving: boolean, onSave: () => void, onCancel: () => void, onInput: (text: string) => void }} props */
function BulletForm({ what, draft, saving, onSave, onCancel, onInput }) {
  return (<>
    <Text kind="note"><strong>{what}</strong> Saves to {draft.note.split('/').pop()}.md</Text>
    <Textarea label="Bullet text" hideLabel data-inline-edit="" defaultValue={draft.value} rows={Math.ceil(draft.value.length / 70) + 1}
      error={draft.issue || undefined} onChange={(/** @type {{ currentTarget: HTMLTextAreaElement }} */ e) => onInput(e.currentTarget.value)}
      onKeyDown={(/** @type {KeyboardEvent} */ e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === 'Escape') onCancel();
        else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onSave();
        }
      }} />
    <div class="buttons"><Button size="sm" variant="primary" onClick={onSave}>{saving ? 'Saving…' : 'Save'}</Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button></div>
  </>);
}

/** @param {HTMLElement} host @param {BulletDraft} draft @param {() => void} close @param {boolean} focus */
function bulletEditor(host, draft, close, focus) {
  const { target } = draft;
  host.dataset.draft = String(draft.serial);
  const what = 'list' in target ? (target.raw === undefined ? 'New bullet.' : 'Change bullet.')
    : target.action === 'edit' ? 'Change bullet.' : target.action === 'under' ? 'New sub-bullet.' : 'New bullet.';
  const paint = (saving = false) => {
    render(<BulletForm what={what} draft={draft} saving={saving} onSave={saveIt} onCancel={cancel}
      onInput={text => { if (host.isConnected) { draft.update(text); paint(); } }} />, host);
    host.inert = draft.pending || saving;
  };
  /** Takes the form away. Whoever opened it decides what goes back in its place. */
  const finish = () => {
    delete host.dataset.draft;
    host.inert = false;
    render(null, host);
    close();
  };
  const cancel = () => {
    if (!host.isConnected || !draft.discard()) return;
    // Hand the keyboard back to where this editor was opened from.
    const next = host.nextElementSibling, above = host.previousElementSibling;
    const from = next?.matches('.bullet-add, [data-bullet-add]') ? next
      : above?.matches('[data-bullet]') ? above
      : host.closest('[data-bullet]');
    finish();
    const button = from instanceof HTMLButtonElement ? from : from?.querySelector(from.matches('.bullet-add') ? 'button' : '[data-tools] button');
    if (button instanceof HTMLElement && document.activeElement === document.body) button.focus({ preventScroll: true });
  };
  const saveIt = async () => {
    if (!host.isConnected || !draft.open || draft.pending) return;
    const visit = currentVisit();
    const url = location.pathname + location.search;
    const text = draft.value;
    if (!text.trim()) return cancel();
    paint(true);
    const res = 'list' in target
      ? await save('/api/bullet', target.raw === undefined
          ? { list: target.list, action: 'add', text }
          : { list: target.list, action: 'edit', raw: target.raw, text }, { draft })
      : await save('/api/note-bullet', { ...target, action: target.action === 'bottom' ? 'below' : target.action, text }, { draft });
    if (draft.open) return paint();
    // A failed refresh leaves the committed control on screen. Retire it too.
    if (host.isConnected) finish();
    if (!res.ok || res.warning || currentVisit() !== visit || url !== location.pathname + location.search
        || (document.activeElement !== document.body && !host.contains(document.activeElement))) return;
    // Batch additions start a new, empty draft after the committed item.
    if ('list' in target) {
      const place = target.raw === undefined && listPlace(target);
      if (place) listAction(place, 'add');
    } else if (target.action !== 'edit' && res.scope) {
      const row = noteRow(target.id, res.scope);
      if (row) noteAction(row, 'below');
    }
  };
  paint();
  const box = host.querySelector('textarea');
  if (focus && box) {
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
}

function editorHost() {
  const host = document.createElement('div');
  host.className = 'bullet-editor';
  return host;
}

/* ---------- lists on magic pages ---------- */

/** Where a list's draft goes: the line it changes, or the button that adds one. @param {{list: ListAddress, raw?: string}} target */
function listPlace({ list, raw }) {
  const matches = [...main.querySelectorAll('button[data-bullet-add], [data-bullet][data-raw]')].filter(el =>
    el.closest('[data-list]')?.getAttribute('data-list') === JSON.stringify(list) &&
    (raw === undefined ? el.matches('[data-bullet-add]') : el.getAttribute('data-raw') === raw));
  return matches.length === 1 && matches[0] instanceof HTMLElement ? matches[0] : null;
}

/** @param {HTMLElement} place @param {BulletDraft} draft @param {boolean} focus */
function placeList(place, draft, focus) {
  const host = editorHost();
  if (place.matches('[data-bullet-add]')) {
    place.before(host);
    place.hidden = true;
    bulletEditor(host, draft, () => { host.remove(); place.hidden = false; }, focus);
    return;
  }
  // The line's own nodes wait outside the page, with their menu still working.
  const before = [...place.childNodes];
  place.replaceChildren(host);
  place.classList.add('is-editing');
  bulletEditor(host, draft, () => {
    place.classList.remove('is-editing');
    place.replaceChildren(...before);
  }, focus);
}

/** @param {HTMLElement} place  the line, or the button that adds one @param {'add' | 'edit' | 'remove'} action */
function listAction(place, action) {
  const json = place.closest('[data-list]')?.getAttribute('data-list');
  if (!json || place.hidden || place.classList.contains('is-editing')) return;
  /** @type {ListAddress} */
  const list = JSON.parse(json);
  const raw = action === 'add' ? undefined : place.getAttribute('data-raw');
  if (!list.id || raw === null) return;
  if (action === 'remove') {
    if (raw) saveNow('/api/bullet', { list, action: 'remove', raw });
    return;
  }
  placeList(place, bullets.create(list.id, { list, raw }, raw ?? ''), true);
}

document.addEventListener('click', e => {
  const button = clicked(e, '[data-bullet-add]');
  if (button) listAction(button, 'add');
});

/* ---------- bullets on any note's page ---------- */
/** @param {string} id */
export function wireNoteBullets(id) {
  const prose = main.querySelector('.prose');
  if (!(prose instanceof HTMLElement)) return;
  prose.dataset.noteId = id;
  prose.querySelectorAll('li[data-src]').forEach((li) => {
    if (!(li instanceof HTMLElement)) return;
    li.setAttribute('data-bullet', '');
    const menu = document.createElement('span');
    menu.className = 'bullet-tools';
    /** @type {RowTools} */
    const tools = { question: li.dataset.block ? 'Delete it and what’s under it?' : 'Delete it from the note?', actions: [
      ...(li.dataset.srcLong ? [] : [/** @type {[RowAction, string]} */ (['edit', 'Edit'])]),
      ['below', 'Add below'], ['under', 'Add sub-bullet'], ['remove', 'Delete'],
    ] };
    menu.dataset.tools = JSON.stringify(tools);
    // The button sits after the bullet's own words, above anything nested under it.
    const nested = li.querySelector(':scope > ul, :scope > ol');
    if (nested) nested.before(menu);
    else li.append(menu);
  });
  // One visible way in per list. Nested lists use the tools on their bullets.
  prose.querySelectorAll(':scope > ul, :scope > ol').forEach((list) => {
    const last = list.lastElementChild;
    if (!(last instanceof HTMLElement && last.matches('li[data-src]'))) return;
    const host = document.createElement('div');
    host.className = 'bullet-add';
    list.after(host);
    render(<Button size="sm" variant="secondary" icon={<Icon of={plus} />} onClick={() => noteAction(last, 'bottom')}>Add a bullet</Button>, host);
  });
}

/** @param {string} id @param {string} scope */
function noteRow(id, scope) {
  const rows = main.querySelectorAll(`.prose[data-note-id="${CSS.escape(id)}"] li[data-src][data-scope="${CSS.escape(scope)}"]`);
  return rows.length === 1 && rows[0] instanceof HTMLElement ? rows[0] : null;
}

/** @param {HTMLElement} li @param {BulletDraft} draft @param {boolean} focus */
function placeNote(li, draft, focus) {
  const target = draft.target;
  if ('list' in target || li.dataset.raw !== target.raw) return;
  const { action } = target;
  if (!li.querySelector(':scope > [data-tools]')) return;
  const host = editorHost();
  if (action === 'edit') {
    if (li.dataset.srcLong || li.classList.contains('is-editing')) return;
    const own = document.createElement('span');
    own.hidden = true;
    for (const node of [...li.childNodes]) {
      if (!(node instanceof Element && node.matches('ul, ol, [data-tools], .bullet-editor'))) own.append(node);
    }
    li.prepend(own, host);
    li.classList.add('is-editing');
    bulletEditor(host, draft, () => {
      host.remove();
      own.replaceWith(...own.childNodes);
      li.classList.remove('is-editing');
    }, focus);
    return;
  }

  const bottom = li.parentElement?.nextElementSibling;
  const atBottom = action === 'bottom' && bottom instanceof HTMLElement && bottom.matches('.bullet-add') ? bottom : null;
  if (action === 'under') li.append(host);
  else if (atBottom) {
    atBottom.before(host);
    atBottom.hidden = true;
  } else li.after(host); // The old last item may now have siblings.
  bulletEditor(host, draft, () => {
    host.remove();
    if (atBottom) atBottom.hidden = false;
  }, focus);
}

/** @param {HTMLElement} li @param {RowAction | 'bottom'} action */
function noteAction(li, action) {
  const id = li.closest('.prose')?.getAttribute('data-note-id');
  const line = Number(li.dataset.src);
  const { raw, text, scope, block } = li.dataset;
  if (!id || !scope || !raw || !Number.isSafeInteger(line)) return;
  if (action === 'remove') {
    saveNow('/api/note-bullet', { id, action, line, raw, scope, block });
    return;
  }
  if (action === 'edit' && li.classList.contains('is-editing')) return;
  placeNote(li, bullets.create(id, { id, action, line, raw, scope }, action === 'edit' ? text ?? '' : ''), true);
}

/* ---------- a pair's name and description ---------- */

/** A draft still open from before the page was redrawn is picked up again.
 * @param {{ p: Omit<import('../lib/types.js').Pair, 'elsewhere'> }} props */
export function PairEditor({ p }) {
  const [held, setDraft] = useState(() => wording.find(p.source.id, t => t.key === p.key));
  const draft = held?.open ? held : undefined;
  const [, redraw] = useState(0);
  const form = useRef(/** @type {HTMLFormElement | null} */ (null));
  const opener = useRef(/** @type {HTMLDivElement | null} */ (null));
  const moved = useRef(/** @type {'in' | 'out' | null} */ (null));
  const alive = useRef(true);
  useLayoutEffect(() => () => { alive.current = false; }, []);
  // Only opening or closing it here moves the keyboard. After a redraw that's position.js's job.
  useLayoutEffect(() => {
    if (moved.current === 'in') form.current?.querySelector('input')?.focus();
    if (moved.current === 'out' && document.activeElement === document.body) opener.current?.querySelector('button')?.focus();
    moved.current = null;
  }, [draft]);
  const again = () => { if (alive.current) redraw(n => n + 1); };
  if (!world.canEdit) return null;
  if (!draft) {
    return (<div class="buttons" ref={opener}><Button size="sm" variant="secondary" onClick={() => {
      moved.current = 'in';
      setDraft(wording.create(p.source.id, { id: p.source.id, key: p.key, expected: p.expected }, { name: p.name, early: p.raw.early, gist: p.raw.gist }));
    }}>Edit name and description</Button></div>);
  }
  const set = (/** @type {keyof Fields} */ key) => (/** @type {{ currentTarget: HTMLInputElement | HTMLTextAreaElement }} */ e) => {
    draft.update({ ...draft.value, [key]: e.currentTarget.value });
    again();
  };
  const close = () => { moved.current = 'out'; if (alive.current) setDraft(undefined); };
  const send = async (/** @type {Event} */ e) => {
    e.preventDefault();
    if (draft.pending || !draft.open) return;
    const sent = save('/api/pair-fields', { ...draft.target, ...draft.value }, { draft });
    again();
    await sent;
    if (draft.open) again();
    else close();
  };
  return (<form class="fields-form" ref={form} data-draft={draft.serial} inert={draft.pending} onSubmit={send} onKeyDown={(/** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
    e.preventDefault();
    if (draft.discard()) close();
  }}>
    <TextField label="Name" name="name" data-inline-edit="" value={draft.value.name} onChange={set('name')} />
    <Textarea label="When you first fuse them" name="early" rows={2} data-inline-edit="" value={draft.value.early} onChange={set('early')} />
    <Textarea label="What it becomes" name="gist" rows={2} data-inline-edit="" value={draft.value.gist} onChange={set('gist')} error={draft.issue || undefined} />
    <div class="buttons"><Button type="submit" size="sm" variant="primary">{draft.pending ? 'Saving…' : 'Save'}</Button>
      <Button size="sm" variant="ghost" onClick={() => { if (draft.discard()) close(); }}>Cancel</Button></div>
  </form>);
}

/* ---------- character plans and immediate actions ---------- */

document.addEventListener('click', async e => {
  const button = clicked(e, '[data-set-color], [data-swap-colors]');
  const id = button?.dataset.for;
  if (!id || !button || button.hasAttribute('aria-busy')) return;
  const buttons = main.querySelectorAll('[data-set-color], [data-swap-colors]');
  buttons.forEach(b => b.setAttribute('aria-busy', 'true'));
  try {
    const { setColor: color, order: previous, swapColors } = button.dataset;
    if (color) {
      const on = button.getAttribute('aria-pressed') !== 'true';
      await saveNow('/api/colors', { id, color, on });
    } else if (previous) {
      /** @type {unknown} */
      const expected = JSON.parse(previous);
      if (!Array.isArray(expected) || !expected.every(c => typeof c === 'string')) return;
      const colors = [...expected];
      const i = Number(swapColors);
      const left = colors[i - 1], right = colors[i];
      if (!Number.isInteger(i) || left === undefined || right === undefined) return;
      [colors[i - 1], colors[i]] = [right, left];
      await saveNow('/api/color-order', { id, expected, colors });
    }
  } finally {
    buttons.forEach(b => b.removeAttribute('aria-busy'));
  }
});

document.addEventListener('toggle', e => {
  const el = e.target;
  const fold = el instanceof HTMLDetailsElement ? el.parentElement?.dataset.fold : undefined;
  if (fold && el instanceof HTMLDetailsElement) rememberFold(fold, el.open);
}, true);

/** Yes or no to one idea. No deletes your words, so it asks first. @param {{ box: HTMLElement }} props */
function Pitch({ box }) {
  const answer = async (/** @type {boolean} */ accept) => {
    const { id, section, raw, clause } = box.dataset;
    if (!id || !section || !raw || !clause) return;
    box.inert = true;
    await saveNow('/api/pitch', { id, section, raw, clause, accept });
    box.inert = false;
  };
  return (<span class="buttons"><Button size="sm" variant="primary" onClick={() => answer(true)}>Accept</Button>
    <ConfirmPopover label="Reject" variant="secondary" title="Delete it from the note?" confirmLabel="Delete it" onConfirm={() => answer(false)} /></span>);
}

document.addEventListener('click', async e => {
  const button = clicked(e, '[data-undo-change]');
  if (!button?.dataset.undoChange) return;
  button.disabled = true;
  await undoChange(button.dataset.undoChange, button.dataset.redo === 'true');
  if (button.isConnected) button.disabled = false;
});

/* ---------- picking colors for an undecided combo ---------- */

/** Color buttons for a combo a wall hasn't picked. The wall's own color is always part of it, and a
 * choice still open from before the page was redrawn is picked up again. @param {{ box: HTMLElement }} props */
function Decide({ box }) {
  const { magic } = world;
  const { id = '', section = '', raw = '' } = box.dataset;
  const [, redraw] = useState(0);
  if (!magic || !id || !section || !raw) return null;
  const draft = decisions.find(id, t => t.section === section && t.raw === raw);
  const colors = draft && draft.value.every(c => magic.names.includes(c)) ? draft.value : [section];
  if (draft) box.dataset.draft = String(draft.serial);
  else delete box.dataset.draft;
  const key = magic.names.filter(name => colors.includes(name)).join('+').toLowerCase();
  const combo = [...magic.pairs, ...magic.triples].find(item => item.key === key);
  const pick = (/** @type {string[]} */ next) => {
    const now = draft ?? decisions.create(id, { id, section, raw }, [section]);
    now.update(next);
    if (next.length === 1) now.discard();
    redraw(n => n + 1);
  };
  const settle = async () => {
    if (!draft) return;
    box.inert = true;
    await save('/api/combo', { ...draft.target, colors: draft.value }, { draft });
    if (!draft.open) return;
    box.inert = false;
    redraw(n => n + 1);
  };
  return (<><ToggleGroup className="plan" label="Colors for this combo" multiple size="sm" value={colors} onValueChange={pick}
    options={magic.colors.map(c => ({ value: c.name, label: c.name, disabled: c.name === section || (colors.length >= magic.mostColors && !colors.includes(c.name)) }))} />
  <Button size="sm" variant="primary" disabled={colors.length < 2} onClick={settle}>{colors.length < 2 ? 'Pick a color' : 'Set as ' + (combo?.name ?? colors.join(' + '))}</Button>
  {draft?.issue && <span role="alert">{draft.issue}</span>}</>);
}

/** Called on fresh markup. A missing or ambiguous match goes to copy recovery. The pair and combo
 * forms look for their own drafts as they're drawn. */
export function restoreInline() {
  for (const draft of bullets.entries) {
    const target = draft.target;
    if ('list' in target) {
      const place = listPlace(target);
      if (place && !place.hidden) placeList(place, draft, false);
    } else {
      const row = noteRow(target.id, target.scope);
      if (row) placeNote(row, draft, false);
    }
  }
}
