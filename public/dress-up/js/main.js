// Boot code: builds the doll, category bar and tray, and wires the modules together.
// Owner: DRESS-UI (was FE-1). See docs/CONTRACT.md (Parts 1 and 2).
import { DOLL, CATEGORIES, ITEMS, LAYER_ORDER } from './catalog.js';

// The other modules are loaded defensively: while teammates are still building them they may be
// empty placeholders (or briefly broken). The page must still work, so every call is guarded.
const load = (path) => import(path).catch((err) => { console.warn(`[dress-up] ${path} not ready:`, err); return {}; });
// characters.js (the friends) is optional: without it there is just one friend, the catalog's DOLL.
const [outfitMod, storageMod, dragMod, fxMod, charMod] = await Promise.all([
  load('./outfit.js'), load('./storage.js'), load('./drag.js'), load('./fx.js'),
  import('./characters.js').catch(() => ({})),
]);

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const fn = (mod, name) => (typeof mod[name] === 'function' ? mod[name] : null);
const safe = (f, ...args) => { try { return f ? f(...args) : undefined; } catch (err) { console.warn('[dress-up]', err); return undefined; } };

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ITEM_BY_ID = new Map(ITEMS.map((it) => [it.id, it]));
const CAT_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/* ---------- friends (characters) ---------- */

const FALLBACK_CHARACTERS = [{ id: 'rosie', name: 'Rosie', back: DOLL.back, body: DOLL.body }];
const CHARACTERS = (() => {
  const list = Array.isArray(charMod.CHARACTERS) ? charMod.CHARACTERS : [];
  const seen = new Set();
  const ok = list.filter((c) => c && typeof c.id === 'string' && /^[a-z0-9][a-z0-9-]*$/i.test(c.id) && !seen.has(c.id)
    && typeof c.body === 'string' && c.body && seen.add(c.id))
    .map((c) => ({ ...c, name: typeof c.name === 'string' && c.name ? c.name : c.id, back: typeof c.back === 'string' ? c.back : '' }));
  return ok.length ? ok : FALLBACK_CHARACTERS;
})();
const CHAR_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

// The same art can be on screen several times (doll, face buttons, saved looks). Give every copy except
// the doll its own ids so gradients and clips always point at the right friend's definitions.
let scopeSeq = 0;
function scopeIds(svg, prefix = `s${++scopeSeq}-`) {
  const ids = new Set([...String(svg).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  if (!ids.size) return svg;
  return String(svg)
    .replace(/(\s)id="([^"]+)"/g, (m, sp, id) => `${sp}id="${prefix}${id}"`)
    .replace(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g, (m, id) => (ids.has(id) ? `url(#${prefix}${id})` : m))
    .replace(/((?:xlink:)?href)="#([^"]+)"/g, (m, attr, id) => (ids.has(id) ? `${attr}="#${prefix}${id}"` : m));
}

/* ---------- tiny fallbacks (used only while the real modules are missing) ---------- */

function fallbackOutfit(items) {
  const byId = new Map(items.map((it) => [it.id, it]));
  let state = {};
  const subs = new Set();
  const emit = (change) => subs.forEach((f) => f({ ...state }, change));
  const api = {
    wear(id) {
      const it = byId.get(id);
      if (!it || state[it.category] === id) return false;
      state[it.category] = id; emit({ type: 'wear', category: it.category, itemId: id }); return true;
    },
    remove(cat) {
      if (!state[cat]) return false;
      const itemId = state[cat]; delete state[cat]; emit({ type: 'remove', category: cat, itemId }); return true;
    },
    toggle(id) { const it = byId.get(id); if (!it) return false; return state[it.category] === id ? api.remove(it.category) : api.wear(id); },
    clear() { state = {}; emit({ type: 'clear' }); },
    worn: () => ({ ...state }),
    isWorn: (id) => { const it = byId.get(id); return !!it && state[it.category] === id; },
    load(w) {
      state = {};
      for (const [cat, id] of Object.entries(w || {})) { const it = byId.get(id); if (it && it.category === cat) state[cat] = id; }
      emit({ type: 'load' });
    },
    onChange(f) { subs.add(f); return () => subs.delete(f); },
  };
  return api;
}

