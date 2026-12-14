// brand.js: the shared Pulijala Games look. Owner: HUB (see docs/CONTRACT.md, Part 2).
//
// Exports (all plain strings / data, no DOM access, safe to import anywhere):
//   LOGO_SVG        the full wordmark: mascot + "Pulijala Games" (viewBox 0 0 640 230)
//   MASCOT_SVG      just the mascot (a smiling crowned star), viewBox 0 0 120 120
//   mascotSvg(id)   the mascot with its own gradient-id prefix (use when showing it twice)
//   HOME_ICON_SVG   a cute house, viewBox 0 0 100 100 (put it inside <button class="home-btn">)
//   GAMES           the games, in picker order
//   LETTER_COLORS   the candy colour of each letter of "Pulijala" (used by the hub splash)
//   FONT_STACK      the rounded font stack (same as --pg-font in brand.css)

export const FONT_STACK =
  'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Quicksand", "Comic Relief", "Comic Neue", system-ui, -apple-system, "Segoe UI", sans-serif';

export const GAMES = [
  { id: 'dress-up', name: 'Dress-Up', href: 'dress-up/', color: '#ff5fa2' },
  { id: 'color-me', name: 'Color Me', href: 'color-me/', color: '#8a6dff' },
  { id: 'story', name: 'Story Time', href: 'story/', color: '#6f6fe0' },
];

// [light top, deep bottom] for each letter of "Pulijala"
export const LETTER_COLORS = [
  ['#ff9cc9', '#ff3f8e'], // P
  ['#ffc08a', '#ff7a2f'], // u
  ['#ffe680', '#ffb21e'], // l
  ['#9ff0c4', '#22c07a'], // i
  ['#9fe2ff', '#1aa6eb'], // j
  ['#cdbdff', '#7b5cff'], // a
  ['#f0b5ff', '#c44cf2'], // l
  ['#ffa8d2', '#ff4f9a'], // a
];

/** A soft rounded 5-point star path (sharp points; round them with stroke-linejoin). */
function starPath(cx, cy, outer, inner) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

const sparkle = (x, y, s, fill) =>
  `<path d="M${x} ${y - s}Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y}Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s}Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y}Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z" fill="${fill}"/>`;

const STAR = starPath(60, 70, 47, 25);

/**
 * The mascot "Twinkle": a chubby smiling star wearing a tiny crown.
 * Parts carry classes so the hub can animate them: pg-m-body, pg-m-eye-r, pg-m-wink, pg-m-crown, pg-m-sparkle.
 */
export function mascotGroup(id = 'pgm') {
  return (
    `<defs>` +
    `<linearGradient id="${id}-star" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a6"/><stop offset=".55" stop-color="#ffd23f"/><stop offset="1" stop-color="#ffab1f"/></linearGradient>` +
    `<linearGradient id="${id}-crown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb3d6"/><stop offset="1" stop-color="#ff4f9a"/></linearGradient>` +
    `</defs>` +
    `<g class="pg-m-body">` +
    // sticker rim, then the star itself (thick round-joined stroke rounds the points)
    `<path d="${STAR}" fill="#fff" stroke="#fff" stroke-width="20" stroke-linejoin="round"/>` +
    `<path d="${STAR}" fill="url(#${id}-star)" stroke="#ffb423" stroke-width="9" stroke-linejoin="round"/>` +
    `<path d="M38 48Q46 38 58 36" stroke="#fffbe0" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>` +
    // face
    `<ellipse cx="41" cy="80" rx="7" ry="4.5" fill="#ff7fb4" opacity=".55"/>` +
    `<ellipse cx="79" cy="80" rx="7" ry="4.5" fill="#ff7fb4" opacity=".55"/>` +
    `<g class="pg-m-eye-l"><ellipse cx="49" cy="69" rx="5" ry="6.6" fill="#5a2a66"/><circle cx="50.8" cy="66.4" r="2" fill="#fff"/></g>` +
    `<g class="pg-m-eye-r"><ellipse cx="71" cy="69" rx="5" ry="6.6" fill="#5a2a66"/><circle cx="72.8" cy="66.4" r="2" fill="#fff"/></g>` +
    `<path class="pg-m-wink" d="M65 70Q71 64 77 70" stroke="#5a2a66" stroke-width="3.4" fill="none" stroke-linecap="round" opacity="0"/>` +
    `<path d="M51 80Q60 91 69 80Q60 84 51 80Z" fill="#ff5f8f" stroke="#5a2a66" stroke-width="2.6" stroke-linejoin="round"/>` +
    `</g>` +
    // crown, tilted, sitting on the top point
    `<g class="pg-m-crown" transform="rotate(-14 60 22)">` +
    `<path d="M41 30L39 10L50 19L60 5L70 19L81 10L79 30Z" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>` +
    `<path d="M41 30L39 10L50 19L60 5L70 19L81 10L79 30Z" fill="url(#${id}-crown)" stroke="#e8337f" stroke-width="2.6" stroke-linejoin="round"/>` +
    `<rect x="40" y="26" width="40" height="7" rx="3.5" fill="#ffd23f" stroke="#e89a12" stroke-width="2"/>` +
    `<circle cx="60" cy="17" r="3.4" fill="#7fe0ff" stroke="#fff" stroke-width="1.4"/>` +
    `<circle cx="39" cy="10" r="2.6" fill="#ffd23f"/><circle cx="60" cy="5" r="2.6" fill="#ffd23f"/><circle cx="81" cy="10" r="2.6" fill="#ffd23f"/>` +
    `</g>` +
    `<g class="pg-m-sparkle">` +
    sparkle(106, 34, 8, '#ff7fb4') + sparkle(12, 44, 6, '#8fd8ff') + sparkle(108, 104, 5, '#b69cff') +
    `</g>`
  );
}

