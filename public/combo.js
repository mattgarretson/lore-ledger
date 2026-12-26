// A pair's or triple's own page, what the review page shows of a pair, and the hover card
// for colors and combos.
import { html } from 'htm/preact';
import { h } from 'preact';
import { ColorChip, mountRoot, NewLink } from './components.js';
import { $, esc, setPage } from './shared.js';
import { world } from './data.js';
import { abilitiesWith, bulletTools, colorByKey, editUrl, hex, listTarget, pairByKey, pitchButtons, source, STAGES, statusLabel, tripleByKey } from './world-parts.js';
import { AbilityList, BulletList, From, Holders, NoOneYet, NoteLink, OpenSections, Passages, Picker, Section, StatusTag, TripleRow } from './world-components.js';

/** @typedef {import('../lib/types.js').MagicSummary['pairs'][number]} Pair */
/** @typedef {import('../lib/types.js').MagicSummary['triples'][number]} Triple */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** Colors joined up, as in Red + Blue, each one a link to its page. @param {{ magic: Magic, colors: string[] }} props */
const Chips = ({ magic, colors }) => html`${colors.map((c, i) => html`${i > 0 && html`<span class="plus">+</span>`}<${ColorChip} magic=${magic} name=${c} />`)}`;

/** @param {{ x: Pair|Triple }} props */
const SourceNote = ({ x }) => x.source ? html`<span>From <${From} from=${x.source} /></span>${world.canEdit && html`<a href=${editUrl(x.source)}>Edit</a>`}` : null;

/** @param {{ p: Pair }} props */
const ReviewLink = ({ p }) => world.canEdit ? html`<a href=${'/review?pair=' + encodeURIComponent(p.key)}>Review</a>` : null;

/** What a pair is: shared by its full page, its side panel and its review card.
 * @param {{ magic: Magic, p: Pair, forReview?: boolean }} props */
