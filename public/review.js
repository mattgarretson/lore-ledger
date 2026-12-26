// Going through pairs one at a time: what the pair is beside what the walls say about it,
// then a verdict. The verdict is stored at the end of the pair's own line in the note.
import { h } from 'preact';
import { html } from 'htm/preact';
import { mountRoot, useAction } from './components.js';
import { ReviewNote, UndoBar, focusResult } from './review-controls.js';
import { $, setPage, pileUrl } from './shared.js';
import { save, showFailure, world } from './data.js';
import { canReplace } from './inline-edit.js';
import { DraftBook } from './drafts.js';

/** @typedef {Omit<import('../lib/types.js').Pair,'elsewhere'>} Pair */
/** @typedef {import('../lib/types.js').SaveRequests['/api/pair']} Verdict */
/** @typedef {import('../lib/types.js').PairTarget} PairTarget */

/** @type {string | null} */
let currentKey = null;
let pinned = false; // opened by name, so it stays on screen even if it isn't in the current pile
/** @typedef {Verdict & {message:string}} Undo */
/** @type {Undo|null} */
let undo = null;
/** @type {DraftBook<PairTarget, string>} */
const drafts = new DraftBook('pair review', text => text, true);

export const missingReviews = () => [...drafts.entries].filter(d =>
  !world.magic?.pairs.some(p => p.key === d.target.key && p.source.id === d.note));

/** @param {Verdict} body @param {import('./drafts.js').DraftState} [draft] */
const send = (body, draft) => save('/api/pair', body, { draft, quiet: true, redraw: false });

/** @typedef {import('../lib/types.js').PairStatus} Status */
/** @typedef {(key:string|null, pinned:boolean, undo:Undo|null, stale?:boolean)=>void} Advance */

/** The details are shared with the combo pages. They're made once per card, so a redraw of the
 * card leaves them alone: the delegated editors work on their fields and rows.
 * @param {{host:HTMLElement, pair?:Pair, details:import('preact').ComponentChildren, statuses:Status[], moveOn:Pair|null,
 * previous:Undo|null, empty:string, canEdit:boolean, advance:Advance}} props */
function PairCard({ host, pair, details, statuses, moveOn, previous, empty, canEdit, advance }) {
  const { busy, run } = useAction();
  const reverse = () => run(async current => {
    if (!previous || !canReplace(host, false)) return;
    const { id, key, expected, status, note } = previous;
    const res = await send({ id, key, expected, status, note });
    if (!current()) return;
    if (!res.ok) return showFailure(res);
    advance(key, true, null, res.kind === 'saved-stale');
  });
  const bar = previous && h(UndoBar, { label: 'Undo verdict', message: previous.message, busy, undo: reverse,
    about: 'It restores that pair’s verdict and note, nothing else.' });
  // The evidence can run long; the note and the verdict buttons stay together after it.
  const toVerdict = () => {
    const box = host.querySelector('#review-note');
    if (!(box instanceof HTMLElement)) return;
    box.scrollIntoView({ block: 'center' });
    box.focus({ preventScroll: true });
  };
  if (!pair) return html`${bar}<p class="message" tabindex="-1">${empty}</p>`;

  const { key, expected, source: { id } } = pair;
  const original = pair.statusNote?.raw ?? '';
  const find = () => drafts.find(id, t => t.key === key);
  const ensure = () => find() ?? drafts.create(id, { id, key, expected }, original);
  /** @param {string} value */
  function edit(value) {
    const draft = ensure();
    draft.update(value);
    // A return to the *old* words doesn't authorize adopting a newer line.
    if (!draft.guarded && draft.target.expected === expected) draft.discard();
  }
  /** @param {Status} verdict */
  const decide = verdict => run(async current => {
    if (!canReplace(host, false)) return;
    const value = find()?.value ?? original;
    if (verdict.clearsNote && value && !confirm('Clear the review and its note?')) return;
    const draft = ensure();
    const res = await send({ ...draft.target, status: verdict.key, note: verdict.clearsNote ? '' : value }, draft);
    if (!current() || !res.ok || draft.open) return;
    advance(moveOn?.key ?? null, false, res.change && res.raw ? {
      id, key, status: pair.status, note: original, expected: res.raw, message: `${pair.name} ${verdict.done}.`,
    } : null, res.kind === 'saved-stale');
  });
  return html`${bar}
    <article class="pick-card review-card" aria-busy=${String(busy)}>
      ${canEdit && html`<button type="button" class="button-plain to-verdict" onClick=${toVerdict}>Go to the verdict ↓</button>`}
      <div inert=${busy}>${details}</div>
      ${canEdit ? html`
        ${h(ReviewNote, { id: 'review-note', label: 'Note on this review', rows: 3, busy,
          placeholder: 'Optional. Saved with the pair, in its note.', original, find, edit, discard: () => find()?.discard() })}
        <div class="pick-actions">
          ${statuses.filter(s => !(s.clearsNote && pair.status === s.key)).map(s => html`
            <button type="button" key=${s.key} class=${s.primary ? 'button-solid' : 'button-plain'}
              disabled=${busy} onClick=${() => decide(s)}>${s.action}</button>`)}
          ${moveOn && html`<button type="button" class="button-plain pick-skip" data-next disabled=${busy}
            onClick=${() => run(async () => advance(moveOn.key, false, null))}>Next pair</button>`}
        </div>` : html`<p class="hub-sub">Reviewing only works on the computer running the wiki.</p>`}
    </article>`;
}

