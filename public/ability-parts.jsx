// What an ability note says about itself besides what it does (its Effects, Growth and
// Limitations), how far along someone is with it, and the forms that add to either.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Badge, Button, DescriptionList, Icon, plus, Select, Text, TextField, Timeline } from './entis/index.js';
import { Html, Section, StoryDay } from './components.js';
import { save } from './data.js';
import { DraftBook } from './drafts.js';
import { DayFields, EntryBox, useEntryForm, valueOf } from './entry-form.js';
import { noteUrl } from './shared.js';

/** @typedef {import('../lib/types.js').Ability} Ability */
/** @typedef {import('../lib/types.js').GrowthNow} Growth */
/** @typedef {import('../lib/types.js').GrowthStep} GrowthStep */
/** @typedef {import('../lib/types.js').PartLine} PartLine */
/** @typedef {import('../lib/types.js').PersonAbility} PersonAbility */
/** @typedef {import('../lib/noteshape.js').AbilityPart} AbilityPart */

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
  const cando = (g) => g.stage?.html ? <Html html={g.stage.html} />
    : g.level === null ? (g.color ? `${g.color} isn’t drunk yet.` : 'No skill written yet.') : 'Nothing written for this level yet.';
  return (<DescriptionList className="ability-growth" items={[
    ...(showSkill ? [{ term: 'Skill', value: `~${level}%${since === null ? '' : `, as of Day ${since}`}` }] : []),
    ...(own ? [{ term: 'Can do now', value: cando(own) }] : []),
    ...colors.map((g) => ({ term: `With ${g.color}${g.level === null ? '' : ` at ~${g.level}%`}`, value: cando(g) })),
  ]} />);
}

/**
 * How someone came to an ability: the way, who from, how long from the first try, and how it went.
 * @param {{ how: import('../lib/types.js').LearnedHow | null, day: number | null }} props  day: when it worked
 */
export function HowLearned({ how, day }) {
  if (!how) return null;
  const who = how.who && (how.who.id
    ? <a class="gu-link" href={noteUrl(how.who.id)} data-note={how.who.id}>{how.who.name}</a>
    : <a class="wl wanted" href={noteUrl(how.who.target)}>{how.who.name}</a>);
  const way = how.way === 'taught' ? <>Taught{who ? <> by {who}</> : ''}.</>
    : how.way === 'alone' ? 'Worked it out alone.'
    : how.way === 'heard' ? <>Worked it out after hearing of {who || 'someone'} using it.</> : '';
  const days = how.firstTried !== null && day !== null && day > how.firstTried ? day - how.firstTried : null;
  const tried = how.firstTried === null ? '' : `First tried ${how.approx ? '~' : ''}Day ${how.firstTried}${days ? `, ${days} ${days === 1 ? 'day' : 'days'} before it worked` : ''}.`;
  return <><Text className="ability-how"><strong>Learned:</strong> {way} {tried} {how.html && <Html html={how.html} />}</Text>
    {how.notesHtml && <Notes html={how.notesHtml} />}</>;
}

/** What's indented under an entry in someone's note. @param {{ html: string }} props */
export const Notes = ({ html }) => <div class="gu-prose entry-notes" dangerouslySetInnerHTML={{ __html: html }}></div>;

/** What an ability does, in short, for lists that don't show its whole note. @param {{ ability: Ability }} props */
export const AbilitySummary = ({ ability }) => ability.summary
  ? <Html class="ability-summary" html={ability.summary} /> : null;

/** Their level in its colors when they learned it. @param {{ learned: import('../lib/types.js').LearnedAt[] }} props */
export function LearnedAt({ learned }) {
  return learned.length ? <Text kind="note">Learned at {learnedWords(learned)}</Text> : null;
}

/**
 * Someone's dated notes on how their version has come along, each with what's indented under it.
 * On a page that can change them, `row` draws a note's buttons, or the form changing it instead.
 * @param {{ progress: AbilityProgress[], calendar: import('../lib/types.js').Calendar,
 *   row?: (p: AbilityProgress) => { tools: import('preact').ComponentChildren, form: import('preact').ComponentChildren } }} props
 */
