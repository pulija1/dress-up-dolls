// Color Me colouring pages (owner: COLOR-ART).
// 15 original, hand-written colouring pages for little artists. Every page is drawn in
// viewBox 0 0 600 600 and exported as { id, name, viewBox, regions, lines, sample }:
//   regions: closed white shapes (class="region", data-region="<id>"), back to front,
//            starting with a full-page background `bg`, so every tap hits exactly one region.
//   lines:   the dark outlines, drawn on top with no fill. They are worked out here from the
//            very same shapes: where a shape is partly hidden by a shape drawn later, only the
//            visible part of its outline is drawn, so no line ever crosses a colourable area.
//   sample:  a finished colour scheme (one hex per region) for the gallery thumbnail.
// All characters are our own: the doll is the Dress-Up friend, everyone else is generic.

/* ============================== tiny helpers ============================== */

const n = (v) => Math.round(v * 10) / 10;
const INK = '#3b2a4a';
const W = 5;        // outline width
const WD = 4;       // detail line width (faces, folds, sparkles)

// region makers: id, geometry, sample colour
const circ = (id, cx, cy, r, c) => ({ id, t: 'circle', a: { cx, cy, r }, c });
const ell = (id, cx, cy, rx, ry, c, rot = 0) => ({ id, t: 'ellipse', a: { cx, cy, rx, ry }, rot, c });
const box = (id, x, y, w, h, c, rx = 0) => ({ id, t: 'rect', a: { x, y, width: w, height: h, rx }, c });
const poly = (id, pts, c) => ({ id, t: 'polygon', a: { points: pts.map((p) => `${n(p[0])},${n(p[1])}`).join(' ') }, pts, c });
const path = (id, d, c) => ({ id, t: 'path', a: { d }, c });
// a detail line (not a region): faces, folds, sparkles, spokes...
const det = (d, w = WD) => ({ t: 'path', a: { d }, detail: true, w });

// shape builders (return path data or point lists)
const starPts = (cx, cy, R, r, k = 5, rot = -90) => {
  const p = [];
  for (let i = 0; i < k * 2; i++) {
    const a = (rot + i * 180 / k) * Math.PI / 180, rr = i % 2 ? r : R;
    p.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return p;
};
const heartD = (cx, cy, s) => `M${n(cx)} ${n(cy + s * 0.95)}C${n(cx - s * 1.3)} ${n(cy + s * 0.1)} ${n(cx - s * 0.95)} ${n(cy - s * 0.98)} ${n(cx)} ${n(cy - s * 0.4)}C${n(cx + s * 0.95)} ${n(cy - s * 0.98)} ${n(cx + s * 1.3)} ${n(cy + s * 0.1)} ${n(cx)} ${n(cy + s * 0.95)}Z`;
// fluffy cloud sitting on a flat-ish base, box x y w h
const cloudD = (x, y, w, h) => {
  const P = [[x + 0.1 * w, y + h], [x + 0.04 * w, y + 0.55 * h], [x + 0.3 * w, y + 0.22 * h], [x + 0.62 * w, y + 0.08 * h], [x + 0.9 * w, y + 0.42 * h], [x + 0.9 * w, y + h]];
  let d = `M${n(P[0][0])} ${n(P[0][1])}`;
  for (let i = 1; i < P.length; i++) {
    const r = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * 0.56;
    d += `A${n(r)} ${n(r)} 0 0 1 ${n(P[i][0])} ${n(P[i][1])}`;
  }
  return d + `Q${n(x + w * 0.5)} ${n(y + h * 1.12)} ${n(P[0][0])} ${n(P[0][1])}Z`;
};
// a capsule ("sausage") from A to B with radius r: arms, legs, sticks
const capD = (ax, ay, bx, by, r) => {
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy * r, ny = ux * r;
  return `M${n(ax + nx)} ${n(ay + ny)}L${n(bx + nx)} ${n(by + ny)}A${r} ${r} 0 0 0 ${n(bx - nx)} ${n(by - ny)}L${n(ax - nx)} ${n(ay - ny)}A${r} ${r} 0 0 0 ${n(ax + nx)} ${n(ay + ny)}Z`;
};
// rainbow band / ring sector between radii r1 < r2, upper half
const bandD = (cx, cy, r1, r2) => `M${n(cx - r2)} ${cy}A${r2} ${r2} 0 0 1 ${n(cx + r2)} ${cy}L${n(cx + r1)} ${cy}A${r1} ${r1} 0 0 0 ${n(cx - r1)} ${cy}Z`;
// six-point snowflake star (a region) plus its spokes (details)
const flake = (id, cx, cy, R, c) => [
  poly(id, starPts(cx, cy, R, R * 0.52, 6), c),
  det(`M${n(cx)} ${n(cy - R * 0.55)}L${n(cx)} ${n(cy + R * 0.55)}M${n(cx - R * 0.48)} ${n(cy - R * 0.28)}L${n(cx + R * 0.48)} ${n(cy + R * 0.28)}M${n(cx - R * 0.48)} ${n(cy + R * 0.28)}L${n(cx + R * 0.48)} ${n(cy - R * 0.28)}`, 3.5),
];
// a flower in two chunky parts: one scalloped petal ring (one region) and a round middle
const flower = (id, cx, cy, R, petal, mid, k = 5, rot = 0) => {
  const d = R * 0.56, pr = R * 0.46, phi = Math.PI / k;
  const t = d * Math.cos(phi) + Math.sqrt(pr * pr - (d * Math.sin(phi)) ** 2);
  const large = d > t * Math.cos(phi) ? 1 : 0;
  let s = '';
  for (let i = 0; i <= k; i++) {
    const a = (rot - 90) * Math.PI / 180 + (2 * i - 1) * phi;
    const x = cx + t * Math.cos(a), y = cy + t * Math.sin(a);
    s += i === 0 ? `M${n(x)} ${n(y)}` : `A${n(pr)} ${n(pr)} 0 ${large} 1 ${n(x)} ${n(y)}`;
  }
  return [path(`${id}-petals`, s + 'Z', petal), circ(`${id}-mid`, cx, cy, n(R * 0.36), mid)];
};
// a chubby five-point star (fat arms, so a finger fits inside)
const fstar = (id, cx, cy, R, c, rot = -90) => poly(id, starPts(cx, cy, R, R * 0.56, 5, rot), c);
// a rounded bow lobe pointing away from the knot at (x, y); dir -1 = left, 1 = right
const lobe = (id, x, y, dir, w, h, c) => path(id, `M${x} ${y}C${x + dir * w * 0.45} ${y - h * 0.75} ${x + dir * w * 1.05} ${y - h * 0.6} ${x + dir * w} ${y}C${x + dir * w * 1.05} ${y + h * 0.6} ${x + dir * w * 0.45} ${y + h * 0.75} ${x} ${y}Z`, c);
const sparkle = (x, y, r) => det(`M${x} ${y - r}L${x} ${y + r}M${x - r} ${y}L${x + r} ${y}`, 4);
// move + scale a group of items drawn in their own little coordinate space
const place = (items, x, y, s = 1, flip = false) => items.map((it) => ({ ...it, tf: { x, y, s, flip } }));

/* ============================== geometry (for outline visibility) ============================== */

const num = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

function arcPoints(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  // SVG arc endpoint -> centre parameterisation (SVG spec F.6.5)
  const cp = Math.cos(phi), sp = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  let k = (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) / (rx * rx * y1p * y1p + ry * ry * x1p * x1p);
  k = Math.sqrt(Math.max(0, k)) * (fa === fs ? -1 : 1);
  const cxp = k * rx * y1p / ry, cyp = -k * ry * x1p / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const steps = Math.max(4, Math.ceil(Math.abs(dt) * Math.max(rx, ry) / 2.5));
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = t1 + dt * i / steps, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
    pts.push([cp * ex - sp * ey + cx, sp * ex + cp * ey + cy]);
  }
  return pts;
}

// path data -> list of rings { pts, closed } (absolute & relative M L H V C Q A Z)
function pathRings(d) {
  const tok = d.match(/[MLHVCQAZmlhvcqaz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const rings = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null;
  const nx = () => parseFloat(tok[i++]);
  const line = (x2, y2) => {
    const L = Math.hypot(x2 - x, y2 - y), k = Math.max(1, Math.ceil(L / 2.5));
    for (let j = 1; j <= k; j++) cur.pts.push([x + (x2 - x) * j / k, y + (y2 - y) * j / k]);
    x = x2; y = y2;
  };
  while (i < tok.length) {
    if (/[a-z]/i.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') {
      if (cur) { line(sx, sy); cur.closed = true; cur = null; }
      continue;
    }
    if (C === 'M') {
      x = nx() + ox; y = ny(); sx = x; sy = y;
      cur = { pts: [[x, y]], closed: false }; rings.push(cur);
      cmd = rel ? 'l' : 'L';
      continue;
    }
    if (!cur) { cur = { pts: [[x, y]], closed: false }; rings.push(cur); }
    if (C === 'L') { const a = nx() + ox, b = ny(); line(a, b); }
    else if (C === 'H') line(nx() + ox, y);
    else if (C === 'V') line(x, nx() + oy);
    else if (C === 'C' || C === 'Q') {
      const P = [[x, y]];
      const m = C === 'C' ? 3 : 2;
      for (let j = 0; j < m; j++) { const a = nx() + ox, b = ny(); P.push([a, b]); }
      let L = 0; for (let j = 1; j < P.length; j++) L += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]);
      const k = Math.max(4, Math.ceil(L / 2.5));
      for (let j = 1; j <= k; j++) {
        const t = j / k, u = 1 - t;
        const p = m === 3
          ? [u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0], u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]]
          : [u * u * P[0][0] + 2 * u * t * P[1][0] + t * t * P[2][0], u * u * P[0][1] + 2 * u * t * P[1][1] + t * t * P[2][1]];
        cur.pts.push(p);
      }
      x = P[m][0]; y = P[m][1];
    } else if (C === 'A') {
      const rx = nx(), ry2 = nx(), rot = nx(), fa = nx(), fs = nx(), a = nx() + ox, b = ny();
      cur.pts.push(...arcPoints(x, y, rx, ry2, rot * Math.PI / 180, fa, fs, a, b));
      x = a; y = b;
    } else i++;
  }
  function ny() { return parseFloat(tok[i++]) + (cmd === cmd.toLowerCase() ? y : 0); }
  return rings;
}

