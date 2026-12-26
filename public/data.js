// What the browser knows about the vault, and the one way a page saves a change: send it,
// reload what it affected, redraw, and offer to undo it.
import { api, clearToast, putJson, record, strings, toast } from './shared.js';
import { notSaved } from './drafts.js';

/** @typedef {import('../lib/types.js').IndexView} IndexView */
/** @typedef {import('../lib/types.js').World} World */

/** @type {IndexView} Set before any page draws. */
export let index;
/** The notes as data: colors, combos and the cast, joined across notes by the server. */
/** @type {World} */
export let world;
/** @type {Map<string, import('../lib/types.js').NoteSummary>} */
export let notesById = new Map();
/** @typedef {import('../lib/types.js').Snapshot} Snapshot */
/** @typedef {import('../lib/types.js').NotePage} NotePage */
/** @typedef {import('../lib/types.js').Missing} Missing */
/** @typedef {{ok:true, body:NotePage} | {ok:false, body:{missing:Missing}}} NoteResult */
/** @type {Map<string, Promise<NoteResult>>} */
const noteCache = new Map();

/** @type {() => void} */
let afterLoad = () => {};
/** @type {() => Promise<void>} */
let redrawPage = async () => {};
/** @type {() => void} */
let whenSavesFinish = () => {};
/** @type {(()=>void) | undefined} */
let readFailed;
/** Hooks for what lives elsewhere: drawing the sidebar and the page, and live updates that waited. */
/** @param {{ afterLoad: () => void, redrawPage: () => Promise<void>, whenSavesFinish: () => void, readFailed?:()=>void }} hooks */
export function connect(hooks) {
  ({ afterLoad, redrawPage, whenSavesFinish, readFailed } = hooks);
}

/** @param {unknown} value @returns {value is Snapshot & Record<string, unknown>} */
export function validStamp(value) {
  return !!value && typeof value === 'object' && 'boot' in value && typeof value.boot === 'string' && !!value.boot
    && 'version' in value && typeof value.version === 'number' && Number.isSafeInteger(value.version) && value.version >= 0;
}
/** @param {Snapshot} stamp */
export const alreadyHave = stamp => index?.boot === stamp.boot && index.version >= stamp.version;

/** @type {Promise<void> | null} */
let running = null;
/** @type {Snapshot | undefined} */
let wanted;
let repeat = false;
let generation = 0;
export function forgetNotes() {
  generation++;
  noteCache.clear();
}

/** @param {unknown} node @returns {boolean} */
function validTree(node) {
  return record(node) && strings(node.notes) && Array.isArray(node.folders)
    && node.folders.every(folder => typeof folder?.path === 'string' && typeof folder.name === 'string' && validTree(folder));
}

/** @param {unknown} shown */
const validShown = shown => record(shown) && Object.values(shown).every(items => Array.isArray(items) && items.every(item =>
  record(item) && typeof item.text === 'string' && (item.link === null || (record(item.link)
    && typeof item.link.href === 'string' && typeof item.link.id === 'string' && typeof item.link.wanted === 'boolean'))));

/** @param {unknown} n @returns {n is import('../lib/types.js').NoteSummary} */
export function validSummary(n) {
  return record(n) && typeof n.id === 'string' && typeof n.title === 'string'
    && typeof n.name === 'string' && typeof n.folder === 'string' && typeof n.excerpt === 'string'
    && (n.type === null || typeof n.type === 'string') && typeof n.isBase === 'boolean'
    && record(n.props) && (n.shown === undefined || validShown(n.shown)) && strings(n.tags)
    && Number.isFinite(n.mtime) && Number.isSafeInteger(n.words)
    && Number.isSafeInteger(n.openTasks) && Number.isSafeInteger(n.linkedFromCount) && Number.isSafeInteger(n.mentionedInCount);
}

/** @param {unknown} row */
const who = row => record(row) && typeof row.id === 'string' && typeof row.title === 'string';
/** @param {unknown} row */
const entry = row => record(row) && typeof row.raw === 'string' && typeof row.section === 'string'
  && typeof row.line === 'number' && Number.isSafeInteger(row.line) && row.line >= 0
  && (row.block === undefined || typeof row.block === 'string') && typeof row.approx === 'boolean';
/** @param {unknown} value */
const day = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
/** @param {unknown} rows */
const sources = rows => Array.isArray(rows) && rows.every(s => who(s) && Array.isArray(s.items)
  && s.items.every((/** @type {unknown} */ item) => record(item) && typeof item.snippet === 'string'));

/** Check the fields consumed during publication and the initial draw before
 * accepting the version. A retry can then recover without a new disk change.
 * @param {unknown} value @returns {value is IndexView} */
