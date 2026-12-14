// Helpers for tests/e2e/toddler.e2e.js (TEST-5): a tiny static server for public/, a touch
// browser context, real touch gestures via CDP, and error collection.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/dress-up');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/** Start a static server for public/ on a random free port. Resolves { url, close }. */
export function startServer(root = PUBLIC_DIR) {
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.resolve(root, '.' + p);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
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
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  ipadMiniPortrait: { width: 768, height: 1024 },
  ipadMiniLandscape: { width: 1024, height: 768 },
  ipadLandscape: { width: 1180, height: 820 },
  phoneLandscape: { width: 844, height: 390 },
};

/** A touch tablet/phone context. reducedMotion off by default (that is what kids get). */
export async function touchContext(browser, viewport = VIEWPORTS.ipadMiniPortrait, extra = {}) {
  return browser.newContext({
    viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    ...extra,
  });
}

/** Open the game, collecting console errors and page errors in page._errors. */
export async function openGame(context, url, { clearStorage = true } = {}) {
  const page = await context.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => page._errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(url);
  if (clearStorage) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  }
  await page.waitForSelector('#app.is-ready');
  await page.waitForSelector('#tray .item');
  return page;
}

export const worn = (page) => page.evaluate(() =>
  Object.fromEntries([...document.querySelectorAll('#doll .slot')].map((s) => [s.dataset.slot,
    [...s.querySelectorAll('.worn-item')].map((g) => g.dataset.itemId)]).filter(([, v]) => v.length)));

/** Item ids currently on the doll as { category: id } (asserts at most one per slot). */
export const wornFlat = async (page) => {
  const w = await worn(page);
  const out = {};
  for (const [k, v] of Object.entries(w)) out[k] = v.length === 1 ? v[0] : v;
  return out;
};

export const center = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
};

/** Real touch tap via the touchscreen (touchstart/touchend + pointer events). */
export async function tap(page, x, y) { await page.touchscreen.tap(x, y); }

export async function tapEl(page, locator) {
  const c = await center(locator);
  await page.touchscreen.tap(c.x, c.y);
}

async function cdp(page) {
  if (!page._cdp) page._cdp = await page.context().newCDPSession(page);
  return page._cdp;
}

/** Send raw touch events. points: [{x, y, id}] */
export async function touch(page, type, points) {
  const s = await cdp(page);
  await s.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i, radiusX: 6, radiusY: 6, force: 1 })),
  });
}

/** A one-finger touch drag with intermediate moves. Optional hold (ms) before releasing. */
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

/** Wait until no drag ghosts remain (they animate out within ~600 ms). */
export async function noGhosts(page, timeout = 2000) {
  await page.waitForFunction(() => document.querySelectorAll('.drag-ghost').length === 0, null, { timeout }).catch(() => {});
  return page.evaluate(() => document.querySelectorAll('.drag-ghost').length);
}

export async function selectCategory(page, cat) {
  await tapEl(page, page.locator(`#categories .cat-btn[data-category="${cat}"]`));
  await page.waitForFunction((c) => document.querySelector(`#tray .item`)?.dataset.category === c, cat);
}

/** Screen-space bounding box of the doll's #doll svg drawing (viewBox 0 0 300 600 mapped). */
export const dollBox = (page) => page.evaluate(() => {
  const svg = document.querySelector('#doll');
  const m = svg.getScreenCTM();
  return { left: m.e, top: m.f, width: 300 * m.a, height: 600 * m.d, scale: m.a };
});

/** Map doll user units to client px. */
export const dollPoint = (page, x, y) => page.evaluate(([x, y]) => {
  const m = document.querySelector('#doll').getScreenCTM();
  return { x: m.a * x + m.e, y: m.d * y + m.f };
}, [x, y]);

export async function shot(page, name) {
  await page.screenshot({ path: `/tmp/test5/${name}.png` }).catch(() => {});
}
