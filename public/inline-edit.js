// The page may disappear after any save. These records outlive its DOM nodes.
// Reattach by the original source and scope, never by replaying clicks.
import { $, esc, main, rememberFold, toast, bulletTool, bulletMenu } from './shared.js';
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

/** @param {HTMLButtonElement} button @param {string} question */
function askedTwice(button, question) {
  if (button.hasAttribute('data-sure')) return true;
  button.setAttribute('data-sure', button.textContent ?? '');
  button.textContent = question;
  return false;
}

/** @template {keyof Requests} K
 * @param {HTMLButtonElement} button @param {K} url @param {Requests[K]} body */
async function saveFromButton(button, url, body) {
  // A color button already ignores a second press while busy, and disabling it would drop the keyboard.
  const lock = !button.hasAttribute('aria-busy');
  if (lock) button.disabled = true;
  const res = await save(url, body, { refreshOnFail: true });
  if (lock && button.isConnected) button.disabled = false;
  if (!res.ok) showFailure(res);
  return res;
}

/** Open one bullet's tools, or close them all. @param {Element | null} [open] */
function showTools(open) {
  for (const tools of main.querySelectorAll('.bullet-tools.has-more')) {
    const on = tools === open;
    tools.classList.toggle('is-open', on);
    tools.querySelector('.bullet-more')?.setAttribute('aria-expanded', String(on));
    if (on) continue;
    // Closing the menu takes back a first press on Delete, so reopening it starts over.
    for (const button of tools.querySelectorAll('button[data-sure]')) {
      button.textContent = button.getAttribute('data-sure');
      button.removeAttribute('data-sure');
    }
  }
}

// Registered before the tools' own handlers, so the menu is already closed
// when an editor takes a copy of the row to put back later.
document.addEventListener('click', e => {
  const more = clicked(e, '.bullet-more');
  const tools = e.target instanceof Element ? e.target.closest('.bullet-tools.has-more') : null;
  if (more) showTools(more.getAttribute('aria-expanded') === 'true' ? null : tools);
  // Delete asks a second time, so its menu stays open.
  else if (!tools || clicked(e, '[data-bullet-edit], [data-nb]:not([data-nb="remove"])')) showTools();
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !(e.target instanceof Element)) return;
  const tools = e.target.closest('.bullet-tools.is-open');
  const more = tools?.querySelector('.bullet-more');
  if (!(more instanceof HTMLElement)) return;
  e.preventDefault();
  showTools();
  more.focus();
});

