// The "On a day" page: pick a day, read what happened on it, and see everyone side by side, where
// they stand on the ladder and how big their biggest shot is. The slider and everyone's steps sit
// above what changes height, so dragging it doesn't shift it.
// Drawn with Preact: the page leaves an empty element and loadDay wires the root.
import { h } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Alert, Badge, Button, Chart, chevronLeft, chevronRight, DescriptionList, Grid, Icon, Item, Progress, Slider, Table, Text, TextField } from './entis/index.js';
import { ColorChip, Entries, Html, Mark, mountRoot, PageHead, Rows, Section } from './components.js';
import { index, modelRead, world } from './data.js';
import { noteUrl, record, setPage, strings } from './shared.js';
import { biggestShot, ColorBars, StatusNote, stepName } from './advancement.js';
import { aboutDay, eventAnchors } from './calendar.js';
import { GrowthNow } from './ability-parts.js';
import { NoteLink } from './world-components.js';

/** @typedef {import('../lib/types.js').DayView} DayView */
/** @typedef {import('../lib/types.js').DayPerson} DayPerson */

/** @typedef {{dragging:boolean, changing:boolean}} Interaction */
/** @typedef {{view:DayView, magic:import('../lib/types.js').MagicSummary|null, calendar:import('../lib/types.js').Calendar}} Snapshot */

/** Their step on `day`, from the days it changed. @param {DayPerson['steps']} steps @param {number} day */
function stepAt(steps, day) {
  let step = 0;
  for (const s of steps) if (s.day <= day) step = s.step;
  return step;
}

/**
 * The days the slider and chart cover: from a little before the first event to a little past
 * the last, so the climb fills the width. Always includes the chosen day.
 * @param {number[]} days
 * @param {number} day
 * @returns {{ from: number, to: number }}
 */
function spanOf(days, day) {
  const first = days[0];
  const last = days.at(-1);
  if (first === undefined || last === undefined) return { from: 0, to: Math.max(100, day) };
  const pad = Math.max(10, (last - first) * 0.1);
  const from = Math.max(0, Math.floor((first - pad) / 10) * 10);
  const to = Math.ceil((last + pad) / 10) * 10;
  return { from: Math.min(from, day), to: Math.max(to, day) };
}

/* ---------- everyone's steps ---------- */

/** The day each person drank each of their colors, in order. @param {Snapshot['magic']} magic */
const drinksOf = (magic) => new Map((magic?.people ?? []).map((p) => [p.id, p.now.colors.flatMap((c) => c.drankOn === null ? [] : [{ day: c.drankOn, color: c.name }])]));

/** As many lines as Entis can draw without two looking the same. */
const MOST_LINES = 5;

/** Everyone's climb on one chart, over the days something changed. @param {{ view: DayView }} props */
function LadderChart({ view }) {
  const climbers = view.people.filter((p) => p.steps.length).sort((a, b) => (b.steps.at(-1)?.step ?? 0) - (a.steps.at(-1)?.step ?? 0));
  const shown = climbers.slice(0, MOST_LINES);
  const days = [...new Set(shown.flatMap((p) => p.steps.map((s) => s.day)))].sort((a, b) => a - b);
  if (days.length < 2) return null;
  return (<Section class="day-chart" title="The whole climb" sub={`${climbers.length > MOST_LINES ? `The ${MOST_LINES} who get furthest` : 'Everyone who climbs'}, over every day your notes record. The table above has everyone.`}>
    <Chart title="Ladder step over time" titleHidden type="line" height={240} tableButton={false} categories={days.map((d) => `Day ${d}`)} yLabel="Step"
      series={shown.map((p) => ({ id: p.id, label: p.title, values: days.map((d) => stepAt(p.steps, d)) }))} /></Section>);
}

/** Everyone's step on the chosen day, and every day it changed. It follows the slider as it moves.
 * @param {{ view: DayView, magic: Snapshot['magic'], day: number }} props */
