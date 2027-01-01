// Abilities and their dated links. The server checks each choice against the ladder.
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Alert, Badge, Button, Fieldset, Icon, plus, Select, Text, TextField } from './entis/index.js';
import { Entries, Entry, Html, NewLink, Section, StoryDay } from './components.js';
import { DraftBook } from './drafts.js';
import { DayFields, DeleteButton, EntryBox, useEntryForm, useEntryPanel, valueOf } from './entry-form.js';
import { save, showFailure } from './data.js';
import { noteUrl } from './shared.js';
import { eventAnchors } from './calendar.js';
import { useAskedToAdd, useEditing } from './edit-mode.js';
import { AbilitySummary, GrowthNow, HowLearned, LearnedAt, Notes, ProgressForm, ProgressList, progressFields, progressForms } from './ability-parts.js';
import { Needs } from './world-components.js';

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
  const form = useEntryForm(session, onDone);
  const { draft, original, set, submit } = form;
  const chosen = magic.abilities.find((a) => a.id === draft.ability);
  const kept = original?.id && !choice.has(original.id) ? magic.abilities.find((a) => a.id === original.id) : undefined;
  const dayOk = draft.day === '' || /^\d+$/.test(draft.day);
  const picked = chosen && choice.get(chosen.id);
  const early = picked?.from != null && /^\d+$/.test(draft.day) && Number(draft.day) < picked.from;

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
  const fromWho = draft.way === 'taught' || draft.way === 'heard';
  const waited = /^\d+$/.test(draft.tried) && /^\d+$/.test(draft.day) ? Number(draft.day) - Number(draft.tried) : 0;
  return (
    <EntryBox label="Ability entry" title={original ? 'Change ability' : 'New ability'} session={session} was={original?.raw} form={form} send={saveForm}
      sendLabel={original ? 'Save change' : 'Add ability'} refused="Not saved. They couldn’t use that yet." ready={!!chosen && dayOk} missing={!chosen && 'Pick an ability.'}>
      <div class="entry-row">
        <Select label="Ability" value={draft.ability} onChange={(/** @type {Event} */ e) => set({ ability: valueOf(e) })}>
          <option value="">Pick an ability</option>
          {!chosen && draft.ability && <option value={draft.ability}>{draft.ability} (unavailable)</option>}
          {kept && <optgroup label="Already listed">{option(kept)}</optgroup>}
          {usable.length > 0 && <optgroup label="Can use now">{usable.map(option)}</optgroup>}
          {later.length > 0 && <optgroup label="Eligible in future">{later.map(option)}</optgroup>}
        </Select>
        {!original && <NewLink label="Make a new one" type="Ability" person={person.id} />}
      </div>
      {chosen && <Text kind="note" className="ability-when">Drank {drank.join(' · ')}{picked?.from != null ? <> · could use it from Day {picked.from}</> : picked?.blocked ? ` · can’t use it yet: ${picked.blocked}` : ''}.</Text>}
      <DayFields day={draft.day} approx={draft.approx} optional placeholder="if known" set={set} />
      <TextField label="Their own version, if any" value={draft.note} placeholder="How theirs looks or works" onChange={(/** @type {Event} */ e) => set({ note: valueOf(e) })} />
      <Fieldset legend="How they learned it" hint="Optional">
        <div class="entry-row">
          <Select label="How they learned it" hideLabel value={draft.way} onChange={(/** @type {Event} */ e) => set({ way: /** @type {Draft['way']} */ (valueOf(e)) })}
            options={WAYS.map(([value, label]) => ({ value, label }))} />
          {fromWho && (<Select label={draft.way === 'taught' ? 'Taught by' : 'Heard of'} value={draft.who} onChange={(/** @type {Event} */ e) => set({ who: valueOf(e) })} options={[
            { value: '', label: draft.way === 'taught' ? 'Someone' : 'Someone using it' },
            ...magic.people.filter((p) => p.id !== person.id).map((p) => ({ value: p.id, label: p.title })),
            ...(original?.learnedHow?.who && !magic.people.some((p) => p.id === original.learnedHow?.who?.id)
              ? [{ value: original.learnedHow.who.id ?? original.learnedHow.who.link, label: original.learnedHow.who.name + (original.learnedHow.who.id ? '' : ' (no note yet)') }] : []),
          ]} />)}
        </div>
        <DayFields label="First tried on" roughly="About then" day={draft.tried} approx={draft.triedApprox} optional placeholder="day"
          set={(c) => set({ ...(c.day !== undefined ? { tried: c.day } : {}), ...(c.approx !== undefined ? { triedApprox: c.approx } : {}) })}>
          {waited > 0 && <Text kind="note">{waited} days before it worked</Text>}</DayFields>
        <TextField label="How it went" value={draft.how} placeholder="Three nights of practice first" onChange={(/** @type {Event} */ e) => set({ how: valueOf(e) })} />
      </Fieldset>
      {early && <Alert tone="warning" role="status">Day {Number(draft.day)} is before Day {picked?.from}, the first day they could use it.</Alert>}
    </EntryBox>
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
    const first = panel.current?.querySelector('a[href^="/new"]');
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
  /** Their own version of it, how they came to it, and how far along they are.
   * @param {Person['abilities'][number]} a @param {Ability | undefined} ability */
  const about = (a, ability) => <>
    {a.html && <Text className="ability-own"><strong>{person.title}’s version:</strong> <Html html={a.html} /></Text>}
    {ability && <HowLearned how={a.learnedHow} day={a.day} />}
    {ability && <GrowthNow growth={a.growth} level={a.level} since={a.since} />}
    {ability && <LearnedAt learned={a.learnedAt} />}
    {a.notesHtml && <Notes html={a.notesHtml} />}
  </>;
  /** Their progress notes on an ability, with Edit and Delete on each in edit mode, and the form
   * in place of the one being changed. @param {PersonAbility} a @param {Ability} ability */
  const progressRows = (a, ability) => (<ProgressList progress={a.progress} calendar={calendar} row={(p) => ({
    form: progressAt === a && changing?.raw === p.raw && !changed ? progressForm(a, ability) : null,
    tools: editMode && !busy && (<span class="entry-tools">
      <Button size="sm" variant="ghost" onClick={() => setProgress(progressForms.find(id) ?? progressForms.create(id, { ...a, editing: p }, progressFields(p)))}>Edit</Button>
      <DeleteButton ask={p.block && 'Delete this progress note and the notes indented under it?'} onDelete={() => removeProgress(a, p)} />
    </span>),
  })} />);
  /** @param {PersonAbility} a @param {import('../lib/types.js').AbilityProgress} p */
  const removeProgress = async (a, p) => {
    const res = await save('/api/ability-progress', { id, action: 'remove', raw: a.raw, section: a.section, line: a.line, progress: { raw: p.raw, block: p.block } }, { refreshOnFail: true });
    if (!res.ok) showFailure(res);
  };
  /** @param {PersonAbility} a @param {Ability | undefined} ability */
  const name = (a, ability) => ability
    ? <a class="ability-name" href={noteUrl(ability.id)} data-note={ability.id}>{ability.title}</a>
    : <a class="ability-name wl wanted" aria-description="Ability note unavailable" href={noteUrl(a.target)}>{a.name}</a>;
  /** @param {Person['abilities'][number]} a @param {number} i */
  const row = (a, i) => {
    const ability = a.id ? magic.abilities.find((x) => x.id === a.id) : undefined;
    if (editing === a) return <div class="entry" id={anchors[i]} data-entry="">{form}</div>;
    return (<Entry id={anchors[i]} title={name(a, ability)} colors={ability?.colors}
      text={<>{ability && <AbilitySummary ability={ability} />}
        {(!reading || !ability) && <span class="ability-needs">{ability ? <Needs ability={ability} /> : 'No ability note yet'}</span>}</>}
      actions={<>{a.day !== null ? <StoryDay day={a.day} approx={a.approx} calendar={calendar} /> : reading && <Badge>Undated</Badge>}
        {editMode && !busy && (<span class="entry-tools">
          {ability && <Button size="sm" variant="ghost" data-entry-edit={a.line} onClick={() => start(a, fields(a))}>Edit</Button>}
          {ability && <Button size="sm" variant="ghost" onClick={() => setProgress(progressForms.find(id) ?? progressForms.create(id, { ...a, editing: null }, progressFields(null)))}>Add progress</Button>}
          <DeleteButton ask={a.block && 'Delete this ability and all of its indented notes?'} onDelete={() => remove(a)} />
        </span>)}</>}>
      {about(a, ability)}{ability && progressRows(a, ability)}{progressAt === a && ability && !changing && progressForm(a, ability)}</Entry>);
  };
  return (
    <div ref={panel}><Section id={anchor} title="Abilities" lead={list.length || undefined}>
      {missing && <><Alert tone="warning">The original ability moved or changed. Copy your draft before cancelling.</Alert>{form}</>}
      {lost && progress?.target && lostAbility && <><Alert tone="warning">{changing ? 'The progress note you were changing' : 'The ability this note was for'} moved or changed. Copy your draft before cancelling.</Alert>
        {progressForm(progress.target, lostAbility)}</>}
      {list.length > 0
        ? <Entries label="Abilities" class="ability-rows">{list.map(row)}</Entries>
        : (!reading || !person.extra.abilities) && <Text kind="note">No abilities yet.</Text>}
      {person.extra.abilities && <div class="gu-prose adv-extra" dangerouslySetInnerHTML={{ __html: person.extra.abilities }}></div>}
      {(world.canEdit || session) && (magic.abilities.length || (session && !session.target)
        ? (session && !session.target)
          ? form
          : !busy && (<div class="buttons entry-add"><Button size="sm" variant="secondary" icon={<Icon of={plus} />} onClick={() => start(null, fields(null))}>Add an ability</Button></div>)
        : <div class="buttons"><NewLink label="Make their first ability" type="Ability" person={id} /></div>)}
    </Section></div>
  );
}
