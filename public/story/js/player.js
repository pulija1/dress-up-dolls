// Story Time: shelf, canvas film player, narration, music, "make a movie", My Movies.
// Owner: STORY-ENGINE (docs/CONTRACT-STORY.md, "The player").
//
// The film is drawn in a fixed logical 960x540 space (scaled to the canvas backing, devicePixelRatio aware).
// Layers back to front: sky (parallax) -> far effects (half resolution: soft, depth of field) -> the child's
// coloured picture (feathered into the sky; day/night versions cross-faded as the story gets later) ->
// actor overlays -> the dressed friend (breathing, blinking, walking, waving...) -> near effects -> light,
// vignette, end fade -> captions (only drawn on the canvas while recording a movie).
//
// Every other module is loaded defensively: missing stories/scenery/lullaby/fills never stop the player.
// window.__story = { state(), seek(secs), currentBeat(), storyIds() } is a small read-only helper for tests.

import * as art from './engine-art.js';
import * as store from './engine-store.js';
import { placeholderStory, fallbackSky, fallbackEffect } from './engine-fallback.js';

const load = (p) => import(p).catch((err) => { console.warn(`[story] ${p} not ready:`, err && err.message); return {}; });
const [pagesMod, fillsMod, storiesMod, sceneryMod, lullabyMod, catalogMod, charactersMod, fxMod, brandMod] = await Promise.all([
  load('../../color-me/js/pages.js'), load('../../color-me/js/fills.js'), load('./stories.js'), load('./scenery.js'),
  load('./lullaby.js'), load('../../dress-up/js/catalog.js'), load('../../dress-up/js/characters.js'),
  load('../../dress-up/js/fx.js'), load('../../shared/brand.js'),
]);

/* ------------------------------------------------------------------ */
/* Constants, vocabulary                                               */
/* ------------------------------------------------------------------ */

const LW = 960, LH = 540;                  // logical film size
const VIEW_UNITS = 660;                    // page units visible top-to-bottom at zoom 1
const TAU = Math.PI * 2;
const SKIES = ['night', 'starry-night', 'snowy-night', 'dusk', 'underwater-night', 'dreamy'];
const MUSIC = ['music-box', 'harp', 'celesta'];
const PICTURE_MOVES = ['breathe', 'sway', 'bob', 'float', 'rock', 'none'];
const ACTOR_MOVES = ['bob', 'sway', 'wave', 'spin', 'wag', 'flap', 'twinkle', 'pulse', 'float', 'nod'];
const DOLL_MOVES = ['walk-in', 'walk-out', 'wave', 'dance', 'twirl', 'sit', 'yawn', 'sleep', 'idle'];
const DOLL_AT = ['left', 'right', 'center', 'hidden'];
const EFFECTS = ['stars', 'twinkle', 'shooting-star', 'moon', 'moon-rise', 'clouds', 'fireflies', 'snow', 'bubbles', 'sparkles',
  'sparkle-burst', 'hearts', 'petals', 'northern-lights', 'rainbow-glow', 'lanterns', 'zzz', 'dim'];
const FAR_EFFECTS = new Set(['stars', 'twinkle', 'shooting-star', 'moon', 'moon-rise', 'clouds', 'northern-lights', 'rainbow-glow', 'lanterns']);
const AT_X = { left: 0.15, center: 0.5, right: 0.85 };
const OFF_L = -0.16, OFF_R = 1.16;
const PUSH = 0.03;                         // slow push-in during each beat
const FRIEND_NAMES = { rosie: 'Rosie', maya: 'Maya', zoe: 'Zoe' };
const READ_KEY = 'story.v1.readAloud';
const MUTE_KEY = 'dressup.v1.muted';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return Math.abs(h); };
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const safe = (f, ...a) => { try { return typeof f === 'function' ? f(...a) : undefined; } catch (err) { console.warn('[story]', err); return undefined; } };

/* ------------------------------------------------------------------ */
/* Data: pages, stories, friend                                         */
/* ------------------------------------------------------------------ */

const PAGES = (Array.isArray(pagesMod.PAGES) ? pagesMod.PAGES : []).filter((p) => p && typeof p.id === 'string' && typeof p.regions === 'string');
const PAGE_BY_ID = new Map(PAGES.map((p) => [p.id, p]));
const DEFS = typeof fillsMod.SPECIAL_DEFS === 'string' ? fillsMod.SPECIAL_DEFS : art.FALLBACK_DEFS;

function normStory(s, page) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.beats) || !s.beats.length) return null;
  const ids = new Set(art.regionIds(page));
  const beats = s.beats.filter((b) => b && typeof b === 'object').map((b) => {
    const cam = b.camera && typeof b.camera === 'object' ? b.camera : {};
    const doll = b.doll && typeof b.doll === 'object' ? {
      at: DOLL_AT.includes(b.doll.at) ? b.doll.at : 'left',
      move: DOLL_MOVES.includes(b.doll.move) ? b.doll.move : 'idle',
    } : null;
    return {
      text: typeof b.text === 'string' ? b.text : '',
      secs: clamp(num(b.secs, 8), 3, 20),
      camera: { x: clamp(num(cam.x, 300), -100, 700), y: clamp(num(cam.y, 300), -100, 700), zoom: clamp(num(cam.zoom, 1), 0.8, 2.6) },
      picture: PICTURE_MOVES.includes(b.picture) ? b.picture : 'breathe',
      actors: (Array.isArray(b.actors) ? b.actors : []).map((a) => {
        if (!a || !Array.isArray(a.regions)) return null;
        const regions = a.regions.filter((r) => ids.has(r));
        if (!regions.length) return null;
        const pv = Array.isArray(a.pivot) && a.pivot.length === 2 ? a.pivot.map(Number) : [300, 300];
        return { regions, move: ACTOR_MOVES.includes(a.move) ? a.move : 'bob', pivot: [num(pv[0], 300), num(pv[1], 300)], amount: clamp(num(a.amount, 1), 0, 3) };
      }).filter(Boolean),
      doll,
      effects: (Array.isArray(b.effects) ? b.effects : []).filter((e) => EFFECTS.includes(e)).slice(0, 4),
    };
  });
  if (!beats.length) return null;
  let t = 0;
  for (const b of beats) { b.start = t; t += b.secs; }
  return {
    id: String(s.id || 'story-' + page.id), pageId: page.id, title: String(s.title || page.name || 'Story'),
    sky: SKIES.includes(s.sky) ? s.sky : 'starry-night', music: MUSIC.includes(s.music) ? s.music : 'music-box',
    beats, total: t, placeholder: !!s.placeholder,
  };
}

const RAW_STORIES = Array.isArray(storiesMod.STORIES) ? storiesMod.STORIES : [];
// One card per Color Me page that has a story (in the pages' order). New pages without a story yet are simply not
// shown; only when stories.js is missing altogether does every page get a gentle placeholder story.
const STORIES = PAGES.map((page) => {
  const real = RAW_STORIES.find((s) => s && s.pageId === page.id);
  if (real) return safe(normStory, real, page) || null;
  return RAW_STORIES.length ? null : normStory(placeholderStory(page, art.regionIds(page)), page);
}).filter(Boolean);
const STORY_BY_ID = new Map(STORIES.map((s) => [s.id, s]));

const CHARACTERS = Array.isArray(charactersMod.CHARACTERS) && charactersMod.CHARACTERS.length
  ? charactersMod.CHARACTERS
  : (catalogMod.DOLL ? [{ id: 'rosie', name: 'Rosie', back: catalogMod.DOLL.back, body: catalogMod.DOLL.body }] : []);

function friend() {
  const id = store.loadCharacterId();
  const c = CHARACTERS.find((ch) => ch.id === id) || CHARACTERS.find((ch) => ch.id === charactersMod.DEFAULT_CHARACTER) || CHARACTERS[0] || null;
  return { id: c ? c.id : (id || 'rosie'), name: (c && c.name) || FRIEND_NAMES[id] || 'Rosie', character: c };
}
const sayFriend = (text, name) => String(text).replace(/\{friend\}/g, name);

/* ------------------------------------------------------------------ */
/* DOM                                                                  */
/* ------------------------------------------------------------------ */

const body = document.body;
const canvas = $('#story-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const frameEl = $('#frame');
const captionEl = $('#caption');
const shelfGrid = $('#shelf-grid');
const moviesGrid = $('#movies-grid');
const bigPlay = $('#big-play');
const endPanel = $('#end-panel');
const recDot = $('#rec-dot');
const btn = {
  home: $('#btn-home'), back: $('#btn-back'), play: $('#btn-play'), read: $('#btn-read'), sound: $('#btn-sound'),
  record: $('#btn-record'), movies: $('#btn-movies'), moviesBack: $('#btn-movies-back'), replay: $('#btn-replay'),
  endShelf: $('#btn-end-shelf'), movieClose: $('#btn-movie-close'), moviePlay: $('#btn-movie-play'), movieSave: $('#btn-movie-save'),
  movieDelete: $('#btn-movie-delete'),
};
const video = $('#movie-video');
$('#fill-defs').innerHTML = DEFS;
btn.home.innerHTML = typeof brandMod.HOME_ICON_SVG === 'string' ? brandMod.HOME_ICON_SVG : '';

// IndexedDB must really open (private modes can expose it and then refuse): probe once before offering movies.
const idbOK = store.hasIDB() ? await store.probe() : false;
let canRecord = (() => {
  try {
    return typeof MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && idbOK;
  } catch { return false; }
})();
btn.record.hidden = !canRecord;
btn.movies.hidden = !store.hasIDB();   // a broken database still shows My Movies (empty, or this visit's movies)

const toastEl = $('#toast');
let toastTimer = 0;
function toast(kind) {
  if (!toastEl) return;
  toastEl.dataset.kind = kind;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3500);
}

function click() { if (!S.muted) safe(fxMod.playSound, 'click'); }

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

