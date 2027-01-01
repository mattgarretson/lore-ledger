// The colors page with its pair grid and side panel, and each color's own page.
import { h, render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Alert, Button, Card, Grid, NameCard, Select, Table, Text } from './entis/index.js';
import { ColorChip, Colors, Html, Jumps, Mark, NewLink, PageHead, preactView, Rows, Section, StatusTag, Toggles, WithAside } from './components.js';
import { $, esc, main, setPage, watchTables } from './shared.js';
import { currentVisit, world } from './data.js';
import { abilitiesTouching, bulletTools, colorByKey, editUrl, heldBy, keyOf, listTarget, pairByKey, STAGES, statusLabel, tripleByKey } from './world-parts.js';
import { AbilityList, BulletList, ComboCards, ComboRows, From, Holders, NoOneYet, OpenSections, Passages, Picker, stageKey } from './world-components.js';
import { PairPanel } from './combo.js';
import { canReplace } from './inline-edit.js';
import { hidePreview } from './preview.js';
import { internalLink } from './navigation.js';

/* ---------- /colors ---------- */
/** How someone has the page set for this visit. `picked` means they chose the view themselves,
 * so it no longer follows the width of the screen.
 * @typedef {{ view: 'cards'|'grid'|'list', picked: boolean, include: string, selected: string[], open: string|null }} Choices */
const narrowPairs = () => matchMedia('(max-width: 680px)');

/** Kept here because a redraw clears the old page before the new one is made. A new visit starts over.
 * @type {(Choices & { visit: number }) | undefined} */
let kept;

/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** The colors by colors table of pairs. Each pair shows once, so the half above the diagonal is blank. @param {{ magic: Magic }} props */
function PairGrid({ magic }) {
  const cell = (/** @type {string} */ row, /** @type {string} */ col) => {
    if (row === col) return <Mark names={[row]} size="md" decorative />;
    if (magic.names.indexOf(col) > magic.names.indexOf(row)) return null;
    const pair = pairByKey(keyOf([row, col]));
    if (!pair) return 'Not written';
    return (<a class="gu-link pair-cell" href={'/combo/' + pair.key} data-combo={pair.key}
      aria-label={`${pair.colors.join(' + ')}: ${pair.name}, ${statusLabel(pair.status).toLowerCase()}`}><Mark names={pair.colors} decorative /> {pair.name}</a>);
  };
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEffect(() => box.current ? watchTables(box.current.querySelectorAll('.gu-table__scroll')) : undefined, []);
  return (<div ref={box}><Table className="matrix" caption="The pairs as a grid" captionHidden variant="grid" density="compact" rows={magic.names} rowKey={(name) => name} columns={[
    { key: 'color', header: 'Color', rowHeader: true, render: (/** @type {string} */ name) => <ColorChip name={name} /> },
    ...magic.names.map((col) => ({ key: col, header: col, render: (/** @type {string} */ row) => cell(row, col) })),
  ]} /></div>);
}

/** Every link to a pair opens it in the side panel instead. Entis writes some of those links, so they're marked here.
 * @param {HTMLElement} root @param {string | null} open */
function markPairs(root, open) {
  for (const a of root.querySelectorAll('[data-pair-view] a[href^="/combo/"]')) {
    const key = decodeURIComponent(a.getAttribute('href')?.slice('/combo/'.length) ?? '');
    a.setAttribute('data-combo', key);
    a.setAttribute('aria-controls', 'pair-panel');
    a.setAttribute('aria-expanded', String(key === open));
  }
}

/** The side panel is filled and emptied by wirePairPanel, so it's drawn empty here.
 * @param {{ choices: Choices & { visit: number } }} props */
