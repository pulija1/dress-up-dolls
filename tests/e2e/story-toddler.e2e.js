// TEST-5 (a 5-year-old at bedtime, on a tablet or a parent's phone): browser tests for Story Time (public/story).
// node:test + Playwright, touch contexts at 390x844, 844x390, 768x1024 and 1180x820.
// Starts its own static server for the whole public/ folder. Screenshots go to /tmp/story-t5 (not the repo).
// Real bugs keep their test with { todo: 'BUG: ...' } so the suite stays green; the lead fixes them.
// Run: node --test --test-concurrency=1 tests/e2e/story-toddler.e2e.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { STORIES } from '../../public/story/js/stories.js';
import {
  startServer, touchContext, newPage, seedStorage, shot, tapEl, center, touch, pinch, twoFingerDrag, longPress, touchDrag,
  viewState, waitStory, boxes, overlaps, filmStats, VIEWPORTS,
} from './story-toddler-helpers.js';

const SIZES = Object.entries(VIEWPORTS); // phone, phoneLandscape, ipad, ipadLandscape
const MAYA = {
  'dressup.v1.character': 'maya',
  'dressup.v1.current': JSON.stringify({ dresses: 'dress-sea-princess', hats: 'hat-ice-crown', shoes: 'shoes-pink-heels' }),
};
const QUIET = { 'dressup.v1.muted': '1', 'story.v1.readAloud': '0' };
const MY_CASTLE = { wall: '#ff5fa2', 'roof-l': '#ffd93b', 'roof-r': '#3a8dff', 'roof-m': '#9a4fe0', hill: '#8fdc5a', 'tower-m': 'url(#cm-rainbow)' };

let server, browser;
before(async () => {
  server = await startServer();
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const noErrors = (page, label) => assert.deepEqual(page._errors, [], `${label}: console/page errors or 404s`);

/** A touch context at `vp` with localStorage seeded, on the story shelf (or `hash`). */
async function openStoryPage(vp = 'ipadLandscape', { storage = {}, hash = '', extra = {} } = {}) {
  const ctx = await touchContext(browser, VIEWPORTS[vp], extra);
  await seedStorage(ctx, { ...QUIET, ...MAYA, ...storage });
  const page = await newPage(ctx);
  await page.goto(server.url + 'story/' + hash);
  await page.waitForFunction(() => window.__story && typeof window.__story.state === 'function');
  return { ctx, page };
}
const state = (page) => page.evaluate(() => window.__story.state());

/** Seeks to `frac` of beat `i` of the current story. */
function seekBeat(page, i, frac = 0.6) {
  return page.evaluate(([i, frac]) => {
    const s = window.__story;
    s.seek(0);
    for (let n = 0; n < 30; n++) {
      const b = s.currentBeat();
      if (b.index === i) { s.seek(b.start + b.secs * frac); return s.currentBeat(); }
      s.seek(b.start + b.secs + 0.01);
    }
    return null;
  }, [i, frac]);
}

/** Counts film pixels matching a colour test (fn source as string) inside a box given as film fractions. */
function countPixels(page, test, box = [0, 0, 1, 1]) {
  return page.evaluate(([src, box]) => {
    const f = new Function('r', 'g', 'b', 'return ' + src);
    const film = document.getElementById('story-canvas');
    const c = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(film, 0, 0, 480, 270);
    const x0 = Math.round(box[0] * c.width), y0 = Math.round(box[1] * c.height);
    const w = Math.round(box[2] * c.width), h = Math.round(box[3] * c.height);
    const d = g.getImageData(x0, y0, w, h).data;
    const step = 1;
    let n = 0, all = 0;
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4; all++;
      if (f(d[i], d[i + 1], d[i + 2])) n++;
    }
    return n / all;
  }, [test, box]);
}
const PINK = 'r > 100 && r - g > 50 && b - g > 15 && b < r';          // the child's pink wall (#ff5fa2), tinted by the night
const TEAL = 'g > 120 && b > 110 && r < 120 && g - r > 50';        // the sea-princess gown

/** A point inside the visible part of an element (so a real tap hits exactly that element). */
async function hitPoint(page, selector) {
  const p = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    for (let gy = 0.5; gy < 1; gy += 0.07) for (const yy of [gy, 1 - gy]) for (let gx = 0.5; gx < 1; gx += 0.07) for (const xx of [gx, 1 - gx]) {
      const x = r.left + r.width * xx, y = r.top + r.height * yy;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      if (document.elementFromPoint(x, y) === el) return { x, y };
    }
    return null;
  }, selector);
  if (!p) throw new Error('no tappable point for ' + selector);
  return p;
}

/* ================================================================== */
/* 1. Finding the stories                                               */
/* ================================================================== */

test('hub bubble 3 opens Story Time; "story" without a slash redirects; the shelf is picture-only', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.phone);
  await seedStorage(ctx, { ...QUIET });
  const page = await newPage(ctx);
  await page.goto(server.url);
  await page.waitForTimeout(400);
  await page.touchscreen.tap(195, 420);          // a tap skips the splash
  await page.waitForTimeout(700);
  const bubble = page.locator('.game[data-game="story"]');
  assert.equal(await bubble.count(), 1, 'third bubble exists');
  const b = await bubble.boundingBox();
  assert.ok(b.width >= 64 && b.height >= 64, 'big bubble');
  await tapEl(page, bubble);
  await page.waitForURL(/\/story\/$/, { timeout: 5000 });
  await page.waitForFunction(() => window.__story);
  assert.equal(await page.locator('.story-card').count(), 15, '15 stories on the shelf');
  assert.equal(await page.locator('a[href]').count(), 0, 'no links');
  assert.equal(await page.locator('input, textarea, select, [contenteditable="true"]').count(), 0, 'no text inputs');
  await shot(page, 'hub-to-shelf-phone');
  const html = await (await fetch(server.url + 'story/')).text();
  assert.ok(!/<a\s[^>]*href/i.test(html), 'no <a href> in story/index.html');
  const r = await fetch(server.url + 'story', { redirect: 'manual' });
  assert.equal(r.status, 301, 'folder URL without slash redirects');
  await page.goto(server.url + 'story');
  await page.waitForFunction(() => window.__story);
  assert.match(page.url(), /\/story\/$/);
  noErrors(page, 'hub -> story');
  await ctx.close();
});

