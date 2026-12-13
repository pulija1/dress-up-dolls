// TEST-15 ("sharp 15-year-old") browser tests: keyboard play, odd/fast input, tampered storage,
// resizing, layering, accessibility, leaks. Starts its own static server for public/.
//
//   node --test --test-concurrency=1 "tests/e2e/*.e2e.js"
//
// Known bugs are kept as { todo: "BUG: ..." } so the suite stays green until they are fixed.
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, normalize, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
const SHOTS = "/tmp/test15";
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png",
  ".ico": "image/x-icon", ".webmanifest": "application/manifest+json",
};
const LAYER_ORDER = ["shoes", "dresses", "necklaces", "bags", "glasses", "hats"];
const CATS = ["dresses", "hats", "glasses", "necklaces", "shoes", "bags"];

let server, base, browser;

function startServer() {
  return new Promise((resolve) => {
    const s = http.createServer(async (req, res) => {
      try {
        let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
        if (p.endsWith("/")) p += "index.html";
        const file = normalize(join(PUBLIC, p));
        if (!file.startsWith(PUBLIC + sep) && file !== PUBLIC) throw new Error("outside");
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
  await new Promise((r) => server ? server.close(r) : r());
});

/* ------------------------------------------------------------------ helpers */

/** New page with error capture. opts: viewport, deviceScaleFactor, reducedMotion, init (script), isMobile, hasTouch */
async function open(opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1366, height: 768 },
    deviceScaleFactor: opts.deviceScaleFactor || 1,
    reducedMotion: opts.reducedMotion || "no-preference",
    isMobile: !!opts.isMobile, hasTouch: !!opts.hasTouch,
  });
  if (opts.init) await ctx.addInitScript(opts.init.fn, opts.init.arg);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || (m.type() === "warning" && /dress-up/.test(m.text()))) errors.push(`${m.type()}: ${m.text()}`); });
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()}`));
  if (opts.goto !== false) await load(page);
  return { page, ctx, errors, close: () => ctx.close() };
}

async function load(page) {
  await page.goto(base);
  await page.waitForSelector(".app.is-ready");
  await page.waitForSelector("#tray .item");
}

/** Wait until animations, ghosts and effects have finished. */
async function settle(page, ms = 900) {
  await page.waitForTimeout(ms);
  await page.waitForFunction(() => !document.querySelector(".drag-ghost") && !document.documentElement.classList.contains("is-dragging"), null, { timeout: 3000 });
}

const wornOnDoll = (page) => page.evaluate(() => Object.fromEntries(
  [...document.querySelectorAll("#doll .slot")].filter((s) => s.querySelector(".worn-item"))
    .map((s) => [s.dataset.slot, s.querySelector(".worn-item").dataset.itemId])));

/** Client point of a doll-space coordinate. */
const dollPoint = (page, x, y) => page.evaluate(([x, y]) => {
  const svg = document.getElementById("doll");
  const p = svg.createSVGPoint(); p.x = x; p.y = y;
  const q = p.matrixTransform(svg.getScreenCTM());
  return [q.x, q.y];
}, [x, y]);

async function selectCat(page, cat) {
  await page.click(`.cat-btn[data-category="${cat}"]`);
  await page.waitForSelector(`#tray .item[data-category="${cat}"]`);
}

async function itemCenter(page, id) {
  const loc = page.locator(`#tray .item[data-item-id="${id}"]`);
  await loc.scrollIntoViewIfNeeded();
  const r = await loc.boundingBox();
  return [r.x + r.width / 2, r.y + r.height / 2];
}

/** Mouse drag from a tray item to a client point. */
async function dragItemTo(page, id, [tx, ty], { release = true, steps = 12 } = {}) {
  const [x, y] = await itemCenter(page, id);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y - 12, { steps: 3 });
  await page.mouse.move(tx, ty, { steps });
  if (release) await page.mouse.up();
}

/**
 * The consistency checker: DOM, tray badges, aria-pressed, category dots and the saved outfit all agree.
 * Returns a list of problems (empty = consistent).
 */
async function inconsistencies(page, { storage = true, idle = true } = {}) {
  return page.evaluate(({ LAYER_ORDER, storage, idle }) => {
    const out = [];
    const slots = [...document.querySelectorAll("#doll > g.slot")];
    const order = slots.map((s) => s.dataset.slot);
    if (JSON.stringify(order) !== JSON.stringify(LAYER_ORDER)) out.push(`slot order ${order}`);
    const kids = [...document.getElementById("doll").children].map((c) => c.id || c.dataset?.slot || c.tagName);
    if (kids[0] !== "doll-back" || kids[1] !== "doll-body") out.push(`doll children start ${kids.slice(0, 2)}`);
    const worn = {};
    for (const s of slots) {
      const items = s.querySelectorAll(":scope > .worn-item");
      if (items.length > 1) out.push(`slot ${s.dataset.slot} has ${items.length} items`);
      if (items.length) {
        const id = items[0].dataset.itemId;
        worn[s.dataset.slot] = id;
        const cat = items[0].dataset.category;
        if (cat && cat !== s.dataset.slot) out.push(`${id} has data-category ${cat} in slot ${s.dataset.slot}`);
        const tray = document.querySelector(`#tray .item[data-item-id="${CSS.escape(id)}"]`);
        if (tray && tray.dataset.category !== s.dataset.slot) out.push(`${id} is a ${tray.dataset.category} but sits in ${s.dataset.slot}`);
        if (idle && (items[0].classList.contains("is-drag-source") || items[0].style.opacity === "0")) out.push(`${id} left hidden on doll`);
      }
    }
    const pressedCats = [...document.querySelectorAll(".cat-btn[aria-pressed=true]")].map((b) => b.dataset.category);
    if (pressedCats.length !== 1) out.push(`pressed categories: ${pressedCats}`);
    for (const el of document.querySelectorAll("#tray .item")) {
      const id = el.dataset.itemId;
      const on = worn[el.dataset.category] === id;
      if (el.classList.contains("is-worn") !== on) out.push(`tray ${id} is-worn=${el.classList.contains("is-worn")} but worn=${on}`);
      if (el.getAttribute("aria-pressed") !== String(on)) out.push(`tray ${id} aria-pressed=${el.getAttribute("aria-pressed")} but worn=${on}`);
      if (pressedCats[0] && el.dataset.category !== pressedCats[0]) out.push(`tray shows ${id} while ${pressedCats[0]} is selected`);
    }
    for (const b of document.querySelectorAll(".cat-btn")) {
      if (b.classList.contains("has-worn") !== !!worn[b.dataset.category]) out.push(`cat ${b.dataset.category} has-worn mismatch`);
    }
    if (storage) {
      try {
        const saved = JSON.parse(localStorage.getItem("dressup.v1.current") || "{}");
        if (JSON.stringify(Object.entries(saved).sort()) !== JSON.stringify(Object.entries(worn).sort())) out.push(`saved ${JSON.stringify(saved)} != doll ${JSON.stringify(worn)}`);
      } catch (e) { out.push(`storage unreadable ${e}`); }
    }
    if (idle) {
      if (document.querySelector(".drag-ghost")) out.push("ghost left behind");
      if (document.documentElement.classList.contains("is-dragging")) out.push("html.is-dragging left on");
      if (document.getElementById("stage").classList.contains("drop-target-active")) out.push("drop-target-active left on");
    }
    return out;
  }, { LAYER_ORDER, storage, idle });
}

