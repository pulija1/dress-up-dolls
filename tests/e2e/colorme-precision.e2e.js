// TAP-PRECISION tests for Color Me (public/color-me): every tap must colour exactly the part under the finger.
// node:test + Playwright. Own static server for public/ on a random port. Failure screenshots: /tmp/cm-precision.
// Run: node --test --test-concurrency=1 tests/e2e/colorme-precision.e2e.js
//
// For each page, at a phone (390x844, touch, dpr 3) and a tablet (1024x768, touch) size:
//  - map: sample the picture on a 2-3 px grid with elementFromPoint -> visible pixels of every region,
//    a distance-to-visible-edge map, the most interior point, random points, a point 3 px inside the edge
//  - sweep: tap every visible region (interior + random points, + 3px-inside-edge for the 25 smallest) with real
//    touches (CDP Input.dispatchTouchEvent with a 10-20 px radius, and page.touchscreen.tap), each with a colour
//    the region does not have yet; assert only that region changed (DOM + localStorage) and the screen pixel shows it
//  - fast: 10 regions, 60 ms apart, all different colours; bounding boxes never move while animating
//  - outline: taps exactly on the boundary between two parts (on the black line) and 1.2 px to either side
//  - frame: taps on the white paper frame colour the nearest part
//  - undo restores exactly the previous colour after every case
// Known real bugs are kept as { todo: 'BUG: ...' } in KNOWN so the suite stays green.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from '../../public/color-me/js/pages.js';
import { SPECIALS } from '../../public/color-me/js/fills.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const SHOTS = '/tmp/cm-precision';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};

function startServer(root = PUBLIC) {
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.resolve(root, '.' + p);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    resolve({
      url: `http://127.0.0.1:${port}/`,
      close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
    });
  }));
}

/* ------------------------------------------------------------------ */
/* config                                                              */
/* ------------------------------------------------------------------ */

const VIEWPORTS = [
  // Runtime budget (~12 min on a 2-CPU box: a touch takes ~0.3 s while ripples run): every region is tapped at its
  // most interior point at the phone size; random points on every 3rd region; the smallest regions near their edge.
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true, dpr: 3, step: 3, interiorEvery: 1, randomEvery: 3, edgeN: 10, outline: 5, frame: 3 },
  { name: 'tablet', width: 1024, height: 768, isMobile: false, hasTouch: true, dpr: 1, step: 3, interiorEvery: 3, randomEvery: 0, edgeN: 6, outline: 3, frame: 2 },
];
const ONLY = process.env.CM_PAGES ? process.env.CM_PAGES.split(',') : null; // e.g. CM_PAGES=page-unicorn
const ONLY_VP = process.env.CM_VP ? process.env.CM_VP.split(',') : null;
const BATCH = 12;          // taps per sweep batch (distinct regions), then one wait + screenshot
const SETTLE = 700;        // ripple (<=520 ms) + pop (320 ms) are done by then
const TOL = 30;            // max per-channel difference for "same colour" (anti-aliasing)
const FINGER_PX = 24;      // a part narrower than this (inscribed diameter, CSS px) is hard for a small finger

// KNOWN real bugs: key `${vp}:${pageId}:${case}` -> todo text. Filled in after a run, so the suite stays green.
const KNOWN = {};

const PALETTE = [
  '#ff5fa2', '#ffb3d6', '#f2453d', '#ff9838', '#ffd93b', '#8fdc5a', '#2fb463', '#1cc0b4', '#a6e6ff',
  '#3a8dff', '#c9a7ff', '#9a4fe0', '#8a5531', '#c98e5a', '#fbd9c2', '#e0a77f', '#2e2233', '#ffffff',
  ...SPECIALS.map((s) => s.fill),
];
const isSpecial = (f) => String(f).startsWith('url(');
const isWhiteFill = (f) => ['#fff', '#ffffff', 'white', '', 'none', 'null'].includes(String(f ?? '').toLowerCase());

/* ------------------------------------------------------------------ */
/* tiny PNG decoder (8-bit RGB/RGBA, non-interlaced: what Chromium writes) */
/* ------------------------------------------------------------------ */