export function PairCore({ magic, p, forReview }) {
  const abilities = abilitiesWith(p.key);
  return html`<div class="ladder">
      ${p.early && html`<div><h3>Seasoning: both at once, through capillaries</h3><p dangerouslySetInnerHTML=${{ __html: p.early.html }}></p></div>`}
      <div><h3>Fused: what the dual system discovers</h3><p dangerouslySetInnerHTML=${{ __html: `<strong>${esc(p.name)}.</strong> ${p.gist?.html ?? ''}` }}></p></div>
    </div>
    ${p.statusNote && !forReview && html`<p class="status-note" dangerouslySetInnerHTML=${{ __html: p.statusNote.html }}></p>`}
    ${(p.details.length > 0 || world.canEdit) && html`<${Section} title="What it can do"><${BulletList} items=${p.details} target=${listTarget({ kind: 'pair', key: p.key })}
      row=${(/** @type {import('../lib/types.js').ListItem} */ i) => `${i.html}${bulletTools()}`} /><//>`}
    ${!forReview && html`<${Section} title="Who has it"><${Holders} magic=${magic} holders=${p.holders} stages=${STAGES.pair} empty=${html`<${NoOneYet} what="has both" />`} /><//>`}
    ${!forReview && (abilities.length > 0 || world.canEdit) && html`<${Section} title="Abilities" sub="Ability notes that use this pair, seasoned or fused.">${abilities.length > 0 && html`<${AbilityList} list=${abilities} />`}
      <${NewLink} label="New ability" type="Ability" colors=${p.colors} from=${'/combo/' + p.key} /><//>`}`;
}

/** Parts of wall lines, each able to open its whole line for editing.
 * @param {{ parts: import('../lib/types.js').WallPassage[] }} props */
const WallParts = ({ parts }) => html`<ul class="passages">${parts.map((p) => html`<li data-bullet=${world.canEdit ? '' : null} data-raw=${world.canEdit ? p.line.raw : null}
  data-list=${listTarget({ kind: 'color', color: p.line.color, bucket: 'wall' })}
  dangerouslySetInnerHTML=${{ __html: `${p.html} ${source(p.from)}${bulletTools({ edit: 'Edit whole line', remove: false })}` }}></li>`)}</ul>`;

/** What the colors' walls say about a pair, for and against. Empty sections don't show.
 * @param {{ x: Pair|Triple, editLines?: boolean, kind?: string, why?: string }} props */
export function WallSections({ x, editLines, kind = 'pair', why = 'Limits that send you to this pair.' }) {
  const list = (/** @type {import('../lib/types.js').WallPassage[]} */ parts) => editLines ? html`<${WallParts} parts=${parts} />` : html`<${Passages} list=${parts} />`;
  return html`
    ${x.fromWalls.length > 0 && html`<${Section} title="Why it exists" sub=${why}>${list(x.fromWalls)}<//>`}
    ${x.pitched.length > 0 && html`<${Section} title="Pitched" sub=${`Ideas for this ${kind} that aren’t settled yet.`}><ul class="passages">${x.pitched.map((p) => html`<li dangerouslySetInnerHTML=${{ __html: `${p.html} ${source(p.from)}${pitchButtons(p)}` }}></li>`)}</ul><//>`}
    ${x.ruledOut.length > 0 && html`<${Section} title="Ruled out" sub=${`Things the limits say this ${kind} can’t do.`}>${list(x.ruledOut)}<//>`}`;
}

/** @param {{ magic: Magic, x: Pair|Triple, kind: string, children?: import('preact').ComponentChildren }} props */
function ComboHead({ magic, x, kind, children }) {
  const bg = x.colors.map((c, i) => `${hex(c)} ${(i / x.colors.length) * 100}% ${((i + 1) / x.colors.length) * 100}%`).join(', ');
  return html`<header class="color-head">
    <div class="color-bar" style=${`background:linear-gradient(180deg, ${bg})`}></div>
    <div><div class="eyebrow">${kind}</div><h1 class="view-title">${x.name}</h1>
    <p class="combo-colors"><${Chips} magic=${magic} colors=${x.colors} /></p>
    <p class="meta">${children}<${SourceNote} x=${x} /></p></div>
  </header>`;
}

/** @param {{ magic: Magic, p: import('../lib/types.js').Pair }} props */
function PairPage({ magic, p }) {
  const triples = magic.triples.filter((t) => p.colors.every((c) => t.colors.includes(c)));
  return html`
    <${Picker} magic=${magic} />
    <${ComboHead} magic=${magic} x=${p} kind="Pair"><span><${StatusTag} magic=${magic} status=${p.status} /></span><${ReviewLink} p=${p} /><//>
    <${PairCore} magic=${magic} p=${p} />
    <${WallSections} x=${p} />
    <${Section} title="Triples built on it" sub="The dot is the third color added."><ul class="triple-list">${triples.map((t) => html`<${TripleRow} key=${t.key} triple=${t} hide=${p.colors} />`)}</ul><//>
    <${OpenSections} x=${p} />`;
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
  const combo = (/** @type {{ key: string, name: string }} */ x) => html`<a href=${'/combo/' + x.key} data-combo=${x.key}>${x.name}</a>`;

  return html`
    <${Picker} magic=${magic} />
    <${ComboHead} magic=${magic} x=${t} kind=${`${t.tier} triple`}>${magic.tierNotes[t.tier] && html`<span>${magic.tierNotes[t.tier]}</span>`}<//>
    ${t.summary && html`<p class="lead" dangerouslySetInnerHTML=${{ __html: t.summary.html }}></p>`}
    ${t.verdict && html`<p class="verdict-line">Your verdict: <span dangerouslySetInnerHTML=${{ __html: `“${t.verdict.html}”` }}></span></p>`}
    <div class="bullet-list" data-list=${listTarget({ kind: 'triple', key: t.key })}><dl class="fields">${t.fields.map((f) => html`<div data-bullet=${world.canEdit ? '' : null}
      data-raw=${world.canEdit ? f.raw : null}><dt>${f.label ?? ''}</dt><dd dangerouslySetInnerHTML=${{ __html: `${f.html}${bulletTools()}` }}></dd></div>`)}</dl>${world.canEdit
      && html`<button type="button" class="bullet-add" data-bullet-add="">+ Add a bullet</button>`}</div>
    <${Section} title="Who has it"><${Holders} magic=${magic} holders=${t.holders} stages=${STAGES.triple} empty=${html`<${NoOneYet} what="has all three" />`} />${shortOne.length > 0
      && html`<p class="hub-sub">One color away: ${shortOne.map((x, i) => html`${i ? ', ' : ''}<${NoteLink} of=${x.person} /> (needs <${ColorChip} magic=${magic} name=${x.missing} />)`)}</p>`}<//>
    ${(abilities.length > 0 || world.canEdit) && html`<${Section} title="Abilities" sub="Ability notes that need all three fused.">${abilities.length > 0 && html`<${AbilityList} list=${abilities} />`}
      <${NewLink} label="New ability" type="Ability" colors=${t.colors} from=${'/combo/' + t.key} /><//>`}
    <${Section} title="Built from" sub="The three fusions on the way up, and what else each one could have become."><div class="built">${built.map(({ list, pair, siblings }) => html`<div class="built-row">
      <div class="built-pair"><span class="dots" role="img" aria-label=${list.join(', ')}>${list.map((c) => html`<i style=${'--c:' + hex(c)}></i>`)}</span>${pair ? combo(pair) : list.join(' + ')}${pair && html`<${StatusTag} magic=${magic} status=${pair.status} />`}</div>
      <div class="built-also">${siblings.length > 0 && html`Also leads to ${siblings.map((x, i) => html`${i ? ', ' : ''}${combo(x)}`)}`}</div>
    </div>`)}</div><//>
    <${WallSections} x=${t} kind="triple" why="Solo limits that point at this exact triple." />
    <${OpenSections} x=${t} />`;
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
  return { html: '<div class="wide hub" data-combo-page></div>', wire(root, scope) {
    mountRoot(scope, $('[data-combo-page]', root))(pair ? h(PairPage, { magic, p: { ...pair, elsewhere } })
      : h(TriplePage, { magic, t: { .../** @type {Triple} */ (triple), elsewhere } }));
  } };
}

/** The side panel on the colors page. @param {{ magic: Magic, p: Pair }} props */
export function PairPanel({ magic, p }) {
  return html`<header class="pair-panel-head">
      <div class="pair-panel-title"><div class="eyebrow">Pair</div><h2>${p.name}</h2></div>
      <button type="button" class="icon-close" data-pair-close="" aria-label="Close">×</button>
    </header>
    <p class="panel-stranded" role="alert">Some unsaved text couldn’t be put back on the page. <button type="button" class="button-plain" data-pair-close="" data-show-stranded="">Close this to copy it</button></p>
    <p class="combo-colors"><${Chips} magic=${magic} colors=${p.colors} /></p>
    <p class="meta"><span><${StatusTag} magic=${magic} status=${p.status} /></span><a href=${'/combo/' + p.key}>Full page</a><${ReviewLink} p=${p} /><${SourceNote} x=${p} /></p>
    <${PairCore} magic=${magic} p=${p} />
    ${(p.fromWalls.length > 0 || p.ruledOut.length > 0 || p.pitched?.length > 0) && html`<div class="pair-panel-why"><${WallSections} x=${p} /></div>`}`;
}

/** Its fields are filled in and read by inline-edit.js, so Preact only sets what they start as.
 * @param {{ p: Pair }} props */
function PairEditor({ p }) {
  if (!world.canEdit) return null;
  return html`<div class="pair-edit" data-pair-edit="" data-key=${p.key}>
    <button type="button" class="bullet-add" data-pair-edit-open="">Edit name and description</button>
    <form data-pair-edit-form="" data-id=${p.source.id} data-expected=${p.expected} hidden>
      <label>Name<input type="text" name="name" data-inline-edit="" defaultValue=${p.name} /></label>
      <label>When you first fuse them<textarea name="early" rows="2" data-inline-edit="" defaultValue=${p.raw.early}></textarea></label>
      <label>What it becomes<textarea name="gist" rows="2" data-inline-edit="" defaultValue=${p.raw.gist}></textarea></label>
      <p class="pick-message" data-pair-edit-message="" role="alert" hidden></p>
      <div class="pick-actions"><button type="submit" class="button-solid">Save</button><button type="button" class="button-plain" data-pair-edit-cancel="">Cancel</button></div>
    </form>
  </div>`;
}

/** What the pair is on one side, what the walls say about it on the other. @param {{ magic: Magic, p: Pair }} props */
function ReviewDetails({ magic, p }) {
  const abilities = abilitiesWith(p.key);
  return html`<div class="review-cols"><div><p class="pick-source"><a href=${'/combo/' + p.key} data-combo=${p.key}>Full page</a>${world.canEdit && p.source && html` · <a href=${editUrl(p.source)}>Edit</a>`}</p>
    <h2 class="review-name" tabindex="-1">${p.name}</h2>
    <p class="combo-colors"><${Chips} magic=${magic} colors=${p.colors} /> <${StatusTag} magic=${magic} status=${p.status} /></p>
    <${PairEditor} p=${p} />
    <${PairCore} magic=${magic} p=${p} forReview />
    ${abilities.length > 0 && html`<${Section} title="Abilities"><${AbilityList} list=${abilities} /><//>`}</div><div>
    ${!p.fromWalls.length && html`<p class="status-note">Neither wall points at this pair yet.</p>`}
    <${WallSections} x=${p} editLines />
    ${p.questions.length > 0 && html`<${Section} title="Still open"><${Passages} list=${p.questions} /><//>`}</div></div>`;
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