async function assertConsistent(page, label, opts) {
  const bad = await inconsistencies(page, opts);
  assert.deepEqual(bad, [], `${label}: ${bad.join("; ")}`);
}

const focusedKey = (page) => page.evaluate(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return "body";
  return a.id ? `#${a.id}` : a.dataset.itemId ? `item:${a.dataset.itemId}` : a.dataset.category ? `cat:${a.dataset.category}` : a.className || a.tagName;
});

async function tabTo(page, key, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if ((await focusedKey(page)) === key) return;
  }
  throw new Error(`could not tab to ${key}`);
}

/** Pixel stats of a screenshot of a region (decoded in the browser). */
async function pixelStats(page, buf) {
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let dark = 0; const colors = new Set(); const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] + d[i + 1] + d[i + 2] < 60) dark++;
      colors.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
    }
    return { darkFrac: dark / n, colors: colors.size, n };
  }, buf.toString("base64"));
}

/** Every url(#id) used by a rendered element must resolve to a defined element that is itself rendered (not in display:none). */
const brokenPaintRefs = (page) => page.evaluate(() => {
  const bad = new Set();
  const hidden = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { if (getComputedStyle(e).display === "none") return true; } return false; };
  const roots = document.querySelectorAll("#doll, #tray, .drag-ghost, #looks-panel[open], .saved-layer");
  for (const r of roots) {
    for (const el of r.querySelectorAll("[fill^='url('], [stroke^='url('], [clip-path^='url('], [mask^='url('], [filter^='url(']")) {
      if (hidden(el)) continue;
      for (const attr of ["fill", "stroke", "clip-path", "mask", "filter"]) {
        const m = /url\(#([^)]+)\)/.exec(el.getAttribute(attr) || "");
        if (!m) continue;
        const target = document.getElementById(m[1]);
        if (!target) bad.add(`${m[1]} missing`);
        else if (hidden(target)) bad.add(`${m[1]} first defined in a display:none subtree`);
      }
    }
  }
  return [...bad];
});

/* ------------------------------------------------------------------ keyboard-only play */

describe("keyboard only", () => {
  test("tab order reaches every control, focus is visible on each, nothing unnamed", async () => {
    const { page, errors, close } = await open();
    const seen = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const a = document.activeElement;
        const cs = getComputedStyle(a);
        return { key: a.id || a.dataset.itemId || a.dataset.category || a.tagName, name: a.getAttribute("aria-label") || a.textContent.trim(),
          outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2, tag: a.tagName };
      });
      if (seen.some((s) => s.key === info.key)) break;
      seen.push(info);
    }
    const keys = seen.map((s) => s.key);
    for (const id of ["btn-surprise", "btn-reset", "btn-save", "btn-looks", "btn-sound", ...CATS, "dress-ice-queen"]) assert.ok(keys.includes(id), `tab never reaches ${id}: ${keys}`);
    // header before categories before tray
    assert.ok(keys.indexOf("btn-sound") < keys.indexOf("dresses") && keys.indexOf("bags") < keys.indexOf("dress-ice-queen"));
    for (const s of seen) {
      if (s.tag === "BODY") continue;
      assert.ok(s.name, `${s.key} has no accessible name`);
      assert.ok(s.outline, `${s.key} has no visible focus outline`);
    }
    assert.deepEqual(errors, []);
    await close();
  });

  test("Enter and Space on categories and items dress and undress the doll", async () => {
    const { page, errors, close } = await open();
    await tabTo(page, "cat:hats");
    await page.keyboard.press("Enter");
    await page.waitForSelector('#tray .item[data-category="hats"]');
    assert.equal(await page.getAttribute('.cat-btn[data-category="hats"]', "aria-pressed"), "true");
    await tabTo(page, "item:hat-tiara");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    assert.deepEqual(await wornOnDoll(page), { hats: "hat-tiara" });
    await assertConsistent(page, "after Enter on hat");
    assert.equal(await focusedKey(page), "item:hat-tiara", "focus stays on the item after toggling");
    await page.keyboard.press(" ");
    await page.waitForTimeout(150);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "after Space on worn hat");
    // Shift+Tab back to the categories, Space picks Shoes
    await page.keyboard.down("Shift");
    for (let i = 0; i < 30 && (await focusedKey(page)) !== "cat:shoes"; i++) await page.keyboard.press("Tab");
    await page.keyboard.up("Shift");
    await page.keyboard.press(" ");
    await page.waitForSelector('#tray .item[data-category="shoes"]');
    await assertConsistent(page, "after Space on shoes category");
    assert.deepEqual(errors, []);
    await close();
  });

  test("action buttons work from the keyboard (surprise, reset, save, mute)", async () => {
    const { page, errors, close } = await open();
    await tabTo(page, "#btn-surprise");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    const w = await wornOnDoll(page);
    assert.ok(w.dresses, "surprise always gives a dress");
    await assertConsistent(page, "after keyboard surprise");
    await page.keyboard.press("Tab"); // reset
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "after keyboard reset");
    await tabTo(page, "#btn-sound");
    await page.keyboard.press("Enter");
    assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true");
    await page.keyboard.press("Enter");
    assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "false");
    assert.deepEqual(errors, []);
    await close();
  });

  test("looks dialog: opens on Enter, focus moves in, Tab is trapped, Escape closes and focus returns", async () => {
    const { page, errors, close } = await open();
    await page.click("#btn-surprise"); await page.click("#btn-save");
    await page.click("#btn-surprise"); await page.click("#btn-save");
    await settle(page, 1900);
    await page.focus("#btn-looks");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#looks-panel[open]");
    const inDialog = () => page.evaluate(() => document.getElementById("looks-panel").contains(document.activeElement));
    assert.ok(await inDialog(), "focus moved into the dialog");
    assert.equal(await page.locator(".look").count(), 2);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      // Chrome may move focus to browser UI after the last element; it must never land on the page behind
      const behind = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body && !document.getElementById("looks-panel").contains(a); });
      assert.equal(behind, false, `Tab #${i + 1} escaped the dialog to the page behind`);
    }
    await page.keyboard.press("Escape");
    await page.waitForSelector("#looks-panel:not([open])", { state: "attached" });
    assert.equal(await focusedKey(page), "#btn-looks", "focus returns to the looks button");
    assert.equal(await page.locator("#looks-grid > *").count(), 0, "minis cleared on close");
    assert.deepEqual(errors, []);
    await close();
  });

  test("looks dialog: Enter on a saved look puts it on and closes", async () => {
    const { page, errors, close } = await open();
    await page.click("#btn-surprise");
    const first = await wornOnDoll(page);
    await page.click("#btn-save");
    await page.click("#btn-reset");
    await settle(page, 1900);
    await page.focus("#btn-looks");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#looks-panel[open]");
    await page.focus(".look-wear");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#looks-panel:not([open])", { state: "attached" });
    assert.deepEqual(await wornOnDoll(page), first);
    await assertConsistent(page, "after wearing a saved look");
    assert.equal(await focusedKey(page), "#btn-looks");
    assert.deepEqual(errors, []);
    await close();
  });

  test("looks dialog: deleting with the keyboard keeps focus inside the dialog", { todo: "BUG: after Enter on a look's delete button the card re-renders and focus falls to <body>/dialog; keyboard users lose their place (main.js looksPanel click handler -> renderLooks)" }, async () => {
    const { page, close } = await open();
    for (let i = 0; i < 3; i++) { await page.click("#btn-surprise"); await page.click("#btn-save"); }
    await settle(page, 1900);
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    await page.focus(".look-del");
    await page.keyboard.press("Enter"); // arms
    await page.keyboard.press("Enter"); // deletes
    await page.waitForTimeout(600);
    assert.equal(await page.locator(".look").count(), 2, "one look deleted");
    const cls = await page.evaluate(() => document.activeElement?.className || "");
    assert.match(cls, /look-(del|wear)|looks-close/, `focus is on "${cls}"`);
    await close();
  });

  test("Escape cancels a drag in progress", { todo: "BUG: drag.js has no keydown handler; Escape mid-drag does nothing and the item still lands when released" }, async () => {
    const { page, close } = await open();
    const center = await dollPoint(page, 150, 300);
    await dragItemTo(page, "dress-ice-queen", center, { release: false });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), {}, "Escape should cancel the drag");
    await close();
  });
});