/* ================================================================== */
/* 2. The whole journey, like a child                                   */
/* ================================================================== */

test('journey: Dress-Up (Maya, dress, hat, shoes) -> home -> Color Me ice castle (bright colours + rainbow) -> "watch my story" -> HER doll in HER colours', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.ipadLandscape);
  await seedStorage(ctx, { ...QUIET });
  const page = await newPage(ctx);
  await page.goto(server.url);
  await page.waitForTimeout(400);
  await page.touchscreen.tap(590, 700);
  await page.waitForTimeout(700);

  // Dress-Up: pick Maya, a dress, a hat, shoes
  await tapEl(page, page.locator('.game[data-game="dress-up"]'));
  await page.waitForURL(/dress-up\/$/);
  await tapEl(page, page.locator('.friend-btn[data-character="maya"]'));
  for (const [cat, id] of [['dresses', 'dress-sea-princess'], ['hats', 'hat-ice-crown'], ['shoes', 'shoes-pink-heels']]) {
    await tapEl(page, page.locator(`.cat-btn[data-category="${cat}"]`));
    await page.waitForTimeout(250);
    const item = page.locator(`#tray .item[data-item-id="${id}"]`);
    await item.scrollIntoViewIfNeeded();
    await tapEl(page, item);
    await page.waitForTimeout(350);
  }
  const outfit = JSON.parse(await page.evaluate(() => localStorage.getItem('dressup.v1.current')));
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.character')), 'maya');
  assert.deepEqual(outfit, { dresses: 'dress-sea-princess', hats: 'hat-ice-crown', shoes: 'shoes-pink-heels' }, 'dress, hat and shoes on');
  await shot(page, 'journey-1-dressed');

  // home -> Color Me -> ice castle
  await tapEl(page, page.locator('#btn-home'));
  await page.waitForURL(server.url);
  await page.waitForTimeout(500);
  await tapEl(page, page.locator('.game[data-game="color-me"]'));
  await page.waitForURL(/color-me\/$/);
  await tapEl(page, page.locator('.page-card[data-page="page-ice-castle"]'));
  await page.waitForTimeout(700);
  for (const [colour, region] of [['pink', 'wall'], ['yellow', 'roof-l'], ['blue', 'roof-r'], ['purple', 'roof-m'], ['lime', 'hill'], ['rainbow', 'tower-m']]) {
    const sw = page.locator(`.swatch[data-color="${colour}"]`);
    await sw.scrollIntoViewIfNeeded();
    await tapEl(page, sw);
    const p = await hitPoint(page, `#page [data-region="${region}"]`);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(400);
  const fills = JSON.parse(await page.evaluate(() => localStorage.getItem('colorme.v1.page-ice-castle')));
  assert.equal(fills.wall, '#ff5fa2');
  assert.equal(fills['tower-m'], 'url(#cm-rainbow)', 'a special fill too');
  await shot(page, 'journey-2-coloured');

  // "watch my story"
  const storyBtn = page.locator('#btn-story');
  const sb = await storyBtn.boundingBox();
  assert.ok(sb.width >= 64 && sb.height >= 64, '#btn-story is big');
  await tapEl(page, storyBtn);
  await page.waitForURL(/story\/#play=story-ice-castle/);
  await waitStory(page, 'story-ice-castle');
  // arriving from Color Me the story waits behind a big glowing play button
  await page.locator('#big-play').waitFor({ state: 'visible' });
  await shot(page, 'journey-3-story-waiting');
  await tapEl(page, page.locator('#big-play'));
  await page.waitForFunction(() => window.__story.state().playing);
  const st = await state(page);
  assert.equal(st.friend, 'Maya', 'HER friend');
  assert.ok(st.hasDoll && st.hasPicture);
  // her pink castle in the film
  await page.evaluate(() => window.__story.seek(3));
  assert.ok(await countPixels(page, PINK) > 0.03, 'the pink wall she coloured is in the film');
  // her sea-princess gown on the doll (left side, after walking in)
  await page.evaluate(() => window.__story.seek(16));
  await page.locator('#story-canvas').screenshot({ path: '/tmp/story-t5/journey-4-film.png' });
  console.log('  teal', await countPixels(page, TEAL, [0, 0.3, 0.35, 0.7]));
  assert.ok(await countPixels(page, TEAL, [0, 0.3, 0.35, 0.7]) > 0.02, 'Maya wears the gown she was dressed in');
  await shot(page, 'journey-4-her-doll-her-colours');
  // the shelf thumbnail shows her colours too
  await tapEl(page, page.locator('#btn-back'));
  const thumbFill = await page.locator('.story-card[data-story="story-ice-castle"] [data-region="wall"]').getAttribute('fill');
  assert.equal(thumbFill, '#ff5fa2');
  noErrors(page, 'journey');
  await ctx.close();
});

