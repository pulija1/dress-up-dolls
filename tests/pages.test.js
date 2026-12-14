// Unit tests for the Color Me colouring pages (public/color-me/js/pages.js). No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PAGES } from '../public/color-me/js/pages.js';

const FILE = fileURLToPath(new URL('../public/color-me/js/pages.js', import.meta.url));

// A tiny strict XML well-formedness checker (tags balanced, attributes quoted, no stray '<' or '&').
function parseXml(xml) {
  const stack = [];
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|([^<]+)|(<)/g;
  let m, root = 0;
  while ((m = re.exec(xml))) {
    if (m[6]) throw new Error(`stray "<" at ${m.index}`);
    if (m[5] !== undefined) {
      if (/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(m[5])) throw new Error('bare &');
      if (!stack.length && m[5].trim()) throw new Error('text outside root');
      continue;
    }
    const [, close, name, attrs, self] = m;
    const names = [...attrs.matchAll(/([\w:-]+)=/g)].map((a) => a[1]);
    if (new Set(names).size !== names.length) throw new Error(`duplicate attribute on <${name}>`);
    if (close) {
      const top = stack.pop();
      if (top !== name) throw new Error(`</${name}> closes <${top}>`);
    } else if (!self) {
      if (!stack.length) root++;
      stack.push(name);
    } else if (!stack.length) root++;
  }
  if (stack.length) throw new Error(`unclosed <${stack.at(-1)}>`);
  if (root !== 1) throw new Error('expected exactly one root element');
  // the regex must have consumed every character
  return true;
}
const wrap = (frag) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">${frag}</svg>`;
const regionTags = (p) => [...p.regions.matchAll(/<(\w+)\s([^>]*?)\/?>/g)].map((m) => ({ tag: m[1], attrs: m[2] }));
const regionIds = (p) => [...p.regions.matchAll(/data-region="([^"]+)"/g)].map((m) => m[1]);

