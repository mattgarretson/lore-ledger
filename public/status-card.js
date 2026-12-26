// A character's latest standing: where they are on the ladder, under their own words. It only
// reads. The one exception is edit mode, when the planned color buttons sit here too.
import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { ColorButtons, ColorChip, StoryDay } from './components.js';
import { ColorBars, StatusNote, biggestShot, stepName } from './advancement.js';
import { useEditing } from './edit-mode.js';

/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('../lib/types.js').Person} Person */
/** @typedef {import('../lib/types.js').Powers} Powers */
/** @typedef {import('../lib/types.js').Calendar} Calendar */

/** Whether the screen is phone-sized, following along if that changes. */
function usePhone() {
  const [query] = useState(() => matchMedia('(max-width: 820px)'));
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    change();
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

/** Ten segments: steps finished, the one they're on, and the rest. @param {{ magic: Magic, person: Person, label: string }} props */
function LadderBar({ magic, person, label }) {
  const { now } = person;
  return html`
    <div class="card-ladder" role="img" aria-label=${label}>
      ${magic.ladder.steps.map((name, i) => {
        const state = now.complete || i < now.step - 1 ? 'is-done' : i === now.step - 1 ? 'is-current' : '';
        return html`<span key=${i} class=${state} title=${`${i + 1}. ${name}`}></span>`;
      })}
    </div>`;
}

/** Each pair they hold and how far along it is. @param {{ magic: Magic, person: Person, calendar: Calendar }} props */
function Pairs({ magic, person, calendar }) {
  const { now } = person;
  if (!now.pairs.length) return null;
  const capillaries = (/** @type {string | null} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label.toLowerCase();
  /** The day their dual system for a pair was built, if a milestone says. @param {string[]} colors */
  const fusedOn = (colors) => person.milestones.find((m) => m.kind === 'dual' && m.colors.every((c) => colors.includes(c)));
  return html`
    <div class="card-col">
      <h3 class="power-label">${now.pairs.length === 1 ? 'Pair' : 'Pairs'}</h3>
      <ul class="card-list">
        ${now.pairs.map((p) => {
          const pair = magic.pairs.find((x) => x.key === p.key);
          const dual = p.stage === 'fused' ? fusedOn(p.colors) : undefined;
          return html`
            <li key=${p.key}>
              ${pair ? html`<a class="card-name" href=${`/combo/${p.key}`} data-combo=${p.key}>${pair.name}</a>` : html`<span class="card-name">${p.colors.join(' + ')}</span>`}
              <span class="holder-note">
                ${p.stage === 'fused'
                  ? html`fused${dual && html`, dual system <${StoryDay} day=${dual.day} approx=${dual.approx} calendar=${calendar} compact />`}`
                  : html`seasoning, led by <${ColorChip} magic=${magic} name=${p.lead} />${p.capillaries ? `, capillaries ${capillaries(p.capillaries)}` : ''}`}
                ${p.atCeiling ? html`, <strong class="ceiling">at their ceiling</strong>` : ''}
              </span>
            </li>`;
        })}
      </ul>
    </div>`;
}

/** What one more color would make. Nothing once they have three. On a phone it starts closed. @param {{ magic: Magic, powers: Powers }} props */
function NextColors({ magic, powers }) {
  const phone = usePhone();
  if (!powers.next.length) return null;
  const which = powers.colors.length === 1 ? 'second' : 'third';
  const list = powers.next.map((n) => html`<span class="card-next-item" key=${n.key}>
    <span class="hue" style=${'--c:' + (magic.hexes[n.add] ?? '')} title=${`With ${n.add}`}><span class="visually-hidden">With ${n.add}: </span></span>
    <a href=${`/combo/${n.key}`} data-combo=${n.key}>${n.name}</a></span>`);
  return phone
    ? html`<details class="card-next"><summary>What a ${which} color would make</summary><p>${list}</p></details>`
    : html`<div class="card-next standing-fact"><span class="power-label">A ${which} color would make</span>${' '}<p>${list}</p></div>`;
}

/**
 * The latest standing for one character. Nothing when there's no magic system.
 * @param {{ id: string, world: import('../lib/types.js').World, powers: Powers | null, calendar: Calendar, canEdit: boolean }} props
 */
export function StatusCard({ id, world, powers, calendar, canEdit }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  const editMode = useEditing(id);
  if (!magic) return null;
  const heading = html`<h2 id="latest_standing" tabindex="-1">Latest standing</h2>`;
  if (!person || !powers) {
    return html`<section class="status-card" aria-labelledby="latest_standing">
      <div class="standing-head">${heading}</div>
      <p class="none">Their standing couldn’t be worked out from this note.</p>
    </section>`;
  }
  const { now } = person;
  const total = magic.ladder.steps.length;
  const step = now.complete ? `All ${total} steps done` : now.step ? `Step ${now.step} of ${total}` : `No steps yet, out of ${total}`;
  const drinker = now.drunk.length > 0;
  const triple = now.triple?.stage === 'fused' ? magic.triples.find(t => t.key === now.triple?.key) : undefined;
  const shot = biggestShot(powers.tier, now, magic.scale);
  return html`
    <section class="status-card" aria-labelledby="latest_standing">
      <div class="standing-head">${heading}<span class="standing-step">${step}</span></div>
      <${LadderBar} magic=${magic} person=${person} label=${step} />
      <p class="standing-name">${stepName(magic, now)}</p>
      <${StatusNote} now=${now} />
      ${drinker || person.colors.length
        ? html`
          <div class="card-cols">
            <div class="card-col">
              <h3 class="power-label">${drinker ? 'Drinking order' : 'Planned, not drunk yet'}</h3>
              <${ColorBars} magic=${magic} now=${now} planned=${person.colors} numbered />
            </div>
            <${Pairs} magic=${magic} person=${person} calendar=${calendar} />
          </div>`
        : html`<p class="none">No colors planned yet. ${editMode ? 'Pick them below, in the order they’ll drink them.' : canEdit ? 'Press Edit character to pick them, in the order they’ll drink them.' : html`They go under <code>Colors</code> in this note’s properties, in the order they’ll drink them.`}</p>`}
      ${editMode && html`
        <div class="card-plan">
          <h3 class="power-label">Planned colors</h3>
          <p class="card-plan-note">Changes save immediately. The numbers show the drinking order.
            ${drinker && ' A color they’ve drunk keeps its place.'}
            ${person.colors.length >= magic.mostColors && ' That’s the most colors. Remove one to add another.'}</p>
          <div class="note-colors">${canEdit && html`<${ColorButtons} magic=${magic} id=${id} title=${person.title} held=${person.colors} />`}</div>
        </div>`}
      ${triple && html`<div class="standing-fact"><span class="power-label">Fused triple</span>
        <p><a class="card-name" href=${'/combo/' + triple.key} data-combo=${triple.key}>${triple.name}</a></p></div>`}
      ${shot && html`<div class="standing-fact"><span class="power-label">Biggest shot</span>${' '}<p>${shot}</p></div>`}
      <${NextColors} magic=${magic} powers=${powers} />
    </section>`;
}
