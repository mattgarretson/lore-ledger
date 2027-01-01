// The cast page, and what a character's own page adds.
import { Badge, Button, LinkButton, Prose, Table, Text } from './entis/index.js';
import { ColorButtons, ColorChip, Entries, Entry, Fold, Html, NewLink, PageHead, preactView, Rows, Section } from './components.js';
import { noteUrl, setPage } from './shared.js';
import { ComboLink, NoteLink, Passages } from './world-components.js';
import { world } from './data.js';
import { colorInitials, source, stepName } from './world-parts.js';

/** @typedef {import('../lib/types.js').Who} Who */
/** @typedef {import('../lib/types.js').CastMember} CastMember */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** What pulls at a character, by name. @param {{ themes: import('../lib/types.js').Theme[] }} props */
const Themes = ({ themes }) => <Rows label="Character tensions" rows={themes.map((t) => ({ title: t.label, text: <Html html={`${t.html} ${source(t.from)}`} /> }))} />;

/* ---------- /cast ---------- */
/** @param {string} a @param {string} b */
const relKey = (a, b) => [a, b].sort().join('|');
/** @param {string} a @param {string} b */
const anchor = (a, b) => `rel-${[a, b].sort().join('-').replace(/[^\p{L}\p{N}-]+/gu, '-').toLowerCase()}`;

/** @param {{ magic: Magic, now: import('../lib/types.js').Person['now'] }} props */
function StepTag({ magic, now }) {
  const short = now.complete ? 'Top' : now.step ? `Step ${now.step} of ${magic.ladder.steps.length}` : 'Not yet';
  return <Badge title={stepName(now)}>{short}</Badge>;
}

/**
 * What a character's colors add up to so far: their triple or fused pairs if any, otherwise
 * the color leading a pair seasoned with the other, otherwise what they've drunk.
 * @param {{ magic: Magic, now: import('../lib/types.js').Person['now'] }} props
 */
function SoFar({ magic, now }) {
  const chip = (/** @type {string} */ name) => <ColorChip name={name} />;
  const spaced = (/** @type {string[]} */ names) => names.map((c, i) => <>{i ? ' ' : ''}{chip(c)}</>);
  if (now.triple?.stage === 'fused') {
    const t = magic.triples.find((x) => x.key === now.triple?.key);
    if (t) return <ComboLink of={t} />;
  }
  const fused = now.pairs.filter((p) => p.stage === 'fused').map((p) => magic.pairs.find((x) => x.key === p.key)).filter(p => p !== undefined);
  if (fused.length) {
    // A color drunk after the fusion is part of no fused pair yet, but still counts.
    const loose = now.drunk.filter((c) => !now.pairs.some((p) => p.stage === 'fused' && p.colors.includes(c)));
    return <>{fused.map((x, i) => <>{i ? ', ' : ''}<ComboLink of={x} /></>)}{loose.length ? <>, plus {spaced(loose)}</> : ''}</>;
  }
  const seasoning = now.pairs.find((p) => p.stage === 'seasoning');
  if (seasoning) {
    const other = seasoning.colors.find((c) => c !== seasoning.lead);
    if (!other) return chip(seasoning.lead);
    return <>{chip(seasoning.lead)}, seasoned with {chip(other)}</>;
  }
  return <>{spaced(now.drunk)}</>;
}

