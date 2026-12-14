// Dress-Up Dolls art catalog (owner: ART).
// An original cartoon fashion doll plus every wearable item, all as hand-written inline SVG.
// Every fragment is drawn in the doll's coordinate space (viewBox 0 0 300 600, anchors in
// docs/CONTRACT.md). All gradient / clip ids are prefixed with the owner's id so every
// fragment can live in one SVG document without clashes.

/* ============================== tiny helpers ============================== */

const n = (v) => Math.round(v * 10) / 10;
const hex2rgb = (h) => {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = parseInt(h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); };
const dark = (c, t = 0.3) => mix(c, '#3b1f45', t);   // outlines: darker tint of the fill
const light = (c, t = 0.5) => mix(c, '#ffffff', t);

const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('');
const lin = (id, list, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const rad = (id, list, cx = 0.5, cy = 0.5, r = 0.5, fx = cx, fy = cy) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${stops(list)}</radialGradient>`;
// horizontal "volume" gradient for fabric: darker edges, light centre
const vol = (id, c, k = 0.24) => lin(id, [[0, dark(c, k)], [0.2, c], [0.45, light(c, 0.32)], [0.55, light(c, 0.32)], [0.8, c], [1, dark(c, k)]], 0, 0, 1, 0);
const defs = (...g) => `<defs>${g.join('')}</defs>`;

// seeded random so glitter is stable between loads
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// 4-point twinkle star
const twinkle = (x, y, r, fill = '#fff', op = 1) => {
  const k = r * 0.2;
  return `<path d="M${n(x)} ${n(y - r)}Q${n(x + k)} ${n(y - k)} ${n(x + r)} ${n(y)}Q${n(x + k)} ${n(y + k)} ${n(x)} ${n(y + r)}Q${n(x - k)} ${n(y + k)} ${n(x - r)} ${n(y)}Q${n(x - k)} ${n(y - k)} ${n(x)} ${n(y - r)}Z" fill="${fill}" opacity="${op}"/>`;
};
const twinkles = (list, fill = '#fff', op = 0.95) => list.map(([x, y, r]) => twinkle(x, y, r, fill, op)).join('');
const glitter = (seed, count, box, colors, rMin = 0.8, rMax = 1.8, clip = '') => {
  const r = rng(seed); let s = '';
  for (let i = 0; i < count; i++) {
    const x = box[0] + r() * box[2], y = box[1] + r() * box[3];
    s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rMin + r() * (rMax - rMin))}" fill="${colors[i % colors.length]}" opacity="${n(0.55 + r() * 0.45)}"/>`;
  }
  return clip ? `<g clip-path="url(#${clip})">${s}</g>` : s;
};
const starPts = (cx, cy, R, r, rot = -90) => {
  const p = [];
  for (let i = 0; i < 10; i++) { const a = (rot + i * 36) * Math.PI / 180, rr = i % 2 ? r : R; p.push(`${n(cx + rr * Math.cos(a))},${n(cy + rr * Math.sin(a))}`); }
  return p.join(' ');
};
const heartD = (cx, cy, s) => `M${n(cx)} ${n(cy + s * 0.95)}C${n(cx - s * 1.25)} ${n(cy + s * 0.1)} ${n(cx - s * 0.95)} ${n(cy - s * 0.95)} ${n(cx)} ${n(cy - s * 0.4)}C${n(cx + s * 0.95)} ${n(cy - s * 0.95)} ${n(cx + s * 1.25)} ${n(cy + s * 0.1)} ${n(cx)} ${n(cy + s * 0.95)}Z`;
const flower = (cx, cy, r, petal, center = '#ffd84a', petals = 5, rot = 0) => {
  let s = '';
  for (let i = 0; i < petals; i++) {
    const a = (rot + i * 360 / petals - 90) * Math.PI / 180;
    s += `<circle cx="${n(cx + Math.cos(a) * r * 0.62)}" cy="${n(cy + Math.sin(a) * r * 0.62)}" r="${n(r * 0.52)}" fill="${petal}" stroke="${dark(petal, 0.25)}" stroke-width="0.8"/>`;
  }
  return s + `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r * 0.36)}" fill="${center}" stroke="${dark(center, 0.25)}" stroke-width="0.6"/>`;
};
const rose = (cx, cy, r, c) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" stroke="${dark(c, 0.3)}" stroke-width="0.9"/>` +
  `<path d="M${n(cx - r * 0.55)} ${n(cy)}Q${n(cx)} ${n(cy - r * 0.9)} ${n(cx + r * 0.55)} ${n(cy - r * 0.1)}Q${n(cx + r * 0.2)} ${n(cy + r * 0.55)} ${n(cx - r * 0.25)} ${n(cy + r * 0.15)}Q${n(cx - r * 0.05)} ${n(cy - r * 0.35)} ${n(cx + r * 0.2)} ${n(cy - r * 0.05)}" fill="none" stroke="${dark(c, 0.35)}" stroke-width="0.9" stroke-linecap="round"/>`;
const leaf = (cx, cy, len, ang, c) => `<path d="M${-len / 2} 0Q0 ${-len * 0.38} ${len / 2} 0Q0 ${len * 0.38} ${-len / 2} 0Z" transform="translate(${n(cx)} ${n(cy)}) rotate(${ang})" fill="${c}" stroke="${dark(c, 0.3)}" stroke-width="0.8"/>`;
const gem = (cx, cy, r, c) => `<path d="M${n(cx)} ${n(cy - r)}L${n(cx + r * 0.8)} ${n(cy)}L${n(cx)} ${n(cy + r)}L${n(cx - r * 0.8)} ${n(cy)}Z" fill="${c}" stroke="${dark(c, 0.35)}" stroke-width="1"/>` +
  `<path d="M${n(cx)} ${n(cy - r)}L${n(cx - r * 0.8)} ${n(cy)}L${n(cx)} ${n(cy)}Z" fill="#fff" opacity="0.55"/>`;
const roundGem = (cx, cy, r, c) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${c}" stroke="${dark(c, 0.35)}" stroke-width="0.9"/><circle cx="${n(cx - r * 0.35)}" cy="${n(cy - r * 0.35)}" r="${n(r * 0.35)}" fill="#fff" opacity="0.8"/>`;
const snowflake = (cx, cy, r, c = '#fff', w = 1.4, op = 1) => {
  let s = '';
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI / 3, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    s += `M${n(cx - dx)} ${n(cy - dy)}L${n(cx + dx)} ${n(cy + dy)}`;
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, bx = cx + Math.cos(a) * r * 0.6, by = cy + Math.sin(a) * r * 0.6;
    const t1 = a + 0.7, t2 = a - 0.7, k = r * 0.3;
    s += `M${n(bx + Math.cos(t1) * k)} ${n(by + Math.sin(t1) * k)}L${n(bx)} ${n(by)}L${n(bx + Math.cos(t2) * k)} ${n(by + Math.sin(t2) * k)}`;
  }
  return `<path d="${s}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="${op}"/>`;
};
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
};

/* ============================== the doll ============================== */

const SKIN = '#ffe2cf', SKIN_SH = '#f7c6aa', SKIN_LN = '#dd9c80';
const HAIR = '#f7c948', HAIR_LN = '#c98b1c';
const ARM_L = 'M108 183Q95 250 89 318', ARM_R = 'M192 183Q205 250 211 318';
// torso outline (also the slip's outline) — used so dresses can be checked against it
const TORSO = 'M141 126L141 160C133 166 120 167 110 170C102 173 99 181 101 189C103 196 108 200 110 206C115 232 120 260 122 286C117 304 113 322 113 346L187 346C187 322 183 304 178 286C180 260 185 232 190 206C192 200 197 196 199 189C201 181 198 173 190 170C180 167 167 166 159 160L159 126Z';

const hand = (x, y, id) => `<ellipse cx="${x}" cy="${y}" rx="9.5" ry="12" fill="url(#${id}-skin)" stroke="${SKIN_LN}" stroke-width="2"/>` +
  `<path d="M${x - 3} ${y + 6}Q${x} ${y + 8} ${x + 3} ${y + 6}" stroke="${SKIN_LN}" stroke-width="1" fill="none" opacity="0.6"/>`;

const eye = (cx, side) => {
  // side: -1 = left eye (lashes flick left), 1 = right eye
  const o = side;
  return `<ellipse cx="${cx}" cy="96" rx="10.5" ry="12.5" fill="#fff" stroke="#e8c9c0" stroke-width="0.8"/>` +
    `<ellipse cx="${cx}" cy="97.5" rx="8.6" ry="10.8" fill="url(#doll-iris)"/>` +
    `<ellipse cx="${cx}" cy="99" rx="4.4" ry="5.4" fill="#26184a"/>` +
    `<circle cx="${cx + 3.4}" cy="92.2" r="3.4" fill="#fff"/>` +
    `<circle cx="${cx - 3.2}" cy="103" r="1.7" fill="#fff"/>` +
    twinkle(cx + 5.2, 101, 2, '#fff', 0.9) +
    `<path d="M${cx - 11} 97A11 13.5 0 0 1 ${cx + 11} 97" stroke="#4a2638" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    `<path d="M${cx + o * 9.2} 89l${o * 5.5} -3.5M${cx + o * 10.8} 93.5l${o * 6} -1.2M${cx + o * 5.5} 85.5l${o * 3.5} -4.5" stroke="#4a2638" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M${cx - 6} 109.6Q${cx} 111.6 ${cx + 6} 109.6" stroke="#c48a8a" stroke-width="1" fill="none" stroke-linecap="round" opacity="0.35"/>`;
};

const DOLL_BACK = defs(
  lin('doll-hairback', [[0, '#f9d466'], [0.6, '#f0b43a'], [1, '#e29b2a']]),
) +
  `<path d="M150 30C104 30 84 62 89 104C92 134 75 152 79 184C83 212 64 232 70 262C76 290 60 308 74 330C84 344 104 340 111 326L189 326C196 340 216 344 226 330C240 308 224 290 230 262C236 232 217 212 221 184C225 152 208 134 211 104C216 62 196 30 150 30Z" fill="url(#doll-hairback)" stroke="${HAIR_LN}" stroke-width="2"/>` +
  `<path d="M84 190C90 214 76 236 82 262C88 288 76 306 86 324M216 190C210 214 224 236 218 262C212 288 224 306 214 324M98 150C102 180 92 200 96 228M202 150C198 180 208 200 204 228" stroke="${HAIR_LN}" stroke-width="1.6" fill="none" opacity="0.45" stroke-linecap="round"/>` +
  `<path d="M90 200C94 222 84 240 88 262M210 200C206 222 216 240 212 262" stroke="#fff1b0" stroke-width="3" fill="none" opacity="0.55" stroke-linecap="round"/>`;

