// DRESS-UI: "pick your friend" and the home button, played on touch screens.
// Serves the whole public/ folder (like GitHub Pages) and opens /dress-up/, so the shared
// brand files at ../shared/ are part of the page too.
// Run: node --test --test-concurrency=1 tests/e2e/friends.e2e.js
// Screenshots go to /tmp/dressui-test (never the repo).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { CHARACTERS, DEFAULT_CHARACTER } from '../../public/dress-up/js/characters.js';
import { startServer, PUBLIC_DIR, VIEWPORTS, touchContext, tapEl, wornFlat } from './toddler-helpers.js';

const SITE_DIR = path.resolve(PUBLIC_DIR, '..');
const SHOTS = '/tmp/dressui-test';
let server, browser, gameUrl;

before(async () => {
  await mkdir(SHOTS, { recursive: true });
  server = await startServer(SITE_DIR);
  gameUrl = `${server.url}dress-up/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(viewport = VIEWPORTS.ipadMiniPortrait, { clear = true, init } = {}) {
  const ctx = await touchContext(browser, viewport);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page._errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page._errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) page._errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(gameUrl);
  if (clear) { await page.evaluate(() => localStorage.clear()); await page.reload(); }
  await page.waitForSelector('#app.is-ready');
  await page.waitForSelector('#tray .item');
  return { ctx, page };
}

/** The friend whose art is on the doll right now (compares #doll-body with each friend's body, parsed the same way). */
const friendOnDoll = (page) => page.evaluate(async () => {
  const { CHARACTERS } = await import('./js/characters.js');
  const norm = (html) => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = html; return g.innerHTML; };
  const body = document.querySelector('#doll-body').innerHTML;
  const back = document.querySelector('#doll-back').innerHTML;
  const hit = CHARACTERS.filter((c) => norm(c.body) === body && norm(c.back || '') === back);
  return hit.length === 1 ? hit[0].id : `none of them (${hit.length})`;
});

const pressed = (page) => page.evaluate(() => [...document.querySelectorAll('#friends .friend-btn[aria-pressed="true"]')].map((b) => b.dataset.character));

test('characters.js: at least 2 friends, unique ids, a valid default', () => {
  assert.ok(CHARACTERS.length >= 2);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, CHARACTERS.length);
  assert.ok(CHARACTERS.some((c) => c.id === DEFAULT_CHARACTER));
});

test('the picker shows every friend as a big round face; the default friend is on stage', async () => {
  const { ctx, page } = await open();
  try {
    const r = await page.evaluate(() => [...document.querySelectorAll('#friends .friend-btn')].map((b) => {
      const x = b.getBoundingClientRect();
      return { id: b.dataset.character, label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), w: x.width, h: x.height,
        on: x.left >= 0 && x.top >= 0 && x.right <= innerWidth && x.bottom <= innerHeight, face: !!b.querySelector('svg path, svg circle, svg ellipse') };
    }));
    assert.deepEqual(r.map((b) => b.id), CHARACTERS.map((c) => c.id));
    for (const b of r) {
      assert.equal(b.label, CHARACTERS.find((c) => c.id === b.id).name);
      assert.ok(b.w >= 63.5 && b.h >= 63.5, `${b.id} is ${b.w}x${b.h}`);
      assert.ok(b.on, `${b.id} on screen`);
      assert.ok(b.face, `${b.id} shows a face`);
    }
    assert.deepEqual(await pressed(page), [DEFAULT_CHARACTER]);
    assert.equal(await friendOnDoll(page), DEFAULT_CHARACTER);
    assert.deepEqual(page._errors, []);
  } finally { await ctx.close(); }
});

test('tapping a friend swaps the doll, keeps the outfit, and is remembered after a reload', async () => {
  const { ctx, page } = await open();
  try {
    await page.click('#btn-surprise');
    await page.waitForTimeout(900);
    const outfit = await wornFlat(page);
    assert.ok(outfit.dresses, 'dressed');
    const other = CHARACTERS.find((c) => c.id !== DEFAULT_CHARACTER);
    await tapEl(page, page.locator(`#friends .friend-btn[data-character="${other.id}"]`));
    assert.deepEqual(await pressed(page), [other.id]);
    await page.waitForTimeout(1100); // poof + twirl
    assert.equal(await friendOnDoll(page), other.id);
    assert.deepEqual(await wornFlat(page), outfit, 'the outfit stays on');
    assert.equal(await page.evaluate(() => localStorage.getItem('dressup.v1.character')), other.id);
    await page.screenshot({ path: `${SHOTS}/swapped.png` });
    // DOM contract still holds: back, body, then the slots
    const kids = await page.evaluate(() => [...document.querySelector('#doll').children].map((c) => c.id || c.dataset.slot));
    assert.deepEqual(kids.slice(0, 2), ['doll-back', 'doll-body']);
    await page.reload();
    await page.waitForSelector('#app.is-ready');
    assert.equal(await friendOnDoll(page), other.id);
    assert.deepEqual(await pressed(page), [other.id]);
    assert.deepEqual(await wornFlat(page), outfit);
    assert.deepEqual(page._errors, []);
  } finally { await ctx.close(); }
});

