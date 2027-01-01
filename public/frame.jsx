// The frame around every page: the sidebar, the top bar, the messages and the light and dark switch.
// It's one Preact tree, drawn again whenever something in it changes. The page itself lives in
// #main, which is moved inside the frame once. Preact never touches it after that.
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { Alert, AppBar, AppFrame, Badge, Breadcrumb, Button, calendarDays, file, home, Icon, Menu, plus, search, sparkles, ThemeToggle, ToastProvider, user, users, useToast, warning, zap } from './entis/index.js';
import { index, notesById, world } from './data.js';
import { addressOf, matchPage } from './navigation.js';
import { Mark } from './components.js';
import { hidePreview } from './preview.js';
import { $, frame, main, noteUrl, plural, store, stored } from './shared.js';

/** @typedef {import('./navigation.js').Route} Route */
/** @typedef {import('./entis/Sidebar.js').SidebarLink} SidebarLink */
/** @typedef {{ tone: 'warning', title: string, text?: string, retry?: boolean }} Notice */

/** @type {Route[]} */
let pages = [];
/** @type {(url: string) => void} */
let go = () => {};
let openSearch = () => {};
/** @type {import('./shared.js').Crumb[]} */
let crumbs = [];
/** What's wrong with reading the notes, by the id its message has on the page. @type {Map<string, Notice>} */
const notices = new Map();
/** Which page's link is marked, and which note's. Worked out once a page has been drawn. */
let here = { side: /** @type {string | undefined} */ (undefined), note: /** @type {string | undefined} */ (undefined) };

/** The Entis frame turns into its phone layout at the same width. */
const phone = matchMedia('(max-width: 47.99rem)');
const ICONS = /** @type {Record<string, import('./entis/icons.js').IconShape>} */ ({ home, cast: users, colors: sparkles, abilities: zap, day: calendarDays });
const openFolders = new Set(stored('wiki-folders'));
const host = $('#frame');

/* ---------- the sidebar ---------- */
/** One page's link. An icon only says something on a phone, where the first few links line the
 * bottom of the screen, and where something needs fixing.
 * @param {Route} route @returns {SidebarLink[]} */
function pageLink({ side, path, link }) {
  if (!link || !path || (link.show && !link.show())) return [];
  const alerts = link.alert?.() ?? 0;
  const icon = alerts ? <Icon of={warning} label={`${plural(alerts, 'issue')} to fix`} /> : phone.matches && side && ICONS[side] ? <Icon of={ICONS[side]} /> : undefined;
  return [{ label: link.label, href: path, icon, count: link.count?.(), current: here.side === side }];
}

/** The vault's folders, as links inside links. @param {import('../lib/types.js').FolderNode} node @returns {SidebarLink[]} */
const folderLinks = (node) => [
  ...node.folders.map((folder) => ({
    label: folder.name, href: `/folder/${folder.path}`, count: folder.count, open: openFolders.has(folder.path), inside: folderLinks(folder),
  })),
  ...node.notes.flatMap((id) => {
    const note = notesById.get(id);
    return note ? [{ label: note.name, href: noteUrl(id), current: here.note === id }] : [];
  }),
];

/** Every link, in the groups the sidebar shows them in. */
function groups() {
  if (!index) return { links: [], more: [] };
  const routes = pages.filter((p) => p.link).sort((a, b) => (a.link?.order ?? 0) - (b.link?.order ?? 0));
  const group = (/** @type {string | undefined} */ name) => routes.filter((p) => p.link?.group === name).flatMap(pageLink);
  const first = group(undefined), story = group('World');
  /** @type {{ title: string, links: SidebarLink[], folds?: boolean | 'closed' }[]} */
  const more = phone.matches ? [] : [{ title: 'World', links: story }];
  more.push({ title: 'Work', links: group('Work') },
    { title: 'Source notes', folds: openFolders.has('/') ? true : 'closed', links: folderLinks(index.tree) });
  return { links: phone.matches ? [...first, ...story] : first, more: more.filter((g) => g.links.length) };
}

/** The whole sidebar on a wide screen, and the one inside the drawer on a phone. */
const rails = () => [...document.querySelectorAll('.gu-app__side, .gu-drawer')];
const fold = (/** @type {Element} */ inside) => inside.closest('li')?.parentElement?.closest('li')?.querySelector(':scope > button') ?? null;