const S = {
  screen: 'shelf',
  story: null, page: null, friend: friend(),
  assets: null, loaded: false, loadSeq: 0,
  T: 0, A: 0, playing: false, started: false, ended: false, endT: 0,
  beat: -1, hold: 0,
  fx: new Map(),               // name -> { fx, alpha, target, far }
  taps: [],
  xfade: null,                 // reduced motion: { canvas, alpha }
  readAloud: store.readString(READ_KEY) !== '0',
  muted: store.readString(MUTE_KEY) === '1',
  recording: null,
  dollPlan: [],
  words: [], wordIdx: -1,
  speech: { on: false, started: false, boundary: false, idx: -1, beat: -1 },
  lastInput: performance.now(),
  memMovies: [],               // movies the device refused to keep (shown for this visit only)
};

/* ------------------------------------------------------------------ */
/* Shelf                                                                */
/* ------------------------------------------------------------------ */

const MOON_BADGE = `<svg class="badge" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M28 5a19 19 0 1 0 16 28A16 16 0 1 1 28 5z" fill="#ffd98a" stroke="#fff4dc" stroke-width="2"/>
  <circle cx="19" cy="25" r="1.6" fill="#8a5a2b"/><path d="M14 29q3 2.2 6 0" stroke="#8a5a2b" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M40 6l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z" fill="#fff"/></svg>`;

function renderShelf() {
  shelfGrid.innerHTML = STORIES.map((s) => {
    const page = PAGE_BY_ID.get(s.pageId);
    const inner = page ? art.pictureInner(page, store.loadFills(page.id)) : '';
    return `<button type="button" class="card story-card" role="listitem" data-story="${esc(s.id)}" aria-label="${esc(s.title)}" title="${esc(s.title)}">
      <span class="card-pic"><svg viewBox="${esc(page ? page.viewBox || '0 0 600 600' : '0 0 600 600')}" aria-hidden="true" focusable="false">${inner}</svg></span>${MOON_BADGE}
      <span class="card-name">${esc(s.title)}</span></button>`;
  }).join('');
}
shelfGrid.addEventListener('click', (e) => {
  const card = e.target.closest('.story-card');
  if (!card) return;
  click();
  const id = card.dataset.story;
  // a history entry, so the phone's / browser's Back returns to the shelf
  try { history.pushState({ story: id }, '', '#play=' + id); } catch { /* ignore */ }
  openStory(id, { autoplay: true });
  if (S.armRecord) { S.armRecord = false; S.recordWhenLoaded = true; }
});

function show(screen) {
  S.screen = screen;
  body.dataset.screen = screen;
  $('#shelf').hidden = screen !== 'shelf';
  $('#player').hidden = screen !== 'player';
  $('#movies').hidden = screen !== 'movies';
  $('#movie-view').hidden = screen !== 'movie';
  body.classList.remove('calm');
  if (screen === 'player') requestAnimationFrame(sizeCanvas);
}

function goShelf() {
  leavePlayer(true);
  S.friend = friend();
  renderShelf();
  show('shelf');
  if (location.hash) {
    // undo our own history entry (Back then lands on the shelf, not on the story again)
    let ours = false;
    try { ours = !!(history.state && history.state.story); } catch { /* ignore */ }
    if (ours) { try { history.back(); } catch { setHash(''); } } else setHash('');
  }
}

function setHash(h) {
  if ((location.hash || '') === (h ? '#' + h : '')) return;
  try { history.replaceState(history.state, '', h ? '#' + h : location.pathname + location.search); } catch { /* file:// etc */ }
}

/* ------------------------------------------------------------------ */
/* Canvas size (devicePixelRatio aware; 960x540 while recording)        */
/* ------------------------------------------------------------------ */

function sizeCanvas() {
  let w, h;
  if (S.recording) { w = 960; h = 540; } else {
    const r = frameEl.getBoundingClientRect();
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    w = Math.round(clamp(r.width * dpr, 320, 2048));
    h = Math.round(w * 9 / 16);
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
    S.xfade = null;
    if (S.screen === 'player' && !S.playing) draw();
  }
}
try { new ResizeObserver(() => sizeCanvas()).observe(frameEl); } catch { addEventListener('resize', sizeCanvas); }

/* ------------------------------------------------------------------ */
/* Loading a story                                                      */
/* ------------------------------------------------------------------ */

async function buildAssets(story, page) {
  const fills = store.loadFills(page.id);
  const fr = friend();
  const outfit = store.loadOutfit();
  const picPx = clamp(Math.round(Math.max(screen.width || 1000, screen.height || 800) * Math.min(window.devicePixelRatio || 1, 2) * 0.9), 1000, 1600);
  const unit = picPx / 600;
  const actorKeys = new Map();
  for (const b of story.beats) for (const a of b.actors) actorKeys.set(a.regions.join('|'), a.regions);
  const [picture, doll, ...actorList] = await Promise.all([
    art.buildPicture(page, fills, DEFS, picPx),
    fr.character ? art.buildDoll(fr.character, outfit, catalogMod.ITEMS || [], catalogMod.LAYER_ORDER, 520) : Promise.resolve(null),
    ...[...actorKeys.values()].map((ids) => art.buildActor(page, fills, DEFS, ids, unit)),
  ]);
  const actors = new Map();
  [...actorKeys.keys()].forEach((k, i) => { if (actorList[i]) actors.set(k, actorList[i]); });
  return { picture, doll, actors, fills, friend: fr, outfit, layers: new Map() };
}

/* Each beat with moving parts gets its picture split in depth (back / moving parts / what sits in front).
   Built lazily for the current and the next beat; others are dropped to keep memory small. */
function ensureLayers(i) {
  const story = S.story, A = S.assets;
  if (!story || !A || !A.picture || i < 0 || i >= story.beats.length) return;
  const beat = story.beats[i];
  if (!beat.actors.length || A.layers.has(i)) return;
  const entry = { data: null };
  A.layers.set(i, entry);
  const seq = S.loadSeq;
  art.buildBeatLayers(S.page, A.fills, DEFS, beat.actors.map((a) => a.regions), A.picture)
    .then((d) => { if (seq === S.loadSeq) { entry.data = d; if (!S.playing) draw(); } })
    .catch((err) => console.warn('[story] layers', err));
  for (const k of [...A.layers.keys()]) if (k !== i && k !== i + 1 && k !== S.beat && k !== S.beat + 1) A.layers.delete(k);
}

async function openStory(id, { autoplay = false } = {}) {
  const story = STORY_BY_ID.get(id);
  const page = story && PAGE_BY_ID.get(story.pageId);
  if (!story || !page) { goShelf(); return; }
  leavePlayer(false);
  body.classList.remove('arm-record');
  S.story = story; S.page = page; S.friend = friend();
  S.loaded = false; S.assets = null; S.ended = false; S.started = false;
  S.T = 0; S.A = 0; S.beat = -1; S.fx.clear(); S.taps = [];
  S.dollPlan = planDoll(story);
  endPanel.hidden = true;
  bigPlay.hidden = true;
  captionEl.textContent = '';
  show('player');
  setHash('play=' + story.id);
  sizeCanvas();
  const seq = ++S.loadSeq;
  if (autoplay) unlockAudio();
  const assets = await buildAssets(story, page).catch((err) => { console.warn('[story] assets', err); return null; });
  if (seq !== S.loadSeq) return;
  S.assets = assets || { picture: null, doll: null, actors: new Map() };
  S.loaded = true;
  enterBeat(0, { silent: true });
  draw();
  if (S.recordWhenLoaded) { S.recordWhenLoaded = false; if (canRecord) { startRecording(); return; } }
  if (autoplay) start(); else { setPlaying(false); bigPlay.hidden = false; }
}

function leavePlayer(saveRecording) {
  S.loadSeq++;
  if (S.recording) stopRecording(saveRecording);
  stopSpeech();
  stopMusic(0.6);
  S.playing = false;
  S.story = null;
  S.loaded = false;
}

/* ------------------------------------------------------------------ */
/* Playback clock                                                       */
/* ------------------------------------------------------------------ */

function setPlaying(on) {
  S.playing = on;
  btn.play.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
  bigPlay.hidden = on || S.ended || !S.loaded;
  if (!on) body.classList.remove('calm');
}

function start() {
  if (!S.loaded) return;
  S.T = 0; S.A = 0; S.ended = false; S.endT = 0; S.hold = 0; S.beat = -1;
  S.fx.clear();
  endPanel.hidden = true;
  S.started = true;
  setPlaying(true);
  enterBeat(0);
  startMusic();
}

function pause() {
  if (!S.playing) return;
  setPlaying(false);
  stopSpeech();
  try { S.recording && S.recording.rec.state === 'recording' && S.recording.rec.pause(); } catch { /* ignore */ }
  try { audio.ctx && audio.ctx.suspend(); } catch { /* ignore */ }
}

function resume() {
  if (!S.loaded) return;
  if (!S.started || S.ended) { start(); return; }
  unlockAudio();
  setPlaying(true);
  try { audio.ctx && audio.ctx.resume(); } catch { /* ignore */ }
  try { S.recording && S.recording.rec.state === 'paused' && S.recording.rec.resume(); } catch { /* ignore */ }
  if (!audio.lullaby) startMusic();
  speakFrom(S.beat, Math.max(0, S.wordIdx));
}

function beatAt(T) {
  const beats = S.story.beats;
  for (let i = beats.length - 1; i >= 0; i--) if (T >= beats[i].start) return i;
  return 0;
}