const DOLL_BODY = defs(
  lin('doll-skin', [[0, '#fff0e4'], [1, SKIN]], 0, 0, 0, 1),
  rad('doll-face', [[0, '#fff3ea'], [0.75, SKIN], [1, SKIN_SH]], 0.5, 0.42, 0.62),
  lin('doll-torso', [[0, SKIN_SH], [0.25, SKIN], [0.6, '#fff0e4'], [1, SKIN_SH]], 0, 0, 1, 0),
  lin('doll-leg', [[0, SKIN_SH], [0.4, SKIN], [0.7, '#fff0e4'], [1, SKIN_SH]], 0, 0, 1, 0),
  lin('doll-slip', [[0, '#ffc2da'], [0.3, '#ffd9e8'], [0.55, '#ffe6f0'], [0.8, '#ffd3e5'], [1, '#ffb9d3']], 0, 0, 1, 0),
  lin('doll-iris', [[0, '#2f3c94'], [0.55, '#4f8fe0'], [1, '#9fe3ff']]),
  lin('doll-hair', [[0, '#ffe68f'], [0.5, HAIR], [1, '#ecac30']]),
  lin('doll-flat', [[0, '#ffd0e2'], [1, '#ff9fc4']]),
) +
  // arms (behind the torso)
  `<g fill="none" stroke-linecap="round"><path d="${ARM_L}" stroke="${SKIN_LN}" stroke-width="19"/><path d="${ARM_R}" stroke="${SKIN_LN}" stroke-width="19"/>` +
  `<path d="${ARM_L}" stroke="${SKIN}" stroke-width="15"/><path d="${ARM_R}" stroke="${SKIN}" stroke-width="15"/>` +
  `<path d="M104 196Q96 250 92 306M196 196Q204 250 208 306" stroke="#fff3ea" stroke-width="4" opacity="0.7"/></g>` +
  hand(88, 330, 'doll') + hand(212, 330, 'doll') +
  // legs
  `<path d="M115 340C116 420 118 490 119 552L133 552C134 490 142 420 149 340Z" fill="url(#doll-leg)" stroke="${SKIN_LN}" stroke-width="2"/>` +
  `<path d="M185 340C184 420 182 490 181 552L167 552C166 490 158 420 151 340Z" fill="url(#doll-leg)" stroke="${SKIN_LN}" stroke-width="2"/>` +
  // feet in soft ballet flats
  [125, 175].map((x) => `<path d="M${x - 9} 546C${x - 13} 556 ${x - 16} 568 ${x - 14} 575Q${x} 582 ${x + 14} 575C${x + 16} 568 ${x + 13} 556 ${x + 9} 546Z" fill="${SKIN}" stroke="${SKIN_LN}" stroke-width="2"/>` +
    `<path d="M${x - 15} 562Q${x} 555 ${x + 15} 562C${x + 17} 568 ${x + 17} 573 ${x + 15} 577Q${x} 584 ${x - 15} 577C${x - 17} 573 ${x - 17} 568 ${x - 15} 562Z" fill="url(#doll-flat)" stroke="#e07fa6" stroke-width="1.6"/>` +
    `<ellipse cx="${x}" cy="562.5" rx="3" ry="2" fill="#ff7fb0"/>`).join('') +
  // torso + neck
  `<path d="${TORSO}" fill="url(#doll-torso)" stroke="${SKIN_LN}" stroke-width="2"/>` +
  `<ellipse cx="150" cy="138" rx="11" ry="5" fill="${SKIN_SH}" opacity="0.8"/>` +
  `<path d="M128 178Q136 182 142 180M172 178Q164 182 158 180" stroke="${SKIN_LN}" stroke-width="1" fill="none" opacity="0.5" stroke-linecap="round"/>` +
  // the plain base slip (never bare)
  `<path d="M104 193Q127 186 150 192Q173 186 196 193C194 198 191 202 190 206C185 232 180 260 178 286C183 304 187 322 187 346C188 360 189 370 190 381Q150 388 110 381C111 370 112 360 113 346C113 322 117 304 122 286C120 260 115 232 110 206C109 202 106 198 104 193Z" fill="url(#doll-slip)" stroke="#e897b8" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M140 193Q150 198 160 193" stroke="#f3a9c7" stroke-width="1.2" fill="none"/>` +
  `<path d="M147 196l3 2.5 3 -2.5l-3 -2.2z" fill="#ff9cc2"/>` +
  // head
  `<circle cx="150" cy="92" r="46" fill="url(#doll-face)" stroke="${SKIN_LN}" stroke-width="2"/>` +
  eye(133, -1) + eye(167, 1) +
  `<ellipse cx="119" cy="112" rx="9" ry="5.5" fill="#ff7fa6" opacity="0.38"/><ellipse cx="181" cy="112" rx="9" ry="5.5" fill="#ff7fa6" opacity="0.38"/>` +
  `<circle cx="115" cy="110" r="1.4" fill="#fff" opacity="0.8"/><circle cx="177" cy="110" r="1.4" fill="#fff" opacity="0.8"/>` +
  `<path d="M148 107Q150 109 152 107" stroke="${SKIN_LN}" stroke-width="1.4" fill="none" stroke-linecap="round"/>` +
  `<path d="M141.5 116Q150 125 158.5 116Q150 119 141.5 116Z" fill="#f2668f" stroke="#c94b70" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="M146 119.5Q150 121.5 154 119.5" stroke="#ffb3c8" stroke-width="1.3" fill="none" stroke-linecap="round"/>` +
  // front hair: cap with bangs, then face-framing locks
  `<path d="M103 116C95 76 112 38 150 37C190 37 207 74 197 116C194 100 190 88 184 80Q178 87 171 75Q162 85 153 71Q143 84 133 73Q125 85 116 78C110 88 106 100 103 116Z" fill="url(#doll-hair)" stroke="${HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M106 84C96 110 104 132 96 154C92 164 96 172 103 174C107 162 113 150 113 132C113 116 109 102 113 88Z" fill="url(#doll-hair)" stroke="${HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M194 84C204 110 196 132 204 154C208 164 204 172 197 174C193 162 187 150 187 132C187 116 191 102 187 88Z" fill="url(#doll-hair)" stroke="${HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M122 52Q136 42 156 43M118 64Q124 56 132 54M171 47Q182 52 187 62" stroke="#fff6c4" stroke-width="3.4" fill="none" stroke-linecap="round" opacity="0.85"/>` +
  `<path d="M140 46Q138 60 133 73M160 46Q160 60 153 71M178 56Q178 66 171 75" stroke="${HAIR_LN}" stroke-width="1.2" fill="none" opacity="0.4" stroke-linecap="round"/>`;

export const DOLL = { viewBox: '0 0 300 600', back: DOLL_BACK, body: DOLL_BODY };

/* ============================== dress building blocks ============================== */

// Bodice: closed path from shoulder/neckline to the waist (y 292). Always covers the slip.
const NECKS = {
  scoop: ['M108 173', 'Q150 197 192 173'],
  sweet: ['M103 190', 'Q127 171 150 184Q173 171 197 190'],
  square: ['M108 173', 'L119 173L121 186L179 186L181 173L192 173'],
  high: ['M108 173', 'C124 168 135 165 139 160L161 160C165 165 176 168 192 173'],
  vneck: ['M108 173', 'L150 189L192 173'],
};
const bodiceD = (neck = 'scoop') => {
  const [start, line] = NECKS[neck];
  const low = neck === 'sweet';
  const right = low ? 'C197 195 195 198 193 201' : 'C198 178 199 186 196 192C195 196 194 198 193 201';
  const left = low ? 'C105 198 103 195 103 190' : 'C106 198 105 196 104 192C101 186 102 178 108 173';
  return `${start}${line}${right}C187 228 181 258 179 292L121 292C119 258 113 228 107 201${left}Z`;
};

// Skirt: symmetric, from the waist (top) to a scalloped, gently curved hem.
const skirtD = ({ top = 280, hemY, half, wl = 119, wr = 181, waves = 7, depth = 6, curve = 8, flare = 0.55 }) => {
  const L = 150 - half, R = 150 + half, H = hemY - top;
  const hy = (x) => hemY + curve * (1 - ((x - 150) / half) ** 2);
  let d = `M${wl} ${top}C${wl - 10} ${n(top + H * 0.3)} ${n(150 - half * flare)} ${n(hemY - H * 0.45)} ${n(L)} ${n(hy(L))}`;
  for (let i = 0; i < waves; i++) {
    const x1 = L + (R - L) * (i + 1) / waves, xm = L + (R - L) * (i + 0.5) / waves;
    d += `Q${n(xm)} ${n(hy(xm) + depth * 2)} ${n(x1)} ${n(hy(x1))}`;
  }
  return d + `C${n(150 + half * flare)} ${n(hemY - H * 0.45)} ${wr + 10} ${n(top + H * 0.3)} ${wr} ${top}Z`;
};
const folds = (top, hemY, half, color, count = 5, op = 0.22, w = 2.4) => {
  let s = '';
  for (let i = 1; i <= count; i++) {
    const f = -1 + 2 * i / (count + 1), xt = 150 + f * 24, xb = 150 + f * half * 0.88;
    s += `<path d="M${n(xt)} ${top + 14}Q${n(xt + (xb - xt) * 0.3)} ${n((top + hemY) / 2)} ${n(xb)} ${n(hemY - 6)}" stroke="${color}" stroke-width="${w}" fill="none" opacity="${op}" stroke-linecap="round"/>`;
  }
  return s;
};
const SLEEVE_L = 'M108 183Q95 250 90.5 312', SLEEVE_R = 'M192 183Q205 250 209.5 312';
const longSleeves = (c, op = 1, cuff = null) =>
  `<g fill="none" opacity="${op}"><path d="${SLEEVE_L}" stroke="${dark(c, 0.3)}" stroke-width="22"/><path d="${SLEEVE_R}" stroke="${dark(c, 0.3)}" stroke-width="22"/>` +
  `<path d="${SLEEVE_L}" stroke="${c}" stroke-width="18"/><path d="${SLEEVE_R}" stroke="${c}" stroke-width="18"/>` +
  `<path d="M103 196Q95 250 92 300M197 196Q205 250 208 300" stroke="#fff" stroke-width="3.5" opacity="0.45" stroke-linecap="round"/></g>` +
  (cuff ? `<ellipse cx="90.5" cy="312" rx="11.5" ry="4" fill="${cuff}" stroke="${dark(cuff, 0.3)}" stroke-width="1.4"/><ellipse cx="209.5" cy="312" rx="11.5" ry="4" fill="${cuff}" stroke="${dark(cuff, 0.3)}" stroke-width="1.4"/>` : '');
const puffs = (id, c, rx = 15, ry = 13, cy = 186, dx = 0) => [[104 - dx, -1], [196 + dx, 1]].map(([x, s]) =>
  `<ellipse cx="${x}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id}-puff)" stroke="${dark(c, 0.3)}" stroke-width="2"/>` +
  `<path d="M${x - rx * 0.5} ${cy - ry * 0.75}Q${x - rx * 0.2} ${cy} ${x - rx * 0.45} ${cy + ry * 0.8}M${x + rx * 0.15} ${cy - ry * 0.9}Q${x + rx * 0.35} ${cy} ${x + rx * 0.2} ${cy + ry * 0.9}" stroke="${dark(c, 0.25)}" stroke-width="1.2" fill="none" opacity="0.55"/>` +
  `<ellipse cx="${x - s * 3}" cy="${cy - ry * 0.45}" rx="${rx * 0.4}" ry="${ry * 0.22}" fill="#fff" opacity="0.5"/>`).join('');
const puffGrad = (id, c) => rad(`${id}-puff`, [[0, light(c, 0.45)], [0.7, c], [1, dark(c, 0.15)]], 0.42, 0.35, 0.65);
const clip = (id, d) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
const waistband = (c, y = 288, h = 8, paint = c) => `<path d="M120 ${y - h / 2}Q150 ${y + 3 - h / 2} 180 ${y - h / 2}L180.6 ${y + h / 2}Q150 ${y + 3 + h / 2} 119.4 ${y + h / 2}Z" fill="${paint}" stroke="${dark(c, 0.3)}" stroke-width="1.4"/>`;
const bow = (cx, cy, s, c) => `<g transform="translate(${cx} ${cy}) scale(${s})" stroke="${dark(c, 0.3)}" stroke-width="1.6" stroke-linejoin="round">` +
  `<path d="M0 0C-6 -10 -20 -12 -20 -2C-20 8 -6 6 0 0Z" fill="${c}"/><path d="M0 0C6 -10 20 -12 20 -2C20 8 6 6 0 0Z" fill="${c}"/>` +
  `<path d="M-2 2L-9 18L-4 16L-1 20ZM2 2L9 18L4 16L1 20Z" fill="${c}"/><circle cx="0" cy="0" r="4.2" fill="${light(c, 0.25)}"/>` +
  `<path d="M-15 -4Q-12 -8 -8 -7M15 -4Q12 -8 8 -7" stroke="#fff" stroke-width="1.6" fill="none" opacity="0.7"/></g>`;

/* ============================== dresses ============================== */

const DRESSES = [];
const dress = (id, name, build) => DRESSES.push({ id, category: 'dresses', name, svg: build(id) });

dress('dress-ice-queen', 'Ice Queen Gown', (id) => {
  const sk = skirtD({ hemY: 470, half: 92, waves: 9, depth: 3.5, flare: 0.5 });
  const cape = 'M112 176C92 232 66 360 42 480Q150 500 258 480C234 360 208 232 188 176Q150 168 112 176Z';
  return defs(
    vol(`${id}-sk`, '#bfe6fb'),
    lin(`${id}-cape`, [[0, '#ffffff', 0.6], [0.5, '#d6f1ff', 0.32], [1, '#a8ddff', 0.28]]),
    lin(`${id}-bd`, [[0, '#f2fbff'], [0.5, '#bfe8ff'], [1, '#8ccff4']], 0, 0, 1, 1),
    clip(`${id}-bc`, bodiceD('sweet')), clip(`${id}-sc`, sk),
  ) +
    `<path d="${cape}" fill="url(#${id}-cape)" stroke="#bfe3f7" stroke-width="1.5"/>` +
    [[70, 420, 9], [96, 300, 7], [230, 420, 9], [206, 300, 7], [58, 460, 6], [242, 460, 6], [86, 370, 6], [214, 370, 6]].map(([x, y, r]) => snowflake(x, y, r, '#fff', 1.4, 0.95)).join('') +
    longSleeves('#e3f6ff', 0.55) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#7fb8dc" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 470, 92, '#ffffff', 6, 0.4, 3)}${folds(280, 470, 92, '#6aa6cf', 3, 0.18, 4)}` +
    `<path d="M150 300Q160 380 196 480L230 480Q180 380 150 300Z" fill="#fff" opacity="0.25"/>` +
    glitter(11, 70, [60, 300, 180, 180], ['#ffffff', '#e8fbff', '#bdf0ff'], 0.6, 1.6) + `</g>` +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#7fb8dc" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-bc)" stroke="#fff" stroke-width="1.1" opacity="0.75" fill="none">` +
    Array.from({ length: 10 }, (_, i) => `<path d="M${80 + i * 14} 170L${140 + i * 14} 300M${220 - i * 14} 170L${160 - i * 14} 300"/>`).join('') + `</g>` +
    gem(150, 200, 6, '#9fe7ff') + gem(134, 222, 3.5, '#d4f5ff') + gem(166, 222, 3.5, '#d4f5ff') +
    waistband('#e6f8ff', 288, 6) + [126, 138, 150, 162, 174].map((x) => roundGem(x, 289.5, 2.3, '#bff0ff')).join('') +
    twinkles([[118, 196, 4], [182, 196, 4], [150, 250, 4], [100, 420, 5], [200, 400, 5], [150, 440, 4], [120, 340, 3.5], [178, 350, 3.5]]);
});

