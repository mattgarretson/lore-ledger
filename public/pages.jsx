// The pages that come from one note or a plain list of them.
import { h, render } from 'preact';
import { Alert, Button, Card, Collapsible, DescriptionList, Empty, Grid, LinkButton, LinkRows, NameCard, Panes, Prose, Table, Text, Timeline } from './entis/index.js';
import { $, encPath, folderCrumbs, main, noteUrl, plural, pluralOf, relTime, setPage, watchTables } from './shared.js';
import { index, notesById, world } from './data.js';
import { CharacterPanels } from './cast.js';
import { Needs, NoteLink } from './world-components.js';
import { Undecided } from './decisions.js';
import { abilityDay, needsFixingItems, pairsToReview } from './world-parts.js';
import { Buttons, Colors, Entries, Entry, Fold, Html, Jumps, mountRoot, NewLink, PageHead, preactView, Rows, Section } from './components.js';
import { AdvancementPanel } from './advancement.js';
import { eventsByDay } from './day.js';
import { AbilitiesPanel } from './abilities.js';
import { AbilityPartsPanel, GrowthNow, HowLearned, LearnedAt, ProgressList } from './ability-parts.js';
import { StatusCard } from './status-card.js';
import { askToAdd, isEditing, onEditingChange, setEditing, useEditing } from './edit-mode.js';
import { onDraftClose, pageDrafts } from './drafts.js';
import { draftLabels } from './draft-labels.js';
import { dressBullets, wireNoteBullets } from './inline-edit.js';
import { recentlyEdited, recentlyViewed } from './palette.js';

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

/** Where a note is kept, when its title alone wouldn't say. @param {Summary} n */
// A Markdown file named Table.base.md already retains its suffix in the ID.
const pathOf = (n) => (n.isBase ? n.id : (n.folder ? n.folder + '/' : '') + n.name + '.md');

/** `plain` is for a list of one type, where saying it on every row, and where the file is, only gets
 * in the way. In a `folder`, a note kept further down still says where.
 * @param {{ label: string, list: Summary[], showPaths?: boolean, plain?: boolean, folder?: string }} props */
function RowList({ label, list, showPaths, plain, folder }) {
  const duplicates = duplicateTitles(list);
  return (<Rows class="index-rows" label={label} rows={list.map((n) => {
    const path = ((showPaths && !plain) || (folder !== undefined && n.folder !== folder) || duplicates.has(n.title) || n.title !== n.name || n.isBase) && pathOf(n);
    return { key: n.id, title: <a href={noteUrl(n.id)} data-note={n.id}>{n.title}</a>, end: !plain && n.type ? n.type : undefined,
      text: (path || n.excerpt) && <>{path && <span class="index-path">{path}</span>}{path && n.excerpt && '. '}{n.excerpt}</> };
  })} />);
}

/** A property's value that is a whole [[link]]. @param {{ item: import('../lib/types.js').PropertyItem }} props */
const PropertyLink = ({ item: { text, link } }) => link
  ? <a class={link.wanted ? 'wl wanted' : 'gu-link'} aria-description={link.wanted ? 'Note not written yet' : undefined} href={link.href} data-note={link.id}>{text}</a>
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
  return (<Table caption={label} captionHidden rows={list} rowKey={(n) => n.id} columns={[
    { key: 'title', header: 'Name', rowHeader: true, sortable: true, render: (n) => <><a class="gu-link" href={noteUrl(n.id)} data-note={n.id}>{n.title}</a>{duplicates.has(n.title) && <span class="index-path"> {pathOf(n)}</span>}</> },
    ...columns.map((c) => ({ key: c, header: c, sortable: true, sortValue: (/** @type {Summary} */ n) => String(n.props[c] ?? ''), render: (/** @type {Summary} */ n) => <PropertyCell note={n} name={c} /> })),
  ]} />);
}

function HomeIndex() {
  const { big, rest } = typeSections();
  const tables = index.notes.filter(n => n.isBase);
  const plain = (/** @type {string} */ title, /** @type {Summary[]} */ list) => list.length > 0
    && <Section title={title} lead={list.length}><RowList label={title} list={list} /></Section>;
  return <>{big.map(([type, list]) => {
    const columns = usefulColumns(list);
    const label = type ? (columns.length ? pluralOf(type) : type) : 'Other';
    const href = type === 'Character' ? '/cast' : '/browse/Type/' + encodeURIComponent(type);
    return (<Section key={type} title={label} lead={list.length} flush={columns.length > 0}
      actions={type && <div><LinkButton size="sm" variant="ghost" href={href}>See all</LinkButton><NewLink label={`New ${type.toLowerCase()}`} type={type} /></div>}>
      {columns.length ? <PropertyTable list={list} columns={columns} label={label} /> : <RowList label={label} list={list} />}</Section>);
  })}{plain('Working notes', rest)}{plain('Tables', tables)}</>;
}

