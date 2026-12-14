import { test } from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "../public/dress-up/js/storage.js";

// A localStorage look-alike backed by a Map.
function fakeLocalStorage() {
  const m = new Map();
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

// Storage full: reads work, every write throws QuotaExceededError.
function quotaLocalStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: () => { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; },
    removeItem: (k) => { m.delete(k); },
  };
}

// Sandboxed iframe / blocked cookies: touching anything throws SecurityError.
function securityLocalStorage() {
  const boom = () => { const e = new Error("denied"); e.name = "SecurityError"; throw e; };
  return { getItem: boom, setItem: boom, removeItem: boom };
}

const A = { dresses: "dress-a", hats: "hat-a" };
const B = { dresses: "dress-b" };

test("saveCurrent / loadCurrent round trip under dressup.v1.current", () => {
  const ls = fakeLocalStorage();
  const s = createStorage(ls);
  assert.equal(s.loadCurrent(), null);
  assert.equal(s.saveCurrent(A), true);
  assert.deepEqual(s.loadCurrent(), A);
  assert.deepEqual(JSON.parse(ls.map.get("dressup.v1.current")), A);
  assert.equal(s.isPersistent(), true);
  // A fresh storage on the same backend sees it (like a page reload).
  assert.deepEqual(createStorage(ls).loadCurrent(), A);
});

test("an empty outfit is saved as empty, not null", () => {
  const s = createStorage(fakeLocalStorage());
  s.saveCurrent(A);
  s.saveCurrent({});
  assert.deepEqual(s.loadCurrent(), {});
});

test("loadCurrent returns a copy", () => {
  const s = createStorage(fakeLocalStorage());
  s.saveCurrent(A);
  s.loadCurrent().dresses = "x";
  assert.deepEqual(s.loadCurrent(), A);
});

test("corrupt data is treated as empty", () => {
  const ls = fakeLocalStorage();
  ls.setItem("dressup.v1.current", "{not json");
  ls.setItem("dressup.v1.looks", "{\"a\":1}");
  const s = createStorage(ls);
  assert.equal(s.loadCurrent(), null);
  assert.deepEqual(s.listLooks(), []);
  ls.setItem("dressup.v1.current", "[1,2]");
  assert.equal(s.loadCurrent(), null);
  ls.setItem("dressup.v1.current", JSON.stringify({ dresses: "dress-a", hats: 7, shoes: null }));
  assert.deepEqual(s.loadCurrent(), { dresses: "dress-a" });
  ls.setItem("dressup.v1.looks", JSON.stringify([
    null, 5, { id: "ok", worn: A, savedAt: "2026-01-01T00:00:00.000Z" },
    { id: "", worn: A }, { id: "noworn" }, { id: "empty", worn: {} }, { id: "ok", worn: B },
  ]));
  assert.deepEqual(s.listLooks(), [{ id: "ok", worn: A, savedAt: "2026-01-01T00:00:00.000Z" }]);
  // Saving over corrupt data works.
  ls.setItem("dressup.v1.looks", "garbage");
  assert.ok(s.saveLook(B));
  assert.equal(s.listLooks().length, 1);
});

test("saveCurrent ignores junk input", () => {
  const s = createStorage(fakeLocalStorage());
  assert.equal(s.saveCurrent(null), false);
  assert.equal(s.saveCurrent("dress-a"), false);
  assert.equal(s.loadCurrent(), null);
});

test("saveLook stores id, a copy of worn and an ISO savedAt; newest first", () => {
  const s = createStorage(fakeLocalStorage());
  const w = { ...A };
  const l1 = s.saveLook(w);
  w.dresses = "changed";
  const l2 = s.saveLook(B);
  assert.equal(typeof l1.id, "string");
  assert.notEqual(l1.id, l2.id);
  assert.deepEqual(l1.worn, A);
  assert.ok(!Number.isNaN(Date.parse(l1.savedAt)));
  assert.equal(new Date(l1.savedAt).toISOString(), l1.savedAt);
  assert.deepEqual(s.listLooks().map((l) => l.id), [l2.id, l1.id]);
  assert.deepEqual(s.listLooks()[1].worn, A);
});

test("saveLook of an empty outfit returns null and saves nothing", () => {
  const s = createStorage(fakeLocalStorage());
  assert.equal(s.saveLook({}), null);
  assert.equal(s.saveLook(null), null);
  assert.deepEqual(s.listLooks(), []);
});