/** Which folder a button in the sidebar opens, by the names above it. The list of all notes is "/". @param {Element} button */
function folderOf(button) {
  if (button.closest('.gu-sidebar__title')) return '/';
  if (!button.parentElement?.matches('li') || !button.hasAttribute('aria-expanded')) return null;
  const names = [];
  for (let at = /** @type {Element | null} */ (button); at; at = fold(at)) names.unshift(at.querySelector('.gu-row__text')?.textContent ?? '');
  return names.join('/');
}

/** Remembers which folders are open, in this browser. The sidebar keeps its own state, so this only listens. */
host.addEventListener('click', (e) => {
  const button = e.target instanceof Element ? e.target.closest('button[aria-expanded]') : null;
  const folder = button && button.closest('.gu-sidebar') ? folderOf(button) : null;
  if (!button || folder === null) return;
  // The button hasn't changed yet: it still says how the folder was before this press.
  if (button.getAttribute('aria-expanded') === 'true') openFolders.delete(folder);
  else openFolders.add(folder);
  store('wiki-folders', [...openFolders]);
});

/** Opens the folders around the current note, and brings its link into view. Only the list moves. */
function reveal() {
  // They open by themselves for the note inside, and stay open once you've moved on.
  const names = here.note?.split('/').slice(0, -1) ?? [];
  const around = here.note ? ['/', ...names.map((_, i) => names.slice(0, i + 1).join('/'))] : [];
  if (around.some((folder) => !openFolders.has(folder))) {
    around.forEach((folder) => openFolders.add(folder));
    store('wiki-folders', [...openFolders]);
  }
  for (const rail of rails()) {
    for (const button of rail.querySelectorAll('button[data-holds], .gu-sidebar__title button[aria-expanded="false"]')) {
      const holds = button.hasAttribute('data-holds') || button.closest('.gu-sidebar__group')?.querySelector('[aria-current="page"]');
      if (holds && button instanceof HTMLElement) button.click();
    }
  }
  const show = () => {
    for (const rail of rails()) {
      const link = rail.querySelector('[aria-current="page"]');
      let box = link?.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (!link || !box || !rail.contains(box)) continue;
      const row = link.getBoundingClientRect(), view = box.getBoundingClientRect();
      // The name at the top stays put over the list, so a link under it counts as out of view.
      if (row.top < view.top + 72 || row.bottom > view.bottom - 12) box.scrollTop += row.top - view.top - box.clientHeight / 2;
    }
  };
  requestAnimationFrame(show);
  // Folders glide open, so a link deep inside one arrives a moment later.
  setTimeout(show, 420);
}

/* ---------- messages ---------- */
/** Lets any file say something, through the one place messages come in. */
function Messages() {
  const { push, update, dismiss } = useToast();
  const last = useRef(/** @type {number | undefined} */ (undefined));
  const warned = useRef(/** @type {number | undefined} */ (undefined));
  const showing = () => !!document.querySelector('.gu-toast:not([data-leaving], [data-tone="warning"])');
  useLayoutEffect(() => {
    frame.say = (message) => {
      if (message.tone === 'warning') {
        if (warned.current !== undefined) dismiss(warned.current);
        warned.current = push(message);
        return;
      }
      const { action } = message;
      const said = { ...message, action: action && { label: action.label, onPress: () => {
        // Whatever this button does may have something to say of its own, which needs a new message.
        last.current = undefined;
        action.onPress();
      } } };
      // One thing at a time: what's there turns into what's new.
      if (last.current !== undefined && showing()) update(last.current, said);
      else last.current = push(said);
    };
    frame.hush = () => {
      if (last.current !== undefined) dismiss(last.current);
      last.current = undefined;
    };
    frame.talking = showing;
  }, [push, update, dismiss]);
  return null;
}

/* ---------- putting it together ---------- */
/** Holds the page. It has nothing of its own, so the frame can be drawn again without touching what's in it. */
function Page() {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  useLayoutEffect(() => { box.current?.append(main); }, []);
  return <div class="page-holder" ref={box}></div>;
}

/** The frame goes back to the top when another link is marked. The router has already put the page
 * where it belongs by then, so these two stand on either side of it and keep that place. */
