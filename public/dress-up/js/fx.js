// fx.js: the "delight" layer. Owner: FE-3 (see docs/CONTRACT.md).
//
// Sparkles, poofs, confetti, doll hops, idle sway and tiny synthesized sounds.
// No audio files, no network. Everything is decorative: pointer-events none,
// aria-hidden, cleans itself up, and never throws into the game.
//
// Public API:
//   initFx({ stage, outfit, categories? }) -> { destroy() }
//   sparkleAt(x, y, opts?)   poofAt(x, y, opts?)   confetti(opts?)
//   playSound(name)          names: pick, drop, remove, pop, tada, click
//   setMuted(bool)  isMuted()
// Pure helpers (unit-testable in node, no DOM):
//   isFullOutfit, sparkleParticles, particleKeyframes, confettiPieces,
//   soundRecipe, recipeDuration, seededRandom, noteFreq, prefersReducedMotion

export const SOUND_NAMES = ["pick", "drop", "remove", "pop", "tada", "click"];
export const MUTE_KEY = "dressup.v1.muted";
export const IDLE_MS = 12000;
export const DEFAULT_CATEGORIES = ["dresses", "hats", "glasses", "necklaces", "shoes", "bags"];
export const CANDY = ["#ff5fa2", "#ff9ccf", "#ffd84d", "#8fd3ff", "#b69cff", "#7ee0b5", "#ffa86b"];

// Where each category sits on the doll (in the doll's 0 0 300 600 space), used
// when the worn item can't be measured (e.g. it was just taken off).
const ANCHORS = {
  dresses: [150, 320], hats: [150, 42], glasses: [150, 95], necklaces: [150, 192],
  shoes: [150, 562], bags: [216, 350],
};

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** Small deterministic PRNG (mulberry32). Returns () => [0, 1). */
export function seededRandom(seed = 1) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True when every category has something worn. `categories` = ids or {id} objects. */
export function isFullOutfit(worn, categories = DEFAULT_CATEGORIES) {
  if (!worn || typeof worn !== "object") return false;
  const ids = (categories || []).map((c) => (c && typeof c === "object" ? c.id : c)).filter(Boolean);
  if (ids.length === 0) return false;
  return ids.every((id) => typeof worn[id] === "string" && worn[id].length > 0);
}

/**
 * Describe n sparkle particles (pure data). Same seed -> same particles.
 * n is clamped to 10..16 unless opts.free is set.
 */
export function sparkleParticles(n = 12, seed = Date.now(), opts = {}) {
  const rand = seededRandom(seed);
  const count = opts.free ? Math.max(0, Math.round(n)) : Math.min(16, Math.max(10, Math.round(n) || 12));
  const shapes = opts.shapes || ["star", "heart", "dot", "twinkle"];
  const colors = opts.colors || CANDY;
  const power = opts.power || 1;
  const out = [];
  for (let i = 0; i < count; i++) {
    // even spread around the circle with jitter, so bursts always look round
    const angle = ((i + rand() * 0.8) / count) * Math.PI * 2;
    out.push({
      shape: shapes[Math.floor(rand() * shapes.length)],
      color: colors[Math.floor(rand() * colors.length)],
      angle,
      speed: (380 + rand() * 300) * power, // px/s
      size: Math.round(16 + rand() * 14), // px
      spin: Math.round((rand() - 0.5) * 540), // deg over the life
      duration: Math.round(800 + rand() * 400), // ms
      delay: Math.round(rand() * 70), // ms
      lift: 160 + rand() * 120, // extra upward kick, px/s
    });
  }
  return out;
}

/**
 * WAAPI keyframes for one particle: drag on the way out, then gravity pulls it down.
 * Positions are offsets from the origin; the element is centred with translate(-50%,-50%).
 */
export function particleKeyframes(p, steps = 10, gravity = 760, drag = 2.8) {
  const frames = [];
  const T = p.duration / 1000;
  const vx = Math.cos(p.angle) * p.speed;
  const vy = Math.sin(p.angle) * p.speed - (p.lift || 0);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const t = f * T;
    const k = (1 - Math.exp(-drag * t)) / drag;
    const x = vx * k;
    const y = vy * k + 0.5 * gravity * t * t * 0.6;
    const scale = f < 0.15 ? 0.3 + (f / 0.15) * 0.9 : 1.2 - f * 0.6;
    const opacity = f < 0.55 ? 1 : Math.max(0, 1 - (f - 0.55) / 0.45);
    frames.push({
      transform: `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(p.spin * f).toFixed(1)}deg) scale(${scale.toFixed(3)})`,
      opacity: Number(opacity.toFixed(3)),
      offset: Number(f.toFixed(4)),
    });
  }
  return frames;
}

