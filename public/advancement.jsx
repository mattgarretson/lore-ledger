// A character's Advancement panel: where they stand on the ladder, each color and pair, their
// milestones, and a form to add or change one. The page mounts it in an empty element.
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Alert, Badge, Button, Empty, Icon, plus, Progress, Select, Text, TextField, Timeline } from './entis/index.js';
import { ColorChip, Html, Mark, Section, StoryDay } from './components.js';
import { Notes } from './ability-parts.js';
import { DraftBook } from './drafts.js';
import { DayFields, DeleteButton, EntryBox, useEntryForm, useEntryPanel, valueOf } from './entry-form.js';
import { save, showFailure } from './data.js';
import { eventAnchors } from './calendar.js';
import { setEditing, useAskedToAdd, useEditing } from './edit-mode.js';
import { drunkBy, keyFor, possibleOn, whyNotThen } from './ladder-rules.js';

/** @typedef {import('../lib/types.js').Person} Person */
/** @typedef {import('../lib/types.js').Milestone} Milestone */
/** @typedef {import('../lib/types.js').LadderState} LadderState */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('./ladder-rules.js').MilestoneEvent} MilestoneEvent */
/** @typedef {import('./ladder-rules.js').Climb} Climb */

/* ---------- what the form can write ---------- */

/**
 * Every kind of milestone the form can write, and how. It offers only the ones that can happen on
 * the day picked (ladder-rules.js). `needs` says which pickers it shows. The wording matches what the server reads (readMilestone in lib/noteshape.js).
 * @typedef {{ color?: string, a?: string, b?: string, level?: string, percent?: string }} Picks
 * @typedef {{ key: string, label: string, needs: ('color' | 'pair' | 'level' | 'percent')[], write: (p: Picks) => string }} Kind
 * @type {Kind[]}
 */
