// TEST-15: catalog data integrity (public/dress-up/js/catalog.js) and the repo-wide "no trademarks" rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DOLL, CATEGORIES, ITEMS, LAYER_ORDER } from "../public/dress-up/js/catalog.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const MIN = { dresses: 12, hats: 6, glasses: 6, necklaces: 6, shoes: 6, bags: 5 };
const PREFIX = { dresses: "dress-", hats: "hat-", glasses: "glasses-", necklaces: "necklace-", shoes: "shoes-", bags: "bag-" };

/* ---------- a small strict XML well-formedness checker for SVG fragments ---------- */

const NAME = /^[A-Za-z_:][\w:.-]*$/;

/** Returns null when the fragment is well-formed XML (as content of one element), else a message. */
export function xmlError(fragment) {
  const s = String(fragment);
  const stack = [];
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    const text = lt === -1 ? s.slice(i) : s.slice(i, lt);
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(text)) return `bad entity in text near ${i}`;
    if (text.includes(">")) return `stray ">" near ${i}`;
    if (lt === -1) break;
    if (s.startsWith("<!--", lt)) {
      const end = s.indexOf("-->", lt + 4);
      if (end === -1) return "unterminated comment";
      i = end + 3; continue;
    }
    if (s.startsWith("<![CDATA[", lt)) {
      const end = s.indexOf("]]>", lt);
      if (end === -1) return "unterminated CDATA";
      i = end + 3; continue;
    }
    // scan the tag respecting quotes
    let j = lt + 1, q = null;
    for (; j < s.length; j++) {
      const ch = s[j];
      if (q) { if (ch === q) q = null; else if (ch === "<") return `"<" inside attribute near ${j}`; }
      else if (ch === '"' || ch === "'") q = ch;
      else if (ch === ">") break;
    }
    if (j >= s.length) return `unterminated tag near ${lt}`;
    const raw = s.slice(lt + 1, j);
    i = j + 1;
    if (raw.startsWith("/")) {
      const name = raw.slice(1).trim();
      const open = stack.pop();
      if (open !== name) return `</${name}> closes <${open ?? "nothing"}>`;
      continue;
    }
    const selfClose = raw.endsWith("/");
    const body = selfClose ? raw.slice(0, -1) : raw;
    const m = /^([^\s]+)([\s\S]*)$/.exec(body);
    if (!m || !NAME.test(m[1])) return `bad tag name in <${raw.slice(0, 30)}>`;
    let rest = m[2];
    const seen = new Set();
    const attr = /^\s+([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/;
    for (;;) {
      if (/^\s*$/.test(rest)) break;
      const a = attr.exec(rest);
      if (!a) return `bad attribute syntax in <${m[1]}>: ${rest.slice(0, 40)}`;
      if (seen.has(a[1])) return `duplicate attribute ${a[1]} on <${m[1]}>`;
      seen.add(a[1]);
      const val = a[3] ?? a[4];
      if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(val)) return `bad entity in ${a[1]}`;
      rest = rest.slice(a[0].length);
    }
    if (!selfClose) stack.push(m[1]);
  }
  if (stack.length) return `unclosed <${stack.join("><")}>`;
  return null;
}

test("xml checker sanity", () => {
  assert.equal(xmlError('<g><path d="M0 0"/></g>'), null);
  assert.ok(xmlError("<g><path></g>"));
  assert.ok(xmlError('<g a="1" a="2"/>'));
  assert.ok(xmlError("<g a=1/>"));
  assert.ok(xmlError("<g>&nbsp;</g>"));
});

/* ---------- shapes ---------- */

test("DOLL has the contract viewBox and non-empty fragments", () => {
  assert.equal(DOLL.viewBox, "0 0 300 600");
  assert.equal(typeof DOLL.back, "string");
  assert.ok(DOLL.body.length > 100);
});