test('Color Me "all done" offers the story; the offer opens HER story', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.phone);
  await seedStorage(ctx, { ...QUIET, ...MAYA, 'colorme.v1.page-ice-castle': JSON.stringify(MY_CASTLE) });
  const page = await newPage(ctx);
  await page.goto(server.url + 'color-me/');
  await tapEl(page, page.locator('.page-card[data-page="page-ice-castle"]'));
  await page.waitForTimeout(600);
  await tapEl(page, page.locator('#btn-done'));
  const offer = page.locator('#btn-story-offer');
  await offer.waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForTimeout(1500);   // let it pop in
  const ob = await offer.boundingBox();
  console.log('  offer box', JSON.stringify(ob));
  assert.ok(ob.width >= 64 && ob.height >= 64, 'offer button is big');
  await shot(page, 'offer-phone');
  await tapEl(page, offer);
  await page.waitForURL(/story\/#play=story-ice-castle/);
  await waitStory(page, 'story-ice-castle');
  await page.locator('#big-play').waitFor({ state: 'visible' });
  noErrors(page, 'offer');
  await ctx.close();
});

/* ================================================================== */
/* 3. Framing: every beat of every story                                */
/* ================================================================== */

/** Region bounding boxes in page units, from the shelf thumbnails (transforms included). */
async function regionBoxes(page) {
  return page.evaluate(() => {
    const out = {};
    for (const card of document.querySelectorAll('.story-card')) {
      const o = out[card.dataset.story] = {};
      const svg = card.querySelector('svg');
      const inv = svg.getScreenCTM().inverse();
      for (const el of card.querySelectorAll('[data-region]')) {
        const b = el.getBBox();
        const m = inv.multiply(el.getScreenCTM());
        const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
          .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        o[el.dataset.region] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      }
    }
    return out;
  });
}

// Same maths as player.js: 960x540 film, 660 page units tall at zoom 1, doll 66% of the film tall at x 15% / 50% / 85%.
const LW = 960, LH = 540, AT_X = { left: 0.15, center: 0.5, right: 0.85 };
function project(cam) {
  const k = LH * cam.zoom / 660;
  return (x, y) => [LW / 2 + (x - cam.x) * k, LH / 2 + (y - cam.y) * k];
}
const inFrame = ([x0, y0], [x1, y1]) => Math.max(0, Math.min(LW, x1) - Math.max(0, x0)) * Math.max(0, Math.min(LH, y1) - Math.max(0, y0));
function dollBox(at, cam) {
  const k = LH * cam.zoom / 660;
  const H = LH * 0.66 * (1 + (cam.zoom - 1) * 0.07);
  const x = AT_X[at] * LW - (cam.x - 300) * k * 0.05;
  return { x0: x - H * 0.17, x1: x + H * 0.17, y0: LH * 0.975 - H * 538 / 600, y1: LH };
}

let BOXES = null;
async function getBoxes() {
  if (BOXES) return BOXES;
  const { ctx, page } = await openStoryPage('ipadLandscape');
  BOXES = await regionBoxes(page);
  await ctx.close();
  return BOXES;
}

test('framing: the moving subject of every beat is in the picture, the picture fills the film, never mostly empty', async () => {
  const bb = await getBoxes();
  const problems = [];
  for (const s of STORIES) {
    s.beats.forEach((b, i) => {
      const P = project(b.camera);
      const pic = inFrame(P(0, 0), P(600, 600));
      if (pic / (LW * LH) < 0.4) problems.push(`${s.id} beat ${i}: picture covers only ${Math.round(pic / (LW * LH) * 100)}% of the film`);
      const regs = (b.actors || []).flatMap((a) => a.regions).filter((r) => bb[s.id][r]);
      if (!regs.length) return;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of regs) { const q = bb[s.id][r]; x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0] + q[2]); y1 = Math.max(y1, q[1] + q[3]); }
      const a = P(x0, y0), z = P(x1, y1);
      const vis = inFrame(a, z) / ((z[0] - a[0]) * (z[1] - a[1]));
      if (vis < 0.85) problems.push(`${s.id} beat ${i}: moving parts (${regs.join(',')}) only ${Math.round(vis * 100)}% in frame`);
    });
  }
  assert.deepEqual(problems, []);
});

// Regions the doll stands in front of (>= 60% hidden) while they are in frame. Measured on the beat's camera target.
function dollHides(bb) {
  const out = [];
  for (const s of STORIES) {
    let doll = null;
    s.beats.forEach((b, i) => {
      if (b.doll) doll = b.doll;
      if (!doll || doll.at === 'hidden' || doll.move === 'walk-out') return;
      const P = project(b.camera);
      const d = dollBox(doll.at, b.camera);
      const hidden = [];
      for (const [r, q] of Object.entries(bb[s.id])) {
        if (q[2] * q[3] > 600 * 600 * 0.12) continue;          // backgrounds, sea, sky...
        const a = P(q[0], q[1]), z = P(q[0] + q[2], q[1] + q[3]);
        const area = (z[0] - a[0]) * (z[1] - a[1]);
        const vis = inFrame(a, z);
        if (vis < area * 0.5 || area < 400) continue;
        const ov = Math.max(0, Math.min(z[0], d.x1) - Math.max(a[0], d.x0)) * Math.max(0, Math.min(z[1], d.y1) - Math.max(a[1], d.y0));
        if (ov > vis * 0.6) hidden.push(r);
      }
      if (hidden.length) out.push({ story: s.id, beat: i, at: doll.at, hidden, text: b.text });
    });
  }
  return out;
}