export function ProgressList({ progress, calendar, row }) {
  if (!progress.length) return null;
  return (<Timeline className="ability-progress" variant="compact" label="How it came along" events={progress.map((p) => {
    const own = row?.(p);
    return { id: String(p.line), title: <span class="entry-line">
      <StoryDay day={p.day} approx={p.approx} calendar={calendar} />
      {p.level !== null && <Badge>skill {p.softCap ? 'at soft cap' : `~${p.level}%`}</Badge>}
      {!own?.form && own?.tools}</span>,
    detail: own?.form || (p.html || p.notesHtml ? <>{p.html && <Text><Html html={p.html} /></Text>}{p.notesHtml && <Notes html={p.notesHtml} />}</> : undefined) };
  })} />);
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
  const form = useEntryForm(session, onDone);
  const { draft, set, submit } = form;
  const line = asLine(draft, ability);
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
  const kinds = `part-${session.serial}-kinds`;
  return (
    <EntryBox label={title} title={title} session={session} form={form} send={send} sendLabel="Add it" refused="Not saved." ready={ready(line)}
      missing={!ready(line) && (draft.part === 'Effects' && !draft.kind.trim() ? 'Say what kind of effect it is.' : draft.part === 'Growth' && draft.stage === 'around' && !draft.percent ? 'Give the stage a level.' : 'Write what it says.')}>
      {draft.part === 'Effects' && <><TextField label="Kind" {...{ list: kinds }} value={draft.kind} placeholder="Sight, sound, smell…" onChange={(/** @type {Event} */ e) => set({ kind: valueOf(e) })} />
        <datalist id={kinds}>{KINDS.map((k) => <option key={k} value={k}></option>)}</datalist></>}
      {draft.part === 'Growth' && <><Text kind="note">{FOLLOWS_WORDS}</Text><div class="entry-row">
        <Select label="Stage" value={draft.stage} onChange={(/** @type {Event} */ e) => set({ stage: /** @type {GrowthStep} */ (valueOf(e)) })}
          options={STAGES.map(([value, label]) => ({ value, label }))} />
        {draft.stage === 'around' && <PercentField min="1" value={draft.percent} set={(percent) => set({ percent })} />}
        <Select label="Follows" value={draft.color} onChange={(/** @type {Event} */ e) => set({ color: valueOf(e) })}
          options={[{ value: '', label: 'Their skill with it' }, ...ability.colors.map((c) => ({ value: c, label: `Their ${c} level` }))]} />
      </div></>}
      <TextField label={draft.part === 'Effects' ? 'What is it like?' : draft.part === 'Growth' ? 'What can it do by then?' : 'What can’t it do, or what does it cost?'}
        value={draft.text} onChange={(/** @type {Event} */ e) => set({ text: valueOf(e) })} />
    </EntryBox>
  );
}

/** A level out of a hundred. @param {{ label?: string, value: string, min?: string, set: (percent: string) => void }} props */
export const PercentField = ({ label = 'Level, in %', value, min = '0', set }) => (<TextField label={label} type="number" min={min} max="99" step="1" inputMode="numeric"
  className="short percent" value={value} onChange={(/** @type {Event} */ e) => set(valueOf(e))} />);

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
  const add = (/** @type {AbilityPart} */ part, /** @type {string} */ label) => (<Button size="sm" variant="secondary" icon={<Icon of={plus} />} onClick={() => start(part)}>{label}</Button>);
  return (<Section title="Add to this ability">
    {session
      ? h(PartForm, { key: session.serial, ability, session, onDone: () => setSession(undefined) })
      : <>{has.length < 3 && <Text kind="note">Effects are what people notice when it’s used: how it looks, sounds or smells. Growth is what it can do at each level. Each gets its own section in the note.</Text>}
        <div class="buttons">
          {!has.includes('Effects') && add('Effects', 'Add an effect')}
          {add('Growth', 'Add a growth stage')}
          {!has.includes('Limitations') && add('Limitations', 'Add a limitation')}
        </div></>}
  </Section>);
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
  const form = useEntryForm(session, onDone);
  const { draft, set, submit } = form;
  const level = levelOf(draft);
  const dayOk = /^\d+$/.test(draft.day);
  // Every milestone says where their skill is. The words are optional.
  const levelOk = draft.level === 'soft cap' || (draft.level === 'around' && level !== null && level !== 'soft cap' && level < 100);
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
  const editing = session.target?.editing;
  return (
    <EntryBox label="Progress" title={editing ? 'Change this progress note' : `How ${ability.title} came along`} session={session} was={editing?.raw.trim()}
      form={form} send={send} sendLabel={editing ? 'Save change' : 'Add progress'} refused="Not saved. That would break a rule." ready={dayOk && levelOk}
      missing={!dayOk ? 'Give it a day.' : !levelOk && 'Give their skill with it.'}>
      <DayFields day={draft.day} approx={draft.approx} set={set} />
      <div class="entry-row">
        <Select label="Their skill with it" value={draft.level} onChange={(/** @type {Event} */ e) => set({ level: /** @type {ProgressFields['level']} */ (valueOf(e)) })}
          options={[{ value: 'around', label: 'Around a level…' }, { value: 'soft cap', label: 'At soft cap' }]} />
        {draft.level === 'around' && <PercentField value={draft.percent} set={(percent) => set({ percent })} />}
      </div>
      {entry.level !== null && <Text kind="note">Last written: ~{entry.level}%{entry.since === null ? '' : ` on Day ${entry.since}`}. It starts at 0% when they learn it.</Text>}
      <TextField label="What changed" value={draft.note} placeholder="Barely any smoke now" onChange={(/** @type {Event} */ e) => set({ note: valueOf(e) })} />
    </EntryBox>
  );
}
