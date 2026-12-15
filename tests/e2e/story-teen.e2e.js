// TEST-15: Story Time (public/story) tested the way a sharp 15-year-old would: try to break it, judge the polish.
// node:test + Playwright, own static server for the whole public/ on a random port (closed after).
// Screenshots and scratch files: /tmp/story-t15.
// Known bugs keep their test with { todo: 'BUG: ...' } so the suite stays green until they are fixed.
// Run: node --test --test-concurrency=1 "tests/e2e/story-teen.e2e.js"
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from '../../public/color-me/js/pages.js';
import { STORIES } from '../../public/story/js/stories.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const SHOTS = '/tmp/story-t15';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.webm': 'video/webm',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2',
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

let server, browser, GAME;
before(async () => {
  await mkdir(SHOTS, { recursive: true });
  server = await startServer();
  GAME = server.url + 'story/';
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/* ------------------------------------------------------------------ */
/* helpers                                                              */
/* ------------------------------------------------------------------ */

// Instrumentation installed before any page script: counts rAF callbacks, film draw calls, AudioContexts,
// speech, intervals and keeps every canvas capture stream so leaks can be checked.
function instrument() {
  const W = window;
  W.__t15 = { raf: 0, draws: 0, audioCtx: 0, speak: 0, cancel: 0, intervals: new Set(), streams: [], injected: 0 };
  const T = W.__t15;
  const raf = W.requestAnimationFrame.bind(W);
  W.requestAnimationFrame = (cb) => raf((ts) => { T.raf++; cb(ts); });
  const di = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas && this.canvas.id === 'story-canvas') T.draws++; return di.apply(this, a); };
  const si = W.setInterval, ci = W.clearInterval;
  W.setInterval = (...a) => { const h = si(...a); T.intervals.add(h); return h; };
  W.clearInterval = (h) => { T.intervals.delete(h); return ci(h); };
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const AC = W[name];
    if (typeof AC !== 'function') continue;
    W[name] = class extends AC { constructor(...a) { super(...a); T.audioCtx++; } };
  }
  if (W.speechSynthesis) {
    const sp = W.speechSynthesis.speak.bind(W.speechSynthesis), ca = W.speechSynthesis.cancel.bind(W.speechSynthesis);
    W.speechSynthesis.speak = (u) => { T.speak++; return sp(u); };
    W.speechSynthesis.cancel = () => { T.cancel++; return ca(); };
  }
  const cs = HTMLCanvasElement.prototype.captureStream;
  if (cs) HTMLCanvasElement.prototype.captureStream = function (...a) { const s = cs.apply(this, a); T.streams.push(s); return s; };
  W.__pwn = () => { T.injected++; };
}

/** A fresh context. storage: seeded once into localStorage. init: extra init script (function or string). */
async function open({ width = 1280, height = 720, dpr = 1, storage = {}, hash = '', init = null, reducedMotion = 'no-preference', wait = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion, acceptDownloads: true });
  await ctx.addInitScript((items) => {
    try {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
    } catch { /* storage blocked in this test */ }
  }, { 'dressup.v1.muted': '1', 'story.v1.readAloud': '0', ...storage });
  await ctx.addInitScript(instrument);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  page.on('dialog', (d) => { page._errors.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });
  await page.goto(GAME + hash);
  if (wait) await page.waitForFunction(() => window.__story && typeof window.__story.state === 'function', null, { timeout: 20000 });
  return { ctx, page };
}
const noErrors = (page, label = '') => assert.deepEqual(page._errors, [], `${label} console/page errors`);
const state = (page) => page.evaluate(() => window.__story.state());

async function playStory(page, id) {
  await page.locator(`.story-card[data-story="${id}"]`).click();
  await page.waitForFunction((sid) => { const s = window.__story.state(); return s.storyId === sid && s.loaded; }, id, { timeout: 20000 });
}
async function viaHash(page, id) {
  await page.evaluate((h) => { location.hash = '#play=' + h; }, id);
  await page.waitForFunction((sid) => { const s = window.__story.state(); return s.storyId === sid && s.loaded; }, id, { timeout: 20000 });
}
/** Seeks to `frac` of beat `i` of the open story; returns the beat. */
function seekBeat(page, i, frac = 0.6) {
  return page.evaluate(([i, frac]) => {
    const st = window.__story.stories().find((s) => s.id === window.__story.state().storyId);
    let b = null;
    window.__story.seek(0);
    for (let k = 0; k <= i && k < st.beats; k++) {
      b = window.__story.currentBeat();
      if (k < i) window.__story.seek(b.start + b.secs + 0.01);
    }
    window.__story.seek(b.start + b.secs * frac);
    return window.__story.currentBeat();
  }, [i, frac]);
}
const rectsOverlap = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

const PAGE_BY_ID = Object.fromEntries(PAGES.map((p) => [p.id, p]));
const regionsOf = (page) => [...page.regions.matchAll(/data-region="([^"]+)"/g)].map((m) => m[1]);

/* ------------------------------------------------------------------ */
/* 1. hash routing                                                      */
/* ------------------------------------------------------------------ */

test('hash routing: unknown ids, garbage and script-ish hashes never crash, never inject, land on the shelf', async () => {
  const nasty = [
    '#play=', '#play=nope', '#play=story-does-not-exist', '#play=../../etc/passwd', '#play=%3Cimg%20src%3Dx%20onerror%3D__pwn()%3E',
    '#play=<svg/onload=__pwn()>', '#play=story-ice-castle"><img src=x onerror=__pwn()>', '#play=__proto__', '#play=constructor',
    '#play=' + 'a'.repeat(5000), '#%E0%A4%A', '#play=story-ice-castle#play=story-unicorn', '#javascript:__pwn()',
  ];
  for (const h of nasty) {
    const { ctx, page } = await open({ hash: h });
    await page.waitForTimeout(150);
    const s = await state(page);
    if (h.startsWith('#play=story-ice-castle')) assert.equal(s.storyId, 'story-ice-castle', h); // prefix of a valid id is still that story
    else assert.equal(s.screen, 'shelf', `${h} -> ${s.screen}`);
    assert.equal(await page.evaluate(() => window.__t15.injected), 0, `${h} ran injected code`);
    assert.equal(await page.locator('img[src="x"], svg[onload]').count(), 0, h);
    assert.equal(await page.locator('.story-card').count(), 15, h);
    noErrors(page, h);
    await ctx.close();
  }
});

test('hash routing: 40 rapid hash changes end on the last story, loaded once, nothing duplicated', async () => {
  const { ctx, page } = await open();
  const ids = STORIES.map((s) => s.id);
  await page.evaluate(async (ids) => {
    for (let i = 0; i < 40; i++) { location.hash = '#play=' + ids[i % ids.length]; await new Promise((r) => setTimeout(r, 5)); }
  }, ids);
  const lastId = ids[39 % ids.length];
  await page.waitForFunction((sid) => { const s = window.__story.state(); return s.storyId === sid && s.loaded; }, lastId, { timeout: 20000 });
  await page.waitForTimeout(800);
  const s = await state(page);
  assert.equal(s.storyId, lastId);
  assert.equal(s.screen, 'player');
  assert.equal(await page.locator('#story-canvas').count(), 1);
  assert.equal(await page.locator('.story-card').count(), 15);
  noErrors(page);
  await ctx.close();
});

test('hash routing: an unknown id typed while a story is open goes back to the shelf', { todo: 'BUG: fromHash() keeps the player open (and the bad hash) when the new hash does not name a story' }, async () => {
  const { ctx, page } = await open({ hash: '#play=story-unicorn' });
  await page.waitForFunction(() => window.__story.state().loaded);
  await page.evaluate(() => { location.hash = '#play=not-a-story'; });
  await page.waitForTimeout(300);
  assert.equal((await state(page)).screen, 'shelf');
  await ctx.close();
});

