// TEMPORARY STUB so other developers can run the page. ART replaces this whole file.
const box = (c) => `<rect x="20" y="20" width="60" height="60" rx="14" fill="${c}"/>`;
export const DOLL = {
  viewBox: "0 0 300 600",
  back: `<ellipse cx="150" cy="110" rx="62" ry="80" fill="#f2c14e"/>`,
  body: `<rect x="138" y="130" width="24" height="40" fill="#f6d2b8"/>
    <path d="M100 172 H200 L190 300 L210 470 H90 L110 300 Z" fill="#ffd6e7"/>
    <rect x="120" y="470" width="20" height="90" fill="#f6d2b8"/><rect x="160" y="470" width="20" height="90" fill="#f6d2b8"/>
    <circle cx="150" cy="92" r="46" fill="#f6d2b8"/><circle cx="133" cy="95" r="6" fill="#333"/><circle cx="167" cy="95" r="6" fill="#333"/>`,
};
export const CATEGORIES = [
  ["dresses", "Dresses", "#ff5fa2"], ["hats", "Hats", "#8e6cff"], ["glasses", "Sunglasses", "#2bb6ff"],
  ["necklaces", "Necklaces", "#ffb703"], ["shoes", "Shoes", "#ff7b54"], ["bags", "Bags", "#2ec4b6"],
].map(([id, label, color]) => ({ id, label, color, icon: box(color) }));
export const LAYER_ORDER = ["shoes", "dresses", "necklaces", "bags", "glasses", "hats"];
const mk = (id, category, name, svg, thumb) => ({ id, category, name, svg, thumb });
export const ITEMS = [
  mk("dress-ice-queen", "dresses", "Ice Queen Gown", `<path d="M100 172 H200 L230 470 H70 Z" fill="#9fd8ff"/>`, [60, 160, 180, 320]),
  mk("dress-pink-dream", "dresses", "Pink Dream", `<path d="M100 172 H200 L220 420 H80 Z" fill="#ff5fa2"/>`, [60, 160, 180, 280]),
  mk("hat-sun", "hats", "Sun Hat", `<ellipse cx="150" cy="52" rx="80" ry="16" fill="#f4a261"/>`, [60, 20, 180, 70]),
  mk("glasses-heart", "glasses", "Heart Shades", `<rect x="110" y="84" width="80" height="22" rx="10" fill="#e63946"/>`, [100, 70, 100, 50]),
  mk("necklace-pearl", "necklaces", "Pearls", `<path d="M125 170 Q150 205 175 170" stroke="#fff" stroke-width="8" fill="none"/>`, [110, 160, 80, 60]),
  mk("shoes-red", "shoes", "Red Shoes", `<ellipse cx="128" cy="568" rx="18" ry="10" fill="#d00"/><ellipse cx="172" cy="568" rx="18" ry="10" fill="#d00"/>`, [100, 540, 100, 50]),
  mk("bag-purple", "bags", "Purple Bag", `<rect x="200" y="330" width="34" height="28" rx="6" fill="#8e6cff"/>`, [190, 310, 60, 60]),
];
