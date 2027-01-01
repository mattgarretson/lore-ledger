// A pair's or triple's own page, what the review page shows of a pair, and the hover card
// for colors and combos.
import { h } from 'preact';
import { Alert, Button, DescriptionList, DetailPanel, NameCard, Prose, Text } from './entis/index.js';
import { ColorChip, ColorChips, Colors, Html, Mark, NewLink, preactView, Rows, Section, StatusTag } from './components.js';
import { esc, setPage } from './shared.js';
import { world } from './data.js';
import { abilitiesWith, bulletTools, colorByKey, editUrl, listTarget, pairByKey, pitchButtons, source, STAGES, statusLabel, tripleByKey } from './world-parts.js';
import { AbilityList, BulletList, ComboCards, ComboLink, From, Holders, Lines, NoOneYet, NoteLink, OpenSections, Passages, Picker, stageKey, useBulletMenus } from './world-components.js';
import { PairEditor } from './inline-edit.js';

/** @typedef {import('../lib/types.js').MagicSummary['pairs'][number]} Pair */
/** @typedef {import('../lib/types.js').MagicSummary['triples'][number]} Triple */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** @param {{ x: Pair|Triple }} props */
const SourceNote = ({ x }) => x.source ? <><span>From <From from={x.source} /></span>{world.canEdit && <a class="gu-link" href={editUrl(x.source)}>Edit</a>}</> : null;

/** @param {{ p: Pair }} props */
const ReviewLink = ({ p }) => world.canEdit ? <a class="gu-link" href={'/review?pair=' + encodeURIComponent(p.key)}>Review</a> : null;

/** What a pair is: shared by its full page, its side panel and its review card. `inside` is for the panel, where
 * the parts sit on the panel itself rather than on cards of their own.
 * @param {{ magic: Magic, p: Pair, forReview?: boolean, inside?: boolean }} props */
export function PairCore({ magic, p, forReview, inside }) {
  const abilities = abilitiesWith(p.key);
  const part = inside ? { bare: true, level: /** @type {const} */ (3) } : {};
  return <><Section title="What it is" hideTitle {...part}><DescriptionList variant="stacked" items={[
      ...(p.early ? [{ term: 'Seasoning: both at once, through capillaries', value: <Html html={p.early.html} /> }] : []),
      { term: 'Fused: what the dual system discovers', value: <><strong>{p.name}.</strong> <Html html={p.gist?.html ?? ''} /></> },
      ...(p.statusNote && !forReview ? [{ term: 'Your note on it', value: <Html html={p.statusNote.html} /> }] : []),
    ]} /></Section>
    {(p.details.length > 0 || world.canEdit) && (<Section title="What it can do" {...part}><BulletList items={p.details} target={listTarget({ kind: 'pair', key: p.key })}
      row={(/** @type {import('../lib/types.js').ListItem} */ i) => `${i.html}${bulletTools()}`} /></Section>)}
    {!forReview && <Section title="Who has it" sub={stageKey(STAGES.pair, p.holders)} {...part}><Holders magic={magic} holders={p.holders} stages={STAGES.pair} empty={<NoOneYet what="has both" />} /></Section>}
    {!forReview && (abilities.length > 0 || world.canEdit) && (<Section title="Abilities" sub="Ability notes that use this pair, seasoned or fused." {...part}
      actions={<NewLink label="New ability" type="Ability" colors={p.colors} from={'/combo/' + p.key} />}>{abilities.length > 0 && <AbilityList list={abilities} />}</Section>)}</>;
}

/** Parts of wall lines, each able to open its whole line for editing.
 * @param {{ parts: import('../lib/types.js').WallPassage[] }} props */
function WallParts({ parts }) {
  const box = useBulletMenus();
  return (<div ref={box}><Prose className="passages"><ul>{parts.map((p) => (<li data-bullet={world.canEdit ? '' : null} data-raw={world.canEdit ? p.line.raw : null}
    data-list={listTarget({ kind: 'color', color: p.line.color, bucket: 'wall' })}
    dangerouslySetInnerHTML={{ __html: `${p.html} ${source(p.from)}${bulletTools({ edit: 'Edit whole line', remove: false })}` }}></li>))}</ul></Prose></div>);
}

/** What the colors' walls say about a pair, for and against. Empty sections don't show.
 * @param {{ x: Pair|Triple, editLines?: boolean, kind?: string, why?: string, inside?: boolean }} props */