/** @param {HTMLElement} host @param {BulletDraft} draft @param {() => void} close @param {boolean} focus */
function bulletEditor(host, draft, close, focus) {
  const { target } = draft;
  host.dataset.draft = String(draft.serial);
  const what = 'list' in target ? (target.raw === undefined ? 'New bullet' : 'Change bullet')
    : target.action === 'edit' ? 'Change bullet' : target.action === 'under' ? 'New sub-bullet' : 'New bullet';
  host.innerHTML = `<span class="bullet-editor-head"><strong>${what}</strong><span>Saves to ${esc(draft.note.split('/').pop())}.md</span></span>
    <textarea class="bullet-input" data-inline-edit aria-label="Bullet text" aria-describedby="bullet-error-${draft.serial}" rows="${Math.ceil(draft.value.length / 70) + 1}"></textarea>
    <span class="bullet-editor-actions"><button type="button" class="button-solid" data-save>Save</button><button type="button" class="button-plain" data-cancel>Cancel</button></span>
    <span id="bullet-error-${draft.serial}" class="pick-message" role="alert" hidden></span>`;
  const box = /** @type {HTMLTextAreaElement} */ ($('textarea', host));
  const message = $('[role=alert]', host);
  const paint = () => {
    message.hidden = !draft.issue;
    message.textContent = draft.issue;
    host.inert = draft.pending;
  };
  box.value = draft.value;
  box.addEventListener('input', () => { if (box.isConnected) { draft.update(box.value); paint(); } });
  paint();
  if (focus) {
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  const cancel = () => {
    if (!box.isConnected || !draft.discard()) return;
    delete host.dataset.draft;
    // Hand the keyboard back to where this editor was opened from.
    const next = host.nextElementSibling, above = host.previousElementSibling;
    const from = host.matches('[data-bullet]') ? host
      : next?.matches('.bullet-add') ? next
      : above?.matches('[data-bullet]') ? above
      : host.closest('[data-bullet]');
    close();
    const button = from?.matches('.bullet-add') ? from : from?.querySelector('.bullet-more');
    if (button instanceof HTMLElement && document.activeElement === document.body) button.focus({ preventScroll: true });
  };
  const saveIt = async () => {
    if (!box.isConnected || !draft.open || draft.pending) return;
    const visit = currentVisit();
    const url = location.pathname + location.search;
    const text = draft.value;
    if (!text.trim()) return cancel();
    host.inert = true;
    const saveButton = $('[data-save]', host);
    saveButton.textContent = 'Saving…';
    const res = 'list' in target
      ? await save('/api/bullet', target.raw === undefined
          ? { list: target.list, action: 'add', text }
          : { list: target.list, action: 'edit', raw: target.raw, text }, { draft })
      : await save('/api/note-bullet', { ...target, action: target.action === 'bottom' ? 'below' : target.action, text }, { draft });
    if (draft.open) {
      saveButton.textContent = 'Save';
      paint();
      return;
    }
    // A failed refresh leaves the committed control on screen. Retire it too.
    if (host.isConnected) {
      delete host.dataset.draft;
      host.inert = false;
      close();
    }
    if (!res.ok || res.warning || currentVisit() !== visit || url !== location.pathname + location.search
        || (document.activeElement !== document.body && !host.contains(document.activeElement))) return;
    // Batch additions start a new, empty draft after the committed item.
    if ('list' in target) {
      const button = listButton(target);
      if (target.raw === undefined && button instanceof HTMLButtonElement) button.click();
    } else if (target.action !== 'edit' && res.scope) {
      const row = noteRow(target.id, res.scope);
      if (row) $(':scope > .bullet-tools [data-nb="below"]', row)?.click();
    }
  };
  box.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') cancel();
    else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveIt();
    }
  });
  $('[data-save]', host).addEventListener('click', saveIt);
  $('[data-cancel]', host).addEventListener('click', cancel);
}

/** @param {HTMLElement} anchor */
function editorHost(anchor) {
  const host = document.createElement('div');
  host.className = 'bullet-editor';
  anchor.before(host);
  return host;
}

/* ---------- lists on magic pages ---------- */

/** @param {{list: ListAddress, raw?: string}} target */
function listButton({ list, raw }) {
  const matches = [...main.querySelectorAll('button[data-bullet-add], button[data-bullet-edit]')].filter(button =>
    button.closest('[data-list]')?.getAttribute('data-list') === JSON.stringify(list) &&
    (raw === undefined ? button.matches('[data-bullet-add]') : button.matches('[data-bullet-edit]') && button.closest('[data-bullet]')?.getAttribute('data-raw') === raw));
  return matches.length === 1 ? matches[0] : null;
}

/** @param {HTMLButtonElement} button @param {BulletDraft} draft @param {boolean} focus */
function placeList(button, draft, focus) {
  if (button.matches('[data-bullet-add]')) {
    const host = editorHost(button);
    button.hidden = true;
    bulletEditor(host, draft, () => { host.remove(); button.hidden = false; }, focus);
    return;
  }
  const row = button.closest('[data-bullet]');
  if (!(row instanceof HTMLElement)) return;
  const before = row.innerHTML;
  row.classList.add('is-editing');
  bulletEditor(row, draft, () => {
    row.classList.remove('is-editing');
    row.innerHTML = before;
  }, focus);
}