/* ------------------------------------------------------------------ fast / odd input */

describe("fast and odd input", () => {
  test("drag a dress onto the doll, drag it off onto the tray", async () => {
    const { page, errors, close } = await open();
    await dragItemTo(page, "dress-sea-princess", await dollPoint(page, 150, 300));
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-sea-princess" });
    await assertConsistent(page, "after drag on");
    // grab the worn dress on the doll and drop it on the tray
    const [x, y] = await dollPoint(page, 150, 330);
    const tray = await page.locator("#tray").boundingBox();
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 20, y, { steps: 3 });
    await page.mouse.move(tray.x + tray.width / 2, tray.y + tray.height / 2, { steps: 15 });
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "after drag off to tray");
    assert.deepEqual(errors, []);
    await close();
  });

  test("tap a worn item on the doll takes it off; hat on top wins the tap", async () => {
    const { page, errors, close } = await open();
    await selectCat(page, "glasses"); await page.click('#tray .item[data-item-id="glasses-round"]');
    await selectCat(page, "hats"); await page.click('#tray .item[data-item-id="hat-sun"]');
    await settle(page, 700);
    const [x, y] = await dollPoint(page, 150, 30);
    await page.mouse.click(x, y);
    await settle(page, 400);
    const w = await wornOnDoll(page);
    assert.equal(w.hats, undefined, "the hat came off");
    assert.equal(w.glasses, "glasses-round", "glasses stay");
    await assertConsistent(page, "after tapping the hat");
    assert.deepEqual(errors, []);
    await close();
  });

  test("blur (alt-tab) mid-drag cancels cleanly; nothing lands and no ghost stays", async () => {
    const { page, errors, close } = await open();
    await dragItemTo(page, "dress-ice-queen", await dollPoint(page, 150, 300), { release: false });
    assert.equal(await page.locator(".drag-ghost").count(), 1);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForTimeout(100);
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "after blur");
    // and dragging a worn item then blurring keeps it worn and visible
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await settle(page, 600);
    const [x, y] = await dollPoint(page, 150, 330);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 200, y, { steps: 10 });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-ice-queen" });
    await assertConsistent(page, "after blur on worn drag");
    assert.deepEqual(errors, []);
    await close();
  });

  test("drag outside the window and release: item goes home", async () => {
    const { page, errors, close } = await open();
    await dragItemTo(page, "dress-ice-queen", await dollPoint(page, 150, 300), { release: false });
    await page.mouse.move(-60, -60, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "after release outside");
    assert.deepEqual(errors, []);
    await close();
  });

  test("switch category with the keyboard mid-drag: the dragged item still lands, tray stays consistent", async () => {
    const { page, errors, close } = await open();
    await page.focus('.cat-btn[data-category="hats"]');
    await dragItemTo(page, "dress-golden-ballroom", await dollPoint(page, 150, 300), { release: false });
    await page.keyboard.press("Enter"); // switches to hats while the dress is in the air
    await page.waitForSelector('#tray .item[data-category="hats"]');
    await page.mouse.move(...(await dollPoint(page, 150, 320)), { steps: 4 });
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-golden-ballroom" });
    await assertConsistent(page, "after mid-drag category switch");
    assert.deepEqual(errors, []);
    await close();
  });

  test("drop just inside / just outside the doll's (forgiving) edge", async () => {
    const { page, errors, close } = await open();
    const hit = await page.evaluate(() => {
      const r = document.getElementById("doll").getBoundingClientRect();
      const dx = r.width * 0.075;
      return { left: r.left - dx, right: r.right + dx, mid: r.top + r.height / 2 };
    });
    await selectCat(page, "bags");
    await dragItemTo(page, "bag-heart-purse", [Math.floor(hit.left) + 2, hit.mid]);
    await settle(page);
    assert.equal((await wornOnDoll(page)).bags, "bag-heart-purse", "drop on the inside edge counts");
    await dragItemTo(page, "bag-star-clutch", [Math.floor(hit.left) - 6, hit.mid]);
    await settle(page);
    assert.equal((await wornOnDoll(page)).bags, "bag-heart-purse", "drop just outside does not count");
    await assertConsistent(page, "edge drops");
    assert.deepEqual(errors, []);
    await close();
  });

  test("surprise 50 times fast: always a valid outfit, no errors, DOM settles", async () => {
    const { page, errors, close } = await open();
    const nodes0 = await page.evaluate(() => document.getElementsByTagName("*").length);
    for (let i = 0; i < 50; i++) await page.click("#btn-surprise", { delay: 0 });
    await settle(page, 2500);
    await page.waitForFunction(() => !document.querySelector(".fx-layer") && !document.querySelector(".saved-photo"), null, { timeout: 5000 });
    const w = await wornOnDoll(page);
    assert.ok(w.dresses);
    await assertConsistent(page, "after 50 surprises");
    const nodes1 = await page.evaluate(() => document.getElementsByTagName("*").length);
    // the doll may be wearing more now; allow its items, nothing else
    assert.ok(nodes1 - nodes0 < 2500, `DOM grew by ${nodes1 - nodes0}`);
    assert.deepEqual(errors, []);
    await close();
  });

  test("save 20 looks: max 8, newest first, identical consecutive saves not duplicated; delete them all", async () => {
    const { page, errors, close } = await open();
    const saved = [];
    for (let i = 0; i < 20; i++) {
      await page.click("#btn-surprise");
      const w = await wornOnDoll(page);
      await page.click("#btn-save");
      if (i % 5 === 0) await page.click("#btn-save"); // double save of the same outfit
      saved.unshift(w);
    }
    await settle(page, 2000);
    const looks = await page.evaluate(() => JSON.parse(localStorage.getItem("dressup.v1.looks")));
    assert.equal(looks.length, 8);
    assert.deepEqual(looks.map((l) => l.worn), saved.slice(0, 8).map((w) => w), "newest first, in order");
    for (let i = 1; i < looks.length; i++) assert.notDeepEqual(looks[i].worn, looks[i - 1].worn, "no consecutive duplicates");
    assert.equal(new Set(looks.map((l) => l.id)).size, 8);
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    assert.equal(await page.locator(".look").count(), 8);
    // the first mini shows the newest look
    const firstMini = await page.evaluate(() => [...document.querySelectorAll(".look .mini-doll")][0].innerHTML.length);
    assert.ok(firstMini > 1000);
    for (let i = 8; i > 0; i--) {
      // deleting takes two taps (arm, then confirm) so a stray tap can't lose a look
      await page.click(".look-del >> nth=0");
      await page.waitForSelector(".look-del.is-armed");
      assert.equal(await page.locator(".look").count(), i, "first tap only arms");
      await page.click(".look-del.is-armed", { force: true }); // it wiggles forever while armed, so never "stable"
      await page.waitForFunction((n) => document.querySelectorAll(".look").length === n, i - 1, { timeout: 3000 });
    }
    assert.equal(await page.locator(".looks-empty").count(), 1, "empty state shown");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("dressup.v1.looks")).length), 0);
    await page.click(".looks-close");
    await page.waitForSelector("#looks-panel:not([open])", { state: "attached" });
    assert.deepEqual(errors, []);
    await close();
  });

  test("saving an undressed doll, or the same look twice, does not pretend to save", async () => {
    const { page, close } = await open();
    await page.click("#btn-save");
    await page.waitForTimeout(150);
    assert.equal(await page.locator(".saved-photo").count(), 0, "empty doll: no photo");
    await page.click("#btn-surprise");
    await page.click("#btn-save");
    assert.equal(await page.locator(".saved-photo").count(), 1);
    await settle(page, 2000);
    await page.click("#btn-save");
    await page.waitForTimeout(150);
    assert.equal(await page.locator(".saved-photo").count(), 0, "same look again: no photo");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("dressup.v1.looks")).length), 1);
    await close();
  });

  test("dragging a worn item off while the outfit changes underneath does not remove the new item", { todo: "BUG (minor): drag.js finishDrag removes by category, so if Surprise/keyboard swaps that category mid-drag, dropping the old item off the doll removes the NEW item" }, async () => {
    const { page, close } = await open();
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await settle(page, 600);
    await page.focus('#tray .item[data-item-id="dress-sea-princess"]');
    const [x, y] = await dollPoint(page, 150, 330);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 30, y, { steps: 4 });
    await page.keyboard.press("Enter"); // wears sea-princess while ice-queen is being dragged
    const tray = await page.locator("#tray").boundingBox();
    await page.mouse.move(tray.x + 40, tray.y + 40, { steps: 10 });
    await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-sea-princess" });
    await close();
  });
});

