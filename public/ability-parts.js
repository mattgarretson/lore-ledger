// What an ability note says about itself besides what it does (its Effects, Growth and
// Limitations), how far along someone is with it, and the forms that add to either.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { html } from 'htm/preact';
import { save } from './data.js';
import { DraftBook } from './drafts.js';
import { EntryFeedback, EntryHead, useEntryForm } from './entry-form.js';
import { shortDate } from './calendar.js';
import { noteUrl } from './shared.js';

/** @typedef {import('../lib/types.js').Ability} Ability */
/** @typedef {import('../lib/types.js').GrowthNow} Growth */
/** @typedef {import('../lib/types.js').GrowthStep} GrowthStep */
/** @typedef {import('../lib/types.js').PartLine} PartLine */
/** @typedef {import('../lib/types.js').PersonAbility} PersonAbility */
/** @typedef {import('../lib/noteshape.js').AbilityPart} AbilityPart */

/** @param {Event} e */
const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;

/**
 * How far along someone is with an ability, as plain labelled lines: their skill with it (as last
 * written, with the day), what that lets them do, and what each color a stage names lets them do.
 * Nothing at all for an ability with no stages and no skill written past the 0% everyone starts at.
 * @param {{ growth: Growth[], level: number | null, since: number | null }} props
 */
export function GrowthNow({ growth, level, since }) {
  const own = growth.find((g) => g.color === null);
  const colors = growth.filter((g) => g.color !== null);
  const showSkill = level !== null && (level > 0 || !!own);
  if (!showSkill && !own && !colors.length) return null;
  /** @param {Growth} g */
  const cando = (g) => g.stage?.html
    ? html`<span dangerouslySetInnerHTML=${{ __html: g.stage.html }}></span>`
    : html`<span class="growth-none">${g.level === null ? (g.color ? `${g.color} isn’t drunk yet.` : 'No skill written yet.') : 'Nothing written for this level yet.'}</span>`;
  return html`<dl class="ability-growth" aria-label="How far along">
    ${showSkill && html`<div><dt>Skill</dt><dd>~${level}%${since === null ? '' : html`, as of Day ${since}`}</dd></div>`}
    ${own && html`<div><dt>Can do now</dt><dd>${cando(own)}</dd></div>`}
    ${colors.map((g) => html`<div key=${g.color}><dt>With ${g.color}${g.level === null ? '' : ` at ~${g.level}%`}</dt><dd>${cando(g)}</dd></div>`)}
  </dl>`;
}

/**
 * How someone came to an ability: the way, who from, how long from the first try, and how it went.
 * @param {{ how: import('../lib/types.js').LearnedHow | null, day: number | null }} props  day: when it worked
 */
export function HowLearned({ how, day }) {
  if (!how) return null;
  const who = how.who && (how.who.id
    ? html`<a href=${noteUrl(how.who.id)} data-note=${how.who.id}>${how.who.name}</a>`
    : html`<a class="wanted" href=${noteUrl(how.who.target)}>${how.who.name}</a>`);
  const way = how.way === 'taught' ? html`Taught${who ? html` by ${who}` : ''}.`
    : how.way === 'alone' ? 'Worked it out alone.'
    : how.way === 'heard' ? html`Worked it out after hearing of ${who || 'someone'} using it.` : '';
  const days = how.firstTried !== null && day !== null && day > how.firstTried ? day - how.firstTried : null;
  const tried = how.firstTried === null ? '' : `First tried ${how.approx ? '~' : ''}Day ${how.firstTried}${days ? `, ${days} ${days === 1 ? 'day' : 'days'} before it worked` : ''}.`;
  return html`<p class="ability-how"><span class="own-label">Learned:</span> ${way} ${tried} ${how.html && html`<span dangerouslySetInnerHTML=${{ __html: how.html }}></span>`}</p>
    ${how.notesHtml && html`<div class="progress-notes" dangerouslySetInnerHTML=${{ __html: how.notesHtml }}></div>`}`;
}

/** What an ability does, in short, for lists that don't show its whole note. @param {{ ability: Ability }} props */
export const AbilitySummary = ({ ability }) => ability.summary
  ? html`<span class="ability-summary" dangerouslySetInnerHTML=${{ __html: ability.summary }}></span>` : null;

/** Their level in its colors when they learned it. @param {{ learned: import('../lib/types.js').LearnedAt[] }} props */
export function LearnedAt({ learned }) {
  return learned.length ? html`<p class="ability-learned">Learned at ${learnedWords(learned)}</p>` : null;
}