test('framing: the doll never stands in front of a main character of the picture', { todo: 'BUG: in story-best-friends beat 5 (and 6) Maya stands right in front of the blonde best friend (her arm, pigtail and leg are hidden); the camera x/zoom pushes the picture under the doll at "left". Fix in stories.js (camera) or player.js drawDoll (keep the doll clear of the picture, e.g. shift the camera away from the doll side when zoom > 1.3)' }, async () => {
  const bb = await getBoxes();
  const bad = dollHides(bb).filter((h) => h.story === 'story-best-friends' && h.hidden.some((r) => /^a-(arm|leg|tail|sleeve)/.test(r)));
  assert.deepEqual(bad, []);
});

test('framing: the doll does not hide things the words talk about', { todo: 'BUG: the doll stands in front of picture parts in 19 beats (e.g. boutique beat 5 hides the pink bag while the words talk about the bags; party-cake beat 3 hides the cupcake cherry and the pink balloon; crown-jewels beat 2 hides the ring; mannequin beat 5 hides the spool and thread; unicorn beat 5 hides a flower). Cause: zoomed cameras (1.4-2) in stories.js put picture content under the doll at x 15% / 85%; player.js has no rule to keep the doll clear' }, async () => {
  const bb = await getBoxes();
  const list = dollHides(bb);
  for (const h of list) console.log(`  doll(${h.at}) hides ${h.story} beat ${h.beat}: ${h.hidden.join(' ')}`);
  assert.deepEqual(list.map((h) => `${h.story}#${h.beat}`), []);
});

test('framing: screenshots of every beat of 5 stories at phone landscape and iPad (look at /tmp/story-t5/beat-*.png)', async () => {
  for (const vp of ['phoneLandscape', 'ipad']) {
    const { ctx, page } = await openStoryPage(vp, { storage: { 'colorme.v1.page-ice-castle': JSON.stringify(MY_CASTLE) } });
    await page.addStyleTag({ content: '#big-play { display: none !important; }' });
    for (const id of ['story-ice-castle', 'story-best-friends', 'story-party-cake', 'story-boutique', 'story-mermaid']) {
      await page.evaluate((id) => { location.hash = 'play=' + id; }, id);
      await waitStory(page, id);
      const n = (await state(page)).beatCount;
      for (let i = 0; i < n; i++) {
        const b = await seekBeat(page, i, 0.6);
        assert.equal(b.index, i);
        const st = await filmStats(page);
        assert.ok(st.distinct > 40, `${id} beat ${i}: the film has a picture (distinct colours ${st.distinct})`);
        // never so dark that the child's colouring disappears, except the goodnight beat
        if (i < n - 1) assert.ok(st.lum > 45, `${id} beat ${i} too dark (mean brightness ${st.lum.toFixed(0)})`);
        await page.locator('#story-canvas').screenshot({ path: `/tmp/story-t5/beat-${vp}-${id}-${i}.png` });
      }
    }
    noErrors(page, `beats ${vp}`);
    await ctx.close();
  }
});

test('her colours stay bright enough to see in the middle of the story', async () => {
  const { ctx, page } = await openStoryPage('ipadLandscape', { storage: { 'colorme.v1.page-ice-castle': JSON.stringify(MY_CASTLE) }, hash: '#play=story-ice-castle' });
  await waitStory(page, 'story-ice-castle');
  await seekBeat(page, 0, 0.5);
  const early = await countPixels(page, PINK);
  await seekBeat(page, 4, 0.5);
  const mid = await countPixels(page, PINK);
  await seekBeat(page, 6, 0.5);
  const late = await countPixels(page, PINK);
  console.log(`  pink share: early ${early.toFixed(3)}, mid ${mid.toFixed(3)}, beat 6 ${late.toFixed(3)}`);
  assert.ok(mid > 0.03, 'pink wall still clearly pink in beat 4');
  assert.ok(late > 0.01, 'pink wall still visible in beat 6');
  noErrors(page, 'colours');
  await ctx.close();
});

/* ================================================================== */
/* 4. Bedtime: calm, ends asleep, watch again                          */
/* ================================================================== */

test('the last beat is goodnight: the friend sleeps, zzz, the film dims, and "watch again" appears', async () => {
  for (const s of STORIES) {
    const last = s.beats[s.beats.length - 1];
    assert.equal(last.doll && last.doll.move, 'sleep', `${s.id}: friend sleeps at the end`);
    assert.ok(last.effects.includes('zzz') && last.effects.includes('dim'), `${s.id}: zzz + dim`);
  }
  const { ctx, page } = await openStoryPage('ipad', { hash: '#play=story-unicorn' });
  await waitStory(page, 'story-unicorn');
  const dur = (await state(page)).duration;
  await tapEl(page, page.locator('#big-play'));
  await page.waitForFunction(() => window.__story.state().playing);
  await page.evaluate((t) => window.__story.seek(t), dur - 0.4);
  await page.waitForFunction(() => window.__story.state().ended, null, { timeout: 30000 });
  const replay = page.locator('#btn-replay');
  await replay.waitFor({ state: 'visible' });
  assert.equal(await page.locator('#big-play').isVisible(), false, 'no play button over the sleepy moon');
  const st = await filmStats(page);
  assert.ok(st.lum < 40, `the end is dark and sleepy (brightness ${st.lum.toFixed(0)})`);
  await shot(page, 'end-ipad');
  const rb = await replay.boundingBox();
  assert.ok(rb.width >= 64 && rb.height >= 64);
  await tapEl(page, replay);
  await page.waitForFunction(() => { const s = window.__story.state(); return s.playing && s.time < 3 && !s.ended; });
  assert.equal(await page.locator('#end-panel').isVisible(), false);
  noErrors(page, 'ending');
  await ctx.close();
});