function Roster() {
  const { cast, magic } = world;
  const people = cast.people;
  const writable = world.canEdit && magic;
  const initials = magic ? new Map(colorInitials()) : undefined;
  const climber = (/** @type {CastMember} */ p) => magic?.people.find((x) => x.id === p.id);
  const bonds = (/** @type {CastMember} */ p) => cast.relationships.filter((r) => r.a.id === p.id || r.b.id === p.id).length;
  /** @param {CastMember} p @param {string} name */
  const property = (p, name) => Object.entries(p.props).find(([k, v]) => k.toLowerCase() === name && String(v ?? '').trim())?.[1];
  const age = (/** @type {CastMember} */ p) => property(p, 'age at beginning') ?? property(p, 'age');
  const step = (/** @type {CastMember} */ p) => { const person = climber(p); return magic && person ? <StepTag magic={magic} now={person.now} /> : null; };
  const far = (/** @type {CastMember} */ p) => {
    const person = climber(p);
    return !magic || !person ? null : person.now.drunk.length ? <SoFar magic={magic} now={person.now} /> : 'None yet';
  };
  // Readers get the planned colors as numbered words, so the order never rests on color alone.
  const planned = (/** @type {CastMember} */ p) => {
    const held = climber(p)?.colors ?? [];
    return magic && world.canEdit ? <ColorButtons magic={magic} id={p.id} title={p.title} held={held} initials={initials} />
      : held.length ? <ol class="plan-list">{held.map((c, i) => <li key={c}><strong>{i + 1}</strong> <ColorChip name={c} /></li>)}</ol> : 'None set';
  };
  // On a phone each cell sits under the last, so it says what it is.
  const label = (/** @type {string} */ words) => <span class="cell-label">{words} </span>;
  return (<Section title="Everyone" flush lead={writable ? `Plan buttons save immediately. Numbers show drinking order. ${magic.mostColors} colors at most.` : undefined}>
    <Table className="cast-table" caption="Everyone" captionHidden rows={people} rowKey={(p) => p.id} columns={[
      { key: 'title', header: 'Name', sortable: true, rowHeader: true, render: (p) => <><NoteLink of={p} /><span class="cast-now">{step(p)} {climber(p)?.now.drunk.length ? far(p) : ''}</span>
        {/* position.js reopens rows by setting this attribute, so it isn't state. */}
        <Button size="sm" variant="secondary" className="cast-details" data-for={p.id} aria-label={'Details for ' + p.title} aria-expanded="false"
          onClick={(/** @type {{ currentTarget: HTMLButtonElement }} */ { currentTarget: button }) => button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'))}>Details</Button></> },
      { key: 'age', header: 'Age', sortable: true, data: () => ({ 'data-cell': 'age' }), sortValue: (p) => { const n = age(p); return n == null ? null : typeof n === 'number' ? n : String(n); },
        render: (p) => <>{label('Age')}{String(age(p) ?? 'Not set')}{property(p, 'age at beginning') != null && <> <small>at beginning</small></>}</> },
      { key: 'plan', header: writable ? 'Planned colors' : 'Colors', data: () => ({ 'data-cell': 'plan' }), render: (p) => <>{label('Planned colors')}{planned(p)}</> },
      { key: 'step', header: 'Step', sortable: true, data: () => ({ 'data-cell': 'step' }), sortValue: (p) => climber(p)?.now.step ?? 0, render: step },
      { key: 'far', header: 'So far', data: () => ({ 'data-cell': 'far' }), render: far },
      { key: 'bonds', header: 'Bonds', align: 'end', sortable: true, sortValue: bonds, data: () => ({ 'data-cell': 'bonds' }), render: (p) => <>{label('Bonds')}{bonds(p)} of {people.length - 1}</> },
    ]} />
  </Section>);
}

/** Who has something written about whom, as a grid. */
function Matrix() {
  const { cast } = world;
  const people = cast.people;
  const rels = new Map(cast.relationships.map((r) => [relKey(r.a.id, r.b.id), r]));
  // First names keep the grid narrow. Two people who share one are both written out.
  const first = (/** @type {Who} */ p) => p.title.split(' ')[0];
  const short = (/** @type {Who} */ p) => (people.filter((x) => first(x) === first(p)).length > 1 ? p.title : first(p) ?? p.title);
  const name = (/** @type {Who} */ p) => <a class="gu-link" href={noteUrl(p.id)} data-note={p.id}>{short(p)}</a>;
  /** @param {CastMember} a @param {CastMember} b */
  const cell = (a, b) => {
    if (a.id === b.id) return null;
    const r = rels.get(relKey(a.id, b.id));
    const names = `${short(a)} and ${short(b)}`;
    return r ? <a class="gu-link" href={'#' + anchor(a.id, b.id)} aria-label={`${names}: ${r.entries.length} passages`}>{r.entries.length}</a>
      : <span class="gu-sr-only">{names}: nothing written</span>;
  };
  const title = 'Who has what written about whom';
  return (<Section title={title} flush lead="Numbers count the passages about that pair, across every note. Blank squares are relationships nothing in the vault covers yet."
    actions={cast.relationships.length > 0 && <LinkButton size="sm" variant="ghost" href="#relationships">View relationship passages ↓</LinkButton>}>
    <Table className="rel-matrix" caption={title} captionHidden density="compact" variant="grid" rows={people} rowKey={(p) => p.id} columns={[
      { key: 'name', header: 'Name', rowHeader: true, render: name },
      ...people.map((b) => ({ key: b.id, header: short(b), head: name(b), align: /** @type {const} */ ('center'), render: (/** @type {CastMember} */ a) => cell(a, b) })),
    ]} />
  </Section>);
}

function Cast() {
  const { cast } = world;
  const themes = cast.people.flatMap((p) => p.themes);
  return <>
    <PageHead title="Cast" meta={<><span>{cast.people.length} characters</span><span>{cast.relationships.length} relationships written</span><span>{cast.gaps.length} with nothing yet</span></>}>
      <NewLink label="New character" type="Character" main /></PageHead>
    <Roster />
    <Matrix />
    {themes.length > 0 && <Section title="Character tensions"><Themes themes={themes} /></Section>}
    <Section title="Every relationship" id="relationships">
      {cast.relationships.length ? (<Entries label="Every relationship" class="two-links">{cast.relationships.map((r) => (
        <Entry key={anchor(r.a.id, r.b.id)} id={anchor(r.a.id, r.b.id)} title={<><NoteLink of={r.a} /> and <NoteLink of={r.b} /></>}><Passages list={r.entries} /></Entry>))}</Entries>)
        : <Text kind="note">Nothing written about two characters together yet.</Text>}</Section>
    {cast.gaps.length > 0 && (<Fold id="cast-gaps" summary={`Not written yet (${cast.gaps.length})`}>
      <Prose className="gap-list"><ul>{cast.gaps.map((g) => <li key={relKey(g.a.id, g.b.id)}><NoteLink of={g.a} /> and <NoteLink of={g.b} /></li>)}</ul></Prose></Fold>)}
  </>;
}

/* ---------- what a character's page adds ---------- */
/** @param {{ note: import('../lib/types.js').NotePage }} props */
export const CharacterPanels = ({ note }) => <>
  {/* Their latest standing sits just above these (public/status-card.jsx). These are filled in by
       the page once it's showing: see public/abilities.jsx and public/advancement.jsx. */}
  {world.magic && <><div data-abilities={note.id}></div><div data-advancement={note.id}></div></>}
  {(note.relationships?.length > 0 || note.themes?.length > 0) && (<Section title="Relationships" id="their_relationships" lead={note.relationships.length || undefined} sub="Gathered from every note that writes about these two together.">
    {note.themes.length > 0 && <Themes themes={note.themes} />}
    {note.relationships.length > 0 && <Entries label="Relationships">{note.relationships.map((r) => <Entry key={r.with.id} title={<NoteLink of={r.with} />}><Passages list={r.entries} /></Entry>)}</Entries>}
  </Section>)}
</>;

/** @returns {import('./navigation.js').View} */
export const viewCast = () => {
  setPage('Cast', [{ label: 'Cast' }]);
  return preactView('', <Cast />);
};