function validIndex(value) {
  if (!validStamp(value)) return false;
  const calendar = value.calendar;
  return typeof value.vaultName === 'string' && typeof value.canEdit === 'boolean' && typeof value.demo === 'boolean'
    && Number.isSafeInteger(value.openTaskCount) && validTree(value.tree) && record(value.colorWords)
    && record(calendar) && (calendar.dayZero === null || typeof calendar.dayZero === 'string')
    && Array.isArray(calendar.periods) && calendar.periods.every(p => Number.isSafeInteger(p?.day) && typeof p.name === 'string')
    && Array.isArray(value.wanted) && value.wanted.every(w => typeof w?.name === 'string' && Array.isArray(w.sources) && w.sources.every(who))
    && Array.isArray(value.tags) && value.tags.every(t => typeof t?.tag === 'string' && Number.isSafeInteger(t.count))
    && Array.isArray(value.readErrors) && value.readErrors.every(e => typeof e?.path === 'string' && typeof e.message === 'string')
    && Array.isArray(value.notes) && value.notes.every(validSummary);
}

/** @param {unknown} value @returns {value is Omit<World, 'canEdit'>} */
function validWorld(value) {
  if (!validStamp(value) || !record(value.cast) || !Array.isArray(value.cast.people)
      || !value.cast.people.every(p => who(p) && record(p.props) && Array.isArray(p.themes))
      || !Array.isArray(value.cast.relationships) || !value.cast.relationships.every(r => who(r?.a) && who(r?.b) && Array.isArray(r.entries))
      || !Array.isArray(value.cast.gaps) || !value.cast.gaps.every(g => who(g?.a) && who(g?.b))) return false;
  const m = value.magic;
  return m === null || (record(m) && strings(m.names) && strings(m.issues)
    && strings(m.tiers) && record(m.hexes) && record(m.ladder) && strings(m.ladder.steps)
    && Array.isArray(m.people) && m.people.every(p => who(p) && strings(p.problems) && strings(p.colors)
      && Array.isArray(p.milestones) && p.milestones.every((/** @type {unknown} */ row) => record(row) && entry(row) && day(row.day) && typeof row.kind === 'string')
      && Array.isArray(p.abilities) && p.abilities.every((/** @type {unknown} */ row) => record(row) && entry(row) && (row.day === null || day(row.day)) && typeof row.link === 'string')
      && strings(p.now?.drunk) && Array.isArray(p.now.pairs) && Array.isArray(p.now.colors))
    && Array.isArray(m.colors) && m.colors.every(c => typeof c?.name === 'string' && typeof c.key === 'string')
    && Array.isArray(m.pairs) && m.pairs.every(p => typeof p?.key === 'string' && strings(p.colors)
      && typeof p.expected === 'string' && typeof p.source?.id === 'string' && typeof p.status === 'string' && record(p.raw))
    && Array.isArray(m.triples) && m.triples.every(t => typeof t?.key === 'string' && strings(t.colors))
    && Array.isArray(m.abilities) && m.abilities.every(a => who(a) && strings(a.colors))
    && Array.isArray(m.statuses) && m.statuses.every(s => typeof s?.key === 'string' && typeof s.label === 'string'));
}

async function readPair() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [summary, joined] = await Promise.all([api('/api/index'), api('/api/world', { headers: { 'X-Wiki-View': 'summary' } })]);
    const next = summary.body;
    const model = joined.body;
    if (!summary.ok || !joined.ok || !validIndex(next) || !validWorld(model)) {
      throw Error('Incomplete wiki data');
    }
    if (next.boot !== model.boot || next.version !== model.version ||
        (index?.boot === next.boot && next.version < index.version)) continue;
    if (alreadyHave(next)) return;
    const notes = new Map(next.notes.map(n => [n.id, n]));
    const previous = { index, world, notesById };
    forgetNotes();
    index = next;
    world = { ...model, canEdit: next.canEdit };
    notesById = notes;
    try {
      afterLoad();
    } catch (error) {
      // A retry at this exact version must still run the publication hook.
      ({ index, world, notesById } = previous);
      forgetNotes();
      throw error;
    }
    return;
  }
  throw Error('Wiki changed while reading');
}

// All callers join one drain. A write confirmed after the GETs started needs
// a later read. A numbered event only needs one if those GETs missed it.
async function drain() {
  try {
    let misses = 0;
    do {
      repeat = false;
      const goal = wanted;
      try {
        await readPair();
      } catch (error) {
        if (repeat || wanted !== goal) {
          repeat = true;
          continue;
        }
        throw error;
      }
      if (wanted && !alreadyHave(wanted)) {
        // A reply from a different boot may be a restart *after* the event.
        if (goal !== wanted) misses = 0;
        else if (index.boot !== wanted.boot) {
          wanted = undefined;
          continue;
        } else if (++misses >= 3) throw Error('Snapshot not available');
        repeat = true;
      }
    } while (repeat);
  } catch (error) {
    readFailed?.();
    throw error;
  } finally {
    running = null;
    wanted = undefined;
  }
}