function fallbackStorage() {
  let current = null; let looks = []; let character = null;
  return {
    saveCurrent(w) { current = { ...w }; },
    loadCurrent: () => current,
    listLooks: () => looks.slice(),
    saveLook(w, who) { const look = { id: `look-${Date.now()}`, worn: { ...w }, savedAt: Date.now(), character: who }; looks = [look, ...looks].slice(0, 8); return look; },
    deleteLook(id) { looks = looks.filter((l) => l.id !== id); },
    saveCharacter(id) { character = id; return true; },
    loadCharacter: () => character,
  };
}

/* ---------- module instances ---------- */

const outfit = safe(fn(outfitMod, 'createOutfit'), ITEMS) || fallbackOutfit(ITEMS);
const storage = safe(fn(storageMod, 'createStorage')) || fallbackStorage();
const playSound = (name) => safe(fn(fxMod, 'playSound'), name);
const sparkleAt = (x, y) => safe(fn(fxMod, 'sparkleAt'), x, y);

/* ---------- DOM ---------- */

const app = $('#app');
const stage = $('#stage');
const doll = $('#doll');
const categoriesEl = $('#categories');
const tray = $('#tray');
const looksPanel = $('#looks-panel');
const looksGrid = $('#looks-grid');
const btnSound = $('#btn-sound');
const friendsEl = $('#friends');
const nameTag = $('.name-tag');

const savedChar = safe(() => storage.loadCharacter?.());
let currentChar = [savedChar, charMod.DEFAULT_CHARACTER].find((id) => CHAR_BY_ID.has(id)) || CHARACTERS[0].id;
let paintedChar = null;
const charOf = (id) => CHAR_BY_ID.get(id) || CHAR_BY_ID.get(currentChar) || CHARACTERS[0];

// Colour helpers: catalog colours are hex; we derive soft tints for backgrounds.
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return [255, 95, 162];
  let h = m[1]; if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const tint = (hex, amount) => { const [r, g, b] = hexToRgb(hex); const t = (v) => Math.round(v + (255 - v) * amount); return `rgb(${t(r)} ${t(g)} ${t(b)})`; };
const shade = (hex, amount) => { const [r, g, b] = hexToRgb(hex); const t = (v) => Math.round(v * (1 - amount)); return `rgb(${t(r)} ${t(g)} ${t(b)})`; };
const colorVars = (hex) => `--c:${hex};--c-soft:${tint(hex, 0.82)};--c-mid:${tint(hex, 0.55)};--c-deep:${shade(hex, 0.18)}`;

// Doll: back hair, body, then one slot per layer (back to front). Exactly per the DOM contract.
function buildDoll() {
  doll.setAttribute('viewBox', DOLL.viewBox || '0 0 300 600');
  doll.innerHTML = '<g id="doll-back"></g><g id="doll-body"></g>'
    + LAYER_ORDER.map((cat) => `<g class="slot" data-slot="${esc(cat)}"></g>`).join('');
  paintCharacter();
}

// Put the current friend's hair and body into the doll. The outfit slots are left alone, so she keeps
// everything on.
function paintCharacter() {
  if (paintedChar === currentChar) return;
  const c = charOf(currentChar);
  $('#doll-back', doll).innerHTML = c.back || '';
  $('#doll-body', doll).innerHTML = c.body || '';
  paintedChar = c.id;
  doll.setAttribute('aria-label', c.name);
  queueNameTag();
}

// A static mini doll (used in the looks panel and the "saved!" photo).
function miniDollSvg(worn, charId = currentChar) {
  const c = charOf(charId);
  const layers = LAYER_ORDER.map((cat) => { const it = ITEM_BY_ID.get(worn?.[cat]); return it ? it.svg : ''; }).join('');
  return `<svg class="mini-doll" viewBox="${esc(DOLL.viewBox || '0 0 300 600')}" aria-hidden="true" focusable="false">${scopeIds((c.back || '') + (c.body || '') + layers)}</svg>`;
}

/* ---------- pick your friend ---------- */

const FACE_VIEWBOX = '84 26 132 132'; // the head and hair, a little room around it

function buildFriends() {
  if (CHARACTERS.length < 2) { friendsEl.hidden = true; friendsEl.innerHTML = ''; app.classList.add('solo'); return; }
  friendsEl.innerHTML = CHARACTERS.map((c) => {
    const vars = [c.swatch && `--swatch:${c.swatch}`, c.hair && `--hair:${c.hair}`].filter(Boolean).join(';');
    return `<button type="button" class="friend-btn" id="friend-${esc(c.id)}" data-character="${esc(c.id)}" aria-pressed="false" aria-label="${esc(c.name)}" title="${esc(c.name)}"${vars ? ` style="${esc(vars)}"` : ''}>
      <svg class="friend-face" viewBox="${FACE_VIEWBOX}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${scopeIds((c.back || '') + (c.body || ''), `face-${c.id}-`)}</svg>
    </button>`;
  }).join('');
  friendsEl.hidden = false;
  app.classList.remove('solo');
  syncFriends(false);
}

