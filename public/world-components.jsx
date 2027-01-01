// The pieces the color, pair and ability pages share. world-parts.js still has string versions of
// some of them, for rows and passages that go in as one piece of HTML.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Button, Card, Grid, Icon, LinkButton, plus, Prose, Text } from './entis/index.js';
import { ColorChip, ColorChips, Colors, Html, Mark, Rows, Section, StatusTag } from './components.js';
import { byTheme, needsInWords, source } from './world-parts.js';
import { noteUrl } from './shared.js';
import { world } from './data.js';
import { dressBullets } from './inline-edit.js';

/** @typedef {import('preact').ComponentChildren} Children */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('../lib/types.js').From} From */

/** @param {{ of: { id: string, title: string } }} props */
export const NoteLink = ({ of }) => <a class="gu-link" href={noteUrl(of.id)} data-note={of.id}>{of.title}</a>;
/** @param {{ of: { key: string, name: string } }} props */
export const ComboLink = ({ of }) => <a class="gu-link" href={'/combo/' + of.key} data-combo={of.key}>{of.name}</a>;

/** Where something was written. @param {{ from: From }} props */
export const From = ({ from }) => <a class="from" href={noteUrl(from.id, from.slug)}>{from.section ? `${from.title} › ${from.section}` : from.title}</a>;

/** Passages arrive from the server already rendered, so they go in as they are.
 * @param {{ list: import('../lib/types.js').RelationshipEntry[] }} props */
export const Passages = ({ list }) => <Lines lines={list.map((p) => `${p.html}${p.from ? ` ${source(p.from)}` : ''}`)} />;

/** Lines of HTML, each with whatever the editors need on it. @param {{ lines: string[] }} props */
export function Lines({ lines }) {
  const box = useBulletMenus();
  return <div ref={box}><Prose className="passages"><ul>{lines.map((line) => <li dangerouslySetInnerHTML={{ __html: line }}></li>)}</ul></Prose></div>;
}

/** Puts the real menus into lines that came as HTML, once they're on the page, and takes them out again. */
export function useBulletMenus() {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  useLayoutEffect(() => (box.current ? dressBullets(box.current) : undefined), []);
  return box;
}

/** The button that opens an empty line at the end of a list. The editors in inline-edit.jsx answer it. */
export const AddBullet = () => <Button size="sm" variant="secondary" icon={<Icon of={plus} />} data-bullet-add="">Add a bullet</Button>;

/**
 * A list you can change in place. Each row's insides are one piece of HTML, because the editors
 * in inline-edit.jsx work on the row directly.
 * @template {import('../lib/types.js').ListItem} T
 * @param {{ items: T[], target: string | null, row: (item: T) => string, empty?: string }} props
 */
export function BulletList({ items, target, row, empty }) {
  const box = useBulletMenus();
  return (<div class="bullet-list" data-list={target} ref={box}>
    {items.length > 0 ? <Prose><ul>{items.map((i) => (<li data-bullet={world.canEdit ? '' : null}
      data-raw={world.canEdit ? i.raw : null} dangerouslySetInnerHTML={{ __html: row(i) }}></li>))}</ul></Prose> : empty && <Text kind="note">{empty}</Text>}
    {world.canEdit && <AddBullet />}</div>);
}

const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Everyone with a color or combo, furthest along first.
 * @param {{ magic: Magic, holders: import('../lib/types.js').Holder[], stages: string[][], empty: Children }} props */
