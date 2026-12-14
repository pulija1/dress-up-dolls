// Saving to the browser (localStorage). Nothing leaves the device: no server, no network calls.
//
//   createStorage(backend = globalThis.localStorage) -> {
//     saveCurrent(worn) -> boolean       remembers the outfit on the doll (an empty outfit too).
//     loadCurrent() -> worn | null       null when nothing (valid) was saved.
//     listLooks() -> [{ id, worn, savedAt, character? }]   newest first, at most 8, copies.
//                                        `character` is only there for looks saved with a friend.
//     saveLook(worn, character?) -> look | null
//                                        null for an empty outfit; an outfit (and friend) equal to
//                                        the newest saved look is not saved twice (that look is
//                                        returned). A 9th look pushes out the oldest.
//     deleteLook(id) -> boolean
//     saveCharacter(id) -> boolean       remembers which friend is on the stage.
//     loadCharacter() -> id | null       null when nothing (valid) was saved.
//     isPersistent() -> boolean          false once we are on the in-memory fallback
//                                        (looks will be gone after a reload).
//   }
//
// Never throws. If localStorage is missing or blocked (private mode, sandboxed iframe SecurityError)
// or a write fails (storage full), it switches to an in-memory Map for the rest of the visit,
// carrying over what it could read. Corrupt or hand-edited data is treated as empty.
// Keys: dressup.v1.current, dressup.v1.looks, dressup.v1.character

const PREFIX = "dressup.v1.";
const KEY_CURRENT = PREFIX + "current";
const KEY_LOOKS = PREFIX + "looks";
const KEY_CHARACTER = PREFIX + "character";
const MAX_LOOKS = 8;
const MAX_ID_LENGTH = 64;

// A friend id: a short, non-empty string (anything else is ignored).
function cleanCharacter(v) {
  return typeof v === "string" && v && v.length <= MAX_ID_LENGTH ? v : null;
}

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
    const look = { id: l.id, worn, savedAt: typeof l.savedAt === "string" ? l.savedAt : "" };
    const character = cleanCharacter(l.character);
    if (character) look.character = character;
    out.push(look);
    if (out.length === MAX_LOOKS) break;
  }
  return out;
}

const copyLook = (l) => {
  const out = { id: l.id, worn: { ...l.worn }, savedAt: l.savedAt };
  if (l.character) out.character = l.character;
  return out;
};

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
    for (const key of [KEY_CURRENT, KEY_LOOKS, KEY_CHARACTER]) {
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

  function saveLook(worn, character) {
    try {
      const w = cleanWorn(worn);
      if (!w || Object.keys(w).length === 0) return null;
      const who = cleanCharacter(character);
      const looks = readLooks();
      if (looks[0] && sameWorn(looks[0].worn, w) && (looks[0].character || null) === who) return copyLook(looks[0]);
      let id = newId();
      while (looks.some((l) => l.id === id)) id = newId();
      const look = { id, worn: w, savedAt: new Date().toISOString() };
      if (who) look.character = who;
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

  function saveCharacter(id) {
    try {
      const who = cleanCharacter(id);
      if (!who) return false;
      return write(KEY_CHARACTER, who);
    } catch {
      return false;
    }
  }

  function loadCharacter() {
    try {
      return cleanCharacter(read(KEY_CHARACTER));
    } catch {
      return null;
    }
  }

  const isPersistent = () => !!real;

  return { saveCurrent, loadCurrent, listLooks, saveLook, deleteLook, saveCharacter, loadCharacter, isPersistent };
}