function syncFriends(animate = true) {
  const c = charOf(currentChar);
  for (const b of $$('.friend-btn', friendsEl)) {
    const on = b.dataset.character === c.id;
    b.setAttribute('aria-pressed', String(on));
    if (on && animate && !reduceMotion()) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); }
  }
  nameTag.dataset.name = c.name;
  app.dataset.character = c.id;
  if (c.swatch) app.style.setProperty('--friend', c.swatch); else app.style.removeProperty('--friend');
  if (animate && !reduceMotion()) { nameTag.classList.remove('swing'); void nameTag.offsetWidth; nameTag.classList.add('swing'); }
}
friendsEl.addEventListener('animationend', (e) => e.target.classList?.remove('bounce'));

// The name tag hangs at the top-left of the stage. Wherever it would touch the doll (hair, a wide hat,
// a big gown, a bag) it is hidden instead: nothing may ever cover what she is wearing.
function placeNameTag() {
  nameTag.classList.remove('is-off');
  const t = nameTag.getBoundingClientRect();
  if (!(t.width > 0)) return;
  // Sample a grid over the tag (plus a small margin) and look for any painted part of the doll there.
  const pad = 6, cols = 9, rows = 5;
  let hit = false;
  for (let i = 0; i <= cols && !hit; i++) {
    for (let j = 0; j <= rows && !hit; j++) {
      const x = t.left - pad + ((t.width + 2 * pad) * i) / cols;
      const y = t.top - pad + ((t.height + 2 * pad) * j) / rows;
      hit = document.elementsFromPoint(x, y).some((el) => el !== doll && doll.contains(el));
    }
  }
  nameTag.classList.toggle('is-off', hit);
}
let tagFrame = 0;
const queueNameTag = () => { cancelAnimationFrame(tagFrame); tagFrame = requestAnimationFrame(placeNameTag); };
if (typeof ResizeObserver === 'function') new ResizeObserver(queueNameTag).observe(stage);
window.addEventListener('resize', queueNameTag);
nameTag.addEventListener('animationend', () => nameTag.classList.remove('swing'));

let swap = null; // { anim, timer } of the running poof/twirl
function setCharacter(id, { animate = true, remember = true, sound = true } = {}) {
  if (!CHAR_BY_ID.has(id)) return false;
  if (id === currentChar) {
    if (animate && sound) playSound('pop');
    return false;
  }
  currentChar = id;
  if (remember) safe(() => storage.saveCharacter?.(id));
  syncFriends(animate);
  if (swap) { clearTimeout(swap.timer); safe(() => swap.anim?.cancel()); swap = null; }
  if (!animate || reduceMotion() || typeof doll.animate !== 'function') {
    paintCharacter();
    if (animate) { const r = doll.getBoundingClientRect(); sparkleAt(r.left + r.width / 2, r.top + r.height * 0.16); }
    if (sound) playSound('tada');
    return true;
  }
  // Poof! The doll spins into a little cloud, the new friend twirls out of it, outfit and all.
  if (sound) playSound('pick');
  const r = doll.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const poof = fn(fxMod, 'poofAt');
  // Only the doll spins (the mirror and podium stay put). transform-box keeps the spin around her middle.
  const anim = doll.animate([
    { transform: 'none' },
    { transform: 'translateY(-2%) scale(.94, 1.03) rotate(-3deg)', offset: 0.18 },
    { transform: 'translateY(-4%) scale(.04, 1.05)', filter: 'brightness(1.6)', offset: 0.45 },
    { transform: 'translateY(-4%) scale(-.6, 1.04)', filter: 'brightness(1.25)', offset: 0.62 },
    { transform: 'translateY(-1%) scale(1.06, .97) rotate(2deg)', offset: 0.82 },
    { transform: 'none' },
  ], { duration: 820, easing: 'cubic-bezier(.4,0,.3,1)' });
  const timer = setTimeout(() => {
    paintCharacter();
    if (poof) {
      safe(poof, cx, r.top + r.height * 0.18, { count: 8 });
      safe(poof, cx, r.top + r.height * 0.5, { count: 9 });
      safe(poof, cx, r.top + r.height * 0.82, { count: 7 });
    }
    playSound('pop');
  }, 360);
  swap = { anim, timer };
  anim.onfinish = () => {
    if (swap?.anim !== anim) return;
    swap = null;
    paintCharacter();
    queueNameTag();
    sparkleAt(cx, r.top + r.height * 0.14);
    playSound('tada');
  };
  anim.oncancel = () => paintCharacter();
  return true;
}

