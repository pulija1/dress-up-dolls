import { test } from "node:test";
import assert from "node:assert/strict";
import { createOutfit, randomOutfit } from "../public/dress-up/js/outfit.js";
import * as catalog from "../public/dress-up/js/catalog.js";

const ITEMS = [
  { id: "dress-a", category: "dresses", name: "A" },
  { id: "dress-b", category: "dresses", name: "B" },
  { id: "hat-a", category: "hats", name: "Hat A" },
  { id: "hat-b", category: "hats", name: "Hat B" },
  { id: "shoes-a", category: "shoes", name: "Shoes A" },
  { id: "bag-a", category: "bags", name: "Bag A" },
];

function recorded(o) {
  const events = [];
  o.onChange((worn, change) => events.push({ worn, change }));
  return events;
}

test("wear puts an item on and emits a wear event", () => {
  const o = createOutfit(ITEMS);
  const ev = recorded(o);
  assert.equal(o.wear("dress-a"), true);
  assert.deepEqual(o.worn(), { dresses: "dress-a" });
  assert.equal(o.isWorn("dress-a"), true);
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0].change, { type: "wear", category: "dresses", itemId: "dress-a", previous: null });
  assert.deepEqual(ev[0].worn, { dresses: "dress-a" });
});

test("wear replaces the item in the same category, keeps others", () => {
  const o = createOutfit(ITEMS);
  o.wear("dress-a");
  o.wear("hat-a");
  const ev = recorded(o);
  assert.equal(o.wear("dress-b"), true);
  assert.deepEqual(o.worn(), { dresses: "dress-b", hats: "hat-a" });
  assert.equal(o.isWorn("dress-a"), false);
  assert.equal(ev[0].change.previous, "dress-a");
});

test("wear of an unknown id returns false and changes nothing", () => {
  const o = createOutfit(ITEMS);
  o.wear("hat-a");
  const ev = recorded(o);
  assert.equal(o.wear("dress-nope"), false);
  assert.equal(o.wear(undefined), false);
  assert.deepEqual(o.worn(), { hats: "hat-a" });
  assert.equal(ev.length, 0);
});

test("wearing the same item again is a no-op", () => {
  const o = createOutfit(ITEMS);
  o.wear("hat-a");
  const ev = recorded(o);
  assert.equal(o.wear("hat-a"), false);
  assert.equal(ev.length, 0);
});

test("remove takes a category off; empty category is a no-op", () => {
  const o = createOutfit(ITEMS);
  o.wear("hat-a");
  const ev = recorded(o);
  assert.equal(o.remove("dresses"), false);
  assert.equal(o.remove("nonsense"), false);
  assert.equal(ev.length, 0);
  assert.equal(o.remove("hats"), true);
  assert.deepEqual(o.worn(), {});
  assert.deepEqual(ev[0].change, { type: "remove", category: "hats", itemId: "hat-a", previous: "hat-a" });
});

test("toggle wears, then removes", () => {
  const o = createOutfit(ITEMS);
  assert.equal(o.toggle("bag-a"), true);
  assert.equal(o.isWorn("bag-a"), true);
  assert.equal(o.toggle("bag-a"), true);
  assert.equal(o.isWorn("bag-a"), false);
  assert.equal(o.toggle("bag-zzz"), false);
});

test("clear empties; clear with nothing worn emits nothing", () => {
  const o = createOutfit(ITEMS);
  const ev = recorded(o);
  assert.equal(o.clear(), false);
  assert.equal(ev.length, 0);
  o.wear("dress-a");
  o.wear("shoes-a");
  assert.equal(o.clear(), true);
  assert.deepEqual(o.worn(), {});
  assert.equal(ev.at(-1).change.type, "clear");
  assert.equal(ev.length, 3);
});

test("load validates and emits exactly one load event", () => {
  const o = createOutfit(ITEMS);
  o.wear("bag-a");
  const ev = recorded(o);
  o.load({ dresses: "dress-b", hats: "shoes-a", shoes: "unknown", capes: "cape-x", bags: 42 });
  assert.deepEqual(o.worn(), { dresses: "dress-b" });
  assert.equal(ev.length, 1);
  assert.equal(ev[0].change.type, "load");
  assert.deepEqual(ev[0].worn, { dresses: "dress-b" });
});

test("load of junk gives an empty outfit", () => {
  for (const junk of [null, undefined, 5, "dress-a", ["dress-a"]]) {
    const o = createOutfit(ITEMS);
    o.wear("dress-a");
    o.load(junk);
    assert.deepEqual(o.worn(), {});
  }
});