/** Confetti pieces for a shower across `width` px (pure data). */
export function confettiPieces(n = 56, seed = Date.now(), width = 800) {
  const rand = seededRandom(seed);
  const shapes = ["rect", "rect", "dot", "star", "heart"];
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      shape: shapes[Math.floor(rand() * shapes.length)],
      color: CANDY[Math.floor(rand() * CANDY.length)],
      x: Math.round(((i + rand()) / n) * width),
      size: Math.round(9 + rand() * 9),
      sway: Math.round(20 + rand() * 40),
      spin: Math.round(180 + rand() * 540) * (rand() < 0.5 ? -1 : 1),
      duration: Math.round(1700 + rand() * 1000),
      delay: Math.round(rand() * 650),
      fall: 0.65 + rand() * 0.45, // fraction of the viewport height travelled
    });
  }
  return out;
}

/** Frequency of a note `semis` semitones from A4 (440 Hz). */
export function noteFreq(semis) {
  return 440 * Math.pow(2, semis / 12);
}
const C5 = noteFreq(3), E5 = noteFreq(7), G5 = noteFreq(10);
const C6 = noteFreq(15), E6 = noteFreq(19), G6 = noteFreq(22), A6 = noteFreq(24), C7 = noteFreq(27);

/**
 * The notes of a sound, as plain data: [{ type, freq, to?, start, dur, gain, tink? }].
 * `to` = glide target frequency, `tink` = add a quiet mallet overtone (xylophone-ish).
 */
export function soundRecipe(name) {
  switch (name) {
    case "pick": // little rising "bloop"
      return [
        { type: "sine", freq: 620, to: 990, start: 0, dur: 0.16, gain: 0.55 },
        { type: "sine", freq: A6, start: 0.06, dur: 0.14, gain: 0.18, tink: true },
      ];
    case "drop": // happy xylophone arpeggio up
      return [
        { type: "sine", freq: C6, start: 0, dur: 0.32, gain: 0.5, tink: true },
        { type: "sine", freq: E6, start: 0.07, dur: 0.32, gain: 0.45, tink: true },
        { type: "sine", freq: G6, start: 0.14, dur: 0.4, gain: 0.42, tink: true },
      ];
    case "shimmer": // extra twinkly glissando for a dress change (played with "drop")
      return [0, 1, 2, 3, 4].map((i) => ({
        type: "sine", freq: noteFreq(27 + i * 2), start: 0.12 + i * 0.05, dur: 0.2, gain: 0.12, tink: false,
      }));
    case "remove": // soft downward "fwoop"
      return [
        { type: "triangle", freq: 760, to: 380, start: 0, dur: 0.22, gain: 0.45 },
        { type: "sine", freq: E5, start: 0.05, dur: 0.2, gain: 0.15 },
      ];
    case "pop": // bubble pop
      return [
        { type: "sine", freq: 320, to: 980, start: 0, dur: 0.1, gain: 0.6 },
        { type: "sine", freq: C7, start: 0.05, dur: 0.12, gain: 0.14, tink: true },
      ];
    case "tada": // arpeggio up, then a sparkly chord
      return [
        { type: "triangle", freq: C5, start: 0, dur: 0.28, gain: 0.4, tink: true },
        { type: "triangle", freq: E5, start: 0.09, dur: 0.28, gain: 0.4, tink: true },
        { type: "triangle", freq: G5, start: 0.18, dur: 0.3, gain: 0.4, tink: true },
        { type: "sine", freq: C6, start: 0.3, dur: 0.8, gain: 0.34, tink: true },
        { type: "sine", freq: E6, start: 0.31, dur: 0.78, gain: 0.28 },
        { type: "sine", freq: G6, start: 0.32, dur: 0.76, gain: 0.26 },
        { type: "sine", freq: C7, start: 0.42, dur: 0.6, gain: 0.12, tink: true },
        { type: "sine", freq: noteFreq(31), start: 0.5, dur: 0.5, gain: 0.08 },
      ];
    case "click": // tiny wooden tick
      return [{ type: "triangle", freq: G6, start: 0, dur: 0.07, gain: 0.35, tink: true }];
    default:
      return [];
  }
}

/** Total length of a recipe in seconds. */
export function recipeDuration(recipe) {
  return recipe.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
}

