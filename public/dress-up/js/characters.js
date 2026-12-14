// Dress-Up friends (owner: FRIENDS-ART).
// Three original cartoon dolls who share EXACTLY the same body outline, pose, proportions,
// base slip and anchors (docs/CONTRACT.md), so every outfit fits every friend.
// The first friend is the catalog's DOLL; the other two re-draw her geometry with their own
// skin tone, face details and hair. Every gradient id is prefixed with the friend's id.

import { DOLL } from './catalog.js';

/* ============================== tiny helpers ============================== */

const n = (v) => Math.round(v * 10) / 10;
const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('');
const lin = (id, list, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const rad = (id, list, cx = 0.5, cy = 0.5, r = 0.5, fx = cx, fy = cy) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${stops(list)}</radialGradient>`;
const defs = (...g) => `<defs>${g.join('')}</defs>`;
const twinkle = (x, y, r, fill = '#fff', op = 1) => {
  const k = r * 0.2;
  return `<path d="M${n(x)} ${n(y - r)}Q${n(x + k)} ${n(y - k)} ${n(x + r)} ${n(y)}Q${n(x + k)} ${n(y + k)} ${n(x)} ${n(y + r)}Q${n(x - k)} ${n(y + k)} ${n(x - r)} ${n(y)}Q${n(x - k)} ${n(y - k)} ${n(x)} ${n(y - r)}Z" fill="${fill}" opacity="${op}"/>`;
};

// a bumpy "cloud of curls" outline through a closed list of points (clockwise on screen)
const cloud = (pts, bulge = 0.62) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i <= pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i % pts.length];
    const r = Math.hypot(x1 - x0, y1 - y0) * bulge;
    d += `A${n(r)} ${n(r)} 0 0 1 ${x1} ${y1}`;
  }
  return d + 'Z';
};
// a small spiral curl stroke for hair texture
const curl = (x, y, r, c, w = 1.6, op = 0.6, s = 1) =>
  `<path d="M${n(x - r * s)} ${n(y)}A${n(r)} ${n(r)} 0 1 ${s > 0 ? 1 : 0} ${n(x + r * s)} ${n(y)}A${n(r * 0.6)} ${n(r * 0.6)} 0 0 ${s > 0 ? 1 : 0} ${n(x + r * 0.2 * s)} ${n(y + r * 0.4)}" stroke="${c}" stroke-width="${w}" fill="none" opacity="${op}" stroke-linecap="round"/>`;

/* ============================== shared body (copied from the first doll) ============================== */

const ARM_L = 'M108 183Q95 250 89 318', ARM_R = 'M192 183Q205 250 211 318';
const TORSO = 'M141 126L141 160C133 166 120 167 110 170C102 173 99 181 101 189C103 196 108 200 110 206C115 232 120 260 122 286C117 304 113 322 113 346L187 346C187 322 183 304 178 286C180 260 185 232 190 206C192 200 197 196 199 189C201 181 198 173 190 170C180 167 167 166 159 160L159 126Z';
const SLIP = 'M104 193Q127 186 150 192Q173 186 196 193C194 198 191 202 190 206C185 232 180 260 178 286C183 304 187 322 187 346C188 360 189 370 190 381Q150 388 110 381C111 370 112 360 113 346C113 322 117 304 122 286C120 260 115 232 110 206C109 202 106 198 104 193Z';

const hand = (x, y, id, s) => `<ellipse cx="${x}" cy="${y}" rx="9.5" ry="12" fill="url(#${id}-skin)" stroke="${s.line}" stroke-width="2"/>` +
  `<path d="M${x - 3} ${y + 6}Q${x} ${y + 8} ${x + 3} ${y + 6}" stroke="${s.line}" stroke-width="1" fill="none" opacity="0.6"/>`;

// the same big sparkly eye as the first doll, with its own iris gradient and lash colour
const eye = (id, cx, side, f) => {
  const o = side;
  return `<ellipse cx="${cx}" cy="96" rx="10.5" ry="12.5" fill="#fff" stroke="${f.white}" stroke-width="0.8"/>` +
    `<ellipse cx="${cx}" cy="97.5" rx="8.6" ry="10.8" fill="url(#${id}-iris)"/>` +
    `<ellipse cx="${cx}" cy="99" rx="4.4" ry="5.4" fill="${f.pupil}"/>` +
    `<circle cx="${cx + 3.4}" cy="92.2" r="3.4" fill="#fff"/>` +
    `<circle cx="${cx - 3.2}" cy="103" r="1.7" fill="#fff"/>` +
    twinkle(cx + 5.2, 101, 2, '#fff', 0.9) +
    `<path d="M${cx - 11} 97A11 13.5 0 0 1 ${cx + 11} 97" stroke="${f.lash}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    `<path d="M${cx + o * 9.2} 89l${o * 5.5} -3.5M${cx + o * 10.8} 93.5l${o * 6} -1.2M${cx + o * 5.5} 85.5l${o * 3.5} -4.5" stroke="${f.lash}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M${cx - 6} 109.6Q${cx} 111.6 ${cx + 6} 109.6" stroke="${f.lid}" stroke-width="1" fill="none" stroke-linecap="round" opacity="0.4"/>`;
};

