// STORY-ENGINE: browser tests for Story Time (public/story). node:test + Playwright.
// Starts its own static server for public/ on a random port. Screenshots go to /tmp/story-e2e.
// Uses the read-only helper window.__story = { state(), seek(secs), currentBeat(), storyIds() } so no test waits a full story.
// Run: node --test --test-concurrency=1 "tests/e2e/story.e2e.js"
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from '../../public/color-me/js/pages.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const SHOTS = '/tmp/story-e2e';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.webm': 'video/webm', '.mp4': 'video/mp4',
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

const SIZES = [[390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900]];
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

/** A fresh context with the given localStorage; errors collected in page._errors. */
async function open({ width = 1024, height = 768, storage = {}, hash = '', touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript((items) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
  }, { 'dressup.v1.muted': '1', 'story.v1.readAloud': '0', ...storage });
  const page = await ctx.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(GAME + hash);
  await page.waitForFunction(() => window.__story && typeof window.__story.state === 'function');
  return { ctx, page };
}
const noErrors = (page, label = '') => assert.deepEqual(page._errors, [], `${label} console/page errors`);

async function playStory(page, id) {
  await page.locator(`.story-card[data-story="${id}"]`).click();
  await page.waitForFunction((sid) => { const s = window.__story.state(); return s.storyId === sid && s.loaded; }, id, { timeout: 20000 });
}

/** Samples the film canvas: { distinct colours, green pixels, mean brightness }. */
function sampleCanvas(page) {
  return page.evaluate(() => {
    const c = document.getElementById('story-canvas');
    const g = c.getContext('2d');
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const colours = new Set();
    let green = 0, sum = 0, n = 0;
    const step = Math.max(1, Math.floor(c.width / 160));
    for (let y = 0; y < c.height; y += step) {
      for (let x = 0; x < c.width; x += step) {
        const i = (y * c.width + x) * 4;
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        colours.add((r >> 3) << 10 | (gg >> 3) << 5 | (b >> 3));
        if (gg > 150 && r < 100 && b < 110 && gg - r > 90) green++;
        sum += r + gg + b; n++;
      }
    }
    return { distinct: colours.size, green, mean: sum / n / 3, w: c.width, h: c.height };
  });
}

/* ------------------------------------------------------------------ */

test('the shelf lists 15 stories, one per Color Me page, with thumbnails and a moon badge', async () => {
  const { ctx, page } = await open();
  const cards = page.locator('.story-card');
  assert.equal(await cards.count(), 15);
  const ids = await page.evaluate(() => window.__story.storyIds());
  assert.equal(ids.length, 15);
  assert.deepEqual(await cards.evaluateAll((els) => els.map((e) => e.dataset.story)), ids);
  const pageIds = await page.evaluate(() => window.__story.stories().map((s) => s.pageId));
  const order = PAGES.map((p) => p.id).filter((id) => pageIds.includes(id));
  assert.deepEqual(pageIds, order, 'same order as Color Me');
  assert.equal(new Set(pageIds).size, 15, 'one story per page');
  assert.equal(await page.locator('.story-card .card-pic svg [data-region]').count() > 15 * 5, true, 'thumbnails drawn from the pages');
  assert.equal(await page.locator('.story-card .badge').count(), 15);
  assert.equal(await page.locator('#btn-movies').isVisible(), true, 'My Movies button');
  assert.equal(await page.title(), 'Story Time · Pulijala Games');
  assert.equal(await page.locator('a[href]').count(), 0, 'no links in the page');
  assert.equal(await page.locator('input, textarea, [contenteditable="true"]').count(), 0, 'no text inputs');
  await page.screenshot({ path: `${SHOTS}/shelf.png` });
  noErrors(page, 'shelf');
  await ctx.close();
});