function StepTable({ view, magic, day }) {
  const drinks = useMemo(() => drinksOf(magic), [magic]);
  const top = view.stepNames.length;
  const by = (/** @type {DayPerson} */ p) => (drinks.get(p.id) ?? []).filter((d) => d.day <= day).map((d) => d.color);
  return (<Table className="day-table" caption="Step history" captionHidden rows={view.people} rowKey={(p) => p.id} columns={[
    { key: 'title', header: 'Name', rowHeader: true, sortable: true, render: (p) => <NoteLink of={p} /> },
    { key: 'step', header: `Step on Day ${day}`, sortable: true, sortValue: (p) => stepAt(p.steps, day), data: () => ({ 'data-cell': 'step' }), render: (p) => {
      const now = stepAt(p.steps, day);
      return <Progress label={`${p.title}’s step`} bare variant="thin" value={now} max={top} valueText={now ? `Step ${now} of ${top}` : 'Not a drinker yet'} />;
    } },
    { key: 'words', header: 'In words', data: () => ({ 'data-cell': 'words' }), render: (p) => { const now = stepAt(p.steps, day); return now ? `Step ${now}` : 'Not yet'; } },
    { key: 'colors', header: 'Colors by then', data: () => ({ 'data-cell': 'colors' }), render: (p) => (by(p).length ? <Mark names={by(p)} size="md" /> : 'None yet') },
    { key: 'history', header: 'When it changed', data: () => ({ 'data-cell': 'history' }), render: (p) => (p.steps.length ? p.steps.map((s) => `Day ${s.day}: step ${s.step}`).join(' · ') : 'No milestones yet') },
    { key: 'drinks', header: 'Colors drunk', data: () => ({ 'data-cell': 'drinks' }), render: (p) => (drinks.get(p.id) ?? []).map((d) => `Day ${d.day}: ${d.color}`).join(' · ') || 'None yet' },
  ]} />);
}

/* ---------- what happened on the chosen day ---------- */

/**
 * One thing a note records for one day.
 * @typedef {object} DayEvent
 * @property {string} key
 * @property {string} id  the character
 * @property {string | undefined} anchor
 * @property {string} title
 * @property {boolean} approx  written with "~"
 * @property {string} [html]  a milestone's words, or their own version of an ability
 * @property {{ id: string, title: string }} [ability]
 * @property {boolean} [progress]  a dated note on how their version of the ability came along
 */

/** Every dated milestone and ability, by day. Each person's keep the order they're written in.
 * @param {Snapshot['magic']} magic @returns {Map<number, DayEvent[]>} */
export function eventsByDay(magic) {
  /** @type {Map<number, DayEvent[]>} */
  const days = new Map();
  /** @param {number} day @param {DayEvent} event */
  const add = (day, event) => {
    const list = days.get(day);
    if (list) list.push(event);
    else days.set(day, [event]);
  };
  for (const person of magic?.people ?? []) {
    const who = { id: person.id, title: person.title };
    const milestones = eventAnchors('milestone', person.milestones);
    const abilities = eventAnchors('ability', person.abilities);
    person.milestones.forEach((m, i) => add(m.day, { ...who, anchor: milestones[i], key: `${person.id}:m${i}`, approx: m.approx, html: m.html }));
    person.abilities.forEach((a, i) => {
      // An undated ability, or a link to no ability note, happens on no day.
      if (a.day === null || !a.id) return;
      add(a.day, { ...who, anchor: abilities[i], key: `${person.id}:a${i}`, approx: a.approx, html: a.html, ability: { id: a.id, title: a.name } });
    });
    person.abilities.forEach((a, i) => {
      if (!a.id) return;
      const ability = { id: a.id, title: a.name };
      a.progress.forEach((p, j) => add(p.day, {
        ...who, anchor: abilities[i], key: `${person.id}:a${i}p${j}`, approx: p.approx, ability, progress: true,
        html: [p.level === null ? '' : p.softCap ? 'skill at soft cap.' : `skill ~${p.level}%.`, p.html].filter(Boolean).join(' '),
      }));
    });
  }
  return days;
}

/** One event as a line. "Learned" only when they could use it that day; otherwise it's only recorded.
 * @param {{ event: DayEvent, person: DayPerson|undefined, broken: boolean }} props */
