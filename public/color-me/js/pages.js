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
// simple flower: petals around a round middle
const flower = (id, cx, cy, r, petal, mid, k = 5, rot = 0) => {
  const out = [];
  for (let i = 0; i < k; i++) {
    const a = (rot - 90 + i * 360 / k) * Math.PI / 180;
    out.push(circ(`${id}-petal${i + 1}`, n(cx + Math.cos(a) * r * 0.62), n(cy + Math.sin(a) * r * 0.62), n(r * 0.5), petal));
  }
  out.push(circ(`${id}-mid`, cx, cy, n(r * 0.4), mid));
  return out;
};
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
// Drawn around the head centre (0, 0), head radius 40; feet at y ≈ 310. Use place() to position.

const SKIN = '#ffe2cf';
const FACE = [
  det('M-14 1.5L-14 9.5M14 1.5L14 9.5', 9),                       // big friendly eyes
  det('M-21 0L-25 -4M21 0L25 -4', 3.5),                             // lashes
  det('M-10 19Q0 28 10 19'),                                        // smile
];

function girl(p, o) {
  const C = o.colors;
  const out = [];
  const arm = (side, hand) => {
    const sx = side * 34, sy = 52;
    out.push(path(`${p}arm-${side < 0 ? 'l' : 'r'}`, capD(sx, sy, hand[0], hand[1], 10), o.skin || SKIN));
  };
  if (o.wings) out.push(...o.wings);
  if (o.cape) out.push(path(`${p}cape`, 'M-34 40C-84 110 -108 230 -122 318Q0 342 122 318C108 230 84 110 34 40Z', C.cape));
  // hair behind the head
  const hairBack = {
    long: 'M0 -53C-58 -53 -68 -10 -62 30C-58 62 -72 94 -60 122C-52 138 -30 134 -26 110L26 110C30 134 52 138 60 122C72 94 58 62 62 30C68 -10 58 -53 0 -53Z',
    bob: 'M0 -52C-56 -52 -64 -14 -60 18C-58 36 -52 50 -38 50L38 50C52 50 58 36 60 18C64 -14 56 -52 0 -52Z',
    wavy: 'M0 -53C-60 -53 -70 -12 -64 24C-60 48 -78 62 -70 86C-64 104 -46 104 -40 92L40 92C46 104 64 104 70 86C78 62 60 48 64 24C70 -12 60 -53 0 -53Z',
  }[o.hair || 'long'];
  if (o.buns) out.push(circ(`${p}bun-l`, -42, -42, 25, C.hair), circ(`${p}bun-r`, 42, -42, 25, C.hair));
  if (o.tails) {
    out.push(ell(`${p}tail-l`, -62, 26, 18, 34, C.hair, 20), ell(`${p}tail-r`, 62, 26, 18, 34, C.hair, -20));
  }
  out.push(path(`${p}hair`, hairBack, C.hair));
  if (o.tail) {
    // mermaid tail instead of legs and skirt
    out.push(path(`${p}tail`, 'M-26 98L26 98C40 140 44 186 80 214C98 228 118 226 130 220L136 248C104 262 56 256 22 232C-16 206 -34 150 -26 98Z', C.skirt));
    out.push(path(`${p}fin`, 'M128 222C140 190 178 184 196 194C182 210 176 224 180 246C168 262 150 262 134 250Z', C.fin));
    out.push(path(`${p}scales`, 'M-28 118L28 118L34 140L-30 140Z', C.belt));
  } else if (o.legs !== false) {
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      out.push(path(`${p}leg-${s}`, capD(side * 14, 150, side * 16, 292, 10), o.skin || SKIN));
    }
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      if (o.skates) {
        out.push(path(`${p}boot-${s}`, `M${side * 4} 268L${side * 28} 268L${side * 30} 300L${side * -2} 300Z`, C.shoes));
      } else out.push(ell(`${p}shoe-${s}`, side * 20, 298, 18, 11, C.shoes));
    }
    if (o.skates) out.push(det('M-36 312L4 312M-4 312L36 312M-16 300L-16 312M-18 300L-18 312M16 300L16 312', 4));
  }
  // skirt
  const skirts = {
    a: 'M-24 98L24 98L72 204Q0 224 -72 204Z',
    ball: 'M-24 98L24 98C44 132 112 168 124 236Q0 262 -124 236C-112 168 -44 132 -24 98Z',
    skate: 'M-24 98L24 98L74 164Q50 178 26 168Q0 182 -26 168Q-50 178 -74 164Z',
    petal: 'M-24 98L24 98L70 176Q52 196 34 180Q18 202 0 184Q-18 202 -34 180Q-52 196 -70 176Z',
  };
  if (!o.tail) out.push(path(`${p}skirt`, skirts[o.skirt || 'a'], C.skirt));
  if (o.hem) out.push(path(`${p}hem`, o.hem, C.hem));
  // bodice: its top edge follows the chin exactly, so face and bodice tile
  out.push(path(`${p}top`, 'M-26.5 30A40 40 0 0 0 26.5 30Q40 34 44 46L24 98L-24 98L-44 46Q-40 34 -26.5 30Z', C.top));
  if (o.belt !== false && !o.tail) out.push(path(`${p}belt`, 'M-28 86L28 86L26 106L-26 106Z', C.belt));
  // arms and puffy sleeves
  arm(-1, o.handL || [-58, 134]);
  arm(1, o.handR || [58, 134]);
  if (o.mittens) out.push(circ(`${p}mitt-l`, ...(o.handL || [-58, 134]), 15, C.mitt), circ(`${p}mitt-r`, ...(o.handR || [58, 134]), 15, C.mitt));
  out.push(circ(`${p}sleeve-l`, -40, 50, 16, C.sleeve || C.top), circ(`${p}sleeve-r`, 40, 50, 16, C.sleeve || C.top));
  if (o.scarf) {
    out.push(path(`${p}scarf`, 'M-34 30Q0 54 34 30L38 46Q0 72 -38 46Z', C.scarf));
    out.push(path(`${p}scarf-end`, 'M10 52L34 50L40 100L16 104Z', C.scarf2));
  }
  // head
  out.push(circ(`${p}face`, 0, 0, 40, o.skin || SKIN));
  out.push(...FACE);
  const bangs = {
    straight: 'M-44 -2C-48 -38 -26 -50 0 -50C26 -50 48 -38 44 -2Q34 -16 22 -10Q12 -24 0 -12Q-12 -24 -22 -10Q-34 -16 -44 -2Z',
    swept: 'M-44 0C-48 -38 -26 -50 2 -50C30 -50 48 -36 44 -6C36 -16 24 -22 12 -30C0 -16 -20 -10 -44 0Z',
  }[o.bangs || 'straight'];
  if (!o.hat) out.push(path(`${p}bangs`, bangs, C.hair));
  if (o.hat) {
    out.push(path(`${p}hat`, 'M-44 -12C-46 -62 46 -62 44 -12Z', C.hat));
    out.push(box(`${p}hat-band`, -48, -22, 96, 22, C.hatBand, 11));
    out.push(circ(`${p}pompom`, 0, -60, 16, C.hatBand));
  }
  if (o.crown) {
    out.push(poly(`${p}crown`, [[-28, -34], [-32, -80], [-14, -60], [0, -88], [14, -60], [32, -80], [28, -34]], C.crown));
    out.push(circ(`${p}gem`, 0, -50, 10, C.gem));
  }
  if (o.bow) {
    out.push(path(`${p}bow-l`, 'M-30 -46L-64 -70L-66 -22Z', C.bow), path(`${p}bow-r`, 'M-30 -46L4 -70L6 -22Z', C.bow));
    out.push(circ(`${p}bow-knot`, -30, -46, 11, C.gem || C.bow));
  }
  if (o.extra) out.push(...o.extra);
  return place(out, o.x, o.y, o.s, o.flip);
}