test('calm: no flashing while playing across beat changes (frame-to-frame brightness stays smooth)', async () => {
  for (const id of ['story-ice-castle', 'story-party-cake']) {
    const { ctx, page } = await openStoryPage('phoneLandscape', { hash: '#play=' + id });
    await waitStory(page, id);
    await tapEl(page, page.locator('#big-play'));
    const series = [];
    for (const bi of [1, 3, 6]) {
      const b = await seekBeat(page, bi, 0);
      await page.evaluate((t) => window.__story.seek(t), b.start - 1.2);
      for (let n = 0; n < 20; n++) { series.push((await filmStats(page)).lum); await page.waitForTimeout(80); }
      series.push(NaN);
    }
    let max = 0;
    for (let i = 1; i < series.length; i++) if (!Number.isNaN(series[i]) && !Number.isNaN(series[i - 1])) max = Math.max(max, Math.abs(series[i] - series[i - 1]));
    assert.ok(max < 12, `${id}: brightness jump ${max.toFixed(1)} between frames`);
    noErrors(page, 'calm ' + id);
    await ctx.close();
  }
});

test('calm: music, page chimes and tap twinkles stay quiet (peak level measured at the speakers)', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.ipadLandscape);
  await seedStorage(ctx, { ...MAYA, 'dressup.v1.muted': '0', 'story.v1.readAloud': '0' });
  await ctx.addInitScript(() => {
    // tap everything that reaches ctx.destination into an analyser
    const orig = AudioNode.prototype.connect;
    window.__peak = 0;
    AudioNode.prototype.connect = function (dest, ...rest) {
      const r = orig.call(this, dest, ...rest);
      try {
        if (dest instanceof AudioDestinationNode) {
          const ac = this.context;
          if (!ac.__an) {
            ac.__an = ac.createAnalyser(); ac.__an.fftSize = 2048;
            const buf = new Float32Array(2048);
            setInterval(() => { ac.__an.getFloatTimeDomainData(buf); for (const v of buf) window.__peak = Math.max(window.__peak, Math.abs(v)); }, 20);
          }
          orig.call(this, ac.__an);
        }
      } catch { /* ignore */ }
      return r;
    };
  });
  const page = await newPage(ctx);
  await page.goto(server.url + 'story/');
  await page.waitForFunction(() => window.__story);
  await tapEl(page, page.locator('.story-card[data-story="story-mermaid"]'));
  await waitStory(page, 'story-mermaid');
  const b1 = await seekBeat(page, 1, 0);
  await page.evaluate((t) => window.__story.seek(t), b1.start - 0.5);  // a page chime soon
  const film = await center(page.locator('#story-canvas'));
  for (let i = 0; i < 8; i++) { await page.touchscreen.tap(film.x + (i - 4) * 30, film.y); await page.waitForTimeout(120); }
  await page.waitForTimeout(2500);
  const peak = await page.evaluate(() => window.__peak);
  console.log(`  peak level ${peak.toFixed(3)}`);
  assert.ok(peak > 0.0005, 'there is some sound');
  assert.ok(peak < 0.5, `no loud sound (peak ${peak.toFixed(2)})`);
  noErrors(page, 'audio');
  await ctx.close();
});

test('sleeping: her outfit is still visible when she falls asleep', { todo: 'BUG: in the goodnight beat the friend sleeps standing upright and sinks into a big cloud cushion drawn ON TOP of her (player.js drawDoll -> drawCushion after the doll), so the gown and shoes the child chose disappear; she looks like she is standing inside a cloud. Draw the cushion behind her and lie/lean her on it, or keep it small' }, async () => {
  const { ctx, page } = await openStoryPage('ipadLandscape', { hash: '#play=story-ice-castle' });
  await waitStory(page, 'story-ice-castle');
  await seekBeat(page, 4, 0.6);
  const awake = await countPixels(page, TEAL, [0, 0.2, 0.32, 0.8]);
  await seekBeat(page, 7, 0.6);
  await page.locator('#story-canvas').screenshot({ path: '/tmp/story-t5/sleep-cushion.png' });
  const asleep = await countPixels(page, TEAL, [0, 0.2, 0.32, 0.8]);
  console.log(`  gown pixels awake ${awake.toFixed(3)}, asleep ${asleep.toFixed(3)}`);
  assert.ok(asleep > awake * 0.6, 'most of the gown is still visible while she sleeps');
  await ctx.close();
});

/* ================================================================== */
/* 5. Buttons, captions, layout at every size                           */
/* ================================================================== */