test('mashing the friend buttons ends on the last one tapped, with nothing broken', async () => {
  const { ctx, page } = await open(VIEWPORTS.phone);
  try {
    const order = [];
    for (let i = 0; i < 14; i++) {
      const c = CHARACTERS[(i * 7) % CHARACTERS.length];
      order.push(c.id);
      await tapEl(page, page.locator(`#friends .friend-btn[data-character="${c.id}"]`));
      await page.waitForTimeout(i % 3 === 0 ? 30 : 160);
    }
    await page.waitForTimeout(1200);
    const last = order.at(-1);
    assert.deepEqual(await pressed(page), [last]);
    assert.equal(await friendOnDoll(page), last);
    const tf = await page.evaluate(() => getComputedStyle(document.querySelector('.doll-frame')).transform);
    assert.ok(tf === 'none' || tf === 'matrix(1, 0, 0, 1, 0, 0)', `doll settles back (${tf})`);
    assert.deepEqual(page._errors, []);
  } finally { await ctx.close(); }
});

test('a saved look remembers its friend', async () => {
  const { ctx, page } = await open(VIEWPORTS.ipadLandscape);
  try {
    const a = CHARACTERS.find((c) => c.id !== DEFAULT_CHARACTER);
    await tapEl(page, page.locator(`#friends .friend-btn[data-character="${a.id}"]`));
    await page.waitForTimeout(900);
    await tapEl(page, page.locator('#tray .item').nth(3));
    await page.waitForTimeout(300);
    const outfit = await wornFlat(page);
    await tapEl(page, page.locator('#btn-save'));
    await page.waitForTimeout(1900);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dressup.v1.looks')));
    assert.equal(saved[0].character, a.id);
    await tapEl(page, page.locator(`#friends .friend-btn[data-character="${DEFAULT_CHARACTER}"]`));
    await tapEl(page, page.locator('#btn-reset'));
    await page.waitForTimeout(900);
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForSelector('#looks-panel[open] .look-wear');
    await tapEl(page, page.locator('.look-wear').first());
    await page.waitForTimeout(1100);
    assert.equal(await friendOnDoll(page), a.id);
    assert.deepEqual(await wornFlat(page), outfit);
    assert.deepEqual(page._errors, []);
  } finally { await ctx.close(); }
});

test('old saved looks (no friend) and a junk saved friend still load', async () => {
  const init = () => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dressup.v1.character', 'nobody-here');
    localStorage.setItem('dressup.v1.looks', JSON.stringify([{ id: 'old', worn: { dresses: 'dress-ice-queen' }, savedAt: '2026-01-01T00:00:00.000Z' }]));
  };
  const { ctx, page } = await open(VIEWPORTS.phone, { clear: false, init });
  try {
    assert.deepEqual(await pressed(page), [DEFAULT_CHARACTER]);
    assert.equal(await friendOnDoll(page), DEFAULT_CHARACTER);
    await tapEl(page, page.locator('#btn-looks'));
    await page.waitForSelector('#looks-panel[open] .look-wear');
    await tapEl(page, page.locator('.look-wear').first());
    await page.waitForTimeout(700);
    assert.deepEqual(await wornFlat(page), { dresses: 'dress-ice-queen' });
    assert.equal(await friendOnDoll(page), DEFAULT_CHARACTER);
    assert.deepEqual(page._errors, []);
  } finally { await ctx.close(); }
});

for (const [name, vp] of Object.entries({ ...VIEWPORTS, smallPhone: { width: 360, height: 640 }, desktop: { width: 1440, height: 900 } })) {
  test(`[${name}] home button and friends fit: big, on screen, home comes first`, async () => {
    const { ctx, page } = await open(vp);
    try {
      const r = await page.evaluate(() => {
        const box = (el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, on: b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 }; };
        const home = document.querySelector('#btn-home');
        const first = document.querySelector('.topbar button');
        return { home: box(home), homeFirst: first === home, cls: home.classList.contains('home-btn'), label: home.getAttribute('aria-label'),
          friends: [...document.querySelectorAll('.friend-btn')].map(box), links: document.querySelectorAll('a[href]').length,
          scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, innerWidth, innerHeight] };
      });
      assert.ok(r.homeFirst && r.cls && r.label === 'Home');
      assert.ok(r.home.w >= 63.5 && r.home.h >= 63.5 && r.home.on, `home ${JSON.stringify(r.home)}`);
      for (const f of r.friends) assert.ok(f.w >= 63.5 && f.h >= 63.5 && f.on, `friend ${JSON.stringify(f)}`);
      assert.equal(r.links, 0);
      assert.ok(r.scroll[0] <= r.scroll[2] && r.scroll[1] <= r.scroll[3], `no page scroll ${r.scroll}`);
      await page.screenshot({ path: `${SHOTS}/fit-${name}.png` });
      assert.deepEqual(page._errors, []);
    } finally { await ctx.close(); }
  });
}

test('the home button goes back to the games picker', async () => {
  const { ctx, page } = await open(VIEWPORTS.phone);
  try {
    await Promise.all([page.waitForURL(server.url), tapEl(page, page.locator('#btn-home'))]);
    assert.equal(page.url(), server.url);
  } finally { await ctx.close(); }
});
