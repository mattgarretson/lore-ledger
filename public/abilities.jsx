// Abilities and their dated links. The server checks each choice against the ladder.
import { h } from 'preact';
import { ColorChip, NewLink, StoryDay } from './components.js';
import { useEffect, useState } from 'preact/hooks';
import { DraftBook } from './drafts.js';
import { EntryFeedback, EntryHead, useEntryForm, useEntryPanel } from './entry-form.js';
import { save, showFailure } from './data.js';
import { noteUrl } from './shared.js';
import { eventAnchors } from './calendar.js';
import { useAskedToAdd, useEditing } from './edit-mode.js';
import { AbilitySummary, GrowthNow, HowLearned, LearnedAt, ProgressForm, ProgressList, progressFields, progressForms } from './ability-parts.js';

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
  return `fused, ${combo ? `${combo.name} (${a.colors.join('/')})` : a.colors.join('/')}`;
}

/** What an ability needs, with color chips and a link to the combo. @param {{ magic: Magic, ability: Ability }} props */
function Needs({ magic, ability: a }) {
  const first = a.colors[0];
  if (!first) return <>No colors listed yet</>;
  if (a.needs === 'solo') return <><ColorChip magic={magic} name={first} /> alone</>;
  if (a.needs === 'seasoning') {
    const lead = a.ledBy ?? first;
    const other = a.colors.find((c) => c !== lead);
    // Its note may list only one color; that's warned about on the note, and must not break the panel.
    return other ? <><ColorChip magic={magic} name={lead} /> leading, seasoned with <ColorChip magic={magic} name={other} /></> : <><ColorChip magic={magic} name={lead} /> leading, seasoned with a second color not listed yet</>;
  }
  const combo = [...magic.pairs, ...magic.triples].find((x) => x.key === a.key);
  const colors = a.colors.map((c, i) => <>{i ? '/' : ''}<ColorChip magic={magic} name={c} /></>);
  return combo ? <>Fused, <a href={`/combo/${combo.key}`} data-combo={combo.key}>{combo.name}</a> ({colors})</> : <>Fused, {colors}</>;
}

/**
 * `way`, `who`, `tried`, `triedApprox` and `how` are how they learned it: the "Learned:" note under it.
 * @typedef {{ ability: string, day: string, approx: boolean, note: string, way: '' | import('../lib/noteshape.js').LearnedWay, who: string, tried: string, triedApprox: boolean, how: string }} Draft
 */

/** The ways to learn an ability, as the form offers them. @type {[Draft['way'], string][]} */
const WAYS = [['', 'Not written'], ['taught', 'Taught by someone'], ['alone', 'Worked it out alone'], ['heard', 'Worked it out after hearing of someone using it'], ['other', 'Some other way']];

/** @type {DraftBook<PersonAbility | null, Draft>} */
const forms = new DraftBook('ability', d =>
  (d.day ? (d.approx ? '~' : '') + 'Day ' + d.day + ': ' : '') + '[[' + d.ability + ']] ' + d.note);

/** An ability just made for someone, waiting for their page to open with it picked. @type {{ person: string, ability: string } | null} */
let made = null;
/** @param {string} person @param {string} ability */
export const offerAbility = (person, ability) => { made = { person, ability }; };

/** @param {PersonAbility | null} entry @returns {Draft} */
function fields(entry) {
  const how = entry?.learnedHow;
  const learned = {
    way: how?.way ?? /** @type {Draft['way']} */ (''), who: how?.who ? how.who.id ?? how.who.link : '', tried: how?.firstTried === null || !how ? '' : String(how.firstTried),
    triedApprox: how?.approx ?? false, how: how?.note ?? '',
  };
  if (entry) return { ability: entry.id ?? '', day: entry.day === null ? '' : String(entry.day), approx: entry.approx, note: entry.note, ...learned };
  return { ability: '', day: '', approx: false, note: '', ...learned };
}

/** The same, for where a form's own fields would hide the name. */
const fieldsFor = fields;

/** How they learned it, as the server takes it: null when nothing is written.
 * @param {Draft} d @returns {import('../lib/types.js').LearnedAsk | null} */
