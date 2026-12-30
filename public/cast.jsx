// The cast page, and what a character's own page adds.
import { h } from 'preact';
import { ColorButtons, ColorChip, mountRoot, NewLink } from './components.js';
import { foldIsOpen, noteUrl, setPage, watchTables } from './shared.js';
import { NoteLink, Passages } from './world-components.js';
import { world } from './data.js';
import { colorInitials, source, stepName } from './world-parts.js';

/** @typedef {import('../lib/types.js').Who} Who */
/** @typedef {import('../lib/types.js').CastMember} CastMember */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** @param {{ theme: import('../lib/types.js').Theme }} props */
const ThemeCard = ({ theme: t }) => <div class="rel-card"><h3>{t.label}</h3><p dangerouslySetInnerHTML={{ __html: `${t.html} ${source(t.from)}` }}></p></div>;

/* ---------- /cast ---------- */
/** @param {string} a @param {string} b */
const relKey = (a, b) => [a, b].sort().join('|');
/** @param {string} a @param {string} b */
const anchor = (a, b) => `rel-${[a, b].sort().join('-').replace(/[^\p{L}\p{N}-]+/gu, '-').toLowerCase()}`;

/** @param {{ magic: Magic, now: import('../lib/types.js').Person['now'] }} props */
function StepTag({ magic, now }) {
  const short = now.complete ? 'Top' : now.step ? `Step ${now.step} of ${magic.ladder.steps.length}` : 'Not yet';
  return <span class={`step-tag${now.step ? '' : ' is-none'}`} title={stepName(now)}>{short}</span>;
}

/**
 * What a character's colors add up to so far: their triple or fused pairs if any, otherwise
 * the color leading a pair seasoned with the other, otherwise what they've drunk.
 * @param {{ magic: Magic, now: import('../lib/types.js').Person['now'] }} props
 */
function SoFar({ magic, now }) {
  const chip = (/** @type {string} */ name) => <ColorChip magic={magic} name={name} />;
  const combo = (/** @type {{ key: string, name: string }} */ x) => <a href={'/combo/' + x.key} data-combo={x.key}>{x.name}</a>;
  const spaced = (/** @type {string[]} */ names) => names.map((c, i) => <>{i ? ' ' : ''}{chip(c)}</>);
  if (now.triple?.stage === 'fused') {
    const t = magic.triples.find((x) => x.key === now.triple?.key);
    if (t) return combo(t);
  }
  const fused = now.pairs.filter((p) => p.stage === 'fused').map((p) => magic.pairs.find((x) => x.key === p.key)).filter(p => p !== undefined);
  if (fused.length) {
    // A color drunk after the fusion is part of no fused pair yet, but still counts.
    const loose = now.drunk.filter((c) => !now.pairs.some((p) => p.stage === 'fused' && p.colors.includes(c)));
    return <>{fused.map((x, i) => <>{i ? ', ' : ''}{combo(x)}</>)}{loose.length ? <>, plus {spaced(loose)}</> : ''}</>;
  }
  const seasoning = now.pairs.find((p) => p.stage === 'seasoning');
  if (seasoning) {
    const other = seasoning.colors.find((c) => c !== seasoning.lead);
    if (!other) return chip(seasoning.lead);
    return <>{chip(seasoning.lead)}, seasoned with {chip(other)}</>;
  }
  return <>{spaced(now.drunk)}</>;
}