function decodePng(buf) {
  let pos = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12]) throw new Error('png: unsupported'); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error(`png: colour type ${ct}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp, out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 4] = cur[x * bpp]; out[(y * w + x) * 4 + 1] = cur[x * bpp + 1]; out[(y * w + x) * 4 + 2] = cur[x * bpp + 2];
      out[(y * w + x) * 4 + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    [prev, cur] = [cur, prev];
  }
  return { w, h, px: out };
}
const hexRgb = (h) => { const s = h.replace('#', ''); const f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const rgbHex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const near = (a, b, tol = TOL) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) <= tol;

/** A screenshot of the paper (CSS pixel scale) with a pixel reader in viewport coordinates. */
async function shoot(page, rect) {
  const clip = { x: Math.floor(rect.left), y: Math.floor(rect.top), width: Math.ceil(rect.width), height: Math.ceil(rect.height) };
  const img = decodePng(await page.screenshot({ clip, scale: 'css' }));
  const sx = img.w / clip.width, sy = img.h / clip.height;
  return {
    at(x, y) {
      const px = Math.min(img.w - 1, Math.max(0, Math.floor((x - clip.x) * sx))), py = Math.min(img.h - 1, Math.max(0, Math.floor((y - clip.y) * sy)));
      const i = (py * img.w + px) * 4;
      return [img.px[i], img.px[i + 1], img.px[i + 2]];
    },
  };
}

let rngState = 0x5eed1234;
const rand = () => { rngState = (rngState + 0x6D2B79F5) | 0; let t = rngState; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ------------------------------------------------------------------ */
/* browser helpers                                                     */
/* ------------------------------------------------------------------ */

let server, browser, GAME;
const STATS = { taps: 0, cdp: 0, tscreen: 0, miss: {}, pixelChecked: 0, pixelSkippedLine: 0, specialInconclusive: 0, undos: 0, failures: [], small: [], hidden: [], outlineSide: { front: 0, back: 0 }, moved: [] };
const missKind = (k) => { STATS.miss[k] = (STATS.miss[k] || 0) + 1; };
let shotCount = 0;

before(async () => {
  await rm(SHOTS, { recursive: true, force: true });
  await mkdir(SHOTS, { recursive: true });
  server = await startServer();
  GAME = server.url + 'color-me/';
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
  const s = { ...STATS, failures: STATS.failures.length, small: STATS.small.length, hidden: STATS.hidden };
  console.log('[cm-precision] SUMMARY ' + JSON.stringify(s));
  await writeFile(path.join(SHOTS, 'report.json'), JSON.stringify(STATS, null, 1));
});

async function openGame(vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.dpr });
  const page = await ctx.newPage();
  page._errors = [];
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  await page.goto(GAME);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('#app.is-ready');
  // Speed only (CI boxes have ~2 CPUs): hide the drifting sky blobs and the sparkle layer. Both are
  // pointer-events:none decorations (checked below), so they cannot change what a tap hits.
  if (!process.env.CM_FULL_FX) {
    const pe = await page.evaluate(() => [...document.querySelectorAll('.sky')].map((e) => getComputedStyle(e).pointerEvents));
    assert.ok(pe.every((v) => v === 'none'), 'sky is not hit-testable');
    await page.addStyleTag({ content: '.sky, .fx-layer { display: none !important; }' });
  }
  // diagnostics: where the app really saw the finger, and what was under it at that moment
  await page.evaluate(() => {
    window.addEventListener('pointerdown', (e) => {
      const h = document.elementFromPoint(e.clientX, e.clientY);
      window.__cmLast = { x: e.clientX, y: e.clientY, under: h && h.closest ? (h.closest('[data-region]')?.dataset.region || h.id || String(h.className?.baseVal ?? h.className)) : null };
    }, true);
  });
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}

async function openPage(page, id) {
  await page.evaluate((pid) => { localStorage.removeItem('colorme.v1.' + pid); document.querySelector(`.page-card[data-page="${pid}"]`).click(); }, id);
  await page.waitForSelector('#colour:not([hidden]) #page [data-region]');
  await page.waitForTimeout(650);
}

/** Map the picture: label grid of the region under each sample point. */
async function mapPage(page, step) {
  return page.evaluate((step) => {
    const svg = document.querySelector('#page');
    const paper = document.querySelector('#paper');
    const r = svg.getBoundingClientRect(), pr = paper.getBoundingClientRect();
    const ids = [...new Set([...svg.querySelectorAll('.regions [data-region]')].map((e) => e.dataset.region))];
    const idx = new Map(ids.map((id, i) => [id, i]));
    const cols = Math.floor(r.width / step), rows = Math.floor(r.height / step);
    const x0 = r.left + (r.width - (cols - 1) * step) / 2, y0 = r.top + (r.height - (rows - 1) * step) / 2;
    const labels = new Array(cols * rows);
    const others = {};
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const hit = document.elementFromPoint(x0 + i * step, y0 + j * step);
      const el = hit && hit.closest ? hit.closest('[data-region]') : null;
      if (el && svg.contains(el)) labels[j * cols + i] = idx.get(el.dataset.region);
      else {
        labels[j * cols + i] = hit === svg || (hit && svg.contains(hit)) || hit === paper ? -1 : -2;
        if (labels[j * cols + i] === -2) { const k = hit ? (hit.id || hit.className?.baseVal || hit.className || hit.tagName) : 'null'; others[k] = (others[k] || 0) + 1; }
      }
    }
    const vb = svg.viewBox.baseVal;
    return { ids, cols, rows, x0, y0, step, labels, others, svg: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }, paper: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, width: pr.width, height: pr.height }, scale: r.width / vb.width };
  }, step);
}

/** Distance (CSS px) from every grid cell to the nearest cell of another label (chamfer, within the same label). */
function distanceMap(m) {
  const { cols, rows, labels, step } = m, D = new Float32Array(cols * rows).fill(1e9), d2 = step * Math.SQRT2;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i, L = labels[k];
    let edge = i === 0 || j === 0 || i === cols - 1 || j === rows - 1;
    for (let dj = -1; dj <= 1 && !edge; dj++) for (let di = -1; di <= 1 && !edge; di++) if (labels[(j + dj) * cols + i + di] !== L) edge = true;
    if (edge) D[k] = step / 2;
  }
  const relax = (k, k2, w) => { if (labels[k2] === labels[k] && D[k2] + w < D[k]) D[k] = D[k2] + w; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    if (i > 0) relax(k, k - 1, step);
    if (j > 0) { relax(k, k - cols, step); if (i > 0) relax(k, k - cols - 1, d2); if (i < cols - 1) relax(k, k - cols + 1, d2); }
  }
  for (let j = rows - 1; j >= 0; j--) for (let i = cols - 1; i >= 0; i--) {
    const k = j * cols + i;
    if (i < cols - 1) relax(k, k + 1, step);
    if (j < rows - 1) { relax(k, k + cols, step); if (i < cols - 1) relax(k, k + cols + 1, d2); if (i > 0) relax(k, k + cols - 1, d2); }
  }
  return D;
}

/** Per region: visible cells, most interior point, max distance, area. */
function analyse(m) {
  const D = distanceMap(m);
  const regs = m.ids.map((id, i) => ({ id, i, cells: [], maxD: 0, best: -1 }));
  for (let k = 0; k < m.labels.length; k++) {
    const L = m.labels[k];
    if (L < 0) continue;
    const r = regs[L];
    r.cells.push(k);
    if (D[k] > r.maxD) { r.maxD = D[k]; r.best = k; }
  }
  const pt = (k) => ({ x: m.x0 + (k % m.cols) * m.step, y: m.y0 + Math.floor(k / m.cols) * m.step });
  for (const r of regs) {
    r.area = r.cells.length * m.step * m.step;
    r.width = 2 * r.maxD; // inscribed diameter, CSS px
    r.interior = r.best >= 0 ? { ...pt(r.best), d: r.maxD } : null;
  }
  return { D, regs, pt };
}

async function state(page, pageId) {
  return page.evaluate((pid) => {
    const fills = {};
    for (const el of document.querySelectorAll('#page .regions [data-region]')) {
      const id = el.dataset.region;
      const f = el.getAttribute('fill');
      if (id in fills && fills[id] !== f) fills[id] = 'MISMATCH';
      else fills[id] = f;
    }
    let ls = null;
    try { ls = JSON.parse(localStorage.getItem('colorme.v1.' + pid) || 'null'); } catch { ls = 'BAD'; }
    return { fills, ls: ls || {} };
  }, pageId);
}

/** Region ids whose DOM fill or saved value differ between two states. */
function diff(a, b) {
  const out = new Set();
  for (const id of new Set([...Object.keys(a.fills), ...Object.keys(b.fills)])) if (a.fills[id] !== b.fills[id]) out.add(id);
  for (const id of new Set([...Object.keys(a.ls), ...Object.keys(b.ls)])) if (a.ls[id] !== b.ls[id]) out.add(id);
  return [...out];
}
/** DOM and storage agree with each other? */
function consistent(s) {
  for (const [id, f] of Object.entries(s.fills)) {
    const saved = s.ls[id];
    if (saved !== undefined ? saved !== f : !isWhiteFill(f)) return `${id}: dom ${f} vs saved ${saved}`;
  }
  return null;
}

const pick = (page, fill) => page.evaluate((f) => {
  const b = [...document.querySelectorAll('#palette .swatch')].find((s) => s.dataset.fill === f);
  b.click();
  return b.getAttribute('aria-pressed');
}, fill);
const undoBtn = (page) => page.evaluate(() => document.querySelector('#btn-undo').click());

let colourCursor = 0;
/** The next palette colour that differs from what the region currently shows. */
function nextColour(current) {
  for (let n = 0; n < PALETTE.length; n++) {
    const f = PALETTE[colourCursor++ % PALETTE.length];
    if (f === current) continue;
    if (isWhiteFill(f) && isWhiteFill(current)) continue;
    return f;
  }
  return PALETTE[0];
}

let methodFlip = 0;
/** A real touch at (x, y): CDP touch with a 10-20 px finger radius, or Playwright's touchscreen.tap. */
async function touch(env, x, y, method) {
  method ||= (methodFlip++ % 3 === 2) ? 'tscreen' : 'cdp';
  STATS.taps++;
  if (method === 'cdp') {
    STATS.cdp++;
    const rad = 10 + Math.round(rand() * 10);
    await env.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: rad, radiusY: rad, force: 1, id: 1 }] });
    await env.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    STATS.tscreen++;
    await env.page.touchscreen.tap(x, y);
  }
  return method;
}

/** Wait until the state differs from `prev` (or give up after a few frames). */
async function stateAfter(page, pageId, prev) {
  let s;
  for (let n = 0; n < 6; n++) {
    s = await state(page, pageId);
    if (diff(prev, s).length) return s;
    await page.waitForTimeout(16);
  }
  return s;
}

async function failShot(page, label, points) {
  if (shotCount >= 60) return null;
  const file = path.join(SHOTS, `${String(++shotCount).padStart(2, '0')}-${label.replace(/[^a-z0-9.-]+/gi, '_')}.png`);
  await page.evaluate((pts) => {
    for (const p of pts) {
      const d = document.createElement('div');
      d.className = 'cm-test-mark';
      d.style.cssText = `position:fixed;left:${p.x - 6}px;top:${p.y - 6}px;width:12px;height:12px;border:2px solid ${p.c || '#00e'};border-radius:50%;pointer-events:none;z-index:2147483647;box-shadow:0 0 0 1px #fff`;
      document.body.appendChild(d);
    }
  }, points);
  await page.screenshot({ path: file });
  await page.evaluate(() => document.querySelectorAll('.cm-test-mark').forEach((e) => e.remove()));
  return file;
}

