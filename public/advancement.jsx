// A character's Advancement panel: where they stand on the ladder, each color and pair, their
// milestones, and a form to add or change one. The first part of the wiki drawn with Preact:
// the page mounts it in an empty element.
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ColorChip, StoryDay } from './components.js';
import { DraftBook } from './drafts.js';
import { EntryFeedback, EntryHead, useEntryForm, useEntryPanel } from './entry-form.js';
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
 * A level bar for each color drunk, with a tick at the soft cap. Planned colors not drunk yet
 * follow, empty. `numbered` shows each color's place in the drinking order.
 * @param {{ magic: Magic, now: LadderState, planned?: string[], numbered?: boolean }} props
 */
export function ColorBars({ magic, now, planned = [], numbered = false }) {
  const later = planned.filter((name) => !now.drunk.includes(name));
  if (!now.colors.length && !later.length) return null;
  return (
    <ul class="adv-colors">
      {now.colors.map((c, i) => (
        <li key={c.name}>
          <span class="adv-name">{numbered && <span class="adv-place">{i + 1}</span>}<ColorChip magic={magic} name={c.name} /></span>
          <span class="adv-bar" role="img" aria-label={c.level === null ? 'level unknown' : `about ${c.level}%`}>
            <span style={`width:${c.level ?? 0}%;--c:${magic.hexes[c.name]}`}></span>
            <i style={`left:${magic.ladder.softCap}%`} title="Soft cap"></i>
          </span>
          <span class="adv-level">{c.softCap ? 'soft cap' : c.level === null ? '' : `~${c.level}%`}</span>
        </li>
      ))}
      {later.map((name, i) => (
        <li key={name} class="is-planned">
          <span class="adv-name">{numbered && <span class="adv-place">{now.colors.length + i + 1}</span>}<ColorChip magic={magic} name={name} /></span>
          <span class="adv-bar" role="img" aria-label="not drunk yet">
            <i style={`left:${magic.ladder.softCap}%`} title="Soft cap"></i>
          </span>
          <span class="adv-level">not yet</span>
        </li>
      ))}
    </ul>
  );
}

/** The step chip and the step's meaning. @param {{ magic: Magic, now: LadderState }} props */
export function StepLine({ magic, now }) {
  return (
    <p class="power-now">
      <span class="step-tag">{now.complete ? 'Top' : now.step ? `Step ${now.step} of ${magic.ladder.steps.length}` : 'Not yet'}</span>
      <span class="step-name">{stepName(magic, now)}</span>
    </p>
  );
}

/** In a consolidation, or ready for another color: one line, or nothing. @param {{ now: LadderState }} props */
export function StatusNote({ now }) {
  const ready = now.ready && now.step > 0;
  if (!now.consolidating && !ready) return null;
  return <p class="hub-sub">{now.consolidating ? `In the ${now.consolidating} consolidation. ` : ''}{ready ? 'Ready for another color: the aversion has lifted.' : ''}</p>;
}

