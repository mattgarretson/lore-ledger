// Small things every page needs: finding elements, building addresses, talking to the wiki.

/**
 * The first element matching `sel`. Pages only ask for elements they drew, so it's taken to be there.
 * @param {string} sel
 * @param {ParentNode} [root]
 * @returns {HTMLElement}
 */
export const $ = (sel, root = document) => /** @type {HTMLElement} */ (root.querySelector(sel));
export const main = $('#main');
const crumbs = $('#crumbs');

/** @param {unknown} s */
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
/** @param {string} p */
export const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
/** @param {string} id @param {string | null} [slug] */
export const noteUrl = (id, slug) => `/n/${encPath(id)}${slug ? '#' + slug : ''}`;

/**
 * @param {string} url
 * @param {RequestInit} [options]
 */
export const api = async (url, options) => {
  // A hung GET shouldn't pin a redraw or the post-save lock indefinitely.
  // PUT deliberately has a separate lifetime and no such cancellation.
  const timeout = AbortSignal.timeout(30000);
  const signal = options?.signal ? AbortSignal.any?.([timeout, options.signal]) ?? options.signal : timeout;
  const res = await fetch(url, { ...options, signal });
  /** @type {unknown} */
  const body = await res.json();
  if (!record(body)) throw Error('Incomplete response');
  const stamp = { boot: res.headers.get('X-Wiki-Boot'), version: Number(res.headers.get('X-Wiki-Version') ?? NaN) };
  return { ok: res.ok, status: res.status, body, stamp };
};

export const COULD_NOT_SAVE = 'That couldn’t be saved.';
/** @typedef {'refused' | 'conflict' | 'missing' | 'recovery' | 'unconfirmed' | 'busy' | 'unexpected' | 'changed-input'} FailureKind */
/** @typedef {{ code: number, reached: boolean, status?: string, warning?: string,
 * warnings?: string[], problems?: string[], change?: string, rev?: string, text?: string,
 * raw?: string, scope?: string, line?: number, id?: string } & (
 * { ok: true, kind: 'saved' | 'saved-stale', error?: never } |
 * { ok: false, kind: FailureKind, error: string })} SaveReply */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
export const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value @returns {value is string} */
const present = value => typeof value === 'string' && !!value.trim();
/** @param {unknown} value @returns {value is string[]} */
export const strings = value => Array.isArray(value) && value.every(v => typeof v === 'string');
/** @param {unknown} value @returns {value is string} */
const revision = value => present(value) && /^[a-f0-9]{64}$/.test(value);

/** An absent response and an unreadable one are both indeterminate. Even a
 * rejected fetch might have reached the server and committed the replacement.
 * @param {number} code @returns {SaveReply} */
function unconfirmed(code) {
  return { ok: false, kind: 'unconfirmed', code, reached: false,
    error: 'We couldn’t confirm the save. Check the note before trying again.' };
}