test("saving the same outfit as the newest look does not duplicate it", () => {
  const s = createStorage(fakeLocalStorage());
  const l1 = s.saveLook(A);
  const again = s.saveLook({ hats: "hat-a", dresses: "dress-a" }); // key order doesn't matter
  assert.equal(again.id, l1.id);
  assert.equal(s.listLooks().length, 1);
  // ...but it can be saved again once something else came in between.
  s.saveLook(B);
  s.saveLook(A);
  assert.equal(s.listLooks().length, 3);
});

test("at most 8 looks; the oldest is dropped", () => {
  const s = createStorage(fakeLocalStorage());
  const ids = [];
  for (let i = 0; i < 10; i++) ids.push(s.saveLook({ dresses: `dress-${i}` }).id);
  const looks = s.listLooks();
  assert.equal(looks.length, 8);
  assert.equal(looks[0].worn.dresses, "dress-9");
  assert.equal(looks[7].worn.dresses, "dress-2");
  assert.ok(!looks.some((l) => l.id === ids[0] || l.id === ids[1]));
});

test("deleteLook removes by id; unknown id returns false", () => {
  const s = createStorage(fakeLocalStorage());
  const l1 = s.saveLook(A);
  const l2 = s.saveLook(B);
  assert.equal(s.deleteLook("nope"), false);
  assert.equal(s.deleteLook(l1.id), true);
  assert.deepEqual(s.listLooks().map((l) => l.id), [l2.id]);
  assert.equal(s.deleteLook(l1.id), false);
});

test("listLooks returns copies", () => {
  const s = createStorage(fakeLocalStorage());
  s.saveLook(A);
  const looks = s.listLooks();
  looks[0].worn.dresses = "x";
  looks.pop();
  assert.deepEqual(s.listLooks()[0].worn, A);
});

test("quota exceeded: never throws, keeps working in memory, keeps what was saved", () => {
  const saved = [{ id: "old", worn: B, savedAt: "2026-01-01T00:00:00.000Z" }];
  const ls = quotaLocalStorage({ "dressup.v1.looks": JSON.stringify(saved), "dressup.v1.current": JSON.stringify(B) });
  const s = createStorage(ls);
  assert.equal(s.isPersistent(), false); // the probe write already fails
  assert.deepEqual(s.loadCurrent(), B); // what was saved before the disk filled is still there
  assert.deepEqual(s.listLooks(), saved);
  assert.equal(s.saveCurrent(A), true);
  assert.deepEqual(s.loadCurrent(), A);
  const l = s.saveLook(A);
  assert.ok(l);
  assert.equal(s.listLooks().length, 2);
  assert.equal(s.deleteLook(l.id), true);
});

test("quota hits later: switches to memory and carries over existing data", () => {
  const ls = fakeLocalStorage();
  const s = createStorage(ls);
  const first = s.saveLook(B);
  s.saveCurrent(B);
  ls.setItem = () => { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; };
  assert.doesNotThrow(() => s.saveLook(A));
  assert.equal(s.isPersistent(), false);
  assert.deepEqual(s.listLooks().map((l) => l.worn), [A, B]);
  assert.equal(s.listLooks()[1].id, first.id);
  assert.deepEqual(s.loadCurrent(), B);
  s.saveCurrent(A);
  assert.deepEqual(s.loadCurrent(), A);
});

test("SecurityError on every access: falls back to memory transparently", () => {
  const s = createStorage(securityLocalStorage());
  assert.equal(s.isPersistent(), false);
  assert.equal(s.loadCurrent(), null);
  assert.deepEqual(s.listLooks(), []);
  assert.equal(s.saveCurrent(A), true);
  assert.deepEqual(s.loadCurrent(), A);
  const l = s.saveLook(A);
  assert.deepEqual(s.listLooks(), [l]);
  assert.equal(s.deleteLook(l.id), true);
});

test("throwing localStorage getter on globalThis (sandboxed iframe) does not throw", () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() { const e = new Error("denied"); e.name = "SecurityError"; throw e; },
  });
  try {
    const s = createStorage();
    assert.equal(s.isPersistent(), false);
    assert.equal(s.saveCurrent(A), true);
    assert.deepEqual(s.loadCurrent(), A);
  } finally {
    if (desc) Object.defineProperty(globalThis, "localStorage", desc);
    else delete globalThis.localStorage;
  }
});

