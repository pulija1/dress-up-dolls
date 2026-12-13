// TEST-15: unit tests for the pure helpers exported by drag.js and fx.js (no DOM needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isInsideRect, expandRect, thumbToScreenRect, pxPerUnit, ghostSize, passedThreshold, ghostTransform,
  DRAG_THRESHOLD_PX, TAP_MAX_MS, DOLL_HIT_GROW, MIN_GHOST_PX, handlesKeyboard, initDrag,
} from "../public/js/drag.js";
import {
  seededRandom, isFullOutfit, sparkleParticles, particleKeyframes, confettiPieces, noteFreq,
  soundRecipe, recipeDuration, prefersReducedMotion, SOUND_NAMES, MUTE_KEY, CANDY, DEFAULT_CATEGORIES,
  playSound, setMuted, isMuted, sparkleAt, poofAt, confetti, shimmerAt, initFx,
} from "../public/js/fx.js";
import { CATEGORIES } from "../public/js/catalog.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

/* ================================ drag.js ================================ */

test("drag constants are sane for toddlers", () => {
  assert.ok(DRAG_THRESHOLD_PX >= 4 && DRAG_THRESHOLD_PX <= 16);
  assert.ok(TAP_MAX_MS >= 300);
  assert.ok(DOLL_HIT_GROW >= 0 && DOLL_HIT_GROW < 1);
  assert.ok(MIN_GHOST_PX >= 44);
  assert.equal(handlesKeyboard, true);
});

test("isInsideRect: both rect shapes, edges inclusive, padding, null", () => {
  const r = { left: 10, top: 20, width: 100, height: 50 };
  assert.equal(isInsideRect(10, 20, r), true);         // top-left corner
  assert.equal(isInsideRect(110, 70, r), true);        // bottom-right corner (inclusive)
  assert.equal(isInsideRect(110.01, 70, r), false);
  assert.equal(isInsideRect(9.99, 40, r), false);
  assert.equal(isInsideRect(5, 40, r, 5), true);       // padding
  assert.equal(isInsideRect(50, 40, { left: 10, top: 20, right: 110, bottom: 70 }), true);
  assert.equal(isInsideRect(50, 40, null), false);
  assert.equal(isInsideRect(NaN, 40, r), false);
});

test("expandRect grows by frac in total, centred", () => {
  const r = expandRect({ left: 100, top: 100, width: 200, height: 400 }, 0.1);
  close(r.left, 90); close(r.top, 80); close(r.width, 220); close(r.height, 440);
  close(r.right, 310); close(r.bottom, 520);
  const same = expandRect({ left: 1, top: 2, width: 3, height: 4 }, 0);
  assert.deepEqual(same, { left: 1, top: 2, width: 3, height: 4, right: 4, bottom: 6 });
  // default grow is DOLL_HIT_GROW
  const d = expandRect({ left: 0, top: 0, width: 100, height: 100 });
  close(d.width, 100 * (1 + DOLL_HIT_GROW));
});

test("expandRect + isInsideRect: a point just outside the doll still counts (forgiving hit area)", () => {
  const doll = { left: 100, top: 0, width: 300, height: 600 };
  const hit = expandRect(doll);
  assert.equal(isInsideRect(99, 300, hit), true);
  assert.equal(isInsideRect(100 - 300 * DOLL_HIT_GROW, 300, hit), false);
});

test("expandRect with a {left,top,right,bottom} rect (no width/height) gives NaN", { todo: "minor: expandRect only accepts width/height rects while isInsideRect accepts both shapes" }, () => {
  const r = expandRect({ left: 0, top: 0, right: 10, bottom: 10 }, 0.1);
  assert.ok(Number.isFinite(r.width));
});

test("thumbToScreenRect maps doll units through a CTM", () => {
  const ctm = { a: 2, b: 0, c: 0, d: 2, e: 50, f: 10 };
  assert.deepEqual(thumbToScreenRect([10, 20, 30, 40], ctm), { left: 70, top: 50, width: 60, height: 80, right: 130, bottom: 130 });
  assert.deepEqual(thumbToScreenRect([1, 2, 3, 4], null), { left: 1, top: 2, width: 3, height: 4, right: 4, bottom: 6 });
});