/**
 * Body fragment: arms, hands, legs, flats, torso, slip, head, eyes, cheeks, nose, mouth,
 * then `face` extras (brows, freckles...) and `hair` (front hair), all in the doll's space.
 */
const buildBody = (id, s, f, hairDefs, face, hair) => defs(
  lin(`${id}-skin`, [[0, s.hi], [1, s.base]], 0, 0, 0, 1),
  rad(`${id}-face`, [[0, s.glow], [0.75, s.base], [1, s.shade]], 0.5, 0.42, 0.62),
  lin(`${id}-torso`, [[0, s.shade], [0.25, s.base], [0.6, s.hi], [1, s.shade]], 0, 0, 1, 0),
  lin(`${id}-leg`, [[0, s.shade], [0.4, s.base], [0.7, s.hi], [1, s.shade]], 0, 0, 1, 0),
  lin(`${id}-slip`, [[0, '#ffc2da'], [0.3, '#ffd9e8'], [0.55, '#ffe6f0'], [0.8, '#ffd3e5'], [1, '#ffb9d3']], 0, 0, 1, 0),
  lin(`${id}-iris`, f.iris),
  lin(`${id}-flat`, f.flat),
  hairDefs,
) +
  // arms (behind the torso)
  `<g fill="none" stroke-linecap="round"><path d="${ARM_L}" stroke="${s.line}" stroke-width="19"/><path d="${ARM_R}" stroke="${s.line}" stroke-width="19"/>` +
  `<path d="${ARM_L}" stroke="${s.base}" stroke-width="15"/><path d="${ARM_R}" stroke="${s.base}" stroke-width="15"/>` +
  `<path d="M104 196Q96 250 92 306M196 196Q204 250 208 306" stroke="${s.hi}" stroke-width="4" opacity="0.7"/></g>` +
  hand(88, 330, id, s) + hand(212, 330, id, s) +
  // legs
  `<path d="M115 340C116 420 118 490 119 552L133 552C134 490 142 420 149 340Z" fill="url(#${id}-leg)" stroke="${s.line}" stroke-width="2"/>` +
  `<path d="M185 340C184 420 182 490 181 552L167 552C166 490 158 420 151 340Z" fill="url(#${id}-leg)" stroke="${s.line}" stroke-width="2"/>` +
  // feet in soft ballet flats
  [125, 175].map((x) => `<path d="M${x - 9} 546C${x - 13} 556 ${x - 16} 568 ${x - 14} 575Q${x} 582 ${x + 14} 575C${x + 16} 568 ${x + 13} 556 ${x + 9} 546Z" fill="${s.base}" stroke="${s.line}" stroke-width="2"/>` +
    `<path d="M${x - 15} 562Q${x} 555 ${x + 15} 562C${x + 17} 568 ${x + 17} 573 ${x + 15} 577Q${x} 584 ${x - 15} 577C${x - 17} 573 ${x - 17} 568 ${x - 15} 562Z" fill="url(#${id}-flat)" stroke="${f.flatLine}" stroke-width="1.6"/>` +
    `<ellipse cx="${x}" cy="562.5" rx="3" ry="2" fill="${f.flatBow}"/>`).join('') +
  // torso + neck
  `<path d="${TORSO}" fill="url(#${id}-torso)" stroke="${s.line}" stroke-width="2"/>` +
  `<ellipse cx="150" cy="138" rx="11" ry="5" fill="${s.shade}" opacity="0.8"/>` +
  `<path d="M128 178Q136 182 142 180M172 178Q164 182 158 180" stroke="${s.line}" stroke-width="1" fill="none" opacity="0.5" stroke-linecap="round"/>` +
  // the plain base slip (never bare)
  `<path d="${SLIP}" fill="url(#${id}-slip)" stroke="#e897b8" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M140 193Q150 198 160 193" stroke="#f3a9c7" stroke-width="1.2" fill="none"/>` +
  `<path d="M147 196l3 2.5 3 -2.5l-3 -2.2z" fill="#ff9cc2"/>` +
  // head
  `<circle cx="150" cy="92" r="46" fill="url(#${id}-face)" stroke="${s.line}" stroke-width="2"/>` +
  eye(id, 133, -1, f) + eye(id, 167, 1, f) +
  `<ellipse cx="119" cy="112" rx="9" ry="5.5" fill="${f.blush}" opacity="${f.blushOp}"/><ellipse cx="181" cy="112" rx="9" ry="5.5" fill="${f.blush}" opacity="${f.blushOp}"/>` +
  `<circle cx="115" cy="110" r="1.4" fill="#fff" opacity="0.7"/><circle cx="177" cy="110" r="1.4" fill="#fff" opacity="0.7"/>` +
  `<path d="M148 107Q150 109 152 107" stroke="${s.line}" stroke-width="1.4" fill="none" stroke-linecap="round"/>` +
  f.mouth +
  face + hair;

