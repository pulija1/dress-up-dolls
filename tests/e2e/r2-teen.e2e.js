// TEST-15, round 2 ("sharp 15-year-old"): the Pulijala Games hub, Dress-Up friends and Color Me, plus
// cross-game behaviour. Serves the WHOLE public/ folder from its own node:http server on a random port.
//
//   node --test --test-concurrency=1 "tests/e2e/*.e2e.js"
//
// Known bugs keep their test with { todo: "BUG: ..." } so the suite stays green until they are fixed.
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, normalize, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
const SHOTS = "/tmp/r2t15";
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png",
  ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8",
};
const CATS = ["dresses", "hats", "glasses", "necklaces", "shoes", "bags"];
const SPECIAL_IDS = ["cm-rainbow", "cm-glitter", "cm-stripes", "cm-dots", "cm-hearts", "cm-stars", "cm-sample-mask"];

let server, base, browser;

function startServer() {
  return new Promise((resolve) => {
    const s = http.createServer(async (req, res) => {
      try {
        let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
        if (p.endsWith("/")) p += "index.html";
        const file = normalize(join(PUBLIC, p));
        if (!file.startsWith(PUBLIC + sep)) throw new Error("outside");
        const body = await readFile(file);
        res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
        res.end(body);
      } catch {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("not found");
      }
    });
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
}

before(async () => {
  await mkdir(SHOTS, { recursive: true });
  server = await startServer();
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.close(r) : r()));
});

/* ------------------------------------------------------------------ helpers */

/** New context + page with error, 4xx/5xx and failed-request capture. */
async function open(opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1366, height: 768 },
    reducedMotion: opts.reducedMotion || "no-preference",
    isMobile: !!opts.isMobile, hasTouch: !!opts.hasTouch,
  });
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on("dialog", (d) => { errors.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });
  return { page, ctx, errors, close: () => ctx.close() };
}

const gotoHub = async (page) => { await page.goto(base); await page.waitForSelector("#picker.go", { timeout: 5000 }); };
const gotoDress = async (page) => { await page.goto(base + "dress-up/"); await page.waitForSelector(".app.is-ready"); };
const gotoColor = async (page) => { await page.goto(base + "color-me/"); await page.waitForSelector("#app.is-ready"); };

/** Dress-Up: state that must always agree. */
const duState = (page) => page.evaluate(() => {
  const app = document.getElementById("app");
  const pressed = [...document.querySelectorAll(".friend-btn")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.character);
  const bodyId = document.querySelector("#doll-body [id]")?.id || "";
  const worn = {};
  document.querySelectorAll("#doll .worn-item").forEach((g) => { worn[g.dataset.category] = g.dataset.itemId; });
  const trayBad = [...document.querySelectorAll("#tray .item")].filter((el) => {
    const on = worn[el.dataset.category] === el.dataset.itemId;
    return el.classList.contains("is-worn") !== on || el.getAttribute("aria-pressed") !== String(on);
  }).map((el) => el.dataset.itemId);
  const catBad = [...document.querySelectorAll(".cat-btn")].filter((b) => b.getAttribute("aria-pressed") !== String(b.classList.contains("is-selected"))).length;
  const catPressed = [...document.querySelectorAll(".cat-btn")].filter((b) => b.getAttribute("aria-pressed") === "true").length;
  return {
    ch: app.dataset.character, pressed, label: document.getElementById("doll").getAttribute("aria-label"),
    bodyPrefix: bodyId.split("-")[0], stored: localStorage.getItem("dressup.v1.character"), worn, trayBad, catBad, catPressed,
  };
});
const NAME = { rosie: "Rosie", maya: "Maya", zoe: "Zoe" };
const BODY_PREFIX = { rosie: "doll", maya: "maya", zoe: "zoe" };
function assertFriend(st, id) {
  assert.equal(st.ch, id, "app data-character");
  assert.deepEqual(st.pressed, [id], "exactly one friend aria-pressed");
  assert.equal(st.label, NAME[id], "doll aria-label");
  assert.equal(st.bodyPrefix, BODY_PREFIX[id], "painted body belongs to the friend");
  assert.deepEqual(st.trayBad, [], "tray is-worn/aria-pressed match the doll");
  assert.equal(st.catBad, 0);
  assert.equal(st.catPressed, 1);
}

/** RGB of the screen pixel at (x, y). */
async function pixel(page, x, y) {
  const buf = await page.screenshot({ clip: { x: Math.round(x) - 1, y: Math.round(y) - 1, width: 3, height: 3 } });
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const d = g.getImageData(1, 1, 1, 1).data; return [d[0], d[1], d[2]];
  }, buf.toString("base64"));
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Color Me: { regionId: fill } of the open page. */
const cmFills = (page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll("#page .regions [data-region]")].map((e) => [e.dataset.region, e.getAttribute("fill")])));
const coloured = (f) => Object.values(f).filter((v) => v && v !== "#fff" && v !== "#ffffff").length;
/** One clickable screen point per region of the open page: [[id, x, y], ...] */
const regionPoints = (page) => page.evaluate(() => {
  const out = []; const seen = new Set();
  for (const el of document.querySelectorAll("#page .regions [data-region]")) {
    if (seen.has(el.dataset.region)) continue;
    const b = el.getBoundingClientRect();
    for (let i = 0; i < 12 && !seen.has(el.dataset.region); i++) for (let j = 0; j < 12 && !seen.has(el.dataset.region); j++) {
      const x = b.left + b.width * (i + 0.5) / 12, y = b.top + b.height * (j + 0.5) / 12;
      const h = document.elementFromPoint(x, y);
      if (h && h.closest("[data-region]") === el) { seen.add(el.dataset.region); out.push([el.dataset.region, x, y]); }
    }
  }
  return out;
});
const undoEmpty = (page) => page.evaluate(() => document.getElementById("btn-undo").classList.contains("is-empty"));

