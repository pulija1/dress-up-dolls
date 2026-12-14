// Helpers for tests/e2e/r2-toddler.e2e.js (TEST-5, round 2): a static server for the WHOLE public/
// folder (hub + shared + both games), touch contexts, real touch gestures via CDP, error collection.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const PUBLIC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
export const SHOTS = '/tmp/r2t5';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Static server for public/ on a random port. A folder URL without a slash redirects (like GitHub Pages). */
export function startServer(root = PUBLIC_ROOT) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    requests.push(p);
    try {
      const file0 = path.resolve(root, '.' + p);
      if (!file0.startsWith(root)) { res.writeHead(403).end(); return; }
      let file = file0;
      if (p.endsWith('/')) file = path.join(file0, 'index.html');
      else if (!path.extname(file0)) {
        // folder without trailing slash: redirect like a real static host
        try { await readFile(path.join(file0, 'index.html')); res.writeHead(301, { location: p + '/' }).end(); return; } catch { /* fall through */ }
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
  smallPhone: { width: 360, height: 640 },
  ipad: { width: 768, height: 1024 },
  ipadLandscape: { width: 1180, height: 820 },
};

const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

/** A touch phone/tablet context (reduced motion off unless asked). */
export function touchContext(browser, viewport = VIEWPORTS.phone, extra = {}) {
  return browser.newContext({
    viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    userAgent: viewport.width >= 700 ? UA_IPAD : UA_PHONE,
    ...extra,
  });
}

/** A page that records console errors, page errors, failed requests and HTTP >= 400 in page._errors. */
export async function newPage(context) {
  const page = await context.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || '';
    if (/ERR_ABORTED/.test(f)) return; // navigation away cancels in-flight requests: harmless
    page._errors.push(`requestfailed: ${r.url()} ${f}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  return page;
}

export async function shot(page, name) {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

export const center = async (locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('element not visible: ' + locator);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
};

export async function tapEl(page, locator) {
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

/** One-finger drag with intermediate moves. */
export async function touchDrag(page, from, to, { steps = 14, stepMs = 16, holdMs = 30 } = {}) {
  await touch(page, 'touchStart', [{ x: from.x, y: from.y, id: 1 }]);
  await page.waitForTimeout(40);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await touch(page, 'touchMove', [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1 }]);
    await page.waitForTimeout(stepMs);
  }
  await page.waitForTimeout(holdMs);
  await touch(page, 'touchEnd', []);
}

/** Two-finger pinch around (cx, cy): fingers start `from` apart and end `to` apart. */
export async function pinch(page, cx, cy, from = 40, to = 220, steps = 10) {
  const pts = (d) => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
  await touch(page, 'touchStart', pts(from));
  for (let i = 1; i <= steps; i++) { await touch(page, 'touchMove', pts(from + (to - from) * (i / steps))); await page.waitForTimeout(16); }
  await touch(page, 'touchEnd', []);
}

/** Long press (finger held still). */
export async function longPress(page, x, y, ms = 1200) {
  await touch(page, 'touchStart', [{ x, y, id: 1 }]);
  await page.waitForTimeout(ms);
  await touch(page, 'touchEnd', []);
}

/** Page zoom / scroll state: anything other than {1, 0, 0} means the page moved under the child. */
export const viewState = (page) => page.evaluate(() => ({
  scale: window.visualViewport ? window.visualViewport.scale : 1,
  sx: Math.round(window.scrollX), sy: Math.round(window.scrollY),
  docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
  vw: innerWidth, vh: innerHeight,
}));

/** Hub: wait until the picker bubbles are tappable (splash gone). */
export async function hubReady(page) {
  await page.waitForSelector('#picker.go');
  await page.waitForFunction(() => !document.querySelector('.splash'), null, { timeout: 5000 });
  await page.waitForTimeout(700); // bubbles pop in
}

export async function dressUpReady(page) {
  await page.waitForSelector('#app.is-ready');
  await page.waitForSelector('#tray .item');
}

export async function colorMeReady(page) {
  await page.waitForSelector('html.is-ready');
  await page.waitForSelector('#gallery-grid .page-card');
}

/** Worn items as { category: itemId }. */
export const wornFlat = (page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll('#doll .slot')].map((s) => [s.dataset.slot, s.querySelector('.worn-item')?.dataset.itemId]).filter(([, v]) => v)));

export const currentFriend = (page) => page.evaluate(() => document.querySelector('#app').dataset.character);

export async function selectCategory(page, cat) {
  await tapEl(page, page.locator(`#categories .cat-btn[data-category="${cat}"]`));
  await page.waitForFunction((c) => document.querySelector('#tray .item')?.dataset.category === c, cat);
  await page.waitForTimeout(350); // tray entrance animation
}

/** Problems with big tappable things: < 64 px, off screen, or covered by something else at its centre. */
export const tapTargetProblems = (page, selector, min = 64) => page.evaluate(({ selector, min }) => {
  const out = [];
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const name = el.id || el.getAttribute('aria-label') || el.className;
    if (r.width < min - 0.5 || r.height < min - 0.5) out.push(`${name}: ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${name}: off screen ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
    else {
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && !el.contains(hit) && !hit.contains(el)) out.push(`${name}: covered by ${hit.tagName}.${hit.className?.baseVal ?? hit.className}`);
    }
  }
  return out;
}, { selector, min });

/** Things a 5-year-old must never meet: links, text inputs, visible text paragraphs. */
export const forbidden = (page) => page.evaluate(() => ({
  links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
  inputs: [...document.querySelectorAll('input, textarea, select, [contenteditable=""], [contenteditable="true"]')].map((e) => e.tagName),
}));