/** @param {string} url @param {unknown} body @returns {Promise<SaveReply>} */
export async function putJson(url, body) {
  let encoded;
  try {
    encoded = JSON.stringify(body);
  } catch {
    return { ok: false, kind: 'unexpected', code: 0, reached: false, error: 'The wiki couldn’t prepare this change. Nothing was sent.' };
  }
  let code = 0;
  try {
    const res = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: encoded });
    code = res.status;
    /** @type {unknown} */
    const result = await res.json();
    if (!record(result)) return unconfirmed(code);
    const { status, error, warning, warnings, problems, rev, change, raw, scope, line, text, id } = result;
    if (!res.ok) {
      if (status === 'saved' || (!present(error) && !present(status))) return unconfirmed(code);
      // A generic 5xx gives no guarantee about the commit point.
      if (code >= 500 && status !== 'backup-failed') return unconfirmed(code);
      if (status === 'conflict' && (!revision(rev) || typeof text !== 'string')) return unconfirmed(code);
      const kind = status === 'gone' || status === 'not-ability' ? 'missing'
        : status === 'changed' || status === 'conflict' ? 'conflict'
        : status === 'backup-failed' || status === 'bad-copy' ? 'recovery' : 'refused';
      return { ok: false, kind, code, reached: true, status: present(status) ? status : undefined,
        error: present(error) ? error : COULD_NOT_SAVE, problems: strings(problems) ? problems : undefined,
        rev: revision(rev) ? rev : undefined, text: typeof text === 'string' ? text : undefined };
    }
    // Even a no-op returns the byte revision. Undo returns the restored id instead.
    const needsScope = url === '/api/note-bullet' && body && typeof body === 'object'
      && 'action' in body && body.action !== 'remove';
    if (status !== 'saved' || error !== undefined || (url === '/api/undo' ? !present(id) : !revision(rev))
        || (url === '/api/new-note' && !present(id))
        || (warning !== undefined && !present(warning)) || (warnings !== undefined && !strings(warnings))
        || (change !== undefined && (!present(change) || !/^\d+-\d+$/.test(change)))
        || (url === '/api/task' && (!present(raw) || !present(scope)))
        || (url === '/api/pair' && !present(raw))
        || (needsScope && !present(scope))
        || (url === '/api/note-bullet' && (typeof line !== 'number' || !Number.isSafeInteger(line) || line < 0))) {
      return unconfirmed(code);
    }
    return { ok: true, kind: 'saved', code, reached: true, status, change, warning, warnings,
      rev: revision(rev) ? rev : undefined, raw: present(raw) ? raw : undefined,
      scope: present(scope) ? scope : undefined, id: present(id) ? id : undefined, line: typeof line === 'number' ? line : undefined };
  } catch {
    return unconfirmed(code);
  }
}