friendsEl.addEventListener('click', (e) => {
  const b = e.target.closest('.friend-btn');
  if (b) setCharacter(b.dataset.character);
});

function buildCategories() {
  categoriesEl.innerHTML = CATEGORIES.map((c) => `
    <button type="button" class="cat-btn" data-category="${esc(c.id)}" aria-pressed="false" aria-label="${esc(c.label)}" title="${esc(c.label)}" style="${colorVars(c.color)}">
      <svg class="cat-icon" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${c.icon || ''}</svg>
    </button>`).join('');
}

let selected = CAT_BY_ID.has('dresses') ? 'dresses' : CATEGORIES[0]?.id;
const catIndex = (id) => CATEGORIES.findIndex((c) => c.id === id);

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="#ffc93c" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

function renderTray(animate = true) {
  const items = ITEMS.filter((it) => it.category === selected);
  tray.dataset.count = String(items.length);
  tray.innerHTML = items.map((it, i) => {
    const worn = outfit.isWorn(it.id);
    const vb = Array.isArray(it.thumb) && it.thumb.length === 4 ? it.thumb.join(' ') : (DOLL.viewBox || '0 0 300 600');
    return `<button type="button" class="item${worn ? ' is-worn' : ''}" data-item-id="${esc(it.id)}" data-category="${esc(it.category)}" aria-label="${esc(it.name)}" aria-pressed="${worn}" title="${esc(it.name)}" style="--i:${i}">
      <span class="item-card"><svg class="thumb" viewBox="${esc(vb)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${scopeIds(it.svg, `t-${it.id}-`)}</svg></span>
      <span class="badge" aria-hidden="true">${STAR}</span>
    </button>`;
  }).join('');
  tray.scrollTo?.({ left: 0, top: 0 });
  if (animate && !reduceMotion()) {
    tray.classList.remove('tray-enter');
    void tray.offsetWidth; // restart the animation
    tray.classList.add('tray-enter');
  }
}
tray.addEventListener('animationend', (e) => { if (e.target === tray) tray.classList.remove('tray-enter'); });

function selectCategory(id, { animate = true, sound = true } = {}) {
  if (!CAT_BY_ID.has(id)) return;
  const changed = id !== selected;
  tray.style.setProperty('--dir', catIndex(id) < catIndex(selected) ? '-1' : '1');
  selected = id;
  const cat = CAT_BY_ID.get(id);
  for (const part of colorVars(cat.color).split(';')) { const [k, v] = part.split(':'); app.style.setProperty(k, v); }
  app.dataset.category = id;
  for (const b of $$('.cat-btn', categoriesEl)) {
    const on = b.dataset.category === id;
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('is-selected', on);
    if (on && animate && !reduceMotion()) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); }
  }
  if (changed || !tray.children.length) renderTray(animate);
  if (sound && changed) playSound('click');
}

categoriesEl.addEventListener('click', (e) => {
  const b = e.target.closest('.cat-btn');
  if (b) selectCategory(b.dataset.category);
});
categoriesEl.addEventListener('animationend', (e) => e.target.classList?.remove('bounce'));

/* ---------- rendering worn items ---------- */

let shown = {};
function renderWorn(worn) {
  for (const cat of LAYER_ORDER) {
    if (shown[cat] === worn[cat]) continue;
    const slot = doll.querySelector(`.slot[data-slot="${CSS.escape(cat)}"]`);
    const it = ITEM_BY_ID.get(worn[cat]);
    if (!slot) continue;
    slot.innerHTML = it ? `<g class="worn-item${reduceMotion() ? '' : ' is-new'}" data-item-id="${esc(it.id)}" data-category="${esc(cat)}">${it.svg}</g>` : '';
  }
  shown = { ...worn };
  for (const el of $$('.item', tray)) {
    const on = worn[el.dataset.category] === el.dataset.itemId;
    el.classList.toggle('is-worn', on);
    el.setAttribute('aria-pressed', String(on));
  }
  for (const b of $$('.cat-btn', categoriesEl)) b.classList.toggle('has-worn', !!worn[b.dataset.category]);
  app.classList.toggle('is-dressed', Object.keys(worn).length > 0);
  queueNameTag();
}
doll.addEventListener('animationend', (e) => e.target.classList?.remove('is-new'));

