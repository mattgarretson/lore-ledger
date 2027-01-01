// The pages that come from one note or a plain list of them.
import { $, esc, encPath, folderCrumbs, main, noteUrl, plural, pluralOf, relTime, setPage, watchTables } from './shared.js';
import { index, notesById, world } from './data.js';
import { CharacterPanels } from './cast.js';
import { NoteLink } from './world-components.js';
import { Undecided } from './decisions.js';
import { abilityDay, abilityNeeds, hex, joined, needsFixingItems, pairsToReview } from './world-parts.js';
import { h } from 'preact';
import { Fold, mountRoot, NewLink, PageHead, preactView } from './components.js';
import { AdvancementPanel } from './advancement.js';
import { eventsByDay } from './day.js';
import { AbilitiesPanel } from './abilities.js';
import { AbilityPartsPanel, GrowthNow, HowLearned, LearnedAt, ProgressList } from './ability-parts.js';
import { StatusCard } from './status-card.js';
import { askToAdd, isEditing, onEditingChange, setEditing } from './edit-mode.js';
import { onDraftClose, pageDrafts } from './drafts.js';
import { draftLabels } from './draft-labels.js';
import { wireNoteBullets } from './inline-edit.js';
import { recentlyEdited, recentlyViewed } from './palette.js';
import { decode } from './navigation.js';

/** @typedef {import('../lib/types.js').NoteSummary} Summary */
/** @typedef {import('../lib/types.js').TaskItem} Task */

/** Sections on the home page: one per Type with more than one note. */
function typeSections() {
  /** @type {Map<string, Summary[]>} */
  const groups = new Map();
  for (const note of index.notes) {
    if (note.isBase) continue;
    const type = note.type ? String(note.type) : '';
    const group = groups.get(type) ?? [];
    group.push(note);
    groups.set(type, group);
  }
  const big = [...groups.entries()].filter(([, list]) => list.length > 1);
  const rest = [...groups.values()].filter((list) => list.length === 1).flat();
  big.sort((a, b) => b[1].length - a[1].length);
  return { big, rest };
}

/** Properties that tell these notes apart; a column of one repeated value says nothing. */
/** @param {Summary[]} list */
function usefulColumns(list) {
  /** @type {Map<string, string[]>} */
  const seen = new Map();
  for (const note of list) {
    for (const [key, value] of Object.entries(note.props)) {
      if (['type', 'tags', 'aliases', 'colors'].includes(key.toLowerCase())) continue;
      const values = seen.get(key) ?? [];
      values.push(String(value));
      seen.set(key, values);
    }
  }
  return [...seen.entries()]
    .filter(([key, values]) => {
      if (values.length < list.length / 2 || new Set(values).size < 2) return false;
      // "Full name" mostly restates the Name column.
      const restating = list.filter((n) => String(n.props[key]).toLowerCase() === n.title.toLowerCase()).length;
      return restating < list.length / 2;
    })
    .map(([key]) => key)
    .slice(0, 3);
}

/** @param {Summary[]} list */
function duplicateTitles(list) {
  /** @type {Set<string>} */
  const titles = new Set();
  /** @type {Set<string>} */
  const duplicates = new Set();
  for (const n of list) {
    if (titles.has(n.title)) duplicates.add(n.title);
    titles.add(n.title);
  }
  return duplicates;
}

/** @param {{ note: Summary }} props */
const IndexPath = ({ note: n }) => {
  // A Markdown file named Table.base.md already retains its suffix in the ID.
  const path = n.isBase ? n.id : (n.folder ? n.folder + '/' : '') + n.name + '.md';
  return <small class="index-path">{path}</small>;
};

/** `plain` is for a list of one type, where saying it on every row, and where the file is, only gets
 * in the way. In a `folder`, a note kept further down still says where.
 * @param {{ list: Summary[], showPaths?: boolean, plain?: boolean, folder?: string }} props */
function RowList({ list, showPaths, plain, folder }) {
  const duplicates = duplicateTitles(list);
  return (<ul class="rows index-rows">{list.map(n => (<li key={n.id}><a class="row" href={noteUrl(n.id)} data-note={n.id}>
    <span class="index-title"><strong>{n.title}</strong>{n.type && !plain && <span>{n.type}</span>}</span>
    {((showPaths && !plain) || (folder !== undefined && n.folder !== folder) || duplicates.has(n.title) || n.title !== n.name || n.isBase) && <IndexPath note={n} />}
    {n.excerpt && <span class="sub">{n.excerpt}</span>}
  </a></li>))}</ul>);
}

/** A property's value that is a whole [[link]]. @param {{ item: import('../lib/types.js').PropertyItem }} props */
const PropertyLink = ({ item: { text, link } }) => link
  ? <a class={link.wanted ? 'wl wanted' : 'wl'} aria-description={link.wanted ? 'Note not written yet' : undefined} href={link.href} data-note={link.id}>{text}</a>
  : text;

/** One property of a note, for a table cell. @param {{ note: Summary, name: string }} props */
function PropertyCell({ note, name }) {
  const shown = note.shown && Object.hasOwn(note.shown, name) ? note.shown[name] : undefined;
  if (shown) return <>{shown.map((item, i) => <>{i ? ', ' : ''}<PropertyLink item={item} /></>)}</>;
  const value = note.props[name];
  return Array.isArray(value) ? value.join(', ') : String(value ?? '—');
}

/** @param {{ list: Summary[], columns: string[], label: string }} props */
function PropertyTable({ list, columns, label }) {
  const duplicates = duplicateTitles(list);
  return <><p class="scroll-hint" hidden>Scroll sideways for more columns.</p>
    <div class="table-scroll" role="region" aria-label={label}>
    <table class="roster"><thead><tr><th scope="col">Name</th>{columns.map(c => <th scope="col">{c}</th>)}</tr></thead>
    <tbody>{list.map(n => (<tr key={n.id}>
      <th scope="row"><a href={noteUrl(n.id)} data-note={n.id}>{n.title}{duplicates.has(n.title) && <IndexPath note={n} />}</a></th>
      {columns.map(c => <td><PropertyCell note={n} name={c} /></td>)}</tr>))}</tbody>
  </table></div></>;
}