function tick(dt) {
  const story = S.story;
  if (!story || !S.loaded || !S.playing) return;
  S.A += dt;
  if (S.T < story.total) {
    const i = beatAt(S.T);
    const b = story.beats[i];
    const end = b.start + b.secs;
    const speaking = S.speech.on && S.speech.started && S.speech.beat === i;
    if (S.T + dt >= end && speaking && S.hold < 4 && !S.recording) { S.hold += dt; S.T = end - 0.0005; }
    else S.T = Math.min(S.T + dt, story.total + 10);
    const j = beatAt(S.T);
    if (S.T >= story.total) { onStoryEnd(); }
    else if (j !== S.beat) enterBeat(j);
  } else {
    S.T += dt;
  }
  if (S.T >= story.total) {
    S.endT = S.T - story.total;
    if (S.endT > 3.4 && !S.ended) finish();
  }
  updateEffects(dt);
  if (S.recording && !S.recording.thumb && performance.now() - S.recording.startedAt > 2600) S.recording.thumb = makeThumb();
}

function enterBeat(i, { silent = false } = {}) {
  const story = S.story;
  const b = story.beats[i];
  const prev = S.beat;
  S.beat = i;
  S.hold = 0;
  setEffects(b.effects, i === 0 || silent);
  ensureLayers(i);
  ensureLayers(i + 1);
  setCaption(sayFriend(b.text, S.friend.name));
  if (reducedMotion() && prev >= 0 && prev !== i && canvas.width > 1) snapshotForFade();
  if (!silent) {
    speakFrom(i, 0);
    if (i > 0) chime(i === story.beats.length - 1 ? 'sleep' : 'page');
  }
}

function onStoryEnd() {
  stopSpeechSoon();
  if (audio.lullaby && !audio.fading) { audio.fading = true; safe(() => audio.lullaby.fadeOut(4)); }
}

function finish() {
  S.ended = true;
  setPlaying(false);
  bigPlay.hidden = true;
  endPanel.hidden = false;
  stopMusic(2);
  if (S.recording) stopRecording(true);
}

/* ------------------------------------------------------------------ */
/* Effects (from scenery.js, with fallbacks)                           */
/* ------------------------------------------------------------------ */

const SCENERY_NAMES = new Set(Array.isArray(sceneryMod.EFFECT_NAMES) ? sceneryMod.EFFECT_NAMES : []);
const SCENERY_LAYERS = sceneryMod.EFFECT_LAYERS && typeof sceneryMod.EFFECT_LAYERS === 'object' ? sceneryMod.EFFECT_LAYERS : {};
function makeEffect(name, seed, place) {
  if (typeof sceneryMod.createEffect === 'function' && (SCENERY_NAMES.size === 0 || SCENERY_NAMES.has(name))) {
    const fx = safe(sceneryMod.createEffect, name, { w: LW, h: LH, seed, sky: S.story.sky, prefersReduced: reducedMotion(), ...place });
    if (fx && typeof fx.draw === 'function') { fx.scenery = true; return fx; }
  }
  return fallbackEffect(name, { w: LW, h: LH, seed });
}

/** Where the friend's head will be in beat i (zzz floats up from there). */
function placeFor(i) {
  const p = S.dollPlan[i];
  if (!p || p.kind === 'hide' || p.at === 'hidden') return {};
  const stX = p.out ? p.toX : p.toX ?? p.x;
  const cam = S.story.beats[i].camera;
  const F = dollFrame(stX, cam.zoom, cam.x, LH * cam.zoom / VIEW_UNITS, p.sink);
  const lean = p.tilt * LEAN * F.dir;
  const hipY = F.feetY - (578 - 400) * F.d;
  const r = (400 - 40) * F.d;                       // hips -> top of the head
  return { at: p.at, x: F.x + Math.sin(lean) * r + F.dir * 18 * F.d, y: hipY - Math.cos(lean) * r - 10 * F.d };
}

function setEffects(names, instant) {
  for (const [name, e] of S.fx) if (!names.includes(name) && e.target !== 0) {
    e.target = 0;
    if (e.fx.scenery && typeof e.fx.fadeOut === 'function') { safe(() => e.fx.fadeOut(1.2)); e.alpha = 1; e.selfFade = true; }
  }
  const seedBase = hash(S.story.id);
  const place = placeFor(S.beat);
  for (const name of names) {
    const e = S.fx.get(name);
    if (e && e.target === 1) continue;
    if (e && !e.selfFade) { e.target = 1; continue; }
    // zzz and bursts start at her; the moon keeps to the other side of the sky from her
    const opts = name === 'zzz' || name === 'sparkle-burst' ? place
      : name === 'moon' || name === 'moon-rise' ? { at: place.at === 'right' ? 'left' : 'right' } : {};
    const fx = makeEffect(name, seedBase + hash(name), opts);
    const far = (SCENERY_LAYERS[name] || (FAR_EFFECTS.has(name) ? 'far' : 'near')) === 'far';
    if (e) S.fx.set(name + '~' + S.beat, e);   // keep the old one fading out under another key
    S.fx.set(name, { fx, alpha: fx.scenery || instant ? 1 : 0, target: 1, far, name });
  }
}

function updateEffects(dt) {
  for (const [key, e] of S.fx) {
    if (!e.selfFade) e.alpha = e.target > e.alpha ? Math.min(e.target, e.alpha + dt / 1.4) : Math.max(e.target, e.alpha - dt / 1.2);
    try { e.fx.update && e.fx.update(dt); } catch (err) { console.warn('[story] effect', key, err); S.fx.delete(key); continue; }
    if ((e.alpha <= 0 && e.target === 0) || e.fx.done) S.fx.delete(key);
  }
  S.taps = S.taps.filter((t) => (t.age += dt) < 1.6);
}

/* ------------------------------------------------------------------ */
/* Camera                                                               */
/* ------------------------------------------------------------------ */

function cameraAt(T, A) {
  const story = S.story;
  const i = beatAt(Math.min(T, story.total - 0.001));
  const b = story.beats[i];
  const u = Math.min(T, story.total) - b.start;
  const to = b.camera;
  const rm = reducedMotion();
  const from = i > 0 ? { ...story.beats[i - 1].camera, zoom: story.beats[i - 1].camera.zoom * (1 + (rm ? 0 : PUSH)) }
    : { x: 300, y: 315, zoom: Math.max(0.92, to.zoom * 0.9) };
  const D = clamp(b.secs * 0.42, 1.6, 3.4);
  const e = rm ? 1 : easeInOut(u / D);
  const zoom = Math.exp(lerp(Math.log(from.zoom), Math.log(to.zoom), e)) * (1 + (rm ? 0 : PUSH * clamp(u / b.secs, 0, 1)));
  const drift = rm ? 0 : 1;
  return {
    x: lerp(from.x, to.x, e) + drift * (6 * Math.sin(A * 0.21) + 2.5 * Math.sin(A * 0.53 + 1)),
    y: lerp(from.y, to.y, e) + drift * (4 * Math.sin(A * 0.17 + 2)),
    zoom: zoom * (1 + drift * 0.008 * Math.sin(A * 0.12)),
  };
}

/* ------------------------------------------------------------------ */
/* Motions                                                              */
/* ------------------------------------------------------------------ */

function pictureMotion(kind, A, amp) {
  const s = Math.sin(A * TAU / 6), c = Math.sin(A * TAU / 8 + 1);
  switch (kind) {
    case 'breathe': return { dx: 0, dy: 0, rot: 0, sc: 1 + 0.008 * amp * s };
    case 'sway': return { dx: 0, dy: 0, rot: 0.010 * amp * s, sc: 1 };
    case 'bob': return { dx: 0, dy: 5 * amp * s, rot: 0, sc: 1 };
    case 'float': return { dx: 3 * amp * c, dy: 7 * amp * s, rot: 0.004 * amp * c, sc: 1 };
    case 'rock': return { dx: 0, dy: 0, rot: 0.02 * amp * Math.sin(A * TAU / 7), sc: 1 };
    default: return { dx: 0, dy: 0, rot: 0, sc: 1 };
  }
}

