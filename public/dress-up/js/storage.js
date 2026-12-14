// Saving to the browser (localStorage). Nothing leaves the device: no server, no network calls.
//
//   createStorage(backend = globalThis.localStorage) -> {
//     saveCurrent(worn) -> boolean       remembers the outfit on the doll (an empty outfit too).
//     loadCurrent() -> worn | null       null when nothing (valid) was saved.
//     listLooks() -> [{ id, worn, savedAt }]   newest first, at most 8, copies.
//     saveLook(worn) -> look | null      null for an empty outfit; an outfit equal to the newest
//                                        saved look is not saved twice (that look is returned).
//                                        A 9th look pushes out the oldest.
//     deleteLook(id) -> boolean
//     isPersistent() -> boolean          false once we are on the in-memory fallback
//                                        (looks will be gone after a reload).
//   }
//
// Never throws. If localStorage is missing or blocked (private mode, sandboxed iframe SecurityError)
// or a write fails (storage full), it switches to an in-memory Map for the rest of the visit,
// carrying over what it could read. Corrupt or hand-edited data is treated as empty.
// Keys: dressup.v1.current, dressup.v1.looks

const PREFIX = "dressup.v1.";
const KEY_CURRENT = PREFIX + "current";
const KEY_LOOKS = PREFIX + "looks";
const MAX_LOOKS = 8;

// Only { string: string } pairs survive.
function cleanWorn(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = {};
  for (const [k, id] of Object.entries(v)) {
    if (k && typeof id === "string" && id) out[k] = id;
  }
  return out;
}

function sameWorn(a, b) {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

function cleanLooks(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  const seen = new Set();
  for (const l of v) {
    if (!l || typeof l !== "object" || typeof l.id !== "string" || !l.id || seen.has(l.id)) continue;
    const worn = cleanWorn(l.worn);
    if (!worn || Object.keys(worn).length === 0) continue;
    seen.add(l.id);
    out.push({ id: l.id, worn, savedAt: typeof l.savedAt === "string" ? l.savedAt : "" });
    if (out.length === MAX_LOOKS) break;
  }
  return out;
}

const copyLook = (l) => ({ id: l.id, worn: { ...l.worn }, savedAt: l.savedAt });

function newId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

// Does this backend really work? Reading the global itself can throw (SecurityError).
function usable(backend) {
  try {
    if (!backend || typeof backend.getItem !== "function" || typeof backend.setItem !== "function") return false;
    const probe = PREFIX + "probe";
    backend.setItem(probe, "1");
    backend.removeItem?.(probe);
    return true;
  } catch {
    return false;
  }
}

export function createStorage(backend) {
  if (backend === undefined) {
    try { backend = globalThis.localStorage; } catch { backend = null; }
  }
  const memory = new Map();
  let real = backend || null;

  function read(key) {
    if (real) {
      try { return real.getItem(key); } catch { /* fall through to memory */ }
    }
    return memory.has(key) ? memory.get(key) : null;
  }

  function goMemory() {
    if (!real) return;
    if (typeof real.getItem !== "function") { real = null; return; }
    for (const key of [KEY_CURRENT, KEY_LOOKS]) {
      if (memory.has(key)) continue;
      try {
        const v = real.getItem(key);
        if (typeof v === "string") memory.set(key, v);
      } catch { /* unreadable: start empty */ }
    }
    real = null;
  }

  // Can't write (full / blocked)? Keep what is readable, in memory.
  if (real && !usable(real)) goMemory();

  function write(key, value) {
    if (real) {
      try { real.setItem(key, value); return true; } catch { goMemory(); }
    }
    memory.set(key, value);
    return true;
  }

  function readJSON(key) {
    try {
      const raw = read(key);
      return typeof raw === "string" ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveCurrent(worn) {
    try {
      const w = cleanWorn(worn);
      if (!w) return false;
      return write(KEY_CURRENT, JSON.stringify(w));
    } catch {
      return false;
    }
  }

  function loadCurrent() {
    try {
      return cleanWorn(readJSON(KEY_CURRENT));
    } catch {
      return null;
    }
  }

  const readLooks = () => cleanLooks(readJSON(KEY_LOOKS));

  function listLooks() {
    try {
      return readLooks().map(copyLook);
    } catch {
      return [];
    }
  }

  function saveLook(worn) {
    try {
      const w = cleanWorn(worn);
      if (!w || Object.keys(w).length === 0) return null;
      const looks = readLooks();
      if (looks[0] && sameWorn(looks[0].worn, w)) return copyLook(looks[0]);
      let id = newId();
      while (looks.some((l) => l.id === id)) id = newId();
      const look = { id, worn: w, savedAt: new Date().toISOString() };
      const next = [look, ...looks].slice(0, MAX_LOOKS);
      write(KEY_LOOKS, JSON.stringify(next));
      return copyLook(look);
    } catch {
      return null;
    }
  }

  function deleteLook(id) {
    try {
      const looks = readLooks();
      const next = looks.filter((l) => l.id !== id);
      if (next.length === looks.length) return false;
      write(KEY_LOOKS, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  const isPersistent = () => !!real;

  return { saveCurrent, loadCurrent, listLooks, saveLook, deleteLook, isPersistent };
}
