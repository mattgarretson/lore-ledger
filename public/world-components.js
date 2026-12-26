// Preact versions of the pieces the color and combo pages draw with. world-parts.js still has
// string versions of some of them for the pages that haven't moved yet.
import { html } from 'htm/preact';
import { ColorChip } from './components.js';
import { abilityNeeds, byTheme, hex, source } from './world-parts.js';
import { noteUrl } from './shared.js';
import { world } from './data.js';

/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('../lib/types.js').From} From */

/** @param {{ magic: Magic, name: string }} props */
export const Hue = ({ magic, name }) => html`<span class="hue" style=${'--c:' + (magic.hexes[name] ?? '')}>${name}</span>`;

/** @param {{ magic: Magic, status: string }} props */
export function StatusMark({ magic, status }) {
  const mark = magic.statuses.find((s) => s.key === status)?.mark;
  return mark ? html`<i class="status-mark" aria-hidden="true">${mark}</i>` : null;
}

/** @param {{ magic: Magic, status: string }} props */
export function StatusTag({ magic, status }) {
  const found = magic.statuses.find((s) => s.key === status);
  return html`<span class="status" style=${found?.tint ? '--tint:' + found.tint : null}>${found?.label ?? status}</span>`;
}

/** @param {{ of: { id: string, title: string } }} props */
export const NoteLink = ({ of }) => html`<a href=${noteUrl(of.id)} data-note=${of.id}>${of.title}</a>`;

/** Where something was written. @param {{ from: From }} props */
export const From = ({ from }) => html`<a class="from" href=${noteUrl(from.id, from.slug)}>${from.section ? `${from.title} › ${from.section}` : from.title}</a>`;

/** @param {{ title: string, sub?: string, id?: string, children?: import('preact').ComponentChildren }} props */
export const Section = ({ title, sub, id, children }) => html`<section class="hub-section" id=${id}><h2 class="hub-h">${title}</h2>${sub && html`<p class="hub-sub">${sub}</p>`}${children}</section>`;

/** Passages arrive from the server already rendered, so they go in as they are.
 * @param {{ list: import('../lib/types.js').RelationshipEntry[] }} props */
export const Passages = ({ list }) => html`<ul class="passages">${list.map((p) => html`<li dangerouslySetInnerHTML=${{ __html: `${p.html}${p.from ? ` ${source(p.from)}` : ''}` }}></li>`)}</ul>`;

/**
 * A list you can change in place. Each row's insides are one piece of HTML, because the editors
 * in inline-edit.js work on the row directly.
 * @template {import('../lib/types.js').ListItem} T
 * @param {{ items: T[], target: string | null, row: (item: T) => string, empty?: string }} props
 */
export function BulletList({ items, target, row, empty }) {
  return html`<div class="bullet-list" data-list=${target}><ul class="plain">${items.map((i) => html`<li data-bullet=${world.canEdit ? '' : null}
    data-raw=${world.canEdit ? i.raw : null} dangerouslySetInnerHTML=${{ __html: row(i) }}></li>`)}${!items.length && empty && html`<li class="none">${empty}</li>`}</ul>${world.canEdit
    && html`<button type="button" class="bullet-add" data-bullet-add="">+ Add a bullet</button>`}</div>`;
}

/** @param {{ magic: Magic, holders: import('../lib/types.js').Holder[], stages: string[][], empty: import('preact').ComponentChildren }} props */
export function Holders({ magic, holders, stages, empty }) {
  if (!holders.length) return html`<p class="none">${empty}</p>`;
  const capillaries = (/** @type {string} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label ?? key;
  const holder = (/** @type {import('../lib/types.js').Holder} */ h) => {
    const extra = [
      h.lead && h.stage === 'seasoning' && html`led by <${ColorChip} magic=${magic} name=${h.lead} />`,
      h.capillaries && h.stage === 'seasoning' && `capillaries ${capillaries(h.capillaries).toLowerCase()}`,
      h.atCeiling && html`<strong class="ceiling">at their ceiling</strong>`,
    ].filter(Boolean);
    return html`<li key=${h.id}><${NoteLink} of=${h} />${extra.length > 0 && html`<span class="holder-note">${extra.map((x, i) => html`${i ? ', ' : ''}${x}`)}</span>`}</li>`;
  };
  return html`${stages.map(([stage, label]) => {
    const here = holders.filter((h) => h.stage === stage);
    return here.length > 0 && html`<div key=${stage} class="holder-group"><h3 class="holder-stage">${label}</h3><ul class="holders">${here.map(holder)}</ul></div>`;
  })}`;
}

