// TEST-15: Story Time pure logic in node (no browser): the scripts vs the engine's vocabulary, the cross-game links,
// the storage readers under hostile input, the DOM-free helpers. Bugs keep their test with { todo: 'BUG: ...' }.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { STORIES } from '../public/story/js/stories.js';
import { PAGES } from '../public/color-me/js/pages.js';
import { SPECIALS, SPECIAL_DEFS } from '../public/color-me/js/fills.js';
import { SKY_NAMES, EFFECT_NAMES, EFFECT_LAYERS } from '../public/story/js/scenery.js';
import { MUSIC_NAMES } from '../public/story/js/lullaby.js';
import { placeholderStory, fallbackEffect, seeded } from '../public/story/js/engine-fallback.js';
import { scopeIds, isWhite, FALLBACK_DEFS } from '../public/story/js/engine-art.js';
import { ITEMS } from '../public/dress-up/js/catalog.js';
import { CHARACTERS } from '../public/dress-up/js/characters.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const PLAYER = src('public/story/js/player.js');

/** Reads `const NAME = [ '…', … ];` from player.js (the engine's vocabulary is not exported). */
function engineList(name) {
  const m = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(PLAYER);
  assert.ok(m, `player.js defines ${name}`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}
const ENGINE = {
  SKIES: engineList('SKIES'), MUSIC: engineList('MUSIC'), PICTURE: engineList('PICTURE_MOVES'), ACTOR: engineList('ACTOR_MOVES'),
  DOLL: engineList('DOLL_MOVES'), AT: engineList('DOLL_AT'), EFFECTS: engineList('EFFECTS'),
};
const CONTRACT = {
  SKIES: ['night', 'starry-night', 'snowy-night', 'dusk', 'underwater-night', 'dreamy'],
  MUSIC: ['music-box', 'harp', 'celesta'],
  PICTURE: ['breathe', 'sway', 'bob', 'float', 'rock', 'none'],
  ACTOR: ['bob', 'sway', 'wave', 'spin', 'wag', 'flap', 'twinkle', 'pulse', 'float', 'nod'],
  DOLL: ['walk-in', 'walk-out', 'wave', 'dance', 'twirl', 'sit', 'yawn', 'sleep', 'idle'],
  AT: ['left', 'right', 'center', 'hidden'],
  EFFECTS: ['stars', 'twinkle', 'shooting-star', 'moon', 'moon-rise', 'clouds', 'fireflies', 'snow', 'bubbles', 'sparkles',
    'sparkle-burst', 'hearts', 'petals', 'northern-lights', 'rainbow-glow', 'lanterns', 'zzz', 'dim'],
};
const sorted = (a) => [...a].sort();

/* ------------------------------------------------------------------ vocabulary agreement */

test('engine, scenery, lullaby and the contract agree on the vocabulary', () => {
  for (const k of Object.keys(CONTRACT)) assert.deepEqual(sorted(ENGINE[k]), sorted(CONTRACT[k]), `player.js ${k}`);
  assert.deepEqual(sorted(SKY_NAMES), sorted(CONTRACT.SKIES), 'scenery SKY_NAMES');
  assert.deepEqual(sorted(EFFECT_NAMES), sorted(CONTRACT.EFFECTS), 'scenery EFFECT_NAMES');
  assert.deepEqual(sorted(MUSIC_NAMES), sorted(CONTRACT.MUSIC), 'lullaby MUSIC_NAMES');
  for (const e of EFFECT_NAMES) assert.match(String(EFFECT_LAYERS[e]), /^(far|near)$/, `layer for ${e}`);
});

test('every story uses only words the engine knows (nothing silently replaced by a default)', () => {
  for (const s of STORIES) {
    assert.ok(ENGINE.SKIES.includes(s.sky), `${s.id} sky ${s.sky}`);
    assert.ok(ENGINE.MUSIC.includes(s.music), `${s.id} music ${s.music}`);
    s.beats.forEach((b, i) => {
      const at = `${s.id} beat ${i}`;
      assert.ok(ENGINE.PICTURE.includes(b.picture), `${at} picture ${b.picture}`);
      for (const a of b.actors || []) assert.ok(ENGINE.ACTOR.includes(a.move), `${at} actor move ${a.move}`);
      if (b.doll) { assert.ok(ENGINE.DOLL.includes(b.doll.move), `${at} doll ${b.doll.move}`); assert.ok(ENGINE.AT.includes(b.doll.at), `${at} at ${b.doll.at}`); }
      for (const e of b.effects || []) assert.ok(ENGINE.EFFECTS.includes(e), `${at} effect ${e}`);
      assert.ok((b.effects || []).length <= 4, `${at}: ${b.effects.length} effects (contract: 0-4)`);
    });
  }
});

test('numbers survive the engine\'s clamps unchanged (secs 3..20, zoom 0.8..2.6, camera -100..700, amount 0..3)', () => {
  for (const s of STORIES) s.beats.forEach((b, i) => {
    const at = `${s.id} beat ${i}`;
    assert.ok(b.secs >= 6 && b.secs <= 12, `${at} secs ${b.secs}`);
    assert.ok(b.camera.zoom >= 1 && b.camera.zoom <= 2.2, `${at} zoom ${b.camera.zoom}`);
    for (const v of [b.camera.x, b.camera.y]) assert.ok(v >= 0 && v <= 600, `${at} camera ${v}`);
    for (const a of b.actors || []) {
      assert.ok(Array.isArray(a.pivot) && a.pivot.length === 2 && a.pivot.every((v) => Number.isFinite(v) && v >= 0 && v <= 600), `${at} pivot ${a.pivot}`);
      assert.ok(a.amount > 0 && a.amount <= 3, `${at} amount ${a.amount}`);
    }
  });
});

test('engine caps effects at 4 like the contract says', { todo: 'BUG (minor): normStory() keeps .slice(0, 5) effects; the contract and the writers use 0-4' }, () => {
  assert.ok(/\.filter\(\(e\) => EFFECTS\.includes\(e\)\)\.slice\(0, 4\)/.test(PLAYER), 'normStory keeps at most 4 effects');
});

test('each story is 60-90 s, starts with something on screen and ends with the friend asleep and the film dimming', () => {
  for (const s of STORIES) {
    const total = s.beats.reduce((t, b) => t + b.secs, 0);
    assert.ok(total >= 60 && total <= 90, `${s.id} ${total}s`);
    const last = s.beats.at(-1);
    assert.equal(last.doll && last.doll.move, 'sleep', `${s.id} ends asleep`);
    assert.ok(last.effects.includes('dim'), `${s.id} last beat dims`);
    assert.match(last.text, /goodnight|sweet dreams/i);
  }
});

test('the friend never walks out and then is told to do something while off screen without walking back in', () => {
  // planDoll(): after walk-out the friend is off screen; a later beat with at:left/right and no walk-in makes her
  // "walk" in from the side she left (fine) - but a 'hidden' beat right after walk-out fades from an invisible doll.
  for (const s of STORIES) {
    let off = false;
    s.beats.forEach((b, i) => {
      if (!b.doll) return;
      if (off && b.doll.at !== 'hidden' && b.doll.move !== 'walk-in') {
        // allowed by the engine (it walks her back), but she should not be asleep/sitting while still walking in
        assert.ok(!['sleep', 'sit'].includes(b.doll.move), `${s.id} beat ${i}: ${b.doll.move} right after walking out`);
      }
      off = b.doll.move === 'walk-out' ? true : b.doll.at === 'hidden' ? off : false;
    });
  }
});

/* ------------------------------------------------------------------ links between the games */

test('Color Me\'s "watch my story" link names a real story for every page, in a form fromHash() accepts', () => {
  const app = src('public/color-me/js/app.js');
  const m = /export const storyUrl = \(pageId\) => `([^`]+)`/.exec(app);
  assert.ok(m, 'app.js exports storyUrl');
  const storyUrl = (pageId) => m[1].replace('${String(pageId).replace(/^page-/, \'\')}', String(pageId).replace(/^page-/, ''));
  const hashRe = /^#play=([\w-]+)/; // player.js fromHash()
  assert.match(PLAYER, /\/\^#play=\(\[\\w-\]\+\)\//, 'player.js still parses #play=<id> with [\\w-]+');
  const ids = new Set(STORIES.map((s) => s.id));
  for (const p of PAGES) {
    const url = storyUrl(p.id);
    assert.match(url, /^\.\.\/story\/#play=/, url);
    const id = hashRe.exec(url.slice(url.indexOf('#')))[1];
    assert.ok(ids.has(id), `${p.id} -> ${id} is not a story`);
    assert.equal(STORIES.find((s) => s.id === id).pageId, p.id);
  }
});

test('the hub has a Story Time bubble that is a button going to story/', async () => {
  const html = src('public/index.html');
  assert.match(html, /<button[^>]*class="game[^"]*"[^>]*data-game="story"/);
  assert.doesNotMatch(html, /<a\s[^>]*href/i, 'no <a href> in the hub');
  const { GAMES } = await import('../public/shared/brand.js');
  const story = GAMES.find((g) => g.id === 'story');
  assert.ok(story, 'brand.js GAMES has story');
  assert.match(story.href, /^story\/?$/);
  // order: Dress-Up, Color Me, Story Time
  assert.deepEqual(GAMES.map((g) => g.id).slice(0, 3), ['dress-up', 'color-me', 'story']);
});

test('Story Time has no <a href> in its HTML and a home button', () => {
  const html = src('public/story/index.html');
  assert.doesNotMatch(html, /<a\s[^>]*href/i);
  assert.match(html, /<button[^>]*id="btn-home"[^>]*aria-label="Home"/);
});

/* ------------------------------------------------------------------ special fills */

test('every Color Me special fill has its pattern in fills.js SPECIAL_DEFS and in the engine\'s fallback copy', () => {
  for (const s of SPECIALS) {
    const id = /^url\(#([^)]+)\)$/.exec(s.fill)[1];
    assert.match(SPECIAL_DEFS, new RegExp(`id="${id}"`), `fills.js defines ${id}`);
    assert.match(FALLBACK_DEFS, new RegExp(`id="${id}"`), `engine FALLBACK_DEFS defines ${id}`);
    // what the engine accepts as a fill (engine-art isFill)
    assert.match(s.fill, /^url\(#cm-[a-z0-9-]+\)$/i);
  }
  // every url(#...) used inside SPECIAL_DEFS is defined there too
  for (const [, ref] of SPECIAL_DEFS.matchAll(/url\(#([^)]+)\)/g)) assert.match(SPECIAL_DEFS, new RegExp(`id="${ref}"`), ref);
});

test('isWhite() treats every spelling of white (and empty) as "not coloured yet"', () => {
  for (const v of ['#fff', '#FFF', '#ffffff', '#FFFFFF', '#ffffffff', 'white', ' White ', '', null, undefined, 'none']) assert.equal(isWhite(v), true, String(v));
  for (const v of ['#fffffe', '#000', 'url(#cm-rainbow)', '#fef']) assert.equal(isWhite(v), false, v);
});

/* ------------------------------------------------------------------ scopeIds (doll outfit layering) */

test('scopeIds prefixes ids and their url()/href references and leaves foreign refs alone', () => {
  const svg = '<defs><linearGradient id="g"/><clipPath id="c"/></defs><path fill="url(#g)" clip-path="url(\'#c\')"/><use href="#g"/><use xlink:href="#c"/><rect fill="url(#cm-rainbow)"/>';
  const out = scopeIds(svg, 'p-');
  assert.match(out, /id="p-g"/); assert.match(out, /id="p-c"/);
  assert.match(out, /fill="url\(#p-g\)"/); assert.match(out, /clip-path="url\(#p-c\)"/);
  assert.match(out, /href="#p-g"/); assert.match(out, /xlink:href="#p-c"/);
  assert.match(out, /url\(#cm-rainbow\)/, 'refs to ids outside the fragment untouched');
  assert.equal(scopeIds('<rect/>', 'x-'), '<rect/>');
  assert.equal(scopeIds(null, 'x-'), '');
});

test('after scoping, every Dress-Up item and friend references only ids it defines (layers can share one SVG)', () => {
  const frags = [...ITEMS.map((i) => [i.id, i.svg]), ...CHARACTERS.flatMap((c) => [[c.id + '.back', c.back], [c.id + '.body', c.body]])];
  const allIds = new Map();
  for (const [name, svg] of frags) {
    const scoped = scopeIds(svg, `w-${name}-`);
    const ids = new Set([...scoped.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const id of ids) { assert.ok(!allIds.has(id), `${name}: id ${id} also in ${allIds.get(id)}`); allIds.set(id, name); }
    for (const [, ref] of scoped.matchAll(/url\(\s*['"]?#([^)'"\s]+)/g)) assert.ok(ids.has(ref), `${name}: url(#${ref}) not defined in the fragment`);
  }
});