/* ============================== the pages ============================== */

const pages = [];

// 1. Our doll in a big ball gown
pages.push(makePage('page-ball-gown', 'Ball Gown', [
  bg('#fde7f3'),
  path('floor', 'M-10 520Q300 470 610 520L610 610L-10 610Z', '#e9d5ff'),
  ...[[80, 100, '#ffd6e8'], [520, 100, '#ffd6e8'], [80, 330, '#fff0b3'], [520, 330, '#fff0b3']].map(([x, y, c], i) => path(`heart-${i + 1}`, heartD(x, y, 26), c)),
  poly('star-1', starPts(80, 210, 32, 14), '#fff3a6'),
  poly('star-2', starPts(520, 210, 32, 14), '#fff3a6'),
  ...girl('', {
    x: 300, y: 138, s: 1.38, skirt: 'ball', crown: true, hair: 'long', belt: false,
    handL: [-62, 128], handR: [62, 128],
    hem: 'M-116 204Q0 232 116 204L124 236Q0 262 -124 236Z',
    colors: { hair: '#f9d66b', skirt: '#ffb3d9', hem: '#d9b8ff', top: '#ff8cc6', belt: '#c69cff', shoes: '#ff8cc6', crown: '#ffd84a', gem: '#7fd3ff' },
    extra: [
      ...flower('rose-l', -70, 178, 32, '#ff7fae', '#ffe066'),
      ...flower('rose-r', 70, 178, 32, '#ff7fae', '#ffe066'),
      path('bow-l', 'M0 96L-30 80L-30 112Z', '#a78bfa'), path('bow-r', 'M0 96L30 80L30 112Z', '#a78bfa'),
      circ('bow-knot', 0, 96, 10, '#c4b5fd'),
    ],
  }),
  sparkle(170, 60, 12), sparkle(430, 60, 12), sparkle(40, 440, 10), sparkle(560, 440, 10),
]));

// 2. Ice castle with towers and snowflakes
pages.push(makePage('page-ice-castle', 'Ice Castle', [
  bg('#dff3ff'),
  path('hill', 'M-10 500Q150 452 300 470Q450 488 610 448L610 610L-10 610Z', '#f4fbff'),
  // side towers
  box('tower-l', 110, 250, 84, 250, '#bfe4ff'), box('tower-r', 406, 250, 84, 250, '#bfe4ff'),
  poly('roof-l', [[96, 254], [152, 132], [208, 254]], '#a78bfa'), poly('roof-r', [[392, 254], [448, 132], [504, 254]], '#a78bfa'),
  poly('flag-l', [[152, 134], [152, 92], [192, 106]], '#ff9cc8'), poly('flag-r', [[448, 134], [448, 92], [488, 106]], '#ff9cc8'),
  // main wall with battlements
  path('wall', 'M180 300L180 274L214 274L214 300L246 300L246 274L354 274L354 300L386 300L386 274L420 274L420 300L420 500L180 500Z', '#d7efff'),
  // middle tower
  box('tower-m', 246, 190, 108, 160, '#9fd6ff'),
  poly('roof-m', [[230, 196], [300, 60], [370, 196]], '#c4a7ff'),
  poly('flag-m', [[300, 62], [300, 22], [342, 36]], '#ffd166'),
  circ('window-m', 300, 250, 28, '#fff3a6'),
  path('door', 'M262 500L262 430A38 38 0 0 1 338 430L338 500Z', '#b39dff'),
  path('window-l', 'M134 380L134 330A18 18 0 0 1 170 330L170 380Z', '#fff3a6'),
  path('window-r', 'M430 380L430 330A18 18 0 0 1 466 330L466 380Z', '#fff3a6'),
  path('window-1', 'M200 420L200 380A16 16 0 0 1 232 380L232 420Z', '#fff3a6'),
  path('window-2', 'M368 420L368 380A16 16 0 0 1 400 380L400 420Z', '#fff3a6'),
  path('steps', 'M246 500L354 500L366 530L234 530Z', '#e0f2ff'),
  path('snow-l', 'M-10 560Q60 520 140 548Q190 566 220 600L-10 610Z', '#ffffff'),
  path('snow-r', 'M610 560Q540 516 450 550Q400 570 380 610L610 610Z', '#ffffff'),
  ...flake('flake-1', 60, 70, 30, '#ffffff'), ...flake('flake-2', 540, 64, 30, '#ffffff'),
  ...flake('flake-3', 52, 300, 26, '#e9d5ff'), ...flake('flake-4', 548, 300, 26, '#e9d5ff'),
  ...flake('flake-5', 216, 110, 24, '#ffffff'), ...flake('flake-6', 384, 110, 24, '#ffffff'),
  det('M262 430L338 430M300 430L300 500', 4),
]));

