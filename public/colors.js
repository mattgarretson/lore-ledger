// The colors page with its pair grid and side panel, and each color's own page.
import { html } from 'htm/preact';
import { h, render } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { mountRoot, NewLink } from './components.js';
import { $, esc, main, setPage, watchTables } from './shared.js';
import { currentVisit, world } from './data.js';
import { abilitiesTouching, bulletTools, colorByKey, editUrl, heldBy, hex, keyOf, listTarget, pairByKey, STAGES, statusLabel, tripleByKey } from './world-parts.js';
import { AbilityList, BulletList, From, Holders, Hue, NoOneYet, OpenSections, Passages, Picker, Section, StatusMark, StatusTag, TripleRow } from './world-components.js';
import { PairPanel } from './combo.js';
import { canReplace } from './inline-edit.js';
import { hidePreview } from './preview.js';
import { internalLink } from './navigation.js';

/* ---------- /colors ---------- */
/** How someone has the page set for this visit. `picked` means they chose the view themselves,
 * so it no longer follows the width of the screen.
 * @typedef {{ view: 'grid'|'list', picked: boolean, include: string, selected: string[] }} Choices */
const narrowPairs = () => matchMedia('(max-width: 680px)');

/** Kept here because a redraw clears the old page before the new one is made. A new visit starts over.
 * @type {(Choices & { visit: number }) | undefined} */
let kept;

/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/** The colors by colors table of pairs. Each pair shows once, so the half above the diagonal is blank. @param {{ magic: Magic }} props */
function Grid({ magic }) {
  const cell = (/** @type {string} */ row, /** @type {number} */ r, /** @type {string} */ col, /** @type {number} */ c) => {
    if (row === col) {
      return html`<td key=${col} class="diag" style=${'--c:' + hex(row)}><a href=${'/colors/' + row.toLowerCase()} data-color=${row.toLowerCase()} aria-label=${row}></a></td>`;
    }
    if (c > r) return html`<td key=${col} class="blank"></td>`;
    const pair = pairByKey(keyOf([row, col]));
    if (!pair) return html`<td key=${col} class="missing">—</td>`;
    const label = `${pair.colors.join(' + ')}: ${pair.name}, ${statusLabel(pair.status).toLowerCase()}`;
    return html`<td key=${col} class="pair-cell" style=${`--a:${hex(row)};--b:${hex(col)}`}><a href=${'/combo/' + pair.key}
      data-combo=${pair.key} aria-controls="pair-panel" aria-expanded="false" aria-label=${label}>${pair.name}<${StatusMark} magic=${magic} status=${pair.status} /></a></td>`;
  };
  return html`<table class="matrix">
    <thead><tr><td></td>${magic.names.map((n) => html`<th key=${n} scope="col"><${Hue} magic=${magic} name=${n} /></th>`)}</tr></thead>
    <tbody>${magic.names.map((row, r) => html`<tr key=${row}><th scope="row"><a href=${'/colors/' + row.toLowerCase()}><${Hue} magic=${magic} name=${row} /></a></th>${magic.names.map((col, c) => cell(row, r, col, c))}</tr>`)}</tbody>
  </table>`;
}

/** The side panel is filled and emptied by wirePairPanel, so it's drawn empty here.
 * @param {{ choices: Choices & { visit: number } }} props */