/* ------------------------------------------------------------------ storage readers under hostile input */

async function freshStore(backend) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: typeof backend === 'function' ? backend : () => backend });
  const mod = await import(`../public/story/js/engine-store.js?t=${Math.random()}`);
  return { mod, restore: () => { if (prev) Object.defineProperty(globalThis, 'localStorage', prev); else delete globalThis.localStorage; } };
}
const memStorage = (data) => ({ getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } });

test('loadFills/loadOutfit/loadCharacterId: garbage in, clean plain objects out', async () => {
  const data = {
    'colorme.v1.a': JSON.stringify({ bg: '#fff', door: 12, roof: null, wall: { x: 1 }, sky: 'url(#cm-rainbow)', evil: '"><img>' }),
    'colorme.v1.b': '[1,2,3]', 'colorme.v1.c': '{broken', 'colorme.v1.d': '"just a string"', 'colorme.v1.e': '42',
    'dressup.v1.current': JSON.stringify({ dresses: 'dress-x', hats: '', shoes: 3, __proto__: { bad: 1 } }),
    'dressup.v1.character': 'x'.repeat(40),
  };
  const { mod, restore } = await freshStore(memStorage(data));
  try {
    assert.deepEqual(mod.loadFills('a'), { bg: '#fff', sky: 'url(#cm-rainbow)', evil: '"><img>' }, 'strings only (markup is rejected later by isFill)');
    for (const k of ['b', 'c', 'd', 'e', 'missing']) assert.deepEqual(mod.loadFills(k), {}, k);
    assert.deepEqual(mod.loadOutfit(), { dresses: 'dress-x' });
    assert.equal(mod.loadCharacterId(), null, '40+ chars rejected');
    data['dressup.v1.character'] = 'maya';
    assert.equal(mod.loadCharacterId(), 'maya');
    assert.equal(({}).bad, undefined);
  } finally { restore(); }
});