/** The way to anything that doesn't add up, which a phone would otherwise only show in its menu. */
function HomeFix() {
  const { count } = needsFixingItems(world.magic);
  return count > 0 && (<div class="home-fix"><Alert tone="warning" role="note" action={<LinkButton size="sm" variant="secondary" href="/open#needs-fixing">See what’s wrong</LinkButton>}>{plural(count, 'issue')} to fix</Alert></div>);
}

/** The last few things the notes record by day, latest first. */
function HomeStory() {
  const events = [...eventsByDay(world.magic)].sort(([a], [b]) => b - a)
    .flatMap(([day, list]) => list.toReversed().map(event => ({ ...event, day }))).slice(0, 5);
  if (!events.length) return null;
  // Whether they could use an ability that day is worked out on the day's own page. A note with problems may say they couldn't.
  const unsure = new Set(world.magic?.people.filter(p => p.problems.length).map(p => p.id));
  return (<Section class="home-story" title="Latest in the story"><Timeline label="Latest in the story" events={events.map((e) => {
    const ability = e.ability && <a class="gu-link" href={noteUrl(e.ability.id)} data-note={e.ability.id}>{e.ability.title}</a>;
    return {
      id: e.key,
      title: <span class="entry-line"><a class="gu-link" href={noteUrl(e.id, e.anchor)} data-note={e.id}>{e.title}</a> <a class="card-day" href={'/day/' + e.day}>{e.approx ? '~' : ''}Day {e.day}</a></span>,
      detail: <p>{!ability ? <Html html={e.html ?? ''} /> : e.progress ? <>On {ability}: <Html html={e.html ?? ''} /></> : <>{unsure.has(e.id) ? 'Has recorded' : 'Learned'} {ability}</>}</p>,
    };
  })} /></Section>);
}

/** @param {HTMLElement} root @param {import('./navigation.js').Scope} scope */
function wireHome(root, scope) {
  // Move the existing sections so keyboard and reading order follow the
  // single column, including in browsers that ignore CSS reading-flow.
  const lead = $('.home-lead', root);
  const side = $('.home-side', root);
  const panes = /** @type {HTMLElement} */ (side.parentElement);
  const work = [...side.querySelectorAll('.home-fix, .home-story, .home-edited')];
  let beside = true;
  const arrange = () => {
    // Entis goes by the room the page has, which a folded sidebar changes too, so the columns themselves are asked.
    const now = getComputedStyle(panes).gridTemplateColumns.split(' ').length > 1;
    if (now === beside) return;
    beside = now;
    const focused = document.activeElement;
    if (beside) side.prepend(...work);
    else lead.after(...work);
    if (focused instanceof HTMLElement && work.some(section => section.contains(focused))) {
      focused.focus({ preventScroll: true });
    }
  };
  arrange();
  const watch = new ResizeObserver(arrange);
  watch.observe(panes);
  scope.dispose(() => watch.disconnect());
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
  return preactView('overview', <>
    <PageHead title={index.vaultName} meta={<><span>{plural(recent.length, 'note')}</span><span>{plural(words, 'word')}</span>{recent[0] && <span>Last edited {relTime(recent[0].mtime)}</span>}</>} />
    {colors.length > 0 && (<Section class="home-colors" title="Colors" bare actions={<LinkButton size="sm" variant="ghost" href="/colors">Pairs and triples</LinkButton>}>
      <Grid className="six" size="small" label="Colors">{colors.map(c => <Card key={c.key} title={c.name} href={'/colors/' + c.key} media={<Colors colors={[c.name]} />}>{c.label}</Card>)}</Grid></Section>)}
    <Panes cols="lead">
      <div class="sheet">
        <Section class="home-lead" title={seen.length ? 'Recently viewed' : 'Recently edited'}>
          {lead.length ? <RowList label={seen.length ? 'Recently viewed' : 'Recently edited'} list={lead} /> : <Text kind="note">There are no notes in this vault yet.</Text>}</Section>
        <HomeIndex />
      </div>
      <div class="sheet home-side">
        <HomeFix />
        <HomeStory />
        {seen.length > 0 && edited.length > 0 && (<Section class="home-edited" title="Recently edited"><Rows label="Recently edited" rows={edited.map(n => ({
          key: n.id, title: <a href={noteUrl(n.id)} data-note={n.id}>{n.title}</a>, text: duplicates.has(n.title) && <span class="index-path">{pathOf(n)}</span>, end: relTime(n.mtime) }))} /></Section>)}
        {index.tags.length > 0 && <Section class="home-tags" title="Tags"><Tags list={index.tags.map(t => t.tag)} /></Section>}
      </div>
    </Panes>
  </>, wireHome);
}