// 3. Princess with a crown and a long cape, waving
pages.push(makePage('page-princess-cape', 'Waving Princess', [
  bg('#fff4d6'),
  path('hill', 'M-10 500Q300 440 610 500L610 610L-10 610Z', '#c8f0c0'),
  ...flower('flower-l', 90, 520, 34, '#ffb3d9', '#ffe066'),
  ...flower('flower-r', 510, 520, 34, '#c4b5fd', '#ffe066'),
  path('heart-1', heartD(470, 120, 30), '#ffb3c8'),
  path('heart-2', heartD(120, 230, 24), '#ffd6e8'),
  poly('star-1', starPts(120, 100, 36, 16), '#ffe36e'),
  poly('star-2', starPts(486, 280, 30, 13), '#ffe36e'),
  ...girl('', {
    x: 300, y: 150, s: 1.22, skirt: 'a', crown: true, cape: true, hair: 'wavy', bangs: 'swept',
    handR: [78, -22], handL: [-62, 130],
    hem: 'M-64 186Q0 204 64 186L72 204Q0 224 -72 204Z',
    colors: { hair: '#8b5a3c', cape: '#9b7bff', skirt: '#ff9ec7', hem: '#fff1a8', top: '#ffc2e0', belt: '#ffd84a', shoes: '#b794f6', crown: '#ffd84a', gem: '#ff6fa8', sleeve: '#ffd84a' },
  }),
  sparkle(400, 60, 12), sparkle(540, 400, 12), sparkle(60, 380, 12),
]));

// 4. Two best friends holding hands
pages.push(makePage('page-best-friends', 'Best Friends', [
  bg('#e8f7ff'),
  path('grass', 'M-10 490Q300 450 610 490L610 610L-10 610Z', '#bdf0c4'),
  path('sun', 'M560 0A70 70 0 0 1 490 70A70 70 0 0 1 420 0Z', '#ffe36e'),
  path('cloud-1', cloudD(40, 60, 140, 70), '#ffffff'),
  path('heart', heartD(300, 120, 34), '#ff9ec7'),
  ...girl('a-', {
    x: 180, y: 170, s: 1.05, skirt: 'a', tails: true, hair: 'bob', bow: true,
    handR: [112, 120], handL: [-58, 134],
    colors: { hair: '#f2c14e', skirt: '#7fd3ff', top: '#b5e8ff', belt: '#ffffff', shoes: '#ff8cc6', bow: '#ff8cc6', gem: '#ff6fa8' },
  }),
  ...girl('b-', {
    x: 420, y: 170, s: 1.05, skirt: 'petal', buns: true, hair: 'bob', bangs: 'swept',
    handL: [-112, 120], handR: [58, 134], skin: '#c98d6b',
    colors: { hair: '#3b2a3a', skirt: '#ffb3d9', top: '#ffd6ea', belt: '#c4b5fd', shoes: '#a78bfa' },
  }),
]));

// 5. Unicorn with a flowing mane and a star
pages.push(makePage('page-unicorn', 'Unicorn', [
  bg('#f3e8ff'),
  path('grass', 'M-10 510Q300 470 610 510L610 610L-10 610Z', '#c8f0c0'),
  poly('star', starPts(96, 100, 62, 27), '#ffe36e'),
  path('cloud', cloudD(196, 26, 160, 76), '#ffffff'),
  // tail
  path('tail-1', 'M150 330C100 320 70 370 80 430C86 470 70 494 56 504C104 512 136 478 132 432C128 396 140 370 160 360Z', '#ffb3d9'),
  path('tail-2', 'M156 356C124 380 120 430 138 462C148 482 142 500 132 512C170 502 178 466 170 436C164 410 170 388 182 376Z', '#c4b5fd'),
  // legs (far ones first), body, neck
  path('leg-3', capD(212, 400, 206, 488, 17), '#f6eefe'), path('leg-4', capD(352, 400, 362, 488, 17), '#f6eefe'),
  path('leg-1', capD(178, 400, 170, 494, 18), '#ffffff'), path('leg-2', capD(318, 400, 324, 494, 18), '#ffffff'),
  box('hoof-3', 186, 478, 40, 24, '#ddd6fe', 8), box('hoof-4', 342, 478, 40, 24, '#ddd6fe', 8),
  box('hoof-1', 149, 484, 42, 26, '#c4b5fd', 8), box('hoof-2', 303, 484, 42, 26, '#c4b5fd', 8),
  ell('body', 265, 360, 130, 76, '#ffffff'),
  path('neck', 'M300 336C306 262 330 200 370 166L452 206C424 244 398 296 386 372Z', '#ffffff'),
  // head
  ell('head', 432, 172, 72, 54, '#ffffff', 22),
  ell('nose', 488, 206, 38, 32, '#ffe4f1', 22),
  poly('ear', [[380, 132], [380, 74], [422, 112]], '#ffd6ea'),
  poly('horn', [[412, 114], [452, 24], [446, 128]], '#ffe36e'),
  det('M420 96L446 88M428 76L450 70M414 114L446 106', 3.5),
  // mane locks along the neck
  ell('mane-1', 372, 132, 34, 28, '#ff9ec7', -20),
  ell('mane-2', 348, 192, 30, 40, '#a78bfa', 25),
  ell('mane-3', 326, 256, 28, 40, '#7fd3ff', 18),
  ell('mane-4', 316, 318, 26, 34, '#ffe36e', 10),
  det('M422 166Q436 178 452 168M426 172L420 180M438 176L436 184M450 172L454 180', 4),
  det('M500 204L504 210', 7),
  det('M200 330Q240 350 280 334', 3.5),
  ...flower('flower-1', 480, 548, 34, '#ffb3d9', '#ffe066'),
  ...flower('flower-2', 64, 548, 34, '#7fd3ff', '#ffe066'),
  sparkle(520, 60, 12), sparkle(560, 300, 12), sparkle(40, 260, 10), sparkle(250, 160, 10),
]));