const ovalPts = (cx, cy, rx, ry) => {
  const k = Math.max(24, Math.ceil(2 * Math.PI * Math.max(rx, ry) / 2.5)), pts = [];
  for (let i = 0; i <= k; i++) { const t = 2 * Math.PI * i / k; pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
  return pts;
};

// local geometry of one item, before its own transform
function rawRings(it) {
  const a = it.a;
  if (it.t === 'circle') return [{ pts: ovalPts(a.cx, a.cy, a.r, a.r), closed: true }];
  if (it.t === 'ellipse') return [{ pts: ovalPts(a.cx, a.cy, a.rx, a.ry), closed: true }];
  if (it.t === 'rect') {
    const { x, y, width: w, height: h } = a, r = Math.min(a.rx || 0, w / 2, h / 2);
    if (!r) return pathRings(`M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`);
    return pathRings(`M${x + r} ${y}L${x + w - r} ${y}A${r} ${r} 0 0 1 ${x + w} ${y + r}L${x + w} ${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}L${x + r} ${y + h}A${r} ${r} 0 0 1 ${x} ${y + h - r}L${x} ${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`);
  }
  if (it.t === 'polygon') return pathRings(`M${it.pts.map((p) => p.join(' ')).join('L')}Z`);
  return pathRings(a.d);
}

// the transform of an item: own rotation (ellipses) then the group's flip/scale/move
function mapper(it) {
  const tf = it.tf, rot = (it.rot || 0) * Math.PI / 180, cr = Math.cos(rot), sr = Math.sin(rot);
  const cx = it.a.cx || 0, cy = it.a.cy || 0;
  return ([px, py]) => {
    if (rot) { const dx = px - cx, dy = py - cy; px = cx + dx * cr - dy * sr; py = cy + dx * sr + dy * cr; }
    if (tf) { px = tf.x + (tf.flip ? -px : px) * tf.s; py = tf.y + py * tf.s; }
    return [px, py];
  };
}

function geometry(it) {
  const m = mapper(it);
  const rings = rawRings(it).map((r) => ({ pts: r.pts.map(m), closed: r.closed }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { rings, bb: [x0, y0, x1, y1] };
}

function inside(g, x, y) {
  const [x0, y0, x1, y1] = g.bb;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  let c = false;
  for (const { pts } of g.rings) {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}

/* ============================== page assembly ============================== */

const attrs = (a) => Object.entries(a).map(([k, v]) => `${k}="${typeof v === 'number' ? n(v) : v}"`).join(' ');
const tfAttr = (it) => {
  const parts = [];
  if (it.tf) parts.push(`translate(${n(it.tf.x)} ${n(it.tf.y)}) scale(${it.tf.flip ? -it.tf.s : it.tf.s} ${it.tf.s})`);
  if (it.rot) parts.push(`rotate(${it.rot} ${it.a.cx} ${it.a.cy})`);
  return parts.length ? ` transform="${parts.join(' ')}"` : '';
};

function makePage(id, name, list) {
  const items = list.flat(Infinity);
  const regs = items.filter((it) => !it.detail);
  const geo = new Map(items.map((it) => [it, geometry(it)]));
  let regions = '', lines = '';
  const sample = {};
  for (const it of regs) {
    regions += `<${it.t} class="region" data-region="${it.id}" ${attrs(it.a)} fill="#fff"${tfAttr(it)}/>`;
    sample[it.id] = it.c;
  }
  // outlines: keep only the parts of each outline that no later region covers
  items.forEach((it, idx) => {
    if (it.noLine) return;
    const later = items.slice(idx + 1).filter((o) => !o.detail).map((o) => geo.get(o));
    const g = geo.get(it);
    const [bx0, by0, bx1, by1] = g.bb;
    const cover = later.filter((o) => !(o.bb[0] > bx1 || o.bb[2] < bx0 || o.bb[1] > by1 || o.bb[3] < by0));
    const w = it.detail ? it.w : W;
    const runs = [];
    let hidden = false;
    for (const ring of g.rings) {
      const vis = ring.pts.map(([x, y]) => !cover.some((o) => inside(o, x, y)));
      if (vis.every(Boolean)) { runs.push({ pts: ring.pts, closed: ring.closed }); continue; }
      hidden = true;
      if (!vis.some(Boolean)) continue;
      let pts = ring.pts, v = vis;
      if (ring.closed) { const k = v.indexOf(false); pts = pts.slice(k).concat(pts.slice(0, k)); v = v.slice(k).concat(v.slice(0, k)); }
      let run = [];
      pts.forEach((p, i) => {
        if (v[i]) run.push(p);
        else { if (run.length > 1) runs.push({ pts: run }); run = []; }
      });
      if (run.length > 1) runs.push({ pts: run });
    }
    if (!hidden) {
      const sw = it.tf ? n(w / it.tf.s) : w;
      lines += `<${it.t} ${attrs(it.a)}${sw !== W ? ` stroke-width="${sw}"` : ''}${tfAttr(it)}/>`;
    } else if (runs.length) {
      const d = runs.map((r) => 'M' + r.pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + (r.closed ? 'Z' : '')).join('');
      lines += `<path d="${d}"${w !== W ? ` stroke-width="${w}"` : ''}/>`;
    }
  });
  lines = `<g fill="none" stroke="${INK}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">${lines}</g>`;
  return { id, name, viewBox: '0 0 600 600', regions, lines, sample };
}

const bg = (c) => ({ ...box('bg', 0, 0, 600, 600, c), noLine: true });


/* ============================== our doll, as a colouring figure ============================== */
// Drawn around the head centre (0, 0), head radius 44; feet at y ≈ 320. Use place() to position.
// Chunky on purpose: every part is wide enough for a small finger. The face carries the fringe
// line, so the hair is one single part (no separate bangs).

const SKIN = '#ffe2cf';
const FACE_D = 'M-41.7 -14Q-27.8 4 -13.9 -14Q0 4 13.9 -14Q27.8 4 41.7 -14A44 44 0 1 1 -41.7 -14Z';
const FACE = [
  det('M-16 4L-16 13M16 4L16 13', 9),                               // big friendly eyes
  det('M-23 2L-27 -2M23 2L27 -2', 3.5),                             // lashes
  det('M-11 24Q0 33 11 24'),                                        // smile
];
const HAIR = {
  long: 'M0 -68C-64 -68 -82 -24 -76 20C-72 60 -86 100 -76 136C-68 160 -42 158 -36 132L36 132C42 158 68 160 76 136C86 100 72 60 76 20C82 -24 64 -68 0 -68Z',
  bob: 'M0 -68C-64 -68 -78 -22 -74 16C-72 42 -64 56 -48 56L48 56C64 56 72 42 74 16C78 -22 64 -68 0 -68Z',
  wavy: 'M0 -68C-66 -68 -84 -22 -78 22C-74 52 -92 72 -82 100C-74 122 -50 120 -44 104L44 104C50 120 74 122 82 100C92 72 74 52 78 22C84 -22 66 -68 0 -68Z',
};
const SKIRT = {
  a: 'M-32 112L32 112L88 228Q0 252 -88 228Z',
  ball: 'M-32 112L32 112C54 150 126 186 138 256Q0 286 -138 256C-126 186 -54 150 -32 112Z',
  skate: 'M-32 112L32 112L90 182Q60 202 30 188Q0 206 -30 188Q-60 202 -90 182Z',
  petal: 'M-32 112L32 112L86 198Q64 224 42 204Q20 230 0 208Q-20 230 -42 204Q-64 224 -86 198Z',
  tutu: 'M-32 112L32 112L118 148Q100 178 72 162Q48 188 22 168Q0 192 -22 168Q-48 188 -72 162Q-100 178 -118 148Z',
};

function girl(p, o) {
  const C = o.colors, skin = o.skin || SKIN;
  const handL = o.handL || [-50, 152], handR = o.handR || [50, 152];
  const out = [];
  if (o.wings) out.push(...o.wings);
  if (o.cape) out.push(path(`${p}cape`, 'M-40 44C-90 120 -116 220 -128 292Q0 318 128 292C116 220 90 120 40 44Z', C.cape));
  if (o.buns) out.push(circ(`${p}bun-l`, -54, -60, 32, C.hair), circ(`${p}bun-r`, 54, -60, 32, C.hair));
  if (o.tails) out.push(ell(`${p}tail-l`, -78, 24, 26, 44, C.hair, 20), ell(`${p}tail-r`, 78, 24, 26, 44, C.hair, -20));
  out.push(path(`${p}hair`, HAIR[o.hair || 'long'], C.hair));
  if (o.tail) {
    // mermaid tail instead of legs and skirt
    out.push(path(`${p}tail`, 'M-32 112L32 112C48 160 54 204 94 234C114 248 136 244 150 236L156 272C120 288 62 280 22 252C-20 222 -42 164 -32 112Z', C.skirt));
    out.push(path(`${p}fin`, 'M146 238C160 200 204 192 228 204C210 224 204 242 208 270C194 292 170 292 150 276Z', C.fin));
  } else if (o.legs !== false) {
    const ly = o.skates ? 280 : 292;
    out.push(path(`${p}legs`, capD(-16, 170, -16, ly, 17) + capD(16, 170, 16, ly, 17), skin));
  }
  if (!o.tail) {
    const y = o.shoeY || 300;
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      if (o.skates) out.push(path(`${p}boot-${s}`, `M${side * -4} 262L${side * 40} 262L${side * 42} 304L${side * -6} 304Z`, C.shoes));
      else out.push(ell(`${p}shoe-${s}`, side * 20, y, 24, 19, C.shoes));
    }
    if (o.skates) out.push(det('M-50 318L-4 318M4 318L50 318', 4.5));
    out.push(path(`${p}skirt`, SKIRT[o.skirt || 'a'], C.skirt));
    if (o.hem) out.push(path(`${p}hem`, o.hem, C.hem));
  }
  // arms behind the shoulders, then the top (its neckline follows the chin, so face and top tile)
  out.push(path(`${p}arm-l`, capD(-50, 64, handL[0], handL[1], 18), skin));
  out.push(path(`${p}arm-r`, capD(50, 64, handR[0], handR[1], 18), skin));
  if (o.mittens) out.push(circ(`${p}mitt-l`, handL[0], handL[1], 21, C.mitt), circ(`${p}mitt-r`, handR[0], handR[1], 21, C.mitt));
  out.push(path(`${p}top`, 'M-30.2 32A44 44 0 0 0 30.2 32C46 30 66 38 66 58C66 76 52 82 40 76L32 112L-32 112L-40 76C-52 82 -66 76 -66 58C-66 38 -46 30 -30.2 32Z', C.top));
  if (o.tail) out.push(path(`${p}scales`, 'M-34 106L34 106L39 146L-37 146Z', C.belt));
  else if (o.belt !== false) out.push(path(`${p}belt`, 'M-35 98L35 98L34 132L-34 132Z', C.belt));
  if (o.scarf) {
    out.push(path(`${p}scarf-end`, 'M30 28L96 4L108 46L40 62Z', C.scarf2 || C.scarf));
    out.push(path(`${p}scarf`, 'M-44 18Q0 46 44 18L52 56Q0 90 -52 56Z', C.scarf));
  }
  out.push(path(`${p}face`, FACE_D, skin), ...FACE);
  if (o.hat) {
    out.push(path(`${p}hat`, 'M-52 -14C-54 -98 54 -98 52 -14Z', C.hat));
    out.push(box(`${p}hat-band`, -54, -34, 108, 34, C.hatBand, 17));
    out.push(circ(`${p}pompom`, 0, -92, 22, C.hatBand));
  }
  if (o.crown) {
    out.push(poly(`${p}crown`, [[-36, -46], [-44, -104], [-18, -80], [0, -112], [18, -80], [44, -104], [36, -46]], C.crown));
    if (C.gem) out.push(circ(`${p}gem`, 0, -50, 16, C.gem));
  }
  if (o.bow) {
    out.push(lobe(`${p}bow-l`, -36, -58, -1, 52, 64, C.bow), lobe(`${p}bow-r`, -36, -58, 1, 52, 64, C.bow));
    out.push(circ(`${p}bow-knot`, -36, -58, 17, C.knot || C.bow));
  }
  if (o.extra) out.push(...o.extra);
  return place(out, o.x, o.y, o.s, o.flip);
}

/* ============================== the pages ============================== */

const pages = [];

// 1. Our doll in a big ball gown
pages.push(makePage('page-ball-gown', 'Ball Gown', [
  bg('#fde7f3'),
  path('floor', 'M-10 520Q300 482 610 520L610 610L-10 610Z', '#e9d5ff'),
  path('heart-1', heartD(78, 96, 48), '#ffd6e8'), path('heart-2', heartD(522, 96, 48), '#ffd6e8'),
  fstar('star-1', 76, 300, 52, '#fff3a6'), fstar('star-2', 524, 300, 52, '#fff3a6'),
  ...flower('flower-l', 74, 540, 60, '#ffb3d9', '#ffe066'),
  ...flower('flower-r', 526, 540, 60, '#c4b5fd', '#ffe066'),
  ...girl('', {
    x: 300, y: 166, s: 1.3, skirt: 'ball', crown: true, hair: 'long', belt: false, legs: false, shoeY: 304,
    handL: [-54, 150], handR: [54, 150],
    hem: 'M-122 210Q0 240 122 210L138 256Q0 286 -138 256Z',
    colors: { hair: '#f9d66b', skirt: '#ffb3d9', hem: '#d9b8ff', top: '#ff8cc6', shoes: '#ff8cc6', crown: '#ffd84a', gem: '#7fd3ff' },
    extra: [
      lobe('bow-l', 0, 112, -1, 56, 62, '#a78bfa'), lobe('bow-r', 0, 112, 1, 56, 62, '#a78bfa'),
      circ('bow-knot', 0, 112, 17, '#c4b5fd'),
    ],
  }),
  sparkle(170, 60, 12), sparkle(430, 60, 12), sparkle(150, 420, 10), sparkle(450, 420, 10),
]));

// 2. Ice castle with towers and snowflakes
const banner = (id, x, y, c) => poly(id, [[x, y], [x, y - 58], [x + 66, y - 46], [x + 48, y - 26], [x + 66, y - 6]], c);
pages.push(makePage('page-ice-castle', 'Ice Castle', [
  bg('#dff3ff'),
  path('hill', 'M-10 500Q150 452 300 470Q450 488 610 448L610 610L-10 610Z', '#f4fbff'),
  box('tower-l', 108, 250, 88, 250, '#bfe4ff'), box('tower-r', 404, 250, 88, 250, '#bfe4ff'),
  poly('roof-l', [[92, 256], [152, 128], [212, 256]], '#a78bfa'), poly('roof-r', [[388, 256], [448, 128], [508, 256]], '#a78bfa'),
  banner('flag-l', 152, 134, '#ff9cc8'), banner('flag-r', 448, 134, '#ff9cc8'),
  path('wall', 'M180 300L180 268L222 268L222 300L246 300L246 268L354 268L354 300L378 300L378 268L420 268L420 500L180 500Z', '#d7efff'),
  box('tower-m', 244, 190, 112, 160, '#9fd6ff'),
  poly('roof-m', [[226, 196], [300, 58], [374, 196]], '#c4a7ff'),
  banner('flag-m', 300, 64, '#ffd166'),
  circ('window-m', 300, 256, 32, '#fff3a6'),
  path('door', 'M260 500L260 432A40 40 0 0 1 340 432L340 500Z', '#b39dff'),
  path('window-l', 'M130 390L130 334A22 22 0 0 1 174 334L174 390Z', '#fff3a6'),
  path('window-r', 'M426 390L426 334A22 22 0 0 1 470 334L470 390Z', '#fff3a6'),
  path('window-1', 'M196 436L196 388A22 22 0 0 1 240 388L240 436Z', '#fff3a6'),
  path('window-2', 'M360 436L360 388A22 22 0 0 1 404 388L404 436Z', '#fff3a6'),
  path('steps', 'M244 498L356 498L372 544L228 544Z', '#e0f2ff'),
  path('snow-l', 'M-10 548Q60 510 140 536Q196 556 220 610L-10 610Z', '#ffffff'),
  path('snow-r', 'M610 548Q540 506 450 538Q398 560 380 610L610 610Z', '#ffffff'),
  ...flake('flake-1', 58, 66, 48, '#ffffff'), ...flake('flake-2', 542, 66, 48, '#ffffff'),
  ...flake('flake-3', 52, 340, 46, '#e9d5ff'), ...flake('flake-4', 548, 340, 46, '#e9d5ff'),
]));

// 3. Princess with a crown and a long cape, waving
pages.push(makePage('page-princess-cape', 'Waving Princess', [
  bg('#fff4d6'),
  path('hill', 'M-10 500Q300 420 610 500L610 610L-10 610Z', '#c8f0c0'),
  ...flower('flower-l', 76, 550, 60, '#ffb3d9', '#ffe066'),
  ...flower('flower-r', 524, 550, 60, '#c4b5fd', '#ffe066'),
  path('heart-1', heartD(500, 112, 50), '#ffb3c8'),
  fstar('star-1', 96, 110, 56, '#ffe36e'),
  ...girl('', {
    x: 300, y: 176, s: 1.28, skirt: 'a', crown: true, cape: true, hair: 'wavy',
    handR: [86, -26], handL: [-50, 152],
    hem: 'M-74 190Q0 210 74 190L88 228Q0 252 -88 228Z',
    colors: { hair: '#8b5a3c', cape: '#9b7bff', skirt: '#ff9ec7', hem: '#fff1a8', top: '#ffc2e0', belt: '#ffd84a', shoes: '#b794f6', crown: '#ffd84a' },
  }),
  sparkle(400, 46, 12), sparkle(548, 260, 12), sparkle(50, 300, 12),
]));

// 4. Two best friends holding hands
pages.push(makePage('page-best-friends', 'Best Friends', [
  bg('#e8f7ff'),
  path('grass', 'M-10 486Q300 446 610 486L610 610L-10 610Z', '#bdf0c4'),
  circ('sun', 290, 58, 41, '#ffe36e'),
  det('M290 4L290 10M236 58L242 58M338 58L344 58M252 20L257 25M328 20L323 25', 4.5),
  path('heart', heartD(300, 540, 46), '#ff9ec7'),
  ...girl('a-', {
    x: 162, y: 178, s: 1.24, skirt: 'a', tails: true, hair: 'bob', bow: true,
    handR: [111, 120], handL: [-50, 152],
    colors: { hair: '#f2c14e', skirt: '#7fd3ff', top: '#b5e8ff', belt: '#ffffff', shoes: '#ff8cc6', bow: '#ff8cc6', knot: '#ff6fa8' },
  }),
  ...girl('b-', {
    x: 438, y: 178, s: 1.24, skirt: 'petal', buns: true, hair: 'bob',
    handL: [-111, 120], handR: [50, 152], skin: '#c98d6b',
    colors: { hair: '#3b2a3a', skirt: '#ffb3d9', top: '#ffd6ea', belt: '#c4b5fd', shoes: '#a78bfa' },
  }),
]));

// 5. Unicorn with a flowing mane and a star
pages.push(makePage('page-unicorn', 'Unicorn', [
  bg('#f3e8ff'),
  path('grass', 'M-10 510Q300 470 610 510L610 610L-10 610Z', '#c8f0c0'),
  fstar('star', 92, 96, 64, '#ffe36e'),
  path('cloud', cloudD(190, 24, 170, 84), '#ffffff'),
  // tail
  path('tail-1', 'M162 320C88 300 44 364 54 430C60 474 44 498 28 512C112 530 174 486 172 434C170 400 180 376 196 364Z', '#ffb3d9'),
  path('tail-2', 'M150 372C112 392 100 440 112 474C120 494 112 508 102 518C152 516 178 482 172 446C168 420 170 400 180 388Z', '#c4b5fd'),
  // legs (far ones first), hooves, body, neck
  path('leg-3', capD(220, 396, 222, 480, 26), '#f6eefe'), path('leg-4', capD(364, 396, 372, 480, 24), '#f6eefe'),
  box('hoof-3', 186, 474, 60, 42, '#ddd6fe', 12), box('hoof-4', 344, 474, 58, 42, '#ddd6fe', 12),
  path('leg-1', capD(174, 400, 166, 490, 22), '#ffffff'), path('leg-2', capD(316, 400, 322, 490, 22), '#ffffff'),
  box('hoof-1', 140, 478, 54, 42, '#c4b5fd', 12), box('hoof-2', 296, 478, 54, 42, '#c4b5fd', 12),
  ell('body', 265, 356, 132, 78, '#ffffff'),
  path('neck', 'M300 336C306 262 330 200 370 166L452 206C424 244 398 296 386 372Z', '#ffffff'),
  // head
  ell('head', 432, 172, 74, 56, '#ffffff', 22),
  ell('nose', 490, 208, 40, 34, '#ffe4f1', 22),
  poly('horn', [[400, 124], [456, 14], [462, 138]], '#ffe36e'),
  ell('mane-1', 374, 128, 40, 32, '#ff9ec7', -20),
  ell('mane-2', 348, 192, 32, 42, '#a78bfa', 25),
  ell('mane-3', 326, 256, 30, 42, '#7fd3ff', 18),
  ell('mane-4', 316, 316, 28, 36, '#ffe36e', 10),
  det('M424 166Q438 178 454 168M428 172L422 180M440 176L438 184M452 172L456 180', 4),
  det('M502 206L506 212', 7),
  det('M200 326Q240 346 280 330', 3.5),
  ...flower('flower', 528, 540, 60, '#ffb3d9', '#ffe066'),
  sparkle(520, 60, 12), sparkle(560, 330, 12), sparkle(40, 250, 10), sparkle(250, 160, 10),
]));

// 6. Mermaid on a rock with shells and bubbles
pages.push(makePage('page-mermaid', 'Mermaid', [
  bg('#cdeffd'),
  path('sea', 'M-10 270Q75 250 150 270Q225 290 300 270Q375 250 450 270Q525 290 610 270L610 610L-10 610Z', '#8fd8f5'),
  path('sand', 'M-10 520Q300 484 610 520L610 610L-10 610Z', '#ffe4b5'),
  path('weed-1', 'M528 526C498 470 556 440 526 386C514 362 538 344 560 346C548 384 590 414 574 456C566 480 582 506 584 526Z', '#7ed6a5'),
  path('weed-2', 'M16 526C-4 480 44 450 22 404C14 384 32 370 52 372C44 408 80 432 66 472C60 492 70 510 72 526Z', '#a3e4a8'),
  path('rock', 'M84 534C84 432 150 380 256 376C376 372 456 426 466 534Z', '#c9b8e8'),
  det('M130 476Q160 456 190 468M372 450Q402 440 426 456', 4),
  ...girl('', {
    x: 222, y: 128, s: 1.24, tail: true, hair: 'wavy',
    handL: [-50, 146], handR: [50, 146],
    colors: { hair: '#9b7bff', skirt: '#ff9ec7', fin: '#ffd166', top: '#7fd3ff', belt: '#ffd6ea' },
    extra: [fstar('starclip', -46, -52, 31, '#ffe36e')],
  }),
  path('shell-1', 'M420 584C420 530 446 506 474 506C502 506 528 530 528 584Z', '#ffb3c8'),
  det('M456 572L466 530M474 572L474 520M492 572L482 530', 3.5),
  path('shell-2', 'M100 590C88 552 110 530 140 538C170 546 176 574 156 592Z', '#ffd6a5'),
  fstar('starfish', 300, 556, 46, '#ff9e7a'),
  ...[[476, 96, 32], [548, 40, 24], [548, 170, 28], [80, 96, 30], [140, 30, 22]].map(([x, y, r], i) => circ(`bubble-${i + 1}`, x, y, r, '#eafaff')),
]));

// 7. A puppy and a kitten with bows
pages.push(makePage('page-puppy-kitten', 'Puppy and Kitten', [
  bg('#fff1f6'),
  path('floor', 'M-10 440L610 440L610 610L-10 610Z', '#ffe4ef'),
  ell('rug', 300, 522, 280, 64, '#c4b5fd'),
  path('heart-1', heartD(300, 86, 50), '#ff9ec7'),
  // puppy (left)
  ell('pup-body', 178, 420, 86, 94, '#f5deb3'),
  ell('pup-belly', 178, 440, 52, 60, '#fff6e5'),
  ell('pup-paw-l', 138, 508, 42, 24, '#fff6e5'), ell('pup-paw-r', 218, 508, 42, 24, '#fff6e5'),
  ell('pup-ear-l', 92, 276, 34, 64, '#c08a5b', 16), ell('pup-ear-r', 264, 276, 34, 64, '#c08a5b', -16),
  circ('pup-head', 178, 262, 84, '#f5deb3'),
  ell('pup-patch', 206, 234, 25, 23, '#e6c49a'),
  ell('pup-muzzle', 178, 302, 56, 44, '#fff6e5'),
  ell('pup-nose', 178, 282, 25, 21, '#6b4a5b'),
  det('M146 242L146 252M206 232L206 242', 9),
  det('M178 301L178 312M158 314Q178 326 198 314', 4),
  path('pup-collar', 'M122 336Q178 352 234 336L238 380Q178 408 118 380Z', '#7fd3ff'),
  lobe('pup-bow-l', 144, 190, -1, 58, 68, '#ff8cc6'), lobe('pup-bow-r', 144, 190, 1, 58, 68, '#ff8cc6'),
  circ('pup-bow-knot', 144, 190, 22, '#ffd6ea'),
  // kitten (right)
  path('kit-tail', 'M462 482C548 494 594 420 566 356C556 334 520 330 516 354C536 408 512 440 462 438Z', '#ffd6a5'),
  ell('kit-body', 422, 430, 82, 88, '#ffd6a5'),
  ell('kit-belly', 422, 448, 44, 54, '#fff3e0'),
  ell('kit-paw-l', 388, 508, 38, 23, '#fff3e0'), ell('kit-paw-r', 456, 508, 38, 23, '#fff3e0'),
  circ('kit-head', 422, 292, 74, '#ffd6a5'),
  poly('kit-ear-l', [[352, 262], [354, 162], [428, 226]], '#ffd6a5'), poly('kit-ear-r', [[492, 262], [490, 162], [416, 226]], '#ffd6a5'),
  ell('kit-stripe', 422, 246, 30, 22, '#f4b183'),
  det('M394 292Q400 286 406 292M438 292Q444 286 450 292', 5),
  det('M416 312L422 318L428 312M422 318Q414 330 406 324M422 318Q430 330 438 324', 4),
  det('M374 312L344 306M374 322L344 326M470 312L500 306M470 322L500 326', 3.5),
  lobe('kit-bow-l', 422, 374, -1, 64, 72, '#a78bfa'), lobe('kit-bow-r', 422, 374, 1, 64, 72, '#a78bfa'),
  circ('kit-bow-knot', 422, 374, 22, '#ddd6fe'),
  // a ball to play with
  circ('ball', 300, 458, 48, '#ffe36e'),
  path('ball-stripe', 'M252.3 462A48 48 0 0 0 347.7 462Z', '#ff9ec7'),
  det('M272 440Q280 426 296 422'),
]));

// 8. Princess carriage with round wheels
const wheel = (id, cx, cy) => [
  circ(`${id}`, cx, cy, 70, '#ffd84a'),
  circ(`${id}-hub`, cx, cy, 24, '#ff9ec7'),
  det(`M${cx - 58} ${cy}L${cx - 34} ${cy}M${cx + 34} ${cy}L${cx + 58} ${cy}M${cx} ${cy - 58}L${cx} ${cy - 34}M${cx} ${cy + 34}L${cx} ${cy + 58}`, 4.5),
];
pages.push(makePage('page-carriage', 'Princess Carriage', [
  bg('#ffeef7'),
  path('road', 'M-10 500Q300 470 610 500L610 610L-10 610Z', '#e9d5ff'),
  path('cloud-1', cloudD(14, 30, 160, 80), '#ffffff'), path('cloud-2', cloudD(428, 40, 160, 80), '#ffffff'),
  fstar('star-1', 300, 54, 46, '#ffe36e'),
  fstar('star-2', 62, 250, 50, '#fff3a6'), fstar('star-3', 538, 250, 50, '#fff3a6'),
  path('bar', 'M30 422L570 422L570 466L30 466Z', '#c4b5fd'),
  path('body', 'M136 430C106 340 140 236 300 214C460 236 494 340 464 430Z', '#ffb3d9'),
  path('roof', 'M174 254C194 196 248 168 300 168C352 168 406 196 426 254C386 236 342 230 300 230C258 230 214 236 174 254Z', '#c084fc'),
  poly('crown', [[238, 200], [226, 104], [268, 140], [300, 82], [332, 140], [374, 104], [362, 200]], '#ffd84a'),
  circ('crown-gem', 300, 166, 22, '#7fd3ff'),
  path('door', 'M240 430L240 302A60 60 0 0 1 360 302L360 430Z', '#ff8cc6'),
  circ('window', 300, 310, 34, '#bfe4ff'),
  circ('knob', 330, 392, 22, '#ffd84a'),
  circ('lamp-l', 172, 322, 26, '#fff3a6'), circ('lamp-r', 428, 322, 26, '#fff3a6'),
  path('step', 'M212 426L388 426L388 492L212 492Z', '#a78bfa'),
  ...wheel('wheel-l', 150, 466), ...wheel('wheel-r', 450, 466),
  sparkle(160, 140, 12), sparkle(440, 150, 12),
]));

// 9. A fancy dress on a dressmaker's mannequin
pages.push(makePage('page-mannequin', 'Fancy Dress', [
  bg('#fdf2ff'),
  path('floor', 'M-10 510L610 510L610 610L-10 610Z', '#f3d9c4'),
  path('curtain-l', 'M-10 -10L120 -10C100 120 74 240 48 300C36 360 24 440 -10 470Z', '#ffb3d9'),
  path('curtain-r', 'M610 -10L496 -10C512 120 536 230 562 290C576 340 590 400 610 430Z', '#ffb3d9'),
  path('base', 'M200 542C200 500 400 500 400 542C400 572 200 572 200 542Z', '#c4b5fd'),
  box('pole', 279, 400, 42, 130, '#c69c6d', 6),
  circ('neck', 300, 104, 28, '#f6e1c8'),
  path('form', 'M258 126L342 126C380 134 396 156 390 180L210 180C204 156 220 134 258 126Z', '#f6e1c8'),
  path('bodice', 'M210 176L390 176C384 214 362 244 348 272L252 272C238 244 216 214 210 176Z', '#ff8cc6'),
  path('skirt-1', 'M252 268L348 268C382 300 412 330 422 362Q300 386 178 362C188 330 218 300 252 268Z', '#ffc2e0'),
  path('skirt-2', 'M186 350Q300 374 414 350C434 380 448 400 452 420Q300 446 148 420C152 400 166 380 186 350Z', '#e9d5ff'),
  path('skirt-3', 'M152 410Q300 436 448 410C460 432 466 448 468 464Q300 496 132 464C134 448 140 432 152 410Z', '#bfe4ff'),
  lobe('bow-l', 300, 268, -1, 64, 70, '#ff7fae'), lobe('bow-r', 300, 268, 1, 64, 70, '#ff7fae'),
  circ('bow-knot', 300, 268, 21, '#ffe066'),
  path('mirror-frame', 'M440 566L440 340A64 84 0 0 1 568 340L568 566Z', '#ffd84a'),
  path('mirror', 'M482 566L482 350A22 42 0 0 1 526 350L526 566Z', '#e0f7ff'),
  det('M492 400L514 384M492 430L516 410', 4),
  box('spool-top', 30, 418, 100, 42, '#c69c6d', 10), box('thread', 46, 460, 68, 58, '#7fd3ff'), box('spool-bot', 30, 518, 100, 42, '#c69c6d', 10),
  path('heart', heartD(418, 120, 46), '#ffd6e8'),
  sparkle(110, 340, 12), sparkle(150, 210, 10), sparkle(470, 240, 10),
]));

// 10. Cupcakes and a tiered party cake
const cupcake = (id, x, y, c1, c2) => [
  path(`${id}-frost`, `M${x - 60} ${y}C${x - 70} ${y - 32} ${x - 42} ${y - 54} ${x - 22} ${y - 48}C${x - 22} ${y - 86} ${x + 22} ${y - 86} ${x + 22} ${y - 48}C${x + 42} ${y - 54} ${x + 70} ${y - 32} ${x + 60} ${y}Z`, c1),
  path(`${id}-cup`, `M${x - 60} ${y}L${x + 60} ${y}L${x + 46} ${y + 84}L${x - 46} ${y + 84}Z`, c2),
  circ(`${id}-cherry`, x, y - 86, 21, '#ff5c8a'),
  det(`M${x - 30} ${y + 12}L${x - 24} ${y + 72}M${x} ${y + 12}L${x} ${y + 72}M${x + 30} ${y + 12}L${x + 24} ${y + 72}`, 4),
  det(`M${x + 4} ${y - 106}Q${x + 8} ${y - 120} ${x + 20} ${y - 126}`, 4),
];
const icing = (x1, x2, y, k) => {
  const w = (x2 - x1) / k;
  let d = `M${x1} ${y + 12}L${x1} ${y}L${x2} ${y}L${x2} ${y + 40}`;
  for (let i = k - 1; i >= 0; i--) d += `Q${n(x1 + w * (i + 0.5))} ${y + 70} ${n(x1 + w * i)} ${y + 40}`;
  return d + 'Z';
};
pages.push(makePage('page-party-cake', 'Party Cake', [
  bg('#fff6e0'),
  path('table', 'M-10 470L610 470L610 610L-10 610Z', '#bfe4ff'),
  ...[[54, 0], [160, 0], [440, 0], [546, 0]].map(([x, y], i) => poly(`flag-${i + 1}`, [[x - 44, y - 10], [x + 44, y - 10], [x, y + 84]], ['#ff9ec7', '#ffe36e', '#7fd3ff', '#c4b5fd'][i])),
  ell('plate', 300, 482, 166, 40, '#ffffff'),
  box('tier-1', 176, 380, 248, 92, '#ffc2e0', 12),
  path('icing-1', icing(176, 424, 380, 5), '#fff6fb'),
  box('tier-2', 206, 288, 188, 96, '#e9d5ff', 12),
  path('icing-2', icing(206, 394, 288, 4), '#fff6fb'),
  box('tier-3', 236, 196, 128, 96, '#bfe4ff', 12),
  path('icing-3', icing(236, 364, 196, 3), '#fff6fb'),
  box('candle-1', 248, 130, 42, 70, '#ffe36e', 8), box('candle-2', 310, 130, 42, 70, '#ff9ec7', 8),
  path('flame-1', 'M269 130C232 108 242 76 269 46C296 76 306 108 269 130Z', '#ffb347'),
  path('flame-2', 'M331 130C294 108 304 76 331 46C358 76 368 108 331 130Z', '#ffb347'),
  ...cupcake('cup-l', 84, 390, '#c4b5fd', '#ff9ec7'),
  ...cupcake('cup-r', 516, 390, '#a3e4a8', '#ffd166'),
  path('balloon-l', 'M84 262C38 262 28 206 40 172C52 138 116 138 128 172C140 206 130 262 84 262Z', '#ff9ec7'),
  path('balloon-r', 'M516 262C470 262 460 206 472 172C484 138 548 138 560 172C572 206 562 262 516 262Z', '#7fd3ff'),
  det('M84 262Q74 270 86 276M516 262Q526 270 514 276', 3.5),
]));

// 11. Snow princess skating on a pond (knitted hat, mittens, scarf)
pages.push(makePage('page-skating', 'Skating Fun', [
  bg('#e3f2ff'),
  path('snow', 'M-10 380Q150 350 300 372Q450 394 610 360L610 610L-10 610Z', '#ffffff'),
  ell('pond', 350, 512, 222, 72, '#bde6ff'),
  det('M150 510Q180 500 210 510M446 540Q476 530 506 540', 3.5),
  box('trunk-l', 42, 370, 48, 70, '#c69c6d'), box('trunk-r', 496, 362, 48, 66, '#c69c6d'),
  poly('tree-l', [[-6, 388], [66, 170], [138, 388]], '#8fd9a8'),
  poly('tree-r', [[450, 376], [520, 176], [590, 376]], '#8fd9a8'),
  path('tree-snow-l', 'M28 276L66 170L104 276Q85 258 66 276Q47 258 28 276Z', '#ffffff'),
  path('tree-snow-r', 'M482 282L520 176L558 282Q539 264 520 282Q501 264 482 282Z', '#ffffff'),
  ...girl('', {
    x: 300, y: 164, s: 1.28, skirt: 'skate', hat: true, scarf: true, mittens: true, skates: true, hair: 'bob',
    handL: [-120, 92], handR: [120, 92], belt: false,
    colors: { hair: '#c0703c', skirt: '#c084fc', top: '#f0abfc', belt: '#ffffff', shoes: '#ffffff', hat: '#ff8cc6', hatBand: '#ffffff', mitt: '#ff8cc6', scarf: '#7fd3ff', scarf2: '#5bc0f0' },
  }),
  ...flake('flake-1', 62, 72, 48, '#ffffff'), ...flake('flake-2', 186, 64, 44, '#ffffff'),
  ...flake('flake-3', 414, 64, 44, '#ffffff'), ...flake('flake-4', 538, 76, 48, '#ffffff'),
  circ('snowman-body', 122, 548, 48, '#ffffff'), circ('snowman-head', 122, 472, 34, '#ffffff'),
  path('snowman-hat', 'M92 452L98 406L146 406L152 452Z', '#a78bfa'),
  det('M112 468L112 472M132 468L132 472', 6), det('M122 482L140 486', 5),
]));

// 12. Butterfly fairy with big wings
pages.push(makePage('page-fairy', 'Butterfly Fairy', [
  bg('#eafff3'),
  path('grass', 'M-10 520Q300 482 610 520L610 610L-10 610Z', '#bdf0c4'),
  path('moon', 'M581 12A50 50 0 1 0 581 108A90 90 0 0 1 581 12Z', '#fff3a6'),
  ...girl('', {
    x: 300, y: 196, s: 1.22, skirt: 'petal', hair: 'long', crown: true,
    handL: [-50, 152], handR: [128, 34],
    wings: [
      path('wing-tl', 'M-20 50C-80 -60 -226 -92 -230 0C-232 62 -152 100 -30 90Z', '#c4b5fd'),
      path('wing-tr', 'M20 50C80 -60 226 -92 230 0C232 62 152 100 30 90Z', '#c4b5fd'),
      path('wing-bl', 'M-24 88C-104 98 -176 152 -156 206C-136 248 -60 206 -20 112Z', '#ffb3d9'),
      path('wing-br', 'M24 88C104 98 176 152 156 206C136 248 60 206 20 112Z', '#ffb3d9'),
      circ('spot-l', -150, 12, 30, '#fff3a6'), circ('spot-r', 150, 12, 30, '#fff3a6'),
      circ('spot-bl', -114, 166, 22, '#7fd3ff'), circ('spot-br', 114, 166, 22, '#7fd3ff'),
    ],
    colors: { hair: '#ffd166', skirt: '#a3e4a8', top: '#7ed6a5', belt: '#ffe36e', shoes: '#ff8cc6', crown: '#ffe36e' },
    extra: [
      path('wand', capD(128, 34, 134, -62, 17), '#ffd84a'),
      fstar('wand-star', 135, -88, 42, '#ffe36e'),
    ],
  }),
  ...flower('flower-1', 76, 540, 60, '#ff9ec7', '#ffe066'),
  ...flower('flower-2', 524, 540, 60, '#c4b5fd', '#ffe066'),
  sparkle(50, 110, 12), sparkle(110, 40, 10), sparkle(560, 260, 12),
]));

// 13. Rainbow, clouds and a smiling sun
const rainbowCols = ['#ff8fab', '#ffb38a', '#ffe36e', '#a3e4a8', '#7fd3ff'];
pages.push(makePage('page-rainbow', 'Rainbow Day', [
  bg('#e6f6ff'),
  path('hill-front', 'M-10 470Q200 426 420 486Q520 506 610 470L610 610L-10 610Z', '#8fd9a8'),
  ...rainbowCols.map((c, i) => path(`band-${i + 1}`, bandD(330, 452, 214 - i * 42, 256 - i * 42), c)),
  path('cloud-l', cloudD(-24, 360, 300, 122), '#ffffff'),
  path('cloud-r', cloudD(326, 360, 300, 122), '#ffffff'),
  path('cloud-top', cloudD(420, 40, 160, 80), '#ffffff'),
  poly('rays', starPts(136, 132, 118, 84, 8, -90), '#ffb347'),
  circ('sun', 136, 132, 64, '#ffe36e'),
  det('M114 116L114 126M158 116L158 126', 8),
  det('M112 148Q136 168 160 148', 4.5),
  fstar('star', 300, 92, 54, '#fff3a6'),
  ...flower('flower-1', 104, 548, 62, '#ff9ec7', '#ffe066'),
  ...flower('flower-2', 496, 548, 62, '#c4b5fd', '#ffe066'),
]));

// 14. Crown, jewels and a magic wand
pages.push(makePage('page-crown-jewels', 'Crown and Jewels', [
  bg('#f6ecff'),
  path('table', 'M-10 470L610 470L610 610L-10 610Z', '#ffd6ea'),
  path('pillow', 'M150 420C130 360 170 340 300 340C430 340 470 360 450 420C470 480 430 500 300 500C170 500 130 480 150 420Z', '#a78bfa'),
  circ('tassel-l', 144, 494, 24, '#ffd84a'), circ('tassel-r', 456, 494, 24, '#ffd84a'),
  path('crown', 'M190 380L168 204L240 272L300 160L360 272L432 204L410 380Z', '#ffd84a'),
  box('crown-band', 174, 330, 252, 62, '#ffc94a', 12),
  circ('point-1', 166, 194, 24, '#ff8fab'), circ('point-2', 300, 148, 26, '#7fd3ff'), circ('point-3', 434, 194, 24, '#ff8fab'),
  path('gem-big', 'M300 216L334 264L300 312L266 264Z', '#ff6fa8'),
  circ('gem-1', 236, 362, 21, '#7fd3ff'), circ('gem-2', 300, 362, 21, '#a3e4a8'), circ('gem-3', 364, 362, 21, '#7fd3ff'),
  path('wand', capD(470, 330, 520, 150, 20), '#ffffff'),
  fstar('wand-star', 526, 110, 58, '#ffe36e', -80),
  ...Array.from({ length: 5 }, (_, i) => circ(`bead-${i + 1}`, 180 + i * 60, 556 - Math.abs(i - 2) * 10, 22, ['#ffd6ea', '#bfe4ff', '#ff9ec7', '#bfe4ff', '#ffd6ea'][i])),
  circ('ring', 92, 312, 62, '#ffd84a'), circ('ring-in', 92, 312, 22, '#f6ecff'),
  path('ring-gem', 'M92 214L128 250L92 284L56 250Z', '#7fd3ff'),
  path('heart', heartD(92, 92, 48), '#ff9ec7'),
  fstar('star', 238, 74, 50, '#fff3a6'),
  sparkle(380, 70, 12), sparkle(40, 420, 10), sparkle(560, 260, 10),
]));

// 15. Shoe and handbag boutique shelf
pages.push(makePage('page-boutique', 'Shoe and Bag Shop', [
  bg('#fff1f6'),
  ...Array.from({ length: 12 }, (_, j) => { const x = 10 + 50 * j; return path(`stripe-${j + 1}`, `M${x === 10 ? -10 : x} -10L${x + 50 + (j === 11 ? 20 : 0)} -10L${x + 50 + (j === 11 ? 20 : 0)} 60Q${x + 25} 94 ${x} 60${x === 10 ? 'L-10 60' : ''}Z`, j % 2 ? '#ff9ec7' : '#ffffff'); }),
  box('shelf-1', 24, 244, 552, 44, '#c69c6d', 8),
  box('shelf-2', 24, 466, 552, 44, '#c69c6d', 8),
  path('floor', 'M-10 556L610 556L610 610L-10 610Z', '#e9d5ff'),
  // top shelf: high heel, boot, slipper
  path('heel-block', 'M36 154L124 196L116 246L40 246Z', '#c084fc'),
  path('heel', 'M52 158C52 138 76 134 88 148C110 180 148 202 204 210C236 214 246 234 238 246L114 246C106 218 84 200 54 192Z', '#ff8cc6'),
  path('boot', 'M256 246L256 120L334 120L334 196C366 200 388 218 388 246Z', '#c4b5fd'),
  box('boot-cuff', 246, 104, 98, 44, '#ffffff', 12),
  path('flat', 'M418 246C406 206 466 194 530 202C566 206 574 234 562 246Z', '#7fd3ff'),
  // bottom shelf: handbags
  path('bag-1-handle', 'M64 386C64 276 196 276 196 386L152 386C152 326 108 326 108 386Z', '#c084fc'),
  path('bag-1', 'M52 380L208 380L196 466L64 466Z', '#ffb3d9'),
  path('bag-1-flap', 'M52 380L208 380L198 418Q130 444 62 418Z', '#ff8cc6'),
  circ('bag-1-clasp', 130, 432, 22, '#ffd84a'),
  path('bag-2-handle', 'M236 380C236 266 364 266 364 380L320 380C320 318 280 318 280 380Z', '#ffd84a'),
  path('bag-2', 'M238 370L362 370C386 370 390 466 362 466L238 466C214 466 214 370 238 370Z', '#a3e4a8'),
  circ('bag-2-button', 300, 418, 24, '#ff8fab'),
  path('bag-3-handle', 'M404 384C404 276 536 276 536 384L492 384C492 326 448 326 448 384Z', '#ffd166'),
  path('bag-3', 'M424 372C402 372 392 394 396 424C400 456 424 466 470 466C516 466 540 456 544 424C548 394 538 372 516 372Z', '#c4b5fd'),
  fstar('bag-3-star', 470, 420, 42, '#ffe36e'),
  // a pair of rain boots on the floor
  path('boot-l', 'M186 612L186 520L252 520L252 556L294 560Q320 564 320 612Z', '#ffd166'),
  path('boot-r', 'M352 612L352 520L418 520L418 556L460 560Q486 564 486 612Z', '#7fd3ff'),
  box('cuff-l', 178, 506, 82, 42, '#ffffff', 12), box('cuff-r', 344, 506, 82, 42, '#ffffff', 12),
]));

/* ============================== round 2: ten more pages ============================== */

// 16. A ballerina doll dancing on a stage
pages.push(makePage('page-ballerina', 'Ballerina', [
  bg('#fdeaff'),
  path('floor', 'M-10 470L610 470L610 610L-10 610Z', '#f3d9c4'),
  path('curtain-l', 'M-10 -10L130 -10C110 140 80 320 40 470L-10 470Z', '#c4b5fd'),
  path('curtain-r', 'M610 -10L470 -10C490 140 520 320 560 470L610 470Z', '#c4b5fd'),
  path('valance', 'M-10 -10L610 -10L610 50Q575 92 540 50Q505 92 470 50Q435 92 400 50Q365 92 330 50Q295 92 260 50Q225 92 190 50Q155 92 120 50Q85 92 50 50Q15 92 -10 56Z', '#ff9ec7'),
  fstar('star-1', 150, 150, 46, '#fff3a6'), fstar('star-2', 450, 150, 46, '#fff3a6'),
  ...flower('bouquet', 506, 534, 58, '#ffb3d9', '#ffe066'),
  ...girl('', {
    x: 300, y: 206, s: 1.18, skirt: 'tutu', hair: 'bob', bow: true, shoeY: 302,
    handL: [-76, -30], handR: [76, -30],
    colors: { hair: '#f7c948', skirt: '#ffc2e0', top: '#ff8cc6', belt: '#ffe36e', shoes: '#ff8cc6', bow: '#a78bfa', knot: '#ffd6ea' },
  }),
  sparkle(90, 300, 12), sparkle(510, 300, 12),
]));

// 17. The doll's dream bedroom with a canopy bed
pages.push(makePage('page-dream-bedroom', 'Dream Bedroom', [
  bg('#fff3e6'),
  path('floor', 'M-10 450L610 450L610 610L-10 610Z', '#e9d5ff'),
  ell('rug', 240, 540, 210, 46, '#ffb3d9'),
  box('window-frame', 402, 62, 176, 166, '#ffffff', 14),
  box('window-glass', 444, 104, 92, 82, '#bfe4ff', 8),
  path('canopy', 'M60 60L380 60L380 110Q353 146 326 110Q300 146 273 110Q246 146 220 110Q193 146 166 110Q140 146 113 110Q86 146 60 110Z', '#ff9ec7'),
  path('drape-l', 'M60 104L122 104C108 220 118 340 142 452L60 452Z', '#ffc2e0'),
  path('drape-r', 'M380 104L318 104C332 220 322 340 298 452L380 452Z', '#ffc2e0'),
  path('headboard', 'M110 452L110 250Q220 170 330 250L330 452Z', '#c4b5fd'),
  path('heart', heartD(220, 262, 46), '#ff8cc6'),
  ell('pillow-l', 172, 344, 52, 32, '#ffffff'), ell('pillow-r', 268, 344, 52, 32, '#ffffff'),
  path('blanket', 'M92 364L348 364L362 470L78 470Z', '#a3e4a8'),
  box('bed-frame', 70, 466, 300, 44, '#c69c6d', 10),
  det('M120 410Q220 430 320 410', 4),
  circ('bear-ear-l', 460, 380, 30, '#e0a77f'), circ('bear-ear-r', 544, 380, 30, '#e0a77f'),
  ell('bear-body', 502, 506, 56, 60, '#e0a77f'),
  circ('bear-head', 502, 424, 47, '#e0a77f'),
  ell('bear-snout', 502, 442, 27, 22, '#ffe4c4'),
  det('M486 410L486 416M518 410L518 416', 7), det('M496 434L508 434', 6),
]));

// 18. A garden tea party
pages.push(makePage('page-tea-party', 'Tea Party', [
  bg('#e6f6ff'),
  path('grass', 'M-10 380Q300 340 610 380L610 610L-10 610Z', '#bdf0c4'),
  circ('sun', 530, 76, 48, '#ffe36e'),
  path('cloud', cloudD(30, 36, 180, 84), '#ffffff'),
  ...[[110, 0], [230, 0]].map(([x, y], i) => poly(`flag-${i + 1}`, [[x - 44, y - 10], [x + 44, y - 10], [x, y + 84]], ['#ff9ec7', '#c4b5fd'][i])),
  ell('cloth-top', 300, 384, 254, 62, '#ffd6ea'),
  path('cloth-front', 'M46 384A254 62 0 0 0 554 384L574 540Q300 600 26 540Z', '#ff9ec7'),
  path('heart', heartD(300, 506, 44), '#ffffff'),
  ell('teapot-handle', 384, 300, 36, 46, '#7fd3ff'),
  path('spout', 'M246 290C210 290 196 262 170 238L144 262C168 302 196 356 252 356Z', '#7fd3ff'),
  ell('teapot', 300, 316, 76, 62, '#bfe4ff'),
  path('lid', 'M238 268C244 204 356 204 362 268Z', '#7fd3ff'),
  circ('knob', 300, 204, 24, '#ffd84a'),
  det('M250 330Q300 350 350 330', 4),
  path('cup-l', 'M100 352L188 352L176 420Q144 436 112 420Z', '#ffe36e'),
  ell('saucer-l', 144, 432, 70, 23, '#ffffff'),
  path('cup-r', 'M412 352L500 352L488 420Q456 436 424 420Z', '#a3e4a8'),
  ell('saucer-r', 456, 432, 70, 23, '#ffffff'),
]));

// 19. A doll walking her bunny
pages.push(makePage('page-bunny-walk', 'Bunny Walk', [
  bg('#eaf8ff'),
  path('grass', 'M-10 440Q300 400 610 440L610 610L-10 610Z', '#bdf0c4'),
  circ('sun', 520, 74, 46, '#ffe36e'),
  path('cloud', cloudD(260, 30, 170, 80), '#ffffff'),
  ...flower('flower', 74, 536, 58, '#ff9ec7', '#ffe066'),
  ...girl('', {
    x: 196, y: 168, s: 1.18, skirt: 'a', hair: 'bob', bow: true,
    handL: [-50, 152], handR: [86, 130],
    colors: { hair: '#8b5a3c', skirt: '#c4b5fd', top: '#f0abfc', belt: '#ffffff', shoes: '#ff8cc6', bow: '#ff8cc6', knot: '#ffd6ea' },
  }),
  ell('bun-ear-l', 412, 324, 22, 54, '#ffffff', -12),
  ell('bun-ear-r', 458, 318, 22, 54, '#ffffff', 12),
  ell('bun-body', 474, 478, 76, 60, '#ffffff'),
  circ('bun-head', 434, 402, 46, '#ffffff'),
  circ('bun-tail', 558, 476, 27, '#ffe4f1'),
  ell('bun-paw', 420, 524, 34, 20, '#ffe4f1'),
  det('M418 396L418 404M450 396L450 404', 7), det('M428 418L434 424L440 418', 4),
  det('M298 320C340 360 380 400 416 436', 3.5),
]));

// 20. A magic treehouse
pages.push(makePage('page-treehouse', 'Treehouse', [
  bg('#e3f4ff'),
  path('grass', 'M-10 480Q300 440 610 480L610 610L-10 610Z', '#bdf0c4'),
  circ('sun', 76, 76, 48, '#ffe36e'),
  path('trunk', 'M260 520C276 420 270 300 262 220L338 220C330 300 324 420 340 520Z', '#c69c6d'),
  circ('leaves-1', 190, 190, 100, '#8fd9a8'), circ('leaves-3', 410, 190, 100, '#8fd9a8'),
  circ('leaves-2', 300, 130, 112, '#7ed6a5'),
  box('house', 200, 230, 200, 130, '#ffd6a5', 6),
  poly('roof', [[180, 236], [300, 150], [420, 236]], '#ff8fab'),
  path('door', 'M248 360L248 290A26 26 0 0 1 300 290L300 360Z', '#c084fc'),
  circ('window', 352, 290, 28, '#fff3a6'),
  box('ladder', 206, 356, 64, 156, '#e0a77f', 6),
  det('M220 390L256 390M220 424L256 424M220 458L256 458M220 492L256 492', 4.5),
  ...flower('flower', 520, 540, 58, '#c4b5fd', '#ffe066'),
  fstar('star', 520, 80, 44, '#fff3a6'),
]));

// 21. A hot-air balloon ride
pages.push(makePage('page-balloon-ride', 'Balloon Ride', [
  bg('#dff2ff'),
  path('hill-2', 'M140 620Q380 400 610 500L610 620Z', '#8fd9a8'),
  path('hill-1', 'M-10 500Q170 430 400 620L-10 620Z', '#bdf0c4'),
  circ('sun', 520, 80, 50, '#ffe36e'),
  path('cloud-1', cloudD(20, 60, 160, 76), '#ffffff'),
  path('cloud-2', cloudD(440, 290, 150, 72), '#ffffff'),
  path('balloon', 'M300 30C424 30 466 130 446 210C428 278 354 314 334 330L266 330C246 314 172 278 154 210C134 130 176 30 300 30Z', '#ff9ec7'),
  path('stripe-m', 'M300 30C352 110 350 230 336 290L264 290C250 230 248 110 300 30Z', '#ffe36e'),
  path('band', 'M156 222Q300 262 444 222C428 272 370 310 342 338L258 338C230 310 172 272 156 222Z', '#c4b5fd'),
  det('M192 268L192 454M408 268L408 454', 4),
  ...place([path('hair', HAIR.bob, '#f2c14e'), path('face', FACE_D, SKIN), ...FACE], 300, 412, 0.92),
  box('basket', 170, 452, 260, 86, '#e0a77f', 12),
  det('M196 482L404 482M196 512L404 512', 4),
  sparkle(200, 380, 10), sparkle(420, 420, 10),
]));

// 22. A sleepy owl on the moon
pages.push(makePage('page-sleepy-owl', 'Sleepy Owl', [
  bg('#d9d4ff'),
  path('moon', 'M330 50A250 250 0 1 0 330 570A300 300 0 0 1 330 50Z', '#fff3a6'),
  path('cloud', cloudD(330, 470, 250, 110), '#ffffff'),
  fstar('star-1', 520, 90, 46, '#ffe36e'), fstar('star-2', 520, 330, 42, '#ffffff'),
  ell('wing-l', 186, 336, 32, 70, '#a78bfa', 12), ell('wing-r', 414, 336, 32, 70, '#a78bfa', -12),
  ell('owl', 300, 290, 118, 124, '#c4b5fd'),
  ell('belly', 300, 344, 54, 58, '#ffe4f1'),
  poly('beak', [[266, 246], [334, 246], [300, 304]], '#ffb347'),
  det('M238 236Q256 250 274 236M326 236Q344 250 362 236', 4.5),
  det('M282 334Q300 344 318 334M286 362Q300 372 314 362', 3.5),
  ell('feet', 300, 426, 58, 22, '#ffb347'),
  path('cap', 'M214 190C226 110 290 66 384 62C348 98 362 148 386 190Z', '#ff9ec7'),
  circ('pompom', 392, 64, 28, '#ffffff'),
  path('cap-band', 'M196 166Q300 148 404 166L408 222Q300 202 192 222Z', '#ffffff'),
  sparkle(560, 200, 10), sparkle(450, 440, 10), sparkle(560, 420, 12),
]));

// 23. An ice-cream cart
const scoop = (id, x, y, c1, c2) => [
  poly(`${id}-cone`, [[x - 38, y], [x + 38, y], [x, y + 96]], '#f2c98e'),
  circ(`${id}-scoop`, x, y - 14, 34, c1),
  circ(`${id}-cherry`, x, y - 58, 24, c2),
];
pages.push(makePage('page-ice-cream', 'Ice-Cream Cart', [
  bg('#fff6e0'),
  path('ground', 'M-10 500L610 500L610 610L-10 610Z', '#ffe4b5'),
  circ('sun', 78, 74, 48, '#ffe36e'),
  box('pole-l', 140, 200, 44, 140, '#c4b5fd', 8), box('pole-r', 416, 200, 44, 140, '#c4b5fd', 8),
  ...Array.from({ length: 6 }, (_, j) => box(`awning-${j + 1}`, 110 + 64 * j, 150, 64, 64, j % 2 ? '#ffffff' : '#ff9ec7')),
  path('awning-top', 'M100 156L300 80L500 156Z', '#ff8fab'),
  box('cart', 120, 330, 360, 176, '#a6e6ff', 18),
  path('sign', heartD(300, 404, 46), '#ffffff'),
  circ('wheel-l', 190, 500, 50, '#c084fc'), circ('wheel-r', 410, 500, 50, '#c084fc'),
  det('M190 474L190 526M164 500L216 500M410 474L410 526M384 500L436 500', 4.5),
  ...scoop('ice-1', 246, 290, '#ffb3d9', '#ff5c8a'),
  ...scoop('ice-2', 354, 290, '#a3e4a8', '#ff5c8a'),
  fstar('star', 520, 80, 44, '#fff3a6'),
]));

// 24. A sandcastle at the beach
pages.push(makePage('page-sandcastle', 'Sandcastle', [
  bg('#d6f1ff'),
  path('sea', 'M-10 300Q150 280 300 300Q450 320 610 300L610 420L-10 420Z', '#7fd3ff'),
  path('sand', 'M-10 400Q300 370 610 400L610 610L-10 610Z', '#ffe4b5'),
  circ('sun', 520, 84, 52, '#ffe36e'),
  path('cloud', cloudD(40, 50, 180, 84), '#ffffff'),
  box('castle', 180, 360, 240, 150, '#f6c88a', 6),
  box('tower-l', 150, 290, 104, 220, '#f2c98e', 6), box('tower-r', 346, 290, 104, 220, '#f2c98e', 6),
  path('tower-m', 'M240 270L240 226L274 226L274 250L326 250L326 226L360 226L360 360L240 360Z', '#f6c88a'),
  path('door', 'M268 510L268 440A32 32 0 0 1 332 440L332 510Z', '#e0a77f'),
  banner('flag', 300, 232, '#ff9ec7'),
  path('bucket', 'M470 460L560 460L548 560L482 560Z', '#ff9ec7'),
  det('M470 460C470 400 560 400 560 460', 4),
  path('spade', capD(70, 430, 110, 500, 22), '#a3e4a8'),
  fstar('starfish', 110, 556, 44, '#ff9e7a'),
  path('shell', 'M330 600C330 548 356 528 382 528C408 528 434 548 434 600Z', '#ffb3c8'),
]));

// 25. A fairy-tale bridge with swans
const swan = (id, x, y, flip, c) => place([
  path(id, 'M-90 -14C-80 40 50 50 74 6C84 -14 70 -34 62 -50C58 -62 70 -76 80 -80L106 -84L82 -98C76 -114 44 -110 42 -92C40 -76 50 -62 40 -44C32 -28 0 -20 -30 -20C-60 -20 -80 -30 -90 -14Z', c),
  path(`${id}-wing`, 'M-62 12C-42 -14 30 -12 52 12C32 32 -42 34 -62 12Z', '#ffffff'),
  det('M62 -92L62 -88', 7),
], x, y, 1.15, flip);
pages.push(makePage('page-swan-bridge', 'Swan Bridge', [
  bg('#e6f6ff'),
  path('river', 'M-10 330L610 330L610 610L-10 610Z', '#a6e6ff'),
  circ('sun', 300, 80, 50, '#ffe36e'),
  path('cloud', cloudD(420, 40, 160, 76), '#ffffff'),
  path('bridge', 'M60 300Q300 200 540 300L540 420L470 420C470 330 130 330 130 420L60 420Z', '#f2c98e'),
  path('rail', 'M60 256Q300 156 540 256L540 300Q300 200 60 300Z', '#c69c6d'),
  ...swan('swan-1', 170, 520, false, '#ffffff'),
  ...swan('swan-2', 440, 540, true, '#ffffff'),
  ell('lily-1', 70, 560, 50, 22, '#8fd9a8'), ell('lily-2', 560, 450, 44, 20, '#8fd9a8'),
  ...flower('flower', 60, 160, 58, '#ff9ec7', '#ffe066'),
]));

export const PAGES = pages;