function Colors({ choices }) {
  const { magic } = world;
  if (!magic) throw Error('Missing magic');
  const [state, setState] = useState(/** @type {Choices} */ (choices));
  const update = (/** @type {Partial<Choices>} */ patch) => setState((old) => Object.assign(choices, old, patch) && { ...choices });
  const { view, picked, include, selected } = state;

  useLayoutEffect(() => {
    const narrow = narrowPairs();
    const follow = () => {
      // Leave the view alone while the keyboard is in it, rather than hide what has focus.
      if (choices.picked || document.activeElement?.closest('[data-pair-view]')) return;
      update({ view: narrow.matches ? 'list' : 'grid' });
    };
    narrow.addEventListener('change', follow);
    return () => narrow.removeEventListener('change', follow);
  }, []);

  const toggle = (/** @type {'list'|'grid'} */ name, /** @type {string} */ label) =>
    html`<button type="button" data-view-choice=${name} aria-pressed=${String(view === name)} data-picked=${picked && view === name ? '' : null}
      onClick=${() => update({ view: name, picked: true })}>${label}</button>`;
  const matches = (/** @type {Magic['triples'][number]} */ t) => selected.every((c) => t.colors.includes(c));
  const shown = magic.triples.filter(matches).length;
  const flip = (/** @type {string} */ name) => update({ selected: selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name] });
  const clear = (/** @type {Event} */ e) => {
    const first = /** @type {Element} */ (e.currentTarget).closest('section')?.querySelector('[data-filter]');
    update({ selected: [] });
    if (first instanceof HTMLElement) first.focus();
  };

  return html`
    <header class="hub-head"><h1 class="view-title">Colors</h1></header>
    ${magic.rivals?.length > 0 && html`<div class="warning" role="alert">
      <p class="warning-head"><span class="fix-icon" aria-hidden="true">!</span> There’s more than one magic note</p>
      <p>${magic.issues[0] ?? ''}</p>
    </div>`}
    <ul class="color-key">${magic.colors.map((c) => html`<li key=${c.key}><a href=${'/colors/' + c.key} data-color=${c.key}>
      <span class="color-key-name"><${Hue} magic=${magic} name=${c.name} /></span><span class="color-key-role">${c.label}</span><span class="color-key-held">${heldBy(c)}</span></a></li>`)}</ul>
    <section class="hub-section">
      <div class="hub-bar"><h2 class="hub-h">The pairs <small>${magic.pairs.length}</small></h2>
        <div class="filter view-choice" role="group" aria-label="Show pairs as">${toggle('list', 'List')}${toggle('grid', 'Grid')}</div></div>
      <div data-pair-view="list" hidden=${view !== 'list'}>
        <label class="pair-include">Include <select data-include="" value=${include} onChange=${(/** @type {Event} */ e) => update({ include: /** @type {HTMLSelectElement} */ (e.currentTarget).value })}><option value="">All colors</option>${magic.names.map((n) => html`<option key=${n}>${n}</option>`)}</select></label>
        <ul class="pair-list">${magic.pairs.map((p) => html`<li key=${p.key} data-pair-colors=${p.colors.join('|')} hidden=${!!include && !p.colors.includes(include)}>
          <a class="pair-row" href=${'/combo/' + p.key} data-combo=${p.key} aria-controls="pair-panel" aria-expanded="false">
            <span class="pair-row-name">${p.name}</span><span class="pair-row-colors">${p.colors.map((c, i) => html`${i ? ' + ' : ''}<${Hue} magic=${magic} name=${c} />`)}</span>
            <span class="pair-row-status"><${StatusMark} magic=${magic} status=${p.status} /> ${statusLabel(p.status)}</span><span class="pair-row-go" aria-hidden="true">›</span></a></li>`)}</ul>
      </div>
      <div data-pair-view="grid" hidden=${view !== 'grid'}>
        <p class="hub-sub">Each pair sits where its two colors meet. Who holds it decides which color leads.</p>
        <p class="scroll-hint" hidden>Scroll sideways for more columns.</p>
        <div class="table-scroll pair-scroll" role="region" aria-label="The pairs as a grid"><${Grid} magic=${magic} /></div>
      </div>
      <p class="legend">${magic.statuses.map((s) => html`<span key=${s.key}><${StatusMark} magic=${magic} status=${s.key} />${magic.pairs.filter((p) => p.status === s.key).length} ${s.label.toLowerCase()}${s.mark ? '' : ' (no mark)'}</span>`)}</p>
    </section>
    <section class="hub-section"><h2 class="hub-h">The triples</h2>
      <div class="filter" role="group" aria-label="Filter triples by color">
        <span>Must include</span>${magic.names.map((n) => html`<button key=${n} type="button" data-filter=${n} aria-pressed=${String(selected.includes(n))} style=${'--c:' + hex(n)} onClick=${() => flip(n)}><i></i>${n}</button>`)}
        <output data-filter-count="">${selected.length ? `${shown} of ${magic.triples.length}` : ''}</output>
      </div>
      <p class="none" data-filter-none="" hidden=${shown > 0 || !selected.length}>No triple has all of those. <button type="button" class="button-plain" data-filter-clear="" onClick=${clear}>Show all triples</button></p>
      ${magic.tiers.map((tier) => {
        const list = magic.triples.filter((t) => t.tier === tier);
        return html`<div key=${tier} class="tier" data-tier="" hidden=${selected.length > 0 && !list.some(matches)}>
          <h3 class="tier-h">${tier} <small>${list.length}</small>${magic.tierNotes[tier] && html`<span>${magic.tierNotes[tier]}</span>`}</h3>
          <ul class="triple-list">${list.map((t) => html`<${TripleRow} key=${t.key} triple=${t} filterable hidden=${!matches(t)} />`)}</ul>
        </div>`;
      })}
    </section>
    ${magic.issues.length > 0 && html`<section class="hub-section"><h2 class="hub-h">Things that don’t line up</h2><ul class="issues">${magic.issues.map((i) => html`<li>${i}</li>`)}</ul></section>`}
    <aside class="pair-panel" data-pair-panel="" id="pair-panel" tabindex="-1" aria-label="Pair details" hidden></aside>`;
}