document.addEventListener('click', e => {
  const button = clicked(e, '[data-bullet-add], [data-bullet-edit], [data-bullet-remove]');
  const json = button?.closest('[data-list]')?.getAttribute('data-list');
  if (!button || !json || button.hidden) return;
  /** @type {ListAddress} */
  const list = JSON.parse(json);
  const raw = button.matches('[data-bullet-add]') ? undefined : button.closest('[data-bullet]')?.getAttribute('data-raw');
  if (!list.id || raw === null) return;
  if (button.matches('[data-bullet-remove]')) {
    if (raw && askedTwice(button, 'Delete it from the note?')) saveFromButton(button, '/api/bullet', { list, action: 'remove', raw });
    return;
  }
  placeList(button, bullets.create(list.id, { list, raw }, raw ?? ''), true);
});

/* ---------- bullets on any note's page ---------- */
/** @param {string} id */
export function wireNoteBullets(id) {
  const prose = main.querySelector('.prose');
  if (!(prose instanceof HTMLElement)) return;
  prose.dataset.noteId = id;
  /** @param {string} action @param {string} label */
  const tool = (action, label) => bulletTool(`data-nb="${action}"`, label);
  prose.querySelectorAll('li[data-src]').forEach((li) => {
    if (!(li instanceof HTMLElement)) return;
    li.setAttribute('data-bullet', '');
    const menu = bulletMenu((li.dataset.srcLong ? '' : tool('edit', 'Edit')) + tool('below', 'Add below') + tool('under', 'Add sub-bullet') + tool('remove', 'Delete'));
    // The button sits after the bullet's own words, above anything nested under it.
    const nested = li.querySelector(':scope > ul, :scope > ol');
    if (nested) nested.insertAdjacentHTML('beforebegin', menu);
    else li.insertAdjacentHTML('beforeend', menu);
  });
  // One visible way in per list. Nested lists use the tools on their bullets.
  prose.querySelectorAll(':scope > ul, :scope > ol').forEach((list) => {
    if (list.lastElementChild?.matches('li[data-src]')) {
      list.insertAdjacentHTML('afterend', '<button type="button" class="bullet-add" data-nb="bottom">+ Add a bullet</button>');
    }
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
  const tools = li.querySelector(':scope > .bullet-tools');
  if (!tools) return;
  if (action === 'edit') {
    if (!tools.querySelector('[data-nb="edit"]') || li.classList.contains('is-editing')) return;
    const own = document.createElement('span');
    own.hidden = true;
    for (const node of [...li.childNodes]) {
      if (!(node instanceof Element && node.matches('ul, ol, .bullet-tools, .bullet-editor'))) own.append(node);
    }
    const host = document.createElement('div');
    host.className = 'bullet-editor';
    li.prepend(own, host);
    li.classList.add('is-editing');
    bulletEditor(host, draft, () => {
      host.remove();
      own.replaceWith(...own.childNodes);
      li.classList.remove('is-editing');
    }, focus);
    return;
  }

  const host = document.createElement('div');
  host.className = 'bullet-editor';
  const bottom = li.parentElement?.nextElementSibling;
  if (action === 'under') li.append(host);
  else if (action === 'bottom' && bottom instanceof HTMLButtonElement && bottom.matches('[data-nb="bottom"]')) {
    bottom.before(host);
    bottom.hidden = true;
  } else li.after(host); // The old last item may now have siblings.
  bulletEditor(host, draft, () => {
    host.remove();
    if (action === 'bottom' && bottom instanceof HTMLButtonElement) bottom.hidden = false;
  }, focus);
}

document.addEventListener('click', e => {
  const button = clicked(e, '[data-nb]');
  if (!button || button.hidden) return;
  const action = button.dataset.nb;
  const li = action === 'bottom' ? button.previousElementSibling?.querySelector(':scope > li:last-of-type') : button.closest('li');
  const id = button.closest('.prose')?.getAttribute('data-note-id');
  if (!(li instanceof HTMLElement) || !id) return;
  const line = Number(li.dataset.src);
  const { raw, text, scope, block } = li.dataset;
  if (!scope || !raw || !Number.isSafeInteger(line)) return;
  if (action === 'remove') {
    const question = block ? 'Delete it and what’s under it?' : 'Delete it from the note?';
    if (askedTwice(button, question)) saveFromButton(button, '/api/note-bullet', { id, action, line, raw, scope, block });
    return;
  }
  if (action !== 'edit' && action !== 'under' && action !== 'below' && action !== 'bottom') return;
  if (action === 'edit' && li.classList.contains('is-editing')) return;
  placeNote(li, bullets.create(id, { id, action, line, raw, scope }, action === 'edit' ? text ?? '' : ''), true);
});

/* ---------- a pair's name and description ---------- */

/** @param {HTMLFormElement} form @param {import('./drafts.js').Draft<PairTarget, Fields>} [restored] */
function editPair(form, restored) {
  const { id, expected } = form.dataset;
  const key = form.closest('[data-pair-edit]')?.getAttribute('data-key');
  if (!key || !id || !expected || !form.hidden) return;
  const opener = $('[data-pair-edit-open]', form.parentElement ?? main);
  const message = $('[data-pair-edit-message]', form);
  const read = () => {
    const data = new FormData(form);
    return { name: String(data.get('name')), early: String(data.get('early')), gist: String(data.get('gist')) };
  };
  const draft = restored ?? wording.create(id, { id, key, expected }, read());
  form.dataset.draft = String(draft.serial);
  form.hidden = false;
  opener.hidden = true;
  for (const [field, value] of Object.entries(draft.value)) {
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) input.value = value;
  }
  const paint = () => {
    message.hidden = !draft.issue;
    message.textContent = draft.issue;
    form.inert = draft.pending;
  };
  const close = () => {
    form.reset();
    delete form.dataset.draft;
    form.hidden = true;
    opener.hidden = false;
    form.inert = false;
    form.oninput = form.onsubmit = form.onkeydown = null;
    if (form.contains(document.activeElement) || document.activeElement === document.body) opener.focus();
  };
  form.oninput = () => { if (form.isConnected) { draft.update(read()); paint(); } };
  const cancel = () => { if (form.isConnected && draft.discard()) close(); };
  $('[data-pair-edit-cancel]', form).onclick = cancel;
  form.onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
      e.preventDefault();
      cancel();
    }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (!form.isConnected || draft.pending || !draft.open) return;
    form.inert = true;
    const submit = $('[type="submit"]', form);
    submit.textContent = 'Saving…';
    await save('/api/pair-fields', { ...draft.target, ...draft.value }, { draft });
    submit.textContent = 'Save';
    if (draft.open) paint();
    else if (form.isConnected) close();
  };
  paint();
  if (!restored) $('input', form).focus();
}

