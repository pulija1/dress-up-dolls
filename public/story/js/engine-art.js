// Story Time: turning the child's Color Me picture and Dress-Up friend into canvas images.
// Owner: STORY-ENGINE (docs/CONTRACT-STORY.md, "The player").
//
//   pictureSvg(page, fills, defs)          -> standalone SVG string of the coloured page (child's fills, sample fallback)
//   buildPicture(page, fills, defs, px)    -> Promise<{ day, night, size, unit }>  canvases of the page, feathered edges
//   buildActor(page, fills, defs, ids, k)  -> Promise<{ day, night, x, y, w, h } | null>  a few regions + soft outline
//   buildDoll(character, worn, items, layerOrder, px) -> Promise<{ full, lower, upper, skin, glasses, ... }>
//   effectiveFills(page, fills)            -> { regionId: fill } (what is really painted)
// Everything here is browser-only (DOMParser, Image, canvas) and never throws: failures resolve to null.

const SVG_NS = 'http://www.w3.org/2000/svg';
export const INK = '#3b2a4a';
export const BG_ALPHA = 0.4; // the page background lets the animated night sky glow through a little

// A copy of the special fills (rainbow, glitter...) used only if color-me/js/fills.js cannot be loaded.
export const FALLBACK_DEFS = `<defs>
<linearGradient id="cm-rainbow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5f7e"/><stop offset=".18" stop-color="#ff9838"/><stop offset=".34" stop-color="#ffd93b"/><stop offset=".52" stop-color="#6fdc6a"/><stop offset=".68" stop-color="#3ec3ff"/><stop offset=".84" stop-color="#7d6bff"/><stop offset="1" stop-color="#d36bff"/></linearGradient>
<pattern id="cm-glitter" width="46" height="46" patternUnits="userSpaceOnUse"><rect width="46" height="46" fill="#f1c4ff"/><circle cx="6" cy="8" r="2.6" fill="#fff"/><circle cx="30" cy="5" r="1.8" fill="#ffe36e"/><circle cx="19" cy="21" r="2.2" fill="#fff"/><circle cx="40" cy="24" r="2.8" fill="#9fe7ff"/><circle cx="9" cy="36" r="1.9" fill="#ffe36e"/><circle cx="29" cy="39" r="2.4" fill="#fff"/></pattern>
<pattern id="cm-stripes" width="36" height="36" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="36" height="36" fill="#fff"/><rect width="18" height="36" fill="#ff6fae"/><rect x="18" width="4" height="36" fill="#ffd0e6"/></pattern>
<pattern id="cm-dots" width="44" height="44" patternUnits="userSpaceOnUse"><rect width="44" height="44" fill="#7fdcff"/><circle cx="11" cy="11" r="7.5" fill="#fff"/><circle cx="33" cy="33" r="7.5" fill="#fff"/><circle cx="33" cy="11" r="3" fill="#ffe36e"/><circle cx="11" cy="33" r="3" fill="#ff8fc6"/></pattern>
<pattern id="cm-hearts" width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="#ffe1ef"/><path d="M12 21s-8-4.8-8-10.2C4 8 6.1 6 8.6 6c1.5 0 2.7.7 3.4 1.9C12.7 6.7 13.9 6 15.4 6 17.9 6 20 8 20 10.8 20 16.2 12 21 12 21z" fill="#ff5fa2"/><path d="M36 45s-8-4.8-8-10.2c0-2.8 2.1-4.8 4.6-4.8 1.5 0 2.7.7 3.4 1.9.7-1.2 1.9-1.9 3.4-1.9 2.5 0 4.6 2 4.6 4.8C44 40.2 36 45 36 45z" fill="#c78bff"/></pattern>
<pattern id="cm-stars" width="52" height="52" patternUnits="userSpaceOnUse"><rect width="52" height="52" fill="#4a3f9e"/><path d="M14 4l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L14 19.2l-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8z" fill="#ffd93b"/><circle cx="40" cy="10" r="1.8" fill="#fff"/></pattern>
</defs>`;