/* ============================== Maya: deep-brown skin, a big cloud of dark curls ============================== */

const MAYA_SKIN = { base: '#a0603a', hi: '#bd7d52', glow: '#c48a5e', shade: '#83492a', line: '#5c2f18' };
const MAYA_HAIR = '#43271b', MAYA_HAIR_LN = '#1f100b', MAYA_SHINE = '#8a5640';

// back curls: a rounded cloud around the head, fuller at the sides, down to the shoulders
const MAYA_CLOUD = [
  [150, 34], [172, 35], [192, 42], [208, 54], [222, 70], [232, 90], [238, 112], [240, 136], [238, 160],
  [232, 182], [222, 200], [206, 212], [186, 210],
  [114, 210], [94, 212], [78, 200], [68, 182], [62, 160], [60, 136], [62, 112], [68, 90], [78, 70], [92, 54], [108, 42], [128, 35],
];
const MAYA_BACK = defs(
  rad('maya-hairback', [[0, '#3e2418'], [0.6, '#331d13'], [1, '#22120b']], 0.5, 0.38, 0.6),
) +
  `<path d="${cloud(MAYA_CLOUD, 0.6)}" fill="url(#maya-hairback)" stroke="${MAYA_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  // curl texture
  [[74, 120, 6, 1], [70, 150, 6, -1], [80, 178, 6, 1], [88, 96, 5, -1], [226, 120, 6, -1], [230, 150, 6, 1], [220, 178, 6, -1], [212, 96, 5, 1],
    [98, 196, 5, 1], [202, 196, 5, -1], [84, 76, 5, 1], [216, 76, 5, -1]]
    .map(([x, y, r, sgn]) => curl(x, y, r, MAYA_SHINE, 1.8, 0.75, sgn)).join('') +
  `<path d="M70 132Q66 150 72 168M230 132Q234 150 228 168" stroke="#a5704f" stroke-width="2.6" fill="none" opacity="0.5" stroke-linecap="round"/>`;

// front hair: a curly hairline cap (scallops above the forehead) and curly locks framing the face
const MAYA_CAP_POINTS = [
  // outer edge, left temple -> over the top -> right temple (clockwise)
  [104, 112], [98, 94], [100, 74], [108, 58], [120, 46], [135, 39], [150, 37], [165, 39], [180, 46], [192, 58], [200, 74], [202, 94], [196, 112],
  // hairline back from right temple to left temple: little curls above the brow zone
  [190, 98], [190, 84], [182, 72], [170, 68], [160, 65], [150, 66], [140, 65], [130, 68], [118, 72], [110, 84], [110, 98],
];
const MAYA_FRONT = `<path d="${cloud(MAYA_CAP_POINTS, 0.58)}" fill="url(#maya-hair)" stroke="${MAYA_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  // face-framing curly locks (left / right), outside the eye zone
  `<path d="${cloud([[104, 100], [110, 112], [108, 126], [104, 140], [98, 152], [90, 146], [88, 132], [92, 118], [96, 106]], 0.6)}" fill="url(#maya-hair)" stroke="${MAYA_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="${cloud([[196, 100], [204, 106], [208, 118], [212, 132], [210, 146], [202, 152], [196, 140], [192, 126], [190, 112]], 0.6)}" fill="url(#maya-hair)" stroke="${MAYA_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  // curl texture and soft shine
  [[124, 52, 4.5, 1], [142, 46, 4.5, -1], [160, 46, 4.5, 1], [177, 52, 4.5, -1], [112, 64, 4, 1], [188, 64, 4, -1], [134, 58, 3.5, 1], [166, 58, 3.5, -1],
    [100, 122, 4, 1], [99, 140, 3.5, -1], [200, 122, 4, -1], [201, 140, 3.5, 1], [104, 84, 3.5, -1], [196, 84, 3.5, 1]]
    .map(([x, y, r, sgn]) => curl(x, y, r, MAYA_SHINE, 1.6, 0.85, sgn)).join('') +
  `<path d="M122 46Q134 40 146 40M156 41Q170 42 180 49" stroke="#9a6650" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.7"/>`;

