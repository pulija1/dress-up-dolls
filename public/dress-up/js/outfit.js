// Outfit state and rules: what the doll is wearing right now. Pure JS, no DOM (unit-tested in node).
//
//   createOutfit(items = ITEMS) -> {
//     wear(itemId) -> boolean      puts the item on, replacing the one in its category.
//                                  false (and no event) for an unknown id or an item already worn.
//     remove(category) -> boolean  false (and no event) when nothing is worn there.
//     toggle(itemId) -> boolean    wear, or remove if already worn; true when something changed.
//     clear() -> boolean           takes everything off; no event when nothing was worn.
//     worn() -> { [category]: itemId }   a fresh plain-object copy.
//     isWorn(itemId) -> boolean
//     load(worn) -> boolean        replaces the whole outfit; unknown ids, and ids filed under the
//                                  wrong category, are dropped. Always emits exactly one "load" event.
//     onChange(fn) -> unsubscribe  fn(worn, change); change = { type, category, itemId, previous }
//                                  type: "wear" | "remove" | "clear" | "load".
//                                  previous = the item that was taken off (wear replacing, remove), else null.
//   }
//   A listener that throws is logged and skipped; the others still run.
//   Unsubscribing (yourself or another listener) during a dispatch takes effect at once.
//
//   randomOutfit(items = ITEMS, rng = Math.random, current = null) -> worn object
//     Always a dress (when there are dresses); every other category ~70% of the time.
//     Never exactly equal to `current` when another outfit is possible.

import { ITEMS } from "./catalog.js";

export function createOutfit(items = ITEMS) {
  const byId = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    if (it && typeof it.id === "string" && typeof it.category === "string") byId.set(it.id, it);
  }
  let state = {};
  const listeners = new Set();

  const copy = () => ({ ...state });

  function emit(type, category = null, itemId = null, previous = null) {
    const change = { type, category, itemId, previous };
    for (const fn of [...listeners]) {
      if (!listeners.has(fn)) continue; // unsubscribed earlier in this same dispatch
      try {
        fn(copy(), change);
      } catch (err) {
        try { console.error("dress-up: outfit listener failed", err); } catch { /* no console */ }
      }
    }
  }

  function wear(itemId) {
    const item = byId.get(itemId);
    if (!item) return false;
    const previous = state[item.category] ?? null;
    if (previous === item.id) return false;
    state = { ...state, [item.category]: item.id };
    emit("wear", item.category, item.id, previous);
    return true;
  }

  function remove(category) {
    if (typeof category !== "string" || !Object.hasOwn(state, category)) return false;
    const previous = state[category];
    const next = { ...state };
    delete next[category];
    state = next;
    emit("remove", category, previous, previous);
    return true;
  }

  function isWorn(itemId) {
    const item = byId.get(itemId);
    return !!item && state[item.category] === item.id;
  }

  function toggle(itemId) {
    if (isWorn(itemId)) return remove(byId.get(itemId).category);
    return wear(itemId);
  }

  function clear() {
    if (Object.keys(state).length === 0) return false;
    state = {};
    emit("clear");
    return true;
  }

  function load(worn) {
    const next = {};
    if (worn && typeof worn === "object" && !Array.isArray(worn)) {
      for (const [category, id] of Object.entries(worn)) {
        const item = byId.get(id);
        if (item && item.category === category) next[category] = id;
      }
    }
    state = next;
    emit("load");
    return true;
  }

  function onChange(fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }

  return { wear, remove, toggle, clear, worn: copy, isWorn, load, onChange };
}

function sameWorn(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

const pick = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

export function randomOutfit(items = ITEMS, rng = Math.random, current = null) {
  const groups = new Map(); // category -> [ids], in catalog order
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it.id !== "string" || typeof it.category !== "string") continue;
    if (!groups.has(it.category)) groups.set(it.category, []);
    groups.get(it.category).push(it.id);
  }

  const roll = () => {
    const out = {};
    for (const [category, ids] of groups) {
      if (category === "dresses" || rng() < 0.7) out[category] = pick(ids, rng);
    }
    return out;
  };

  let out = roll();
  for (let i = 0; i < 20 && sameWorn(out, current); i++) out = roll();
  if (!sameWorn(out, current)) return out;

  // The rng keeps giving the same outfit (or is fixed): change one thing by hand.
  for (const [category, ids] of groups) {
    const other = ids.find((id) => id !== out[category]);
    if (other) return { ...out, [category]: other };
  }
  for (const category of groups.keys()) {
    if (category !== "dresses" && out[category]) {
      const next = { ...out };
      delete next[category];
      return next;
    }
  }
  return out; // only one outfit is possible at all
}