/* ------------------------------------------------------------------ state */

describe("state and storage", () => {
  const garbage = [
    ["not json", "{{{oops"],
    ["array", "[1,2,3]"],
    ["number", "42"],
    ["null", "null"],
    ["wrong types", JSON.stringify({ dresses: 5, hats: { id: "hat-tiara" }, glasses: ["glasses-round"], shoes: true })],
    ["unknown ids", JSON.stringify({ dresses: "dress-nope", hats: "hat-tiara", wings: "wings-fairy", bags: "hat-bow" })],
    ["proto", '{"__proto__":{"dresses":"dress-ice-queen"},"constructor":"x","hats":"hat-tiara"}'],
    ["huge", JSON.stringify({ dresses: "x".repeat(2_000_000), hats: "hat-tiara" })],
  ];
  for (const [name, value] of garbage) {
    test(`tampered current outfit (${name}) still loads`, async () => {
      const { page, errors, close } = await open({
        init: { fn: ([v]) => { if (!sessionStorage.getItem("t15")) { sessionStorage.setItem("t15", "1"); localStorage.setItem("dressup.v1.current", v); if (v.length < 1e5) { localStorage.setItem("dressup.v1.looks", v); localStorage.setItem("dressup.v1.muted", v); } } }, arg: [value] },
      });
      const w = await wornOnDoll(page);
      for (const [cat, id] of Object.entries(w)) assert.ok(id.startsWith(cat === "dresses" ? "dress-" : cat.replace(/es$|s$/, "")), `${cat}=${id}`);
      if (name === "unknown ids" || name === "huge" || name === "proto") assert.equal(w.hats, "hat-tiara", "valid part kept");
      await page.click('#tray .item[data-item-id="dress-ice-queen"]');
      await page.click("#btn-looks");
      await page.waitForSelector("#looks-panel[open]");
      await page.keyboard.press("Escape");
      await settle(page, 400);
      await assertConsistent(page, `garbage ${name}`);
      assert.deepEqual(errors, []);
      await close();
    });
  }

  test("tampered saved looks list: bad entries skipped, good ones shown", async () => {
    const looks = [
      null, 5, "x", { id: 7, worn: { dresses: "dress-ice-queen" } }, { id: "a", worn: "nope" },
      { id: "good", worn: { dresses: "dress-ice-queen", hats: "hat-tiara" }, savedAt: "2026-01-01" },
      { id: "good", worn: { dresses: "dress-sea-princess" } },               // duplicate id
      { id: "ghost", worn: { wings: "wings-fairy" } },                          // unknown category only
      { id: "<img src=x onerror=alert(1)>", worn: { dresses: "dress-rose-dream" } }, // injection attempt
    ];
    const { page, errors, close } = await open({
      init: { fn: ([v]) => { if (!sessionStorage.getItem("t15")) { sessionStorage.setItem("t15", "1"); localStorage.setItem("dressup.v1.looks", v); } }, arg: [JSON.stringify(looks)] },
    });
    let dialogs = 0; page.on("dialog", (d) => { dialogs++; d.dismiss(); });
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    const n = await page.locator(".look").count();
    assert.ok(n >= 2 && n <= 3, `looks shown: ${n}`);
    assert.equal(await page.locator("#looks-grid img").count(), 0, "no HTML injection");
    await page.click(".look-wear >> nth=0");
    await page.waitForSelector("#looks-panel:not([open])", { state: "attached" });
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-ice-queen", hats: "hat-tiara" });
    // the look with only unknown items puts on nothing but must not crash
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    const ghostIdx = await page.evaluate(() => [...document.querySelectorAll(".look")].findIndex((l) => l.dataset.lookId === "ghost"));
    if (ghostIdx >= 0) { await page.click(`.look-wear >> nth=${ghostIdx}`); await page.waitForSelector("#looks-panel:not([open])", { state: "attached" }); }
    else { await page.keyboard.press("Escape"); }
    await settle(page, 300);
    await assertConsistent(page, "after tampered looks");
    assert.equal(dialogs, 0);
    assert.deepEqual(errors, []);
    await close();
  });

  test("localStorage.setItem throws (quota/private): still playable, no errors", async () => {
    const { page, errors, close } = await open({ init: { fn: () => { Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); }; } } });
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await page.click("#btn-surprise");
    await page.click("#btn-save");
    await page.click("#btn-sound");
    assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true");
    await settle(page, 1900);
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    assert.equal(await page.locator(".look").count(), 1, "in-memory looks still listed");
    await page.keyboard.press("Escape");
    await assertConsistent(page, "setItem throws", { storage: false });
    assert.deepEqual(errors, []);
    await close();
  });

  test("window.localStorage itself throws (blocked storage): still playable", async () => {
    const { page, errors, close } = await open({ init: { fn: () => { Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("denied", "SecurityError"); } }); } } });
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await selectCat(page, "hats");
    await page.click('#tray .item[data-item-id="hat-tiara"]');
    await page.click("#btn-save");
    await page.click("#btn-sound");
    await settle(page, 1900);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-ice-queen", hats: "hat-tiara" });
    await assertConsistent(page, "localStorage blocked", { storage: false });
    assert.deepEqual(errors, []);
    await close();
  });

  test("localStorage undefined: still playable", async () => {
    const { page, errors, close } = await open({ init: { fn: () => { Object.defineProperty(window, "localStorage", { configurable: true, value: undefined }); } } });
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await page.click("#btn-surprise");
    await settle(page, 500);
    await assertConsistent(page, "localStorage undefined", { storage: false });
    assert.deepEqual(errors, []);
    await close();
  });

  test("reload keeps the outfit and the mute setting", async () => {
    const { page, errors, close } = await open();
    await page.click("#btn-surprise");
    await settle(page, 300);
    const w = await wornOnDoll(page);
    await page.click("#btn-sound");
    await page.reload();
    await page.waitForSelector(".app.is-ready");
    assert.deepEqual(await wornOnDoll(page), w);
    assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "true");
    assert.equal(await page.evaluate(() => document.getElementById("btn-sound").classList.contains("is-muted")), true);
    await assertConsistent(page, "after reload");
    await page.click("#btn-sound");
    await page.reload();
    await page.waitForSelector(".app.is-ready");
    assert.equal(await page.getAttribute("#btn-sound", "aria-pressed"), "false");
    assert.deepEqual(errors, []);
    await close();
  });
});

