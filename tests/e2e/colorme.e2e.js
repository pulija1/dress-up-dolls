// COLOR-APP: browser tests for Color Me (public/color-me). node:test + Playwright.
// Starts its own static server for public/ on a random port. Screenshots go to /tmp/colorme-e2e.
// Run: node --test --test-concurrency=1 "tests/e2e/*.e2e.js"
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from '../../public/color-me/js/pages.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const SHOTS = '/tmp/colorme-e2e';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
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

const SIZES = [[390, 844], [360, 640], [768, 1024], [1024, 768], [1180, 820], [1440, 900]];
const COLOR = {
  purple: '#9a4fe0', red: '#f2453d', blue: '#3a8dff', green: '#2fb463',
  rainbow: 'url(#cm-rainbow)', glitter: 'url(#cm-glitter)', stripes: 'url(#cm-stripes)', dots: 'url(#cm-dots)',
};

let server, browser, GAME;

before(async () => {
  await mkdir(SHOTS, { recursive: true });
  server = await startServer();
  GAME = server.url + 'color-me/';
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** Fresh touch context + the game with empty storage; errors collected in page._errors. */
async function play({ width = 768, height = 1024, touch = true, reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion });
  const page = await ctx.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => page._errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(GAME);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('#app.is-ready');
  return { ctx, page };
}

const noErrors = (page, label = '') => assert.deepEqual(page._errors, [], `${label} console/page errors`);

async function openPage(page, id = PAGES[0].id) {
  await page.locator(`.page-card[data-page="${id}"]`).click();
  await page.waitForSelector('#colour:not([hidden]) #page [data-region]');
  await page.waitForTimeout(500); // opening animation
}

async function pick(page, colorId) {
  await page.locator(`#palette .swatch[data-color="${colorId}"]`).click();
  assert.equal(await page.locator(`#palette .swatch[data-color="${colorId}"]`).getAttribute('aria-pressed'), 'true');
}

/** A viewport point that really hits region `id` on the big page (null if it is fully hidden). */
function regionPoint(page, id) {
  return page.evaluate((rid) => {
    const el = document.querySelector(`#page .regions [data-region="${CSS.escape(rid)}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const N = 13;
    const d = (k) => Math.hypot((k % N) - (N - 1) / 2, Math.floor(k / N) - (N - 1) / 2);
    const order = [...Array(N * N).keys()].sort((a, b) => d(a) - d(b)); // centre first
    for (const k of order) {
      const x = r.left + r.width * (((k % N) + 0.5) / N);
      const y = r.top + r.height * ((Math.floor(k / N) + 0.5) / N);
      const hit = document.elementFromPoint(x, y);
      if (hit && hit.closest('#page .regions [data-region]')?.dataset.region === rid) return { x, y };
    }
    return null;
  }, id);
}

/** The first `n` region ids of the open page that can be tapped. */
async function tappableRegions(page, n = 3) {
  const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('#page .regions [data-region]')].map((e) => e.dataset.region))]);
  const out = [];
  // prefer small regions first (not the background), then anything
  for (const id of [...ids.filter((i) => i !== 'bg'), 'bg']) {
    const p = await regionPoint(page, id);
    if (p) out.push({ id, ...p });
    if (out.length >= n) break;
  }
  assert.ok(out.length >= Math.min(n, 2), 'found tappable regions on the page');
  return out;
}

const fillOf = (page, id) => page.evaluate((rid) =>
  document.querySelector(`#page .regions [data-region="${CSS.escape(rid)}"]`).getAttribute('fill'), id);
const saved = (page, pageId) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), `colorme.v1.${pageId}`);
const isWhite = (v) => ['#fff', '#ffffff', 'white', 'none', '', null].includes(String(v ?? '').toLowerCase().replace(/\s/g, '') || null);

/* ------------------------------------------------------------------ */

test('the pages module exports well-formed pages', () => {
  assert.ok(Array.isArray(PAGES) && PAGES.length >= 1, 'PAGES exported');
  const ids = new Set();
  for (const p of PAGES) {
    assert.match(p.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(p.id), `unique id ${p.id}`);
    ids.add(p.id);
    assert.equal(typeof p.regions, 'string');
    assert.equal(typeof p.viewBox, 'string');
  }
});

test('gallery shows every page as a big card; meta and title are right', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  assert.equal(await page.title(), 'Color Me · Pulijala Games');
  assert.equal(await page.locator('head > title + meta[name="claude:search"]').count(), 1, 'claude:search right after the title');
  assert.equal(await page.locator('a[href]').count(), 0, 'no links');
  const cards = await page.$$eval('.page-card', (els) => els.map((e) => ({ id: e.dataset.page, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height, label: e.getAttribute('aria-label') })));
  assert.deepEqual(cards.map((c) => c.id), PAGES.map((p) => p.id));
  for (const c of cards) {
    assert.ok(c.w >= 120 && c.h >= 120, `card ${c.id} is ${c.w}x${c.h}`);
    assert.ok(c.label, `card ${c.id} has a label`);
  }
  // unstarted cards show the sample colouring (faded)
  const first = await page.evaluate((id) => {
    const card = document.querySelector(`.page-card[data-page="${id}"]`);
    return { sample: card.classList.contains('is-sample'), coloured: [...card.querySelectorAll('[data-region]')].filter((r) => !['#fff', '#ffffff'].includes((r.getAttribute('fill') || '').toLowerCase())).length };
  }, PAGES[0].id);
  assert.ok(first.sample, 'card marked as sample');
  if (Object.keys(PAGES[0].sample || {}).length) assert.ok(first.coloured > 0, 'sample colours shown on the card');
  await page.screenshot({ path: `${SHOTS}/gallery.png` });
  noErrors(page);
  await ctx.close();
});

test('tapping a region fills it with the selected colour (touch and mouse) and saves it', async () => {
  const { ctx, page } = await play();
  await openPage(page);
  const [a, b] = await tappableRegions(page, 2);
  await pick(page, 'purple');
  await page.touchscreen.tap(a.x, a.y);
  assert.equal(await fillOf(page, a.id), COLOR.purple);
  await pick(page, 'green');
  await page.mouse.click(b.x, b.y);
  assert.equal(await fillOf(page, b.id), COLOR.green);
  assert.deepEqual(await saved(page, PAGES[0].id), { [a.id]: COLOR.purple, [b.id]: COLOR.green });
  await page.waitForTimeout(700);
  assert.equal(await page.locator('#page .ink *').count(), 0, 'ink ripples clean up');
  assert.equal(await page.locator('#page .clips clipPath').count(), 0, 'clip paths clean up');
  noErrors(page);
  await ctx.close();
});

test('special fills: rainbow, glitter, stripes and polka dots', async () => {
  const { ctx, page } = await play({ width: 1024, height: 768 });
  await openPage(page);
  const regions = await tappableRegions(page, 4);
  const specials = ['rainbow', 'glitter', 'stripes', 'dots'];
  for (let i = 0; i < specials.length; i++) {
    const r = regions[i % regions.length];
    await pick(page, specials[i]);
    await page.touchscreen.tap(r.x, r.y);
    assert.equal(await fillOf(page, r.id), COLOR[specials[i]], `${specials[i]} on ${r.id}`);
    const defOk = await page.evaluate((u) => !!document.querySelector(u.slice(4, -1)), COLOR[specials[i]]);
    assert.ok(defOk, `${COLOR[specials[i]]} is defined`);
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/specials.png` });
  noErrors(page);
  await ctx.close();
});

test('undo steps back one fill at a time', async () => {
  const { ctx, page } = await play();
  await openPage(page);
  const [a] = await tappableRegions(page, 1);
  const orig = await fillOf(page, a.id);
  await pick(page, 'red');
  await page.touchscreen.tap(a.x, a.y);
  await pick(page, 'blue');
  await page.touchscreen.tap(a.x, a.y);
  assert.equal(await fillOf(page, a.id), COLOR.blue);
  await page.locator('#btn-undo').click();
  assert.equal(await fillOf(page, a.id), COLOR.red);
  await page.locator('#btn-undo').click();
  assert.equal(await fillOf(page, a.id), orig);
  assert.equal(await saved(page, PAGES[0].id), null, 'nothing saved after undoing everything');
  await page.locator('#btn-undo').click(); // nothing left: harmless
  noErrors(page);
  await ctx.close();
});

test('start over needs two taps, and can be undone', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  await openPage(page);
  const regs = await tappableRegions(page, 2);
  await pick(page, 'red');
  for (const r of regs) await page.touchscreen.tap(r.x, r.y);
  await page.locator('#btn-clear').click();
  assert.equal(await page.locator('#btn-clear.is-armed').count(), 1, 'first tap arms');
  assert.equal(await fillOf(page, regs[0].id), COLOR.red, 'first tap does not clear');
  await page.locator('#btn-clear').click();   // an instant double-tap is ignored
  assert.equal(await fillOf(page, regs[0].id), COLOR.red, 'double-tap does not clear');
  await page.waitForTimeout(600);
  await page.locator('#btn-clear').click();
  for (const r of regs) assert.ok(isWhite(await fillOf(page, r.id)), `${r.id} cleared`);
  assert.equal(await saved(page, PAGES[0].id), null);
  await page.locator('#btn-undo').click();
  for (const r of regs) assert.equal(await fillOf(page, r.id), COLOR.red, `${r.id} back after undo`);
  // the confirm times out on its own
  await page.locator('#btn-clear').click();
  await page.waitForTimeout(3800);
  assert.equal(await page.locator('#btn-clear.is-armed').count(), 0, 'disarms after a while');
  noErrors(page);
  await ctx.close();
});

test('progress survives a reload and shows on the gallery card; bad saved data is ignored', async () => {
  const { ctx, page } = await play();
  await openPage(page);
  const [a] = await tappableRegions(page, 1);
  await pick(page, 'glitter');
  await page.touchscreen.tap(a.x, a.y);
  await page.reload();
  await page.waitForSelector('#app.is-ready');
  const card = page.locator(`.page-card[data-page="${PAGES[0].id}"]`);
  assert.equal(await card.evaluate((c) => c.classList.contains('has-progress')), true, 'card shows progress');
  await openPage(page);
  assert.equal(await fillOf(page, a.id), COLOR.glitter);

  await page.evaluate(({ k, id }) => localStorage.setItem(k, JSON.stringify({ [id]: '#f2453d', 'no-such-region': '#000000', bg: 'javascript:alert(1)' })), { k: `colorme.v1.${PAGES[0].id}`, id: a.id });
  await page.reload();
  await page.waitForSelector('#app.is-ready');
  await openPage(page);
  assert.equal(await fillOf(page, a.id), COLOR.red);
  assert.equal(await page.locator('#page [data-region="no-such-region"]').count(), 0);
  await page.evaluate((k) => localStorage.setItem(k, '{not json'), `colorme.v1.${PAGES[0].id}`);
  await page.reload();
  await page.waitForSelector('#app.is-ready');
  await openPage(page);
  noErrors(page);
  await ctx.close();
});

test('magic fill colours every white region with the sample colours', async () => {
  const { ctx, page } = await play({ width: 1180, height: 820 });
  const pg = PAGES.find((p) => Object.keys(p.sample || {}).length) || PAGES[0];
  await openPage(page, pg.id);
  const [a] = await tappableRegions(page, 1);
  await pick(page, 'black');
  await page.touchscreen.tap(a.x, a.y);
  await page.locator('#btn-magic').click();
  await page.waitForFunction(() => !document.querySelector('#btn-magic.is-working'), null, { timeout: 8000 });
  const res = await page.evaluate(() => {
    const fill = {};
    for (const el of document.querySelectorAll('#page .regions [data-region]')) fill[el.dataset.region] ??= el.getAttribute('fill');
    return { fill };
  });
  for (const [id, want] of Object.entries(pg.sample || {})) {
    if (id === a.id) continue;
    if (!res.fill[id]) continue;
    if (['#fff', '#ffffff'].includes(String(want).toLowerCase())) continue;
    assert.equal(res.fill[id].toLowerCase(), String(want).toLowerCase(), `magic filled ${id}`);
  }
  assert.equal(res.fill[a.id], '#2e2233', 'magic keeps what the child coloured');
  await page.screenshot({ path: `${SHOTS}/magic.png` });
  // one undo takes the whole magic away
  await page.locator('#btn-undo').click();
  assert.deepEqual(await saved(page, pg.id), { [a.id]: '#2e2233' });
  noErrors(page);
  await ctx.close();
});

test('"all done!" celebrates and goes back to the gallery with the card updated', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  await openPage(page);
  const [a] = await tappableRegions(page, 1);
  await pick(page, 'blue');
  await page.touchscreen.tap(a.x, a.y);
  await page.locator('#btn-done').click();
  await page.waitForSelector('#gallery:not([hidden])', { timeout: 5000 });
  const card = page.locator(`.page-card[data-page="${PAGES[0].id}"]`);
  assert.equal(await card.evaluate((c) => c.classList.contains('has-progress')), true);
  const thumbFill = await card.evaluate((c, id) => c.querySelector(`[data-region="${CSS.escape(id)}"]`).getAttribute('fill'), a.id);
  assert.equal(thumbFill, COLOR.blue);
  // back-to-gallery button too
  await openPage(page);
  await page.locator('#btn-gallery').click();
  await page.waitForSelector('#gallery:not([hidden])');
  noErrors(page);
  await ctx.close();
});

test('sound button toggles the shared mute flag', async () => {
  const { ctx, page } = await play();
  const btn = page.locator('#btn-sound');
  await btn.click();
  assert.equal(await btn.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '1');
  await btn.click();
  assert.equal(await btn.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '0');
  noErrors(page);
  await ctx.close();
});

test('keyboard: palette and buttons work with Tab + Enter/Space', async () => {
  const { ctx, page } = await play({ width: 1024, height: 768, touch: false });
  await page.locator('.page-card').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#colour:not([hidden])');
  await page.locator('#palette .swatch[data-color="teal"]').focus();
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#palette .swatch[data-color="teal"]').getAttribute('aria-pressed'), 'true');
  await page.locator('#btn-gallery').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#gallery:not([hidden])');
  noErrors(page);
  await ctx.close();
});

test('home button goes to ../', async () => {
  const { ctx, page } = await play();
  await page.locator('#btn-home').click();
  await page.waitForURL(server.url, { timeout: 5000 });
  assert.equal(page.url(), server.url);
  await ctx.close();
});

for (const [w, h] of SIZES) {
  test(`fits ${w}x${h}: no page scroll, buttons >= 64px, all controls on screen`, async () => {
    const { ctx, page } = await play({ width: w, height: h });
    const check = async (label) => {
      const m = await page.evaluate(() => {
        const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const buttons = [...document.querySelectorAll('button')].filter(vis);
        return {
          sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
          bw: document.body.scrollWidth, bh: document.body.scrollHeight,
          small: buttons.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 64 || r.height < 64; }).map((b) => b.id || b.className),
          off: [...document.querySelectorAll('#btn-home, #btn-sound, #btn-story-offer, #colour:not([hidden]) .tool')].filter(vis)
            .filter((b) => { const r = b.getBoundingClientRect(); return r.top < 0 || r.left < 0 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1; }).map((b) => b.id),
          paper: document.querySelector('#colour:not([hidden]) #paper')?.getBoundingClientRect().toJSON(),
          ta: getComputedStyle(document.querySelector('#page')).touchAction,
        };
      });
      assert.ok(m.sw <= w && m.sh <= h && m.bw <= w && m.bh <= h, `${label} no page scroll (${m.sw}x${m.sh})`);
      assert.deepEqual(m.small, [], `${label} buttons >= 64px`);
      assert.deepEqual(m.off, [], `${label} buttons on screen`);
      return m;
    };
    await check('gallery');
    await openPage(page);
    const m = await check('colouring');
    assert.equal(m.ta, 'none', 'touch-action none on the drawing');
    assert.ok(m.paper.top >= 0 && m.paper.bottom <= h && m.paper.left >= 0 && m.paper.right <= w, 'page fully visible');
    assert.ok(Math.min(m.paper.width, m.paper.height) >= Math.min(w, h) * 0.5, `page is big (${Math.round(m.paper.width)}px)`);
    // a swipe on the drawing does not scroll anything
    await page.mouse.move(m.paper.left + 30, m.paper.top + 30);
    await page.mouse.wheel(0, 400);
    assert.equal(await page.evaluate(() => scrollY + document.documentElement.scrollTop), 0);
    await page.screenshot({ path: `${SHOTS}/colour-${w}x${h}.png` });
    noErrors(page, `${w}x${h}`);
    await ctx.close();
  });
}

test('reduced motion: still fills, magic is instant, no errors', async () => {
  const { ctx, page } = await play({ reducedMotion: 'reduce' });
  await openPage(page);
  const [a] = await tappableRegions(page, 1);
  await pick(page, 'red');
  await page.touchscreen.tap(a.x, a.y);
  assert.equal(await fillOf(page, a.id), COLOR.red);
  await page.locator('#btn-magic').click();
  await page.waitForFunction(() => !document.querySelector('#btn-magic.is-working'), null, { timeout: 3000 });
  noErrors(page);
  await ctx.close();
});

test('phone: a tap on the white paper frame or the very edge still paints; the selected crayon ring is never clipped', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  await openPage(page);
  await pick(page, 'red');
  const pts = await page.evaluate(() => {
    const p = document.querySelector('#paper').getBoundingClientRect();
    const s = document.querySelector('#page').getBoundingClientRect();
    return [
      { x: p.left + (s.left - p.left) / 2, y: p.top + p.height / 2 },     // left frame
      { x: p.right - (p.right - s.right) / 2, y: p.top + p.height / 3 },  // right frame
      { x: s.left + 1, y: s.bottom - 1 },                                   // very corner of the drawing
    ];
  });
  for (const [i, pt] of pts.entries()) {
    await pick(page, ['red', 'blue', 'green'][i]);
    const before = JSON.stringify(await saved(page, PAGES[0].id));
    await page.touchscreen.tap(pt.x, pt.y);
    assert.notEqual(JSON.stringify(await saved(page, PAGES[0].id)), before, `tap ${i} on the frame/edge painted`);
  }
  for (const id of ['pink', 'black', 'stars']) {
    await page.locator(`#palette .swatch[data-color="${id}"]`).click();
    await page.waitForTimeout(700); // smooth scroll + lift
    const m = await page.evaluate((cid) => {
      const w = document.querySelector('.palette-wrap').getBoundingClientRect();
      const b = document.querySelector(`#palette .swatch[data-color="${cid}"]`).getBoundingClientRect();
      return { wl: w.left, wr: w.right, bl: b.left, br: b.right };
    }, id);
    assert.ok(m.bl - 8 >= m.wl + 6 && m.br + 8 <= m.wr - 6, `${id} ring fully visible (${JSON.stringify(m)})`);
  }
  noErrors(page);
  await ctx.close();
});

test('keyboard colouring: the drawing is one tab stop, arrows move the ring, Enter colours', async () => {
  const { ctx, page } = await play({ width: 1024, height: 768, touch: false });
  await openPage(page);
  await page.locator('#palette .swatch[data-color="purple"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#page').focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.locator('#page .kbd-ring > *').count() > 0, 'focus ring drawn');
  await page.keyboard.press('Enter');
  const s1 = await saved(page, PAGES[0].id);
  assert.equal(Object.values(s1 || {}).filter((v) => v === COLOR.purple).length, 1, 'Enter coloured one region');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press(' ');
  assert.ok(Object.keys(await saved(page, PAGES[0].id)).length >= 1);
  noErrors(page);
  await ctx.close();
});

for (const [w, h] of [[844, 390], [667, 375]]) {
  test(`phone landscape ${w}x${h}: tools don't overlap, every crayon is reachable`, async () => {
    const { ctx, page } = await play({ width: w, height: h });
    await openPage(page);
    const m = await page.evaluate(() => {
      const tools = [...document.querySelectorAll('#colour .tool, #btn-home, #btn-sound')].map((b) => b.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 0; i < tools.length; i++) for (let j = i + 1; j < tools.length; j++) {
        const a = tools[i], b = tools[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) overlaps++;
      }
      const off = tools.filter((r) => r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth).length;
      const wrap = document.querySelector('.palette-wrap');
      const unreachable = [];
      for (const b of document.querySelectorAll('.swatch')) {
        b.scrollIntoView({ block: 'nearest' });
        const r = b.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        if (r.top < wr.top - 1 || r.bottom > wr.bottom + 1) unreachable.push(b.dataset.color);
      }
      return { overlaps, off, unreachable, paper: document.querySelector('#paper').getBoundingClientRect().width };
    });
    assert.equal(m.overlaps, 0, 'no overlapping tools');
    assert.equal(m.off, 0, 'tools on screen');
    assert.deepEqual(m.unreachable, []);
    assert.ok(m.paper >= 250, `page still big (${m.paper})`);
    noErrors(page);
    await ctx.close();
  });
}

test('fills.js is the one source of the special fills', async () => {
  const { SPECIALS, SPECIAL_DEFS } = await import('../../public/color-me/js/fills.js');
  assert.ok(SPECIALS.length >= 4);
  for (const sp of SPECIALS) assert.ok(SPECIAL_DEFS.includes(`id="${sp.fill.slice(5, -1)}"`), `${sp.id} defined in SPECIAL_DEFS`);
  const html = await readFile(path.join(PUBLIC, 'color-me/index.html'), 'utf8');
  assert.ok(!/id="cm-(rainbow|glitter|stripes|dots|hearts|stars)"/.test(html), 'no duplicate defs in index.html');
  const { ctx, page } = await play();
  const ids = await page.evaluate(() => [...document.querySelectorAll('.fill-defs [id^="cm-"]')].map((e) => e.id));
  for (const sp of SPECIALS) assert.ok(ids.includes(sp.fill.slice(5, -1)), `${sp.id} defs in the page`);
  assert.equal(await page.locator('#palette .swatch-special').count(), SPECIALS.length);
  noErrors(page);
  await ctx.close();
});

test('story button opens this picture\'s story; after "all done!" the story is offered', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  const pg = PAGES[1] || PAGES[0];
  const want = `${server.url}story/#play=story-${pg.id.replace(/^page-/, '')}`;
  await openPage(page, pg.id);
  const b = await page.locator('#btn-story').boundingBox();
  assert.ok(b.width >= 64 && b.height >= 64);
  assert.equal(await page.locator('#btn-story').getAttribute('aria-label'), 'Story');
  await page.locator('#btn-story').click();
  await page.waitForURL(want, { timeout: 5000 });

  await page.goto(GAME);
  await page.waitForSelector('#app.is-ready');
  assert.ok(await page.locator('#btn-story-offer').isHidden(), 'no offer before finishing');
  await openPage(page, pg.id);
  await page.locator('#btn-done').click();
  await page.waitForSelector('#gallery:not([hidden])', { timeout: 5000 });
  const offer = page.locator('#btn-story-offer');
  await offer.waitFor({ state: 'visible' });
  await page.waitForTimeout(900); // pop-in animation
  const ob = await offer.boundingBox();
  assert.ok(ob.height >= 64 && ob.y + ob.height <= 844, 'offer is big and on screen');
  await page.screenshot({ path: `${SHOTS}/story-offer.png` });
  await offer.click();
  await page.waitForURL(want, { timeout: 5000 });
  await ctx.close();
});