/** Where they stand, as far as their milestones go. @param {{ magic: Magic, now: LadderState }} props */
export function Standing({ magic, now }) {
  const capillaries = (/** @type {string | null} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label.toLowerCase();
  return <>
    <StepLine magic={magic} now={now} />
    <ColorBars magic={magic} now={now} />
    {now.pairs.length > 0 && (
      <ul class="adv-pairs">
        {now.pairs.map((p) => {
          const pair = magic.pairs.find((x) => x.key === p.key);
          return (
            <li key={p.key}>
              {pair ? <a href={`/combo/${p.key}`} data-combo={p.key}>{pair.name}</a> : p.colors.join(' + ')}
              <span class="holder-note">
                {p.stage === 'fused' ? 'fused' : <>seasoning, led by <ColorChip magic={magic} name={p.lead} /></>}
                {p.capillaries && p.stage === 'seasoning' ? `, capillaries ${capillaries(p.capillaries)}` : ''}
                {p.atCeiling ? <>, <strong class="ceiling">at their ceiling</strong></> : ''}
              </span>
            </li>
          );
        })}
      </ul>
    )}
    <StatusNote now={now} />
  </>;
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

  /** The value of whatever input fired an event. @param {Event} e */
  const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;
  /**
   * A list to pick from. With only one thing it could be, that's shown as plain words instead.
   * @param {string} label @param {string} name @param {string} value @param {[string, string][]} options @param {(v: string) => void} pick @param {string} [empty]
   */
  const picker = (label, name, value, options, pick, empty) => options.length === 1 && options[0]?.[0] === value
    ? <div class="adv-field"><span id={`entry-${session.serial}-${name}`}>{label}</span>
      <div class="adv-only" role="group" aria-labelledby={`entry-${session.serial}-${name}`}>{options[0][1]}</div></div>
    : field(label, name, (id) => <select id={id} value={value} onChange={(/** @type {Event} */ e) => pick(valueOf(e))}>
      {empty && <option value="">{empty}</option>}
      {options.map(([key, words]) => <option key={key} value={key}>{words}</option>)}
    </select>);
  /** @param {string} key @param {string} label */
  const kindLabel = (key, label) => key === 'drank' ? ['First drink', 'First drink of a second color', 'First drink of a third color'][started] ?? label : label;

  /** A control with its name showing above it. @param {string} label @param {string} name @param {(id: string) => unknown} control */
  function field(label, name, control) {
    const id = `entry-${session.serial}-${name}`;
    return <div class="adv-field"><label for={id}>{label}</label>{control(id)}</div>;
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

  return (
    <form aria-label="Milestone entry" class="adv-form" data-draft={session.serial} inert={busy} aria-busy={busy}
      aria-describedby={session.issue ? 'issue-' + session.serial : undefined} onSubmit={saveForm} onKeyDown={onKeyDown}>
      <EntryHead title={original ? 'Change milestone' : 'New milestone'} session={session} was={original?.raw} />
      <div class="adv-row">
        <label>Day <input type="number" min="0" step="1" inputmode="numeric" required value={draft.day}
          onInput={(/** @type {Event} */ e) => set({ day: valueOf(e) })} /></label>
        <label class="adv-check"><input type="checkbox" checked={draft.approx} onChange={(/** @type {Event} */ e) => set({ approx: /** @type {HTMLInputElement} */ (e.currentTarget).checked })} /> Roughly</label>
      </div>
      <div class="adv-row">
        {picker('What happened', 'kind', draft.kind, kinds.map((k) => [k.key, kindLabel(k.key, k.label)]), (key) => set(settle({ ...draft, kind: key }, possible)))}
      </div>
      <div class="adv-row">
        {kind.needs.includes('color') && picker('Color', 'color', draft.color, colors.map((c) => [c, c]), (color) => set({ color }), 'Pick a color')}
        {kind.needs.includes('pair') && picker('Pair', 'pair', draft.a && `${draft.a}|${draft.b}`, pairs.map((p) => [p.join('|'), p.join(' + ')]), (pair) => {
          const [a = '', b = ''] = pair.split('|');
          set(kind.needs.includes('level') ? settle({ ...draft, a, b }, possible) : { a, b });
        }, 'Pick a pair')}
        {kind.needs.includes('level') && picker('Capillary level', 'level', draft.level, levels.map((l) => [l.key, l.label]), (level) => set({ level }))}
        {kind.needs.includes('percent') && <label>Around <input type="number" min="0" max="99" step="1" value={draft.percent} onInput={(/** @type {Event} */ e) => set({ percent: valueOf(e) })} />%</label>}
      </div>
      {kind.key === 'drank' && <p class="adv-hint">Only the first drink of a color goes here. As they keep drinking it, add how strong they’re getting as a rough power level.</p>}
      {unplanned && <p class="adv-hint">Their {started === 1 ? 'second' : 'third'} color isn’t planned yet. Once it’s under Planned colors, its first drink shows up here.</p>}
      {why && !session.issue && <p class="new-hint is-problem" role="status">{why}</p>}
      <label class="adv-note">Note, if any <input type="text" value={draft.note} placeholder="Where, how, what it felt like" onInput={(/** @type {Event} */ e) => set({ note: valueOf(e) })} /></label>
      {h(EntryFeedback, { session, title: 'Not saved. That breaks the ladder.' })}
      {!(words && dayOk) && <p class="adv-preview">Pick a day and fill in what happened.</p>}
      <div class="adv-row">
        <button type="submit" class="decide-save" disabled={!words || !dayOk || busy}>{session.pending ? 'Saving…' : original ? 'Save change' : 'Add milestone'}</button>
        <button type="button" class="button-plain" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}

/** A dot for each color a milestone is about, named for screen readers. @param {{ magic: Magic, m: Milestone }} props */
function Dots({ magic, m }) {
  const colors = 'color' in m ? [m.color] : 'colors' in m ? m.colors : [];
  return <span class="adv-dots">{colors.map((c) => <span key={c} class="hue" style={'--c:' + (magic.hexes[c] ?? '')} title={c}><span class="visually-hidden">{c}</span></span>)}</span>;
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
  return (
    <section class="refs adv" ref={panel}>
      {missing && <><p class="warning">The original milestone moved or changed. Copy your draft before cancelling.</p>
        {form}</>}
      <h2 class="refs-head panel-head" id={anchor} tabindex={-1}>Advancement <span>{person.milestones.length || ''}</span></h2>
      {sorted.length > 0 ? (
        <ol class="adv-list">
          {sorted.map((m, i) => (
            <li key={m.line} id={anchors[i]}>
              {editing === m
                ? form
                : <>
                  <StoryDay day={m.day} approx={m.approx} calendar={calendar} />
                  <Dots magic={magic} m={m} />
                  <span class="adv-what" dangerouslySetInnerHTML={{ __html: m.html }}></span>
                  {stepUp.get(m) && <span class="step-tag adv-step">Step {m.step}</span>}
                  {editMode && !busy && (
                    <span class="bullet-tools">
                      <button type="button" class="bullet-tool" data-entry-edit={m.line} onClick={() => start(m, draftFrom(m))}>Edit</button>
                      <button type="button" class="bullet-tool" onClick={() => remove(m)}>Delete</button>
                    </span>
                  )}
                  {m.notesHtml && <div class="adv-notes" dangerouslySetInnerHTML={{ __html: m.notesHtml }}></div>}
                </>}
            </li>
          ))}
        </ol>
      )
        : <p class="none">No milestones yet. {world.canEdit ? next || session ? 'Add their first drink below.' : 'Pick the colors they’ll drink first, then add their first drink here.' : <>They go under an <code>Advancement</code> heading in this note.</>}</p>}
      {person.extra.advancement && <div class="adv-extra" dangerouslySetInnerHTML={{ __html: person.extra.advancement }}></div>}
      {(session && !session.target)
        ? form
        : world.canEdit && !busy && (next
          ? <button type="button" class="bullet-add" onClick={() => start(null, next)}>+ Add a milestone</button>
          : !person.now.complete && <button type="button" class="bullet-add" onClick={pickColors}>Pick their colors</button>)}
    </section>
  );
}