dress('dress-snow-sister', 'Snow Sister Dress', (id) => {
  const sk = skirtD({ hemY: 440, half: 74, waves: 7, depth: 3, flare: 0.6 });
  const band = `M70 412Q150 424 230 412L230 456L70 456Z`;
  const capeL = 'M141 162C120 165 98 172 90 196C86 212 87 226 90 238Q106 248 120 234Q124 200 141 168Z';
  const capeR = 'M159 162C180 165 202 172 210 196C214 212 213 226 210 238Q194 248 180 234Q176 200 159 168Z';
  const trim = (pts) => pts.map(([x, y], i) => flower(x, y, 4.2, i % 2 ? '#ffd1e6' : '#ffffff', i % 2 ? '#ffb02e' : '#ff7fb3')).join('');
  return defs(
    vol(`${id}-sk`, '#1f4ea3'),
    lin(`${id}-bd`, [[0, '#2c4350'], [1, '#14222c']]),
    lin(`${id}-cape`, [[0, '#e0469a'], [1, '#a8226f']]),
    clip(`${id}-sc`, sk), clip(`${id}-bc`, bodiceD('square')),
  ) +
    longSleeves('#1a2c3a', 1, '#d23c8d') +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#132f66" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 440, 74, '#7aa6f0', 5, 0.35)}<path d="${band}" fill="#13306a"/>` +
    `<path d="M70 414Q150 426 230 414" stroke="#ffc94a" stroke-width="2" fill="none"/>` +
    [88, 106, 124, 142, 160, 178, 196, 214].map((x, i) => (i % 2 ? rose(x, 430 + (x > 110 && x < 190 ? 4 : 1), 4.6, '#ff5aa5') : flower(x, 430 + (x > 110 && x < 190 ? 4 : 1), 5, '#ffcf3f', '#ff7a3d'))).join('') +
    [97, 115, 133, 151, 169, 187, 205].map((x) => leaf(x, 432 + (x > 110 && x < 190 ? 4 : 1), 8, -30, '#4fc28a')).join('') + `</g>` +
    `<path d="${bodiceD('square')}" fill="url(#${id}-bd)" stroke="#0d171e" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-bc)">` + flower(150, 216, 7, '#ff6fb1', '#ffd84a') + flower(134, 246, 5, '#ffcf3f', '#ff7a3d') + flower(166, 246, 5, '#ffcf3f', '#ff7a3d') +
    flower(150, 270, 5, '#7fd6ff', '#fff') + leaf(140, 228, 9, 30, '#4fc28a') + leaf(160, 228, 9, -30, '#4fc28a') +
    leaf(142, 258, 8, 60, '#4fc28a') + leaf(158, 258, 8, -60, '#4fc28a') + `</g>` +
    `<path d="M121 186L179 186" stroke="#ffc94a" stroke-width="2"/>` +
    waistband('#ffc94a', 289, 5) +
    `<path d="${capeL}" fill="url(#${id}-cape)" stroke="#86195a" stroke-width="2"/><path d="${capeR}" fill="url(#${id}-cape)" stroke="#86195a" stroke-width="2"/>` +
    `<path d="M128 172Q108 186 102 212M172 172Q192 186 198 212" stroke="#ff8cc4" stroke-width="2.5" fill="none" opacity="0.6" stroke-linecap="round"/>` +
    trim([[92, 232], [104, 241], [116, 236], [122, 220], [126, 204], [132, 188], [208, 232], [196, 241], [184, 236], [178, 220], [174, 204], [168, 188]]) +
    roundGem(141, 166, 4, '#ffc94a') + roundGem(159, 166, 4, '#ffc94a') +
    twinkles([[110, 380, 4], [190, 370, 4], [150, 330, 3.5]], '#cfe2ff');
});

dress('dress-sea-princess', 'Sea Princess', (id) => {
  const tail = 'M119 222C110 260 104 330 108 385C110 405 114 418 113 432C104 450 88 464 72 480Q92 472 110 484Q128 472 150 486Q172 472 190 484Q208 472 228 480C212 464 196 450 187 432C186 418 190 405 192 385C196 330 190 260 181 222Z';
  const fin = 'M113 432C104 450 88 464 72 480Q92 472 110 484Q128 472 150 486Q172 472 190 484Q208 472 228 480C212 464 196 450 187 432Q150 444 113 432Z';
  const shell = (cx) => {
    let ribs = '';
    for (let i = -2; i <= 2; i++) ribs += `M${cx} 214L${n(cx + i * 6.5)} ${n(190 + Math.abs(i) * 2.5)}`;
    return `<path d="M${cx} 216C${cx - 22} 214 ${cx - 21} 192 ${cx - 13} 186Q${cx - 6} 180 ${cx} 185Q${cx + 6} 180 ${cx + 13} 186C${cx + 21} 192 ${cx + 22} 214 ${cx} 216Z" fill="url(#${id}-shell)" stroke="#8a5cc2" stroke-width="2" stroke-linejoin="round"/>` +
      `<path d="${ribs}" stroke="#9a6fd0" stroke-width="1.3" fill="none" opacity="0.7"/><ellipse cx="${cx - 6}" cy="193" rx="4" ry="2.4" fill="#fff" opacity="0.6"/>`;
  };
  let scales = '';
  for (let row = 0; row < 22; row++) {
    const y = 226 + row * 10;
    for (let x = 90 + (row % 2) * 6; x < 214; x += 12) scales += `M${x - 6} ${y}Q${x} ${y + 8} ${x + 6} ${y}`;
  }
  return defs(
    vol(`${id}-tail`, '#2fc4a7', 0.3),
    lin(`${id}-fin`, [[0, '#46d6b8'], [1, '#b6fff0']]),
    lin(`${id}-bd`, [[0, '#4fd8bf'], [1, '#22a98f']]),
    rad(`${id}-shell`, [[0, '#f3e6ff'], [0.6, '#cfa8f5'], [1, '#a77ee0']], 0.5, 0.8, 0.8),
    clip(`${id}-tc`, tail),
  ) +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#16806c" stroke-width="2"/>` +
    `<path d="${tail}" fill="url(#${id}-tail)" stroke="#16806c" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-tc)"><path d="${scales}" stroke="#bafcea" stroke-width="1.3" fill="none" opacity="0.55"/>` +
    `<path d="${fin}" fill="url(#${id}-fin)" opacity="0.92"/>` +
    `<path d="M120 444Q110 460 92 474M136 446Q130 462 124 478M150 448V482M164 446Q170 462 176 478M180 444Q190 460 208 474" stroke="#ffffff" stroke-width="1.6" fill="none" opacity="0.6"/>` +
    glitter(23, 50, [100, 230, 100, 200], ['#ffffff', '#c8fff1', '#ffe6ff'], 0.6, 1.5) + `</g>` +
    `<path d="${fin}" fill="none" stroke="#16806c" stroke-width="2"/>` +
    `<path d="M120 226Q150 236 180 226" stroke="#c9a7f2" stroke-width="5" fill="none" stroke-linecap="round"/>` +
    [124, 133, 142, 150, 158, 167, 176].map((x) => `<circle cx="${x}" cy="${n(226 + 9 * (1 - ((x - 150) / 30) ** 2))}" r="2.6" fill="#fff6fb" stroke="#d9b8e8" stroke-width="0.6"/>`).join('') +
    shell(133) + shell(167) + `<circle cx="150" cy="190" r="3" fill="#fff6fb" stroke="#d9b8e8" stroke-width="0.6"/>` +
    twinkles([[122, 300, 4], [176, 340, 4.5], [150, 410, 4], [96, 470, 4], [206, 470, 4], [140, 270, 3]]);
});

dress('dress-golden-ballroom', 'Golden Ballroom', (id) => {
  const t1 = skirtD({ hemY: 470, half: 112, waves: 10, depth: 5, flare: 0.5 });
  const t2 = skirtD({ hemY: 420, half: 90, waves: 8, depth: 6, flare: 0.55 });
  const t3 = skirtD({ hemY: 360, half: 62, waves: 6, depth: 6, flare: 0.6 });
  const trimOf = (hemY, half, waves) => {
    const L = 150 - half, hy = (x) => hemY + 8 * (1 - ((x - 150) / half) ** 2) - 4;
    let d = `M${n(L + 2)} ${n(hy(L + 2))}`;
    for (let i = 0; i < waves; i++) { const x1 = L + 2 * half * (i + 1) / waves - (i === waves - 1 ? 2 : 0), xm = L + 2 * half * (i + 0.5) / waves; d += `Q${n(xm)} ${n(hy(xm) + 10)} ${n(x1)} ${n(hy(x1))}`; }
    return `<path d="${d}" stroke="#fff3b8" stroke-width="2" fill="none" opacity="0.9"/>`;
  };
  return defs(vol(`${id}-a`, '#f5c535'), vol(`${id}-b`, '#ffd54f'), vol(`${id}-c`, '#ffe07a'),
    lin(`${id}-bd`, [[0, '#ffe58a'], [1, '#f2b81f']]), puffGrad(id, '#ffd54f'),
    clip(`${id}-c1`, t1), clip(`${id}-c2`, t2)) +
    `<path d="${t1}" fill="url(#${id}-a)" stroke="#c48c10" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-c1)">${folds(280, 470, 112, '#fff4c2', 7, 0.45, 3)}</g>` + trimOf(470, 112, 10) +
    `<path d="${t2}" fill="url(#${id}-b)" stroke="#c48c10" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-c2)">${folds(280, 420, 90, '#fff4c2', 5, 0.45, 3)}${folds(280, 420, 90, '#c48c10', 4, 0.15, 3)}</g>` + trimOf(420, 90, 8) +
    `<path d="${t3}" fill="url(#${id}-c)" stroke="#c48c10" stroke-width="2"/>` + trimOf(360, 62, 6) +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#c48c10" stroke-width="2"/>` +
    `<path d="M150 186V286M134 190Q138 240 136 288M166 190Q162 240 164 288" stroke="#c48c10" stroke-width="1.2" fill="none" opacity="0.4"/>` +
    `<path d="M121 288Q150 300 150 306Q150 300 179 288" fill="#ffd54f" stroke="#c48c10" stroke-width="1.6"/>` +
    // off-shoulder band across the upper arms
    puffs(id, '#ffd54f', 14, 9, 198, 2) +
    glitter(5, 60, [50, 300, 200, 170], ['#ffffff', '#fff6c8'], 0.7, 1.7, `${id}-c1`) +
    twinkles([[110, 230, 3.5], [190, 230, 3.5], [150, 206, 4.5], [92, 440, 5], [210, 440, 5], [130, 400, 4.5], [176, 345, 4]]);
});

dress('dress-rose-dream', 'Rose Dream', (id) => {
  const sk = skirtD({ hemY: 470, half: 106, waves: 9, depth: 4, flare: 0.5 });
  const swag = (x0, x1, y0, depth) => `M${x0} ${y0}Q${(x0 + x1) / 2} ${y0 + depth * 2} ${x1} ${y0}`;
  const swags = `M118 300C108 330 98 360 92 385Q118 410 138 368Q150 398 162 368Q182 410 208 385C202 360 192 330 182 300Z`;
  return defs(vol(`${id}-sk`, '#ff9ec7'), vol(`${id}-ov`, '#ff6fac'),
    lin(`${id}-bd`, [[0, '#ffc2dc'], [1, '#ff7fb6']]), lin(`${id}-ruf`, [[0, '#ffe0ee'], [1, '#ff9ec7']]),
    clip(`${id}-sc`, sk)) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#d1508b" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 470, 106, '#ffffff', 7, 0.35, 3)}` +
    `<path d="M40 440Q150 458 260 440" stroke="#fff" stroke-width="5" fill="none" opacity="0.35"/>${folds(280, 470, 106, '#d1508b', 4, 0.15, 3)}</g>` +
    `<path d="${swags}" fill="url(#${id}-ov)" stroke="#d1508b" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="${swag(104, 136, 360, 8)}${swag(164, 196, 360, 8)}M120 310Q130 350 112 384M180 310Q170 350 188 384M150 320V384" stroke="#ffd0e4" stroke-width="1.6" fill="none" opacity="0.8"/>` +
    rose(92, 384, 7, '#ff4f97') + rose(208, 384, 7, '#ff4f97') + rose(150, 372, 6, '#ff4f97') + leaf(100, 392, 9, 30, '#5ccf8f') + leaf(200, 392, 9, -30, '#5ccf8f') +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#d1508b" stroke-width="2"/>` +
    // ruffled off-shoulder drape
    `<path d="M88 192Q100 182 112 190Q124 180 134 190Q142 184 150 190Q158 184 166 190Q176 180 188 190Q200 182 212 192Q206 206 196 204Q188 212 178 202Q170 208 162 200Q156 206 150 200Q144 206 138 200Q130 208 122 202Q112 212 104 204Q94 206 88 192Z" fill="url(#${id}-ruf)" stroke="#d1508b" stroke-width="1.8" stroke-linejoin="round"/>` +
    rose(150, 196, 6, '#ff4f97') +
    waistband('#ff6fac', 289, 6) +
    twinkles([[126, 240, 3.5], [174, 240, 3.5], [70, 448, 5], [230, 448, 5], [150, 430, 4.5], [120, 410, 3.5], [182, 420, 3.5]]);
});

dress('dress-midnight-glass', 'Midnight Glass', (id) => {
  const sk = skirtD({ hemY: 472, half: 116, waves: 10, depth: 3, flare: 0.48 });
  const ov = skirtD({ hemY: 452, half: 98, waves: 6, depth: 9, flare: 0.52 });
  return defs(vol(`${id}-sk`, '#b9d8f6'), lin(`${id}-ov`, [[0, '#ffffff', 0.75], [1, '#d8ecff', 0.45]]),
    lin(`${id}-bd`, [[0, '#e8f4ff'], [0.5, '#c4dff8'], [1, '#8fb9e6']], 0, 0, 1, 1), puffGrad(id, '#d6eaff'),
    clip(`${id}-sc`, sk), clip(`${id}-bc`, bodiceD('sweet'))) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#7b9fcf" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 472, 116, '#ffffff', 8, 0.45, 3)}${folds(280, 472, 116, '#6c8fc2', 4, 0.15, 4)}</g>` +
    `<path d="${ov}" fill="url(#${id}-ov)" stroke="#ffffff" stroke-width="1.5"/>` +
    glitter(77, 110, [40, 300, 220, 180], ['#ffffff', '#eaf6ff', '#cbe6ff'], 0.6, 1.7, `${id}-sc`) +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#7b9fcf" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-bc)">${glitter(78, 30, [100, 180, 100, 110], ['#ffffff'], 0.6, 1.3)}</g>` +
    `<path d="M121 288Q150 296 179 288" stroke="#ffffff" stroke-width="3" fill="none" opacity="0.8"/>` +
    // big off-shoulder puff sleeves
    puffs(id, '#d6eaff', 17, 14, 196, 3) +
    `<path d="M103 190Q127 171 150 184Q173 171 197 190" stroke="#fff" stroke-width="2.5" fill="none" opacity="0.8"/>` +
    twinkles([[150, 220, 5], [124, 214, 3], [176, 214, 3], [70, 440, 6], [230, 440, 6], [112, 380, 5], [190, 390, 5], [150, 456, 4.5], [96, 330, 3.5], [204, 330, 3.5]]);
});