test('back/forward: browser Back from a story returns to the shelf (not out of Story Time)', { todo: 'BUG: setHash() uses history.replaceState, so opening a story adds no history entry; the system/browser Back button leaves Story Time instead of returning to the shelf' }, async () => {
  const { ctx, page } = await open({ hash: '' });
  await page.goto(server.url + '?from=hub');               // a page before Story Time in history
  await page.goto(GAME);
  await page.waitForFunction(() => window.__story);
  await playStory(page, 'story-mermaid');
  await page.goBack();
  await page.waitForTimeout(400);
  assert.ok(page.url().startsWith(GAME), `left Story Time: ${page.url()}`);
  assert.equal((await state(page)).screen, 'shelf');
  await ctx.close();
});

test('back/forward: hash history entries (from Color Me links) move between stories and the shelf', async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => { location.hash = '#play=story-unicorn'; });
  await page.waitForFunction(() => window.__story.state().storyId === 'story-unicorn' && window.__story.state().loaded);
  await page.evaluate(() => { location.hash = '#play=story-fairy'; });
  await page.waitForFunction(() => window.__story.state().storyId === 'story-fairy' && window.__story.state().loaded);
  await page.goBack();
  await page.waitForFunction(() => window.__story.state().storyId === 'story-unicorn' && window.__story.state().loaded);
  await page.goBack();
  await page.waitForFunction(() => window.__story.state().screen === 'shelf');
  await page.goForward();
  await page.waitForFunction(() => window.__story.state().storyId === 'story-unicorn' && window.__story.state().loaded);
  noErrors(page);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 2. storage tampering and missing APIs                                */
/* ------------------------------------------------------------------ */

test('tampered colorme/dressup storage: never injected as markup, never crashes, falls back to sample colours', async () => {
  const evil = '"><img src=x onerror=__pwn()><svg onload=__pwn()>';
  const storage = {
    'colorme.v1.page-ice-castle': JSON.stringify({ bg: 'url(javascript:__pwn())', 'tower-l': evil, [evil]: '#ff0000', 'not-a-region': '#00ff00', door: 'red;fill:url(x)', '__proto__': '#123456' }),
    'colorme.v1.page-unicorn': '{not json',
    'colorme.v1.page-mermaid': JSON.stringify(['#ff0000', '#00ff00']),
    'colorme.v1.page-fairy': JSON.stringify({ bg: 'x'.repeat(2_000_000) }),
    'colorme.v1.page-rainbow': 'null',
    'colorme.v1.page-carriage': JSON.stringify({ bg: 12, body: { a: 1 }, door: null, wheel: true }),
    'colorme.v1.page-ball-gown': JSON.stringify({ skirt: 'url(#cm-rainbow) " onload="__pwn()' }),
    'dressup.v1.current': JSON.stringify({ dresses: evil, hats: 'hat-does-not-exist', __proto__: { polluted: 1 }, glasses: 42 }),
    'dressup.v1.character': '<img src=x onerror=__pwn()>',
  };
  const { ctx, page } = await open({ storage });
  assert.equal(await page.locator('.story-card').count(), 15);
  for (const id of ['story-ice-castle', 'story-unicorn', 'story-mermaid', 'story-fairy', 'story-rainbow', 'story-carriage', 'story-ball-gown']) {
    await viaHash(page, id);
    await page.evaluate(() => window.__story.seek(12));
    const s = await state(page);
    assert.ok(s.hasPicture, `${id} picture`);
    assert.equal(s.friend, 'Rosie', 'unknown character falls back to the first friend');
    assert.ok(s.hasDoll, `${id} doll still drawn`);
  }
  await page.evaluate(() => { location.hash = ''; });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__t15.injected), 0, 'tampered values ran as code');
  assert.equal(await page.locator('img[src="x"], [onload], [onerror]').count(), 0, 'tampered values became markup');
  assert.equal(await page.evaluate(() => ({}).polluted), undefined, 'prototype polluted');
  noErrors(page);
  await ctx.close();
});

test('localStorage that throws on every call: shelf, player and toggles still work', async () => {
  const init = () => {
    for (const m of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
      Storage.prototype[m] = function () { throw new DOMException('blocked', 'SecurityError'); };
    }
  };
  const { ctx, page } = await open({ init });
  assert.equal(await page.locator('.story-card').count(), 15);
  await playStory(page, 'story-skating');
  await page.locator('#btn-sound').click();
  await page.locator('#btn-read').click();
  await page.locator('#btn-play').click();
  await page.locator('#btn-back').click();
  assert.equal((await state(page)).screen, 'shelf');
  noErrors(page);
  await ctx.close();
});

test('localStorage missing entirely (getter throws): boots and plays', async () => {
  const init = () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); };
  const { ctx, page } = await open({ init });
  await playStory(page, 'story-rainbow');
  assert.ok((await state(page)).hasPicture);
  noErrors(page);
  await ctx.close();
});

test('IndexedDB unavailable: record and My Movies buttons hide, nothing throws', async () => {
  const init = () => { delete window.indexedDB; Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); };
  const { ctx, page } = await open({ init });
  assert.equal(await page.locator('#btn-movies').isVisible(), false, 'My Movies hidden');
  await playStory(page, 'story-unicorn');
  assert.equal(await page.locator('#btn-record').isVisible(), false, 'record hidden');
  assert.equal((await state(page)).canRecord, false);
  noErrors(page);
  await ctx.close();
});

test('IndexedDB that throws on open: recording does not crash and My Movies shows the empty state', async () => {
  const init = () => { IDBFactory.prototype.open = function () { throw new DOMException('nope', 'InvalidStateError'); }; };
  const { ctx, page } = await open({ init });
  await playStory(page, 'story-unicorn');
  if (await page.locator('#btn-record').isVisible()) {
    await page.locator('#btn-record').click();
    await page.waitForTimeout(1200);
    await page.locator('#btn-record').click();
    await page.waitForTimeout(600);
    assert.equal((await state(page)).recording, false);
  }
  await page.locator('#btn-back').click();
  await page.locator('#btn-movies').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#movies-grid .movie-card').count(), 0);
  assert.equal(await page.locator('#movies-grid .empty').count(), 1);
  noErrors(page);
  await ctx.close();
});

test('IndexedDB fails to save: the child is not silently told nothing (record button hides or movie kept)', { todo: 'BUG (minor): canRecord only checks that indexedDB exists; when open()/put() fails the finished movie is thrown away with no sign, and the record button stays' }, async () => {
  const init = () => { IDBFactory.prototype.open = function () { throw new DOMException('nope', 'InvalidStateError'); }; };
  const { ctx, page } = await open({ init });
  await playStory(page, 'story-unicorn');
  assert.equal(await page.locator('#btn-record').isVisible(), false);
  await ctx.close();
});

test('MediaRecorder missing: no record button; speechSynthesis missing: no read-aloud button; AudioContext missing: still plays', async () => {
  const init = () => {
    delete window.MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    delete window.SpeechSynthesisUtterance;
    delete window.AudioContext; delete window.webkitAudioContext;
  };
  const { ctx, page } = await open({ init, storage: { 'dressup.v1.muted': '0', 'story.v1.readAloud': '1' } });
  await playStory(page, 'story-party-cake');
  assert.equal(await page.locator('#btn-record').isVisible(), false, 'record hidden');
  assert.equal(await page.locator('#btn-read').isVisible(), false, 'read-aloud hidden');
  const t0 = (await state(page)).time;
  await page.waitForTimeout(800);
  assert.ok((await state(page)).time > t0, 'clock runs without audio');
  await page.locator('#btn-sound').click();
  await page.locator('canvas#story-canvas').click({ position: { x: 300, y: 200 } });
  noErrors(page);
  await ctx.close();
});