export function mascotSvg(id = 'pgm') {
  return `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" overflow="visible">${mascotGroup(id)}</svg>`;
}

export const MASCOT_SVG = mascotSvg('pgm');

function wordmark(id) {
  const grads = LETTER_COLORS.map(
    ([a, b], i) => `<linearGradient id="${id}-l${i}" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="${a}"/><stop offset=".75" stop-color="${b}"/></linearGradient>`,
  ).join('');
  const letters = 'Pulijala'
    .split('')
    .map((ch, i) => `<tspan fill="url(#${id}-l${i})">${ch}</tspan>`)
    .join('');
  const font = `font-family='${FONT_STACK.replace(/"/g, '')}' font-weight="900"`;
  const big = `x="408" y="122" text-anchor="middle" font-size="112" textLength="408" lengthAdjust="spacingAndGlyphs" ${font}`;
  const small = `x="408" y="200" text-anchor="middle" font-size="68" textLength="250" lengthAdjust="spacingAndGlyphs" letter-spacing="6" ${font}`;
  return (
    `<defs>${grads}` +
    `<linearGradient id="${id}-games" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9b6bff"/><stop offset=".5" stop-color="#d45cf0"/><stop offset="1" stop-color="#ff5fa2"/></linearGradient>` +
    `<linearGradient id="${id}-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".42" stop-color="#fff" stop-opacity=".12"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<filter id="${id}-shadow" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="5" flood-color="#8a3f9a" flood-opacity=".28"/></filter>` +
    `</defs>` +
    `<g filter="url(#${id}-shadow)">` +
    `<text ${big} stroke="#f3c6ea" stroke-width="26" stroke-linejoin="round" fill="#f3c6ea">Pulijala</text>` +
    `<text ${big} stroke="#fff" stroke-width="15" stroke-linejoin="round" fill="#fff">Pulijala</text>` +
    `<text ${small} stroke="#e6d5ff" stroke-width="22" stroke-linejoin="round" fill="#e6d5ff">Games</text>` +
    `<text ${small} stroke="#fff" stroke-width="13" stroke-linejoin="round" fill="#fff">Games</text>` +
    `</g>` +
    `<text ${big}>${letters}</text>` +
    `<text ${big} fill="url(#${id}-gloss)">Pulijala</text>` +
    `<text ${small} fill="url(#${id}-games)">Games</text>` +
    `<text ${small} fill="url(#${id}-gloss)">Games</text>`
  );
}

/** The full logo: mascot on the left, two-line candy wordmark on the right. */
export const LOGO_SVG =
  `<svg class="pg-logo" viewBox="0 0 640 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pulijala Games" overflow="visible">` +
  `<g transform="translate(6 22) scale(1.55)">${mascotGroup('pglm')}</g>` +
  wordmark('pglw') +
  `</svg>`;

export const HOME_ICON_SVG =
  `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
  `<defs><linearGradient id="pg-home-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9cc9"/><stop offset="1" stop-color="#ff4f9a"/></linearGradient></defs>` +
  // chimney
  `<rect x="66" y="16" width="12" height="22" rx="4" fill="#ffd23f" stroke="#6b3a74" stroke-width="5" stroke-linejoin="round"/>` +
  // walls
  `<path d="M22 46V82Q22 88 28 88H72Q78 88 78 82V46" fill="#fffaf0" stroke="#6b3a74" stroke-width="6" stroke-linejoin="round"/>` +
  // roof
  `<path d="M12 50L50 16L88 50" fill="url(#pg-home-roof)" stroke="#6b3a74" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="M30 38L50 21" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".7"/>` +
  // door + round attic window
  `<path d="M40 88V68Q40 60 50 60Q60 60 60 68V88" fill="#8fd8ff" stroke="#6b3a74" stroke-width="5" stroke-linejoin="round"/>` +
  `<circle cx="55.5" cy="76" r="2.2" fill="#6b3a74"/>` +
  `<circle cx="50" cy="39" r="7" fill="#fff6c4" stroke="#6b3a74" stroke-width="4"/>` +
  `</svg>`;