/** @param {Snapshot} [change] @param {boolean} [afterWrite] */
export function refreshData(change, afterWrite = false) {
  if (change && !alreadyHave(change) && (!wanted || wanted.boot !== change.boot || wanted.version < change.version)) wanted = change;
  if (running) {
    repeat ||= afterWrite;
    return running;
  }
  if (change && !wanted) return Promise.resolve();
  forgetNotes();
  running = drain();
  return running;
}

/** Only synchronous projections use this contract. A late reply can be
 * behind the model or ahead of SSE. Reconcile before handing it to a view.
 * @param {string} url @param {AbortSignal} [signal] */
export async function modelRead(url, signal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = generation;
    const result = await api(url, { signal });
    signal?.throwIfAborted();
    const { stamp } = result;
    if (!validStamp(stamp)) throw Error('Missing model version');
    if (index.boot === stamp.boot && index.version === stamp.version && before === generation) return result;
    if (!alreadyHave(stamp) && before === generation) await refreshData(stamp);
  }
  throw Error('Page changed while reading');
}

/** Shared by route loaders and the next-card read. A malformed task must
 * never become an editable comparison or masquerade as an empty list.
 * @param {AbortSignal} signal @returns {Promise<import('../lib/types.js').TaskItem[]>} */
export async function readTasks(signal) {
  const { ok, body } = await modelRead('/api/tasks', signal);
  const rows = body.tasks;
  if (!ok || !Array.isArray(rows) || !rows.every(t => t && typeof t.id === 'string'
      && typeof t.title === 'string' && typeof t.html === 'string' && typeof t.scope === 'string'
      && (t.raw === null || typeof t.raw === 'string') && typeof t.checked === 'boolean'
      && typeof t.dropped === 'boolean' && typeof t.notesReadOnly === 'boolean'
      && strings(t.notes)
      && strings(t.notesHtml))) throw Error('Incomplete tasks');
  return rows;
}

/** @param {Record<string, unknown>} body @returns {body is NotePage} */
function validNote(body) {
  return typeof body.html === 'string' && (body.prose === null || typeof body.prose === 'string')
    && Array.isArray(body.headings) && body.headings.every(h => typeof h?.slug === 'string' && typeof h.text === 'string')
    && Array.isArray(body.propsView) && body.propsView.every(p => typeof p?.key === 'string' && Array.isArray(p.items)
      && p.items.every((/** @type {unknown} */ item) => record(item) && typeof item.text === 'string' && typeof item.browse === 'boolean'))
    && strings(body.warnings) && Array.isArray(body.tasks) && Array.isArray(body.outgoing) && body.outgoing.every(who)
    && sources(body.linkedFrom) && sources(body.mentionedIn) && Array.isArray(body.relationships)
    && Array.isArray(body.themes) && typeof body.obsidianUrl === 'string' && typeof body.isCharacter === 'boolean'
    && validSummary(body);
}

/** @param {unknown} value @returns {value is Missing} */
function validMissing(value) {
  return record(value) && typeof value.name === 'string' && typeof value.obsidianUrl === 'string'
    && sources(value.sources);
}

/** @param {string} id @returns {Promise<NoteResult>} */
async function readNote(id) {
  const { ok, body, status } = await modelRead('/api/note?id=' + encodeURIComponent(id));
  if (status === 404 && validMissing(body.missing)) return { ok: false, body: { missing: body.missing } };
  // Short links (e.g. Bell Quay) can resolve to a full path on the server.
  // A request for an exact indexed path must still return that same note.
  if (ok && validNote(body) && (body.id === id || (!notesById.has(id) && notesById.has(body.id)))) {
    return { ok: true, body };
  }
  throw Error('Incomplete note');
}

/** Shared with hover previews, so a departing page doesn't abort another reader.
 * @param {string} id */
export function loadNote(id) {
  const cached = noteCache.get(id);
  if (cached) return cached;
  const request = readNote(id);
  noteCache.set(id, request);
  const remove = () => { if (noteCache.get(id) === request) noteCache.delete(id); };
  request.then(result => { if (!result.ok) remove(); }, remove);
  return request;
}

/** @typedef {import('./shared.js').SaveReply} SaveReply */
/** @typedef {import('../lib/types.js').SaveRequests} SaveRequests */
/** @typedef {{ draft?: import('./drafts.js').DraftState, refreshOnFail?: boolean,
 * quiet?: boolean, redraw?: boolean, onSaved?: (reply: SaveReply) => void }} SaveOptions */

