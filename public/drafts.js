// One collection per editor type. The router sees lifecycle metadata, never a
// union of every form's fields. Everything here dies with this document.
/** @typedef {import('./shared.js').SaveReply} SaveReply */
/** @typedef {{
 *   readonly serial: number, readonly kind: string, readonly note: string,
 *   readonly retained: boolean, readonly dirty: boolean, readonly guarded: boolean,
 *   readonly pending: boolean, readonly open: boolean, readonly issue: string,
 *   readonly uncertain: boolean, copy: () => string, discard: () => boolean,
 *   failure: SaveReply | null, begin: () => (reply: SaveReply) => void
 * }} DraftState */

/** A failure as it's said to the user. When the wiki knows nothing was written, it says so first.
 * @param {{ kind?: string, error?: string }} failure */
export function notSaved({ kind, error = 'That couldn’t be saved.' }) {
  return kind === 'unconfirmed' || kind === 'changed-input' || error.startsWith('Not saved') ? error : `Not saved. ${error}`;
}

/** @type {Set<DraftState>} */
const active = new Set();
/** @type {Set<()=>void>} */
const closed = new Set();
/** Hear when any draft closes. Returns the way to stop. @param {()=>void} fn */
export function onDraftClose(fn) {
  closed.add(fn);
  return () => { closed.delete(fn); };
}
let serial = 0;
export const openDrafts = () => [...active];
export const pageDrafts = () => openDrafts().filter(d => !d.retained);
export const needsGuard = () => openDrafts().some(d => d.guarded);

/**
 * Targets and fields are plain data. Keep the original separate even if the
 * caller updates its model in place. Values are replaced, never patched in place.
 * @template T,V
 */
export class Draft {
  /** @param {string} kind @param {string} note @param {T} target @param {V} initial
   * @param {boolean} retained @param {(value: V) => string} describe @param {() => void} remove */
  constructor(kind, note, target, initial, retained, describe, remove) {
    this.serial = ++serial;
    this.kind = kind;
    this.note = note;
    this.retained = retained;
    /** @readonly */
    this.target = structuredClone(target);
    /** @readonly */
    this.initial = structuredClone(initial);
    this.value = structuredClone(initial);
    this.copy = () => describe(this.value);
    this.remove = remove;
    this.version = 0;
    this.pending = false;
    this.uncertain = false;
    /** @type {SaveReply | null} */
    this.failure = null;
    active.add(this);
  }

  /** @returns {boolean} */
  get open() { return active.has(this); }
  // Editors use strings, ordered arrays or flat records with a fixed field order.
  get dirty() {
    return typeof this.value === 'string' ? this.value !== this.initial
      : JSON.stringify(this.value) !== JSON.stringify(this.initial);
  }
  // Submitting an untouched suggestion expresses intent too.
  get guarded() { return this.pending || this.dirty || !!this.failure || this.uncertain; }
  get issue() { return this.failure ? notSaved(this.failure) : ''; }

  /** @param {V} value */
  update(value) {
    if (!this.open) return;
    this.value = value;
    this.version++;
    if (!this.uncertain) this.failure = null;
  }

  discard() {
    if (this.pending || !active.delete(this)) return false;
    this.remove();
    for (const fn of [...closed]) fn();
    return true;
  }

  // This completion belongs to one submission of one instance. A remount
  // can re-use the instance. Closing and reopening creates a different one.
  begin() {
    if (!this.open || this.pending) throw Error('Editor is closed or busy');
    const version = this.version;
    this.pending = true;
    let settled = false;
    return (/** @type {SaveReply} */ reply) => {
      if (settled) return;
      settled = true;
      this.pending = false;
      if (reply.ok && version === this.version) {
        this.discard();
      } else if (reply.ok) {
        // No safe automatic rebase for a structured addition or a moved row.
        this.uncertain = true;
        this.failure = { ok: false, kind: 'changed-input', code: reply.code, reached: true,
          error: 'The earlier version was saved. Copy your newer input and check the note before saving again.' };
      } else {
        this.uncertain ||= reply.kind === 'unconfirmed';
        this.failure = reply;
      }
    };
  }
}

/** @template T,V */
export class DraftBook {
  /** @param {string} kind @param {(value: V) => string} describe @param {boolean} [retained] */
  constructor(kind, describe, retained = false) {
    this.kind = kind;
    this.describe = describe;
    this.retained = retained;
    /** @type {Set<Draft<T,V>>} */
    this.entries = new Set();
  }

  /** @param {string} note @param {T} target @param {V} initial */
  create(note, target, initial) {
    const draft = new Draft(this.kind, note, target, initial, this.retained, this.describe, () => this.entries.delete(draft));
    this.entries.add(draft);
    return draft;
  }

  /** @param {string} note @param {(target: T) => boolean} [matches] */
  find(note, matches = () => true) {
    return [...this.entries].find(d => d.note === note && matches(d.target));
  }
}
