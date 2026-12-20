// STORY-WRITER: integrity of the bedtime scripts (one per Color Me page) (public/story/js/stories.js) against
// docs/CONTRACT-STORY.md and the Color Me pages they animate. node:test, no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { STORIES } from "../public/story/js/stories.js";
import { PAGES } from "../public/color-me/js/pages.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// The contract vocabulary (docs/CONTRACT-STORY.md). The engine implements exactly these.
const SKIES = ["night", "starry-night", "snowy-night", "dusk", "underwater-night", "dreamy"];
const MUSIC = ["music-box", "harp", "celesta"];
const PICTURE = ["breathe", "sway", "bob", "float", "rock", "none"];
const ACTOR_MOVES = ["bob", "sway", "wave", "spin", "wag", "flap", "twinkle", "pulse", "float", "nod"];
const DOLL_MOVES = ["walk-in", "walk-out", "wave", "dance", "twirl", "sit", "yawn", "sleep", "idle"];
const DOLL_AT = ["left", "right", "center", "hidden"];
const EFFECTS = ["stars", "twinkle", "shooting-star", "moon", "moon-rise", "clouds", "fireflies", "snow", "bubbles",
  "sparkles", "sparkle-burst", "hearts", "petals", "northern-lights", "rainbow-glow", "lanterns", "zzz", "dim"];
const PLACEHOLDERS = ["friend"];

// Banned brand/character names, stored rot13 so this file never spells them out (same list as catalog.test.js).
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + (c <= "Z" ? 65 : 97)));
const BANNED = ["Oneovr", "Ryfn", "Naan", "Qvfarl", "Sebmra", "Nevry", "Oryyr", "Zbnan", "Enchamry", "Pvaqreryyn", "Nheben",
  "Wnfzvar", "Znggry", "Oyhrl", "Ovatb", "Yhqb", "OOP"].map(rot13);
const BANNED_RE = new RegExp(`\\b(${BANNED.join("|")})\\b`, "i");

