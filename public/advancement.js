// A character's Advancement panel: where they stand on the ladder, each color and pair, their
// milestones, and a form to add or change one. The first part of the wiki drawn with Preact:
// the page mounts it in an empty element.
import { h } from 'preact';
import { ColorChip, StoryDay } from './components.js';
import { html } from 'htm/preact';
import { DraftBook } from './drafts.js';
import { EntryFeedback, EntryHead, fileName, useEntryForm, useEntryPanel } from './entry-form.js';
import { save, showFailure } from './data.js';
import { eventAnchors } from './calendar.js';
import { useEditing } from './edit-mode.js';

/** @typedef {import('../lib/types.js').Person} Person */
/** @typedef {import('../lib/types.js').Milestone} Milestone */
/** @typedef {import('../lib/types.js').LadderState} LadderState */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/* ---------- what the form can write ---------- */

/**
 * Every kind of milestone the form offers, and how each is written. `needs` says which pickers
 * it shows. The wording matches what the server reads (readMilestone in lib/noteshape.js).
 * @typedef {{ color?: string, a?: string, b?: string, level?: string, percent?: string }} Picks
 * @typedef {{ key: string, label: string, needs: ('color' | 'pair' | 'level' | 'percent')[], write: (p: Picks) => string }} Kind
 * @type {Kind[]}
 */
const KINDS = [
  { key: 'drank', label: 'Drank a color', needs: ['color'], write: (p) => `Drank ${p.color}.` },
  { key: 'soft cap', label: 'Reached a soft cap', needs: ['color'], write: (p) => `${p.color} at soft cap.` },
  { key: 'level', label: 'Rough power level', needs: ['color', 'percent'], write: (p) => `${p.color} around ${p.percent}%.` },
  { key: 'capillaries', label: 'Capillary growth', needs: ['pair', 'level'], write: (p) => `${p.a} + ${p.b} capillaries ${p.level}.` },
  { key: 'pruned', label: 'Pruned overgrown capillaries', needs: ['pair'], write: (p) => `Pruned the ${p.a} + ${p.b} capillaries.` },
  { key: 'dual', label: 'Built a dual system', needs: ['pair'], write: (p) => `Built the ${p.a} + ${p.b} dual system.` },
  { key: 'first started', label: 'Started the first consolidation', needs: [], write: () => 'Started the first consolidation.' },
  { key: 'first finished', label: 'Finished the first consolidation', needs: [], write: () => 'Finished the first consolidation.' },
  { key: 'six systems', label: 'Managing all six systems', needs: [], write: () => 'Managing all six systems.' },
  { key: 'tri system', label: 'Built the tri-color system', needs: [], write: () => 'Built the tri-color system.' },
  { key: 'final started', label: 'Started the final consolidation', needs: [], write: () => 'Started the final consolidation.' },
  { key: 'final finished', label: 'Finished the final consolidation', needs: [], write: () => 'Finished the final consolidation.' },
];

/**
 * What the form holds.
 * @typedef {{ day: string, approx: boolean, kind: string, color: string, a: string, b: string, level: string, percent: string, note: string }} Draft
 */

/** The form's kind for a milestone that's already written. @param {Milestone} m */
const kindOf = (m) => (m.kind === 'consolidation' ? `${m.which} ${m.phase}` : m.kind);

/**
 * The form filled in from a milestone, to change it.
 * @param {Milestone} m
 * @returns {Draft}
 */
function draftFrom(m) {
  const blank = { day: String(m.day), approx: m.approx, kind: kindOf(m), color: '', a: '', b: '', level: 'threading', percent: '', note: m.note };
  if ('color' in m) Object.assign(blank, { color: m.color });
  if ('colors' in m) Object.assign(blank, { a: m.colors[0], b: m.colors[1] });
  if (m.kind === 'capillaries') blank.level = m.level;
  if (m.kind === 'level') blank.percent = String(m.percent);
  return blank;
}

/**
 * A good guess at the next milestone, so the form usually opens on it.
 * @param {Person} person
 * @returns {Draft}
 */