/**
 * Someone's dated notes on how their version has come along, each with what's indented under it.
 * On a page that can change them, `row` draws a note's buttons, or the form changing it instead.
 * @param {{ progress: AbilityProgress[], calendar: import('../lib/types.js').Calendar,
 *   row?: (p: AbilityProgress) => { tools: import('preact').ComponentChildren, form: import('preact').ComponentChildren } }} props
 */
export function ProgressList({ progress, calendar, row }) {
  if (!progress.length) return null;
  return html`<ol class="ability-progress" aria-label="How it came along">${progress.map((p) => {
    const own = row?.(p);
    return html`<li key=${p.line}>${own?.form || html`
      <span class="progress-line">
        <a class="card-day" href=${'/day/' + p.day} title=${shortDate(p.day, calendar) || undefined}>${p.approx ? '~' : ''}Day ${p.day}</a>
        ${p.level !== null && html`<span class="growth-level">skill ${p.softCap ? 'at soft cap' : `~${p.level}%`}</span>`}
        ${p.html && html`<span dangerouslySetInnerHTML=${{ __html: p.html }}></span>`}
        ${own?.tools}
      </span>
      ${p.notesHtml && html`<div class="progress-notes" dangerouslySetInnerHTML=${{ __html: p.notesHtml }}></div>`}`}
    </li>`;
  })}</ol>`;
}

/* ---------- adding to an ability's own note ---------- */

/** @typedef {{ part: AbilityPart, kind: string, text: string, stage: GrowthStep, percent: string, color: string }} PartFields */

/** The kinds of effect offered first. Any other word works too. */
const KINDS = ['Sight', 'Sound', 'Smell', 'Feel', 'Heat', 'Taste'];
/** @type {[GrowthStep, string][]} */
const STAGES = [['first', 'At first'], ['around', 'Around a level…'], ['soft cap', 'At soft cap'], ['past', 'Past soft cap']];

/** @type {DraftBook<import('../lib/types.js').EntryTarget | null, PartFields>} */
const partForms = new DraftBook('ability part', (d) => `${d.part}: ${d.part === 'Effects' ? `${d.kind}: ` : ''}${d.text}`);

/** Who a Growth stage follows, in words. */
export const FOLLOWS_WORDS = 'Stages follow each person’s own skill with it, which starts at 0% when they learn it and changes when a progress note on their page gives a new level. Pick a color instead for something that grows with their level in that color.';

/** Their level in its colors when they learned it, in words, like "Purple about 40%".
 * @param {import('../lib/types.js').LearnedAt[]} learned */
export const learnedWords = (learned) => learned.map((l) => `${l.color} ${l.level === null ? 'not drunk yet' : `~${l.level}%`}`).join(', ');

/** The line a form's fields ask for, as the server takes it. @param {PartFields} d @param {Ability} a @returns {PartLine} */
function asLine(d, a) {
  if (d.part === 'Effects') return { part: 'Effects', kind: d.kind, text: d.text };
  if (d.part === 'Limitations') return { part: 'Limitations', text: d.text };
  return { part: 'Growth', stage: d.stage, percent: d.stage === 'around' && /^\d+$/.test(d.percent) ? Number(d.percent) : null, color: a.colors.includes(d.color) ? d.color : null, text: d.text };
}

/** Whether the form has all it needs. @param {PartLine} line */
function ready(line) {
  if (!line.text.trim()) return false;
  if (line.part === 'Effects') return !!line.kind.trim();
  if (line.part === 'Growth' && line.stage === 'around') return line.percent !== null && line.percent > 0 && line.percent < 100;
  return true;
}

