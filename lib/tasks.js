// Checkbox lines in a note's text, and the review notes kept under them:
//   - [x] How the harbor lamps work
//     - Review: the keeper fills them at dusk
// "- [-]" means don't care, a marker Obsidian leaves alone.
import { TASK } from './noteshape.js';
import { readReviews } from './targets.js';

const MARKS = { done: 'x', drop: '-', reopen: ' ' };

/**
 * Change the checkbox mark alone unless the page explicitly sent notes. Replace
 * direct reviews in place, keeping their markers, surrounding text and child tasks.
 * @param {string} body
 * @param {string} raw
 * @param {'done' | 'drop' | 'reopen' | 'note'} action
 * @param {string | undefined} notes
 * @param {string} scope
 * @param {string[] | undefined} expectedNotes
 * @param {(text: string) => ReturnType<typeof import('./targets.js').currentTargets>} targets
 * @returns {import('./types.js').TaskRewrite | null}
 */
export function changeTask(body, raw, action, notes, scope, expectedNotes, targets) {
  const m = TASK.exec(raw);
  if (!m) return null;
  const item = [...targets(body).values()].find((t) => t.task && t.raw === raw && t.scope === scope);
  if (!item) return null;
  let lines = body.split('\n');
  const line = action === 'note' ? raw : m[1] + MARKS[action] + m[3];
  lines[item.at] = line;
  const next = notes?.split(/\r?\n/).map((n) => n.trim()).filter(Boolean);
  if (next) {
    const { rows: reviews, notes: previous, readOnly } = readReviews(item);
    // A review over several lines can't be spliced back line for line.
    if (readOnly || JSON.stringify(previous) !== JSON.stringify(expectedNotes)) return null;
    // Extra paragraphs follow the last review or, for new notes, the last child.
    const last = reviews.at(-1);
    const prefix = last?.review !== undefined ? last.raw.slice(0, last.raw.length - last.review.length)
      : raw.replace(/^(\s*(?:>\s*)*)([-*+]|\d+[.)])(\s+).*/, (_, lead, marker, gap) =>
        lead + ' '.repeat(marker.length + gap.length) + '- Review: ');
    if (next.length > reviews.length) {
      const at = last?.end ?? item.end;
      const extra = next.slice(reviews.length).map(n => prefix + n);
      lines = lines.slice(0, at).concat(extra, lines.slice(at));
    }
    for (let i = reviews.length - 1; i >= 0; i--) {
      const review = reviews[i];
      if (review?.review === undefined) return null;
      if (next[i] === review.review) continue;
      if (i >= next.length) {
        if (review.end !== review.at + 1) return null;
        lines.splice(review.at, 1);
      } else {
        lines[review.at] = review.raw.slice(0, review.raw.length - review.review.length) + next[i];
      }
    }
  }
  const result = lines.join('\n');
  const saved = targets(result).get(item.at);
  if (!saved?.task || saved.raw !== line) return null;
  if (next && JSON.stringify(readReviews(saved).notes) !== JSON.stringify(next)) return null;
  return { body: result, raw: line, scope: saved.scope };
}
