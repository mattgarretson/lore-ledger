// History is document-local. URL state belongs to a visit. A redraw replaces
// the mount, but keeps the visit, its URL and its navigation guard.
/** @typedef {{path:string, hash:string, params:URLSearchParams, parts:string[] | null}} Address */
/** @typedef {{label:string, group?:'World'|'Work', order:number, show?:()=>boolean, count?:()=>number, alert?:()=>number, unit?:string}} SideLink */
/** @typedef {{path?:string, prefix?:string, side?:string, link?:SideLink}} Route */
/** @typedef {(how:{leaving:boolean}) => void} Cleanup */
/** @typedef {{ html?:string, wire?:(root:HTMLElement, scope:Scope)=>void | (()=>void), cleanup?:Cleanup, busy?:()=>boolean }} View */
/** @typedef {{isCurrent:()=>boolean, signal:AbortSignal, dispose:(fn:Cleanup)=>void,
 * go:(href:string)=>void, replace:(href:string)=>void, redraw:()=>void, resume:()=>void, redrawn:()=>void, address:Address }} Scope */

/** @param {string} text */
export function decode(text) {
  try { return decodeURIComponent(text); } catch { return null; }
}

/** @param {URL} url @returns {Address} */
export function addressOf(url) {
  let parts = null;
  try { parts = url.pathname.slice(1).split('/').map(decodeURIComponent); } catch { /* not found */ }
  return { path: url.pathname, parts, params: url.searchParams, hash: decode(url.hash.slice(1)) ?? '' };
}

/** @template {Route} T @param {T[]} routes @param {Address} address */
export function matchPage(routes, { path, parts }) {
  if (!parts) return;
  return routes.find(p => p.path === path || (p.prefix && path.startsWith(p.prefix)
    && parts.slice(1).every(Boolean) && (p.prefix !== '/browse/' || parts.length === 3)));
}

/** @param {MouseEvent} event @param {HTMLAnchorElement} a */
export function internalLink(event, a) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
    && (!a.target || a.target.toLowerCase() === '_self') && !a.hasAttribute('download')
    && /^https?:$/.test(a.protocol) && a.origin === location.origin && !/^\/(?:file|api|vendor)\//.test(a.pathname);
}

/** @param {URL} a @param {URL} b */
export const sameContext = (a, b) => a.pathname === b.pathname && a.search === b.search;

/** @param {{allow:()=>boolean, enter:(y?:number)=>void, anchor:(y?:number)=>void}} hooks */
export function navigation({ allow, enter, anchor }) {
  const owner = crypto.randomUUID?.() ?? String(Math.random());
  let position = 0;
  let here = new URL(location.href);
  let returning = false;
  /** @type {Map<number, number>} */
  const scrolls = new Map();
  history.scrollRestoration = 'manual';
  const state = () => ({ wiki: owner, position });
  history.replaceState(state(), '');

  // Only for changes the current page has already handled (e.g. a panel
  // switch after canReplace). Never replace a pending traversal's target.
  /** @param {string} href */
  function replace(href) {
    if (returning || location.href !== here.href) return;
    const url = new URL(href, here);
    if (url.href === here.href) return;
    history.replaceState(state(), '', url);
    here = url;
  }

  /** @param {string} href */
  function go(href) {
    if (returning) return false;
    const url = new URL(href, here);
    if (url.origin !== here.origin) return false;
    const local = sameContext(here, url);
    if (!local && !allow()) return false;
    if (url.href !== here.href) {
      scrolls.set(position, scrollY);
      history.pushState({ wiki: owner, position: position + 1 }, '', url);
      position++;
      scrolls.delete(position);
      here = url;
    }
    if (local) anchor();
    else enter();
    return true;
  }

  // Pointer activation moves focus before click. Keep a weak reference so a
  // cancelled press never keeps an old form alive.
  /** @type {WeakRef<HTMLElement>|undefined} */
  let prior;
  document.addEventListener('pointerdown', e => {
    prior = e.target instanceof Element && e.target.closest('a[href]') && document.activeElement instanceof HTMLElement
      ? new WeakRef(document.activeElement) : undefined;
  }, true);
  document.addEventListener('click', e => {
    const a = e.target instanceof Element && e.target.closest('a[href]');
    if (!(a instanceof HTMLAnchorElement) || !internalLink(e, a)) return;
    e.preventDefault();
    if (!go(a.href) && e.detail > 0) prior?.deref()?.focus({ preventScroll: true });
    prior = undefined;
  });
  addEventListener('popstate', e => {
    const url = new URL(location.href);
    const owned = e.state?.wiki === owner && Number.isSafeInteger(e.state.position);
    const target = owned ? Number(e.state.position) : null;
    if (returning && target === position && here.href === url.href) {
      returning = false;
      return;
    }
    const local = sameContext(here, url);
    if (returning || (!local && !allow())) {
      if (target !== null && target !== position) {
        returning = true;
        history.go(position - target);
      } else {
        // Unknown same-document state. Never guess a direction or truncate Forward.
        returning = false;
        history.replaceState(state(), '', here);
      }
      return;
    }
    scrolls.set(position, scrollY);
    position = target ?? position + 1;
    here = url;
    if (!owned) {
      scrolls.delete(position);
      history.replaceState(state(), '');
    }
    if (local) anchor(scrolls.get(position));
    else enter(scrolls.get(position));
  });
  return { go, replace };
}

/** Dispose in reverse registration order, even if one cleanup fails.
 * @param {Cleanup[]} cleanups @param {boolean} leaving */
export function disposeAll(cleanups, leaving) {
  let ok = true;
  for (const fn of cleanups.splice(0).reverse()) {
    try { fn({ leaving }); } catch (error) { console.error(error); ok = false; }
  }
  return ok;
}