/** Generic audit of the current screen. */
const audit = (page) => page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const modal = document.querySelector("dialog[open]");
  const buttons = [...(modal || document).querySelectorAll("button")].filter(vis);
  const noName = [...document.querySelectorAll("button, [role=button], a[href], input")]
    .filter((e) => !((e.getAttribute("aria-label") || "").trim() || e.textContent.trim() || e.getAttribute("title")))
    .map((e) => e.outerHTML.slice(0, 80));
  const ids = {};
  document.querySelectorAll("[id]").forEach((e) => { if (!e.closest("svg")) ids[e.id] = (ids[e.id] || 0) + 1; });
  const dupIds = Object.entries(ids).filter(([, v]) => v > 1).map(([k]) => k);
  const scrollers = ".tray, #tray, .palette-wrap, .gallery-scroll, .looks-grid";
  const fixed = buttons.filter((e) => !e.closest(scrollers));
  const off = fixed.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1; })
    .map((e) => e.id || e.dataset.character || e.dataset.category || e.className);
  const overlaps = [];
  for (let i = 0; i < fixed.length; i++) for (let j = i + 1; j < fixed.length; j++) {
    const a = fixed[i].getBoundingClientRect(), b = fixed[j].getBoundingClientRect();
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 8 && oy > 8) overlaps.push(`${fixed[i].id || fixed[i].className}~${fixed[j].id || fixed[j].className}`);
  }
  const pageScroll = document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1;
  return { noName, dupIds, off, overlaps, pageScroll };
});

/* ================================================================== HUB */

