// What every page is put together from. Each of these only says which Entis part to use and what
// goes in it. Nothing here draws a button, a card or a field of its own.
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Avatar, Badge, Button, Collapsible, Contents, Icon, Item, ItemList, LinkButton, PageHead as EntisPageHead, Pane, plus, Text, ToggleGroup } from './entis/index.js';
import { shortDate } from './calendar.js';
import { $, foldIsOpen, watchTables } from './shared.js';
import { index, world } from './data.js';

/** @typedef {import('preact').ComponentChildren} Children */
/** @typedef {import('../lib/types.js').MagicSummary} Magic */

/* ---------- the story's colors ---------- */
/** Colors side by side as a picture, for the Entis parts that have room for one. A pale one is only planned.
 * @param {(string | undefined)[]} hexes @param {{ wide?: number, pale?: boolean }} [options] */
function stripes(hexes, { wide = 24, pale = false } = {}) {
  const part = wide / (hexes.length || 1);
  const bars = hexes.map((hex, i) => `<rect x="${i * part}" width="${part + 0.1}" height="24" fill="${hex ?? '#808183'}"${pale ? ' fill-opacity=".35"' : ''}/>`);
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} 24" preserveAspectRatio="none">${bars.join('')}</svg>`);
}
const hexOf = (/** @type {string} */ name) => world?.magic?.hexes[name];

/** The picture at the top of a card: the colors themselves. @param {{ colors: string[], pale?: boolean }} props */
export const Colors = ({ colors, pale }) => <img src={stripes(colors.map(hexOf), { wide: 60, pale })} alt="" />;

/** Names as a list someone would say. @param {string[]} names */
const said = (names) => (names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and '));

/** A small round mark with one color or several. It says their names unless the words beside it do.
 * @param {{ names?: string[], hexes?: string[], size?: 'sm' | 'md', decorative?: boolean }} props */
export const Mark = ({ names = [], hexes = names.map((n) => hexOf(n) ?? ''), size = 'sm', decorative = !names.length }) => (hexes.length
  ? <Avatar className="mark" name={said(names) || 'Colors'} src={stripes(hexes)} size={size} tip="none" decorative={decorative} /> : null);

/** A color's name, as a link to its page. @param {{ name: string, magic?: Magic }} props */
export function ColorChip({ name }) {
  const key = name.toLowerCase();
  return <a class="gu-link color-link" href={'/colors/' + encodeURIComponent(key)} data-color={key}><Mark names={[name]} decorative /> {name}</a>;
}

/** Colors joined up, as in Red + Blue, each one a link to its page. @param {{ colors: string[] }} props */
export const ColorChips = ({ colors }) => <>{colors.map((c, i) => <>{i > 0 && ' + '}<ColorChip name={c} /></>)}</>;

/* ---------- small things ---------- */
/** @param {{day:number, approx:boolean, calendar:import('../lib/types.js').Calendar, compact?:boolean}} props */
export function StoryDay({ day, approx, calendar, compact = false }) {
  const date = shortDate(day, calendar);
  return (<a class={compact ? 'card-day' : 'adv-day'} href={'/day/' + day}>{approx ? '~' : ''}Day {day}{date && (compact ? ' · ' + date : <> <small class="day-date">{date}</small></>)}</a>);
}

/** Register before the first render, including a mount that fails halfway.
 * @param {import('./navigation.js').Scope} scope @param {Element} host */
export function mountRoot(scope, host) {
  scope.dispose(() => render(null, host));
  /** @param {import('preact').ComponentChildren} tree */
  return tree => {
    if (scope.isCurrent()) render(tree, host);
  };
}

/** A single local action may outlast its initiating component. Lock immediately
 * (even before the next render), and retire the UI callback on keyed replacement.
 * This never aborts the write or owns draft settlement. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const origin = useRef(/** @type {Element|null} */ (null));
  useLayoutEffect(() => () => { mounted.current = false; }, []);
  const current = () => mounted.current;
  // Disabled and inert controls can lose focus. On refusal the same control
  // exists again. Successful card replacements own their own focus instead.
  useLayoutEffect(() => {
    const el = origin.current;
    if (!busy && el instanceof HTMLElement && el.isConnected && document.activeElement === document.body) {
      el.focus({ preventScroll: true });
    }
  }, [busy]);

  /** @param {(current:()=>boolean)=>Promise<void>} action */
  async function run(action) {
    if (!current() || running.current) return;
    origin.current = document.activeElement;
    running.current = true;
    setBusy(true);
    try {
      await action(current);
    } finally {
      running.current = false;
      if (current()) setBusy(false);
    }
  }
  return { busy, run, current };
}

const ORDINALS = ['first', 'second', 'third'];

/** Entis's joined buttons, with something of our own on each one: what it stands for, so the page
 * can find it again, and a longer name when its own words are short.
 * @param {Parameters<typeof ToggleGroup>[0] & { marks: Record<string, string>[] }} props */