function ColorsPage({ choices }) {
  const { magic } = world;
  if (!magic) throw Error('Missing magic');
  const [state, setState] = useState(/** @type {Choices} */ (choices));
  const pairs = useRef(/** @type {HTMLDivElement | null} */ (null));
  const update = (/** @type {Partial<Choices>} */ patch) => setState((old) => Object.assign(choices, old, patch, { open: choices.open }) && { ...choices });
  const { view, include, selected } = state;

  useLayoutEffect(() => {
    const narrow = narrowPairs();
    const follow = () => {
      // Leave the view alone while the keyboard is in it, rather than hide what has focus.
      if (choices.picked || document.activeElement?.closest('[data-pair-view]')) return;
      update({ view: narrow.matches ? 'list' : 'cards' });
    };
    narrow.addEventListener('change', follow);
    return () => narrow.removeEventListener('change', follow);
  }, []);
  useLayoutEffect(() => { if (pairs.current) markPairs(pairs.current, choices.open); });

  const included = magic.pairs.filter((p) => !include || p.colors.includes(include));
  const matches = (/** @type {Magic['triples'][number]} */ t) => selected.every((c) => t.colors.includes(c));
  const shown = magic.triples.filter(matches).length;
  const clear = () => {
    update({ selected: [] });
    const first = main.querySelector('[data-filter]');
    if (first instanceof HTMLElement) first.focus();
  };
  const views = /** @type {const} */ ([['cards', 'Cards'], ['list', 'List'], ['grid', 'Grid']]);

  return <>
    <PageHead title="Colors" />
    {magic.rivals?.length > 0 && <Alert tone="warning" title="There’s more than one magic note">{magic.issues[0] ?? ''}</Alert>}
    <Grid className="six color-key" size="small" label="Colors">{magic.colors.map((c) => (<Card key={c.key} title={c.name} eyebrow={c.label} headingLevel={2}
      href={'/colors/' + c.key} media={<Colors colors={[c.name]} />}>{heldBy(c)}</Card>))}</Grid>
    <div ref={pairs}><Section title="The pairs" lead={magic.pairs.length} bare actions={<div>
      {view !== 'grid' && <Select className="include" label="Include" size="sm" data-include="" value={include} onChange={(/** @type {{ currentTarget: HTMLSelectElement }} */ e) => update({ include: e.currentTarget.value })}
        options={[{ value: '', label: 'All colors' }, ...magic.names.map((n) => ({ value: n, label: n }))]} />}
      <Toggles label="Show pairs as" value={[view]} marks={views.map(([name]) => ({ 'data-view-choice': name }))}
        options={views.map(([value, label]) => ({ value, label }))} onValueChange={([next]) => update({ view: views.find(([name]) => name === next)?.[0] ?? view, picked: true })} /></div>}>
      <Text kind="note"><span class="facts">{magic.statuses.map((s) => <span key={s.key}>{magic.pairs.filter((p) => p.status === s.key).length} <StatusTag status={s.key} /></span>)}</span></Text>
      <div data-pair-view="cards" hidden={view !== 'cards'}><ComboCards label="Pairs" items={included} /></div>
      <div data-pair-view="list" hidden={view !== 'list'}><Section title="Pairs" hideTitle><ComboRows label="Pairs" items={included} /></Section></div>
      <div data-pair-view="grid" hidden={view !== 'grid'}><Section title="The pairs as a grid" hideTitle flush><PairGrid magic={magic} /></Section></div>
    </Section></div>
    <Section title="The triples" lead={selected.length ? `${shown} of ${magic.triples.length}` : magic.triples.length} bare
      actions={<div class="filter"><Toggles label="Show triples that include" multiple value={selected} marks={magic.names.map((n) => ({ 'data-filter': n }))} onValueChange={(next) => update({ selected: next })}
        options={magic.names.map((n) => ({ value: n, label: n, icon: <Mark names={[n]} decorative /> }))} /></div>}>
      {selected.length > 0 && !shown && <Alert action={<Button size="sm" variant="secondary" onClick={clear}>Show all triples</Button>}>No triple has all of those.</Alert>}
      {magic.tiers.map((tier) => {
        const list = magic.triples.filter((t) => t.tier === tier && matches(t));
        return list.length > 0 && (<Section key={tier} bare level={3} title={tier} lead={<>{list.length}{magic.tierNotes[tier] && `. ${magic.tierNotes[tier]}`}</>}>
          <ComboCards class="triples" label={tier} items={list} /></Section>);
      })}
    </Section>
    {magic.issues.length > 0 && <Section title="Things that don’t line up"><Rows label="Things that don’t line up" rows={magic.issues.map((i) => ({ title: i }))} /></Section>}
    <aside class="pair-panel" data-pair-panel="" id="pair-panel" tabindex={-1} aria-label="Pair details" hidden></aside>
  </>;
}

