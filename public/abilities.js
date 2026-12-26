// Abilities and their dated links. The server checks each choice against the ladder.
import { h } from 'preact';
import { ColorChip, NewLink, StoryDay } from './components.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { html } from 'htm/preact';
import { DraftBook } from './drafts.js';
import { EntryFeedback, EntryHead, fileName, useEntryForm, useEntryPanel } from './entry-form.js';
import { save, showFailure } from './data.js';
import { noteUrl } from './shared.js';
import { eventAnchors } from './calendar.js';
import { useEditing } from './edit-mode.js';

/** @typedef {ReadonlyMap<string, import('../lib/types.js').NoteSummary>} NoteMap */
/** @typedef {import('../lib/types.js').Person} Person */
/** @typedef {import('../lib/types.js').PersonAbility} PersonAbility */
/** @typedef {import('../lib/types.js').Ability} Ability */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */


/** What an ability needs, in plain words, for the picker. @param {Magic} magic @param {Ability} a */
function needsWords(magic, a) {
  if (!a.colors.length) return 'no colors listed';
  if (a.needs === 'solo') return `${a.colors[0]} alone`;
  if (a.needs === 'seasoning') {
    const lead = a.ledBy ?? a.colors[0];
    return `${lead} leading, seasoned with ${a.colors.find((c) => c !== lead) ?? 'a second color not listed yet'}`;
  }
  const combo = [...magic.pairs, ...magic.triples].find((x) => x.key === a.key);
  return `${combo ? combo.name : a.colors.join(' + ')}, fused`;
}

/** What an ability needs, with color chips and a link to the combo. @param {{ magic: Magic, ability: Ability }} props */
function Needs({ magic, ability: a }) {
  if (!a.colors.length) return html`No colors listed yet`;
  if (a.needs === 'solo') return html`<${ColorChip} magic=${magic} name=${a.colors[0]} /> alone`;
  if (a.needs === 'seasoning') {
    const lead = a.ledBy ?? a.colors[0];
    const other = a.colors.find((c) => c !== lead);
    // Its note may list only one color; that's warned about on the note, and must not break the panel.
    return other ? html`<${ColorChip} magic=${magic} name=${lead} /> leading, seasoned with <${ColorChip} magic=${magic} name=${other} />` : html`<${ColorChip} magic=${magic} name=${lead} /> leading, seasoned with a second color not listed yet`;
  }
  const combo = [...magic.pairs, ...magic.triples].find((x) => x.key === a.key);
  return combo ? html`<a href=${`/combo/${combo.key}`} data-combo=${combo.key}>${combo.name}</a>, fused` : html`${a.colors.join(' + ')}, fused`;
}

/** @typedef {{ ability: string, day: string, approx: boolean, note: string }} Draft */

/**
 * The link the server writes for an ability: its name, unless a link by that name would find a
 * different note (a shorter path with the same file name wins), then its full path.
 * @param {Ability} a @param {NoteMap} notesById
 */
function linkFor(a, notesById) {
  const name = a.title.toLowerCase();
  const found = [...notesById.keys()].filter((id) => id.split('/').pop()?.toLowerCase() === name).sort((x, y) => x.length - y.length || x.localeCompare(y))[0];
  return found === a.id ? a.title : a.id;
}

/** @type {DraftBook<PersonAbility | null, Draft>} */
const forms = new DraftBook('ability', d =>
  (d.day ? (d.approx ? '~' : '') + 'Day ' + d.day + ': ' : '') + '[[' + d.ability + ']] ' + d.note);

/** An ability just made for someone, waiting for their page to open with it picked. @type {{ person: string, ability: string } | null} */
let made = null;
/** @param {string} person @param {string} ability */
export const offerAbility = (person, ability) => { made = { person, ability }; };

/** @param {Person} person @param {Ability} a */
const planned = (person, a) => a.colors.length && a.colors.every(c => person.colors.includes(c));

/** @param {Magic} magic @param {Person} person @param {PersonAbility | null} entry @returns {Draft} */
function fields(magic, person, entry) {
  if (entry) return { ability: entry.id ?? '', day: entry.day === null ? '' : String(entry.day), approx: entry.approx, note: entry.note };
  return { ability: magic.abilities.find(a => planned(person, a))?.id ?? '', day: '', approx: false, note: '' };
}

/**
 * The add-or-change form.
 * @param {{ person: Person, magic: Magic, notesById:NoteMap, session: import('./drafts.js').Draft<PersonAbility | null, Draft>, onDone: () => void }} props
 */