// 6. Mermaid on a rock with shells and bubbles
pages.push(makePage('page-mermaid', 'Mermaid', [
  bg('#cdeffd'),
  path('sea', 'M-10 270Q75 250 150 270Q225 290 300 270Q375 250 450 270Q525 290 610 270L610 610L-10 610Z', '#8fd8f5'),
  path('sand', 'M-10 520Q300 484 610 520L610 610L-10 610Z', '#ffe4b5'),
  path('weed-1', 'M540 524C510 474 560 444 532 394C520 372 540 354 554 354C540 384 580 414 562 454C554 474 570 504 570 524Z', '#7ed6a5'),
  path('weed-2', 'M30 524C10 484 50 454 30 414C22 396 36 384 48 384C40 414 70 434 58 470C52 490 62 508 62 524Z', '#a3e4a8'),
  path('rock', 'M70 534C70 432 140 374 250 370C370 366 450 422 460 534Z', '#c9b8e8'),
  det('M120 470Q150 450 180 462M360 440Q390 430 414 446', 4),
  ...girl('', {
    x: 230, y: 120, s: 1.25, tail: true, hair: 'wavy', legs: false, belt: false,
    handL: [-62, 126], handR: [60, 128],
    colors: { hair: '#9b7bff', skirt: '#ff9ec7', fin: '#ffd166', top: '#7fd3ff', belt: '#ffd6ea' },
    extra: [poly('starclip', starPts(-38, -36, 18, 8), '#ffe36e')],
  }),
  path('shell-1', 'M440 572C440 532 460 512 480 512C500 512 520 532 520 572Z', '#ffb3c8'),
  det('M460 568L470 524M480 568L480 516M500 568L490 524', 3.5),
  path('shell-2', 'M100 580C92 552 108 536 130 542C152 548 156 570 140 584Z', '#ffd6a5'),
  poly('starfish', starPts(310, 566, 30, 14), '#ff9e7a'),
  ...[[470, 100, 26], [524, 44, 18], [540, 180, 22], [420, 190, 16], [80, 100, 24], [126, 40, 16], [60, 200, 18]].map(([x, y, r], i) => circ(`bubble-${i + 1}`, x, y, r, '#eafaff')),
]));

// 7. A puppy and a kitten with bows
pages.push(makePage('page-puppy-kitten', 'Puppy and Kitten', [
  bg('#fff1f6'),
  ell('rug', 300, 520, 290, 64, '#c4b5fd'),
  ell('rug-in', 300, 520, 220, 40, '#ddd6fe'),
  path('heart-1', heartD(300, 90, 34), '#ff9ec7'),
  path('heart-2', heartD(80, 80, 22), '#ffd6e8'), path('heart-3', heartD(520, 80, 22), '#ffd6e8'),
  // puppy (left)
  ell('pup-body', 180, 420, 84, 92, '#f5deb3'),
  ell('pup-belly', 180, 440, 50, 60, '#fff6e5'),
  ell('pup-paw-l', 140, 506, 32, 20, '#fff6e5'), ell('pup-paw-r', 220, 506, 32, 20, '#fff6e5'),
  circ('pup-head', 180, 262, 82, '#f5deb3'),
  ell('pup-ear-l', 104, 268, 28, 58, '#c08a5b', 18), ell('pup-ear-r', 256, 268, 28, 58, '#c08a5b', -18),
  ell('pup-patch', 214, 240, 26, 22, '#e6c49a'),
  ell('pup-muzzle', 180, 298, 40, 30, '#fff6e5'),
  ell('pup-nose', 180, 284, 15, 11, '#6b4a5b'),
  det('M150 246L150 256M210 246L210 256', 9),
  det('M180 296L180 306M166 308Q180 318 194 308', 4),
  path('pup-tongue', 'M164 310Q180 352 196 310Z', '#ff8fab'),
  path('pup-collar', 'M128 336Q180 358 232 336L234 356Q180 378 126 356Z', '#7fd3ff'),
  path('pup-bow-l', 'M160 206L128 186L130 222Z', '#ff8cc6'), path('pup-bow-r', 'M160 206L192 186L190 222Z', '#ff8cc6'),
  circ('pup-bow-knot', 160, 204, 11, '#ffd6ea'),
  // kitten (right)
  path('kit-tail', 'M470 470C540 470 560 400 530 360C520 346 506 350 510 364C530 400 516 440 468 444Z', '#ffd6a5'),
  ell('kit-body', 420, 430, 74, 84, '#ffd6a5'),
  ell('kit-belly', 420, 448, 42, 52, '#fff3e0'),
  ell('kit-paw-l', 386, 506, 28, 18, '#fff3e0'), ell('kit-paw-r', 454, 506, 28, 18, '#fff3e0'),
  poly('kit-ear-l', [[348, 270], [356, 166], [424, 226]], '#ffd6a5'), poly('kit-ear-r', [[492, 270], [484, 166], [416, 226]], '#ffd6a5'),
  poly('kit-ear-in-l', [[366, 250], [368, 194], [406, 232]], '#ffb3c8'), poly('kit-ear-in-r', [[474, 250], [472, 194], [434, 232]], '#ffb3c8'),
  circ('kit-head', 420, 292, 72, '#ffd6a5'),
  ell('kit-stripe', 420, 236, 20, 14, '#f4b183'),
  det('M392 284Q398 278 404 284M436 284Q442 278 448 284', 5),
  det('M414 306L420 312L426 306M420 312Q412 324 404 318M420 312Q428 324 436 318', 4),
  det('M376 306L346 300M376 316L346 320M464 306L494 300M464 316L494 320', 3.5),
  path('kit-bow-l', 'M420 368L384 350L386 388Z', '#a78bfa'), path('kit-bow-r', 'M420 368L456 350L454 388Z', '#a78bfa'),
  circ('kit-bow-knot', 420, 368, 12, '#ddd6fe'),
  // a ball to play with
  circ('ball', 300, 470, 40, '#ffe36e'),
  path('ball-stripe', 'M262 456Q300 474 338 456L340 480Q300 498 260 480Z', '#ff9ec7'),
]));

