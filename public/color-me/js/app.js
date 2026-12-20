// Color Me: a tap-to-fill colouring game. Owner: COLOR-APP (see docs/CONTRACT.md, Part 2).
//
// Gallery of pages -> colouring screen. Tap a region to fill it with the selected colour or
// special fill (rainbow, glitter, stripes, polka dots). Undo, start over (2-tap), magic fill,
// mute, "all done!" celebration. Progress is saved per page in localStorage `colorme.v1.<pageId>`
// as { regionId: fill }. Pages come from ./pages.js (COLOR-ART), loaded defensively.
import { playSound, sparkleAt, setMuted, isMuted } from '../../dress-up/js/fx.js';
import * as fxAll from '../../dress-up/js/fx.js';
import { SPECIALS, SPECIAL_FILLS, SPECIAL_DEFS } from './fills.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KEY_PREFIX = 'colorme.v1.';

const FALLBACK_HOME_ICON = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M7 23 24 8l17 15" fill="none" stroke="#6b3a74" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M12 21v18a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3V21L24 10.5z" fill="#fff" stroke="#6b3a74" stroke-width="3.4" stroke-linejoin="round"/>
  <path d="M20.5 42V32.5a3.5 3.5 0 0 1 7 0V42" fill="#ff9ccf" stroke="#6b3a74" stroke-width="3.2" stroke-linejoin="round"/>
  <path d="M24 29.5s-4-2.4-4-5c0-1.3 1-2.3 2.2-2.3.8 0 1.4.4 1.8 1 .4-.6 1-1 1.8-1 1.2 0 2.2 1 2.2 2.3 0 2.6-4 5-4 5z" fill="#ff5fa2" transform="translate(0 -6)"/>
</svg>`;

// Pages (COLOR-ART) and brand (HUB) are built in parallel: never let a missing file break the game.
const load = (p) => import(p).catch((err) => { console.warn(`[color-me] ${p} not ready:`, err && err.message); return {}; });
const [pagesMod, brandMod, storiesMod] = await Promise.all([load('./pages.js'), load('../../shared/brand.js'), load('../../story/js/stories.js')]);
// pages that have a Story Time story (new pages may not have one yet): only those get the story buttons
const STORY_PAGES = new Set((Array.isArray(storiesMod.STORIES) ? storiesMod.STORIES : [])
  .map((st) => st && st.pageId).filter((id) => typeof id === 'string'));
const hasStory = (pageId) => STORY_PAGES.has(pageId);

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

export const COLORS = [
  { id: 'pink', fill: '#ff5fa2', label: 'Pink' },
  { id: 'blush', fill: '#ffb3d6', label: 'Light pink' },
  { id: 'red', fill: '#f2453d', label: 'Red' },
  { id: 'orange', fill: '#ff9838', label: 'Orange' },
  { id: 'yellow', fill: '#ffd93b', label: 'Yellow' },
  { id: 'lime', fill: '#8fdc5a', label: 'Light green' },
  { id: 'green', fill: '#2fb463', label: 'Green' },
  { id: 'teal', fill: '#1cc0b4', label: 'Teal' },
  { id: 'ice', fill: '#a6e6ff', label: 'Icy blue' },
  { id: 'blue', fill: '#3a8dff', label: 'Blue' },
  { id: 'lavender', fill: '#c9a7ff', label: 'Lavender' },
  { id: 'purple', fill: '#9a4fe0', label: 'Purple' },
  { id: 'brown', fill: '#8a5531', label: 'Brown' },
  { id: 'tan', fill: '#c98e5a', label: 'Light brown' },
  { id: 'skin-light', fill: '#fbd9c2', label: 'Peach' },
  { id: 'skin-mid', fill: '#e0a77f', label: 'Caramel' },
  { id: 'black', fill: '#2e2233', label: 'Black' },
  { id: 'white', fill: '#ffffff', label: 'White' },
];
export { SPECIALS };
const SPARKLE_FOR_SPECIAL = Object.fromEntries(SPECIALS.map((sp) => [sp.fill, sp.sparkles]));

const BLOB = 'M32 4.5c8.6 0 14.6 2.6 19.6 7.8 5 5.1 7.9 11.6 7.9 19.4 0 8.2-3 14.6-8.2 19.6-5.2 4.9-11.7 8.2-19.3 8.2-8.1 0-14.6-3-19.6-8.1C7.5 46.3 4.5 40 4.5 32.2c0-7.9 2.4-14 7.6-19.4C17.3 7.4 23.6 4.5 32 4.5z';
// the same blob at 2x, so pattern fills (rainbow, dots...) show small tiles inside the crayon
const BLOB2 = BLOB.replace(/-?\d*\.?\d+/g, (n) => String(+n * 2));

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const safe = (f, ...a) => { try { return f(...a); } catch (err) { console.warn('[color-me]', err); return undefined; } };
const sound = (name) => safe(playSound, name);
const sparkle = (x, y, opts) => safe(sparkleAt, x, y, opts);

export function isValidFill(v) {
  return typeof v === 'string' && (/^#[0-9a-f]{3}([0-9a-f]{3})?([0-9a-f]{2})?$/i.test(v) || SPECIAL_FILLS.has(v));
}
export function isWhite(v) {
  const s = String(v ?? '').toLowerCase().replace(/\s+/g, '');
  return s === '' || s === 'none' || s === '#fff' || s === '#ffffff' || s === '#ffffffff' || s === 'white';
}

/* storage: never throws; in-memory fallback when localStorage is blocked/full */
const memory = new Map();
const store = {
  get(key) {
    // memory first: it always holds this session's newest value, even when setItem threw (quota full)
    if (memory.has(key)) return memory.get(key);
    try { return localStorage.getItem(key); } catch { return null; /* blocked */ }
  },
  set(key, value) {
    memory.set(key, value);
    try { localStorage.setItem(key, value); } catch { /* full or blocked: memory keeps it */ }
  },
  remove(key) {
    memory.delete(key);
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  },
};

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

const PAGES = (Array.isArray(pagesMod.PAGES) ? pagesMod.PAGES : []).filter((p) =>
  p && typeof p.id === 'string' && typeof p.regions === 'string' && typeof p.viewBox === 'string');
const PAGE_BY_ID = new Map(PAGES.map((p) => [p.id, p]));

const regionIdCache = new Map();
/** The region ids of a page, in drawing order (parsed once). */
function regionIds(page) {
  if (!regionIdCache.has(page.id)) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.innerHTML = page.regions;
    const ids = [];
    for (const el of g.querySelectorAll('[data-region]')) if (!ids.includes(el.dataset.region)) ids.push(el.dataset.region);
    regionIdCache.set(page.id, ids);
  }
  return regionIdCache.get(page.id);
}

function loadFills(page) {
  const ids = new Set(regionIds(page));
  let raw = null;
  try { raw = JSON.parse(store.get(KEY_PREFIX + page.id) || 'null'); } catch { raw = null; }
  const out = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) if (ids.has(k) && isValidFill(v)) out[k] = v;
  }
  return out;
}
function saveFills(page, fills) {
  if (!page) return;
  if (Object.keys(fills).length === 0) { store.remove(KEY_PREFIX + page.id); setDone(page.id, false); }
  else store.set(KEY_PREFIX + page.id, JSON.stringify(fills));
}
/* "All done!" pages: { pageId: true } in colorme.v1.done (white snow/clouds can still be finished) */
const DONE_KEY = KEY_PREFIX + 'done';
function doneSet() {
  try { const o = JSON.parse(store.get(DONE_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
function setDone(pageId, on) {
  const o = doneSet();
  if (!!o[pageId] === !!on) return;
  if (on) o[pageId] = true; else delete o[pageId];
  store.set(DONE_KEY, JSON.stringify(o));
}
/** 0..1: how much of the page is coloured (non-white) */
function progress(page, fills) {
  const ids = regionIds(page);
  if (!ids.length) return 0;
  return ids.filter((id) => fills[id] && !isWhite(fills[id])).length / ids.length;
}

function viewBoxRatio(vb) {
  const n = String(vb).trim().split(/[\s,]+/).map(Number);
  return n.length === 4 && n[2] > 0 && n[3] > 0 ? n[2] / n[3] : 1;
}

/* ------------------------------------------------------------------ */
/* DOM                                                                 */
/* ------------------------------------------------------------------ */

const app = $('#app');
const gallery = $('#gallery');
const galleryGrid = $('#gallery-grid');
const galleryScroll = $('#gallery-scroll');
const colour = $('#colour');
const paper = $('#paper');
const pageSvg = $('#page');
const regionsG = $('.regions', pageSvg);
const linesG = $('.lines', pageSvg);
const inkG = $('.ink', pageSvg);
const clipDefs = $('.clips', pageSvg);
const palette = $('#palette');
const btnHome = $('#btn-home');
const btnSound = $('#btn-sound');
const btnGallery = $('#btn-gallery');
const btnUndo = $('#btn-undo');
const btnClear = $('#btn-clear');
const btnMagic = $('#btn-magic');
const btnDone = $('#btn-done');
const btnStory = $('#btn-story');
const btnZoom = $('#btn-zoom');
// the paper's frame (mat) is painted with the current crayon, special fills included
const rimSvg = document.createElementNS(SVG_NS, 'svg');
rimSvg.setAttribute('class', 'rim');
rimSvg.setAttribute('aria-hidden', 'true');
rimSvg.setAttribute('focusable', 'false');
rimSvg.innerHTML = '<rect class="rim-fill" width="100%" height="100%"/><rect class="rim-shine" width="100%" height="100%"/>';
const rimFill = rimSvg.querySelector('.rim-fill');
paper.insertBefore(rimSvg, paper.firstChild);
const btnStoryOffer = $('#btn-story-offer');

// the special fills' gradients/patterns live in fills.js (shared with Story Time): put them in the page once
{
  const tmp = document.createElementNS(SVG_NS, 'svg');
  tmp.innerHTML = SPECIAL_DEFS;
  const into = $('.fill-defs defs');
  for (const el of [...tmp.querySelectorAll('defs > *')]) into.appendChild(el);
}

/** Story Time link for a Color Me page: page-ice-castle -> ../story/#play=story-ice-castle */
export const storyUrl = (pageId) => `../story/#play=story-${String(pageId).replace(/^page-/, '')}`;

