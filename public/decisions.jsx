// Everything still undecided across the magic: the top of Open items.
import { LinkButton, Text } from './entis/index.js';
import { Buttons, Fold, Html, Rows, Section } from './components.js';
import { BulletList, Lines, NoteLink } from './world-components.js';
import { esc, pileUrl } from './shared.js';
import { world } from './data.js';
import { bulletTools, editUrl, listTarget, pitchButtons, source } from './world-parts.js';

/* ---------- decisions still to make ---------- */
/** Room for the colors of a combo a wall hasn't picked, which inline-edit.jsx draws. @param {import('../lib/types.js').Decision} u */
const decidePicker = (u) => (world.canEdit
  ? `<div class="decide" data-decide data-id="${esc(u.from.id)}" data-section="${esc(u.color)}" data-raw="${esc(u.raw)}"></div>` : '');

/** @typedef {import('../lib/types.js').ComboBrief & { statusNote?: import('../lib/types.js').ListItem | null }} Row */

/** @param {{ label: string, list: Row[], note?: boolean, href?: (item: Row) => string }} props */
const Combos = ({ label, list, note, href }) => (<Rows label={label} rows={list.map((x) => ({
  key: x.key, colors: x.colors, title: <a href={href ? href(x) : '/combo/' + x.key} data-combo={x.key}>{x.name}</a>,
  text: <>{x.colors.join(' + ')}{note && x.statusNote && <>. <Html html={x.statusNote.html} /></>}</>,
}))} />);

/** @param {{ id: string, title: string, count?: number, children?: import('preact').ComponentChildren }} props */
const Block = ({ id, title, count, children }) => <Fold id={'decide:' + id} summary={<>{title} ({count})</>}>{children}</Fold>;

export function Undecided() {
  const { magic, cast } = world;
  if (!magic) return null;
  const firstTier = magic.tiers[0];
  const unassigned = magic.triples.filter((t) => t.tier === firstTier && !t.holders.length);
  const noColors = magic.people.filter((p) => !p.colors.length);
  const piles = magic.statuses.filter((s) => s.pile)
    .map((s) => ({ s, list: magic.pairs.filter((p) => p.status === s.key) }))
    .filter((x) => x.list.length);
  if (![magic.pitches.length, magic.undecided.length, piles.length, unassigned.length, noColors.length, cast.gaps.length, magic.questions].some(Boolean)) return null;

  return (<Section title="Decisions still to make">
    {magic.pitches.length > 0 && (<Block id="pitches" title="Pitches to accept or reject" count={magic.pitches.length}>
      <Lines lines={magic.pitches.map((p) => `${p.html} ${source(p.from)}${pitchButtons(p)}`)} /></Block>)}
    {magic.undecided.length > 0 && (<Block id="combos" title="Combos with no colors picked" count={magic.undecided.length}>
      <Lines lines={magic.undecided.map((u) => `${u.html}${world.canEdit ? ` <a class="from" href="${esc(editUrl(u.from))}">Edit</a>` : ''} ${source(u.from)}${decidePicker(u)}`)} /></Block>)}
    {piles.map(({ s, list }) => {
      const pile = pileUrl(s);
      const pairUrl = (/** @type {Row} */ x) => `${pile}${pile.includes('?') ? '&' : '?'}pair=${encodeURIComponent(x.key)}`;
      return (<Block key={s.key} id={s.pile ?? s.key} title={s.openTitle ?? s.label} count={list.length}>
        <Combos label={s.openTitle ?? s.label} list={list} note={s.showNote} href={pairUrl} /><Buttons><LinkButton size="sm" variant="secondary" href={pile}>Review these</LinkButton></Buttons></Block>);
    })}
    {unassigned.length > 0 && <Block id="unassigned" title={`${firstTier} triples nobody has`} count={unassigned.length}><Combos label={`${firstTier} triples nobody has`} list={unassigned} /></Block>}
    {noColors.length > 0 && <Block id="no-colors" title="Characters with no colors" count={noColors.length}><Text>{noColors.map((p, i) => <>{i ? ', ' : ''}<NoteLink of={p} /></>)}</Text></Block>}
    {cast.gaps.length > 0 && <Block id="gaps" title="Relationships with nothing written" count={cast.gaps.length}><Text><a class="gu-link" href="/cast">See them on the cast page</a></Text></Block>}
    {magic.questions && (<Block id="questions" title="Open questions" count={magic.questions.length}>
      <BulletList items={magic.questions} target={listTarget({ kind: 'questions' })} row={(/** @type {import('../lib/types.js').ListItem} */ i) => `${i.html}${bulletTools()}`} /></Block>)}
  </Section>);
}