dress('dress-apple-blossom', 'Apple Blossom', (id) => {
  const sk = skirtD({ hemY: 468, half: 96, waves: 8, depth: 2.5, flare: 0.55 });
  return defs(vol(`${id}-sk`, '#ffe066'), lin(`${id}-bd`, [[0, '#3c6fd1'], [1, '#1e3f8f']]), puffGrad(id, '#ef3b4a'),
    clip(`${id}-sc`, sk)) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#c99a12" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 468, 96, '#fff8cf', 6, 0.55, 3)}${folds(280, 468, 96, '#c99a12', 5, 0.18, 3)}</g>` +
    `<path d="${bodiceD('square')}" fill="url(#${id}-bd)" stroke="#152d66" stroke-width="2"/>` +
    `<path d="M124 196L176 196M127 220L173 220M131 244L169 244M134 268L166 268" stroke="#4f86e6" stroke-width="1.2" opacity="0.6"/>` +
    `<path d="M121 186L179 186" stroke="#fff" stroke-width="2"/>` +
    // red puffs with blue slashes
    puffs(id, '#ef3b4a', 16, 14, 188, 1) +
    [[103, -1], [197, 1]].map(([x]) => `<path d="M${x - 6} 177Q${x - 7} 188 ${x - 5} 199M${x + 3} 175Q${x + 4} 188 ${x + 3} 201" stroke="#2c5cc5" stroke-width="3.5" fill="none" stroke-linecap="round"/>`).join('') +
    // white stand-up collar
    `<path d="M140 161C128 154 114 156 110 168C120 176 132 178 141 172Z" fill="#ffffff" stroke="#c9d3e6" stroke-width="1.6"/>` +
    `<path d="M160 161C172 154 186 156 190 168C180 176 168 178 159 172Z" fill="#ffffff" stroke="#c9d3e6" stroke-width="1.6"/>` +
    bow(150, 290, 0.55, '#ef3b4a') +
    twinkles([[110, 400, 4.5], [190, 410, 4.5], [150, 440, 4], [134, 340, 3.5], [168, 350, 3.5]], '#fffbe6');
});

dress('dress-desert-jewel', 'Desert Jewel', (id) => {
  const gown = 'M119 280C98 330 84 400 92 452Q104 466 124 461Q150 470 176 461Q196 466 208 452C216 400 202 330 181 280Z';
  const veil = 'M119 280C92 330 70 400 66 470Q150 486 234 470C230 400 208 330 181 280Z';
  return defs(vol(`${id}-g`, '#1fb7ad', 0.3), lin(`${id}-v`, [[0, '#7ff0e4', 0.5], [1, '#bdfff7', 0.3]]),
    lin(`${id}-bd`, [[0, '#3fd1c6'], [1, '#14968d']]), lin(`${id}-gold`, [[0, '#ffe48a'], [1, '#e0a81e']]), clip(`${id}-gc`, gown)) +
    `<path d="${veil}" fill="url(#${id}-v)" stroke="#7fe6dc" stroke-width="1.5"/>` +
    `<path d="M100 340Q86 400 82 466M200 340Q214 400 218 466" stroke="#fff" stroke-width="2" fill="none" opacity="0.35"/>` +
    `<path d="${gown}" fill="url(#${id}-g)" stroke="#0e7a73" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-gc)"><path d="M150 300Q146 380 150 466" stroke="#0e7a73" stroke-width="2" fill="none" opacity="0.5"/>` +
    `<path d="M128 300Q112 380 112 460M172 300Q188 380 188 460M138 300Q130 380 134 462M162 300Q170 380 166 462" stroke="#7ff0e4" stroke-width="2.4" fill="none" opacity="0.45"/>` +
    `<path d="M88 446Q104 460 124 455Q150 464 176 455Q196 460 212 446L214 470L86 470Z" fill="url(#${id}-gold)" opacity="0.95"/></g>` +
    `<path d="${gown}" fill="none" stroke="#0e7a73" stroke-width="2"/>` +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#0e7a73" stroke-width="2"/>` +
    `<path d="M103 190Q127 171 150 184Q173 171 197 190" stroke="url(#${id}-gold)" stroke-width="3.5" fill="none"/>` +
    // sheer off-shoulder ruffles
    [[100, -1], [200, 1]].map(([x]) => `<path d="M${x - 12} 190Q${x} 180 ${x + 12} 190Q${x + 14} 204 ${x} 208Q${x - 14} 204 ${x - 12} 190Z" fill="#9ff3ea" opacity="0.65" stroke="#4fd1c5" stroke-width="1.5"/>`).join('') +
    waistband('#f2c23a', 287, 8, `url(#${id}-gold)`) +
    gem(150, 288, 6, '#ff4fa0') + roundGem(132, 287.5, 2.6, '#7cf0ff') + roundGem(168, 287.5, 2.6, '#7cf0ff') +
    gem(150, 200, 4.5, '#ff4fa0') +
    twinkles([[110, 420, 4.5], [192, 410, 4.5], [76, 450, 4], [224, 452, 4], [150, 230, 3.5]]);
});

dress('dress-ocean-voyager', 'Ocean Voyager', (id) => {
  const sk = skirtD({ top: 252, wl: 116, wr: 184, hemY: 432, half: 72, waves: 6, depth: 5, flare: 0.62 });
  let leaves = '';
  const r = rng(99);
  for (let row = 0; row < 7; row++) for (let col = 0; col < 8; col++) {
    const x = 74 + col * 22 + (row % 2) * 11, y = 270 + row * 25;
    leaves += leaf(x, y, 12, n(-60 + r() * 120), row % 2 ? '#e64a2e' : '#f07d2e');
  }
  return defs(vol(`${id}-sk`, '#f2dcb0'), lin(`${id}-bd`, [[0, '#ff7a45'], [1, '#e3401f']]), clip(`${id}-sc`, sk)) +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#a82e14" stroke-width="2"/>` +
    `<path d="M110 196Q130 186 150 194Q170 186 190 196" stroke="#ffb08a" stroke-width="2" fill="none" opacity="0.8"/>` +
    `<path d="M116 240Q150 252 184 240" stroke="#a82e14" stroke-width="1.2" fill="none" opacity="0.5"/>` +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#b08a4e" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${leaves}${folds(252, 432, 72, '#ffffff', 5, 0.3, 3)}${folds(252, 432, 72, '#8a6a33', 4, 0.15, 3)}</g>` +
    // braided cord belt with tassel
    `<path d="M115 256Q150 266 185 256" stroke="#9c6b2f" stroke-width="5" fill="none" stroke-linecap="round"/>` +
    `<path d="M115 256Q150 266 185 256" stroke="#f0c27a" stroke-width="5" fill="none" stroke-dasharray="4 3" stroke-linecap="round"/>` +
    `<path d="M170 262L174 290M174 262L180 288" stroke="#9c6b2f" stroke-width="2.5" stroke-linecap="round"/>` +
    `<path d="M168 288l6 10 6 -10z" fill="#f07d2e" stroke="#a82e14" stroke-width="1"/>` +
    flower(130, 192, 5, '#ffffff', '#ffd84a') +
    twinkles([[100, 400, 4], [196, 404, 4], [150, 420, 3.5]]);
});

dress('dress-tower-princess', 'Tower Princess', (id) => {
  const sk = skirtD({ hemY: 466, half: 98, waves: 8, depth: 3, flare: 0.55 });
  const over = 'M119 280C104 330 88 400 70 470Q96 476 120 474C128 400 138 330 146 286L154 286C162 330 172 400 180 474Q204 476 230 470C212 400 196 330 181 280Z';
  let laces = '';
  for (let i = 0; i < 5; i++) { const y = 200 + i * 18; laces += `M140 ${y}L160 ${y + 14}M160 ${y}L140 ${y + 14}`; }
  return defs(vol(`${id}-sk`, '#d9b8f5'), vol(`${id}-ov`, '#9a63d6', 0.3),
    lin(`${id}-bd`, [[0, '#a77ae0'], [1, '#7442b8']]), puffGrad(id, '#c9a0f2'), clip(`${id}-sc`, sk)) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#8a62bc" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 466, 98, '#ffffff', 5, 0.45, 3)}` +
    [380, 410, 440].map((y) => `<path d="M100 ${y}Q150 ${y + 10} 200 ${y}" stroke="#ff8cc6" stroke-width="2" fill="none" opacity="0.7"/>`).join('') + `</g>` +
    `<path d="${over}" fill="url(#${id}-ov)" stroke="#5a2f94" stroke-width="2" stroke-linejoin="round"/>` +
    [[126, 330], [118, 380], [110, 430], [174, 330], [182, 380], [190, 430]].map(([x, y]) => flower(x, y, 6, '#ffb3dc', '#ffe066')).join('') +
    `<path d="${bodiceD('scoop')}" fill="url(#${id}-bd)" stroke="#5a2f94" stroke-width="2"/>` +
    `<path d="M136 192L141 290L159 290L164 192Q150 197 136 192Z" fill="#e7d2fb" stroke="#5a2f94" stroke-width="1.4"/>` +
    `<path d="${laces}" stroke="#ff5fae" stroke-width="2.2" stroke-linecap="round"/>` +
    [200, 218, 236, 254, 272].map((y) => `<circle cx="140" cy="${y}" r="1.6" fill="#ffe066"/><circle cx="160" cy="${y}" r="1.6" fill="#ffe066"/>`).join('') +
    `<path d="M108 173Q150 197 192 173" stroke="#ff8cc6" stroke-width="3" fill="none"/>` +
    puffs(id, '#c9a0f2', 15, 13, 187, 1) +
    [[100, -1], [200, 1]].map(([x]) => `<path d="M${x - 9} 180Q${x} 186 ${x + 9} 180M${x - 10} 192Q${x} 198 ${x + 10} 192" stroke="#ff8cc6" stroke-width="2" fill="none"/>`).join('') +
    longSleeves('#e7d2fb', 0.6) +
    puffs(id, '#c9a0f2', 15, 13, 187, 1) +
    [[100, -1], [200, 1]].map(([x]) => `<path d="M${x - 9} 180Q${x} 186 ${x + 9} 180M${x - 10} 192Q${x} 198 ${x + 10} 192" stroke="#ff8cc6" stroke-width="2" fill="none"/>`).join('') +
    bow(150, 290, 0.45, '#ff5fae') +
    twinkles([[150, 360, 4], [86, 450, 4.5], [214, 450, 4.5], [150, 440, 4]]);
});

dress('dress-hot-pink-party', 'Hot Pink Party', (id) => {
  const sk = skirtD({ hemY: 390, half: 62, waves: 6, depth: 4, flare: 0.62 });
  return defs(vol(`${id}-sk`, '#ff3fa4', 0.28), lin(`${id}-bd`, [[0, '#ff77c0'], [1, '#f0268e']]),
    clip(`${id}-sc`, sk), clip(`${id}-bc`, bodiceD('sweet'))) +
    // halter straps
    `<path d="M120 182L140 160M180 182L160 160" stroke="#c01672" stroke-width="7" stroke-linecap="round"/><path d="M120 182L140 160M180 182L160 160" stroke="#ff4fae" stroke-width="4.5" stroke-linecap="round"/>` +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#b5146a" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 390, 62, '#ffd1ea', 5, 0.5, 3)}${glitter(31, 90, [80, 280, 140, 120], ['#ffffff', '#ffd6f0', '#fff2a8'], 0.6, 1.7)}</g>` +
    `<path d="${bodiceD('sweet')}" fill="url(#${id}-bd)" stroke="#b5146a" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-bc)">${glitter(32, 70, [100, 175, 100, 120], ['#ffffff', '#ffd6f0', '#fff2a8'], 0.6, 1.5)}</g>` +
    `<path d="M103 190Q127 171 150 184Q173 171 197 190" stroke="#ffd1ea" stroke-width="2" fill="none" opacity="0.8"/>` +
    waistband('#ff9fd2', 288, 7) + bow(170, 288, 0.6, '#ff9fd2') +
    twinkles([[132, 212, 4.5], [172, 236, 4], [112, 360, 5], [186, 340, 4.5], [150, 372, 4], [140, 316, 3.5]]);
});

dress('dress-rainbow-tutu', 'Rainbow Tutu', (id) => {
  const cols = ['#b78cff', '#6fb6ff', '#5fdc9b', '#ffe066', '#ffaa55', '#ff6b8f'];
  const layers = cols.map((c, i) => ({ c, d: skirtD({ hemY: 396 - i * 12, half: 86 - i * 6, waves: 14 - i, depth: 2.6, curve: 6, flare: 0.62 }) }));
  return defs(lin(`${id}-bd`, [[0, '#ffffff'], [1, '#ffd6ea']]), clip(`${id}-bc`, bodiceD('scoop'))) +
    layers.map(({ c, d }) => `<path d="${d}" fill="${c}" fill-opacity="0.88" stroke="${dark(c, 0.2)}" stroke-width="1.6" stroke-linejoin="round"/>`).join('') +
    glitter(41, 80, [70, 300, 160, 95], ['#ffffff'], 0.6, 1.4) +
    `<path d="${bodiceD('scoop')}" fill="url(#${id}-bd)" stroke="#e59bbf" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-bc)">` + cols.map((c, i) => `<path d="M100 ${250 + i * 6}Q150 ${262 + i * 6} 200 ${250 + i * 6}" stroke="${c}" stroke-width="6" fill="none"/>`).join('') + `</g>` +
    `<polygon points="${starPts(150, 214, 11, 5)}" fill="#ffe066" stroke="#e0a400" stroke-width="1.5" stroke-linejoin="round"/>` +
    waistband('#ffffff', 290, 6) +
    twinkles([[124, 205, 3.5], [178, 225, 3.5], [96, 380, 4.5], [204, 378, 4.5], [150, 386, 4]]);
});