describe("hub", () => {
  test("keyboard only: Tab skips the splash and reaches both games in order; Enter opens Dress-Up", async () => {
    const { page, errors, close } = await open();
    try {
      await page.goto(base);
      await page.waitForSelector(".splash");
      await page.keyboard.press("Tab");
      await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 1500 });
      assert.equal(await page.evaluate(() => document.activeElement.dataset.game), "dress-up");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.dataset.game), "color-me");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await page.waitForURL(/\/dress-up\/$/, { timeout: 3000 });
      await page.waitForSelector(".app.is-ready");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("Space on the focused Color Me bubble opens Color Me", async () => {
    const { page, errors, close } = await open();
    try {
      await page.goto(base);
      await page.keyboard.press("Escape"); // any key skips
      await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 1500 });
      await page.focus('.game[data-game="color-me"]');
      await page.keyboard.press("Space");
      await page.waitForURL(/\/color-me\/$/, { timeout: 3000 });
      await page.waitForSelector("#app.is-ready");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("splash ends by itself within 2.5 s, is skippable by tap, and is not replayed in the same session", async () => {
    const { page, errors, close } = await open();
    try {
      const t0 = Date.now();
      await page.goto(base);
      await page.waitForSelector(".splash");
      await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 3500 });
      assert.ok(Date.now() - t0 < 3200, "splash gone in time");
      await page.reload();
      await page.waitForSelector("#picker.go");
      assert.equal(await page.evaluate(() => !!document.querySelector(".splash")), false, "no splash on reload");
      // fresh session: tap skips at once
      const fresh = await open();
      try {
        await fresh.page.goto(base);
        await fresh.page.waitForSelector(".splash");
        await fresh.page.mouse.click(683, 384);
        await fresh.page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 800 });
        assert.equal(fresh.page.url(), base, "tap on the splash must not also open a game");
        assert.deepEqual(fresh.errors, []);
      } finally { await fresh.close(); }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("sessionStorage throwing: no errors, splash plays once and the picker appears", async () => {
    const { page, errors, close } = await open({
      init: () => { Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); },
    });
    try {
      await page.goto(base);
      await page.waitForSelector(".splash");
      await page.waitForSelector("#picker.go", { timeout: 3500 });
      await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 3500 });
      await page.click('.game[data-game="dress-up"]');
      await page.waitForURL(/dress-up/);
      await page.waitForSelector(".app.is-ready");
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.waitForSelector("#picker.go");
      assert.equal(await page.evaluate(() => !!document.querySelector(".splash")), false, "coming back from a game skips the splash");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("Back/Forward between hub and games: bubbles never stay pressed/popping, picker visible", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoHub(page);
      for (const game of ["dress-up", "color-me"]) {
        await page.click(`.game[data-game="${game}"]`);
        await page.waitForURL(new RegExp(game));
        await page.goBack();
        await page.waitForSelector("#picker.go");
        const st = await page.evaluate(() => ({
          stuck: document.querySelectorAll(".game.is-pressed, .game.is-popping").length,
          leftovers: document.querySelectorAll(".splash, .burst").length,
          opacity: [...document.querySelectorAll(".game .bubble")].map((b) => +getComputedStyle(b).opacity),
        }));
        assert.equal(st.stuck, 0);
        assert.equal(st.leftovers, 0);
        await page.waitForFunction(() => [...document.querySelectorAll(".game .bubble")].every((b) => +getComputedStyle(b).opacity > 0.9), null, { timeout: 2000 });
        await page.goForward();
        await page.waitForURL(new RegExp(game));
        await page.goBack();
        await page.waitForSelector("#picker.go");
      }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  for (const [w, h] of [[2560, 1440], [844, 390], [390, 844], [1366, 768]]) {
    test(`layout ${w}x${h}: both bubbles fully visible, apart, under the logo, no page scroll`, async () => {
      const { page, errors, close } = await open({ viewport: { width: w, height: h } });
      try {
        await gotoHub(page);
        await page.waitForTimeout(900); // entrance animation
        const r = await page.evaluate(() => {
          const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width }; };
          return { logo: box(document.querySelector("#hub-logo svg")), games: [...document.querySelectorAll(".game .bubble")].map(box), names: [...document.querySelectorAll(".game .name")].map(box) };
        });
        for (const g of [...r.games, ...r.names]) {
          assert.ok(g.l >= 0 && g.t >= 0 && g.r <= w && g.b <= h, `inside viewport ${JSON.stringify(g)}`);
        }
        const [a, b] = r.games;
        assert.ok(a.r <= b.l || a.b <= b.t, "bubbles do not overlap");
        assert.ok(r.logo.b <= Math.min(a.t, b.t) + 12, "logo above bubbles");
        assert.ok(a.w >= 120, "bubbles are big");
        const au = await audit(page);
        assert.equal(au.pageScroll, false);
        assert.deepEqual(au.noName, []);
        await page.screenshot({ path: `${SHOTS}/hub-${w}x${h}.png` });
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }
});

/* ================================================================== DRESS-UP */

describe("dress-up friends", () => {
  test("friend picker by keyboard: Tab to a face, Enter/Space selects, aria-pressed and storage follow", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoDress(page);
      assertFriend(await duState(page), "rosie");
      await page.focus("#friend-rosie");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.dataset.character), "maya");
      await page.keyboard.press("Enter");
      assertFriend(await duState(page), "maya");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      const st = await duState(page);
      assertFriend(st, "zoe");
      assert.equal(st.stored, "zoe");
      await page.reload();
      await page.waitForSelector(".app.is-ready");
      assertFriend(await duState(page), "zoe");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("30 fast swaps keep the outfit and settle on the last friend with consistent aria", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoDress(page);
      for (const cat of ["dresses", "hats", "shoes"]) {
        await page.click(`.cat-btn[data-category="${cat}"]`);
        await page.click("#tray .item >> nth=1");
      }
      const before = (await duState(page)).worn;
      const ids = ["maya", "zoe", "rosie", "zoe", "maya"];
      for (let i = 0; i < 30; i++) await page.click(`.friend-btn[data-character="${ids[i % ids.length]}"]`, { delay: 0 });
      const last = ids[29 % ids.length];
      assert.deepEqual((await duState(page)).pressed, [last], "aria-pressed right away");
      await page.waitForTimeout(1300);
      const st = await duState(page);
      assertFriend(st, last);
      assert.deepEqual(st.worn, before, "outfit stays on");
      assert.equal(st.stored, last);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("swap during the save animation and during a drag: consistent, no leftovers", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoDress(page);
      await page.click("#tray .item >> nth=2");
      await page.click("#btn-save");
      await page.waitForTimeout(250);
      await page.click('.friend-btn[data-character="zoe"]');
      await page.waitForTimeout(2300);
      assertFriend(await duState(page), "zoe");
      assert.equal(await page.locator(".saved-photo").count(), 0, "photo cleaned up");

      const item = page.locator("#tray .item").nth(5);
      const bb = await item.boundingBox();
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await page.mouse.down();
      await page.mouse.move(bb.x - 120, bb.y + 30, { steps: 6 });
      await page.evaluate(() => document.querySelector('.friend-btn[data-character="maya"]').click());
      const doll = await page.locator("#doll").boundingBox();
      await page.mouse.move(doll.x + doll.width / 2, doll.y + doll.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(2500);
      const st = await duState(page);
      assertFriend(st, "maya");
      assert.equal(st.worn.dresses, await item.getAttribute("data-item-id"), "the dragged dress went on");
      assert.equal(await page.evaluate(() => document.querySelectorAll(".fx-layer > *").length), 0, "no particles left");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  for (const val of ["garbage", "", "x".repeat(300), "<img src=x onerror=window.__x=1>", "__proto__", "ROSIE", "maya "]) {
    test(`tampered dressup.v1.character ${JSON.stringify(val).slice(0, 24)} -> default friend`, async () => {
      const { page, errors, close } = await open({ init: `localStorage.setItem('dressup.v1.character', ${JSON.stringify(val)})` });
      try {
        await gotoDress(page);
        assertFriend(await duState(page), "rosie");
        assert.equal(await page.evaluate(() => window.__x), undefined);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }

  test("saved looks with/without/unknown character; 8-look cap with mixed friends", async () => {
    const looks = [
      { id: "a", worn: { dresses: "dress-ice-queen" }, savedAt: "2026-01-01", character: "maya" },
      { id: "b", worn: { dresses: "dress-sea-princess", hats: "hat-tiara" }, savedAt: "2026-01-01" },
      { id: "c", worn: { dresses: "dress-golden-ballroom" }, savedAt: "2026-01-01", character: "nobody" },
      { id: "d", worn: { dresses: "dress-rose-dream" }, savedAt: "2026-01-01", character: "zoe" },
      { id: "e", worn: { shoes: "shoes-pink-heels" }, savedAt: "2026-01-01", character: "<b>x</b>" },
      { id: "f", worn: { hats: "hat-sun" }, savedAt: "2026-01-01", character: "rosie" },
      { id: "g", worn: { bags: "bag-heart-purse" }, savedAt: "2026-01-01", character: 42 },
      { id: "h", worn: { glasses: "glasses-heart" }, savedAt: "2026-01-01", character: "maya" },
      { id: "i", worn: { necklaces: "necklace-pearls" }, savedAt: "2026-01-01", character: "zoe" },
    ];
    const { page, errors, close } = await open({ reducedMotion: "reduce", init: `localStorage.setItem('dressup.v1.looks', ${JSON.stringify(JSON.stringify(looks))})` });
    try {
      await gotoDress(page);
      await page.click("#btn-looks");
      assert.equal(await page.locator("#looks-grid .look").count(), 8, "at most 8 looks shown");
      // look a: maya
      await page.click('.look[data-look-id="a"] .look-wear');
      let st = await duState(page);
      assertFriend(st, "maya");
      assert.deepEqual(st.worn, { dresses: "dress-ice-queen" });
      // look b: no character -> keeps maya
      await page.click("#btn-looks");
      await page.click('.look[data-look-id="b"] .look-wear');
      st = await duState(page);
      assertFriend(st, "maya");
      assert.deepEqual(st.worn, { dresses: "dress-sea-princess", hats: "hat-tiara" });
      // look c: unknown character -> keeps maya
      await page.click("#btn-looks");
      await page.click('.look[data-look-id="c"] .look-wear');
      assertFriend(await duState(page), "maya");
      // look d: zoe
      await page.click("#btn-looks");
      await page.click('.look[data-look-id="d"] .look-wear');
      assertFriend(await duState(page), "zoe");
      // saving with a new friend pushes the oldest out, cap stays 8
      await page.click('.friend-btn[data-character="rosie"]');
      await page.click(".cat-btn[data-category=bags]");
      await page.click("#tray .item >> nth=3");
      await page.click("#btn-save");
      await page.waitForTimeout(1000);
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("dressup.v1.looks")));
      assert.equal(stored.length, 8);
      assert.equal(stored[0].character, "rosie");
      assert.equal(await page.evaluate(() => document.querySelectorAll("#looks-grid *").length), 0, "closed album holds no minis");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("hair and skin gradients render for every friend after swaps and the album (pixel check)", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoDress(page);
      const chars = await page.evaluate(async () => (await import("./js/characters.js")).CHARACTERS.map((c) => ({ id: c.id, swatch: c.swatch, hair: c.hair })));
      assert.equal(chars.length, 3);
      // put on items with gradients and save looks with every friend, so the album repeats every id
      for (const cat of CATS) { await page.click(`.cat-btn[data-category="${cat}"]`); await page.click("#tray .item >> nth=1"); }
      for (const c of chars) {
        await page.click(`.friend-btn[data-character="${c.id}"]`);
        await page.click(".cat-btn[data-category=dresses]");
        await page.click(`#tray .item >> nth=${chars.indexOf(c) + 3}`);
        await page.click("#btn-save");
        await page.waitForTimeout(1000);
      }
      await page.click("#btn-looks");
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape");
      await page.click("#btn-reset");
      for (const c of [...chars, ...chars]) {
        await page.click(`.friend-btn[data-character="${c.id}"]`);
        const pts = await page.evaluate(() => {
          const ctm = document.getElementById("doll").getScreenCTM();
          let hair = null;
          for (let y = 30; y < 300 && !hair; y += 4) for (let x = 70; x < 230 && !hair; x += 4) {
            const p = new DOMPoint(x, y).matrixTransform(ctm); const e = document.elementFromPoint(p.x, p.y);
            if (e && /hair/.test(e.getAttribute("fill") || "")) hair = [p.x, p.y];
          }
          const s = new DOMPoint(150, 150).matrixTransform(ctm);
          return { hair, skin: [s.x, s.y] };
        });
        assert.ok(pts.hair, `found hair of ${c.id}`);
        const hp = await pixel(page, ...pts.hair), sp = await pixel(page, ...pts.skin);
        assert.ok(dist(hp, hexRgb(c.hair)) < 110, `${c.id} hair ${hp} ~ ${c.hair}`);
        assert.ok(dist(sp, hexRgb(c.swatch)) < 90, `${c.id} skin ${sp} ~ ${c.swatch}`);
        // the face button too
        const fb = await page.locator(`.friend-btn[data-character="${c.id}"] svg`).boundingBox();
        const fp = await pixel(page, fb.x + fb.width / 2, fb.y + fb.height * 0.62);
        assert.ok(fp[0] + fp[1] + fp[2] > 120, `${c.id} face button not black: ${fp}`);
      }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("DOM stays the same size after 200 random actions (no leaked poofs, sparkles, photos, ghosts)", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoDress(page);
      const count = () => page.evaluate(() => {
        const skip = (e) => e.closest("#doll, #tray, #looks-grid, .fx-layer");
        return { nodes: [...document.querySelectorAll("*")].filter((e) => !skip(e)).length, fx: document.querySelectorAll(".fx-layer > *").length };
      });
      await page.waitForTimeout(500);
      const base0 = await count();
      let seed = 7;
      const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
      for (let i = 0; i < 200; i++) {
        const k = rnd(10);
        if (k < 3) { const n = await page.locator("#tray .item").count(); await page.locator("#tray .item").nth(rnd(n)).click({ delay: 0 }); }
        else if (k === 3) await page.click(`.cat-btn[data-category="${CATS[rnd(6)]}"]`);
        else if (k === 4) await page.click(`.friend-btn >> nth=${rnd(3)}`);
        else if (k === 5) await page.click("#btn-surprise");
        else if (k === 6) await page.click("#btn-reset");
        else if (k === 7) await page.click("#btn-save");
        else if (k === 8) { await page.click("#btn-looks"); await page.keyboard.press("Escape"); }
        else { const d = await page.locator("#doll").boundingBox(); await page.mouse.click(d.x + d.width / 2, d.y + d.height * 0.45); }
      }
      await page.waitForTimeout(3000);
      const end = await count();
      assert.equal(end.fx, 0, "fx particles all removed");
      assert.equal(end.nodes, base0.nodes, `node count outside doll/tray ${base0.nodes} -> ${end.nodes}`);
      const st = await duState(page);
      assert.deepEqual(st.trayBad, []);
      assert.equal(st.pressed.length, 1);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("every item renders on the doll in its slot, thumbnails fit their cards, nothing but glasses covers the eyes", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoDress(page);
      const counts = {};
      const problems = [];
      for (const cat of CATS) {
        await page.click(`.cat-btn[data-category="${cat}"]`);
        const n = await page.locator("#tray .item").count();
        counts[cat] = n;
        for (let i = 0; i < n; i++) {
          await page.click("#btn-reset");
          const btn = page.locator("#tray .item").nth(i);
          const id = await btn.getAttribute("data-item-id");
          await btn.press("Enter");
          const r = await page.evaluate(({ id, cat }) => {
            const g = document.querySelector(`#doll .slot[data-slot="${cat}"] > .worn-item[data-item-id="${id}"]`);
            if (!g) return { missing: true };
            const bb = g.getBBox();
            const ctm = document.getElementById("doll").getScreenCTM();
            const at = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(ctm); return document.elementFromPoint(p.x, p.y); };
            const eyes = [[133, 96], [167, 96]].some(([x, y]) => !!at(x, y)?.closest(".worn-item"));
            const svg = document.querySelector(`#tray .item[data-item-id="${id}"] svg.thumb`);
            const vb = svg.viewBox.baseVal, tb = svg.getBBox();
            const clip = Math.max(vb.x - tb.x, vb.y - tb.y, tb.x + tb.width - vb.x - vb.width, tb.y + tb.height - vb.y - vb.height);
            const card = svg.closest(".item").getBoundingClientRect(), s = svg.getBoundingClientRect();
            const inCard = s.left >= card.left - 1 && s.right <= card.right + 1 && s.top >= card.top - 1 && s.bottom <= card.bottom + 1;
            const fill = (tb.width * tb.height) / (vb.width * vb.height);
            return { empty: bb.width < 5 || bb.height < 5, eyes, clip, inCard, fill };
          }, { id, cat });
          if (r.missing) problems.push(`${id}: not on the doll`);
          else {
            if (r.empty) problems.push(`${id}: empty art`);
            if (r.eyes && cat !== "glasses") problems.push(`${id}: covers the eyes`);
            if (r.clip > 3) problems.push(`${id}: thumbnail art clipped by ${r.clip.toFixed(1)} units`);
            if (!r.inCard) problems.push(`${id}: thumbnail outside its card`);
            if (r.fill < 0.12) problems.push(`${id}: thumbnail art tiny (${Math.round(r.fill * 100)}%)`);
          }
        }
      }
      assert.deepEqual(counts, { dresses: 19, hats: 12, glasses: 11, necklaces: 11, shoes: 12, bags: 10 });
      assert.deepEqual(problems, []);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
});

/* ================================================================== COLOR ME */

describe("color me", () => {
  test("keyboard: palette by Tab+Enter, Ctrl+Z undoes, Escape goes back to the gallery", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoColor(page);
      await page.focus('.page-card[data-page="page-unicorn"]');
      await page.keyboard.press("Enter");
      await page.waitForSelector("#colour:not([hidden])");
      await page.focus('.swatch[data-color="blue"]');
      await page.keyboard.press("Enter");
      assert.equal(await page.getAttribute('.swatch[data-color="blue"]', "aria-pressed"), "true");
      assert.equal(await page.locator('.swatch[aria-pressed="true"]').count(), 1);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      assert.equal(await page.getAttribute('.swatch[data-color="lavender"]', "aria-pressed"), "true");
      const [[rid, x, y]] = await regionPoints(page);
      await page.mouse.click(x, y);
      assert.equal((await cmFills(page))[rid], "#c9a7ff");
      await page.keyboard.press("Control+z");
      assert.equal((await cmFills(page))[rid], "#fff");
      await page.keyboard.press("Escape");
      await page.waitForSelector("#gallery:not([hidden])");
      assert.equal(await page.evaluate(() => document.body.dataset.screen), "gallery");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("tampered colorme.v1.* is ignored safely and never injected as markup", async () => {
    const evil = {
      "page-ball-gown": '{"bg":"url(javascript:alert(1))","x":"\\"><img src=x onerror=window.__x=1>"}',
      "page-ice-castle": "not json <script>window.__x=1</script>",
      "page-unicorn": JSON.stringify(Object.fromEntries(Array.from({ length: 5000 }, (_, i) => ["r" + i, "#ffffff"]))),
      "page-mermaid": '["#ff0000"]',
      "page-carriage": '{"bg":"' + "a".repeat(200000) + '"}',
      "page-rainbow": '{"bg":"#ff0000; fill: url(http://evil)","sky":"url(#cm-rainbow) x"}',
      "page-skating": "null",
      "page-boutique": "12345",
      "page-fairy": '{"__proto__":{"polluted":"#ff0000"}}',
    };
    const init = `(${(e) => { for (const [k, v] of Object.entries(e)) localStorage.setItem("colorme.v1." + k, v); }})(${JSON.stringify(evil)})`;
    const { page, errors, close } = await open({ reducedMotion: "reduce", init });
    try {
      await gotoColor(page);
      const g = await page.evaluate(() => ({ imgs: document.querySelectorAll("img, script:not([src])").length, x: window.__x, polluted: ({}).polluted, started: document.querySelectorAll(".page-card.has-progress").length }));
      assert.deepEqual(g, { imgs: 0, x: undefined, polluted: undefined, started: 0 });
      for (const id of Object.keys(evil)) {
        await page.click(`.page-card[data-page="${id}"]`);
        const bad = Object.entries(await cmFills(page)).filter(([, v]) => !/^#[0-9a-f]{3,8}$/i.test(v) && !/^url\(#cm-[a-z]+\)$/.test(v));
        assert.deepEqual(bad, [], id);
        assert.equal(coloured(await cmFills(page)), 0, `${id}: nothing coloured`);
        await page.keyboard.press("Escape");
      }
      assert.equal(await page.evaluate(() => window.__x), undefined);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("localStorage completely blocked: playable, colours and mute survive gallery round-trips", async () => {
    const { page, errors, close } = await open({
      reducedMotion: "reduce",
      init: () => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("no", "SecurityError"); } }); },
    });
    try {
      await gotoColor(page);
      await page.click(".page-card >> nth=0");
      const pts = await regionPoints(page);
      await page.mouse.click(pts[2][1], pts[2][2]);
      await page.click("#btn-sound");
      assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true");
      await page.click("#btn-gallery");
      await page.click(".page-card >> nth=0");
      assert.equal(coloured(await cmFills(page)), 1);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("rapid taps on many regions: undo count == action count, then the page is white and storage empty", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoColor(page);
      await page.click('.page-card[data-page="page-unicorn"]');
      await page.waitForTimeout(500);
      const pts = await regionPoints(page);
      const sw = ["pink", "red", "blue", "rainbow", "glitter", "stripes", "dots", "hearts", "stars", "green", "black"];
      const N = 45;
      for (let k = 0; k < N; k++) {
        await page.click(`.swatch[data-color="${sw[k % sw.length]}"]`);
        const [, x, y] = pts[k % pts.length];
        await page.mouse.click(x, y, { delay: 0 });
      }
      let undos = 0;
      while (!(await undoEmpty(page)) && undos < 300) { await page.keyboard.press("Control+z"); undos++; }
      assert.equal(undos, N);
      assert.equal(coloured(await cmFills(page)), 0);
      await page.waitForTimeout(1000); // ripples finish (safety net is dur + 400 ms)
      assert.equal(await page.evaluate(() => localStorage.getItem("colorme.v1.page-unicorn")), null);
      assert.equal(await page.evaluate(() => document.querySelectorAll("#page .ink > *, #page .clips > *").length), 0, "no ripple leftovers");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("magic fill then one undo reverts it; undo mid-magic stops it and reverts what it did", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoColor(page);
      await page.click('.page-card[data-page="page-carriage"]');
      const pts = await regionPoints(page);
      await page.click('.swatch[data-color="black"]');
      await page.mouse.click(pts[3][1], pts[3][2]);
      await page.click("#btn-magic");
      await page.waitForFunction(() => !document.getElementById("btn-magic").classList.contains("is-working"), null, { timeout: 8000 });
      const full = coloured(await cmFills(page));
      assert.ok(full > 10);
      await page.click("#btn-undo");
      assert.equal(coloured(await cmFills(page)), 1, "only the hand-painted region is left");
      await page.click("#btn-magic");
      await page.waitForTimeout(500);
      await page.click("#btn-undo");
      await page.waitForTimeout(1500);
      assert.equal(coloured(await cmFills(page)), 1, "magic stopped and reverted");
      await page.click("#btn-undo");
      assert.equal(coloured(await cmFills(page)), 0);
      assert.equal(await undoEmpty(page), true);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("start-over arming is dropped when leaving the page (gallery, Escape, home)", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoColor(page);
      await page.click('.page-card[data-page="page-mermaid"]');
      const pts = await regionPoints(page);
      await page.mouse.click(pts[1][1], pts[1][2]);
      const armed = () => page.evaluate(() => [document.getElementById("btn-clear").classList.contains("is-armed"), document.getElementById("btn-clear").getAttribute("aria-label")]);
      await page.click("#btn-clear");
      assert.deepEqual(await armed(), [true, "Yes, start over"]);
      await page.click("#btn-gallery");
      await page.click('.page-card[data-page="page-mermaid"]');
      assert.deepEqual(await armed(), [false, "Start over"]);
      await page.click("#btn-clear");
      await page.keyboard.press("Escape");
      await page.click('.page-card[data-page="page-mermaid"]');
      assert.deepEqual(await armed(), [false, "Start over"]);
      assert.equal(coloured(await cmFills(page)), 1, "one tap after re-arming would not wipe");
      await page.click("#btn-clear");
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.goBack();
      await page.waitForSelector("#app.is-ready");
      await page.click('.page-card[data-page="page-mermaid"]');
      assert.deepEqual(await armed(), [false, "Start over"]);
      assert.equal(coloured(await cmFills(page)), 1);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("special fills: defs exist exactly once and still render after gallery <-> page switches", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoColor(page);
      for (let i = 0; i < 4; i++) { await page.click(`.page-card >> nth=${i}`); await page.click("#btn-gallery"); }
      await page.click('.page-card[data-page="page-unicorn"]');
      const counts = await page.evaluate((ids) => ids.map((id) => document.querySelectorAll(`[id="${id}"]`).length), SPECIAL_IDS);
      assert.deepEqual(counts, SPECIAL_IDS.map(() => 1));
      await page.click('.swatch[data-color="stars"]');
      const box = await page.locator("#page").boundingBox();
      await page.mouse.click(box.x + 6, box.y + 6);
      assert.equal((await cmFills(page)).bg, "url(#cm-stars)");
      // the starry pattern's base is deep blue (#4a3f9e): sample a few points, most must be dark blue-ish
      const samples = [];
      for (const [fx, fy] of [[0.03, 0.03], [0.06, 0.12], [0.1, 0.05], [0.04, 0.2]]) samples.push(await pixel(page, box.x + box.width * fx, box.y + box.height * fy));
      const blue = samples.filter((p) => dist(p, [0x4a, 0x3f, 0x9e]) < 60).length;
      assert.ok(blue >= 2, `stars pattern renders: ${JSON.stringify(samples)}`);
      // switch away and back: still renders
      await page.click("#btn-gallery");
      await page.click('.page-card[data-page="page-unicorn"]');
      const again = await pixel(page, box.x + box.width * 0.03, box.y + box.height * 0.03);
      assert.ok(dist(again, [255, 255, 255]) > 60, `bg not white after switch: ${again}`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("all 15 pages: every region reachable by a click, whole picture tappable, progress round-trips through reload", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      await gotoColor(page);
      const ids = await page.evaluate(() => [...document.querySelectorAll(".page-card")].map((c) => c.dataset.page));
      assert.equal(ids.length, 15);
      const expected = {};
      for (const [i, id] of ids.entries()) {
        await page.click(`.page-card[data-page="${id}"]`);
        const all = await page.evaluate(() => [...new Set([...document.querySelectorAll("#page .regions [data-region]")].map((e) => e.dataset.region))]);
        const pts = await regionPoints(page);
        assert.deepEqual(pts.map((p) => p[0]).sort(), [...all].sort(), `${id}: unreachable regions`);
        const miss = await page.evaluate(() => {
          const r = document.getElementById("page").getBoundingClientRect(); let m = 0;
          for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) {
            const h = document.elementFromPoint(r.left + r.width * (a + 0.5) / 24, r.top + r.height * (b + 0.5) / 24);
            if (!h || !h.closest("#page .regions [data-region]")) m++;
          }
          return m;
        });
        assert.equal(miss, 0, `${id}: taps that hit no region`);
        const colours = ["pink", "teal", "rainbow"];
        for (const [k, c] of colours.entries()) {
          await page.click(`.swatch[data-color="${c}"]`);
          const p = pts[(k * 7 + i) % pts.length];
          await page.mouse.click(p[1], p[2]);
        }
        expected[id] = await cmFills(page);
        await page.click("#btn-gallery");
      }
      await page.reload();
      await page.waitForSelector("#app.is-ready");
      assert.equal(await page.locator(".page-card.has-progress").count(), 15);
      for (const id of ids) {
        await page.click(`.page-card[data-page="${id}"]`);
        assert.deepEqual(await cmFills(page), expected[id], `${id} restored`);
        await page.keyboard.press("Escape");
      }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("storage full (setItem throws): a fresh colour is not replaced by the older saved one", { todo: "BUG: color-me app.js store.get() prefers a stale localStorage value over the newer in-memory one once setItem throws (quota full)" }, async () => {
    const { page, close } = await open({
      reducedMotion: "reduce",
      init: () => {
        localStorage.setItem("colorme.v1.page-ball-gown", '{"bg":"#ff5fa2"}');
        const orig = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (String(k).startsWith("colorme.")) throw new DOMException("full", "QuotaExceededError"); return orig.call(this, k, v); };
      },
    });
    try {
      await gotoColor(page);
      await page.click('.page-card[data-page="page-ball-gown"]');
      await page.click('.swatch[data-color="blue"]');
      const box = await page.locator("#page").boundingBox();
      await page.mouse.click(box.x + 8, box.y + 8);
      assert.equal((await cmFills(page)).bg, "#3a8dff");
      await page.click("#btn-gallery");
      await page.click('.page-card[data-page="page-ball-gown"]');
      assert.equal((await cmFills(page)).bg, "#3a8dff");
    } finally { await close(); }
  });

  for (const [w, h] of [[844, 390], [667, 375]]) {
    test(`phone landscape ${w}x${h}: colouring tools do not overlap`, { todo: "BUG: color-me style.css landscape: .bar-nav (4 buttons) and .bar-act (3 buttons) share one column and overlap when the screen is short (sound/undo, done/clear)" }, async () => {
      const { page, close } = await open({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
      try {
        await gotoColor(page);
        await page.tap(".page-card >> nth=0");
        await page.screenshot({ path: `${SHOTS}/cm-page-${w}x${h}.png` });
        assert.deepEqual((await audit(page)).overlaps, []);
      } finally { await close(); }
    });

    test(`phone landscape ${w}x${h}: every crayon can be scrolled into view`, { todo: "BUG: color-me style.css landscape .palette-wrap uses align-content:center inside overflow-y:auto, so the first rows (pink, light pink, red, orange, yellow, light green) sit above scrollTop 0 and can never be reached; use 'safe center'" }, async () => {
      const { page, close } = await open({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
      try {
        await gotoColor(page);
        await page.tap(".page-card >> nth=0");
        const unreachable = await page.evaluate(() => {
          const wrap = document.querySelector(".palette-wrap");
          const out = [];
          for (const b of document.querySelectorAll(".swatch")) {
            b.scrollIntoView({ block: "nearest" });
            const r = b.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            if (r.top < wr.top - 1 || r.bottom > wr.bottom + 1) out.push(b.dataset.color);
          }
          return out;
        });
        assert.deepEqual(unreachable, []);
      } finally { await close(); }
    });
  }
});

/* ================================================================== CROSS-GAME */

describe("cross-game", () => {
  test("mute is shared (dressup.v1.muted) both ways", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoDress(page);
      assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "false");
      await page.click("#btn-sound");
      assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true");
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.click('.game[data-game="color-me"]');
      await page.waitForURL(/color-me/);
      await page.waitForSelector("#app.is-ready");
      assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true", "Color Me starts muted");
      await page.click("#btn-sound");
      assert.equal(await page.evaluate(() => localStorage.getItem("dressup.v1.muted")), "0");
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.click('.game[data-game="dress-up"]');
      await page.waitForURL(/dress-up/);
      await page.waitForSelector(".app.is-ready");
      assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "false", "Dress-Up unmuted again");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("home and back keeps each game's state; full journey has zero errors and no 404s", async () => {
    const { page, errors, close } = await open();
    try {
      await gotoHub(page);
      await page.click('.game[data-game="dress-up"]');
      await page.waitForURL(/dress-up/);
      await page.waitForSelector(".app.is-ready");
      await page.click('.friend-btn[data-character="zoe"]');
      await page.click("#tray .item >> nth=4");
      await page.waitForTimeout(900);
      const du = (await duState(page)).worn;
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.click('.game[data-game="color-me"]');
      await page.waitForURL(/color-me/);
      await page.waitForSelector("#app.is-ready");
      await page.click('.page-card[data-page="page-fairy"]');
      const pts = await regionPoints(page);
      await page.mouse.click(pts[5][1], pts[5][2]);
      await page.waitForTimeout(600);
      const cm = await cmFills(page);
      await page.click("#btn-home");
      await page.waitForURL(base);
      assert.equal(await page.evaluate(() => !!document.querySelector(".splash")), false);
      await page.click('.game[data-game="dress-up"]');
      await page.waitForURL(/dress-up/);
      await page.waitForSelector(".app.is-ready");
      const st = await duState(page);
      assertFriend(st, "zoe");
      assert.deepEqual(st.worn, du);
      await page.click("#btn-home");
      await page.waitForURL(base);
      await page.click('.game[data-game="color-me"]');
      await page.waitForURL(/color-me/);
      await page.waitForSelector("#app.is-ready");
      assert.equal(await page.evaluate(() => document.querySelector('.page-card[data-page="page-fairy"]').classList.contains("has-progress")), true);
      await page.click('.page-card[data-page="page-fairy"]');
      assert.deepEqual(await cmFills(page), cm);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  const SCREENS = {
    hub: async (page) => gotoHub(page),
    "dress-up": async (page) => gotoDress(page),
    "dress-up album": async (page) => { await gotoDress(page); await page.click("#tray .item >> nth=0"); await page.click("#btn-save"); await page.waitForTimeout(300); await page.click("#btn-looks"); },
    "color-me gallery": async (page) => gotoColor(page),
    "color-me page": async (page) => { await gotoColor(page); await page.click(".page-card >> nth=2"); },
  };
  const SIZES = [[1366, 768], [2560, 1440], [1024, 768], [768, 1024], [390, 844], [844, 390]];
  for (const [name, setup] of Object.entries(SCREENS)) {
    test(`${name}: names, ids, reduced motion and live resizing (${SIZES.map((s) => s.join("x")).join(", ")})`, async () => {
      const { page, errors, close } = await open({ reducedMotion: "reduce" });
      try {
        await setup(page);
        const problems = [];
        for (const [w, h] of SIZES) {
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(200);
          const a = await audit(page);
          if (a.noName.length) problems.push(`${w}x${h} unnamed: ${a.noName.join(" ; ")}`);
          if (a.dupIds.length) problems.push(`${w}x${h} duplicate ids: ${a.dupIds}`);
          if (a.off.length) problems.push(`${w}x${h} off-screen: ${a.off}`);
          if (a.pageScroll) problems.push(`${w}x${h} page scrolls`);
          // overlaps are only checked where the known landscape bug does not apply
          if (a.overlaps.length && !(name === "color-me page" && w === 844)) problems.push(`${w}x${h} overlap: ${a.overlaps}`);
        }
        assert.deepEqual(problems, []);
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }

  test("reduced motion: splash is short, friend swap is instant, colour fills have no ripple", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    try {
      const t0 = Date.now();
      await page.goto(base);
      await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 2500 });
      assert.ok(Date.now() - t0 < 2300);
      await gotoDress(page);
      await page.click('.friend-btn[data-character="maya"]');
      assert.equal((await duState(page)).bodyPrefix, "maya", "painted at once");
      await gotoColor(page);
      await page.click(".page-card >> nth=0");
      const pts = await regionPoints(page);
      await page.mouse.click(pts[0][1], pts[0][2]);
      assert.equal(await page.evaluate(() => document.querySelectorAll("#page .ink > *").length), 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test("small phones 320x568: every friend button is on screen", { todo: "BUG (minor): dress-up style.css portrait friends row overflows at 320px wide; the third friend (Zoe) is cut off the right edge" }, async () => {
    const { page, close } = await open({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    try {
      await gotoDress(page);
      assert.deepEqual((await audit(page)).off, []);
    } finally { await close(); }
  });
});
