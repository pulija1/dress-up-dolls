// UI validation for Color Me (public/color-me): what the child sees, on every device size.
// node:test + Playwright. Own static server for public/ on a random port, closed after.
// Screenshots: /tmp/cm-ui/<device>-<screen>.png, measurements: /tmp/cm-ui/report.json
// Run: node --test --test-concurrency=1 tests/e2e/colorme-ui.e2e.js
//
// Known bugs keep their test with { todo: 'BUG: ...' } (see KNOWN) so the suite stays green.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from '../../public/color-me/js/pages.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const SHOTS = '/tmp/cm-ui';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

function startServer(root = PUBLIC) {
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    resolve({
      url: `http://127.0.0.1:${port}/`,
      close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
    });
  }));
}

const DEVICES = [
  { name: 'iphone-se', w: 375, h: 667, touch: true, dpr: 2 },
  { name: 'iphone-14', w: 390, h: 844, touch: true, dpr: 3 },
  { name: 'pixel', w: 412, h: 915, touch: true, dpr: 2.625 },
  { name: 'phone-land-844', w: 844, h: 390, touch: true, dpr: 3 },
  { name: 'phone-land-667', w: 667, h: 375, touch: true, dpr: 2 },
  { name: 'ipad', w: 768, h: 1024, touch: true, dpr: 2 },
  { name: 'ipad-land', w: 1024, h: 768, touch: true, dpr: 2 },
  { name: 'ipad-pro', w: 1180, h: 820, touch: true, dpr: 2 },
  { name: 'laptop', w: 1440, h: 900, touch: false, dpr: 2 },
  { name: 'big', w: 2560, h: 1440, touch: false, dpr: 2 },
];
const DEVICE = Object.fromEntries(DEVICES.map((d) => [d.name, d]));

/** Known bugs: `<device>:<check>` or `*:<check>` -> todo text. Filled from the first runs. */
const KNOWN = {
  '*:current-colour-near-picture': 'BUG(UX): the only "current colour" cue near the picture is a pale 35% tint of the paper rim; every special fill (rainbow, glitter, stripes, dots, hearts, stars) shows the same pink rim',
  '*:white-parts-star': 'BUG(UX): "All done!" on a page with white parts (snow, clouds) never gets the gallery star: progress() treats white as uncoloured',
  '*:double-tap-start-over': 'BUG(UX): a quick double-tap on "Start over" (arm + confirm back to back) wipes the whole picture; the confirm tap is accepted with no minimum delay',
  '*:badge-room': 'POLISH: the first-row star/brush badge pokes 14px above the card, right into the gallery scroller\'s 14px top fade (mask) and its 8px padding: its top is faded/clipped',
  '*:ring': 'BUG: the selected crayon\'s ring is clipped by the palette scroller (portrait: lift 8px + scale 1.12 + 5px ring > 16px padding-top) or sits in the faded mask edge (landscape, first swatch)',
  '*:ripple-flood': 'BUG: the ink ripple is clipped only to the tapped shape, not to what is drawn on top of it: tapping the background (a full 600x600 rect) floods the whole picture, character included, with the new colour for ~0.5 s',
  '*:done-card-blinks': 'BUG: after "All done!" the finished card bounces, then vanishes (opacity 0) and flies in again: removing .just-done restarts the cardIn animation',
};
/** RGB of one CSS pixel of the page (1x1 PNG screenshot, no filter prediction needed for a single pixel). */
async function pixel(page, x, y) {
  const buf = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 }, scale: 'css' });
  const chunks = [];
  let off = 8, colorType = 6;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') colorType = buf[off + 8 + 9];
    if (type === 'IDAT') chunks.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  return colorType === 2 || colorType === 6 ? [raw[1], raw[2], raw[3]] : [raw[1], raw[1], raw[1]];
}
const near = (a, b, tol = 40) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;

const todo = (dev, check) => KNOWN[`${dev}:${check}`] || KNOWN[`*:${check}`] || false;

const REPORT = { devices: {} };
let server, browser, GAME;

before(async () => {
  await mkdir(SHOTS, { recursive: true });
  server = await startServer();
  GAME = server.url + 'color-me/';
  browser = await chromium.launch();
});
after(async () => {
  await writeFile(`${SHOTS}/report.json`, JSON.stringify(REPORT, null, 2));
  await browser?.close();
  await server?.close();
});

/* ------------------------------------------------------------------ */
/* In-page helpers (installed on every navigation)                      */
/* ------------------------------------------------------------------ */