/** @param {HTMLElement} root @param {import('./navigation.js').Scope} scope @param {Choices} choices */
function wirePairPanel(root, scope, choices) {
  const panel = $('[data-pair-panel]', root);
  const links = () => root.querySelectorAll('a[aria-controls="pair-panel"]');
  /** Below this width the panel is a sheet over the page, so what it covers is out of reach. */
  const covering = matchMedia('(max-width: 1239px)');
  const sheet = () => {
    const covered = covering.matches && openKey !== null;
    for (const el of [...panel.parentElement?.children ?? [], ...main.querySelectorAll(':scope > .stranded')]) {
      if (el !== panel && el instanceof HTMLElement) el.inert = covered;
    }
  };
  // A box for text that couldn't be put back arrives above the page after it's wired.
  const watch = new MutationObserver(sheet);
  watch.observe(main, { childList: true });
  scope.dispose(() => {
    watch.disconnect();
    main.querySelectorAll(':scope > .stranded').forEach((el) => { if (el instanceof HTMLElement) el.inert = false; });
  });
  /** @type {string|null} */
  let openKey = null;
  /** @type {HTMLAnchorElement|null} */
  let lastCell = null;
  // Back to what opened the panel, or to the same pair wherever it can be seen now.
  const focusBack = () => {
    const key = lastCell?.getAttribute('data-combo');
    const seen = (/** @type {Element} */ a) => a.getClientRects().length > 0;
    const target = (lastCell && seen(lastCell) ? lastCell : [...links()].find((a) => a.getAttribute('data-combo') === key && seen(a)))
      ?? root.querySelector('[data-view-choice][aria-checked="true"]');
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  };
  // A pair has a card, a row and a cell in the grid; all of them light up.
  const markCells = (/** @type {string|null} */ key) => markPairs(root, choices.open = key);
  // Kept in the address so refreshing, a live update or coming back from another page reopens it.
  /** @param {string|null} key */
  const remember = (key) => scope.replace(key ? `/colors?pair=${encodeURIComponent(key)}` : '/colors');
  /** @type {number|undefined} */
  let hideTimer;
  let frame = 0;
  // Slide when you click, but appear in place when a page is simply being redrawn.
  const skipMotion = () => {
    document.body.classList.add('panel-still');
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => document.body.classList.remove('panel-still'));
    });
  };
  // The editors change the panel's own elements, so each opening starts from an empty one.
  const emptyPanel = () => {
    render(null, panel);
    panel.replaceChildren();
  };
  scope.dispose(emptyPanel);
  const closePanel = ({ refocus = false } = {}) => {
    if (!canReplace(panel)) return;
    panel.inert = true;
    panel.classList.remove('is-showing');
    document.body.classList.remove('pair-panel-open');
    markCells(null);
    openKey = null;
    sheet();
    if (refocus) focusBack();
    remember(null);
    // Empty it once it has slid away, so its text doesn't vanish on the way out.
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      panel.hidden = true;
      emptyPanel();
    }, 320);
  };
  /** @param {string} key */
  const openPanel = (key, { focus = true, animate = true } = {}) => {
    const pair = pairByKey(key);
    if (!pair) return closePanel();
    if (!canReplace(panel)) return;
    clearTimeout(hideTimer);
    openKey = key;
    markCells(key);
    emptyPanel();
    if (world.magic) render(h(PairPanel, { magic: world.magic, p: pair, close: closeButton }), panel);
    panel.hidden = false;
    panel.inert = false;
    panel.scrollTop = 0;
    if (animate) void panel.offsetWidth; // Lets the browser place it off-screen first.
    else skipMotion();
    panel.classList.add('is-showing');
    document.body.classList.add('pair-panel-open');
    sheet();
    if (focus) remember(key);
    if (focus) panel.focus({ preventScroll: true });
  };
  covering.addEventListener('change', sheet, { signal: scope.signal });
  root.addEventListener('click', (e) => {
    const a = e.target instanceof Element && e.target.closest('a[aria-controls="pair-panel"]');
    if (!(a instanceof HTMLAnchorElement) || !a.dataset.combo || !internalLink(e, a)) return;
    // Stop here so the page doesn't navigate; ctrl-click still opens the full page in a tab.
    e.preventDefault();
    e.stopPropagation();
    hidePreview();
    if (!canReplace(panel, false)) return;
    lastCell = a;
    if (openKey === a.dataset.combo) closePanel({ refocus: true });
    else openPanel(a.dataset.combo);
  });
  /** @param {boolean} [toCopy]  on to the text that couldn't be put back, which the panel covers */
  function closeButton(toCopy = false) {
    closePanel({ refocus: true });
    const box = openKey === null && toCopy ? main.querySelector('.stranded textarea') : null;
    if (!(box instanceof HTMLElement)) return;
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'center' });
  }
  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (!e.isComposing && !e.defaultPrevented && e.key === 'Escape' && openKey && !document.querySelector('dialog[open]')) closePanel({ refocus: true });
  };
  document.addEventListener('keydown', onKey);
  scope.dispose(() => {
    document.removeEventListener('keydown', onKey);
    clearTimeout(hideTimer);
    cancelAnimationFrame(frame);
    document.body.classList.remove('panel-still', 'pair-panel-open');
  });
  const asked = scope.address.params.get('pair');
  if (asked) {
    const invoker = [...links()].find((a) => a.getAttribute('data-combo') === asked && !a.closest('[hidden]'));
    lastCell = invoker instanceof HTMLAnchorElement ? invoker : null;
    openPanel(asked, { focus: false, animate: false });
  }
}