test('there are 15 pages with unique page- ids and names', () => {
  assert.equal(PAGES.length, 15);
  const ids = PAGES.map((p) => p.id);
  assert.equal(new Set(ids).size, 15);
  for (const p of PAGES) {
    assert.match(p.id, /^page-[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(typeof p.name, 'string');
    assert.ok(p.name.length > 0);
    assert.equal(p.viewBox, '0 0 600 600');
    assert.equal(typeof p.regions, 'string');
    assert.equal(typeof p.lines, 'string');
    assert.equal(typeof p.sample, 'object');
  }
});

test('regions and lines parse as XML inside an <svg>', () => {
  for (const p of PAGES) {
    assert.doesNotThrow(() => parseXml(wrap(p.regions)), `${p.id} regions`);
    assert.doesNotThrow(() => parseXml(wrap(p.lines)), `${p.id} lines`);
  }
});

test('every region is a white closed shape with a unique data-region id', () => {
  for (const p of PAGES) {
    const tags = regionTags(p);
    for (const { tag, attrs } of tags) {
      assert.ok(['path', 'circle', 'ellipse', 'rect', 'polygon'].includes(tag), `${p.id}: <${tag}>`);
      assert.match(attrs, /class="region"/, `${p.id}: region class`);
      assert.match(attrs, /data-region="[^"]+"/, `${p.id}: data-region`);
      assert.match(attrs, /fill="#fff"/, `${p.id}: white fill`);
    }
    const ids = regionIds(p);
    assert.equal(ids.length, tags.length);
    assert.equal(new Set(ids).size, ids.length, `${p.id}: duplicate region ids`);
    assert.ok(ids.length >= 12 && ids.length <= 40, `${p.id}: ${ids.length} regions`);
    assert.equal(ids[0], 'bg', `${p.id}: bg comes first (backmost)`);
    assert.match(p.regions, /data-region="bg" x="0" y="0" width="600" height="600"/, `${p.id}: bg covers the page`);
    // closed paths only
    for (const d of p.regions.matchAll(/<path [^>]*\bd="([^"]+)"/g)) assert.match(d[1].trim(), /Z$/i, `${p.id}: open path region`);
  }
});

// Smallest side of a region's bounding box in page units (control points included, so slightly generous).
function minSide(tag, attrs) {
  const a = (k) => { const m = new RegExp(`\\s${k}="([^"]+)"`).exec(' ' + attrs); return m ? m[1] : null; };
  const sc = /scale\((-?[\d.]+)/.exec(attrs);
  const k = sc ? Math.abs(Number(sc[1])) : 1;
  if (tag === 'circle') return 2 * Number(a('r')) * k;
  if (tag === 'ellipse') return 2 * Math.min(Number(a('rx')), Number(a('ry'))) * k;
  if (tag === 'rect') return Math.min(Number(a('width')), Number(a('height'))) * k;
  const pts = [];
  if (tag === 'polygon') {
    const v = a('points').split(/[\s,]+/).map(Number);
    for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]);
  } else {
    for (const seg of a('d').matchAll(/([MLCQAZ])([^MLCQAZ]*)/g)) {
      const v = (seg[2].match(/-?\d*\.?\d+/g) || []).map(Number);
      if (seg[1] === 'A') { for (let i = 0; i + 6 < v.length; i += 7) pts.push([v[i + 5], v[i + 6]], [v[i + 5], v[i + 6] - v[i + 1]]); }
      else for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
    }
  }
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * k;
}

test('every region is chunky enough for a small finger (at least 26 units across)', () => {
  const tiny = [];
  for (const p of PAGES) {
    for (const { tag, attrs } of regionTags(p)) {
      assert.ok(!/[a-z]/.test((/\sd="([^"]+)"/.exec(' ' + attrs) || [, ''])[1]), `${p.id}: absolute path commands only`);
      const v = minSide(tag, attrs);
      if (!(v >= 26)) tiny.push(`${p.id}#${/data-region="([^"]+)"/.exec(attrs)[1]}:${Math.round(v)}`);
    }
  }
  assert.deepEqual(tiny, []);
});

test('every region has a sample colour and vice versa', () => {
  for (const p of PAGES) {
    const ids = regionIds(p).sort();
    assert.deepEqual(Object.keys(p.sample).sort(), ids, p.id);
    for (const [k, c] of Object.entries(p.sample)) assert.match(c, /^#[0-9a-f]{6}$/i, `${p.id}.${k}`);
  }
});

test('lines are dark round outlines with no fill and no taps', () => {
  for (const p of PAGES) {
    assert.match(p.lines, /^<g fill="none" stroke="#3b2a4a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">/);
    assert.ok(!/class="region"|data-region/.test(p.lines), `${p.id}: lines must not contain regions`);
    assert.ok(!/fill="(?!none)/.test(p.lines), `${p.id}: lines have no fills`);
    // effective width on the page = stroke-width x the element's own scale (figures are placed with scale())
    for (const el of p.lines.matchAll(/<(?!g\b)\w+ ([^>]*)\/>/g)) {
      const w = /stroke-width="([\d.]+)"/.exec(el[1]);
      const s = /scale\((-?[\d.]+)/.exec(el[1]);
      const v = (w ? Number(w[1]) : 5) * (s ? Math.abs(Number(s[1])) : 1);
      assert.ok(v >= 3.4 && v <= 10, `${p.id}: effective stroke-width ${v}`);
    }
    assert.ok(p.lines.length > 500, `${p.id}: has outlines`);
  }
});

test('no brand or character names anywhere in the pages file', () => {
  const src = readFileSync(FILE, 'utf8').toLowerCase();
  // the contract's ban list, each letter shifted by one so this test file itself stays free of the names
  const banned = ['cbscjf', 'fmtb', 'boob', 'ejtofz', 'gsp{fo', 'bsjfm', 'cfmmf', 'npbob', 'sbqvo{fm', 'djoefsfmmb', 'bvspsb', 'kbtnjof', 'nbuufm', 'cmvfz', 'cjohp', 'mvep', 'ccd'].map((w) => String.fromCharCode(...[...w].map((ch) => ch.charCodeAt(0) - 1)));
  for (const b of banned) assert.ok(!src.includes(b), `found "${b}"`);
});

test('no ids, scripts or external references that could clash or load anything', () => {
  for (const p of PAGES) {
    const all = p.regions + p.lines;
    assert.ok(!/\sid="/.test(all), `${p.id}: element ids`);
    assert.ok(!/<script|href=|url\(/i.test(all), `${p.id}: no scripts/links`);
  }
});