function suggest(person) {
  const { now, colors: planned, milestones } = person;
  const lastDay = milestones.reduce((most, m) => Math.max(most, m.day), -1);
  const base = { day: lastDay >= 0 ? String(lastDay) : '', approx: false, kind: 'drank', color: '', a: '', b: '', level: 'threading', percent: '', note: '' };
  const uncapped = now.colors.find((c) => !c.softCap);
  const seasoning = now.pairs.find((p) => p.stage === 'seasoning');
  const nextColor = planned.find((c) => !now.drunk.includes(c));
  if (uncapped) return { ...base, kind: 'soft cap', color: uncapped.name };
  if (now.ready && nextColor) return { ...base, kind: 'drank', color: nextColor };
  if (now.consolidating) return { ...base, kind: `${now.consolidating} finished` };
  if (seasoning) return { ...base, kind: 'dual', a: seasoning.colors[0] ?? '', b: seasoning.colors[1] ?? '' };
  return { ...base, color: nextColor ?? '' };
}

/**
 * The words a draft writes, or null while something it needs is missing.
 * @param {Draft} d
 */
function wordsOf(d) {
  const kind = KINDS.find((k) => k.key === d.kind);
  if (!kind) return null;
  if (kind.needs.includes('color') && !d.color) return null;
  if (kind.needs.includes('pair') && (!d.a || !d.b || d.a === d.b)) return null;
  if (kind.needs.includes('percent') && !/^\d{1,2}$/.test(d.percent)) return null;
  const words = kind.write(d);
  return d.note.trim() ? `${words} ${d.note.trim()}` : words;
}

/** @type {DraftBook<Milestone | null, Draft>} */
const forms = new DraftBook('milestone', d =>
  (d.approx ? '~' : '') + 'Day ' + d.day + ': ' + (wordsOf(d) ?? [d.kind, d.color, d.a, d.b, d.level, d.percent, d.note].filter(Boolean).join(' ')));

/* ---------- the panel ---------- */

/** The step a character is on, as the magic note names it. @param {Magic} magic @param {LadderState} now */
export function stepName(magic, now) {
  if (now.complete) return 'At the top of the ladder';
  if (!now.step) return 'Not a drinker yet';
  return magic.ladder.steps[now.step - 1] ?? `Step ${now.step}`;
}

/**
 * How big someone's biggest shot is, in the Scale section's words. The On a day page and a
 * character's status card say it the same way.
 * @param {'solo' | 'pair' | 'triple' | null} tier
 * @param {LadderState} state
 * @param {import('../lib/noteshape.js').Scale} scale
 */
export function biggestShot(tier, state, scale) {
  const said = tier && scale[tier];
  const words = {
    triple: `A fused triple: ${said}.`,
    pair: `A fused pair: ${said}.`,
    solo: `A color at soft cap, close to a maxed solo color: ${said}.`,
  };
  // Without a Scale line for their tier, say the tier alone rather than something smaller.
  const bare = { triple: 'A fused triple.', pair: 'A fused pair.', solo: 'A color at soft cap.' };
  return tier ? (said ? words[tier] : bare[tier]) : state.drunk.length ? 'Still growing into their first color.' : '';
}

/**
 * A level bar for each color drunk, with a tick at the soft cap. Planned colors not drunk yet
 * follow, empty. `numbered` shows each color's place in the drinking order.
 * @param {{ magic: Magic, now: LadderState, planned?: string[], numbered?: boolean }} props
 */
