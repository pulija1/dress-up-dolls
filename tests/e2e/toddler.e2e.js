// TEST-5: the dress-up game played the way a 5-year-old plays it, on a tablet or a parent's phone.
// Real touch (hasTouch + isMobile, CDP touch events with intermediate moves), several viewports.
// Run: node --test --test-concurrency=1 "tests/e2e/*.e2e.js"
// Screenshots go to /tmp/test5 (never the repo).
// Tests that expose a known bug are marked { todo: 'BUG: ...' } so the suite stays green.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { CATEGORIES, ITEMS } from '../../public/js/catalog.js';
import {
  startServer, VIEWPORTS, touchContext, openGame, wornFlat, worn, center, tapEl, tap, touch,
  touchDrag, noGhosts, selectCategory, dollBox, dollPoint, shot,
} from './toddler-helpers.js';

let server, browser;
const COUNT = {};
for (const it of ITEMS) COUNT[it.category] = (COUNT[it.category] || 0) + 1;
const ids = (cat) => ITEMS.filter((i) => i.category === cat).map((i) => i.id);

before(async () => {
  await mkdir('/tmp/test5', { recursive: true });
  server = await startServer();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** Open the game in a fresh touch context; returns { ctx, page }. */
async function play(viewport = VIEWPORTS.ipadMiniPortrait, extra) {
  const ctx = await touchContext(browser, viewport, extra);
  const page = await openGame(ctx, server.url);
  return { ctx, page };
}

/** The game must always be in a sane state: one item per slot, tray badges match the doll, no ghosts. */
async function assertSane(page, label = '') {
  const w = await worn(page);
  for (const [cat, list] of Object.entries(w)) assert.equal(list.length, 1, `${label} slot ${cat} has ${list.length} items`);
  const s = await page.evaluate(() => ({
    trayWorn: [...document.querySelectorAll('#tray .item.is-worn')].map((e) => e.dataset.itemId),
    trayCat: document.querySelector('#tray .item')?.dataset.category,
    hidden: [...document.querySelectorAll('#doll .worn-item')].filter((g) => getComputedStyle(g).opacity === '0' || g.classList.contains('is-drag-source')).map((g) => g.dataset.itemId),
    dragging: document.documentElement.classList.contains('is-dragging'),
    dropActive: document.querySelector('#stage').classList.contains('drop-target-active'),
  }));
  const expected = w[s.trayCat] ? [w[s.trayCat][0]] : [];
  assert.deepEqual(s.trayWorn, expected, `${label} tray star badges match the doll`);
  assert.equal(await noGhosts(page), 0, `${label} no drag ghosts left on screen`);
  assert.deepEqual(s.hidden, [], `${label} no invisible (stuck) items on the doll`);
  assert.equal(s.dragging, false, `${label} html.is-dragging cleared`);
  assert.equal(s.dropActive, false, `${label} #stage.drop-target-active cleared`);
}

const noErrors = (page, label = '') => assert.deepEqual(page._errors, [], `${label} console/page errors`);

/** A point on a worn item that is really drawn there (hit-tests to the item), in doll units. */
async function wornItemPoint(page, category, candidates) {
  for (const [x, y] of candidates) {
    const p = await dollPoint(page, x, y);
    const hit = await page.evaluate(([px, py, cat]) => {
      const el = document.elementFromPoint(px, py);
      return el?.closest('.worn-item')?.closest('.slot')?.dataset.slot === cat;
    }, [p.x, p.y, category]);
    if (hit) return p;
  }
  throw new Error(`no visible point on worn ${category}`);
}
const DRESS_PTS = [[150, 400], [150, 360], [140, 330], [160, 300], [150, 240]];
const HAT_PTS = [[150, 30], [150, 40], [150, 20], [130, 35], [170, 35], [150, 50]];

/* ------------------------------------------------------------------ looks and sizes */

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test(`[${name}] every button and card is a big picture (>= 64 px), on screen, no text to read`, async () => {
    const { ctx, page } = await play(vp);
    try {
      await page.waitForTimeout(700); // entrance animations
      await shot(page, `boot-${name}`);
      const r = await page.evaluate(() => {
        const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
        const box = (el) => { const b = el.getBoundingClientRect(); return { id: el.id || el.dataset.itemId || el.dataset.category || el.className, inTray: !!el.closest('#tray'), w: b.width, h: b.height, l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const buttons = [...document.querySelectorAll('button')].filter(vis).map(box);
        // visible words a child would have to read (the title is decoration; ignore visually hidden text)
        const words = [];
        const walker = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const n = walker.currentNode; const t = n.textContent.trim();
          if (!t) continue;
          const el = n.parentElement; const b = el.getBoundingClientRect();
          if (b.width > 2 && b.height > 2 && !el.closest('.title')) words.push(t);
        }
        const tray = document.querySelector('#tray').getBoundingClientRect();
        return { buttons, words, iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, tray: box(document.querySelector('#tray')) };
      });
      const small = r.buttons.filter((b) => b.w < 63.5 || b.h < 63.5);
      assert.deepEqual(small, [], 'buttons smaller than 64 px');
      assert.deepEqual(r.words, [], 'visible text a child would need to read');
      assert.ok(r.sw <= r.iw && r.sh <= r.ih, `page does not overflow (${r.sw}x${r.sh} in ${r.iw}x${r.ih})`);
      // every non-tray button fully on screen (tray cards may scroll)
      const off = r.buttons.filter((b) => !b.inTray
        && (b.l < -1 || b.t < -1 || b.r > r.iw + 1 || b.b > r.ih + 1));
      assert.deepEqual(off, [], 'controls cut off the screen');
      // tools + categories exist
      for (const id of ['btn-surprise', 'btn-reset', 'btn-save', 'btn-looks', 'btn-sound']) assert.ok(r.buttons.some((b) => b.id === id), id);
      // doll is big enough to dress: at least 30% of the screen height
      const d = await dollBox(page);
      assert.ok(d.height >= r.ih * 0.3, `doll height ${d.height} vs screen ${r.ih}`);
      // the first tray card is fully visible (a child can see something to tap right away)
      const first = await page.locator('#tray .item').first().boundingBox();
      assert.ok(first.x >= 0 && first.y >= 0 && first.x + first.width <= r.iw && first.y + first.height <= r.ih, 'first card visible');
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

test('nothing scary: no links out, no text inputs, no error words, no blank screen', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    const r = await page.evaluate(() => ({
      links: [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => !h.startsWith(location.origin)),
      anyLinks: document.querySelectorAll('a[href]').length,
      inputs: document.querySelectorAll('input, textarea, select, [contenteditable=""], [contenteditable="true"]').length,
      forms: document.querySelectorAll('form, iframe').length,
      text: document.body.innerText,
      dollKids: document.querySelector('#doll-body').children.length,
    }));
    assert.deepEqual(r.links, [], 'no links to other sites');
    assert.equal(r.anyLinks, 0, 'no links at all');
    assert.equal(r.inputs, 0, 'no text inputs');
    assert.equal(r.forms, 0, 'no forms or iframes');
    assert.doesNotMatch(r.text, /error|undefined|NaN|null|failed|exception/i, 'no scary words');
    assert.ok(r.dollKids > 0, 'the doll is drawn');
    // screen is not blank: the doll area has many colours
    const png = await page.locator('#stage').screenshot();
    assert.ok(png.length > 20000, 'stage screenshot has content');
    noErrors(page);
  } finally { await ctx.close(); }
});

/* ------------------------------------------------------------------ categories */

test('category buttons: each one shows ONLY its own things, with the right count', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniLandscape);
  try {
    // dresses first by default
    assert.equal(await page.locator('#tray .item').count(), COUNT.dresses);
    for (const c of [...CATEGORIES].reverse().concat(CATEGORIES)) {
      await selectCategory(page, c.id);
      const r = await page.evaluate(() => ({
        cats: [...new Set([...document.querySelectorAll('#tray .item')].map((e) => e.dataset.category))],
        ids: [...document.querySelectorAll('#tray .item')].map((e) => e.dataset.itemId),
        pressed: [...document.querySelectorAll('.cat-btn[aria-pressed="true"]')].map((b) => b.dataset.category),
      }));
      assert.deepEqual(r.cats, [c.id], `only ${c.id}`);
      assert.deepEqual(r.ids, ids(c.id), `${c.id} items in catalog order`);
      assert.equal(r.ids.length, COUNT[c.id]);
      assert.deepEqual(r.pressed, [c.id], 'exactly one category lit');
    }
    // mash the category bar
    for (let i = 0; i < 30; i++) await tapEl(page, page.locator('.cat-btn').nth(i % CATEGORIES.length));
    await page.waitForTimeout(400);
    const last = CATEGORIES[29 % CATEGORIES.length].id;
    assert.equal(await page.locator(`#tray .item[data-category="${last}"]`).count(), COUNT[last]);
    assert.equal(await page.locator(`#tray .item:not([data-category="${last}"])`).count(), 0);
    noErrors(page);
  } finally { await ctx.close(); }
});

/* ------------------------------------------------------------------ taps */

test('tap a dress: wears it; tap another: replaces; tap again: off; tap the doll: off', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    const [d1, d2] = ids('dresses');
    await tapEl(page, page.locator(`#tray .item[data-item-id="${d1}"]`));
    assert.deepEqual(await wornFlat(page), { dresses: d1 });
    await tapEl(page, page.locator(`#tray .item[data-item-id="${d2}"]`));
    assert.deepEqual(await wornFlat(page), { dresses: d2 });
    await page.waitForTimeout(700);
    await shot(page, 'tap-dress2');
    await tapEl(page, page.locator(`#tray .item[data-item-id="${d2}"]`));
    assert.deepEqual(await wornFlat(page), {});
    // on again, then tap the dress on the doll
    await tapEl(page, page.locator(`#tray .item[data-item-id="${d1}"]`));
    await page.waitForTimeout(700);
    const p = await wornItemPoint(page, 'dresses', DRESS_PTS);
    await tap(page, p.x, p.y);
    await page.waitForTimeout(100);
    assert.deepEqual(await wornFlat(page), {});
    await assertSane(page);
    // a hat: tap on it on the doll takes ONLY the hat off
    await tapEl(page, page.locator(`#tray .item[data-item-id="${d1}"]`));
    await selectCategory(page, 'hats');
    await tapEl(page, page.locator('#tray .item').first());
    await page.waitForTimeout(700);
    const h = await wornItemPoint(page, 'hats', HAT_PTS);
    await tap(page, h.x, h.y);
    await page.waitForTimeout(100);
    assert.deepEqual(await wornFlat(page), { dresses: d1 });
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('tapping the bare doll (face, arms, empty space) does nothing and breaks nothing', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    for (const [x, y] of [[150, 92], [150, 300], [90, 330], [20, 20], [280, 580], [150, 570]]) {
      const p = await dollPoint(page, x, y);
      await tap(page, p.x, p.y);
    }
    await page.waitForTimeout(300);
    assert.deepEqual(await wornFlat(page), {});
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('double and triple taps on the same card end up in a sane, predictable state', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    const card = page.locator('#tray .item').nth(2);
    const c = await center(card);
    const id = ids('dresses')[2];
    // double tap (fast): on then off
    await tap(page, c.x, c.y); await tap(page, c.x, c.y);
    await page.waitForTimeout(150);
    assert.deepEqual(await wornFlat(page), {}, 'double tap = on, off');
    // triple tap: on
    await tap(page, c.x, c.y); await tap(page, c.x, c.y); await tap(page, c.x, c.y);
    await page.waitForTimeout(150);
    assert.deepEqual(await wornFlat(page), { dresses: id }, 'triple tap = on');
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('mashing: 120 random taps on cards, categories and the doll leave a sane state', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 120; i++) {
      const r = rnd();
      if (r < 0.5) {
        const cards = page.locator('#tray .item');
        const n = Math.min(await cards.count(), 3); // the ones a child can see on a phone
        await tapEl(page, cards.nth(Math.floor(rnd() * n)));
      } else if (r < 0.7) {
        await tapEl(page, page.locator('.cat-btn').nth(Math.floor(rnd() * CATEGORIES.length)));
      } else {
        const p = await dollPoint(page, 60 + rnd() * 180, 20 + rnd() * 560);
        await tap(page, p.x, p.y);
      }
    }
    await page.waitForTimeout(900);
    await assertSane(page, 'after mashing');
    await shot(page, 'after-mashing');
    noErrors(page);
  } finally { await ctx.close(); }
});

/* ------------------------------------------------------------------ touch drags */

async function dragCardTo(page, cardLocator, to, opts) {
  const c = await center(cardLocator);
  await touchDrag(page, c, to, opts);
}

for (const vpName of ['ipadMiniPortrait', 'phone', 'ipadLandscape']) {
  test(`[${vpName}] touch-drag a dress from the tray onto the doll: worn, ghost gone`, async () => {
    const { ctx, page } = await play(VIEWPORTS[vpName]);
    try {
      const events = [];
      await page.exposeFunction('__ev', (e) => events.push(e));
      await page.evaluate(() => ['dressup:pick', 'dressup:drop'].forEach((t) => document.addEventListener(t, (e) => window.__ev({ t, ...e.detail }))));
      const target = await dollPoint(page, 150, 320);
      const id = ids('dresses')[1];
      const card = page.locator(`#tray .item[data-item-id="${id}"]`);
      const c = await center(card);
      // drag halfway and look at the ghost under the finger
      await touch(page, 'touchStart', [{ x: c.x, y: c.y, id: 1 }]);
      for (let i = 1; i <= 8; i++) {
        await touch(page, 'touchMove', [{ x: c.x + (target.x - c.x) * i / 16, y: c.y + (target.y - c.y) * i / 16, id: 1 }]);
        await page.waitForTimeout(20);
      }
      assert.equal(await page.locator('.drag-ghost').count(), 1, 'a ghost follows the finger');
      await shot(page, `drag-mid-${vpName}`);
      for (let i = 9; i <= 16; i++) {
        await touch(page, 'touchMove', [{ x: c.x + (target.x - c.x) * i / 16, y: c.y + (target.y - c.y) * i / 16, id: 1 }]);
        await page.waitForTimeout(20);
      }
      assert.equal(await page.evaluate(() => document.querySelector('#stage').classList.contains('drop-target-active')), true, 'doll lights up');
      await touch(page, 'touchEnd', []);
      assert.deepEqual(await wornFlat(page), { dresses: id });
      await page.waitForTimeout(800);
      await assertSane(page);
      assert.ok(events.some((e) => e.t === 'dressup:pick' && e.itemId === id));
      assert.ok(events.some((e) => e.t === 'dressup:drop' && e.itemId === id && e.onDoll === true));
      const scroll = await page.evaluate(() => [scrollX, scrollY, visualViewport.scale]);
      assert.deepEqual(scroll, [0, 0, 1], 'page did not scroll or zoom');
      noErrors(page);
    } finally { await ctx.close(); }
  });
}

test('sloppy aim: dropping a little beside the doll still dresses her', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniLandscape);
  try {
    const d = await dollBox(page);
    const hatIds = ids('hats');
    await selectCategory(page, 'hats');
    // a hat dropped next to the doll's head, past the right edge of her drawing area (5% outside)
    await dragCardTo(page, page.locator('#tray .item').nth(0), { x: d.left + d.width * 1.05, y: d.top + d.height * 0.1 });
    assert.deepEqual(await wornFlat(page), { hats: hatIds[0] }, 'right of the doll');
    // a hat dropped well below where hats go, on her tummy: still worn (any part of the doll counts)
    await dragCardTo(page, page.locator('#tray .item').nth(1), await dollPoint(page, 150, 300));
    assert.deepEqual(await wornFlat(page), { hats: hatIds[1] }, 'on the tummy');
    // shoes dropped just under her feet, below the podium line
    await selectCategory(page, 'shoes');
    await dragCardTo(page, page.locator('#tray .item').nth(0), { x: d.left + d.width / 2, y: d.top + d.height * 1.03 });
    assert.equal((await wornFlat(page)).shoes, ids('shoes')[0], 'just below the feet');
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dropping far away (back on the tray, on the buttons, at the edge) wears nothing and leaves no ghost', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniLandscape);
  try {
    const card = page.locator('#tray .item').nth(0);
    const c = await center(card);
    const cat = await center(page.locator('.cat-btn').nth(3));
    const tools = await center(page.locator('#btn-reset'));
    for (const to of [{ x: c.x + 130, y: c.y + 260 }, cat, tools, { x: 1020, y: 765 }]) {
      await touchDrag(page, c, to);
      assert.deepEqual(await wornFlat(page), {}, `dropped at ${JSON.stringify(to)}`);
    }
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dragging a worn hat off the doll (down to the tray) takes it off', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    await selectCategory(page, 'hats');
    await tapEl(page, page.locator('#tray .item').first());
    await page.waitForTimeout(700);
    const h = await wornItemPoint(page, 'hats', HAT_PTS);
    const tray = await center(page.locator('#tray'));
    const out = [];
    await page.exposeFunction('__out', (e) => out.push(e));
    await page.evaluate(() => document.addEventListener('dressup:dragout', (e) => window.__out(e.detail)));
    await touchDrag(page, h, tray, { steps: 18 });
    assert.deepEqual(await wornFlat(page), {});
    assert.deepEqual(out, [{ category: 'hats' }]);
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('dragging a worn dress a little and dropping it back on the doll keeps it on', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    await tapEl(page, page.locator('#tray .item').first());
    await page.waitForTimeout(700);
    const p = await wornItemPoint(page, 'dresses', DRESS_PTS);
    await touchDrag(page, p, { x: p.x + 40, y: p.y - 30 });
    assert.deepEqual(await wornFlat(page), { dresses: ids('dresses')[0] });
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('phone: flinging a worn hat to the side of the screen takes it off', { todo: 'BUG (UX): on a phone the doll hit area (viewBox + 15%) is wider than the space right of the category column, so dragging a hat sideways off the screen edge never counts as "off"; only dragging down to the tray or onto the buttons works' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await selectCategory(page, 'hats');
    await tapEl(page, page.locator('#tray .item').first());
    await page.waitForTimeout(700);
    const h = await wornItemPoint(page, 'hats', HAT_PTS);
    await touchDrag(page, h, { x: 386, y: h.y + 40 }, { steps: 16 });
    await page.waitForTimeout(600);
    assert.deepEqual(await wornFlat(page), {}, 'hat dragged to the right edge should come off');
  } finally { await ctx.close(); }
});

test('swiping the tray sideways on a phone scrolls it so the other dresses can be reached', { todo: 'BUG: drag.js preventWhileActive() calls preventDefault on every touchmove once a finger is down on a card (g is set on pointerdown, before any drag), so the tray (touch-action: pan-x / pan-y) can never be scrolled by a finger: on a phone only 3 of 14 dresses are reachable' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    const c = await center(page.locator('#tray .item').nth(1));
    await touchDrag(page, c, { x: c.x - 220, y: c.y }, { steps: 20, stepMs: 20 });
    await page.waitForTimeout(600);
    const left = await page.evaluate(() => document.querySelector('#tray').scrollLeft);
    assert.ok(left > 60, `tray scrollLeft ${left}`);
    assert.deepEqual(await wornFlat(page), {}, 'a swipe is not a tap');
  } finally { await ctx.close(); }
});

test('swiping the tray up on an iPad held sideways scrolls to the last row', { todo: 'BUG: same drag.js touchmove preventDefault; on iPad mini landscape the last row of dresses is cut off and cannot be scrolled into view with a finger' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniLandscape);
  try {
    const c = await center(page.locator('#tray .item').nth(4));
    await touchDrag(page, c, { x: c.x, y: c.y - 250 }, { steps: 20, stepMs: 20 });
    await page.waitForTimeout(600);
    const top = await page.evaluate(() => document.querySelector('#tray').scrollTop);
    assert.ok(top > 20, `tray scrollTop ${top}`);
  } finally { await ctx.close(); }
});

/* ------------------------------------------------------------------ fingers everywhere */

test('two fingers drag two cards at once: at most one is worn, nothing gets stuck', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    const a = await center(page.locator('#tray .item').nth(0));
    const b = await center(page.locator('#tray .item').nth(1));
    const t = await dollPoint(page, 150, 330);
    await touch(page, 'touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await touch(page, 'touchStart', [{ x: a.x, y: a.y, id: 1 }, { x: b.x, y: b.y, id: 2 }]);
    for (let i = 1; i <= 12; i++) {
      const k = i / 12;
      await touch(page, 'touchMove', [
        { x: a.x + (t.x - a.x) * k, y: a.y + (t.y - a.y) * k, id: 1 },
        { x: b.x + (t.x + 30 - b.x) * k, y: b.y + (t.y - b.y) * k, id: 2 },
      ]);
      await page.waitForTimeout(16);
    }
    await touch(page, 'touchMove', [{ x: t.x + 30, y: t.y, id: 2 }]); // finger 1 lifts first
    await touch(page, 'touchEnd', []);
    await page.waitForTimeout(800);
    const w = await wornFlat(page);
    assert.ok(Object.keys(w).length <= 1, JSON.stringify(w));
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('a palm on the screen (5 touches at once) and lifting it breaks nothing', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    await tapEl(page, page.locator('#tray .item').first());
    await page.waitForTimeout(600);
    const pts = [[120, 200], [150, 300], [180, 360], [100, 420], [200, 520]];
    const screen = [];
    for (const [x, y] of pts) screen.push(await dollPoint(page, x, y));
    const card = await center(page.locator('#tray .item').nth(3));
    screen.push(card);
    const fingers = screen.map((p, i) => ({ ...p, id: i + 1 }));
    await touch(page, 'touchStart', fingers);
    for (let k = 1; k <= 6; k++) {
      await touch(page, 'touchMove', fingers.map((f) => ({ ...f, x: f.x + k * 6, y: f.y + k * 9 })));
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(300);
    await touch(page, 'touchEnd', []);
    await page.waitForTimeout(900);
    await assertSane(page, 'after palm');
    const scroll = await page.evaluate(() => [scrollX, scrollY, visualViewport.scale]);
    assert.deepEqual(scroll, [0, 0, 1]);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('pinching the doll does not zoom the page; swiping on the doll does not scroll it', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    const c = await dollPoint(page, 150, 300);
    await touch(page, 'touchStart', [{ x: c.x - 20, y: c.y, id: 1 }, { x: c.x + 20, y: c.y, id: 2 }]);
    for (let k = 1; k <= 10; k++) {
      await touch(page, 'touchMove', [{ x: c.x - 20 - k * 10, y: c.y - k * 10, id: 1 }, { x: c.x + 20 + k * 10, y: c.y + k * 10, id: 2 }]);
      await page.waitForTimeout(16);
    }
    await touch(page, 'touchEnd', []);
    await touchDrag(page, { x: c.x, y: c.y + 100 }, { x: c.x, y: c.y - 250 });
    await touchDrag(page, { x: c.x, y: c.y - 200 }, { x: c.x, y: c.y + 250 });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => [scrollX, scrollY, visualViewport.scale, visualViewport.offsetTop, document.scrollingElement.scrollTop]);
    assert.deepEqual(r, [0, 0, 1, 0, 0]);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('long press on a card and on the doll: no menu, no text selection, no stuck ghost', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    await page.evaluate(() => { window.__menus = 0; window.__menusPrevented = 0; document.addEventListener('contextmenu', (e) => { window.__menus++; setTimeout(() => { if (e.defaultPrevented) window.__menusPrevented++; }); }, true); });
    const card = await center(page.locator('#tray .item').nth(0));
    await touch(page, 'touchStart', [{ x: card.x, y: card.y, id: 1 }]);
    await page.waitForTimeout(1300);
    await touch(page, 'touchEnd', []);
    const d = await dollPoint(page, 150, 120);
    await touch(page, 'touchStart', [{ x: d.x, y: d.y, id: 1 }]);
    await page.waitForTimeout(1300);
    await touch(page, 'touchEnd', []);
    // a synthetic contextmenu (what a long-press fires on Android) must be prevented everywhere
    const prevented = await page.evaluate(() => ['#tray .item', '#doll', '.cat-btn', '#btn-save', 'body'].map((s) => {
      const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      document.querySelector(s).dispatchEvent(ev);
      return ev.defaultPrevented;
    }));
    assert.deepEqual(prevented, [true, true, true, true, true], 'context menu prevented');
    const sel = await page.evaluate(() => [String(getSelection()), getComputedStyle(document.body).userSelect, getComputedStyle(document.body).webkitTouchCallout]);
    assert.equal(sel[0], '', 'no selected text');
    assert.equal(sel[1], 'none');
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('a slow tap (finger held ~1.5 s, no movement) on a card still puts it on', { todo: 'BUG (UX): drag.js TAP_MAX_MS = 1000 drops any press held longer than 1 s; 5-year-olds often press-and-hold, nothing happens and there is no feedback' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    const card = await center(page.locator('#tray .item').nth(0));
    await touch(page, 'touchStart', [{ x: card.x, y: card.y, id: 1 }]);
    await page.waitForTimeout(1500);
    await touch(page, 'touchEnd', []);
    await page.waitForTimeout(200);
    assert.deepEqual(await wornFlat(page), { dresses: ids('dresses')[0] });
  } finally { await ctx.close(); }
});

/* ------------------------------------------------------------------ action buttons */

test('surprise button 20 times: always a dress, one thing per slot, no errors', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadLandscape);
  try {
    const seen = new Set();
    for (let i = 0; i < 20; i++) {
      await tapEl(page, page.locator('#btn-surprise'));
      const w = await wornFlat(page);
      assert.ok(typeof w.dresses === 'string', `surprise #${i + 1} has a dress: ${JSON.stringify(w)}`);
      for (const [cat, id] of Object.entries(w)) assert.equal(typeof id, 'string', `${cat} single`);
      seen.add(JSON.stringify(w));
      if (i === 4) { await page.waitForTimeout(900); await shot(page, 'surprise-5'); }
    }
    assert.ok(seen.size >= 15, `surprise gives different outfits (${seen.size}/20)`);
    await page.waitForTimeout(900);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('reset takes everything off (and is harmless when already bare)', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await tapEl(page, page.locator('#btn-reset'));
    assert.deepEqual(await wornFlat(page), {});
    await tapEl(page, page.locator('#btn-surprise'));
    assert.ok(Object.keys(await wornFlat(page)).length >= 1);
    await tapEl(page, page.locator('#btn-reset'));
    assert.deepEqual(await wornFlat(page), {});
    await page.waitForTimeout(700);
    await assertSane(page);
    assert.equal(await page.locator('.cat-btn.has-worn').count(), 0, 'no category dots left');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('save a look, open the looks, tap it to wear it, delete it, close with X and by tapping outside', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await tapEl(page, page.locator('#btn-surprise'));
    const look = await wornFlat(page);
    await tapEl(page, page.locator('#btn-save'));
    await page.waitForTimeout(300);
    await shot(page, 'save-photo-flying');
    await page.waitForTimeout(1800);
    assert.equal(await page.locator('.saved-photo').count(), 0, 'photo animation cleaned up');
    await tapEl(page, page.locator('#btn-reset'));
    // open looks
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), true);
    assert.equal(await page.locator('#looks-grid .look').count(), 1);
    await shot(page, 'looks-open');
    // big enough for small fingers?
    const close = await page.locator('.looks-close').boundingBox();
    assert.ok(close.width >= 63.5 && close.height >= 63.5, `close X is ${close.width}x${close.height}`);
    const wearBtn = await page.locator('.look-wear').first().boundingBox();
    assert.ok(wearBtn.width >= 64 && wearBtn.height >= 64);
    // tap the look: doll wears it and the panel closes
    await tapEl(page, page.locator('.look-wear').first());
    await page.waitForTimeout(300);
    assert.deepEqual(await wornFlat(page), look);
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), false, 'panel closes after picking a look');
    // close with X
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(300);
    await tapEl(page, page.locator('.looks-close'));
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), false, 'X closes');
    // close by tapping outside (backdrop)
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(400);
    const pb = await page.locator('#looks-panel').boundingBox();
    const vp = page.viewportSize();
    const outside = [{ x: 6, y: 6 }, { x: vp.width - 6, y: vp.height - 6 }, { x: vp.width / 2, y: vp.height - 4 }]
      .find((p) => p.x < pb.x || p.x > pb.x + pb.width || p.y < pb.y || p.y > pb.y + pb.height);
    assert.ok(outside, `there is somewhere outside the panel to tap (panel ${JSON.stringify(pb)})`);
    await tap(page, outside.x, outside.y);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), false, 'tap outside closes');
    // delete
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(400);
    await tapEl(page, page.locator('.look-del').first());
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#looks-grid .look').count(), 0, 'deleted');
    assert.equal(await page.locator('#looks-grid .looks-empty').count(), 1, 'friendly empty picture');
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), true, 'still open after delete');
    await tapEl(page, page.locator('.looks-close'));
    await page.waitForTimeout(200);
    // the doll still wears what it had (deleting a look does not undress her)
    assert.deepEqual(await wornFlat(page), look);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('the delete X on a saved look is at least 64 px for small fingers', { todo: 'BUG (polish): .look-del is 64px but styled transform: scale(.82), so it renders ~52 px (below the 64 px toddler rule); it also deletes with a single tap, no undo' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await tapEl(page, page.locator('#tray .item').first());
    await tapEl(page, page.locator('#btn-save'));
    await page.waitForTimeout(1900);
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(500);
    const b = await page.locator('.look-del').first().boundingBox();
    assert.ok(b.width >= 63.5 && b.height >= 63.5, `look-del is ${b.width}x${b.height}`);
  } finally { await ctx.close(); }
});