test('captureStream throws: recording attempt is swallowed and the record button hides', async () => {
  const init = () => { HTMLCanvasElement.prototype.captureStream = function () { throw new Error('no capture'); }; };
  const { ctx, page } = await open({ init });
  await playStory(page, 'story-boutique');
  await page.locator('#btn-record').click();
  await page.waitForTimeout(300);
  assert.equal((await state(page)).recording, false);
  assert.equal(await page.locator('#btn-record').isVisible(), false);
  assert.equal(page._errors.filter((e) => e.startsWith('pageerror')).length, 0, page._errors.join('\n'));
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 3. My Movies                                                         */
/* ------------------------------------------------------------------ */

async function recordShort(page, ms = 1100) {
  const before = (await state(page)).lastSaved;
  await page.locator('#btn-record').click();
  await page.waitForFunction(() => window.__story.state().recording);
  await page.waitForTimeout(ms);
  await page.locator('#btn-record').click();
  await page.waitForFunction((b) => { const s = window.__story.state(); return !s.recording && s.lastSaved && s.lastSaved !== b; }, before, { timeout: 15000 });
  return (await state(page)).lastSaved;
}

test('My Movies: 11 recordings keep the newest 10, oldest dropped; play back; save to device', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-ice-castle');
  const ids = [];
  for (let i = 0; i < 11; i++) {
    ids.push(await recordShort(page, 900));
    await page.waitForTimeout(30); // distinct createdAt
  }
  assert.equal(new Set(ids).size, 11);
  await page.locator('#btn-back').click();
  await page.locator('#btn-movies').click();
  await page.waitForFunction(() => document.querySelectorAll('#movies-grid .movie-card').length > 0);
  const listed = await page.$$eval('#movies-grid .movie-card', (els) => els.map((e) => e.dataset.movie));
  assert.equal(listed.length, 10, 'max 10 kept');
  assert.ok(!listed.includes(ids[0]), 'oldest dropped');
  assert.equal(listed[0], ids[10], 'newest first');
  // every card has a thumbnail image that is a PNG data URL
  const thumbs = await page.$$eval('#movies-grid .movie-card img', (els) => els.map((e) => e.getAttribute('src').slice(0, 22)));
  assert.equal(thumbs.length, 10);
  assert.ok(thumbs.every((t) => t === 'data:image/png;base64,'), thumbs[0]);
  await page.screenshot({ path: `${SHOTS}/movies-grid.png` });
  // play back the newest
  await page.locator(`.movie-card[data-movie="${ids[10]}"]`).click();
  await page.waitForFunction(() => document.body.dataset.screen === 'movie');
  await page.waitForFunction(() => { const v = document.getElementById('movie-video'); return v.readyState >= 2 && v.currentTime > 0.1; }, null, { timeout: 10000 });
  await page.screenshot({ path: `${SHOTS}/movie-view.png` });
  // save to device
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-movie-save').click()]);
  assert.match(dl.suggestedFilename(), /^the-sleepy-ice-castle-\d{4}-\d{2}-\d{2}\.(webm|mp4)$/);
  assert.equal(await page.locator('a[download]').count() <= 1, true);
  // back to the list, then the shelf
  await page.locator('#btn-movie-close').click();
  await page.waitForFunction(() => document.body.dataset.screen === 'movies');
  assert.equal(await page.evaluate(() => document.getElementById('movie-video').getAttribute('src')), null, 'video src released');
  noErrors(page);
  await ctx.close();
});

test('My Movies: a grown-up can delete a movie', { todo: 'MISSING: engine-store has deleteMovie() but the UI never offers it; a parent cannot remove a bad recording' }, async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-ice-castle');
  await recordShort(page, 700);
  await page.locator('#btn-back').click();
  await page.locator('#btn-movies').click();
  await page.waitForSelector('.movie-card');
  await page.locator('.movie-card').first().click();
  assert.ok(await page.locator('#movie-view [aria-label*="elete" i], #movie-view [aria-label*="emove" i]').count() > 0);
  await ctx.close();
});

test('recording then leaving the story mid-movie saves it, hides the red dot and leaves no recorder running', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-carriage');
  await page.locator('#btn-record').click();
  await page.waitForFunction(() => window.__story.state().recording);
  assert.equal(await page.locator('#rec-dot').isVisible(), true);
  await page.waitForTimeout(1200);
  await page.locator('#btn-back').click();
  await page.waitForFunction(() => !!window.__story.state().lastSaved, null, { timeout: 15000 });
  const s = await state(page);
  assert.equal(s.recording, false);
  assert.equal(s.screen, 'shelf');
  assert.equal(await page.locator('#btn-record').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#rec-dot').isVisible(), false);
  // the canvas is back to the screen size (not stuck at 960x540)
  await playStory(page, 'story-carriage');
  await page.waitForTimeout(200);
  const w = await page.evaluate(() => document.getElementById('story-canvas').width);
  const fw = await page.evaluate(() => document.getElementById('frame').getBoundingClientRect().width);
  assert.equal(w, Math.round(Math.max(320, fw)));
  noErrors(page);
  await ctx.close();
});

test('recording leaks no live capture tracks after it stops', { todo: 'BUG: stopRecording() never stops the canvas.captureStream() video track (nor the MediaStreamDestination track); every movie leaves a live track capturing the canvas' }, async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-carriage');
  await recordShort(page, 800);
  await recordShort(page, 800);
  const live = await page.evaluate(() => window.__t15.streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length);
  assert.equal(live, 0, `${live} capture tracks still live`);
  await ctx.close();
});

test('recording while muted still records a movie, and music still plays into it (documented choice)', async () => {
  const { ctx, page } = await open({ storage: { 'dressup.v1.muted': '1' } });
  await playStory(page, 'story-ice-castle');
  assert.equal((await state(page)).muted, true);
  const id = await recordShort(page, 1200);
  const info = await page.evaluate(async (id) => {
    const db = await new Promise((r) => { const q = indexedDB.open('pulijala-story'); q.onsuccess = () => r(q.result); });
    const m = await new Promise((r) => { const q = db.transaction('movies').objectStore('movies').get(id); q.onsuccess = () => r(q.result); });
    return { size: m.blob.size, mime: m.mime, friend: m.snapshot.friend, hasFills: typeof m.snapshot.fills === 'object', thumb: m.thumb.slice(0, 14) };
  }, id);
  assert.ok(info.size > 1000, `movie blob is ${info.size} bytes`);
  assert.match(info.mime, /^video\/(webm|mp4)$/);
  assert.equal(info.friend, 'rosie');
  assert.equal(info.thumb, 'data:image/png');
  noErrors(page);
  await ctx.close();
});