document.addEventListener('click', e => {
  const form = clicked(e, '[data-pair-edit-open]')?.closest('[data-pair-edit]')?.querySelector('form');
  if (form) editPair(form);
});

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
      await saveFromButton(button, '/api/colors', { id, color, on });
    } else if (previous) {
      /** @type {unknown} */
      const expected = JSON.parse(previous);
      if (!Array.isArray(expected) || !expected.every(c => typeof c === 'string')) return;
      const colors = [...expected];
      const i = Number(swapColors);
      const left = colors[i - 1], right = colors[i];
      if (!Number.isInteger(i) || left === undefined || right === undefined) return;
      [colors[i - 1], colors[i]] = [right, left];
      await saveFromButton(button, '/api/color-order', { id, expected, colors });
    }
  } finally {
    buttons.forEach(b => b.removeAttribute('aria-busy'));
  }
});

document.addEventListener('toggle', e => {
  const el = e.target;
  if (el instanceof HTMLDetailsElement && el.dataset.fold) rememberFold(el.dataset.fold, el.open);
}, true);

document.addEventListener('click', async e => {
  const button = clicked(e, '[data-pitch-accept], [data-pitch-reject]');
  const box = button?.closest('[data-pitch]');
  if (!button || !(box instanceof HTMLElement)) return;
  const accept = 'pitchAccept' in button.dataset;
  if (!accept && !askedTwice(button, 'Delete it from the note?')) return;
  const { id, section, raw, clause } = box.dataset;
  if (!id || !section || !raw || !clause) return;
  box.inert = true;
  await saveFromButton(button, '/api/pitch', { id, section, raw, clause, accept });
  box.inert = false;
});