test("pxPerUnit: scale from CTM, 1 for null/zero/NaN", () => {
  assert.equal(pxPerUnit({ a: 3, b: 4 }), 5);
  assert.equal(pxPerUnit(null), 1);
  assert.equal(pxPerUnit({ a: 0, b: 0 }), 1);
  assert.equal(pxPerUnit({ a: NaN, b: 0 }), 1);
});

test("ghostSize keeps aspect ratio and never goes below the minimum long side", () => {
  assert.deepEqual(ghostSize([0, 0, 100, 50], 2), { width: 200, height: 100 });
  const tiny = ghostSize([0, 0, 10, 5], 1);
  close(Math.max(tiny.width, tiny.height), MIN_GHOST_PX);
  close(tiny.width / tiny.height, 2);
  const custom = ghostSize([0, 0, 10, 10], 1, 80);
  assert.deepEqual(custom, { width: 80, height: 80 });
});

test("passedThreshold is strict and uses euclidean distance", () => {
  assert.equal(passedThreshold(0, 0, DRAG_THRESHOLD_PX, 0), false);
  assert.equal(passedThreshold(0, 0, DRAG_THRESHOLD_PX + 0.01, 0), true);
  assert.equal(passedThreshold(0, 0, 6, 6), DRAG_THRESHOLD_PX < Math.hypot(6, 6));
  assert.equal(passedThreshold(0, 0, 3, 4, 5), false);
  assert.equal(passedThreshold(0, 0, 3, 4, 4.9), true);
});

test("ghostTransform centres the box and formats numbers", () => {
  assert.equal(ghostTransform(100, 200, 40, 60), "translate3d(80.00px, 170.00px, 0) rotate(0.00deg) scale(1.0000)");
  assert.equal(ghostTransform(0, 0, 10, 10, -5.123, 1.1), "translate3d(-5.00px, -5.00px, 0) rotate(-5.12deg) scale(1.1000)");
  assert.ok(!ghostTransform(1, 2, 3, 4, 0, 1).includes("NaN"));
});

test("initDrag refuses to start without its parts", () => {
  assert.throws(() => initDrag({}));
  assert.throws(() => initDrag());
});

/* ================================ fx.js ================================ */

test("seededRandom is deterministic, in [0,1), and seeds differ", () => {
  const a = seededRandom(42), b = seededRandom(42), c = seededRandom(43);
  const xs = Array.from({ length: 200 }, () => a());
  assert.deepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notEqual(xs[0], c());
  assert.ok(new Set(xs).size > 190);
  // seed 0 / garbage still works
  const z = seededRandom(0); const v = z(); assert.ok(v >= 0 && v < 1);
  const g = seededRandom("nope"); assert.ok(Number.isFinite(g()));
});

test("isFullOutfit", () => {
  const all = Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c, `${c}-x`]));
  assert.equal(isFullOutfit(all), true);
  const { hats, ...noHat } = all;
  assert.equal(isFullOutfit(noHat), false);
  assert.equal(isFullOutfit(null), false);
  assert.equal(isFullOutfit({ ...all, bags: "" }), false);
  assert.equal(isFullOutfit(all, CATEGORIES), true);            // {id} objects
  assert.equal(isFullOutfit({ dresses: "d" }, ["dresses"]), true);
  assert.equal(isFullOutfit(all, []), false);
});

test("DEFAULT_CATEGORIES matches the catalog", () => {
  assert.deepEqual([...DEFAULT_CATEGORIES].sort(), CATEGORIES.map((c) => c.id).sort());
});