test('the shelf thumbnail and the film use the child\'s own colours', async () => {
  const page0 = PAGES.find((p) => p.id === 'page-ice-castle'); // the ice castle story
  const green = Object.fromEntries((page0.regions.match(/data-region="([^"]+)"/g) || [])
    .map((m) => m.slice(13, -1)).filter((id) => id !== 'bg').map((id) => [id, '#00ff00']));
  const { ctx, page } = await open({ storage: { [`colorme.v1.${page0.id}`]: JSON.stringify(green) } });
  const story = (await page.evaluate(() => window.__story.stories())).find((s) => s.pageId === page0.id);
  const thumbFills = await page.locator(`.story-card[data-story="${story.id}"] [data-region]`).evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
  assert.ok(thumbFills.includes('#00ff00'), 'thumbnail uses the saved colour');
  await playStory(page, story.id);
  await page.evaluate(() => window.__story.seek(2));
  const s = await sampleCanvas(page);
  assert.ok(s.green > 200, `green pixels of the child's colouring in the film (got ${s.green})`);
  await page.screenshot({ path: `${SHOTS}/green.png` });
  // control: without the child's colours there is no pure green
  const other = (await page.evaluate(() => window.__story.stories())).find((x) => x.pageId === 'page-ball-gown');
  await page.locator('#btn-back').click();
  await playStory(page, other.id);
  await page.evaluate(() => window.__story.seek(2));
  const c = await sampleCanvas(page);
  assert.ok(c.green < s.green / 10, `no green in an uncoloured story (got ${c.green})`);
  noErrors(page, 'colours');
  await ctx.close();
});

test('every story plays: each beat renders a rich, non-blank frame with the friend\'s name in the words', async () => {
  const { ctx, page } = await open({ width: 1280, height: 720, storage: { 'dressup.v1.character': 'zoe', 'dressup.v1.current': JSON.stringify({ dresses: 'dress-ice-queen' }) } });
  const stories = await page.evaluate(() => window.__story.stories());
  assert.equal(stories.length, 15);
  let named = 0;
  for (const st of stories) {
    await playStory(page, st.id);
    const info = await page.evaluate(() => window.__story.state());
    assert.equal(info.hasPicture, true, `${st.id} picture rendered`);
    assert.equal(info.hasDoll, true, `${st.id} doll rendered`);
    assert.equal(info.placeholder, false, `${st.id} uses the real script`);
    assert.ok(info.duration >= 55 && info.duration <= 95, `${st.id} is 60-90 s (${info.duration})`);
    for (let i = 0; i < st.beats; i++) {
      // jump into the middle of beat i
      const ok = await page.evaluate((i) => {
        const s = window.__story;
        let t = 0, n = 0;
        // walk the beats by seeking to their starts
        s.seek(0);
        while (n < i) { const b = s.currentBeat(); t = b.start + b.secs; s.seek(t + 0.01); n++; }
        const b = s.currentBeat();
        s.seek(b.start + b.secs * 0.6);
        return s.currentBeat().index === i;
      }, i);
      assert.ok(ok, `${st.id} beat ${i} reachable`);
      const cur = await page.evaluate(() => window.__story.currentBeat());
      assert.ok(!/\{friend\}/.test(cur.text), 'no raw {friend} placeholder');
      const caption = (await page.locator('#caption').textContent()).replace(/\s+/g, ' ').trim();
      assert.equal(caption, cur.text.replace(/\s+/g, ' ').trim(), 'caption shows the beat text');
      if (/Zoe/.test(caption)) named++;
      const px = await sampleCanvas(page);
      assert.ok(px.distinct > 40, `${st.id} beat ${i} not blank (${px.distinct} colours)`);
      assert.ok(px.mean > 8, `${st.id} beat ${i} not black (mean ${px.mean.toFixed(1)})`);
      if (i === 1 || i === st.beats - 1) await page.screenshot({ path: `${SHOTS}/${st.id}-beat${i}.png` });
    }
    // the last beat is the goodnight: the film ends dimmer than it starts
    const end = await page.evaluate(() => { const s = window.__story; s.seek(s.state().duration - 0.5); return s.currentBeat(); });
    assert.equal(end.doll && end.doll.move, 'sleep', `${st.id} ends with the friend asleep`);
    await page.locator('#btn-back').click();
    await page.waitForFunction(() => window.__story.state().screen === 'shelf');
  }
  assert.ok(named >= 15, `the friend's name (Zoe) appears in the captions (${named} beats)`);
  noErrors(page, 'all stories');
  await ctx.close();
});