test("worn() returns a copy", () => {
  const o = createOutfit(ITEMS);
  o.wear("dress-a");
  const w = o.worn();
  w.dresses = "hacked";
  w.hats = "hat-a";
  assert.deepEqual(o.worn(), { dresses: "dress-a" });
  o.onChange((worn) => { worn.dresses = "mutated"; });
  o.wear("hat-b");
  assert.deepEqual(o.worn(), { dresses: "dress-a", hats: "hat-b" });
});

test("a throwing listener does not break the others", () => {
  const o = createOutfit(ITEMS);
  const origError = console.error;
  console.error = () => {};
  try {
    let called = 0;
    o.onChange(() => { throw new Error("boom"); });
    o.onChange(() => { called++; });
    assert.equal(o.wear("dress-a"), true);
    assert.equal(called, 1);
    assert.deepEqual(o.worn(), { dresses: "dress-a" });
  } finally {
    console.error = origError;
  }
});

test("unsubscribe works, including during dispatch", () => {
  const o = createOutfit(ITEMS);
  const calls = [];
  let offB;
  const offA = o.onChange(() => { calls.push("a"); offA(); offB(); });
  offB = o.onChange(() => calls.push("b"));
  o.onChange(() => calls.push("c"));
  o.wear("dress-a");
  o.wear("dress-b");
  assert.deepEqual(calls, ["a", "c", "c"]);
  offA(); // calling twice is harmless
});

test("createOutfit() with no argument uses the real catalog", () => {
  const o = createOutfit();
  const first = catalog.ITEMS[0];
  assert.equal(o.wear(first.id), true);
  assert.equal(o.isWorn(first.id), true);
});

test("randomOutfit always has a valid dress and valid items", () => {
  const byId = new Map(ITEMS.map((i) => [i.id, i]));
  for (let n = 0; n < 200; n++) {
    const w = randomOutfit(ITEMS);
    assert.ok(w.dresses, "has a dress");
    for (const [cat, id] of Object.entries(w)) assert.equal(byId.get(id).category, cat);
  }
});

test("randomOutfit includes other categories about 70% of the time", () => {
  let hats = 0;
  const N = 2000;
  for (let n = 0; n < N; n++) if (randomOutfit(ITEMS).hats) hats++;
  assert.ok(hats / N > 0.6 && hats / N < 0.8, `hat rate ${hats / N}`);
});

test("randomOutfit never repeats the current outfit, even with a fixed rng", () => {
  const fixed = () => 0;
  const current = randomOutfit(ITEMS, fixed);
  const next = randomOutfit(ITEMS, fixed, current);
  assert.notDeepEqual(next, current);
  assert.ok(next.dresses);
  for (let n = 0; n < 100; n++) {
    const cur = randomOutfit(ITEMS);
    assert.notDeepEqual(randomOutfit(ITEMS, Math.random, cur), cur);
  }
});

test("randomOutfit with a single possible outfit returns it", () => {
  const one = [{ id: "dress-only", category: "dresses" }];
  assert.deepEqual(randomOutfit(one, Math.random, { dresses: "dress-only" }), { dresses: "dress-only" });
});

test("randomOutfit result loads cleanly into an outfit", () => {
  const o = createOutfit(ITEMS);
  const w = randomOutfit(ITEMS);
  o.load(w);
  assert.deepEqual(o.worn(), w);
});

test("real catalog: every item is complete", (t) => {
  const items = catalog.ITEMS;
  if (!Array.isArray(items) || items.length < 20) {
    t.skip("catalog.js is still the stub");
    return;
  }
  const cats = new Set((catalog.CATEGORIES || []).map((c) => c.id));
  const ids = new Set();
  for (const it of items) {
    assert.equal(typeof it.id, "string", "id");
    assert.ok(!ids.has(it.id), `duplicate id ${it.id}`);
    ids.add(it.id);
    assert.ok(cats.has(it.category), `${it.id} category ${it.category}`);
    assert.ok(typeof it.name === "string" && it.name, `${it.id} name`);
    assert.ok(typeof it.svg === "string" && it.svg.includes("<"), `${it.id} svg`);
    assert.ok(Array.isArray(it.thumb) && it.thumb.length === 4 && it.thumb.every(Number.isFinite), `${it.id} thumb`);
  }
  // Random outfits from the real catalog always load fully.
  const o = createOutfit(items);
  for (let n = 0; n < 50; n++) {
    const w = randomOutfit(items);
    o.load(w);
    assert.deepEqual(o.worn(), w);
  }
});