dress('dress-unicorn-pastel', 'Unicorn Pastel', (id) => {
  const sk = skirtD({ hemY: 420, half: 80, waves: 8, depth: 5, flare: 0.6 });
  return defs(lin(`${id}-sk`, [[0, '#ffc6e2'], [0.45, '#dcc6ff'], [1, '#b8f2e2']]),
    lin(`${id}-bd`, [[0, '#ffd9ec'], [1, '#ffb6d9']]), lin(`${id}-rb`, [[0, '#ff9ec4'], [0.25, '#ffd68a'], [0.5, '#fff3a0'], [0.75, '#a8ecc4'], [1, '#a8c8ff']], 0, 0, 1, 0),
    clip(`${id}-sc`, sk)) +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#b28bd9" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 420, 80, '#ffffff', 6, 0.5, 3)}` +
    [[110, 330], [150, 312], [190, 334], [96, 380], [132, 368], [170, 372], [206, 386], [150, 404], [118, 410], [184, 410]].map(([x, y], i) =>
      `<polygon points="${starPts(x, y, i % 2 ? 4 : 5.5, i % 2 ? 1.8 : 2.4)}" fill="${['#fff3a0', '#ffffff', '#ff9ec4'][i % 3]}" opacity="0.95"/>`).join('') +
    // cloud trim
    `<path d="M60 410${Array.from({ length: 12 }, (_, i) => `Q${n(67.5 + i * 15)} ${i % 2 ? 398 : 402} ${n(75 + i * 15)} ${n(410 - 6 * (1 - ((75 + i * 15 - 150) / 80) ** 2) * -1)}`).join('')}L240 440L60 440Z" fill="#ffffff" opacity="0.85"/></g>` +
    `<path d="${bodiceD('vneck')}" fill="url(#${id}-bd)" stroke="#e08ab6" stroke-width="2"/>` +
    // flutter sleeves
    [[100, -1], [200, 1]].map(([x, s]) => `<path d="M${x - 2 * s} 174Q${x + 16 * s} 182 ${x + 14 * s} 206Q${x + 4 * s} 200 ${x - 2 * s} 210Q${x - 8 * s} 200 ${x - 14 * s} 204Q${x - 14 * s} 184 ${x - 2 * s} 174Z" fill="#e2d0ff" stroke="#b28bd9" stroke-width="1.6" stroke-linejoin="round"/>`).join('') +
    `<path d="M119 284Q150 294 181 284L181.6 292Q150 302 118.4 292Z" fill="url(#${id}-rb)" stroke="#b28bd9" stroke-width="1.2"/>` +
    `<polygon points="${starPts(150, 292, 7, 3)}" fill="#fff3a0" stroke="#e0a400" stroke-width="1.2"/>` +
    twinkles([[132, 220, 4], [168, 240, 3.5], [92, 404, 4.5], [208, 404, 4.5]]);
});

dress('dress-sunny-overalls', 'Sunny Overalls', (id) => {
  const sk = skirtD({ hemY: 398, half: 64, waves: 1, depth: 0, curve: 7, flare: 0.62 });
  return defs(vol(`${id}-sk`, '#ffd23f', 0.22), lin(`${id}-tee`, [[0, '#ffffff'], [1, '#e9eef7']]), puffGrad(id, '#ffffff'),
    clip(`${id}-sc`, sk)) +
    `<path d="${bodiceD('scoop')}" fill="url(#${id}-tee)" stroke="#b9c3d6" stroke-width="2"/>` +
    `<path d="M108 173Q150 197 192 173" stroke="#ff8fb8" stroke-width="3" fill="none"/>` +
    puffs(id, '#ffffff', 13, 11, 184, 0) +
    [[104], [196]].map(([x]) => `<path d="M${x - 11} 190Q${x} 196 ${x + 11} 190" stroke="#ff8fb8" stroke-width="2" fill="none"/>`).join('') +
    `<path d="${sk}" fill="url(#${id}-sk)" stroke="#c99a12" stroke-width="2"/>` +
    `<g clip-path="url(#${id}-sc)">${folds(280, 398, 64, '#fff6c8', 4, 0.5, 3)}` +
    `<path d="M80 392Q150 404 220 392" stroke="#fff" stroke-width="2" fill="none" stroke-dasharray="4 3" opacity="0.8"/></g>` +
    // bib + straps
    `<path d="M124 214L176 214L179 292L121 292Z" fill="#ffd23f" stroke="#c99a12" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M124 214L114 178M176 214L186 178" stroke="#c99a12" stroke-width="9" stroke-linecap="round"/><path d="M124 214L114 178M176 214L186 178" stroke="#ffd23f" stroke-width="6" stroke-linecap="round"/>` +
    `<circle cx="127" cy="219" r="3.2" fill="#ff6fa8" stroke="#c94b80" stroke-width="1"/><circle cx="173" cy="219" r="3.2" fill="#ff6fa8" stroke="#c94b80" stroke-width="1"/>` +
    `<path d="M128 214L172 214" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 3"/>` +
    `<path d="${heartD(150, 248, 10)}" fill="#ff6fa8" stroke="#c94b80" stroke-width="1.5"/>` +
    `<path d="M134 330L162 330L160 356Q148 360 136 356Z" fill="#ffe07a" stroke="#c99a12" stroke-width="1.6"/>` + flower(148, 342, 6, '#ffffff', '#ff8fb8') +
    twinkles([[110, 300, 3.5], [190, 370, 4], [178, 316, 3.5]], '#fffbe6');
});

/* ============================== hats ============================== */

const HATS = [];
const hat = (id, name, build) => HATS.push({ id, category: 'hats', name, svg: build(id) });
const goldGrad = (id) => lin(id, [[0, '#fff3a8'], [0.45, '#ffd03f'], [1, '#d99a14']]);

hat('hat-tiara', 'Gem Tiara', (id) =>
  defs(goldGrad(`${id}-g`)) +
  `<path d="M112 60L122 38L134 54L150 18L166 54L178 38L188 60Q150 44 112 60Z" fill="url(#${id}-g)" stroke="#b07a0c" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M108 64Q150 42 192 64L190 71Q150 50 110 71Z" fill="url(#${id}-g)" stroke="#b07a0c" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M140 46Q150 34 160 46" stroke="#b07a0c" stroke-width="1.4" fill="none"/>` +
  gem(150, 40, 7, '#ff4fa0') + roundGem(124, 50, 3.6, '#4fb8ff') + roundGem(176, 50, 3.6, '#4fb8ff') +
  [122, 134, 150, 166, 178].map((x) => `<circle cx="${x}" cy="${n(64 - 21 * 4 * ((x - 108) / 84) * (1 - (x - 108) / 84) * 0.5 + 3)}" r="1.8" fill="#fff" opacity="0.9"/>`).join('') +
  `<circle cx="150" cy="17" r="3.2" fill="#fff" stroke="#d8c3e0" stroke-width="0.8"/><circle cx="122" cy="37" r="2.6" fill="#fff" stroke="#d8c3e0" stroke-width="0.8"/><circle cx="178" cy="37" r="2.6" fill="#fff" stroke="#d8c3e0" stroke-width="0.8"/>` +
  twinkles([[140, 24, 4], [194, 46, 3.5]]));

hat('hat-ice-crown', 'Ice Crystal Crown', (id) => {
  const spike = (x, top, w, base) => `<path d="M${x - w} ${base}L${x} ${top}L${x + w} ${base}L${x} ${base + 5}Z" fill="url(#${id}-ice)" stroke="#5fa8d6" stroke-width="1.6" stroke-linejoin="round"/><path d="M${x} ${top + 3}L${x} ${base + 2}" stroke="#fff" stroke-width="1.2" opacity="0.8"/>`;
  return defs(lin(`${id}-ice`, [[0, '#ffffff'], [0.5, '#c4ecff'], [1, '#7fc8f0']], 0, 0, 1, 1)) +
    spike(116, 36, 6, 62) + spike(184, 36, 6, 62) + spike(128, 26, 7, 56) + spike(172, 26, 7, 56) + spike(139, 18, 7, 53) + spike(161, 18, 7, 53) + spike(150, 6, 9, 52) +
    `<path d="M108 64Q150 44 192 64L190 70Q150 51 110 70Z" fill="url(#${id}-ice)" stroke="#5fa8d6" stroke-width="1.8" stroke-linejoin="round"/>` +
    snowflake(150, 44, 6, '#ffffff', 1.6) + roundGem(150, 44, 2.2, '#9fe7ff') +
    [124, 137, 163, 176].map((x) => roundGem(x, n(64 - 80 * ((x - 108) / 84) * (1 - (x - 108) / 84) * 0.5 + 3), 1.8, '#d9f6ff')).join('') +
    twinkles([[150, 6, 4], [116, 34, 3], [184, 34, 3], [200, 52, 3.5]]);
});

hat('hat-sun', 'Flower Sun Hat', (id) => {
  let straw = '';
  for (let i = 0; i < 7; i++) straw += `M${70 + i * 2} ${54 + i * 3}Q150 ${66 + i * 4} ${230 - i * 2} ${54 + i * 3}`;
  return defs(lin(`${id}-st`, [[0, '#fbe3a6'], [1, '#e9bd6a']]), rad(`${id}-cr`, [[0, '#fff0c4'], [1, '#e7b964']], 0.4, 0.3, 0.8)) +
    `<path d="M58 60C64 46 98 38 150 38C202 38 236 46 242 60C246 72 228 84 206 82C188 86 170 80 150 82C130 80 112 86 94 82C72 84 54 72 58 60Z" fill="url(#${id}-st)" stroke="#bd8c3c" stroke-width="2"/>` +
    `<path d="${straw}" stroke="#d6a24f" stroke-width="1" fill="none" opacity="0.45"/>` +
    `<path d="M110 56C108 22 192 22 190 56Q150 64 110 56Z" fill="url(#${id}-cr)" stroke="#bd8c3c" stroke-width="2"/>` +
    `<path d="M110 50Q150 58 190 50L190 58Q150 66 110 58Z" fill="#ff8fc0" stroke="#d65a93" stroke-width="1.5"/>` +
    leaf(172, 60, 14, 20, '#6fcf8f') + leaf(198, 50, 14, -30, '#6fcf8f') +
    flower(186, 52, 15, '#ff6fa8', '#ffd84a', 6) + flower(166, 46, 7, '#ffffff', '#ffd84a') +
    twinkles([[128, 34, 3.5], [214, 70, 3.5]]);
});

hat('hat-cowgirl', 'Sparkly Cowgirl Hat', (id) => {
  const crown = 'M114 58C110 34 120 14 136 18Q150 28 164 18C180 14 190 34 186 58Z';
  const brim = 'M64 44C76 66 110 62 150 62C190 62 224 66 236 44C234 70 206 84 150 84C94 84 66 70 64 44Z';
  return defs(vol(`${id}-c`, '#ff6fb5', 0.25), lin(`${id}-b`, [[0, '#ff8cc6'], [1, '#e0458f']]), clip(`${id}-cc`, crown), clip(`${id}-bc`, brim)) +
    `<path d="${crown}" fill="url(#${id}-c)" stroke="#b8326f" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M150 26Q146 40 150 52" stroke="#b8326f" stroke-width="1.5" fill="none" opacity="0.5"/>` +
    glitter(61, 40, [112, 16, 76, 42], ['#ffffff', '#ffe0f0'], 0.5, 1.3, `${id}-cc`) +
    `<path d="M113 48Q150 56 187 48L188 59Q150 67 112 59Z" fill="#ffffff" stroke="#e7a8c8" stroke-width="1.4"/>` +
    `<polygon points="${starPts(150, 55, 6.5, 2.8)}" fill="#ffe066" stroke="#d6a000" stroke-width="1"/>` +
    `<path d="${brim}" fill="url(#${id}-b)" stroke="#b8326f" stroke-width="2" stroke-linejoin="round"/>` +
    glitter(62, 40, [64, 44, 172, 40], ['#ffffff', '#ffe0f0'], 0.5, 1.3, `${id}-bc`) +
    `<path d="M80 62Q110 74 150 74Q190 74 220 62" stroke="#ffc2e0" stroke-width="2" fill="none" stroke-dasharray="4 3"/>` +
    twinkles([[126, 28, 3.5], [178, 32, 3], [76, 52, 3.5], [226, 54, 3.5]]);
});

hat('hat-flower-crown', 'Flower Crown', (id) => {
  const P0 = [104, 72], P1 = [112, 30], P2 = [188, 30], P3 = [196, 72];
  const cols = ['#ff7fb3', '#ffd84a', '#b78cff', '#ffffff', '#ff9f6b', '#7fd0ff'];
  let s = `<path d="M104 72C112 30 188 30 196 72" stroke="#4fa86e" stroke-width="3.5" fill="none"/>`;
  for (let i = 0; i <= 10; i++) { const [x, y] = bez(P0, P1, P2, P3, i / 10); s += leaf(x, y - 2, 10, n(i * 18 - 90 + 45), '#6fcf8f'); }
  for (let i = 0; i <= 8; i++) {
    const [x, y] = bez(P0, P1, P2, P3, 0.04 + i * 0.115);
    s += i % 3 === 1 ? rose(n(x), n(y), 5.6, '#ff5f9e') : flower(x, y, i === 4 ? 9 : 7, cols[i % cols.length], i % 2 ? '#ffffff' : '#ffb02e');
  }
  return s + twinkles([[150, 28, 3], [120, 44, 2.6], [182, 44, 2.6]]);
});