test('storage that throws: readers return empty, writes are kept in memory for this session', async () => {
  const boom = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  const { mod, restore } = await freshStore(boom);
  try {
    assert.equal(mod.readString('k'), null);
    assert.deepEqual(mod.loadFills('page-x'), {});
    assert.deepEqual(mod.loadOutfit(), {});
    assert.equal(mod.loadCharacterId(), null);
    assert.doesNotThrow(() => mod.writeString('story.v1.readAloud', '0'));
    assert.equal(mod.readString('story.v1.readAloud'), '0');
  } finally { restore(); }
  const { mod: m2, restore: r2 } = await freshStore(() => { throw new Error('SecurityError'); });
  try { assert.equal(m2.readString('x'), null); assert.doesNotThrow(() => m2.writeString('x', '1')); } finally { r2(); }
});

test('a value written in this tab still follows later changes from another tab', { todo: 'BUG (latent, minor): engine-store readString() answers from its in-memory map first, so once this tab wrote a key it never sees another tab\'s newer value (e.g. the storage-event mute sync would break if fx.js were missing)' }, async () => {
  const data = {};
  const { mod, restore } = await freshStore(memStorage(data));
  try {
    mod.writeString('dressup.v1.muted', '1');
    data['dressup.v1.muted'] = '0'; // another tab
    assert.equal(mod.readString('dressup.v1.muted'), '0');
  } finally { restore(); }
});