function AbilityForm({ person, magic, notesById, session, onDone }) {
  // Abilities that only use colors they plan to drink come first: those are the ones they can have.
  const theirs = magic.abilities.filter(a => planned(person, a));
  const others = magic.abilities.filter((a) => !theirs.includes(a));
  const { draft, original, set, close, busy, onKeyDown, submit } = useEntryForm(session, onDone);
  const chosen = magic.abilities.find((a) => a.id === draft.ability);
  const link = useMemo(() => chosen && (original?.id === chosen.id ? original.link : linkFor(chosen, notesById)),
    [chosen, original, notesById]);
  const dayOk = draft.day === '' || /^\d+$/.test(draft.day);

  /** @param {Event} e */
  const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;
  /** @param {Event} e */
  const saveForm = (e) => {
    e.preventDefault();
    return submit((edit, fields) => {
      if (!magic.abilities.some(a => a.id === fields.ability) || (fields.day && !/^\d+$/.test(fields.day))) return;
      const day = fields.day === '' ? null : Number(fields.day);
      return save('/api/ability', {
        id: session.note, ...edit, ability: fields.ability, day, approx: fields.approx && day !== null, note: fields.note,
      }, { draft: session });
    });
  };

  const option = (/** @type {Ability} */ a) => html`<option key=${a.id} value=${a.id}>${a.title}: ${needsWords(magic, a)}</option>`;
  const note = draft.note.replace(/\r\n?|[\n\u2028\u2029]/g, ' ').trim();
  // As the server writes it: after a full stop, unless the note starts with its own comma.
  const tail = original && draft.note === original.note ? original.raw.slice(original.raw.indexOf(']]') + 2)
    : !note ? '' : /^[.,;:](?!\d)/.test(note) ? `${note[0]} ${note.slice(1).trim()}` : `. ${note}`;
  return html`
    <form aria-label="Ability entry" class="adv-form" data-draft=${session.serial} inert=${busy} aria-busy=${String(busy)}
      aria-describedby=${session.issue ? 'issue-' + session.serial : undefined} onSubmit=${saveForm} onKeyDown=${onKeyDown}>
      <${EntryHead} title=${original ? 'Change ability' : 'New ability'} session=${session} was=${original?.raw} />
      <div class="adv-field">
        <label for=${`entry-${session.serial}-ability`}>Ability</label>
        <select id=${`entry-${session.serial}-ability`} value=${draft.ability} onChange=${(/** @type {Event} */ e) => set({ ability: valueOf(e) })}>
          <option value="">Pick an ability</option>
          ${!chosen && draft.ability && html`<option value=${draft.ability}>${draft.ability} (unavailable)</option>`}
          ${theirs.length > 0 && html`<optgroup label="Uses their colors">${theirs.map(option)}</optgroup>`}
          ${others.length > 0 && html`<optgroup label="Other colors">${others.map(option)}</optgroup>`}
        </select>
        ${!original && html`<${NewLink} label="Make a new one" type="Ability" person=${person.id} />`}
      </div>
      <div class="adv-row">
        <label>Day <input type="number" min="0" step="1" inputmode="numeric" placeholder="if known" value=${draft.day} onInput=${(/** @type {Event} */ e) => set({ day: valueOf(e) })} /></label>
        <label class="adv-check"><input type="checkbox" checked=${draft.approx} disabled=${draft.day === ''} onChange=${(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> Roughly</label>
      </div>
      <label class="adv-note">Their own version, if any <input type="text" value=${draft.note} placeholder="How theirs looks or works" onInput=${(/** @type {Event} */ e) => set({ note: valueOf(e) })} /></label>
      ${h(EntryFeedback, { session, title: 'Not saved. They couldn’t use that yet.' })}
      <p class="adv-preview">${chosen && dayOk
        ? html`Writes to ${fileName(session.note)} <code>${original?.raw.match(/^[-*+]\s+/)?.[0] ?? '- '}${draft.day === '' ? '' : `${draft.approx ? '~' : ''}Day ${Number(draft.day)}: `}[[${link}]]${tail}</code>`
        : 'Pick an ability.'}</p>
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled=${!chosen || !dayOk || busy}>${session.pending ? 'Saving…' : original ? 'Save change' : 'Add ability'}</button>
        <button type="button" class="button-plain" onClick=${close}>Cancel</button>
      </div>
    </form>`;
}

/**
 * A character's abilities, listed above their milestones.
 * @param {{ id: string, world: import('../lib/types.js').World, calendar: import('../lib/types.js').Calendar, notesById:NoteMap, anchor?: string }} props
 *   anchor  the id the note's own Abilities heading had, so "On this page" lands here
 */