const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?([0-9a-f]{2})?$/i;
export const isWhite = (v) => {
  const s = String(v ?? '').toLowerCase().replace(/\s+/g, '');
  return s === '' || s === 'none' || s === '#fff' || s === '#ffffff' || s === '#ffffffff' || s === 'white';
};
const isFill = (v) => typeof v === 'string' && (HEX.test(v) || /^url\(#cm-[a-z0-9-]+\)$/i.test(v));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Prefix every id in an SVG fragment (and its url(#…)/href references) so fragments can share one document. */
export function scopeIds(svg, prefix) {
  const s = String(svg || '');
  const ids = new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  if (!ids.size) return s;
  return s
    .replace(/(\s)id="([^"]+)"/g, (m, sp, id) => `${sp}id="${prefix}${id}"`)
    .replace(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g, (m, id) => (ids.has(id) ? `url(#${prefix}${id})` : m))
    .replace(/((?:xlink:)?href)="#([^"]+)"/g, (m, attr, id) => (ids.has(id) ? `${attr}="#${prefix}${id}"` : m));
}

const defsOf = (defs) => {
  const d = typeof defs === 'string' && defs.trim() ? defs.trim() : FALLBACK_DEFS;
  return /^<defs[\s>]/.test(d) ? d : `<defs>${d}</defs>`;
};

/* ------------------------------------------------------------------ */
/* Parsing a page once                                                  */
/* ------------------------------------------------------------------ */

const parsed = new Map(); // page.id -> { doc, regionEls: Map(id -> [el]), ids: [] }
function parsePage(page) {
  if (parsed.has(page.id)) return parsed.get(page.id);
  let doc = null;
  try {
    doc = new DOMParser().parseFromString(
      `<svg xmlns="${SVG_NS}" viewBox="${esc(page.viewBox || '0 0 600 600')}"><g id="r">${page.regions}</g><g id="l">${page.lines || ''}</g></svg>`,
      'image/svg+xml');
    if (doc.querySelector('parsererror')) doc = null;
  } catch { doc = null; }
  const regionEls = new Map();
  const ids = [];
  if (doc) {
    for (const el of doc.querySelectorAll('[data-region]')) {
      const id = el.getAttribute('data-region');
      if (!regionEls.has(id)) { regionEls.set(id, []); ids.push(id); }
      regionEls.get(id).push(el);
    }
  }
  const out = { doc, regionEls, ids };
  parsed.set(page.id, out);
  return out;
}

export function regionIds(page) {
  return parsePage(page).ids.slice();
}

/** The fill really painted in each region: the child's colour, else the sample colour, else white. */
export function effectiveFills(page, fills) {
  const { ids } = parsePage(page);
  const out = {};
  const f = fills && typeof fills === 'object' ? fills : {};
  const sample = page.sample || {};
  for (const id of ids) {
    const mine = f[id];
    if (isFill(mine) && !isWhite(mine)) out[id] = mine;
    else if (isFill(sample[id])) out[id] = sample[id];
    else out[id] = '#ffffff';
  }
  return out;
}

function paintedRegions(page, fills, { bgAlpha = 1 } = {}) {
  const { doc, regionEls } = parsePage(page);
  if (!doc) return '';
  const eff = effectiveFills(page, fills);
  for (const [id, els] of regionEls) {
    for (const el of els) {
      el.setAttribute('fill', eff[id]);
      if (id === 'bg' && bgAlpha < 1) el.setAttribute('fill-opacity', String(bgAlpha));
      else el.removeAttribute('fill-opacity');
    }
  }
  const ser = new XMLSerializer();
  return [...doc.getElementById('r').childNodes].map((n) => ser.serializeToString(n)).join('');
}

/** A standalone SVG document of the coloured page (also used for the shelf thumbnails). */
export function pictureSvg(page, fills, defs, { px = 0, bgAlpha = 1 } = {}) {
  const size = px ? ` width="${px}" height="${px}"` : '';
  return `<svg xmlns="${SVG_NS}" viewBox="${esc(page.viewBox || '0 0 600 600')}"${size}>${defsOf(defs)}` +
    `<g>${paintedRegions(page, fills, { bgAlpha })}</g><g fill="none">${page.lines || ''}</g></svg>`;
}