test('buttons are >= 64px and never overlap; captions are big and do not cover the film\'s main part (4 sizes)', async () => {
  for (const [name] of SIZES) {
    const { ctx, page } = await openStoryPage(name);
    const check = async (label, sel) => {
      const bs = await boxes(page, sel);
      for (const b of bs) assert.ok(b.w >= 63.5 && b.h >= 63.5, `${name} ${label}: ${b.id} is ${b.w.toFixed(0)}x${b.h.toFixed(0)}`);
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        assert.ok(!overlaps(bs[i], bs[j]), `${name} ${label}: ${bs[i].id} overlaps ${bs[j].id}`);
      }
      for (const b of bs) assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= VIEWPORTS[name].width + 1 && b.y + b.h <= VIEWPORTS[name].height + 1, `${name} ${label}: ${b.id} off screen`);
      return bs;
    };
    await check('shelf', 'button.ctl, #btn-home');
    await tapEl(page, page.locator('.story-card[data-story="story-carriage"]'));
    await waitStory(page, 'story-carriage');
    await page.waitForTimeout(1200);
    const btns = await check('player', '#player button.ctl, #btn-home');
    const cap = (await boxes(page, '#caption'))[0];
    const frame = (await boxes(page, '#frame'))[0];
    for (const b of btns) assert.ok(!overlaps(b, cap), `${name}: ${b.id} overlaps the caption`);
    const fs = await page.$eval('#caption', (e) => parseFloat(getComputedStyle(e).fontSize));
    assert.ok(fs >= 16, `${name}: caption font ${fs}px`);
    if (overlaps(cap, frame)) {
      // floating caption on wide screens: only the bottom strip of the film
      assert.ok(cap.y >= frame.y + frame.h * 0.7, `${name}: caption covers the middle of the film`);
      assert.ok(cap.w * cap.h <= frame.w * frame.h * 0.2, `${name}: caption covers too much of the film`);
    }
    await shot(page, `layout-${name}-player`);
    await tapEl(page, page.locator('#btn-back'));
    await tapEl(page, page.locator('#btn-movies'));
    await page.waitForTimeout(400);
    await check('movies', '#movies button.ctl, #btn-home');
    noErrors(page, 'layout ' + name);
    await ctx.close();
  }
});

test('phone landscape: the floating play/pause button does not sit on the picture', { todo: 'BUG: at 844x390 (and any >= 3:2 screen) the play/pause button floats top-centre ON the film (style.css @media (min-aspect-ratio: 3/2) .playbar), right over the castle towers/flags, the cake candles, the princess crown, which several beats zoom in on. Move it to a corner/side or the empty letterbox' }, async () => {
  const { ctx, page } = await openStoryPage('phoneLandscape', { hash: '#play=story-ice-castle' });
  await waitStory(page, 'story-ice-castle');
  await tapEl(page, page.locator('#big-play'));
  await seekBeat(page, 2, 0.6);   // "High on the towers, three little flags..."
  await shot(page, 'landscape-pause-over-flags');
  const play = (await boxes(page, '#btn-play'))[0];
  const frame = (await boxes(page, '#frame'))[0];
  const midThird = { x: frame.x + frame.w / 3, y: frame.y, w: frame.w / 3, h: frame.h };
  assert.ok(!overlaps(play, midThird), 'play button over the middle of the film');
  await ctx.close();
});

/* ================================================================== */
/* 6. Little hands: mashing, random taps, leaving and coming back       */
/* ================================================================== */

test('mash: random taps on the film and fast play/pause mashing never break anything', async () => {
  const { ctx, page } = await openStoryPage('phone');
  await tapEl(page, page.locator('.story-card').nth(4));
  await waitStory(page);
  const film = await center(page.locator('#story-canvas'));
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    await page.touchscreen.tap(film.box.x + rnd() * film.box.width, film.box.y + rnd() * film.box.height);
    if (i % 5 === 0) await page.waitForTimeout(30);
  }
  const playBtn = page.locator('#btn-play');
  const pc = await center(playBtn);
  for (let i = 0; i < 15; i++) await page.touchscreen.tap(pc.x, pc.y);   // odd count: ends paused
  await page.waitForTimeout(400);
  let st = await state(page);
  assert.equal(st.playing, false, 'odd number of taps -> paused');
  assert.equal(await playBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#big-play').isVisible(), true, 'big play shows when paused');
  const t0 = st.time;
  await page.waitForTimeout(600);
  assert.equal((await state(page)).time, t0, 'paused really stops the clock');
  await page.touchscreen.tap(pc.x, pc.y);
  await page.waitForTimeout(600);
  st = await state(page);
  assert.ok(st.playing && st.time > t0, 'plays on from where it was');
  await shot(page, 'mash-phone');
  // mash the cards + back quickly
  for (let i = 0; i < 4; i++) {
    await tapEl(page, page.locator('#btn-back'));
    await tapEl(page, page.locator('.story-card').nth(i));
  }
  await waitStory(page);
  assert.equal((await state(page)).storyId, (await page.evaluate(() => window.__story.storyIds()))[3]);
  noErrors(page, 'mash');
  await ctx.close();
});

test('go home in the middle of a story, come back: shelf, silence, nothing stuck', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.ipad);
  await ctx.addInitScript(() => {
    window.__spoken = [];
    try {
      const s = window.speechSynthesis;
      s.speak = (u) => { window.__spoken.push(u.text); };
      s.cancel = () => { window.__spoken.push('<cancel>'); };
    } catch { /* ignore */ }
  });
  await seedStorage(ctx, { ...MAYA, 'dressup.v1.muted': '0', 'story.v1.readAloud': '1' });
  const page = await newPage(ctx);
  await page.goto(server.url + 'story/');
  await page.waitForFunction(() => window.__story);
  await tapEl(page, page.locator('.story-card[data-story="story-fairy"]'));
  await waitStory(page, 'story-fairy');
  await page.waitForTimeout(1500);
  await tapEl(page, page.locator('#btn-home'));
  await page.waitForURL(server.url);
  await page.waitForTimeout(300);
  if (!(await page.locator('.game[data-game="story"]').isVisible())) { await page.touchscreen.tap(380, 500); await page.waitForTimeout(700); }
  assert.equal(await page.locator('.game[data-game="story"]').isVisible(), true, 'back at the hub');
  await tapEl(page, page.locator('.game[data-game="story"]'));
  await page.waitForURL(/story\/$/);
  await page.waitForFunction(() => window.__story);
  const st = await state(page);
  assert.equal(st.screen, 'shelf');
  assert.equal(st.playing, false);
  // the browser back button from the hub returns to the shelf too
  await page.goBack();
  await page.waitForURL(server.url);
  await page.goForward();
  await page.waitForFunction(() => window.__story && window.__story.state().screen === 'shelf');
  noErrors(page, 'home and back');
  await ctx.close();
});