const place = { y: 0 };
const Before = () => { useEffect(() => { place.y = scrollY; }); return null; };
const After = () => { useEffect(() => { if (scrollY !== place.y) scrollTo(0, place.y); }); return null; };

function NewMenu() {
  if (!index?.canEdit) return null;
  const make = (/** @type {string} */ type) => () => go(type ? '/new?type=' + type : '/new');
  return <Menu label={phone.matches ? <Icon of={plus} label="New" /> : <><Icon of={plus} /> New</>} name="New" caret={false} variant="primary" align="end" items={[
    ...(world?.magic ? [{ id: 'ability', label: 'Ability', icon: <Icon of={zap} />, onSelect: make('Ability') }] : []),
    { id: 'character', label: 'Character', icon: <Icon of={user} />, onSelect: make('Character') },
    { id: 'other', label: 'Something else', icon: <Icon of={file} />, onSelect: make('') },
  ]} />;
}

function Frame() {
  const name = index?.vaultName ?? 'Lore Ledger';
  const small = phone.matches;
  const { links, more } = groups();
  const marks = <>{index?.demo && <Badge>Demo</Badge>}{index && !index.canEdit && <Badge>Read only</Badge>}</>;
  const theme = <ThemeToggle label="Change theme" transition="fade" storageKey="wiki-theme" />;
  const brand = (<a class="gu-app__brand" href="/">{index && <Mark hexes={Object.values(index.colorWords)} size="md" />}<em>{name}</em></a>);
  const trail = crumbs.length > 0 && <Breadcrumb items={crumbs} separator="chevron" max={3} />;
  return (<ToastProvider placement="bottom">
    <Messages />
    <Before />
    <AppFrame brand={name} layout="inset" panes="cards" menu={{ sticky: true }} links={links} more={more} switcher={brand}
      actions={small && <><Button variant="ghost" iconOnly icon={<Icon of={search} />} onClick={openSearch}>Search</Button><NewMenu /></>}
      footer={small ? theme : undefined}
      bar={small ? undefined : <AppBar crumbs={crumbs} onSearch={openSearch} actions={<>{marks}<NewMenu />{theme}</>} />}>
      {small && <div key="trail" class="phone-trail">{trail}{marks}</div>}
      {[...notices].map(([id, n]) => (<Alert key={id} id={id} tone={n.tone} title={n.title}
        action={n.retry && <Button size="sm" variant="secondary" data-retry="">Try again</Button>}>{n.text}</Alert>))}
      <Page key="page" />
    </AppFrame>
    <After />
  </ToastProvider>);
}

/** Draws straight away, so whatever comes next can count on it being there. */
export const drawFrame = () => render(<Frame />, host);

/** Says what's wrong above the page, or takes it away again. @param {string} id @param {Notice | null} notice */
export function setNotice(id, notice) {
  if (!notice && !notices.has(id)) return;
  if (notice) notices.set(id, notice);
  else notices.delete(id);
  drawFrame();
}

/** Marks the link of the page that's showing. @param {boolean} [show]  also open its folders and bring it into view */
export function markCurrent(show = true) {
  const address = addressOf(new URL(location.href));
  const page = matchPage(pages, address);
  here = {
    side: page?.side,
    note: address.parts && (page?.prefix === '/n/' || page?.prefix === '/edit/') ? address.parts.slice(1).join('/') : undefined,
  };
  drawFrame();
  if (show) reveal();
}

/** @param {{ routes: Route[], navigate: (url: string) => void, find: () => void }} parts */
export function initFrame({ routes, navigate, find }) {
  pages = routes;
  go = navigate;
  openSearch = () => { hidePreview(); find(); };
  drawFrame();
}

frame.crumbs = (parts) => { crumbs = parts; drawFrame(); };
phone.addEventListener('change', () => {
  // Turned sideways with the menu open: it goes, or the page under it would stay locked with nothing to close.
  if (!phone.matches) document.querySelector('.gu-drawer[open]')?.dispatchEvent(new Event('cancel', { cancelable: true }));
  drawFrame();
});
// The phone's menu is drawn as it opens, so that's when its current link can be brought into view.
host.addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('.gu-app__phone button[aria-haspopup="dialog"]')) requestAnimationFrame(reveal);
});
drawFrame();
