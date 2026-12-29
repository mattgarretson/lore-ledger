// Plain names for unfinished forms on a character's page, for the list Done editing shows.

/** @param {string} text */
const short = (text) => (text.length > 40 ? text.slice(0, 40).trimEnd() + '…' : text);

/**
 * One name for one draft. It reads only the plain fields each kind of form keeps.
 * @param {import('./drafts.js').DraftState} draft
 */
function label(draft) {
  const { target, value } = /** @type {{ target: unknown, value: unknown }} */ (/** @type {unknown} */ (draft));
  /** @param {unknown} from @param {string} key */
  const read = (from, key) => {
    const found = from && typeof from === 'object' ? /** @type {Record<string, unknown>} */ (from)[key] : undefined;
    return typeof found === 'string' || typeof found === 'number' ? String(found) : '';
  };
  const day = read(target ?? value, 'day');
  if (draft.kind === 'milestone') return (target ? 'Milestone' : 'New milestone') + (day ? `: Day ${day}` : '');
  if (draft.kind === 'ability') {
    const name = read(value, 'ability').split('/').pop();
    return (target ? 'Ability' : 'New ability') + (name ? `: ${name}` : '') + (day ? `, Day ${day}` : '');
  }
  if (draft.kind === 'ability progress') return (read(target, 'editing') || (target && typeof target === 'object' && 'editing' in target && target.editing) ? 'Progress note' : 'New progress note') + (read(value, 'day') ? `: Day ${read(value, 'day')}` : '');
  if (draft.kind === 'bullet') {
    const words = read(target, 'raw').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '');
    const action = read(target, 'action');
    const lead = action === 'edit' ? 'Bullet' : action === 'under' ? 'New sub-bullet under' : 'New bullet after';
    return words ? `${lead}: “${short(words)}”` : 'Bullet';
  }
  return 'Open form';
}

/** Names for several drafts, numbered where two would read the same. @param {import('./drafts.js').DraftState[]} drafts */
export function draftLabels(drafts) {
  const names = drafts.map(label);
  return names.map((name, i) => (names.filter((other) => other === name).length > 1
    ? `${name} (${names.slice(0, i + 1).filter((other) => other === name).length})` : name));
}