export function Toggles({ marks, ...props }) {
  const group = useRef(/** @type {HTMLSpanElement | null} */ (null));
  useLayoutEffect(() => {
    group.current?.querySelectorAll('.gu-toggles__item').forEach((button, i) => {
      for (const [name, value] of Object.entries(marks[i] ?? {})) button.setAttribute(name, value);
    });
  });
  return <span class="toggles" ref={group}><ToggleGroup size="sm" {...props} /></span>;
}

/**
 * Buttons that give a character a color or take it away. `held` is in the order they're drunk,
 * and each held color shows its place. With `initials` it's the cast table's compact form;
 * without, it shows full names and lets you swap neighbours to change that order.
 * The saving is done by the click handler in inline-edit.jsx, which hears about presses from here.
 * @param {{ magic: Magic, id: string, title: string, held: string[], initials?: Map<string, string> }} props
 */
export function ColorButtons({ magic, id, title, held, initials }) {
  const atLimit = held.length >= magic.mostColors;
  return <><Toggles className="plan" label={'Colors for ' + title} multiple value={held}
    options={magic.colors.map((c) => {
      const place = held.indexOf(c.name);
      return { value: c.name, label: initials?.get(c.name) ?? c.name, note: place >= 0 ? String(place + 1) : undefined, disabled: place < 0 && atLimit };
    })}
    marks={magic.colors.map((c) => {
      const place = held.indexOf(c.name);
      return {
        'data-set-color': c.name, 'data-for': id, style: '--c:' + c.hex,
        'aria-label': place >= 0 ? `${c.name}, drunk ${ORDINALS[place] ?? place + 1}` : c.name,
        title: place < 0 && atLimit ? `${title} already has ${magic.mostColors} colors`
          : place >= 0 ? `Remove ${c.name} (drunk ${ORDINALS[place] ?? place + 1})` : `Add ${c.name}, drunk ${ORDINALS[held.length] ?? 'next'}`,
      };
    })} />{!initials && held.length > 1 && (<p class="color-order">Drinks them in this order: {held.map((c, i) => <>{i > 0 && (<Button
      size="sm" variant="ghost" iconOnly icon="⇄" data-swap-colors={i} data-for={id} data-order={JSON.stringify(held)} title={`Swap ${held[i - 1]} and ${c}`}>{`Swap ${held[i - 1]} and ${c}`}</Button>)}<ColorChip name={c} /></>)}</p>)}</>;
}

/** How far along a pair's review is. @param {{ status: string }} props */
export function StatusTag({ status }) {
  const found = world?.magic?.statuses.find((s) => s.key === status);
  return <Badge tone={found?.primary ? 'success' : found?.pile && !found.first ? 'warning' : 'neutral'} emphasis="dot" statusLabel={false}>{found?.label ?? status}</Badge>;
}

/* ---------- a page and its parts ---------- */
/** A page that is one Preact tree. `wire` gets the element it was drawn into.
 * @param {string} className @param {Children} tree
 * @param {(host: HTMLElement, scope: import('./navigation.js').Scope) => void | (() => void)} [wire]
 * @returns {import('./navigation.js').View} */
export const preactView = (className, tree, wire) => ({
  html: `<div class="${`sheet ${className}`.trim()}" data-page></div>`,
  wire(root, scope) {
    const host = $('[data-page]', root);
    mountRoot(scope, host)(tree);
    // A table that fits has nowhere to scroll, so the keyboard doesn't need to stop on it.
    scope.dispose(watchTables(host.querySelectorAll('.gu-table__scroll')));
    return wire?.(host, scope);
  },
});

/** The heading most pages open with. @param {{ eyebrow?: string, title: string, meta?: Children, children?: Children }} props */
export const PageHead = ({ eyebrow, title, meta, children }) => (
  <EntisPageHead size="large" title={title} meta={eyebrow && <Badge>{eyebrow}</Badge>} lead={meta && <span class="facts">{meta}</span>} actions={children} />);

/** One part of a page, on a card of its own. `id` is where links to it land.
 * @param {{ title: string, lead?: Children, sub?: Children, id?: string, bare?: boolean, flush?: boolean, hideTitle?: boolean, level?: 2 | 3, actions?: Children, class?: string, children?: Children }} props */
export const Section = ({ title, lead, sub, id, bare, flush, hideTitle, level, actions, class: name, children }) => (
  <div class={`part${name ? ' ' + name : ''}`} id={id}><Pane title={title} lead={lead} bare={bare} flush={flush} hideTitle={hideTitle} headingLevel={level} actions={actions}>
    {sub && <Text kind="note">{sub}</Text>}{children}</Pane></div>);