/** The svg viewBox as numbers. */
const viewBoxOf = (page) => page.evaluate(() => document.querySelector('#page').getAttribute('viewBox').split(/[\s,]+/).map(Number));

test('phones: the picture is (nearly) full width', async () => {
  for (const [w, h] of [[390, 844], [360, 640], [412, 915]]) {
    const { ctx, page } = await play({ width: w, height: h });
    await openPage(page);
    const r = await page.locator('#page').boundingBox();
    assert.ok(r.width >= w - 40, `${w}x${h}: drawing ${Math.round(r.width)}px wide`);
    assert.ok(r.x >= 0 && r.x + r.width <= w && r.y + r.height <= h, 'on screen');
    noErrors(page);
    await ctx.close();
  }
});

test('zoom: 2x, one-finger drag pans without colouring, a tap colours exactly the part under the finger', async () => {
  const { ctx, page } = await play({ width: 390, height: 844 });
  await openPage(page);
  const zoom = page.locator('#btn-zoom');
  const zb = await zoom.boundingBox();
  assert.ok(zb.width >= 64 && zb.height >= 64, 'zoom button >= 64px');
  const vb0 = await viewBoxOf(page);
  await page.touchscreen.tap(zb.x + zb.width / 2, zb.y + zb.height / 2);
  await page.waitForTimeout(600);
  assert.equal(await zoom.getAttribute('aria-pressed'), 'true');
  const vb1 = await viewBoxOf(page);
  assert.ok(Math.abs(vb1[2] - vb0[2] / 2) < 0.5 && Math.abs(vb1[3] - vb0[3] / 2) < 0.5, `zoomed 2x: ${vb1}`);

  // drag with one finger: the view pans, nothing gets coloured
  await pick(page, 'red');
  const box = await page.locator('#page').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const s = await page.context().newCDPSession(page);
  const touch = (type, x, y) => s.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', cx, cy);
  for (let i = 1; i <= 8; i++) await touch('touchMove', cx + i * 12, cy + i * 10);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  const vb2 = await viewBoxOf(page);
  assert.ok(vb2[0] < vb1[0] - 5 && vb2[1] < vb1[1] - 5, `panned: ${vb1} -> ${vb2}`);
  assert.equal(await saved(page, PAGES[0].id), null, 'a drag never colours');

  // a tap while zoomed colours exactly the part under the finger
  const [a] = await tappableRegions(page, 1);
  await page.touchscreen.tap(a.x, a.y);
  await page.waitForTimeout(100);
  assert.equal(await fillOf(page, a.id), COLOR.red, `tapped ${a.id} while zoomed`);
  assert.deepEqual(Object.keys(await saved(page, PAGES[0].id)), [a.id], 'only that part');

  // zoom out again; reopening a page starts unzoomed
  await page.touchscreen.tap(zb.x + zb.width / 2, zb.y + zb.height / 2);
  await page.waitForTimeout(600);
  assert.deepEqual(await viewBoxOf(page), vb0);
  await page.touchscreen.tap(zb.x + zb.width / 2, zb.y + zb.height / 2);
  await page.waitForTimeout(600);
  await page.locator('#btn-gallery').click();
  await openPage(page);
  assert.deepEqual(await viewBoxOf(page), vb0, 'a page always opens unzoomed');
  assert.equal(await zoom.getAttribute('aria-pressed'), 'false');
  noErrors(page);
  await ctx.close();
});