/** @returns {import('./navigation.js').View} */
export function viewColors() {
  const { magic } = world;
  if (!magic) throw Error('Missing magic');
  setPage('Colors', [{ label: 'Colors' }]);
  const visit = currentVisit();
  const before = kept?.visit === visit ? kept : undefined;
  const picked = before?.picked ?? false;
  const choices = kept = {
    visit,
    picked,
    view: before && picked ? before.view : narrowPairs().matches ? 'list' : 'cards',
    open: null,
    include: before && magic.names.includes(before.include) ? before.include : '',
    selected: before?.selected.filter((n) => magic.names.includes(n)) ?? [],
  };
  return preactView('', <ColorsPage choices={choices} />, (root, scope) => wirePairPanel(root, scope, choices));
}

/** Where the wiki thinks a wall line sends you, so a misread is easy to spot. A plain limit shows nothing. */
/** @param {import('../lib/types.js').WallLine} w */
function wallReads(w) {
  /** @param {string} key */
  const combo = (key) => pairByKey(key) ?? tripleByKey(key);
  const tags = (w.reads ?? []).map((r) => {
    if (r.kind === 'solo') return `<a class="read gu-badge" href="/colors/${esc(r.color.toLowerCase())}" data-color="${esc(r.color.toLowerCase())}" title="${esc(r.color)}’s job alone">→ ${esc(r.color)} alone</a>`;
    if (r.kind === 'undecided') return '<a class="read gu-badge" href="/open" title="A combo, but no colors named yet">Undecided</a>';
    const x = combo(r.key);
    const name = x ? x.name : r.key.split('+').map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(' + ');
    const title = x ? x.colors.join(' + ') : 'No entry for this combo';
    const out = r.kind === 'ruledOut';
    return `<a class="read gu-badge" href="/combo/${esc(r.key)}" data-combo="${esc(r.key)}" title="${esc(out ? `Ruled out: ${title}` : title)}">${out ? '✕' : '→'} ${esc(name)}</a>`;
  });
  const seen = new Set();
  const unique = tags.filter((t) => !seen.has(t) && seen.add(t));
  const pitched = (w.pitches ?? []).flatMap((idea) =>
    idea.keys.length
      ? idea.keys.map((key) => `<a class="read gu-badge" href="/open" title="Pitched, not settled: ${esc(combo(key)?.colors.join(' + ') ?? key)}">Pitch → ${esc(combo(key)?.name ?? key)}</a>`)
      : ['<a class="read gu-badge" href="/open">Pitch</a>'],
  );
  return unique.length || pitched.length ? `<span class="reads">${[...unique, ...pitched].join('')}</span>` : '';
}

/* ---------- /colors/red ---------- */
/** What each partner color turns this one into, and the limits that point there.
 * @param {{ color: import('../lib/types.js').Color, partner: NonNullable<import('../lib/types.js').Color['partners']>[number] }} props */
function Partner({ color: c, partner: p }) {
  const pair = pairByKey(p.key);
  const wants = (/** @type {string} */ who, /** @type {string} */ what, /** @type {{ html: string }[]} */ list) => list.length > 0
    && <><strong>{`${who} needs ${what} for`}</strong><ul>{list.map((w) => <li dangerouslySetInnerHTML={{ __html: w.html }}></li>)}</ul></>;
  return (<Card title={pair?.name ?? 'No pair written'} eyebrow={`With ${p.color}`} href={pair && '/combo/' + pair.key} media={<Colors colors={[c.name, p.color]} />}
    actions={pair && <span class="facts"><StatusTag status={pair.status} /></span>}>
    {pair?.gist && <p><Html html={pair.gist.html} /></p>}
    {wants(c.name, p.color, p.needs)}
    {wants(p.color, c.name, p.neededBy)}</Card>);
}