// A redraw belongs to the same visit. Leaving and coming back does not.
let visit = 0;
export const currentVisit = () => visit;
export function leavePage() { visit++; }

let saving = false;
let submitting = false;
// Keep live updates queued through redraw. Navigation only needs to wait for
// the PUT and draft settlement, not for the subsequent reads.
export const isSaving = () => saving;
export const isSubmitting = () => submitting;

/** @param {SaveReply} result @param {unknown} error */
function stale(result, error) {
  console.error(error);
  if (!result.ok || result.kind === 'saved-stale') return;
  result.kind = 'saved-stale';
  result.warning = [result.warning ?? 'Saved.', 'The page couldn’t refresh. Copy any unsaved work and reload before making another change.'].join(' ');
}

/** A form retires before the first read. No follow-up failure can make a
 * confirmed write retryable. A page with its own UI may skip the redraw.
 * @template {keyof SaveRequests} K
 * @param {K} url @param {SaveRequests[K]} body @param {SaveOptions} [options]
 * @returns {Promise<SaveReply>}
 */
export async function save(url, body, { draft, refreshOnFail = false, quiet = false, redraw = true, onSaved } = {}) {
  if (saving || draft?.pending) {
    /** @type {SaveReply} */
    const busy = { ok: false, kind: 'busy', code: 0, reached: false, error: 'Another save is still in progress, so this one hasn’t been sent. Try again in a moment.' };
    if (draft?.open && !draft.pending && !draft.failure) draft.failure = busy;
    return busy;
  }
  if (draft && !draft.open) return { ok: false, kind: 'unexpected', code: 0, reached: false, error: 'That editor has closed. Check the latest note.' };
  if (draft?.uncertain && !confirm('An earlier version may already be saved. Have you checked the note and decided to send this change again?')) {
    return { ok: false, kind: 'unconfirmed', code: 0, reached: false, error: draft.issue };
  }
  const owner = visit;
  const finish = draft?.begin();
  saving = submitting = true;
  // Whatever the last save said is old news now, and must not sit over this one’s answer.
  clearToast();
  let slow = false;
  const timer = setTimeout(() => { slow = true; toast('Saving…', { stay: true }); }, 600);
  const res = await putJson(url, body);
  clearTimeout(timer);
  if (slow) clearToast();
  try {
    finish?.(res);
    submitting = false;
    if (res.ok) {
      try {
        onSaved?.(res);
      } catch (err) {
        stale(res, err);
      }
    }
    if (res.ok || (refreshOnFail && res.reached)) {
      try {
        await refreshData(undefined, true);
        if (redraw && owner === visit) await redrawPage();
      } catch (err) {
        stale(res, err);
      }
    }
  } finally {
    saving = submitting = false;
    try {
      whenSavesFinish();
    } catch (err) {
      stale(res, err);
    }
  }
  try {
    if (res.warning) toast(/^(Saved|Undone|Redone)/.test(res.warning) ? res.warning : `Saved. ${res.warning}`, { important: true });
    else if (res.ok && res.change && !quiet) offerUndo(res.change, savedTo(body));
  } catch (err) {
    stale(res, err);
  }
  return res;
}

/**
 * Undo a change, or redo one that was undone. Each keeps what it replaced, so each offers the other.
 * @param {string} change
 * @param {boolean} [redo]
 */
export async function undoChange(change, redo = false) {
  const res = await save('/api/undo', { change }, { quiet: true, refreshOnFail: true });
  const back = res.change;
  if (!res.warning) {
    if (!res.ok) toast(notSaved(res).replace(/^Not saved/, redo ? 'Not redone' : 'Not undone'), { alert: true });
    else toast(redo ? 'Redone.' : 'Undone.',
      { action: back ? { label: redo ? 'Undo' : 'Redo', run: () => undoChange(back, !redo) } : null });
  }
  return res;
}

/** The file a save named, when its request says. A list on a color or pair page names its own.
 * @param {object} body */
function savedTo(body) {
  const from = 'list' in body && record(body.list) ? body.list : body;
  const id = 'id' in from && typeof from.id === 'string' ? from.id : '';
  return id ? ` to ${id.split('/').pop()}.md` : '';
}

/** @param {string} change @param {string} where */
const offerUndo = (change, where) => toast(`Saved${where}. Undo puts the whole file back.`,
  { action: { label: 'Undo', run: () => undoChange(change) } });

/** Say why a save didn’t happen, for a control that has no form of its own to say it in. @param {SaveReply} res */
export const showFailure = (res) => toast(res.ok ? '' : notSaved(res), { alert: true });
