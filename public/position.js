import { main } from './shared.js';
import { addressOf } from './navigation.js';

/** Hand the keyboard to a part's own heading. Entis draws it, so it's only made focusable here.
 * @param {Element | null} panel */
export function focusHeading(panel) {
  const heading = panel?.querySelector('.gu-pane__head :is(h2, h3)');
  if (!(heading instanceof HTMLElement)) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** What a field is called on screen. @param {Element} el */
const labelOf = (el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  ? el.labels?.[0]?.textContent?.trim() : undefined);

/** Tables that scroll sideways, each by its name. */
const scrollers = () => [...main.querySelectorAll('.table-scroll[aria-label], .gu-table__scroll[aria-labelledby]')].map((el) => ({
  el, label: el.getAttribute('aria-label') ?? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent,
}));

/** The address of a heading, as a link to it has it. @param {string} id */
const hashOf = (id) => '#' + encodeURIComponent(id);

/** @param {number} [restore] */
export function positionPage(restore) {
  const { hash } = addressOf(new URL(location.href));
  const el = hash && (document.getElementById(hash) || document.getElementById(encodeURIComponent(hash)));
  if (el) {
    const own = el.querySelector(':scope > details');
    if (own instanceof HTMLDetailsElement && el.matches('[data-fold]')) own.open = true;
    for (let parent = el.closest('details'); parent; parent = parent.parentElement?.closest('details') ?? null) parent.open = true;
  }
  if (restore !== undefined || !el) return scrollTo(0, restore ?? 0);
  const row = el.matches('[data-entry]') && el.closest('li');
  if (row) {
    row.tabIndex = -1;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
    return;
  }
  if (el === main) main.focus({ preventScroll: true });
  el.scrollIntoView();
  if (el.closest('.source-page .prose') && document.activeElement?.closest('.outline a')?.getAttribute('href') === hashOf(el.id)) {
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
  }
  if (el.closest('.prose, .part')) {
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }
}

/** Identify a field within this editing instance. Never use its index in a list.
 * @param {Element} el */
function control(el) {
  const draft = el.closest('[data-draft]')?.getAttribute('data-draft');
  // A color button's label changes with what it saved, so it's known by the color and whose it is.
  const attrs = ['name', el.matches('[data-set-color]') ? 'data-set-color' : 'aria-label',
    'data-set-color', 'data-for', 'data-filter', 'data-swap-colors', 'data-include', 'data-view-choice'];
  if (draft && el.closest('.stranded')) return null;
  if (!draft && !el.matches('.cast-details,[data-set-color],[data-swap-colors],[data-filter],[data-include],[data-view-choice]')) return null;
  return JSON.stringify([draft, el.tagName, el.getAttribute('type'), labelOf(el),
    ...attrs.map(a => el.getAttribute(a))]);
}

/** Capture just before synchronous replacement, after all awaited reads. */
export function rememberPosition() {
  const y = scrollY;
  const active = document.activeElement;
  const key = active && main.contains(active) ? control(active) : null;
  // A submitting form is inert. If it retires and nothing else took focus,
  // keep the keyboard in the same panel without guessing a new row identity.
  const submitting = active === document.body && main.querySelector('.entry-form[inert]');
  const panelSelector = submitting && (submitting.closest('[data-abilities]') ? '[data-abilities]' : '[data-advancement]');
  const text = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null;
  const start = text?.selectionStart, end = text?.selectionEnd, direction = text?.selectionDirection;
  const fieldY = text?.scrollTop ?? 0, fieldX = text?.scrollLeft ?? 0;
  const panel = main.querySelector('[data-pair-panel]');
  const top = panel?.scrollTop ?? 0;
  // Inside the pair panel, a link or button is known by where it goes or what it says.
  const named = (/** @type {Element} */ el) => el.getAttribute('href') ?? el.textContent;
  const inPanel = panel && active && panel.contains(active) && !key ? named(active) : null;
  const panned = scrollers().map(({ el, label }) => ({ label, left: el.scrollLeft, top: el.scrollTop }));
  const expanded = new Set([...main.querySelectorAll('.cast-details[aria-expanded="true"]')].map(el => el.getAttribute('data-for')));
  const rail = main.querySelector('.rail');
  const railTop = rail?.scrollTop ?? 0;
  const disclosures = [...(rail?.querySelectorAll('details') ?? [])].map(d => [d.className, d.open]);
  const railFocus = rail && active && rail.contains(active)
    ? active.getAttribute('href') ?? active.closest('details')?.className : null;
  // Keep the nearest heading at the same viewport offset when earlier prose grows.
  const visible = y > 0 && [...main.querySelectorAll('.prose :is(h1,h2,h3,h4,h5,h6)[id]')]
    .filter(h => h.getBoundingClientRect().top <= 110).at(-1);
  const offset = visible ? visible.getBoundingClientRect().top : 0;
  return () => {
    const nextPanel = main.querySelector('[data-pair-panel]');
    if (nextPanel) nextPanel.scrollTop = top;
    // Reopen the rows before restoring focus to a plan button after a save.
    for (const el of main.querySelectorAll('.cast-details')) {
      if (expanded.has(el.getAttribute('data-for'))) el.setAttribute('aria-expanded', 'true');
    }
    for (const { el, label } of scrollers()) {
      const prior = panned.find((x) => x.label === label);
      if (prior) {
        el.scrollLeft = prior.left;
        el.scrollTop = prior.top;
      }
    }
    if (inPanel !== null && nextPanel instanceof HTMLElement && document.activeElement === document.body) {
      const again = [...nextPanel.querySelectorAll('a, button')].find((el) => named(el) === inPanel);
      (again instanceof HTMLElement ? again : nextPanel).focus({ preventScroll: true });
    }
    const nextRail = main.querySelector('.rail');
    if (nextRail) {
      for (const details of nextRail.querySelectorAll('details')) {
        const prior = disclosures.find(([name]) => name === details.className);
        if (!prior) continue;
        // It was already open, so it doesn't glide open again. Nothing inside can take the keyboard while it does.
        details.classList.add('at-once');
        details.open = !!prior[1];
        requestAnimationFrame(() => requestAnimationFrame(() => details.classList.remove('at-once')));
      }
      nextRail.scrollTop = railTop;
      if (railFocus && document.activeElement === document.body) {
        const next = [...nextRail.querySelectorAll('a, summary')].find(el =>
          (el.getAttribute('href') ?? el.closest('details')?.className) === railFocus);
        if (next instanceof HTMLElement) {
          next.focus({ preventScroll: true });
        }
      }
    }
    if (key && document.activeElement === document.body) {
      const matches = [...main.querySelectorAll('input,textarea,select,button')].filter(el => control(el) === key);
      const el = matches[0];
      if (matches.length === 1 && el instanceof HTMLElement) {
        el.focus({ preventScroll: true });
        if (text && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
          if (start != null && end != null) el.setSelectionRange(start, end, direction ?? undefined);
          el.scrollTop = fieldY;
          el.scrollLeft = fieldX;
        }
      }
    }
    if (panelSelector && document.activeElement === document.body) focusHeading(main.querySelector(panelSelector));
    const heading = visible && document.getElementById(visible.id);
    scrollTo(0, heading ? scrollY + heading.getBoundingClientRect().top - offset : y);
  };
}