/* ================================================================== */
/* 7. My Movies                                                         */
/* ================================================================== */

test('My Movies with nothing saved: a friendly picture, no words to read, a way back', async () => {
  const { ctx, page } = await openStoryPage('phone');
  await tapEl(page, page.locator('#btn-movies'));
  await page.locator('#movies-grid .empty').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#movies-grid .empty svg').count(), 1, 'a picture');
  assert.equal(await page.locator('.movie-card').count(), 0);
  assert.equal(await page.locator('#btn-movies-back').isVisible(), true);
  await shot(page, 'movies-empty-phone');
  await tapEl(page, page.locator('#btn-movies-back'));
  assert.equal((await state(page)).screen, 'shelf');
  noErrors(page, 'movies empty');
  await ctx.close();
});

test('make a movie (record a short one), find it in My Movies, play it', async () => {
  const { ctx, page } = await openStoryPage('ipadLandscape', { storage: { 'colorme.v1.page-ice-castle': JSON.stringify(MY_CASTLE) } });
  await tapEl(page, page.locator('.story-card[data-story="story-ice-castle"]'));
  await waitStory(page, 'story-ice-castle');
  const st0 = await state(page);
  assert.ok(st0.canRecord, 'recording possible in Chromium');
  const rec = page.locator('#btn-record');
  await tapEl(page, rec);
  await page.waitForFunction(() => window.__story.state().recording);
  assert.equal(await rec.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#rec-dot').isVisible(), true, 'a little red dot while recording');
  await page.waitForTimeout(3500);
  await shot(page, 'recording');
  await tapEl(page, rec);
  await page.waitForFunction(() => !!window.__story.state().lastSaved, null, { timeout: 10000 });
  assert.equal((await state(page)).playing, false, 'stopping the movie pauses the story');
  await tapEl(page, page.locator('#btn-back'));
  await tapEl(page, page.locator('#btn-movies'));
  const card = page.locator('.movie-card');
  await card.first().waitFor({ state: 'visible' });
  assert.equal(await card.count(), 1);
  assert.match(await card.locator('img').getAttribute('src'), /^data:image\/png/, 'a thumbnail of the film');
  const cb = await card.boundingBox();
  assert.ok(cb.width >= 64 && cb.height >= 64);
  await shot(page, 'movies-one');
  await tapEl(page, card.first());
  await page.waitForFunction(() => window.__story.state().screen === 'movie');
  await page.waitForFunction(() => { const v = document.getElementById('movie-video'); return v.readyState >= 2 && v.currentTime > 0.3; }, null, { timeout: 8000 });
  await shot(page, 'movie-playing');
  assert.equal(await page.locator('#btn-movie-save').isVisible(), true, 'grown-up save button');
  await tapEl(page, page.locator('#btn-movie-play'));
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById('movie-video').paused), true, 'pause works');
  await tapEl(page, page.locator('#btn-movie-close'));
  await page.waitForFunction(() => window.__story.state().screen === 'movies');
  assert.equal(await page.locator('a[href]').count(), 0, 'the download link is not left in the page');
  noErrors(page, 'movie');
  await ctx.close();
});

/* ================================================================== */
/* 8. Sound, read-aloud, reduced motion                                 */
/* ================================================================== */

test('mute and read-aloud: big toggles that do what they show', async () => {
  const ctx = await touchContext(browser, VIEWPORTS.ipad);
  await ctx.addInitScript(() => {
    window.__spoken = [];
    try {
      const s = window.speechSynthesis;
      s.speak = (u) => { window.__spoken.push({ text: u.text, rate: u.rate }); setTimeout(() => u.onstart && u.onstart(), 10); };
      s.cancel = () => { window.__spoken.push('cancel'); };
    } catch { /* ignore */ }
  });
  await seedStorage(ctx, { ...MAYA, 'dressup.v1.muted': '0' });   // read-aloud on by default
  const page = await newPage(ctx);
  await page.goto(server.url + 'story/');
  await page.waitForFunction(() => window.__story);
  await tapEl(page, page.locator('.story-card[data-story="story-skating"]'));
  await waitStory(page, 'story-skating');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'true', 'read-aloud on by default');
  let spoken = await page.evaluate(() => window.__spoken.filter((x) => x.text));
  assert.ok(spoken.length >= 1, 'the story is read aloud');
  assert.ok(spoken[0].text.length > 10 && spoken[0].rate <= 0.95, 'slow, calm voice');
  const caption = await page.locator('#caption').innerText();
  assert.equal(spoken[0].text.replace(/\s+/g, ' '), caption.replace(/\s+/g, ' '), 'reads the caption words');
  // read-aloud off: stops talking, no more speaking on the next beat
  await tapEl(page, page.locator('#btn-read'));
  assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => localStorage.getItem('story.v1.readAloud')), '0');
  await page.evaluate(() => { window.__spoken = []; });
  const b = await seekBeat(page, 2, 0);
  await page.evaluate((t) => window.__story.seek(t), b.start - 0.3);
  await page.waitForTimeout(800);
  assert.equal((await page.evaluate(() => window.__spoken.filter((x) => x.text))).length, 0, 'silent when read-aloud is off');
  // on again, then mute: mute wins
  await tapEl(page, page.locator('#btn-read'));
  await tapEl(page, page.locator('#btn-sound'));
  assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '1', 'mute shared with the other games');
  await page.evaluate(() => { window.__spoken = []; });
  const b3 = await seekBeat(page, 3, 0);
  await page.evaluate((t) => window.__story.seek(t), b3.start - 0.3);
  await page.waitForTimeout(800);
  assert.equal((await page.evaluate(() => window.__spoken.filter((x) => x.text))).length, 0, 'muted: no voice either');
  // the mute is remembered in Color Me
  await page.goto(server.url + 'color-me/');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true');
  noErrors(page, 'mute/read');
  await ctx.close();
});

