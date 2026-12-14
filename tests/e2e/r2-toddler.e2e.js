// TEST-5, round 2: "Pulijala Games" played the way a 5-year-old plays it, on a tablet or a parent's phone.
// Covers the hub (splash + picker), the journey between screens, Dress-Up's new friends / bigger catalog /
// home button, and Color Me. Real touch (hasTouch + isMobile, CDP touch events with intermediate moves).
// The server serves the WHOLE public/ folder, so ../shared/ and the game links resolve like on GitHub Pages.
// Run: node --test --test-concurrency=1 tests/e2e/r2-toddler.e2e.js
// Screenshots go to /tmp/r2t5 (never the repo).
// Tests that expose a known bug are marked { todo: 'BUG: ...' } so the suite stays green.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { CATEGORIES, ITEMS } from '../../public/dress-up/js/catalog.js';
import { CHARACTERS } from '../../public/dress-up/js/characters.js';
import { PAGES } from '../../public/color-me/js/pages.js';
import {
  startServer, VIEWPORTS, touchContext, newPage, shot, center, tapEl, touch, touchDrag, pinch, longPress,
  viewState, hubReady, dressUpReady, colorMeReady, wornFlat, currentFriend, selectCategory,
  tapTargetProblems, forbidden,
} from './r2-toddler-helpers.js';

let server, browser;
const COUNT = {};
for (const it of ITEMS) COUNT[it.category] = (COUNT[it.category] || 0) + 1;
const ids = (cat) => ITEMS.filter((i) => i.category === cat).map((i) => i.id);