/** @param {number} ms */
export function relTime(ms) {
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  const date = new Date(ms);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}
/** A word made plural the usual English way: Ability → Abilities, Place → Places, Box → Boxes. @param {string} word */
export const pluralOf = (word) => (/[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`);
/** @param {number} n @param {string} one @param {string} [many] */
export const plural = (n, one, many = pluralOf(one)) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** @typedef {{ label: string, href?: string }} Crumb */

/** @param {Crumb[]} parts */
export function setCrumbs(parts) {
  const title = esc(parts.at(-1)?.label ?? '');
  const trail = parts.slice(0, -1).map(p => {
    const label = p.href ? `<a href="${esc(p.href)}">${esc(p.label)}</a>` : `<span>${esc(p.label)}</span>`;
    return label + '<span class="sep" aria-hidden="true">/</span>';
  }).join('');
  // Keep the actual ancestor links available when the title gets the whole bar.
  crumbs.innerHTML = (trail ? `
    <button type="button" popovertarget="ancestors" aria-label="Show path to ${title}"><span>${title}</span></button>
    <div id="ancestors" class="trail"${matchMedia('(max-width: 820px)').matches ? ' popover' : ''}>${trail}</div>` : '') +
    `<span class="here" aria-current="page">${title}</span>`;
}
/** What every page does first: name itself in the tab and in the trail at the top. */
/** @param {string} title @param {Crumb[]} parts */
export function setPage(title, parts) {
  document.title = title;
  setCrumbs(parts);
}
/**
 * @param {string} folder
 * @returns {Crumb[]}
 */
export function folderCrumbs(folder) {
  if (!folder) return [];
  let at = '';
  return folder.split('/').map((name) => {
    at = at ? `${at}/${name}` : name;
    return { label: name, href: `/folder/${encPath(at)}` };
  });
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer;
/**
 * A brief message under the top bar. With `action` ({ label, run }) it offers that one button. A
 * failure stays until it's closed or a newer save replaces it, so it can be read, and `stay` keeps
 * any message up until then. An `important` warning about something already saved has a box of its
 * own: only its close button, or a newer warning, takes it away.
 * @param {string} message
 * @param {{ important?: boolean, alert?: boolean, stay?: boolean, action?: { label: string, run: () => unknown } | null }} [options]
 */
export function toast(message, { action = null, important = false, alert = false, stay = false } = {}) {
  const el = $(important ? '#save-warning' : '#toast');
  const close = important ? () => { el.hidden = true; } : clearToast;
  if (!important) {
    clearTimeout(toastTimer);
    el.setAttribute('role', alert ? 'alert' : 'status');
    el.classList.toggle('is-alert', alert);
  }
  el.textContent = message;
  /** @param {string} label @param {string} name @param {() => unknown} run */
  const button = (label, name, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = name;
    b.textContent = label;
    b.addEventListener('click', () => {
      close();
      run();
    });
    el.append(' ', b);
    return b;
  };
  if (action) button(action.label, 'toast-action', action.run);
  if (alert || important) button('×', 'toast-close', () => {}).setAttribute('aria-label', 'Close this message');
  el.hidden = false;
  if (!alert && !important && !stay) toastTimer = setTimeout(clearToast, action ? 10000 : 3200);
}

export function clearToast() {
  clearTimeout(toastTimer);
  $('#toast').hidden = true;
}

/** A wide table can be scrolled from the keyboard, and says so, only while it overflows.
 * Returns what stops watching.
 * @param {NodeListOf<Element>} wrappers */
export function watchTables(wrappers) {
  const observer = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const overflows = target.scrollWidth > target.clientWidth;
      if (overflows) target.setAttribute('tabindex', '0');
      else target.removeAttribute('tabindex');
      const hint = target.previousElementSibling;
      if (hint?.classList.contains('scroll-hint')) hint.toggleAttribute('hidden', !overflows);
    }
  });
  wrappers.forEach(el => observer.observe(el));
  return () => observer.disconnect();
}

/* ---------- what this browser remembers ---------- */
/** Saved lists can outlive the version that wrote them.
 * @param {string} key @returns {string[]} */
export function stored(key) {
  try {
    /** @type {unknown} */
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : [];
  } catch {
    return [];
  }
}
/** Private browsing can refuse storage. Whatever this was for still works, it just won't be remembered. */
/** @param {string} key @param {string} text */
export function storeText(key, text) {
  try {
    localStorage.setItem(key, text);
  } catch {
    // Nothing to do.
  }
}
/** @param {string} key @param {unknown} value */
export const store = (key, value) => storeText(key, JSON.stringify(value));

/* ---------- sections that stay closed until you open them ---------- */
const FOLDS = 'wiki.openFolds';
const openFolds = () => new Set(stored(FOLDS));
/** Remembers one section being open or closed, in this browser. */
/** @param {string} id @param {boolean} open */
export function rememberFold(id, open) {
  // A section with no name has nothing to remember it by.
  if (!id) return;
  const folds = openFolds();
  if (open) folds.add(id);
  else folds.delete(id);
  store(FOLDS, [...folds]);
}
/** Whether a section was left open. @param {string} id */
export const foldIsOpen = (id) => openFolds().has(id);
/**
 * @param {string} id
 * @param {string} summary  HTML
 * @param {string} body     HTML
 * @param {{ attrs?: string }} [options]
 */
export function fold(id, summary, body, { attrs = '' } = {}) {
  return `<details class="fold" data-fold="${esc(id)}"${attrs}${openFolds().has(id) ? ' open' : ''}><summary>${summary}</summary>${body}</details>`;
}

/** @param {string} attr @param {string} label */
export const bulletTool = (attr, label) => `<button type="button" class="bullet-tool" ${attr}>${label}</button>`;
/** A bullet's tools wait behind one small button, so they never cover the lines around it. @param {string} buttons */
export const bulletMenu = (buttons) => `<span class="bullet-tools has-more"><button type="button" class="bullet-more" aria-label="Actions for this bullet" aria-expanded="false"></button><span class="bullet-menu" role="group" aria-label="Bullet actions">${buttons}</span></span>`;
/** @param {import('../lib/types.js').PairStatus} s */
export const pileUrl = s => s.first ? '/review' : `/review?show=${s.pile}`;