const regionsOf = (page) => new Set([...page.regions.matchAll(/data-region="([^"]+)"/g)].map((m) => m[1]));
const pageById = Object.fromEntries(PAGES.map((p) => [p.id, p]));
const words = (text) => text.replace(/\{friend\}/g, "Rosie").split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;

test("one story per page (25), ids story-<page>, in PAGES order", () => {
  assert.equal(PAGES.length, 25);
  assert.equal(STORIES.length, PAGES.length);
  STORIES.forEach((s, i) => assert.equal(s.id, "story-" + PAGES[i].id.replace(/^page-/, ""), `story ${i} id`));
  const ids = new Set();
  STORIES.forEach((s, i) => {
    assert.match(s.id, /^story-[a-z0-9-]+$/, s.id);
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`);
    ids.add(s.id);
    assert.equal(s.pageId, PAGES[i].id, `story ${i} pageId`);
    assert.equal(typeof s.title, "string");
    assert.ok(s.title.trim().length > 3, `${s.id} title`);
  });
  assert.equal(new Set(STORIES.map((s) => s.title)).size, STORIES.length, "titles unique");
});

test("sky and music come from the contract vocabulary", () => {
  for (const s of STORIES) {
    assert.ok(SKIES.includes(s.sky), `${s.id} sky ${s.sky}`);
    assert.ok(MUSIC.includes(s.music), `${s.id} music ${s.music}`);
  }
});

test("6-9 beats, each 6-12 s, 60-90 s in total", () => {
  for (const s of STORIES) {
    assert.ok(Array.isArray(s.beats) && s.beats.length >= 6 && s.beats.length <= 9, `${s.id} has ${s.beats.length} beats`);
    let total = 0;
    for (const b of s.beats) {
      assert.ok(typeof b.secs === "number" && b.secs >= 6 && b.secs <= 12, `${s.id} secs ${b.secs}`);
      total += b.secs;
    }
    assert.ok(total >= 60 && total <= 90, `${s.id} total ${total}s`);
  }
});

test("text: {friend} in every story, only known placeholders, 8-20 words a beat", () => {
  for (const s of STORIES) {
    assert.ok(s.beats.some((b) => b.text.includes("{friend}")), `${s.id} never mentions {friend}`);
    for (const b of s.beats) {
      assert.equal(typeof b.text, "string");
      for (const m of b.text.matchAll(/\{([^}]*)\}/g)) assert.ok(PLACEHOLDERS.includes(m[1]), `${s.id}: unknown {${m[1]}}`);
      assert.ok(!/[{}]/.test(b.text.replace(/\{friend\}/g, "")), `${s.id}: stray brace in "${b.text}"`);
      const n = words(b.text);
      assert.ok(n >= 8 && n <= 20, `${s.id}: ${n} words in "${b.text}"`);
    }
  }
});

// The player's framing (public/story/js/player.js): a 16:9 film shows 660 page units top to bottom at zoom 1,
// eases a slow 3% push-in plus a little drift, and stands the friend at 15% / 85% of the width, 66% of the height tall.
const VIEW = ({ x, y, zoom }) => { const z = zoom * 1.035; return [x - 587 / z + 6, y - 330 / z + 5, x + 587 / z - 6, y + 330 / z - 5]; };
const DOLL_BOX = ({ x, y, zoom }, at) => {
  if (at !== "left" && at !== "right") return null;
  const s = at === "left" ? -1 : 1, a = x + s * 350 / zoom, b = x + s * 475 / zoom;
  return [Math.min(a, b), y - 125 / zoom, Math.max(a, b), y + 330 / zoom];
};
// Heads (and the cake's candles, the carriage's crown) that must stay whole in every shot and never sit behind the friend.
const KEEP = {
  "page-ball-gown": [[196, 20, 404, 223]], "page-princess-cape": [[191, 33, 433, 232]],
  "page-best-friends": [[16, 64, 545, 247]], "page-unicorn": [[325, 14, 540, 255]],
  "page-mermaid": [[117, 25, 327, 190]], "page-puppy-kitten": [[42, 155, 314, 347], [348, 162, 496, 366]],
  "page-mannequin": [[209, 76, 391, 180]], "page-party-cake": [[245, 46, 355, 200]],
  "page-skating": [[204, 18, 396, 236]], "page-fairy": [[246, 59, 354, 250]],
  "page-carriage": [[226, 82, 374, 200]],
  "page-ballerina": [[189, 99, 411, 258]],
  "page-bunny-walk": [[92, 61, 318, 234], [379, 261, 491, 448]], "page-balloon-ride": [[231, 349, 369, 464]],
  "page-sleepy-owl": [[182, 36, 420, 304]],
};
const inside = (r, v) => r[0] >= v[0] + 4 && r[1] >= v[1] + 4 && r[2] <= v[2] - 4 && r[3] <= v[3] - 4;
const overlaps = (a, b) => !!a && !!b && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 4 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 4;

test("camera: points inside the page, zoom 1-2.2, starts and ends wide, moves in on details", () => {
  for (const s of STORIES) {
    s.beats.forEach((b, i) => {
      const { x, y, zoom } = b.camera ?? {};
      assert.ok([x, y, zoom].every((v) => typeof v === "number" && Number.isFinite(v)), `${s.id} beat ${i} camera`);
      assert.ok(x >= 0 && x <= 600 && y >= 0 && y <= 600, `${s.id} beat ${i} camera point`);
      assert.ok(zoom >= 1 && zoom <= 2.2, `${s.id} beat ${i} zoom ${zoom}`);
      const v = VIEW(b.camera);
      assert.ok(v[1] >= -60 && v[3] <= 660, `${s.id} beat ${i} shows too much above or below the picture`);
    });
    assert.ok(s.beats[0].camera.zoom <= 1.2, `${s.id} starts wide`);
    assert.ok(s.beats.at(-1).camera.zoom <= 1.2, `${s.id} ends wide`);
    assert.ok(s.beats.some((b) => b.camera.zoom >= 1.3), `${s.id} moves in on a detail`);
  }
});

test("framing: heads stay whole and clear of the friend; actor pivots in view and clear of her", () => {
  for (const s of STORIES) {
    s.beats.forEach((b, i) => {
      const v = VIEW(b.camera), d = b.doll?.move === "walk-in" ? null : DOLL_BOX(b.camera, b.doll?.at);
      for (const k of KEEP[s.pageId] ?? []) {
        assert.ok(inside(k, v), `${s.id} beat ${i}: head ${k} cut off by the camera`);
        assert.ok(!overlaps(k, d), `${s.id} beat ${i}: head ${k} behind the friend`);
      }
      for (const a of b.actors ?? []) {
        const [px, py] = a.pivot, pt = [px, py, px, py];
        assert.ok(px >= v[0] - 4 && px <= v[2] + 4 && py >= v[1] - 30 && py <= v[3] + 30, `${s.id} beat ${i}: ${a.regions[0]} out of shot`);
        assert.ok(!d || !(px > d[0] && px < d[2] && py > d[1] && py < d[3]), `${s.id} beat ${i}: ${a.regions[0]} behind the friend`);
      }
    });
  }
});

test("picture motion, actors and effects use the vocabulary; actor regions exist on the page", () => {
  for (const s of STORIES) {
    const regions = regionsOf(pageById[s.pageId]);
    s.beats.forEach((b, i) => {
      const at = `${s.id} beat ${i}`;
      assert.ok(PICTURE.includes(b.picture), `${at} picture ${b.picture}`);
      const actors = b.actors ?? [];
      assert.ok(Array.isArray(actors) && actors.length <= 3, `${at} 0-3 actors`);
      for (const a of actors) {
        assert.ok(ACTOR_MOVES.includes(a.move), `${at} actor move ${a.move}`);
        assert.ok(Array.isArray(a.regions) && a.regions.length > 0, `${at} actor regions`);
        for (const r of a.regions) {
          assert.ok(r !== "bg", `${at} must not move the background`);
          assert.ok(regions.has(r), `${at} region ${r} not on ${s.pageId}`);
        }
        assert.ok(Array.isArray(a.pivot) && a.pivot.length === 2 && a.pivot.every((v) => v >= 0 && v <= 600), `${at} pivot`);
        if (a.amount !== undefined) assert.ok(a.amount > 0 && a.amount <= 2, `${at} amount ${a.amount}`);
      }
      const fx = b.effects ?? [];
      assert.ok(Array.isArray(fx) && fx.length >= 1 && fx.length <= 4, `${at} 1-4 effects`);
      assert.equal(new Set(fx).size, fx.length, `${at} duplicate effect`);
      for (const e of fx) assert.ok(EFFECTS.includes(e), `${at} effect ${e}`);
    });
  }
});

test("the doll: valid positions and moves, walks in on beat 1 or 2, stays on one side", () => {
  for (const s of STORIES) {
    s.beats.forEach((b, i) => {
      if (!b.doll) return;
      assert.ok(DOLL_AT.includes(b.doll.at), `${s.id} beat ${i} doll at ${b.doll.at}`);
      assert.ok(DOLL_MOVES.includes(b.doll.move), `${s.id} beat ${i} doll move ${b.doll.move}`);
    });
    const entrance = s.beats.findIndex((b) => b.doll?.move === "walk-in");
    assert.ok(entrance === 0 || entrance === 1, `${s.id} walk-in on beat 1 or 2`);
    const sides = new Set(s.beats.map((b) => b.doll?.at).filter((a) => a && a !== "hidden"));
    assert.equal(sides.size, 1, `${s.id} doll keeps one side`);
  }
});

test("the last beat is the goodnight: doll sleeps, zzz and dim", () => {
  for (const s of STORIES) {
    const last = s.beats.at(-1);
    assert.equal(last.doll?.move, "sleep", `${s.id} doll sleeps`);
    assert.notEqual(last.doll?.at, "hidden", `${s.id} doll visible at the end`);
    assert.ok(last.effects.includes("zzz") && last.effects.includes("dim"), `${s.id} zzz + dim`);
    assert.match(last.text, /goodnight/i, `${s.id} says goodnight`);
    assert.ok(s.beats.slice(0, -1).every((b) => b.doll?.move !== "sleep"), `${s.id} only sleeps at the end`);
  }
});

test("no banned names anywhere in the stories file", () => {
  assert.ok(BANNED_RE.test(`hi ${rot13("Ryfn")} there`));
  const src = readFileSync(join(ROOT, "public/story/js/stories.js"), "utf8");
  const hits = src.split("\n").map((l, i) => (BANNED_RE.test(l) ? `${i + 1}: ${l.trim()}` : null)).filter(Boolean);
  assert.deepEqual(hits, []);
  for (const s of STORIES) for (const t of [s.title, ...s.beats.map((b) => b.text)]) assert.ok(!BANNED_RE.test(t), t);
});

test("gentle words only: nothing scary", () => {
  const SCARY = /\b(monster|witch|scary|scared|afraid|danger|dark forest|wolf|ghost|cry|cried|lost|hurt|angry|fight|bad|villain|storm)\b/i;
  for (const s of STORIES) for (const b of s.beats) assert.ok(!SCARY.test(b.text), `${s.id}: "${b.text}"`);
});

test("the moon effect only where the friend stands on the left and the page has no sun of its own (it rises at the top right, above a right-hand friend)", () => {
  for (const s of STORIES) {
    const side = s.beats.map((b) => b.doll?.at).find((a) => a === "left" || a === "right");
    const moon = s.beats.some((b) => (b.effects ?? []).some((e) => e === "moon" || e === "moon-rise"));
    if (moon) assert.equal(side, "left", `${s.id} uses the moon with the friend on the ${side}`);
    if (moon) assert.ok(!regionsOf(pageById[s.pageId]).has("sun"), `${s.id}: moon next to the page's own sun`);
  }
});