test('movies API without IndexedDB (node): never throws, empty results', async () => {
  const { mod, restore } = await freshStore(memStorage({}));
  try {
    assert.equal(mod.hasIDB(), false);
    assert.deepEqual(await mod.listMovies(), []);
    assert.equal(await mod.getMovie('x'), null);
    assert.equal(await mod.deleteMovie('x'), false);
    assert.equal(await mod.saveMovie({ blob: {} }), null);
    assert.equal(mod.MAX_MOVIES, 10);
    assert.equal(mod.DB_NAME, 'pulijala-story');
    assert.equal(mod.STORE, 'movies');
  } finally { restore(); }
});

/* ------------------------------------------------------------------ fallbacks */

test('placeholderStory() uses only engine vocabulary, regions it was given, and ends asleep', () => {
  for (const p of PAGES) {
    const ids = [...p.regions.matchAll(/data-region="([^"]+)"/g)].map((m) => m[1]);
    const s = placeholderStory(p, ids);
    assert.equal(s.id, 'story-' + p.id.replace(/^page-/, ''));
    assert.ok(ENGINE.SKIES.includes(s.sky) && ENGINE.MUSIC.includes(s.music));
    for (const b of s.beats) {
      assert.ok(ENGINE.PICTURE.includes(b.picture));
      for (const e of b.effects) assert.ok(ENGINE.EFFECTS.includes(e), e);
      for (const a of b.actors || []) for (const r of a.regions) assert.ok(ids.includes(r) && r !== 'bg', r);
      assert.doesNotMatch(b.text, /\{(?!friend\})/);
    }
    assert.equal(s.beats.at(-1).doll.move, 'sleep');
  }
  const empty = placeholderStory({ id: 'page-x' });
  assert.equal(empty.title, 'A Sleepy Story');
  assert.ok(empty.beats.every((b) => !(b.actors || []).length));
});