export function Holders({ magic, holders, stages, empty }) {
  if (!holders.length) return <Text kind="note">{empty}</Text>;
  const capillaries = (/** @type {string} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label ?? key;
  const order = stages.map(([stage]) => stage);
  const sorted = holders.filter((h) => order.includes(h.stage)).sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  return (<Rows class="holders" label="Who has it" rows={sorted.map((h) => {
    const extra = [
      h.lead && h.stage === 'seasoning' && <>led by <ColorChip name={h.lead} /></>,
      h.capillaries && h.stage === 'seasoning' && `capillaries ${capillaries(h.capillaries).toLowerCase()}`,
      h.atCeiling && <strong class="ceiling">at their ceiling</strong>,
    ].filter(Boolean);
    return { key: h.id, title: <NoteLink of={h} />, end: cap(h.stage), text: extra.length > 0 && extra.map((x, i) => <>{i ? ', ' : ''}{x}</>) };
  })} />);
}

/** What a stage means, for the line under a list of holders. @param {string[][]} stages @param {import('../lib/types.js').Holder[]} holders */
export const stageKey = (stages, holders) => stages.filter(([stage, label]) => label?.includes(':') && holders.some((h) => h.stage === stage)).map(([, label]) => label).join('. ');

/** Pairs or triples as cards, each with its colors across the top.
 * @param {{ label: string, items: (Magic['pairs'][number] | Magic['triples'][number])[], class?: string }} props */
export const ComboCards = ({ label, items, class: name = '' }) => (<Grid className={`combos ${name}`} label={label}>{items.map((x) => {
  const held = x.holders?.map((h) => h.title).join(', ');
  const words = 'tier' in x ? x.summary?.html : x.gist?.html;
  return (<Card key={x.key} title={x.name} eyebrow={x.colors.join(' + ')} href={'/combo/' + x.key} media={<Colors colors={x.colors} />}
    actions={('status' in x || held) ? <span class="facts">{'status' in x && <StatusTag status={x.status} />}{held && <span>{held}</span>}</span> : undefined}>
    {words ? <Html html={words} /> : 'Not written'}</Card>);
})}</Grid>);

/** Pairs or triples as rows: the same facts in less room. @param {{ label: string, items: (Magic['pairs'][number] | Magic['triples'][number])[] }} props */
export const ComboRows = ({ label, items }) => (<Rows label={label} rows={items.map((x) => ({
  key: x.key, colors: x.colors, title: <ComboLink of={x} />, text: x.colors.join(' + '), end: 'status' in x ? <StatusTag status={x.status} /> : undefined,
}))} />);

/** What an ability needs, in words, with links to the colors or the combo. @param {{ ability: import('../lib/types.js').Ability }} props */
export function Needs({ ability }) {
  const { lead, colors, combo, after, other } = needsInWords(ability);
  const list = <ColorChips colors={colors} />;
  return <>{lead && `${lead} `}{combo ? <><ComboLink of={combo} /> ({list})</> : list}{after && ` ${after}`}{other && <> <ColorChip name={other} /></>}</>;
}

/** Abilities as a list: each one's name, what it needs, and who uses it.
 * @param {{ list: import('../lib/types.js').Ability[], label?: string }} props */
export const AbilityRows = ({ list, label = 'Abilities' }) => (<Rows class="ability-list" label={label} rows={list.map((a) => ({
  key: a.id, colors: a.colors, title: <NoteLink of={a} />,
  text: <><Needs ability={a} />. {a.users.length ? <>Used by {a.users.map((u, i) => <>{i ? ', ' : ''}<NoteLink of={u} /></>)}</> : 'Nobody uses it yet'}</>,
}))} />);

/** Once any ability has a theme, they're grouped by it. @param {{ list: import('../lib/types.js').Ability[] }} props */
export function AbilityList({ list }) {
  const groups = byTheme(list);
  if (!groups.some((g) => g.theme)) return <AbilityRows list={list} />;
  return <>{groups.map((g) => <Section key={g.theme} bare level={3} title={g.theme || 'No theme yet'} lead={String(g.list.length)}><AbilityRows list={g.list} label={g.theme || 'No theme yet'} /></Section>)}</>;
}

/** @param {{ what: string }} props */
export const NoOneYet = ({ what }) => <>Nobody {what} yet. {world.canEdit ? <>Give a character colors on the <a href="/cast">Cast page</a>.</> : <>Add it under <code>Colors</code> on a character’s note.</>}</>;

/** Passages about a color or combo from elsewhere in the vault. Empty sections don't show.
 * @param {{ x: Pick<import('../lib/types.js').Gathered, 'questions'|'elsewhere'> }} props */
export const OpenSections = ({ x }) => <>
  {x.questions.length > 0 && <Section title="Still open"><Passages list={x.questions} /></Section>}
  {x.elsewhere.length > 0 && <Section title="Named elsewhere"><Passages list={x.elsewhere} /></Section>}
</>;

/** The row of colors across the top. @param {{ magic: Magic, active?: string }} props */
export const Picker = ({ magic, active }) => (<nav class="picker" aria-label="Pick a color">
  <LinkButton size="sm" variant="ghost" href="/colors">All</LinkButton>
  {magic.colors.map((c) => <LinkButton key={c.key} size="sm" variant={active === c.key ? 'secondary' : 'ghost'} icon={<Mark names={[c.name]} decorative />}
    href={'/colors/' + c.key} aria-current={active === c.key ? 'page' : undefined}>{c.name}</LinkButton>)}
</nav>);
