// Everything still undecided across the magic: the top of Open items.
import { html } from 'htm/preact';
import { Fold } from './components.js';
import { BulletList, NoteLink } from './world-components.js';
import { esc, pileUrl } from './shared.js';
import { world } from './data.js';
import { bulletTools, editUrl, hex, listTarget, pitchButtons, source } from './world-parts.js';

/* ---------- decisions still to make ---------- */
/** Color buttons for a combo a wall hasn't picked. The wall's own color is always part of it. */
/** @param {import('../lib/types.js').Decision} u */
function decidePicker(u) {
  if (!world.canEdit || !world.magic) return '';
  const buttons = world.magic.colors
    .map((c) => {
      const own = c.name === u.color;
      return `<button type="button" class="color-toggle${own ? ' is-own' : ''}" data-decide-color="${esc(c.name)}" aria-pressed="${own}" title="${esc(own ? `It’s on ${c.name}’s wall, so ${c.name} is part of it` : `Add ${c.name}`)}" style="--c:${esc(c.hex)}"${own ? ' disabled' : ''}><i></i>${esc(c.name)}</button>`;
    })
    .join('');
  return `<div class="decide" data-decide data-id="${esc(u.from.id)}" data-section="${esc(u.color)}" data-raw="${esc(u.raw)}">
    <span class="color-set" role="group" aria-label="Colors for this combo">${buttons}</span>
    <button type="button" class="decide-save" data-decide-save disabled>Pick a color</button>
  </div>`;
}

/** @typedef {import('../lib/types.js').ComboBrief & { statusNote?: import('../lib/types.js').ListItem | null }} Row */

/** @param {{ list: Row[], note?: boolean, href?: (item: Row) => string }} props */
const ComboRows = ({ list, note, href }) => html`<ul class="combo-rows">${list.map((x) => html`<li key=${x.key}><a href=${href ? href(x) : '/combo/' + x.key} data-combo=${x.key}>${x.name}</a><span class="combo-row-colors">${x.colors.map((c, i) => html`${i ? ' + ' : ''}<span class="hue" style=${'--c:' + hex(c)}>${c}</span>`)}</span>${note && x.statusNote && html`<span class="combo-row-note" dangerouslySetInnerHTML=${{ __html: x.statusNote.html }}></span>`}</li>`)}</ul>`;

/** Each line arrives as HTML, with buttons that inline-edit.js works. @param {{ lines: string[] }} props */
const Lines = ({ lines }) => html`<ul class="passages">${lines.map((line) => html`<li dangerouslySetInnerHTML=${{ __html: line }}></li>`)}</ul>`;

/** @param {{ id: string, title: string, count?: number, children?: import('preact').ComponentChildren }} props */
const Block = ({ id, title, count, children }) => html`<${Fold} id=${'decide:' + id} summary=${html`<h3>${title} <small>${count}</small></h3>`} undecided>${children}<//>`;

export function Undecided() {
  const { magic, cast } = world;
  if (!magic) return null;
  const firstTier = magic.tiers[0];
  const unassigned = magic.triples.filter((t) => t.tier === firstTier && !t.holders.length);
  const noColors = magic.people.filter((p) => !p.colors.length);
  const piles = magic.statuses.filter((s) => s.pile)
    .map((s) => ({ s, list: magic.pairs.filter((p) => p.status === s.key) }))
    .filter((x) => x.list.length);
  if (![magic.pitches.length, magic.undecided.length, piles.length, unassigned.length, noColors.length, cast.gaps.length, magic.questions].some(Boolean)) return null;

  return html`<section class="task-group undecided"><h2>Decisions still to make</h2>
    ${magic.pitches.length > 0 && html`<${Block} id="pitches" title="Pitches to accept or reject" count=${magic.pitches.length}>
      <${Lines} lines=${magic.pitches.map((p) => `${p.html} ${source(p.from)}${pitchButtons(p)}`)} /><//>`}
    ${magic.undecided.length > 0 && html`<${Block} id="combos" title="Combos with no colors picked" count=${magic.undecided.length}>
      <${Lines} lines=${magic.undecided.map((u) => `${u.html}${world.canEdit ? ` <a class="from" href="${esc(editUrl(u.from))}">Edit</a>` : ''} ${source(u.from)}${decidePicker(u)}`)} /><//>`}
    ${piles.map(({ s, list }) => {
      const pile = pileUrl(s);
      const pairUrl = (/** @type {Row} */ x) => `${pile}${pile.includes('?') ? '&' : '?'}pair=${encodeURIComponent(x.key)}`;
      return html`<${Block} key=${s.key} id=${s.pile ?? s.key} title=${s.openTitle} count=${list.length}>
        <${ComboRows} list=${list} note=${s.showNote} href=${pairUrl} /><p><a href=${pile}>Review these</a></p><//>`;
    })}
    ${unassigned.length > 0 && html`<${Block} id="unassigned" title=${`${firstTier} triples nobody has`} count=${unassigned.length}><${ComboRows} list=${unassigned} /><//>`}
    ${noColors.length > 0 && html`<${Block} id="no-colors" title="Characters with no colors" count=${noColors.length}><p>${noColors.map((p, i) => html`${i ? ', ' : ''}<${NoteLink} of=${p} />`)}</p><//>`}
    ${cast.gaps.length > 0 && html`<${Block} id="gaps" title="Relationships with nothing written" count=${cast.gaps.length}><p><a href="/cast">See them on the cast page</a></p><//>`}
    ${magic.questions && html`<${Block} id="questions" title="Open questions" count=${magic.questions.length}>
      <${BulletList} items=${magic.questions} target=${listTarget({ kind: 'questions' })} row=${(/** @type {import('../lib/types.js').ListItem} */ i) => `${i.html}${bulletTools()}`} /><//>`}
  </section>`;
}
