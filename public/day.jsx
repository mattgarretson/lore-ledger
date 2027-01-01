// The "On a day" page: pick a day, read what happened on it, and see everyone side by side, where
// they stand on the ladder and how big their biggest shot is. A chart of everyone's step over time
// sits above the cards, so dragging its marker doesn't shift it as the cards below change height.
// Drawn with Preact: the page leaves an empty element and loadDay wires the root.
import { h } from 'preact';
import { mountRoot } from './components.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { index, modelRead, world } from './data.js';
import { foldIsOpen, noteUrl, record, setPage, strings } from './shared.js';
import { Standing, biggestShot } from './advancement.js';
import { aboutDay, eventAnchors, shortDate } from './calendar.js';
import { GrowthNow } from './ability-parts.js';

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

/** A round number of days between axis labels, so there are about five of them. @param {number} span */
function tickGap(span) {
  const rough = span / 5;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return [1, 2, 5, 10].map((m) => m * power).find((g) => g >= rough) ?? power * 10;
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

/* ---------- the chart ---------- */

const RIGHT = 64;
const AXIS = 24;

/** Their climb in stretches with one step and one set of colors each, for the chart to fill.
 * @param {DayPerson['steps']} steps @param {{ day: number, color: string }[]} drinks @param {{ from: number, to: number }} span */
function stretchesOf(steps, drinks, { from, to }) {
  const cuts = [...new Set([from, ...steps.map((s) => s.day), ...drinks.map((d) => d.day), to])]
    .filter((d) => d >= from && d <= to).sort((a, b) => a - b);
  return cuts.slice(0, -1).map((day, i) => ({
    from: day,
    to: cuts[i + 1] ?? to,
    step: stepAt(steps, day),
    colors: drinks.filter((d) => d.day <= day).map((d) => d.color),
  })).filter((s) => s.step > 0);
}

/** The day each person drank each of their colors, in order. @param {Snapshot['magic']} magic */
const drinksOf = (magic) => new Map((magic?.people ?? []).map((p) => [p.id, p.now.colors.flatMap((c) => c.drankOn === null ? [] : [{ day: c.drankOn, color: c.name }])]));

/**
 * Everyone's ladder step over time, one row each, sharing a day axis. Each climb is filled with
 * the colors they'd drunk by then, the first at the bottom. The marker is the chosen day: drag
 * it, or click anywhere along the rows.
 * @param {{ view: DayView, magic: Snapshot['magic'], interaction:Interaction, calendar:Snapshot['calendar'], day: number, span: { from: number, to: number }, onDay: (day: number) => void }} props
 */
function LadderChart({ view, magic, day, span, onDay, interaction, calendar }) {
  const { from, to } = span;
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState(/** @type {{ day: number, row: number, x: number, y: number } | null} */ (null));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(Math.max(320, el.clientWidth)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const people = view.people;
  const top = view.stepNames.length;
  // A phone needs the room for the days more than for whole names.
  const narrow = width < 520;
  const ROW = narrow ? 44 : 52;
  const LABEL = narrow ? 92 : 180;
  const longest = narrow ? 11 : 22;
  const plot = width - LABEL - RIGHT;
  const height = AXIS + people.length * ROW;
  const x = (/** @type {number} */ d) => LABEL + ((Math.min(to, Math.max(from, d)) - from) / (to - from)) * plot;
  const rowTop = (/** @type {number} */ i) => AXIS + i * ROW;
  const y = (/** @type {number} */ i, /** @type {number} */ step) => rowTop(i + 1) - (step / top) * (ROW - 10);
  const gap = tickGap(to - from);
  const ticks = [];
  for (let t = Math.ceil(from / gap) * gap; t <= to; t += gap) ticks.push(t);

  const drinks = useMemo(() => drinksOf(magic), [magic]);
  // Kept between draws, since dragging the marker redraws the chart for every day it passes.
  const climbs = useMemo(() => people.map((p, i) => {
    const stretches = stretchesOf(p.steps, drinks.get(p.id) ?? [], { from, to });
    const line = stretches.map((s, n) => `${n ? '' : `M${x(s.from)},${y(i, 0)}`} V${y(i, s.step)} H${x(s.to)}`).join('');
    return <>{stretches.map((s) => s.colors.map((color, n) => {
      const band = (y(i, 0) - y(i, s.step)) / s.colors.length;
      return <rect key={s.from + color} class="day-fill" fill={view.hexes[color]} x={x(s.from)} width={x(s.to) - x(s.from)} y={y(i, 0) - band * (n + 1)} height={band} />;
    }))}{line && <path class="day-line" d={line} />}</>;
  }), [people, drinks, view.hexes, from, to, width]);

  /** Where the pointer is, in days and rows. @param {PointerEvent} e */
  const spot = (e) => {
    const svg = /** @type {SVGSVGElement} */ (e.currentTarget);
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * width) / rect.width;
    const py = ((e.clientY - rect.top) * height) / rect.height;
    const d = Math.round(from + ((px - LABEL) / plot) * (to - from));
    return { day: Math.min(to, Math.max(from, d)), row: Math.floor((py - AXIS) / ROW), x: e.clientX - rect.left, y: e.clientY - rect.top, inPlot: px >= LABEL - 8 };
  };

  /** @param {PointerEvent} e */
  const down = (e) => {
    const at = spot(e);
    // The main button only: a right-click opens the menu, and must not start a drag.
    if (!at.inPlot || e.button !== 0) return;
    interaction.dragging = true;
    /** @type {Element} */ (e.currentTarget).setPointerCapture(e.pointerId);
    onDay(at.day);
  };
  /** @param {PointerEvent} e */
  const move = (e) => {
    const at = spot(e);
    if (interaction.dragging) onDay(at.day);
    setHover(at.inPlot ? at : null);
  };
  const up = () => {
    interaction.dragging = false;
  };

  const hovered = hover && people[hover.row];
  const hoveredColors = hover && hovered ? (drinks.get(hovered.id) ?? []).filter((d) => d.day <= hover.day).map((d) => d.color) : [];
  return (
    <div class="day-chart" ref={box}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img"
        aria-label="Everyone’s ladder step over time. The table below has the same numbers."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => <line key={`g${t}`} class="day-grid" x1={x(t)} x2={x(t)} y1={AXIS} y2={height} />)}
        {people.map((p, i) => {
          const now = stepAt(p.steps, day);
          return (
            <g key={p.id}>
              <line class="day-rule" x1="0" x2={width} y1={rowTop(i) + 0.5} y2={rowTop(i) + 0.5} />
              <text class="day-row-name" x="0" y={rowTop(i) + ROW / 2} dy="0.35em">{p.title.length > longest ? `${p.title.slice(0, longest - 1)}…` : p.title}</text>
              {climbs[i]}
              <text class="day-row-step" x={width} y={rowTop(i) + ROW / 2} dy="0.35em" text-anchor="end">{now ? `Step ${now}` : 'Not yet'}</text>
            </g>
          );
        })}
        <line class="day-rule" x1="0" x2={width} y1={height - 0.5} y2={height - 0.5} />
        {ticks.filter((t) => Math.abs(x(t) - x(day)) > 28).map((t) => <text key={`t${t}`} class="day-tick" x={x(t)} y={AXIS - 9} text-anchor="middle">{t}</text>)}
        <text class="day-tick is-chosen" x={x(day)} y={AXIS - 9} text-anchor="middle">{day}</text>
        {hover && !interaction.dragging && hover.day !== day && <line class="day-ghost" x1={x(hover.day)} x2={x(hover.day)} y1={AXIS} y2={height} />}
        <g class="day-marker">
          <line x1={x(day)} x2={x(day)} y1={AXIS - 4} y2={height} />
        </g>
      </svg>
      {hover && hovered && (
        <div class="day-tip" style={`left:${Math.min(hover.x + 14, width - 200)}px;top:${hover.y + 14}px`}>
          <strong>Day {hover.day}{shortDate(hover.day, calendar) ? ` · ${shortDate(hover.day, calendar)}` : ''}</strong>
          <span>{hovered.title}: {(() => {
            const s = stepAt(hovered.steps, hover.day);
            return s ? `step ${s}, ${view.stepNames[s - 1]}` : 'not a drinker yet';
          })()}</span>
          {hoveredColors.length > 0 && <span>{hoveredColors.join(', ')}</span>}
          {hover.day !== day && <small>Click to see this day</small>}
        </div>
      )}
    </div>
  );
}