export function ColorBars({ magic, now, planned = [], numbered = false }) {
  const later = planned.filter((name) => !now.drunk.includes(name));
  if (!now.colors.length && !later.length) return null;
  return html`
    <ul class="adv-colors">
      ${now.colors.map((c, i) => html`
        <li key=${c.name}>
          <span class="adv-name">${numbered && html`<span class="adv-place">${i + 1}</span>`}<${ColorChip} magic=${magic} name=${c.name} /></span>
          <span class="adv-bar" role="img" aria-label=${c.level === null ? 'level unknown' : `about ${c.level}%`}>
            <span style=${`width:${c.level ?? 0}%;--c:${magic.hexes[c.name]}`}></span>
            <i style=${`left:${magic.ladder.softCap}%`} title="Soft cap"></i>
          </span>
          <span class="adv-level">${c.softCap ? 'soft cap' : c.level === null ? '' : `~${c.level}%`}</span>
        </li>`)}
      ${later.map((name, i) => html`
        <li key=${name} class="is-planned">
          <span class="adv-name">${numbered && html`<span class="adv-place">${now.colors.length + i + 1}</span>`}<${ColorChip} magic=${magic} name=${name} /></span>
          <span class="adv-bar" role="img" aria-label="not drunk yet">
            <i style=${`left:${magic.ladder.softCap}%`} title="Soft cap"></i>
          </span>
          <span class="adv-level">not yet</span>
        </li>`)}
    </ul>`;
}

/** The step chip and the step's meaning. @param {{ magic: Magic, now: LadderState }} props */
export function StepLine({ magic, now }) {
  return html`
    <p class="power-now">
      <span class="step-tag">${now.complete ? 'Top' : now.step ? `Step ${now.step} of ${magic.ladder.steps.length}` : 'Not yet'}</span>
      <span class="step-name">${stepName(magic, now)}</span>
    </p>`;
}

/** In a consolidation, or ready for another color: one line, or nothing. @param {{ now: LadderState }} props */
export function StatusNote({ now }) {
  const ready = now.ready && now.step > 0;
  if (!now.consolidating && !ready) return null;
  return html`<p class="hub-sub">${now.consolidating ? `In the ${now.consolidating} consolidation. ` : ''}${ready ? 'Ready for another color: the aversion has lifted.' : ''}</p>`;
}