function learnedOf(d) {
  const tried = /^\d+$/.test(d.tried) ? Number(d.tried) : null;
  if (!d.way && tried === null && !d.how.trim()) return null;
  const way = d.way || 'other';
  return { way, who: (way === 'taught' || way === 'heard') && d.who ? d.who : null, firstTried: tried, approx: d.triedApprox && tried !== null, note: d.how };
}

/**
 * The add-or-change form.
 * @param {{ person: Person, magic: Magic, session: import('./drafts.js').Draft<PersonAbility | null, Draft>, onDone: () => void }} props
 */
function AbilityForm({ person, magic, session, onDone }) {
  // Only abilities in their colors are offered: the ones they can use now, then the ones they
  // can't yet (greyed out, with why). One they already list stays, so editing it still works.
  // One they already list isn't offered again: how it changed goes under that one instead.
  const listed = new Set(person.abilities.flatMap((a) => a.id && a.id !== session.target?.id ? [a.id] : []));
  const choice = new Map(person.choices.filter((c) => !listed.has(c.id)).map((c) => [c.id, c]));
  const usable = magic.abilities.filter((a) => choice.get(a.id)?.blocked === null);
  const later = magic.abilities.filter((a) => typeof choice.get(a.id)?.blocked === 'string');
  const { draft, original, set, close, busy, onKeyDown, submit } = useEntryForm(session, onDone);
  const chosen = magic.abilities.find((a) => a.id === draft.ability);
  const kept = original?.id && !choice.has(original.id) ? magic.abilities.find((a) => a.id === original.id) : undefined;
  const dayOk = draft.day === '' || /^\d+$/.test(draft.day);
  const picked = chosen && choice.get(chosen.id);
  const early = picked?.from != null && /^\d+$/.test(draft.day) && Number(draft.day) < picked.from;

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
        // The Learned note as the page saw it, so a change made elsewhere isn't overwritten. Left
        // alone unless this form changed it, so wording the form can't show is never lost.
        ...(original && JSON.stringify(learnedOf(fields)) === JSON.stringify(learnedOf(fieldsFor(original)))
          ? {} : { learned: learnedOf(fields), learnedWas: original?.learnedHow?.raw }),
      }, { draft: session });
    });
  };

  const option = (/** @type {Ability} */ a) => {
    const why = choice.get(a.id)?.blocked;
    return <option key={a.id} value={a.id} disabled={typeof why === 'string' && a.id !== original?.id}>{a.title}: {needsWords(magic, a)}{why ? ` (${why})` : ''}</option>;
  };
  // When they drank each of its colors, so there's no looking it up elsewhere.
  const drank = chosen ? chosen.colors.map((c) => {
    const held = person.now.colors.find((x) => x.name === c);
    return held?.drankOn != null ? `${c} on Day ${held.drankOn}` : `${c} not yet`;
  }) : [];
  return (
    <form aria-label="Ability entry" class="adv-form" data-draft={session.serial} inert={busy} aria-busy={busy}
      aria-describedby={session.issue ? 'issue-' + session.serial : undefined} onSubmit={saveForm} onKeyDown={onKeyDown}>
      <EntryHead title={original ? 'Change ability' : 'New ability'} session={session} was={original?.raw} />
      <div class="adv-field">
        <label for={`entry-${session.serial}-ability`}>Ability</label>
        <select id={`entry-${session.serial}-ability`} value={draft.ability} onChange={(/** @type {Event} */ e) => set({ ability: valueOf(e) })}>
          <option value="">Pick an ability</option>
          {!chosen && draft.ability && <option value={draft.ability}>{draft.ability} (unavailable)</option>}
          {kept && <optgroup label="Already listed">{option(kept)}</optgroup>}
          {usable.length > 0 && <optgroup label="Can use now">{usable.map(option)}</optgroup>}
          {later.length > 0 && <optgroup label="Eligible in future">{later.map(option)}</optgroup>}
        </select>
        {!original && <NewLink label="Make a new one" type="Ability" person={person.id} />}
      </div>
      {chosen && <p class="hub-sub ability-when">Drank {drank.join(' · ')}{picked?.from != null ? <> · could use it from Day {picked.from}</> : picked?.blocked ? ` · can’t use it yet: ${picked.blocked}` : ''}.</p>}
      <div class="adv-row">
        <label>Day <input type="number" min="0" step="1" inputmode="numeric" placeholder="if known" value={draft.day} onInput={(/** @type {Event} */ e) => set({ day: valueOf(e) })} /></label>
        <label class="adv-check"><input type="checkbox" checked={draft.approx} disabled={draft.day === ''} onChange={(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> Roughly</label>
      </div>
      <label class="adv-note">Their own version, if any <input type="text" value={draft.note} placeholder="How theirs looks or works" onInput={(/** @type {Event} */ e) => set({ note: valueOf(e) })} /></label>
      <fieldset class="adv-learned"><legend>How they learned it <small>Optional</small></legend>
        <div class="adv-row">
          <select aria-label="How they learned it" value={draft.way} onChange={(/** @type {Event} */ e) => set({ way: /** @type {Draft['way']} */ (valueOf(e)) })}>
            {WAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {(draft.way === 'taught' || draft.way === 'heard') && (<label>{draft.way === 'taught' ? 'Taught by' : 'Heard of'} <select value={draft.who} onChange={(/** @type {Event} */ e) => set({ who: valueOf(e) })}>
            <option value="">{draft.way === 'taught' ? 'Someone' : 'Someone using it'}</option>
            {magic.people.filter((p) => p.id !== person.id).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            {original?.learnedHow?.who && !magic.people.some((p) => p.id === original.learnedHow?.who?.id) && <option value={original.learnedHow.who.id ?? original.learnedHow.who.link}>{original.learnedHow.who.name}{original.learnedHow.who.id ? '' : ' (no note yet)'}</option>}
          </select></label>)}
        </div>
        <div class="adv-row">
          <label>First tried on <input type="number" min="0" step="1" inputmode="numeric" placeholder="day" value={draft.tried} onInput={(/** @type {Event} */ e) => set({ tried: valueOf(e) })} /></label>
          <label class="adv-check"><input type="checkbox" checked={draft.triedApprox} disabled={draft.tried === ''} onChange={(/** @type {Event} */ e) => set({ triedApprox: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> About then</label>
          {/^\d+$/.test(draft.tried) && /^\d+$/.test(draft.day) && Number(draft.day) > Number(draft.tried) && <span class="hub-sub">{Number(draft.day) - Number(draft.tried)} days before it worked</span>}
        </div>
        <label class="adv-note">How it went <input type="text" value={draft.how} placeholder="Three nights of practice first" onInput={(/** @type {Event} */ e) => set({ how: valueOf(e) })} /></label>
      </fieldset>
      {early && <p class="new-hint is-problem" role="status">Day {Number(draft.day)} is before Day {picked?.from}, the first day they could use it.</p>}
      {h(EntryFeedback, { session, title: 'Not saved. They couldn’t use that yet.' })}
      {!chosen && <p class="adv-preview">Pick an ability.</p>}
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled={!chosen || !dayOk || busy}>{session.pending ? 'Saving…' : original ? 'Save change' : 'Add ability'}</button>
        <button type="button" class="button-plain" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}

/**
 * A character's abilities, listed above their milestones.
 * @param {{ id: string, world: import('../lib/types.js').World, calendar: import('../lib/types.js').Calendar, anchor?: string }} props
 *   anchor  the id the note's own Abilities heading had, so "On this page" lands here
 */
export function AbilitiesPanel({ id, world, calendar, anchor }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  // Back from making one for them: open the form with it picked, ready for a day.
  const [offered] = useState(() => {
    const ability = made?.person === id && magic?.abilities.find((a) => a.id === made?.ability)?.id;
    if (made?.person === id) made = null;
    if (!ability || !person || forms.find(id)) return false;
    forms.create(id, null, { ...fields(null), ability });
    return true;
  });
  const { panel, session, start, editing, missing, done } = useEntryPanel(forms, id, person?.abilities ?? []);
  // One progress note at a time, under the ability it's for.
  const [progressHeld, setProgress] = useState(() => progressForms.find(id));
  const progress = progressHeld?.open ? progressHeld : undefined;
  const editMode = useEditing(id);
  useAskedToAdd(id, 'ability', () => {
    const field = panel.current?.querySelector('form select, form input');
    const first = panel.current?.querySelector('.new-link');
    if (field instanceof HTMLElement) field.focus();
    // With no ability notes at all there's nothing to pick, so it goes straight to writing one.
    else if (!magic?.abilities.length && first instanceof HTMLElement) first.click();
    else start(null, fields(null));
  });
  useEffect(() => {
    const day = offered && panel.current?.querySelector('form input[type="number"]');
    if (day instanceof HTMLElement) day.focus();
  }, []);
  if (!magic || !person) return null;
  const busy = !!session || !!progress;
  const form = session && h(AbilityForm, { key: session.serial, person, magic, session, onDone: done });
  /** @param {PersonAbility} a */
  const remove = async (a) => {
    if (!panel.current) return;
    if (a.block && !confirm('Delete this ability and all of its indented notes?')) return;
    const res = await save('/api/ability', { id, action: 'remove', line: a.line, raw: a.raw, block: a.block, section: a.section }, { refreshOnFail: true });
    if (!res.ok) showFailure(res);
  };
  const list = person.abilities;
  const progressFor = progress?.target && list.filter((a) => a.raw === progress.target?.raw && a.section === progress.target?.section);
  const progressAt = progressFor?.length === 1 ? progressFor[0] : undefined;
  // Changing a note: it has to still be under that ability, as the page showed it.
  const changing = progress?.target?.editing;
  const changingNote = changing && progressAt?.progress.filter((p) => p.raw === changing.raw);
  const changed = changing && changingNote?.length !== 1;
  /** @param {PersonAbility} a @param {Ability} ability */
  const progressForm = (a, ability) => progress && h(ProgressForm, { key: progress.serial, id, ability, entry: a, session: progress, onDone: () => setProgress(undefined) });
  const lost = progress && (!progressAt || changed);
  const lostAbility = lost && magic.abilities.find((x) => x.id === progress?.target?.id);
  // Nothing to show and nothing to add: leave the page as it was.
  if (!anchor && !busy && !list.length && !person.extra.abilities && !world.canEdit) return null;
  // Reading shows just what they can do. Edit mode adds what each one needs and its buttons. One
  // more can be added either way.
  const reading = !editMode && !session && !progress;
  const anchors = eventAnchors('ability', list);
  /** @param {PersonAbility} a */
  const when = a => a.day === null
    ? <span class="adv-day">{reading && <span class="undated">Undated</span>}</span>
    : <StoryDay day={a.day} approx={a.approx} calendar={calendar} />;
  /** What the ability does, their own version of it, and how far along they are.
   * @param {PersonAbility} a @param {Ability | undefined} ability */
  const about = (a, ability) => <>
    {ability && h(AbilitySummary, { ability })}
    {a.html && <span class="ability-own"><span class="own-label">{person.title}’s version:</span> <span dangerouslySetInnerHTML={{ __html: a.html }}></span></span>}
    {ability && h(HowLearned, { how: a.learnedHow, day: a.day })}
    {ability && h(GrowthNow, { growth: a.growth, level: a.level, since: a.since })}
    {ability && h(LearnedAt, { learned: a.learnedAt })}
  </>;
  /** Their progress notes on an ability, with Edit and Delete on each in edit mode, and the form
   * in place of the one being changed. @param {PersonAbility} a @param {Ability} ability */
  const progressRows = (a, ability) => a.progress.length > 0 && (<div class="adv-progress">{h(ProgressList, {
    progress: a.progress, calendar,
    row: (p) => ({
      form: progressAt === a && changing?.raw === p.raw && !changed ? progressForm(a, ability) : null,
      tools: editMode && !busy && (<span class="bullet-tools">
        <button type="button" class="bullet-tool" onClick={() => setProgress(progressForms.find(id) ?? progressForms.create(id, { ...a, editing: p }, progressFields(p)))}>Edit</button>
        <button type="button" class="bullet-tool" onClick={() => removeProgress(a, p)}>Delete</button>
      </span>),
    }),
  })}</div>);
  /** @param {PersonAbility} a @param {import('../lib/types.js').AbilityProgress} p */
  const removeProgress = async (a, p) => {
    if (p.block && !confirm('Delete this progress note and the notes indented under it?')) return;
    const res = await save('/api/ability-progress', { id, action: 'remove', raw: a.raw, section: a.section, line: a.line, progress: { raw: p.raw, block: p.block } }, { refreshOnFail: true });
    if (!res.ok) showFailure(res);
  };
  /** @param {PersonAbility} a @param {Ability | undefined} ability */
  const name = (a, ability) => ability
    ? <a class="ability-name" href={noteUrl(ability.id)} data-note={ability.id}>{ability.title}</a>
    : <a class="ability-name wanted" aria-description="Ability note unavailable" href={noteUrl(a.target)}>{a.name}</a>;
  return (
    <section class="refs adv adv-abilities" ref={panel}>
      {missing && <><p class="warning">The original ability moved or changed. Copy your draft before cancelling.</p>
        {form}</>}
      {lost && progress?.target && lostAbility && <><p class="warning">{changing ? 'The progress note you were changing' : 'The ability this note was for'} moved or changed. Copy your draft before cancelling.</p>
        {progressForm(progress.target, lostAbility)}</>}
      <h2 class="refs-head panel-head" id={anchor} tabindex={-1}>Abilities <span>{list.length || ''}</span></h2>
      {list.length > 0
        ? (
          <ol class={'adv-list' + (reading ? ' ability-rows' : '')}>
            {list.map((a, i) => {
              const ability = a.id ? magic.abilities.find((x) => x.id === a.id) : undefined;
              return (
                <li key={a.line} id={anchors[i]}>
                  {editing === a
                    ? form
                    : reading
                      ? <>
                        {when(a)}
                        <span class="ability-title">{name(a, ability)}{!ability && <> <span class="ability-needs">No ability note yet</span></>}</span>
                        <span class="adv-what">{about(a, ability)}</span>
                        {a.notesHtml && <div class="adv-notes" dangerouslySetInnerHTML={{ __html: a.notesHtml }}></div>}
                        {ability && progressRows(a, ability)}
                      </>
                      : <>
                        {when(a)}
                        <span class="adv-what">
                          {name(a, ability)} <span class="ability-needs">{ability ? <Needs magic={magic} ability={ability} /> : 'No ability note yet'}</span>
                          {about(a, ability)}
                        </span>
                        {editMode && !busy && (
                          <span class="bullet-tools">
                            {ability && <button type="button" class="bullet-tool" data-entry-edit={a.line} onClick={() => start(a, fields(a))}>Edit</button>}
                            {ability && <button type="button" class="bullet-tool" onClick={() => setProgress(progressForms.find(id) ?? progressForms.create(id, { ...a, editing: null }, progressFields(null)))}>Add progress</button>}
                            <button type="button" class="bullet-tool" onClick={() => remove(a)}>Delete</button>
                          </span>
                        )}
                        {a.notesHtml && <div class="adv-notes" dangerouslySetInnerHTML={{ __html: a.notesHtml }}></div>}
                        {ability && progressRows(a, ability)}
                        {progressAt === a && ability && !changing && progressForm(a, ability)}
                      </>}
                </li>
              );
            })}
          </ol>
        )
        : (!reading || !person.extra.abilities) && <p class="none">No abilities yet.</p>}
      {person.extra.abilities && <div class="adv-extra" dangerouslySetInnerHTML={{ __html: person.extra.abilities }}></div>}
      {(world.canEdit || session) && (magic.abilities.length || (session && !session.target)
        ? (session && !session.target)
          ? form
          : !busy && <button type="button" class="bullet-add" onClick={() => start(null, fields(null))}>+ Add an ability</button>
        : <NewLink label="Make their first ability" type="Ability" person={id} />)}
    </section>
  );
}
