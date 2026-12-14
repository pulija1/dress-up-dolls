// STORY-FX unit tests for public/story/js/scenery.js (node:test, no DOM, fake 2D context).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CONTRACT_SKIES = ["night", "starry-night", "snowy-night", "dusk", "underwater-night", "dreamy"];
const CONTRACT_EFFECTS = ["stars", "twinkle", "shooting-star", "moon", "moon-rise", "clouds", "fireflies", "snow", "bubbles",
  "sparkles", "sparkle-burst", "hearts", "petals", "northern-lights", "rainbow-glow", "lanterns", "zzz", "dim"];

/** A fake CanvasRenderingContext2D: a Proxy that records every call and property write, and returns a
 *  harmless object (itself a recorder) for anything like createRadialGradient / createPattern. */
function fakeCtx() {
  const log = [];
  const sub = new Proxy(function () {}, { get: (t, k) => (k === "then" ? undefined : () => sub), apply: () => sub });
  const state = {};
  const round = (v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : typeof v === "object" || typeof v === "function" ? "[obj]" : v);
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k in state) return state[k];
      if (k === "then" || typeof k === "symbol") return undefined;
      return (...args) => {
        for (const a of args) if (typeof a === "number") assert.ok(Number.isFinite(a), `${String(k)} got a non-finite number`);
        log.push(`${String(k)}(${args.map(round).join(",")})`);
        return sub;
      };
    },
    set(_, k, v) {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `${String(k)} = ${v}`);
      state[k] = v; log.push(`${String(k)}=${round(v)}`); return true;
    },
  });
  return { ctx, log };
}

const mod = await import("../public/story/js/scenery.js");
const { SKIES, SKY_NAMES, EFFECT_NAMES, EFFECT_LAYERS, createEffect, drawSky } = mod;

test("imports cleanly without a DOM", () => {
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof createEffect, "function");
  assert.equal(typeof drawSky, "function");
  assert.equal(mod.prefersReducedMotion(), false);
});

test("SKY_NAMES and EFFECT_NAMES equal the contract lists", () => {
  assert.deepEqual(SKY_NAMES, CONTRACT_SKIES);
  assert.deepEqual(EFFECT_NAMES, CONTRACT_EFFECTS);
  assert.deepEqual(Object.keys(SKIES).sort(), [...CONTRACT_SKIES].sort());
  for (const n of CONTRACT_EFFECTS) assert.ok(["far", "near"].includes(EFFECT_LAYERS[n]), n);
});

test("every sky draws over time and camera moves without throwing", () => {
  for (const name of SKY_NAMES) {
    const { ctx, log } = fakeCtx();
    for (let f = 0; f < 30; f++) {
      SKIES[name](ctx, 960, 540, f / 6, { x: 200 + f * 5, y: 300 - f * 3, zoom: 1 + f / 30, parallax: 1 });
    }
    SKIES[name](ctx, 960, 540, 3, null);
    SKIES[name](ctx, 960, 540, 3, undefined, { prefersReduced: true });
    assert.ok(log.length > 50, `${name} drew something`);
    const saves = log.filter((l) => l.startsWith("save(")).length, restores = log.filter((l) => l.startsWith("restore(")).length;
    assert.equal(saves, restores, `${name} balances save/restore`);
  }
  const { ctx } = fakeCtx();
  drawSky("no-such-sky", ctx, 960, 540, 1, {}); // falls back, never throws
});

for (const name of CONTRACT_EFFECTS) {
  test(`effect "${name}": update/draw over 300 frames with a fake context`, () => {
    for (const prefersReduced of [false, true]) {
      const fx = createEffect(name, { w: 960, h: 540, seed: 7, prefersReduced });
      assert.equal(typeof fx.update, "function");
      assert.equal(typeof fx.draw, "function");
      assert.equal(fx.known, true);
      const { ctx, log } = fakeCtx();
      for (let f = 0; f < 300; f++) {
        fx.update(1 / 60);
        fx.draw(ctx, f / 60, { x: 300 + Math.sin(f / 40) * 80, y: 300, zoom: 1 + f / 300, parallax: 1 });
      }
      assert.ok(log.length > 0, "drew something");
      const saves = log.filter((l) => l.startsWith("save(")).length, restores = log.filter((l) => l.startsWith("restore(")).length;
      assert.equal(saves, restores, "balanced save/restore");
      assert.equal(typeof fx.done, "boolean");
    }
  });
}

test("sparkle-burst finishes; fadeOut ends any effect", () => {
  const b = createEffect("sparkle-burst", { w: 960, h: 540, seed: 1 });
  for (let i = 0; i < 300; i++) b.update(1 / 60);
  assert.equal(b.done, true);
  const s = createEffect("snow", { w: 960, h: 540, seed: 1 });
  for (let i = 0; i < 60; i++) s.update(1 / 60);
  assert.equal(s.done, false);
  s.fadeOut(0.5);
  for (let i = 0; i < 60; i++) s.update(1 / 60);
  assert.equal(s.done, true);
});

test("unknown effect names are harmless", () => {
  const fx = createEffect("not-an-effect", { w: 960, h: 540 });
  const { ctx } = fakeCtx();
  fx.update(0.016); fx.draw(ctx, 0, null);
  assert.equal(fx.known, false);
});

test("deterministic: same seed gives the same frames, another seed differs", () => {
  const record = (name, seed) => {
    const fx = createEffect(name, { w: 960, h: 540, seed });
    const { ctx, log } = fakeCtx();
    for (let f = 0; f < 240; f++) { fx.update(1 / 60); if (f % 20 === 19) fx.draw(ctx, f / 60, { x: 300, y: 300, zoom: 1.2 }); }
    return log.join("\n");
  };
  for (const name of CONTRACT_EFFECTS) assert.equal(record(name, 42), record(name, 42), name);
  for (const name of ["stars", "snow", "fireflies", "petals", "bubbles", "lanterns", "hearts", "sparkles", "clouds"]) {
    assert.notEqual(record(name, 42), record(name, 43), name);
  }
  const sky = (name) => { const { ctx, log } = fakeCtx(); SKIES[name](ctx, 960, 540, 5.5, { x: 250, y: 320, zoom: 1.4 }); return log.join("\n"); };
  for (const name of SKY_NAMES) assert.equal(sky(name), sky(name), name);
});

test("dt in milliseconds is tolerated and huge steps are clamped", () => {
  const fx = createEffect("snow", { w: 960, h: 540, seed: 3 });
  const { ctx } = fakeCtx();
  fx.update(16.7); fx.update(1e9); fx.update(-1); fx.update(NaN);
  fx.draw(ctx, 1, {});
});

test("no banned names in scenery.js", () => {
  const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + (c <= "Z" ? 65 : 97)));
  const BANNED = ["Oneovr", "Ryfn", "Naan", "Qvfarl", "Sebmra", "Nevry", "Oryyr", "Zbnan", "Enchamry", "Pvaqreryyn", "Nheben",
    "Wnfzvar", "Znggry", "Oyhrl", "Ovatb", "Yhqb", "OOP"].map(rot13);
  const re = new RegExp(`\\b(${BANNED.join("|")})\\b`, "i");
  const src = readFileSync(fileURLToPath(new URL("../public/story/js/scenery.js", import.meta.url)), "utf8");
  const hits = src.split("\n").map((l, i) => (re.test(l) ? `${i + 1}: ${l.trim()}` : null)).filter(Boolean);
  assert.deepEqual(hits, []);
});