test("no localStorage at all (null / missing methods) uses memory", () => {
  for (const backend of [null, {}, { getItem: 1, setItem: 2 }]) {
    const s = createStorage(backend);
    assert.equal(s.isPersistent(), false);
    assert.ok(s.saveLook(A));
    assert.equal(s.listLooks().length, 1);
  }
});

test("other apps' keys on the same origin are left alone", () => {
  const ls = fakeLocalStorage();
  ls.setItem("familyMealPlanner.v1", "keep");
  const s = createStorage(ls);
  s.saveCurrent(A);
  s.saveLook(A);
  assert.equal(ls.getItem("familyMealPlanner.v1"), "keep");
  assert.deepEqual([...ls.map.keys()].sort(), ["dressup.v1.current", "dressup.v1.looks", "familyMealPlanner.v1"]);
});

/* ---------- round 2: the chosen friend (dressup.v1.character) and looks that remember her ---------- */

test("saveCharacter / loadCharacter round trip under dressup.v1.character", () => {
  const ls = fakeLocalStorage();
  const s = createStorage(ls);
  assert.equal(s.loadCharacter(), null);
  assert.equal(s.saveCharacter("rosie"), true);
  assert.equal(s.loadCharacter(), "rosie");
  assert.equal(ls.map.get("dressup.v1.character"), "rosie");
  assert.equal(createStorage(ls).loadCharacter(), "rosie"); // after a reload
  s.saveCharacter("friend-two");
  assert.equal(s.loadCharacter(), "friend-two");
});

test("saveCharacter ignores junk and never throws; loadCharacter ignores junk", () => {
  const ls = fakeLocalStorage();
  const s = createStorage(ls);
  for (const bad of [undefined, null, "", 3, {}, [], "x".repeat(500)]) {
    assert.doesNotThrow(() => s.saveCharacter(bad));
    assert.equal(s.saveCharacter(bad), false);
  }
  assert.equal(s.loadCharacter(), null);
  ls.setItem("dressup.v1.character", "x".repeat(500));
  assert.equal(createStorage(ls).loadCharacter(), null);
});

test("character survives quota errors and blocked storage (memory fallback)", () => {
  const q = createStorage(quotaLocalStorage({ "dressup.v1.character": "rosie" }));
  assert.equal(q.loadCharacter(), "rosie");
  assert.equal(q.saveCharacter("friend-two"), true);
  assert.equal(q.loadCharacter(), "friend-two");
  const sec = createStorage(securityLocalStorage());
  assert.equal(sec.loadCharacter(), null);
  assert.equal(sec.saveCharacter("rosie"), true);
  assert.equal(sec.loadCharacter(), "rosie");
});

test("saveLook remembers the friend; old looks without one still load", () => {
  const ls = fakeLocalStorage();
  ls.setItem("dressup.v1.looks", JSON.stringify([{ id: "old", worn: B, savedAt: "2026-01-01T00:00:00.000Z" }]));
  const s = createStorage(ls);
  const look = s.saveLook(A, "friend-two");
  assert.equal(look.character, "friend-two");
  const looks = s.listLooks();
  assert.equal(looks[0].character, "friend-two");
  assert.deepEqual(looks[0].worn, A);
  assert.deepEqual(looks[1], { id: "old", worn: B, savedAt: "2026-01-01T00:00:00.000Z" });
  assert.equal("character" in looks[1], false);
  // without a friend: no character key at all
  assert.equal("character" in s.saveLook(B), false);
});

test("the same outfit on another friend is a new look; on the same friend it is not", () => {
  const s = createStorage(fakeLocalStorage());
  const a = s.saveLook(A, "rosie");
  assert.equal(s.saveLook({ ...A }, "rosie").id, a.id);
  const b = s.saveLook(A, "friend-two");
  assert.notEqual(b.id, a.id);
  assert.equal(s.listLooks().length, 2);
  assert.equal(s.saveLook(A).id === b.id, false, "no friend vs a friend differ too");
});

test("a junk character on a saved look is dropped, the look is kept", () => {
  const ls = fakeLocalStorage();
  ls.setItem("dressup.v1.looks", JSON.stringify([{ id: "j", worn: A, savedAt: "", character: 42 }]));
  assert.deepEqual(createStorage(ls).listLooks(), [{ id: "j", worn: A, savedAt: "" }]);
});
