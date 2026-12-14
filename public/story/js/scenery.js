// Story Time: animated night skies and gentle effects drawn on canvas 2D.
// Owner: STORY-FX (docs/CONTRACT-STORY.md, "scenery.js").
//
//   SKIES[name](ctx, w, h, t, cam, opts?)       draws a full-frame sky (t in seconds; stateless, so it repeats exactly)
//   drawSky(name, ctx, w, h, t, cam, opts?)     same, unknown names fall back to 'night'
//   createEffect(name, { w, h, seed, x, y, at, sky, prefersReduced, fadeIn })
//       -> { name, layer, done, update(dt), draw(ctx, t, cam), fadeOut(secs), resize(w, h) }
//   SKY_NAMES, EFFECT_NAMES, EFFECT_LAYERS ('far' = behind the picture, 'near' = in front), prefersReducedMotion()
//
// Units: w, h are the drawing size in the ctx's user units (any devicePixelRatio transform already on the ctx is
// detected and the cached layers are rendered sharp for it). dt is in seconds (values > 2 are taken as milliseconds).
// cam = { x, y, zoom, parallax }: x, y are the look-at point in the page's 600x600 units (300, 300 = centre), zoom 1..2.2,
// parallax a strength multiplier (default 1, 0 = scenery stays still). Each layer has a depth (0 far .. 1 near): it
// shifts against the camera and zooms by a fraction of the camera zoom, so far layers move less than near ones.
// Effects take optional placement: x, y in pixels (zzz origin, sparkle-burst centre, moon position) or
// at: 'left' | 'right' | 'center'; sky: the sky name (tints clouds to match). prefersReduced: fewer, slower particles.
// Deterministic: everything comes from a seeded RNG (same seed + same dt sequence = same frames).
// No DOM is touched at import time; offscreen canvases are made lazily (OffscreenCanvas, else a document canvas).
// Without any canvas (node tests) everything still draws, directly and more slowly.

const TAU = Math.PI * 2;

export const SKY_NAMES = ['night', 'starry-night', 'snowy-night', 'dusk', 'underwater-night', 'dreamy'];
export const EFFECT_NAMES = ['stars', 'twinkle', 'shooting-star', 'moon', 'moon-rise', 'clouds', 'fireflies', 'snow',
  'bubbles', 'sparkles', 'sparkle-burst', 'hearts', 'petals', 'northern-lights', 'rainbow-glow', 'lanterns', 'zzz', 'dim'];

export const EFFECT_LAYERS = Object.freeze({
  stars: 'far', 'shooting-star': 'far', moon: 'far', 'moon-rise': 'far', clouds: 'far', 'northern-lights': 'far',
  'rainbow-glow': 'far', lanterns: 'far',
  twinkle: 'near', fireflies: 'near', snow: 'near', bubbles: 'near', sparkles: 'near', 'sparkle-burst': 'near',
  hearts: 'near', petals: 'near', zzz: 'near', dim: 'near', // draw `dim` last
});

/** True when the browser asks for reduced motion (false in node). */
export function prefersReducedMotion() {
  try { return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

// ---------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const easeInOut = (k) => k * k * (3 - 2 * k);
const easeOutCubic = (k) => 1 - (1 - k) * (1 - k) * (1 - k);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function hashStr(s) {
  let h = 2166136261 >>> 0;
  const str = String(s);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function seedOf(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return (Math.floor(seed) ^ 0x5bd1e995) >>> 0;
  if (seed == null) return 0x2f6b1a3d;
  return hashStr(seed);
}
function mulberry32(a) {
  a >>>= 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Stateless hash of three integers to [0, 1). */
function hash01(a, b, c) {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35) ^ c;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function normDt(dt) {
  dt = +dt;
  if (!(dt > 0) || !Number.isFinite(dt)) return 0;
  if (dt > 2) dt /= 1000; // milliseconds
  return dt > 0.1 ? 0.1 : dt;
}

// Canvas creation (lazy, never at import time).
function makeCanvas(w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  try {
    if (typeof OffscreenCanvas === 'function') {
      const c = new OffscreenCanvas(w, h);
      if (c.getContext('2d')) return c;
    }
  } catch { /* fall through */ }
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      if (c.getContext('2d')) return c;
    }
  } catch { /* no canvas */ }
  return null;
}
function ctxScale(ctx) {
  try {
    const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    if (m && typeof m.a === 'number') {
      const s = Math.hypot(m.a, m.b);
      if (s > 0 && Number.isFinite(s)) return clamp(s, 0.5, 3);
    }
  } catch { /* ignore */ }
  return 1;
}

// Camera / parallax: one shared result object, no allocation per frame.
const T = { dx: 0, dy: 0, s: 1 };
function camT(cam, w, h, depth) {
  if (!cam || typeof cam !== 'object') { T.dx = 0; T.dy = 0; T.s = 1; return T; }
  const p = clamp(num(cam.parallax, 1), 0, 2);
  const zx = clamp((num(cam.x, 300) - 300) / 600, -0.6, 0.6);
  const zy = clamp((num(cam.y, 300) - 300) / 600, -0.6, 0.6);
  const z = clamp(num(cam.zoom, 1), 1, 3);
  const k = depth * p;
  T.dx = -zx * w * k * 0.5;
  T.dy = -zy * h * k * 0.5;
  T.s = 1 + (z - 1) * k * 0.35;
  return T;
}
function applyT(ctx, w, h, t) {
  ctx.translate(w / 2 + t.dx, h / 2 + t.dy);
  ctx.scale(t.s, t.s);
  ctx.translate(-w / 2, -h / 2);
}

/**
 * Draw a cached full-resolution layer covering the user-space rect (x, y, w, h). When the ctx transform is a plain
 * scale + translate that matches the cache resolution, the image is blitted 1:1 on whole device pixels (much faster
 * than a resampled draw on software canvases); otherwise it falls back to a normal scaled draw.
 */
function blitAligned(ctx, img, x, y, w, h) {
  let m = null;
  try { m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null; } catch { m = null; }
  if (m && typeof m.a === 'number' && m.b === 0 && m.c === 0 && m.a > 0 && Math.abs(m.a - m.d) < 1e-6 &&
      Math.abs(m.a * w - img.width) < 1.5 && Math.abs(m.d * h - img.height) < 1.5) {
    const ex = Math.round(m.e + x * m.a), ey = Math.round(m.f + y * m.d);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(img, ex, ey);
    ctx.setTransform(m.a, 0, 0, m.d, m.e, m.f);
    return;
  }
  ctx.drawImage(img, x, y, w, h);
}

// Full-screen caches shared by all instances (one per key; rebuilt when the size changes).
const screens = new Map();
function screenCache(key, cw, ch, paint) {
  cw = Math.max(1, Math.round(cw)); ch = Math.max(1, Math.round(ch));
  let e = screens.get(key);
  if (e && e.c && e.c.width === cw && e.c.height === ch) return e.c;
  if (e && e.c) { try { e.c.width = 1; e.c.height = 1; } catch { /* ignore */ } }
  const c = makeCanvas(cw, ch);
  if (c) { try { paint(c.getContext('2d'), cw, ch); } catch { /* keep blank */ } }
  screens.set(key, { c });
  return c;
}
function cacheScale(ctx, w) { return Math.min(ctxScale(ctx), 4096 / (w * 1.25)); }

// ---------------------------------------------------------------------------------------------------------------
// Sprites (rendered once, reused by every effect)
// ---------------------------------------------------------------------------------------------------------------

const sprites = new Map();
function sprite(key, sw, sh, paint) {
  if (sprites.has(key)) return sprites.get(key);
  const c = makeCanvas(sw, sh);
  if (c) { const g = c.getContext('2d'); try { paint(g, sw, sh); } catch { /* keep blank */ } }
  sprites.set(key, c);
  return c;
}
/** drawImage centred, or a plain soft dot when there is no sprite (node). */
function blit(ctx, spr, x, y, w, h) {
  if (spr) { ctx.drawImage(spr, x - w / 2, y - h / 2, w, h); return; }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, Math.min(w, h) * 0.2), 0, TAU);
  ctx.fill();
}