test('the tab going hidden while recording: the movie does not keep recording stalled frames', { todo: 'BUG (minor): visibilitychange skips pause() while recording; rAF stops in a hidden tab so the movie records a still frame (with music) until the child comes back' }, async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-ice-castle');
  await page.locator('#btn-record').click();
  await page.waitForFunction(() => window.__story.state().recording);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(100);
  assert.equal((await state(page)).playing, false);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 4. player robustness                                                 */
/* ------------------------------------------------------------------ */

test('seek across every beat of every story: right beat, caption, effects, no errors', async () => {
  const { ctx, page } = await open({ storage: { 'dressup.v1.character': 'maya' } });
  for (const story of STORIES) {
    await viaHash(page, story.id);
    let start = 0;
    for (let i = 0; i < story.beats.length; i++) {
      const want = story.beats[i];
      for (const frac of [0.03, 0.97]) {
        const b = await page.evaluate((t) => { window.__story.seek(t); return window.__story.currentBeat(); }, start + want.secs * frac);
        assert.equal(b.index, i, `${story.id} beat ${i} @${frac}`);
        assert.equal(b.text, want.text.replace(/\{friend\}/g, 'Maya'));
        const cap = await page.locator('#caption').innerText();
        assert.equal(cap.replace(/\s+/g, ' ').trim(), want.text.replace(/\{friend\}/g, 'Maya').replace(/\s+/g, ' ').trim(), `${story.id} ${i} caption`);
        const fx = (await state(page)).effects;
        // one-shot effects (sparkle-burst, shooting-star) may already be finished late in a beat
        for (const e of want.effects) if (frac < 0.5 || !['sparkle-burst', 'shooting-star'].includes(e)) assert.ok(fx.includes(e), `${story.id} beat ${i}@${frac}: effect ${e} missing (${fx})`);
      }
      start += want.secs;
    }
  }
  noErrors(page);
  await ctx.close();
});

test('pause / resume from the button and the big play button', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-fairy');
  await page.waitForTimeout(400);
  await page.locator('#btn-play').click();
  let s = await state(page);
  assert.equal(s.playing, false);
  assert.equal(await page.locator('#btn-play').getAttribute('aria-label'), 'Play');
  const t = s.time;
  await page.waitForTimeout(500);
  assert.equal((await state(page)).time, t, 'clock stopped while paused');
  assert.equal(await page.locator('#big-play').isVisible(), true);
  await page.locator('#big-play').click();
  await page.waitForTimeout(400);
  s = await state(page);
  assert.equal(s.playing, true);
  assert.ok(s.time > t);
  assert.ok(s.time < t + 2, 'resume continues, not restart from a jump');
  noErrors(page);
  await ctx.close();
});

test('keyboard: Space toggles play/pause in the player', { todo: 'BUG: no keydown handling at all; Space does nothing unless a button happens to be focused' }, async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-fairy');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Space');
  assert.equal((await state(page)).playing, false);
  await page.keyboard.press('Space');
  assert.equal((await state(page)).playing, true);
  await ctx.close();
});

test('keyboard: Escape leaves the player (and the movie view)', { todo: 'BUG: no Escape handler; keyboard users must Tab to the back button' }, async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-fairy');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert.equal((await state(page)).screen, 'shelf');
  await ctx.close();
});

test('keyboard: Tab reaches every control with a visible focus ring; Enter on a card opens it', async () => {
  const { ctx, page } = await open();
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => document.activeElement.id || document.activeElement.className);
  assert.ok(first, 'something focusable');
  let card = null;
  for (let i = 0; i < 6 && !card; i++) {
    const isCard = await page.evaluate(() => document.activeElement.classList.contains('story-card'));
    if (isCard) card = true; else await page.keyboard.press('Tab');
  }
  assert.ok(card, 'cards are reachable by Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth);
  assert.match(outline, /solid [1-9]/, `focus ring on a card: ${outline}`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__story.state().loaded && window.__story.state().screen === 'player');
  // all buttons in the player have names
  const unnamed = await page.$$eval('button', (bs) => bs.filter((b) => !b.hidden && b.offsetParent !== null && !(b.getAttribute('aria-label') || b.textContent.trim())).map((b) => b.outerHTML.slice(0, 80)));
  assert.deepEqual(unnamed, []);
  noErrors(page);
  await ctx.close();
});

test('resize mid-story and devicePixelRatio 1/2/3: canvas backing tracks the frame at 16:9', async () => {
  for (const dpr of [1, 2, 3]) {
    const { ctx, page } = await open({ dpr, width: 1024, height: 768 });
    await playStory(page, 'story-mermaid');
    for (const [w, h] of [[1024, 768], [844, 390], [360, 640], [1600, 900], [500, 500]]) {
      await page.setViewportSize({ width: w, height: h });
      // software rendering at dpr 3 is slow: give the ResizeObserver time to land
      await page.waitForFunction((eff) => {
        const c = document.getElementById('story-canvas'), r = document.getElementById('frame').getBoundingClientRect();
        return Math.abs(c.width - Math.round(Math.max(320, Math.min(2048, r.width * eff)))) <= 2;
      }, Math.min(dpr, 2.5), { timeout: 5000 }).catch(() => {});
      const m = await page.evaluate(() => {
        const c = document.getElementById('story-canvas'), r = document.getElementById('frame').getBoundingClientRect();
        return { cw: c.width, ch: c.height, fw: r.width, fh: r.height };
      });
      const eff = Math.min(dpr, 2.5);
      assert.ok(Math.abs(m.fw / m.fh - 16 / 9) < 0.02, `frame aspect ${m.fw}x${m.fh}`);
      assert.ok(Math.abs(m.cw / m.ch - 16 / 9) < 0.01, `canvas aspect ${m.cw}x${m.ch}`);
      const want = Math.round(Math.max(320, Math.min(2048, m.fw * eff)));
      assert.ok(Math.abs(m.cw - want) <= 2, `dpr ${dpr} ${w}x${h}: canvas ${m.cw}, want ${want}`);
    }
    assert.equal((await state(page)).playing, true, 'resizing does not stop the story');
    noErrors(page, `dpr ${dpr}`);
    await ctx.close();
  }
});

test('50 rapid story switches: one rAF loop, one AudioContext, bounded DOM, intervals, speech and memory', async () => {
  const { ctx, page } = await open({ storage: { 'dressup.v1.muted': '0', 'story.v1.readAloud': '1' } });
  const cdp = await ctx.newCDPSession(page);
  await playStory(page, 'story-ice-castle');
  await page.waitForTimeout(500);
  const measure = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return page.evaluate(async () => {
      const T = window.__t15;
      const r0 = T.raf, d0 = T.draws, t0 = performance.now();
      await new Promise((r) => setTimeout(r, 1000));
      const secs = (performance.now() - t0) / 1000;
      return {
        rafPerSec: (T.raf - r0) / secs, drawsPerSec: (T.draws - d0) / secs, nodes: document.getElementsByTagName('*').length,
        audioCtx: T.audioCtx, intervals: T.intervals.size, heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
      };
    });
  };
  const m0 = await measure();
  const ids = STORIES.map((s) => s.id);
  for (let i = 0; i < 50; i++) {
    await page.locator('#btn-back').click();
    await page.locator(`.story-card[data-story="${ids[(i * 7) % ids.length]}"]`).click();
    if (i % 10 === 9) await page.waitForFunction(() => window.__story.state().loaded, null, { timeout: 20000 });
  }
  await page.waitForFunction(() => window.__story.state().loaded && window.__story.state().playing, null, { timeout: 20000 });
  await page.waitForTimeout(1500); // let the old lullabies finish fading
  const m1 = await measure();
  console.log('[t15] switch metrics before/after', m0, m1);
  assert.ok(m1.rafPerSec < m0.rafPerSec * 1.5 + 5, `rAF callbacks/s grew ${m0.rafPerSec} -> ${m1.rafPerSec}: duplicate loops`);
  const perFrame = (m) => m.drawsPerSec / Math.max(0.5, m.rafPerSec);
  assert.ok(perFrame(m1) < perFrame(m0) * 1.6 + 20, `film drawImage per frame grew ${perFrame(m0)} -> ${perFrame(m1)}`);
  // fx.js (click sounds) and the player each make one; switching must not add more
  assert.equal(m1.audioCtx, m0.audioCtx, 'no new AudioContext per story');
  assert.ok(m1.audioCtx <= 2, `${m1.audioCtx} AudioContexts`);
  assert.ok(m1.intervals <= m0.intervals + 1, `intervals ${m0.intervals} -> ${m1.intervals}: lullaby schedulers leak`);
  assert.ok(Math.abs(m1.nodes - m0.nodes) < 40, `DOM nodes ${m0.nodes} -> ${m1.nodes}`);
  if (m0.heap) assert.ok(m1.heap < m0.heap * 2 + 30e6, `heap ${Math.round(m0.heap / 1e6)}MB -> ${Math.round(m1.heap / 1e6)}MB`);
  const speech = await page.evaluate(() => ({ pending: speechSynthesis.pending, speak: window.__t15.speak, cancel: window.__t15.cancel }));
  assert.ok(speech.cancel >= speech.speak - 1, `speech queued without cancel: ${JSON.stringify(speech)}`);
  noErrors(page);
  await ctx.close();
});