$('.home-icon', btnHome).innerHTML = typeof brandMod.HOME_ICON_SVG === 'string' && brandMod.HOME_ICON_SVG.trim()
  ? brandMod.HOME_ICON_SVG : FALLBACK_HOME_ICON;
$$('.home-icon svg', btnHome).forEach((s) => { s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); });

/* state */
let current = null;          // the open page
let fills = {};              // { regionId: fill } for the open page
let history = [];            // [{ changes: [{ id, before, after }] }]
let selected = COLORS[0].fill;
let regionEls = new Map();   // regionId -> [elements]
let magicRun = null;         // { timers: [], entry }
let clearArmTimer = 0;
let clearArmedAt = 0;
let celebrating = false;
let clipSeq = 0;
const ripples = new Map();   // element -> finish()

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

function swatchHtml(item, i, special) {
  const rot = (i * 47) % 360;
  return `<button type="button" class="swatch${special ? ' swatch-special' : ''}${isWhite(item.fill) ? ' swatch-white' : ''}"
      data-fill="${esc(item.fill)}" data-color="${esc(item.id)}" aria-label="${esc(item.label)}" title="${esc(item.label)}" aria-pressed="false"
      style="--sw:${special ? '#fff' : item.fill}">
    <svg viewBox="0 0 128 128" aria-hidden="true" focusable="false">
      <g transform="rotate(${rot} 64 64)">
        <path d="${BLOB2}" fill="${esc(item.fill)}" stroke="rgba(70,30,80,.22)" stroke-width="4"/>
      </g>
      <g transform="scale(2)">
        <ellipse cx="22" cy="20" rx="9" ry="5.5" fill="#fff" opacity=".55" transform="rotate(-35 22 20)"/>
        <circle cx="16.5" cy="29" r="2.6" fill="#fff" opacity=".5"/>
      </g>
    </svg>
  </button>`;
}

function buildPalette() {
  palette.innerHTML = COLORS.map((c, i) => swatchHtml(c, i, false)).join('')
    + '<span class="palette-sep" aria-hidden="true"></span>'
    + SPECIALS.map((c, i) => swatchHtml(c, i + 3, true)).join('');
  syncPalette();
}