/** @param {{ person: CastMember, people: CastMember[], bonds: number }} props */
function Profile({ person: p, people, bonds }) {
  const magic = world.magic;
  const person = magic?.people.find((x) => x.id === p.id);
  const held = person?.colors ?? [];
  /** @param {string} name */
  const property = (name) => Object.entries(p.props).find(([k, v]) => k.toLowerCase() === name && String(v ?? '').trim())?.[1];
  const beginning = property('age at beginning');
  const age = beginning ?? property('age');
  const step = magic && person ? <StepTag magic={magic} now={person.now} /> : null;
  const far = !magic || !person ? null : person.now.drunk.length ? <SoFar magic={magic} now={person.now} /> : <span class="none">None yet</span>;
  // Readers get the planned colors as numbered words, so the order never rests on color alone.
  const planned = magic && world.canEdit
    ? <ColorButtons magic={magic} id={p.id} title={p.title} held={held} initials={new Map(colorInitials())} />
    : magic && held.length ? <ol class="plan-list">{held.map((c, i) => <li key={c}><b>{i + 1}</b> <ColorChip magic={magic} name={c} /></li>)}</ol>
      : <span class="none">None set</span>;
  return (<tr>
    <th scope="row"><a class="cast-name" href={noteUrl(p.id)} data-note={p.id}>{p.title}</a>
      {person && <span class="cast-now">{step}{person.now.drunk.length ? <> {far}</> : ''}</span>}
      {/* position.js reopens rows by setting this attribute, so it isn't state. */}
      <button type="button" class="cast-details" data-for={p.id} aria-label={'Details for ' + p.title} aria-expanded="false"
        onClick={(/** @type {Event} */ e) => {
          const button = /** @type {HTMLButtonElement} */ (e.currentTarget);
          button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
        }}>Details</button>
    </th>
    <td class="cast-age"><span class="cast-label">Age </span>{String(age ?? '—')}{beginning != null && <> <small>at beginning</small></>}</td>
    <td class="cast-plan"><span class="cast-label">Planned colors</span>{planned}</td>
    <td class="cast-step">{step}</td>
    <td class="cast-far">{far}</td>
    <td class="num"><span class="cast-label">Bonds </span>{bonds} of {people.length - 1}</td>
  </tr>);
}

function Roster() {
  const { cast, magic } = world;
  const writable = world.canEdit && magic;
  const people = cast.people;
  return (<section class="hub-section cast-section">
    <div class="hub-bar"><h2 class="hub-h">Everyone</h2>{writable && <p>Plan buttons save immediately. Numbers show drinking order. {magic.mostColors} colors at most.</p>}</div>
    {writable && <p class="hub-sub cast-key">{colorInitials().map(([name, initial], i) => <>{i ? ' ' : ''}<span key={name}><b>{initial}</b> <span class="hue" style={'--c:' + (magic.hexes[name] ?? '')}>{name}</span></span></>)}</p>}
    <p class="scroll-hint" hidden>Scroll sideways for more columns.</p>
    <div class="table-scroll cast-scroll" role="region" aria-label="Everyone"><table class="roster cast-roster">
      <thead><tr><th scope="col">Name</th><th scope="col">Age</th><th scope="col">{writable ? 'Planned colors' : 'Colors'}</th><th scope="col" class="cast-step">Step</th><th scope="col" class="cast-far">So far</th><th scope="col" class="num">Bonds</th></tr></thead>
      <tbody>{people.map((p) => (<Profile key={p.id} person={p} people={people}
        bonds={cast.relationships.filter((r) => r.a.id === p.id || r.b.id === p.id).length} />))}</tbody>
    </table></div>
  </section>);
}

/** Who has something written about whom, as a grid. */
function Matrix() {
  const { cast } = world;
  const people = cast.people;
  const rels = new Map(cast.relationships.map((r) => [relKey(r.a.id, r.b.id), r]));
  // First names keep the matrix narrow. Two people who share one are both written out.
  const first = (/** @type {Who} */ p) => p.title.split(' ')[0];
  const short = (/** @type {Who} */ p) => (people.filter((x) => first(x) === first(p)).length > 1 ? p.title : first(p) ?? p.title);
  /** @param {CastMember} a @param {CastMember} b */
  const cell = (a, b) => {
    if (a.id === b.id) return <td key={b.id} class="diag-plain"></td>;
    const r = rels.get(relKey(a.id, b.id));
    const names = `${short(a)} and ${short(b)}`;
    return r
      ? <td key={b.id} class="rel-has"><a href={'#' + anchor(a.id, b.id)} aria-label={`${names}: ${r.entries.length} passages`}>{r.entries.length}</a></td>
      : <td key={b.id} class="rel-gap" aria-label={`${names}: nothing written`}></td>;
  };
  return (<section class="hub-section">
    <div class="hub-bar"><h2 class="hub-h">Who has what written about whom</h2>{cast.relationships.length > 0 && <a href="#relationships">View relationship passages ↓</a>}</div>
    <p class="hub-sub">Numbers count the passages about that pair, across every note. Blank squares are relationships nothing in the vault covers yet.</p>
    <p class="scroll-hint" hidden>Scroll sideways for more columns.</p>
    <div class="table-scroll matrix-scroll" role="region" aria-label="Who has what written about whom"><table class="matrix rel-matrix">
      <thead><tr><td></td>{people.map((p) => <th key={p.id} scope="col"><a href={noteUrl(p.id)} data-note={p.id}>{short(p)}</a></th>)}</tr></thead>
      <tbody>{people.map((a) => <tr key={a.id}><th scope="row"><a href={noteUrl(a.id)} data-note={a.id}>{short(a)}</a></th>{people.map((b) => cell(a, b))}</tr>)}</tbody>
    </table></div>
  </section>);
}