/** @param {HTMLElement} root @param {import('./navigation.js').Scope} scope */
function wirePairPanel(root, scope) {
  const panel = $('[data-pair-panel]', root);
  const pairs = $('[data-pair-view="grid"]', root).parentElement ?? root;
  const links = () => pairs.querySelectorAll('a[aria-controls="pair-panel"]');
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
      ?? root.querySelector('[data-view-choice][aria-pressed="true"]');
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  };
  // A pair has a cell in the grid and a row in the list; both light up.
  /** @param {string|null} key */
  const markCells = (key) => {
    for (const a of links()) {
      const selected = a.getAttribute('data-combo') === key;
      a.classList.toggle('is-open', selected);
      a.setAttribute('aria-expanded', String(selected));
    }
  };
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
    if (world.magic) render(h(PairPanel, { magic: world.magic, p: pair }), panel);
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
  pairs.addEventListener('click', (e) => {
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
  panel.addEventListener('click', (e) => {
    const close = e.target instanceof Element && e.target.closest('[data-pair-close]');
    if (!close) return;
    closePanel({ refocus: true });
    if (openKey === null && close.hasAttribute('data-show-stranded')) {
      const box = main.querySelector('.stranded textarea');
      if (box instanceof HTMLElement) {
        box.focus({ preventScroll: true });
        box.scrollIntoView({ block: 'center' });
      }
    }
  });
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
    view: before && picked ? before.view : narrowPairs().matches ? 'list' : 'grid',
    include: before && magic.names.includes(before.include) ? before.include : '',
    selected: before?.selected.filter((n) => magic.names.includes(n)) ?? [],
  };
  return { html: '<div class="wide hub colors-hub" data-colors-page></div>', wire(root, scope) {
    const host = $('[data-colors-page]', root);
    mountRoot(scope, host)(h(Colors, { choices }));
    scope.dispose(watchTables(host.querySelectorAll('.pair-scroll')));
    wirePairPanel(root, scope);
  } };
}