/* ---------- boot ---------- */

buildDoll();
buildFriends();
buildCategories();
selectCategory(selected, { animate: false, sound: false });

outfit.onChange((worn) => {
  const w = worn || outfit.worn();
  renderWorn(w);
  safe(() => storage.saveCurrent(w));
});
const saved = safe(() => storage.loadCurrent());
if (saved && typeof saved === 'object') safe(() => outfit.load(saved));
renderWorn(outfit.worn());

// Drag & drop (FE-2). drag.js handles pointer gestures on tray items and on the doll, taps included.
let dragActive = false;
if (fn(dragMod, 'initDrag')) {
  try { dragMod.initDrag({ stage, tray, outfit, items: ITEMS }); dragActive = true; } catch (err) { console.warn('[dress-up] initDrag failed', err); }
}
// Effects & sounds (FE-3). fx.js reacts to outfit changes itself (sounds, sparkles, doll twirl on
// "load", the #btn-sound mute toggle), so main.js only adds its own effects when fx.js is missing.
let fxActive = false;
if (fn(fxMod, 'initFx')) {
  try { fxMod.initFx({ stage, outfit }); fxActive = true; } catch (err) { console.warn('[dress-up] initFx failed', err); }
}

// Tap/keyboard handling for items.
// - With drag.js: it owns pointer taps, so we only handle keyboard activation (Enter/Space give a
//   click with detail === 0), unless drag.js says it handles the keyboard itself.
// - Without drag.js: plain clicks toggle items, and tapping a worn item on the doll takes it off.
tray.addEventListener('click', (e) => {
  const el = e.target.closest('.item');
  if (!el) return;
  const keyboard = e.detail === 0;
  if (dragActive && (!keyboard || dragMod.handlesKeyboard === true)) return;
  outfit.toggle(el.dataset.itemId);
  if (!fxActive) {
    const r = el.getBoundingClientRect();
    if (outfit.isWorn(el.dataset.itemId)) sparkleAt(r.left + r.width / 2, r.top + r.height / 2);
  }
});
if (!dragActive) {
  stage.addEventListener('click', (e) => {
    const g = e.target.closest('.worn-item');
    if (!g) return;
    const it = ITEM_BY_ID.get(g.dataset.itemId);
    if (it) outfit.remove(it.category);
  });
}

// Desktop nicety: mouse wheel scrolls the horizontal tray (portrait layout).
tray.addEventListener('wheel', (e) => {
  if (tray.scrollWidth > tray.clientWidth + 2 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    tray.scrollLeft += e.deltaY; e.preventDefault();
  }
}, { passive: false });

/* ---------- action buttons ---------- */

const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function pressFx(btn) {
  if (reduceMotion()) return;
  btn.classList.remove('pressed'); void btn.offsetWidth; btn.classList.add('pressed');
}
document.querySelector('.topbar').addEventListener('animationend', (e) => e.target.classList?.remove('pressed'));

$('#btn-surprise').addEventListener('click', (e) => {
  pressFx(e.currentTarget);
  const current = outfit.worn();
  let next = safe(fn(outfitMod, 'randomOutfit'), ITEMS, Math.random, current);
  if (!next || typeof next !== 'object') {
    const optional = new Set(['hats', 'glasses', 'necklaces', 'bags']);
    next = {};
    for (const c of CATEGORIES) {
      let pool = ITEMS.filter((it) => it.category === c.id);
      if (!pool.length) continue;
      if (optional.has(c.id) && Math.random() < 0.35) continue;
      if (pool.length > 1) pool = pool.filter((it) => it.id !== current[c.id]); // always something new
      next[c.id] = pick(pool).id;
    }
  }
  outfit.load(next);
  if (fxActive) return; // fx.js twirls the doll and sparkles on "load"
  if (!reduceMotion()) {
    stage.classList.remove('twirl'); void stage.offsetWidth; stage.classList.add('twirl');
  }
  const r = doll.getBoundingClientRect();
  [[0.5, 0.15], [0.3, 0.45], [0.7, 0.5], [0.5, 0.85]].forEach(([fx, fy], i) =>
    setTimeout(() => sparkleAt(r.left + r.width * fx, r.top + r.height * fy), i * 90));
});
stage.addEventListener('animationend', (e) => { if (e.target.classList?.contains('doll-frame')) stage.classList.remove('twirl'); });