test('saving a bare doll does not pretend to save (no photo, no tada, when nothing is kept)', { todo: 'BUG (minor): main.js #btn-save handler ignores storage.saveLook() returning null for an empty outfit (and for a duplicate of the newest look): it still plays tada and flies a photo into the looks button, but the looks panel then shows nothing new' }, async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await tapEl(page, page.locator('#btn-save'));
    await page.waitForTimeout(200);
    const photo = await page.locator('.saved-photo').count();
    await page.waitForTimeout(1800);
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(400);
    const looks = await page.locator('#looks-grid .look').count();
    assert.equal(photo > 0, looks > 0, `photo shown: ${photo > 0}, look saved: ${looks > 0}`);
  } finally { await ctx.close(); }
});

test('looks panel with 8 saved looks fits on a phone and can be closed (no getting stuck)', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    for (let i = 0; i < 10; i++) {
      await tapEl(page, page.locator('#btn-surprise'));
      await tapEl(page, page.locator('#btn-save'));
    }
    await page.waitForTimeout(2000);
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForTimeout(800);
    assert.equal(await page.locator('#looks-grid .look').count(), 8, 'max 8 looks');
    await shot(page, 'looks-8-phone');
    const close = await page.locator('.looks-close').boundingBox();
    const vp = page.viewportSize();
    assert.ok(close.y >= 0 && close.y + close.height <= vp.height && close.x >= 0 && close.x + close.width <= vp.width, 'X is on screen');
    // tapping where the X is really hits the X (nothing covers it)
    const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.looks-close'), [close.x + close.width / 2, close.y + close.height / 2]);
    assert.ok(hit, 'X is not covered');
    await tapEl(page, page.locator('.looks-close'));
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.querySelector('#looks-panel').open), false);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('mute button toggles and is remembered after reload', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    const btn = page.locator('#btn-sound');
    assert.equal(await btn.getAttribute('aria-pressed'), 'false');
    await tapEl(page, btn);
    assert.equal(await btn.getAttribute('aria-pressed'), 'true');
    await shot(page, 'muted');
    await page.reload();
    await page.waitForSelector('#app.is-ready');
    assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true', 'still muted after reload');
    await tapEl(page, page.locator('#btn-sound'));
    assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'false');
    // mashing mute is harmless
    for (let i = 0; i < 9; i++) await tapEl(page, page.locator('#btn-sound'));
    assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('reload: the outfit is remembered', async () => {
  const { ctx, page } = await play(VIEWPORTS.phone);
  try {
    await tapEl(page, page.locator('#btn-surprise'));
    await selectCategory(page, 'hats');
    await tapEl(page, page.locator('#tray .item').nth(2));
    const before = await wornFlat(page);
    await page.reload();
    await page.waitForSelector('#app.is-ready');
    await page.waitForSelector('#doll .worn-item');
    assert.deepEqual(await wornFlat(page), before);
    // tray badges after reload match
    await selectCategory(page, 'hats');
    assert.equal(await page.locator('#tray .item.is-worn').getAttribute('data-item-id'), before.hats);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('everything on at once lines up on the doll (anchors per contract)', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    for (const c of CATEGORIES) {
      await selectCategory(page, c.id);
      await tapEl(page, page.locator('#tray .item').first());
    }
    await page.waitForTimeout(1200);
    await shot(page, 'full-outfit');
    // bounding boxes in doll units (getBBox) sit where the contract says
    const bb = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#doll .worn-item')].map((g) => {
      const b = g.getBBox(); return [g.closest('.slot').dataset.slot, { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }];
    })));
    const near = (v, t, tol, what) => assert.ok(Math.abs(v - t) <= tol, `${what}: ${v.toFixed(1)} vs ${t}`);
    near(bb.hats.cx, 150, 20, 'hat centred');
    assert.ok(bb.hats.y < 60 && bb.hats.y + bb.hats.h < 110, 'hat on top of the head');
    near(bb.glasses.cx, 150, 8, 'glasses centred');
    near(bb.glasses.cy, 95, 14, 'glasses on the eyes');
    near(bb.necklaces.cx, 150, 10, 'necklace centred');
    assert.ok(bb.necklaces.y > 140 && bb.necklaces.y < 175, 'necklace hangs from the neck');
    assert.ok(bb.shoes.y >= 520 && bb.shoes.y + bb.shoes.h <= 600, 'shoes on the feet');
    assert.ok(bb.bags.x > 160, 'bag on the right hand');
    assert.ok(bb.dresses.y > 150 && bb.dresses.y < 200, 'dress starts at the shoulders');
    noErrors(page);
  } finally { await ctx.close(); }
});