/* ------------------------------------------------------------------ layout, resize, zoom */

async function noOverflow(page, label) {
  const o = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1 || document.documentElement.scrollHeight > vh + 1) out.push(`page scrolls ${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}`);
    for (const sel of ["#stage", "#categories", "#tray", ".tools", ".doll-frame"]) {
      const r = document.querySelector(sel).getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push(`${sel} outside viewport ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
      if (r.width < 20 || r.height < 20) out.push(`${sel} collapsed ${r.width}x${r.height}`);
    }
    for (const b of document.querySelectorAll(".tools button, .cat-btn")) {
      const r = b.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push(`${b.id || b.dataset.category} offscreen`);
      if (Math.min(r.width, r.height) < 63.5) out.push(`${b.id || b.dataset.category} only ${Math.round(r.width)}px`);
    }
    for (const b of document.querySelectorAll("#tray .item")) {
      const r = b.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 63.5) out.push(`${b.dataset.itemId} only ${Math.round(r.width)}px`);
    }
    // the doll should be a decent size
    const d = document.getElementById("doll").getBoundingClientRect();
    if (d.height < Math.min(vh * 0.35, 260)) out.push(`doll too small ${Math.round(d.height)}px`);
    return out;
  });
  assert.deepEqual(o, [], `${label}: ${o.join("; ")}`);
}

/** Do the header, categories, stage and tray overlap each other? */
const overlaps = (page) => page.evaluate(() => {
  const els = { tools: ".tools", cats: "#categories", tray: "#tray", doll: ".doll-frame" };
  const r = Object.fromEntries(Object.entries(els).map(([k, s]) => [k, document.querySelector(s).getBoundingClientRect()]));
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const out = [];
  const keys = Object.keys(r);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (hit(r[keys[i]], r[keys[j]])) out.push(`${keys[i]}/${keys[j]}`);
  return out;
});

describe("layout and resizing", () => {
  const sizes = [
    ["desktop", { width: 1366, height: 768 }], ["laptop-small", { width: 1024, height: 640 }], ["phone", { width: 390, height: 844 }],
    ["small-phone", { width: 360, height: 640 }, "BUG (minor/polish): at 360x640 the category pill (6x64px buttons + padding ~452px) is taller than its grid row, so it overlaps the action bar above and the tray below; the selected (scaled) Dresses button covers the bottom of the toolbar (style.css portrait max-height:700px block)"], ["phone-landscape", { width: 844, height: 390 }], ["ipad", { width: 820, height: 1180 }],
    ["ipad-landscape", { width: 1180, height: 820 }], ["huge", { width: 2560, height: 1440 }],
  ];
  for (const [name, viewport, todo] of sizes) {
    test(`${name} ${viewport.width}x${viewport.height}: no overflow, targets >= 64px, no overlapping regions`, todo ? { todo } : {}, async () => {
      const { page, errors, close } = await open({ viewport });
      await page.click("#btn-surprise");
      await settle(page, 1600);
      await noOverflow(page, name);
      assert.deepEqual(await overlaps(page), [], `${name}: regions overlap`);
      await page.screenshot({ path: join(SHOTS, `teen-${name}.png`) });
      assert.deepEqual(errors, []);
      await close();
    });
  }

  test("resize desktop -> phone -> landscape phone -> desktop while dressed; drag-to-wear still hits the doll", async () => {
    const { page, errors, close } = await open();
    await page.click("#btn-surprise");
    await settle(page, 600);
    const w = await wornOnDoll(page);
    for (const vp of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1366, height: 768 }, { width: 600, height: 600 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      await noOverflow(page, `${vp.width}x${vp.height}`);
      assert.deepEqual(await wornOnDoll(page), w);
      // doll keeps 1:2 proportions
      const d = await page.locator(".doll-frame").boundingBox();
      assert.ok(Math.abs(d.height / d.width - 2) < 0.05, `doll ratio ${d.width}x${d.height}`);
      // drag a necklace onto the doll's neck
      await selectCat(page, "necklaces");
      const target = w.necklaces === "necklace-pearls" ? "necklace-choker" : "necklace-pearls";
      await dragItemTo(page, target, await dollPoint(page, 150, 200));
      await settle(page);
      assert.equal((await wornOnDoll(page)).necklaces, target, `drag-to-wear at ${vp.width}x${vp.height}`);
      w.necklaces = target;
      await assertConsistent(page, `after resize ${vp.width}x${vp.height}`);
    }
    assert.deepEqual(errors, []);
    await close();
  });

  test("deviceScaleFactor 2 and 3: drag and tap work", async () => {
    for (const dpr of [2, 3]) {
      const { page, errors, close } = await open({ deviceScaleFactor: dpr, viewport: { width: 1000, height: 700 } });
      await dragItemTo(page, "dress-rose-dream", await dollPoint(page, 150, 300));
      await settle(page);
      assert.deepEqual(await wornOnDoll(page), { dresses: "dress-rose-dream" });
      assert.deepEqual(errors, []);
      await close();
    }
  });

  test("CSS zoom 200% on <html>: layout still fits and drag works", { todo: "BUG (polish, contrived): with CSS zoom on <html>, .app height:100dvh is zoomed too, so the layout is twice the viewport and the doll is pushed off-screen (style.css .app height). Real browser zoom (dpr) is fine." }, async () => {
    const { page, errors, close } = await open({ viewport: { width: 2000, height: 1400 } });
    await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
    await page.waitForTimeout(300);
    await noOverflow(page, "css zoom 2");
    await dragItemTo(page, "dress-rose-dream", await dollPoint(page, 150, 300));
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-rose-dream" }, "drop on doll under zoom");
    // drag back off to the tray
    const [x, y] = await dollPoint(page, 150, 330);
    const tray = await page.locator("#tray").boundingBox();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 20, y, { steps: 3 });
    await page.mouse.move(tray.x + tray.width / 2, tray.y + tray.height / 2, { steps: 12 }); await page.mouse.up();
    await settle(page);
    assert.deepEqual(await wornOnDoll(page), {});
    await page.screenshot({ path: join(SHOTS, "teen-zoom200.png") });
    assert.deepEqual(errors, []);
    await close();
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`touch drag ${viewport.width}x${viewport.height}: tray -> doll wears, doll -> tray removes; sideways swipe scrolls the tray`, async () => {
      const { page, ctx, errors, close } = await open({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
      const cdp = await ctx.newCDPSession(page);
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
      const swipe = async ([x0, y0], [x1, y1], n = 15) => {
        await touch("touchStart", x0, y0);
        for (let i = 1; i <= n; i++) { await touch("touchMove", x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); await page.waitForTimeout(16); }
        await touch("touchEnd");
      };
      const doll = await dollPoint(page, 150, 300);
      await swipe(await itemCenter(page, "dress-snow-sister"), doll);
      await settle(page);
      assert.deepEqual(await wornOnDoll(page), { dresses: "dress-snow-sister" });
      const tray = await page.locator("#tray").boundingBox();
      await swipe([doll[0], doll[1] + 30], [tray.x + tray.width / 2, tray.y + tray.height / 2]);
      await settle(page);
      assert.deepEqual(await wornOnDoll(page), {});
      if (viewport.width < viewport.height) {
        await swipe([tray.x + tray.width - 40, tray.y + tray.height / 2], [tray.x + 40, tray.y + tray.height / 2], 10);
        await settle(page, 600);
        assert.ok(await page.evaluate(() => document.getElementById("tray").scrollLeft) > 50, "tray scrolled");
        assert.deepEqual(await wornOnDoll(page), {}, "a swipe is not a tap");
      }
      await assertConsistent(page, "touch drags");
      assert.deepEqual(errors, []);
      await close();
    });
  }

  test("touch: tap an item on a phone wears it, tap on doll removes it", async () => {
    const { page, errors, close } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const [x, y] = await itemCenter(page, "dress-ice-queen");
    await page.touchscreen.tap(x, y);
    await settle(page, 600);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-ice-queen" });
    await page.touchscreen.tap(...(await dollPoint(page, 150, 330)));
    await settle(page, 600);
    assert.deepEqual(await wornOnDoll(page), {});
    await assertConsistent(page, "touch taps");
    assert.deepEqual(errors, []);
    await close();
  });
});

/* ------------------------------------------------------------------ layering */

describe("layering", () => {
  test("slot DOM order matches LAYER_ORDER and every item lands in its own slot", async () => {
    const { page, errors, close } = await open();
    const all = await page.evaluate(async () => (await import("./js/catalog.js")).ITEMS.map((i) => [i.id, i.category]));
    for (const cat of CATS) {
      await selectCat(page, cat);
      for (const [id, c] of all.filter(([, c]) => c === cat)) {
        await page.click(`#tray .item[data-item-id="${id}"]`);
        const w = await wornOnDoll(page);
        assert.equal(w[c], id, `${id} should be in slot ${c}`);
      }
      await assertConsistent(page, `after wearing every ${cat}`, { idle: false });
    }
    assert.deepEqual(errors, []);
    await close();
  });

  test("paint order: necklace over dress, glasses over hair, hat on top, bag in front of dress, shoes under gowns", async () => {
    const { page, errors, close } = await open();
    const outfit = { dresses: "dress-golden-ballroom", necklaces: "necklace-pearls", glasses: "glasses-round", hats: "hat-tiara", bags: "bag-heart-purse", shoes: "shoes-pink-heels" };
    await page.evaluate((o) => { localStorage.setItem("dressup.v1.current", JSON.stringify(o)); }, outfit);
    await page.reload(); await page.waitForSelector(".app.is-ready");
    await settle(page, 800);
    assert.deepEqual(await wornOnDoll(page), outfit);
    // elementFromPoint tells us what is painted on top
    const topAt = (x, y) => page.evaluate(([x, y]) => {
      const svg = document.getElementById("doll");
      const p = svg.createSVGPoint(); p.x = x; p.y = y;
      const q = p.matrixTransform(svg.getScreenCTM());
      const el = document.elementFromPoint(q.x, q.y);
      return el?.closest(".worn-item")?.dataset.itemId || el?.closest("g[id]")?.id || el?.tagName;
    }, [x, y]);
    const bbox = (id) => page.evaluate((id) => { const b = document.querySelector(`.worn-item[data-item-id="${id}"]`).getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }, id);
    const neck = await bbox("necklace-pearls");
    let necklaceOnTop = 0, samples = 0;
    for (let y = neck.y + 2; y < neck.y + neck.height; y += 6) for (let x = neck.x + 2; x < neck.x + neck.width; x += 6) {
      samples++;
      if ((await topAt(x, y)) === "necklace-pearls") necklaceOnTop++;
    }
    assert.ok(necklaceOnTop > 0, `necklace is painted on top of the dress somewhere (${necklaceOnTop}/${samples})`);
    // shoes: a long gown's hem must not hide the shoes completely, and the gown paints over the shoe tops
    const shoes = await bbox("shoes-pink-heels");
    let shoeOnTop = 0;
    for (let y = shoes.y + 1; y < shoes.y + shoes.height; y += 3) for (let x = shoes.x + 1; x < shoes.x + shoes.width; x += 3) if ((await topAt(x, y)) === "shoes-pink-heels") shoeOnTop++;
    assert.ok(shoeOnTop > 5, "shoes visible under the long gown");
    assert.equal(await topAt(133, 95), "glasses-round", "glasses over the left eye/hair");
    assert.equal(await topAt(167, 95), "glasses-round", "glasses over the right eye");
    const hat = await bbox("hat-tiara");
    assert.equal(await topAt(hat.x + hat.width / 2, hat.y + hat.height * 0.6), "hat-tiara", "hat on top");
    const bag = await bbox("bag-heart-purse");
    assert.equal(await topAt(bag.x + bag.width / 2, bag.y + bag.height * 0.7), "bag-heart-purse", "bag in front");
    // DOM order is what decides painting
    const order = await page.evaluate(() => [...document.querySelectorAll("#doll .worn-item")].map((e) => e.closest(".slot").dataset.slot));
    assert.deepEqual(order, LAYER_ORDER);
    assert.deepEqual(errors, []);
    await close();
  });

  test("every item sits on its anchor (bbox centre near the contract position)", async () => {
    const { page, errors, close } = await open();
    const ANCHOR = { hats: [150, 45, 70, 70], glasses: [150, 95, 25, 25], necklaces: [150, 185, 30, 45], shoes: [150, 560, 30, 35], bags: [212, 360, 30, 50], dresses: [150, 320, 40, 120] };
    const bad = await page.evaluate(async (ANCHOR) => {
      const { ITEMS } = await import("./js/catalog.js");
      const svg = document.getElementById("doll");
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      svg.appendChild(g);
      const out = [];
      for (const it of ITEMS) {
        g.innerHTML = it.svg;
        const b = g.getBBox();
        const [ax, ay, tx, ty] = ANCHOR[it.category];
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        if (Math.abs(cx - ax) > tx || Math.abs(cy - ay) > ty) out.push(`${it.id} centre ${cx.toFixed(0)},${cy.toFixed(0)}`);
        // thumb should contain most of the art
        const [x, y, w, h] = it.thumb;
        const ix = Math.max(0, Math.min(x + w, b.x + b.width) - Math.max(x, b.x));
        const iy = Math.max(0, Math.min(y + h, b.y + b.height) - Math.max(y, b.y));
        if ((ix * iy) / (b.width * b.height) < 0.9) out.push(`${it.id} thumb crops the art (${((ix * iy) / (b.width * b.height) * 100).toFixed(0)}% visible)`);
      }
      g.remove();
      return out;
    }, ANCHOR);
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
    await close();
  });
});