$('#btn-reset').addEventListener('click', (e) => {
  pressFx(e.currentTarget);
  if (Object.keys(outfit.worn()).length === 0) { playSound('pop'); return; }
  outfit.clear();
});

$('#btn-save').addEventListener('click', (e) => {
  pressFx(e.currentTarget);
  const worn = outfit.worn();
  const before = (safe(() => storage.listLooks()) || [])[0]?.id;
  const look = safe(() => storage.saveLook(worn, currentChar));
  if (!look || look.id === before) {           // nothing on, or the same look again: no pretend photo
    playSound('pop');
    const b = e.currentTarget; b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
    return;
  }
  playSound('tada');
  photoFlash(worn);
});

function photoFlash(worn) {
  const layer = $('.saved-layer');
  const photo = document.createElement('div');
  photo.className = 'saved-photo';
  photo.innerHTML = `<div class="saved-photo-pic">${miniDollSvg(worn, currentChar)}</div>
    <svg class="saved-photo-heart" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 42S5 30.5 5 17.5C5 11 10 6 16 6c3.6 0 6.5 1.8 8 4.6C25.5 7.8 28.4 6 32 6c6 0 11 5 11 11.5C43 30.5 24 42 24 42z" fill="#ff5fa2"/></svg>
    <span class="visually-hidden">Saved!</span>`;
  layer.append(photo);

  const target = $('#btn-looks');
  const done = () => { photo.remove(); target.classList.remove('got-photo'); void target.offsetWidth; target.classList.add('got-photo'); };
  if (reduceMotion() || !photo.animate) { setTimeout(done, 900); return; }

  stage.classList.remove('flashing'); void stage.offsetWidth; stage.classList.add('flashing');
  const s = stage.getBoundingClientRect();
  const p = photo.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const sx = s.left + s.width / 2 - (p.left + p.width / 2);
  const sy = s.top + s.height / 2 - (p.top + p.height / 2);
  const tx = t.left + t.width / 2 - (p.left + p.width / 2);
  const ty = t.top + t.height / 2 - (p.top + p.height / 2);
  const a = photo.animate([
    { transform: `translate(${sx}px, ${sy}px) scale(.3) rotate(-14deg)`, opacity: 0 },
    { transform: `translate(${sx}px, ${sy}px) scale(1.08) rotate(4deg)`, opacity: 1, offset: 0.22 },
    { transform: `translate(${sx}px, ${sy}px) scale(1) rotate(-3deg)`, opacity: 1, offset: 0.62 },
    { transform: `translate(${tx}px, ${ty}px) scale(.12) rotate(10deg)`, opacity: 0.4 },
  ], { duration: 1700, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' });
  a.onfinish = done;
}
stage.addEventListener('animationend', (e) => { if (e.target.classList?.contains('flash')) stage.classList.remove('flashing'); });
$('#btn-looks').addEventListener('animationend', (e) => e.currentTarget.classList.remove('got-photo'));

/* ---------- saved looks panel ---------- */

const EMPTY_LOOKS = `<div class="looks-empty" aria-label="No saved looks yet">
  <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <rect x="18" y="34" width="84" height="62" rx="16" fill="#fff" stroke="#e7b6d6" stroke-width="5" stroke-dasharray="10 8"/>
    <circle cx="60" cy="65" r="17" fill="#ffe3f1" stroke="#e7b6d6" stroke-width="5"/>
    <path d="M60 74s-8-4.8-8-10c0-2.6 2-4.6 4.4-4.6 1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2 2.4 0 4.4 2 4.4 4.6 0 5.2-8 10-8 10z" fill="#ff9cc8"/>
    <path d="M44 34l5-9h22l5 9" fill="none" stroke="#e7b6d6" stroke-width="5" stroke-linejoin="round"/>
  </svg></div>`;

function renderLooks() {
  const looks = safe(() => storage.listLooks()) || [];
  // The album is only as wide as the looks in it (1, 2, 3 or 4 columns).
  looksPanel.style.setProperty('--n', String(looks.length ? Math.min(4, looks.length) : 2));
  if (!looks.length) { looksGrid.innerHTML = EMPTY_LOOKS; return; }
  looksGrid.innerHTML = looks.map((look, i) => `
    <div class="look" data-look-id="${esc(look.id)}" style="--i:${i}">
      <button type="button" class="look-wear" aria-label="Put on saved look ${i + 1}">${miniDollSvg(look.worn, CHAR_BY_ID.has(look.character) ? look.character : currentChar)}</button>
      <button type="button" class="look-del" aria-label="Delete saved look ${i + 1}" title="Delete">
        <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M16 16l16 16M32 16 16 32" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>
      </button>
    </div>`).join('');
}

function openLooks() {
  renderLooks();
  if (typeof looksPanel.showModal === 'function') { if (!looksPanel.open) looksPanel.showModal(); } else looksPanel.setAttribute('open', '');
  playSound('click');
}
function closeLooks() {
  if (typeof looksPanel.close === 'function' && looksPanel.open) looksPanel.close(); else looksPanel.removeAttribute('open');
}
// Clear the minis once closed so duplicate SVG ids never live inside a hidden dialog.
looksPanel.addEventListener('close', () => { looksGrid.innerHTML = ''; });
looksPanel.addEventListener('cancel', () => { looksGrid.innerHTML = ''; }); // Escape: clear at once, not a tick later

$('#btn-looks').addEventListener('click', (e) => { pressFx(e.currentTarget); openLooks(); });
$('.looks-close').addEventListener('click', () => { playSound('click'); closeLooks(); });
looksPanel.addEventListener('click', (e) => {
  if (e.target === looksPanel) { closeLooks(); return; } // tap on the backdrop
  const del = e.target.closest('.look-del');
  const wear = e.target.closest('.look-wear');
  const card = e.target.closest('.look');
  if (del && card) {
    // Two taps to delete, so a stray tap can't throw a favourite look away.
    if (!del.classList.contains('is-armed')) {
      looksPanel.querySelectorAll('.look-del.is-armed').forEach((b) => b.classList.remove('is-armed'));
      del.classList.add('is-armed');
      playSound('click');
      clearTimeout(del._disarm);
      del._disarm = setTimeout(() => del.classList.remove('is-armed'), 3000);
      return;
    }
    const idx = [...looksPanel.querySelectorAll('.look')].indexOf(card);
    const hadFocus = looksPanel.contains(document.activeElement);
    safe(() => storage.deleteLook(card.dataset.lookId));
    playSound('pop');
    const finish = () => {
      renderLooks();
      if (!hadFocus) return;                    // keep keyboard users where they were
      const dels = looksPanel.querySelectorAll('.look-del');
      (dels[Math.min(idx, dels.length - 1)] || looksPanel.querySelector('.looks-close'))?.focus();
    };
    if (reduceMotion() || !card.animate) finish();
    else card.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.4) rotate(-8deg)', opacity: 0 }], { duration: 260, easing: 'ease-in' }).onfinish = finish;
  } else if (wear && card) {
    const look = (safe(() => storage.listLooks()) || []).find((l) => l.id === card.dataset.lookId);
    if (look) {
      if (CHAR_BY_ID.has(look.character)) setCharacter(look.character, { sound: false });
      outfit.load(look.worn);
    }
    closeLooks();
  }
});

/* ---------- home ---------- */

// Back to the games picker. A button, not a link (no links anywhere for little fingers to wander off by).
$('#btn-home').addEventListener('click', (e) => {
  pressFx(e.currentTarget);
  playSound('click');
  location.href = '../';
});

// The shared house icon from the games site, when there is one (see the note in index.html).
if (/\/dress-up\/(?:index\.html)?$/.test(location.pathname)) {
  import('../../shared/brand.js').then((m) => {
    const icon = m && m.HOME_ICON_SVG;
    if (typeof icon !== 'string' || !/^\s*<svg[\s>]/i.test(icon)) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = icon.trim();
    const svg = tpl.content.firstElementChild;
    if (!svg || svg.tagName.toLowerCase() !== 'svg') return;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('home-icon');
    $('#btn-home').replaceChildren(svg);
  }).catch(() => { /* keep our own house */ });
}

/* ---------- layout-aware order ----------
   Keyboard (Tab) order follows what is on screen, so the DOM order of the big blocks changes with the
   layout (the CSS grid places them; here we only reorder). Matches the media queries in style.css. */
const topbar = $('.topbar');
const toolsEl = $('.tools');
const btnHome = $('#btn-home');
const titleEl = $('.title');
const categoriesBlock = categoriesEl;
const MODES = [
  ['landscape-phone', '(orientation: landscape) and (max-height: 540px)'],
  ['landscape', '(orientation: landscape)'],
  ['tablet', '(orientation: portrait) and (min-width: 621px)'],
  ['phone-tiny', '(orientation: portrait) and (max-width: 340px)'],
  ['phone-short', '(orientation: portrait) and (max-height: 760px)'],
  ['phone', '(orientation: portrait)'],
].map(([name, q]) => [name, window.matchMedia(q)]);
const layoutMode = () => (MODES.find(([, mq]) => mq.matches) || ['landscape'])[0];

function orderForLayout() {
  const mode = layoutMode();
  if (app.dataset.layout === mode) return;
  app.dataset.layout = mode;
  const hadFocus = document.activeElement;
  // home: first in the top bar, or first in the action group (phone held sideways: one neat block)
  if (mode === 'landscape-phone') { if (btnHome.parentElement !== toolsEl) toolsEl.prepend(btnHome); }
  else if (btnHome.parentElement !== topbar || topbar.firstElementChild !== btnHome) topbar.prepend(btnHome);
  const inTop = !['phone', 'phone-short', 'phone-tiny'].includes(mode);
  let order;
  if (mode === 'tablet') order = [topbar, categoriesBlock, stage, friendsEl, tray];
  else if (mode === 'phone') order = [topbar, friendsEl, categoriesBlock, stage, tray, toolsEl];
  else if (mode === 'phone-short' || mode === 'phone-tiny') order = [topbar, friendsEl, categoriesBlock, stage, toolsEl, tray];
  else order = [topbar, friendsEl, stage, categoriesBlock, tray];
  if (inTop) { if (toolsEl.parentElement !== topbar) titleEl.after(toolsEl); }
  // Append only what is out of place (moving the stage would restart its animations).
  const current = [...app.children].filter((el) => order.includes(el));
  if (current.some((el, i) => el !== order[i])) {
    for (const el of order) if (el !== stage) app.append(el);
    // put everything that should come before the stage in front of it
    const before = order.slice(0, order.indexOf(stage));
    for (const el of before) app.insertBefore(el, stage);
  }
  if (hadFocus && hadFocus !== document.activeElement && document.contains(hadFocus)) hadFocus.focus?.({ preventScroll: true });
}
orderForLayout();
for (const [, mq] of MODES) mq.addEventListener?.('change', orderForLayout);
window.addEventListener('resize', orderForLayout);

/* ---------- sound toggle ---------- */

// The mute switch is shared with the other games (dressup.v1.muted). Coming Back from another game
// (page restored from the back/forward cache) or a change in another tab: read it again.
function refreshMute() {
  let stored = null;
  try { stored = localStorage.getItem('dressup.v1.muted'); } catch { return; }
  const want = stored === '1';
  const isMutedNow = fn(fxMod, 'isMuted') ? !!safe(fxMod.isMuted) : btnSound.getAttribute('aria-pressed') === 'true';
  if (want === isMutedNow && btnSound.getAttribute('aria-pressed') === String(want)) return;
  if (fn(fxMod, 'setMuted')) safe(fxMod.setMuted, want);
  btnSound.setAttribute('aria-pressed', String(want));
  btnSound.classList.toggle('is-muted', want);
}
window.addEventListener('pageshow', (e) => { if (e.persisted) refreshMute(); });
window.addEventListener('storage', (e) => { if (e.key === null || e.key === 'dressup.v1.muted') refreshMute(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshMute(); });

// fx.js owns #btn-sound (delegated click, aria-pressed="true" + .is-muted when muted).
// main.js only wires a stand-in toggle while fx.js is missing.
if (!fxActive) {
  btnSound.addEventListener('click', () => {
    btnSound.setAttribute('aria-pressed', String(btnSound.getAttribute('aria-pressed') !== 'true'));
    btnSound.classList.toggle('is-muted', btnSound.getAttribute('aria-pressed') === 'true');
  });
}

// Block long-press menus and pinch zoom (iOS ignores user-scalable=no). Double-tap zoom is
// disabled with touch-action in CSS so fast repeated taps still work.
document.addEventListener('contextmenu', (e) => e.preventDefault());
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

app.classList.add('is-ready');