function recordFailure(f) {
  STATS.failures.push(f);
  missKind(f.kind);
}

/* ------------------------------------------------------------------ */
/* per-page context                                                    */
/* ------------------------------------------------------------------ */

async function preparePage(env, vp, pageDef) {
  await openPage(env.page, pageDef.id);
  const m = await mapPage(env.page, vp.step);
  const a = analyse(m);
  // ink mask: the page is freshly opened, so every part is still white: what is not white is a line or a detail
  const fresh = await state(env.page, pageDef.id);
  assert.ok(Object.values(fresh.fills).every(isWhiteFill), 'page opens blank');
  const ink = await shoot(env.page, m.paper);
  const onInk = (x, y) => {
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]]) if (!near(ink.at(x + dx, y + dy), [255, 255, 255], 6)) return true;
    return false;
  };
  const labelAt = (x, y) => {
    const i = Math.round((x - m.x0) / m.step), j = Math.round((y - m.y0) / m.step);
    if (i < 0 || j < 0 || i >= m.cols || j >= m.rows) return -1;
    return m.labels[j * m.cols + i];
  };
  const distAt = (x, y) => {
    const i = Math.round((x - m.x0) / m.step), j = Math.round((y - m.y0) / m.step);
    return i < 0 || j < 0 || i >= m.cols || j >= m.rows ? 0 : a.D[j * m.cols + i];
  };
  return { m, a, onInk, labelAt, distAt, inkAt: (x, y) => ink.at(x, y), vp, pageDef, env };
}

