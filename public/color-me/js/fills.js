// fills.js: the special fills of Color Me, one source of truth. Owner: COLOR-APP.
// Used by color-me/js/app.js (palette + pages) and by Story Time (renders the child's picture with these fills).
//
//   SPECIALS      [{ id, tint, fill: 'url(#cm-…)', label, sparkles: [colours] }] (tint: one representative colour) in palette order
//   SPECIAL_DEFS  an SVG string '<defs>…</defs>' with the gradients and patterns for every id SPECIALS uses
//                 (cm-rainbow, cm-glitter + cm-glitter-base, cm-stripes, cm-dots, cm-hearts, cm-stars).
//                 Drop it inside any <svg> that draws filled regions (e.g. before serialising it to an image).
//   SPECIAL_FILLS Set of the fill strings, and isSpecialFill(v).
// Patterns use patternUnits="userSpaceOnUse" (tile sizes in the page's 600x600 units); the rainbow is per shape.

export const SPECIALS = [
  { id: 'rainbow', tint: '#ff8a5c', fill: 'url(#cm-rainbow)', label: 'Rainbow', sparkles: ['#ff5f7e', '#ff9838', '#ffd93b', '#6fdc6a', '#3ec3ff', '#7d6bff'] },
  { id: 'glitter', tint: '#d99cff', fill: 'url(#cm-glitter)', label: 'Glitter', sparkles: ['#ffffff', '#ffe36e', '#f3b8ff', '#9fe7ff'] },
  { id: 'stripes', tint: '#ff6fae', fill: 'url(#cm-stripes)', label: 'Stripes', sparkles: ['#ff6fae', '#ffd0e6', '#ffffff'] },
  { id: 'dots', tint: '#5ccfff', fill: 'url(#cm-dots)', label: 'Polka dots', sparkles: ['#7fdcff', '#ffffff', '#ffe36e', '#ff8fc6'] },
  { id: 'hearts', tint: '#ff5fa2', fill: 'url(#cm-hearts)', label: 'Hearts', sparkles: ['#ff5fa2', '#c78bff', '#ffe1ef'] },
  { id: 'stars', tint: '#4a3f9e', fill: 'url(#cm-stars)', label: 'Starry night', sparkles: ['#ffd93b', '#ffe98a', '#8fd3ff', '#ffffff'] },
];

export const SPECIAL_FILLS = new Set(SPECIALS.map((s) => s.fill));
export const isSpecialFill = (v) => SPECIAL_FILLS.has(v);

export const SPECIAL_DEFS = `<defs>
<linearGradient id="cm-rainbow" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#ff5f7e"/>
  <stop offset=".18" stop-color="#ff9838"/>
  <stop offset=".34" stop-color="#ffd93b"/>
  <stop offset=".52" stop-color="#6fdc6a"/>
  <stop offset=".68" stop-color="#3ec3ff"/>
  <stop offset=".84" stop-color="#7d6bff"/>
  <stop offset="1" stop-color="#d36bff"/>
</linearGradient>
<radialGradient id="cm-glitter-base" cx=".3" cy=".3" r="1">
  <stop offset="0" stop-color="#ffe4f3"/>
  <stop offset=".55" stop-color="#f3b8ff"/>
  <stop offset="1" stop-color="#c9a7ff"/>
</radialGradient>
<pattern id="cm-glitter" width="46" height="46" patternUnits="userSpaceOnUse">
  <rect width="46" height="46" fill="#f1c4ff"/>
  <rect width="46" height="46" fill="url(#cm-glitter-base)" opacity=".8"/>
  <circle cx="6" cy="8" r="2.6" fill="#fff"/>
  <circle cx="30" cy="5" r="1.8" fill="#ffe36e"/>
  <circle cx="19" cy="21" r="2.2" fill="#ffffff"/>
  <circle cx="40" cy="24" r="2.8" fill="#9fe7ff"/>
  <circle cx="9" cy="36" r="1.9" fill="#ffe36e"/>
  <circle cx="29" cy="39" r="2.4" fill="#fff"/>
  <circle cx="42" cy="42" r="1.4" fill="#ff7fbf"/>
  <circle cx="2" cy="24" r="1.3" fill="#a982ff"/>
  <path d="M33 13l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z" fill="#fff"/>
  <path d="M13 27l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" fill="#fff8c4"/>
</pattern>
<pattern id="cm-stripes" width="36" height="36" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
  <rect width="36" height="36" fill="#ffffff"/>
  <rect width="18" height="36" fill="#ff6fae"/>
  <rect x="18" width="4" height="36" fill="#ffd0e6"/>
</pattern>
<pattern id="cm-dots" width="44" height="44" patternUnits="userSpaceOnUse">
  <rect width="44" height="44" fill="#7fdcff"/>
  <circle cx="11" cy="11" r="7.5" fill="#ffffff"/>
  <circle cx="33" cy="33" r="7.5" fill="#ffffff"/>
  <circle cx="33" cy="11" r="3" fill="#ffe36e"/>
  <circle cx="11" cy="33" r="3" fill="#ff8fc6"/>
</pattern>
<pattern id="cm-hearts" width="48" height="48" patternUnits="userSpaceOnUse">
  <rect width="48" height="48" fill="#ffe1ef"/>
  <path d="M12 21s-8-4.8-8-10.2C4 8 6.1 6 8.6 6c1.5 0 2.7.7 3.4 1.9C12.7 6.7 13.9 6 15.4 6 17.9 6 20 8 20 10.8 20 16.2 12 21 12 21z" fill="#ff5fa2"/>
  <path d="M36 45s-8-4.8-8-10.2c0-2.8 2.1-4.8 4.6-4.8 1.5 0 2.7.7 3.4 1.9.7-1.2 1.9-1.9 3.4-1.9 2.5 0 4.6 2 4.6 4.8C44 40.2 36 45 36 45z" fill="#c78bff"/>
  <circle cx="36" cy="12" r="2.4" fill="#fff"/>
  <circle cx="12" cy="36" r="2.4" fill="#fff"/>
</pattern>
<pattern id="cm-stars" width="52" height="52" patternUnits="userSpaceOnUse">
  <rect width="52" height="52" fill="#4a3f9e"/>
  <path d="M14 4l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L14 19.2l-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8z" fill="#ffd93b"/>
  <path d="M39 28l2.2 4.8 5.2.6-3.9 3.5 1.1 5.1-4.6-2.6-4.6 2.6 1.1-5.1-3.9-3.5 5.2-.6z" fill="#ffe98a"/>
  <circle cx="40" cy="10" r="1.8" fill="#fff"/>
  <circle cx="10" cy="40" r="1.5" fill="#bfe9ff"/>
  <circle cx="26" cy="47" r="1.1" fill="#fff"/>
</pattern>
</defs>`;