test('a story plays on its own: time advances, beats change, play/pause works', async () => {
  const { ctx, page } = await open();
  const id = (await page.evaluate(() => window.__story.storyIds()))[4];
  await playStory(page, id);
  const t0 = await page.evaluate(() => window.__story.state().time);
  await page.waitForTimeout(1200);
  const s1 = await page.evaluate(() => window.__story.state());
  assert.equal(s1.playing, true);
  assert.ok(s1.time > t0 + 0.6, 'the story clock runs');
  const b = await page.evaluate(() => window.__story.currentBeat());
  await page.evaluate((t) => window.__story.seek(t), b.start + b.secs - 0.3);
  await page.waitForFunction((i) => window.__story.state().beat === i + 1, b.index, { timeout: 4000 });
  await page.locator('#btn-play').click();
  assert.equal(await page.evaluate(() => window.__story.state().playing), false, 'paused');
  assert.equal(await page.locator('#big-play').isVisible(), true, 'big play shows when paused');
  await page.locator('#big-play').click();
  assert.equal(await page.evaluate(() => window.__story.state().playing), true, 'playing again');
  // the end: fade to sleep, then the end buttons
  await page.evaluate(() => window.__story.seek(window.__story.state().duration + 3.3));
  await page.waitForSelector('#end-panel:not([hidden])', { timeout: 4000 });
  assert.equal(await page.locator('#btn-replay').isVisible(), true);
  noErrors(page, 'playback');
  await ctx.close();
});

test('#play=<storyId> opens the story straight away (Color Me link)', async () => {
  const { ctx, page } = await open({ hash: '#play=story-unicorn' });
  await page.waitForFunction(() => window.__story.state().loaded, null, { timeout: 15000 });
  const s = await page.evaluate(() => window.__story.state());
  assert.equal(s.screen, 'player');
  assert.equal(s.storyId, 'story-unicorn');
  assert.equal(await page.locator('#big-play').isVisible(), true, 'waits for a tap to start (sound needs a gesture)');
  await page.locator('#big-play').click();
  assert.equal(await page.evaluate(() => window.__story.state().playing), true);
  await page.locator('#btn-back').click();
  assert.equal(await page.evaluate(() => window.__story.state().screen), 'shelf');
  assert.equal(await page.evaluate(() => location.hash), '');
  noErrors(page, 'hash');
  await ctx.close();
});

test('sound and read-aloud toggles are shared and remembered', async () => {
  const { ctx, page } = await open({ storage: { 'dressup.v1.muted': '0', 'story.v1.readAloud': '1' } });
  await playStory(page, 'story-rainbow');
  assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'false');
  await page.locator('#btn-sound').click();
  assert.equal(await page.locator('#btn-sound').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.muted')), '1', 'shared mute key');
  if (await page.locator('#btn-read').isVisible()) {
    assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'true');
    await page.locator('#btn-read').click();
    assert.equal(await page.locator('#btn-read').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => localStorage.getItem('story.v1.readAloud')), '0');
  }
  noErrors(page, 'toggles');
  await ctx.close();
});