/** @param {{ color: import('../lib/types.js').Color }} props */
function ColorPage({ color: c }) {
  const { magic } = world;
  if (!magic) throw Error('Missing magic');
  const triples = (c.triples ?? []).map(tripleByKey).filter(t => t !== undefined);
  const partners = c.partners ?? [];
  const pairs = partners.map((p) => pairByKey(p.key)).filter(Boolean);
  const abilities = abilitiesTouching(c.name);
  const list = (/** @type {'nature'|'max'|'wall'} */ bucket, /** @type {(w: import('../lib/types.js').WallLine) => string} */ after = () => '', empty = 'Nothing written.') =>
    <BulletList items={c[bucket]} target={listTarget({ kind: 'color', color: c.name, bucket })} row={(/** @type {import('../lib/types.js').WallLine} */ i) => `${i.html}${after(i)}${bulletTools()}`} empty={empty} />;

  return <>
    <Picker magic={magic} active={c.key} />
    <WithAside first label="On this page" beside={<Jumps items={[['who-has-it', 'Who has it'], ['color-abilities', 'Abilities'], ['max-and-walls', 'Max and walls'], ['color-pairs', 'Pairs'], ['color-triples', 'Triples']]} />}>
      <NameCard className="name" headingLevel={1} title={c.name} eyebrow="Color" media={<Colors colors={[c.name]} />}>
        <p><strong>{c.label}.</strong> {c.detail}</p>
        <Text kind="note"><span class="facts"><span>{pairs.length} pairs</span><span>{triples.length} triples</span><span>{heldBy(c)}</span>{c.source && <><span>From <From from={c.source} /></span>{world.canEdit && <a class="gu-link" href={editUrl(c.source)}>Edit</a>}</>}</span></Text>
      </NameCard>
      <Section title="Who has it" id="who-has-it" sub={stageKey(STAGES.color, c.holders)}><Holders magic={magic} holders={c.holders} stages={STAGES.color} empty={<NoOneYet what="has this" />} /></Section>
      <Section title="Abilities" id="color-abilities" sub={`Ability notes that use ${c.name}, alone or with other colors.`}
        actions={<NewLink label="New ability" type="Ability" colors={[c.name]} from={`/colors/${c.key}#color-abilities`} />}>
        {abilities.length ? <AbilityList list={abilities} /> : <Text kind="note">Nothing uses {c.name} yet.</Text>}</Section>
      {c.nature.length > 0 && <Section title="How it behaves">{list('nature', undefined, '')}</Section>}
      <div class="halves" id="max-and-walls">
        <Section title="At its max">{list('max')}</Section>
        <Section title="Its walls">{list('wall', wallReads)}</Section>
      </div>
      {c.handedTo.length > 0 && <Section title={`Handed to ${c.name}`} sub={`Other colors’ walls say these are ${c.name}’s job alone, no combo needed.`}><Passages list={c.handedTo} /></Section>}
      <Section bare title="Pairs" id="color-pairs" sub="Each partner, what the fusion becomes, and every limit in either color that points at it.">
        <Grid className="combos partners" label="Pairs">{partners.map((p) => <Partner key={p.key} color={c} partner={p} />)}</Grid></Section>
      <Section bare title="Triples" id="color-triples" sub={`The ${triples.length} top-of-the-ladder groups that include ${c.name}.`}>
        {magic.tiers.map((tier) => {
          const inTier = triples.filter((t) => t.tier === tier);
          return inTier.length > 0 && <Section key={tier} bare level={3} title={tier} lead={inTier.length}><ComboCards class="triples" label={tier} items={inTier} /></Section>;
        })}</Section>
      <OpenSections x={c} />
    </WithAside>
  </>;
}

/** @param {string} key @param {import('../lib/types.js').Passage[]} elsewhere
 * @returns {import('./navigation.js').View | null} */
export function viewColor(key, elsewhere) {
  const c = colorByKey(key);
  if (!c) return null;
  setPage(c.name, [{ label: 'Colors', href: '/colors' }, { label: c.name }]);
  return preactView('', <ColorPage color={{ ...c, elsewhere }} />);
}