const KINDS = [
  { key: 'drank', label: 'First drink of a color', needs: ['color'], write: (p) => `Drank ${p.color}.` },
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

/** The form's kind for a milestone. @param {MilestoneEvent} m */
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

/** A character's climb, as the rules read it. @param {Person} person @param {Magic} magic @param {Milestone | null} [original] @returns {Climb} */
const climbOf = (person, magic, original = null) => ({
  milestones: person.milestones, planned: person.colors, names: magic.names, original,
  rules: { mostColors: magic.mostColors, ceilings: magic.ladder.capillaryLevels.filter((l) => l.ceiling).map((l) => l.key) },
  levels: magic.ladder.capillaryLevels.map((l) => l.key),
});

/** The day to check against while none is picked: as far as their milestones go. @param {Person} person @param {string} [day] */
const dayToCheck = (person, day = '') => /^\d+$/.test(day) ? Number(day) : person.milestones.reduce((most, m) => Math.max(most, m.day), 0);

/** What a draft says happened, or null while a color or pair is missing. @param {Draft} d @returns {MilestoneEvent | null} */
function eventOf(d) {
  /** @type {[string, string]} */
  const colors = [d.a, d.b];
  switch (d.kind) {
    case 'drank': case 'soft cap': return d.color ? { kind: d.kind, color: d.color } : null;
    case 'level': return d.color ? { kind: 'level', color: d.color, percent: Number(d.percent) || 0 } : null;
    case 'capillaries': return d.a && d.b ? { kind: 'capillaries', colors, level: d.level } : null;
    case 'pruned': case 'dual': return d.a && d.b ? { kind: d.kind, colors } : null;
    case 'six systems': case 'tri system': return { kind: d.kind };
    default: {
      const [which, phase] = d.kind.split(' ');
      return (which === 'first' || which === 'final') && (phase === 'started' || phase === 'finished') ? { kind: 'consolidation', which, phase } : null;
    }
  }
}

/**
 * The colors, pairs and capillary levels that go with a kind of milestone.
 * @param {MilestoneEvent[]} possible @param {string} kind @param {string} [pair]  the pair picked, for its levels
 */
function picksFor(possible, kind, pair) {
  const events = possible.filter((e) => kindOf(e) === kind);
  const pairs = new Map(events.flatMap((e) => 'colors' in e ? [[e.colors.join('|'), e.colors]] : []));
  return {
    colors: [...new Set(events.flatMap((e) => 'color' in e ? [e.color] : []))],
    pairs: [...pairs.values()],
    levels: [...new Set(events.flatMap((e) => e.kind === 'capillaries' && (!pair || e.colors.join('|') === pair) ? [e.level] : []))],
  };
}

/** A draft with picks that go with its kind. A choice of one is made already. @param {Draft} d @param {MilestoneEvent[]} possible @returns {Draft} */
function settle(d, possible) {
  const { colors, pairs } = picksFor(possible, d.kind);
  const color = colors.includes(d.color) ? d.color : colors.length === 1 ? colors[0] ?? '' : '';
  const [a = '', b = ''] = pairs.find((p) => p.includes(d.a) && p.includes(d.b)) ?? (pairs.length === 1 ? pairs[0] ?? [] : []);
  const { levels } = picksFor(possible, d.kind, `${a}|${b}`);
  return { ...d, color, a, b, level: levels.includes(d.level) ? d.level : levels[0] ?? d.level };
}

/**
 * A good guess at the next milestone, for the form to open on. Null when nothing can happen yet.
 * @param {Person} person @param {Magic} magic
 * @returns {Draft | null}
 */
function suggest(person, magic) {
  const { now, colors: planned, milestones } = person;
  const possible = possibleOn(climbOf(person, magic), dayToCheck(person));
  const first = possible[0];
  if (!first) return null;
  const base = { day: milestones.length ? String(dayToCheck(person)) : '', approx: false, kind: '', color: '', a: '', b: '', level: 'threading', percent: '', note: '' };
  const uncapped = now.colors.find((c) => !c.softCap);
  const seasoning = now.pairs.find((p) => p.stage === 'seasoning');
  const [a = '', b = ''] = seasoning?.colors ?? [];
  /** The likeliest first. The first of these that can happen is the guess. @type {Partial<Draft>[]} */
  const guesses = [
    ...(uncapped ? [{ kind: 'soft cap', color: uncapped.name }] : []),
    { kind: 'drank', color: planned.find((c) => !now.drunk.includes(c)) ?? '' },
    ...(now.consolidating ? [{ kind: `${now.consolidating} finished` }] : []),
    ...(seasoning?.atCeiling ? [{ kind: 'pruned', a, b }] : []),
    { kind: 'dual', a, b }, { kind: 'first started' }, { kind: 'six systems' }, { kind: 'tri system' }, { kind: 'final started' },
  ];
  const guess = guesses.find((g) => possible.some((e) => kindOf(e) === g.kind)) ?? { kind: kindOf(first) };
  return settle({ ...base, ...guess }, possible);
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
 * A level bar for each color drunk, in the order they were drunk. Planned colors not drunk yet follow, empty.
 * @param {{ magic: Magic, now: LadderState, planned?: string[] }} props
 */
export function ColorBars({ magic, now, planned = [] }) {
  const later = planned.filter((name) => !now.drunk.includes(name)).map((name) => ({ name, level: 0, softCap: false, later: true }));
  const bars = [...now.colors.map((c) => ({ ...c, later: false })), ...later];
  if (!bars.length) return null;
  const words = (/** @type {typeof bars[number]} */ c) => (c.later ? 'not yet' : c.softCap ? 'soft cap' : c.level === null ? 'level unknown' : `~${c.level}%`);
  return (<ol class="color-bars">{bars.map((c) => (<li key={c.name} style={'--fill:' + (magic.hexes[c.name] ?? '')} data-later={c.later ? '' : undefined}>
    <span class="bar-head"><ColorChip name={c.name} /><span>{words(c)}</span></span>
    <Progress label={c.name} bare value={c.level ?? 0} valueText={words(c)} /></li>))}</ol>);
}

/** In a consolidation, or ready for another color: one line, or nothing. @param {{ now: LadderState }} props */
export function StatusNote({ now }) {
  const ready = now.ready && now.step > 0;
  if (!now.consolidating && !ready) return null;
  return <Text kind="note">{now.consolidating ? `In the ${now.consolidating} consolidation. ` : ''}{ready ? 'Ready for another color: the aversion has lifted.' : ''}</Text>;
}

/**
 * The add-or-change form.
 * @param {{ person: Person, magic: Magic, session: import('./drafts.js').Draft<Milestone | null, Draft>, onDone: () => void }} props
 */
function MilestoneForm({ person, magic, session, onDone }) {
  const form = useEntryForm(session, onDone);
  const { draft, original, set, submit } = form;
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

  // What's offered follows the day, but not while it's being typed: 106 isn't Day 1, then Day 10.
  // Nor the moment the box is left, or a warning could push Save out from under the click.
  const [typedDay, setTypedDay] = useState(draft.day);
  useEffect(() => {
    const wait = setTimeout(() => setTypedDay(draft.day), 500);
    return () => clearTimeout(wait);
  }, [draft.day]);
  const day = dayToCheck(person, typedDay);
  // Each save and outside change brings new rows, so the one being changed is found by its words.
  const current = original && (person.milestones.find((m) => m.section === original.section && m.raw === original.raw && m.line === original.line)
    ?? person.milestones.find((m) => m.section === original.section && m.raw === original.raw));
  const climb = climbOf(person, magic, current);
  const possible = possibleOn(climb, day);
  const event = eventOf(draft);
  const why = event && whyNotThen(climb, event, day);
  const started = drunkBy(person.milestones.filter((m) => m !== current), day).length;
  // What's picked stays in its list even when it no longer fits, so nothing changes by itself.
  const kinds = KINDS.filter((k) => k.key === draft.kind || possible.some((e) => kindOf(e) === k.key));
  const picks = picksFor(possible, draft.kind, `${draft.a}|${draft.b}`);
  const colors = [...new Set([...picks.colors, draft.color])].filter(Boolean);
  const pairs = draft.a && draft.b && !picks.pairs.some(([a, b]) => a === draft.a && b === draft.b)
    ? [...picks.pairs.filter((p) => keyFor(magic.names, p) !== keyFor(magic.names, [draft.a, draft.b])), [draft.a, draft.b]] : picks.pairs;
  const levels = magic.ladder.capillaryLevels.filter((l) => l.key === draft.level || picks.levels.includes(l.key));
  const unplanned = person.now.ready && started > 0 && started < magic.mostColors && person.colors.every((c) => person.now.drunk.includes(c));

  /**
   * A list to pick from. With only one thing it could be, that's shown as plain words instead.
   * @param {string} label @param {string} name @param {string} value @param {[string, string][]} options @param {(v: string) => void} pick @param {string} [empty]
   */
  const picker = (label, name, value, options, pick, empty) => options.length === 1 && options[0]?.[0] === value
    ? <div class="only-choice" role="group" aria-labelledby={`entry-${session.serial}-${name}`}><Text kind="note"><span id={`entry-${session.serial}-${name}`}>{label}</span></Text>
      <strong>{options[0][1]}</strong></div>
    : <Select label={label} value={value} onChange={(/** @type {Event} */ e) => pick(valueOf(e))}
      options={[...(empty ? [{ value: '', label: empty }] : []), ...options.map(([key, words]) => ({ value: key, label: words }))]} />;
  /** @param {string} key @param {string} label */
  const kindLabel = (key, label) => key === 'drank' ? ['First drink', 'First drink of a second color', 'First drink of a third color'][started] ?? label : label;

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

  return (
    <EntryBox label="Milestone entry" title={original ? 'Change milestone' : 'New milestone'} session={session} was={original?.raw} form={form} send={saveForm}
      sendLabel={original ? 'Save change' : 'Add milestone'} refused="Not saved. That breaks the ladder." ready={!!words && dayOk}
      missing={!(words && dayOk) && 'Pick a day and fill in what happened.'}>
      <DayFields day={draft.day} approx={draft.approx} set={set} />
      {picker('What happened', 'kind', draft.kind, kinds.map((k) => [k.key, kindLabel(k.key, k.label)]), (key) => set(settle({ ...draft, kind: key }, possible)))}
      {kind.needs.length > 0 && (<div class="entry-row">
        {kind.needs.includes('color') && picker('Color', 'color', draft.color, colors.map((c) => [c, c]), (color) => set({ color }), 'Pick a color')}
        {kind.needs.includes('pair') && picker('Pair', 'pair', draft.a && `${draft.a}|${draft.b}`, pairs.map((p) => [p.join('|'), p.join(' + ')]), (pair) => {
          const [a = '', b = ''] = pair.split('|');
          set(kind.needs.includes('level') ? settle({ ...draft, a, b }, possible) : { a, b });
        }, 'Pick a pair')}
        {kind.needs.includes('level') && picker('Capillary level', 'level', draft.level, levels.map((l) => [l.key, l.label]), (level) => set({ level }))}
        {kind.needs.includes('percent') && <TextField label="Around, in %" type="number" min="0" max="99" step="1" inputMode="numeric" className="short percent" value={draft.percent} onChange={(/** @type {Event} */ e) => set({ percent: valueOf(e) })} />}
      </div>)}
      {kind.key === 'drank' && <Text kind="note">Only the first drink of a color goes here. As they keep drinking it, add how strong they’re getting as a rough power level.</Text>}
      {unplanned && <Text kind="note">Their {started === 1 ? 'second' : 'third'} color isn’t planned yet. Once it’s under Planned colors, its first drink shows up here.</Text>}
      {why && !session.issue && <Alert tone="warning" role="status">{why}</Alert>}
      <TextField label="Note, if any" value={draft.note} placeholder="Where, how, what it felt like" onChange={(/** @type {Event} */ e) => set({ note: valueOf(e) })} />
    </EntryBox>
  );
}

/** The colors a milestone is about. @param {Milestone} m */
const colorsIn = (m) => ('color' in m ? [m.color] : 'colors' in m ? m.colors : []);

/**
 * The whole panel for one character: every milestone in day order, with a tag where their step
 * went up. Where they stand is in the status card at the top of the page.
 * @param {{ id: string, world: import('../lib/types.js').World, calendar: import('../lib/types.js').Calendar, anchor?: string }} props
 *   anchor  the id the note's own Advancement heading had, so "On this page" lands here
 */
export function AdvancementPanel({ id, world, calendar, anchor }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  // Adding is always offered where the note can be changed. Edit and Delete wait for edit mode.
  const editMode = useEditing(id);
  const { panel, session, start, editing, missing, done } = useEntryPanel(forms, id, person?.milestones ?? []);
  const next = person && magic && world.canEdit && !session ? suggest(person, magic) : null;
  /** Their colors are picked in the card, which only shows them in edit mode. */
  const pickColors = () => {
    setEditing(id, true);
    requestAnimationFrame(() => {
      const color = document.querySelector('.card-plan [data-set-color]:enabled');
      if (color instanceof HTMLElement) color.focus();
    });
  };
  useAskedToAdd(id, 'milestone', () => {
    const field = panel.current?.querySelector('form input');
    if (field instanceof HTMLElement) field.focus();
    else if (next) start(null, next);
    else pickColors();
  });
  if (!magic || !person) return null;
  const busy = !!session;
  const form = session && h(MilestoneForm, { key: session.serial, person, magic, session, onDone: done });
  /** @param {Milestone} m */
  const remove = async (m) => {
    if (!panel.current) return;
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
  return (
    <div ref={panel}><Section id={anchor} title="Advancement" lead={person.milestones.length || undefined}>
      {missing && <><Alert tone="warning">The original milestone moved or changed. Copy your draft before cancelling.</Alert>{form}</>}
      {sorted.length > 0
        ? <Timeline className="adv-list" label="Milestones" events={sorted.map((m, i) => ({
          id: String(m.line),
          title: <span class="entry-line" id={anchors[i]} data-entry="">
            <StoryDay day={m.day} approx={m.approx} calendar={calendar} />
            {editing !== m && <><Mark names={colorsIn(m)} /><Html html={m.html} />
              {stepUp.get(m) && <Badge tone="accent">Step {m.step}</Badge>}
              {editMode && !busy && (<span class="entry-tools">
                <Button size="sm" variant="ghost" data-entry-edit={m.line} onClick={() => start(m, draftFrom(m))}>Edit</Button>
                <DeleteButton ask={m.block && 'Delete this milestone and all of its indented notes?'} onDelete={() => remove(m)} />
              </span>)}</>}
          </span>,
          detail: editing === m ? form : m.notesHtml ? <Notes html={m.notesHtml} /> : undefined,
        }))} />
        : <Empty bare kind="list" headingLevel={0} title="No milestones yet">{world.canEdit ? next || session ? 'Add their first drink below.' : 'Pick the colors they’ll drink first, then add their first drink here.' : <>They go under an <code>Advancement</code> heading in this note.</>}</Empty>}
      {person.extra.advancement && <div class="gu-prose adv-extra" dangerouslySetInnerHTML={{ __html: person.extra.advancement }}></div>}
      {(session && !session.target)
        ? form
        : world.canEdit && !busy && (next || !person.now.complete) && (<div class="buttons entry-add">{next
          ? <Button size="sm" variant="secondary" icon={<Icon of={plus} />} onClick={() => start(null, next)}>Add a milestone</Button>
          : <Button size="sm" variant="secondary" onClick={pickColors}>Pick their colors</Button>}</div>)}
    </Section></div>
  );
}
