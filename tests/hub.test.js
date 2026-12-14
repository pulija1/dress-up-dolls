// TEST-15 unit tests for the shared brand module (public/shared/brand.js). Pure strings, no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOGO_SVG, MASCOT_SVG, HOME_ICON_SVG, mascotSvg, GAMES, LETTER_COLORS, FONT_STACK } from "../public/shared/brand.js";

// Tags balanced, attributes quoted (either quote), no duplicate attributes, one root.
function wellFormed(xml) {
  const stack = [];
  let roots = 0;
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+=(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[6]) throw new Error(`stray "<" at ${m.index}`);
    if (m[5] !== undefined) { if (/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(m[5])) throw new Error("bare &"); continue; }
    const [, close, name, attrs, self] = m;
    const names = [...attrs.matchAll(/([\w:-]+)=/g)].map((a) => a[1]);
    if (new Set(names).size !== names.length) throw new Error(`duplicate attribute on <${name}>`);
    if (close) { const top = stack.pop(); if (top !== name) throw new Error(`</${name}> closes <${top}>`); }
    else if (!self) { if (!stack.length) roots++; stack.push(name); }
    else if (!stack.length) roots++;
  }
  if (stack.length) throw new Error(`unclosed <${stack.at(-1)}>`);
  if (roots !== 1) throw new Error(`${roots} roots`);
  return true;
}
const ids = (svg) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const refs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);

for (const [name, svg] of Object.entries({ LOGO_SVG, MASCOT_SVG, HOME_ICON_SVG })) {
  test(`${name} is one well-formed <svg> with a viewBox`, () => {
    assert.match(svg, /^<svg[\s>]/);
    assert.match(svg, /viewBox="0 0 \d+ \d+"/);
    assert.ok(wellFormed(svg));
  });
  test(`${name}: ids unique and every url(#...) points at an id inside it`, () => {
    const own = ids(svg);
    assert.equal(new Set(own).size, own.length, "duplicate ids");
    for (const r of refs(svg)) assert.ok(own.includes(r), `missing #${r}`);
  });
  test(`${name}: no script, event handlers, external links or links out`, () => {
    assert.doesNotMatch(svg, /<script|\son\w+=|javascript:|href="(?!#)|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
  });
}

test("the logo and the home icon are hidden from / named for screen readers correctly", () => {
  assert.match(LOGO_SVG, /role="img"/);
  assert.match(LOGO_SVG, /aria-label="Pulijala Games"/);
  assert.match(HOME_ICON_SVG, /aria-hidden="true"/);
  assert.match(HOME_ICON_SVG, /focusable="false"/);
});

test("mascotSvg(prefix) scopes every id, so two mascots on one page never share ids", () => {
  const a = mascotSvg("one"), b = mascotSvg("two");
  assert.ok(wellFormed(a));
  assert.ok(ids(a).every((id) => id.startsWith("one-")));
  assert.ok(ids(b).every((id) => id.startsWith("two-")));
  assert.equal(ids(a).filter((id) => ids(b).includes(id)).length, 0);
  for (const r of refs(a)) assert.ok(ids(a).includes(r));
});

test("the logo, the default mascot and the home icon never share an id (they can be on one page)", () => {
  const all = [...ids(LOGO_SVG), ...ids(MASCOT_SVG), ...ids(HOME_ICON_SVG)];
  assert.equal(new Set(all).size, all.length);
});

test("GAMES: Dress-Up, Color Me, then Story Time, relative hrefs that end in a slash, candy hex colours", () => {
  assert.deepEqual(GAMES.map((g) => g.id), ["dress-up", "color-me", "story"]);
  assert.deepEqual(GAMES.map((g) => g.href), ["dress-up/", "color-me/", "story/"]);
  for (const g of GAMES) {
    assert.match(g.color, /^#[0-9a-f]{6}$/i);
    assert.ok(typeof g.name === "string" && g.name.length > 0);
  }
});

test("LETTER_COLORS: one [light, deep] hex pair per letter of the wordmark", () => {
  assert.equal(LETTER_COLORS.length, "Pulijala".length);
  for (const pair of LETTER_COLORS) {
    assert.equal(pair.length, 2);
    for (const c of pair) assert.match(c, /^#[0-9a-f]{6}$/i);
  }
});

test("FONT_STACK falls back to generic families and has no double quotes that would break SVG attributes", () => {
  assert.match(FONT_STACK, /sans-serif$/);
  assert.match(LOGO_SVG, /font-family='[^'"]+'/);
});