test("sparkleParticles: clamped count, deterministic, valid fields", () => {
  assert.equal(sparkleParticles(3, 1).length, 10);
  assert.equal(sparkleParticles(99, 1).length, 16);
  assert.equal(sparkleParticles(13, 1).length, 13);
  assert.equal(sparkleParticles(0, 1, { free: true }).length, 0);
  assert.equal(sparkleParticles(30, 1, { free: true }).length, 30);
  assert.deepEqual(sparkleParticles(12, 7), sparkleParticles(12, 7));
  for (const p of sparkleParticles(16, 5)) {
    assert.ok(["star", "heart", "dot", "twinkle"].includes(p.shape));
    assert.ok(CANDY.includes(p.color));
    for (const k of ["angle", "speed", "size", "spin", "duration", "delay", "lift"]) assert.ok(Number.isFinite(p[k]), k);
    assert.ok(p.duration > 0 && p.size > 0);
  }
});

test("particleKeyframes: offsets 0..1 ascending, finite transforms, fades out", () => {
  const p = sparkleParticles(12, 3)[0];
  const f = particleKeyframes(p, 10);
  assert.equal(f.length, 11);
  assert.equal(f[0].offset, 0);
  assert.equal(f.at(-1).offset, 1);
  for (let i = 1; i < f.length; i++) assert.ok(f[i].offset > f[i - 1].offset);
  assert.equal(f.at(-1).opacity, 0);
  assert.ok(f.every((k) => !/NaN|Infinity/.test(k.transform)));
});

test("confettiPieces: count, spread across width, finite", () => {
  const ps = confettiPieces(40, 9, 1000);
  assert.equal(ps.length, 40);
  assert.ok(ps.every((p) => p.x >= 0 && p.x <= 1000));
  assert.ok(Math.max(...ps.map((p) => p.x)) > 800 && Math.min(...ps.map((p) => p.x)) < 200);
  assert.ok(ps.every((p) => CANDY.includes(p.color) && p.duration > 0 && p.fall > 0 && p.fall < 1.2));
  assert.deepEqual(confettiPieces(5, 1, 100), confettiPieces(5, 1, 100));
});

test("noteFreq", () => {
  assert.equal(noteFreq(0), 440);
  close(noteFreq(12), 880);
  close(noteFreq(-12), 220);
});

test("soundRecipe: every contract sound exists, is short, quiet and valid", () => {
  assert.deepEqual([...SOUND_NAMES].sort(), ["click", "drop", "pick", "pop", "remove", "tada"]);
  for (const name of SOUND_NAMES) {
    const r = soundRecipe(name);
    assert.ok(r.length > 0, name);
    for (const n of r) {
      assert.ok(["sine", "triangle", "square", "sawtooth"].includes(n.type), name);
      assert.ok(n.freq > 20 && n.freq < 12000, `${name} freq`);
      if (n.to) assert.ok(n.to > 20 && n.to < 12000);
      assert.ok(n.start >= 0 && n.dur > 0, name);
      assert.ok(n.gain > 0 && n.gain <= 1, `${name} gain`);
    }
    assert.ok(recipeDuration(r) <= 1.5, `${name} too long for "nothing loud"`);
  }
  assert.deepEqual(soundRecipe("nope"), []);
  assert.equal(recipeDuration([]), 0);
  assert.equal(recipeDuration([{ start: 0.2, dur: 0.3 }, { start: 0, dur: 0.1 }]), 0.5);
});

test("fx in node (no DOM, no AudioContext): nothing throws", () => {
  assert.equal(prefersReducedMotion(), false);
  assert.equal(playSound("tada"), false);
  assert.equal(playSound("unknown"), false);
  assert.equal(typeof sparkleAt(10, 10), "number");
  assert.equal(sparkleAt(NaN, 10), 0);
  assert.equal(typeof poofAt(1, 2), "number");
  assert.equal(typeof confetti(), "number");
  assert.equal(typeof shimmerAt(1, 2), "number");
  const fx = initFx({});
  assert.equal(typeof fx.destroy, "function");
  fx.destroy();
});

test("setMuted/isMuted round-trip (storage missing is fine), mute key is namespaced", () => {
  assert.ok(MUTE_KEY.startsWith("dressup.v1."));
  const before = isMuted();
  assert.equal(setMuted(true), true);
  assert.equal(isMuted(), true);
  assert.equal(playSound("click"), false);
  assert.equal(setMuted(0), false);
  assert.equal(isMuted(), false);
  setMuted(before);
});