// 8. Princess carriage with round wheels
const wheel = (id, cx, cy) => [
  circ(`${id}`, cx, cy, 62, '#ffd84a'),
  circ(`${id}-in`, cx, cy, 42, '#fff6cc'),
  circ(`${id}-hub`, cx, cy, 14, '#ff9ec7'),
  det(`M${cx - 42} ${cy}L${cx - 14} ${cy}M${cx + 14} ${cy}L${cx + 42} ${cy}M${cx} ${cy - 42}L${cx} ${cy - 14}M${cx} ${cy + 14}L${cx} ${cy + 42}M${cx - 30} ${cy - 30}L${cx - 10} ${cy - 10}M${cx + 10} ${cy + 10}L${cx + 30} ${cy + 30}M${cx + 30} ${cy - 30}L${cx + 10} ${cy - 10}M${cx - 10} ${cy + 10}L${cx - 30} ${cy + 30}`, 4),
];
pages.push(makePage('page-carriage', 'Princess Carriage', [
  bg('#ffeef7'),
  path('road', 'M-10 500Q300 470 610 500L610 610L-10 610Z', '#e9d5ff'),
  path('cloud-1', cloudD(20, 40, 150, 72), '#ffffff'), path('cloud-2', cloudD(440, 60, 140, 66), '#ffffff'),
  poly('star-1', starPts(300, 60, 30, 13), '#ffe36e'),
  path('bar', 'M80 420L520 420L520 446L80 446Z', '#c4b5fd'),
  path('body', 'M140 430C110 340 140 230 300 210C460 230 490 340 460 430Z', '#ffb3d9'),
  path('roof', 'M190 236C220 200 260 186 300 186C340 186 380 200 410 236C370 222 330 216 300 216C270 216 230 222 190 236Z', '#c084fc'),
  poly('crown', [[250, 196], [242, 128], [272, 158], [300, 112], [328, 158], [358, 128], [350, 196]], '#ffd84a'),
  circ('crown-gem', 300, 170, 13, '#7fd3ff'),
  path('door', 'M246 430L246 300A54 54 0 0 1 354 300L354 430Z', '#ff8cc6'),
  path('window', heartD(300, 318, 34), '#bfe4ff'),
  circ('lamp-l', 170, 320, 22, '#fff3a6'), circ('lamp-r', 430, 320, 22, '#fff3a6'),
  circ('knob', 334, 384, 12, '#ffd84a'),
  path('step', 'M236 430L364 430L376 458L224 458Z', '#a78bfa'),
  ...wheel('wheel-l', 150, 470), ...wheel('wheel-r', 450, 470),
  path('heart-1', heartD(70, 220, 24), '#ffd6e8'), path('heart-2', heartD(530, 220, 24), '#ffd6e8'),
  sparkle(160, 140, 12), sparkle(440, 150, 12),
]));

// 9. A fancy dress on a dressmaker's mannequin
pages.push(makePage('page-mannequin', 'Fancy Dress', [
  bg('#fdf2ff'),
  path('floor', 'M-10 510L610 510L610 610L-10 610Z', '#f3d9c4'),
  path('curtain-l', 'M-10 -10L120 -10C100 120 70 240 40 300C30 360 20 440 -10 470Z', '#ffb3d9'),
  path('curtain-r', 'M610 -10L480 -10C500 120 530 240 560 300C570 360 580 440 610 470Z', '#ffb3d9'),
  path('base', 'M210 540C210 512 390 512 390 540C390 560 210 560 210 540Z', '#c4b5fd'),
  box('pole', 288, 400, 24, 130, '#c69c6d', 4),
  circ('neck', 300, 108, 24, '#f6e1c8'),
  path('form', 'M262 128L338 128C376 136 392 156 386 176L214 176C208 156 224 136 262 128Z', '#f6e1c8'),
  path('bodice', 'M214 172L386 172C380 210 360 240 346 272L254 272C240 240 220 210 214 172Z', '#ff8cc6'),
  path('skirt-1', 'M254 268L346 268C380 300 410 330 420 360Q300 384 180 360C190 330 220 300 254 268Z', '#ffc2e0'),
  path('skirt-2', 'M190 350Q300 374 410 350C430 380 446 400 450 420Q300 446 150 420C154 400 170 380 190 350Z', '#e9d5ff'),
  path('skirt-3', 'M154 412Q300 438 446 412C456 430 462 444 464 456Q300 486 136 456C138 444 144 430 154 412Z', '#bfe4ff'),
  path('sash', 'M248 250L352 250L349 286L251 286Z', '#a78bfa'),
  ...flower('rose', 300, 318, 34, '#ff7fae', '#ffe066'),
  // sewing things
  path('mirror-frame', 'M466 560L466 340A50 70 0 0 1 566 340L566 560Z', '#ffd84a'),
  path('mirror', 'M482 560L482 344A34 54 0 0 1 550 344L550 560Z', '#e0f7ff'),
  det('M498 370L526 350M498 400L536 370', 4),
  box('spool-top', 44, 446, 80, 22, '#c69c6d', 6), box('thread', 54, 468, 60, 52, '#7fd3ff'), box('spool-bot', 44, 520, 80, 22, '#c69c6d', 6),
  path('heart', heartD(430, 120, 28), '#ffd6e8'),
  sparkle(110, 360, 12), sparkle(150, 220, 10), sparkle(460, 240, 10),
]));

