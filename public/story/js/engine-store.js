// Story Time: reading the child's things (localStorage) and keeping movies (IndexedDB).
// Owner: STORY-ENGINE. Never throws: storage blocked/missing -> empty results / in-memory fallback.
//
//   readJSON(key), readString(key), writeString(key, v)
//   loadFills(pageId) -> { regionId: fill }          (colorme.v1.<pageId>)
//   loadOutfit()      -> { category: itemId }         (dressup.v1.current)
//   loadCharacterId() -> 'rosie' | 'maya' | 'zoe' | … (dressup.v1.character)
//   movies: hasIDB(), saveMovie(rec), listMovies(), getMovie(id), deleteMovie(id)   (DB pulijala-story / movies, max 10)

export const DB_NAME = 'pulijala-story';
export const STORE = 'movies';
export const MAX_MOVIES = 10;

// The real localStorage always wins (another tab may have changed it); this map only remembers values whose
// write failed (storage full or blocked), so this tab still sees its own choice.
const mem = new Map();
export function readString(key) {
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      const v = ls.getItem(key);
      if (v !== null || !mem.has(key)) return v;
    }
  } catch { /* blocked: fall back to memory */ }
  return mem.has(key) ? mem.get(key) : null;
}
export function writeString(key, value) {
  try {
    const ls = globalThis.localStorage;
    if (!ls) throw new Error('no storage');
    ls.setItem(key, value);
    mem.delete(key);
  } catch { mem.set(key, value); }
}
export function readJSON(key) {
  try { return JSON.parse(readString(key) || 'null'); } catch { return null; }
}
const plainObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

export function loadFills(pageId) {
  const raw = plainObject(readJSON('colorme.v1.' + pageId));
  const out = {};
  if (raw) for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') out[k] = v;
  return out;
}
export function loadOutfit() {
  const raw = plainObject(readJSON('dressup.v1.current'));
  const out = {};
  if (raw) for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v) out[k] = v;
  return out;
}
export function loadCharacterId() {
  const v = readString('dressup.v1.character');
  return typeof v === 'string' && v && v.length < 40 ? v : null;
}

/* ------------------------------------------------------------------ */
/* IndexedDB                                                            */
/* ------------------------------------------------------------------ */

export function hasIDB() {
  try { return !!globalThis.indexedDB; } catch { return false; }
}

let dbPromise = null;

/** Resolves true when the movies database really opens (false: private mode, blocked, broken). Never throws. */
export async function probe(timeoutMs = 2500) {
  if (!hasIDB()) return false;
  const db = await Promise.race([openDB(), new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
  return !!db;
}
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = globalThis.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  }).then((db) => { if (!db) dbPromise = null; return db; });
  return dbPromise;
}

function tx(db, mode, fn) {
  return new Promise((resolve) => {
    try {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(store, (r) => { result = r; })).catch(() => {});
      t.oncomplete = () => resolve(result);
      t.onerror = () => resolve(undefined);
      t.onabort = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

function getAllRaw(db) {
  return tx(db, 'readonly', (store, done) => {
    const req = store.getAll();
    req.onsuccess = () => done(req.result || []);
  });
}

/** Newest first, without the blobs (cheap to list). */
export async function listMovies() {
  const db = await openDB();
  if (!db) return [];
  const all = (await getAllRaw(db)) || [];
  return all
    .filter((m) => m && m.id)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(({ blob, ...rest }) => ({ ...rest, size: blob ? blob.size : 0 }));
}

export async function getMovie(id) {
  const db = await openDB();
  if (!db) return null;
  return (await tx(db, 'readonly', (store, done) => {
    const req = store.get(id);
    req.onsuccess = () => done(req.result || null);
  })) || null;
}

export async function deleteMovie(id) {
  const db = await openDB();
  if (!db) return false;
  await tx(db, 'readwrite', (store) => { store.delete(id); });
  return true;
}

/** Saves a movie record and keeps only the newest MAX_MOVIES. Returns the saved record (or null). */
export async function saveMovie(rec) {
  const db = await openDB();
  if (!db || !rec || !rec.blob) return null;
  const record = { ...rec, id: rec.id || `movie-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, createdAt: rec.createdAt || Date.now() };
  const ok = await tx(db, 'readwrite', (store, done) => {
    const req = store.put(record);
    req.onsuccess = () => done(true);
  });
  if (!ok) return null;
  const all = ((await getAllRaw(db)) || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const extra = all.slice(MAX_MOVIES);
  if (extra.length) await tx(db, 'readwrite', (store) => { for (const m of extra) store.delete(m.id); });
  return record;
}