/** `hide` leaves out the dots for colors the page is already about.
 * @param {{ triple: Magic['triples'][number], hide?: string[], filterable?: boolean, hidden?: boolean }} props */
export function TripleRow({ triple: t, hide = [], filterable, hidden }) {
  const shown = t.colors.filter((c) => !hide.includes(c));
  return html`<li data-colors=${filterable ? t.colors.join('|') : null} hidden=${hidden}>
    <a class="triple-row" href=${'/combo/' + t.key} data-combo=${t.key}>
      <span class="triple-name"><span class="dots" role="img" aria-label=${shown.join(', ')}>${shown.map((c) => html`<i key=${c} style=${'--c:' + hex(c)}></i>`)}</span><strong>${t.name}</strong></span>
      ${t.summary && html`<span class="triple-sum">${t.summary.text}</span>`}
    </a>
    <span class="triple-side">${t.holders.map((h, i) => html`${i ? ', ' : ''}${h.stage === 'planned' ? html`<${NoteLink} of=${h} />` : html`<strong><${NoteLink} of=${h} /></strong>`}`)}${t.verdict && html`<span class="verdict">“${t.verdict.text}”</span>`}</span>
  </li>`;
}

/** @param {{ list: import('../lib/types.js').Ability[] }} props */
const AbilityRows = ({ list }) => html`<ul class="ability-list">${list.map((a) => html`<li key=${a.id}>
  <a class="ability-name" href=${noteUrl(a.id)} data-note=${a.id}>${a.title}</a>
  <span class="ability-needs" dangerouslySetInnerHTML=${{ __html: abilityNeeds(a) }}></span>
  <span class="ability-users">${a.users.length ? html`Used by ${a.users.map((u, i) => html`${i ? ', ' : ''}<${NoteLink} of=${u} />`)}` : 'Nobody uses it yet'}</span></li>`)}</ul>`;

/** Abilities as a list: each one's name, what it needs, and who uses it. Once any has a theme,
 * they're grouped by it.
 * @param {{ list: import('../lib/types.js').Ability[] }} props */
export function AbilityList({ list }) {
  const groups = byTheme(list);
  if (!groups.some((g) => g.theme)) return html`<${AbilityRows} list=${list} />`;
  return html`${groups.map((g) => html`<div key=${g.theme} class="tier"><h3 class="tier-h">${g.theme || 'No theme yet'} <small>${g.list.length}</small></h3><${AbilityRows} list=${g.list} /></div>`)}`;
}

/** @param {{ what: string }} props */
export const NoOneYet = ({ what }) => html`Nobody ${what} yet. ${world.canEdit ? html`Give a character colors on the <a href="/cast">Cast page</a>.` : html`Add it under <code>Colors</code> on a character’s note.`}`;

/** Passages about a color or combo from elsewhere in the vault. Empty sections don't show.
 * @param {{ x: Pick<import('../lib/types.js').Gathered, 'questions'|'elsewhere'> }} props */
export const OpenSections = ({ x }) => html`
  ${x.questions.length > 0 && html`<${Section} title="Still open"><${Passages} list=${x.questions} /><//>`}
  ${x.elsewhere.length > 0 && html`<${Section} title="Named elsewhere"><${Passages} list=${x.elsewhere} /><//>`}`;

/** The row of colors across the top. @param {{ magic: Magic, active?: string }} props */
export const Picker = ({ magic, active }) => html`<nav class="picker" aria-label="Pick a color">
  <a class="picker-all" href="/colors">All</a>
  ${magic.colors.map((c) => html`<a key=${c.key} href=${'/colors/' + c.key} style=${'--c:' + c.hex} aria-current=${active === c.key ? 'page' : null}><i></i>${c.name}</a>`)}
</nav>`;