// 10. Cupcakes and a tiered party cake
const cupcake = (id, x, y, c1, c2) => [
  path(`${id}-frost`, `M${x - 56} ${y}C${x - 66} ${y - 30} ${x - 40} ${y - 50} ${x - 20} ${y - 44}C${x - 20} ${y - 80} ${x + 20} ${y - 80} ${x + 20} ${y - 44}C${x + 40} ${y - 50} ${x + 66} ${y - 30} ${x + 56} ${y}Z`, c1),
  path(`${id}-cup`, `M${x - 56} ${y}L${x + 56} ${y}L${x + 42} ${y + 80}L${x - 42} ${y + 80}Z`, c2),
  circ(`${id}-cherry`, x, y - 80, 14, '#ff5c8a'),
  det(`M${x - 30} ${y + 6}L${x - 22} ${y + 74}M${x} ${y + 6}L${x} ${y + 74}M${x + 30} ${y + 6}L${x + 22} ${y + 74}`, 4),
  det(`M${x} ${y - 94}Q${x + 4} ${y - 110} ${x + 16} ${y - 116}`, 4),
];
pages.push(makePage('page-party-cake', 'Party Cake', [
  bg('#fff6e0'),
  path('table', 'M-10 470L610 470L610 610L-10 610Z', '#bfe4ff'),
  path('cloth', 'M-10 470L610 470L610 500Q560 530 510 500Q460 530 410 500Q360 530 310 500Q260 530 210 500Q160 530 110 500Q60 530 -10 500Z', '#ffd6ea'),
  // bunting
  det('M-10 40Q300 110 610 40', 4),
  ...[[40, 60], [130, 78], [220, 88], [380, 88], [470, 78], [560, 60]].map(([x, y], i) => poly(`flag-${i + 1}`, [[x - 26, y - 4], [x + 26, y + 4], [x + 2, y + 50]], ['#ff9ec7', '#ffe36e', '#7fd3ff', '#c4b5fd', '#a3e4a8', '#ffb38a'][i])),
  ell('plate', 300, 478, 152, 26, '#ffffff'),
  // cake tiers
  box('tier-1', 180, 380, 240, 96, '#ffc2e0', 12),
  path('icing-1', 'M180 392L180 380L420 380L420 404Q400 424 380 404Q360 424 340 404Q320 424 300 404Q280 424 260 404Q240 424 220 404Q200 424 180 404Z', '#fff6fb'),
  box('tier-2', 210, 290, 180, 90, '#e9d5ff', 12),
  path('icing-2', 'M210 302L210 290L390 290L390 314Q372 334 354 314Q336 334 318 314Q300 334 282 314Q264 334 246 314Q228 334 210 314Z', '#fff6fb'),
  box('tier-3', 240, 210, 120, 80, '#bfe4ff', 12),
  path('icing-3', 'M240 222L240 210L360 210L360 232Q345 250 330 232Q315 250 300 232Q285 250 270 232Q255 250 240 232Z', '#fff6fb'),
  box('candle-1', 262, 150, 20, 60, '#ffe36e', 4), box('candle-2', 318, 150, 20, 60, '#ff9ec7', 4),
  path('flame-1', 'M272 148C250 128 260 106 272 90C284 106 294 128 272 148Z', '#ffb347'),
  path('flame-2', 'M328 148C306 128 316 106 328 90C340 106 350 128 328 148Z', '#ffb347'),
  ...[[220, 440], [300, 440], [380, 440], [250, 350], [350, 350]].map(([x, y], i) => circ(`dot-${i + 1}`, x, y, 12, '#ffffff')),
  path('heart', heartD(300, 256, 18), '#ff7fae'),
  ...cupcake('cup-l', 90, 390, '#c4b5fd', '#ff9ec7'),
  ...cupcake('cup-r', 510, 390, '#a3e4a8', '#ffd166'),
  path('balloon-l', 'M80 250C40 250 30 200 40 170C50 140 110 140 120 170C130 200 120 250 80 250Z', '#ff9ec7'),
  path('balloon-r', 'M520 250C480 250 470 200 480 170C490 140 550 140 560 170C570 200 560 250 520 250Z', '#7fd3ff'),
  det('M80 250Q70 266 84 282M520 250Q530 266 516 282', 3.5),
]));