test('zoom with reduced motion is instant; keyboard can zoom too', async () => {
  const { ctx, page } = await play({ width: 1024, height: 768, touch: false, reducedMotion: 'reduce' });
  await openPage(page);
  const vb0 = await viewBoxOf(page);
  await page.locator('#btn-zoom').focus();
  await page.keyboard.press('Enter');
  const vb1 = await viewBoxOf(page);
  assert.ok(Math.abs(vb1[2] - vb0[2] / 2) < 0.5, 'instantly zoomed');
  // mouse drag pans, mouse click colours
  const box = await page.locator('#page').boundingBox();
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 220, { steps: 6 });
  await page.mouse.up();
  const vb2 = await viewBoxOf(page);
  assert.ok(vb2[0] > vb1[0] && vb2[1] > vb1[1], `mouse drag pans ${vb1} -> ${vb2}`);
  assert.equal(await saved(page, PAGES[0].id), null);
  noErrors(page);
  await ctx.close();
});

test('pages without a Story Time story: no story button, no "watch my story" offer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // pretend only the first page has a story
  await ctx.route('**/story/js/stories.js', (route) => route.fulfill({
    contentType: 'text/javascript', body: `export const STORIES = [{ id: 'story-x', pageId: ${JSON.stringify(PAGES[0].id)} }];`,
  }));
  const page = await ctx.newPage();
  page._errors = [];
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  await page.goto(GAME);
  await page.waitForSelector('#app.is-ready');
  const other = PAGES[1] || PAGES[0];
  await openPage(page, PAGES[0].id);
  assert.ok(await page.locator('#btn-story').isVisible(), 'story button on a page with a story');
  await page.locator('#btn-gallery').click();
  if (other !== PAGES[0]) {
    await openPage(page, other.id);
    assert.ok(await page.locator('#btn-story').isHidden(), 'no story button without a story');
    const [a] = await tappableRegions(page, 1);
    await page.touchscreen.tap(a.x, a.y);
    await page.locator('#btn-done').click();
    await page.waitForSelector('#gallery:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(900);
    assert.ok(await page.locator('#btn-story-offer').isHidden(), 'no offer without a story');
  }
  noErrors(page);
  await ctx.close();
});
