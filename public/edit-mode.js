// Edit mode on a character's page: one flag that both the plain-HTML parts of the page and its
// Preact panels read. It belongs to one visit of one note, so it starts off every time a page is
// opened, but stays on when the page redraws after a save or an outside change.
import { useEffect, useState } from 'preact/hooks';
import { currentVisit, index } from './data.js';

let state = { on: false, note: '', visit: -1 };
/** @type {Set<() => void>} */
const listeners = new Set();

/** Whether a note's page is in edit mode right now. Never on a computer that can't edit. @param {string} note */
export const isEditing = (note) => state.on && state.note === note && state.visit === currentVisit() && !!index?.canEdit;

/** Turn edit mode on or off for a note's page. Nothing reloads: the page and panels redraw themselves. @param {string} note @param {boolean} on */
export function setEditing(note, on) {
  state = { on, note, visit: currentVisit() };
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