test('placeholder story is as long as a real one (60-90 s)', { todo: 'POLISH: placeholderStory() lasts 47 s, below the contract\'s 60-90 s (only seen when stories.js fails to load)' }, () => {
  const s = placeholderStory(PAGES[0], []);
  const total = s.beats.reduce((t, b) => t + b.secs, 0);
  assert.ok(total >= 60 && total <= 90, `${total}s`);
});

test('fallbackEffect() exists for every effect name and draws into a fake context with finite numbers', () => {
  const calls = [];
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get: (_, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? (...a) => { a.forEach((v) => assert.ok(Number.isFinite(v), `${k} ${a}`)); return grad; }
      : (...a) => { a.forEach((v) => typeof v === 'number' && assert.ok(Number.isFinite(v), `${String(k)} ${a}`)); calls.push(k); }),
    set: () => true,
  });
  for (const name of CONTRACT.EFFECTS) {
    const fx = fallbackEffect(name, { w: 960, h: 540, seed: 7 });
    assert.equal(typeof fx.update, 'function', name);
    assert.equal(typeof fx.draw, 'function', name);
    for (let i = 0; i < 90; i++) { fx.update(1 / 30); fx.draw(ctx, i / 30, { x: 300, y: 300, zoom: 1, doll: { x: 140, y: 200 } }); }
  }
  const r1 = seeded(5), r2 = seeded(5);
  for (let i = 0; i < 10; i++) assert.equal(r1(), r2(), 'seeded() is deterministic');
});