export function AbilitiesPanel({ id, world, calendar, notesById, anchor }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  // Back from making one for them: open the form with it picked, ready for a day.
  const [offered] = useState(() => {
    const ability = made?.person === id && magic?.abilities.find((a) => a.id === made?.ability)?.id;
    if (made?.person === id) made = null;
    if (!ability || !person || forms.find(id)) return false;
    forms.create(id, null, { ...fields(magic, person, null), ability });
    return true;
  });
  const { panel, session, start, editing, missing, done } = useEntryPanel(forms, id, person?.abilities ?? []);
  const editMode = useEditing(id);
  useEffect(() => {
    const day = offered && panel.current?.querySelector('form input[type="number"]');
    if (day instanceof HTMLElement) day.focus();
  }, []);
  if (!magic || !person) return null;
  const busy = !!session;
  const form = session && h(AbilityForm, { key: session.serial, person, magic, session, onDone: done, notesById });
  /** @param {PersonAbility} a */
  const remove = async (a) => {
    if (!panel.current) return;
    if (a.block && !confirm('Delete this ability and all of its indented notes?')) return;
    const res = await save('/api/ability', { id, action: 'remove', line: a.line, raw: a.raw, block: a.block, section: a.section }, { refreshOnFail: true });
    if (!res.ok) showFailure(res);
  };
  const list = person.abilities;
  // Nothing to show and nothing to add: leave the page as it was.
  if (!anchor && !busy && !list.length && !person.extra.abilities && !editMode) return null;
  // Reading shows just what they can do. Edit mode adds what each one needs and its buttons.
  const reading = !editMode && !session;
  const anchors = eventAnchors('ability', list);
  /** @param {PersonAbility} a */
  const when = a => a.day === null
    ? html`<span class="adv-day">${reading && html`<span class="undated">Undated</span>`}</span>`
    : html`<${StoryDay} day=${a.day} approx=${a.approx} calendar=${calendar} />`;
  /** @param {PersonAbility} a @param {Ability | undefined} ability */
  const name = (a, ability) => ability
    ? html`<a class="ability-name" href=${noteUrl(ability.id)} data-note=${ability.id}>${ability.title}</a>`
    : html`<a class="ability-name wanted" aria-description="Ability note unavailable" href=${noteUrl(a.target)}>${a.name}</a>`;
  return html`
    <section class="refs adv adv-abilities" ref=${panel}>
      ${missing && html`<p class="warning">The original ability moved or changed. Copy your draft before cancelling.</p>
        ${form}`}
      <h2 class="refs-head panel-head" id=${anchor} tabindex="-1">Abilities <span>${list.length || ''}</span></h2>
      ${list.length > 0
        ? html`
          <ol class=${'adv-list' + (reading ? ' ability-rows' : '')}>
            ${list.map((a, i) => {
              const ability = a.id ? magic.abilities.find((x) => x.id === a.id) : undefined;
              return html`
                <li key=${a.line} id=${anchors[i]}>
                  ${editing === a
                    ? form
                    : reading
                      ? html`
                        ${when(a)}
                        <span class="ability-title">${name(a, ability)}${!ability && html` <span class="ability-needs">No ability note yet</span>`}</span>
                        <span class="adv-what">${a.html && html`<span class="ability-own" dangerouslySetInnerHTML=${{ __html: a.html }}></span>`}</span>
                        ${a.notesHtml && html`<div class="adv-notes" dangerouslySetInnerHTML=${{ __html: a.notesHtml }}></div>`}`
                      : html`
                        ${when(a)}
                        <span class="adv-what">
                          ${name(a, ability)} <span class="ability-needs">${ability ? html`<${Needs} magic=${magic} ability=${ability} />` : 'No ability note yet'}</span>
                          ${a.html && html`<span class="ability-own" dangerouslySetInnerHTML=${{ __html: a.html }}></span>`}
                        </span>
                        ${editMode && !busy && html`
                          <span class="bullet-tools">
                            ${ability && html`<button type="button" class="bullet-tool" data-entry-edit=${a.line} onClick=${() => start(a, fields(magic, person, a))}>Edit</button>`}
                            <button type="button" class="bullet-tool" onClick=${() => remove(a)}>Delete</button>
                          </span>`}
                        ${a.notesHtml && html`<div class="adv-notes" dangerouslySetInnerHTML=${{ __html: a.notesHtml }}></div>`}`}
                </li>`;
            })}
          </ol>`
        : (!reading || !person.extra.abilities) && html`<p class="none">No abilities yet.</p>`}
      ${person.extra.abilities && html`<div class="adv-extra" dangerouslySetInnerHTML=${{ __html: person.extra.abilities }}></div>`}
      ${(editMode || session) && (magic.abilities.length || (session && !session.target)
        ? (session && !session.target)
          ? form
          : !busy && html`<button type="button" class="bullet-add" onClick=${() => start(null, fields(magic, person, null))}>+ Add an ability</button>`
        : html`<${NewLink} label="Make their first ability" type="Ability" person=${id} />`)}
    </section>`;
}
