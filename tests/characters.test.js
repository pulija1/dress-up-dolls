// FRIENDS-ART: data integrity of the three dress-up friends (public/dress-up/js/characters.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARACTERS, DEFAULT_CHARACTER } from "../public/dress-up/js/characters.js";
import { DOLL, ITEMS } from "../public/dress-up/js/catalog.js";

/** Minimal strict XML well-formedness check for an SVG fragment; returns null or an error message. */
function xmlError(fragment) {
  const s = String(fragment);
  const stack = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_:][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    const text = lt === -1 ? s.slice(i) : s.slice(i, lt);
    if (text.includes(">")) return `stray ">" near ${i}`;
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(text)) return `bad entity near ${i}`;
    if (lt === -1) break;
    re.lastIndex = lt;
    const m = re.exec(s);
    if (!m) return `malformed tag near ${lt}: ${s.slice(lt, lt + 40)}`;
    const [, close, name, attrs, self] = m;
    const names = [...attrs.matchAll(/([A-Za-z_:][\w:.-]*)\s*=/g)].map((a) => a[1]);
    if (new Set(names).size !== names.length) return `duplicate attribute in <${name}>`;
    if (close) {
      if (attrs.trim() || self) return `bad closing tag </${name}>`;
      if (stack.pop() !== name) return `mismatched </${name}> near ${lt}`;
    } else if (!self) stack.push(name);
    i = re.lastIndex;
  }
  return stack.length ? `unclosed <${stack.at(-1)}>` : null;
}

const idsOf = (frag) => [...String(frag).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const refsOf = (frag) => [...String(frag).matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);

test("there are exactly 3 friends with unique ids and names", () => {
  assert.equal(CHARACTERS.length, 3);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, 3);
  assert.equal(new Set(CHARACTERS.map((c) => c.name)).size, 3);
});

test("every friend has the required fields", () => {
  for (const c of CHARACTERS) {
    assert.match(c.id, /^[a-z][a-z0-9-]*$/, `id ${c.id}`);
    assert.ok(typeof c.name === "string" && c.name.trim().length > 0, `${c.id} name`);
    for (const k of ["back", "body"]) assert.ok(typeof c[k] === "string" && c[k].length > 100, `${c.id}.${k}`);
    assert.match(c.swatch, /^#[0-9a-fA-F]{6}$/, `${c.id} swatch`);
    assert.match(c.hair, /^#[0-9a-fA-F]{6}$/, `${c.id} hair`);
  }
});

test("the first friend is the catalog doll and is the default", () => {
  assert.equal(CHARACTERS[0].id, "rosie");
  assert.equal(CHARACTERS[0].back, DOLL.back);
  assert.equal(CHARACTERS[0].body, DOLL.body);
  assert.equal(DEFAULT_CHARACTER, "rosie");
  assert.ok(CHARACTERS.some((c) => c.id === DEFAULT_CHARACTER));
});

test("every fragment is well-formed XML", () => {
  for (const c of CHARACTERS) for (const k of ["back", "body"]) {
    assert.equal(xmlError(c[k]), null, `${c.id}.${k}`);
  }
});

test("url(#...) references resolve inside the same fragment", () => {
  for (const c of CHARACTERS) for (const k of ["back", "body"]) {
    const ids = new Set(idsOf(c[k]));
    for (const r of refsOf(c[k])) assert.ok(ids.has(r), `${c.id}.${k} references missing #${r}`);
  }
});

test("element ids are unique, prefixed by the friend's id and never clash with catalog ids", () => {
  const catalog = new Set([DOLL.back, DOLL.body, ...ITEMS.map((i) => i.svg)].flatMap(idsOf));
  const seen = new Set();
  for (const c of CHARACTERS) for (const k of ["back", "body"]) for (const id of idsOf(c[k])) {
    assert.ok(!seen.has(id), `duplicate id ${id}`);
    seen.add(id);
    if (c.id === "rosie") continue;
    assert.ok(id.startsWith(`${c.id}-`), `${c.id}: id ${id} must start with "${c.id}-"`);
    assert.ok(!catalog.has(id), `${c.id}: id ${id} clashes with catalog.js`);
  }
});

test("new friends share the doll's body geometry (outfits fit everyone)", () => {
  const shapes = (frag) => [...String(frag).matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
  const TORSO = "M141 126L141 160C133 166 120 167 110 170";
  const HEAD = '<circle cx="150" cy="92" r="46"';
  for (const c of CHARACTERS) {
    assert.ok(shapes(c.body).some((d) => d.startsWith(TORSO)), `${c.id} torso`);
    assert.ok(c.body.includes(HEAD), `${c.id} head`);
    assert.ok(c.body.includes("M115 340C116 420 118 490 119 552"), `${c.id} left leg`);
    assert.ok(c.body.includes("M104 193Q127 186 150 192Q173 186 196 193"), `${c.id} slip`);
  }
});