test('tab hidden pauses the story (and it stays paused when visible again)', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-skating');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal((await state(page)).playing, false);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const s = await state(page);
  assert.equal(s.playing, false);
  assert.equal(await page.locator('#big-play').isVisible(), true, 'a big play button invites to continue');
  noErrors(page);
  await ctx.close();
});

test('end of story -> end panel -> watch again resets clock, beat, effects and caption', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-rainbow');
  const dur = (await state(page)).duration;
  await page.evaluate((d) => window.__story.seek(d + 0.2), dur);
  await page.locator('#btn-play').click(); // seek leaves "playing" as it was; make sure the clock runs
  if (!(await state(page)).playing) await page.locator('#btn-play').click();
  await page.waitForFunction(() => window.__story.state().ended, null, { timeout: 10000 });
  assert.equal(await page.locator('#end-panel').isVisible(), true);
  assert.equal(await page.locator('#big-play').isVisible(), false);
  await page.screenshot({ path: `${SHOTS}/end-panel.png` });
  await page.locator('#btn-replay').click();
  await page.waitForTimeout(150);
  const s = await state(page);
  assert.equal(s.ended, false);
  assert.equal(s.playing, true);
  assert.equal(s.beat, 0);
  assert.ok(s.time < 1);
  assert.equal(await page.locator('#end-panel').isVisible(), false);
  const story = STORIES.find((x) => x.id === 'story-rainbow');
  assert.deepEqual([...s.effects].sort(), [...story.beats[0].effects].sort());
  assert.match(await page.locator('#caption').innerText(), new RegExp(story.beats[0].text.split(' ')[0]));
  noErrors(page);
  await ctx.close();
});

test('frame rate reference (headless software rendering) and per-frame work', async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await playStory(page, 'story-fairy');
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const T = window.__t15; const r0 = T.raf, d0 = T.draws, t0 = performance.now();
    await new Promise((res) => setTimeout(res, 2000));
    const s = (performance.now() - t0) / 1000;
    return { fps: (T.raf - r0) / s, drawImagePerFrame: (T.draws - d0) / Math.max(1, T.raf - r0) };
  });
  console.log('[t15] fps (headless, reference only):', r.fps.toFixed(1), 'drawImage/frame:', r.drawImagePerFrame.toFixed(1));
  assert.ok(r.fps > 1, `fps ${r.fps}`); // reference only: 18-21 fps alone at 1280x720, far less when the machine is busy
  assert.ok(r.drawImagePerFrame < 200, `drawImage per frame ${r.drawImagePerFrame}`);
  // paused: the loop must not keep redrawing the film
  await page.locator('#btn-play').click();
  await page.waitForTimeout(300);
  const idle = await page.evaluate(async () => { const T = window.__t15; const d0 = T.draws; await new Promise((res) => setTimeout(res, 1000)); return T.draws - d0; });
  assert.ok(idle < 10, `film redrawn ${idle} times/s while paused`);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 5. correctness                                                       */
/* ------------------------------------------------------------------ */

test('every actor region exists on its page and its pivot sits on (or next to) the moving part', async () => {
  const { ctx, page } = await open();
  const bad = await page.evaluate(async (stories) => {
    const { PAGES } = await import('../color-me/js/pages.js');
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 600 600');
    svg.style.cssText = 'position:absolute;left:-9999px;width:600px;height:600px';
    document.body.appendChild(svg);
    const out = [];
    for (const s of stories) {
      const p = PAGES.find((x) => x.id === s.pageId);
      svg.innerHTML = p.regions;
      s.beats.forEach((b, bi) => (b.actors || []).forEach((a) => {
        const els = a.regions.map((id) => svg.querySelector(`[data-region="${CSS.escape(id)}"]`));
        const missing = a.regions.filter((id, i) => !els[i]);
        if (missing.length) { out.push(`${s.id} beat ${bi}: missing ${missing}`); return; }
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const el of els) { const r = el.getBoundingClientRect(), sr = svg.getBoundingClientRect(), bb = { x: r.x - sr.x, y: r.y - sr.y, width: r.width, height: r.height }; x0 = Math.min(x0, bb.x); y0 = Math.min(y0, bb.y); x1 = Math.max(x1, bb.x + bb.width); y1 = Math.max(y1, bb.y + bb.height); }
        const [px, py] = a.pivot;
        const dx = Math.max(x0 - px, 0, px - x1), dy = Math.max(y0 - py, 0, py - y1);
        if (Math.hypot(dx, dy) > 60) out.push(`${s.id} beat ${bi} [${a.regions}] ${a.move}: pivot ${a.pivot} is ${Math.round(Math.hypot(dx, dy))} units from bbox ${[x0, y0, x1, y1].map(Math.round)}`);
      }));
    }
    svg.remove();
    return out;
  }, STORIES);
  assert.deepEqual(bad, []);
  await ctx.close();
});

// The engine redraws actor regions ON TOP of the whole picture. A region that the page draws BEHIND other
// regions (a cape behind the body, a wing behind the fairy, ears behind a head...) then paints over them.
// This compares the page as drawn with the page with the actor's regions (fill + outline, as the engine bakes
// them) put on top, inside the actor's bounding box.
async function actorOcclusion(page) {
  return page.evaluate(async (stories) => {
    const { PAGES } = await import('../color-me/js/pages.js');
    const { SPECIAL_DEFS } = await import('../color-me/js/fills.js');
    const NS = 'http://www.w3.org/2000/svg';
    const load = (svg) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const raster = async (svg) => { const img = await load(svg); const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 300); g.drawImage(img, 0, 0, 300, 300); return g.getImageData(0, 0, 300, 300).data; };
    const out = [];
    const seen = new Set();
    for (const s of stories) {
      const p = PAGES.find((x) => x.id === s.pageId);
      const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}" viewBox="0 0 600 600">${p.regions}</svg>`, 'image/svg+xml');
      for (const el of doc.querySelectorAll('[data-region]')) { const f = p.sample[el.getAttribute('data-region')]; if (f) el.setAttribute('fill', f); }
      const regionsSvg = [...doc.documentElement.childNodes].map((n) => new XMLSerializer().serializeToString(n)).join('');
      const base = `<svg xmlns="${NS}" viewBox="0 0 600 600">${SPECIAL_DEFS}<g>${regionsSvg}</g><g fill="none">${p.lines}</g>`;
      const A = await raster(base + '</svg>');
      for (const [bi, b] of s.beats.entries()) for (const a of b.actors || []) {
        const key = s.id + a.regions.join('|');
        if (seen.has(key)) continue; seen.add(key);
        const top = a.regions.flatMap((id) => [...doc.querySelectorAll(`[data-region="${CSS.escape(id)}"]`)].map((e) => new XMLSerializer().serializeToString(e))).join('');
        const outline = top.replace(/\s(fill|fill-opacity|class)="[^"]*"/g, '').replace(/<(path|circle|ellipse|rect|polygon)\s/g, '<$1 fill="none" stroke="#3b2a4a" stroke-width="4.6" ');
        // exactly like engine-art buildActor(): fills, the page's lines clipped to the part, then a soft outline
        const plainTop = top.replace(/\s(fill|fill-opacity|class)="[^"]*"/g, '');
        const B = await raster(base + `<defs><clipPath id="t15-clip">${plainTop}</clipPath></defs><g>${top}</g><g fill="none" clip-path="url(#t15-clip)">${p.lines}</g><g opacity="0.92">${outline}</g></svg>`);
        // only count pixels that change a lot (not anti-aliasing of the same outline)
        let changed = 0, area = 0;
        const probe = document.createElementNS(NS, 'svg'); probe.setAttribute('viewBox', '0 0 600 600'); probe.style.cssText = 'position:absolute;left:-9999px;width:600px;height:600px';
        probe.innerHTML = top; document.body.appendChild(probe);
        const bb = probe.getBBox(); probe.remove();
        for (let y = Math.max(0, bb.y / 2 | 0); y < Math.min(300, (bb.y + bb.height) / 2); y++) for (let x = Math.max(0, bb.x / 2 | 0); x < Math.min(300, (bb.x + bb.width) / 2); x++) {
          const i = (y * 300 + x) * 4; area++;
          if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 90) changed++;
        }
        const pct = (100 * changed) / Math.max(1, area);
        if (pct > 12) out.push({ story: s.id, beat: bi, regions: a.regions.join(','), pct: Math.round(pct) });
      }
    }
    return out;
  }, STORIES);
}