test('reduced motion: tap, drag and surprise still work with no ghost left behind', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait, { reducedMotion: 'reduce' });
  try {
    await tapEl(page, page.locator('#tray .item').nth(0));
    await dragCardTo(page, page.locator('#tray .item').nth(1), await dollPoint(page, 150, 300));
    assert.deepEqual(await wornFlat(page), { dresses: ids('dresses')[1] });
    await tapEl(page, page.locator('#btn-surprise'));
    await tapEl(page, page.locator('#btn-save'));
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('.saved-photo').count(), 0);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});

test('rotating the tablet mid-game keeps the outfit and a usable layout', async () => {
  const { ctx, page } = await play(VIEWPORTS.ipadMiniPortrait);
  try {
    await tapEl(page, page.locator('#btn-surprise'));
    const w = await wornFlat(page);
    await page.setViewportSize(VIEWPORTS.ipadMiniLandscape);
    await page.waitForTimeout(500);
    assert.deepEqual(await wornFlat(page), w);
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    assert.deepEqual(r, [1024, 768]);
    // still draggable after rotation
    await selectCategory(page, 'bags');
    await dragCardTo(page, page.locator('#tray .item').nth(0), await dollPoint(page, 150, 300));
    assert.equal((await wornFlat(page)).bags, ids('bags')[0]);
    await page.waitForTimeout(800);
    await assertSane(page);
    noErrors(page);
  } finally { await ctx.close(); }
});