const HELPERS = () => {
  const rr = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const nameOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  window.__cm = {
    rr, nameOf,
    controls(scope) {
      return [...document.querySelectorAll(`${scope} button`)].filter(shown).map((b) => ({
        id: b.id || (b.dataset.color ? 'swatch:' + b.dataset.color : b.dataset.page ? 'card:' + b.dataset.page : b.className),
        name: nameOf(b), rect: rr(b), ow: b.offsetWidth, oh: b.offsetHeight,
        swatch: b.classList.contains('swatch'), card: b.classList.contains('page-card'),
      }));
    },
    colour() {
      const page = document.getElementById('page');
      const ctm = page.getScreenCTM();
      const vb = page.viewBox.baseVal;
      const wrap = document.querySelector('.palette-wrap');
      const colour = document.getElementById('colour');
      return {
        vw: innerWidth, vh: innerHeight,
        page: rr(page), paper: rr(document.getElementById('paper')), board: rr(document.getElementById('board')),
        drawn: { l: ctm.e + vb.x * ctm.a, t: ctm.f + vb.y * ctm.d, w: vb.width * ctm.a, h: vb.height * ctm.d, r: ctm.e + (vb.x + vb.width) * ctm.a, b: ctm.f + (vb.y + vb.height) * ctm.d },
        sx: ctm.a, sy: ctm.d, skew: ctm.b + ctm.c,
        wrap: rr(wrap), wrapScroll: { sw: wrap.scrollWidth, cw: wrap.clientWidth, sh: wrap.scrollHeight, ch: wrap.clientHeight },
        controls: this.controls('#colour'),
        doc: { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, sx: scrollX, sy: scrollY },
        sel: getComputedStyle(colour).getPropertyValue('--sel').trim(),
        scale: visualViewport ? visualViewport.scale : 1,
      };
    },
    gallery() {
      const sc = document.getElementById('gallery-scroll');
      const offer = document.getElementById('btn-story-offer');
      return {
        vw: innerWidth, vh: innerHeight,
        controls: this.controls('#gallery'),
        head: rr(document.querySelector('.gallery-head')), word: rr(document.querySelector('.wordmark')),
        scroll: rr(sc), scrollInfo: { sh: sc.scrollHeight, ch: sc.clientHeight, st: sc.scrollTop },
        offer: offer.hidden ? null : { rect: rr(offer), name: nameOf(offer), page: offer.dataset.page },
        cards: [...document.querySelectorAll('.page-card')].map((c) => {
          const svg = c.querySelector('.card-svg');
          const m = svg && svg.getScreenCTM();
          const badge = c.querySelector('.card-star, .card-brush');
          return {
            id: c.dataset.page, rect: rr(c), name: nameOf(c), sx: m ? m.a : 0, sy: m ? m.d : 0,
            cls: [...c.classList].filter((k) => k !== 'page-card'),
            star: !!c.querySelector('.card-star'), brush: !!c.querySelector('.card-brush'),
            badge: badge ? rr(badge) : null,
            masked: !!c.querySelector('.regions[mask]'),
            fills: Object.fromEntries([...c.querySelectorAll('.regions [data-region]')].map((r) => [r.dataset.region, r.getAttribute('fill')])),
          };
        }),
        doc: { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, sx: scrollX, sy: scrollY },
        scale: visualViewport ? visualViewport.scale : 1,
      };
    },
    /** scroll every swatch into its own scroller and see if it is then fully visible. */
    swatchReach() {
      const wrap = document.querySelector('.palette-wrap');
      const keep = [wrap.scrollLeft, wrap.scrollTop];
      const w = wrap.getBoundingClientRect();
      const out = [];
      for (const s of document.querySelectorAll('#palette .swatch')) {
        s.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const r = s.getBoundingClientRect();
        const inWrap = r.left >= w.left - 0.5 && r.right <= w.right + 0.5 && r.top >= w.top - 0.5 && r.bottom <= w.bottom + 0.5;
        const inView = r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5;
        out.push({ id: s.dataset.color, inWrap, inView, rect: rr(s) });
      }
      wrap.scrollLeft = keep[0]; wrap.scrollTop = keep[1];
      return { out, docScrolled: scrollX !== 0 || scrollY !== 0 };
    },
    /** A point that really hits region `id`. */
    regionPoint(id) {
      const el = document.querySelector(`#page .regions [data-region="${CSS.escape(id)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const N = 13;
      const d = (k) => Math.hypot((k % N) - (N - 1) / 2, Math.floor(k / N) - (N - 1) / 2);
      for (const k of [...Array(N * N).keys()].sort((a, b) => d(a) - d(b))) {
        const x = r.left + r.width * (((k % N) + 0.5) / N), y = r.top + r.height * ((Math.floor(k / N) + 0.5) / N);
        const hit = document.elementFromPoint(x, y);
        if (hit && hit.closest('#page .regions [data-region]')?.dataset.region === id) return { x, y };
      }
      return null;
    },
    regionIds() { return [...new Set([...document.querySelectorAll('#page .regions [data-region]')].map((e) => e.dataset.region))]; },
  };
};

/* ------------------------------------------------------------------ */
/* Node-side helpers                                                    */
/* ------------------------------------------------------------------ */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const overlap = (a, b, tol = 0.5) =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) > tol && Math.min(a.b, b.b) - Math.max(a.t, b.t) > tol;
const inside = (a, box, tol = 0.5) => a.l >= box.l - tol && a.t >= box.t - tol && a.r <= box.r + tol && a.b <= box.b + tol;
const grow = (a, d) => ({ l: a.l - d, t: a.t - d, r: a.r + d, b: a.b + d, w: a.w + 2 * d, h: a.h + 2 * d });
const clip = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
const view = (m) => ({ l: 0, t: 0, r: m.vw, b: m.vh });
const r1 = (n) => Math.round(n * 10) / 10;

async function open(dev, { reducedMotion = 'no-preference', clear = true } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr,
    hasTouch: dev.touch, isMobile: dev.touch, reducedMotion,
  });
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  page._errors = [];
  page._otherErrors = [];
  const push = (msg) => (page.url().includes('/color-me/') ? page._errors : page._otherErrors).push(msg);
  page.on('console', (m) => { if (m.type() === 'error') push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => push(`requestfailed: ${r.url()} ${r.failure()?.errorText || ''}`));
  page.on('response', (r) => { if (r.status() >= 400) push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(GAME);
  if (clear) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  }
  await page.waitForSelector('#app.is-ready');
  await wait(900); // cards fly in
  return { ctx, page };
}

async function tapAt(page, dev, x, y) {
  if (dev.touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
async function tapEl(page, dev, sel) {
  const loc = page.locator(sel);
  await loc.scrollIntoViewIfNeeded();
  if (dev.touch) await loc.tap(); else await loc.click();
}
async function openCard(page, dev, id) {
  await tapEl(page, dev, `.page-card[data-page="${id}"]`);
  await page.waitForSelector('#colour:not([hidden]) #page [data-region]');
  // the paper pops in with a scale animation: measure / aim taps only once it has settled
  await page.waitForFunction(() => document.getElementById('paper').getAnimations().length === 0, null, { timeout: 5000 });
  await wait(150);
}
async function pick(page, dev, colorId) {
  await tapEl(page, dev, `#palette .swatch[data-color="${colorId}"]`);
  await wait(450);
}
async function regionPoints(page, n, skipBg = true) {
  const ids = await page.evaluate(() => window.__cm.regionIds());
  const out = [];
  for (const id of ids.filter((i) => !skipBg || i !== 'bg')) {
    const p = await page.evaluate((i) => window.__cm.regionPoint(i), id);
    if (p) out.push({ id, ...p });
    if (out.length >= n) break;
  }
  return out;
}
const saved = (page, pageId) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), `colorme.v1.${pageId}`);
const fillOf = (page, id) => page.evaluate((rid) => document.querySelector(`#page .regions [data-region="${CSS.escape(rid)}"]`).getAttribute('fill'), id);
const shot = (page, dev, screen) => page.screenshot({ path: `${SHOTS}/${dev.name}-${screen}.png`, scale: 'css' });
async function waitMagic(page) {
  await page.waitForFunction(() => !document.getElementById('btn-magic').classList.contains('is-working'), null, { timeout: 15000 });
  await wait(300);
}
async function finishDone(page) {
  await page.waitForSelector('#gallery:not([hidden])', { timeout: 6000 });
  await wait(1500); // card bounce + offer pop-in
}

/** Problems with a set of controls (size, name, on screen, overlap, covering the picture). */
function controlProblems(m, { pictureRect = null, clipSwatchesTo = null } = {}) {
  const probs = [];
  const vp = view(m);
  const ctrls = m.controls;
  for (const c of ctrls) {
    if (c.ow < 63.5 || c.oh < 63.5) probs.push(`${c.id} is ${c.ow}x${c.oh} (< 64)`);
    if (!c.name) probs.push(`${c.id} has no accessible name`);
    if (!c.swatch && !c.card && !inside(c.rect, vp)) probs.push(`${c.id} off screen ${JSON.stringify(c.rect)}`);
  }
  const nonSw = ctrls.filter((c) => !c.swatch && !c.card);
  for (let i = 0; i < nonSw.length; i++) for (let j = i + 1; j < nonSw.length; j++) {
    if (overlap(nonSw[i].rect, nonSw[j].rect)) probs.push(`${nonSw[i].id} overlaps ${nonSw[j].id}`);
  }
  const sw = ctrls.filter((c) => c.swatch);
  for (let i = 0; i < sw.length; i++) for (let j = i + 1; j < sw.length; j++) {
    if (overlap(sw[i].rect, sw[j].rect, 1)) probs.push(`${sw[i].id} overlaps ${sw[j].id}`);
  }
  if (clipSwatchesTo) {
    for (const s of sw) {
      const vis = clip(s.rect, clipSwatchesTo);
      if (vis.r - vis.l <= 0 || vis.b - vis.t <= 0) continue; // scrolled away
      for (const c of nonSw) if (overlap(vis, c.rect)) probs.push(`${s.id} (visible part) overlaps ${c.id}`);
      if (pictureRect && overlap(vis, pictureRect)) probs.push(`${s.id} covers the picture`);
    }
  }
  if (pictureRect) for (const c of nonSw) if (overlap(c.rect, pictureRect)) probs.push(`${c.id} covers the picture`);
  return probs;
}

/* ------------------------------------------------------------------ */
/* Per device: gallery, colouring screen, after "all done"              */
/* ------------------------------------------------------------------ */

const FULL_PAGE = PAGES.find((p) => {
  const ids = [...new Set([...p.regions.matchAll(/data-region="([^"]+)"/g)].map((x) => x[1]))];
  return ids.every((i) => p.sample?.[i] && !/^#f{3}(f{3})?$/i.test(p.sample[i]));
}) || PAGES[0];

for (const dev of DEVICES) {
  test(`${dev.name} ${dev.w}x${dev.h}: gallery, colouring, all done`, async (t) => {
    const { ctx, page } = await open(dev);
    const rep = (REPORT.devices[dev.name] = { size: `${dev.w}x${dev.h}` });
    try {
      /* ---------- gallery ---------- */
      const g = await page.evaluate(() => window.__cm.gallery());
      await shot(page, dev, 'gallery');
      rep.gallery = {
        cardsPerRow: g.cards.filter((c) => Math.abs(c.rect.t - g.cards[0].rect.t) < 30).length,
        cardSize: r1(g.cards[0].rect.w),
        cardsFullyVisible: g.cards.filter((c) => inside(c.rect, g.scroll)).length,
      };

      await t.test('gallery: home + sound big, named, on screen, not overlapping each other or the title', { todo: todo(dev.name, 'gallery-controls') }, () => {
        const probs = controlProblems(g);
        const head = g.controls.filter((c) => !c.card);
        assert.deepEqual(head.map((c) => c.id).sort(), ['btn-home', 'btn-sound'], 'header controls');
        for (const c of head) if (overlap(c.rect, g.word)) probs.push(`${c.id} overlaps the Color Me title`);
        if (!inside(g.word, view(g))) probs.push('title off screen');
        assert.deepEqual(probs, []);
      });

      await t.test('gallery: cards are big named buttons, thumbnails square (not distorted)', { todo: todo(dev.name, 'gallery-cards') }, () => {
        assert.equal(g.cards.length, PAGES.length);
        const probs = [];
        for (const c of g.cards) {
          if (c.rect.w < 120 || c.rect.h < 120) probs.push(`${c.id} card ${c.rect.w}x${c.rect.h}`);
          if (!c.name) probs.push(`${c.id} no name`);
          if (Math.abs(c.sx - c.sy) > 1e-3) probs.push(`${c.id} thumbnail distorted ${c.sx}/${c.sy}`);
          if (c.rect.r > g.vw + 0.5 || c.rect.l < -0.5) probs.push(`${c.id} cut off sideways`);
          if (!c.masked || !c.cls.includes('is-sample')) probs.push(`${c.id} fresh card should show the faded sample`);
        }
        assert.deepEqual(probs, []);
      });

      await t.test('gallery: no page scroll, no zoom, only the card list scrolls', { todo: todo(dev.name, 'gallery-scroll') }, async () => {
        assert.ok(g.doc.sw <= dev.w && g.doc.sh <= dev.h, `document ${g.doc.sw}x${g.doc.sh}`);
        await page.mouse.move(dev.w / 2, dev.h / 2);
        await page.mouse.wheel(0, 2000);
        await wait(400);
        const after = await page.evaluate(() => ({ sx: scrollX, sy: scrollY, st: document.getElementById('gallery-scroll').scrollTop, top: document.getElementById('app').getBoundingClientRect().top }));
        assert.equal(after.sx + after.sy, 0, 'window did not scroll');
        assert.equal(after.top, 0, 'app shell did not move');
        if (g.scrollInfo.sh > g.scrollInfo.ch + 4) assert.ok(after.st > 0, 'card list scrolls');
        await page.evaluate(() => { document.getElementById('gallery-scroll').scrollTop = 0; });
        await wait(200);
      });

      await t.test('gallery: first-row badge has room above the card (not clipped/faded by the scroller)', { todo: todo(dev.name, 'badge-room') }, () => {
        // only checkable once a badge exists; geometry from the card: badge sits 14px above the card top
        const top = g.cards[0].rect.t - 14;
        assert.ok(top >= g.scroll.t + 14, `badge top ${r1(top)} vs scroller top ${r1(g.scroll.t)} + 14px fade`);
      });

      /* ---------- colouring screen ---------- */
      const pageId = FULL_PAGE.id;
      await openCard(page, dev, pageId);
      const c0 = await page.evaluate(() => window.__cm.colour());
      const side = c0.page.w;
      rep.picture = {
        px: `${r1(c0.page.w)}x${r1(c0.page.h)}`,
        drawn: `${r1(c0.drawn.w)}x${r1(c0.drawn.h)}`,
        shareOfScreen: `${r1((c0.page.w * c0.page.h) / (c0.vw * c0.vh) * 100)}%`,
        ofShortSide: `${r1(side / Math.min(c0.vw, c0.vh) * 100)}%`,
        board: `${r1(c0.board.w)}x${r1(c0.board.h)}`,
        slack: `${r1(c0.board.w - c0.paper.w)}x${r1(c0.board.h - c0.paper.h)}`,
      };

      await t.test('picture: square, not distorted, not cropped, centred, as big as the board allows', { todo: todo(dev.name, 'picture') }, () => {
        assert.ok(Math.abs(c0.page.w - c0.page.h) < 1, `svg box ${c0.page.w}x${c0.page.h}`);
        assert.ok(Math.abs(c0.sx - c0.sy) < 1e-4 && Math.abs(c0.skew) < 1e-6, `scale ${c0.sx}/${c0.sy}`);
        assert.ok(inside(c0.drawn, c0.page, 1), 'drawing inside its svg box (meet)');
        assert.ok(inside(c0.paper, view(c0)), `paper on screen ${JSON.stringify(c0.paper)}`);
        assert.ok(inside(c0.paper, c0.board, 1), 'paper inside the board');
        const cxp = c0.paper.l + c0.paper.w / 2, cyp = c0.paper.t + c0.paper.h / 2;
        const cxb = c0.board.l + c0.board.w / 2, cyb = c0.board.t + c0.board.h / 2;
        assert.ok(Math.abs(cxp - cxb) < 2 && Math.abs(cyp - cyb) < 2, `centred in board (${r1(cxp - cxb)}, ${r1(cyp - cyb)})`);
        const limit = Math.min(c0.board.w, c0.board.h);
        assert.ok(c0.paper.w >= limit - 30, `paper ${r1(c0.paper.w)} uses the board (${r1(limit)})`);
        assert.ok(side >= 0.5 * Math.min(c0.vw, c0.vh), `picture ${r1(side)} at least half the short side`);
      });

      await t.test('controls: every button >= 64px, named, on screen, no overlaps, nothing covers the picture', { todo: todo(dev.name, 'colour-controls') }, () => {
        const ids = c0.controls.filter((c) => !c.swatch).map((c) => c.id).sort();
        assert.deepEqual(ids, ['btn-clear', 'btn-done', 'btn-gallery', 'btn-home', 'btn-magic', 'btn-sound', 'btn-story', 'btn-undo']);
        const sw = c0.controls.filter((c) => c.swatch);
        assert.equal(sw.length, 24, '18 colours + 6 special fills');
        const probs = controlProblems(c0, { pictureRect: c0.paper, clipSwatchesTo: c0.wrap });
        if (overlap(c0.wrap, c0.paper)) probs.push('palette scroller overlaps the paper');
        assert.deepEqual(probs, []);
      });

      await t.test('palette: every swatch reachable by scrolling its own scroller (page never scrolls)', { todo: todo(dev.name, 'swatch-reach') }, async () => {
        const res = await page.evaluate(() => window.__cm.swatchReach());
        assert.equal(res.docScrolled, false);
        const bad = res.out.filter((s) => !s.inWrap || !s.inView).map((s) => `${s.id} ${JSON.stringify(s.rect)}`);
        assert.deepEqual(bad, []);
      });

      // colour mid-way: a few regions, a special fill selected
      const pts = await regionPoints(page, 4);
      const colours = ['purple', 'yellow', 'rainbow', 'teal'];
      for (let i = 0; i < pts.length; i++) {
        await pick(page, dev, colours[i]);
        await tapAt(page, dev, pts[i].x, pts[i].y);
        await wait(250);
      }
      await pick(page, dev, 'glitter');
      await wait(700);
      await shot(page, dev, 'colour-mid');

      await t.test('taps coloured the tapped regions and progress is saved', () => {
        return (async () => {
          const s = await saved(page, pageId);
          assert.ok(s, 'saved');
          assert.equal(Object.keys(s).length, pts.length, JSON.stringify(s));
          for (const p of pts) assert.ok(s[p.id], `${p.id} saved`);
        })();
      });

      await t.test('selected ring: visible and not clipped (first, middle, last colour, specials)', { todo: todo(dev.name, 'ring') }, async () => {
        const probs = [];
        for (const id of ['pink', 'blue', 'white', 'rainbow', 'stars']) {
          await pick(page, dev, id);
          await wait(250);
          const m = await page.evaluate((cid) => {
            const s = document.querySelector(`#palette .swatch[data-color="${cid}"]`);
            const wrap = document.querySelector('.palette-wrap');
            const before = getComputedStyle(s, '::before');
            const ws = getComputedStyle(wrap);
            return {
              pressed: s.getAttribute('aria-pressed'), op: before.opacity, rect: window.__cm.rr(s),
              wrap: window.__cm.rr(wrap), mask: ws.maskImage || ws.webkitMaskImage, ori: matchMedia('(orientation: landscape)').matches,
              pad: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pad')) || 10,
              vw: innerWidth, vh: innerHeight,
            };
          }, id);
          if (m.pressed !== 'true' || m.op !== '1') { probs.push(`${id}: ring not shown (${m.pressed}/${m.op})`); continue; }
          const ring = grow(m.rect, 5 * 1.12); // ::before inset -2px + 3px outline, scaled with the swatch
          // the scroller clips (overflow) and fades its ends (mask): the ring must sit in the solid part
          const fade = m.ori ? { l: m.wrap.l, r: m.wrap.r, t: m.wrap.t + m.pad, b: m.wrap.b - m.pad } : { l: m.wrap.l + 6, r: m.wrap.r - 6, t: m.wrap.t, b: m.wrap.b };
          if (!inside(ring, m.wrap)) probs.push(`${id}: ring clipped by the palette scroller (ring ${JSON.stringify(ring)} wrap ${JSON.stringify(m.wrap)})`);
          else if (!inside(ring, fade)) probs.push(`${id}: ring inside the faded edge`);
          if (!inside(ring, { l: 0, t: 0, r: m.vw, b: m.vh })) probs.push(`${id}: ring off screen`);
        }
        await pick(page, dev, 'glitter');
        assert.deepEqual(probs, []);
      });

      await t.test('current colour is shown near the picture (and differs per special fill)', { todo: todo(dev.name, 'current-colour-near-picture') }, async () => {
        const sels = {};
        for (const id of ['red', 'rainbow', 'stars', 'glitter']) {
          await pick(page, dev, id);
          sels[id] = await page.evaluate(() => getComputedStyle(document.getElementById('colour')).getPropertyValue('--sel').trim());
        }
        assert.equal(sels.red, '#f2453d');
        assert.notEqual(sels.rainbow, sels.stars, 'rainbow and starry night look different on the paper rim');
      });

      await t.test('no page scroll or zoom on the colouring screen', { todo: todo(dev.name, 'colour-scroll') }, async () => {
        const m = await page.evaluate(() => window.__cm.colour());
        assert.ok(m.doc.sw <= dev.w && m.doc.sh <= dev.h, `document ${m.doc.sw}x${m.doc.sh}`);
        await page.mouse.move(m.board.l + 10, m.board.t + 10);
        await page.mouse.wheel(0, 1500);
        await page.mouse.wheel(1500, 0);
        await wait(300);
        const after = await page.evaluate(() => ({ s: scrollX + scrollY, top: document.getElementById('app').getBoundingClientRect().top, z: visualViewport.scale }));
        assert.deepEqual(after, { s: 0, top: 0, z: 1 });
      });

      /* ---------- back to the gallery: thumbnail shows progress ---------- */
      await tapEl(page, dev, '#btn-gallery');
      await wait(500);
      await t.test('gallery thumbnail shows the colouring so far + brush badge', { todo: todo(dev.name, 'thumb-progress') }, async () => {
        const gg = await page.evaluate(() => window.__cm.gallery());
        const card = gg.cards.find((c) => c.id === pageId);
        const s = await saved(page, pageId);
        assert.ok(card.cls.includes('has-progress') && !card.cls.includes('is-sample'), card.cls.join(' '));
        assert.equal(card.masked, false, 'no fade mask once started');
        assert.ok(card.brush && !card.star, 'brush badge, no star yet');
        for (const [rid, v] of Object.entries(s)) assert.equal(card.fills[rid], v, `thumb ${rid}`);
        const other = Object.entries(card.fills).filter(([rid, v]) => !(rid in s) && !['#fff', '#ffffff'].includes(String(v).toLowerCase()));
        assert.deepEqual(other, [], 'regions not coloured yet stay white on the thumbnail (no sample bleed)');
        if (card.badge) assert.ok(inside(card.badge, view(gg)), 'badge on screen');
      });

      /* ---------- magic + all done ---------- */
      await openCard(page, dev, pageId);
      await tapEl(page, dev, '#btn-magic');
      await waitMagic(page);
      await shot(page, dev, 'colour-magic');
      await tapEl(page, dev, '#btn-done');
      await wait(500);
      await shot(page, dev, 'colour-celebrate');
      await finishDone(page);
      await shot(page, dev, 'after-done');
      const gd = await page.evaluate(() => window.__cm.gallery());
      rep.afterDone = gd.offer ? { offer: `${r1(gd.offer.rect.w)}x${r1(gd.offer.rect.h)}` } : { offer: null };

      await t.test('after "all done": star on the card, story offer big, on screen, not hiding the finished card or the header', { todo: todo(dev.name, 'after-done') }, () => {
        const card = gd.cards.find((c) => c.id === pageId);
        assert.ok(card.star && card.cls.includes('is-complete'), 'star on the finished card');
        assert.ok(gd.offer, 'story offer shown');
        assert.equal(gd.offer.page, pageId);
        assert.ok(gd.offer.name && /story/i.test(gd.offer.name), `offer name "${gd.offer.name}"`);
        const o = gd.offer.rect;
        const probs = [];
        if (o.h < 64 || o.w < 64) probs.push(`offer ${o.w}x${o.h}`);
        if (!inside(o, view(gd))) probs.push('offer off screen');
        if (Math.abs(o.l + o.w / 2 - gd.vw / 2) > 2) probs.push('offer not centred');
        for (const c of gd.controls.filter((x) => !x.card && x.id !== 'btn-story-offer')) if (overlap(c.rect, o)) probs.push(`offer overlaps ${c.id}`);
        const vis = clip(card.rect, gd.scroll);
        if (overlap(vis, o)) probs.push(`offer covers the just-finished card (card ${JSON.stringify(card.rect)} offer ${JSON.stringify(o)})`);
        if (card.badge && overlap(card.badge, o)) probs.push('offer covers the star');
        assert.deepEqual(probs, []);
      });

      await t.test('after "all done": the last card can be scrolled clear of the story offer', { todo: todo(dev.name, 'offer-scroll-room') }, async () => {
        await page.evaluate(() => { const s = document.getElementById('gallery-scroll'); s.scrollTop = s.scrollHeight; });
        await wait(300);
        const m = await page.evaluate(() => window.__cm.gallery());
        const last = m.cards[m.cards.length - 1].rect;
        assert.ok(last.b <= m.offer.rect.t + 1, `last card bottom ${r1(last.b)} vs offer top ${r1(m.offer.rect.t)}`);
        await page.evaluate(() => { document.getElementById('gallery-scroll').scrollTop = 0; });
        await wait(200);
      });

      await t.test('no console errors / failed requests', () => {
        assert.deepEqual(page._errors, []);
      });
    } finally {
      await ctx.close();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Flows                                                                */
/* ------------------------------------------------------------------ */

for (const name of ['iphone-14', 'ipad-land']) {
  const dev = DEVICE[name];
  test(`${name}: open -> colour -> undo -> start over (2 taps) -> magic -> done -> story offer -> back`, async () => {
    const { ctx, page } = await open(dev);
    try {
      const pageId = PAGES[1].id;
      await openCard(page, dev, pageId);
      const [a, b] = await regionPoints(page, 2);
      await pick(page, dev, 'red');
      await tapAt(page, dev, a.x, a.y);
      await pick(page, dev, 'blue');
      await tapAt(page, dev, b.x, b.y);
      assert.equal(await fillOf(page, a.id), '#f2453d');
      assert.equal(await fillOf(page, b.id), '#3a8dff');
      assert.equal(await page.locator('#btn-undo.is-empty').count(), 0, 'undo active');
      await tapEl(page, dev, '#btn-undo');
      await wait(400);
      assert.notEqual(await fillOf(page, b.id), '#3a8dff', 'undo removed the last fill');
      assert.equal(await fillOf(page, a.id), '#f2453d');
      // start over: first tap arms (picture untouched), second clears
      await tapEl(page, dev, '#btn-clear');
      assert.equal(await page.getAttribute('#btn-clear', 'aria-label'), 'Yes, start over');
      assert.equal(await fillOf(page, a.id), '#f2453d', 'first tap does not clear');
      await wait(500);
      await tapEl(page, dev, '#btn-clear');
      await wait(500);
      assert.equal(await saved(page, pageId), null, 'cleared');
      assert.equal(await page.getAttribute('#btn-clear', 'aria-label'), 'Start over');
      // armed state times out by itself
      await page.evaluate(() => localStorage.setItem('x', '1'));
      await tapAt(page, dev, a.x, a.y);
      await tapEl(page, dev, '#btn-clear');
      await wait(3900);
      assert.equal(await page.getAttribute('#btn-clear', 'aria-label'), 'Start over', 'disarms after a while');
      assert.ok(await saved(page, pageId), 'nothing cleared by the timeout');
      // magic
      await tapEl(page, dev, '#btn-magic');
      await waitMagic(page);
      const s = await saved(page, pageId);
      assert.ok(Object.keys(s).length > 5, 'magic coloured many regions');
      // done -> gallery with offer
      await tapEl(page, dev, '#btn-done');
      await finishDone(page);
      assert.equal(await page.locator('#btn-story-offer:not([hidden])').count(), 1, 'story offer shown');
      await tapEl(page, dev, '#btn-story-offer');
      await page.waitForURL(/\/story\/#play=story-/);
      assert.ok(page.url().endsWith(`/story/#play=story-${pageId.replace(/^page-/, '')}`), page.url());
      await wait(800);
      await page.goBack();
      await page.waitForSelector('#app.is-ready');
      await wait(600);
      assert.equal(await page.evaluate(() => document.body.dataset.screen), 'gallery');
      assert.deepEqual(page._errors, []);
      if (page._otherErrors.length) console.log(`# story page errors (${name}):`, page._otherErrors);
    } finally {
      await ctx.close();
    }
  });
}

test('home goes to the hub and back returns to Color Me; pictures button returns to the gallery', async () => {
  const dev = DEVICE['iphone-14'];
  const { ctx, page } = await open(dev);
  try {
    await openCard(page, dev, PAGES[0].id);
    await tapEl(page, dev, '#btn-gallery');
    await wait(300);
    assert.equal(await page.evaluate(() => document.body.dataset.screen), 'gallery');
    assert.equal(await page.locator('#gallery .slot-home #btn-home').count(), 1, 'home moved to the gallery header');
    await tapEl(page, dev, '#btn-home');
    await page.waitForURL((u) => new URL(u).pathname === '/');
    await page.goBack();
    await page.waitForSelector('#app.is-ready');
    assert.match(page.url(), /\/color-me\/$/);
    assert.deepEqual(page._errors, []);
  } finally {
    await ctx.close();
  }
});

test('reload keeps progress and mute', async () => {
  const dev = DEVICE['pixel'];
  const { ctx, page } = await open(dev);
  try {
    const pageId = PAGES[2].id;
    await openCard(page, dev, pageId);
    const [a] = await regionPoints(page, 1);
    await pick(page, dev, 'green');
    await tapAt(page, dev, a.x, a.y);
    await tapEl(page, dev, '#btn-sound');
    assert.equal(await page.getAttribute('#btn-sound', 'aria-pressed'), 'true');
    await page.reload();
    await page.waitForSelector('#app.is-ready');
    await wait(800);
    assert.equal(await page.getAttribute('#btn-sound', 'aria-pressed'), 'true', 'still muted');
    assert.ok(await page.locator(`.page-card[data-page="${pageId}"].has-progress`).count(), 'card shows progress after reload');
    await openCard(page, dev, pageId);
    assert.equal(await fillOf(page, a.id), '#2fb463', 'fill restored');
    await tapEl(page, dev, '#btn-sound');
    assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '0');
    assert.deepEqual(page._errors, []);
  } finally {
    await ctx.close();
  }
});

test('reduced motion: no ink ripple, quick celebration, still colours', async () => {
  const dev = DEVICE['ipad'];
  const { ctx, page } = await open(dev, { reducedMotion: 'reduce' });
  try {
    await openCard(page, dev, PAGES[0].id);
    const [a] = await regionPoints(page, 1);
    await pick(page, dev, 'orange');
    await tapAt(page, dev, a.x, a.y);
    assert.equal(await page.locator('#page .ink *').count(), 0, 'no ripple');
    assert.equal(await fillOf(page, a.id), '#ff9838');
    const anims = await page.evaluate(() => getComputedStyle(document.querySelector('.blob')).animationName);
    assert.equal(anims, 'none', 'background blobs still');
    const t0 = Date.now();
    await tapEl(page, dev, '#btn-done');
    await page.waitForSelector('#gallery:not([hidden])', { timeout: 3000 });
    assert.ok(Date.now() - t0 < 2000, 'celebration is short');
    await wait(400);
    await shot(page, dev, 'reduced-after-done');
    assert.deepEqual(page._errors, []);
  } finally {
    await ctx.close();
  }
});

/* ------------------------------------------------------------------ */
/* Gestures: pinch, double-tap, long-press                              */
/* ------------------------------------------------------------------ */

for (const name of ['iphone-se', 'ipad']) {
  const dev = DEVICE[name];
  test(`${name}: pinch, double-tap and long-press do nothing harmful`, async () => {
    const { ctx, page } = await open(dev);
    const cdp = await ctx.newCDPSession(page);
    try {
      await page.evaluate(() => {
        window.__menus = [];
        window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented));
      });
      // gallery: pinch + double tap on the header
      await cdp.send('Input.synthesizePinchGesture', { x: dev.w / 2, y: dev.h / 2, scaleFactor: 2.5, gestureSourceType: 'touch' });
      await wait(400);
      assert.equal(await page.evaluate(() => visualViewport.scale), 1, 'gallery pinch does not zoom');
      await cdp.send('Input.synthesizeTapGesture', { x: dev.w / 2, y: 40, tapCount: 2, gestureSourceType: 'touch' });
      await wait(400);
      assert.equal(await page.evaluate(() => visualViewport.scale), 1, 'double-tap does not zoom');

      const pageId = PAGES[0].id;
      await openCard(page, dev, pageId);
      const [a] = await regionPoints(page, 1);
      await pick(page, dev, 'purple');
      // double-tap on the picture: colours once, no zoom
      await cdp.send('Input.synthesizeTapGesture', { x: a.x, y: a.y, tapCount: 2, gestureSourceType: 'touch' });
      await wait(500);
      const m = await page.evaluate(() => window.__cm.colour());
      assert.equal(m.scale, 1, 'double-tap on picture does not zoom');
      assert.equal(await fillOf(page, a.id), '#9a4fe0');
      // pinch on the picture
      await cdp.send('Input.synthesizePinchGesture', { x: m.paper.l + m.paper.w / 2, y: m.paper.t + m.paper.h / 2, scaleFactor: 0.5, gestureSourceType: 'touch' });
      await cdp.send('Input.synthesizePinchGesture', { x: m.paper.l + m.paper.w / 2, y: m.paper.t + m.paper.h / 2, scaleFactor: 2.5, gestureSourceType: 'touch' });
      await wait(400);
      const m2 = await page.evaluate(() => window.__cm.colour());
      assert.equal(m2.scale, 1, 'pinch on picture does not zoom');
      assert.deepEqual([m2.doc.sx, m2.doc.sy], [0, 0]);
      // long-press on a swatch and on the picture: no context menu / callout, no text selection
      for (const sel of ['#palette .swatch[data-color="blue"]', '#btn-undo', '#page']) {
        const box = await page.locator(sel).boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await wait(1000);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await wait(300);
      }
      const after = await page.evaluate(() => ({ menus: window.__menus, sel: String(getSelection()), screen: document.body.dataset.screen, scale: visualViewport.scale }));
      assert.ok(after.menus.every((p) => p === true), `context menus prevented ${JSON.stringify(after.menus)}`);
      assert.equal(after.sel, '', 'no text selected');
      assert.equal(after.screen, 'colour');
      assert.equal(after.scale, 1);
      assert.deepEqual(page._errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test('double-tap on "Start over" must not wipe the picture', { todo: todo('*', 'double-tap-start-over') }, async () => {
  const dev = DEVICE['ipad'];
  const { ctx, page } = await open(dev);
  try {
    await openCard(page, dev, PAGES[0].id);
    const [a] = await regionPoints(page, 1);
    await pick(page, dev, 'purple');
    await tapAt(page, dev, a.x, a.y);
    const box = await page.locator('#btn-clear').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.touchscreen.tap(cx, cy);
    assert.equal(await page.getAttribute('#btn-clear', 'aria-label'), 'Yes, start over', 'first tap armed it');
    await page.touchscreen.tap(cx, cy);   // a toddler's double-tap: the second tap comes right after
    await wait(400);
    assert.equal(await fillOf(page, a.id), '#9a4fe0', 'picture survives an accidental double-tap');
  } finally {
    await ctx.close();
  }
});

test('"All done!" on a page with white parts still earns the gallery star', { todo: todo('*', 'white-parts-star') }, async () => {
  const dev = DEVICE['ipad'];
  const { ctx, page } = await open(dev);
  try {
    const p = PAGES.find((x) => x.id === 'page-ice-castle') || PAGES[1];
    await openCard(page, dev, p.id);
    await tapEl(page, dev, '#btn-magic');
    await waitMagic(page);
    await tapEl(page, dev, '#btn-done');
    await finishDone(page);
    assert.equal(await page.locator(`.page-card[data-page="${p.id}"] .card-star`).count(), 1, 'star after all done');
  } finally {
    await ctx.close();
  }
});

test('tapping the background does not paint over the shapes drawn on top of it (ripple)', { todo: todo('*', 'ripple-flood') }, async () => {
  const dev = DEVICE['iphone-14'];
  const { ctx, page } = await open(dev);
  try {
    await openCard(page, dev, PAGES[0].id);
    const [top] = await regionPoints(page, 1);          // a shape drawn over the background
    const before = await pixel(page, top.x, top.y);
    await pick(page, dev, 'blue');
    const box = await page.locator('#page').boundingBox();
    const seen = [];
    await page.mouse.click(box.x + 12, box.y + 12);     // the background corner
    for (let i = 0; i < 6; i++) { await wait(50); seen.push(await pixel(page, top.x, top.y)); }
    await wait(700);
    const after = await pixel(page, top.x, top.y);
    assert.ok(near(after, before), `the shape keeps its colour in the end ${after} vs ${before}`);
    const flooded = seen.filter((c) => near(c, [0x3a, 0x8d, 0xff], 60));
    assert.deepEqual(flooded, [], `shape ${top.id} turned blue while the background ripple ran: ${JSON.stringify(seen)}`);
  } finally {
    await ctx.close();
  }
});

test('after "All done!" the finished card stays visible (no blink / re-entry)', { todo: todo('*', 'done-card-blinks') }, async () => {
  const dev = DEVICE['iphone-14'];
  const { ctx, page } = await open(dev);
  try {
    await openCard(page, dev, PAGES[0].id);
    const [a] = await regionPoints(page, 1);
    await tapAt(page, dev, a.x, a.y);
    await tapEl(page, dev, '#btn-done');
    await page.waitForSelector('#gallery:not([hidden])', { timeout: 6000 });
    await wait(700); // let the bounce get going
    const ops = [];
    for (let i = 0; i < 20; i++) {
      ops.push(await page.evaluate((id) => +getComputedStyle(document.querySelector(`.page-card[data-page="${id}"]`)).opacity, PAGES[0].id));
      await wait(80);
    }
    assert.ok(Math.min(...ops) > 0.9, `card opacity over 1.6 s: ${ops.map((o) => o.toFixed(2)).join(' ')}`);
  } finally {
    await ctx.close();
  }
});

test('write the size table', () => {
  const rows = Object.entries(REPORT.devices).map(([n, r]) => `${n.padEnd(16)} ${String(r.size).padEnd(10)} pic ${r.picture?.px} share ${r.picture?.shareOfScreen} short-side ${r.picture?.ofShortSide} slack ${r.picture?.slack} cards/row ${r.gallery?.cardsPerRow} card ${r.gallery?.cardSize} offer ${r.afterDone?.offer}`);
  console.log(rows.map((x) => '# ' + x).join('\n'));
});