export function prefersReducedMotion() {
  try {
    return !!(globalThis.matchMedia && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Sound (Web Audio, synthesized)                                      */
/* ------------------------------------------------------------------ */

const MASTER_GAIN = 0.2;
let audioCtx = null;
let master = null;
let audioBroken = false;
let gestureSeen = false;
let muted = readMuted();
const lastPlayed = {};

function readMuted() {
  try {
    return globalThis.localStorage ? globalThis.localStorage.getItem(MUTE_KEY) === "1" : false;
  } catch {
    return false;
  }
}

function hasGesture() {
  try {
    const ua = globalThis.navigator && globalThis.navigator.userActivation;
    if (ua && ua.hasBeenActive) return true;
  } catch { /* ignore */ }
  return gestureSeen;
}

function getAudio(create) {
  if (audioCtx || audioBroken || !create) return audioCtx;
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { audioBroken = true; return null; }
    audioCtx = new AC();
    const comp = audioCtx.createDynamicsCompressor ? audioCtx.createDynamicsCompressor() : null;
    master = audioCtx.createGain();
    master.gain.value = MASTER_GAIN;
    if (comp) {
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      master.connect(comp);
      comp.connect(audioCtx.destination);
    } else {
      master.connect(audioCtx.destination);
    }
  } catch {
    audioBroken = true;
    audioCtx = null;
  }
  return audioCtx;
}

/** Called from a real user gesture: create/resume the context (iOS needs this). */
function unlockAudio() {
  gestureSeen = true;
  const ctx = getAudio(true);
  if (!ctx) return;
  try {
    if (ctx.state !== "running" && ctx.resume) ctx.resume().catch(() => {});
    if (!unlockAudio.primed) {
      // iOS Safari: play one silent sample inside the gesture
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      unlockAudio.primed = true;
    }
  } catch { /* ignore */ }
}

function playNote(ctx, n, t0) {
  const start = t0 + n.start;
  const end = start + n.dur;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(n.gain, start + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  g.connect(master);
  const osc = ctx.createOscillator();
  osc.type = n.type || "sine";
  osc.frequency.setValueAtTime(n.freq, start);
  if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.dur * 0.7);
  osc.connect(g);
  osc.start(start);
  osc.stop(end + 0.02);
  if (n.tink) {
    // mallet overtone: 4x the pitch, quiet, dies fast -> xylophone/chime colour
    const g2 = ctx.createGain();
    const tEnd = start + Math.min(0.09, n.dur);
    g2.gain.setValueAtTime(0.0001, start);
    g2.gain.exponentialRampToValueAtTime(n.gain * 0.22, start + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0001, tEnd);
    g2.connect(master);
    const o2 = ctx.createOscillator();
    o2.type = "sine";
    o2.frequency.setValueAtTime(Math.min(n.freq * 4, 9000), start);
    o2.connect(g2);
    o2.start(start);
    o2.stop(tEnd + 0.02);
  }
}

/** Play one of the named sounds. Quiet, short, never throws. Returns true if scheduled. */
export function playSound(name) {
  try {
    if (muted) return false;
    const recipe = soundRecipe(name);
    if (!recipe.length) return false;
    const now = Date.now();
    if (lastPlayed[name] && now - lastPlayed[name] < 70) return false; // no machine-gun repeats
    const ctx = getAudio(hasGesture());
    if (!ctx || !master) return false;
    if (ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => {});
    lastPlayed[name] = now;
    const t0 = ctx.currentTime + 0.01;
    for (const n of recipe) playNote(ctx, n, t0);
    return true;
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = !!value;
  try {
    globalThis.localStorage && globalThis.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch { /* storage blocked: keep in memory */ }
  syncSoundButton();
  return muted;
}

function syncSoundButton() {
  try {
    const btn = globalThis.document && globalThis.document.getElementById("btn-sound");
    if (!btn) return;
    btn.setAttribute("aria-pressed", muted ? "true" : "false");
    btn.classList.toggle("is-muted", muted);
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* Visual effects                                                      */
/* ------------------------------------------------------------------ */

const STYLE_ID = "fx-styles";
const CSS = `
.fx-layer{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2147483000;contain:strict}
.fx-p{position:absolute;left:0;top:0;pointer-events:none;will-change:transform,opacity;line-height:0;
  filter:drop-shadow(0 0 3px rgba(255,255,255,.95)) drop-shadow(0 1px 2px rgba(180,80,140,.25))}
.fx-p svg{width:100%;height:100%;display:block;overflow:visible}
.fx-dot{border-radius:50%}
.fx-rect{border-radius:3px}
.fx-puff{border-radius:50%;filter:blur(1px);
  background:radial-gradient(circle at 35% 35%,#fff 0%,#fff 45%,rgba(236,226,255,.95) 70%,rgba(220,210,250,0) 100%)}
.fx-glow{border-radius:50%;filter:none;
  background:radial-gradient(circle,rgba(255,248,200,.95) 0%,rgba(255,182,217,.55) 40%,rgba(255,182,217,0) 70%)}
:where(#doll){transform-origin:50% 96%}
`;

const SHAPES = {
  star: (c) => `<svg viewBox="0 0 24 24"><path d="M12 2.2l2.8 6.1 6.6.7-4.9 4.5 1.4 6.6L12 16.8l-5.9 3.3 1.4-6.6L2.6 9l6.6-.7z" fill="${c}" stroke="${c}" stroke-width="2" stroke-linejoin="round"/><circle cx="10" cy="9.5" r="1.6" fill="#fff" opacity=".75"/></svg>`,
  heart: (c) => `<svg viewBox="0 0 24 24"><path d="M12 21c-1-.8-9.5-6.6-9.5-12.2C2.5 5.6 5 3.5 7.6 3.5c1.9 0 3.4 1 4.4 2.6 1-1.6 2.5-2.6 4.4-2.6 2.6 0 5.1 2.1 5.1 5.3C21.5 14.4 13 20.2 12 21z" fill="${c}"/><ellipse cx="7.6" cy="8" rx="1.8" ry="1.2" fill="#fff" opacity=".7"/></svg>`,
  twinkle: (c) => `<svg viewBox="0 0 24 24"><path d="M12 0C12.9 7.6 16.4 11.1 24 12 16.4 12.9 12.9 16.4 12 24 11.1 16.4 7.6 12.9 0 12 7.6 11.1 11.1 7.6 12 0z" fill="${c}"/></svg>`,
};

let layer = null;
let live = 0;
let fxSeed = 1;
const nextSeed = () => (fxSeed = (fxSeed * 1103515245 + 12345 + Date.now()) >>> 0);

function doc() {
  return globalThis.document || null;
}

function ensureStyles() {
  const d = doc();
  if (!d || d.getElementById(STYLE_ID)) return;
  const s = d.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  (d.head || d.documentElement).appendChild(s);
}

function getLayer() {
  const d = doc();
  if (!d || !d.body) return null;
  ensureStyles();
  if (!layer || !layer.isConnected) {
    layer = d.createElement("div");
    layer.className = "fx-layer";
    layer.setAttribute("aria-hidden", "true");
    d.body.appendChild(layer);
  }
  return layer;
}

function release(el) {
  if (el && el.parentNode) el.parentNode.removeChild(el);
  live = Math.max(0, live - 1);
  if (live === 0 && layer) {
    layer.remove();
    layer = null;
  }
}

/** Create one particle element at (x, y) and run keyframes on it; removes itself after. */
function spawn(x, y, cls, size, html, keyframes, timing) {
  const host = getLayer();
  if (!host) return null;
  const el = doc().createElement("div");
  el.className = "fx-p " + cls;
  el.style.width = el.style.height = size + "px";
  el.style.left = x + "px";
  el.style.top = y + "px";
  el.style.opacity = "0";
  if (html) el.innerHTML = html;
  host.appendChild(el);
  live++;
  let done = false;
  const finish = () => { if (!done) { done = true; release(el); } };
  const total = (timing.duration || 0) + (timing.delay || 0);
  try {
    if (typeof el.animate === "function") {
      const anim = el.animate(keyframes, { fill: "both", easing: "linear", ...timing });
      anim.onfinish = finish;
      anim.oncancel = finish;
    }
  } catch { /* fall through to the timer */ }
  setTimeout(finish, total + 250); // safety net: never leave anything behind
  return el;
}

function particleHtml(shape, color) {
  return SHAPES[shape] ? SHAPES[shape](color) : "";
}

function glowAt(x, y, size = 130, duration = 480) {
  spawn(x, y, "fx-glow", size, "", [
    { transform: "translate(-50%,-50%)", opacity: 0 },
    { transform: "translate(-50%,-50%)", opacity: 1, offset: 0.35 },
    { transform: "translate(-50%,-50%)", opacity: 0 },
  ], { duration });
}

/**
 * A burst of 10-16 sparkles (stars, hearts, dots) from a viewport point.
 * opts: { count, seed, power, colors, delay }
 */
export function sparkleAt(x, y, opts = {}) {
  try {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    if (prefersReducedMotion()) { glowAt(x, y); return 1; }
    const parts = sparkleParticles(opts.count || 13, opts.seed ?? nextSeed(), opts);
    for (const p of parts) {
      const isDot = p.shape === "dot";
      const size = isDot ? Math.round(p.size * 0.55) : p.size;
      const el = spawn(x, y, isDot ? "fx-dot" : "fx-shape", size, isDot ? "" : particleHtml(p.shape, p.color),
        particleKeyframes(p), { duration: p.duration, delay: p.delay + (opts.delay || 0) });
      if (el && isDot) el.style.background = p.color;
    }
    return parts.length;
  } catch {
    return 0;
  }
}

/** A ring of twinkles around a point, popping in one after another (dress "twirl" shimmer). */
export function shimmerAt(x, y, opts = {}) {
  try {
    if (prefersReducedMotion()) { glowAt(x, y, 220, 600); return 1; }
    const n = opts.count || 14;
    const rx = opts.rx || 90, ry = opts.ry || 130;
    const rand = seededRandom(opts.seed ?? nextSeed());
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry;
      const color = CANDY[Math.floor(rand() * CANDY.length)];
      const size = Math.round(14 + rand() * 10);
      const dx = Math.cos(a + Math.PI / 2) * 24, dy = Math.sin(a + Math.PI / 2) * 24;
      spawn(px, py, "fx-shape", size, particleHtml(i % 3 === 0 ? "star" : "twinkle", color), [
        { transform: "translate(-50%,-50%) scale(0) rotate(0deg)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1.25) rotate(90deg)", opacity: 1, offset: 0.35 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(0) rotate(200deg)`, opacity: 0 },
      ], { duration: 620, delay: i * 38, easing: "ease-out" });
    }
    return n;
  } catch {
    return 0;
  }
}

/** A small soft white cloud: a few puffs expanding and fading. */
export function poofAt(x, y, opts = {}) {
  try {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    if (prefersReducedMotion()) { glowAt(x, y, 100, 380); return 1; }
    const rand = seededRandom(opts.seed ?? nextSeed());
    const n = opts.count || 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.6;
      const d = 22 + rand() * 18;
      const size = Math.round(26 + rand() * 18);
      spawn(x, y, "fx-puff", size, "", [
        { transform: "translate(-50%,-50%) scale(.3)", opacity: 0.95 },
        { transform: `translate(-50%,-50%) translate(${(Math.cos(a) * d * 0.7).toFixed(1)}px,${(Math.sin(a) * d * 0.7).toFixed(1)}px) scale(1)`, opacity: 0.9, offset: 0.4 },
        { transform: `translate(-50%,-50%) translate(${(Math.cos(a) * d).toFixed(1)}px,${(Math.sin(a) * d - 10).toFixed(1)}px) scale(1.25)`, opacity: 0 },
      ], { duration: 460 + Math.round(rand() * 120), easing: "cubic-bezier(.2,.8,.3,1)" });
    }
    // a couple of tiny sparkles escaping the cloud
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 0.9;
      spawn(x, y, "fx-shape", 12, particleHtml("twinkle", "#c9b6ff"), [
        { transform: "translate(-50%,-50%) scale(.2)", opacity: 0 },
        { transform: `translate(-50%,-50%) translate(${Math.cos(a) * 30}px,${Math.sin(a) * 30}px) scale(1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(-50%,-50%) translate(${Math.cos(a) * 46}px,${Math.sin(a) * 46}px) scale(0)`, opacity: 0 },
      ], { duration: 520, delay: 60, easing: "ease-out" });
    }
    return n;
  } catch {
    return 0;
  }
}

/** Confetti shower from the top of the viewport. opts: { count, seed } */
export function confetti(opts = {}) {
  try {
    const W = globalThis.innerWidth || 800, H = globalThis.innerHeight || 600;
    if (prefersReducedMotion()) { glowAt(W / 2, H * 0.4, Math.min(W, H) * 0.8, 900); return 1; }
    const pieces = confettiPieces(opts.count || Math.round(Math.min(70, Math.max(36, W / 14))), opts.seed ?? nextSeed(), W);
    for (const p of pieces) {
      const fall = H * p.fall + 40;
      const frames = [];
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const y = -30 + fall * (f * (0.6 + 0.4 * f)); // speeds up a little
        const x = Math.sin(f * Math.PI * 2.5) * p.sway;
        frames.push({
          transform: `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${(p.spin * f).toFixed(0)}deg) rotateX(${(f * 720).toFixed(0)}deg)`,
          opacity: f < 0.75 ? 1 : Number((1 - (f - 0.75) / 0.25).toFixed(3)),
          offset: Number(f.toFixed(4)),
        });
      }
      const html = p.shape === "star" || p.shape === "heart" ? particleHtml(p.shape, p.color) : "";
      const el = spawn(p.x, 0, p.shape === "dot" ? "fx-dot" : p.shape === "rect" ? "fx-rect" : "fx-shape",
        p.size, html, frames, { duration: p.duration, delay: p.delay });
      if (el && (p.shape === "rect" || p.shape === "dot")) {
        el.style.background = p.color;
        if (p.shape === "rect") el.style.height = Math.round(p.size * 1.6) + "px";
      }
    }
    return pieces.length;
  } catch {
    return 0;
  }
}

/* ------------------------------------------------------------------ */
/* Doll moves                                                          */
/* ------------------------------------------------------------------ */

const MOVES = {
  hop: {
    frames: [
      { transform: "translateY(0) scale(1, 1)" },
      { transform: "translateY(0) scale(1.05, .94)", offset: 0.18 },
      { transform: "translateY(-14px) scale(.96, 1.05)", offset: 0.45 },
      { transform: "translateY(0) scale(1.04, .96)", offset: 0.72 },
      { transform: "translateY(0) scale(1, 1)" },
    ],
    timing: { duration: 520, easing: "ease-out" },
  },
  twirl: {
    frames: [
      { transform: "translateY(0) rotate(0deg) scale(1, 1)" },
      { transform: "translateY(0) rotate(0deg) scale(1.05, .94)", offset: 0.12 },
      { transform: "translateY(-16px) rotate(-3deg) scale(.9, 1.04)", offset: 0.35 },
      { transform: "translateY(-12px) rotate(3deg) scale(1.06, 1)", offset: 0.6 },
      { transform: "translateY(0) rotate(0deg) scale(1.03, .97)", offset: 0.82 },
      { transform: "translateY(0) rotate(0deg) scale(1, 1)" },
    ],
    timing: { duration: 760, easing: "ease-in-out" },
  },
  sway: {
    frames: [
      { transform: "rotate(0deg)" },
      { transform: "rotate(-2.2deg)", offset: 0.25 },
      { transform: "rotate(2.2deg)", offset: 0.6 },
      { transform: "rotate(0deg)" },
    ],
    timing: { duration: 2200, easing: "ease-in-out" },
  },
  bob: {
    frames: [
      { transform: "translateY(0) scale(1,1)" },
      { transform: "translateY(0) scale(1.02,.98)", offset: 0.3 },
      { transform: "translateY(-6px) scale(.99,1.02)", offset: 0.55 },
      { transform: "translateY(0) scale(1,1)" },
    ],
    timing: { duration: 600, easing: "ease-out" },
  },
  glow: {
    frames: [
      { filter: "drop-shadow(0 0 0 rgba(255,200,230,0))" },
      { filter: "drop-shadow(0 0 14px rgba(255,190,225,.95))", offset: 0.35 },
      { filter: "drop-shadow(0 0 0 rgba(255,200,230,0))" },
    ],
    timing: { duration: 600, easing: "ease-in-out" },
  },
};

/* ------------------------------------------------------------------ */
/* initFx: wiring                                                      */
/* ------------------------------------------------------------------ */

/**
 * Wire effects to the game. main.js: initFx({ stage, outfit }).
 * Optional `categories` (ids or {id}); defaults to the stage's .slot[data-slot] list.
 */
export function initFx({ stage, outfit, categories } = {}) {
  const d = doc();
  const noop = { destroy() {} };
  if (!d) return noop;
  ensureStyles();
  muted = readMuted();
  syncSoundButton();

  const cleanups = [];
  const timers = new Set();
  let dollAnim = null;
  let idleTimer = 0;
  let idleOn = false;
  let lastDrop = null;
  let lastDragout = null;
  let lastPointer = null;
  let destroyed = false;

  const stageEl = () => stage || d.getElementById("stage");
  const dollEl = () => (stageEl() && stageEl().querySelector("#doll")) || d.getElementById("doll");

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); if (!destroyed) safe(fn)(); }, ms);
    timers.add(id);
    return id;
  };
  const safe = (fn) => (...args) => { try { return fn(...args); } catch { /* effects never break the game */ } };
  const listen = (target, type, fn, options) => {
    const h = safe(fn);
    target.addEventListener(type, h, options);
    cleanups.push(() => target.removeEventListener(type, h, options));
  };

  function categoryIds() {
    if (categories && categories.length) return categories.map((c) => (typeof c === "object" ? c.id : c));
    const st = stageEl();
    const slots = st ? [...st.querySelectorAll(".slot[data-slot]")].map((s) => s.getAttribute("data-slot")) : [];
    return slots.length ? slots : DEFAULT_CATEGORIES;
  }

  /** Viewport point of a category on the doll: the worn item's centre, else its anchor. */
  function pointFor(category, preferItem = true) {
    const st = stageEl();
    if (preferItem && st) {
      const el = st.querySelector(`.slot[data-slot="${category}"] .worn-item`);
      const r = el && el.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        // keep the burst near the top of very tall items (gowns) so it reads as "on" the doll
        return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 140), w: r.width, h: r.height };
      }
    }
    const doll = dollEl();
    const a = ANCHORS[category] || [150, 300];
    try {
      if (doll && doll.createSVGPoint && doll.getScreenCTM && doll.getScreenCTM()) {
        const p = doll.createSVGPoint();
        p.x = a[0]; p.y = a[1];
        const q = p.matrixTransform(doll.getScreenCTM());
        return { x: q.x, y: q.y, w: 0, h: 0 };
      }
    } catch { /* fall back */ }
    return dollCentre();
  }

  function dollCentre() {
    const el = dollEl() || stageEl();
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }
    return { x: (globalThis.innerWidth || 800) / 2, y: (globalThis.innerHeight || 600) / 2, w: 0, h: 0 };
  }

  function moveDoll(name) {
    const doll = dollEl();
    if (!doll || typeof doll.animate !== "function") return;
    const reduced = prefersReducedMotion();
    const move = MOVES[reduced ? "glow" : name] || MOVES.hop;
    if (dollAnim) { try { dollAnim.cancel(); } catch { /* ignore */ } }
    try {
      // composite:add keeps any transform FE-1's CSS already put on the doll
      dollAnim = doll.animate(move.frames, { ...move.timing, composite: reduced ? "replace" : "add" });
    } catch {
      dollAnim = doll.animate(move.frames, move.timing);
    }
    const mine = dollAnim;
    mine.onfinish = () => { if (dollAnim === mine) dollAnim = null; };
  }

  // ---- full-outfit celebration (once per arrival at "full") ----
  let wasFull = false;
  try { wasFull = isFullOutfit(outfit && outfit.worn ? outfit.worn() : {}, categoryIds()); } catch { /* ignore */ }

  function checkFull(worn, celebrate) {
    const full = isFullOutfit(worn, categoryIds());
    if (full && !wasFull && celebrate) {
      later(() => {
        playSound("tada");
        confetti();
        const c = dollCentre();
        sparkleAt(c.x, c.y - (c.h || 0) * 0.3, { count: 16, power: 1.3 });
        later(() => moveDoll("twirl"), 120);
      }, 380);
    }
    wasFull = full;
  }

  // ---- outfit changes ----
  function onOutfit(worn, change = {}) {
    if (destroyed) return;
    const user = hasGesture(); // boot-time restore (no gesture yet) stays quiet
    const type = change.type;
    if (type === "wear") {
      // wait a frame: main.js renders the item, and drag.js may dispatch dressup:drop after wear()
      requestFrame(() => {
        if (destroyed) return;
        const drop = lastDrop && lastDrop.itemId === change.itemId && Date.now() - lastDrop.t < 800 ? lastDrop : null;
        lastDrop = null;
        const pt = drop && Number.isFinite(drop.x) ? { x: drop.x, y: drop.y } : pointFor(change.category);
        const isDress = change.category === "dresses";
        if (user) {
          playSound("drop");
          if (isDress) playSound("shimmer");
        }
        sparkleAt(pt.x, pt.y, { count: isDress ? 16 : 13, power: isDress ? 1.2 : 1 });
        if (isDress) {
          const c = pointFor("dresses");
          shimmerAt(c.x, c.y + 20, { rx: Math.max(70, (c.w || 140) * 0.55), ry: Math.max(90, (c.h || 200) * 0.45) });
          moveDoll("twirl");
        } else {
          moveDoll("hop");
        }
      });
    } else if (type === "remove") {
      const out = lastDragout && lastDragout.category === change.category && Date.now() - lastDragout.t < 800 ? lastDragout : null;
      lastDragout = null;
      const pt = out && out.x != null ? out : pointFor(change.category, true);
      if (user) playSound("remove");
      poofAt(pt.x, pt.y);
      moveDoll("bob");
    } else if (type === "clear") {
      if (user) playSound("pop");
      const c = dollCentre();
      poofAt(c.x, c.y, { count: 9 });
      moveDoll("bob");
    } else if (type === "load") {
      if (user) {
        playSound("drop");
        const c = dollCentre();
        sparkleAt(c.x, c.y - (c.h || 0) * 0.15, { count: 14 });
        moveDoll("twirl");
      }
    }
    checkFull(worn || (outfit && outfit.worn ? outfit.worn() : {}), user);
    poke();
  }

  const requestFrame = (fn) => {
    if (typeof globalThis.requestAnimationFrame === "function") {
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(safe(fn)));
    } else later(fn, 32);
  };

  if (outfit && typeof outfit.onChange === "function") {
    const un = outfit.onChange(safe(onOutfit));
    if (typeof un === "function") cleanups.push(un);
  }

  // ---- drag.js events ----
  listen(d, "dressup:pick", () => { playSound("pick"); poke(); });
  listen(d, "dressup:drop", (e) => {
    const det = (e && e.detail) || {};
    if (det.onDoll) lastDrop = { itemId: det.itemId, x: Number(det.x), y: Number(det.y), t: Date.now() };
    poke();
  });
  listen(d, "dressup:dragout", (e) => {
    const det = (e && e.detail) || {};
    lastDragout = { category: det.category, t: Date.now(),
      x: lastPointer ? lastPointer.x : null, y: lastPointer ? lastPointer.y : null };
    poke();
  });

  // ---- gestures: unlock audio, remember pointer, reset idle ----
  const onGesture = () => { unlockAudio(); poke(); };
  listen(d, "pointerdown", onGesture, { capture: true, passive: true });
  listen(d, "touchend", onGesture, { capture: true, passive: true });
  listen(d, "keydown", onGesture, { capture: true });
  listen(d, "pointerup", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  listen(d, "pointermove", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });

  // ---- #btn-sound (delegated, so it works even if the button is rendered later) ----
  listen(d, "click", (e) => {
    const btn = e.target && e.target.closest && e.target.closest("#btn-sound");
    if (!btn) return;
    const nowMuted = setMuted(!muted);
    if (!nowMuted) { unlockAudio(); playSound("click"); }
  });

  // ---- idle delight ----
  function poke() {
    if (destroyed) return;
    if (idleOn) {
      idleOn = false;
      if (dollAnim) { try { dollAnim.cancel(); } catch { /* ignore */ } dollAnim = null; }
    }
    clearTimeout(idleTimer);
    timers.delete(idleTimer);
    idleTimer = later(startIdle, IDLE_MS);
  }
  let idleStep = 0;
  function startIdle() {
    if (destroyed) return;
    if (d.hidden || prefersReducedMotion()) { idleTimer = later(startIdle, IDLE_MS); return; }
    idleOn = true;
    const kind = ["sway", "twinkle", "bob", "sway", "twinkle"][idleStep++ % 5];
    if (kind === "twinkle") {
      twinkleAround();
      moveDoll("bob");
    } else {
      moveDoll(kind);
    }
    idleOn = true; // moveDoll does not poke, but keep explicit
    idleTimer = later(startIdle, 4200 + Math.round(Math.random() * 1600));
  }
  function twinkleAround() {
    const c = dollCentre();
    if (!c.w) return;
    const rand = seededRandom(nextSeed());
    for (let i = 0; i < 5; i++) {
      const x = c.x + (rand() - 0.5) * c.w * 1.3;
      const y = c.y + (rand() - 0.5) * c.h * 0.9;
      spawn(x, y, "fx-shape", Math.round(12 + rand() * 10), particleHtml("twinkle", CANDY[i % CANDY.length]), [
        { transform: "translate(-50%,-50%) scale(0) rotate(0deg)", opacity: 0 },
        { transform: "translate(-50%,-50%) scale(1) rotate(45deg)", opacity: 0.9, offset: 0.5 },
        { transform: "translate(-50%,-50%) scale(0) rotate(90deg)", opacity: 0 },
      ], { duration: 1100, delay: i * 220, easing: "ease-in-out" });
    }
  }
  poke();

  return {
    destroy() {
      destroyed = true;
      for (const fn of cleanups.splice(0)) { try { fn(); } catch { /* ignore */ } }
      for (const id of timers) clearTimeout(id);
      timers.clear();
      if (dollAnim) { try { dollAnim.cancel(); } catch { /* ignore */ } }
      if (layer) { layer.remove(); layer = null; live = 0; }
    },
  };
}