function glowSprite(rgb, soft = false) {
  return sprite(`glow:${rgb}:${soft}`, 64, 64, (g, S) => {
    const r = S / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    if (soft) {
      gr.addColorStop(0, `rgba(${rgb},0.9)`); gr.addColorStop(0.35, `rgba(${rgb},0.6)`);
      gr.addColorStop(0.7, `rgba(${rgb},0.18)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    } else {
      gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.16, `rgba(${rgb},0.6)`);
      gr.addColorStop(0.42, `rgba(${rgb},0.17)`); gr.addColorStop(0.7, `rgba(${rgb},0.05)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    }
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
function dotSprite() {
  return sprite('dot', 16, 16, (g, S) => {
    const r = S / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
/** A soft four-point sparkle star with a glowing core. */
function star4Sprite(rgb) {
  return sprite(`star4:${rgb}`, 96, 96, (g, S) => {
    const c = S / 2;
    let gr = g.createRadialGradient(c, c, 0, c, c, c * 0.55);
    gr.addColorStop(0, `rgba(${rgb},0.9)`); gr.addColorStop(0.25, `rgba(${rgb},0.35)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const ray = (len, wid, alpha, rot) => {
      g.save(); g.translate(c, c); g.rotate(rot);
      const lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, `rgba(${rgb},0)`); lg.addColorStop(0.5, `rgba(${rgb},${alpha})`); lg.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = lg; g.beginPath();
      g.moveTo(-len, 0); g.quadraticCurveTo(0, -wid, len, 0); g.quadraticCurveTo(0, wid, -len, 0); g.fill();
      g.restore();
    };
    ray(c * 0.98, S * 0.05, 0.95, 0); ray(c * 0.98, S * 0.05, 0.95, Math.PI / 2);
    ray(c * 0.45, S * 0.03, 0.5, Math.PI / 4); ray(c * 0.45, S * 0.03, 0.5, -Math.PI / 4);
    gr = g.createRadialGradient(c, c, 0, c, c, S * 0.09);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
function heartSprite(top, bottom) {
  return sprite(`heart:${top}:${bottom}`, 72, 72, (g, S) => {
    const c = S / 2, k = S * 0.0215;
    const path = () => {
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * TAU, s = Math.sin(a);
        const x = 16 * s * s * s;
        const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        if (i) g.lineTo(c + x * k, c - (y + 2) * k); else g.moveTo(c + x * k, c - (y + 2) * k);
      }
      g.closePath();
    };
    g.save(); g.shadowColor = `rgba(${top},0.9)`; g.shadowBlur = S * 0.14;
    const lg = g.createLinearGradient(0, c - 14 * k, 0, c + 16 * k);
    lg.addColorStop(0, `rgb(${top})`); lg.addColorStop(1, `rgb(${bottom})`);
    path(); g.fillStyle = lg; g.fill(); g.restore();
    path(); g.save(); g.clip();
    const hl = g.createRadialGradient(c - 7 * k, c - 8 * k, 0, c - 7 * k, c - 8 * k, 7 * k);
    hl.addColorStop(0, 'rgba(255,255,255,0.75)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl; g.fillRect(0, 0, S, S); g.restore();
  });
}
function petalSprite(a, b) {
  return sprite(`petal:${a}:${b}`, 48, 48, (g, S) => {
    const c = S / 2;
    g.beginPath();
    g.moveTo(c, S * 0.92);
    g.bezierCurveTo(S * 0.12, S * 0.7, S * 0.14, S * 0.18, c - S * 0.07, S * 0.1);
    g.lineTo(c, S * 0.2);
    g.lineTo(c + S * 0.07, S * 0.1);
    g.bezierCurveTo(S * 0.86, S * 0.18, S * 0.88, S * 0.7, c, S * 0.92);
    g.closePath();
    const gr = g.createRadialGradient(c, S * 0.75, 1, c, S * 0.5, S * 0.5);
    gr.addColorStop(0, `rgb(${a})`); gr.addColorStop(1, `rgb(${b})`);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = S * 0.025;
    g.beginPath(); g.moveTo(c, S * 0.85); g.quadraticCurveTo(c - S * 0.03, S * 0.5, c, S * 0.28); g.stroke();
  });
}
function bubbleSprite() {
  return sprite('bubble', 64, 64, (g, S) => {
    const c = S / 2, r = S * 0.46;
    let gr = g.createRadialGradient(c, c, 0, c, c, r);
    gr.addColorStop(0, 'rgba(190,235,255,0.03)'); gr.addColorStop(0.7, 'rgba(190,235,255,0.08)');
    gr.addColorStop(0.9, 'rgba(215,245,255,0.45)'); gr.addColorStop(0.97, 'rgba(235,250,255,0.7)'); gr.addColorStop(1, 'rgba(235,250,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
    g.lineWidth = S * 0.035;
    g.strokeStyle = 'rgba(255,170,230,0.35)'; g.beginPath(); g.arc(c, c, r * 0.9, 0.2, 1.4); g.stroke();
    g.strokeStyle = 'rgba(160,255,220,0.3)'; g.beginPath(); g.arc(c, c, r * 0.9, 1.6, 2.6); g.stroke();
    gr = g.createRadialGradient(c - r * 0.42, c - r * 0.42, 0, c - r * 0.42, c - r * 0.42, r * 0.3);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
function lanternSprite() {
  return sprite('lantern', 56, 72, (g, W, H) => {
    const cx = W / 2;
    g.beginPath();
    g.moveTo(cx - W * 0.28, H * 0.14);
    g.bezierCurveTo(cx - W * 0.5, H * 0.3, cx - W * 0.46, H * 0.72, cx - W * 0.24, H * 0.86);
    g.lineTo(cx + W * 0.24, H * 0.86);
    g.bezierCurveTo(cx + W * 0.46, H * 0.72, cx + W * 0.5, H * 0.3, cx + W * 0.28, H * 0.14);
    g.closePath();
    const gr = g.createRadialGradient(cx, H * 0.62, 1, cx, H * 0.5, W * 0.55);
    gr.addColorStop(0, '#fff6cf'); gr.addColorStop(0.35, '#ffd27a'); gr.addColorStop(0.75, '#ff9a4d'); gr.addColorStop(1, '#e4683a');
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(190,80,40,0.25)'; g.lineWidth = 1.2;
    for (let i = -2; i <= 2; i++) {
      g.beginPath(); g.moveTo(cx + i * W * 0.1, H * 0.14);
      g.quadraticCurveTo(cx + i * W * 0.2, H * 0.5, cx + i * W * 0.1, H * 0.86); g.stroke();
    }
    g.restore();
    g.fillStyle = '#9a3f2e';
    g.beginPath(); g.ellipse(cx, H * 0.14, W * 0.29, H * 0.035, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(cx, H * 0.86, W * 0.25, H * 0.035, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,240,200,0.5)';
    g.beginPath(); g.ellipse(cx, H * 0.9, W * 0.06, H * 0.03, 0, 0, TAU); g.fill();
  });
}
function zSprite() {
  return sprite('zbubble', 72, 72, (g, S) => {
    const c = S / 2, r = S * 0.44;
    let gr = g.createRadialGradient(c - r * 0.3, c - r * 0.35, 0, c, c, r);
    gr.addColorStop(0, 'rgba(240,230,255,0.5)'); gr.addColorStop(0.8, 'rgba(190,170,255,0.28)'); gr.addColorStop(1, 'rgba(220,205,255,0.55)');
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(245,238,255,0.7)'; g.lineWidth = S * 0.025; g.stroke();
    gr = g.createRadialGradient(c - r * 0.45, c - r * 0.45, 0, c - r * 0.45, c - r * 0.45, r * 0.3);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const a = S * 0.17;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(c - a, c - a); g.lineTo(c + a, c - a); g.lineTo(c - a, c + a); g.lineTo(c + a, c + a);
    g.strokeStyle = 'rgba(120,90,200,0.35)'; g.lineWidth = S * 0.13; g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = S * 0.085; g.stroke();
  });
}
function moonSprite(warm) {
  return sprite(`moon:${warm}`, 256, 256, (g, S) => {
    const c = S / 2, R = S * 0.47, rand = mulberry32(77);
    const col = warm ? ['#fff1d6', '#ffd49a', '#f2a866'] : ['#fffdf2', '#fbf0cf', '#ecd9a4'];
    let gr = g.createRadialGradient(c - R * 0.25, c - R * 0.3, R * 0.05, c, c, R);
    gr.addColorStop(0, col[0]); gr.addColorStop(0.6, col[1]); gr.addColorStop(1, col[2]);
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
    g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip();
    const sea = warm ? '205,140,90' : '214,196,150';
    for (let i = 0; i < 4; i++) {
      const x = c + (rand() - 0.5) * R * 1.1, y = c + (rand() - 0.5) * R * 1.1, r = R * (0.25 + rand() * 0.25);
      gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${sea},0.32)`); gr.addColorStop(1, `rgba(${sea},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
    }
    for (let i = 0; i < 11; i++) {
      const ang = rand() * TAU, dist = Math.sqrt(rand()) * R * 0.82;
      const x = c + Math.cos(ang) * dist, y = c + Math.sin(ang) * dist, r = R * (0.04 + rand() * rand() * 0.14);
      gr = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r);
      gr.addColorStop(0, `rgba(${sea},0.55)`); gr.addColorStop(0.8, `rgba(${sea},0.35)`); gr.addColorStop(1, `rgba(${sea},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,245,0.45)'; g.lineWidth = Math.max(1, r * 0.18);
      g.beginPath(); g.arc(x, y, r * 0.9, 0.1 * Math.PI, 0.75 * Math.PI); g.stroke();
    }
    gr = g.createRadialGradient(c, c, R * 0.7, c, c, R);
    gr.addColorStop(0, 'rgba(230,190,140,0)'); gr.addColorStop(1, warm ? 'rgba(220,120,70,0.45)' : 'rgba(210,180,130,0.35)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.restore();
    g.strokeStyle = 'rgba(255,255,240,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.arc(c, c, R - 1, Math.PI * 0.9, Math.PI * 1.6); g.stroke();
  });
}
function moonHaloSprite() {
  return sprite('moonhalo', 256, 256, (g, S) => {
    const c = S / 2, gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,246,222,0.6)'); gr.addColorStop(0.12, 'rgba(255,244,220,0.42)');
    gr.addColorStop(0.25, 'rgba(240,230,255,0.17)'); gr.addColorStop(0.5, 'rgba(210,205,255,0.06)'); gr.addColorStop(1, 'rgba(200,200,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
const CLOUD_TINTS = {
  moon: ['142,134,196', '232,224,255', '60,50,110'],
  warm: ['214,140,176', '255,214,196', '110,60,120'],
  snow: ['150,160,206', '236,240,255', '60,70,120'],
  sea: ['90,150,190', '190,235,255', '20,60,100'],
};
function cloudSprite(variant, tint) {
  return sprite(`cloud:${variant}:${tint}`, 320, 140, (g, W, H) => {
    const [base, hi, shade] = CLOUD_TINTS[tint] || CLOUD_TINTS.moon;
    const rand = mulberry32(1000 + variant * 31);
    const blobs = [];
    const n = 15 + variant * 2;
    for (let i = 0; i < n; i++) {
      const fx = 0.1 + 0.8 * (i / (n - 1)) + (rand() - 0.5) * 0.06;
      const dome = Math.sin(Math.PI * fx);
      blobs.push([W * fx, H * (0.66 - dome * 0.2 + (rand() - 0.5) * 0.12), H * (0.14 + 0.2 * dome + rand() * 0.1)]);
    }
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${base},0.55)`); gr.addColorStop(0.6, `rgba(${base},0.32)`); gr.addColorStop(1, `rgba(${base},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-atop';
    for (const [x, y, r] of blobs) {
      const yy = y - r * 0.35, rr = r * 0.7;
      const gr = g.createRadialGradient(x, yy, 0, x, yy, rr);
      gr.addColorStop(0, `rgba(${hi},0.5)`); gr.addColorStop(1, `rgba(${hi},0)`);
      g.fillStyle = gr; g.fillRect(x - rr, yy - rr, rr * 2, rr * 2);
    }
    const lg = g.createLinearGradient(0, H * 0.45, 0, H);
    lg.addColorStop(0, `rgba(${shade},0)`); lg.addColorStop(1, `rgba(${shade},0.45)`);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
  });
}
function tailSprite() {
  return sprite('tail', 256, 24, (g, W, H) => {
    const c = H / 2;
    const lg = g.createLinearGradient(0, 0, W, 0);
    lg.addColorStop(0, 'rgba(180,200,255,0)'); lg.addColorStop(0.6, 'rgba(210,220,255,0.35)'); lg.addColorStop(1, 'rgba(255,255,255,0.95)');
    g.shadowColor = 'rgba(190,210,255,0.9)'; g.shadowBlur = 6;
    g.fillStyle = lg; g.beginPath();
    g.moveTo(0, c); g.lineTo(W - 6, c - 3.2); g.arc(W - 6, c, 3.2, -Math.PI / 2, Math.PI / 2); g.lineTo(0, c); g.fill();
  });
}
function ribbonSprite(bottom, top) {
  return sprite(`ribbon:${bottom}:${top}`, 16, 128, (g, W, H) => {
    const lg = g.createLinearGradient(0, H, 0, 0);
    lg.addColorStop(0, `rgba(${bottom},0)`); lg.addColorStop(0.07, `rgba(${bottom},0.95)`); lg.addColorStop(0.25, `rgba(${bottom},0.5)`);
    lg.addColorStop(0.6, `rgba(${top},0.22)`); lg.addColorStop(1, `rgba(${top},0)`);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'destination-in';
    const hg = g.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.5, 'rgba(0,0,0,1)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hg; g.fillRect(0, 0, W, H);
  });
}
function raySprite() {
  return sprite('ray', 64, 256, (g, W, H) => {
    const hg = g.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, 'rgba(170,230,255,0)'); hg.addColorStop(0.5, 'rgba(190,240,255,1)'); hg.addColorStop(1, 'rgba(170,230,255,0)');
    g.fillStyle = hg; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'destination-in';
    const vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(0,0,0,1)'); vg.addColorStop(0.4, 'rgba(0,0,0,0.35)'); vg.addColorStop(0.72, 'rgba(0,0,0,0)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  });
}
function vignetteSprite() {
  return sprite('vignette', 256, 144, (g, W, H) => {
    const gr = g.createRadialGradient(W / 2, H * 0.46, H * 0.12, W / 2, H * 0.5, W * 0.62);
    gr.addColorStop(0, 'rgba(22,8,30,0)'); gr.addColorStop(0.42, 'rgba(22,8,30,0.12)');
    gr.addColorStop(0.75, 'rgba(18,6,26,0.62)'); gr.addColorStop(1, 'rgba(12,4,20,0.92)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  });
}
function rainbowSprite() {
  return sprite('rainbow', 320, 180, (g, W, H) => {
    const bands = ['255,150,180', '255,196,150', '255,236,160', '170,240,190', '150,214,255', '178,166,255', '222,170,255'];
    const cx = W / 2, cy = H * 1.18, R = W * 0.5, bw = W * 0.022;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < bands.length; i++) {
        g.strokeStyle = `rgba(${bands[i]},${[0.07, 0.16, 0.38][pass]})`;
        g.lineWidth = bw * [3.2, 1.9, 1.05][pass];
        g.beginPath(); g.arc(cx, cy, R - i * bw, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
      }
    }
    g.globalCompositeOperation = 'destination-out';
    const lg = g.createLinearGradient(0, H * 0.35, 0, H);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
  });
}
let causticTile;
function causticSprite() {
  if (causticTile !== undefined) return causticTile;
  causticTile = null;
  const S = 192, c = makeCanvas(S, S);
  if (!c) return null;
  try {
    const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data, rand = mulberry32(4242);
    const n = 13, px = new Float32Array(n), py = new Float32Array(n);
    for (let i = 0; i < n; i++) { px[i] = rand() * S; py[i] = rand() * S; }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let f1 = 1e9, f2 = 1e9;
        for (let i = 0; i < n; i++) {
          let dx = Math.abs(x - px[i]), dy = Math.abs(y - py[i]);
          if (dx > S / 2) dx = S - dx;
          if (dy > S / 2) dy = S - dy;
          const dd = dx * dx + dy * dy;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
        const e = Math.sqrt(f2) - Math.sqrt(f1);
        const v = clamp(1 - e / 9, 0, 1);
        const o = (y * S + x) * 4;
        d[o] = 190; d[o + 1] = 240; d[o + 2] = 255; d[o + 3] = Math.round(v * v * v * 255);
      }
    }
    g.putImageData(img, 0, 0);
    causticTile = c;
  } catch { causticTile = null; }
  return causticTile;
}

// ---------------------------------------------------------------------------------------------------------------
// Skies
// ---------------------------------------------------------------------------------------------------------------

const OV = 0.05;           // backdrop overscan each side
const LAYER_X = -0.12, LAYER_W = 1.24, LAYER_Y = 0.6, LAYER_H = 0.62; // hill layers, in w/h fractions
const STAR_TINTS = ['255,255,255', '255,240,205', '210,222,255', '255,214,236'];

function paintGradient(g, W, H, stops) {
  const lg = g.createLinearGradient(0, 0, 0, H);
  for (const [o, c] of stops) lg.addColorStop(o, c);
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
}
function paintGlow(g, x, y, r, rgb, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.5, `rgba(${rgb},${a * 0.35})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}
function paintStars(g, W, H, n, top, u, rand, bright = 1, tints = STAR_TINTS) {
  for (let i = 0; i < n; i++) {
    const x = rand() * W, fy = Math.pow(rand(), 1.2), y = H * top * fy;
    const r = (0.35 + Math.pow(rand(), 7) * 1.5) * u;
    const a = (0.3 + 0.7 * rand()) * bright * (1 - fy * 0.6);
    const c = tints[(rand() * tints.length) | 0];
    if (r > 1.0 * u) paintGlow(g, x, y, r * 5, c, a * 0.25);
    g.fillStyle = `rgba(${c},${a.toFixed(3)})`;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
}
function paintMilkyWay(g, W, H, u, rand) {
  const x0 = -W * 0.05, y0 = H * 0.78, x1 = W * 1.05, y1 = H * 0.02;
  for (let i = 0; i < 70; i++) {
    const k = rand(), off = (rand() - 0.5) * H * 0.16;
    const x = lerp(x0, x1, k) + off * 0.5, y = lerp(y0, y1, k) + off;
    const c = ['170,160,255', '255,190,230', '160,210,255'][i % 3];
    paintGlow(g, x, y, H * (0.06 + rand() * 0.1), c, 0.05 + rand() * 0.05);
  }
  for (let i = 0; i < 520; i++) {
    const k = rand(), off = (rand() + rand() + rand() - 1.5) * H * 0.08;
    const x = lerp(x0, x1, k) + off * 0.5, y = lerp(y0, y1, k) + off;
    g.fillStyle = `rgba(255,250,255,${(0.2 + rand() * 0.6).toFixed(3)})`;
    g.beginPath(); g.arc(x, y, (0.3 + rand() * 0.6) * u, 0, TAU); g.fill();
  }
}
function paintStreaks(g, W, H, rand, rgb, n, y0, y1, a) {
  for (let i = 0; i < n; i++) {
    const x = rand() * W, y = lerp(y0, y1, rand()) * H, rw = W * (0.12 + rand() * 0.2), rh = H * (0.012 + rand() * 0.02);
    g.save(); g.translate(x, y); g.scale(1, rh / rw);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rw);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(-rw, -rw, rw * 2, rw * 2); g.restore();
  }
}

/** Smooth ridge line (sum of sines). Returns y(x). */
function makeRidge(W, base, amps, rand) {
  const ph = amps.map(() => rand() * TAU);
  return (x) => { let y = base; for (let i = 0; i < amps.length; i++) y += amps[i][0] * Math.sin((x / W) * TAU * amps[i][1] + ph[i]); return y; };
}
function paintHill(g, W, H, yAt, top, bottom, rim, u) {
  const step = Math.max(3, W / 160);
  g.beginPath(); g.moveTo(0, H + 2);
  for (let x = 0; x <= W + step; x += step) g.lineTo(x, yAt(x));
  g.lineTo(W, H + 2); g.closePath();
  let minY = H; for (let x = 0; x <= W; x += step) minY = Math.min(minY, yAt(x));
  const lg = g.createLinearGradient(0, minY, 0, H);
  lg.addColorStop(0, top); lg.addColorStop(1, bottom);
  g.fillStyle = lg; g.fill();
  if (rim) {
    for (const [lw, a] of [[7, 0.07], [2.2, 0.32]]) {
      g.beginPath();
      for (let x = 0; x <= W + step; x += step) { const y = yAt(x) + lw * u * 0.3; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
      g.strokeStyle = `rgba(${rim},${a})`; g.lineWidth = lw * u; g.stroke();
    }
  }
}
function paintRoundTree(g, x, y, s, col, rim) {
  g.fillStyle = col;
  g.fillRect(x - s * 0.08, y - s * 0.8, s * 0.16, s * 0.85);
  g.beginPath(); g.arc(x, y - s * 1.15, s * 0.62, 0, TAU); g.arc(x - s * 0.38, y - s * 0.86, s * 0.4, 0, TAU);
  g.arc(x + s * 0.4, y - s * 0.9, s * 0.42, 0, TAU); g.fill();
  if (rim) { g.strokeStyle = `rgba(${rim},0.28)`; g.lineWidth = s * 0.07; g.beginPath(); g.arc(x, y - s * 1.15, s * 0.6, -1.9, -0.3); g.stroke(); }
}
function paintPine(g, x, y, s, col, snow) {
  g.fillStyle = col;
  g.fillRect(x - s * 0.07, y - s * 0.35, s * 0.14, s * 0.4);
  for (let i = 0; i < 3; i++) {
    const by = y - s * (0.3 + i * 0.45), hw = s * (0.55 - i * 0.13), th = s * 0.75;
    g.fillStyle = col;
    g.beginPath(); g.moveTo(x - hw, by); g.quadraticCurveTo(x, by + s * 0.08, x + hw, by); g.lineTo(x, by - th); g.closePath(); g.fill();
    if (snow) {
      g.fillStyle = snow;
      g.beginPath(); g.moveTo(x - hw * 0.35, by - th * 0.62); g.quadraticCurveTo(x, by - th * 0.5, x + hw * 0.35, by - th * 0.62);
      g.lineTo(x, by - th); g.closePath(); g.fill();
    }
  }
}
function paintCottage(g, x, y, s, col, u) {
  paintGlow(g, x + s * 0.05, y - s * 0.4, s * 1.6, '255,200,120', 0.22);
  g.fillStyle = col;
  g.fillRect(x - s * 0.5, y - s * 0.7, s, s * 0.75);
  g.beginPath(); g.moveTo(x - s * 0.66, y - s * 0.66); g.lineTo(x, y - s * 1.22); g.lineTo(x + s * 0.66, y - s * 0.66); g.closePath(); g.fill();
  g.fillRect(x + s * 0.22, y - s * 1.18, s * 0.16, s * 0.34);
  g.fillStyle = '#ffd98a';
  g.beginPath(); g.roundRect ? g.roundRect(x - s * 0.18, y - s * 0.5, s * 0.3, s * 0.26, s * 0.05) : g.rect(x - s * 0.18, y - s * 0.5, s * 0.3, s * 0.26); g.fill();
  g.fillStyle = 'rgba(160,90,60,0.6)'; g.fillRect(x - s * 0.035, y - s * 0.5, s * 0.025, s * 0.26);
  paintGlow(g, x - s * 0.03, y - s * 0.37, s * 0.45, '255,220,150', 0.5);
  void u;
}
function paintPuffBank(g, W, H, base, col, hi, rand, u, n) {
  const lg = g.createLinearGradient(0, base - H * 0.25, 0, H);
  lg.addColorStop(0, col[0]); lg.addColorStop(1, col[1]);
  g.fillStyle = lg;
  g.beginPath();
  const pts = [];
  for (let row = 0; row < 3; row++) {
    const m = n + row * 3;
    for (let i = 0; i <= m; i++) {
      const x = ((i + row * 0.5) / m) * W + (rand() - 0.5) * W / m * 0.5, r = H * (0.12 + rand() * 0.12) * (1 - row * 0.2);
      pts.push([x, base + row * H * 0.13 + (rand() - 0.5) * H * 0.08, r]);
    }
  }
  for (const [x, y, r] of pts) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
  g.rect(0, base, W, H - base + 2);
  g.fill();
  g.save(); g.globalCompositeOperation = 'source-atop';
  for (const [x, y, r] of pts) {
    const gr = g.createRadialGradient(x - r * 0.2, y - r * 0.55, 0, x - r * 0.2, y - r * 0.55, r * 0.8);
    gr.addColorStop(0, `rgba(${hi},0.4)`); gr.addColorStop(1, `rgba(${hi},0)`);
    g.fillStyle = gr; g.fillRect(x - r * 1.2, y - r * 1.5, r * 2.4, r * 2.4);
  }
  g.restore();
  void u;
}

// Each sky: back (backdrop painter), far / near (hill layer painters, in layer pixel space), tw (twinkle stars),
// anim(ctx, w, h, t, cam, rec, stage) for the moving parts (stage 0 after the backdrop, 1 after far hills, 2 at the end).
const SKY = {
  night: {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#0a0f30'], [0.35, '#172059'], [0.68, '#2b2f76'], [0.88, '#47387f'], [1, '#61457f']]);
      paintGlow(g, W * 0.84, H * 0.2, H * 0.55, '170,180,255', 0.13);
      paintGlow(g, W * 0.2, H * 1.0, H * 0.7, '255,150,205', 0.13);
      paintStars(g, W, H, Math.round(210 * (W * H) / (1010 * 594)), 0.8, u, rand);
    },
    far(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.24, [[H * 0.05, 1.3], [H * 0.03, 3.1], [H * 0.012, 7]], rand);
      paintHill(g, W, H, y, '#2d2d6b', '#1d1f50', '200,190,255', u);
      for (const fx of [0.13, 0.86]) { const x = W * fx; paintCottage(g, x, y(x) + 3 * u, 16 * u, '#232457', u); }
    },
    near(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.42, [[H * 0.06, 0.9], [H * 0.025, 2.6], [H * 0.01, 6]], rand);
      paintHill(g, W, H, y, '#1b1c4c', '#0e1030', '190,180,255', u);
      for (let i = 0; i < 9; i++) { const x = W * (0.03 + rand() * 0.94); if (Math.abs(x / W - 0.5) < 0.2) continue; paintRoundTree(g, x, y(x) + 4 * u, (14 + rand() * 10) * u, '#15163f', '190,180,255'); }
    },
    tw: { n: 30, top: 0.65 },
  },
  'starry-night': {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#060824'], [0.45, '#111850'], [0.8, '#1f2c6b'], [1, '#33407e']]);
      paintMilkyWay(g, W, H, u, rand);
      paintGlow(g, W * 0.5, H * 1.05, H * 0.6, '120,150,255', 0.16);
      paintStars(g, W, H, Math.round(380 * (W * H) / (1010 * 594)), 0.88, u, rand, 1.1);
    },
    far(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.26, [[H * 0.06, 1.1], [H * 0.03, 2.7], [H * 0.012, 6.5]], rand);
      paintHill(g, W, H, y, '#1b2257', '#111641', '170,190,255', u);
    },
    near(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.44, [[H * 0.05, 0.8], [H * 0.03, 2.2], [H * 0.01, 5]], rand);
      paintHill(g, W, H, y, '#10143a', '#080a24', '170,190,255', u);
      for (let i = 0; i < 10; i++) { const x = W * (0.02 + rand() * 0.96); if (Math.abs(x / W - 0.5) < 0.22) continue; paintPine(g, x, y(x) + 5 * u, (16 + rand() * 12) * u, '#161c4c', null); }
    },
    tw: { n: 48, top: 0.75 },
  },
  'snowy-night': {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#121a44'], [0.4, '#243266'], [0.75, '#475a90'], [1, '#7787b6']]);
      paintGlow(g, W * 0.2, H * 0.18, H * 0.75, '205,215,255', 0.2);
      paintStars(g, W, H, Math.round(90 * (W * H) / (1010 * 594)), 0.6, u, rand, 0.7);
      paintStreaks(g, W, H, rand, '200,210,245', 7, 0.35, 0.6, 0.12);
    },
    far(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.24, [[H * 0.05, 1.2], [H * 0.025, 3], [H * 0.01, 7]], rand);
      paintHill(g, W, H, y, '#a9b8e0', '#7e8fc2', '255,255,255', u);
      for (let i = 0; i < 16; i++) { const x = W * (0.02 + rand() * 0.96); if (Math.abs(x / W - 0.5) < 0.2) continue; paintPine(g, x, y(x) + 4 * u, (10 + rand() * 9) * u, '#34467c', 'rgba(235,242,255,0.95)'); }
    },
    near(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.44, [[H * 0.05, 0.8], [H * 0.02, 2.4], [H * 0.008, 6]], rand);
      paintHill(g, W, H, y, '#eef3ff', '#a6b6e2', '255,255,255', u);
    },
    tw: { n: 14, top: 0.5 },
  },
  dusk: {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#262a6a'], [0.28, '#4a3d89'], [0.52, '#93609f'], [0.72, '#e18aa6'], [0.88, '#ffb592'], [1, '#ffd6a0']]);
      paintGlow(g, W * 0.3, H * 0.98, H * 0.75, '255,205,150', 0.45);
      paintStreaks(g, W, H, rand, '255,190,200', 9, 0.45, 0.75, 0.22);
      paintStreaks(g, W, H, rand, '255,225,190', 5, 0.6, 0.82, 0.2);
      paintStars(g, W, H, Math.round(60 * (W * H) / (1010 * 594)), 0.35, u, rand, 0.8);
    },
    far(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.24, [[H * 0.05, 1.2], [H * 0.03, 2.8], [H * 0.01, 7]], rand);
      paintHill(g, W, H, y, '#8a5a9a', '#5d3f80', '255,200,170', u);
    },
    near(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.43, [[H * 0.06, 0.9], [H * 0.02, 2.5], [H * 0.01, 6]], rand);
      paintHill(g, W, H, y, '#553a7c', '#2f2257', '255,190,170', u);
      for (let i = 0; i < 8; i++) { const x = W * (0.03 + rand() * 0.94); if (Math.abs(x / W - 0.5) < 0.2) continue; paintRoundTree(g, x, y(x) + 4 * u, (13 + rand() * 10) * u, '#3f2b67', '255,200,180'); }
    },
    tw: { n: 10, top: 0.3 },
  },
  'underwater-night': {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#1f5f8a'], [0.25, '#164a76'], [0.6, '#0e2f5a'], [1, '#081a3a']]);
      paintGlow(g, W * 0.62, -H * 0.05, H * 0.8, '170,230,255', 0.3);
      paintGlow(g, W * 0.15, H * 0.9, H * 0.5, '90,120,220', 0.12);
      void rand; void u;
    },
    far(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.28, [[H * 0.04, 1.3], [H * 0.02, 3.4]], rand);
      paintHill(g, W, H, y, '#18456a', '#0f2c4c', '150,220,255', u);
      for (let i = 0; i < 7; i++) {
        const x = W * (0.03 + rand() * 0.94); if (Math.abs(x / W - 0.5) < 0.2) continue;
        const by = y(x) + 3 * u, s = (10 + rand() * 12) * u;
        g.fillStyle = ['#24406e', '#3a3a72', '#1f4c6a'][i % 3];
        for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(x + (rand() - 0.5) * s * 1.6, by - rand() * s, s * (0.35 + rand() * 0.3), 0, TAU); g.fill(); }
      }
    },
    near(g, W, H, u, rand) {
      const y = makeRidge(W, H * 0.46, [[H * 0.035, 0.9], [H * 0.015, 2.6]], rand);
      paintHill(g, W, H, y, '#245470', '#123049', '170,230,255', u);
      for (let i = 0; i < 6; i++) {
        const x = W * (0.03 + rand() * 0.94); if (Math.abs(x / W - 0.5) < 0.22) continue;
        const r = (8 + rand() * 12) * u; g.fillStyle = '#1a3d58';
        g.beginPath(); g.ellipse(x, y(x) + r * 0.4, r * 1.4, r, 0, Math.PI, TAU); g.fill();
        g.strokeStyle = 'rgba(170,230,255,0.25)'; g.lineWidth = 1.5 * u;
        g.beginPath(); g.ellipse(x, y(x) + r * 0.4, r * 1.4, r, 0, Math.PI * 1.15, Math.PI * 1.6); g.stroke();
      }
    },
    tw: null,
  },
  dreamy: {
    back(g, W, H, u, rand) {
      paintGradient(g, W, H, [[0, '#1d1a4a'], [0.32, '#3a2d75'], [0.6, '#7356a5'], [0.84, '#cf93c4'], [1, '#f4c3d3']]);
      paintGlow(g, W * 0.78, H * 0.3, H * 0.6, '255,170,225', 0.16);
      paintGlow(g, W * 0.15, H * 0.25, H * 0.6, '150,200,255', 0.14);
      paintStars(g, W, H, Math.round(170 * (W * H) / (1010 * 594)), 0.7, u, rand, 1, ['255,255,255', '255,214,236', '214,226,255', '230,214,255']);
    },
    far(g, W, H, u, rand) { paintPuffBank(g, W, H, H * 0.3, ['#b294d8', '#8d6dbd'], '255,225,250', rand, u, 14); },
    near(g, W, H, u, rand) { paintPuffBank(g, W, H, H * 0.48, ['#eab3d6', '#c486bd'], '255,240,250', rand, u, 11); },
    tw: { n: 26, top: 0.6 },
  },
};

// Sky cache: only the two most recently used skies keep their canvases (iPad memory).
const skyRecs = new Map();
function skyRec(name, ctx, w, h) {
  let rec = skyRecs.get(name);
  const s = cacheScale(ctx, w);
  if (rec && rec.w === w && rec.h === h && Math.abs(rec.s - s) < 0.01) {
    skyRecs.delete(name); skyRecs.set(name, rec); // mark as recent
    return rec;
  }
  const cfg = SKY[name];
  rec = { name, w, h, s, cfg, back: null, far: null, near: null, tw: null, band: null, pat: null, mask: null };
  const bw = w * (1 + 2 * OV) * s, bh = h * (1 + 2 * OV) * s, u = (h * s) / 540;
  rec.back = makeCanvas(bw, bh);
  if (rec.back) cfg.back(rec.back.getContext('2d'), rec.back.width, rec.back.height, u, mulberry32(hashStr(name + ':back')));
  rec.far = makeCanvas(w * LAYER_W * s, h * LAYER_H * s);
  if (rec.far) cfg.far(rec.far.getContext('2d'), rec.far.width, rec.far.height, u, mulberry32(hashStr(name + ':far')));
  rec.near = makeCanvas(w * LAYER_W * s, h * LAYER_H * s);
  if (rec.near) cfg.near(rec.near.getContext('2d'), rec.near.width, rec.near.height, u, mulberry32(hashStr(name + ':near')));
  if (cfg.tw) {
    const rand = mulberry32(hashStr(name + ':tw')), n = cfg.tw.n, a = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      a[i * 6] = rand(); a[i * 6 + 1] = cfg.tw.top * Math.pow(rand(), 1.3);
      a[i * 6 + 2] = 2.5 + Math.pow(rand(), 3) * 7; a[i * 6 + 3] = 0.35 + rand() * 0.9;
      a[i * 6 + 4] = rand() * TAU; a[i * 6 + 5] = (rand() * 3) | 0;
    }
    rec.tw = a;
  }
  for (const [k, r] of skyRecs) { if (k !== name) continue; drop(r); }
  skyRecs.delete(name);
  skyRecs.set(name, rec);
  while (skyRecs.size > 1) { const [k, r] = skyRecs.entries().next().value; drop(r); skyRecs.delete(k); }
  return rec;
}
function drop(r) { for (const k of ['back', 'far', 'near', 'band']) { if (r[k]) { try { r[k].width = 1; r[k].height = 1; } catch { /* ignore */ } r[k] = null; } } }

function drawLayer(ctx, rec, key, w, h, depth, cam) {
  ctx.save();
  camT(cam, w, h, depth);
  const img = rec[key];
  if (img) blitAligned(ctx, img, w * LAYER_X + T.dx, h * LAYER_Y + T.dy, w * LAYER_W, h * LAYER_H);
  else {
    applyT(ctx, w, h, T);
    ctx.translate(w * LAYER_X, h * LAYER_Y);
    rec.cfg[key](ctx, w * LAYER_W, h * LAYER_H, h / 540, mulberry32(hashStr(rec.name + ':' + key)));
  }
  ctx.restore();
}

const twSprites = [];
function skyTwinkles(ctx, rec, w, h, t, u) {
  const a = rec.tw; if (!a) return;
  if (!twSprites.length) twSprites.push(star4Sprite('255,255,255'), star4Sprite('255,236,196'), star4Sprite('210,224,255'));
  const dot = dotSprite();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < a.length; i += 6) {
    const k = 0.5 + 0.5 * Math.sin(t * a[i + 3] + a[i + 4]);
    const s = a[i + 2] * u * (0.75 + 0.25 * k);
    ctx.globalAlpha = 0.25 + 0.65 * k * k;
    const x = a[i] * w, y = a[i + 1] * h;
    if (a[i + 2] > 5) blit(ctx, twSprites[a[i + 5]], x, y, s * 3.2, s * 3.2);
    else blit(ctx, dot, x, y, s, s);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Shared northern-lights ribbons (used by the dreamy sky and the effect).
const NL_RIBBONS = [
  { y: 0.2, amp: 0.05, k1: 2.1, s1: 0.11, k2: 4.7, s2: 0.07, hk: 3.3, hs: 0.09, ik: 5.3, is: 0.17, hgt: 0.26, c: 0 },
  { y: 0.27, amp: 0.04, k1: 1.6, s1: -0.08, k2: 5.9, s2: 0.1, hk: 2.7, hs: -0.06, ik: 7.1, is: -0.13, hgt: 0.2, c: 1 },
  { y: 0.15, amp: 0.035, k1: 2.8, s1: 0.06, k2: 3.9, s2: -0.09, hk: 4.1, hs: 0.07, ik: 4.4, is: 0.21, hgt: 0.18, c: 2 },
];
const nlSprites = [];
const nlBufs = new Map();
const NL_X0 = -0.06, NL_W = 1.12, NL_H = 0.42, NL_RES = 1 / 3;
function paintLights(g, w, h, t, ribbons, cols) {
  if (!nlSprites.length) nlSprites.push(ribbonSprite('120,255,195', '110,150,255'), ribbonSprite('255,150,220', '170,120,255'), ribbonSprite('120,225,255', '200,150,255'));
  g.globalCompositeOperation = 'lighter';
  const sw = (w * NL_W) / cols, x0 = w * NL_X0, x1 = w * (NL_X0 + NL_W) + sw;
  for (let r = 0; r < ribbons; r++) {
    const R = NL_RIBBONS[r], spr = nlSprites[R.c];
    for (let x = x0; x < x1; x += sw) {
      const fx = x / w;
      const y = h * (R.y + R.amp * Math.sin(fx * R.k1 * TAU * 0.5 + t * R.s1 * TAU) + R.amp * 0.5 * Math.sin(fx * R.k2 * TAU * 0.5 - t * R.s2 * TAU));
      const hh = h * R.hgt * (0.75 + 0.25 * Math.sin(fx * R.hk * TAU * 0.5 + t * R.hs * TAU));
      const i1 = 0.5 + 0.5 * Math.sin(fx * R.ik * TAU * 0.5 + t * R.is * TAU);
      const edge = fx < 0.05 ? clamp((fx + 0.06) / 0.11, 0, 1) : fx > 0.95 ? clamp((1.06 - fx) / 0.11, 0, 1) : 1;
      g.globalAlpha = (0.25 + 0.75 * i1 * i1) * edge * 0.55;
      if (spr) g.drawImage(spr, x - sw, y - hh * 0.9, sw * 2, hh);
      else { g.fillStyle = '#7fffc8'; g.fillRect(x, y - hh * 0.9, sw, hh); }
    }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
/** Northern-lights ribbons: painted into a small buffer (at most 20 times a second) and drawn softly enlarged. */
function drawLights(ctx, w, h, t, alpha, cam, depth, ribbons, cols, key) {
  const bw = Math.ceil(w * NL_W * NL_RES), bh = Math.ceil(h * NL_H * NL_RES);
  let b = nlBufs.get(key);
  if (!b || b.w !== bw || b.h !== bh) { b = { w: bw, h: bh, c: makeCanvas(bw, bh), f: -1 }; nlBufs.set(key, b); }
  ctx.save();
  camT(cam, w, h, depth); applyT(ctx, w, h, T);
  if (!b.c) { ctx.globalAlpha = alpha; paintLights(ctx, w, h, t, ribbons, 24); ctx.restore(); return; }
  const f = Math.floor(t * 20);
  if (f !== b.f) {
    b.f = f;
    const g = b.c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, bw, bh);
    g.setTransform(bw / (w * NL_W), 0, 0, bh / (h * NL_H), -NL_X0 * w * (bw / (w * NL_W)), 0);
    paintLights(g, w, h, t, ribbons, cols);
  }
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  ctx.drawImage(b.c, w * NL_X0, 0, w * NL_W, h * NL_H);
  ctx.restore();
}

function underwaterAnim(ctx, w, h, t, cam, rec, stage, u) {
  if (stage === 0) {
    // light rays and caustic shimmer, painted at 1/3 resolution (at most 30 times a second) and drawn enlarged
    const bw = Math.ceil(w / 3), bh = Math.ceil(h / 3), k = bw / w;
    if (!rec.band || rec.band.width !== bw || rec.band.height !== bh) {
      rec.band = makeCanvas(bw, bh); rec.pat = null; rec.bandF = -1;
      const tile = causticSprite();
      if (rec.band && tile) {
        const bg = rec.band.getContext('2d');
        rec.pat = bg.createPattern(tile, 'repeat');
        rec.mask = bg.createLinearGradient(0, 0, 0, bh * 0.32);
        rec.mask.addColorStop(0, 'rgba(0,0,0,1)'); rec.mask.addColorStop(0.5, 'rgba(0,0,0,0.45)'); rec.mask.addColorStop(1, 'rgba(0,0,0,0)');
      }
    }
    ctx.save(); camT(cam, w, h, 0.08); applyT(ctx, w, h, T);
    ctx.globalCompositeOperation = 'lighter';
    const ray = raySprite();
    if (!rec.band) {
      for (let i = 0; i < 6; i++) { ctx.globalAlpha = 0.1; ctx.fillRect(w * (0.06 + i * 0.175), 0, w * 0.05, h); }
      ctx.restore(); return;
    }
    const f = Math.floor(t * 30);
    if (f !== rec.bandF) {
      rec.bandF = f;
      const bg = rec.band.getContext('2d');
      bg.setTransform(1, 0, 0, 1, 0, 0);
      bg.globalCompositeOperation = 'source-over'; bg.globalAlpha = 1;
      bg.clearRect(0, 0, bw, bh);
      if (rec.pat) {
        bg.fillStyle = rec.pat;
        for (let L = 0; L < 2; L++) {
          const sc = (L ? 0.8 : 0.58) * u * k, ox = t * (L ? -7 : 6) * u * k, oy = t * (L ? 4 : -3) * u * k;
          bg.save(); bg.translate(ox, oy); bg.scale(sc, sc);
          bg.globalAlpha = (L ? 0.7 : 1) * (0.2 + 0.035 * Math.sin(t * 0.7));
          bg.fillRect(-ox / sc, -oy / sc, bw / sc, (bh * 0.32) / sc);
          bg.restore();
        }
        bg.globalCompositeOperation = 'destination-in'; bg.globalAlpha = 1;
        bg.fillStyle = rec.mask; bg.fillRect(0, 0, bw, bh);
      }
      bg.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const x = bw * (0.06 + i * 0.175 + 0.03 * Math.sin(t * 0.13 + i * 2.1));
        const wid = bw * (0.11 + 0.06 * ((i * 37) % 5) / 5);
        bg.globalAlpha = 0.07 + 0.04 * Math.sin(t * 0.31 + i * 1.7);
        bg.setTransform(1, 0, 0, 1, x, -bh * 0.05); bg.rotate(0.18 + 0.04 * Math.sin(t * 0.09 + i));
        if (ray) bg.drawImage(ray, -wid / 2, 0, wid, bh * 1.1);
      }
      bg.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(rec.band, 0, 0, bw, bh * 0.78, 0, 0, w, h * 0.78);
    ctx.restore();
  } else if (stage === 1) {
    // swaying sea grass between the far and near dunes
    ctx.save(); camT(cam, w, h, 0.28); applyT(ctx, w, h, T);
    for (let k = 0; k < 9; k++) {
      const fx = hash01(k, 3, 99);
      const x = w * (fx < 0.5 ? 0.01 + fx * 0.5 : 0.74 + (fx - 0.5) * 0.5);
      const hgt = h * (0.16 + 0.16 * hash01(k, 5, 99)), wid = (5 + 4 * hash01(k, 7, 99)) * u;
      const by = h * 1.0, ph = k * 1.9;
      ctx.beginPath();
      for (let j = 0; j <= 8; j++) {
        const q = j / 8, off = Math.sin(t * 0.55 + ph + q * 2.2) * 16 * u * q * q;
        const yy = by - hgt * q, ww = wid * (1 - q * 0.8);
        if (j) ctx.lineTo(x + off - ww, yy); else ctx.moveTo(x + off - ww, yy);
      }
      for (let j = 8; j >= 0; j--) {
        const q = j / 8, off = Math.sin(t * 0.55 + ph + q * 2.2) * 16 * u * q * q;
        ctx.lineTo(x + off + wid * (1 - q * 0.8), by - hgt * q);
      }
      ctx.closePath();
      ctx.fillStyle = k % 2 ? '#1c5a63' : '#1f4f6e';
      ctx.fill();
    }
    ctx.restore();
  } else {
    // drifting glowing plankton
    const g = glowSprite('170,240,255');
    ctx.save(); camT(cam, w, h, 0.5); applyT(ctx, w, h, T);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) {
      const sx = hash01(i, 1, 7), sy = hash01(i, 2, 7), sp = 0.3 + hash01(i, 3, 7);
      const x = ((sx * w * 1.2 + t * 6 * sp * u) % (w * 1.2)) - w * 0.1;
      const y = h * (0.1 + 0.85 * sy) + Math.sin(t * 0.4 * sp + i) * 12 * u;
      const k = 0.5 + 0.5 * Math.sin(t * (0.6 + sp) + i * 2.3);
      ctx.globalAlpha = 0.15 + 0.45 * k;
      const s = (5 + 7 * hash01(i, 4, 7)) * u;
      blit(ctx, g, x, y, s, s);
    }
    ctx.restore();
  }
}

function skyAnim(name, ctx, w, h, t, cam, rec, stage, u) {
  if (name === 'underwater-night') { underwaterAnim(ctx, w, h, t, cam, rec, stage, u); return; }
  if (stage === 0) {
    if (name === 'dreamy') {
      drawLights(ctx, w, h, t, 0.6, cam, 0.06, 2, 48, 'sky');
      // soft floating bokeh orbs
      const cols = ['255,200,235', '200,220,255', '230,200,255'];
      ctx.save(); camT(cam, w, h, 0.12); applyT(ctx, w, h, T); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 10; i++) {
        const x = w * hash01(i, 11, 5) + Math.sin(t * 0.05 + i) * 30 * u, y = h * (0.15 + 0.55 * hash01(i, 12, 5)) + Math.cos(t * 0.07 + i * 2) * 18 * u;
        ctx.globalAlpha = 0.1 + 0.05 * Math.sin(t * 0.3 + i);
        const s = h * (0.06 + 0.08 * hash01(i, 13, 5));
        blit(ctx, glowSprite(cols[i % 3], true), x, y, s, s);
      }
      ctx.restore();
    }
  } else if (stage === 1 && name === 'snowy-night') {
    // drifting mist over the snowy hills
    const g = glowSprite('215,225,255', true);
    ctx.save(); camT(cam, w, h, 0.3); applyT(ctx, w, h, T); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const bw = w * 0.8, x = ((t * (5 + i * 3) * u + i * w * 0.45) % (w + bw)) - bw / 2;
      ctx.globalAlpha = 0.09;
      blit(ctx, g, x, h * (0.8 + i * 0.04), bw, h * 0.12);
    }
    ctx.restore();
  } else if (stage === 2 && name === 'snowy-night') {
    // rare soft glints on the snow
    const st = star4Sprite('255,255,255');
    ctx.save(); camT(cam, w, h, 0.38); applyT(ctx, w, h, T); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const fx = hash01(i, 21, 3), x = w * (fx < 0.5 ? fx * 0.48 : 0.76 + (fx - 0.5) * 0.48), y = h * (0.9 + 0.08 * hash01(i, 22, 3));
      const k = Math.pow(Math.max(0, Math.sin(t * (0.4 + 0.3 * hash01(i, 23, 3)) + i * 1.7)), 8);
      if (k < 0.02) continue;
      ctx.globalAlpha = 0.7 * k;
      const s = 12 * u;
      blit(ctx, st, x, y, s, s);
    }
    ctx.restore();
  }
}

function drawSkyImpl(name, ctx, w, h, t, cam, opts) {
  if (!ctx) return;
  if (!SKY[name]) name = 'night';
  w = num(w, 960) > 0 ? num(w, 960) : 960; h = num(h, 540) > 0 ? num(h, 540) : 540;
  t = num(t, 0);
  if (opts && (opts.prefersReduced || opts.reduced)) t *= 0.5;
  const rec = skyRec(name, ctx, w, h), u = h / 540;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.save();
  camT(cam, w, h, 0.04);
  ctx.translate(T.dx, T.dy);
  if (rec.back) blitAligned(ctx, rec.back, -w * OV, -h * OV, w * (1 + 2 * OV), h * (1 + 2 * OV));
  else {
    ctx.translate(-w * OV, -h * OV);
    rec.cfg.back(ctx, w * (1 + 2 * OV), h * (1 + 2 * OV), u, mulberry32(hashStr(name + ':back')));
    ctx.translate(w * OV, h * OV);
  }
  skyTwinkles(ctx, rec, w, h, t, u);
  ctx.restore();
  skyAnim(name, ctx, w, h, t, cam, rec, 0, u);
  drawLayer(ctx, rec, 'far', w, h, 0.2, cam);
  skyAnim(name, ctx, w, h, t, cam, rec, 1, u);
  drawLayer(ctx, rec, 'near', w, h, 0.38, cam);
  skyAnim(name, ctx, w, h, t, cam, rec, 2, u);
  ctx.restore();
}

export function drawSky(name, ctx, w, h, t, cam, opts) { drawSkyImpl(name, ctx, w, h, t, cam, opts); }

export const SKIES = Object.freeze(Object.fromEntries(SKY_NAMES.map((n) => [n, (ctx, w, h, t, cam, opts) => drawSkyImpl(n, ctx, w, h, t, cam, opts)])));

// ---------------------------------------------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------------------------------------------

// Place a world point through a camera layer (uses the shared T).
const px = (x, w) => w / 2 + (x - w / 2) * T.s + T.dx;
const py = (y, h) => h / 2 + (y - h / 2) * T.s + T.dy;

function originX(o, def) {
  if (typeof o.x === 'number' && Number.isFinite(o.x)) return o.x;
  if (o.at === 'right') return o.w * 0.78;
  if (o.at === 'center') return o.w * 0.5;
  if (o.at === 'left') return o.w * 0.22;
  return o.w * def;
}

const FX = {
  stars(o) {
    const { rand } = o, n = o.reduced ? 40 : 80, P = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      P[i * 6] = -0.04 + rand() * 1.08; P[i * 6 + 1] = 0.72 * Math.pow(rand(), 1.25);
      P[i * 6 + 2] = 0.8 + Math.pow(rand(), 5) * 3.4; P[i * 6 + 3] = 0.5 + rand() * 1.3;
      P[i * 6 + 4] = rand() * TAU; P[i * 6 + 5] = rand() < 0.2 ? 1 : rand() < 0.2 ? 2 : 0;
    }
    const spr = [star4Sprite('255,255,255'), star4Sprite('255,236,196'), star4Sprite('210,224,255')], dot = dotSprite();
    return {
      render(ctx, a, cam, age) {
        const { w, h, u } = o, sp = o.reduced ? 0.5 : 1;
        camT(cam, w, h, 0.06); applyT(ctx, w, h, T);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < P.length; i += 6) {
          const k = 0.5 + 0.5 * Math.sin(age * P[i + 3] * sp + P[i + 4]);
          const s = P[i + 2] * u, x = P[i] * w, y = P[i + 1] * h;
          ctx.globalAlpha = a * (0.35 + 0.65 * k) * (0.6 + 0.4 * Math.min(1, s / 2));
          if (P[i + 2] > 2.4) { const z = s * (4.2 + 0.8 * k); blit(ctx, spr[P[i + 5]], x, y, z, z); }
          else blit(ctx, dot, x, y, s * 2.4, s * 2.4);
        }
      },
    };
  },

  twinkle(o) {
    const n = o.reduced ? 8 : 14, base = o.seed | 0, spr = [star4Sprite('255,250,225'), star4Sprite('255,225,245'), star4Sprite('220,235,255')];
    const per = new Float32Array(n), off = new Float32Array(n);
    for (let i = 0; i < n; i++) { per[i] = (4 + o.rand() * 3) * (o.reduced ? 1.6 : 1); off[i] = o.rand() * per[i]; }
    return {
      render(ctx, a, cam, age) {
        const { w, h, u } = o;
        camT(cam, w, h, 0.5); applyT(ctx, w, h, T);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < n; i++) {
          const q = (age + off[i]) / per[i], cyc = Math.floor(q), k = q - cyc;
          const env = Math.pow(Math.sin(Math.PI * k), 2);
          if (env < 0.01) continue;
          const x = w * (0.03 + 0.94 * hash01(i, cyc, base)), y = h * (0.04 + 0.56 * hash01(i, cyc, base + 1));
          const s = (16 + 22 * hash01(i, cyc, base + 2)) * u * (0.5 + 0.5 * env);
          ctx.globalAlpha = a * env * 0.9;
          ctx.save(); ctx.translate(x, y); ctx.rotate(0.25 * Math.sin(age * 0.3 + i));
          blit(ctx, spr[i % 3], 0, 0, s * 2, s * 2);
          ctx.restore();
        }
      },
    };
  },

  'shooting-star'(o) {
    const { rand } = o, S = { next: num(o.delay, 0.8), on: false, k: 0, sx: 0, sy: 0, ang: 0, len: 0 };
    const dur = o.reduced ? 3.4 : 2.4, tail = tailSprite(), head = glowSprite('225,235,255'), dot = dotSprite();
    const start = () => {
      const right = rand() < 0.5;
      S.ang = 0.32 + rand() * 0.25; if (!right) S.ang = Math.PI - S.ang;
      S.sx = o.w * (right ? 0.05 + rand() * 0.45 : 0.5 + rand() * 0.45); S.sy = o.h * (0.05 + rand() * 0.2);
      S.len = o.w * (0.3 + rand() * 0.15); S.k = 0; S.on = true;
    };
    return {
      step(dt) {
        if (!S.on) { S.next -= dt; if (S.next <= 0) start(); }
        else { S.k += dt / dur; if (S.k >= 1) { S.on = false; S.next = 6 + rand() * 4; } }
      },
      render(ctx, a, cam) {
        if (!S.on) return;
        const { w, h, u } = o, k = S.k, e = 0.5 - 0.5 * Math.cos(Math.PI * k), env = Math.sin(Math.PI * k);
        camT(cam, w, h, 0.08); applyT(ctx, w, h, T);
        const ca = Math.cos(S.ang), sa = Math.sin(S.ang), hx = S.sx + ca * S.len * e, hy = S.sy + sa * S.len * e;
        ctx.globalCompositeOperation = 'lighter';
        const tl = w * (0.08 + 0.14 * env);
        ctx.globalAlpha = a * Math.pow(env, 0.7) * 0.85;
        ctx.save(); ctx.translate(hx, hy); ctx.rotate(S.ang);
        if (tail) ctx.drawImage(tail, -tl, -6 * u, tl, 12 * u);
        for (let j = 1; j <= 5; j++) {
          ctx.globalAlpha = a * env * 0.5 * (1 - j / 6);
          const dx = -tl * (0.15 + j * 0.13), dy = Math.sin(j * 2.3 + k * 6) * 3 * u;
          blit(ctx, dot, dx, dy, 3.5 * u, 3.5 * u);
        }
        ctx.restore();
        ctx.globalAlpha = a * Math.pow(env, 0.7);
        blit(ctx, head, hx, hy, 34 * u, 34 * u);
      },
    };
  },

  moon(o) { return moonFx(o, false); },
  'moon-rise'(o) { return moonFx(o, true); },

  clouds(o) {
    const { rand } = o, n = o.reduced ? 4 : 7;
    const tint = o.sky === 'dusk' || o.sky === 'dreamy' ? 'warm' : o.sky === 'snowy-night' ? 'snow' : o.sky === 'underwater-night' ? 'sea' : 'moon';
    const spr = [cloudSprite(0, tint), cloudSprite(1, tint), cloudSprite(2, tint)];
    const C = [];
    for (let i = 0; i < n; i++) {
      const d = i / Math.max(1, n - 1);
      C.push({ x: (i / n + rand() * 0.1) * 1.3 - 0.15, y: 0.08 + rand() * 0.38 + d * 0.05, d, wid: 0.26 + d * 0.22 + rand() * 0.08,
        v: (0.004 + d * 0.008) * (o.reduced ? 0.5 : 1), al: 0.45 + d * 0.3, ph: rand() * TAU, sp: spr[i % 3] });
    }
    return {
      step(dt) { for (const c of C) { c.x += c.v * dt; if (c.x - c.wid / 2 > 1.12) c.x = -0.12 - c.wid / 2; } },
      render(ctx, a, cam, age) {
        const { w, h } = o;
        for (const c of C) {
          camT(cam, w, h, 0.1 + c.d * 0.25);
          const cw = c.wid * w * T.s, ch = cw * 0.44;
          ctx.globalAlpha = a * c.al * (0.88 + 0.12 * Math.sin(age * 0.2 + c.ph));
          blit(ctx, c.sp, px(c.x * w, w), py(c.y * h, h), cw, ch);
        }
      },
    };
  },

  fireflies(o) {
    const { rand } = o, n = o.reduced ? 12 : 26, P = new Float32Array(n * 10);
    for (let i = 0; i < n; i++) {
      const b = i * 10;
      P[b] = 0.04 + rand() * 0.92; P[b + 1] = 0.38 + rand() * 0.55; P[b + 2] = 0.04 + rand() * 0.08; P[b + 3] = 0.03 + rand() * 0.06;
      P[b + 4] = 0.12 + rand() * 0.22; P[b + 5] = 0.1 + rand() * 0.2; P[b + 6] = rand() * TAU; P[b + 7] = 0.6 + rand() * 0.9;
      P[b + 8] = rand() * TAU; P[b + 9] = 0.6 + rand() * 0.8;
    }
    const g1 = glowSprite('255,214,110', true), g2 = glowSprite('200,255,120', true), core = glowSprite('255,250,200');
    return {
      render(ctx, a, cam, age) {
        const { w, h, u } = o, t = age * (o.reduced ? 0.5 : 1);
        camT(cam, w, h, 0.7); applyT(ctx, w, h, T);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < P.length; i += 10) {
          const x = w * (P[i] + P[i + 2] * Math.sin(P[i + 4] * t + P[i + 6]) + P[i + 2] * 0.4 * Math.sin(P[i + 4] * 2.7 * t + P[i + 8]));
          const y = h * (P[i + 1] + P[i + 3] * Math.sin(P[i + 5] * t + P[i + 8]) + P[i + 3] * 0.5 * Math.cos(P[i + 5] * 2.1 * t + P[i + 6]));
          const p = 0.5 + 0.5 * Math.sin(P[i + 7] * t + P[i + 6] * 2), k = p * p;
          const s = P[i + 9] * u;
          ctx.globalAlpha = a * (0.1 + 0.5 * k);
          const gs = 40 * s * (0.75 + 0.25 * k);
          blit(ctx, (i / 10) % 3 ? g1 : g2, x, y, gs, gs);
          ctx.globalAlpha = a * (0.25 + 0.75 * k);
          blit(ctx, core, x, y, 12 * s, 12 * s);
        }
      },
    };
  },

  snow(o) {
    const { rand } = o, red = o.reduced ? 0.5 : 1;
    const counts = [Math.round(80 * red), Math.round(46 * red), Math.round(14 * red)];
    const L = [ // depth, size px@540, speed px/s@540, alpha, sway
      [0.35, 2, 22, 0.7, 8], [0.65, 3.8, 38, 0.95, 14], [1.0, 11, 62, 0.5, 22]];
    const F = [];
    for (let l = 0; l < 3; l++) for (let i = 0; i < counts[l]; i++) {
      F.push({ l, x: -0.05 + rand() * 1.1, y: -0.05 + rand() * 1.1, r: L[l][1] * (0.7 + rand() * 0.6), v: L[l][2] * (0.8 + rand() * 0.4) * red,
        ph: rand() * TAU, f: 0.4 + rand() * 0.6 });
    }
    const crisp = glowSprite('245,248,255', true), soft = glowSprite('235,240,255', true);
    let age = 0;
    return {
      step(dt) {
        age += dt;
        for (const f of F) {
          f.y += (f.v / 540) * dt;
          f.x += ((Math.sin(age * f.f + f.ph) * L[f.l][4] + 4) / 960) * dt;
          if (f.y > 1.06) { f.y = -0.06; f.x = -0.05 + rand() * 1.1; }
          if (f.x > 1.06) f.x -= 1.12;
        }
      },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        let lay = -1;
        for (const f of F) {
          if (f.l !== lay) { lay = f.l; camT(cam, w, h, L[lay][0]); ctx.globalAlpha = a * L[lay][3]; }
          const s = f.r * u * T.s * (lay === 2 ? 2.6 : 2.2);
          blit(ctx, lay === 2 ? soft : crisp, px(f.x * w, w), py(f.y * h, h), s, s);
        }
      },
    };
  },

  bubbles(o) {
    const { rand } = o, n = o.reduced ? 12 : 26, red = o.reduced ? 0.5 : 1, B = [];
    for (let i = 0; i < n; i++) {
      const d = rand();
      B.push({ x: rand(), y: rand() * 1.1, d, r: (4 + d * d * 16) * (0.8 + rand() * 0.4), v: (14 + d * 30) * red, ph: rand() * TAU, f: 0.8 + rand() * 1.2 });
    }
    B.sort((p, q) => p.d - q.d);
    const spr = bubbleSprite();
    let age = 0;
    return {
      step(dt) {
        age += dt;
        for (const b of B) { b.y -= (b.v / 540) * dt; if (b.y < -0.08) { b.y = 1.06 + rand() * 0.1; b.x = rand(); } }
      },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        for (const b of B) {
          camT(cam, w, h, 0.5 + 0.5 * b.d);
          const wob = Math.sin(age * b.f * red + b.ph);
          const x = px(b.x * w + wob * 10 * u * (0.5 + b.d), w), y = py(b.y * h, h);
          const fade = clamp(b.y / 0.18, 0, 1);
          ctx.globalAlpha = a * fade * (0.55 + 0.45 * b.d);
          const s = b.r * 2 * u * T.s;
          blit(ctx, spr, x, y, s * (1 + 0.05 * wob), s * (1 - 0.05 * wob));
        }
      },
    };
  },

  sparkles(o) {
    const { rand } = o, n = o.reduced ? 14 : 30, red = o.reduced ? 0.5 : 1, S = [];
    const spr = [star4Sprite('255,246,200'), star4Sprite('255,211,234'), star4Sprite('217,204,255'), star4Sprite('201,240,255')];
    for (let i = 0; i < n; i++) S.push({ x: rand(), y: 0.05 + rand() * 0.9, vx: (rand() - 0.5) * 8, vy: -(3 + rand() * 8), s: 7 + rand() * 12, f: 0.6 + rand() * 1.2, ph: rand() * TAU, c: i % 4 });
    let age = 0;
    return {
      step(dt) {
        age += dt;
        for (const p of S) {
          p.x += (p.vx * red / 960) * dt; p.y += (p.vy * red / 540) * dt;
          if (p.y < -0.05) { p.y = 1.05; p.x = rand(); }
          if (p.x < -0.05) p.x += 1.1; else if (p.x > 1.05) p.x -= 1.1;
        }
      },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        camT(cam, w, h, 0.8); applyT(ctx, w, h, T);
        ctx.globalCompositeOperation = 'lighter';
        for (const p of S) {
          const k = 0.5 + 0.5 * Math.sin(age * p.f * red + p.ph), e = k * k * k;
          ctx.globalAlpha = a * (0.15 + 0.85 * e);
          const s = p.s * u * (0.6 + 0.5 * e) * 2;
          blit(ctx, spr[p.c], p.x * w, p.y * h, s, s);
        }
      },
    };
  },

  'sparkle-burst'(o) {
    const { rand } = o, n = o.reduced ? 26 : 50, P = [];
    const cx = originX(o, 0.5), cy = num(o.y, o.h * 0.45), red = o.reduced ? 0.6 : 1;
    const spr = [star4Sprite('255,246,200'), star4Sprite('255,200,230'), star4Sprite('210,200,255'), star4Sprite('200,240,255')];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU + (rand() - 0.5) * 0.4, sp = (70 + rand() * 170) * red;
      P.push({ x: 0, y: 0, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.85, s: 6 + rand() * 12, ph: rand() * TAU, c: i % 4 });
    }
    const glow = glowSprite('255,225,240', true);
    return {
      life: 3.4, fadeIn: 0.25,
      step(dt) {
        const dr = Math.exp(-1.7 * dt);
        for (const p of P) { p.vx *= dr; p.vy = p.vy * dr - 10 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      },
      render(ctx, a, cam, age) {
        const { w, h, u } = o, k = clamp(age / 3.0, 0, 1);
        camT(cam, w, h, 0.85); applyT(ctx, w, h, T);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.45 * Math.pow(1 - k, 2);
        const bs = h * (0.25 + 0.3 * easeOutCubic(k));
        blit(ctx, glow, cx, cy, bs, bs);
        const rr = h * 0.26 * easeOutCubic(clamp(age / 1.8, 0, 1));
        ctx.strokeStyle = 'rgba(255,215,240,1)';
        ctx.globalAlpha = a * 0.3 * Math.pow(1 - k, 2); ctx.lineWidth = 3 * u;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
        ctx.globalAlpha = a * 0.08 * Math.pow(1 - k, 2); ctx.lineWidth = 12 * u; ctx.stroke();
        for (const p of P) {
          ctx.globalAlpha = a * Math.pow(1 - k, 1.3) * (0.7 + 0.3 * Math.sin(age * 5 + p.ph));
          const s = p.s * u * 2 * (1 - k * 0.4);
          blit(ctx, spr[p.c], cx + p.x * u, cy + p.y * u, s, s);
        }
      },
    };
  },

  hearts(o) {
    const { rand } = o, n = o.reduced ? 8 : 14, red = o.reduced ? 0.5 : 1, H = [];
    const spr = [heartSprite('255,140,190', '240,90,150'), heartSprite('255,180,210', '250,120,170'), heartSprite('215,170,255', '170,120,240')];
    for (let i = 0; i < n; i++) H.push({ x: 0.03 + rand() * 0.94, y: rand() * 1.1, s: 14 + rand() * 18, v: (14 + rand() * 16) * red, f: 0.5 + rand() * 0.6, ph: rand() * TAU, c: i % 3 });
    let age = 0;
    return {
      step(dt) { age += dt; for (const p of H) { p.y -= (p.v / 540) * dt; if (p.y < -0.08) { p.y = 1.08; p.x = 0.03 + rand() * 0.94; } } },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        camT(cam, w, h, 0.85); applyT(ctx, w, h, T);
        for (const p of H) {
          const fade = clamp(p.y / 0.2, 0, 1) * clamp((1.08 - p.y) / 0.15, 0, 1);
          ctx.globalAlpha = a * fade * 0.85;
          const s = p.s * u * (1 + 0.06 * Math.sin(age * 2 * red + p.ph)) * 1.4;
          ctx.save();
          ctx.translate(p.x * w + Math.sin(age * p.f * red + p.ph) * 16 * u, p.y * h);
          ctx.rotate(0.22 * Math.sin(age * p.f * 0.8 * red + p.ph));
          blit(ctx, spr[p.c], 0, 0, s, s);
          ctx.restore();
        }
      },
    };
  },

  petals(o) {
    const { rand } = o, n = o.reduced ? 14 : 30, red = o.reduced ? 0.5 : 1, P = [];
    const spr = [petalSprite('255,235,243', '247,168,200'), petalSprite('255,240,232', '255,184,170'), petalSprite('250,240,255', '214,180,240')];
    for (let i = 0; i < n; i++) {
      P.push({ x: rand() * 1.1 - 0.05, y: rand() * 1.1 - 0.05, s: 9 + rand() * 9, vx: (10 + rand() * 16) * red, vy: (18 + rand() * 18) * red,
        rot: rand() * TAU, spin: (rand() - 0.5) * 1.2 * red, ff: (0.8 + rand() * 1.2) * red, ph: rand() * TAU, c: i % 3 });
    }
    let age = 0;
    return {
      step(dt) {
        age += dt;
        for (const p of P) {
          p.x += (p.vx / 960) * dt; p.y += (p.vy / 540) * dt; p.rot += p.spin * dt;
          if (p.y > 1.06) { p.y = -0.06; p.x = rand() * 1.1 - 0.15; }
          if (p.x > 1.06) p.x -= 1.15;
        }
      },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        camT(cam, w, h, 0.9); applyT(ctx, w, h, T);
        ctx.globalAlpha = a * 0.9;
        for (const p of P) {
          const s = p.s * u * 1.6, flip = Math.cos(age * p.ff + p.ph);
          ctx.save();
          ctx.translate(p.x * w + Math.sin(age * 0.7 + p.ph) * 10 * u, p.y * h);
          ctx.rotate(p.rot); ctx.scale(1, 0.25 + 0.75 * Math.abs(flip));
          blit(ctx, spr[p.c], 0, 0, s, s);
          ctx.restore();
        }
      },
    };
  },

  'northern-lights'(o) {
    return {
      render(ctx, a, cam, age) { drawLights(ctx, o.w, o.h, age * (o.reduced ? 0.5 : 1), a, cam, 0.1, 3, 52, 'fx'); },
    };
  },

  'rainbow-glow'(o) {
    const spr = rainbowSprite(), st = star4Sprite('255,250,230'), n = o.reduced ? 4 : 8, base = o.seed | 0;
    return {
      render(ctx, a, cam, age) {
        const { w, h, u } = o, t = age * (o.reduced ? 0.5 : 1);
        camT(cam, w, h, 0.15); ctx.translate(T.dx, T.dy);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * (0.42 + 0.08 * Math.sin(t * 0.5));
        const sc = cacheScale(ctx, w);
        const img = spr && screenCache('rainbow', w * 1.1 * sc, h * 0.9 * sc, (g, W, H) => g.drawImage(spr, 0, 0, W, H));
        if (img) blitAligned(ctx, img, -w * 0.05, h * 0.02, w * 1.1, h * 0.9);
        else { ctx.strokeStyle = '#ffc0d8'; ctx.beginPath(); ctx.arc(w / 2, h, w * 0.5, Math.PI, TAU); ctx.stroke(); }
        // sparkles drifting along the arc
        // the middle band of the sprite's arc, mapped into the drawn rectangle (an ellipse on screen)
        const rs = 160 - 320 * 0.022 * 3, cx = w / 2, cy = h * 0.02 + h * 0.9 * 1.18;
        const rx = (rs / 320) * w * 1.1, ry = (rs / 180) * h * 0.9;
        for (let i = 0; i < n; i++) {
          const ang = Math.PI * (1.1 + 0.8 * ((hash01(i, 1, base) + t * 0.01 * (0.5 + hash01(i, 2, base))) % 1));
          const k = Math.pow(0.5 + 0.5 * Math.sin(t * (0.7 + hash01(i, 3, base)) + i * 2), 3);
          ctx.globalAlpha = a * 0.8 * k;
          const s = (14 + 10 * hash01(i, 4, base)) * u;
          blit(ctx, st, cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, s, s);
        }
      },
    };
  },

  lanterns(o) {
    const { rand } = o, n = o.reduced ? 6 : 10, red = o.reduced ? 0.5 : 1, L = [];
    for (let i = 0; i < n; i++) L.push({ x: 0.04 + rand() * 0.92, y: rand() * 1.15, z: rand(), ph: rand() * TAU, f: 0.4 + rand() * 0.4 });
    L.sort((p, q) => p.z - q.z);
    const body = lanternSprite(), glow = glowSprite('255,180,100'), inner = glowSprite('255,230,170', true);
    let age = 0;
    return {
      step(dt) { age += dt; for (const l of L) { l.y -= ((5 + 11 * l.z) * red / 540) * dt; if (l.y < -0.12) { l.y = 1.12; l.x = 0.04 + rand() * 0.92; } } },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        for (const l of L) {
          camT(cam, w, h, 0.2 + 0.4 * l.z);
          const lw = (14 + 22 * l.z) * u * T.s, lh = lw * 1.3;
          const x = px(l.x * w + Math.sin(age * l.f * red + l.ph) * 12 * u, w), y = py(l.y * h, h);
          const fl = 0.86 + 0.09 * Math.sin(age * 1.1 + l.ph) + 0.05 * Math.sin(age * 2.9 + l.ph * 2);
          const al = a * (0.5 + 0.5 * l.z) * clamp(l.y / 0.12 + 0.3, 0, 1);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = al * 0.4 * fl;
          blit(ctx, glow, x, y, lw * 4.2, lw * 4.2);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = al;
          ctx.save(); ctx.translate(x, y); ctx.rotate(0.06 * Math.sin(age * l.f * 1.3 * red + l.ph));
          if (body) ctx.drawImage(body, -lw / 2, -lh / 2, lw, lh); else blit(ctx, null, 0, 0, lw, lh);
          ctx.restore();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = al * 0.35 * fl;
          blit(ctx, inner, x, y + lh * 0.08, lw * 1.1, lw * 1.1);
        }
      },
    };
  },

  zzz(o) {
    const ox = originX(o, 0.24), oy = num(o.y, o.h * 0.45), Z = [];
    const every = o.reduced ? 2.4 : 1.6, life = o.reduced ? 6 : 4.6;
    for (let i = 0; i < 6; i++) Z.push({ on: false, t: 0, n: 0 });
    const spr = zSprite();
    let timer = 0.3, count = 0;
    return {
      step(dt) {
        timer -= dt;
        if (timer <= 0) {
          timer += every;
          for (const z of Z) if (!z.on) { z.on = true; z.t = 0; z.n = count++; break; }
        }
        for (const z of Z) if (z.on) { z.t += dt; if (z.t >= life) z.on = false; }
      },
      render(ctx, a, cam) {
        const { w, h, u } = o;
        camT(cam, w, h, 1); applyT(ctx, w, h, T);
        for (const z of Z) {
          if (!z.on) continue;
          const k = z.t / life;
          const x = ox + 50 * u * k + 10 * u * Math.sin(k * TAU * 0.9 + z.n);
          const y = oy - 130 * u * k;
          const s = (18 + 22 * k) * u * (0.8 + 0.2 * (z.n % 3)) * 1.5;
          ctx.globalAlpha = a * clamp(z.t / 0.6, 0, 1) * clamp((1 - k) / 0.35, 0, 1) * 0.95;
          ctx.save(); ctx.translate(x, y); ctx.rotate(-0.15 + 0.12 * Math.sin(k * 5 + z.n));
          blit(ctx, spr, 0, 0, s, s);
          ctx.restore();
        }
      },
    };
  },

  dim(o) {
    const ramp = o.reduced ? 4 : 6, target = clamp(num(o.amount, 0.65), 0, 1), vig = vignetteSprite();
    return {
      fadeIn: 0,
      render(ctx, a, cam, age) {
        const { w, h } = o, k = easeInOut(clamp(age / ramp, 0, 1)) * target * a;
        if (k <= 0.002) return;
        const s = cacheScale(ctx, w);
        // warm dark tint + vignette baked into one full-resolution layer, blitted 1:1
        const img = vig && screenCache('dim', w * s, h * s, (g, W, H) => {
          g.fillStyle = 'rgba(28,12,34,0.42)'; g.fillRect(0, 0, W, H);
          g.drawImage(vig, 0, 0, W, H);
        });
        ctx.globalAlpha = k;
        if (img) blitAligned(ctx, img, 0, 0, w, h);
        else { ctx.fillStyle = 'rgba(28,12,34,0.6)'; ctx.fillRect(0, 0, w, h); }
      },
    };
  },
};

function moonFx(o, rise) {
  const { w, h } = o, R0 = num(o.r, h * 0.075), x0 = originX(o, 0.86), y0 = num(o.y, h * 0.2);
  const body = moonSprite(false), warmBody = rise ? moonSprite(true) : null, halo = moonHaloSprite(), glow = glowSprite('255,240,212', true);
  const riseT = o.reduced ? 14 : 10;
  return {
    render(ctx, a, cam, age) {
      const u = o.h / 540, R = R0 * (o.h / h);
      const k = rise ? easeOutCubic(clamp(age / riseT, 0, 1)) : 1;
      const x = (rise ? lerp(x0 - o.w * 0.05, x0, k) : x0) * (o.w / w);
      const y = (rise ? lerp(o.h * 0.98 + R, y0, k) : y0) * (o.h / h) + Math.sin(age * 0.3) * 1.5 * u;
      camT(cam, o.w, o.h, 0.12); applyT(ctx, o.w, o.h, T);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * (0.8 + 0.08 * Math.sin(age * 0.5)) * (0.4 + 0.6 * k);
      blit(ctx, halo, x, y, R * 13, R * 13);
      ctx.globalAlpha = a * 0.5;
      blit(ctx, glow, x, y, R * 3.6, R * 3.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a;
      if (body) ctx.drawImage(body, x - R * 1.064, y - R * 1.064, R * 2.128, R * 2.128);
      else { ctx.fillStyle = '#fff6da'; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill(); }
      if (warmBody && k < 1) { ctx.globalAlpha = a * (1 - k) * 0.85; ctx.drawImage(warmBody, x - R * 1.064, y - R * 1.064, R * 2.128, R * 2.128); }
    },
  };
}

/**
 * Create one animated effect. Unknown names give a harmless effect that draws nothing (never throws).
 * opts: { w, h, seed, x, y, at, sky, prefersReduced, fadeIn (secs, default 1.4), amount (dim strength 0..1) }
 */
export function createEffect(name, opts = {}) {
  opts = opts || {};
  const w0 = num(opts.w, 960) > 0 ? num(opts.w, 960) : 960, h0 = num(opts.h, 540) > 0 ? num(opts.h, 540) : 540;
  const reduced = !!(opts.prefersReduced ?? opts.reduced ?? opts.reducedMotion);
  const seed = (seedOf(opts.seed) ^ hashStr(name)) >>> 0;
  const o = { w: w0, h: h0, u: h0 / 540, reduced, seed, rand: mulberry32(seed), x: opts.x, y: opts.y, at: opts.at, sky: opts.sky,
    delay: opts.delay, amount: opts.amount, r: opts.r };
  const make = Object.prototype.hasOwnProperty.call(FX, name) ? FX[name] : null;
  let impl = null;
  try { impl = make ? make(o) : null; } catch { impl = null; }
  const fadeIn = num(opts.fadeIn, impl && typeof impl.fadeIn === 'number' ? impl.fadeIn : 1.4);
  let age = 0, fadeLeft = -1, fadeDur = 1;
  const fx = {
    name: String(name),
    layer: EFFECT_LAYERS[name] || 'near',
    known: !!impl,
    done: false,
    update(dt) {
      if (fx.done || !impl) return;
      dt = normDt(dt);
      if (!dt) return;
      age += dt;
      if (impl.step) impl.step(dt, age);
      if (fadeLeft >= 0) { fadeLeft -= dt; if (fadeLeft <= 0) fx.done = true; }
      if (impl.life && age >= impl.life) fx.done = true;
    },
    draw(ctx, t, cam) {
      if (fx.done || !impl || !ctx) return;
      let a = fadeIn > 0 ? easeInOut(clamp(age / fadeIn, 0, 1)) : 1;
      if (fadeLeft >= 0) a *= easeInOut(clamp(fadeLeft / fadeDur, 0, 1));
      if (a <= 0.002) return;
      ctx.save();
      try { impl.render(ctx, a, cam, age); } finally { ctx.restore(); }
    },
    fadeOut(secs = 1.2) { if (fadeLeft < 0) { fadeDur = Math.max(0.05, num(secs, 1.2)); fadeLeft = fadeDur; } },
    resize(w, h) {
      if (num(w, 0) > 0 && num(h, 0) > 0) { o.w = w; o.h = h; o.u = h / 540; }
    },
  };
  return fx;
}