/** Inner markup only (regions with fills + lines), for an inline <svg> that already has the defs in the document. */
export function pictureInner(page, fills) {
  return `<g>${paintedRegions(page, fills)}</g><g fill="none">${page.lines || ''}</g>`;
}

/* ------------------------------------------------------------------ */
/* Raster helpers                                                       */
/* ------------------------------------------------------------------ */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function svgToImage(svg) {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    } catch { resolve(null); }
  });
}

/** Multiply-tint a canvas towards a night colour, keeping its alpha. */
function nightVersion(src, tint = 'rgb(92, 98, 170)', lift = 'rgba(40, 30, 90, 0.18)') {
  const c = makeCanvas(src.width, src.height);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = tint;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = lift;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-over';
  return c;
}

/** Soft feathered rounded-square alpha mask (shadow trick: works in every browser, no ctx.filter). */
function featherMask(size, feather, radius) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const off = size * 3;
  g.shadowColor = '#000';
  g.shadowBlur = feather;
  g.shadowOffsetX = off;
  g.fillStyle = '#000';
  const inset = feather * 0.9;
  roundRect(g, inset - off, inset, size - inset * 2, size - inset * 2, radius);
  g.fill();
  return c;
}

export function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/* ------------------------------------------------------------------ */
/* The coloured picture                                                 */
/* ------------------------------------------------------------------ */

export async function buildPicture(page, fills, defs, px = 1400) {
  const svg = pictureSvg(page, fills, defs, { px, bgAlpha: BG_ALPHA });
  const img = await svgToImage(svg);
  if (!img) return null;
  const day = makeCanvas(px, px);
  const g = day.getContext('2d');
  try { g.drawImage(img, 0, 0, px, px); } catch { return null; }
  // melt the square edges into the sky
  const unit = px / 600;
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(featherMask(px, 40 * unit, 80 * unit), 0, 0);
  g.globalCompositeOperation = 'source-over';
  return { day, night: nightVersion(day), size: px, unit };
}

/* ------------------------------------------------------------------ */
/* Actor overlays: a few regions, redrawn with their fill + soft outline */
/* ------------------------------------------------------------------ */

let measureSvg = null;
function measure(markup) {
  try {
    if (!measureSvg) {
      measureSvg = document.createElementNS(SVG_NS, 'svg');
      measureSvg.setAttribute('viewBox', '0 0 600 600');
      measureSvg.setAttribute('aria-hidden', 'true');
      measureSvg.style.cssText = 'position:absolute;left:-9999px;top:0;width:600px;height:600px;opacity:0;pointer-events:none';
      document.body.appendChild(measureSvg);
    }
    const g = document.createElementNS(SVG_NS, 'g');
    g.innerHTML = markup;
    measureSvg.appendChild(g);
    const b = g.getBBox();
    g.remove();
    return b && b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
  } catch { return null; }
}