/** Where they stand, as far as their milestones go. @param {{ magic: Magic, now: LadderState }} props */
export function Standing({ magic, now }) {
  const capillaries = (/** @type {string | null} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label.toLowerCase();
  return html`
    <${StepLine} magic=${magic} now=${now} />
    <${ColorBars} magic=${magic} now=${now} />
    ${now.pairs.length > 0 && html`
      <ul class="adv-pairs">
        ${now.pairs.map((p) => {
          const pair = magic.pairs.find((x) => x.key === p.key);
          return html`
            <li key=${p.key}>
              ${pair ? html`<a href=${`/combo/${p.key}`} data-combo=${p.key}>${pair.name}</a>` : p.colors.join(' + ')}
              <span class="holder-note">
                ${p.stage === 'fused' ? 'fused' : html`seasoning, led by <${ColorChip} magic=${magic} name=${p.lead} />`}
                ${p.capillaries && p.stage === 'seasoning' ? `, capillaries ${capillaries(p.capillaries)}` : ''}
                ${p.atCeiling ? html`, <strong class="ceiling">at their ceiling</strong>` : ''}
              </span>
            </li>`;
        })}
      </ul>`}
    <${StatusNote} now=${now} />`;
}

/**
 * The add-or-change form.
 * @param {{ person: Person, magic: Magic, session: import('./drafts.js').Draft<Milestone | null, Draft>, onDone: () => void }} props
 */
function MilestoneForm({ person, magic, session, onDone }) {
  const { draft, original, set, close, busy, onKeyDown, submit } = useEntryForm(session, onDone);
  const kind = KINDS.find((k) => k.key === draft.kind) ?? KINDS[0];
  if (!kind) throw Error('No milestone types configured');
  // Keep the writer's wording when only the day or its precision changed.
  const previous = original && wordsOf(draftFrom(original));
  const suffix = original?.raw.slice(original.raw.indexOf(':') + 1);
  /** @param {Draft} fields */
  const wording = fields => {
    const words = wordsOf(fields);
    return words && words === previous && suffix ? suffix : words && ' ' + words;
  };
  const words = wording(draft);
  const dayOk = /^\d+$/.test(draft.day);

  /** The value of whatever input fired an event. @param {Event} e */
  const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;
  // Colors they've drunk come first in the pickers, then the rest of the plan, then everything else.
  const order = [...new Set([...person.now.drunk, ...person.colors, ...magic.names])];
  /** @param {string} value @param {(v: string) => void} pick @param {string} label */
  const colorPicker = (value, pick, label) => field(label, label.toLowerCase().replaceAll(' ', '-'), (id) => html`
    <select id=${id} value=${value} onChange=${(/** @type {Event} */ e) => pick(valueOf(e))}>
      <option value="">Pick a color</option>
      ${order.map((c) => html`<option key=${c} value=${c}>${c}</option>`)}
    </select>`);

  /** A control with its name showing above it. @param {string} label @param {string} name @param {(id: string) => unknown} control */
  function field(label, name, control) {
    const id = `entry-${session.serial}-${name}`;
    return html`<div class="adv-field"><label for=${id}>${label}</label>${control(id)}</div>`;
  }

  /** @param {Event} e */
  const saveForm = (e) => {
    e.preventDefault();
    return submit((edit, fields) => {
      const words = wording(fields)?.trim();
      if (!words || !/^\d+$/.test(fields.day)) return;
      return save('/api/milestone', {
        id: session.note, ...edit, day: Number(fields.day), approx: fields.approx, words,
      }, { draft: session });
    });
  };

  return html`
    <form aria-label="Milestone entry" class="adv-form" data-draft=${session.serial} inert=${busy} aria-busy=${String(busy)}
      aria-describedby=${session.issue ? 'issue-' + session.serial : undefined} onSubmit=${saveForm} onKeyDown=${onKeyDown}>
      <${EntryHead} title=${original ? 'Change milestone' : 'New milestone'} session=${session} was=${original?.raw} />
      <div class="adv-row">
        <label>Day <input type="number" min="0" step="1" inputmode="numeric" required value=${draft.day} onInput=${(/** @type {Event} */ e) => set({ day: valueOf(e) })} /></label>
        <label class="adv-check"><input type="checkbox" checked=${draft.approx} onChange=${(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> Roughly</label>
      </div>
      <div class="adv-row">
        ${field('What happened', 'kind', (id) => html`
          <select id=${id} value=${draft.kind} onChange=${(/** @type {Event} */ e) => set({ kind: valueOf(e) })}>
            ${KINDS.map((k) => html`<option key=${k.key} value=${k.key}>${k.label}</option>`)}
          </select>`)}
      </div>
      <div class="adv-row">
        ${kind.needs.includes('color') && colorPicker(draft.color, (color) => set({ color }), 'Color')}
        ${kind.needs.includes('pair') && html`${colorPicker(draft.a, (a) => set({ a }), 'First color')}<span class="plus">+</span>${colorPicker(draft.b, (b) => set({ b }), 'Second color')}`}
        ${kind.needs.includes('level') && field('Capillary level', 'level', (id) => html`
          <select id=${id} value=${draft.level} onChange=${(/** @type {Event} */ e) => set({ level: valueOf(e) })}>
            ${magic.ladder.capillaryLevels.map((l) => html`<option key=${l.key} value=${l.key}>${l.label}</option>`)}
          </select>`)}
        ${kind.needs.includes('percent') && html`<label>Around <input type="number" min="0" max="99" step="1" value=${draft.percent} onInput=${(/** @type {Event} */ e) => set({ percent: valueOf(e) })} />%</label>`}
      </div>
      <label class="adv-note">Note, if any <input type="text" value=${draft.note} placeholder="Where, how, what it felt like" onInput=${(/** @type {Event} */ e) => set({ note: valueOf(e) })} /></label>
      ${h(EntryFeedback, { session, title: 'Not saved. That breaks the ladder.' })}
      <p class="adv-preview">${words && dayOk ? html`Writes to ${fileName(session.note)} <code>${original?.raw.match(/^[-*+]\s+/)?.[0] ?? '- '}${draft.approx ? '~' : ''}Day ${Number(draft.day)}:${words}</code>` : 'Pick a day and fill in what happened.'}</p>
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled=${!words || !dayOk || busy}>${session.pending ? 'Saving…' : original ? 'Save change' : 'Add milestone'}</button>
        <button type="button" class="button-plain" onClick=${close}>Cancel</button>
      </div>
    </form>`;
}

/** A dot for each color a milestone is about, named for screen readers. @param {{ magic: Magic, m: Milestone }} props */
function Dots({ magic, m }) {
  const colors = 'color' in m ? [m.color] : 'colors' in m ? m.colors : [];
  return html`<span class="adv-dots">${colors.map((c) => html`<span key=${c} class="hue" style=${'--c:' + (magic.hexes[c] ?? '')} title=${c}><span class="visually-hidden">${c}</span></span>`)}</span>`;
}

/**
 * The whole panel for one character: every milestone in day order, with a tag where their step
 * went up. Where they stand is in the status card at the top of the page.
 * @param {{ id: string, world: import('../lib/types.js').World, calendar: import('../lib/types.js').Calendar, anchor?: string }} props
 *   anchor  the id the note's own Advancement heading had, so "On this page" lands here
 */
export function AdvancementPanel({ id, world, calendar, anchor }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  // Edit, Delete and Add only show in edit mode. An open form stays either way.
  const editMode = useEditing(id);
  const { panel, session, start, editing, missing, done } = useEntryPanel(forms, id, person?.milestones ?? []);
  if (!magic || !person) return null;
  const busy = !!session;
  const form = session && h(MilestoneForm, { key: session.serial, person, magic, session, onDone: done });
  /** @param {Milestone} m */
  const remove = async (m) => {
    if (!panel.current) return;
    if (m.block && !confirm('Delete this milestone and all of its indented notes?')) return;
    const res = await save('/api/milestone', { id, action: 'remove', line: m.line, raw: m.raw, block: m.block, section: m.section }, { refreshOnFail: true });
    if (!res.ok) showFailure(res);
  };
  // Same-day milestones keep the order they're written in, as the step count does.
  const sorted = [...person.milestones].sort((a, b) => a.day - b.day);
  const anchors = eventAnchors('milestone', sorted);
  let reached = 0;
  const stepUp = new Map(sorted.map((m) => {
    const up = m.step > reached;
    reached = Math.max(reached, m.step);
    return [m, up];
  }));
  return html`
    <section class="refs adv" ref=${panel}>
      ${missing && html`<p class="warning">The original milestone moved or changed. Copy your draft before cancelling.</p>
        ${form}`}
      <h2 class="refs-head panel-head" id=${anchor} tabindex="-1">Advancement <span>${person.milestones.length || ''}</span></h2>
      ${sorted.length > 0 ? html`
        <ol class="adv-list">
          ${sorted.map((m, i) => html`
            <li key=${m.line} id=${anchors[i]}>
              ${editing === m
                ? form
                : html`
                  <${StoryDay} day=${m.day} approx=${m.approx} calendar=${calendar} />
                  <${Dots} magic=${magic} m=${m} />
                  <span class="adv-what" dangerouslySetInnerHTML=${{ __html: m.html }}></span>
                  ${stepUp.get(m) && html`<span class="step-tag adv-step">Step ${m.step}</span>`}
                  ${editMode && !busy && html`
                    <span class="bullet-tools">
                      <button type="button" class="bullet-tool" data-entry-edit=${m.line} onClick=${() => start(m, draftFrom(m))}>Edit</button>
                      <button type="button" class="bullet-tool" onClick=${() => remove(m)}>Delete</button>
                    </span>`}
                  ${m.notesHtml && html`<div class="adv-notes" dangerouslySetInnerHTML=${{ __html: m.notesHtml }}></div>`}`}
            </li>`)}
        </ol>`
        : html`<p class="none">No milestones yet. ${editMode ? 'Add the first one below.' : html`They go under an <code>Advancement</code> heading in this note.`}</p>`}
      ${person.extra.advancement && html`<div class="adv-extra" dangerouslySetInnerHTML=${{ __html: person.extra.advancement }}></div>`}
      ${(session && !session.target)
        ? form
        : editMode && !busy && html`<button type="button" class="bullet-add" onClick=${() => start(null, suggest(person))}>+ Add a milestone</button>`}
    </section>`;
}
