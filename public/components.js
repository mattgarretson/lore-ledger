// One empty host per root. The router owns the host, Preact owns its children.
import { html } from 'htm/preact';
import { render } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { shortDate } from './calendar.js';
import { $, foldIsOpen } from './shared.js';
import { index } from './data.js';

/** @param {{day:number, approx:boolean, calendar:import('../lib/types.js').Calendar, compact?:boolean}} props */
export function StoryDay({ day, approx, calendar, compact = false }) {
  const date = shortDate(day, calendar);
  return html`<a class=${compact ? 'card-day' : 'adv-day'} href=${'/day/' + day}>
    ${approx ? '~' : ''}Day ${day}${date && (compact ? ' · ' + date : html`<small class="day-date">${date}</small>`)}
  </a>`;
}

/** Register before the first render, including a mount that fails halfway.
 * @param {import('./navigation.js').Scope} scope @param {Element} host */
export function mountRoot(scope, host) {
  scope.dispose(() => render(null, host));
  /** @param {import('preact').ComponentChildren} tree */
  return tree => {
    if (scope.isCurrent()) render(tree, host);
  };
}

/** A single local action may outlast its initiating component. Lock immediately
 * (even before the next render), and retire the UI callback on keyed replacement.
 * This never aborts the write or owns draft settlement. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const origin = useRef(/** @type {Element|null} */ (null));
  useLayoutEffect(() => () => { mounted.current = false; }, []);
  const current = () => mounted.current;
  // Disabled and inert controls can lose focus. On refusal the same control
  // exists again. Successful card replacements own their own focus instead.
  useLayoutEffect(() => {
    const el = origin.current;
    if (!busy && el instanceof HTMLElement && el.isConnected && document.activeElement === document.body) {
      el.focus({ preventScroll: true });
    }
  }, [busy]);

  /** @param {(current:()=>boolean)=>Promise<void>} action */
  async function run(action) {
    if (!current() || running.current) return;
    origin.current = document.activeElement;
    running.current = true;
    setBusy(true);
    try {
      await action(current);
    } finally {
      running.current = false;
      if (current()) setBusy(false);
    }
  }
  return { busy, run, current };
}

/** @param {{name:string, magic:import('../lib/types.js').MagicSummary}} props */
export function ColorChip({ name, magic }) {
  const key = name.toLowerCase();
  return html`<a class="hue-link" href=${'/colors/' + encodeURIComponent(key)} data-color=${key}>
    <span class="hue" style=${'--c:' + (magic.hexes[name] ?? '')}>${name}</span></a>`;
}

const ORDINALS = ['first', 'second', 'third'];

/**
 * Buttons that give a character a color or take it away. `held` is in the order they're drunk,
 * and each held color shows its place. With `initials` it's the cast table's compact form;
 * without, it shows full names and lets you swap neighbours to change that order.
 * The saving is done by the click handler in inline-edit.js, found by the data attributes.
 * @param {{ magic: import('../lib/types.js').MagicSummary, id: string, title: string, held: string[], initials?: Map<string, string> }} props
 */
export function ColorButtons({ magic, id, title, held, initials }) {
  const atLimit = held.length >= magic.mostColors;
  return html`<span class=${`color-set${initials ? ' is-compact' : ''}`} role="group" aria-label=${'Colors for ' + title}>${magic.colors.map((c) => {
    const place = held.indexOf(c.name);
    const on = place >= 0;
    const locked = !on && atLimit;
    const hint = locked ? `${title} already has three colors` : on ? `Remove ${c.name} (drunk ${ORDINALS[place] ?? place + 1})` : `Add ${c.name}, drunk ${ORDINALS[held.length] ?? 'next'}`;
    return html`<button key=${c.name} type="button" class="color-toggle" data-set-color=${c.name} data-for=${id} aria-pressed=${String(on)}
      aria-label=${on ? `${c.name}, drunk ${ORDINALS[place] ?? place + 1}` : c.name} title=${hint} style=${'--c:' + c.hex} disabled=${locked}><i></i>${initials
        ? html`<span class="cast-initial">${initials.get(c.name) ?? c.name}</span><span class="cast-label">${c.name}</span>`
        : c.name}${on && html`<b class="color-place" aria-hidden="true">${place + 1}</b>`}</button>`;
  })}</span>${!initials && held.length > 1 && html`<span class="color-order"><span>Drinks them in this order:</span> ${held.map((c, i) => html`${i > 0 && html`<button
    type="button" class="color-swap" data-swap-colors=${i} data-for=${id} data-order=${JSON.stringify(held)}
    title=${`Swap ${held[i - 1]} and ${c}`} aria-label=${`Swap ${held[i - 1]} and ${c}`}>⇄</button>`}<${ColorChip} magic=${magic} name=${c} />`)}</span>`}`;
}

/** A page that is one Preact tree. `wire` gets the element it was drawn into.
 * @param {string} className @param {import('preact').ComponentChildren} tree
 * @param {(host: HTMLElement, scope: import('./navigation.js').Scope) => void | (() => void)} [wire]
 * @returns {import('./navigation.js').View} */
export const preactView = (className, tree, wire) => ({
  html: `<div class="${className}" data-page></div>`,
  wire(root, scope) {
    const host = $('[data-page]', root);
    mountRoot(scope, host)(tree);
    return wire?.(host, scope);
  },
});

/** The heading most pages open with. @param {{ eyebrow?: string, title: string, meta?: import('preact').ComponentChildren, children?: import('preact').ComponentChildren }} props */
export const PageHead = ({ eyebrow, title, meta, children }) => html`<header class="note-head">${eyebrow && html`<div class="eyebrow">${eyebrow}</div>`}<h1>${title}</h1>${meta && html`<div class="meta">${meta}</div>`}${children}</header>`;

/** The way to the form for a new note, with what's already known filled in. Only where it can be saved.
 * @param {{ label: string, type?: string, colors?: string[], name?: string, folder?: string, from?: string, person?: string }} props
 *   from  where to go afterward, in place of the new note. `person` is who a new ability is for. */
export function NewLink({ label, person, colors, ...known }) {
  if (!index.canEdit) return null;
  const query = new URLSearchParams(Object.entries({ ...known, colors: colors?.join(','), for: person }).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  return html`<a class="new-link" href=${`/new?${query}`}><span aria-hidden="true">+ </span>${label}</a>`;
}

/** A section that stays open or closed as it was left.
 * @param {{ id: string, summary: import('preact').ComponentChildren, anchor?: string, undecided?: boolean, children?: import('preact').ComponentChildren }} props */
export const Fold = ({ id, summary, anchor, undecided, children }) => html`<details class="fold" data-fold=${id} id=${anchor}
  data-undecided=${undecided ? '' : null} open=${foldIsOpen(id)}><summary>${summary}</summary>${children}</details>`;