// 11. Snow princess skating on a pond (knitted hat, mittens, scarf)
pages.push(makePage('page-skating', 'Skating Fun', [
  bg('#e3f2ff'),
  path('snow', 'M-10 380Q150 350 300 372Q450 394 610 360L610 610L-10 610Z', '#ffffff'),
  ell('pond', 330, 505, 240, 70, '#bde6ff'),
  det('M150 500Q180 490 210 500M440 530Q470 520 500 530', 3.5),
  // pine trees
  poly('tree-l', [[20, 380], [80, 200], [140, 380]], '#8fd9a8'), box('trunk-l', 66, 380, 28, 30, '#c69c6d'),
  poly('tree-r', [[460, 370], [520, 180], [580, 370]], '#8fd9a8'), box('trunk-r', 506, 370, 28, 30, '#c69c6d'),
  path('tree-snow-l', 'M56 272L80 200L104 272Q92 262 80 272Q68 262 56 272Z', '#ffffff'),
  path('tree-snow-r', 'M494 262L520 180L546 262Q533 252 520 262Q507 252 494 262Z', '#ffffff'),
  ...girl('', {
    x: 300, y: 128, s: 1.2, skirt: 'skate', hat: true, scarf: true, mittens: true, skates: true, hair: 'bob',
    handL: [-104, 78], handR: [104, 78],
    colors: { hair: '#c0703c', skirt: '#c084fc', top: '#f0abfc', belt: '#ffffff', shoes: '#ffffff', hat: '#ff8cc6', hatBand: '#ffffff', mitt: '#ff8cc6', scarf: '#7fd3ff', scarf2: '#7fd3ff', sleeve: '#f0abfc' },
  }),
  ...flake('flake-1', 70, 80, 30, '#ffffff'), ...flake('flake-2', 200, 50, 22, '#ffffff'),
  ...flake('flake-3', 420, 60, 24, '#ffffff'), ...flake('flake-4', 540, 110, 28, '#ffffff'),
  ...flake('flake-5', 150, 150, 22, '#ffffff'), ...flake('flake-6', 450, 160, 22, '#ffffff'),
  circ('snowman-body', 66, 548, 44, '#ffffff'), circ('snowman-head', 66, 478, 30, '#ffffff'),
  path('snowman-hat', 'M40 458L44 424L88 424L92 458Z', '#a78bfa'),
  det('M56 474L56 478M76 474L76 478', 6), det('M66 486L84 490', 5),
]));

// 12. Butterfly fairy with big wings
const wing = (id, d, c) => path(id, d, c);
pages.push(makePage('page-fairy', 'Butterfly Fairy', [
  bg('#eafff3'),
  path('grass', 'M-10 520Q300 480 610 520L610 610L-10 610Z', '#bdf0c4'),
  path('moon', 'M520 40A50 50 0 1 0 560 120A40 40 0 1 1 520 40Z', '#fff3a6'),
  ...girl('', {
    x: 300, y: 200, s: 1.1, skirt: 'petal', hair: 'long', bangs: 'straight',
    handL: [-62, 128], handR: [86, 40],
    wings: [
      wing('wing-tl', 'M-20 50C-80 -60 -220 -90 -224 0C-226 60 -150 96 -30 86Z', '#c4b5fd'),
      wing('wing-tr', 'M20 50C80 -60 220 -90 224 0C226 60 150 96 30 86Z', '#c4b5fd'),
      wing('wing-bl', 'M-24 84C-100 96 -170 150 -150 200C-130 240 -60 200 -20 110Z', '#ffb3d9'),
      wing('wing-br', 'M24 84C100 96 170 150 150 200C130 240 60 200 20 110Z', '#ffb3d9'),
      circ('spot-l', -150, 10, 28, '#fff3a6'), circ('spot-r', 150, 10, 28, '#fff3a6'),
      circ('spot-bl', -110, 160, 20, '#7fd3ff'), circ('spot-br', 110, 160, 20, '#7fd3ff'),
    ],
    colors: { hair: '#ffd166', skirt: '#a3e4a8', top: '#7ed6a5', belt: '#ffe36e', shoes: '#ff8cc6', bow: '#ff8cc6' },
    extra: [
      path('wand', capD(86, 40, 112, -40, 8), '#ffd84a'),
      poly('wand-star', starPts(116, -56, 30, 13), '#ffe36e'),
      poly('tiara', [[-26, -40], [-22, -66], [-10, -52], [0, -72], [10, -52], [22, -66], [26, -40]], '#ffe36e'),
    ],
  }),
  ...flower('flower-1', 80, 540, 34, '#ff9ec7', '#ffe066'),
  ...flower('flower-2', 520, 540, 34, '#c4b5fd', '#ffe066'),
  sparkle(60, 120, 12), sparkle(120, 60, 10), sparkle(560, 260, 12),
]));

// 13. Rainbow, clouds and a smiling sun
const rainbowCols = ['#ff8fab', '#ffb38a', '#ffe36e', '#a3e4a8', '#7fd3ff', '#c4b5fd'];
pages.push(makePage('page-rainbow', 'Rainbow Day', [
  bg('#e6f6ff'),
  path('hill-back', 'M-10 470Q150 400 330 460Q470 500 610 440L610 610L-10 610Z', '#bdf0c4'),
  path('hill-front', 'M-10 530Q200 480 420 540Q520 560 610 530L610 610L-10 610Z', '#8fd9a8'),
  ...rainbowCols.map((c, i) => path(`band-${i + 1}`, bandD(300, 440, 202 - i * 28, 230 - i * 28), c)),
  path('cloud-l', cloudD(30, 370, 240, 110), '#ffffff'),
  path('cloud-r', cloudD(330, 370, 240, 110), '#ffffff'),
  path('cloud-top', cloudD(430, 60, 140, 70), '#ffffff'),
  ...Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4, a1 = a - 0.3, a2 = a + 0.3, R1 = 62, R2 = 116;
    return poly(`ray-${i + 1}`, [[125 + R1 * Math.cos(a1), 130 + R1 * Math.sin(a1)], [125 + R2 * Math.cos(a), 130 + R2 * Math.sin(a)], [125 + R1 * Math.cos(a2), 130 + R1 * Math.sin(a2)]], '#ffb347');
  }),
  circ('sun', 125, 130, 68, '#ffe36e'),
  det('M103 114L103 124M147 114L147 124', 8),
  det('M101 146Q125 166 149 146', 4.5),
  ...flower('flower-1', 70, 556, 34, '#ff9ec7', '#ffe066'),
  ...flower('flower-2', 530, 556, 34, '#c4b5fd', '#ffe066'),
  path('heart', heartD(300, 560, 26), '#ff8fab'),
]));