/** @param {{ list: string[] }} props */
const Tags = ({ list }) => <p class="facts">{list.map(t => <a key={t} class="gu-link" href={'/tag/' + encPath(t)}>#{t}</a>)}</p>;

/** Passages from other notes that name this one, by note. @param {{ label: string, groups: import('../lib/types.js').RefGroup[] }} props */
const RefGroups = ({ label, groups }) => (<Entries label={label}>{groups.map((g) => (<Entry key={g.id} title={<NoteLink of={g} />} text={g.type}>
  <LinkRows label={`In ${g.title}`} rows={g.items.map((item, i) => ({ id: String(i), href: noteUrl(g.id, item.slug), title: item.section || 'The beginning',
    text: item.snippet ? <Html class="snippet" html={item.snippet} /> : 'Shown inside this note' }))} /></Entry>))}</Entries>);

/** What a note's properties say, without what the page already shows elsewhere. @param {import('../lib/types.js').NotePage} note */
function shownProps(note) {
  // A character's colors are in their latest standing, so they aren't repeated here.
  const carded = note.isCharacter && !!world.magic;
  return note.propsView.filter(p => {
    const key = p.key.toLowerCase();
    if (key === 'type' || (carded && key === 'colors')) return false;
    // Plain tags already have a list. Keep any distinct property links.
    return key !== 'tags' || note.isCharacter || !note.tags.length || p.items.some(item => item.link || item.browse);
  });
}

/** @param {{ rows: import('../lib/types.js').NotePage['propsView'] }} props */
function Properties({ rows }) {
  if (!rows.length) return null;
  const value = (/** @type {string} */ key, /** @type {(typeof rows)[number]['items'][number]} */ item) => {
    if (item.link) return <PropertyLink item={item} />;
    if (item.browse) return <a class="gu-link" href={`/browse/${encodeURIComponent(key)}/${encodeURIComponent(item.text)}`}>{item.text}</a>;
    return item.text;
  };
  return (<Section class="props" title="Properties"><DescriptionList variant="stacked" items={rows.map((p) => ({ term: p.key, value: p.items.length
    ? p.items.map((item, i) => <>{i ? ', ' : ''}{value(p.key, item)}</>) : 'Not set' }))} /></Section>);
}

/** @typedef {{ note: import('../lib/types.js').NotePage, outline: import('../lib/types.js').Heading[], wide: boolean, long: boolean, editing: boolean }} NoteProps */

/** The outline and details beside a note. @param {Omit<NoteProps, 'editing'>} props */
function Rail({ note, outline, wide, long }) {
  const rows = shownProps(note);
  const contents = outline.length > 1 && <Jumps items={outline.map(h => [h.slug, h.text, h.level > 2 ? 1 : 0])} />;
  const details = (rows.length > 0 || note.tags.length > 0 || note.outgoing.length > 0) && <><Properties rows={rows} />
    {note.tags.length > 0 && <Section title="Tags"><Tags list={note.tags} /></Section>}
    {note.outgoing.length > 0 && (<Section title="Links to"><Rows label="Links to" rows={note.outgoing.map(o => ({ key: o.id, title: <NoteLink of={o} /> }))} /></Section>)}</>;
  if (!contents && !details) return null;
  return (<aside class="rail beside-it" aria-label="Note navigation" data-after-prose={note.isCharacter && !long ? '' : null}>
    <Collapsible className="note-details" summary="Details and outline" defaultOpen={wide}>{contents}{details}</Collapsible></aside>);
}

/** Warnings can mean the model had to use a default. Show what was
 * written instead of presenting a guessed lead or fusion as a fact.
 * @param {{ note: import('./data.js').NotePage, ability: import('../lib/types.js').Ability }} props */
function AbilityRequirements({ note, ability }) {
  const written = note.warnings.length ? note.propsView.filter(p => /^(colors|needs|led by)$/i.test(p.key)) : null;
  if (written && !written.length) return <Text kind="note">No requirements listed.</Text>;
  return (<DescriptionList className="ability-requirements" items={written
    ? written.map(p => ({ term: p.key, value: p.items.map(i => i.text).join(', ') || 'Not set' })) : [{ term: 'Needs', value: <Needs ability={ability} /> }]} />);
}

/**
 * On an ability's page: everyone who lists it, with their own version.
 * How well each of them does it comes from their levels, on their page or On a day.
 * @param {{ ability: import('../lib/types.js').Ability }} props
 */
const AbilityUsers = ({ ability: a }) => (<Section id="who_uses_it" title="Who uses it" lead={a.users.length}>{a.users.length
  ? (<Entries label="Who uses it" class="ability-uses">{a.users.map((u) => (<Entry key={u.id} title={<NoteLink of={u} />} text={u.html && <Html html={u.html} />} actions={abilityDay(u)}>
    <HowLearned how={u.learnedHow} day={u.day} />
    <GrowthNow growth={u.growth} level={u.level} since={u.since} />
    <LearnedAt learned={u.learnedAt} />
    <ProgressList progress={u.progress} calendar={index.calendar} /></Entry>))}</Entries>)
  : <Text kind="note">Nobody lists it yet. A character picks it up with a line under <code>## Abilities</code> in their note: <code>- Day 400: [[{a.title}]]</code>.</Text>}
</Section>);

/** The colors above a character's name: what they've drunk, in order, or what they plan to, paler.
 * @param {import('../lib/types.js').Person | undefined} person */
function nameColors(person) {
  const drunk = person?.now.drunk ?? [];
  return drunk.length ? <Colors colors={drunk} /> : person?.colors.length ? <Colors colors={person.colors} pale /> : undefined;
}

/** @param {{ id: string }} props */
function EditButton({ id }) {
  const on = useEditing(id);
  return <Button size="sm" variant="primary" data-edit-mode="" aria-pressed={on}>{on ? 'Done editing' : 'Edit character'}</Button>;
}

/** Everything on a note's page. It's drawn once: the edit button, the rail and the editors on
 * the note's own words are then worked directly by the functions below.
 * @param {NoteProps} props */
function NoteArticle({ note, outline, wide, long, editing }) {
  const person = note.isCharacter ? world.magic?.people.find(x => x.id === note.id) : undefined;
  const linked = note.linkedFrom.length;
  const mentioned = note.mentionedIn.length;
  const type = note.type && !note.isBase ? <a class="gu-link" href={'/browse/Type/' + encodeURIComponent(note.type)}>{note.type}</a> : note.isBase ? 'Table' : '';
  const editable = note.isCharacter && index.canEdit;
  const targets = long ? outline.filter(h => ['latest standing', 'abilities', 'advancement'].includes(h.text.trim().toLowerCase())) : [];
  const facts = (<span class="facts note-facts">
    {type && <span>{type}</span>}
    {!note.isBase && <span>{plural(note.words, 'word')}</span>}
    <span>Edited {relTime(note.mtime)}</span>
    {linked > 0 && <a class="gu-link" href="#linked-from">{linked === 1 ? '1 note links here' : `${linked} notes link here`}</a>}
    {mentioned > 0 && <a class="gu-link" href="#mentioned-in">Mentioned in {plural(mentioned, 'note')}</a>}
    {note.openTasks > 0 && <a class="gu-link" href={'/open#' + encodeURIComponent(note.id)}>{plural(note.openTasks, 'open item')}</a>}
    {!index.demo && <a class="gu-link" href={note.obsidianUrl}>Open in Obsidian</a>}
  </span>);
  const source = index.canEdit && <LinkButton size="sm" variant={editable ? 'ghost' : 'secondary'} href={'/edit/' + encPath(note.id)}>Edit source</LinkButton>;
  return <>
    <article class={`sheet${note.isCharacter ? ` character-page${editing ? ' edit-mode-on' : ''}` : ''}`}>
      {note.isCharacter ? (<NameCard className="name" headingLevel={1} title={note.title} media={nameColors(person)} eyebrow={person?.colors.length ? person.colors.join(' + ') : undefined}
        actions={editable ? <div class="buttons">
          <EditButton id={note.id} />
          {person && <><Button size="sm" variant="secondary" data-add="milestone">New milestone</Button><Button size="sm" variant="secondary" data-add="ability">New ability</Button></>}
          {source}</div> : undefined}>
        {person && <p class="standing-summary">{standingSummary(person).map((part, i) => <>{i ? ' ' : ''}<span>{part}</span></>)}</p>}
        <Text kind="note">{facts}</Text>
      </NameCard>) : <PageHead title={note.title} meta={facts}>{source}</PageHead>}
      {editable && <div data-edit-note="" role="status"></div>}
      {note.warnings.length > 0 && (<Alert tone="warning" title={note.warnings.length === 1 ? 'Something in this note doesn’t add up' : `${note.warnings.length} things in this note don’t add up`}
        action={note.isCharacter && <LinkButton size="sm" variant="secondary" href="/open#needs-fixing">Everything that needs fixing</LinkButton>}>
        <ul>{note.warnings.map((w) => <li>{w}</li>)}</ul></Alert>)}
      {targets.length > 0 && <nav class="buttons" aria-label="Jump to">{targets.map(h => <LinkButton key={h.slug} size="sm" variant="secondary" href={'#' + h.slug}>{h.text}</LinkButton>)}</nav>}
      {note.ability && world.magic && <AbilityRequirements note={note} ability={note.ability} />}
      <div class="prose gu-prose" dangerouslySetInnerHTML={{ __html: note.prose ?? (note.html || '<p class="empty">This note is empty.</p>') }}></div>
      {note.isCharacter && world.magic && <div data-status-card=""></div>}
      {note.isCharacter && <CharacterPanels note={note} />}
      {note.ability && world.magic && index.canEdit && <div data-ability-parts=""></div>}
      {note.ability && world.magic && <AbilityUsers ability={note.ability} />}
      <Section id="linked-from" title="Linked from" lead={linked || undefined}>
        {linked ? <RefGroups label="Linked from" groups={note.linkedFrom} /> : <Text kind="note">No notes link here yet.</Text>}</Section>
      {mentioned > 0 && (<Section id="mentioned-in" title="Also mentioned in" lead={mentioned} sub="Passages that name this note without linking to it.">
        <RefGroups label="Also mentioned in" groups={note.mentionedIn} /></Section>)}
    </article>
    <Rail note={note} outline={outline} wide={wide} long={long} />
  </>;
}

/** @param {import('../lib/types.js').NotePage} note */
export function viewNote(note) {
  setPage(`${note.title}`, [...folderCrumbs(note.folder), { label: note.title }]);

  const outline = note.isCharacter ? characterOutline(note)
    : note.headings.filter(h => Number.isInteger(h.level) && h.level >= 1 && h.level <= 6);
  const wide = matchMedia('(min-width: 1280px)');
  // A long story would bury the details, so those go above it. Otherwise the story comes first.
  const long = note.isCharacter && (note.prose ?? note.html).replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length > 120;
  const editable = note.isCharacter && index.canEdit;
  const tree = h(NoteArticle, { note, outline, wide: wide.matches, long, editing: editable && isEditing(note.id) });
  return preactView('beside source-page', tree, (root, scope) => {
    wireNoteRail(root, wide, scope.signal);
    if (!note.isCharacter) {
      for (const link of root.querySelectorAll('.embed-source[data-note]')) {
        const source = notesById.get(link.getAttribute('data-note') ?? '');
        if (source && link.textContent !== source.title) link.prepend(source.title + ' › ');
      }
    }
    if (index.canEdit && !note.isBase) {
      wireNoteBullets(note.id);
      scope.dispose(dressBullets(root));
    }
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
      wrap.insertAdjacentHTML('beforebegin', '<p class="scroll-hint gu-copytext" data-kind="note" hidden>Scroll sideways for more columns.</p>');
    });
    const tables = root.querySelectorAll('.prose .table-scroll[role="region"]');
    if (tables.length) scope.dispose(watchTables(tables));
  });
}

/** The same rail becomes disclosures in the reading order on narrow pages.
 * Move only the rail, keeping the live prose and any open bullet editors in place.
 * @param {HTMLElement} root @param {MediaQueryList} wide @param {AbortSignal} signal */
function wireNoteRail(root, wide, signal) {
  const rail = root.querySelector('.rail');
  if (!rail) return;
  const page = root;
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
    if (wide.matches) page.append(rail);
    else if (rail.hasAttribute('data-after-prose')) $('.prose', page).after(rail);
    else $('.prose', page).before(rail);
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
  const article = root.querySelector('.character-page');
  const note = root.querySelector('[data-edit-note]');
  if (!(button instanceof HTMLButtonElement) || !article || !note) return;
  const sync = () => {
    article.classList.toggle('edit-mode-on', isEditing(id));
    render(null, note);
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
    if (!open.length) return render(null, note);
    const stranded = open.filter((d) => main.querySelector(`.stranded[data-draft="${d.serial}"]`)).length;
    const one = open.length === 1;
    const labels = draftLabels(open);
    const jump = (/** @type {number} */ serial) => {
      const host = root.querySelector(`[data-draft="${serial}"]`);
      if (!(host instanceof HTMLElement)) return;
      host.scrollIntoView({ block: 'center' });
      const used = lastField.get(String(serial));
      const field = used && host.contains(used) ? used : host.querySelector('textarea, input, select');
      if (field instanceof HTMLElement) field.focus({ preventScroll: true });
    };
    render(<Alert tone="warning" role="note" title={stranded === open.length
      ? `${one ? 'One change' : `${open.length} changes`} couldn’t be put back on the page. Copy what you need from ${one ? 'its box' : 'each box'} at the top, then press Dismiss.`
      : `${one ? 'One form is' : `${open.length} forms are`} still open. Save or cancel ${one ? 'it' : 'each one'} first, so nothing you’ve typed is lost.${stranded ? ' A box at the top has Dismiss instead: copy what you need from it first.' : ''}`}>
      <Buttons>{open.map((draft, i) => <Button key={draft.serial} size="sm" variant="secondary" onClick={() => jump(draft.serial)}>{labels[i] ?? ''}</Button>)}</Buttons></Alert>, note);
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

export function viewNotFound() {
  setPage('Not found', [{ label: 'Not found' }]);
  return preactView('', <>
    <PageHead title="Not found" />
    <Empty kind="search" title="That page doesn’t exist" action={<LinkButton size="sm" variant="secondary" href="/">Back to the overview</LinkButton>} /></>);
}

/** @param {import('../lib/types.js').Missing} missing */
export function viewMissing(missing) {
  setPage(`${missing.name}`, [{ label: missing.name }]);
  return preactView('missing-note', <>
    <PageHead eyebrow="Not written yet" title={missing.name} />
    <Empty kind="files" title={missing.sources.length ? 'This note hasn’t been written yet' : 'There’s no note with this name'}
      action={<div class="buttons"><NewLink main label="Write it now" name={missing.name} type={missing.sources.some((s) => s.items.some((i) => /^abilities$/i.test(i.section))) ? 'Ability' : undefined} />
        {!index.demo && <LinkButton size="sm" variant="secondary" href={missing.obsidianUrl}>Create it in Obsidian</LinkButton>}<LinkButton size="sm" variant="ghost" href="/">Back to the overview</LinkButton></div>}>
      {missing.sources.length ? 'Follow a passage below to see where it was linked.' : 'Check the spelling or use Search to find it.'}</Empty>
    {missing.sources.length > 0 && <Section title="Linked from" lead={missing.sources.length}><RefGroups label="Linked from" groups={missing.sources} /></Section>}
  </>);
}

/** `making` is the new note this list has room for: one more of the type, or one more in the folder.
 * @param {{title:string, eyebrow:string, notes:Summary[], crumbsFor:import('./shared.js').Crumb[], making?:{label:string, type?:string, folder?:string}, plain?:boolean, folder?:string}} list */
export function viewList({ title, eyebrow, notes, crumbsFor, making, plain, folder }) {
  setPage(`${title}`, crumbsFor);
  const tables = notes.filter(n => n.isBase).length;
  const count = [plural(notes.length - tables, 'note'), tables && plural(tables, 'table')].filter(Boolean).join(' · ');
  return preactView('lookup', <>
    <PageHead eyebrow={eyebrow} title={title} meta={<span>{count}</span>}>{making && <NewLink main {...making} />}</PageHead>
    {notes.length ? <Section title={title} hideTitle><RowList label={title} list={notes} showPaths plain={plain} folder={folder} /></Section>
      : <Empty kind="files" title="No notes match this selection" action={<LinkButton size="sm" variant="secondary" href="/">Back to the overview</LinkButton>} />}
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
  const list = (/** @type {string[]} */ items) => <Prose><ul>{items.map((item) => <li>{item}</li>)}</ul></Prose>;
  return (<Section id="needs-fixing" title="Needs fixing" lead={count} sub="These don’t add up as written. The wiki won’t save a change that adds one, but it can’t stop what’s typed in Obsidian, so they end up here.">
    <Entries label="Needs fixing">{[...people.map((p) => <Entry key={p.id} title={<NoteLink of={p} />}>{list(p.problems)}</Entry>),
      ...(other.length ? [<Entry key="magic" title={<a href="/colors">In the magic notes</a>}>{list(other)}</Entry>] : [])]}</Entries>
  </Section>);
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
  return preactView('', <>
    <PageHead title="Open items" meta={<><span>What’s undecided across the vault, then every unchecked box.</span><a class="gu-link" href="/archive">Finished</a></>}>{open.length > 0
      && <LinkButton size="sm" variant="secondary" href="/pick">Give me a random one</LinkButton>}{pairsToReview().length > 0 && <LinkButton size="sm" variant="secondary" href="/review">Review pairs</LinkButton>}</PageHead>
    <NeedsFixing />
    <Undecided />
    {open.length ? (<Section title="Unchecked tasks" lead={open.length}>
      {[...byNote.entries()].map(([id, group]) => (<Fold key={id} id={'tasks:' + id} anchor={encodeURIComponent(id)}
        summary={<>{group.title} ({[...group.sections.values()].reduce((n, s) => n + s.tasks.length, 0)})</>}>
        <div class="sheet"><Text><a class="gu-link" href={noteUrl(id)} data-note={id}>Open {group.title}</a></Text>
          {[...group.sections.entries()].map(([name, section]) => (<Prose key={name}>{name && <h4><a href={noteUrl(id, section.slug)}>{name}</a></h4>}
            <ul class="task-list">{section.tasks.map((t) => <li dangerouslySetInnerHTML={{ __html: t.html }}></li>)}</ul></Prose>))}</div></Fold>))}</Section>)
      : <Empty kind="list" title="Nothing open">Every checkbox in the vault is ticked.</Empty>}
  </>);
}

export function viewWanted() {
  setPage('Notes to write', [{ label: 'Notes to write' }]);
  return preactView('', <>
    <PageHead title="Notes to write" meta={<span>Linked from somewhere, but the note doesn’t exist yet. Write one and it drops off this list.</span>} />
    {index.wanted.length ? (<Section title="Notes to write" hideTitle><Rows class="wanted-rows" label="Notes to write" rows={index.wanted.map((w) => ({
      key: w.name, title: <a href={noteUrl(w.name)}>{w.name}</a>, text: <>Linked from {w.sources.map((s, i) => <>{i ? ', ' : ''}<NoteLink of={s} /></>)}</> }))} /></Section>)
      : <Empty kind="list" title="Every link in the vault points at a note that exists" />}
  </>);
}

/** What the wiki has changed lately. Only the newest change to a note can be undone, then the one
 * before it. An undone change stays in the list so it can be redone.
 * @param {import('../lib/types.js').RecentChange[]} changes */
export function viewChanges(changes) {
  setPage('Recent changes', [{ label: 'Recent changes' }]);
  return preactView('', <>
    <PageHead title="Recent changes" meta={<span>What the wiki itself has changed in your notes, newest first.</span>} />
    {changes.length ? (<Section title="Recent changes" hideTitle>
      <Text kind="note" className="undo-note"><strong>Undo</strong> puts the whole file back to how it was before that change, or takes a new note away. <strong>Redo</strong> brings that change back, until you save something else to the note. Both go one change at a time, and only while nothing else has changed the note since.</Text>
      <Rows class="changes" label="Recent changes" rows={changes.map((c) => ({
        key: c.change, title: c.label,
        text: <>{notesById.has(c.id) ? <NoteLink of={c} /> : c.title}, {c.undone && 'undone '}{relTime(c.at)}</>,
        actions: index.canEdit && (c.canUndo
          ? <Button size="sm" variant="secondary" data-undo-change={c.change} data-redo={String(c.undone)}>{c.undone ? 'Redo' : 'Undo'}</Button>
          : <Text kind="note" className="no-undo">Can’t be {c.undone ? 'redone' : 'undone'} now</Text>),
      }))} /></Section>) : <Empty kind="list" title="No changes yet">Saves made here will be listed.</Empty>}
  </>);
}