test('make a movie: records a non-empty video into IndexedDB and lists it in My Movies', async () => {
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await playStory(page, 'story-ice-castle');
  assert.equal(await page.locator('#btn-record').isVisible(), true, 'record button available');
  await page.locator('#btn-record').click();
  assert.equal(await page.evaluate(() => window.__story.state().recording), true);
  assert.deepEqual(await page.evaluate(() => { const c = document.getElementById('story-canvas'); return [c.width, c.height]; }), [960, 540], 'records at 960x540');
  await page.waitForTimeout(3000);
  await page.locator('#btn-record').click();
  await page.waitForFunction(() => window.__story.state().lastSaved, null, { timeout: 10000 });
  const rec = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('pulijala-story');
    req.onsuccess = () => {
      const all = req.result.transaction('movies').objectStore('movies').getAll();
      all.onsuccess = () => resolve(all.result.map((m) => ({ id: m.id, storyId: m.storyId, title: m.title, size: m.blob && m.blob.size,
        mime: m.mime, thumb: String(m.thumb).slice(0, 22), snapshot: !!m.snapshot && typeof m.snapshot.fills === 'object' && !!m.snapshot.friend })));
    };
  }));
  assert.equal(rec.length, 1);
  assert.equal(rec[0].storyId, 'story-ice-castle');
  assert.ok(rec[0].size > 1000, `non-empty blob (${rec[0].size} bytes)`);
  assert.match(rec[0].mime, /^video\//);
  assert.equal(rec[0].thumb, 'data:image/png;base64,');
  assert.equal(rec[0].snapshot, true);
  await page.locator('#btn-back').click();
  await page.locator('#btn-movies').click();
  await page.waitForSelector('.movie-card');
  assert.equal(await page.locator('.movie-card').count(), 1);
  await page.screenshot({ path: `${SHOTS}/movies.png` });
  await page.locator('.movie-card').first().click();
  await page.waitForFunction(() => { const v = document.getElementById('movie-video'); return v && v.src.startsWith('blob:'); });
  assert.equal(await page.locator('#btn-movie-save').isVisible(), true, 'grown-up save button');
  const dl = page.waitForEvent('download', { timeout: 5000 });
  await page.locator('#btn-movie-save').click();
  const file = await dl;
  assert.match(file.suggestedFilename(), /\.(webm|mp4)$/);
  await page.locator('#btn-movie-close').click();
  await page.waitForSelector('#movies:not([hidden])');
  noErrors(page, 'recording');
  await ctx.close();
});

test('fits every screen: no page scroll, buttons at least 64px, nothing off screen', async () => {
  for (const [w, h] of SIZES) {
    const { ctx, page } = await open({ width: w, height: h, touch: w < 900 });
    const check = async (label) => {
      const r = await page.evaluate(() => {
        const se = document.scrollingElement;
        const btns = [...document.querySelectorAll('button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden' && !b.closest('[hidden]');
        }).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || b.className, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
        return { sw: se.scrollWidth, sh: se.scrollHeight, iw: innerWidth, ih: innerHeight, btns, scrollY };
      });
      assert.ok(r.sw <= r.iw && r.sh <= r.ih, `${label} ${w}x${h}: no page scroll (${r.sw}x${r.sh})`);
      for (const b of r.btns) {
        if (/card/.test(b.id)) continue;
        assert.ok(b.w >= 64 && b.h >= 64, `${label} ${w}x${h}: ${b.id} is ${b.w}x${b.h}`);
        assert.ok(b.l >= -1 && b.t >= -1 && b.r <= w + 1 && b.b <= h + 1, `${label} ${w}x${h}: ${b.id} on screen`);
      }
    };
    await check('shelf');
    await playStory(page, 'story-fairy');
    await page.evaluate(() => window.__story.seek(30));
    const c = await page.evaluate(() => { const r = document.getElementById('story-canvas').getBoundingClientRect(); return { w: r.width, h: r.height, ta: getComputedStyle(document.getElementById('story-canvas')).touchAction }; });
    assert.ok(Math.abs(c.w / c.h - 16 / 9) < 0.02, `16:9 film (${c.w}x${c.h})`);
    assert.equal(c.ta, 'none');
    await check('player');
    await page.screenshot({ path: `${SHOTS}/player-${w}x${h}.png` });
    await page.locator('#btn-back').click();
    await page.locator('#btn-movies').click();
    await check('movies');
    noErrors(page, `${w}x${h}`);
    await ctx.close();
  }
});