/** Where the wiki thinks a wall line sends you, so a misread is easy to spot. A plain limit shows nothing. */
/** @param {import('../lib/types.js').WallLine} w */
function wallReads(w) {
  /** @param {string} key */
  const combo = (key) => pairByKey(key) ?? tripleByKey(key);
  const tags = (w.reads ?? []).map((r) => {
    if (r.kind === 'solo') return `<a class="read" href="/colors/${esc(r.color.toLowerCase())}" data-color="${esc(r.color.toLowerCase())}" title="${esc(r.color)}’s job alone">→ ${esc(r.color)} alone</a>`;
    if (r.kind === 'undecided') return '<a class="read is-open" href="/open" title="A combo, but no colors named yet">Undecided</a>';
    const x = combo(r.key);
    const name = x ? x.name : r.key.split('+').map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(' + ');
    const title = x ? x.colors.join(' + ') : 'No entry for this combo';
    const out = r.kind === 'ruledOut';
    return `<a class="read${out ? ' is-out' : ''}" href="/combo/${esc(r.key)}" data-combo="${esc(r.key)}" title="${esc(out ? `Ruled out: ${title}` : title)}">${out ? '✕' : '→'} ${esc(name)}</a>`;
  });
  const seen = new Set();
  const unique = tags.filter((t) => !seen.has(t) && seen.add(t));
  const pitched = (w.pitches ?? []).flatMap((idea) =>
    idea.keys.length
      ? idea.keys.map((key) => `<a class="read is-pitch" href="/open" title="Pitched, not settled: ${esc(combo(key)?.colors.join(' + ') ?? key)}">Pitch → ${esc(combo(key)?.name ?? key)}</a>`)
      : ['<a class="read is-pitch" href="/open">Pitch</a>'],
  );
  return unique.length || pitched.length ? `<span class="reads">${[...unique, ...pitched].join('')}</span>` : '';
}

/* ---------- /colors/red ---------- */
/** What each partner color turns this one into, and the limits that point there.
 * @param {{ magic: Magic, color: import('../lib/types.js').Color, partner: NonNullable<import('../lib/types.js').Color['partners']>[number] }} props */
function Partner({ magic, color: c, partner: p }) {
  const pair = pairByKey(p.key);
  const wants = (/** @type {string} */ who, /** @type {string} */ what, /** @type {{ html: string }[]} */ list) => list.length > 0
    && html`<h4>${`${who} needs ${what} for`}</h4><ul>${list.map((w) => html`<li dangerouslySetInnerHTML=${{ __html: w.html }}></li>`)}</ul>`;
  return html`<article class="partner" style=${'--c:' + hex(p.color)}>
    <header>
      <a class="partner-color" href=${'/colors/' + p.color.toLowerCase()} data-color=${p.color.toLowerCase()}><${Hue} magic=${magic} name=${p.color} /></a>
      ${pair ? html`<a class="partner-name" href=${'/combo/' + pair.key} data-combo=${pair.key}>${pair.name}</a><${StatusTag} magic=${magic} status=${pair.status} />` : html`<span class="none">No pair written</span>`}
    </header>
    ${pair?.gist && html`<p class="partner-gist" dangerouslySetInnerHTML=${{ __html: pair.gist.html }}></p>`}
    ${wants(c.name, p.color, p.needs)}
    ${wants(p.color, c.name, p.neededBy)}
  </article>`;
}