function syncPalette() {
  for (const b of $$('.swatch', palette)) b.setAttribute('aria-pressed', b.dataset.fill === selected ? 'true' : 'false');
  const sp = SPECIALS.find((x) => x.fill === selected);
  colour.style.setProperty('--sel', sp ? sp.tint : selected);
  rimFill.setAttribute('fill', selected);
}

palette.addEventListener('click', (e) => {
  const b = e.target.closest('.swatch');
  if (!b || !palette.contains(b)) return;
  selected = b.dataset.fill;
  syncPalette();
  safe(() => b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
  sound(SPECIAL_FILLS.has(selected) ? 'pick' : 'click');
  if (!reduced()) safe(() => b.animate([
    { transform: 'translateY(-6px) scale(1.12) rotate(0deg)' },
    { transform: 'translateY(-12px) scale(1.2) rotate(-8deg)', offset: 0.35 },
    { transform: 'translateY(-6px) scale(1.12) rotate(4deg)', offset: 0.7 },
    { transform: 'translateY(-6px) scale(1.12) rotate(0deg)' },
  ], { duration: 360, easing: 'ease-out' }));
  if (SPECIAL_FILLS.has(selected)) {
    const r = b.getBoundingClientRect();
    sparkle(r.left + r.width / 2, r.top + r.height / 2, { count: 10, power: 0.45, colors: SPARKLE_FOR_SPECIAL[selected] });
  }
});

/* ------------------------------------------------------------------ */
/* Gallery                                                             */
/* ------------------------------------------------------------------ */

const STAR_BADGE = `<svg class="card-star" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M24 4.5l5.6 11.6 12.8 1.7-9.3 8.9 2.3 12.7L24 33.3l-11.4 6.1 2.3-12.7-9.3-8.9 12.8-1.7z" fill="#ffd93b" stroke="#e8a200" stroke-width="2.6" stroke-linejoin="round"/>
  <ellipse cx="18" cy="15" rx="3" ry="1.8" fill="#fff" opacity=".8" transform="rotate(-30 18 15)"/></svg>`;
const BRUSH_BADGE = `<svg class="card-brush" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <circle cx="24" cy="24" r="21" fill="#fff"/>
  <path d="M15 33 30 14l5 4-15 19-6 2z" fill="#9a4fe0"/><path d="M30 14l5 4 2-2.6c.7-.9.5-2.1-.4-2.8l-1.9-1.4c-.9-.7-2.1-.5-2.8.4z" fill="#ff5fa2"/>
  <path d="M15 33l-1 6 6-2z" fill="#ffd93b"/></svg>`;

function cardInner(page) {
  const saved = loadFills(page);
  const started = Object.keys(saved).length > 0;
  const shown = started ? saved : (page.sample && typeof page.sample === 'object' ? page.sample : {});
  const p = started ? (doneSet()[page.id] ? 1 : progress(page, saved)) : 0;
  return {
    started, p,
    html: `<span class="card-paper" style="--ar:${viewBoxRatio(page.viewBox)}">
        <svg class="card-svg" viewBox="${esc(page.viewBox)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
          <g class="regions"${started ? '' : ' mask="url(#cm-sample-mask)"'}>${page.regions}</g><g class="lines">${page.lines || ''}</g>
        </svg>
      </span>
      ${started ? (p >= 0.999 ? STAR_BADGE : BRUSH_BADGE) : ''}`,
    shown,
  };
}

function paintThumb(card, shown) {
  for (const el of card.querySelectorAll('.regions [data-region]')) {
    const v = shown[el.dataset.region];
    if (isValidFill(v)) el.setAttribute('fill', v);
  }
}

function renderCard(card, page) {
  const { html, shown, started, p } = cardInner(page);
  card.innerHTML = html;
  card.classList.toggle('is-sample', !started);
  card.classList.toggle('has-progress', started);
  card.classList.toggle('is-complete', started && p >= 0.999);
  paintThumb(card, shown);
}

function buildGallery() {
  galleryGrid.innerHTML = '';
  galleryGrid.classList.remove('is-settled');
  // after the first fly-in, cards stay put (re-showing the gallery would otherwise replay cardIn)
  setTimeout(() => galleryGrid.classList.add('is-settled'), reduced() ? 0 : Math.min(PAGES.length, 15) * 45 + 700);
  if (!PAGES.length) {
    galleryGrid.innerHTML = `<div class="empty" role="listitem">
      <svg viewBox="0 0 200 160" aria-hidden="true" focusable="false">
        <rect x="30" y="22" width="140" height="116" rx="18" fill="#fff" stroke="#e5c9ec" stroke-width="5"/>
        <circle cx="78" cy="70" r="18" fill="#ffd2e6"/><circle cx="118" cy="84" r="22" fill="#cdeeff"/><circle cx="92" cy="106" r="12" fill="#fff0b8"/>
        <g transform="rotate(35 150 40)"><rect x="140" y="6" width="20" height="56" rx="5" fill="#9a4fe0"/><path d="M140 62h20l-10 16z" fill="#ffd9a8"/></g>
      </svg>
      <span class="visually-hidden">Pictures are coming soon</span>
    </div>`;
    return;
  }
  PAGES.forEach((page, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'page-card';
    card.dataset.page = page.id;
    card.setAttribute('role', 'listitem');
    card.setAttribute('aria-label', page.name || page.id);
    card.style.setProperty('--i', Math.min(i, 14)); // 25+ pages: the fly-in never drags on
    renderCard(card, page);
    galleryGrid.appendChild(card);
  });
}

galleryGrid.addEventListener('click', (e) => {
  const card = e.target.closest('.page-card');
  if (!card) return;
  sound('pick');
  const r = card.getBoundingClientRect();
  sparkle(r.left + r.width / 2, r.top + r.height / 2, { count: 10, power: 0.6 });
  openPage(card.dataset.page);
});

/* ------------------------------------------------------------------ */
/* Screens                                                             */
/* ------------------------------------------------------------------ */

function placeShared(screen) {
  $('.slot-home', screen).appendChild(btnHome);
  $('.slot-sound', screen).appendChild(btnSound);
}

function showGallery({ highlight } = {}) {
  cancelMagic();
  disarmClear();
  finishAllRipples();
  celebrating = false;
  document.body.classList.remove('is-celebrating');
  if (current) {
    const card = galleryGrid.querySelector(`.page-card[data-page="${CSS.escape(current.id)}"]`);
    if (card) renderCard(card, current);
  }
  current = null;
  colour.hidden = true;
  gallery.hidden = false;
  document.body.dataset.screen = 'gallery';
  placeShared(gallery);
  if (highlight) {
    const card = galleryGrid.querySelector(`.page-card[data-page="${CSS.escape(highlight)}"]`);
    if (card) {
      safe(() => card.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
      card.classList.remove('just-done');
      void card.offsetWidth;
      card.classList.add('just-done');
      setTimeout(() => {
        const r = card.getBoundingClientRect();
        sparkle(r.left + r.width / 2, r.top + r.height / 2, { count: 14, power: 0.8 });
      }, 250);
      setTimeout(() => card.classList.remove('just-done'), 1400);
      safe(() => card.focus({ preventScroll: true }));
    }
    offerStory(highlight);
  } else {
    hideStoryOffer();
  }
}

/** After "all done!": a big glowing "watch my story" button with the finished picture on it. */
function offerStory(pageId) {
  const page = PAGE_BY_ID.get(pageId);
  if (!page || !hasStory(pageId)) { hideStoryOffer(); return; }
  const thumb = $('.story-offer-thumb', btnStoryOffer);
  const card = galleryGrid.querySelector(`.page-card[data-page="${CSS.escape(pageId)}"] .card-svg`);
  thumb.innerHTML = '';
  if (card) {
    const svg = card.cloneNode(true);
    $$('[mask]', svg).forEach((g) => g.removeAttribute('mask'));
    thumb.appendChild(svg);
  }
  btnStoryOffer.dataset.page = pageId;
  btnStoryOffer.setAttribute('aria-label', `Story: ${page.name || pageId}`);
  btnStoryOffer.hidden = false;
  gallery.classList.add('has-offer');
}
function hideStoryOffer() {
  btnStoryOffer.hidden = true;
  gallery.classList.remove('has-offer');
}
function goStory(pageId) {
  if (!pageId) return;
  sound('pick');
  location.href = storyUrl(pageId);
}

function openPage(id) {
  const page = PAGE_BY_ID.get(id);
  if (!page) return;
  cancelMagic();
  disarmClear();
  finishAllRipples();
  hideStoryOffer();
  btnStory.hidden = !hasStory(page.id);
  current = page;
  fills = loadFills(page);
  history = [];
  resetZoom(page);
  pageSvg.setAttribute('aria-label', page.name || 'Picture to colour');
  paper.style.setProperty('--ar', viewBoxRatio(page.viewBox));
  clipDefs.innerHTML = '';
  inkG.innerHTML = '';
  regionsG.innerHTML = page.regions;
  linesG.innerHTML = page.lines || '';
  kbdRegion = null;
  kbdG.innerHTML = '';
  regionEls = new Map();
  for (const el of regionsG.querySelectorAll('[data-region]')) {
    el.dataset.orig = el.getAttribute('fill') || '#fff';
    const id = el.dataset.region;
    if (!regionEls.has(id)) regionEls.set(id, []);
    regionEls.get(id).push(el);
  }
  for (const [rid, v] of Object.entries(fills)) setDomFill(rid, v);
  gallery.hidden = true;
  colour.hidden = false;
  document.body.dataset.screen = 'colour';
  placeShared(colour);
  syncButtons();
  if (!reduced()) safe(() => paper.animate([
    { transform: 'scale(.86) rotate(-2deg)', opacity: 0 },
    { transform: 'scale(1.02) rotate(.6deg)', opacity: 1, offset: 0.6 },
    { transform: 'scale(1) rotate(0)', opacity: 1 },
  ], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.2)' }));
}

/* ------------------------------------------------------------------ */
/* Filling                                                             */
/* ------------------------------------------------------------------ */

function effectiveFill(id) {
  const els = regionEls.get(id);
  return fills[id] ?? (els && els[0] ? els[0].dataset.orig : '#fff');
}

function setDomFill(id, fill) {
  for (const el of regionEls.get(id) || []) el.setAttribute('fill', fill ?? el.dataset.orig ?? '#fff');
}

function syncButtons() {
  btnUndo.classList.toggle('is-empty', history.length === 0);
}

function finishAllRipples() {
  for (const finish of [...ripples.values()]) finish();
  ripples.clear();
}

/** Ink spreading out from (clientX, clientY) inside `el`, plus a white flash ring. */
function ripple(el, newFill, oldFill, clientX, clientY) {
  if (ripples.has(el)) ripples.get(el)();
  if (reduced()) return;
  // The ink is drawn right after the tapped shape (in the same group), so every part painted on top of
  // it still covers the ink. Drawn above all regions, tapping the background flooded the whole picture.
  const parent = el.parentNode;
  const ctm = parent && parent.getScreenCTM ? parent.getScreenCTM() : pageSvg.getScreenCTM();
  const elCtm = el.getScreenCTM && el.getScreenCTM();
  if (!ctm || !elCtm) return;
  const inv = ctm.inverse();
  const toUser = (x, y) => new DOMPoint(x, y).matrixTransform(inv);
  const p = toUser(clientX, clientY);
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const corners = [toUser(r.left, r.top), toUser(r.right, r.top), toUser(r.left, r.bottom), toUser(r.right, r.bottom)];
  const R = Math.max(...corners.map((c) => Math.hypot(c.x - p.x, c.y - p.y))) + 6;

  const id = `cm-clip-${++clipSeq}`;
  const clip = document.createElementNS(SVG_NS, 'clipPath');
  clip.id = id;
  const shape = el.cloneNode(true);
  for (const a of ['class', 'data-region', 'data-orig', 'style', 'id', 'fill']) shape.removeAttribute(a);
  const m = inv.multiply(elCtm);
  shape.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
  clip.appendChild(shape);
  clipDefs.appendChild(clip);

  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('clip-path', `url(#${id})`);
  const ink = document.createElementNS(SVG_NS, 'circle');
  ink.setAttribute('cx', p.x); ink.setAttribute('cy', p.y); ink.setAttribute('r', 0);
  ink.setAttribute('fill', newFill);
  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', p.x); ring.setAttribute('cy', p.y); ring.setAttribute('r', 0);
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', '#fff');
  g.append(ink, ring);
  g.setAttribute('pointer-events', 'none');
  g.setAttribute('class', 'ink-ripple');
  el.after(g);
  el.style.fill = oldFill;       // keep showing the old colour underneath until the ink covers it

  const dur = Math.min(520, 240 + R * 0.35);
  const t0 = performance.now();
  let raf = 0;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    el.style.fill = '';
    g.remove();
    clip.remove();
    ripples.delete(el);
  };
  const step = (now) => {
    const t = Math.max(0, Math.min(1, (now - t0) / dur));
    const e = 1 - Math.pow(1 - t, 3);
    ink.setAttribute('r', (R * e).toFixed(1));
    const rr = R * Math.min(1, e * 1.08);
    ring.setAttribute('r', rr.toFixed(1));
    ring.setAttribute('stroke-width', (14 * (1 - t) + 1).toFixed(1));
    ring.setAttribute('stroke-opacity', (0.85 * (1 - t)).toFixed(2));
    if (t < 1) raf = requestAnimationFrame(step);
    else finish();
  };
  raf = requestAnimationFrame(step);
  ripples.set(el, finish);
  setTimeout(finish, dur + 400); // safety net (background tab)
}

/** Little squash-and-stretch on a region (skipped for big ones like the background). */
function pop(el) {
  if (reduced()) return;
  safe(() => {
    const vb = pageSvg.viewBox.baseVal;
    const b = el.getBBox();
    if (!vb || b.width * b.height > vb.width * vb.height * 0.3) return;
    // Brightness only. A CSS transform here would replace the shape's own `transform` attribute
    // (many regions are positioned with one), making it jump to another spot while it pops.
    el.animate([
      { filter: 'brightness(1.3)' },
      { filter: 'brightness(1.15)', offset: 0.4 },
      { filter: 'brightness(1)' },
    ], { duration: 320, easing: 'ease-out' });
  });
}

function sparkleColors(fill) {
  return SPARKLE_FOR_SPECIAL[fill] || (isWhite(fill) ? ['#ffffff', '#ffd6ea', '#d9c6ff'] : [fill, fill, '#ffffff', '#ffe36e']);
}

function regionCenter(id) {
  const el = (regionEls.get(id) || [])[0];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // a point that is really inside the shape (bbox centre may fall in a hole)
  const pts = [[0.5, 0.5], [0.5, 0.35], [0.5, 0.65], [0.35, 0.5], [0.65, 0.5], [0.3, 0.3], [0.7, 0.7], [0.3, 0.7], [0.7, 0.3]];
  for (const [fx, fy] of pts) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    const hit = document.elementFromPoint(x, y);
    if (hit && hit.closest && hit.closest('[data-region]') === el) return { x, y };
  }
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Fill one region (no history bookkeeping). */
function fillRegion(id, fill, at) {
  const before = fills[id] ?? null;
  const oldShown = effectiveFill(id);
  if (fill === null) delete fills[id];
  else fills[id] = fill;
  setDomFill(id, fill);
  const els = regionEls.get(id) || [];
  if (at) for (const el of els) { ripple(el, fill ?? el.dataset.orig, oldShown, at.x, at.y); pop(el); }
  return before;
}

function paintAt(el, x, y) {
  if (!current || celebrating) return;
  const id = el.dataset.region;
  const fill = selected;
  const was = fills[id] ?? null;
  if (was === fill || (was === null && isWhite(fill) && isWhite(effectiveFill(id)))) {
    pop(el); // same colour: just a happy wobble
    sparkle(x, y, { count: 10, power: 0.4, colors: sparkleColors(fill) });
    sound('click');
    return;
  }
  fillRegion(id, fill, { x, y });
  history.push({ changes: [{ id, before: was, after: fill }] });
  if (history.length > 200) history.shift();
  saveFills(current, fills);
  syncButtons();
  sparkle(x, y, { count: 11, power: 0.55, colors: sparkleColors(fill) });
  sound(SPECIAL_FILLS.has(fill) ? 'drop' : 'pop');
}

/** For a tap that missed the drawing (the paper's frame, the clipped corners, a gap): the visible part
 *  nearest to the finger. Searches rings around the tap inside the picture; points hidden under an
 *  outline don't count (the outlines are made hit-testable for the search only). */
function regionNear(x, y) {
  const r = pageSvg.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const inR = (px, py) => px >= r.left + 1 && px <= r.right - 1 && py >= r.top + 1 && py <= r.bottom - 1;
  const look = (px, py) => {
    if (!inR(px, py)) return null;
    const hit = document.elementFromPoint(px, py);
    if (!hit || linesG.contains(hit)) return null;          // under ink: not a visible part
    const el = hit.closest ? hit.closest('[data-region]') : null;
    return el && regionsG.contains(el) ? el : null;
  };
  const prev = linesG.style.pointerEvents;
  linesG.style.pointerEvents = 'visiblePainted';
  try {
    const dx = Math.max(r.left + 1 - x, 0, x - (r.right - 1)), dy = Math.max(r.top + 1 - y, 0, y - (r.bottom - 1));
    const start = Math.max(0, Math.floor(Math.hypot(dx, dy)) - 1);
    for (let d = start; d <= start + 40; d += 1.5) {
      let best = null;
      const n = d < 1 ? 1 : Math.min(48, Math.max(12, Math.round(d * 1.5)));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        const el = look(px, py);
        if (el) { best = { el, x: px, y: py }; break; }
      }
      if (best) return best;
    }
    // last resort: straight into the picture
    const cx = Math.min(r.right - 3, Math.max(r.left + 3, x)), cy = Math.min(r.bottom - 3, Math.max(r.top + 3, y));
    const el = look(cx, cy);
    return el ? { el, x: cx, y: cy } : null;
  } finally {
    linesG.style.pointerEvents = prev;
  }
}

/** Colour the part exactly under (x, y) (frame/edge taps go to the nearest part). */
function tapAt(x, y) {
  // Use the shape exactly under the finger. On touch screens the browser may "snap" e.target to a
  // nearby shape (touch adjustment), which coloured a neighbouring part instead of a small one.
  const under = document.elementFromPoint(x, y);
  let el = under && under.closest ? under.closest('[data-region]') : null;
  if (!el || !regionsG.contains(el)) {
    const near = regionNear(x, y);
    if (!near) return;
    ({ el, x, y } = near);
  }
  paintAt(el, x, y);
}

/* ------------------------------------------------------------------ */
/* Zoom: 2x by narrowing the svg's viewBox, so hit testing stays exact. */
/* Zoomed: a one-finger drag pans (never colours); a tap colours.       */
/* ------------------------------------------------------------------ */

const ZOOM = 2;
const PAN_SLOP = 10;           // px a finger may wobble and still count as a tap
const view = { x: 0, y: 0, w: 600, h: 600, base: { x: 0, y: 0, w: 600, h: 600 }, z: 1, anim: 0 };
let gesture = null;            // { id, x0, y0, panning, vx, vy }

function parseViewBox(vb) {
  const n = String(vb).trim().split(/[\s,]+/).map(Number);
  return n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : { x: 0, y: 0, w: 600, h: 600 };
}
function clampView(v) {
  const b = view.base;
  return { ...v, x: Math.min(b.x + b.w - v.w, Math.max(b.x, v.x)), y: Math.min(b.y + b.h - v.h, Math.max(b.y, v.y)) };
}
function applyView(v) {
  view.x = v.x; view.y = v.y; view.w = v.w; view.h = v.h;
  pageSvg.setAttribute('viewBox', `${+v.x.toFixed(2)} ${+v.y.toFixed(2)} ${+v.w.toFixed(2)} ${+v.h.toFixed(2)}`);
  if (kbdRegion) drawKbdRing();
}
function animateView(to, dur = 380) {
  cancelAnimationFrame(view.anim);
  to = clampView(to);
  if (reduced() || dur <= 0) { applyView(to); return; }
  const from = { x: view.x, y: view.y, w: view.w, h: view.h };
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.max(0, Math.min(1, (now - t0) / dur));
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    applyView({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
    if (t < 1) view.anim = requestAnimationFrame(step);
  };
  view.anim = requestAnimationFrame(step);
}
function syncZoomButton() {
  btnZoom.setAttribute('aria-pressed', view.z > 1 ? 'true' : 'false');
  btnZoom.setAttribute('aria-label', view.z > 1 ? 'Zoom out' : 'Zoom in');
  paper.classList.toggle('is-zoomed', view.z > 1);
}
/** Zoom to `z` around a point in picture units (default: the middle of what is on screen). */
function setZoom(z, at, dur) {
  const b = view.base;
  const cx = at ? at.x : view.x + view.w / 2, cy = at ? at.y : view.y + view.h / 2;
  const w = b.w / z, h = b.h / z;
  view.z = z;
  syncZoomButton();
  animateView({ x: cx - w / 2, y: cy - h / 2, w, h }, dur);
}
function resetZoom(page) {
  cancelAnimationFrame(view.anim);
  gesture = null;
  view.base = parseViewBox(page ? page.viewBox : pageSvg.getAttribute('viewBox'));
  view.z = 1;
  applyView({ ...view.base });
  syncZoomButton();
}
function toUser(x, y) {
  const ctm = pageSvg.getScreenCTM();
  return ctm ? new DOMPoint(x, y).matrixTransform(ctm.inverse()) : { x: view.x + view.w / 2, y: view.y + view.h / 2 };
}

paper.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  e.preventDefault();
  if (view.z <= 1) { tapAt(e.clientX, e.clientY); return; }   // not zoomed: colour at once
  if (gesture) return;                                           // one finger at a time, no pinch
  cancelAnimationFrame(view.anim);
  gesture = { id: e.pointerId, x0: e.clientX, y0: e.clientY, panning: false, vx: view.x, vy: view.y };
  try { paper.setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
paper.addEventListener('pointermove', (e) => {
  if (!gesture || e.pointerId !== gesture.id) return;
  const dx = e.clientX - gesture.x0, dy = e.clientY - gesture.y0;
  if (!gesture.panning && Math.hypot(dx, dy) < PAN_SLOP) return;
  gesture.panning = true;
  paper.classList.add('is-panning');
  const r = pageSvg.getBoundingClientRect();
  const k = Math.max(view.w / r.width, view.h / r.height);   // picture units per screen px (meet)
  applyView(clampView({ x: gesture.vx - dx * k, y: gesture.vy - dy * k, w: view.w, h: view.h }));
});
function endGesture(e, cancelled) {
  if (!gesture || e.pointerId !== gesture.id) return;
  const g = gesture;
  gesture = null;
  paper.classList.remove('is-panning');
  try { paper.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  if (!cancelled && !g.panning) tapAt(g.x0, g.y0);              // a tap: colour exactly where it went down
}
paper.addEventListener('pointerup', (e) => endGesture(e, false));
paper.addEventListener('pointercancel', (e) => endGesture(e, true));

function toggleZoom() {
  if (!current) return;
  bump(btnZoom);
  sound(view.z > 1 ? 'remove' : 'pick');
  if (view.z > 1) setZoom(1);
  else {
    // zoom towards the part the keyboard ring is on, else the middle
    let at = null;
    if (kbdRegion) { const c = screenCentre(kbdRegion); if (c) at = toUser(c.x, c.y); }
    setZoom(ZOOM, at);
  }
}

/* ------------------------------------------------------------------ */
/* Keyboard colouring: the drawing is one tab stop; arrows move a ring  */
/* between regions, Enter/Space colours the ringed one.                 */
/* ------------------------------------------------------------------ */

let kbdRegion = null;   // region id with the keyboard ring
const kbdG = document.createElementNS(SVG_NS, 'g');
kbdG.setAttribute('class', 'kbd-ring');
kbdG.setAttribute('pointer-events', 'none');
pageSvg.appendChild(kbdG);
pageSvg.setAttribute('tabindex', '0');
pageSvg.setAttribute('role', 'application');
pageSvg.setAttribute('aria-roledescription', 'colouring picture');

function screenCentre(id) {
  const el = (regionEls.get(id) || [])[0];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, area: r.width * r.height };
}

function drawKbdRing() {
  kbdG.innerHTML = '';
  const el = kbdRegion && (regionEls.get(kbdRegion) || [])[0];
  if (!el) return;
  const ctm = pageSvg.getScreenCTM(), elCtm = el.getScreenCTM();
  if (!ctm || !elCtm) return;
  const m = ctm.inverse().multiply(elCtm);
  for (const [stroke, width, dash] of [['#fff', 12, ''], ['#ff2f8f', 6, '14 10']]) {
    const c = el.cloneNode(true);
    for (const a of ['class', 'data-region', 'data-orig', 'style', 'id']) c.removeAttribute(a);
    c.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke', stroke);
    c.setAttribute('stroke-width', width);
    c.setAttribute('stroke-linejoin', 'round');
    if (dash) c.setAttribute('stroke-dasharray', dash);
    kbdG.appendChild(c);
  }
}

function setKbdRegion(id) {
  if (view.z > 1 && id) {          // zoomed: glide so the ringed part is in view
    const c = screenCentre(id), r = pageSvg.getBoundingClientRect();
    if (c && (c.x < r.left || c.x > r.right || c.y < r.top || c.y > r.bottom)) {
      const u = toUser(c.x, c.y);
      animateView({ x: u.x - view.w / 2, y: u.y - view.h / 2, w: view.w, h: view.h }, 300);
    }
  }
  kbdRegion = id;
  drawKbdRing();
  const el = (regionEls.get(id) || [])[0];
  if (el) sound('click');
}

/** The nearest region in an arrow direction (by centre), else stay. */
function regionInDirection(from, dx, dy) {
  const a = screenCentre(from);
  if (!a) return from;
  let best = null, bestScore = Infinity;
  for (const id of regionEls.keys()) {
    if (id === from) continue;
    const b = screenCentre(id);
    if (!b) continue;
    const vx = b.x - a.x, vy = b.y - a.y;
    const along = vx * dx + vy * dy;
    if (along <= 2) continue;
    const across = Math.abs(vx * dy - vy * dx);
    const score = along + across * 2;
    if (score < bestScore) { bestScore = score; best = id; }
  }
  return best || from;
}

function firstKbdRegion() {
  const r = pageSvg.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestD = Infinity;
  for (const id of regionEls.keys()) {
    const c = screenCentre(id);
    if (!c) continue;
    const d = Math.hypot(c.x - cx, c.y - cy) + (c.area > r.width * r.height * 0.5 ? 1e6 : 0); // not the background
    if (d < bestD) { bestD = d; best = id; }
  }
  return best;
}

pageSvg.addEventListener('focus', () => {
  if (!current) return;
  let kb = true;
  try { kb = pageSvg.matches(':focus-visible'); } catch { /* old browser */ }
  if (!kb) return; // a finger or mouse tap: no ring
  if (!kbdRegion || !regionEls.has(kbdRegion)) kbdRegion = firstKbdRegion();
  drawKbdRing();
});
pageSvg.addEventListener('blur', () => { kbdG.innerHTML = ''; });
pageSvg.addEventListener('keydown', (e) => {
  if (!current || e.ctrlKey || e.metaKey || e.altKey) return;
  const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (dirs[e.key]) {
    e.preventDefault();
    if (!kbdRegion || !regionEls.has(kbdRegion)) setKbdRegion(firstKbdRegion());
    else setKbdRegion(regionInDirection(kbdRegion, ...dirs[e.key]));
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!kbdRegion || !regionEls.has(kbdRegion)) { setKbdRegion(firstKbdRegion()); return; }
    const el = regionEls.get(kbdRegion)[0];
    const c = regionCenter(kbdRegion) || screenCentre(kbdRegion);
    paintAt(el, c.x, c.y);
  }
});

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

function bump(btn, cls = 'pressed') {
  btn.classList.remove(cls);
  void btn.offsetWidth;
  btn.classList.add(cls);
  setTimeout(() => btn.classList.remove(cls), 600);
}
function sparkleFrom(btn, opts) {
  const r = btn.getBoundingClientRect();
  sparkle(r.left + r.width / 2, r.top + r.height / 2, { count: 10, power: 0.5, ...opts });
}

function undo() {
  if (!current) return;
  cancelMagic();
  disarmClear();
  finishAllRipples();
  const entry = history.pop();
  if (!entry) { bump(btnUndo, 'nope'); return; }
  bump(btnUndo);
  let last = null;
  for (const ch of [...entry.changes].reverse()) {
    const c = regionCenter(ch.id);
    fillRegion(ch.id, ch.before, entry.changes.length <= 3 ? c : null);
    last = c || last;
  }
  if (entry.changes.length > 3 && !reduced()) {
    safe(() => paper.animate([{ transform: 'scale(1)' }, { transform: 'scale(.98)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260 }));
  }
  saveFills(current, fills);
  syncButtons();
  sound('remove');
  if (last) sparkle(last.x, last.y, { count: 10, power: 0.35, colors: ['#ffffff', '#d9c6ff', '#ffd6ea'] });
}

function disarmClear() {
  clearTimeout(clearArmTimer);
  btnClear.classList.remove('is-armed');
  btnClear.setAttribute('aria-label', 'Start over');
}

function clearPage() {
  if (!current) return;
  if (!btnClear.classList.contains('is-armed')) {
    if (Object.keys(fills).length === 0 && !magicRun) { bump(btnClear, 'nope'); return; }
    btnClear.classList.add('is-armed');
    clearArmedAt = performance.now();
    btnClear.setAttribute('aria-label', 'Yes, start over');
    sound('click');
    clearTimeout(clearArmTimer);
    clearArmTimer = setTimeout(disarmClear, 3500);
    return;
  }
  if (performance.now() - clearArmedAt < 500) return; // a toddler's double-tap: wait for a real second tap
  disarmClear();
  cancelMagic();
  finishAllRipples();
  const changes = Object.entries(fills).map(([id, before]) => ({ id, before, after: null }));
  if (!changes.length) return;
  for (const ch of changes) fillRegion(ch.id, null);
  history.push({ changes });
  saveFills(current, fills);
  syncButtons();
  sound('remove');
  if (!reduced()) {
    safe(() => paper.animate([
      { transform: 'rotate(0) scale(1)' },
      { transform: 'rotate(-2deg) scale(.97)', offset: 0.25 },
      { transform: 'rotate(2deg) scale(1.01)', offset: 0.55 },
      { transform: 'rotate(0) scale(1)' },
    ], { duration: 460, easing: 'ease-out' }));
  }
  const r = paper.getBoundingClientRect();
  sparkle(r.left + r.width / 2, r.top + r.height / 2, { count: 14, power: 0.9, colors: ['#ffffff', '#ffd6ea', '#d9c6ff', '#cdeeff'] });
}

function cancelMagic() {
  if (!magicRun) return;
  magicRun.timers.forEach(clearTimeout);
  if (!magicRun.entry.changes.length) {
    const i = history.indexOf(magicRun.entry);
    if (i >= 0) history.splice(i, 1);
  }
  magicRun = null;
  btnMagic.classList.remove('is-working');
  syncButtons();
}

function magicFill() {
  if (!current || magicRun) return;
  disarmClear();
  const sample = current.sample && typeof current.sample === 'object' ? current.sample : {};
  const targets = [...regionEls.keys()].filter((id) => isWhite(effectiveFill(id)) && isValidFill(sample[id]) && !isWhite(sample[id]));
  if (!targets.length) { bump(btnMagic, 'nope'); sparkleFrom(btnMagic); return; }
  bump(btnMagic);
  sound('pick');
  // paint top to bottom, like a magic wand sweeping down the page
  const pos = new Map(targets.map((id) => {
    const r = regionEls.get(id)[0].getBoundingClientRect();
    return [id, { y: r.top + r.height / 2, x: r.left + r.width / 2, area: r.width * r.height }];
  }));
  const maxArea = Math.max(...[...pos.values()].map((p) => p.area));
  const big = (id) => (targets.length > 2 && pos.get(id).area > 0.6 * maxArea ? 1 : 0); // backdrop goes last
  targets.sort((a, b) => big(a) - big(b) || pos.get(a).y - pos.get(b).y || pos.get(a).x - pos.get(b).x);
  const entry = { changes: [] };
  history.push(entry);
  const run = { timers: [], entry };
  magicRun = run;
  btnMagic.classList.add('is-working');
  const gap = reduced() ? 0 : Math.max(70, Math.min(160, 2600 / targets.length));
  const page = current;
  targets.forEach((id, i) => {
    run.timers.push(setTimeout(() => {
      if (magicRun !== run || current !== page) return;
      if (!isWhite(effectiveFill(id))) return; // the child coloured it meanwhile
      const c = reduced() ? null : regionCenter(id);
      const before = fillRegion(id, sample[id], c);
      entry.changes.push({ id, before, after: sample[id] });
      saveFills(current, fills);
      syncButtons();
      if (c) sparkle(c.x, c.y, { count: 10, power: 0.45, colors: sparkleColors(sample[id]) });
      if (i % 2 === 0 || targets.length < 12) sound(i % 3 === 0 ? 'pop' : 'click');
    }, i * gap));
  });
  run.timers.push(setTimeout(() => {
    if (magicRun !== run) return;
    magicRun = null;
    btnMagic.classList.remove('is-working');
    sound('drop');
  }, targets.length * gap + 120));
}

function done() {
  if (!current || celebrating) return;
  cancelMagic();
  disarmClear();
  finishAllRipples();
  celebrating = true;
  document.body.classList.add('is-celebrating');
  if (view.z > 1) setZoom(1);
  bump(btnDone);
  sound('tada');
  if (typeof fxAll.confetti === 'function') safe(fxAll.confetti);
  const r = paper.getBoundingClientRect();
  sparkle(r.left + r.width / 2, r.top + r.height * 0.4, { count: 16, power: 1.1 });
  if (!reduced()) {
    safe(() => paper.animate([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(-14px) scale(1.03)', offset: 0.3 },
      { transform: 'translateY(0) scale(.99)', offset: 0.6 },
      { transform: 'translateY(-6px) scale(1.01)', offset: 0.8 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 900, easing: 'ease-in-out' }));
  }
  const id = current.id;
  saveFills(current, fills);
  if (Object.keys(fills).length) setDone(id, true);
  setTimeout(() => {
    if (!celebrating) return;
    showGallery({ highlight: id });
  }, reduced() ? 1100 : 1900);
}

function syncSound() {
  const m = !!safe(isMuted);
  btnSound.setAttribute('aria-pressed', m ? 'true' : 'false');
  btnSound.classList.toggle('is-muted', m);
}

/** Mute is shared with Dress-Up: pick up a change made in another tab or before a back/forward. */
function resyncMute() {
  let stored = null;
  try { stored = localStorage.getItem('dressup.v1.muted'); } catch { /* blocked */ }
  if (stored !== null && (stored === '1') !== !!safe(isMuted)) safe(setMuted, stored === '1');
  syncSound();
}
window.addEventListener('storage', (e) => { if (e.key === null || e.key === 'dressup.v1.muted') resyncMute(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) resyncMute(); });

btnHome.addEventListener('click', () => { sound('click'); location.href = '../'; });
btnSound.addEventListener('click', () => {
  safe(setMuted, !safe(isMuted));
  syncSound();
  bump(btnSound);
  sound('click');
});
btnGallery.addEventListener('click', () => { sound('click'); showGallery(); });
btnUndo.addEventListener('click', undo);
btnClear.addEventListener('click', clearPage);
btnMagic.addEventListener('click', magicFill);
btnDone.addEventListener('click', done);
btnZoom.addEventListener('click', toggleZoom);
btnStory.addEventListener('click', () => { if (current && hasStory(current.id)) { saveFills(current, fills); goStory(current.id); } });
btnStoryOffer.addEventListener('click', () => goStory(btnStoryOffer.dataset.page));

/* ------------------------------------------------------------------ */
/* Toddler-proofing                                                    */
/* ------------------------------------------------------------------ */

document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => {
  if (e.touches && e.touches.length > 1) e.preventDefault(); // no pinch zoom
  else if (!e.target.closest || !e.target.closest('.gallery-scroll, .palette-wrap')) e.preventDefault();
}, { passive: false });
document.addEventListener('keydown', (e) => {
  if (document.body.dataset.screen !== 'colour') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Escape') showGallery();
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

buildPalette();
buildGallery();
syncSound();
showGallery();
app.classList.add('is-ready');
document.documentElement.classList.add('is-ready');