test('actor overlays never paint over the parts of the picture that sit in front of them', { todo: 'BUG: engine-art buildActor()/player draw() put actor regions on top of the whole picture: a cape drawn behind the body covers the dress and legs, kitten ears cover the head outline, fairy wings cover the body...' }, async () => {
  const { ctx, page } = await open();
  const bad = await actorOcclusion(page);
  console.log('[t15] actors that cover the picture (% of their box changed):', bad);
  assert.deepEqual(bad, []);
  await ctx.close();
});

test('moving parts leave no "ghost" of themselves underneath (outline doubled when an actor moves)', { todo: 'BUG: the base picture still contains the actor regions, so when an actor rotates/scales its old outline and fill stay visible underneath (fairy wings, puppy and kitten ears, waving arms)' }, async () => {
  // Measure: with the actor at rest vs. at its largest motion, the base picture under the actor must not show
  // its original outline. We check the fairy's flapping wings: pixels of the original wing outline stay dark.
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await viaHash(page, 'story-fairy');
  const fairy = STORIES.find((s) => s.id === 'story-fairy');
  const bi = fairy.beats.findIndex((b) => (b.actors || []).some((a) => a.move === 'flap'));
  await seekBeat(page, bi, 0.5);
  await page.screenshot({ path: `${SHOTS}/ghost-fairy.png` });
  // the darker ink lines inside the wing box: count separate ink edges along a horizontal scan through the left wing
  const edges = await page.evaluate(() => {
    const c = document.getElementById('story-canvas'), g = c.getContext('2d', { willReadFrequently: true });
    const y = Math.round(c.height * 0.36), d = g.getImageData(0, y, Math.round(c.width * 0.5), 1).data;
    let n = 0, inInk = false;
    for (let x = 0; x < d.length / 4; x++) { const l = d[x * 4] + d[x * 4 + 1] + d[x * 4 + 2]; const ink = l < 200; if (ink && !inInk) n++; inInk = ink; }
    return n;
  });
  // one wing outline + one spot outline -> about 3-4 ink edges in the left half; doubled outlines give more
  assert.ok(edges <= 5, `${edges} ink edges across the left wing: outline doubled`);
  await ctx.close();
});

test('the child\'s special fills (rainbow, glitter, stripes, dots, hearts, stars) render in the film, not black/transparent', async () => {
  const page0 = PAGE_BY_ID['page-ball-gown'];
  const specials = ['rainbow', 'glitter', 'stripes', 'dots', 'hearts', 'stars'];
  const ids = regionsOf(page0);
  const fills = Object.fromEntries(ids.map((id, i) => [id, `url(#cm-${specials[i % specials.length]})`]));
  const { ctx, page } = await open({ storage: { 'colorme.v1.page-ball-gown': JSON.stringify(fills) } });
  // engine pipeline: every region's centre pixel in the built picture is opaque, not black, not white
  const res = await page.evaluate(async (fills) => {
    const art = await import('./js/engine-art.js');
    const { PAGES } = await import('../color-me/js/pages.js');
    const { SPECIAL_DEFS } = await import('../color-me/js/fills.js');
    const p = PAGES.find((x) => x.id === 'page-ball-gown');
    const pic = await art.buildPicture(p, fills, SPECIAL_DEFS, 600);
    const g = pic.day.getContext('2d', { willReadFrequently: true });
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 600 600'); svg.style.cssText = 'position:absolute;left:-9999px;width:600px;height:600px';
    svg.innerHTML = p.regions; document.body.appendChild(svg);
    const bad = [];
    for (const el of svg.querySelectorAll('[data-region]')) {
      const id = el.getAttribute('data-region'); if (id === 'bg') continue;
      const lb = el.getBBox(), cr = el.getBoundingClientRect(); if (cr.width < 24 || cr.height < 24) continue;
      const bb = lb; const M = el.getCTM();
      // find an interior point
      let pt = null;
      for (let k = 0; k < 40 && !pt; k++) { const x = bb.x + bb.width * (0.3 + 0.4 * ((k * 7) % 10) / 10), y = bb.y + bb.height * (0.3 + 0.4 * (k % 10) / 10); const P = svg.createSVGPoint(); P.x = x; P.y = y; if (el.isPointInFill(P)) { const Q = P.matrixTransform(M); pt = [Q.x, Q.y]; } }
      if (!pt || Math.min(pt[0], pt[1], 600 - pt[0], 600 - pt[1]) < 45) continue; // the picture's feathered edge fades on purpose
      const d = g.getImageData(Math.round(pt[0]) - 3, Math.round(pt[1]) - 3, 7, 7).data;
      let r = 0, gg = 0, b = 0, a = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; a += d[i + 3]; }
      const n = d.length / 4; r /= n; gg /= n; b /= n; a /= n;
      if (a < 200 || r + gg + b < 60) bad.push(`${id} ${fills[id]} -> rgba(${[r, gg, b, a].map(Math.round)})`);
    }
    svg.remove();
    return bad;
  }, fills);
  assert.deepEqual(res, []);
  await viaHash(page, 'story-ball-gown');
  await seekBeat(page, 0, 0.6);
  await page.screenshot({ path: `${SHOTS}/special-fills-film.png` });
  // the shelf thumbnail also uses them (defs in the document)
  await page.evaluate(() => { location.hash = ''; });
  await page.waitForFunction(() => window.__story.state().screen === 'shelf');
  await page.locator('.story-card[data-story="story-ball-gown"]').screenshot({ path: `${SHOTS}/special-fills-card.png` });
  noErrors(page);
  await ctx.close();
});