before(async () => {
  server = await startServer();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const noErrors = (page, label = '') => assert.deepEqual(page._errors, [], `${label} console/page errors, failed requests or 404s`);

/** Fresh touch context + page at `path` (relative to the site root). */
async function open(path = '', viewport = VIEWPORTS.phone, extra) {
  const ctx = await touchContext(browser, viewport, extra);
  const page = await newPage(ctx);
  await page.goto(server.url + path);
  return { ctx, page };
}

/** Rect overlap area of two DOMRect-like objects. */
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/* ================================================================== HUB */

test('hub: the splash shows the logo, then the two game bubbles appear on their own', async () => {
  const { ctx, page } = await open('', VIEWPORTS.ipad);
  try {
    await page.waitForSelector('.splash');
    await page.waitForTimeout(400);
    await shot(page, 'hub-splash-ipad');
    const splash = await page.evaluate(() => {
      const s = document.querySelector('.splash');
      return { mascot: !!s.querySelector('.splash-mascot svg'), word: s.textContent.replace(/\s+/g, '') };
    });
    assert.ok(splash.mascot, 'mascot drawn on the splash');
    assert.match(splash.word, /PulijalaGames/);
    const t0 = Date.now();
    await hubReady(page);
    assert.ok(Date.now() - t0 < 3500, 'splash is short (<= 2.5 s + margins)');
    const games = await page.$$eval('#picker .game', (bs) => bs.map((b) => b.dataset.game));
    assert.deepEqual(games, ['dress-up', 'color-me'], 'Dress-Up first, then Color Me');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('hub: a tap during the splash skips it right away (and that tap does not open a game)', async () => {
  const { ctx, page } = await open('', VIEWPORTS.phone);
  try {
    await page.waitForSelector('.splash');
    await page.waitForTimeout(200);
    const t0 = Date.now();
    await page.touchscreen.tap(195, 500); // right where the Dress-Up bubble will be
    await page.waitForSelector('#picker.go');
    await page.waitForFunction(() => !document.querySelector('.splash'), null, { timeout: 1500 });
    assert.ok(Date.now() - t0 < 1200, 'skipped quickly');
    await page.waitForTimeout(600);
    assert.equal(new URL(page.url()).pathname, '/', 'the skipping tap did not navigate');
    noErrors(page);
  } finally { await ctx.close(); }
});

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test(`hub [${name}]: two big bubbles, on screen, not overlapping, no scroll, no links, no inputs`, async () => {
    const { ctx, page } = await open('', vp);
    try {
      await hubReady(page);
      await shot(page, `hub-picker-${name}`);
      assert.deepEqual(await tapTargetProblems(page, '#picker .game'), []);
      const r = await page.$$eval('#picker .game .bubble', (bs) => bs.map((b) => b.getBoundingClientRect().toJSON()));
      assert.equal(r.length, 2);
      for (const b of r) assert.ok(b.width >= 120 && b.height >= 120, `bubble ${Math.round(b.width)}px is big for small fingers`);
      assert.equal(overlap(r[0], r[1]), 0, 'bubbles do not overlap');
      const logo = await page.$eval('#hub-logo', (e) => e.getBoundingClientRect().toJSON());
      assert.ok(logo.width > 100 && logo.top >= 0, 'logo visible');
      for (const b of r) assert.equal(overlap(logo, b), 0, 'logo does not cover a bubble');
      const v = await viewState(page);
      assert.ok(v.docW <= v.vw + 1 && v.docH <= v.vh + 1, `no scrolling page (${v.docW}x${v.docH})`);
      assert.deepEqual(await forbidden(page), { links: [], inputs: [] });
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

/* ================================================================== JOURNEY */

test('journey: hub -> Dress-Up -> house -> hub (no splash) -> Color Me -> house -> Dress-Up again, outfit kept', async () => {
  const { ctx, page } = await open('', VIEWPORTS.phone);
  try {
    await hubReady(page);
    await tapEl(page, page.locator('.game[data-game="dress-up"] .bubble'));
    await page.waitForURL(/\/dress-up\/$/);
    await dressUpReady(page);
    await tapEl(page, page.locator('#tray .item').first());
    const outfit = await wornFlat(page);
    assert.ok(outfit.dresses, 'wearing a dress');

    await tapEl(page, page.locator('#btn-home'));
    await page.waitForURL(server.url);
    const splashAgain = await page.evaluate(() => [document.documentElement.classList.contains('splash-on'), !!document.querySelector('.splash')]);
    assert.deepEqual(splashAgain, [false, false], 'no splash when coming back home');
    await page.waitForSelector('#picker.go');
    await page.waitForTimeout(500);

    await tapEl(page, page.locator('.game[data-game="color-me"] .bubble'));
    await page.waitForURL(/\/color-me\/$/);
    await colorMeReady(page);
    await tapEl(page, page.locator('#btn-home'));
    await page.waitForURL(server.url);
    await page.waitForSelector('#picker.go');
    await page.waitForTimeout(500);

    await tapEl(page, page.locator('.game[data-game="dress-up"] .bubble'));
    await page.waitForURL(/\/dress-up\/$/);
    await dressUpReady(page);
    assert.deepEqual(await wornFlat(page), outfit, 'outfit still on after visiting the other game');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('journey: every file the site asks for exists (no 404s) across hub, both games and their home trips', async () => {
  const { ctx, page } = await open('', VIEWPORTS.ipad);
  const bad = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  try {
    await hubReady(page);
    for (const g of ['dress-up', 'color-me']) {
      await tapEl(page, page.locator(`.game[data-game="${g}"] .bubble`));
      await page.waitForURL(new RegExp(`/${g}/$`));
      await (g === 'dress-up' ? dressUpReady(page) : colorMeReady(page));
      await page.waitForTimeout(400);
      await tapEl(page, page.locator('#btn-home'));
      await page.waitForURL(server.url);
      await page.waitForSelector('#picker.go');
      await page.waitForTimeout(500);
    }
    assert.deepEqual(bad, []);
    const shared = server.requests.filter((p) => p.startsWith('/shared/'));
    assert.ok(shared.includes('/shared/brand.css'), 'games use the shared brand.css');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('journey: double tap and mashing both bubbles: one trip, the game opens fully (no blank screen), no errors', async () => {
  const { ctx, page } = await open('', VIEWPORTS.phone);
  const navs = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs.push(new URL(f.url()).pathname); });
  try {
    await hubReady(page);
    const a = await center(page.locator('.game[data-game="dress-up"] .bubble'));
    const b = await center(page.locator('.game[data-game="color-me"] .bubble'));
    navs.length = 0;
    await page.touchscreen.tap(a.x, a.y);
    await page.touchscreen.tap(a.x, a.y).catch(() => {});
    for (let i = 0; i < 3; i++) {
      await page.touchscreen.tap(b.x, b.y).catch(() => {});
      await page.touchscreen.tap(a.x, a.y).catch(() => {});
    }
    await page.waitForURL(/\/dress-up\/$/);
    await dressUpReady(page);
    await page.waitForTimeout(800);
    assert.deepEqual(navs, ['/dress-up/'], 'exactly one navigation, to the first bubble tapped');
    const visible = await page.evaluate(() => {
      const d = document.querySelector('#doll').getBoundingClientRect();
      return d.width > 50 && d.height > 100 && getComputedStyle(document.querySelector('#app')).opacity !== '0';
    });
    assert.ok(visible, 'game is on screen, not blank');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('journey: browser back from a game shows working bubbles again', async () => {
  const { ctx, page } = await open('', VIEWPORTS.phone);
  try {
    await hubReady(page);
    await tapEl(page, page.locator('.game[data-game="color-me"] .bubble'));
    await page.waitForURL(/\/color-me\/$/);
    await colorMeReady(page);
    await page.goBack();
    await page.waitForSelector('#picker.go');
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => ({ splash: !!document.querySelector('.splash'), popping: document.querySelectorAll('.game.is-popping').length }));
    assert.deepEqual(st, { splash: false, popping: 0 });
    await tapEl(page, page.locator('.game[data-game="dress-up"] .bubble'));
    await page.waitForURL(/\/dress-up\/$/);
    await dressUpReady(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

/* ================================================================== DRESS-UP */

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test(`dress-up [${name}]: house, friends, kinds and tools are big (>= 64 px), on screen, not covered; no links/inputs`, async () => {
    const { ctx, page } = await open('dress-up/', vp);
    try {
      await dressUpReady(page);
      await page.waitForTimeout(500);
      await shot(page, `du-${name}`);
      assert.deepEqual(await tapTargetProblems(page, '#btn-home, #friends .friend-btn, #categories .cat-btn, .topbar .tool'), []);
      const n = await page.locator('#friends .friend-btn').count();
      assert.equal(n, CHARACTERS.length, 'one face per friend');
      const v = await viewState(page);
      assert.ok(v.docW <= v.vw + 1 && v.docH <= v.vh + 1, 'no page scroll');
      assert.deepEqual(await forbidden(page), { links: [], inputs: [] });
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

for (const vpName of ['phone', 'smallPhone', 'ipad', 'ipadLandscape']) {
  test(`dress-up [${vpName}]: a finger swipe reaches the LAST item of every kind; the last dress drags onto the doll`, async () => {
    const { ctx, page } = await open('dress-up/', VIEWPORTS[vpName]);
    try {
      await dressUpReady(page);
      for (const cat of CATEGORIES.map((c) => c.id)) {
        await selectCategory(page, cat);
        const items = page.locator('#tray .item');
        assert.equal(await items.count(), COUNT[cat], `${cat}: all ${COUNT[cat]} items in the tray`);
        const tb = await page.locator('#tray').boundingBox();
        const last = items.last();
        const horiz = await page.evaluate(() => { const t = document.querySelector('#tray'); return t.scrollWidth > t.clientWidth + 2; });
        let swipes = 0;
        for (; swipes < 14; swipes++) {
          const lb = await last.boundingBox();
          if (lb.x >= tb.x - 1 && lb.x + lb.width <= tb.x + tb.width + 1 && lb.y >= tb.y - 1 && lb.y + lb.height <= tb.y + tb.height + 1) break;
          if (horiz) await touchDrag(page, { x: tb.x + tb.width * 0.8, y: tb.y + tb.height / 2 }, { x: tb.x + tb.width * 0.15, y: tb.y + tb.height / 2 + 6 }, { steps: 10 });
          else await touchDrag(page, { x: tb.x + tb.width / 2, y: tb.y + tb.height * 0.85 }, { x: tb.x + tb.width / 2 + 6, y: tb.y + tb.height * 0.15 }, { steps: 10 });
          await page.waitForTimeout(450);
        }
        assert.ok(swipes < 14, `${cat}: last item reachable by swiping`);
        assert.ok(swipes <= 8, `${cat}: no more than 8 swipes for the last item (took ${swipes})`);
        assert.equal(await page.locator('.drag-ghost').count(), 0, `${cat}: swiping does not start a drag`);
        assert.equal(Object.keys(await wornFlat(page)).length, cat === 'dresses' ? 0 : 1, `${cat}: swiping put nothing on`);
        if (cat === 'dresses') {
          const from = await center(last);
          const db = await page.locator('#doll').boundingBox();
          await touchDrag(page, from, { x: db.x + db.width / 2, y: db.y + db.height * 0.5 }, { steps: 16 });
          await page.waitForTimeout(700);
          assert.equal((await wornFlat(page)).dresses, ids('dresses').at(-1), 'last dress is on the doll');
          await shot(page, `du-last-dress-${vpName}`);
        }
      }
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

test('dress-up: every friend wears every hat and every pair of sunglasses (screenshots); outfit stays on when swapping', async () => {
  const { ctx, page } = await open('dress-up/', VIEWPORTS.ipad, { reducedMotion: 'reduce' });
  try {
    await dressUpReady(page);
    const hats = ids('hats');
    const glasses = ids('glasses');
    for (let i = 0; i < Math.max(hats.length, glasses.length); i++) {
      const look = { hats: hats[i % hats.length], glasses: glasses[i % glasses.length] };
      for (const [cat, id] of Object.entries(look)) {
        await selectCategory(page, cat);
        const el = page.locator(`#tray .item[data-item-id="${id}"]`);
        await el.scrollIntoViewIfNeeded();
        if (!(await el.getAttribute('class')).includes('is-worn')) await tapEl(page, el);
      }
      for (const c of CHARACTERS) {
        await tapEl(page, page.locator(`.friend-btn[data-character="${c.id}"]`));
        await page.waitForTimeout(120);
        assert.equal(await currentFriend(page), c.id);
        assert.deepEqual(await wornFlat(page), look, `${c.id} still wears hat ${look.hats} + ${look.glasses}`);
        const geo = await page.evaluate(() => {
          const svg = document.querySelector('#doll');
          const inv = svg.getScreenCTM().inverse();
          const toDoll = (r) => {
            const a = new DOMPoint(r.left, r.top).matrixTransform(inv); const b = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
            return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
          };
          return {
            hat: toDoll(document.querySelector('.slot[data-slot="hats"]').getBoundingClientRect()),
            gl: toDoll(document.querySelector('.slot[data-slot="glasses"]').getBoundingClientRect()),
          };
        });
        // contract anchors: hats around the top of the head, glasses across the eyes (y ~95)
        assert.ok(geo.hat.y0 < 60 && geo.hat.y1 > 30 && geo.hat.y1 < 200, `${look.hats} sits on the head (${JSON.stringify(geo.hat)})`);
        assert.ok(geo.gl.y0 < 95 && geo.gl.y1 > 95 && geo.gl.x0 < 133 && geo.gl.x1 > 167, `${look.glasses} covers both eyes`);
        if (i % 3 === 0) {
          const d = await page.locator('#doll').boundingBox();
          await page.screenshot({ path: `/tmp/r2t5/head-${c.id}-${i}.png`, clip: { x: d.x + d.width * 0.2, y: d.y, width: d.width * 0.6, height: d.height * 0.3 } });
        }
      }
    }
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dress-up: mashing the friend faces 25 times ends on the last face tapped, nothing stuck, outfit kept', async () => {
  const { ctx, page } = await open('dress-up/', VIEWPORTS.phone);
  try {
    await dressUpReady(page);
    await tapEl(page, page.locator('#btn-surprise'));
    await page.waitForTimeout(900);
    const outfit = await wornFlat(page);
    const faces = await page.$$('.friend-btn');
    let lastId;
    for (let i = 0; i < 25; i++) {
      const f = faces[(i * 7) % faces.length];
      const b = await f.boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      lastId = await f.getAttribute('data-character');
      await page.waitForTimeout(i % 4 === 0 ? 0 : 40);
    }
    await page.waitForTimeout(1300);
    const st = await page.evaluate(() => ({
      app: document.querySelector('#app').dataset.character,
      pressed: [...document.querySelectorAll('.friend-btn[aria-pressed="true"]')].map((b) => b.dataset.character),
      label: document.querySelector('#doll').getAttribute('aria-label'),
      transform: getComputedStyle(document.querySelector('#doll')).transform,
      running: document.getAnimations().filter((a) => a.effect?.target?.id === 'doll').length,
      stored: localStorage.getItem('dressup.v1.character'),
    }));
    const name = CHARACTERS.find((c) => c.id === lastId).name;
    assert.deepEqual(st, { app: lastId, pressed: [lastId], label: name, transform: 'none', running: 0, stored: lastId });
    assert.deepEqual(await wornFlat(page), outfit, 'outfit unchanged');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dress-up: swapping friends in the middle of a drag: the dress still lands on the new friend, no ghost left', async () => {
  const { ctx, page } = await open('dress-up/', VIEWPORTS.ipad);
  try {
    await dressUpReady(page);
    const it = page.locator('#tray .item').nth(2);
    const id = await it.getAttribute('data-item-id');
    const from = await center(it);
    const db = await page.locator('#doll').boundingBox();
    const to = { x: db.x + db.width / 2, y: db.y + db.height * 0.5 };
    const at = (t) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1 });
    await touch(page, 'touchStart', [at(0)]);
    for (let i = 1; i <= 8; i++) { await touch(page, 'touchMove', [at(i / 16)]); await page.waitForTimeout(16); }
    assert.equal(await page.locator('.drag-ghost').count(), 1, 'dragging');
    // a second finger (or a sibling) taps another friend's face while the dress is in the air
    const other = CHARACTERS[1].id;
    await page.evaluate((c) => document.querySelector(`.friend-btn[data-character="${c}"]`).click(), other);
    for (let i = 9; i <= 16; i++) { await touch(page, 'touchMove', [at(i / 16)]); await page.waitForTimeout(16); }
    await touch(page, 'touchEnd', []);
    await page.waitForTimeout(1200);
    assert.equal(await currentFriend(page), other);
    assert.deepEqual(await wornFlat(page), { dresses: id });
    assert.equal(await page.locator('.drag-ghost').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('is-dragging')), false);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dress-up: looks saved with different friends come back with the right friend and outfit; reload keeps the friend', async () => {
  const { ctx, page } = await open('dress-up/', VIEWPORTS.phone);
  try {
    await dressUpReady(page);
    const saved = [];
    for (const c of CHARACTERS) {
      await tapEl(page, page.locator(`.friend-btn[data-character="${c.id}"]`));
      await page.waitForTimeout(1000);
      await tapEl(page, page.locator('#btn-surprise'));
      await page.waitForTimeout(900);
      await tapEl(page, page.locator('#btn-save'));
      await page.waitForTimeout(1900);
      saved.unshift({ friend: c.id, worn: await wornFlat(page) }); // newest first in the album
    }
    await tapEl(page, page.locator('#btn-reset'));
    await page.waitForTimeout(400);
    for (let i = saved.length - 1; i >= 0; i--) {
      await tapEl(page, page.locator('#btn-looks'));
      await page.waitForSelector('#looks-panel[open] .look-wear');
      await page.waitForTimeout(500);
      if (i === saved.length - 1) {
        await shot(page, 'du-album-phone');
        assert.equal(await page.locator('.look').count(), saved.length);
        assert.deepEqual(await tapTargetProblems(page, '.look-wear, .look-del, .looks-close'), []);
      }
      await tapEl(page, page.locator('.look-wear').nth(i));
      await page.waitForTimeout(1300);
      assert.equal(await currentFriend(page), saved[i].friend, `look ${i}: right friend`);
      assert.deepEqual(await wornFlat(page), saved[i].worn, `look ${i}: right outfit`);
    }
    const before = { friend: await currentFriend(page), worn: await wornFlat(page) };
    await page.reload();
    await dressUpReady(page);
    assert.deepEqual({ friend: await currentFriend(page), worn: await wornFlat(page) }, before, 'reload: same friend, same outfit');
    noErrors(page);
  } finally { await ctx.close(); }
});

for (const vpName of ['smallPhone', 'phone']) {
  test(`dress-up [${vpName}]: the friend's name tag does not hide her shoes`, {
    todo: 'BUG (major): on phones the name tag (.name-tag, @container (max-width: 440px) rule in dress-up/style.css: bottom of the stage) is drawn on top of the doll\'s feet; on 360x640 it covers the shoes completely, on 390x844 about half. A child puts shoes on and cannot see them.',
  }, async () => {
    const { ctx, page } = await open('dress-up/', VIEWPORTS[vpName]);
    try {
      await dressUpReady(page);
      await selectCategory(page, 'shoes');
      await tapEl(page, page.locator('#tray .item').nth(1));
      await page.waitForTimeout(700);
      await shot(page, `du-shoes-${vpName}`);
      const r = await page.evaluate(() => {
        const tag = document.querySelector('.name-tag');
        const shoes = document.querySelector('.slot[data-slot="shoes"]').getBoundingClientRect();
        const t = tag.getBoundingClientRect();
        return { area: shoes.width * shoes.height, over: Math.max(0, Math.min(t.right, shoes.right) - Math.max(t.left, shoes.left)) * Math.max(0, Math.min(t.bottom, shoes.bottom) - Math.max(t.top, shoes.top)), shown: getComputedStyle(tag).display !== 'none' };
      });
      assert.ok(!r.shown || r.over / r.area < 0.1, `name tag covers ${Math.round((100 * r.over) / r.area)}% of the shoes`);
    } finally { await ctx.close(); }
  });
}

/* ================================================================== COLOR ME */

/** Open Color Me at a page (by index) on a fresh context. */
async function colourPage(vp = VIEWPORTS.phone, index = 0, extra) {
  const { ctx, page } = await open('color-me/', vp, extra);
  await colorMeReady(page);
  await page.waitForTimeout(300);
  const card = page.locator('.page-card').nth(index);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await tapEl(page, card);
  await page.waitForSelector('#colour:not([hidden])');
  await page.waitForTimeout(600);
  return { ctx, page };
}

const fills = (page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll('#page .regions [data-region]')].map((e) => [e.dataset.region, e.getAttribute('fill')])));
/** Tap a crayon: scroll the palette so it is fully on screen first (like a child swiping to it). */
async function pickColour(page, locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  await page.waitForTimeout(150);
  await tapEl(page, locator);
}
/** A screen point that really hits region `id` (not covered by another region). */
const regionPoint = (page, id) => page.evaluate((rid) => {
  for (const el of document.querySelectorAll(`#page .regions [data-region="${CSS.escape(rid)}"]`)) {
    const b = el.getBoundingClientRect();
    for (const fy of [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.2, 0.9, 0.1]) {
      for (const fx of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const x = b.left + b.width * fx; const y = b.top + b.height * fy;
        if (document.elementFromPoint(x, y)?.closest('[data-region]') === el) return { x, y };
      }
    }
  }
  return null;
}, id);
/** Region ids, biggest first. */
const regionsBySize = (page) => page.evaluate(() => {
  const best = {};
  for (const e of document.querySelectorAll('#page .regions [data-region]')) {
    const r = e.getBoundingClientRect(); best[e.dataset.region] = Math.max(best[e.dataset.region] || 0, r.width * r.height);
  }
  return Object.entries(best).sort((a, b) => b[1] - a[1]).map(([k]) => k);
});
const changedCount = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]).length;

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test(`color-me [${name}]: gallery + colouring screen: big buttons on screen, ${PAGES.length} pages, no scroll, no links/inputs`, async () => {
    const { ctx, page } = await open('color-me/', vp);
    try {
      await colorMeReady(page);
      await page.waitForTimeout(1500);
      await shot(page, `cm-gallery-${name}`);
      assert.equal(await page.locator('.page-card').count(), PAGES.length);
      assert.deepEqual(await tapTargetProblems(page, '#btn-home, #btn-sound'), []);
      const cardMin = await page.$$eval('.page-card', (cs) => Math.min(...cs.map((c) => Math.min(c.offsetWidth, c.offsetHeight))));
      assert.ok(cardMin >= 100, `page cards are big (${cardMin}px)`);
      assert.deepEqual(await forbidden(page), { links: [], inputs: [] });
      await tapEl(page, page.locator('.page-card').first());
      await page.waitForSelector('#colour:not([hidden])');
      await page.waitForTimeout(700);
      await shot(page, `cm-page-${name}`);
      assert.deepEqual(await tapTargetProblems(page, '#colour .tool, #colour .home-btn'), []);
      const sw = await page.$$eval('.swatch', (s) => Math.min(...s.map((b) => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))));
      assert.ok(sw >= 63.5, `crayons are >= 64 px (${sw})`);
      const paper = await page.$eval('#page', (e) => e.getBoundingClientRect().toJSON());
      assert.ok(paper.width >= 280 && paper.top >= 0 && paper.bottom <= vp.height, 'picture is big and on screen');
      const v = await viewState(page);
      assert.ok(v.docW <= v.vw + 1 && v.docH <= v.vh + 1, 'no page scroll');
      assert.deepEqual(await forbidden(page), { links: [], inputs: [] });
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

test('color-me [phone]: a finger swipe on the gallery reaches the last picture, and on the palette the last crayon', async () => {
  const { ctx, page } = await open('color-me/', VIEWPORTS.phone);
  try {
    await colorMeReady(page);
    await page.waitForTimeout(800);
    const gs = await page.locator('#gallery-scroll').boundingBox();
    for (let i = 0; i < 8; i++) await touchDrag(page, { x: gs.x + gs.width / 2, y: gs.y + gs.height * 0.85 }, { x: gs.x + gs.width / 2 + 4, y: gs.y + gs.height * 0.15 }, { steps: 8 });
    await page.waitForTimeout(600);
    const last = page.locator('.page-card').last();
    const lb = await last.boundingBox();
    assert.ok(lb.y >= 0 && lb.y + lb.height <= VIEWPORTS.phone.height + 1, 'last picture on screen after swiping');
    assert.equal((await viewState(page)).sy, 0, 'the page itself did not scroll, only the gallery');
    await tapEl(page, last);
    await page.waitForSelector('#colour:not([hidden])');
    assert.equal(await page.$eval('#page', (e) => e.getAttribute('aria-label')), PAGES.at(-1).name);
    await page.waitForTimeout(500);
    const wb = await page.locator('.palette-wrap').boundingBox();
    for (let i = 0; i < 5; i++) {
      await touchDrag(page, { x: wb.x + wb.width * 0.85, y: wb.y + wb.height / 2 }, { x: wb.x + wb.width * 0.1, y: wb.y + wb.height / 2 + 5 }, { steps: 8 });
      await page.waitForTimeout(250);
    }
    const sw = page.locator('.swatch').last();
    const sb = await sw.boundingBox();
    assert.ok(sb.x >= 0 && sb.x + sb.width <= VIEWPORTS.phone.width + 1, 'last crayon on screen');
    await tapEl(page, sw);
    assert.equal(await sw.getAttribute('aria-pressed'), 'true');
    const before = await fills(page);
    const p = await page.$eval('#page', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.08, y: r.top + r.height * 0.08 }; });
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    assert.equal(changedCount(before, await fills(page)), 1, 'swiping did not paint; the tap did');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me [smallPhone]: every region of every page can be tapped (hit-test reaches it)', async () => {
  const { ctx, page } = await open('color-me/', VIEWPORTS.smallPhone);
  try {
    await colorMeReady(page);
    const unreachable = [];
    for (const p of PAGES) {
      await page.evaluate((id) => document.querySelector(`.page-card[data-page="${id}"]`).click(), p.id);
      await page.waitForTimeout(450);
      const r = await page.evaluate(() => {
        const out = [];
        const ids = [...new Set([...document.querySelectorAll('#page .regions [data-region]')].map((e) => e.dataset.region))];
        for (const id of ids) {
          let ok = false;
          for (const el of document.querySelectorAll(`#page .regions [data-region="${CSS.escape(id)}"]`)) {
            const b = el.getBoundingClientRect();
            for (let fy = 0.1; fy < 1 && !ok; fy += 0.1) for (let fx = 0.1; fx < 1 && !ok; fx += 0.1) {
              ok = document.elementFromPoint(b.left + b.width * fx, b.top + b.height * fy)?.closest('[data-region]')?.dataset.region === id;
            }
          }
          if (!ok) out.push(id);
        }
        return out;
      });
      for (const id of r) unreachable.push(`${p.id}#${id}`);
      await page.evaluate(() => document.querySelector('#btn-gallery').click());
      await page.waitForTimeout(150);
    }
    assert.deepEqual(unreachable, []);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me [smallPhone]: tiny details are at least 12 px across, so a small finger can hit them', {
  todo: 'BUG (minor): on a 360px phone some regions are only 10-11 px across (page-party-cake candle-1/2 10px; belts on best-friends/fairy/princess-cape 11px; puppy nose/tongue/bow-knot 11px; mannequin spools 11px; boutique bag-1-clasp 11px). There is no zoom, so a child mostly paints the neighbour. Make them chunkier in color-me/js/pages.js.',
}, async () => {
  const { ctx, page } = await open('color-me/', VIEWPORTS.smallPhone);
  try {
    await colorMeReady(page);
    const tiny = [];
    for (const p of PAGES) {
      await page.evaluate((id) => document.querySelector(`.page-card[data-page="${id}"]`).click(), p.id);
      await page.waitForTimeout(450);
      const r = await page.evaluate(() => {
        const best = {};
        for (const el of document.querySelectorAll('#page .regions [data-region]')) {
          const b = el.getBoundingClientRect();
          best[el.dataset.region] = Math.max(best[el.dataset.region] || 0, Math.min(b.width, b.height));
        }
        return Object.entries(best).filter(([, v]) => v < 12).map(([k, v]) => `${k}:${Math.round(v)}px`);
      });
      for (const t of r) tiny.push(`${p.id}#${t}`);
      await page.evaluate(() => document.querySelector('#btn-gallery').click());
      await page.waitForTimeout(150);
    }
    assert.deepEqual(tiny, []);
  } finally { await ctx.close(); }
});

test('color-me: sloppy fingers: taps on the black lines, between shapes and near the edges always fill something', async () => {
  const { ctx, page } = await colourPage(VIEWPORTS.phone, 2);
  try {
    // points right ON the outlines (lines are drawn on top; a tap there must still colour a region)
    const linePts = await page.evaluate(() => {
      const svg = document.querySelector('#page');
      const m = svg.getScreenCTM();
      const pts = [];
      const paths = [...document.querySelectorAll('#page .lines path, #page .lines circle, #page .lines ellipse, #page .lines line, #page .lines polyline, #page .lines polygon, #page .lines rect')];
      for (const el of paths) {
        if (typeof el.getTotalLength !== 'function') continue;
        const L = el.getTotalLength();
        if (!L) continue;
        const p = el.getPointAtLength(L * 0.37);
        const sp = new DOMPoint(p.x, p.y).matrixTransform(el.getScreenCTM());
        const r = svg.getBoundingClientRect();
        // outlines that run along the very edge of the picture are half outside it (see the "white frame" todo)
        if (sp.x > r.left + 3 && sp.x < r.right - 3 && sp.y > r.top + 3 && sp.y < r.bottom - 3) pts.push({ x: sp.x, y: sp.y });
        if (pts.length >= 24) break;
      }
      const vb = svg.viewBox.baseVal;
      const corner = (fx, fy) => ({ x: m.a * (vb.x + vb.width * fx) + m.e, y: m.d * (vb.y + vb.height * fy) + m.f });
      pts.push(corner(0.02, 0.5), corner(0.98, 0.5), corner(0.5, 0.02), corner(0.5, 0.98), corner(0.04, 0.04), corner(0.96, 0.96));
      return pts;
    });
    assert.ok(linePts.length >= 20);
    const nColors = await page.locator('.swatch:not(.swatch-white):not(.swatch-special)').count();
    const missed = [];
    for (const [i, p] of linePts.entries()) {
      const sw = page.locator('.swatch:not(.swatch-white):not(.swatch-special)').nth(i % nColors);
      await pickColour(page, sw);
      const want = await sw.getAttribute('data-fill');
      const hitRegion = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-region]')?.dataset.region || null, p);
      const before = await fills(page);
      const sel = await page.locator('.swatch[aria-pressed="true"]').getAttribute('data-fill');
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(80);
      const after = await fills(page);
      const ch = Object.keys(after).filter((k) => after[k] !== before[k]);
      // Chrome's touch adjustment may snap a tap on a line to the shape next to it: fine, as long as something got the colour
      const painted = ch.some((k) => after[k] === want) || (hitRegion && before[hitRegion] === want);
      if (!painted) missed.push(`${i}@${Math.round(p.x)},${Math.round(p.y)}:${hitRegion}=${after[hitRegion]} want ${want} sel ${sel} changed ${ch}`);
    }
    await page.waitForTimeout(600);
    await shot(page, 'cm-sloppy-phone');
    assert.deepEqual(missed, [], 'every tap landed on a region and painted it');
    assert.equal((await viewState(page)).scale, 1);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me: the white frame around the drawing (still on the paper) also paints, not a dead zone', {
  todo: 'BUG (polish): #paper has a ~8px white border around the drawing on phones (paper 346px vs drawing 330px on 390x844). It looks like part of the picture, but taps there do nothing. Let the bg region extend to the paper edge, or forward paper taps to the nearest region (color-me/js/app.js pointerdown handler / style.css .paper padding).',
}, async () => {
  const { ctx, page } = await colourPage(VIEWPORTS.phone, 0);
  try {
    const p = await page.evaluate(() => {
      const paper = document.querySelector('#paper').getBoundingClientRect();
      const svg = document.querySelector('#page').getBoundingClientRect();
      return { x: paper.left + (svg.left - paper.left) / 2 + 1, y: paper.top + paper.height / 2 };
    });
    const before = await fills(page);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(200);
    assert.equal(changedCount(before, await fills(page)), 1);
  } finally { await ctx.close(); }
});

test('color-me: every special fill paints (rainbow, glitter, stripes, dots, hearts, stars) and looks right', async () => {
  const { ctx, page } = await colourPage(VIEWPORTS.ipad, 1);
  try {
    const specials = await page.$$eval('.swatch-special', (s) => s.map((b) => b.dataset.fill));
    assert.ok(specials.length >= 4, 'at least rainbow, glitter, stripes, dots');
    const regs = await regionsBySize(page); // the biggest first, so the patterns are easy to see
    for (const [i, fill] of specials.entries()) {
      await pickColour(page, page.locator(`.swatch[data-fill="${fill}"]`));
      assert.equal(await page.locator(`.swatch[data-fill="${fill}"]`).getAttribute('aria-pressed'), 'true', `${fill} picked`);
      const id = regs[i + 1];
      const pt = await regionPoint(page, id);
      assert.ok(pt, `found a spot on ${id}`);
      await page.touchscreen.tap(pt.x, pt.y);
      await page.waitForTimeout(150);
      assert.equal((await fills(page))[id], fill, `${fill} on ${id}`);
      const ref = fill.match(/#([^)]+)/)[1];
      assert.ok(await page.evaluate((r) => !!document.getElementById(r), ref), `${ref} exists`);
    }
    await page.waitForTimeout(700);
    await shot(page, 'cm-specials-ipad');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me: undo many more times than there are fills, start over (two taps), magic wand, all done', async () => {
  const { ctx, page } = await colourPage(VIEWPORTS.phone, 4);
  try {
    const white = await fills(page);
    const box = await page.locator('#page').boundingBox();
    const regs = await regionsBySize(page);
    for (let i = 0; i < 12; i++) {
      await pickColour(page, page.locator('.swatch:not(.swatch-white)').nth(i % 10));
      const pt = await regionPoint(page, regs[i]);
      await page.touchscreen.tap(pt.x, pt.y);
      await page.waitForTimeout(60);
    }
    assert.equal(changedCount(white, await fills(page)), 12, 'painted 12 regions');
    for (let i = 0; i < 25; i++) { await tapEl(page, page.locator('#btn-undo')); await page.waitForTimeout(30); }
    await page.waitForTimeout(700);
    assert.equal(changedCount(white, await fills(page)), 0, 'undo all the way back to white');
    assert.ok(await page.$eval('#btn-undo', (b) => b.classList.contains('is-empty')), 'undo looks empty');

    // paint, then start over: one tap only arms it, the second clears
    await pickColour(page, page.locator('.swatch').nth(2));
    await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.05);
    await page.touchscreen.tap(box.x + box.width * 0.05, box.y + box.height * 0.5);
    await page.waitForTimeout(200);
    await tapEl(page, page.locator('#btn-clear'));
    await page.waitForTimeout(150);
    assert.ok(changedCount(white, await fills(page)) >= 1, 'one tap on start over does not wipe the picture');
    await tapEl(page, page.locator('#btn-clear'));
    await page.waitForTimeout(700);
    assert.equal(changedCount(white, await fills(page)), 0, 'second tap starts over');
    await tapEl(page, page.locator('#btn-undo'));
    await page.waitForTimeout(400);
    assert.ok(changedCount(white, await fills(page)) >= 1, 'start over can be undone');

    // magic wand colours the rest from the sample
    await tapEl(page, page.locator('#btn-magic'));
    await page.waitForFunction(() => !document.querySelector('#btn-magic').classList.contains('is-working'), null, { timeout: 8000 });
    await page.waitForTimeout(600);
    const magic = await fills(page);
    const whiteLeft = Object.values(magic).filter((v) => /^#fff(fff)?$/i.test(v || '#fff')).length;
    assert.ok(whiteLeft <= Object.keys(magic).length * 0.2, `magic coloured nearly everything (${whiteLeft} white left)`);
    await shot(page, 'cm-magic-phone');
    // tapping magic again: nothing breaks
    await tapEl(page, page.locator('#btn-magic'));
    await page.waitForTimeout(300);

    // all done: celebration, back to the gallery
    await tapEl(page, page.locator('#btn-done'));
    await page.waitForTimeout(300);
    await shot(page, 'cm-done-phone');
    await page.waitForSelector('#gallery:not([hidden])', { timeout: 4000 });
    await page.waitForTimeout(500);
    const card = page.locator('.page-card').nth(4);
    assert.ok(await card.evaluate((c) => c.classList.contains('has-progress')), 'card shows progress');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me: go home in the middle of colouring (even while the wand is working) and come back: it is remembered', async () => {
  const { ctx, page } = await open('', VIEWPORTS.ipad);
  try {
    await hubReady(page);
    await tapEl(page, page.locator('.game[data-game="color-me"] .bubble'));
    await page.waitForURL(/\/color-me\/$/);
    await colorMeReady(page);
    await page.waitForTimeout(400);
    await tapEl(page, page.locator('.page-card').nth(3));
    await page.waitForSelector('#colour:not([hidden])');
    await page.waitForTimeout(500);
    const box = await page.locator('#page').boundingBox();
    await pickColour(page, page.locator('.swatch[data-color="blue"]'));
    await page.touchscreen.tap(box.x + box.width * 0.06, box.y + box.height * 0.06);
    await page.waitForTimeout(300);
    await tapEl(page, page.locator('#btn-magic'));
    await page.waitForTimeout(400);
    const mid = await fills(page);
    await tapEl(page, page.locator('#btn-home'));
    await page.waitForURL(server.url);
    await page.waitForSelector('#picker.go');
    await page.waitForTimeout(500);
    await tapEl(page, page.locator('.game[data-game="color-me"] .bubble'));
    await page.waitForURL(/\/color-me\/$/);
    await colorMeReady(page);
    await page.waitForTimeout(400);
    const card = page.locator('.page-card').nth(3);
    assert.ok(await card.evaluate((c) => c.classList.contains('has-progress')), 'gallery card shows the colouring');
    await tapEl(page, card);
    await page.waitForSelector('#colour:not([hidden])');
    await page.waitForTimeout(300);
    const back = await fills(page);
    for (const [k, v] of Object.entries(mid)) if (v && !/^#fff(fff)?$/i.test(v)) assert.equal(back[k], v, `region ${k} remembered`);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('color-me: pinch, two fingers, long press and swipes on the picture: no zoom, no scroll, no menu, no selection', async () => {
  const { ctx, page } = await colourPage(VIEWPORTS.phone, 0);
  try {
    await page.evaluate(() => {
      window._menus = 0;
      document.addEventListener('contextmenu', (e) => { if (!e.defaultPrevented) window._menus++; }, { capture: false });
    });
    const b = await page.locator('#page').boundingBox();
    const cx = b.x + b.width / 2; const cy = b.y + b.height / 2;
    await pinch(page, cx, cy, 40, 240);
    await pinch(page, cx, cy, 240, 40);
    await longPress(page, cx, cy - 40, 1300);
    await touchDrag(page, { x: cx, y: b.y + b.height * 0.8 }, { x: cx, y: b.y + b.height * 0.1 }, { steps: 10 });
    await touchDrag(page, { x: b.x + 20, y: cy }, { x: b.x + b.width - 20, y: cy }, { steps: 10 });
    // also on the tool bar and the gallery-back button
    const tb = await page.locator('.bar-act').boundingBox();
    await touchDrag(page, { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 }, { x: tb.x + tb.width / 2, y: tb.y - 200 }, { steps: 8 });
    await page.waitForTimeout(300);
    const v = await viewState(page);
    assert.deepEqual({ scale: v.scale, sx: v.sx, sy: v.sy }, { scale: 1, sx: 0, sy: 0 });
    assert.equal(await page.evaluate(() => window._menus), 0, 'no long-press menu');
    assert.equal(await page.evaluate(() => String(getSelection())), '', 'no text selected');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dress-up and hub: pinch and long press do not zoom, scroll or open menus (a long hold on a bubble just opens the game)', async () => {
  for (const path of ['dress-up/', '']) {
    const { ctx, page } = await open(path, VIEWPORTS.phone);
    const label = path || 'hub';
    try {
      if (path) await dressUpReady(page); else await hubReady(page);
      await page.evaluate(() => { window._menus = 0; document.addEventListener('contextmenu', (e) => { if (!e.defaultPrevented) window._menus++; }); });
      const target = path ? '#doll' : '.game[data-game="dress-up"] .bubble';
      const c = await center(page.locator(target));
      await pinch(page, c.x, c.y, 40, 220);
      await page.waitForTimeout(300);
      const v = await viewState(page);
      assert.deepEqual({ scale: v.scale, sx: v.sx, sy: v.sy }, { scale: 1, sx: 0, sy: 0 }, `${label}: no zoom/scroll after a pinch`);
      assert.equal(new URL(page.url()).pathname, '/' + path, `${label}: a pinch is not a tap`);
      await longPress(page, c.x, c.y, 1300);
      await page.waitForTimeout(400);
      if (path) {
        assert.equal(await page.evaluate(() => window._menus), 0, `${label}: no menu`);
        assert.equal(await page.evaluate(() => String(getSelection())), '', `${label}: no selection`);
        assert.equal((await viewState(page)).scale, 1);
      } else {
        // a 5-year-old's "slow tap": opening the game is the friendly answer
        await page.waitForURL(/\/dress-up\/$/);
        await dressUpReady(page);
      }
      noErrors(page, label);
    } finally { await ctx.close(); }
  }
});

/* ================================================================== EVERYWHERE */

test('reduced motion: the whole journey still works (splash short, games open, tap paints, friend swaps)', async () => {
  const { ctx, page } = await open('', VIEWPORTS.ipadLandscape, { reducedMotion: 'reduce' });
  try {
    const t0 = Date.now();
    await hubReady(page);
    assert.ok(Date.now() - t0 < 3000);
    await tapEl(page, page.locator('.game[data-game="dress-up"] .bubble'));
    await page.waitForURL(/\/dress-up\/$/);
    await dressUpReady(page);
    await tapEl(page, page.locator(`.friend-btn[data-character="${CHARACTERS.at(-1).id}"]`));
    await page.waitForTimeout(100);
    assert.equal(await currentFriend(page), CHARACTERS.at(-1).id, 'friend swaps at once');
    await tapEl(page, page.locator('#tray .item').first());
    assert.ok((await wornFlat(page)).dresses);
    await tapEl(page, page.locator('#btn-home'));
    await page.waitForURL(server.url);
    await page.waitForSelector('#picker.go');
    await page.waitForTimeout(300);
    await tapEl(page, page.locator('.game[data-game="color-me"] .bubble'));
    await page.waitForURL(/\/color-me\/$/);
    await colorMeReady(page);
    await tapEl(page, page.locator('.page-card').first());
    await page.waitForSelector('#colour:not([hidden])');
    const box = await page.locator('#page').boundingBox();
    const before = await fills(page);
    await page.touchscreen.tap(box.x + box.width * 0.06, box.y + box.height * 0.5);
    assert.equal(changedCount(before, await fills(page)), 1);
    await tapEl(page, page.locator('#btn-magic'));
    await page.waitForTimeout(400);
    assert.ok(changedCount(before, await fills(page)) > 5, 'magic is instant');
    await shot(page, 'cm-reduced-ipadLandscape');
    noErrors(page);
  } finally { await ctx.close(); }
});