/* ------------------------------------------------------------------ accessibility */

describe("accessibility", () => {
  test("every button has an accessible name; no duplicate ids outside SVG art; landmarks named", async () => {
    const { page, errors, close } = await open();
    await page.click("#btn-surprise");
    await page.click("#btn-save");
    await settle(page, 1900);
    await page.click("#btn-looks");
    await page.waitForSelector("#looks-panel[open]");
    const r = await page.evaluate(() => {
      const unnamed = [...document.querySelectorAll("button")].filter((b) => !(b.getAttribute("aria-label") || b.textContent.trim() || b.getAttribute("title"))).map((b) => b.outerHTML.slice(0, 80));
      const ids = [...document.querySelectorAll("[id]")].filter((e) => !e.closest("svg")).map((e) => e.id);
      const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
      return { unnamed, dupes, lang: document.documentElement.lang, title: document.title };
    });
    assert.deepEqual(r.unnamed, []);
    assert.deepEqual(r.dupes, []);
    assert.equal(r.lang, "en");
    assert.ok(r.title);
    const snap = await page.locator("body").ariaSnapshot();
    assert.ok(!/button\s*$/m.test(snap.replace(/button "[^"]+"/g, "")), "an unnamed button in the a11y tree");
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await close();
  });

  test("duplicate SVG ids (doll/tray/ghost/looks) are reported", async () => {
    const { page, close } = await open();
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    const dupes = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    });
    // Not a failure (SVG art is repeated on purpose), but every reference must still resolve to a rendered definition:
    assert.ok(Array.isArray(dupes));
    assert.deepEqual(await brokenPaintRefs(page), []);
    await close();
  });

  test("gradients still render after switching categories, dragging, and opening/closing looks", async () => {
    const { page, errors, close } = await open();
    await page.click('#tray .item[data-item-id="dress-ice-queen"]');
    await page.click("#btn-save");
    await settle(page, 1900);
    for (const cat of [...CATS, "dresses"]) await selectCat(page, cat);
    await page.click("#btn-looks"); await page.waitForSelector("#looks-panel[open]");
    assert.deepEqual(await brokenPaintRefs(page), [], "while looks open");
    await page.keyboard.press("Escape"); await page.waitForSelector("#looks-panel:not([open])", { state: "attached" });
    // mid-drag of the worn dress
    const [x, y] = await dollPoint(page, 150, 330);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y, { steps: 5 });
    assert.deepEqual(await brokenPaintRefs(page), [], "mid-drag");
    await page.mouse.move(x, y, { steps: 5 }); await page.mouse.up();
    await settle(page);
    assert.deepEqual(await brokenPaintRefs(page), [], "after everything");
    // pixels: the worn dress and its tray thumbnail are not blank/flat/black
    for (const sel of ['.worn-item[data-item-id="dress-ice-queen"]', '#tray .item[data-item-id="dress-ice-queen"] .thumb', '#tray .item[data-item-id="dress-snow-sister"] .thumb']) {
      const st = await pixelStats(page, await page.locator(sel).screenshot());
      assert.ok(st.darkFrac < 0.15, `${sel}: ${Math.round(st.darkFrac * 100)}% near-black`);
      assert.ok(st.colors > 40, `${sel}: only ${st.colors} colours (flat?)`);
    }
    assert.deepEqual(errors, []);
    await close();
  });

  test("text contrast: the title meets 3:1 (large text) against the page", { todo: "BUG (minor a11y): the blue end (#4fb3ff) of the title gradient is ~2.6:1 on the pastel background, under 3:1 for large text (style.css .title-text)" }, async () => {
    const { page, close } = await open();
    const ratios = await page.evaluate(() => {
      const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      // the title is a gradient #ff4f9a -> #c45cff -> #4fb3ff on a pastel page (~#ffe6f3 .. #f4e6ff)
      const bg = [[255, 230, 243], [244, 230, 255]];
      return [[255, 79, 154], [196, 92, 255], [79, 179, 255]].map((c) => Math.min(...bg.map((b) => ratio(c, b))));
    });
    for (const r of ratios) assert.ok(r >= 3, `title colour stop contrast ${r.toFixed(2)}:1`);
    await close();
  });

  test("prefers-reduced-motion: no errors, no sky animation, drag/save/surprise still work and clean up", async () => {
    const { page, errors, close } = await open({ reducedMotion: "reduce" });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".sky")).display), "none");
    await dragItemTo(page, "dress-ice-queen", await dollPoint(page, 150, 300));
    await settle(page, 400);
    assert.deepEqual(await wornOnDoll(page), { dresses: "dress-ice-queen" });
    await page.click("#btn-surprise");
    await page.click("#btn-save");
    await settle(page, 1300);
    assert.equal(await page.locator(".saved-photo").count(), 0);
    await page.waitForFunction(() => !document.querySelector(".fx-layer"), null, { timeout: 3000 });
    assert.equal(await page.locator(".worn-item.is-new").count(), 0);
    await assertConsistent(page, "reduced motion");
    assert.deepEqual(errors, []);
    await close();
  });
});