/** Passages arrive from the server already rendered, so they go in as they are. */
function Cast() {
  const { cast } = world;
  const themes = cast.people.flatMap((p) => p.themes);
  return <>
    <header class="hub-head"><h1 class="view-title">Cast</h1>
      <p class="meta"><span>{cast.people.length} characters</span><span>{cast.relationships.length} relationships written</span><span>{cast.gaps.length} with nothing yet</span></p>
      <NewLink label="New character" type="Character" /></header>
    <Roster />
    <Matrix />
    {themes.length > 0 && (<section class="hub-section"><h2 class="hub-h">Character tensions</h2>
      {themes.map((t) => <ThemeCard theme={t} />)}</section>)}
    <section class="hub-section" id="relationships"><h2 class="hub-h">Every relationship</h2>
      {cast.relationships.length ? cast.relationships.map((r) => (<div class="rel-card" key={anchor(r.a.id, r.b.id)} id={anchor(r.a.id, r.b.id)}>
          <h3><NoteLink of={r.a} /> <span>{'&'}</span> <NoteLink of={r.b} /></h3>
          <Passages list={r.entries} /></div>))
        : <p class="none">Nothing written about two characters together yet.</p>}</section>
    {cast.gaps.length > 0 && (<details class="fold hub-section" data-fold="cast-gaps" open={foldIsOpen('cast-gaps')}><summary><h2 class="hub-h">Not written yet ({cast.gaps.length})</h2></summary>
      <ul class="gap-list">{cast.gaps.map((g) => <li key={relKey(g.a.id, g.b.id)}><NoteLink of={g.a} /> and <NoteLink of={g.b} /></li>)}</ul></details>)}
  </>;
}

/* ---------- what a character's page adds ---------- */
/** @param {{ note: import('../lib/types.js').NotePage }} props */
export const CharacterPanels = ({ note }) => <>
  {/* Their latest standing sits just above these (public/status-card.jsx). These are filled in by
       the page once it's showing: see public/abilities.jsx and public/advancement.jsx. */}
  {world.magic && <><div data-abilities={note.id}></div><div data-advancement={note.id}></div></>}
  {(note.relationships?.length > 0 || note.themes?.length > 0) && (<section class="refs refs-quiet"><h2 class="refs-head" id="their_relationships">Relationships <span>{note.relationships.length}</span></h2>
    <p class="refs-note">Gathered from every note that writes about these two together.</p>
    {note.themes.map((t) => <ThemeCard theme={t} />)}
    {note.relationships.map((r) => <div class="rel-card"><h3><NoteLink of={r.with} /></h3><Passages list={r.entries} /></div>)}
  </section>)}
</>;

/** @returns {import('./navigation.js').View} */
export const viewCast = () => {
  setPage('Cast', [{ label: 'Cast' }]);
  return {
    html: '<div class="wide hub" data-cast></div>',
    wire: (root, scope) => {
      const host = root.querySelector('[data-cast]');
      if (!host) throw Error('Missing cast host');
      mountRoot(scope, host)(h(Cast, {}));
      scope.dispose(watchTables(host.querySelectorAll('.table-scroll')));
    },
  };
};