export function WallSections({ x, editLines, kind = 'pair', why = 'Limits that send you to this pair.', inside }) {
  const part = inside ? { bare: true, level: /** @type {const} */ (3) } : {};
  const list = (/** @type {import('../lib/types.js').WallPassage[]} */ parts) => editLines ? <WallParts parts={parts} /> : <Passages list={parts} />;
  return <>
    {x.fromWalls.length > 0 && <Section title="Why it exists" sub={why} {...part}>{list(x.fromWalls)}</Section>}
    {x.pitched.length > 0 && <Section title="Pitched" sub={`Ideas for this ${kind} that aren’t settled yet.`} {...part}><Lines lines={x.pitched.map((p) => `${p.html} ${source(p.from)}${pitchButtons(p)}`)} /></Section>}
    {x.ruledOut.length > 0 && <Section title="Ruled out" sub={`Things the limits say this ${kind} can’t do.`} {...part}>{list(x.ruledOut)}</Section>}
  </>;
}

/** @param {{ x: Pair|Triple, kind: string, level?: 1 | 2, about?: import('preact').ComponentChildren, children?: import('preact').ComponentChildren }} props */
const ComboHead = ({ x, kind, level = 1, about, children }) => (<NameCard className="name" headingLevel={level} title={x.name} eyebrow={x.colors.join(' + ')} media={<Colors colors={x.colors} />}>
  {about}
  <p class="facts"><span><ColorChips colors={x.colors} /></span><span>{kind}</span>{children}<SourceNote x={x} /></p>
</NameCard>);

/** @param {{ magic: Magic, p: import('../lib/types.js').Pair }} props */
function PairPage({ magic, p }) {
  const triples = magic.triples.filter((t) => p.colors.every((c) => t.colors.includes(c)));
  return <>
    <Picker magic={magic} />
    <ComboHead x={p} kind="Pair"><StatusTag status={p.status} /><ReviewLink p={p} /></ComboHead>
    <PairCore magic={magic} p={p} />
    <WallSections x={p} />
    <Section bare title="Triples built on it" sub="Each one adds a third color."><ComboCards class="triples" label="Triples built on it" items={triples} /></Section>
    <OpenSections x={p} />
  </>;
}

/** @param {{ magic: Magic, t: import('../lib/types.js').Triple }} props */
function TriplePage({ magic, t }) {
  const built = [0, 1, 2].map((skip) => {
    const list = t.colors.filter((_, i) => i !== skip);
    const pair = magic.pairs.find((p) => list.every((c) => p.colors.includes(c)));
    const siblings = magic.triples.filter((o) => o.key !== t.key && list.every((c) => o.colors.includes(c)));
    return { list, pair, siblings };
  });
  const shortOne = magic.people
    .flatMap(person => {
      const missing = t.colors.filter(c => !person.colors.includes(c));
      return person.colors.length === 2 && missing.length === 1 && missing[0] ? [{ person, missing: missing[0] }] : [];
    });
  const abilities = abilitiesWith(t.key);

  return <>
    <Picker magic={magic} />
    <ComboHead x={t} kind={`${t.tier} triple`} about={<>{t.summary && <p><Html html={t.summary.html} /></p>}{t.verdict && <p>Your verdict: “<Html html={t.verdict.html} />”</p>}</>}>
      {magic.tierNotes[t.tier] && <span>{magic.tierNotes[t.tier]}</span>}</ComboHead>
    <Section title="What it does"><BulletList items={t.fields} target={listTarget({ kind: 'triple', key: t.key })}
      row={(f) => `${f.label ? `<strong>${esc(f.label)}:</strong> ` : ''}${f.html}${bulletTools()}`} /></Section>
    <Section title="Who has it" sub={stageKey(STAGES.triple, t.holders)}><Holders magic={magic} holders={t.holders} stages={STAGES.triple} empty={<NoOneYet what="has all three" />} />{shortOne.length > 0
      && <Text kind="note">One color away: {shortOne.map((x, i) => <>{i ? ', ' : ''}<NoteLink of={x.person} /> (needs <ColorChip name={x.missing} />)</>)}</Text>}</Section>
    {(abilities.length > 0 || world.canEdit) && (<Section title="Abilities" sub="Ability notes that need all three fused."
      actions={<NewLink label="New ability" type="Ability" colors={t.colors} from={'/combo/' + t.key} />}>{abilities.length > 0 && <AbilityList list={abilities} />}</Section>)}
    <Section title="Built from" sub="The three fusions on the way up, and what else each one could have become."><Rows class="two-links" label="Built from" rows={built.map(({ list, pair, siblings }) => ({
      colors: list, title: pair ? <ComboLink of={pair} /> : list.join(' + '), end: pair && <StatusTag status={pair.status} />,
      text: siblings.length > 0 && <>Also leads to {siblings.map((x, i) => <>{i ? ', ' : ''}<ComboLink of={x} /></>)}</>,
    }))} /></Section>
    <WallSections x={t} kind="triple" why="Solo limits that point at this exact triple." />
    <OpenSections x={t} />
  </>;
}