/* ------------------------------------------------------------------ performance */

describe("performance", () => {
  test("200 random actions: consistent after every step, DOM and listeners do not grow, no errors", async () => {
    const { page, errors, close } = await open();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    const all = await page.evaluate(async () => (await import("./js/catalog.js")).ITEMS.map((i) => [i.id, i.category]));
    let seed = 1234;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const baseline = async () => { await settle(page, 1500); await page.waitForFunction(() => !document.querySelector(".fx-layer,.saved-photo"), null, { timeout: 5000 }); await cdp.send("HeapProfiler.collectGarbage"); return metrics(); };
    const m0 = await baseline();
    const nodes0 = await page.evaluate(() => document.getElementsByTagName("*").length);
    for (let i = 0; i < 200; i++) {
      const a = rnd();
      if (a < 0.25) { const c = pick(CATS); await selectCat(page, c); }
      else if (a < 0.5) {
        const sel = await page.evaluate(() => document.querySelector(".cat-btn[aria-pressed=true]").dataset.category);
        const [id] = pick(all.filter(([, c]) => c === sel));
        await page.click(`#tray .item[data-item-id="${id}"]`);
      } else if (a < 0.62) {
        const sel = await page.evaluate(() => document.querySelector(".cat-btn[aria-pressed=true]").dataset.category);
        const [id] = pick(all.filter(([, c]) => c === sel));
        await dragItemTo(page, id, await dollPoint(page, 150, 250 + rnd() * 200), { steps: 4 });
      } else if (a < 0.7) await page.click("#btn-surprise");
      else if (a < 0.76) await page.click("#btn-reset");
      else if (a < 0.8) await page.click("#btn-save");
      else if (a < 0.84) { await page.click("#btn-looks"); await page.waitForSelector("#looks-panel[open]"); await page.keyboard.press("Escape"); await page.waitForSelector("#looks-panel:not([open])", { state: "attached" }); }
      else if (a < 0.9) { const w = await wornOnDoll(page); const cats = Object.keys(w); if (cats.length) { const bb = await page.locator(`#doll .slot[data-slot="${pick(cats)}"] .worn-item`).boundingBox(); if (bb) await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); } }
      else if (a < 0.95) await page.click("#btn-sound");
      else await page.keyboard.press("Tab");
      const bad = await inconsistencies(page, { idle: false });
      assert.deepEqual(bad, [], `step ${i}: ${bad.join("; ")}`);
    }
    const m1 = await baseline();
    await assertConsistent(page, "after 200 actions");
    const nodes1 = await page.evaluate(() => document.getElementsByTagName("*").length);
    const leftovers = await page.evaluate(() => document.querySelectorAll(".drag-ghost, .fx-layer, .fx-p, .saved-photo").length);
    assert.equal(leftovers, 0, "ghosts/sparkles/photos left behind");
    assert.ok(m1.JSEventListeners - m0.JSEventListeners < 50, `listeners ${m0.JSEventListeners} -> ${m1.JSEventListeners}`);
    // DOM varies with what is worn/which category is shown; allow that but not unbounded growth
    assert.ok(nodes1 < nodes0 + 3000, `DOM nodes ${nodes0} -> ${nodes1}`);
    assert.ok(m1.JSHeapUsedSize < 60e6, `heap ${Math.round(m1.JSHeapUsedSize / 1e6)} MB`);
    assert.ok(m1.JSHeapUsedSize - m0.JSHeapUsedSize < 15e6, `heap grew ${Math.round((m1.JSHeapUsedSize - m0.JSHeapUsedSize) / 1e6)} MB`);
    assert.deepEqual(errors, []);
    await close();
  });
});