/** The main part of a page with something beside it. On a narrow screen that goes underneath, or above with `first`.
 * @param {{ beside: Children, label?: string, first?: boolean, children?: Children }} props */
export const WithAside = ({ beside, label = 'More about this', first, children }) => (
  <div class="beside" data-first={first ? '' : undefined}><div class="sheet">{children}</div><aside class="beside-it" aria-label={label}>{beside}</aside></div>);

/** The parts of a page, as a list that follows along. @param {{ items: (false | [string, string] | [string, string, number])[] }} props */
export const Jumps = ({ items }) => {
  const [list] = useState(() => items.filter((i) => i !== false).map(([id, label, level]) => ({ id, label, level: /** @type {0 | 1} */ (level ? 1 : 0) })));
  // Its own way of going there leaves the address alone. Letting the browser follow the link keeps Back working.
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  // A long outline has its own scroll, and keeps the section being read in sight.
  useEffect(() => {
    const follow = () => {
      const now = box.current?.querySelector('[aria-current="location"]'), rail = box.current?.closest('.beside-it');
      if (!now || !rail || rail.scrollHeight <= rail.clientHeight) return;
      const row = now.getBoundingClientRect(), view = rail.getBoundingClientRect();
      if (row.top < view.top || row.bottom > view.bottom) rail.scrollTop += row.top - view.top - rail.clientHeight / 2;
    };
    const watch = new MutationObserver(follow);
    if (box.current) watch.observe(box.current, { subtree: true, attributeFilter: ['aria-current'] });
    follow();
    return () => watch.disconnect();
  }, []);
  return <div class="outline" ref={box} onClickCapture={(/** @type {Event} */ e) => e.stopPropagation()}><Contents label="On this page" items={list} /></div>;
};

/**
 * @typedef {{ key?: string | number, title: Children, text?: Children, end?: Children, colors?: string[], actions?: Children }} RowProps
 *   title    usually a link, which then covers the whole row
 *   end      a few quiet words at the far side
 */
/** A list where each row is one thing. @param {{ label: string, rows: RowProps[], empty?: Children, class?: string }} props */
export const Rows = ({ label, rows, empty, class: name }) => (rows.length
  ? <ItemList label={label} variant="lines" className={name}>{rows.map((r, i) => (<Item key={r.key ?? i} title={r.title} description={r.text}
      media={r.colors?.length ? <Mark names={r.colors} /> : undefined} actions={r.end || r.actions ? <>{r.end && (typeof r.end === 'string' ? <Badge>{r.end}</Badge> : r.end)}{r.actions}</> : undefined} />))}</ItemList>
  : empty ? <Text kind="note">{empty}</Text> : null);

/** One thing in a list with more to say than a line: a row, and what belongs under it. `id` is where links to it land.
 * @param {{ id?: string, title: Children, colors?: string[], text?: Children, actions?: Children, children?: Children }} props */
export const Entry = ({ id, title, colors, text, actions, children }) => (<div class="entry" id={id} data-entry={id ? '' : undefined}>
  <Item title={title} description={text} actions={actions} media={colors?.length ? <Mark names={colors} size="md" /> : undefined} />
  {children && <div class="entry-more">{children}</div>}</div>);

/** @param {{ label: string, class?: string, children: import('preact').JSX.Element[] }} props */
export const Entries = ({ label, class: name, children }) => <ItemList label={label} variant="lines" className={name}>{children}</ItemList>;

/** Buttons with a few words each, side by side. @param {{ children?: Children }} props */
export const Buttons = ({ children }) => <div class="buttons">{children}</div>;

/** The way to the form for a new note, with what's already known filled in. Only where it can be saved.
 * @param {{ label: string, type?: string, colors?: string[], name?: string, folder?: string, from?: string, person?: string, main?: boolean }} props
 *   from  where to go afterward, in place of the new note. `person` is who a new ability is for. */
export function NewLink({ label, person, colors, main, ...known }) {
  if (!index.canEdit) return null;
  const query = new URLSearchParams(Object.entries({ ...known, colors: colors?.join(','), for: person }).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  return <LinkButton variant={main ? 'primary' : 'secondary'} size="sm" icon={<Icon of={plus} />} href={`/new?${query}`}>{label}</LinkButton>;
}

/** A section that stays open or closed as it was left.
 * @param {{ id: string, summary: Children, anchor?: string, class?: string, open?: boolean, children?: Children }} props */
export const Fold = ({ id, summary, anchor, class: name = '', open = foldIsOpen(id), children }) => (
  <div class="fold" data-fold={id} id={anchor}><Collapsible className={name} summary={summary} defaultOpen={open}>{children}</Collapsible></div>);

/** Words that come from the server already drawn, such as a passage with links in it. @param {{ html: string, class?: string }} props */
export const Html = ({ html, class: name }) => <span class={name} dangerouslySetInnerHTML={{ __html: html }}></span>;