const MAYA_FACE =
  // soft arched brows (above the lashes, under any sunglasses)
  `<path d="M124 79Q132 74.5 141 78M159 78Q168 74.5 176 79" stroke="#2a150d" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
  // a soft glow on the nose bridge
  `<ellipse cx="150" cy="103" rx="2" ry="2.6" fill="#e0a070" opacity="0.25"/>`;

const MAYA_MOUTH =
  // a wide happy open smile
  `<path d="M139.5 115Q150 128 160.5 115Q150 118.5 139.5 115Z" fill="#7a2338" stroke="#4e1a22" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="M142 116.2Q150 118.6 158 116.2L157.4 118.2Q150 120 142.6 118.2Z" fill="#fff" opacity="0.95"/>` +
  `<path d="M145 122.6Q150 125 155 122.6Q150 121 145 122.6Z" fill="#e0708c"/>`;

const MAYA_BODY = buildBody('maya', MAYA_SKIN, {
  iris: [[0, '#3a1d0e'], [0.55, '#7a4523'], [1, '#c89048']],
  pupil: '#1e0e08', lash: '#1e0e08', white: '#d8b8a8', lid: '#4a2414',
  blush: '#ff5f7e', blushOp: 0.32,
  flat: [[0, '#e6d4ff'], [1, '#b48cff']], flatLine: '#8f66d6', flatBow: '#ffd24a',
  mouth: MAYA_MOUTH,
}, lin('maya-hair', [[0, '#6e4632'], [0.5, '#4d2d1f'], [1, '#341c12']]), MAYA_FACE, MAYA_FRONT);

/* ============================== Zoe: light-olive skin, a sleek auburn bob with a fringe ============================== */

const ZOE_SKIN = { base: '#efc7a0', hi: '#f9dfc4', glow: '#fbe5cf', shade: '#dcaa80', line: '#b8835c' };
const ZOE_HAIR = '#b04a2a', ZOE_HAIR_LN = '#6e2a16', ZOE_SHINE = '#f08a5a';

// back of the bob: a rounded helmet behind the head, ending just under the chin
const ZOE_BACK = defs(
  lin('zoe-hairback', [[0, '#a8452a'], [0.7, '#8a3620'], [1, '#702a18']]),
) +
  `<path d="M150 34C108 34 88 62 91 104C93 124 92 136 96 146Q122 154 150 152Q178 154 204 146C208 136 207 124 209 104C212 62 192 34 150 34Z" fill="url(#zoe-hairback)" stroke="${ZOE_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>`;