test('friend + outfit come from Dress-Up storage; captions use the friend\'s name; the outfit shows on the doll', async () => {
  const { ITEMS } = await import('../../public/dress-up/js/catalog.js');
  const dress = ITEMS.find((i) => i.category === 'dresses');
  const hat = ITEMS.find((i) => i.category === 'hats');
  const crop = async (page) => {
    await viaHash(page, 'story-ice-castle');
    await seekBeat(page, 2, 0.8);
    return page.evaluate(() => {
      const c = document.getElementById('story-canvas'), g = c.getContext('2d', { willReadFrequently: true });
      // the friend stands at left (x ~ 0.15 of the film), body between ~45% and ~85% of the height
      const d = g.getImageData(Math.round(c.width * 0.1), Math.round(c.height * 0.5), Math.round(c.width * 0.1), Math.round(c.height * 0.3)).data;
      let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4; return [r / n, gg / n, b / n];
    });
  };
  const a = await open({ storage: { 'dressup.v1.character': 'zoe' } });
  const plain = await crop(a.page);
  const s = await state(a.page);
  assert.equal(s.friend, 'Zoe');
  const story = STORIES.find((x) => x.id === 'story-ice-castle');
  const i = story.beats.findIndex((b) => b.text.includes('{friend}'));
  await seekBeat(a.page, i, 0.5);
  assert.match(await a.page.locator('#caption').innerText(), /\bZoe\b/);
  assert.doesNotMatch(await a.page.locator('#caption').innerText(), /\{friend\}/);
  await a.ctx.close();
  const b = await open({ storage: { 'dressup.v1.character': 'zoe', 'dressup.v1.current': JSON.stringify({ dresses: dress.id, hats: hat.id }) } });
  const dressed = await crop(b.page);
  await b.page.locator('#story-canvas').screenshot({ path: `${SHOTS}/friend-outfit.png` });
  const diff = plain.reduce((acc, v, k) => acc + Math.abs(v - dressed[k]), 0);
  assert.ok(diff > 6, `doll looks the same with and without the ${dress.name} (diff ${diff.toFixed(1)})`);
  noErrors(b.page);
  await b.ctx.close();
});

test('music and read-aloud honour the shared mute and the read-aloud toggle persists across reloads', async () => {
  const { ctx, page } = await open({ storage: { 'dressup.v1.muted': '1', 'story.v1.readAloud': '1' } });
  await playStory(page, 'story-unicorn');
  let s = await state(page);
  assert.equal(s.muted, true);
  assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true');
  const spoke = await page.evaluate(() => window.__t15.speak);
  assert.equal(spoke, 0, 'read-aloud must stay quiet while muted');
  await page.locator('#btn-sound').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '0');
  await page.locator('#btn-read').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('story.v1.readAloud')), '0');
  assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'false');
  await page.reload();
  await page.waitForFunction(() => window.__story);
  s = await state(page);
  assert.equal(s.readAloud, false);
  assert.equal(s.muted, false);
  assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'false');
  // mute changed in another tab (Dress-Up) is picked up live
  await page.evaluate(() => { localStorage.setItem('dressup.v1.muted', '1'); window.dispatchEvent(new StorageEvent('storage', { key: 'dressup.v1.muted', newValue: '1' })); });
  assert.equal((await state(page)).muted, true);
  noErrors(page);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 6. visual quality                                                     */
/* ------------------------------------------------------------------ */

test('framing: no beat cuts off the top of its subject or shows a mostly-empty frame (contact sheets in /tmp/story-t15)', { todo: 'POLISH: several close-ups crop heads (princess-cape beat 6, skating beat 4, mermaid beats 2 and 4, party-cake beat 3)' }, async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  const problems = [];
  for (const story of STORIES) {
    await viaHash(page, story.id);
    const p = PAGE_BY_ID[story.pageId];
    const res = await page.evaluate(async ({ n, regionsMarkup }) => {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 600 600'); svg.style.cssText = 'position:absolute;left:-9999px;width:600px;height:600px';
      svg.innerHTML = regionsMarkup; document.body.appendChild(svg);
      // the "subject" = everything that is not background: union bbox of non-bg regions
      let top = 1e9; for (const el of svg.querySelectorAll('[data-region]')) { if (/^(bg|ground|floor|grass|sky|water|snow|hill|sea|wall|cloud)/.test(el.getAttribute('data-region'))) continue; top = Math.min(top, el.getBoundingClientRect().y - svg.getBoundingClientRect().y); }
      svg.remove();
      const out = [];
      window.__story.seek(0);
      for (let i = 0; i < n; i++) {
        const b = window.__story.currentBeat();
        // visible page rows at zoom z, centred on cam.y: LH*z/660 px per unit -> 660/z units tall
        const half = 330 / b.camera.zoom / 1.03;
        out.push({ i, camTop: b.camera.y - half, subjectTop: top, zoom: b.camera.zoom });
        window.__story.seek(b.start + b.secs + 0.01);
      }
      return out;
    }, { n: story.beats.length, regionsMarkup: p.regions });
    for (const r of res) if (r.zoom > 1.3 && r.camTop > r.subjectTop + 40) problems.push(`${story.id} beat ${r.i}: zoom ${r.zoom}, frame top y=${Math.round(r.camTop)} below subject top y=${Math.round(r.subjectTop)}`);
  }
  console.log('[t15] framing:', problems);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('caption legibility: text on its box reaches 3:1 (large bold text) over the brightest sky and the snow', async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const worst = [];
  for (const id of ['story-ice-castle', 'story-skating', 'story-rainbow', 'story-fairy', 'story-mermaid']) {
    await viaHash(page, id);
    await seekBeat(page, 0, 0.2); // words not yet "said": the dimmest text colour
    await page.waitForTimeout(700);
    const m = await page.evaluate(() => {
      const el = document.getElementById('caption'), cs = getComputedStyle(el);
      const bg = cs.backgroundColor.match(/[\d.]+/g).map(Number), fg = getComputedStyle(el.querySelector('.w')).color.match(/[\d.]+/g).map(Number);
      const r = el.getBoundingClientRect();
      return { bg, fg, rect: [r.x, r.y, r.width, r.height], font: parseFloat(cs.fontSize), weight: +cs.fontWeight };
    });
    // brightest film pixel behind the caption box
    const shot = await page.screenshot({ clip: { x: m.rect[0], y: m.rect[1], width: m.rect[2], height: m.rect[3] } });
    // backdrop: assume the worst case white-ish film behind the translucent box when it overlays the film
    const behind = [255, 255, 255];
    const over = (c, b) => [0, 1, 2].map((k) => c[k] * (c[3] ?? 1) + b[k] * (1 - (c[3] ?? 1)));
    const boxCol = over(m.bg, behind), text = over(m.fg, boxCol);
    const L1 = lum(text), L2 = lum(boxCol);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    worst.push({ id, ratio: +ratio.toFixed(2), font: m.font, bytes: shot.length });
    assert.ok(m.font >= 16 && m.weight >= 700, `caption ${m.font}px/${m.weight}`);
  }
  console.log('[t15] caption contrast over white:', worst);
  for (const w of worst) assert.ok(w.ratio >= 3, `${w.id}: ${w.ratio}:1`);
  await ctx.close();
});

test('the child\'s colours stay visible at night: last-beat picture keeps at least half of its colourfulness', async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  const chroma = () => page.evaluate(() => {
    const c = document.getElementById('story-canvas'), g = c.getContext('2d', { willReadFrequently: true });
    const d = g.getImageData(Math.round(c.width * 0.3), Math.round(c.height * 0.1), Math.round(c.width * 0.4), Math.round(c.height * 0.7)).data;
    let s = 0, l = 0, n = 0; for (let i = 0; i < d.length; i += 16) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); s += mx - mn; l += mx; n++; }
    return { chroma: s / n, bright: l / n };
  });
  const out = [];
  for (const story of STORIES) {
    await viaHash(page, story.id);
    await seekBeat(page, 0, 0.6); const a = await chroma();
    await seekBeat(page, story.beats.length - 1, 0.85); const b = await chroma();
    out.push({ id: story.id, day: Math.round(a.chroma), night: Math.round(b.chroma), ratio: +(b.chroma / a.chroma).toFixed(2), bright: +(b.bright / a.bright).toFixed(2) });
  }
  console.log('[t15] colourfulness night/day:', out);
  for (const o of out) assert.ok(o.ratio >= 0.45, `${o.id}: night keeps ${o.ratio} of the colour`);
  await ctx.close();
});