function HomeIndex() {
  const { big, rest } = typeSections();
  const tables = index.notes.filter(n => n.isBase);
  const plain = (/** @type {string} */ title, /** @type {Summary[]} */ list) => list.length > 0
    && <section><h2>{title}<small>{list.length}</small></h2><RowList list={list} /></section>;
  return <>{big.map(([type, list]) => {
    const columns = usefulColumns(list);
    const label = type ? (columns.length ? pluralOf(type) : type) : 'Other';
    const href = type === 'Character' ? '/cast' : '/browse/Type/' + encodeURIComponent(type);
    return (<section key={type}><header><h2>{type ? <a href={href}>{label}</a> : label}<small>{list.length}</small></h2>
        {type && <NewLink label={`New ${type.toLowerCase()}`} type={type} />}</header>
      {columns.length ? <PropertyTable list={list} columns={columns} label={label} /> : <RowList list={list} />}</section>);
  })}{plain('Working notes', rest)}{plain('Tables', tables)}</>;
}

/** The way to anything that doesn't add up, which a phone would otherwise only show in its menu. */
function HomeFix() {
  const { count } = needsFixingItems(world.magic);
  return count > 0 && <p class="home-fix"><a href="/open#needs-fixing"><span class="fix-icon" aria-hidden="true">!</span>{plural(count, 'issue')} to fix</a></p>;
}

/** The last few things the notes record by day, latest first. */
function HomeStory() {
  const events = [...eventsByDay(world.magic)].sort(([a], [b]) => b - a)
    .flatMap(([day, list]) => list.toReversed().map(event => ({ ...event, day }))).slice(0, 5);
  if (!events.length) return null;
  // Whether they could use an ability that day is worked out on the day's own page. A note with problems may say they couldn't.
  const unsure = new Set(world.magic?.people.filter(p => p.problems.length).map(p => p.id));
  return (<section class="home-story"><h2>Latest in the story</h2><ol>{events.map(e => (<li key={e.key}>
    <a href={'/day/' + e.day}>{e.approx ? '~' : ''}Day {e.day}</a>
    <div><a href={noteUrl(e.id, e.anchor)} data-note={e.id}>{e.title}</a>
      {e.ability
        ? e.progress
          ? <p>On <a href={noteUrl(e.ability.id)} data-note={e.ability.id}>{e.ability.title}</a>: <span dangerouslySetInnerHTML={{ __html: e.html ?? '' }}></span></p>
          : <p>{unsure.has(e.id) ? 'Has recorded' : 'Learned'} <a href={noteUrl(e.ability.id)} data-note={e.ability.id}>{e.ability.title}</a></p>
        : <p dangerouslySetInnerHTML={{ __html: e.html ?? '' }}></p>}</div>
  </li>))}</ol></section>);
}

/** @param {HTMLElement} root @param {import('./navigation.js').Scope} scope */
function wireHome(root, scope) {
  // Move the existing sections so keyboard and reading order follow the
  // single column, including in browsers that ignore CSS reading-flow.
  const narrow = matchMedia('(max-width: 1000px)');
  const lead = $('.home-lead', root);
  const side = $('.home-side', root);
  const work = [...side.querySelectorAll('.home-fix, .home-story, .home-edited')];
  const arrange = () => {
    const focused = document.activeElement;
    if (narrow.matches) lead.after(...work);
    else side.prepend(...work);
    if (focused instanceof HTMLElement && work.some(section => section.contains(focused))) {
      focused.focus({ preventScroll: true });
    }
  };
  if (narrow.matches) arrange();
  narrow.addEventListener('change', arrange, { signal: scope.signal });

  return watchTables(root.querySelectorAll('.home-grid .table-scroll'));
}