/** @param {{ color: import('../lib/types.js').Color }} props */
function ColorPage({ color: c }) {
  const { magic } = world;
  if (!magic) throw Error('Missing magic');
  const triples = (c.triples ?? []).map(tripleByKey).filter(t => t !== undefined);
  const partners = c.partners ?? [];
  const pairs = partners.map((p) => pairByKey(p.key)).filter(Boolean);
  const abilities = abilitiesTouching(c.name);
  const jumps = [['who-has-it', 'Who has it'], ['color-abilities', 'Abilities'], ['max-and-walls', 'Max and walls'], ['color-pairs', 'Pairs'], ['color-triples', 'Triples']];
  const list = (/** @type {'nature'|'max'|'wall'} */ bucket, /** @type {(w: import('../lib/types.js').WallLine) => string} */ after = () => '', empty = 'Nothing written.') =>
    html`<${BulletList} items=${c[bucket]} target=${listTarget({ kind: 'color', color: c.name, bucket })} row=${(/** @type {import('../lib/types.js').WallLine} */ i) => `${i.html}${after(i)}${bulletTools()}`} empty=${empty} />`;

  return html`
    <${Picker} magic=${magic} active=${c.key} />
    <header class="color-head">
      <div class="color-bar"></div>
      <div><div class="eyebrow">Color</div><h1 class="view-title">${c.name}</h1>
      <p class="color-domain"><strong>${c.label}.</strong> ${c.detail}</p>
      <p class="meta"><span>${pairs.length} pairs</span><span>${triples.length} triples</span><span>${heldBy(c)}</span>${c.source && html`<span>From <${From} from=${c.source} /></span>${world.canEdit && html`<a href=${editUrl(c.source)}>Edit</a>`}`}</p></div>
    </header>
    <nav class="section-jumps" aria-label="Jump to"><span>Jump to</span>${jumps.map(([id, label]) => html`<a key=${id} href=${'#' + id}>${label}</a>`)}</nav>
    <${Section} title="Who has it" id="who-has-it"><${Holders} magic=${magic} holders=${c.holders} stages=${STAGES.color}
      empty=${html`<${NoOneYet} what="has this" />`} /><//>
    <${Section} title="Abilities" sub=${`Ability notes that use ${c.name}, alone or with other colors.`} id="color-abilities">
      ${abilities.length ? html`<${AbilityList} list=${abilities} />` : html`<p class="none">Nothing uses ${c.name} yet.</p>`}
      <${NewLink} label="New ability" type="Ability" colors=${[c.name]} from=${`/colors/${c.key}#color-abilities`} /><//>
    ${c.nature.length > 0 && html`<${Section} title="How it behaves">${list('nature', undefined, '')}<//>`}
    <div class="bounds" id="max-and-walls">
      <${Section} title="At its max">${list('max')}<//>
      <${Section} title="Its walls">${list('wall', wallReads)}<//>
    </div>
    ${c.handedTo.length > 0 && html`<${Section} title=${`Handed to ${c.name}`} sub=${`Other colors’ walls say these are ${c.name}’s job alone, no combo needed.`}><${Passages} list=${c.handedTo} /><//>`}
    <${Section} title="Pairs" sub="Each partner, what the fusion becomes, and every limit in either color that points at it." id="color-pairs">
      <div class="partners">${partners.map((p) => html`<${Partner} key=${p.key} magic=${magic} color=${c} partner=${p} />`)}</div><//>
    <${Section} title="Triples" sub=${`The ${triples.length} top-of-the-ladder groups that include ${c.name}. Dots show the other two colors.`} id="color-triples">
      ${magic.tiers.map((tier) => {
        const inTier = triples.filter((t) => t.tier === tier);
        return inTier.length > 0 && html`<div key=${tier} class="tier"><h3 class="tier-h">${tier} <small>${inTier.length}</small></h3><ul class="triple-list">${inTier.map((t) => html`<${TripleRow} key=${t.key} triple=${t} hide=${[c.name]} />`)}</ul></div>`;
      })}<//>
    <${OpenSections} x=${c} />`;
}

/** @param {string} key @param {import('../lib/types.js').Passage[]} elsewhere
 * @returns {import('./navigation.js').View | null} */
export function viewColor(key, elsewhere) {
  const c = colorByKey(key);
  if (!c) return null;
  setPage(c.name, [{ label: 'Colors', href: '/colors' }, { label: c.name }]);
  return { html: `<div class="wide hub color-page" style="--c:${esc(c.hex)}" data-color-page></div>`, wire(root, scope) {
    const host = $('[data-color-page]', root);
    mountRoot(scope, host)(h(ColorPage, { color: { ...c, elsewhere } }));
  } };
}