// 14. Crown, jewels and a magic wand
pages.push(makePage('page-crown-jewels', 'Crown and Jewels', [
  bg('#f6ecff'),
  path('table', 'M-10 470L610 470L610 610L-10 610Z', '#ffd6ea'),
  path('pillow', 'M150 420C130 360 170 340 300 340C430 340 470 360 450 420C470 480 430 500 300 500C170 500 130 480 150 420Z', '#a78bfa'),
  circ('tassel-l', 146, 494, 18, '#ffd84a'), circ('tassel-r', 454, 494, 18, '#ffd84a'),
  path('crown', 'M190 380L170 200L240 270L300 160L360 270L430 200L410 380Z', '#ffd84a'),
  box('crown-band', 180, 340, 240, 50, '#ffc94a', 10),
  circ('point-1', 170, 196, 18, '#ff8fab'), circ('point-2', 300, 154, 20, '#7fd3ff'), circ('point-3', 430, 196, 18, '#ff8fab'),
  path('gem-big', 'M300 220L330 262L300 304L270 262Z', '#ff6fa8'),
  circ('gem-1', 236, 365, 15, '#7fd3ff'), circ('gem-2', 300, 365, 15, '#a3e4a8'), circ('gem-3', 364, 365, 15, '#7fd3ff'),
  // wand
  path('wand', capD(460, 320, 516, 140, 10), '#ffffff'),
  poly('wand-star', starPts(520, 110, 48, 22, 5, -80), '#ffe36e'),
  // necklace of beads
  ...Array.from({ length: 7 }, (_, i) => {
    const t = (i - 3) * 0.25, x = 300 + Math.sin(t) * 200, y = 476 + Math.cos(t) * 40;
    return circ(`bead-${i + 1}`, n(x), n(y + 60), 16, ['#ffd6ea', '#bfe4ff', '#ffd6ea', '#ff9ec7', '#ffd6ea', '#bfe4ff', '#ffd6ea'][i]);
  }),
  // ring
  circ('ring', 90, 300, 44, '#ffd84a'), circ('ring-in', 90, 300, 24, '#f6ecff'),
  path('ring-gem', 'M90 228L118 254L90 280L62 254Z', '#7fd3ff'),
  path('heart', heartD(90, 120, 32), '#ff9ec7'),
  poly('star', starPts(220, 80, 28, 12), '#fff3a6'),
  sparkle(380, 80, 12), sparkle(520, 250, 10), sparkle(40, 410, 10), sparkle(150, 230, 10),
]));

// 15. Shoe and handbag boutique shelf
pages.push(makePage('page-boutique', 'Shoe and Bag Shop', [
  bg('#fff1f6'),
  path('awning', 'M-10 -10L610 -10L610 60Q585 92 560 60Q535 92 510 60Q485 92 460 60Q435 92 410 60Q385 92 360 60Q335 92 310 60Q285 92 260 60Q235 92 210 60Q185 92 160 60Q135 92 110 60Q85 92 60 60Q35 92 10 60Q-5 80 -10 70Z', '#ff9ec7'),
  ...[0, 2, 4, 6, 8, 10].map((j, i) => { const x = 10 + 50 * j; return path(`stripe-${i + 1}`, `M${x} -10L${x + 50} -10L${x + 50} 60Q${x + 25} 92 ${x} 60Z`, '#ffffff'); }),
  box('shelf-1', 30, 250, 540, 24, '#c69c6d', 6),
  box('shelf-2', 30, 450, 540, 24, '#c69c6d', 6),
  path('floor', 'M-10 540L610 540L610 610L-10 610Z', '#e9d5ff'),
  // top shelf: high heel, boot, ballet flat
  path('heel-block', 'M54 186L96 208L88 250L58 250Z', '#c084fc'),
  path('heel', 'M58 172C58 156 78 152 88 164C108 194 144 212 200 220C228 224 234 240 228 250L122 250C102 230 82 216 60 208Z', '#ff8cc6'),
  path('heel-bow', heartD(150, 206, 17), '#ffe36e'),
  path('boot', 'M260 250L260 120L330 120L330 200C360 204 380 220 380 250Z', '#c4b5fd'),
  box('boot-cuff', 252, 112, 86, 30, '#ffffff', 8),
  path('flat', 'M420 250C410 216 470 206 530 214C560 218 566 240 556 250Z', '#7fd3ff'),
  circ('flat-flower', 470, 218, 14, '#ffb3d9'),
  // bottom shelf: handbags
  path('bag-1-handle', 'M80 380C80 300 180 300 180 380L162 380C162 324 98 324 98 380Z', '#c084fc'),
  path('bag-1', 'M60 380L200 380L190 450L70 450Z', '#ffb3d9'),
  path('bag-1-flap', 'M60 380L200 380L190 410Q130 430 70 410Z', '#ff8cc6'),
  circ('bag-1-clasp', 130, 414, 11, '#ffd84a'),
  path('bag-2-handle', 'M260 360C260 300 340 300 340 360L322 360C322 318 278 318 278 360Z', '#ffd84a'),
  path('bag-2', 'M240 360L360 360C380 360 384 450 360 450L240 450C216 450 220 360 240 360Z', '#a3e4a8'),
  path('bag-2-heart', heartD(300, 404, 22), '#ff8fab'),
  path('bag-3-handle', 'M430 372C430 296 510 296 510 372L492 372C492 318 448 318 448 372Z', '#ffd166'),
  path('bag-3', 'M430 360C410 360 400 380 404 410C408 440 430 450 470 450C510 450 532 440 536 410C540 380 530 360 510 360Z', '#c4b5fd'),
  poly('bag-3-star', starPts(470, 406, 28, 12), '#ffe36e'),
  // a pair of rain boots on the floor
  path('boot-l', 'M196 592L196 500Q196 488 208 488L248 488Q260 488 260 500L260 552L292 556Q316 560 316 592Z', '#ffd166'),
  path('boot-r', 'M346 592L346 500Q346 488 358 488L398 488Q410 488 410 500L410 552L442 556Q466 560 466 592Z', '#7fd3ff'),
  box('cuff-l', 190, 484, 76, 24, '#ffffff', 10), box('cuff-r', 340, 484, 76, 24, '#ffffff', 10),
]));

export const PAGES = pages;
