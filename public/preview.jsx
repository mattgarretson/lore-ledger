// The card that appears when you hover over a link.
import { render } from 'preact';
import { Card, Prose, Text } from './entis/index.js';
import { $ } from './shared.js';
import { loadNote } from './data.js';
import { decode } from './navigation.js';

/** @typedef {(el:HTMLAnchorElement)=>{title:string, facts:string, body:string} | null} Preview */
/** @type {Preview} */
let comboPreview = () => null;
let blocked = () => false;
/** @param {Preview} render @param {()=>boolean} busy */
export function initPreview(render, busy) {
  comboPreview = render;
  blocked = busy;
}

const preview = $('#preview');
/** @type {number|undefined} */
let previewTimer;
/** @type {number|undefined} */
let previewHideTimer;
let generation = 0;
/** @type {HTMLAnchorElement|null} */
let previewFor = null;

/** @param {import('./data.js').NotePage} note @param {string|null} slug */
function previewBody(note, slug) {
  const doc = document.createElement('template');
  doc.innerHTML = note.html;
  const root = doc.content;
  /** @type {Element[]} */
  let nodes;
  const target = slug ? root.getElementById(slug) : null;
  if (target) {
    nodes = [target];
    const level = /^H\d$/.test(target.tagName) ? Number(target.tagName[1]) : 7;
    for (let next = target.nextElementSibling; next && nodes.length < 6; next = next.nextElementSibling) {
      if (/^H\d$/.test(next.tagName) && Number(next.tagName[1]) <= level) break;
      nodes.push(next);
    }
  } else {
    nodes = [...root.children].slice(0, 4);
  }
  const box = document.createElement('div');
  for (const node of nodes) {
    const copy = /** @type {Element} */ (node.cloneNode(true));
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    box.append(copy);
  }
  return box.innerHTML;
}

/** @param {HTMLAnchorElement} anchor */
function placePreview(anchor) {
  const rect = anchor.getBoundingClientRect();
  const below = innerHeight - rect.bottom - 20;
  const above = rect.top - 20;
  const room = Math.max(below, above);
  if (room < 90) return hidePreview();
  preview.style.maxHeight = Math.min(320, room) + 'px';
  const width = preview.offsetWidth;
  const height = preview.offsetHeight;
  const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12));
  const top = height <= below ? rect.bottom + 8 : rect.top - height - 8;
  preview.style.left = `${left}px`;
  preview.style.top = `${top}px`;
  preview.classList.toggle('clipped', preview.scrollHeight > preview.clientHeight);
}

/** @param {{ title: string, facts: string, body?: string }} card */
function draw({ title, facts, body }) {
  // What was there is cleared first, so a new card never keeps the last one's place in a long note.
  render(null, preview);
  render(<Card title={title} headingLevel={2}>{facts && <Text kind="note">{facts}</Text>}{body && <Prose><div dangerouslySetInnerHTML={{ __html: body }}></div></Prose>}</Card>, preview);
}

/** @param {HTMLAnchorElement} anchor */
function showWorldPreview(anchor) {
  const card = comboPreview(anchor);
  if (!card) return;
  draw(card);
  preview.hidden = false;
  placePreview(anchor);
}

/** @param {HTMLAnchorElement} anchor */
async function showPreview(anchor) {
  if (!anchor.isConnected || blocked()) return;
  const request = generation;
  if (anchor.dataset.combo || anchor.dataset.color) {
    showWorldPreview(anchor);
    return;
  }
  const id = anchor.dataset.note;
  if (!id) return;
  const slug = anchor.dataset.slug || (anchor.hash ? decode(anchor.hash.slice(1)) : null);
  const res = await loadNote(id);
  if (request !== generation || !anchor.isConnected || blocked()) return;
  if (!res.ok) draw({ title: id, facts: 'Not written yet.' });
  else {
    const note = res.body;
    draw({ title: note.title, body: previewBody(note, slug), facts: [note.type, ...note.propsView
      .filter((p) => !['type', 'status', 'group'].includes(p.key.toLowerCase()) && !p.key.toLowerCase().includes('note'))
      .slice(0, 3)
      .map((p) => p.items.map((i) => i.text).join(', '))].filter(Boolean).join(' · ') });
  }
  preview.hidden = false;
  placePreview(anchor);
}
export function hidePreview() {
  clearTimeout(previewTimer);
  clearTimeout(previewHideTimer);
  generation++;
  previewFor = null;
  preview.hidden = true;
}
/** @param {Event} e */
function linkFrom(e) {
  const a = e.target instanceof Element && e.target.closest('a[data-note], a[data-combo], a[data-color]');
  return a instanceof HTMLAnchorElement && !a.closest('#preview') ? a : null;
}
/** @param {HTMLAnchorElement} a */
function schedule(a) {
  clearTimeout(previewHideTimer);
  if (previewFor === a) return;
  hidePreview();
  if (blocked()) return;
  previewFor = a;
  const request = generation;
  previewTimer = setTimeout(() => showPreview(a).catch(() => {
    if (request === generation) hidePreview();
  }), 260);
}
addEventListener('resize', hidePreview);
document.addEventListener('pointerdown', e => {
  if (!(e.target instanceof Node && preview.contains(e.target))) hidePreview();
}, true);
document.addEventListener('dragstart', hidePreview);
// Scrolling slides links under a still mouse, which reads as hovering them. So a
// scroll closes the preview, and none opens until the mouse itself moves again.
let scrollHush = false;
let lastX = 0;
let lastY = 0;
addEventListener('scroll', (e) => {
  // A list scrolling somewhere else, like the sidebar going to this note, moves nothing under the mouse.
  const list = e.target instanceof Element && e.target !== document.scrollingElement ? e.target : null;
  if (list && !list.contains(previewFor) && !list.contains(document.elementFromPoint(lastX, lastY))) return;
  scrollHush = true;
  hidePreview();
}, { capture: true, passive: true });
document.addEventListener('pointermove', (e) => {
  // Browsers also send a "move" when a scroll ends, with the mouse in the same spot.
  const moved = e.clientX !== lastX || e.clientY !== lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (!scrollHush || !moved || e.pointerType === 'touch' || e.buttons) return;
  scrollHush = false;
  const a = linkFrom(e);
  if (a) schedule(a);
});
document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch' || e.buttons || scrollHush) return;
  if (e.target instanceof Element && e.target.closest('#preview')) {
    clearTimeout(previewHideTimer);
    return;
  }
  const a = linkFrom(e);
  if (a) schedule(a);
});
document.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch') return;
  if (!linkFrom(e) && !(e.target instanceof Element && e.target.closest('#preview'))) return;
  // Allow crossing the gap to a visible card, but retire pending reads now.
  if (preview.hidden) return hidePreview();
  clearTimeout(previewHideTimer);
  previewHideTimer = setTimeout(hidePreview, 180);
});
document.addEventListener('focusin', (e) => {
  if (e.target instanceof Node && preview.contains(e.target)) return;
  const a = linkFrom(e);
  if (a && !a.closest('.gu-app__side') && a.matches(':focus-visible')) {
    schedule(a);
  } else if (!a) hidePreview();
});
document.addEventListener('focusout', (e) => {
  if (linkFrom(e)) hidePreview();
});