test('letterboxing at odd sizes: 16:9 film inside the screen, no page scroll, no button overlaps another or the caption', async () => {
  for (const [w, h] of [[844, 390], [2560, 1440], [390, 844], [1024, 768], [700, 700], [1920, 600]]) {
    const { ctx, page } = await open({ width: w, height: h });
    await playStory(page, 'story-skating');
    await seekBeat(page, 1, 0.5);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/size-${w}x${h}.png` });
    const m = await page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
      const vis = (el) => !el.hidden && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';
      return {
        frame: r(document.getElementById('frame')),
        buttons: [...document.querySelectorAll('#player button.ctl, #btn-home')].filter(vis).map((b) => ({ id: b.id, ...r(b) })),
        caption: r(document.getElementById('caption')),
        scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      };
    });
    const label = `${w}x${h}`;
    assert.ok(Math.abs(m.frame.width / m.frame.height - 16 / 9) < 0.02, `${label} frame ${m.frame.width}x${m.frame.height}`);
    assert.ok(m.frame.x >= -1 && m.frame.y >= -1 && m.frame.x + m.frame.width <= w + 1 && m.frame.y + m.frame.height <= h + 1, `${label} frame off screen`);
    assert.ok(m.scroll[0] <= w && m.scroll[1] <= h, `${label} page scrolls ${m.scroll}`);
    for (const b of m.buttons) {
      assert.ok(b.width >= 63.5 && b.height >= 63.5, `${label} ${b.id} ${b.width}x${b.height}`);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5, `${label} ${b.id} off screen`);
      assert.ok(!rectsOverlap(b, m.caption), `${label}: caption overlaps ${b.id}`);
    }
    for (let i = 0; i < m.buttons.length; i++) for (let j = i + 1; j < m.buttons.length; j++) {
      assert.ok(!rectsOverlap(m.buttons[i], m.buttons[j]), `${label}: ${m.buttons[i].id} overlaps ${m.buttons[j].id}`);
    }
    noErrors(page, label);
    await ctx.close();
  }
});

test('360x640 (small Android portrait): the five top buttons fit and the film stays on screen', { todo: 'BUG: .controls needs 5 x 64px buttons + home-space + gaps (> 360px): the grid column grows to ~380px, the film is 380px wide (20px cut off) and the record button is clipped off the right edge (style.css .controls / .home-space)' }, async () => {
  const { ctx, page } = await open({ width: 360, height: 640 });
  await playStory(page, 'story-skating');
  const m = await page.evaluate(() => {
    const f = document.getElementById('frame').getBoundingClientRect();
    const b = [...document.querySelectorAll('#player button.ctl')].filter((x) => x.offsetParent).map((x) => [x.id, x.getBoundingClientRect().right]);
    return { frame: [f.left, f.right], buttons: b };
  });
  assert.ok(m.frame[0] >= 0 && m.frame[1] <= 360.5, `film ${m.frame}`);
  for (const [id, right] of m.buttons) assert.ok(right <= 360.5, `${id} ends at ${right}`);
  await ctx.close();
});

test('the caption stays inside the film area on short landscape phones (does not cover the play button)', async () => {
  const { ctx, page } = await open({ width: 844, height: 390 });
  await playStory(page, 'story-mermaid');
  await seekBeat(page, 2, 0.5);
  await page.waitForTimeout(700);
  const m = await page.evaluate(() => {
    const c = document.getElementById('caption').getBoundingClientRect(), f = document.getElementById('frame').getBoundingClientRect();
    return { c: [c.top, c.bottom, c.height], f: [f.top, f.bottom], share: (c.width * c.height) / (f.width * f.height) };
  });
  assert.ok(m.c[1] <= m.f[1] + 1, `caption bottom ${m.c[1]} below the film ${m.f[1]}`);
  assert.ok(m.share < 0.3, `caption covers ${Math.round(m.share * 100)}% of the film`);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 7. accessibility + reduced motion                                    */
/* ------------------------------------------------------------------ */

test('reduced motion: no camera travel inside a beat, doll fades instead of walking, CSS animations off', async () => {
  const { ctx, page } = await open({ reducedMotion: 'reduce' });
  await playStory(page, 'story-ice-castle');
  const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.big-play svg')).animationName);
  assert.equal(anim, 'none');
  // two frames 1.5 s apart in the same beat: picture area barely changes (effects aside)
  const b = await seekBeat(page, 2, 0.4);
  const snap = () => page.evaluate(() => { const c = document.getElementById('story-canvas'); return c.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(c.width * 0.45), Math.round(c.height * 0.3), 40, 40).data.join(','); });
  const a1 = await snap();
  await page.evaluate((t) => window.__story.seek(t), b.start + b.secs * 0.4 + 1.5);
  const a2 = await snap();
  const v1 = a1.split(',').map(Number), v2 = a2.split(',').map(Number);
  const diff = v1.reduce((s, v, i) => s + Math.abs(v - v2[i]), 0) / v1.length;
  assert.ok(diff < 12, `picture moved ${diff.toFixed(1)} per channel in 1.5 s with reduced motion`);
  noErrors(page);
  await ctx.close();
});

test('screen-reader basics: canvas labelled, caption live region, toggles expose pressed state', async () => {
  const { ctx, page } = await open();
  await playStory(page, 'story-ice-castle');
  assert.equal(await page.locator('#story-canvas').getAttribute('role'), 'img');
  assert.ok(await page.locator('#story-canvas').getAttribute('aria-label'));
  assert.equal(await page.locator('#caption').getAttribute('aria-live'), 'polite');
  for (const id of ['#btn-sound', '#btn-read', '#btn-play', '#btn-record']) assert.match(await page.locator(id).getAttribute('aria-pressed'), /^(true|false)$/, id);
  // the story-card names are the titles (not the thumbnail markup)
  const names = await page.evaluate(() => { location.hash = ''; return null; });
  await page.waitForFunction(() => window.__story.state().screen === 'shelf');
  const labels = await page.$$eval('.story-card', (els) => els.map((e) => e.getAttribute('aria-label')));
  assert.deepEqual(labels, STORIES.map((s) => s.title));
  void names;
  await ctx.close();
});

test('the sleepy moon at the end is a crescent (no stray ring) and does not sit under the end buttons', { todo: 'BUG (polish): drawEnding() fills two arcs with evenodd, so the part of the "bite" circle outside the moon is painted too: it reads as two overlapping circles/a ring; and the replay / more-stories buttons sit right on top of it' }, async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await playStory(page, 'story-rainbow');
  await page.evaluate(() => window.__story.seek(window.__story.state().duration + 3.6));
  await page.waitForTimeout(300);
  const px = await page.evaluate(() => {
    const c = document.getElementById('story-canvas'), k = c.width / 960;
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(542 * k), Math.round(222 * k), 1, 1).data;
    return [...d];
  });
  // outside the moon disc: must be night, not moon-yellow
  assert.ok(!(px[0] > 150 && px[1] > 110 && px[2] < 140), `moon-yellow outside the crescent: rgb(${px.slice(0, 3)})`);
  await ctx.close();
});