test("CATEGORIES are the six contract categories, in order, with label/icon/colour", () => {
  assert.deepEqual(CATEGORIES.map((c) => c.id), ["dresses", "hats", "glasses", "necklaces", "shoes", "bags"]);
  for (const c of CATEGORIES) {
    assert.ok(c.label && typeof c.label === "string", c.id);
    assert.match(c.color, /^#[0-9a-f]{6}$/i, c.id);
    assert.ok(c.icon && c.icon.includes("<"), c.id);
  }
});

test("LAYER_ORDER is exactly the contract order and covers every category", () => {
  assert.deepEqual(LAYER_ORDER, ["shoes", "dresses", "necklaces", "bags", "glasses", "hats"]);
  assert.deepEqual([...LAYER_ORDER].sort(), CATEGORIES.map((c) => c.id).sort());
});

test("item ids are unique, kebab-case and prefixed with their category's singular", () => {
  const seen = new Set();
  for (const it of ITEMS) {
    assert.ok(!seen.has(it.id), `duplicate id ${it.id}`);
    seen.add(it.id);
    assert.match(it.id, /^[a-z0-9]+(-[a-z0-9]+)+$/, it.id);
    assert.ok(PREFIX[it.category], `unknown category ${it.category} on ${it.id}`);
    assert.ok(it.id.startsWith(PREFIX[it.category]), `${it.id} should start with ${PREFIX[it.category]}`);
    assert.ok(typeof it.name === "string" && it.name.trim().length > 1, `name of ${it.id}`);
  }
});

test("item names are unique (they are the accessible names of the tray buttons)", () => {
  const names = ITEMS.map((it) => it.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test("minimum item counts per category", () => {
  for (const [cat, min] of Object.entries(MIN)) {
    const n = ITEMS.filter((it) => it.category === cat).length;
    assert.ok(n >= min, `${cat}: ${n} < ${min}`);
  }
});

test("every svg fragment (doll, icons, items) is well-formed XML", () => {
  const frags = [["DOLL.back", DOLL.back], ["DOLL.body", DOLL.body],
    ...CATEGORIES.map((c) => [`icon ${c.id}`, c.icon]), ...ITEMS.map((it) => [it.id, it.svg])];
  for (const [name, f] of frags) {
    assert.equal(xmlError(f), null, `${name}: ${xmlError(f)}`);
    assert.ok(!/<script|on\w+\s*=|javascript:/i.test(f), `${name} has script-ish content`);
    assert.ok(!/href="(https?:)?\/\//.test(f), `${name} links out`);
  }
});

test("every url(#id) / href=#id resolves inside the same fragment", () => {
  const frags = [["DOLL.back", DOLL.back], ["DOLL.body", DOLL.body], ["DOLL (combined)", DOLL.back + DOLL.body],
    ...CATEGORIES.map((c) => [`icon ${c.id}`, c.icon]), ...ITEMS.map((it) => [it.id, it.svg])];
  for (const [name, f] of frags) {
    const ids = new Set([...f.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const refs = [...f.matchAll(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g), ...f.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    // the doll body may reference the back's defs; check those against the combined doll only
    if (name === "DOLL.body" || name === "DOLL.back") continue;
    for (const r of refs) assert.ok(ids.has(r), `${name}: url(#${r}) has no matching id`);
  }
});

test("svg ids never collide between different fragments (all can live in one document)", () => {
  const owner = new Map();
  const frags = [["DOLL", DOLL.back + DOLL.body], ...CATEGORIES.map((c) => [`icon ${c.id}`, c.icon]), ...ITEMS.map((it) => [it.id, it.svg])];
  for (const [name, f] of frags) {
    const ids = [...f.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${name} repeats an id`);
    for (const id of ids) {
      assert.ok(!owner.has(id), `id ${id} used by ${owner.get(id)} and ${name}`);
      owner.set(id, name);
    }
  }
});

test("thumbs are 4 finite numbers with positive size, roughly square, inside the doll's space", () => {
  for (const it of ITEMS) {
    const t = it.thumb;
    assert.ok(Array.isArray(t) && t.length === 4, `${it.id} thumb shape`);
    assert.ok(t.every(Number.isFinite), `${it.id} thumb finite`);
    assert.ok(t[2] > 0 && t[3] > 0, `${it.id} thumb size`);
    const ratio = t[2] / t[3];
    assert.ok(ratio > 0.5 && ratio < 2, `${it.id} thumb not square-ish (${ratio})`);
    // must overlap the 300x600 doll box
    assert.ok(t[0] < 300 && t[1] < 600 && t[0] + t[2] > 0 && t[1] + t[3] > 0, `${it.id} thumb off the doll`);
  }
});

/* ---------- no trademarks / character names anywhere in the repo ---------- */

// Stored rot13 so this file itself never spells them out.
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + (c <= "Z" ? 65 : 97)));
const BANNED = ["Oneovr", "Ryfn", "Naan", "Qvfarl", "Sebmra", "Nevry", "Oryyr", "Zbnan", "Enchamry", "Pvaqreryyn", "Nheben", "Wnfzvar", "Znggry", "Oyhrl", "Ovatb"].map(rot13);
const BANNED_RE = new RegExp(`\\b(${BANNED.join("|")})\\b`, "i");

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (st.size < 5_000_000) yield p;
  }
}

test("banned-name regex matches whole words only, case-insensitive", () => {
  assert.ok(BANNED_RE.test(`hi ${rot13("naan")} there`));
  assert.ok(!BANNED_RE.test("bandanna and savannah"));
  assert.ok(!BANNED_RE.test(`${rot13("Naan")}${rot13("oryyr")}`)); // one longer word: no whole-word hit
});

test("no trademark or character names in any repo file (the contract's own ban list excepted)", () => {
  const hits = [];
  for (const file of walk(ROOT)) {
    const rel = relative(ROOT, file);
    if (rel === join("docs", "CONTRACT.md")) continue; // it has to list the banned words
    if (/\.(png|jpe?g|gif|webp|ico|woff2?)$/i.test(rel)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => { const m = BANNED_RE.exec(line); if (m) hits.push(`${rel}:${i + 1}: ${m[0]}`); });
  }
  assert.deepEqual(hits, []);
});

test("no banned names in item names, ids or category labels (data level)", () => {
  for (const it of ITEMS) assert.ok(!BANNED_RE.test(`${it.id} ${it.name}`), it.id);
  for (const c of CATEGORIES) assert.ok(!BANNED_RE.test(`${c.id} ${c.label}`), c.id);
});
