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

test('there are 25 pages with unique page- ids and names', () => {
  assert.equal(PAGES.length, 25);
  const ids = PAGES.map((p) => p.id);
  assert.equal(new Set(ids).size, 25);
  // the first 15 pages keep their ids and order (saved progress and the stories use them); new pages come after
  assert.deepEqual(ids.slice(0, 15), ['page-ball-gown', 'page-ice-castle', 'page-princess-cape', 'page-best-friends', 'page-unicorn',
    'page-mermaid', 'page-puppy-kitten', 'page-carriage', 'page-mannequin', 'page-party-cake', 'page-skating', 'page-fairy',
    'page-rainbow', 'page-crown-jewels', 'page-boutique']);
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
      if (seg[1] === 'A') { for (let i = 0; i + 6 < v.length; i += 7) pts.push([v[i + 5], v[i + 6]], [v[i + 5], v[i + 6] - v[i + 1]], [v[i + 5] - v[i], v[i + 6]]); }
      else for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
    }
  }
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * k;
}

test('every region is chunky enough for a small finger (bounding box at least 40 units across)', () => {
  const tiny = [];
  for (const p of PAGES) {
    for (const { tag, attrs } of regionTags(p)) {
      assert.ok(!/[a-z]/.test((/\sd="([^"]+)"/.exec(' ' + attrs) || [, ''])[1]), `${p.id}: absolute path commands only`);
      const v = minSide(tag, attrs);
      if (!(v >= 40)) tiny.push(`${p.id}#${/data-region="([^"]+)"/.exec(attrs)[1]}:${Math.round(v)}`);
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

// ---------------------------------------------------------------------------------------------
// Rendered check (Playwright, no server): paint every region a distinct colour with crisp edges,
// draw the lines on top, then look at the pixels.
//  - every colour boundary between two parts is covered by a drawn line (no hidden piece peeking out)
//  - every part has a spot at least ~40 units across (finger size at phone scale)
//  - no visible piece of a part is a sliver (every patch bigger than a crumb is >= ~28 units across)
// Skipped if Chromium cannot start.
let chromium = null;
try { ({ chromium } = await import('playwright')); } catch { /* no playwright */ }

test('rendered: every visible patch is outlined, chunky, and no part peeks out', { timeout: 120000 }, async (t) => {
  let browser;
  try { browser = await chromium.launch(); } catch { t.skip('no browser'); return; }
  try {
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    for (const p of PAGES) {
      const r = await page.evaluate(async (p) => {
        const S = 600;
        const ids = [...p.regions.matchAll(/data-region="([^"]+)"/g)].map((m) => m[1]);
        let i = 0;
        const regs = p.regions.replace(/fill="#fff"/g, () => { i++; return `fill="rgb(${i},200,17)"`; });
        const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="${S}" height="${S}" shape-rendering="crispEdges">`;
        const render = async (txt) => {
          const img = new Image();
          img.src = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' }));
          await img.decode();
          const c = document.createElement('canvas'); c.width = S; c.height = S;
          const g = c.getContext('2d'); g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, S, S).data;
        };
        const A = await render(head + regs + '</svg>');
        const B = await render(head + regs + p.lines.replace(/stroke="#3b2a4a"/, 'stroke="rgb(0,0,0)"') + '</svg>');
        const lab = new Int16Array(S * S), vis = new Int16Array(S * S);
        for (let k = 0; k < S * S; k++) {
          lab[k] = A[k * 4 + 1] === 200 ? A[k * 4] - 1 : -1;
          vis[k] = B[k * 4 + 1] === 200 ? B[k * 4] - 1 : -1;
        }
        const noLine = {};
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const k = y * S + x, a = vis[k];
          if (a < 0) continue;
          for (const k2 of [x + 1 < S ? k + 1 : -1, y + 1 < S ? k + S : -1]) {
            if (k2 >= 0 && vis[k2] >= 0 && vis[k2] !== a) { const key = [ids[a], ids[vis[k2]]].sort().join('|'); noLine[key] = (noLine[key] || 0) + 1; }
          }
        }
        // chamfer distance to the edge of the part (lines ignored: taps go through them)
        const D = new Float32Array(S * S);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const k = y * S + x, L = lab[k];
          D[k] = (x === 0 || y === 0 || x === S - 1 || y === S - 1 || lab[k - 1] !== L || lab[k + 1] !== L || lab[k - S] !== L || lab[k + S] !== L) ? 0.5 : 1e9;
        }
        const rl = (k, k2, w) => { if (lab[k2] === lab[k] && D[k2] + w < D[k]) D[k] = D[k2] + w; };
        for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const k = y * S + x; rl(k, k - 1, 1); rl(k, k - S, 1); rl(k, k - S - 1, 1.414); rl(k, k - S + 1, 1.414); }
        for (let y = S - 2; y > 0; y--) for (let x = S - 2; x > 0; x--) { const k = y * S + x; rl(k, k + 1, 1); rl(k, k + S, 1); rl(k, k + S + 1, 1.414); rl(k, k + S - 1, 1.414); }
        const across = {};
        for (let k = 0; k < S * S; k++) if (lab[k] >= 0) across[ids[lab[k]]] = Math.max(across[ids[lab[k]]] || 0, 2 * D[k]);
        // visible patches (lines on top) and their size
        const seen = new Int32Array(S * S).fill(-1), slivers = [];
        let pc = 0;
        for (let k0 = 0; k0 < S * S; k0++) {
          if (vis[k0] < 0 || seen[k0] >= 0) continue;
          const a = vis[k0], st = [k0]; seen[k0] = pc;
          let n = 0, best = 0;
          while (st.length) {
            const k = st.pop(); n++; best = Math.max(best, 2 * D[k]);
            const x = k % S;
            for (const k2 of [x > 0 ? k - 1 : -1, x < S - 1 ? k + 1 : -1, k - S, k + S]) if (k2 >= 0 && k2 < S * S && seen[k2] < 0 && vis[k2] === a) { seen[k2] = pc; st.push(k2); }
          }
          if (n >= 25 && best < 28) slivers.push(`${ids[a]}:${n}px`);
          pc++;
        }
        return {
          unknown: lab.filter((v) => v < 0).length,
          noLine: Object.entries(noLine).filter(([, v]) => v >= 3).map(([k, v]) => `${k}:${v}`),
          small: ids.filter((id) => !(across[id] >= 38)).map((id) => `${id}:${Math.round(across[id] || 0)}`),
          slivers,
        };
      }, { regions: p.regions, lines: p.lines });
      assert.equal(r.unknown, 0, `${p.id}: every pixel belongs to a part`);
      assert.deepEqual(r.noLine, [], `${p.id}: colour boundaries without a line`);
      assert.deepEqual(r.small, [], `${p.id}: parts narrower than a finger`);
      assert.deepEqual(r.slivers, [], `${p.id}: sliver patches`);
    }
  } finally { await browser.close(); }
});