hat('hat-bow', 'Big Bow Headband', (id) =>
  defs(lin(`${id}-b`, [[0, '#ff9fd0'], [1, '#ff4fa3']])) +
  `<path d="M103 84C102 40 198 40 197 84" stroke="#c0256f" stroke-width="9" fill="none" stroke-linecap="round"/>` +
  `<path d="M103 84C102 40 198 40 197 84" stroke="#ff6fb5" stroke-width="6" fill="none" stroke-linecap="round"/>` +
  `<g transform="translate(120 44) rotate(-18)" stroke="#c0256f" stroke-width="2" stroke-linejoin="round">` +
  `<path d="M0 0C-10 -20 -36 -24 -36 -4C-36 16 -10 12 0 0Z" fill="url(#${id}-b)"/><path d="M0 0C10 -20 36 -24 36 -4C36 16 10 12 0 0Z" fill="url(#${id}-b)"/>` +
  `<path d="M-3 3L-12 24L-5 22L-2 27ZM3 3L12 24L5 22L2 27Z" fill="#ff6fb5"/>` +
  `<circle cx="-20" cy="-6" r="3" fill="#fff" stroke="none"/><circle cx="-28" cy="-12" r="2" fill="#fff" stroke="none"/><circle cx="20" cy="-6" r="3" fill="#fff" stroke="none"/><circle cx="27" cy="-13" r="2" fill="#fff" stroke="none"/><circle cx="-12" cy="2" r="2" fill="#fff" stroke="none"/><circle cx="12" cy="2" r="2" fill="#fff" stroke="none"/>` +
  `<ellipse cx="0" cy="0" rx="7" ry="8" fill="#ff8cc6"/><path d="M-26 -12Q-18 -18 -10 -12" stroke="#fff" stroke-width="2" fill="none" opacity="0.7"/></g>` +
  twinkles([[158, 40, 3.5], [96, 40, 3]]));

hat('hat-princess-cone', 'Princess Cone Hat', (id) => {
  const cone = 'M150 4L184 58Q150 68 116 58Z';
  return defs(lin(`${id}-c`, [[0, '#ffc2df'], [0.5, '#ff9fcc'], [1, '#e86aa8']], 0, 0, 1, 0),
    lin(`${id}-v`, [[0, '#ffffff', 0.85], [1, '#ffd9ef', 0.35]]), clip(`${id}-cc`, cone)) +
    `<path d="M152 6C190 40 232 80 230 160C218 172 206 168 200 156C206 110 190 76 170 48Z" fill="url(#${id}-v)" stroke="#f3b6d4" stroke-width="1.4"/>` +
    `<path d="M160 20C190 60 214 100 214 150" stroke="#fff" stroke-width="2" fill="none" opacity="0.6"/>` +
    `<path d="${cone}" fill="url(#${id}-c)" stroke="#c4467f" stroke-width="2" stroke-linejoin="round"/>` +
    `<g clip-path="url(#${id}-cc)"><path d="M120 50L170 24M118 36L162 12M128 60L178 34M136 66L182 46" stroke="#ffe066" stroke-width="2.4" opacity="0.85"/>` +
    [[150, 22], [144, 36], [160, 40], [134, 50], [170, 54], [150, 50]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#fff"/>`).join('') + `</g>` +
    `<path d="M114 54Q150 66 186 54L188 62Q150 74 112 62Z" fill="url(#${id}-g)" stroke="#b07a0c" stroke-width="1.6"/>` +
    defs(goldGrad(`${id}-g`)) +
    gem(150, 64, 4.5, '#b78cff') + roundGem(132, 61, 2.3, '#ff6fa8') + roundGem(168, 61, 2.3, '#ff6fa8') +
    `<circle cx="150" cy="5" r="3.5" fill="#ffe066" stroke="#c49a00" stroke-width="1"/>` +
    twinkles([[136, 18, 3.5], [222, 120, 4], [206, 80, 3]]);
});

/* ============================== sunglasses ============================== */

const GLASSES = [];
const glasses = (id, name, build) => GLASSES.push({ id, category: 'glasses', name, svg: build(id) });
const temples = (c, y = 92, xl = 108, xr = 192) => `<path d="M${xl} ${y}L102 ${y - 3}M${xr} ${y}L198 ${y - 3}" stroke="${c}" stroke-width="3.2" stroke-linecap="round"/>`;
const shine = (x, y, s = 1) => `<path d="M${x} ${y}q${4 * s} -5 ${9 * s} -5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.75"/><circle cx="${x + 1}" cy="${y + 5}" r="1.4" fill="#fff" opacity="0.7"/>`;

glasses('glasses-heart', 'Heart Shades', (id) =>
  defs(lin(`${id}-l`, [[0, '#ff7aa8'], [1, '#c2185b']])) + temples('#d81b60', 90, 112, 188) +
  `<path d="${heartD(130, 96, 18)}" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#e91e63" stroke-width="3.2" stroke-linejoin="round"/>` +
  `<path d="${heartD(170, 96, 18)}" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#e91e63" stroke-width="3.2" stroke-linejoin="round"/>` +
  `<path d="M146 92Q150 87 154 92" stroke="#e91e63" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  shine(119, 92) + shine(159, 92));

glasses('glasses-star', 'Star Shades', (id) =>
  defs(lin(`${id}-l`, [[0, '#ffb347'], [1, '#ff5e8a']])) + temples('#f5a400', 90, 114, 186) +
  `<polygon points="${starPts(130, 97, 23, 11.5)}" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#ffc400" stroke-width="3.2" stroke-linejoin="round"/>` +
  `<polygon points="${starPts(170, 97, 23, 11.5)}" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#ffc400" stroke-width="3.2" stroke-linejoin="round"/>` +
  `<path d="M144 92Q150 88 156 92" stroke="#ffc400" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  shine(124, 94, 0.8) + shine(164, 94, 0.8));

glasses('glasses-round', 'Round Retro Shades', (id) =>
  defs(rad(`${id}-l`, [[0, '#a8764a'], [1, '#4a2a17']], 0.4, 0.35, 0.7)) + temples('#c99a2e', 92, 112, 188) +
  `<circle cx="130" cy="96" r="17" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#d6a636" stroke-width="3"/>` +
  `<circle cx="170" cy="96" r="17" fill="url(#${id}-l)" fill-opacity="0.9" stroke="#d6a636" stroke-width="3"/>` +
  `<path d="M146 92Q150 88 154 92" stroke="#d6a636" stroke-width="2.6" fill="none"/>` +
  shine(121, 92) + shine(161, 92));

glasses('glasses-cat-eye', 'Cat-Eye Shades', (id) => {
  const lens = (s) => {
    const x = (dx) => 150 + s * dx;
    return `M${x(6)} 92C${x(8)} 106 ${x(22)} 110 ${x(32)} 108C${x(42)} 106 ${x(48)} 96 ${x(46)} 86C${x(40)} 84 ${x(30)} 84 ${x(20)} 86C${x(12)} 86 ${x(6)} 86 ${x(6)} 92Z`;
  };
  return defs(lin(`${id}-l`, [[0, '#7a4fb5'], [1, '#2c1a4f']])) + temples('#ff4fa0', 87, 104, 196) +
    `<path d="${lens(-1)}" fill="url(#${id}-l)" fill-opacity="0.88" stroke="#ff4fa0" stroke-width="3.4" stroke-linejoin="round"/>` +
    `<path d="${lens(1)}" fill="url(#${id}-l)" fill-opacity="0.88" stroke="#ff4fa0" stroke-width="3.4" stroke-linejoin="round"/>` +
    `<path d="M104 86L98 78L110 83ZM196 86L202 78L190 83Z" fill="#ff4fa0" stroke="#ff4fa0" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M144 90Q150 87 156 90" stroke="#ff4fa0" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    [[104, 84], [112, 86], [196, 84], [188, 86]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="#fff"/>`).join('') +
    shine(120, 94) + shine(160, 94);
});

glasses('glasses-rainbow', 'Rainbow Visor Shades', (id) =>
  defs(lin(`${id}-l`, [[0, '#ff6b8f'], [0.2, '#ffaa55'], [0.4, '#ffe066'], [0.6, '#5fdc9b'], [0.8, '#6fb6ff'], [1, '#b78cff']], 0, 0, 1, 0)) +
  temples('#ffffff', 90, 108, 192) + temples('#d9c7ef', 90, 108, 192).replace('3.2', '1') +
  `<path d="M106 86Q150 76 194 86C196 98 190 110 176 112C164 113 158 106 150 102C142 106 136 113 124 112C110 110 104 98 106 86Z" fill="url(#${id}-l)" fill-opacity="0.85" stroke="#ffffff" stroke-width="3.4" stroke-linejoin="round"/>` +
  `<path d="M106 86Q150 76 194 86C196 98 190 110 176 112C164 113 158 106 150 102C142 106 136 113 124 112C110 110 104 98 106 86Z" fill="none" stroke="#c9a9e6" stroke-width="1" stroke-linejoin="round"/>` +
  `<path d="M112 90Q150 82 188 90" stroke="#fff" stroke-width="2.4" fill="none" opacity="0.7" stroke-linecap="round"/>` + twinkle(182, 99, 3.5));

glasses('glasses-butterfly', 'Butterfly Shades', (id) => {
  const wing = (s) => {
    const x = (dx) => 150 + s * dx;
    return `M${x(5)} 94C${x(10)} 80 ${x(30)} 72 ${x(42)} 78C${x(50)} 84 ${x(44)} 96 ${x(34)} 98C${x(42)} 102 ${x(40)} 114 ${x(28)} 114C${x(18)} 114 ${x(8)} 106 ${x(5)} 94Z`;
  };
  return defs(lin(`${id}-l`, [[0, '#c78cff'], [1, '#5b8cff']], 0, 0, 1, 1)) + temples('#9b5de5', 88, 106, 194) +
    `<path d="${wing(-1)}" fill="url(#${id}-l)" fill-opacity="0.88" stroke="#9b5de5" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="${wing(1)}" fill="url(#${id}-l)" fill-opacity="0.88" stroke="#9b5de5" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M116 98Q126 98 134 96M184 98Q174 98 166 96" stroke="#9b5de5" stroke-width="1.6" fill="none" opacity="0.8"/>` +
    `<path d="M147 90Q144 80 138 76M153 90Q156 80 162 76" stroke="#9b5de5" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="138" cy="76" r="2.4" fill="#ff6fb5"/><circle cx="162" cy="76" r="2.4" fill="#ff6fb5"/>` +
    `<ellipse cx="150" cy="94" rx="3.4" ry="6" fill="#9b5de5"/>` +
    [[120, 86], [180, 86], [124, 108], [176, 108]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#fff" opacity="0.85"/>`).join('') +
    shine(124, 88, 0.8) + shine(164, 88, 0.8);
});

/* ============================== necklaces ============================== */

const NECKLACES = [];
const necklace = (id, name, build) => NECKLACES.push({ id, category: 'necklaces', name, svg: build(id) });
// left half of the chain from the neck down to the centre; right half is mirrored
const CH = [[140, 158], [126, 170], [130, 198], [150, 200]];
const chainPoints = (count, curve = CH) => {
  const pts = [];
  for (let i = 0; i <= count; i++) pts.push(bez(...curve, i / count));
  const right = pts.slice(0, -1).reverse().map(([x, y]) => [300 - x, y]);
  return pts.concat(right);
};
const CHAIN_D = (c = CH) => `M${c[0][0]} ${c[0][1]}C${c[1][0]} ${c[1][1]} ${c[2][0]} ${c[2][1]} ${c[3][0]} ${c[3][1]}C${300 - c[2][0]} ${c[2][1]} ${300 - c[1][0]} ${c[1][1]} ${300 - c[0][0]} ${c[0][1]}`;

necklace('necklace-pearls', 'Pearl Necklace', (id) => {
  const outer = [[140, 158], [120, 176], [126, 214], [150, 216]];
  return defs(rad(`${id}-p`, [[0, '#ffffff'], [0.7, '#f6eee9'], [1, '#d9c6c0']], 0.35, 0.3, 0.7)) +
    chainPoints(9).map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="3.4" fill="url(#${id}-p)" stroke="#c8b2ad" stroke-width="0.7"/>`).join('') +
    chainPoints(11, outer).map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="3.6" fill="url(#${id}-p)" stroke="#c8b2ad" stroke-width="0.7"/>`).join('') +
    `<ellipse cx="150" cy="226" rx="5" ry="6.4" fill="url(#${id}-p)" stroke="#c8b2ad" stroke-width="0.8"/>` + twinkle(155, 222, 3);
});

necklace('necklace-heart-locket', 'Heart Locket', (id) =>
  defs(goldGrad(`${id}-g`)) +
  `<path d="${CHAIN_D()}" stroke="#c4900f" stroke-width="2.6" fill="none"/><path d="${CHAIN_D()}" stroke="#ffe27a" stroke-width="1.6" fill="none" stroke-dasharray="2.2 1.6"/>` +
  `<circle cx="150" cy="201" r="2.4" fill="none" stroke="#c4900f" stroke-width="1.6"/>` +
  `<path d="${heartD(150, 213, 11)}" fill="url(#${id}-g)" stroke="#b07a0c" stroke-width="1.8"/>` +
  `<path d="${heartD(150, 213.5, 7)}" fill="none" stroke="#fff3b0" stroke-width="1" opacity="0.8"/>` +
  roundGem(150, 213, 2.6, '#ff4f8f') + twinkle(158, 206, 3.2));

necklace('necklace-rainbow-beads', 'Rainbow Beads', (id) => {
  const cols = ['#ff6b8f', '#ffaa55', '#ffe066', '#5fdc9b', '#6fb6ff', '#b78cff'];
  const pts = chainPoints(8, [[140, 158], [122, 174], [128, 206], [150, 207]]);
  return `<path d="${CHAIN_D([[140, 158], [122, 174], [128, 206], [150, 207]])}" stroke="#ffffff" stroke-width="1.2" fill="none"/>` +
    pts.map(([x, y], i) => `<circle cx="${n(x)}" cy="${n(y)}" r="4.3" fill="${cols[i % 6]}" stroke="${dark(cols[i % 6], 0.25)}" stroke-width="0.9"/><circle cx="${n(x - 1.4)}" cy="${n(y - 1.4)}" r="1.3" fill="#fff" opacity="0.8"/>`).join('') +
    `<polygon points="${starPts(150, 218, 8, 3.6)}" fill="#ffe066" stroke="#d6a000" stroke-width="1.3" stroke-linejoin="round"/>`;
});

