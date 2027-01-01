// Edit mode on a character's page: one flag that both the plain-HTML parts of the page and its
// Preact panels read. It belongs to the note, for as long as this tab is open: following a link and
// coming back finds it as it was left. Done editing or a reload turns it off.
import { useEffect, useRef, useState } from 'preact/hooks';
import { index } from './data.js';

/** The notes being edited. @type {Set<string>} */
const editing = new Set();
/** @type {Set<() => void>} */
const listeners = new Set();

/** Whether a note's page is in edit mode right now. Never on a computer that can't edit. @param {string} note */
export const isEditing = (note) => editing.has(note) && !!index?.canEdit;

/** Turn edit mode on or off for a note's page. Nothing reloads: the page and panels redraw themselves. @param {string} note @param {boolean} on */
export function setEditing(note, on) {
  if (on) editing.add(note);
  else editing.delete(note);
  for (const fn of [...listeners]) fn();
}

/** Hear when edit mode changes. Returns the way to stop. @param {() => void} fn */
export function onEditingChange(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** For a Preact panel: whether its note's page is in edit mode, redrawing when that changes. @param {string} note */
export function useEditing(note) {
  const [, redraw] = useState(0);
  useEffect(() => onEditingChange(() => redraw((n) => n + 1)), []);
  return isEditing(note);
}

/** @typedef {'milestone' | 'ability'} Addable */
/** @type {Set<(note: string, what: Addable) => void>} */
const adders = new Set();

/** Open a panel's form from somewhere else on the page, like the buttons beside the name. @param {string} note @param {Addable} what */
export function askToAdd(note, what) {
  for (const fn of [...adders]) fn(note, what);
}

/** For a panel: what to do when its form is asked for. @param {string} note @param {Addable} what @param {() => void} add */
export function useAskedToAdd(note, what, add) {
  const latest = useRef(add);
  latest.current = add;
  useEffect(() => {
    const asked = (/** @type {string} */ n, /** @type {Addable} */ w) => { if (n === note && w === what) latest.current(); };
    adders.add(asked);
    return () => { adders.delete(asked); };
  }, [note, what]);
}