document.addEventListener('click', async e => {
  const button = clicked(e, '[data-undo-change]');
  if (!button?.dataset.undoChange) return;
  button.disabled = true;
  await undoChange(button.dataset.undoChange, button.dataset.redo === 'true');
  if (button.isConnected) button.disabled = false;
});

/* ---------- picking colors for an undecided combo ---------- */

/** @param {HTMLElement} box @param {import('./drafts.js').Draft<Wall, string[]>} draft */
function showDecision(box, draft) {
  const magic = world.magic;
  if (!magic) return;
  const colors = draft.value;
  box.dataset.draft = String(draft.serial);
  for (const toggle of box.querySelectorAll('button[data-decide-color]')) {
    if (!(toggle instanceof HTMLButtonElement)) continue;
    const picked = colors.includes(toggle.dataset.decideColor ?? '');
    toggle.setAttribute('aria-pressed', String(picked));
    toggle.disabled = toggle.classList.contains('is-own') || (colors.length >= magic.mostColors && !picked);
  }
  const button = /** @type {HTMLButtonElement} */ ($('[data-decide-save]', box));
  const key = magic.names.filter(name => colors.includes(name)).join('+').toLowerCase();
  const combo = [...magic.pairs, ...magic.triples].find(item => item.key === key);
  button.textContent = colors.length < 2 ? 'Pick a color' : 'Set as ' + (combo?.name ?? colors.join(' + '));
  button.disabled = colors.length < 2;
  const message = $('[role=alert]', box) ?? box.appendChild(document.createElement('span'));
  message.setAttribute('role', 'alert');
  message.hidden = !draft.issue;
  message.textContent = draft.issue;
}

document.addEventListener('click', async e => {
  const button = clicked(e, '[data-decide-color], [data-decide-save]');
  const box = button?.closest('[data-decide]');
  if (!button || !(box instanceof HTMLElement)) return;
  const { id, section, raw } = box.dataset;
  if (!id || !section || !raw) return;
  const draft = [...decisions.entries].find(d => String(d.serial) === box.dataset.draft)
    ?? decisions.create(id, { id, section, raw }, [section]);
  const color = button.dataset.decideColor;
  if (color) {
    draft.update(draft.value.includes(color) ? draft.value.filter(c => c !== color) : [...draft.value, color]);
    showDecision(box, draft);
    if (draft.value.length === 1) {
      draft.discard();
      delete box.dataset.draft;
    }
    return;
  }
  box.inert = true;
  await save('/api/combo', { ...draft.target, colors: draft.value }, { draft });
  if (draft.open) {
    box.inert = false;
    showDecision(box, draft);
  }
});

/** Called on fresh markup. A missing or ambiguous match goes to copy recovery. */
export function restoreInline() {
  for (const draft of bullets.entries) {
    const target = draft.target;
    if ('list' in target) {
      const button = listButton(target);
      if (button instanceof HTMLButtonElement && !button.hidden) placeList(button, draft, false);
    } else {
      const row = noteRow(target.id, target.scope);
      if (row) placeNote(row, draft, false);
    }
  }
  for (const draft of wording.entries) {
    const forms = [...main.querySelectorAll('form[data-pair-edit-form]')].filter(form =>
      form instanceof HTMLFormElement && form.dataset.id === draft.note && form.closest('[data-pair-edit]')?.getAttribute('data-key') === draft.target.key);
    if (forms.length === 1 && forms[0] instanceof HTMLFormElement) editPair(forms[0], draft);
  }
  for (const draft of decisions.entries) {
    const boxes = [...main.querySelectorAll('[data-decide]')].filter(box =>
      box instanceof HTMLElement && box.dataset.id === draft.note && box.dataset.section === draft.target.section && box.dataset.raw === draft.target.raw);
    if (boxes.length === 1 && boxes[0] instanceof HTMLElement && draft.value.every(c => world.magic?.names.includes(c))) showDecision(boxes[0], draft);
  }
}