export function viewHome() {
  setPage(index.vaultName, [{ label: 'Overview' }]);
  const seen = recentlyViewed();
  const recent = recentlyEdited();
  const words = recent.reduce((sum, n) => sum + n.words, 0);
  const edited = recent.slice(0, 6);
  const duplicates = duplicateTitles(edited);
  const lead = seen.length ? seen : edited;
  const colors = world.magic?.colors ?? [];
  return preactView('wide overview', <>
    <header class="home-head"><h1>{index.vaultName}</h1>
      <div class="meta"><span>{plural(recent.length, 'note')}</span><span>{plural(words, 'word')}</span>{recent[0] && <span>Last edited {relTime(recent[0].mtime)}</span>}</div>
    </header>
    {colors.length > 0 && (<section class="home-magic">
      <header><h2>Colors</h2><a href="/colors">Pairs and triples <span aria-hidden="true">›</span></a></header>
      <div class="home-colors">{colors.map(c => <a key={c.key} class="color-card" href={'/colors/' + c.key} data-color={c.key} style={'--c:' + c.hex}><strong>{c.name}</strong><span class="label">{c.label}</span></a>)}</div>
    </section>)}
    <div class="home-grid">
      <div class="home-index">
        <section class="home-lead"><h2>{seen.length ? 'Recently viewed' : 'Recently edited'}</h2>
          {lead.length ? <RowList list={lead} /> : <p class="none">There are no notes in this vault yet.</p>}
        </section>
        <HomeIndex />
      </div>
      <div class="home-side">
        <HomeFix />
        <HomeStory />
        {seen.length > 0 && edited.length > 0 && (<section class="home-edited"><h2>Recently edited</h2>
          <ul class="rows mini">{edited.map(n => (<li key={n.id}><a href={noteUrl(n.id)} data-note={n.id}>
            <span class="edited-title">{n.title}{duplicates.has(n.title) && <IndexPath note={n} />}</span>
            <span>{relTime(n.mtime)}</span></a></li>))}</ul>
        </section>)}
        {index.tags.length > 0 && <section class="home-tags"><h2>Tags</h2><div>{index.tags.map(t => <a key={t.tag} href={'/tag/' + encPath(t.tag)}>#{t.tag}</a>)}</div></section>}
      </div>
    </div>
  </>, wireHome);
}

/** @param {{ groups: import('../lib/types.js').RefGroup[] }} props */
const RefGroups = ({ groups }) => <>{groups.map((g) => (<div class="ref-source" key={g.id}><h3><NoteLink of={g} />{g.type && <small>{g.type}</small>}</h3>
  {g.items.map((item) => <a class="snippet" href={noteUrl(g.id, item.slug)} dangerouslySetInnerHTML={{ __html: `${item.section ? `<span class="snippet-section">${esc(item.section)}</span>` : ''}${item.snippet || '<em>Shown inside this note</em>'}` }}></a>)}</div>))}</>;

/** @param {{ note: import('../lib/types.js').NotePage }} props */
function Properties({ note }) {
  // A character's colors are in the status card, so the rail doesn't repeat them.
  const carded = note.isCharacter && !!world.magic;
  const rows = note.propsView.filter(p => {
    const key = p.key.toLowerCase();
    if (key === 'type' || (carded && key === 'colors')) return false;
    // Plain tags already have a list. Keep any distinct property links.
    return key !== 'tags' || note.isCharacter || !note.tags.length || p.items.some(item => item.link || item.browse);
  });
  if (!rows.length) return null;
  const value = (/** @type {string} */ key, /** @type {(typeof rows)[number]['items'][number]} */ item) => {
    if (item.link) return <PropertyLink item={item} />;
    if (item.browse) return <a href={`/browse/${encodeURIComponent(key)}/${encodeURIComponent(item.text)}`}>{item.text}</a>;
    return item.text;
  };
  return (<section class="rail-section"><h2>Properties</h2><dl class="props">{rows.map((p) => (<div key={p.key}><dt>{p.key}</dt><dd>{p.items.length
    ? p.items.map((item, i) => <>{i ? ', ' : ''}{value(p.key, item)}</>) : <span class="none">Not set</span>}</dd></div>))}</dl></section>);
}

/** @typedef {{ note: import('../lib/types.js').NotePage, outline: import('../lib/types.js').Heading[], wide: boolean, long: boolean, editing: boolean }} NoteProps */

/** The outline and details beside a note. @param {Omit<NoteProps, 'editing'>} props */
function Rail({ note, outline, wide, long }) {
  const list = <ul class="outline">{outline.map(h => <li class={'l' + h.level}><a href={'#' + h.slug} data-outline={h.slug}>{h.text}</a></li>)}</ul>;
  // A character's outline sits with their other details behind one disclosure.
  const contents = outline.length > 0 && (note.isCharacter ? <section class="rail-section"><h2>On this page</h2>{list}</section>
    : <section class="rail-section"><details class="outline-toggle" open={wide}><summary>On this page</summary><h2>On this page</h2>{list}</details></section>);
  const carded = note.isCharacter && !!world.magic;
  const hasProps = note.propsView.some(p => {
    const key = p.key.toLowerCase();
    if (key === 'type' || (carded && key === 'colors')) return false;
    return key !== 'tags' || note.isCharacter || !note.tags.length || p.items.some(item => item.link || item.browse);
  });
  const props = <Properties note={note} />;
  const tags = note.tags.length > 0 && <section class="rail-section"><h2>Tags</h2><div class="note-tags">{note.tags.map((t, i) => <>{i ? ' ' : ''}<a class="tag" href={'/tag/' + encPath(t)}>#{t}</a></>)}</div></section>;
  const outgoing = note.outgoing.length > 0 && (<section class="rail-section links-section"><h2>Links to</h2><ul class="link-list">
    {note.outgoing.map(o => <li key={o.id}><NoteLink of={o} /></li>)}</ul></section>);
  if (note.isCharacter) {
    return (<aside class="rail" aria-label="Note navigation" data-after-prose={long ? null : ''}>
      <details class="note-details" open={wide}><summary>Details and outline</summary>{props}{tags}{contents}{outgoing}</details></aside>);
  }
  const extra = hasProps || note.tags.length > 0 || note.outgoing.length > 0;
  if (!outline.length && !extra) return null;
  return (<aside class="rail" aria-label="Note navigation">{contents}{extra
    && <details class="note-details" open={wide}><summary>Note details</summary>{props}{tags}{outgoing}</details>}</aside>);
}

/** Warnings can mean the model had to use a default. Show what was
 * written instead of presenting a guessed lead or fusion as a fact.
 * @param {{ note: import('./data.js').NotePage, ability: import('../lib/types.js').Ability }} props */
function AbilityRequirements({ note, ability }) {
  if (note.warnings.length) {
    const written = note.propsView.filter(p => /^(colors|needs|led by)$/i.test(p.key));
    if (!written.length) return <p class="none">No requirements listed.</p>;
    return (<dl class="ability-requirements">{written.map(p =>
      <div><dt>{p.key}</dt><dd>{p.items.map(i => i.text).join(', ') || 'Not set'}</dd></div>)}</dl>);
  }
  return <dl class="ability-requirements"><div><dt>Needs</dt><dd dangerouslySetInnerHTML={{ __html: abilityNeeds(ability) }}></dd></div></dl>;
}

/**
 * On an ability's page: what it needs, and everyone who lists it with their own version.
 * How well each of them does it comes from their levels, on their page or On a day.
 * @param {{ ability: import('../lib/types.js').Ability }} props
 */
function AbilityUsers({ ability: a }) {
  return (<section class="refs"><h2 class="refs-head">Who uses it <span>{a.users.length}</span></h2>{a.users.length
    ? (<ul class="ability-uses">{a.users.map((u) => (<li><NoteLink of={u} />{abilityDay(u) && <> <span class="ability-users">{abilityDay(u)}</span></>}{u.html && <div class="ability-own" dangerouslySetInnerHTML={{ __html: u.html }}></div>}
      <HowLearned how={u.learnedHow} day={u.day} />
      <GrowthNow growth={u.growth} level={u.level} since={u.since} />
      <LearnedAt learned={u.learnedAt} />
      <ProgressList progress={u.progress} calendar={index.calendar} /></li>))}</ul>)
    : <p class="none">Nobody lists it yet. A character picks it up with a line under <code>## Abilities</code> in their note: <code>- Day 400: [[{a.title}]]</code>.</p>}
  </section>);
}

/** The colors behind a character's name: what they've drunk, in order, joined the way they hold them.
 * Colors only planned are pale. Nothing without a color. @param {import('../lib/types.js').Person | undefined} person */
function nameSlab(person) {
  if (!person) return undefined;
  const { drunk, pairs, triple } = person.now;
  if (!drunk.length) {
    return person.colors.length ? joined(person.colors.map(c => `color-mix(in oklab, ${hex(c)} 34%, var(--surface))`), ['leads', 'leads']) : undefined;
  }
  const first = pairs.find(p => drunk.slice(0, 2).every(c => p.colors.includes(c)));
  return joined(drunk.map(hex), [first?.stage === 'fused' ? 'fused' : 'leads', triple?.stage === 'fused' ? 'fused' : 'leads']);
}

/** Everything on a note's page. It's drawn once: the edit button, the rail and the editors on
 * the note's own words are then worked directly by the functions below.
 * @param {NoteProps} props */
function NoteArticle({ note, outline, wide, long, editing }) {
  const person = note.isCharacter ? world.magic?.people.find(x => x.id === note.id) : undefined;
  const linked = note.linkedFrom.length;
  const mentioned = note.mentionedIn.length;
  const type = note.type && !note.isBase
    ? <a href={'/browse/Type/' + encodeURIComponent(note.type)}>{note.type}</a>
    : note.isBase ? 'Table' : '';
  const editable = note.isCharacter && index.canEdit;
  const slab = nameSlab(person);
  // On a character page the card and milestones carry the weight, so the reference sections step back.
  const quiet = note.isCharacter ? 'refs refs-quiet' : 'refs';
  const targets = long ? outline.filter(h => ['latest standing', 'abilities', 'advancement'].includes(h.text.trim().toLowerCase())) : [];
  return <>
    <article class={note.isCharacter ? `character-page${editing ? ' edit-mode-on' : ''}` : undefined}>
      <header class="note-head">
        {editable || slab ? (<div class={slab ? 'note-title-row slab' : 'note-title-row'} style={slab && 'background:' + slab}>
          <h1 class={slab && 'slab-title'}>{note.title}</h1>
          {editable && (<div class="note-tools">
            {person && <><button type="button" class="button-plain" data-add="milestone">New milestone</button>
              <button type="button" class="button-plain" data-add="ability">New ability</button></>}
            <button type="button" class="edit-mode-button" data-edit-mode="" aria-pressed={editing}>{editing ? 'Done editing' : 'Edit character'}</button>
          </div>)}
        </div>) : <h1>{note.title}</h1>}
        {person && <p class="standing-summary">{standingSummary(person).map((part, i) => <>{i ? ' ' : ''}<span>{part}</span></>)}</p>}
        {editable && <div class="edit-mode-note" data-edit-note="" role="status"></div>}
        <div class="meta">
          {type && <span class="eyebrow">{type}</span>}
          {!note.isBase && <span>{plural(note.words, 'word')}</span>}
          <span>Edited {relTime(note.mtime)}</span>
          {linked > 0 && <a href="#linked-from">{linked === 1 ? '1 note links here' : `${linked} notes link here`}</a>}
          {mentioned > 0 && <a href="#mentioned-in">Mentioned in {plural(mentioned, 'note')}</a>}
          {note.openTasks > 0 && <a href={'/open#' + encodeURIComponent(note.id)}>{plural(note.openTasks, 'open item')}</a>}
          {index.canEdit && <a href={'/edit/' + encPath(note.id)}>Edit source</a>}
          {!index.demo && <a href={note.obsidianUrl}>Open in Obsidian</a>}
        </div>
      </header>
      {note.warnings.length > 0 && (<div class="warning" role="alert">
        <p class="warning-head"><span class="fix-icon" aria-hidden="true">!</span> {note.warnings.length === 1 ? 'Something in this note doesn’t add up' : `${note.warnings.length} things in this note don’t add up`}</p>
        <ul>{note.warnings.map((w) => <li>{w}</li>)}</ul>
        {note.isCharacter && <p class="warning-foot"><a href="/open#needs-fixing">Everything that needs fixing</a></p>}
      </div>)}
      {targets.length > 0 && <nav class="section-jumps" aria-label="Jump to"><span>Jump to</span>{targets.map(h => <a href={'#' + h.slug}>{h.text}</a>)}</nav>}
      {note.ability && world.magic && <AbilityRequirements note={note} ability={note.ability} />}
      <div class="prose" dangerouslySetInnerHTML={{ __html: note.prose ?? (note.html || '<p class="empty">This note is empty.</p>') }}></div>
      {note.isCharacter && world.magic && <div data-status-card=""></div>}
      {note.isCharacter && <CharacterPanels note={note} />}
      {note.ability && world.magic && index.canEdit && <div data-ability-parts=""></div>}
      {note.ability && world.magic && <AbilityUsers ability={note.ability} />}
      <section class={quiet} id="linked-from">
        <h2 class="refs-head">Linked from <span>{linked || ''}</span></h2>
        {linked ? <RefGroups groups={note.linkedFrom} /> : <p class="none">No notes link here yet.</p>}
      </section>
      {mentioned > 0 && (<section class={quiet} id="mentioned-in">
        <h2 class="refs-head">Also mentioned in <span>{mentioned}</span></h2>
        <p class="refs-note">Passages that name this note without linking to it.</p>
        <RefGroups groups={note.mentionedIn} />
      </section>)}
    </article>
    <Rail note={note} outline={outline} wide={wide} long={long} />
  </>;
}

/** @param {import('../lib/types.js').NotePage} note */
export function viewNote(note) {
  setPage(`${note.title}`, [...folderCrumbs(note.folder), { label: note.title }]);

  const outline = note.isCharacter ? characterOutline(note)
    : note.headings.filter(h => Number.isInteger(h.level) && h.level >= 1 && h.level <= 6);
  const wide = matchMedia('(min-width: 1181px)');
  // A long story would bury the details, so those go above it. Otherwise the story comes first.
  const long = note.isCharacter && (note.prose ?? note.html).replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length > 120;
  const editable = note.isCharacter && index.canEdit;
  const tree = h(NoteArticle, { note, outline, wide: wide.matches, long, editing: editable && isEditing(note.id) });
  return preactView(`page source-page${note.isCharacter ? ' character-sheet' : ''}`, tree, (root, scope) => {
    wireNoteRail(root, wide, scope.signal);
    if (!note.isCharacter) {
      for (const link of root.querySelectorAll('.embed-source[data-note]')) {
        const source = notesById.get(link.getAttribute('data-note') ?? '');
        if (source && link.textContent !== source.title) link.prepend(source.title + ' › ');
      }
    }
    if (index.canEdit && !note.isBase) wireNoteBullets(note.id);
    if (editable) wireEditMode(root, scope, note.id);
    const props = { id: note.id, world, calendar: index.calendar };
    // The note's own first Advancement and Abilities headings, as the server finds them, so
    // "On this page" and links to those sections land on the panels that now show them.
    const anchor = (/** @type {RegExp} */ name) => note.headings.find((x) => name.test(x.text))?.slug;
    const card = root.querySelector('[data-status-card]');
    if (card) mountRoot(scope, card)(h(StatusCard, { ...props, powers: note.powers, canEdit: index.canEdit }));
    const advancement = root.querySelector('[data-advancement]');
    if (advancement) mountRoot(scope, advancement)(h(AdvancementPanel, { ...props, anchor: anchor(/^advancement$/i) ?? 'their_advancement' }));
    const parts = root.querySelector('[data-ability-parts]');
    // Which sections the note already has, by its own headings.
    const has = /** @type {const} */ (['Effects', 'Growth', 'Limitations']).filter((part) => note.headings.some((x) => x.text.trim().toLowerCase() === part.toLowerCase()));
    if (parts && note.ability) mountRoot(scope, parts)(h(AbilityPartsPanel, { ability: note.ability, has: [...has] }));
    const abilitiesEl = root.querySelector('[data-abilities]');
    if (abilitiesEl) mountRoot(scope, abilitiesEl)(h(AbilitiesPanel, { ...props, anchor: anchor(/^abilities$/i) }));
    root.querySelectorAll('.prose table').forEach((t, i) => {
      let wrap = t.parentElement;
      if (!wrap?.classList.contains('table-scroll')) {
        wrap = document.createElement('div');
        wrap.className = 'table-scroll';
        t.replaceWith(wrap);
        wrap.append(t);
      }
      if (note.isCharacter) return;
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('aria-label', `${note.title}, table ${i + 1}`);
      if (t.matches('.base-table') && t.querySelector('tbody tr:first-child td:first-child a[data-note]')) {
        t.classList.add('name-first');
      }
      wrap.insertAdjacentHTML('beforebegin', '<p class="scroll-hint" hidden>Scroll sideways for more columns.</p>');
    });
    const tables = root.querySelectorAll('.prose .table-scroll[role="region"]');
    if (tables.length) scope.dispose(watchTables(tables));
    scope.dispose(spyOnHeadings(outline));
  });
}

/** The same rail becomes disclosures in the reading order on narrow pages.
 * Move only the rail, keeping the live prose and any open bullet editors in place.
 * @param {HTMLElement} root @param {MediaQueryList} wide @param {AbortSignal} signal */
function wireNoteRail(root, wide, signal) {
  const rail = root.querySelector('.rail');
  if (!rail) return;
  const page = rail.closest('.source-page');
  const disclosures = rail.querySelectorAll('details');
  /** @type {Set<HTMLDetailsElement>} */
  const expanded = new Set();
  const arrange = () => {
    const focus = document.activeElement;
    const inside = focus instanceof HTMLElement && rail.contains(focus);
    for (const details of disclosures) {
      if (wide.matches) {
        if (details.open) expanded.add(details);
        else expanded.delete(details);
      }
      details.open = wide.matches || expanded.has(details) || details.contains(focus);
    }
    if (page) {
      if (wide.matches) page.append(rail);
      else if (rail.hasAttribute('data-after-prose')) $('.prose', page).after(rail);
      else $('.prose', page).before(rail);
    }
    if (inside) {
      const target = wide.matches && focus.matches('summary')
        ? focus.parentElement?.querySelector('a') ?? main : focus;
      target.focus({ preventScroll: true });
    }
  };
  if (!wide.matches) arrange();
  wide.addEventListener('change', arrange, { signal });
}

/**
 * The Edit button on a character's page: shows every editing control on the page, and hides them
 * again on Done editing, unless a form still has something in it.
 * @param {HTMLElement} root @param {import('./navigation.js').Scope} scope @param {string} id
 */
function wireEditMode(root, scope, id) {
  const button = root.querySelector('[data-edit-mode]');
  const article = root.querySelector('article.character-page');
  const note = root.querySelector('[data-edit-note]');
  if (!(button instanceof HTMLButtonElement) || !article || !note) return;
  const sync = () => {
    const on = isEditing(id);
    article.classList.toggle('edit-mode-on', on);
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'Done editing' : 'Edit character';
    note.textContent = '';
  };
  /** The forms that stop Done editing. An untouched milestone or ability form can just close. */
  const inTheWay = () => pageDrafts().filter((d) => d.note === id && (d.guarded || (d.kind !== 'milestone' && d.kind !== 'ability' && d.kind !== 'ability progress')));
  /** The field last used in each form, so a jump puts the cursor back where it was. @type {Map<string, HTMLElement>} */
  const lastField = new Map();
  root.addEventListener('focusin', (e) => {
    if (!(e.target instanceof HTMLElement) || !e.target.matches('textarea, input, select')) return;
    const serial = e.target.closest('[data-draft]')?.getAttribute('data-draft');
    if (serial) lastField.set(serial, e.target);
  }, { signal: scope.signal });
  /** Name each unfinished form, with a button that goes to it. */
  const list = () => {
    const open = inTheWay();
    note.textContent = '';
    if (!open.length) return;
    const lead = document.createElement('p');
    const stranded = open.filter((d) => main.querySelector(`.stranded[data-draft="${d.serial}"]`)).length;
    const one = open.length === 1;
    lead.textContent = stranded === open.length
      ? `${one ? 'One change' : `${open.length} changes`} couldn’t be put back on the page. Copy what you need from ${one ? 'its box' : 'each box'} at the top, then press Dismiss.`
      : `${one ? 'One form is' : `${open.length} forms are`} still open. Save or cancel ${one ? 'it' : 'each one'} first, so nothing you’ve typed is lost.${stranded ? ' A box at the top has Dismiss instead: copy what you need from it first.' : ''}`;
    const items = document.createElement('ul');
    const labels = draftLabels(open);
    open.forEach((draft, i) => {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.textContent = labels[i] ?? '';
      jump.addEventListener('click', () => {
        const host = root.querySelector(`[data-draft="${draft.serial}"]`);
        if (!(host instanceof HTMLElement)) return;
        host.scrollIntoView({ block: 'center' });
        const used = lastField.get(String(draft.serial));
        const field = used && host.contains(used) ? used : host.querySelector('textarea, input, select');
        if (field instanceof HTMLElement) field.focus({ preventScroll: true });
      });
      items.appendChild(document.createElement('li')).append(jump);
    });
    note.append(lead, items);
  };
  for (const add of root.querySelectorAll('[data-add]')) {
    add.addEventListener('click', () => askToAdd(id, add.getAttribute('data-add') === 'ability' ? 'ability' : 'milestone'), { signal: scope.signal });
  }
  scope.dispose(onEditingChange(sync));
  // Keep the list honest as forms are saved or cancelled.
  scope.dispose(onDraftClose(() => { if (note.firstChild) list(); }));
  button.addEventListener('click', () => {
    if (!isEditing(id)) return setEditing(id, true);
    // Never throw away input.
    if (inTheWay().length) return list();
    for (const d of pageDrafts().filter((d) => d.note === id)) d.discard();
    setEditing(id, false);
  }, { signal: scope.signal });
}

/**
 * A character's headings, split the way their page splits the note. The page shows the first
 * Advancement and the first Abilities section (with the headings under each) after the prose.
 * One can sit inside the other; each is still shown once, by itself.
 * @param {import('../lib/types.js').NotePage} note
 */
function splitOutline(note) {
  /** @typedef {import('../lib/types.js').Heading} Heading */
  const parts = { kept: /** @type {Heading[]} */ ([]), advancement: /** @type {Heading[]} */ ([]), abilities: /** @type {Heading[]} */ ([]) };
  if (note.prose === null) return { ...parts, kept: note.headings };
  /** @type {{ name: 'advancement' | 'abilities', level: number }[]} */
  const inside = [];
  for (const h of note.headings) {
    while (inside.length && h.level <= (inside.at(-1)?.level ?? 0)) inside.pop();
    const name = h.text.trim().toLowerCase();
    if ((name === 'advancement' || name === 'abilities') && !parts[name].length) inside.push({ name, level: h.level });
    parts[inside.at(-1)?.name ?? 'kept'].push(h);
  }
  return parts;
}

/**
 * A character page's headings in the order it shows them: their story, where they stand, their
 * abilities and milestones, then what others wrote. The ids the page adds itself use an
 * underscore, which a heading in a note can never produce, so the two can't collide.
 * @param {import('../lib/types.js').NotePage} note
 */
function characterOutline(note) {
  /** @typedef {import('../lib/types.js').Heading} Heading */
  const { kept, advancement, abilities } = splitOutline(note);
  const listed = (/** @type {Heading[]} */ list) => list.filter(h => h.level >= 2 && h.level <= 4);
  // A section's own heading is always listed, whatever its level, since its panel carries its id.
  const section = (/** @type {Heading[]} */ [head, ...under]) => head
    ? [{ ...head, level: Math.min(4, Math.max(2, head.level)) }, ...listed(under)] : [];
  /** @param {string} slug @param {string} text @returns {Heading} */
  const added = (slug, text) => ({ level: 2, text, slug, line: -1 });
  const climb = section(advancement), skills = section(abilities);
  const headings = world.magic
    ? [...listed(kept), added('latest_standing', 'Latest standing'), ...skills,
      ...(climb.length ? climb : [added('their_advancement', 'Advancement')])]
    : [...listed(kept), ...climb, ...skills];
  if (note.relationships?.length || note.themes?.length) headings.push(added('their_relationships', 'Relationships'));
  headings.push(added('linked-from', 'Linked from'));
  if (note.mentionedIn.length) headings.push(added('mentioned-in', 'Also mentioned in'));
  return headings;
}

/**
 * The one line under a character's name on a phone: their step, then the most useful thing to
 * know now. A color they only plan to drink is always called a plan.
 * @param {import('../lib/types.js').Person} person
 */
function standingSummary({ now, colors }) {
  const magic = world.magic;
  if (!magic) return [];
  const total = magic.ladder.steps.length;
  const step = now.complete ? `All ${total} steps done` : now.step ? `Step ${now.step} of ${total}` : 'Not a drinker yet';
  const fused = now.pairs.filter(p => p.stage === 'fused');
  const seasoning = now.pairs.filter(p => p.stage === 'seasoning');
  const pairName = (/** @type {{key:string, colors:string[]}} */ p) => magic.pairs.find(x => x.key === p.key)?.name ?? p.colors.join(' + ');
  const triple = now.triple?.stage === 'fused' ? magic.triples.find(x => x.key === now.triple?.key) : undefined;
  const [first] = fused, [lead] = seasoning;
  const fact = triple ? `${triple.name} fused`
    : fused.length > 1 ? `${fused.length} pairs fused`
    : first ? `${pairName(first)} fused`
    : seasoning.length > 1 ? `${seasoning.length} pairs seasoning`
    : lead ? `${lead.lead} leads ${lead.colors.find(c => c !== lead.lead) ?? pairName(lead)}`
    : now.drunk.length ? `Has drunk ${now.drunk.join(' and ')}`
    : colors.length ? `Plans ${colors.join(', then ')}`
    : 'No colors planned';
  return [step, fact];
}

/** @param {import('../lib/types.js').Heading[]} outline */
function spyOnHeadings(outline) {
  if (!outline.length) return () => {};
  const links = new Map([...main.querySelectorAll('[data-outline]')].map((a) => [a.getAttribute('data-outline'), a]));
  const rail = main.querySelector('.source-page .rail');
  /** @type {Element | undefined} */
  let active;
  let raf = 0;
  const update = () => {
    raf = 0;
    // Looked up each time and taken in page order: on a character's page a heading can move
    // between the card and the abilities list with edit mode.
    const heads = outline.map((h) => document.getElementById(h.slug)).filter((h) => h !== null)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let current = null;
    for (const h of heads) {
      if (h.getBoundingClientRect().top <= 110) current = h;
      else break;
    }
    // Near the end a short section may never reach the top of the window.
    if (rail && location.hash && scrollY + innerHeight >= document.documentElement.scrollHeight - 1) {
      const slug = decode(location.hash.slice(1));
      const target = heads.find(h => h.id === slug);
      if (target && target.getBoundingClientRect().top >= 0) current = target;
    }
    // A day jump centers the specific entry, often with the previous section still above it.
    const entry = document.activeElement?.closest('.adv-list > li');
    if (entry && entry.getBoundingClientRect().bottom > 110 && entry.getBoundingClientRect().top < innerHeight) {
      current = heads.find(h => entry.closest('.adv')?.contains(h)) ?? current;
    }
    const next = current ? links.get(current.id) : undefined;
    if (active === next) return;
    active?.classList.remove('active');
    active?.removeAttribute('aria-current');
    active = next;
    if (!active) return;
    active.classList.add('active');
    active.setAttribute('aria-current', 'location');
    // Follow a long outline without scrolling the document or a focused rail.
    if (rail && rail.scrollHeight > rail.clientHeight && !rail.contains(document.activeElement)) {
      const box = rail.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      if (row.top < box.top || row.bottom > box.bottom) rail.scrollTop += row.top - box.top - box.height / 2;
    }
  };
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  addEventListener('popstate', onScroll);
  rail?.addEventListener('click', onScroll);
  onScroll();
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onScroll);
    removeEventListener('popstate', onScroll);
    rail?.removeEventListener('click', onScroll);
  };
}

/** @param {import('../lib/types.js').Missing} missing */
export function viewMissing(missing) {
  setPage(`${missing.name}`, [{ label: missing.name }]);
  return preactView('wide narrow missing-note', <>
    <PageHead eyebrow="Not written yet" title={missing.name} />
    <p class="message">{missing.sources.length ? 'This note hasn’t been written yet. Follow a passage below to see where it was linked.' : 'There’s no note with this name. Check the spelling or use Search to find it.'}</p>
    <a class="missing-back" href="/">Back to the overview</a>
    <NewLink label="Write it now" name={missing.name} type={missing.sources.some((s) => s.items.some((i) => /^abilities$/i.test(i.section))) ? 'Ability' : undefined} />
    {!index.demo && <a class="button-link" href={missing.obsidianUrl}>Create it in Obsidian</a>}
    {missing.sources.length > 0 && <section class="refs"><h2 class="refs-head">Linked from <span>{missing.sources.length}</span></h2><RefGroups groups={missing.sources} /></section>}
  </>);
}

/** `making` is the new note this list has room for: one more of the type, or one more in the folder.
 * @param {{title:string, eyebrow:string, notes:Summary[], crumbsFor:import('./shared.js').Crumb[], making?:{label:string, type?:string, folder?:string}, plain?:boolean, folder?:string}} list */
export function viewList({ title, eyebrow, notes, crumbsFor, making, plain, folder }) {
  setPage(`${title}`, crumbsFor);
  const tables = notes.filter(n => n.isBase).length;
  const count = [plural(notes.length - tables, 'note'), tables && plural(tables, 'table')].filter(Boolean).join(' · ');
  return preactView('wide narrow lookup', <>
    <PageHead eyebrow={eyebrow} title={title} meta={<span>{count}</span>}>{making && <NewLink {...making} />}</PageHead>
    {notes.length ? <RowList list={notes} showPaths plain={plain} folder={folder} /> : <p class="message">No notes match this selection. <a href="/">Back to the overview</a></p>}
  </>);
}

/**
 * Mistakes to fix, above everything else on Open items: each character whose note says something
 * that doesn't add up, then anything else the magic notes disagree on. Always open, since these
 * aren't decisions but things that are wrong.
 */
function NeedsFixing() {
  const { people, other, count } = needsFixingItems(world.magic);
  if (!count) return null;
  const list = (/** @type {string[]} */ items) => <ul class="fix-list">{items.map((item) => <li>{item}</li>)}</ul>;
  return (<section class="task-group needs-fixing" aria-labelledby="needs-fixing">
    <h2 id="needs-fixing"><span class="fix-icon" aria-hidden="true">!</span> Needs fixing <small>{count}</small></h2>
    <p class="hub-sub">These don’t add up as written. The wiki won’t save a change that adds one, but it can’t stop what’s typed in Obsidian, so they end up here.</p>
    {people.map((p) => <><h3><a href={noteUrl(p.id)} data-note={p.id}>{p.title}</a></h3>{list(p.problems)}</>)}
    {other.length > 0 && <><h3><a href="/colors">In the magic notes</a></h3>{list(other)}</>}
  </section>);
}

/** @param {Task[]} tasks */
export function viewOpenItems(tasks) {
  setPage('Open items', [{ label: 'Open items' }]);
  const open = tasks.filter((t) => !t.checked);
  /** @typedef {{slug:string|null, tasks:Task[]}} TaskGroup */
  /** @type {Map<string, {title:string, sections:Map<string,TaskGroup>}>} */
  const byNote = new Map();
  for (const task of open) {
    /** @type {{title:string, sections:Map<string,TaskGroup>}} */
    const group = byNote.get(task.id) ?? { title: task.title, sections: new Map() };
    byNote.set(task.id, group);
    const key = task.section || '';
    const section = group.sections.get(key) ?? { slug: task.slug, tasks: [] };
    section.tasks.push(task);
    group.sections.set(key, section);
  }
  return preactView('wide narrow', <>
    <PageHead title="Open items" meta={<><span>What’s undecided across the vault, then every unchecked box.</span><a href="/archive">Finished</a></>}>{open.length > 0
      && <a class="button-link" href="/pick">Give me a random one</a>}{pairsToReview().length > 0 && <a class="button-link" href="/review">Review pairs</a>}</PageHead>
    <NeedsFixing />
    <Undecided />
    {open.length ? <h2 class="work-h">Unchecked tasks <small>{open.length}</small></h2> : <p class="message">Nothing open. Every checkbox in the vault is ticked.</p>}
    {[...byNote.entries()].map(([id, group]) => (<section class="task-group" key={id}><Fold id={'tasks:' + id} anchor={encodeURIComponent(id)}
      summary={<h3><a href={noteUrl(id)} data-note={id}>{group.title}</a> <small>{[...group.sections.values()].reduce((n, s) => n + s.tasks.length, 0)}</small></h3>}>
      {[...group.sections.entries()].map(([name, section]) => <>{name && <h4><a href={noteUrl(id, section.slug)}>{name}</a></h4>}
        <ul class="task-list">{section.tasks.map((t) => <li dangerouslySetInnerHTML={{ __html: t.html }}></li>)}</ul></>)}</Fold></section>))}
  </>);
}

export function viewWanted() {
  setPage('Notes to write', [{ label: 'Notes to write' }]);
  return preactView('wide narrow', <>
    <PageHead title="Notes to write" meta={<span>Linked from somewhere, but the note doesn’t exist yet. Write one and it drops off this list.</span>} />
    {index.wanted.length ? <ul class="rows wanted-rows">{index.wanted.map((w) => <li key={w.name}><a class="row" href={noteUrl(w.name)}><strong>{w.name}</strong></a><span class="sub-label">Linked from {w.sources.map((s, i) => <>{i ? ', ' : ''}<a href={noteUrl(s.id)} data-note={s.id}>{s.title}</a></>)}</span></li>)}</ul> : <p class="message">Every link in the vault points at a note that exists.</p>}
  </>);
}

/** What the wiki has changed lately. Only the newest change to a note can be undone, then the one
 * before it. An undone change stays in the list so it can be redone.
 * @param {import('../lib/types.js').RecentChange[]} changes */
export function viewChanges(changes) {
  setPage('Recent changes', [{ label: 'Recent changes' }]);
  const row = (/** @type {import('../lib/types.js').RecentChange} */ c) => (<li key={c.change}>
    <div class="archive-text">{c.label}</div>
    <p class="archive-foot">{notesById.has(c.id) ? <a class="from" href={noteUrl(c.id)} data-note={c.id}>{c.title}</a> : <span class="from">{c.title}</span>} <span class="when">{c.undone && 'Undone '}{relTime(c.at)}</span>
    {index.canEdit && (c.canUndo
      ? <button type="button" class="button-plain" data-undo-change={c.change} data-redo={c.undone}>{c.undone ? 'Redo' : 'Undo'}</button>
      : <span class="no-undo">Can’t be {c.undone ? 'redone' : 'undone'} now</span>)}</p>
  </li>);
  return preactView('wide pick', <>
    <PageHead title="Recent changes" meta={<span>What the wiki itself has changed in your notes, newest first.</span>} />
    {changes.length ? <><p class="undo-note"><strong>Undo</strong> puts the whole file back to how it was before that change, or takes a new note away. <strong>Redo</strong> brings that change back, until you save something else to the note. Both go one change at a time, and only while nothing else has changed the note since.</p>
    <ul class="archive-list">{changes.map(row)}</ul></> : <p class="message">No changes yet. Saves made here will be listed.</p>}
  </>);
}