/** The same record as the chart, for reading rather than looking. @param {{ view: DayView, magic: Snapshot['magic'] }} props */
function StepTable({ view, magic }) {
  const drinks = drinksOf(magic);
  return (
  <details class="fold day-table" data-fold="day-table" open={foldIsOpen('day-table')}>
    <summary>The chart as a table</summary>
    <table>
      <thead><tr><th>Character</th><th>When their step changed</th><th>Colors drunk</th></tr></thead>
      <tbody>
        {view.people.map((p) => (
          <tr key={p.id}>
            <td>{p.title}</td>
            <td>{p.steps.length ? p.steps.map((s) => `Day ${s.day}: step ${s.step}`).join(' · ') : 'No milestones yet'}</td>
            <td>{(drinks.get(p.id) ?? []).map((d) => `Day ${d.day}: ${d.color}`).join(' · ') || 'None yet'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
  );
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
  const step = !person ? '' : person.state.step ? `Step ${person.state.step}` : 'Not yet';
  return (<li>
    <span class="day-event-what">
      {event.approx && <span class="day-approx" title="Around this day">~</span>}
      <a href={noteUrl(event.id, event.anchor)} data-note={event.id}>{event.title}</a>
      {ability && event.progress
        ? <>, on <a href={noteUrl(ability.id)} data-note={ability.id}>{ability.title}</a>: <span class="day-own" dangerouslySetInnerHTML={{ __html: event.html ?? '' }}></span></>
        : ability
        ? <> {usable ? 'learned' : 'has recorded'} <a href={noteUrl(ability.id)} data-note={ability.id}>{ability.title}</a>
          {event.html && <> <span class="day-own" dangerouslySetInnerHTML={{ __html: event.html }}></span></>}</>
        : <>: <span dangerouslySetInnerHTML={{ __html: event.html ?? '' }}></span></>}
      {broken && <> <a class="day-fix" href="/open#needs-fixing">Needs fixing</a></>}
    </span>
    {step && <span class="day-event-step">{step}</span>}
  </li>);
}

/**
 * The day's events under the controls: one line, with the rest behind a button, so moving between
 * days doesn't move the chart below.
 * @param {{ view: DayView, magic: Snapshot['magic'], day: number, failed: boolean, interaction: Interaction }} props
 */
function DaySummary({ view, magic, day, failed, interaction }) {
  const days = useMemo(() => eventsByDay(magic), [magic]);
  const [open, setOpen] = useState(false);
  const box = useRef(/** @type {HTMLElement|null} */ (null));
  // While the marker is being dragged the box keeps its height, even with the whole list open.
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
  return (
    <section class="day-summary" ref={box} aria-label="What happened" style={held.current ? `height:${held.current}px;overflow:hidden` : ''}>
      <h2>{failed && view.day !== day ? `On Day ${view.day}` : 'On this day'}</h2>
      {loading
        ? <p class="day-quiet" role="status">Updating to Day {day}…</p>
        : events.length
          ? <ul>{shown.map((e) => h(EventLine, { key: e.key, event: e, person: people.get(e.id), broken: broken.has(e.id) }))}</ul>
          : <p class="day-quiet">Nothing is recorded on this day.</p>}
      {events.length > 1 && <button type="button" class="button-plain" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${events.length}`}</button>}
    </section>
  );
}

/* ---------- one character on the chosen day ---------- */

/** How big their biggest shot is, in the Scale section's words. @param {{ person: DayPerson, view: DayView }} props */
function ScaleLine({ person, view }) {
  const text = biggestShot(person.tier, person.state, view.scale);
  return text ? <p class="day-scale"><span class="power-label">Biggest shot</span> {text}</p> : null;
}

/** @param {{ person: DayPerson, view: DayView, magic:Snapshot['magic'] }} props */
function PersonCard({ person, view, magic }) {
  const toDrink = person.colors.filter((c) => !person.state.drunk.includes(c));
  return (
    <article class="day-card">
      <h3><a href={noteUrl(person.id)}>{person.title}</a></h3>
      {magic && <Standing magic={magic} now={person.state} />}
      <ScaleLine person={person} view={view} />
      {person.abilities.length > 0 && (<div class="day-scale day-abilities"><span class="power-label">Abilities</span>
        <ul>{person.abilities.map((a) => (<li key={a.id}><a href={noteUrl(a.id)}>{a.title}</a>
          <GrowthNow growth={a.growth} level={a.level} since={a.since} />
          {a.latest && <p class="day-latest">Latest: <span dangerouslySetInnerHTML={{ __html: a.latest }}></span></p>}</li>))}</ul></div>)}
      {toDrink.length > 0 && <p class="hub-sub">Still to drink: {toDrink.join(', ')}.</p>}
    </article>
  );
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
    <header class="note-head">
      <div class="eyebrow">The ladder</div>
      <h1>Day {day}</h1>
      {aboutDay(day, calendar) && <p class="day-about">{aboutDay(day, calendar)}</p>}
      {failed && <p role="alert" class="message">The wiki couldn’t load this day, so the cards below are for Day {view.day}. <button type="button" class="button-plain" onClick={() => { field.current?.focus(); retry(n => n + 1); }}>Try this day again</button></p>}
    </header>
    <div class="day-picker">
      <label>Day <input ref={field} type="number" min="0" step="1" value={typed ?? day}
        onInput={(/** @type {InputEvent} */ e) => {
          const text = /** @type {HTMLInputElement} */ (e.currentTarget).value;
          // The box's own arrows step a day at a time, and there's nothing to wait for.
          if (!e.inputType) return finish(text);
          setTyped(text);
          clearTimeout(typing.current);
          typing.current = setTimeout(() => finish(text), TYPING);
        }}
        onKeyDown={(/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter') finish(/** @type {HTMLInputElement} */ (e.currentTarget).value); }}
        onBlur={(/** @type {FocusEvent} */ e) => {
          if (typed === null) return;
          finish(/** @type {HTMLInputElement} */ (e.currentTarget).value);
          setTyped(null);
        }} /></label>
      <input type="range" min={span.from} max={span.to} step="1" value={day} aria-label="Day"
        onInput={(/** @type {InputEvent} */ e) => pick(Number(/** @type {HTMLInputElement} */ (e.currentTarget).value))} />
      <span class="day-jumps">
        <button type="button" class="button-plain" disabled={earlier === undefined} onClick={() => earlier !== undefined && pick(earlier)}>‹ Earlier event</button>
        <button type="button" class="button-plain" disabled={later === undefined} onClick={() => later !== undefined && pick(later)}>Later event ›</button>
      </span>
    </div>
    {h(DaySummary, { view, magic, day, failed, interaction })}
    <div class="hub-bar day-history">
      <h2 class="hub-h">Step history</h2>
      <p>{view.people.length} {view.people.length === 1 ? 'character' : 'characters'} · {view.days.length ? `Events from Day ${view.days[0]} to Day ${view.days.at(-1)}` : 'No dated milestones or abilities yet. Add them from a character’s page.'}</p>
    </div>
    {view.people.length === 0
      ? <p class="hub-sub">No character notes yet.</p>
      : <>
        {h(LadderChart, { view, magic, day, span, onDay: pick, interaction, calendar })}
        <p class="hub-sub">Each row climbs as that character moves up the ladder, from nothing to step {view.stepNames.length}, filled with the colors they’d drunk by then. Drag the marker, or click a row, to choose a day.</p>
        <StepTable view={view} magic={magic} />
        {view.day !== day && !failed
          ? <p role="status">Updating cards for Day {day}…</p>
          : <><h2 class="hub-h">Everyone on Day {view.day}</h2>
            <div class="day-cards">{view.people.map((p) => h(PersonCard, { key: p.id, person: p, view, magic }))}</div></>}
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
      html: '<div class="wide hub day-page" data-day-page></div>',
      busy: () => interaction.dragging || interaction.changing || !!document.activeElement?.closest('[data-day-page] input'),
      wire: (/** @type {HTMLElement} */ main) => {
        const el = main.querySelector('[data-day-page]');
        if (!el) throw Error('Missing day container');
        mountRoot(scope, el)(h(DayPage, { initial, scope, interaction }));
      },
    };
  };
}