necklace('necklace-snowflake', 'Snowflake Pendant', (id) =>
  `<path d="${CHAIN_D()}" stroke="#9fb8cc" stroke-width="2.2" fill="none"/><path d="${CHAIN_D()}" stroke="#ffffff" stroke-width="1.2" fill="none" stroke-dasharray="2 1.6"/>` +
  `<circle cx="150" cy="202" r="2.2" fill="none" stroke="#9fb8cc" stroke-width="1.4"/>` +
  snowflake(150, 216, 12, '#5fa8d6', 4.2) + snowflake(150, 216, 12, '#e9f8ff', 2.2) + roundGem(150, 216, 3.2, '#7fd8ff') + twinkle(162, 206, 3.4));

necklace('necklace-shells', 'Seashell Necklace', (id) => {
  const pts = chainPoints(8);
  const shell = (x, y, c) => `<path d="M${n(x)} ${n(y + 5)}L${n(x - 5)} ${n(y - 2)}Q${n(x)} ${n(y - 7)} ${n(x + 5)} ${n(y - 2)}Z" fill="${c}" stroke="${dark(c, 0.3)}" stroke-width="0.9" stroke-linejoin="round"/><path d="M${n(x)} ${n(y + 4)}L${n(x)} ${n(y - 4)}M${n(x)} ${n(y + 4)}L${n(x - 2.5)} ${n(y - 3)}M${n(x)} ${n(y + 4)}L${n(x + 2.5)} ${n(y - 3)}" stroke="${dark(c, 0.3)}" stroke-width="0.6" opacity="0.7"/>`;
  return `<path d="${CHAIN_D()}" stroke="#b08a5a" stroke-width="1.6" fill="none"/>` +
    pts.map(([x, y], i) => (i % 2 ? shell(x, y, i % 4 === 1 ? '#ffd1e0' : '#fff1d6') : `<circle cx="${n(x)}" cy="${n(y)}" r="3" fill="#4fd1c5" stroke="#2a9d93" stroke-width="0.8"/>`)).join('') +
    `<polygon points="${starPts(150, 214, 11, 5)}" fill="#ffad6b" stroke="#d9733a" stroke-width="1.5" stroke-linejoin="round"/>` +
    [0, 1, 2, 3, 4].map((i) => { const a = (-90 + i * 72) * Math.PI / 180; return `<circle cx="${n(150 + Math.cos(a) * 5.5)}" cy="${n(214 + Math.sin(a) * 5.5)}" r="0.9" fill="#fff"/>`; }).join('');
});

necklace('necklace-choker', 'Sparkly Choker', (id) =>
  defs(lin(`${id}-b`, [[0, '#d06cff'], [1, '#8a2be2']])) +
  `<path d="M139.5 148Q150 153 160.5 148L160.5 156Q150 161 139.5 156Z" fill="url(#${id}-b)" stroke="#5e1a9e" stroke-width="1.4" stroke-linejoin="round"/>` +
  [142.5, 146.5, 153.5, 157.5].map((x) => `<circle cx="${x}" cy="${n(152.5 + 2 * (1 - ((x - 150) / 10.5) ** 2))}" r="1.3" fill="#fff"/>`).join('') +
  gem(150, 155, 3.6, '#ff6fd8') +
  `<path d="M150 158.6V163" stroke="#d6a636" stroke-width="1.4"/>` +
  `<path d="${heartD(150, 168, 5.5)}" fill="#ff4fa0" stroke="#b5146a" stroke-width="1.2"/>` + twinkle(157, 162, 2.6) + twinkle(140, 145, 2.4));

/* ============================== shoes ============================== */

const SHOES = [];
const shoes = (id, name, build) => SHOES.push({ id, category: 'shoes', name, svg: build(id) });
const FEET = [125, 175];
// basic closed toe shape that fully covers the doll's foot
const toe = (x, top = 556, w = 17) => `M${x - w + 1} ${top + 4}Q${x} ${top - 4} ${x + w - 1} ${top + 4}C${x + w + 2} ${top + 11} ${x + w + 2} ${top + 18} ${x + w - 1} 580Q${x} 587 ${x - w + 1} 580C${x - w - 2} ${top + 18} ${x - w - 2} ${top + 11} ${x - w + 1} ${top + 4}Z`;

shoes('shoes-glass-slippers', 'Glass Slippers', (id) =>
  defs(lin(`${id}-g`, [[0, '#ffffff'], [0.5, '#d9f3ff'], [1, '#9fd8f5']], 0, 0, 1, 1)) +
  FEET.map((x) => `<path d="${toe(x, 558)}" fill="url(#${id}-g)" fill-opacity="0.95" stroke="#6fb3dc" stroke-width="2"/>` +
    `<path d="M${x - 13} 566Q${x} 561 ${x + 13} 566" stroke="#fff" stroke-width="2.4" fill="none" opacity="0.9"/>` +
    `<path d="M${x - 8} 572L${x - 4} 578M${x + 4} 570L${x + 8} 576" stroke="#fff" stroke-width="1.6" opacity="0.8" stroke-linecap="round"/>` +
    gem(x, 562, 3.6, '#bfefff') + twinkle(x + 10, 572, 3.4)).join(''));

shoes('shoes-pink-heels', 'Pink Party Heels', (id) =>
  defs(lin(`${id}-g`, [[0, '#ff9fd0'], [1, '#e0277f']])) +
  FEET.map((x, i) => `<path d="M${x + (i ? 11 : -11)} 572L${x + (i ? 15 : -15)} 572L${x + (i ? 14 : -14)} 590L${x + (i ? 11 : -11)} 590Z" fill="#c01d6b" stroke="#8a0f4c" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M${x - 16} 562Q${x} 556 ${x + 16} 562C${x + 19} 569 ${x + 17} 577 ${x + 10} 581Q${x} 587 ${x - 10} 581C${x - 17} 577 ${x - 19} 569 ${x - 16} 562Z" fill="url(#${id}-g)" stroke="#a3135c" stroke-width="2"/>` +
    `<path d="M${x - 12} 563Q${x} 559 ${x + 12} 563" stroke="#ffd1e8" stroke-width="1.6" fill="none"/>` +
    bow(x, 566, 0.34, '#ffd1e8') + `<path d="M${x - 11} 574Q${x - 7} 571 ${x - 3} 572" stroke="#fff" stroke-width="1.6" fill="none" opacity="0.7" stroke-linecap="round"/>` + twinkle(x + 9, 575, 2.6)).join(''));

shoes('shoes-sparkle-sneakers', 'Sparkly Sneakers', (id) =>
  defs(lin(`${id}-g`, [[0, '#ffffff'], [1, '#f0e4ff']])) +
  FEET.map((x, i) => `<path d="M${x - 16} 556Q${x} 545 ${x + 16} 556C${x + 19} 566 ${x + 19} 574 ${x + 17} 578L${x - 17} 578C${x - 19} 574 ${x - 19} 566 ${x - 16} 556Z" fill="url(#${id}-g)" stroke="#a58bd0" stroke-width="2"/>` +
    `<path d="M${x - 18} 576L${x + 18} 576Q${x + 19} 584 ${x + 14} 585L${x - 14} 585Q${x - 19} 584 ${x - 18} 576Z" fill="#ff6fb5" stroke="#c0256f" stroke-width="1.6"/>` +
    `<path d="M${x - 16} 581H${x + 16}" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<path d="M${x - 6} 553L${x + 6} 557M${x + 6} 553L${x - 6} 557M${x - 7} 559L${x + 7} 563M${x + 7} 559L${x - 7} 563" stroke="#ff6fb5" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M${x - 16} 568Q${x - 8} 564 ${x - 2} 570Q${x + 6} 576 ${x + 16} 568" stroke="#8fd3ff" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    glitter(70 + i, 10, [x - 15, 564, 30, 10], ['#ffd84a', '#ff9fd0', '#8fd3ff'], 0.6, 1.3) + twinkle(x + (i ? 11 : -11), 560, 3)).join(''));

shoes('shoes-cowgirl-boots', 'Cowgirl Boots', (id) =>
  defs(vol(`${id}-g`, '#c97a4a', 0.3)) +
  FEET.map((x) => `<path d="M${x - 14} 500L${x - 6} 506L${x} 500L${x + 6} 506L${x + 14} 500L${x + 13} 556C${x + 19} 562 ${x + 20} 572 ${x + 17} 580Q${x} 587 ${x - 17} 580C${x - 20} 572 ${x - 19} 562 ${x - 13} 556Z" fill="url(#${id}-g)" stroke="#7a3f1d" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M${x - 10} 512Q${x} 530 ${x - 9} 548M${x + 10} 512Q${x} 530 ${x + 9} 548" stroke="#ffd7a8" stroke-width="1.4" fill="none" stroke-dasharray="3 2"/>` +
    `<polygon points="${starPts(x, 528, 6, 2.6)}" fill="#ff6fb5" stroke="#b5146a" stroke-width="1"/>` +
    `<path d="M${x - 17} 576Q${x} 583 ${x + 17} 576L${x + 17} 580Q${x} 587 ${x - 17} 580Z" fill="#6b3416"/>` +
    `<path d="M${x - 9} 564Q${x} 559 ${x + 9} 564" stroke="#ffd7a8" stroke-width="1.4" fill="none"/>`).join(''));

shoes('shoes-ballet-ribbons', 'Ribbon Ballet Flats', (id) =>
  defs(lin(`${id}-g`, [[0, '#ffe0ee'], [1, '#ff9fc8']])) +
  FEET.map((x) => `<path d="M${x - 8} 552L${x + 7} 532L${x - 6} 516L${x + 5} 500M${x + 8} 552L${x - 7} 532L${x + 6} 516L${x - 5} 500" stroke="#ff7fb3" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${toe(x, 558)}" fill="url(#${id}-g)" stroke="#e0679e" stroke-width="2"/>` +
    `<path d="M${x - 12} 564Q${x} 559 ${x + 12} 564" stroke="#fff" stroke-width="1.6" fill="none" opacity="0.8"/>` + bow(x, 559, 0.28, '#ff7fb3')).join(''));

shoes('shoes-rain-boots', 'Sunny Rain Boots', (id) =>
  defs(vol(`${id}-g`, '#ffd23f', 0.25)) +
  FEET.map((x, i) => `<path d="M${x - 15} 506Q${x} 500 ${x + 15} 506L${x + 14} 556C${x + 20} 562 ${x + 20} 572 ${x + 18} 578L${x - 18} 578C${x - 20} 572 ${x - 20} 562 ${x - 14} 556Z" fill="url(#${id}-g)" stroke="#c4900f" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M${x - 15} 506Q${x} 500 ${x + 15} 506L${x + 15} 512Q${x} 506 ${x - 15} 512Z" fill="#ffe680" stroke="#c4900f" stroke-width="1.4"/>` +
    `<path d="M${x - 19} 576L${x + 19} 576L${x + 18} 583Q${x} 587 ${x - 18} 583Z" fill="#4fa3ff" stroke="#2a6fc0" stroke-width="1.6"/>` +
    [[-6, 524], [6, 538], [-5, 550], [7, 520]].map(([dx, y]) => `<circle cx="${x + dx}" cy="${y}" r="2.6" fill="#fff" opacity="0.9"/>`).join('') +
    `<path d="M${x + (i ? 9 : -9)} 514V550" stroke="#fff6c8" stroke-width="3" opacity="0.6" stroke-linecap="round"/>`).join(''));

shoes('shoes-ice-skates', 'Ice Skates', (id) =>
  defs(lin(`${id}-g`, [[0, '#ffffff'], [1, '#e6eaf5']]), lin(`${id}-b`, [[0, '#f4f7fb'], [1, '#9aa6b8']])) +
  FEET.map((x) => `<path d="M${x - 13} 512Q${x} 506 ${x + 13} 512L${x + 13} 556C${x + 19} 562 ${x + 19} 570 ${x + 17} 576L${x - 17} 576C${x - 19} 570 ${x - 19} 562 ${x - 13} 556Z" fill="url(#${id}-g)" stroke="#a9b4c8" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M${x - 13} 512Q${x} 506 ${x + 13} 512L${x + 13} 518Q${x} 512 ${x - 13} 518Z" fill="#ffc2dc" stroke="#e0679e" stroke-width="1.2"/>` +
    `<path d="M${x - 6} 524L${x + 6} 530M${x + 6} 524L${x - 6} 530M${x - 6} 534L${x + 6} 540M${x + 6} 534L${x - 6} 540M${x - 6} 544L${x + 6} 550M${x + 6} 544L${x - 6} 550" stroke="#ff7fb3" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M${x - 10} 576V582M${x + 10} 576V582" stroke="#9aa6b8" stroke-width="3"/>` +
    `<path d="M${x - 19} 582L${x + 16} 582Q${x + 22} 582 ${x + 20} 588L${x - 19} 588Z" fill="url(#${id}-b)" stroke="#6f7c92" stroke-width="1.2"/>` +
    twinkle(x + 14, 585, 2.6)).join(''));

/* ============================== bags ============================== */

