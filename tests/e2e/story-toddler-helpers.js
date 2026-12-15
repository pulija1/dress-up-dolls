// Helpers for tests/e2e/story-toddler.e2e.js (TEST-5, Story Time): a static server for the WHOLE public/ folder,
// touch contexts, raw touch gestures via CDP, error collection, the full child journey (Dress-Up -> Color Me -> Story),
// and canvas measurements used to judge framing.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const PUBLIC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
export const SHOTS = '/tmp/story-t5';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.webm': 'video/webm', '.mp4': 'video/mp4',
};

/** Static server for public/ on a random port. A folder URL without a trailing slash redirects (like GitHub Pages). */
export function startServer(root = PUBLIC_ROOT) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    requests.push(p);
    try {
      const file0 = path.resolve(root, '.' + p);
      if (file0 !== root && !file0.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      let file = file0;
      if (p.endsWith('/')) file = path.join(file0, 'index.html');
      else if (!path.extname(file0)) {
        try { await readFile(path.join(file0, 'index.html')); res.writeHead(301, { location: p + '/' }).end(); return; } catch { /* not a folder */ }
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        requests,
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  phoneLandscape: { width: 844, height: 390 },
  ipad: { width: 768, height: 1024 },
  ipadLandscape: { width: 1180, height: 820 },
};

const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

/** A touch phone/tablet context. */
export function touchContext(browser, viewport = VIEWPORTS.phone, extra = {}) {
  return browser.newContext({
    viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    userAgent: Math.min(viewport.width, viewport.height) >= 700 ? UA_IPAD : UA_PHONE,
    ...extra,
  });
}

/** Seeds localStorage once per context (before any page script runs). */
export async function seedStorage(context, items) {
  await context.addInitScript((it) => {
    try {
      if (sessionStorage.getItem('__t5seeded')) return;
      sessionStorage.setItem('__t5seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(it)) localStorage.setItem(k, v);
    } catch { /* ignore */ }
  }, items);
}

/** A page that records console errors, page errors, failed requests and HTTP >= 400 in page._errors. */
export async function newPage(context) {
  const page = await context.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || '';
    if (/ERR_ABORTED/.test(f)) return; // navigating away cancels in-flight requests: harmless
    page._errors.push(`requestfailed: ${r.url()} ${f}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  return page;
}

export async function shot(page, name) {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

export async function center(locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('element not visible: ' + locator);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}

export async function tapEl(page, locator) {
  await locator.waitFor({ state: 'visible' });
  await locator.scrollIntoViewIfNeeded();
  const c = await center(locator);
  await page.touchscreen.tap(c.x, c.y);
}

async function cdp(page) {
  if (!page._cdp) page._cdp = await page.context().newCDPSession(page);
  return page._cdp;
}

/** Raw touch events. points: [{x, y, id}] */
export async function touch(page, type, points) {
  const s = await cdp(page);
  await s.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i, radiusX: 8, radiusY: 8, force: 1 })),
  });
}

/** Two-finger pinch around (cx, cy). */
export async function pinch(page, cx, cy, from = 40, to = 220, steps = 10) {
  const pts = (d) => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
  await touch(page, 'touchStart', pts(from));
  for (let i = 1; i <= steps; i++) { await touch(page, 'touchMove', pts(from + (to - from) * (i / steps))); await page.waitForTimeout(16); }
  await touch(page, 'touchEnd', []);
}

/** Two fingers dragged together (a two-finger scroll). */
export async function twoFingerDrag(page, x, y, dy = -200, steps = 10) {
  const pts = (k) => [{ x: x - 30, y: y + dy * k, id: 1 }, { x: x + 30, y: y + dy * k, id: 2 }];
  await touch(page, 'touchStart', pts(0));
  for (let i = 1; i <= steps; i++) { await touch(page, 'touchMove', pts(i / steps)); await page.waitForTimeout(16); }
  await touch(page, 'touchEnd', []);
}

/** One-finger drag. */
export async function touchDrag(page, from, to, steps = 12) {
  await touch(page, 'touchStart', [{ ...from, id: 1 }]);
  for (let i = 1; i <= steps; i++) {
    await touch(page, 'touchMove', [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps, id: 1 }]);
    await page.waitForTimeout(16);
  }
  await touch(page, 'touchEnd', []);
}

/** Long press (finger held still). */
export async function longPress(page, x, y, ms = 1200) {
  await touch(page, 'touchStart', [{ x, y, id: 1 }]);
  await page.waitForTimeout(ms);
  await touch(page, 'touchEnd', []);
}

/** Page zoom / scroll state: anything other than 1 / 0 means the child zoomed or scrolled the page. */
export function viewState(page) {
  return page.evaluate(() => ({
    scale: window.visualViewport ? window.visualViewport.scale : 1,
    sx: window.scrollX, sy: window.scrollY,
    selection: String(window.getSelection ? window.getSelection() : ''),
  }));
}

/** Waits until the story player has loaded `id` (or any story). */
export async function waitStory(page, id = null, timeout = 20000) {
  await page.waitForFunction(() => window.__story && typeof window.__story.state === 'function', null, { timeout });
  await page.waitForFunction((sid) => {
    const s = window.__story.state();
    return s.screen === 'player' && s.loaded && (!sid || s.storyId === sid);
  }, id, { timeout });
}

/** Visible, rendered boxes of the given selectors. */
export function boxes(page, selector) {
  return page.$$eval(selector, (els) => els.filter((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]');
  }).map((e) => {
    const r = e.getBoundingClientRect();
    return { id: e.id || e.className, x: r.x, y: r.y, w: r.width, h: r.height };
  }));
}

export function overlaps(a, b, slack = 1) {
  return a.x + slack < b.x + b.w && b.x + slack < a.x + a.w && a.y + slack < b.y + b.h && b.y + slack < a.y + a.h;
}

/**
 * Canvas stats on the logical 960x540 film:
 *  - `lum` mean brightness (0..255), `dark` share of near-black pixels
 *  - `rows`/`cols`: per-band share of "busy" pixels (colourful or bright), to judge empty space
 */
export function filmStats(page) {
  return page.evaluate(() => {
    const src = document.getElementById('story-canvas');
    const c = window.__t5small || (window.__t5small = Object.assign(document.createElement('canvas'), { width: 192, height: 108 }));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, 192, 108);
    const d = g.getImageData(0, 0, 192, 108).data;
    let n = 0, sum = 0, dark = 0;
    const colours = new Set();
    for (let y = 0; y < 108; y++) {
      for (let x = 0; x < 192; x++) {
        const i = (y * 192 + x) * 4;
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        sum += l; n++;
        if (l < 28) dark++;
        colours.add((r >> 4) << 8 | (gg >> 4) << 4 | (b >> 4));
      }
    }
    return { lum: sum / n, dark: dark / n, distinct: colours.size, w: src.width, h: src.height };
  });
}

/** Mean RGB of a box on the film given as fractions of the film (0..1). */
export function filmPatch(page, fx, fy, fw, fh) {
  return page.evaluate(([fx, fy, fw, fh]) => {
    const c = document.getElementById('story-canvas');
    const g = c.getContext('2d');
    const x = Math.round(fx * c.width), y = Math.round(fy * c.height);
    const w = Math.max(1, Math.round(fw * c.width)), h = Math.max(1, Math.round(fh * c.height));
    const d = g.getImageData(x, y, w, h).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    return { r: r / n, g: gg / n, b: b / n };
  }, [fx, fy, fw, fh]);
}

/**
 * Where the main picture sits on the film at the current time: projects the page's 600x600 square through the
 * same camera maths the player uses (VIEW_UNITS 660 at zoom 1) using the beat's camera target.
 * Returns the visible fraction of the picture and of the film covered by it.
 */
export function pictureCoverage(cam) {
  const LW = 960, LH = 540, VIEW = 660;
  const k = LH * cam.zoom / VIEW;
  const x0 = LW / 2 - cam.x * k, y0 = LH / 2 - cam.y * k;
  const x1 = x0 + 600 * k, y1 = y0 + 600 * k;
  const ix = Math.max(0, Math.min(LW, x1) - Math.max(0, x0));
  const iy = Math.max(0, Math.min(LH, y1) - Math.max(0, y0));
  return { pictureVisible: (ix * iy) / (600 * k * 600 * k), filmCovered: (ix * iy) / (LW * LH), x0, y0, x1, y1, k };
}