/** @param {import('./navigation.js').Scope} scope @param {(pair: Pair) => import('preact').ComponentChildren} reviewCard
 * @returns {import('./navigation.js').View|null} */
export function viewReview(scope, reviewCard) {
  setPage('Review pairs', [{ label: 'Open items', href: '/open' }, { label: 'Review pairs' }]);
  const params = scope.address.params;
  if (!world.magic) return null;
  const { statuses } = world.magic;
  const piles = statuses.filter(s => s.pile).sort((a, b) => Number(!!b.first) - Number(!!a.first));
  const finished = statuses.find(s => s.primary);
  const current = piles.find(s => s.pile === params.get('show')) ?? piles[0];
  if (!finished || !current) return null;
  const here = pileUrl(current);
  const asked = params.get('pair');
  if (asked) {
    currentKey = asked;
    pinned = true;
  }

  return {
    html: '<div class="wide pick review" data-review></div>',
    busy: () => !!document.querySelector('#review-note:is(:focus,[data-draft])'),
    cleanup: ({ leaving }) => {
      if (leaving) {
        currentKey = null;
        pinned = false;
        undo = null;
      }
    },
    wire(root) {
      const host = $('[data-review]', root);
      const render = mountRoot(scope, host);
      let serial = 0;
      let focusFrame = 0;
      scope.dispose(() => cancelAnimationFrame(focusFrame));
      /** @type {Advance} */
      const advance = (key, pin, previous, stale) => {
        if (!scope.isCurrent() || !canReplace(host)) return;
        currentKey = key;
        pinned = pin;
        undo = previous;
        scope.replace(pin && key ? here + (here.includes('?') ? '&' : '?') + 'pair=' + encodeURIComponent(key) : here);
        if (stale) {
          render(html`<p class="message" role="alert">Saved. The pairs couldn’t refresh. <button type="button" data-retry>Try again</button></p>`);
        } else draw();
        scope.redrawn();
        // Focus forces layout. Only the final card in a frame needs it.
        // Yield if the user already moved to a field or to the page chrome.
        cancelAnimationFrame(focusFrame);
        if (document.activeElement === document.body) {
          scrollTo(0, 0);
          focusFrame = requestAnimationFrame(() => {
            if (document.activeElement === document.body) {
              focusResult(host, '.review-name, .message button, .message[tabindex]');
            }
          });
        }
      };

      const draw = () => {
        if (!world.magic) {
          render(html`<p tabindex="-1" class="message">No pairs available.</p>`);
          return;
        }
        const { pairs } = world.magic;
        const pile = pairs.filter(p => p.status === current.key);
        const named = pairs.find(p => p.key === currentKey);
        const pair = named && (pinned || pile.includes(named)) ? named : pile[0];
        currentKey = pair?.key ?? null;
        const at = pair ? pile.indexOf(pair) : -1;
        const next = pile.length ? pile[(at + 1) % pile.length] : null;
        const count = (/** @type {string} */ status) => pairs.filter(p => p.status === status).length;
        render(html`
          <header class="note-head"><h1>Review pairs</h1>
            <div class="meta"><span>${count(finished.key)} of ${pairs.length} ${finished.label.toLowerCase()}</span>
              <a href="/colors">See the grid</a><a href="/open">Open items</a></div>
          </header>
          <nav class="pick-from" aria-label="Which pairs">
            ${piles.map(s => html`<a key=${s.key} href=${pileUrl(s)} aria-current=${s === current ? 'true' : undefined}>${s.label} <small>${count(s.key)}</small></a>`)}
          </nav>
          ${at >= 0 ? html`<p class="hub-sub">${at + 1} of ${pile.length} ${current.label.toLowerCase()}</p>`
            : pair && html`<p class="hub-sub">Opened by name. It isn’t in the ${current.label.toLowerCase()} pile.</p>`}
          ${h(PairCard, { key: ++serial, host, pair, statuses, details: pair && reviewCard(pair),
            canEdit: world.canEdit, empty: current.empty ?? 'No pairs left.', previous: undo, advance,
            moveOn: next && next !== pair ? next : null })}`);
      };
      draw();
    },
  };
}