function actorMotion(move, A, amt) {
  const r = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, glow: 0 };
  const s = (hz, ph = 0) => Math.sin(A * TAU * hz + ph);
  switch (move) {
    case 'bob': r.dy = -6 * amt * (0.5 + 0.5 * s(0.35)); break;
    case 'sway': r.rot = 0.07 * amt * s(0.25); break;
    case 'wave': r.rot = 0.2 * amt * s(0.7); break;
    case 'spin': r.rot = A * 0.9 * amt; break;
    case 'wag': r.rot = 0.14 * amt * s(1.1); break;
    case 'flap': r.sx = 1 - 0.22 * amt * (0.5 + 0.5 * s(0.8)); break;
    case 'twinkle': { const k = 0.5 + 0.5 * s(0.6); r.sx = r.sy = 1 + 0.07 * amt * k; r.glow = k; break; }
    case 'pulse': r.sx = r.sy = 1 + 0.05 * amt * s(0.45); break;
    case 'float': r.dy = 8 * amt * s(0.22); r.dx = 3 * amt * s(0.15, 1); break;
    case 'nod': r.rot = 0.08 * amt * s(0.3); break;
    default: break;
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* The friend: where she is, what she does                              */
/* ------------------------------------------------------------------ */

function planDoll(story) {
  const plans = [];
  let prev = { vis: false, x: AT_X.left * LW, off: null, sink: 0, tilt: 0, eyes: 0 };
  for (const b of story.beats) {
    const spec = b.doll || (prev.vis ? { at: prev.at, move: 'idle' } : { at: 'hidden', move: 'idle' });
    const p = { move: spec.move, at: spec.at, prev, secs: b.secs };
    let end;
    if (spec.at === 'hidden') {
      p.kind = 'hide'; p.x = prev.x;
      end = { vis: false, x: prev.x, off: prev.off, at: prev.at };
    } else {
      const tx = AT_X[spec.at] * LW;
      if (spec.move === 'walk-in' || (!prev.vis && prev.off)) {
        const side = spec.move === 'walk-in' ? (spec.at === 'right' ? 'R' : 'L') : prev.off;
        p.kind = 'walk'; p.fromX = (side === 'R' ? OFF_R : OFF_L) * LW; p.toX = tx; p.delay = 0.3; p.dur = clamp(b.secs * 0.45, 2.2, 3.6);
      } else if (!prev.vis) { p.kind = 'fade'; p.toX = tx; p.dur = 1; p.delay = 0; }
      else if (Math.abs(prev.x - tx) > 1) { p.kind = 'walk'; p.fromX = prev.x; p.toX = tx; p.delay = 0.2; p.dur = clamp(Math.abs(prev.x - tx) / 260, 1.6, 3.2); }
      else { p.kind = 'stay'; p.toX = tx; p.dur = 0; p.delay = 0; }
      if (spec.move === 'walk-out') {
        const side = tx > LW / 2 ? 'R' : 'L';
        p.out = { toX: (side === 'R' ? OFF_R : OFF_L) * LW, start: Math.max(p.delay + p.dur + 0.4, b.secs - 3.6), dur: 3.2 };
        end = { vis: false, x: p.out.toX, off: side, at: spec.at };
      } else end = { vis: true, x: tx, off: null, at: spec.at };
    }
    p.sink = spec.move === 'sit' || spec.move === 'sleep' ? 1 : 0;
    p.tilt = spec.move === 'sleep' ? 1 : 0;
    p.eyes = spec.move === 'sleep' ? 1 : 0;
    end.sink = p.kind === 'hide' ? 0 : p.sink; end.tilt = p.kind === 'hide' ? 0 : p.tilt; end.eyes = end.tilt;
    plans.push(p);
    prev = end;
  }
  return plans;
}

function dollState(T, A) {
  const story = S.story;
  const i = beatAt(Math.min(T, story.total - 0.001));
  const b = story.beats[i];
  const u = Math.min(T, story.total) - b.start;
  const p = S.dollPlan[i];
  const rm = reducedMotion();
  const st = { x: p.toX ?? p.x, alpha: 1, walking: false, move: p.move, u, moveU: u, sink: 0, tilt: 0, eyes: 0, secs: b.secs };
  if (p.kind === 'hide') {
    st.x = p.x; st.alpha = p.prev.vis ? 1 - smooth(u / 0.9) : 0;
  } else if (p.kind === 'fade') {
    st.alpha = smooth(u / 1);
  } else if (p.kind === 'walk') {
    const k = (u - p.delay) / p.dur;
    if (rm) {
      const offStart = p.fromX < 0 || p.fromX > LW;
      st.x = p.toX; st.alpha = offStart ? smooth(u / 1) : 1;
    } else {
      st.x = lerp(p.fromX, p.toX, smooth(k));
      st.walking = k > 0 && k < 1;
    }
    st.moveU = u - p.delay - p.dur;
  }
  if (p.out && u > p.out.start) {
    const k = (u - p.out.start) / p.out.dur;
    if (rm) st.alpha *= 1 - smooth(k);
    else { st.x = lerp(st.x, p.out.toX, smooth(k)); st.walking = k < 1; }
    if (k >= 1) st.alpha = 0;
  }
  const ramp = smooth(u / 1.6);
  st.sink = lerp(p.prev.sink || 0, p.sink, ramp);
  st.tilt = lerp(p.prev.tilt || 0, p.tilt, smooth(u / 2.4));
  st.eyes = lerp(p.prev.eyes || 0, p.eyes, smooth((u - 0.6) / 1.8));
  return st;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                              */
/* ------------------------------------------------------------------ */

const farCanvas = art.makeCanvas(LW / 2, LH / 2);
const farCtx = farCanvas.getContext('2d');
let vignette = null;
let pictureGlow = null;

function skyFn(name) {
  const s = sceneryMod.SKIES && sceneryMod.SKIES[name];
  if (typeof s === 'function') return s;
  if (s && typeof s.draw === 'function') return (...a) => s.draw(...a);
  if (typeof sceneryMod.drawSky === 'function') return (c, w, h, t, cam) => sceneryMod.drawSky(c, name, w, h, t, cam);
  return fallbackSkies[name] || (fallbackSkies[name] = fallbackSky(name));
}
const fallbackSkies = {};

function getVignette() {
  if (vignette) return vignette;
  vignette = art.makeCanvas(LW / 2, LH / 2);
  const g = vignette.getContext('2d');
  const rg = g.createRadialGradient(LW / 4, LH / 4 * 0.95, LH * 0.16, LW / 4, LH / 4, LW * 0.31);
  rg.addColorStop(0, 'rgba(8,5,24,0)');
  rg.addColorStop(0.6, 'rgba(8,5,24,0.25)');
  rg.addColorStop(1, 'rgba(8,5,24,0.85)');
  g.fillStyle = rg;
  g.fillRect(0, 0, LW / 2, LH / 2);
  return vignette;
}

function getPictureGlow() {
  if (pictureGlow) return pictureGlow;
  const size = 240;
  pictureGlow = art.makeCanvas(size, size);
  const g = pictureGlow.getContext('2d');
  g.shadowColor = 'rgba(255, 214, 160, 1)';
  g.shadowBlur = 28;
  g.shadowOffsetX = size * 2;
  g.fillStyle = '#000';
  art.roundRect(g, 40 - size * 2, 40, size - 80, size - 80, 30);
  g.fill();
  return pictureGlow;
}

function lightAt(T) {
  const story = S.story;
  const p = clamp(T / story.total, 0, 1);
  const last = story.beats[story.beats.length - 1];
  const inLast = clamp((T - last.start) / last.secs, 0, 1);
  return {
    night: 0.12 + 0.3 * smooth(p * 1.15) + 0.25 * smooth(inLast),  // picture day -> moonlit night (colours stay clear)
    dusk: 0.16 * (1 - smooth(p * 1.6)),                            // warm dusk glow early on
    dim: 0.02 + 0.08 * smooth(p) + 0.24 * smooth(inLast),          // the scene dims, mostly at goodnight
    vig: 0.55 + 0.25 * smooth(p) + 0.15 * smooth(inLast),
  };
}


/** The day image with its night version blended in at `a`, cached and refreshed only when `a` moves (one draw per frame). */
function mixed(day, night, a) {
  if (!day) return null;
  if (!night || a < 0.01) return day;
  let m = mixCache.get(day);
  if (!m) { m = { c: art.makeCanvas(day.width, day.height), a: -1 }; mixCache.set(day, m); }
  if (Math.abs(m.a - a) > 0.012) {
    const g = m.c.getContext('2d');
    g.globalAlpha = 1;
    g.clearRect(0, 0, m.c.width, m.c.height);
    g.drawImage(day, 0, 0);
    g.globalAlpha = a;
    g.drawImage(night, 0, 0);
    m.a = a;
  }
  return m.c;
}
const mixCache = new WeakMap();

function draw() {
  const story = S.story;
  const bs = canvas.width / LW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0b0820';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!story) return;
  ctx.setTransform(bs, 0, 0, bs, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const T = S.T, A = S.A;
  const cam = cameraAt(T, A);
  const k = LH * cam.zoom / VIEW_UNITS;
  const light = lightAt(T);
  const i = beatAt(Math.min(T, story.total - 0.001));
  const beat = story.beats[i];
  const u = Math.min(T, story.total) - beat.start;
  const doll = S.assets && S.assets.doll ? dollState(T, A) : null;
  const dollHeadPos = doll ? { x: doll.x, y: LH * 0.97 - LH * 0.66 * (500 / 600) + doll.sink * LH * 0.1 } : null;
  const camFor = (parallax) => ({ x: cam.x, y: cam.y, zoom: cam.zoom, parallax, doll: dollHeadPos, w: LW, h: LH });

  // 1. sky
  try { skyFn(story.sky)(ctx, LW, LH, A, camFor(0.9)); } catch (err) { console.warn('[story] sky', err); fallbackSky('night')(ctx, LW, LH, A, camFor(0.15)); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(bs, 0, 0, bs, 0, 0);

  // 2. far effects, half resolution (soft focus)
  const far = [...S.fx.values()].filter((e) => e.far && e.alpha > 0.001);
  if (far.length) {
    farCtx.setTransform(1, 0, 0, 1, 0, 0);
    farCtx.clearRect(0, 0, farCanvas.width, farCanvas.height);
    farCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    for (const e of far) drawEffect(farCtx, e, A, camFor(1), 0.5);
    ctx.drawImage(farCanvas, 0, 0, LW, LH);
  }

  // 3. picture + actors, in page units
  const pic = S.assets && S.assets.picture;
  ctx.save();
  ctx.translate(LW / 2 - cam.x * k, LH / 2 - cam.y * k);
  ctx.scale(k, k);
  const pm = pictureMotion(beat.picture, A, reducedMotion() ? 0.3 : 1);
  ctx.translate(300 + pm.dx, 600 + pm.dy);
  ctx.rotate(pm.rot);
  ctx.scale(pm.sc, pm.sc);
  ctx.translate(-300, -600);
  const glow = getPictureGlow();
  ctx.globalAlpha = 0.16 + light.dusk * 0.8;
  ctx.drawImage(glow, -100, -100, 800, 800);
  ctx.globalAlpha = 1;
  const layers = S.assets && S.assets.layers.get(i);
  const L = layers && layers.data;
  if (L) {
    // split in depth: what is behind, each moving part, then what sits in front of it
    ctx.drawImage(mixed(L.back.day, L.back.night, light.night), 0, 0, 600, 600);
    const env = smooth(u / 1.1) * smooth((beat.secs - u) / 0.9);
    for (const ai of L.order) {
      drawActor(beat.actors[ai], env, A, light);
      for (const f of L.fronts) if (f.after === ai) ctx.drawImage(mixed(f.day, f.night, light.night), f.x, f.y, f.w, f.h);
    }
  } else if (pic) {
    ctx.drawImage(mixed(pic.day, pic.night, light.night), 0, 0, 600, 600);
  }
  ctx.restore();

  // 4. the night settles on the scene (the friend, our star, stays softly lit in front of it)
  ctx.setTransform(bs, 0, 0, bs, 0, 0);
  ctx.fillStyle = `rgba(10, 6, 30, ${light.dim})`;
  ctx.fillRect(0, 0, LW, LH);
  const dimFx = S.fx.get('dim');
  if (dimFx && dimFx.alpha > 0.001) drawEffect(ctx, dimFx, A, camFor(1), bs);

  // 5. the friend
  if (doll && doll.alpha > 0.001) drawDoll(doll, A, cam, k, light);

  // 6. near effects
  for (const e of S.fx.values()) if (!e.far && e.alpha > 0.001 && e !== dimFx) drawEffect(ctx, e, A, camFor(1), bs);
  drawTaps();

  // 6. light: dusk warmth, dimming, vignette
  ctx.setTransform(bs, 0, 0, bs, 0, 0);
  if (light.dusk > 0.005) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = light.dusk;
    ctx.drawImage(duskSprite(), 0, 0, LW, LH);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = light.vig;
  ctx.drawImage(getVignette(), 0, 0, LW, LH);
  ctx.globalAlpha = 1;

  // 7. the end: fade to a sleepy moon
  if (T > story.total) drawEnding(clamp((T - story.total) / 3, 0, 1), A);

  // 8. words on the film (only for movies)
  if (S.recording) drawCanvasCaption();

  // 9. reduced motion: cross-fade from the previous beat
  if (S.xfade) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = S.xfade.alpha;
    ctx.drawImage(S.xfade.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }
}

function drawActor(a, env, A, light) {
  const sprite = a && S.assets && S.assets.actors.get(a.regions.join('|'));
  if (!sprite) return;
  const m = actorMotion(a.move, A, a.amount * (reducedMotion() ? 0.3 : 1));
  ctx.save();
  ctx.translate(a.pivot[0] + m.dx * env, a.pivot[1] + m.dy * env);
  ctx.rotate(m.rot * env);
  ctx.scale(1 + (m.sx - 1) * env, 1 + (m.sy - 1) * env);
  ctx.translate(-a.pivot[0], -a.pivot[1]);
  if (m.glow && env > 0.01) {
    ctx.globalAlpha = env * 0.3 * m.glow;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(sprite.day, sprite.x - 4, sprite.y - 4, sprite.w + 8, sprite.h + 8);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
  ctx.drawImage(mixed(sprite.day, sprite.night, light.night), sprite.x, sprite.y, sprite.w, sprite.h);
  ctx.restore();
}

function drawEffect(c, e, A, cam, scale) {
  c.save();
  c.globalAlpha = e.alpha;
  try { e.fx.draw(c, A, cam); } catch (err) { console.warn('[story] effect draw', e.name, err); e.fx.done = true; }
  c.restore();
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
}

let sparkleSpr = null, moonSpr = null;
function sparkleSprite() {
  if (sparkleSpr) return sparkleSpr;
  sparkleSpr = art.makeCanvas(36, 36);
  const g = sparkleSpr.getContext('2d');
  const rg = g.createRadialGradient(18, 18, 0, 18, 18, 18);
  rg.addColorStop(0, 'rgba(255, 240, 200, 0.85)');
  rg.addColorStop(1, 'rgba(255, 240, 200, 0)');
  g.fillStyle = rg; g.fillRect(0, 0, 36, 36);
  return sparkleSpr;
}
/** A real crescent (disc minus a bite), with a sleepy smile, glow included. Drawn once. */
function moonSprite() {
  if (moonSpr) return moonSpr;
  const S2 = 320, c = S2 / 2;
  moonSpr = art.makeCanvas(S2, S2);
  const g = moonSpr.getContext('2d');
  const glow = g.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255, 226, 160, 0.35)');
  glow.addColorStop(1, 'rgba(255, 226, 160, 0)');
  const disc = art.makeCanvas(S2, S2), d = disc.getContext('2d');
  d.fillStyle = '#ffd98a';
  d.beginPath(); d.arc(c, c, 52, 0, TAU); d.fill();
  d.globalCompositeOperation = 'destination-out';
  d.beginPath(); d.arc(c + 30, c - 18, 46, 0, TAU); d.fill();
  d.globalCompositeOperation = 'source-over';
  d.strokeStyle = '#8a5a2b'; d.lineWidth = 3; d.lineCap = 'round';
  d.beginPath(); d.arc(c - 28, c + 8, 6, 0.15 * Math.PI, 0.85 * Math.PI); d.stroke();
  g.fillStyle = glow; g.fillRect(0, 0, S2, S2);
  g.drawImage(disc, 0, 0);
  return moonSpr;
}

function drawTaps() {
  const spr = sparkleSprite();
  for (const t of S.taps) {
    ctx.globalAlpha = Math.max(0, 1 - t.age / 1.6);
    for (let n = 0; n < 7; n++) {
      const ang = n / 7 * TAU + t.seed, r = 8 + t.age * 46;
      ctx.drawImage(spr, t.x + Math.cos(ang) * r - 9, t.y + Math.sin(ang) * r - t.age * 10 - 9, 18, 18);
    }
  }
  ctx.globalAlpha = 1;
}

function drawEnding(k, A) {
  ctx.fillStyle = `rgba(6, 4, 20, ${0.82 * smooth(k)})`;
  ctx.fillRect(0, 0, LW, LH);
  const a = smooth((k - 0.3) / 0.7);
  if (a <= 0) return;
  // high in the sky, above the end buttons
  const x = LW / 2, y = LH * 0.3 + Math.sin(A * 0.8) * 3;
  ctx.globalAlpha = a;
  ctx.drawImage(moonSprite(), x - 160, y - 160, 320, 320);
  ctx.globalAlpha = 1;
}

/* the dressed friend */
/** Where the friend stands for a camera: x, feet line, height. In close-ups she steps a little aside and is a bit smaller. */
function dollFrame(stX, zoom, camX, k, sink) {
  const out = smooth((zoom - 1.25) / 0.6);
  const side = stX < LW * 0.4 ? -1 : stX > LW * 0.6 ? 1 : 0;
  const H = LH * 0.66 * (1 + (zoom - 1) * 0.07) * (1 - 0.1 * out * Math.abs(side));
  const x = stX + side * out * LW * 0.04 - (camX - 300) * k * 0.05;
  return { x, H, d: H / 600, feetY: LH * 0.975 + sink * H * 0.06, dir: x < LW / 2 ? 1 : -1 };
}
const LEAN = 0.24;   // how far she leans back on her cloud when asleep (radians)

function drawDoll(st, A, cam, k, light) {
  const D = S.assets.doll;
  const rm = reducedMotion();
  const F = dollFrame(st.x, cam.zoom, cam.x, k, st.sink);
  const H = F.H, d = F.d;
  let x = F.x;
  const feetY = F.feetY;
  let rot = 0, sx = 1, sy = 1, dy = 0;
  const mu = st.moveU;
  const breathe = Math.sin(A * TAU / (st.move === 'sleep' ? 5.2 : 3.8));
  sy *= 1 + (st.move === 'sleep' ? 0.012 : 0.008) * breathe;
  sx *= 1 - 0.003 * breathe;
  let eyes = st.eyes, mouth = 0, wave = 0;
  if (st.walking) {
    const ph = A * TAU * 1.1;
    dy -= Math.abs(Math.sin(ph)) * 7;
    rot += 0.035 * Math.sin(ph);
  } else if (mu > 0) {
    const ramp = smooth(mu / 0.8) * smooth((st.secs - st.u) / 0.8);
    const amp = rm ? 0.25 : 1;
    switch (st.move) {
      case 'dance': {
        const ph = mu * TAU * 0.5;
        rot += 0.075 * amp * Math.sin(ph) * ramp;
        dy -= Math.abs(Math.sin(ph)) * 10 * amp * ramp;
        x += 10 * amp * Math.sin(ph / 2) * ramp;
        break;
      }
      case 'twirl': {
        if (!rm) {
          const cyc = mu % 4.5;
          const p = smooth(cyc / 2.4);
          // a turn, never squashed to a sliver: |scaleX| stays >= 0.4, with a little sway to sell the spin
          const c = Math.cos(p * TAU) * ramp + (1 - ramp);
          sx *= Math.sign(c || 1) * Math.max(0.4, Math.abs(c));
          rot += 0.05 * Math.sin(p * TAU) * ramp;
          dy -= Math.sin(p * Math.PI) * 8 * ramp;
        } else rot += 0.03 * Math.sin(mu * 1.5);
        break;
      }
      case 'wave': wave = smooth(mu / 0.7) * smooth((st.secs - st.u) / 0.7); break;
      case 'yawn': {
        const y = clamp((mu - 0.4) / 2.8, 0, 1);
        const yk = Math.sin(y * Math.PI);
        mouth = yk; eyes = Math.max(eyes, 0.75 * yk, y >= 1 ? 0.25 : 0);
        sy *= 1 + 0.025 * yk;
        break;
      }
      case 'sleep': rot += 0; break;
      default: break;
    }
  }
  rot += st.tilt * LEAN * F.dir;
  // blink (not with sunglasses)
  if (!D.glasses) {
    const ph = (A + 1.3) % 4.4;
    if (ph < 0.18) eyes = Math.max(eyes, Math.sin(ph / 0.18 * Math.PI));
  }
  // a fluffy cloud to sit and sleep on, BEHIND her (her outfit stays in view)
  if (st.sink > 0.01) drawCushion(x + F.dir * H * 0.05 * st.tilt, feetY, H, st.sink * st.alpha, A);
  // soft spotlight + shadow (cached sprites)
  ctx.save();
  ctx.globalAlpha = st.alpha;
  ctx.drawImage(spotSprite(), x - H * 0.6, feetY - H * 1.05, H * 1.2, H * 1.2);
  ctx.fillStyle = 'rgba(6, 4, 20, 0.35)';
  ctx.beginPath(); ctx.ellipse(x, LH * 0.975 - 2, H * 0.14 * (1 + dy / 200), H * 0.025, 0, 0, TAU); ctx.fill();

  ctx.translate(x, feetY + dy);
  // sleep tilt about the hips
  const hipY = -(578 - 400) * d;
  ctx.translate(0, hipY); ctx.rotate(rot); ctx.translate(0, -hipY);
  ctx.scale(sx * d, sy * d);
  ctx.translate(-150, -578);
  const nightA = light.night * 0.5;
  const pair = (img, night) => { if (img) ctx.drawImage(mixed(img, night, nightA), 0, 0, 300, 600); };
  if (wave > 0 && D.lower && D.upper) {
    pair(D.lower, D.lowerNight);
    drawRaisedArm(D, wave, A);
    pair(D.upper, D.upperNight);
  } else pair(D.full, D.fullNight);
  if (eyes > 0.02 && !D.glasses) drawLids(D, eyes);
  if (mouth > 0.05) {
    ctx.fillStyle = '#a8395c'; ctx.strokeStyle = D.skin.line; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(150, 118, 4 + 2 * mouth, 3 + 6 * mouth, 0, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

let dusk = null;
function duskSprite() {
  if (dusk) return dusk;
  dusk = art.makeCanvas(LW / 4, LH / 4);
  const g = dusk.getContext('2d');
  const rg = g.createRadialGradient(LW * 0.85 / 4, LH * 0.05 / 4, 0, LW * 0.85 / 4, LH * 0.05 / 4, LW * 0.7 / 4);
  rg.addColorStop(0, 'rgba(255, 170, 120, 1)');
  rg.addColorStop(1, 'rgba(255, 170, 120, 0)');
  g.fillStyle = rg; g.fillRect(0, 0, dusk.width, dusk.height);
  return dusk;
}

let spot = null;
function spotSprite() {
  if (spot) return spot;
  spot = art.makeCanvas(128, 128);
  const g = spot.getContext('2d');
  const hg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  hg.addColorStop(0, 'rgba(255, 220, 180, 0.16)');
  hg.addColorStop(1, 'rgba(255, 220, 180, 0)');
  g.fillStyle = hg; g.fillRect(0, 0, 128, 128);
  return spot;
}

function drawRaisedArm(D, w, A) {
  const S0 = [195, 191];
  const deg = Math.PI / 180;
  const t1 = lerp(80, -28, w) * deg;
  const t2 = lerp(86, -72 + 16 * Math.sin(A * TAU * 0.8), w) * deg;
  const L1 = 68, L2 = 66;
  const E = [S0[0] + L1 * Math.cos(t1), S0[1] + L1 * Math.sin(t1)];
  const Hd = [E[0] + L2 * Math.cos(t2), E[1] + L2 * Math.sin(t2)];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(S0[0], S0[1]); ctx.lineTo(E[0], E[1]); ctx.lineTo(Hd[0], Hd[1]);
  ctx.strokeStyle = D.skin.line; ctx.lineWidth = 19; ctx.stroke();
  ctx.strokeStyle = D.skin.base; ctx.lineWidth = 15; ctx.stroke();
  ctx.save();
  ctx.translate(Hd[0], Hd[1]);
  ctx.rotate(t2 - Math.PI / 2);
  ctx.beginPath(); ctx.ellipse(0, 4, 9.5, 12, 0, 0, TAU);
  ctx.fillStyle = D.skin.base; ctx.fill();
  ctx.strokeStyle = D.skin.line; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function drawLids(D, c) {
  c = clamp(c, 0, 1);
  for (const cx of [133, 167]) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, 96.5, 12, 14, 0, 0, TAU); ctx.clip();
    const top = 82, bottom = top + 29 * c;
    ctx.fillStyle = D.skin.base;
    ctx.beginPath(); ctx.moveTo(cx - 14, top - 2); ctx.lineTo(cx + 14, top - 2); ctx.lineTo(cx + 14, bottom - 3);
    ctx.quadraticCurveTo(cx, bottom + 3, cx - 14, bottom - 3); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (c > 0.08) {
      const by = Math.min(82 + 29 * c, 108);
      ctx.strokeStyle = '#4a2a3a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 11, by - 3); ctx.quadraticCurveTo(cx, by + 3, cx + 11, by - 3); ctx.stroke();
      if (c > 0.85) {
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (const dx of [-7, 0, 7]) { ctx.moveTo(cx + dx, by + (dx ? -0.5 : 0.2) + 0.5); ctx.lineTo(cx + dx * 1.25, by + 5); }
        ctx.stroke();
      }
    }
  }
}

function drawCushion(x, feetY, H, a, A) {
  const w = H * 0.34, h = H * 0.16;
  const cy = feetY - H * 0.2 + Math.sin(A * 0.9) * 1.5;
  ctx.save();
  ctx.globalAlpha = smooth(a);
  ctx.drawImage(spotSprite(), x - w * 1.6, cy - w * 1.6, w * 3.2, w * 3.2);
  const lg = ctx.createLinearGradient(0, cy - h * 1.2, 0, cy + h * 1.2);
  lg.addColorStop(0, '#f8f2ff'); lg.addColorStop(1, '#b7a7e4');
  ctx.fillStyle = lg;
  ctx.beginPath();
  const bumps = [[-0.85, 0.25, 0.5], [-0.45, -0.35, 0.62], [0.05, -0.6, 0.72], [0.5, -0.32, 0.62], [0.88, 0.25, 0.5]];
  for (const [bx, by, br] of bumps) { ctx.moveTo(x + bx * w + br * h * 1.6, cy + by * h); ctx.arc(x + bx * w, cy + by * h, br * h * 1.6, 0, TAU); }
  ctx.rect(x - w * 0.88, cy, w * 1.76, h * 1.05);
  ctx.fill();
  ctx.restore();
}

/* captions drawn onto the film while recording */
function drawCanvasCaption() {
  if (!S.words.length || S.T > S.story.total) return;
  const bs = canvas.width / LW;
  ctx.setTransform(bs, 0, 0, bs, 0, 0);
  ctx.font = '700 24px ui-rounded, "Nunito", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const maxW = 760, space = ctx.measureText(' ').width;
  const lines = [[]];
  let lw = 0;
  S.words.forEach((w, idx) => {
    const ww = ctx.measureText(w).width;
    if (lw + ww > maxW && lines[lines.length - 1].length) { lines.push([]); lw = 0; }
    lines[lines.length - 1].push({ w, ww, idx });
    lw += ww + space;
  });
  const lh = 32, boxH = lines.length * lh + 18;
  const widths = lines.map((l) => l.reduce((s, o) => s + o.ww, 0) + space * (l.length - 1));
  const boxW = Math.max(...widths) + 36;
  const top = LH - boxH - 16;
  ctx.fillStyle = 'rgba(20, 14, 48, 0.62)';
  art.roundRect(ctx, (LW - boxW) / 2, top, boxW, boxH, 18); ctx.fill();
  lines.forEach((l, li) => {
    let xx = (LW - widths[li]) / 2;
    for (const o of l) {
      ctx.fillStyle = o.idx === S.wordIdx ? '#ffd98a' : o.idx < S.wordIdx ? 'rgba(255,244,220,0.95)' : 'rgba(255,244,220,0.62)';
      ctx.fillText(o.w, xx, top + 9 + lh / 2 + li * lh);
      xx += o.ww + space;
    }
  });
}

function snapshotForFade() {
  try {
    const c = art.makeCanvas(canvas.width, canvas.height);
    c.getContext('2d').drawImage(canvas, 0, 0);
    S.xfade = { canvas: c, alpha: 1 };
  } catch { S.xfade = null; }
}

/* ------------------------------------------------------------------ */
/* Captions (DOM) with word-by-word highlight                           */
/* ------------------------------------------------------------------ */

function setCaption(text) {
  S.words = String(text).split(/\s+/).filter(Boolean);
  S.wordIdx = -1;
  // reading-time weights, worked out once per beat
  let acc = 0;
  const w = S.words.map((x) => x.length + 2 + (/[.,!?;:]$/.test(x) ? 4 : 0));
  const total = w.reduce((a, b) => a + b, 0) || 1;
  S.wordEnds = w.map((v) => (acc += v) / total);
  S.wordTotal = total;
  captionEl.innerHTML = S.words.map((w, i) => `<span class="w" data-i="${i}">${esc(w)}</span>`).join(' ');
  S.speech.boundary = false;
}

function estimateWord(u, secs) {
  const ends = S.wordEnds;
  if (!S.words.length || !ends) return -1;
  const speakSecs = clamp(S.wordTotal / 13.5, 1.2, Math.max(1.2, secs - 1));
  const p = (u - 0.35) / speakSecs;
  if (p < 0) return -1;
  for (let i = 0; i < ends.length; i++) if (p < ends[i]) return i;
  return S.words.length;
}

function updateCaption() {
  if (!S.story || S.beat < 0) return;
  const b = S.story.beats[S.beat];
  let idx;
  if (S.speech.boundary && S.speech.beat === S.beat) idx = S.speech.idx;
  else idx = estimateWord(Math.min(S.T, S.story.total) - b.start, b.secs);
  if (S.T >= S.story.total) idx = S.words.length;
  if (idx === S.wordIdx) return;
  S.wordIdx = idx;
  for (const el of captionEl.children) {
    const n = +el.dataset.i;
    el.classList.toggle('now', n === idx);
    el.classList.toggle('said', n < idx);
  }
}

/* ------------------------------------------------------------------ */
/* Read aloud (speechSynthesis)                                         */
/* ------------------------------------------------------------------ */

const synth = (() => { try { return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null; } catch { return null; } })();
if (!synth) btn.read.hidden = true;
let voice = null;
function pickVoice() {
  if (!synth) return;
  try {
    const vs = synth.getVoices().filter((v) => /^en/i.test(v.lang));
    const pref = [/samantha/i, /karen/i, /moira/i, /serena/i, /female/i, /zira/i, /aria/i, /jenny/i, /libby/i, /google uk english female/i, /google us english/i];
    voice = null;
    for (const re of pref) { voice = vs.find((v) => re.test(v.name)); if (voice) break; }
    voice = voice || vs.find((v) => v.localService) || vs[0] || null;
  } catch { voice = null; }
}
if (synth) { pickVoice(); try { synth.addEventListener('voiceschanged', pickVoice); } catch { /* old Safari */ } }

function stopSpeech() {
  S.speech.on = false; S.speech.started = false;
  try { synth && synth.cancel(); } catch { /* ignore */ }
}
function stopSpeechSoon() { /* let the goodnight line finish on its own */ }

function speakFrom(beatIdx, fromWord) {
  stopSpeech();
  if (!synth || !S.readAloud || S.muted || !S.playing || !S.story || S.T >= S.story.total) return;
  const words = S.words.slice(fromWord);
  if (!words.length) return;
  const text = words.join(' ');
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.85; u.pitch = 1.05; u.volume = 0.9;
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB';
    const offsets = [];
    let o = 0;
    for (const w of words) { offsets.push(o); o += w.length + 1; }
    const sp = S.speech;
    sp.on = true; sp.started = false; sp.beat = beatIdx;
    u.onstart = () => { if (sp.beat === beatIdx) sp.started = true; };
    u.onboundary = (e) => {
      if (sp.beat !== beatIdx || (e.name && e.name !== 'word')) return;
      let wi = 0;
      while (wi + 1 < offsets.length && offsets[wi + 1] <= e.charIndex) wi++;
      sp.boundary = true; sp.idx = fromWord + wi;
    };
    u.onend = u.onerror = () => { if (sp.beat === beatIdx) { sp.on = false; sp.started = false; } };
    synth.speak(u);
  } catch { S.speech.on = false; }
}

/* ------------------------------------------------------------------ */
/* Music (lullaby.js) and sound                                         */
/* ------------------------------------------------------------------ */

const audio = { ctx: null, bus: null, out: null, lullaby: null, fading: false };

function unlockAudio() {
  if (audio.ctx) { try { audio.ctx.state !== 'running' && audio.ctx.resume(); } catch { /* ignore */ } return audio.ctx; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio.ctx = new AC();
    audio.bus = audio.ctx.createGain();
    audio.bus.gain.value = 1;
    audio.out = audio.ctx.createGain();
    audio.out.gain.value = S.muted ? 0 : 1;
    audio.bus.connect(audio.out);
    audio.out.connect(audio.ctx.destination);
    if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
  } catch { audio.ctx = null; }
  return audio.ctx;
}

function startMusic() {
  stopMusic(0);
  if (!audio.ctx || typeof lullabyMod.createLullaby !== 'function' || !S.story) return;
  audio.fading = false;
  audio.lullaby = safe(lullabyMod.createLullaby, audio.ctx, audio.bus, { style: S.story.music, seed: hash(S.story.id) % 100000 }) || null;
  safe(() => audio.lullaby && audio.lullaby.start());
}

function stopMusic(fade = 0) {
  const l = audio.lullaby;
  audio.lullaby = null;
  if (!l) return;
  if (fade > 0 && typeof l.fadeOut === 'function') safe(() => Promise.resolve(l.fadeOut(fade)).catch(() => {}));
  else safe(() => l.stop());
}

function chime(kind) {
  if (!audio.ctx || typeof lullabyMod.chime !== 'function') return;
  safe(lullabyMod.chime, audio.ctx, audio.bus, kind);
}

function applyMute() {
  btn.sound.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
  try { audio.out && audio.out.gain.setTargetAtTime(S.muted ? 0 : 1, audio.ctx.currentTime, 0.08); } catch { /* ignore */ }
  if (S.muted) stopSpeech();
}

function setMuted(m) {
  S.muted = !!m;
  if (typeof fxMod.setMuted === 'function') safe(fxMod.setMuted, S.muted);
  else store.writeString(MUTE_KEY, S.muted ? '1' : '0');
  applyMute();
}
addEventListener('storage', (e) => {
  if (e.key === null || e.key === MUTE_KEY) { S.muted = store.readString(MUTE_KEY) === '1'; applyMute(); }
});

function applyRead() {
  btn.read.setAttribute('aria-pressed', S.readAloud ? 'true' : 'false');
  btn.read.setAttribute('aria-label', S.readAloud ? 'Read aloud: on' : 'Read aloud: off');
}

/* ------------------------------------------------------------------ */
/* Make a movie: canvas.captureStream + music -> MediaRecorder -> IDB    */
/* ------------------------------------------------------------------ */

function pickMime() {
  const list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
  try { for (const m of list) if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignore */ }
  return '';
}

function startRecording() {
  if (!canRecord || !S.story || !S.loaded || S.recording) return;
  unlockAudio();
  let rec, recDest = null;
  const mime = pickMime();
  S.recording = { placeholder: true };   // makes sizeCanvas pick 960x540
  sizeCanvas();
  try {
    const stream = canvas.captureStream(30);
    const tracks = [...stream.getVideoTracks()];
    if (audio.ctx && audio.ctx.createMediaStreamDestination) {
      recDest = audio.ctx.createMediaStreamDestination();
      audio.bus.connect(recDest);
      tracks.push(...recDest.stream.getAudioTracks());
    }
    rec = new MediaRecorder(new MediaStream(tracks), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
  } catch (err) {
    console.warn('[story] recording not possible', err);
    S.recording = null; sizeCanvas();
    try { recDest && audio.bus.disconnect(recDest); recDest.stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    canRecord = false;
    btn.record.hidden = true;
    return;
  }
  const r = { rec, stream: rec.stream, chunks: [], mime: (rec.mimeType || mime || 'video/webm').split(';')[0], recDest, story: S.story, startedAt: performance.now(), thumb: null };
  rec.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
  S.recording = r;
  btn.record.setAttribute('aria-pressed', 'true');
  btn.record.setAttribute('aria-label', 'Stop the movie');
  recDot.hidden = false;
  start();
  draw();
  try { rec.start(1000); } catch (err) { console.warn('[story] recorder', err); stopRecording(false); }
}

function makeThumb() {
  try {
    const c = art.makeCanvas(320, 180);
    c.getContext('2d').drawImage(canvas, 0, 0, 320, 180);
    return c.toDataURL('image/png');
  } catch { return ''; }
}

function stopRecording(save = true) {
  const r = S.recording;
  if (!r || !r.rec) { S.recording = null; return Promise.resolve(null); }
  if (!r.thumb) r.thumb = makeThumb();
  S.recording = null;
  btn.record.setAttribute('aria-pressed', 'false');
  btn.record.setAttribute('aria-label', 'Make a movie');
  recDot.hidden = true;
  sizeCanvas();
  const done = new Promise((resolve) => {
    r.rec.onstop = async () => {
      try { r.recDest && audio.bus.disconnect(r.recDest); } catch { /* ignore */ }
      // no live capture left behind: stop every track of the canvas and music streams
      for (const st of [r.stream, r.recDest && r.recDest.stream]) {
        try { st && st.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      }
      const blob = new Blob(r.chunks, { type: r.mime });
      if (!save || !blob.size) { resolve(null); return; }
      const fr = friend();
      const rec = {
        storyId: r.story.id, title: r.story.title, createdAt: Date.now(), thumb: r.thumb || '', blob, mime: r.mime,
        snapshot: { fills: store.loadFills(r.story.pageId), friend: fr.id, outfit: store.loadOutfit() },
      };
      let saved = await store.saveMovie(rec).catch(() => null);
      if (!saved) {
        // the device would not keep it: say so gently, keep it for this visit, and stop offering to record
        saved = { ...rec, id: 'mem-' + Date.now().toString(36), memory: true };
        S.memMovies.unshift(saved);
        S.memMovies.length = Math.min(S.memMovies.length, 3);
        canRecord = false;
        btn.record.hidden = true;
        toast('sad');
      }
      S.lastSaved = saved.id;
      resolve(saved);
    };
  });
  try {
    if (r.rec.state !== 'inactive') { try { r.rec.requestData(); } catch { /* ignore */ } r.rec.stop(); }
    else r.rec.onstop();
  } catch { /* ignore */ }
  S.savePromise = done;
  return done;
}

/* ------------------------------------------------------------------ */
/* My Movies                                                            */
/* ------------------------------------------------------------------ */

const EMPTY_MOVIES = `<div class="empty"><svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">
  <rect x="14" y="22" width="76" height="54" rx="12" fill="#ffb3d6" stroke="#fff4dc" stroke-width="4"/>
  <path d="M90 40l18-10v38l-18-10z" fill="#ffe7b0" stroke="#fff4dc" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="34" cy="49" r="9" fill="#ff6f8f"/>
  <path d="M100 6a10 10 0 1 0 8 15 8 8 0 1 1-8-15z" fill="#ffd98a"/></svg></div>
  <div class="empty-make"><button type="button" id="btn-make-movie" class="ctl round big" aria-label="Make a movie" title="Make a movie">
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="14" width="27" height="22" rx="6" fill="#ffb3d6" stroke="#4a2f6b" stroke-width="3"/>
    <path d="M32 21l10-6v20l-10-6z" fill="#ffe7b0" stroke="#4a2f6b" stroke-width="3" stroke-linejoin="round"/><circle cx="14" cy="25" r="4.4" fill="#ff5f7e"/></svg>
  </button></div>`;

async function openMovies() {
  leavePlayer(true);
  S.armRecord = false;
  body.classList.remove('arm-record');
  show('movies');
  setHash('');
  await (S.savePromise || Promise.resolve());
  const list = [...S.memMovies, ...await store.listMovies()];
  if (S.screen !== 'movies') return;
  moviesGrid.innerHTML = list.length ? list.map((m) => {
    const when = m.createdAt ? new Date(m.createdAt).toLocaleDateString() : '';
    return `<button type="button" class="card movie-card" role="listitem" data-movie="${esc(m.id)}" aria-label="${esc(m.title)}" title="${esc(m.title)} ${esc(when)}">
      <span class="card-pic">${m.thumb ? `<img src="${esc(m.thumb)}" alt="">` : ''}</span><span class="card-name">${esc(m.title)}</span></button>`;
  }).join('') : EMPTY_MOVIES;
  const make = $('#btn-make-movie', moviesGrid);
  if (make) make.hidden = !canRecord;
}
moviesGrid.addEventListener('click', (e) => {
  if (e.target.closest('#btn-make-movie')) {
    // pick a story next: it starts recording straight away
    click();
    S.armRecord = true;
    goShelf();
    body.classList.add('arm-record');
    return;
  }
  const card = e.target.closest('.movie-card');
  if (card) { click(); openMovie(card.dataset.movie); }
});

let movieUrl = null, movieRec = null;
async function openMovie(id) {
  const m = S.memMovies.find((x) => x.id === id) || await store.getMovie(id);
  if (!m || !m.blob) return;
  closeMovieUrl();
  movieRec = m;
  movieUrl = URL.createObjectURL(m.blob);
  show('movie');
  video.src = movieUrl;
  video.muted = S.muted;
  video.play().catch(() => {});
  btn.moviePlay.setAttribute('aria-pressed', 'true');
  disarmDelete();
}

/* grown-up delete: tap once to arm (the bin turns into a tick), tap again within 4 s to delete */
let deleteTimer = 0;
function disarmDelete() {
  clearTimeout(deleteTimer);
  btn.movieDelete.classList.remove('armed');
  btn.movieDelete.setAttribute('aria-label', 'Delete this movie (for grown-ups)');
}
btn.movieDelete.addEventListener('click', async () => {
  click();
  if (!movieRec) return;
  if (!btn.movieDelete.classList.contains('armed')) {
    btn.movieDelete.classList.add('armed');
    btn.movieDelete.setAttribute('aria-label', 'Tap again to delete this movie');
    deleteTimer = setTimeout(disarmDelete, 4000);
    return;
  }
  disarmDelete();
  const id = movieRec.id;
  S.memMovies = S.memMovies.filter((m) => m.id !== id);
  if (!movieRec.memory) await store.deleteMovie(id);
  closeMovieUrl();
  movieRec = null;
  openMovies();
});
function closeMovieUrl() {
  try { video.pause(); video.removeAttribute('src'); video.load(); } catch { /* ignore */ }
  if (movieUrl) { URL.revokeObjectURL(movieUrl); movieUrl = null; }
}
video.addEventListener('play', () => btn.moviePlay.setAttribute('aria-pressed', 'true'));
video.addEventListener('pause', () => btn.moviePlay.setAttribute('aria-pressed', 'false'));
video.addEventListener('ended', () => btn.moviePlay.setAttribute('aria-pressed', 'false'));

/* ------------------------------------------------------------------ */
/* Buttons and input                                                    */
/* ------------------------------------------------------------------ */

btn.home.addEventListener('click', async () => {
  click();
  stopSpeech();
  if (S.recording) {
    const saving = stopRecording(true);
    await Promise.race([saving, new Promise((r) => setTimeout(r, 2500))]);
  }
  setTimeout(() => { location.href = '../'; }, 60);
});
btn.back.addEventListener('click', () => { click(); goShelf(); });
btn.endShelf.addEventListener('click', () => { click(); goShelf(); });
btn.replay.addEventListener('click', () => { click(); unlockAudio(); start(); });
btn.play.addEventListener('click', () => { click(); unlockAudio(); S.playing ? pause() : resume(); });
bigPlay.addEventListener('click', () => { unlockAudio(); resume(); });
btn.read.addEventListener('click', () => {
  S.readAloud = !S.readAloud;
  store.writeString(READ_KEY, S.readAloud ? '1' : '0');
  applyRead();
  click();
  if (S.readAloud) speakFrom(S.beat, Math.max(0, S.wordIdx)); else stopSpeech();
});
btn.sound.addEventListener('click', () => {
  setMuted(!S.muted);
  click();
  unlockAudio();
  if (!S.muted && S.playing && S.readAloud) speakFrom(S.beat, Math.max(0, S.wordIdx));
});
btn.record.addEventListener('click', () => {
  click();
  if (S.recording) { stopRecording(true); pause(); }
  else startRecording();
});
btn.movies.addEventListener('click', () => { click(); openMovies(); });
btn.moviesBack.addEventListener('click', () => { click(); goShelf(); });
btn.movieClose.addEventListener('click', () => { click(); closeMovieUrl(); openMovies(); });
btn.moviePlay.addEventListener('click', () => {
  click();
  if (video.paused || video.ended) video.play().catch(() => {}); else video.pause();
});
btn.movieSave.addEventListener('click', () => {
  if (!movieRec || !movieRec.blob) return;
  try {
    const ext = /mp4/.test(movieRec.mime || '') ? 'mp4' : 'webm';
    const url = URL.createObjectURL(movieRec.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(movieRec.title || 'story').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date(movieRec.createdAt || Date.now()).toISOString().slice(0, 10)}.${ext}`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  } catch (err) { console.warn('[story] save', err); }
});

// a little twinkle where small fingers tap the film
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!S.story) return;
  const r = canvas.getBoundingClientRect();
  if (S.taps.length > 6) return;
  S.taps.push({ x: (e.clientX - r.left) / r.width * LW, y: (e.clientY - r.top) / r.height * LH, age: 0, seed: Math.random() * TAU });
  chime('twinkle');
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerdown', () => { S.lastInput = performance.now(); body.classList.remove('calm'); }, { capture: true });
// a hidden tab stops drawing: pause the story (and the movie recorder with it) rather than record a still frame
document.addEventListener('visibilitychange', () => { if (document.hidden && S.playing) pause(); });

// keyboard: Space = play/pause, Escape = back
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const onButton = e.target && e.target.closest && e.target.closest('button');
  if ((e.key === ' ' || e.code === 'Space') && !onButton) {
    if (S.screen === 'player' && S.loaded) { e.preventDefault(); unlockAudio(); S.playing ? pause() : resume(); }
    else if (S.screen === 'movie') { e.preventDefault(); btn.moviePlay.click(); }
  } else if (e.key === 'Escape') {
    if (S.screen === 'player' || S.screen === 'movies') { e.preventDefault(); goShelf(); }
    else if (S.screen === 'movie') { e.preventDefault(); closeMovieUrl(); openMovies(); }
  }
});

/* ------------------------------------------------------------------ */
/* The frame loop                                                       */
/* ------------------------------------------------------------------ */

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (S.screen === 'player' && S.story) {
    if (S.playing) tick(dt);
    if (S.xfade) { S.xfade.alpha -= dt / 0.9; if (S.xfade.alpha <= 0) S.xfade = null; }
    if (S.playing || S.xfade || S.taps.length || !S.loaded) {
      if (!S.playing && S.taps.length) updateEffects(0) || (S.taps = S.taps.filter((t) => (t.age += dt) < 1.6));
      draw();
    }
    updateCaption();
    if (S.playing && now - S.lastInput > 4000) body.classList.add('calm');
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ------------------------------------------------------------------ */
/* Test helper (read-only) + boot                                       */
/* ------------------------------------------------------------------ */

function seek(secs) {
  if (!S.story || !S.loaded) return false;
  const story = S.story;
  S.T = clamp(Number(secs) || 0, 0, story.total + 4);
  S.A = S.T;
  const i = beatAt(Math.min(S.T, story.total - 0.001));
  S.fx.clear();
  S.beat = -1;
  enterBeat(i, { silent: true });
  // let the effects settle as if they had been running
  const warm = Math.min(4, Math.min(S.T, story.total) - story.beats[i].start);
  for (let t = 0; t < warm; t += 1 / 30) updateEffects(1 / 30);
  S.xfade = null;
  S.ended = false;
  endPanel.hidden = true;
  draw();
  updateCaption();
  return true;
}

window.__story = Object.freeze({
  state: () => ({
    screen: S.screen, storyId: S.story ? S.story.id : null, loaded: S.loaded, playing: S.playing, ended: S.ended,
    time: S.T, duration: S.story ? S.story.total : 0, beat: S.beat, beatCount: S.story ? S.story.beats.length : 0,
    recording: !!S.recording, readAloud: S.readAloud, muted: S.muted, friend: S.friend.name, canRecord,
    hasDoll: !!(S.assets && S.assets.doll), hasPicture: !!(S.assets && S.assets.picture), lastSaved: S.lastSaved || null,
    effects: [...S.fx.keys()].filter((k) => !/[~#]/.test(k)), placeholder: S.story ? S.story.placeholder : false,
  }),
  seek,
  currentBeat: () => {
    if (!S.story || S.beat < 0) return null;
    const b = S.story.beats[S.beat];
    return { index: S.beat, start: b.start, secs: b.secs, text: sayFriend(b.text, S.friend.name), camera: { ...b.camera }, picture: b.picture,
      doll: b.doll ? { ...b.doll } : null, effects: [...b.effects], actors: b.actors.map((a) => ({ ...a, regions: [...a.regions] })) };
  },
  storyIds: () => STORIES.map((s) => s.id),
  stories: () => STORIES.map((s) => ({ id: s.id, pageId: s.pageId, title: s.title, duration: s.total, beats: s.beats.length })),
});

applyMute();
applyRead();
renderShelf();
function fromHash() {
  const m = /^#play=([\w-]+)/.exec(location.hash || '');
  if (m && STORY_BY_ID.has(m[1])) { if (!S.story || S.story.id !== m[1] || S.screen !== 'player') openStory(m[1], { autoplay: false }); }
  else if (S.screen === 'player' || /^#play=/.test(location.hash || '')) goShelf();
}
addEventListener('hashchange', fromHash);
addEventListener('popstate', fromHash);
if (/^#play=/.test(location.hash || '')) fromHash(); else show('shelf');