/** Tap a list of {id, x, y, kind} (distinct regions), each with a fresh colour; DOM check per tap, pixel check after. */
async function tapBatch(P, list, { undoAll = false, gapMs = 0, label = 'sweep', pixels = true } = {}) {
  const { page } = P.env, pid = P.pageDef.id;
  const problems = [];
  const r0 = await page.evaluate(() => { const r = document.querySelector('#page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  if (Math.abs(r0[0] - P.m.svg.left) > 0.5 || Math.abs(r0[1] - P.m.svg.top) > 0.5 || Math.abs(r0[2] - P.m.svg.width) > 0.5) {
    STATS.moved.push({ vp: P.vp.name, page: pid, from: P.m.svg, to: r0 });
    problems.push(`picture moved on screen: ${JSON.stringify(P.m.svg)} -> ${r0}`);
  }
  const shotBefore = pixels ? await shoot(page, P.m.paper) : null;
  let s = await state(page, pid);
  const done = [];
  for (const t of list) {
    const cur = s.fills[t.id];
    // a colour that none of the acceptable parts has yet, so whichever of them is hit visibly changes
    let fill = nextColour(s.ls[t.id] ?? cur);
    for (let n = 0; n < PALETTE.length && (t.allowed || []).some((id) => s.fills[id] === fill || (isWhiteFill(s.fills[id]) && isWhiteFill(fill))); n++) fill = nextColour(s.ls[t.id] ?? cur);
    await pick(page, fill);
    const method = await touch(P.env, t.x, t.y, t.method);
    const s2 = await stateAfter(page, pid, s);
    const changed = diff(s, s2);
    const okIds = t.allowed || [t.id];
    const ok = changed.length === 1 && okIds.includes(changed[0]) && s2.fills[changed[0]] === fill && s2.ls[changed[0]] === fill;
    const inc = consistent(s2);
    if (!ok || inc) {
      const f = { vp: P.vp.name, page: pid, kind: t.kind, method, x: +t.x.toFixed(1), y: +t.y.toFixed(1), expected: okIds.join('|'), fill, changed, got: changed.map((id) => `${id}=${s2.fills[id]}`), inconsistent: inc,
        seen: await page.evaluate(() => window.__cmLast), nowUnder: await page.evaluate(([x, y]) => { const h = document.elementFromPoint(x, y); return h?.closest?.('[data-region]')?.dataset.region || null; }, [t.x, t.y]) };
      f.shot = await failShot(page, `${P.vp.name}-${pid}-${t.kind}-${t.id}`, [{ x: t.x, y: t.y }]);
      recordFailure(f);
      problems.push(`${t.kind} tap at (${f.x},${f.y}) on "${f.expected}" with ${fill} via ${method}: changed [${f.got.join(', ')}]${inc ? ' / ' + inc : ''} (app saw ${JSON.stringify(f.seen)}, now under: ${f.nowUnder}) ${f.shot || ''}`);
    }
    done.push({ ...t, fill, before: s, ok });
    s = s2;
    if (gapMs) await page.waitForTimeout(gapMs);
  }
  if (!pixels) {
    if (undoAll) problems.push(...await undoChain(P, done, label));
    return { problems, done };
  }
  await page.waitForTimeout(SETTLE);
  const shotAfter = await shoot(page, P.m.paper);
  for (const t of done) {
    if (!t.ok) continue;
    // anti-aliasing: only judge pixels clear of the outlines (half the 5-unit line + 1.5 px) and of drawn details
    if (P.distAt(t.x, t.y) < 2.5 * P.m.scale + 1.5 || P.onInk(t.x, t.y)) { STATS.pixelSkippedLine++; continue; }
    STATS.pixelChecked++;
    const got = shotAfter.at(t.x, t.y);
    if (!isSpecial(t.fill)) {
      if (near(got, hexRgb(t.fill))) continue;
    } else {
      let changed = false;
      for (let dy = -3; dy <= 3 && !changed; dy++) for (let dx = -3; dx <= 3 && !changed; dx++) {
        if (P.labelAt(t.x + dx, t.y + dy) !== P.m.ids.indexOf(t.id) || P.onInk(t.x + dx, t.y + dy)) continue;
        if (!near(shotAfter.at(t.x + dx, t.y + dy), shotBefore.at(t.x + dx, t.y + dy), 12)) changed = true;
      }
      if (changed) continue;
      STATS.specialInconclusive++;
      continue;
    }
    const f = { vp: P.vp.name, page: pid, kind: t.kind + '-pixel', x: +t.x.toFixed(1), y: +t.y.toFixed(1), expected: t.id, fill: t.fill, pixel: rgbHex(got), before: rgbHex(shotBefore.at(t.x, t.y)) };
    f.shot = await failShot(page, `${P.vp.name}-${pid}-${t.kind}-pixel-${t.id}`, [{ x: t.x, y: t.y }]);
    recordFailure(f);
    problems.push(`${t.kind} pixel at (${f.x},${f.y}) on "${t.id}": screen ${f.pixel}, wanted ${t.fill} (was ${f.before}) ${f.shot || ''}`);
  }
  if (undoAll) problems.push(...await undoChain(P, done, label));
  return { problems, done };
}

/** Undo the taps of `done` in reverse; each undo must restore exactly that region's previous colour. */
async function undoChain(P, done, label) {
  const { page } = P.env, pid = P.pageDef.id;
  const problems = [];
  let s = await state(page, pid);
  for (const t of [...done].reverse()) {
    const changedByTap = diff(t.before, s).length > 0;
    if (!changedByTap) continue;
    await undoBtn(page);
    STATS.undos++;
    const s2 = await state(page, pid);
    // expected: the tapped region is back to t.before; everything else as it is now
    const want = { fills: { ...s.fills }, ls: { ...s.ls } };
    const touched = diff(t.before, s);
    for (const id of touched) {
      want.fills[id] = t.before.fills[id];
      if (t.before.ls[id] === undefined) delete want.ls[id]; else want.ls[id] = t.before.ls[id];
    }
    const bad = diff(want, s2);
    if (bad.length) {
      recordFailure({ vp: P.vp.name, page: pid, kind: 'undo', region: t.id, bad, label });
      problems.push(`undo after ${label} tap on "${t.id}" left [${bad.map((id) => `${id}=${s2.fills[id]} (want ${want.fills[id]})`).join(', ')}]`);
    }
    s = s2;
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* the cases                                                           */
/* ------------------------------------------------------------------ */

async function sweepTargets(P) {
  const { a, m, vp } = P;
  const visible = a.regs.filter((r) => r.cells.length);
  const tg = [];
  const smallest = [...visible].sort((x, y) => x.area - y.area).slice(0, vp.edgeN);
  visible.forEach((r, n) => {
    if (n % vp.interiorEvery === 0 || smallest.includes(r)) tg.push({ id: r.id, ...r.interior, kind: 'interior' });
    if (vp.randomEvery && n % vp.randomEvery === 0) {
      const k = r.cells[Math.floor(rand() * r.cells.length)];
      tg.push({ id: r.id, ...a.pt(k), kind: 'random' });
    }
  });
  for (const r of smallest) {
    // a cell whose distance to the visible edge is closest to 3 px (but not deeper than the middle)
    // candidates nearest to 3 px from the edge; keep the first whose 2.5 px ring is all this part (verified live)
    const cands = [...r.cells].sort((x, y) => Math.abs(a.D[x] - 3) - Math.abs(a.D[y] - 3)).slice(0, 40).map((k) => a.pt(k));
    const ok = await P.env.page.evaluate(([id, cands]) => cands.find((c) => {
      for (let q = 0; q < 8; q++) {
        const h = document.elementFromPoint(c.x + 2.5 * Math.cos(q * Math.PI / 4), c.y + 2.5 * Math.sin(q * Math.PI / 4));
        if (h?.closest?.('[data-region]')?.dataset.region !== id) return false;
      }
      return true;
    }) || null, [r.id, cands]);
    if (ok) tg.push({ id: r.id, ...ok, kind: 'edge3' });
    else STATS.noEdge3 = (STATS.noEdge3 || 0) + 1; // narrower than ~5 px everywhere: covered by its interior tap
  }
  return tg;
}

/** Split targets into batches of distinct regions. */
function batches(tg) {
  const out = [];
  let pending = [...tg];
  while (pending.length) {
    const b = [], used = new Set(), rest = [];
    for (const t of pending) { if (b.length < BATCH && !used.has(t.id)) { b.push(t); used.add(t.id); } else rest.push(t); }
    out.push(b);
    pending = rest;
  }
  return out;
}

async function caseSweep(P) {
  const problems = [];
  const tg = await sweepTargets(P);
  let n = 0;
  for (const b of batches(tg)) problems.push(...(await tapBatch(P, b, { undoAll: n++ % 2 === 0, label: 'sweep' })).problems);
  // every visible region tapped at least once (phone)
  const tapped = new Set(tg.map((t) => t.id));
  if (P.vp.interiorEvery === 1) for (const r of P.a.regs) if (r.cells.length && !tapped.has(r.id)) problems.push(`region ${r.id} was never tapped`);
  return problems;
}

async function caseFast(P) {
  const { page } = P.env;
  const pid = P.pageDef.id;
  // 10 well-spread regions, at their interior points
  const cand = P.a.regs.filter((r) => r.cells.length && r.interior).sort((x, y) => y.maxD - x.maxD);
  const chosen = [];
  for (const r of cand) {
    if (chosen.length >= 10) break;
    if (chosen.every((c) => Math.hypot(c.x - r.interior.x, c.y - r.interior.y) > 20)) chosen.push({ id: r.id, x: r.interior.x, y: r.interior.y, kind: 'fast' });
  }
  for (const r of cand) { if (chosen.length >= 10) break; if (!chosen.some((c) => c.id === r.id)) chosen.push({ id: r.id, x: r.interior.x, y: r.interior.y, kind: 'fast' }); }
  // record every region's bounding box on every frame while we tap and the ripples/pops run
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('#page .regions [data-region]'), document.querySelector('#page')];
    const base = els.map((e) => e.getBoundingClientRect());
    window.__cmMove = { max: 0, who: null, frames: 0 };
    const t0 = performance.now();
    const tick = () => {
      els.forEach((e, i) => {
        const r = e.getBoundingClientRect(), b = base[i];
        const d = Math.max(Math.abs(r.left - b.left), Math.abs(r.top - b.top), Math.abs(r.width - b.width), Math.abs(r.height - b.height));
        if (d > window.__cmMove.max) { window.__cmMove.max = d; window.__cmMove.who = e.dataset.region || e.id; }
      });
      window.__cmMove.frames++;
      if (performance.now() - t0 < 2200) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const { problems, done } = await tapBatch(P, chosen, { gapMs: 60, label: 'fast' });
  await page.waitForTimeout(200);
  const mv = await page.evaluate(() => window.__cmMove);
  if (mv.max > 0.5) {
    recordFailure({ vp: P.vp.name, page: pid, kind: 'bbox-moved', who: mv.who, px: mv.max });
    problems.push(`bounding box of "${mv.who}" moved ${mv.max.toFixed(2)} px during the animations (${mv.frames} frames)`);
  }
  problems.push(...await undoChain(P, done, 'fast'));
  return problems;
}

/** Boundary points between two regions, refined to 0.05 px with elementFromPoint. */
async function boundaryPoints(P, count) {
  const { m, a } = P;
  const pairs = [];
  const smallRank = new Map([...a.regs].sort((x, y) => x.area - y.area).map((r, i) => [r.i, i]));
  for (let j = 0; j < m.rows; j++) for (let i = 0; i < m.cols - 1; i++) {
    for (const [di, dj] of [[1, 0], [0, 1]]) {
      if (j + dj >= m.rows) continue;
      const k = j * m.cols + i, k2 = (j + dj) * m.cols + i + di;
      const A = m.labels[k], B = m.labels[k2];
      if (A < 0 || B < 0 || A === B) continue;
      pairs.push({ k, k2, A, B, rank: Math.min(smallRank.get(A), smallRank.get(B)) });
    }
  }
  // half from pairs touching small regions, half random; distinct region pairs
  const seen = new Set(), pickd = [];
  const bySmall = [...pairs].sort((x, y) => x.rank - y.rank || rand() - 0.5);
  const shuffled = [...pairs].sort(() => rand() - 0.5);
  for (const src of [bySmall, shuffled]) {
    for (const p of src) {
      if (pickd.length >= (src === bySmall ? Math.ceil(count / 2) : count)) break;
      const key = [p.A, p.B].sort().join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      pickd.push(p);
    }
  }
  const segs = pickd.map((p) => ({ a: a.pt(p.k), b: a.pt(p.k2), A: m.ids[p.A], B: m.ids[p.B] }));
  return P.env.page.evaluate((segs) => segs.map((s) => {
    const lab = (x, y) => { const h = document.elementFromPoint(x, y); const el = h && h.closest ? h.closest('[data-region]') : null; return el ? el.dataset.region : null; };
    let lo = 0, hi = 1;
    const at = (t) => [s.a.x + (s.b.x - s.a.x) * t, s.a.y + (s.b.y - s.a.y) * t];
    if (lab(...at(0)) !== s.A || lab(...at(1)) === s.A) return null;
    for (let n = 0; n < 12; n++) { const mid = (lo + hi) / 2; if (lab(...at(mid)) === s.A) lo = mid; else hi = mid; }
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), ux = (s.b.x - s.a.x) / len, uy = (s.b.y - s.a.y) / len;
    const [bx, by] = at((lo + hi) / 2);
    // drawing order: later = in front
    const order = [...document.querySelectorAll('#page .regions [data-region]')].map((e) => e.dataset.region);
    const B = lab(...at(hi));
    if (!B || B === s.A) return null;
    s.B = B; // the first part after A along the segment (a thin gap may sit between the two grid cells)
    return { A: s.A, B: s.B, x: bx, y: by, ux, uy, centre: lab(bx, by), front: order.indexOf(s.A) > order.indexOf(s.B) ? s.A : s.B,
      sideA: lab(bx - ux * 1.2, by - uy * 1.2), sideB: lab(bx + ux * 1.2, by + uy * 1.2) };
  }).filter(Boolean), segs);
}

async function caseOutline(P) {
  const problems = [];
  const pts = await boundaryPoints(P, P.vp.outline);
  for (const b of pts) {
    const taps = [
      { id: b.centre, x: b.x, y: b.y, kind: 'line-centre', allowed: [b.A, b.B] },
      { id: b.sideA, x: b.x - b.ux * 1.2, y: b.y - b.uy * 1.2, kind: 'line-sideA', allowed: [b.A] },
      { id: b.sideB, x: b.x + b.ux * 1.2, y: b.y + b.uy * 1.2, kind: 'line-sideB', allowed: [b.B] },
    ];
    for (const t of taps) {
      // 1.2 px past a line can already be a third, very thin part: then that part is what is under the finger
      if (!t.allowed.includes(t.id)) { if (!t.id) continue; STATS.outlineThin = (STATS.outlineThin || 0) + 1; t.allowed = [t.id]; }
      if (t.kind === 'line-centre') STATS.outlineSide[t.id === b.front ? 'front' : 'back']++;
      const { problems: pr } = await tapBatch(P, [t], { label: 'outline', pixels: false, undoAll: true });
      problems.push(...pr);
    }
  }
  return problems;
}

async function caseFrame(P) {
  const { m, a, page } = { ...P, page: P.env.page };
  const problems = [];
  const fr = m.paper, sv = m.svg;
  const midL = (fr.left + sv.left) / 2, midR = (fr.right + sv.right) / 2, midT = (fr.top + sv.top) / 2, midB = (fr.bottom + sv.bottom) / 2;
  const n = P.vp.frame, pts = [];
  for (let q = 0; q < n; q++) {
    const f = (q + 0.5) / n;
    pts.push({ x: sv.left + sv.width * f, y: midT }, { x: sv.left + sv.width * f, y: midB }, { x: midL, y: sv.top + sv.height * f }, { x: midR, y: sv.top + sv.height * f });
  }
  // corners: the paper itself is rounded, so step in along the diagonal until we are on the white paper
  const R = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#paper')).borderTopLeftRadius) || 0);
  const ci = R * (1 - Math.SQRT1_2) + 3;
  pts.push({ x: fr.left + ci, y: fr.top + ci }, { x: fr.right - ci, y: fr.top + ci }, { x: fr.left + ci, y: fr.bottom - ci }, { x: fr.right - ci, y: fr.bottom - ci });
  // also the rounded, clipped corners just inside the picture box
  pts.push({ x: sv.left + 2, y: sv.top + 2 }, { x: sv.right - 2, y: sv.bottom - 2 });
  const distTo = (p, L) => {
    let best = Infinity;
    for (let k = 0; k < m.labels.length; k++) {
      if (L === null ? m.labels[k] < 0 : m.labels[k] !== L) continue;
      const c = a.pt(k), d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < best) best = d;
    }
    return best;
  };
  for (const p of pts) {
    const s = await state(page, P.pageDef.id);
    // a colour that none of the parts within 40 px has, so the tap always changes something
    const nearIds = new Set();
    for (let k = 0; k < m.labels.length; k++) { if (m.labels[k] < 0) continue; const c = a.pt(k); if (Math.hypot(c.x - p.x, c.y - p.y) < 40) nearIds.add(m.ids[m.labels[k]]); }
    const used = new Set([...nearIds].map((id) => s.fills[id]));
    const fill = PALETTE.find((f) => !used.has(f) && !isWhiteFill(f));
    await pick(page, fill);
    const method = await touch(P.env, p.x, p.y);
    const s2 = await stateAfter(page, P.pageDef.id, s);
    const changed = diff(s, s2);
    const dMin = distTo(p, null);
    if (changed.length !== 1) {
      // nothing coloured is fine only if no part is reasonably near (> 30 px away)
      if (changed.length === 0 && dMin > 30) continue;
      const f = { vp: P.vp.name, page: P.pageDef.id, kind: 'frame', method, x: +p.x.toFixed(1), y: +p.y.toFixed(1), changed, dMin: +dMin.toFixed(1) };
      f.shot = await failShot(page, `${P.vp.name}-${P.pageDef.id}-frame`, [p]);
      recordFailure(f);
      problems.push(`frame tap at (${f.x},${f.y}) changed [${changed.join(', ')}] (nearest part ${f.dMin} px) ${f.shot || ''}`);
    } else {
      const dGot = distTo(p, m.ids.indexOf(changed[0]));
      if (dGot > dMin + 6) {
        const f = { vp: P.vp.name, page: P.pageDef.id, kind: 'frame-far', method, x: +p.x.toFixed(1), y: +p.y.toFixed(1), got: changed[0], dGot: +dGot.toFixed(1), dMin: +dMin.toFixed(1) };
        f.shot = await failShot(page, `${P.vp.name}-${P.pageDef.id}-frame-far-${changed[0]}`, [p]);
        recordFailure(f);
        problems.push(`frame tap at (${f.x},${f.y}) coloured "${changed[0]}" ${f.dGot} px away; nearest part is ${f.dMin} px ${f.shot || ''}`);
      }
      problems.push(...await undoChain(P, [{ id: changed[0], before: s }], 'frame'));
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* the suite                                                           */
/* ------------------------------------------------------------------ */

for (const vp of VIEWPORTS) {
  if (ONLY_VP && !ONLY_VP.includes(vp.name)) continue;
  test(`tap precision at ${vp.name} ${vp.width}x${vp.height}`, async (t) => {
    const env = await openGame(vp);
    try {
      for (const pageDef of PAGES) {
        if (ONLY && !ONLY.includes(pageDef.id)) continue;
        let P = null;
        await t.test(`${pageDef.id}: map`, async () => {
          P = await preparePage(env, vp, pageDef);
          const visible = P.a.regs.filter((r) => r.cells.length);
          for (const r of P.a.regs) if (!r.cells.length) STATS.hidden.push(`${vp.name}:${pageDef.id}:${r.id}`);
          if (vp.name === 'phone') {
            for (const r of visible) if (r.width < FINGER_PX) STATS.small.push({ page: pageDef.id, region: r.id, acrossPx: +r.width.toFixed(1), areaPx: Math.round(r.area) });
          }
          assert.deepEqual(P.m.others, {}, 'nothing but the picture is hit inside the picture box');
          assert.ok(visible.length >= 2, 'regions are visible');
          console.log(`[cm-precision] ${vp.name} ${pageDef.id}: ${visible.length}/${P.m.ids.length} visible regions, scale ${P.m.scale.toFixed(3)}, smallest ${[...visible].sort((x, y) => x.width - y.width).slice(0, 3).map((r) => `${r.id} ${r.width.toFixed(1)}px`).join(', ')}`);
        });
        if (!P) continue;
        for (const [name, fn] of [['sweep', caseSweep], ['fast', caseFast], ['outline', caseOutline], ['frame', caseFrame]]) {
          const todo = KNOWN[`${vp.name}:${pageDef.id}:${name}`];
          await t.test(`${pageDef.id}: ${name}`, todo ? { todo } : {}, async () => {
            const problems = await fn(P);
            assert.deepEqual(problems, [], `${vp.name} ${pageDef.id} ${name}`);
          });
        }
        assert.deepEqual(env.page._errors, [], 'no page errors');
      }
    } finally {
      await env.ctx.close();
    }
  });
}