/** @param {string} key @param {import('../lib/types.js').Passage[]} elsewhere
 * @returns {import('./navigation.js').View | null} */
export function viewCombo(key, elsewhere) {
  const { magic } = world;
  if (!magic) return null;
  const pair = pairByKey(key);
  const triple = pair ? undefined : tripleByKey(key);
  const x = pair ?? triple;
  if (!x) return null;
  setPage(x.name, [{ label: 'Colors', href: '/colors' }, { label: `${x.colors.join(' + ')}: ${x.name}` }]);
  return preactView('', pair ? h(PairPage, { magic, p: { ...pair, elsewhere } }) : h(TriplePage, { magic, t: { .../** @type {Triple} */ (triple), elsewhere } }));
}

/** The side panel on the colors page. @param {{ magic: Magic, p: Pair, close: (toCopy?: boolean) => void }} props */
export const PairPanel = ({ magic, p, close }) => (<DetailPanel title={p.name} media={<Mark names={p.colors} size="md" />} onClose={() => close()} closeLabel="Close" lead={<ColorChips colors={p.colors} />}>
  <div class="panel-stranded"><Alert tone="warning" action={<Button size="sm" variant="secondary" onClick={() => close(true)}>Close this to copy it</Button>}>Some unsaved text couldn’t be put back on the page.</Alert></div>
  <p class="facts"><StatusTag status={p.status} /><a class="gu-link" href={'/combo/' + p.key}>Full page</a><ReviewLink p={p} /><SourceNote x={p} /></p>
  <PairCore magic={magic} p={p} inside />
  <WallSections x={p} inside />
</DetailPanel>);

/** What the pair is on one side, what the walls say about it on the other. @param {{ magic: Magic, p: Pair }} props */
function ReviewDetails({ magic, p }) {
  const abilities = abilitiesWith(p.key);
  return (<div class="halves"><div class="sheet">
    <ComboHead x={p} kind="Pair" level={2}><StatusTag status={p.status} /><a class="gu-link" href={'/combo/' + p.key} data-combo={p.key}>Full page</a></ComboHead>
    {world.canEdit && <PairEditor p={p} />}
    <PairCore magic={magic} p={p} forReview />
    {abilities.length > 0 && <Section title="Abilities"><AbilityList list={abilities} /></Section>}</div><div class="sheet">
    {!p.fromWalls.length && <Alert>Neither wall points at this pair yet.</Alert>}
    <WallSections x={p} editLines />
    {p.questions.length > 0 && <Section title="Still open"><Passages list={p.questions} /></Section>}</div></div>);
}

/** @param {Pair} p */
export const reviewCard = (p) => world.magic ? h(ReviewDetails, { magic: world.magic, p }) : null;

/* ---------- hover card for colors and combos ---------- */
/** @param {HTMLAnchorElement} el */
export function comboPreview(el) {
  if (!world.magic) return null;
  const combo = el.dataset.combo;
  const color = el.dataset.color;
  if (color) {
    const c = colorByKey(color);
    return c ? { title: c.name, facts: `Color · ${c.triples?.length ?? 0} triples`, body: `${esc(c.label)}. ${esc(c.detail)}` } : null;
  }
  if (!combo) return null;
  const p = pairByKey(combo);
  if (p) {
    return {
      title: p.name,
      facts: `${p.colors.join(' + ')} · ${statusLabel(p.status)}`,
      body: [p.early && `<p>${p.early.html}</p>`, p.gist && `<p>${p.gist.html}</p>`, p.holders.length && `<p>${p.holders.map((h) => `${esc(h.title)}${h.stage === 'planned' ? ' (planned)' : h.stage === 'seasoning' ? ' (seasoning)' : ''}`).join(', ')}</p>`].filter(Boolean).join(''),
    };
  }
  const t = tripleByKey(combo);
  if (t) {
    return {
      title: t.name,
      facts: `${t.colors.join(' + ')} · ${t.tier}`,
      body: [t.summary && `<p>${t.summary.html}</p>`, ...t.fields.slice(0, 2).map((f) => `<p>${f.label ? `<strong>${esc(f.label)}:</strong> ` : ''}${f.html}</p>`)].filter(Boolean).join(''),
    };
  }
  return null;
}