const BAGS = [];
const bag = (id, name, build) => BAGS.push({ id, category: 'bags', name, svg: build(id) });
bag('bag-heart-purse', 'Heart Purse', (id) =>
  defs(lin(`${id}-g`, [[0, '#ff7aa8'], [1, '#d81b60']], 0, 0, 1, 1)) +
  `<path d="M200 362Q202 340 209 337M224 362Q222 340 215 337" stroke="#d6a636" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
  `<path d="${heartD(212, 374, 21)}" fill="url(#${id}-g)" stroke="#a3135c" stroke-width="2.2"/>` +
  `<path d="M197 366Q200 358 207 358" stroke="#fff" stroke-width="2.4" fill="none" opacity="0.7" stroke-linecap="round"/>` +
  `<path d="M206 366Q212 362 218 366" stroke="#ffe27a" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="212" cy="367" r="2.6" fill="#ffe27a" stroke="#c4900f" stroke-width="0.8"/>` +
  twinkle(224, 380, 3.4));

bag('bag-star-clutch', 'Star Clutch', (id) =>
  defs(lin(`${id}-g`, [[0, '#fff08a'], [1, '#ffb703']], 0, 0, 1, 1)) +
  `<polygon points="${starPts(212, 368, 28, 13.5)}" fill="url(#${id}-g)" stroke="#c48600" stroke-width="2.2" stroke-linejoin="round"/>` +
  `<polygon points="${starPts(212, 369, 16, 7.6)}" fill="none" stroke="#fff6c4" stroke-width="1.4" stroke-dasharray="2.5 2"/>` +
  glitter(81, 16, [196, 354, 32, 26], ['#ffffff', '#ff9fd0'], 0.6, 1.3) + roundGem(212, 370, 3, '#ff6fb5') +
twinkle(234, 354, 3.4));

bag('bag-mini-backpack', 'Mini Backpack', (id) =>
  defs(lin(`${id}-g`, [[0, '#b99cff'], [1, '#7a52d6']], 0, 0, 1, 1)) +
  `<path d="M205 346Q205 334 212 334Q219 334 219 346" stroke="#5e3aa8" stroke-width="4" fill="none"/>` +
  `<rect x="191" y="340" width="42" height="50" rx="14" fill="url(#${id}-g)" stroke="#5e3aa8" stroke-width="2.2"/>` +
  `<path d="M191 356Q212 350 233 356" stroke="#5e3aa8" stroke-width="1.8" fill="none"/><path d="M193 355Q212 349 231 355" stroke="#ffe066" stroke-width="1.4" fill="none" stroke-dasharray="2 2"/>` +
  `<rect x="199" y="362" width="26" height="20" rx="7" fill="#ff9fd0" stroke="#c0256f" stroke-width="1.6"/>` +
  `<path d="${heartD(212, 372, 5)}" fill="#ffffff"/>` +
  `<path d="M196 348Q198 344 204 343" stroke="#fff" stroke-width="2" fill="none" opacity="0.6" stroke-linecap="round"/>`);

bag('bag-shell-purse', 'Seashell Purse', (id) => {
  const pearls = [];
  for (let i = 0; i <= 5; i++) { const t = i / 5; pearls.push([n(197 + 10 * t), n(356 - 18 * t)], [n(227 - 10 * t), n(356 - 18 * t)]); }
  let ribs = '';
  for (let i = -3; i <= 3; i++) ribs += `M212 390L${212 + i * 7} ${358 + Math.abs(i) * 2.2}`;
  return defs(rad(`${id}-g`, [[0, '#fbf0ff'], [0.6, '#e2c4ff'], [1, '#b48be6']], 0.5, 0.95, 0.9)) +
    pearls.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#fffaf4" stroke="#d6c3c0" stroke-width="0.6"/>`).join('') +
    `<path d="M212 392C186 390 184 364 194 356Q202 348 212 354Q222 348 230 356C240 364 238 390 212 392Z" fill="url(#${id}-g)" stroke="#8a5cc2" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="${ribs}" stroke="#9a6fd0" stroke-width="1.3" fill="none" opacity="0.65"/>` +
    `<path d="M200 390Q212 396 224 390" stroke="#8a5cc2" stroke-width="2" fill="none"/><circle cx="212" cy="394" r="3" fill="#fffaf4" stroke="#d6c3c0" stroke-width="0.7"/>` +
    `<ellipse cx="201" cy="364" rx="4" ry="2.4" fill="#fff" opacity="0.7"/>` + twinkle(232, 372, 3.4);
});

bag('bag-flower-basket', 'Flower Basket', (id) => {
  let weave = '';
  for (let y = 368; y < 396; y += 6) weave += `M192 ${y}Q212 ${y + 3} 232 ${y}`;
  for (let x = 196; x < 230; x += 7) weave += `M${x} 364L${x + 1} 396`;
  return defs(lin(`${id}-g`, [[0, '#f1c27d'], [1, '#c68a3e']])) +
    `<path d="M192 364C192 332 232 332 232 364" stroke="#a8692b" stroke-width="5" fill="none"/><path d="M192 364C192 332 232 332 232 364" stroke="#e8b46a" stroke-width="2.4" fill="none"/>` +
    flower(198, 360, 8, '#ff7fb3', '#ffd84a') + flower(214, 356, 9, '#ffffff', '#ffb02e', 6) + flower(229, 361, 8, '#b78cff', '#ffe066') + leaf(205, 364, 10, -20, '#6fcf8f') + leaf(222, 364, 10, 20, '#6fcf8f') +
    `<path d="M188 364L236 364L230 398Q212 402 194 398Z" fill="url(#${id}-g)" stroke="#a8692b" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="${weave}" stroke="#a8692b" stroke-width="1.1" fill="none" opacity="0.55"/>` +
    `<path d="M187 364L237 364" stroke="#a8692b" stroke-width="5" stroke-linecap="round"/><path d="M188 364L236 364" stroke="#ffc2dc" stroke-width="2.6" stroke-linecap="round"/>` +
    bow(212, 368, 0.32, '#ff7fb3')
});

/* ============================== category icons (0 0 100 100) ============================== */

const icon = (id, body) => body;
export const CATEGORIES = [
  {
    id: 'dresses', label: 'Dresses', color: '#ff5fa2',
    icon: defs(lin('cat-dresses-g', [[0, '#ff9fcb'], [1, '#ff3f92']])) +
      `<path d="M38 14L46 22Q50 25 54 22L62 14L66 18L62 36L82 86Q50 96 18 86L38 36L34 18Z" fill="url(#cat-dresses-g)" stroke="#c2186b" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M38 38Q50 42 62 38" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>` + twinkle(42, 60, 5) + twinkle(60, 72, 4) + `<circle cx="50" cy="52" r="2.4" fill="#fff"/>`,
  },
  {
    id: 'hats', label: 'Hats', color: '#a06cff',
    icon: defs(goldGrad('cat-hats-g')) +
      `<path d="M16 72L22 30L38 50L50 18L62 50L78 30L84 72Z" fill="url(#cat-hats-g)" stroke="#b07a0c" stroke-width="3" stroke-linejoin="round"/>` +
      `<rect x="14" y="70" width="72" height="12" rx="5" fill="#b78cff" stroke="#6b3fc4" stroke-width="3"/>` +
      `<circle cx="50" cy="56" r="6" fill="#ff5fa2" stroke="#b5146a" stroke-width="2"/><circle cx="48" cy="54" r="2" fill="#fff"/><circle cx="22" cy="28" r="4" fill="#fff" stroke="#d8c3e0"/><circle cx="50" cy="16" r="4" fill="#fff" stroke="#d8c3e0"/><circle cx="78" cy="28" r="4" fill="#fff" stroke="#d8c3e0"/>`,
  },
  {
    id: 'glasses', label: 'Sunglasses', color: '#2bb6ff',
    icon: defs(lin('cat-glasses-g', [[0, '#7fd6ff'], [1, '#1f86e0']])) +
      `<path d="M8 40L18 36M92 40L82 36" stroke="#1565c0" stroke-width="4" stroke-linecap="round"/>` +
      `<path d="${heartD(30, 52, 17)}" fill="url(#cat-glasses-g)" stroke="#1565c0" stroke-width="3.5" stroke-linejoin="round"/>` +
      `<path d="${heartD(70, 52, 17)}" fill="url(#cat-glasses-g)" stroke="#1565c0" stroke-width="3.5" stroke-linejoin="round"/>` +
      `<path d="M45 46Q50 41 55 46" stroke="#1565c0" stroke-width="3.5" fill="none" stroke-linecap="round"/>` + shine(20, 48) + shine(60, 48),
  },
  {
    id: 'necklaces', label: 'Necklaces', color: '#ffb703',
    icon: (() => {
      let s = '';
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (0.05 + 0.9 * i / 12); s += `<circle cx="${n(50 - Math.cos(a) * 34)}" cy="${n(24 + Math.sin(a) * 38)}" r="5" fill="#fff" stroke="#d9b38a" stroke-width="1.5"/><circle cx="${n(48.6 - Math.cos(a) * 34)}" cy="${n(22.6 + Math.sin(a) * 38)}" r="1.6" fill="#fff8e8"/>`; }
      return s + `<path d="${heartD(50, 76, 13)}" fill="#ffb703" stroke="#c47f00" stroke-width="3"/>` + `<circle cx="45" cy="72" r="2.6" fill="#fff" opacity="0.85"/>`;
    })(),
  },
  {
    id: 'shoes', label: 'Shoes', color: '#ff7b54',
    icon: defs(lin('cat-shoes-g', [[0, '#ffa07a'], [1, '#ff5a2e']])) +
      `<path d="M74 54L80 88L72 88L66 60Z" fill="#c43c14" stroke="#8a2408" stroke-width="2.5" stroke-linejoin="round"/>` +
      `<path d="M10 74C12 64 24 62 36 62C48 62 54 46 66 40C78 36 86 44 84 56C82 64 76 66 72 70C66 78 52 82 30 82C18 82 10 80 10 74Z" fill="url(#cat-shoes-g)" stroke="#b5370f" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M10 76Q40 84 72 72" stroke="#8a2408" stroke-width="2.5" fill="none"/>` + bow(48, 58, 0.45, '#ffd84a') + twinkle(24, 68, 4),
  },
  {
    id: 'bags', label: 'Bags', color: '#2ec4b6',
    icon: defs(lin('cat-bags-g', [[0, '#6fe3d6'], [1, '#17a094']])) +
      `<path d="M32 40C32 14 68 14 68 40" stroke="#0e7a70" stroke-width="6" fill="none"/>` +
      `<path d="M18 40H82L76 84Q50 90 24 84Z" fill="url(#cat-bags-g)" stroke="#0e7a70" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M18 52H82" stroke="#0e7a70" stroke-width="2.5"/>` +
      `<path d="${heartD(50, 66, 9)}" fill="#ff5fa2" stroke="#c2186b" stroke-width="2"/>` + twinkle(30, 70, 4) + twinkle(72, 46, 3),
  },
].map((c) => ({ ...c, icon: icon(c.id, c.icon) }));

/* ============================== items + thumbnails ============================== */

// Tray thumbnail crops: [x, y, w, h] in the doll's space (square-ish, item fully inside).
const THUMBS = {
  'dress-ice-queen': [-22, 158, 343, 343],
  'dress-snow-sister': [-8, 151, 316, 316],
  'dress-sea-princess': [-15, 168, 329, 329],
  'dress-golden-ballroom': [-13, 168, 326, 326],
  'dress-rose-dream': [-13, 168, 325, 325],
  'dress-midnight-glass': [-13, 168, 326, 326],
  'dress-apple-blossom': [-22, 145, 344, 344],
  'dress-desert-jewel': [-10, 168, 321, 321],
  'dress-ocean-voyager': [14, 169, 286, 286],
  'dress-tower-princess': [-13, 162, 326, 326],
  'dress-hot-pink-party': [19, 151, 261, 261],
  'dress-rainbow-tutu': [25, 164, 250, 250],
  'dress-unicorn-pastel': [6, 163, 287, 287],
  'dress-sunny-overalls': [27, 164, 247, 247],
  'hat-tiara': [103, -7, 99, 99],
  'hat-ice-crown': [103, -17, 106, 106],
  'hat-sun': [49, -43, 200, 200],
  'hat-cowgirl': [56, -44, 187, 187],
  'hat-flower-crown': [93, -8, 115, 115],
  'hat-bow': [74, -14, 128, 128],
  'hat-princess-cone': [81, -5, 180, 180],
  'glasses-heart': [97, 47, 106, 106],
  'glasses-star': [97, 42, 106, 106],
  'glasses-round': [97, 43, 106, 106],
  'glasses-cat-eye': [93, 36, 114, 114],
  'glasses-rainbow': [97, 44, 106, 106],
  'glasses-butterfly': [97, 41, 106, 106],
  'necklace-pearls': [107, 150, 87, 87],
  'necklace-heart-locket': [114, 154, 74, 74],
  'necklace-rainbow-beads': [110, 150, 79, 79],
  'necklace-snowflake': [112, 154, 76, 76],
  'necklace-shells': [112, 151, 76, 76],
  'necklace-choker': [131, 140, 37, 37],
  'shoes-glass-slippers': [102, 523, 96, 96],
  'shoes-pink-heels': [103, 527, 94, 94],
  'shoes-sparkle-sneakers': [102, 520, 96, 96],
  'shoes-cowgirl-boots': [101, 494, 96, 96],
  'shoes-ballet-ribbons': [102, 494, 96, 96],
  'shoes-rain-boots': [101, 495, 97, 97],
  'shoes-ice-skates': [101, 499, 99, 99],
  'bag-heart-purse': [180, 333, 64, 64],
  'bag-star-clutch': [181, 335, 60, 60],
  'bag-mini-backpack': [180, 330, 63, 63],
  'bag-shell-purse': [177, 332, 69, 69],
  'bag-flower-basket': [179, 336, 68, 68],
};
const DEFAULT_THUMB = { hats: [52, 0, 196, 100], glasses: [96, 66, 108, 56], necklaces: [112, 140, 76, 92], shoes: [94, 496, 112, 96], bags: [180, 316, 64, 88] };

export const ITEMS = [...DRESSES, ...HATS, ...GLASSES, ...NECKLACES, ...SHOES, ...BAGS]
  .map((it) => ({ ...it, thumb: THUMBS[it.id] || DEFAULT_THUMB[it.category] }));

export const LAYER_ORDER = ['shoes', 'dresses', 'necklaces', 'bags', 'glasses', 'hats'];