const ZOE_FRONT =
  // one piece: crown, blunt fringe across the forehead, smooth sides that tuck in at the chin
  `<path d="M98 144C92 128 92 110 93 96C94 58 114 36 150 36C186 36 206 58 207 96C208 110 208 128 202 144Q195 149 187 144C190 128 191 110 189 94C188 86 187 80 186 76` +
  `Q181 79 175 76Q168 79.5 160 76.5Q152 80 144 76.5Q136 79.5 128 76.5Q121 79 114 76C113 80 112 86 111 94C109 110 110 128 113 144Q105 149 98 144Z" fill="url(#zoe-hair)" stroke="${ZOE_HAIR_LN}" stroke-width="2" stroke-linejoin="round"/>` +
  // strand lines and the glossy shine band
  `<path d="M128 44Q122 60 120 76M144 40Q142 58 144 76M160 40Q160 58 160 76M175 45Q180 60 181 76M100 104Q99 124 104 142M200 104Q201 124 196 142" stroke="${ZOE_HAIR_LN}" stroke-width="1.2" fill="none" opacity="0.4" stroke-linecap="round"/>` +
  `<path d="M112 58Q130 44 150 44Q170 44 188 58" stroke="${ZOE_SHINE}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.55"/>` +
  `<path d="M118 55Q134 47 146 47" stroke="#ffd2b0" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.8"/>` +
  `<path d="M97 112Q96 126 100 138M203 112Q204 126 200 138" stroke="${ZOE_SHINE}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.5"/>` +
  // a tiny star hair clip on her right side (sits low, clear of hats and glasses)
  `<path d="M196.5 114l1.9 3.9 4.3 0.6 -3.1 3 0.7 4.3 -3.8 -2 -3.8 2 0.7 -4.3 -3.1 -3 4.3 -0.6z" fill="#ffe066" stroke="#d69e00" stroke-width="1" stroke-linejoin="round"/>`;

const ZOE_FACE =
  // freckles across the nose and cheeks
  [[124, 106.5], [119, 108.5], [128, 109], [114, 106.5], [176, 106.5], [181, 108.5], [172, 109], [186, 106.5], [143, 105], [157, 105]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.15" fill="#b56d47" opacity="0.6"/>`).join('');

const ZOE_MOUTH =
  // a sweet closed smile with tiny dimples
  `<path d="M142 116.5Q150 123.5 158 116.5" stroke="#c4566e" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
  `<path d="M146 120.4Q150 122 154 120.4" stroke="#f08ca2" stroke-width="1.2" fill="none" stroke-linecap="round" opacity="0.8"/>` +
  `<path d="M140 114.5Q139 116.5 140.5 118M160 114.5Q161 116.5 159.5 118" stroke="${ZOE_SKIN.line}" stroke-width="1" fill="none" stroke-linecap="round" opacity="0.6"/>`;

const ZOE_BODY = buildBody('zoe', ZOE_SKIN, {
  iris: [[0, '#1f5a3a'], [0.55, '#3f9e5e'], [1, '#b6e67a']],
  pupil: '#123222', lash: '#4a2216', white: '#e8c9b8', lid: '#b56d47',
  blush: '#ff7f96', blushOp: 0.36,
  flat: [[0, '#c9f5e4'], [1, '#6fd6b4']], flatLine: '#3fae8c', flatBow: '#ff8fb5',
  mouth: ZOE_MOUTH,
}, lin('zoe-hair', [[0, '#d0643a'], [0.45, ZOE_HAIR], [1, '#7c2e18']]), ZOE_FACE, ZOE_FRONT);

/* ============================== the friends ============================== */

export const CHARACTERS = [
  { id: 'rosie', name: 'Rosie', back: DOLL.back, body: DOLL.body, swatch: '#ffe2cf', hair: '#f7c948' },
  { id: 'maya', name: 'Maya', back: MAYA_BACK, body: MAYA_BODY, swatch: MAYA_SKIN.base, hair: MAYA_HAIR },
  { id: 'zoe', name: 'Zoe', back: ZOE_BACK, body: ZOE_BODY, swatch: ZOE_SKIN.base, hair: ZOE_HAIR },
];

export const DEFAULT_CHARACTER = 'rosie';
