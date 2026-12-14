// TEST-15: extra edge cases for outfit.js against the real catalog (BACKEND owns outfit.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOutfit, randomOutfit } from "../public/dress-up/js/outfit.js";
import { ITEMS, CATEGORIES } from "../public/dress-up/js/catalog.js";
import { seededRandom } from "../public/dress-up/js/fx.js";

test("load ignores prototype-ish and inherited keys, and non-object input", () => {
  const o = createOutfit();
  o.load(JSON.parse('{"__proto__":{"dresses":"dress-ice-queen"},"constructor":"x","toString":"hat-tiara","hats":"hat-tiara"}'));
  assert.deepEqual(o.worn(), { hats: "hat-tiara" });
  assert.equal(Object.getPrototypeOf(o.worn()), Object.prototype);
  for (const bad of [null, undefined, 5, "dress-ice-queen", ["dress-ice-queen"], true]) {
    o.load(bad);
    assert.deepEqual(o.worn(), {});
  }
  const inherited = Object.create({ dresses: "dress-ice-queen" });
  o.load(inherited);
  assert.deepEqual(o.worn(), {});
});

test("worn() is a copy; mutating it or the change payload never changes the outfit", () => {
  const o = createOutfit();
  let payload;
  o.onChange((w) => { payload = w; w.hats = "hat-tiara"; });
  o.wear("dress-ice-queen");
  const w = o.worn(); w.dresses = "nope"; delete w.dresses;
  payload.dresses = "dress-sea-princess";
  assert.deepEqual(o.worn(), { dresses: "dress-ice-queen" });
});

test("wear/remove/toggle with garbage never throws or emits", () => {
  const o = createOutfit();
  let n = 0; o.onChange(() => n++);
  for (const bad of [undefined, null, 1, {}, "", "hat-nope", "__proto__", "toString"]) {
    assert.equal(o.wear(bad), false);
    assert.equal(o.toggle(bad), false);
    assert.equal(o.remove(bad), false);
    assert.equal(o.isWorn(bad), false);
  }
  assert.equal(o.remove("toString"), false);
  assert.equal(n, 0);
});

test("every catalog item can be worn and replaces only its own category", () => {
  const o = createOutfit();
  for (const it of ITEMS) {
    const before = o.worn();
    assert.equal(o.wear(it.id), true, it.id);
    const after = o.worn();
    assert.equal(after[it.category], it.id);
    for (const c of CATEGORIES.map((c) => c.id)) if (c !== it.category) assert.equal(after[c], before[c]);
  }
});

test("randomOutfit with the real catalog: always a dress, valid ids, never the current outfit, spreads over items", () => {
  const rng = seededRandom(99);
  const byId = new Map(ITEMS.map((i) => [i.id, i]));
  let current = null;
  const seenDresses = new Set();
  for (let i = 0; i < 500; i++) {
    const next = randomOutfit(ITEMS, rng, current);
    assert.ok(next.dresses, "has a dress");
    for (const [cat, id] of Object.entries(next)) assert.equal(byId.get(id)?.category, cat);
    if (current) assert.notDeepEqual(next, current);
    seenDresses.add(next.dresses);
    current = next;
  }
  assert.equal(seenDresses.size, ITEMS.filter((i) => i.category === "dresses").length, "every dress shows up eventually");
});

test("randomOutfit with a stuck rng still changes something", () => {
  const stuck = () => 0;
  const a = randomOutfit(ITEMS, stuck, null);
  const b = randomOutfit(ITEMS, stuck, a);
  assert.notDeepEqual(a, b);
  const one = () => 0.9999999;
  assert.ok(randomOutfit(ITEMS, one, null).dresses);
});