test('reduced motion: the camera stays still within a beat and nothing bounces', async () => {
  const { ctx, page } = await openStoryPage('ipadLandscape', { hash: '#play=story-carriage', extra: { reducedMotion: 'reduce' } });
  await waitStory(page, 'story-carriage');
  assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
  const anim = await page.$eval('#big-play svg', (e) => getComputedStyle(e).animationName);
  assert.equal(anim, 'none', 'big play does not breathe');
  // the camera at 20% and 90% of a zoomed beat is the same framing: compare a sky-free strip of the picture
  const b = await seekBeat(page, 5, 0.2);
  assert.ok(b.camera.zoom > 1.5);
  const grab = () => page.evaluate(() => {
    const c = document.getElementById('story-canvas');
    const d = c.getContext('2d').getImageData(Math.round(c.width * 0.45), Math.round(c.height * 0.55), Math.round(c.width * 0.3), Math.round(c.height * 0.3)).data;
    const out = []; for (let i = 0; i < d.length; i += 64) out.push(d[i] + d[i + 1] + d[i + 2]); return out;
  });
  const a1 = await grab();
  await seekBeat(page, 5, 0.9);
  const a2 = await grab();
  let diff = 0; for (let i = 0; i < a1.length; i++) diff += Math.abs(a1[i] - a2[i]);
  diff /= a1.length * 3;
  console.log(`  reduced-motion frame difference ${diff.toFixed(1)}`);
  assert.ok(diff < 18, `the picture barely moves (mean diff ${diff.toFixed(1)})`);
  await shot(page, 'reduced-motion');
  noErrors(page, 'reduced motion');
  await ctx.close();
});

/* ================================================================== */
/* 9. Fingers: long-press, pinch, two fingers                          */
/* ================================================================== */

test('long-press, pinch and two-finger drags on the film and the shelf: no zoom, no menu, no scroll, no selection', async () => {
  for (const vp of ['phone', 'ipadLandscape']) {
    const { ctx, page } = await openStoryPage(vp);
    const shelf = await center(page.locator('#shelf-scroll'));
    await longPress(page, shelf.x, shelf.y, 1100);
    await pinch(page, shelf.x, shelf.y, 40, 260);
    let v = await viewState(page);
    assert.equal(v.scale, 1, `${vp} shelf: no zoom`);
    assert.equal(v.selection, '', `${vp} shelf: no selection`);
    // (a long press on a card is just a slow tap: it may open that story, which is fine)
    await page.evaluate(() => { location.hash = 'play=story-ball-gown'; });
    await waitStory(page, 'story-ball-gown');
    const film = await center(page.locator('#story-canvas'));
    let menus = 0;
    await page.exposeFunction('__menu', () => { menus++; });
    await page.evaluate(() => addEventListener('contextmenu', (e) => { if (!e.defaultPrevented) window.__menu(); }, { capture: false }));
    await longPress(page, film.x, film.y, 1200);
    await pinch(page, film.x, film.y, 30, 240);
    await pinch(page, film.x, film.y, 240, 30);
    await twoFingerDrag(page, film.x, film.y, -150);
    await touchDrag(page, { x: film.x, y: film.y }, { x: film.x, y: film.y - 200 });
    await page.waitForTimeout(300);
    v = await viewState(page);
    assert.equal(v.scale, 1, `${vp} film: no zoom`);
    assert.equal(v.sx + v.sy, 0, `${vp} film: no scroll`);
    assert.equal(v.selection, '', `${vp} film: no selection`);
    assert.equal(menus, 0, `${vp}: no long-press menu`);
    assert.equal(await page.$eval('#story-canvas', (e) => getComputedStyle(e).touchAction), 'none');
    assert.equal((await state(page)).screen, 'player', 'still in the story');
    noErrors(page, 'gestures ' + vp);
    await ctx.close();
  }
});

/* ================================================================== */
/* 10. Every story opens cleanly                                       */
/* ================================================================== */

test('all 15 stories open and play with the child\'s friend, no errors, no 404s', async () => {
  const { ctx, page } = await openStoryPage('phoneLandscape');
  const ids = await page.evaluate(() => window.__story.storyIds());
  assert.equal(ids.length, 15);
  for (const id of ids) {
    await page.evaluate((id) => { location.hash = 'play=' + id; }, id);
    await waitStory(page, id);
    const st = await state(page);
    assert.equal(st.placeholder, false, `${id} is a real story`);
    assert.ok(st.duration >= 60 && st.duration <= 90, `${id} lasts ${st.duration}s`);
    assert.ok(st.hasDoll && st.hasPicture && st.friend === 'Maya', `${id}: Maya and the picture`);
    const texts = await page.evaluate(() => { const s = window.__story; const out = []; s.seek(0);
      for (let i = 0; i < 20; i++) { const b = s.currentBeat(); out.push(b.text); if (b.index === s.state().beatCount - 1) break; s.seek(b.start + b.secs + 0.01); } return out; });
    for (const t of texts) assert.ok(!/\{friend\}/.test(t), `${id}: {friend} replaced`);
    assert.ok(texts.some((t) => /Maya/.test(t)), `${id}: says her name`);
  }
  noErrors(page, 'all stories');
  await ctx.close();
});