export async function buildActor(page, fills, defs, ids, unit = 2.2) {
  const { doc, regionEls } = parsePage(page);
  if (!doc || !Array.isArray(ids)) return null;
  const eff = effectiveFills(page, fills);
  const ser = new XMLSerializer();
  let shapes = '', plain = '';
  for (const id of ids) {
    for (const el of regionEls.get(id) || []) {
      const c = el.cloneNode(true);
      c.setAttribute('fill', eff[id]);
      c.removeAttribute('fill-opacity');
      shapes += ser.serializeToString(c);
      const p = el.cloneNode(true);
      p.removeAttribute('fill');
      p.removeAttribute('class');
      plain += ser.serializeToString(p);
    }
  }
  if (!shapes) return null;
  const box = measure(plain.replace(/xmlns="[^"]*"/g, ''));
  if (!box) return null;
  const pad = 14;
  const x = Math.floor(box.x - pad), y = Math.floor(box.y - pad);
  const w = Math.ceil(box.w + pad * 2), h = Math.ceil(box.h + pad * 2);
  const W = Math.ceil(w * unit), H = Math.ceil(h * unit);
  const outline = plain.replace(/<(path|circle|ellipse|rect|polygon)\s/g, '<$1 fill="none" ');
  const svg = `<svg xmlns="${SVG_NS}" viewBox="${x} ${y} ${w} ${h}" width="${W}" height="${H}">${defsOf(defs)}` +
    `<defs><clipPath id="st-actor-clip">${plain}</clipPath></defs>` +
    `<g>${shapes}</g>` +
    `<g fill="none" clip-path="url(#st-actor-clip)">${page.lines || ''}</g>` +
    `<g stroke="${INK}" stroke-width="4.6" stroke-linejoin="round" stroke-linecap="round" opacity="0.92">${outline}</g></svg>`;
  const img = await svgToImage(svg);
  if (!img) return null;
  const day = makeCanvas(W, H);
  const g = day.getContext('2d');
  // a soft, baked shadow so the moving part lifts gently off the page
  g.shadowColor = 'rgba(30, 16, 50, 0.32)';
  g.shadowBlur = 6 * unit;
  g.shadowOffsetY = 2 * unit;
  try { g.drawImage(img, 0, 0, W, H); } catch { return null; }
  return { day, night: nightVersion(day), x, y, w, h };
}

/* ------------------------------------------------------------------ */
/* The friend (Dress-Up doll) wearing the child's outfit                 */
/* ------------------------------------------------------------------ */

// right arm (hanging) area removed from the body when she raises her arm to wave
const ARM_HOLE = 'M201 178L236 178L238 352L192 352L189 318L186 286L189 250L193 214L199 194Z';

function skinOf(body) {
  const b = String(body || '');
  const line = (b.match(/stroke="(#[0-9a-fA-F]{3,8})" stroke-width="19"/) || [])[1] || '#dd9c80';
  const base = (b.match(/stroke="(#[0-9a-fA-F]{3,8})" stroke-width="15"/) || [])[1] || '#ffe2cf';
  return { line, base };
}

export async function buildDoll(character, worn, items, layerOrder, px = 560) {
  if (!character || !character.body) return null;
  const byId = new Map((items || []).map((it) => [it.id, it]));
  const order = Array.isArray(layerOrder) && layerOrder.length ? layerOrder : ['shoes', 'dresses', 'necklaces', 'bags', 'glasses', 'hats'];
  const wornIds = {};
  let layers = '';
  for (const cat of order) {
    const it = byId.get(worn && worn[cat]);
    if (it && typeof it.svg === 'string') { layers += scopeIds(it.svg, `w-${cat}-`); wornIds[cat] = it.id; }
  }
  const back = scopeIds(character.back || '', 'cb-');
  const body = scopeIds(character.body || '', 'cf-');
  const W = px, H = px * 2;
  const head = `<svg xmlns="${SVG_NS}" viewBox="0 0 300 600" width="${W}" height="${H}">`;
  const [full, lower, upper] = await Promise.all([
    svgToImage(`${head}${back}${body}${layers}</svg>`),
    svgToImage(`${head}<defs><clipPath id="st-noarm"><path clip-rule="evenodd" d="M-50 -50H350V650H-50Z${ARM_HOLE}"/></clipPath></defs>${back}<g clip-path="url(#st-noarm)">${body}</g></svg>`),
    svgToImage(`${head}${layers}</svg>`),
  ]);
  if (!full) return null;
  const toCanvas = (img) => {
    if (!img) return null;
    const c = makeCanvas(W, H);
    try { c.getContext('2d').drawImage(img, 0, 0, W, H); } catch { return null; }
    return c;
  };
  const fullC = toCanvas(full);
  const out = {
    full: fullC,
    fullNight: fullC ? nightVersion(fullC, 'rgb(170, 168, 220)', 'rgba(40, 30, 90, 0.06)') : null,
    lower: toCanvas(lower),
    upper: toCanvas(upper),
    skin: skinOf(character.body),
    glasses: !!wornIds.glasses,
    worn: wornIds,
    px: W / 300,
  };
  if (out.lower) out.lowerNight = nightVersion(out.lower, 'rgb(170, 168, 220)', 'rgba(40, 30, 90, 0.06)');
  if (out.upper) out.upperNight = nightVersion(out.upper, 'rgb(170, 168, 220)', 'rgba(40, 30, 90, 0.06)');
  return out;
}