function EventLine({ event, person, broken }) {
  const { ability } = event;
  const usable = ability && person?.abilities.some((a) => a.id === ability.id);
  const own = event.html ? <> <Html class="own-words" html={event.html} /></> : null;
  return (<Item title={<>{event.approx && <span title="Around this day">~</span>}<a href={noteUrl(event.id, event.anchor)} data-note={event.id}>{event.title}</a>
    {ability && event.progress ? <>, on <NoteLink of={ability} />:{own}</>
      : ability ? <> {usable ? 'learned' : 'has recorded'} <NoteLink of={ability} />{own}</> : <>:{own}</>}</>}
    actions={<>{broken && <a class="gu-link" href="/open#needs-fixing">Needs fixing</a>}{person && <Badge>{person.state.step ? `Step ${person.state.step}` : 'Not yet'}</Badge>}</>} />);
}

/**
 * The day's events under the controls: one line, with the rest behind a button, so moving between
 * days doesn't move the chart below.
 * @param {{ view: DayView, magic: Snapshot['magic'], day: number, failed: boolean, interaction: Interaction }} props
 */
function DaySummary({ view, magic, day, failed, interaction }) {
  const days = useMemo(() => eventsByDay(magic), [magic]);
  const [open, setOpen] = useState(false);
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  // While the slider is being dragged the box keeps its height, even with the whole list open.
  const held = useRef(0);
  if (!interaction.dragging) held.current = 0;
  else if (!held.current) held.current = box.current?.offsetHeight ?? 0;

  useEffect(() => {
    const release = () => {
      held.current = 0;
      if (box.current) box.current.style.height = box.current.style.overflow = '';
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    return () => {
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
    };
  }, []);

  // Never put the events of one day under the number of another.
  const loading = view.day !== day && !failed;
  const events = loading ? [] : days.get(view.day) ?? [];
  const shown = open ? events : events.slice(0, 1);
  const people = new Map(view.people.map((p) => [p.id, p]));
  const broken = new Set((magic?.people ?? []).filter((p) => p.problems.length).map((p) => p.id));
  return (<div ref={box} style={held.current ? `height:${held.current}px;overflow:hidden` : ''}><Section class="day-summary" title="What happened" lead={failed && view.day !== day ? `On Day ${view.day}` : 'On this day'}
    actions={events.length > 1 && <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${events.length}`}</Button>}>
    {loading ? <p class="gu-copytext" data-kind="note" role="status">Updating to Day {day}…</p>
      : events.length ? <Entries label="On this day" class="two-links">{shown.map((e) => <EventLine key={e.key} event={e} person={people.get(e.id)} broken={broken.has(e.id)} />)}</Entries>
        : <Text kind="note">Nothing is recorded on this day.</Text>}</Section></div>);
}

/* ---------- one character on the chosen day ---------- */

/** @param {{ person: DayPerson, view: DayView, magic: NonNullable<Snapshot['magic']> }} props */
function PersonCard({ person, view, magic }) {
  const { state } = person;
  const shot = biggestShot(person.tier, state, view.scale);
  const top = view.stepNames.length;
  return (<Section class="day-card" level={3} title={person.title} actions={<a class="gu-link" href={noteUrl(person.id)} data-note={person.id}>Their page</a>}>
    <Progress label={stepName(magic, state)} variant="segments" value={state.complete ? top : state.step} max={top} showValue={false} valueText={state.step ? `Step ${state.step} of ${top}` : 'Not yet'} />
    <StatusNote now={state} />
    <ColorBars magic={magic} now={state} planned={person.colors} />
    {(state.pairs.length > 0 || shot) && <DescriptionList items={[
      ...state.pairs.map((p) => {
        const pair = magic.pairs.find((x) => x.key === p.key);
        return { term: pair ? <a class="gu-link" href={'/combo/' + p.key} data-combo={p.key}>{pair.name}</a> : p.colors.join(' + '),
          value: <>{p.stage === 'fused' ? 'fused' : <>seasoning, led by <ColorChip name={p.lead} /></>}{p.atCeiling ? <>, <strong>at their ceiling</strong></> : ''}</> };
      }),
      ...(shot ? [{ term: 'Biggest shot', value: shot }] : []),
    ]} />}
    {person.abilities.length > 0 && (<div><h4 class="small-head">Abilities</h4>
      <Rows label={`${person.title}’s abilities`} rows={person.abilities.map((a) => ({ key: a.id, title: <NoteLink of={a} />, text: a.latest && <>Latest: <Html html={a.latest} /></> }))} />
      {person.abilities.map((a) => <GrowthNow key={a.id} growth={a.growth} level={a.level} since={a.since} />)}</div>)}
  </Section>);
}

/* ---------- the page ---------- */

/** @typedef {import('./navigation.js').Scope} Scope */

/** The chart and standing cards must both be usable before replacing the current day.
 * @param {DayPerson} person */
function validPerson(person) {
  return typeof person?.id === 'string' && typeof person.title === 'string'
    && Array.isArray(person.steps) && person.steps.every(s => Number.isSafeInteger(s?.day) && Number.isInteger(s?.step))
    && Array.isArray(person.colors) && person.colors.every(c => typeof c === 'string')
    && Array.isArray(person.abilities) && person.abilities.every(a => typeof a?.id === 'string' && typeof a.title === 'string'
      && Array.isArray(a.growth) && typeof a.latest === 'string' && (a.level === null || typeof a.level === 'number')
      && (a.since === null || typeof a.since === 'number'))
    && Array.isArray(person.state?.drunk) && Array.isArray(person.state.colors) && Array.isArray(person.state.pairs);
}

/** @param {Record<string, unknown>} body @returns {body is DayView} */
function validDay(body) {
  return Number.isSafeInteger(body.day) && Array.isArray(body.people) && body.people.every(validPerson)
    && Array.isArray(body.days) && body.days.every(Number.isSafeInteger)
    && strings(body.stepNames) && record(body.scale) && record(body.hexes);
}

/** @param {number|null} day @param {AbortSignal} signal @returns {Promise<Snapshot>} */
async function readDay(day, signal) {
  const { ok, body } = await modelRead(day === null ? '/api/day' : '/api/day?day=' + day, signal);
  if (!ok || !validDay(body) || (day !== null && body.day !== day)) throw Error('Incomplete day');
  return { view: body, magic: world.magic, calendar: index.calendar };
}

/** How long after the last key a typed day counts as finished, so 106 isn't Day 1, then Day 10. */
const TYPING = 700;

/** @param {{ initial:Snapshot, scope:Scope, interaction:Interaction }} props */
function DayPage({ initial, scope, interaction }) {
  const [day, setDay] = useState(initial.view.day);
  const [{ view, magic, calendar }, setView] = useState(initial);
  const field = useRef(/** @type {HTMLInputElement|null} */ (null));
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    setFailed(false);
    interaction.changing = day !== view.day;
    if (!interaction.changing) {
      scope.replace('/day/' + day + location.hash);
      scope.resume();
      return;
    }
    const controller = new AbortController();
    const wait = setTimeout(async () => {
      scope.replace('/day/' + day + location.hash);
      try {
        const next = await readDay(day, controller.signal);
        if (scope.isCurrent() && !controller.signal.aborted) setView(next);
      } catch {
        if (scope.isCurrent() && !controller.signal.aborted) {
          interaction.changing = false;
          setFailed(true);
          scope.resume();
        }
      }
    }, 120);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [day, view, attempt, scope, interaction]);

  const span = spanOf(view.days, day);
  const earlier = view.days.filter((d) => d < day).at(-1);
  const later = view.days.find((d) => d > day);
  // What's in the box while it's being typed. The page stays on the last day picked until then.
  const [typed, setTyped] = useState(/** @type {string|null} */ (null));
  const typing = useRef(/** @type {ReturnType<typeof setTimeout>|undefined} */ (undefined));
  useLayoutEffect(() => () => clearTimeout(typing.current), []);
  const pick = (/** @type {number} */ d) => {
    clearTimeout(typing.current);
    setTyped(null);
    setDay(Math.max(0, Math.round(d)));
  };
  /** Go to the day in the box. An empty box is someone about to type a new day, not Day 0. @param {string} text */
  const finish = (text) => {
    const n = Number(text);
    if (text.trim() !== '' && Number.isSafeInteger(n) && n >= 0) pick(n);
  };

  return <>
    <PageHead title={`Day ${day}`} meta={aboutDay(day, calendar)} />
    {failed && <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => { field.current?.focus(); retry(n => n + 1); }}>Try this day again</Button>}>
      The wiki couldn’t load this day, so the cards below are for Day {view.day}.</Alert>}
    <Section title="Pick a day" hideTitle class="day-picker"><div class="entry-row">
      <TextField ref={field} className="short" label="Day" type="number" min="0" step="1" inputMode="numeric" value={typed ?? day}
        onChange={(/** @type {Event} */ e) => {
          const text = /** @type {HTMLInputElement} */ (e.currentTarget).value;
          // The box's own arrows step a day at a time, and there's nothing to wait for.
          if (!(e instanceof InputEvent && e.inputType)) return finish(text);
          setTyped(text);
          clearTimeout(typing.current);
          typing.current = setTimeout(() => finish(text), TYPING);
        }}
        onKeyDown={(/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter') finish(/** @type {HTMLInputElement} */ (e.currentTarget).value); }}
        onBlur={(/** @type {FocusEvent} */ e) => {
          if (typed === null) return;
          finish(/** @type {HTMLInputElement} */ (e.currentTarget).value);
          setTyped(null);
        }} />
      <Button variant="secondary" icon={<Icon of={chevronLeft} />} disabled={earlier === undefined} onClick={() => earlier !== undefined && pick(earlier)}>Earlier event</Button>
      <Button variant="secondary" icon={<Icon of={chevronRight} />} iconSide="end" disabled={later === undefined} onClick={() => later !== undefined && pick(later)}>Later event</Button></div>
      <div onPointerDown={() => { interaction.dragging = true; }}><Slider label="Move through the story" min={span.from} max={span.to} value={day} formatValue={(n) => `Day ${n}`} onValueChange={pick} /></div>
    </Section>
    <DaySummary view={view} magic={magic} day={day} failed={failed} interaction={interaction} />
    {view.people.length === 0
      ? <Text kind="note">No character notes yet.</Text>
      : <>
        <Section class="day-history" title="Step history" flush lead={`${view.people.length} ${view.people.length === 1 ? 'character' : 'characters'}. ${view.days.length ? `Events from Day ${view.days[0]} to Day ${view.days.at(-1)}.` : 'No dated milestones or abilities yet. Add them from a character’s page.'}`}>
          <StepTable view={view} magic={magic} day={day} /></Section>
        <LadderChart view={view} />
        {view.day !== day && !failed
          ? <p class="gu-copytext" data-kind="note" role="status">Updating cards for Day {day}…</p>
          : magic && (<Section bare title={`Everyone on Day ${view.day}`}><Grid className="day-cards" size="large" label={`Everyone on Day ${view.day}`}>
            {view.people.map((p) => <PersonCard key={p.id} person={p} view={view} magic={magic} />)}</Grid></Section>)}
      </>}
  </>;
}

/** @param {string} rest @param {Scope} scope */
export async function loadDay(rest, scope) {
  if (rest && (!/^\d+$/.test(rest) || !Number.isSafeInteger(Number(rest)))) return () => null;
  const initial = await readDay(rest ? Number(rest) : null, scope.signal);
  return () => {
    const interaction = { dragging: false, changing: false };
    setPage('On a day', [{ label: 'On a day' }]);
    return {
      html: '<div class="sheet" data-day-page></div>',
      busy: () => interaction.dragging || interaction.changing || !!document.activeElement?.closest('[data-day-page] input'),
      wire: (/** @type {HTMLElement} */ main) => {
        const el = main.querySelector('[data-day-page]');
        if (!el) throw Error('Missing day container');
        // The slider says when it moves, and only the page sees it let go.
        for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { interaction.dragging = false; }, { signal: scope.signal });
        mountRoot(scope, el)(h(DayPage, { initial, scope, interaction }));
      },
    };
  };
}