/** @param {{ ability: Ability, session: import('./drafts.js').Draft<import('../lib/types.js').EntryTarget | null, PartFields>, onDone: () => void }} props */
function PartForm({ ability, session, onDone }) {
  const { draft, set, close, busy, onKeyDown, submit } = useEntryForm(session, onDone);
  const line = asLine(draft, ability);
  const ok = ready(line);
  const field = (/** @type {string} */ name) => `part-${session.serial}-${name}`;
  /** @param {Event} e */
  const send = (e) => {
    e.preventDefault();
    return submit((_edit, fields) => {
      const now = asLine(fields, ability);
      if (!ready(now)) return;
      return save('/api/ability-part', { id: ability.id, line: now }, { draft: session });
    });
  };
  const title = { Effects: 'New effect', Growth: 'New growth stage', Limitations: 'New limitation' }[draft.part];
  return html`
    <form aria-label=${title} class="adv-form part-form" data-draft=${session.serial} inert=${busy} aria-busy=${String(busy)}
      aria-describedby=${session.issue ? 'issue-' + session.serial : undefined} onSubmit=${send} onKeyDown=${onKeyDown}>
      <${EntryHead} title=${title} session=${session} />
      ${draft.part === 'Effects' && html`<div class="adv-row">
        <label for=${field('kind')}>Kind</label>
        <input id=${field('kind')} type="text" list=${field('kinds')} value=${draft.kind} placeholder="Sight, sound, smell…" onInput=${(/** @type {Event} */ e) => set({ kind: valueOf(e) })} />
        <datalist id=${field('kinds')}>${KINDS.map((k) => html`<option key=${k} value=${k}></option>`)}</datalist>
      </div>`}
      ${draft.part === 'Growth' && html`
        <p class="hub-sub">${FOLLOWS_WORDS}</p>
        <div class="adv-row">
          <label for=${field('stage')}>Stage</label>
          <select id=${field('stage')} value=${draft.stage} onChange=${(/** @type {Event} */ e) => set({ stage: /** @type {GrowthStep} */ (valueOf(e)) })}>
            ${STAGES.map(([value, label]) => html`<option key=${value} value=${value}>${label}</option>`)}
          </select>
          ${draft.stage === 'around' && html`<label>Level <input type="number" min="1" max="99" step="1" inputmode="numeric" class="percent-input" value=${draft.percent} onInput=${(/** @type {Event} */ e) => set({ percent: valueOf(e) })} />%</label>`}
          <label>Follows <select value=${draft.color} onChange=${(/** @type {Event} */ e) => set({ color: valueOf(e) })}>
            <option value="">Their skill with it</option>
            ${ability.colors.map((c) => html`<option key=${c} value=${c}>Their ${c} level</option>`)}
          </select></label>
        </div>`}
      <label class="adv-note">${draft.part === 'Effects' ? 'What is it like?' : draft.part === 'Growth' ? 'What can it do by then?' : 'What can’t it do, or what does it cost?'}
        <input type="text" value=${draft.text} onInput=${(/** @type {Event} */ e) => set({ text: valueOf(e) })} /></label>
      ${h(EntryFeedback, { session, title: 'Not saved.' })}
      ${!ok && html`<p class="adv-preview">${draft.part === 'Effects' && !draft.kind.trim() ? 'Say what kind of effect it is.' : draft.part === 'Growth' && draft.stage === 'around' && !draft.percent ? 'Give the stage a level.' : 'Write what it says.'}</p>`}
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled=${!ok || busy}>${session.pending ? 'Saving…' : 'Add it'}</button>
        <button type="button" class="button-plain" onClick=${close}>Cancel</button>
      </div>
    </form>`;
}

/**
 * On an ability's page: buttons to add an effect, a growth stage or a limitation, each of which
 * goes in its own section of the note, made if it isn't there yet.
 * A section already in the note has its own "+ Add a bullet", so only Growth, whose stages have
 * a form of their own, keeps its button once its section is there.
 * @param {{ ability: Ability, has: AbilityPart[] }} props
 */
export function AbilityPartsPanel({ ability, has }) {
  const [held, setSession] = useState(() => partForms.find(ability.id));
  const session = held?.open ? held : undefined;
  /** @param {AbilityPart} part */
  const start = (part) => setSession(partForms.find(ability.id) ?? partForms.create(ability.id, null, { part, kind: '', text: '', stage: 'first', percent: '', color: '' }));
  return html`<section class="ability-parts" aria-label="Add to this ability">
    ${session
      ? h(PartForm, { key: session.serial, ability, session, onDone: () => setSession(undefined) })
      : html`<div class="ability-part-adds">
        ${!has.includes('Effects') && html`<button type="button" class="bullet-add" onClick=${() => start('Effects')}>+ Add an effect</button>`}
        <button type="button" class="bullet-add" onClick=${() => start('Growth')}>+ Add a growth stage</button>
        ${!has.includes('Limitations') && html`<button type="button" class="bullet-add" onClick=${() => start('Limitations')}>+ Add a limitation</button>`}
      </div>
      ${has.length < 3 && html`<p class="hub-sub">Effects are what people notice when it’s used: how it looks, sounds or smells. Growth is what it can do at each level. Each gets its own section in the note.</p>`}`}
  </section>`;
}

/* ---------- someone's progress with an ability ---------- */

/** @typedef {{ day: string, approx: boolean, level: '' | 'around' | 'soft cap', percent: string, note: string }} ProgressFields */
/** @typedef {import('../lib/types.js').AbilityProgress} AbilityProgress */
/** The ability a progress form is for, and the note it's changing, if it's changing one.
 * @typedef {PersonAbility & { editing: AbilityProgress | null }} ProgressTarget */

/** A progress form's fields: empty, or from the note it's changing. @param {AbilityProgress | null} p @returns {ProgressFields} */
export const progressFields = (p) => p
  ? { day: String(p.day), approx: p.approx, level: p.softCap ? 'soft cap' : 'around', percent: p.level === null || p.softCap ? '' : String(p.level), note: p.note }
  : { day: '', approx: false, level: 'around', percent: '', note: '' };

/** @type {DraftBook<ProgressTarget | null, ProgressFields>} */
export const progressForms = new DraftBook('ability progress', (d) => `${d.day ? `Day ${d.day}: ` : ''}${d.note}`);

/** The level a progress form asks for, as the server takes it. @param {ProgressFields} d @returns {number | 'soft cap' | null} */
const levelOf = (d) => d.level === 'soft cap' ? 'soft cap' : d.level === 'around' && /^\d+$/.test(d.percent) ? Number(d.percent) : null;

/**
 * A dated note under an ability someone lists: how their version came along. Their own level
 * with it can go at its start.
 * @param {{ id: string, ability: Ability, entry: PersonAbility, session: import('./drafts.js').Draft<ProgressTarget | null, ProgressFields>, onDone: () => void }} props
 */
export function ProgressForm({ id, ability, entry, session, onDone }) {
  const { draft, set, close, busy, onKeyDown, submit } = useEntryForm(session, onDone);
  const level = levelOf(draft);
  const dayOk = /^\d+$/.test(draft.day);
  // Every milestone says where their skill is. The words are optional.
  const levelOk = draft.level === 'soft cap' || (draft.level === 'around' && level !== null && level !== 'soft cap' && level < 100);
  const ok = dayOk && levelOk;
  /** @param {Event} e */
  const send = (e) => {
    e.preventDefault();
    return submit((_edit, fields) => {
      const target = session.target;
      if (!target || !/^\d+$/.test(fields.day)) return;
      const values = { day: Number(fields.day), approx: fields.approx, level: levelOf(fields), note: fields.note };
      const where = { id, raw: target.raw, section: target.section, line: target.line };
      // The note as the page showed it, so a change made elsewhere since isn't overwritten.
      return save('/api/ability-progress', target.editing
        ? { ...where, action: 'edit', progress: { raw: target.editing.raw, block: target.editing.block }, ...values }
        : { ...where, action: 'add', ...values }, { draft: session });
    });
  };
  return html`
    <form aria-label="Progress" class="adv-form" data-draft=${session.serial} inert=${busy} aria-busy=${String(busy)}
      aria-describedby=${session.issue ? 'issue-' + session.serial : undefined} onSubmit=${send} onKeyDown=${onKeyDown}>
      <${EntryHead} title=${session.target?.editing ? 'Change this progress note' : `How ${ability.title} came along`} session=${session} was=${session.target?.editing?.raw.trim()} />
      <div class="adv-row">
        <label>Day <input type="number" min="0" step="1" inputmode="numeric" value=${draft.day} onInput=${(/** @type {Event} */ e) => set({ day: valueOf(e) })} /></label>
        <label class="adv-check"><input type="checkbox" checked=${draft.approx} onChange=${(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> Roughly</label>
      </div>
      <div class="adv-row">
        <label>Their skill with it <select value=${draft.level} onChange=${(/** @type {Event} */ e) => set({ level: /** @type {ProgressFields['level']} */ (valueOf(e)) })}>
          <option value="around">Around a level…</option>
          <option value="soft cap">At soft cap</option>
        </select></label>
        ${draft.level === 'around' && html`<label>Level <input type="number" min="0" max="99" step="1" inputmode="numeric" class="percent-input" value=${draft.percent} onInput=${(/** @type {Event} */ e) => set({ percent: valueOf(e) })} />%</label>`}
      </div>
      ${entry.level !== null && html`<p class="hub-sub">Last written: ~${entry.level}%${entry.since === null ? '' : ` on Day ${entry.since}`}. It starts at 0% when they learn it.</p>`}
      <label class="adv-note">What changed <input type="text" value=${draft.note} placeholder="Barely any smoke now" onInput=${(/** @type {Event} */ e) => set({ note: valueOf(e) })} /></label>
      ${h(EntryFeedback, { session, title: 'Not saved. That would break a rule.' })}
      ${!ok && html`<p class="adv-preview">${!dayOk ? 'Give it a day.' : 'Give their skill with it.'}</p>`}
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled=${!ok || busy}>${session.pending ? 'Saving…' : session.target?.editing ? 'Save change' : 'Add progress'}</button>
        <button type="button" class="button-plain" onClick=${close}>Cancel</button>
      </div>
    </form>`;
}
