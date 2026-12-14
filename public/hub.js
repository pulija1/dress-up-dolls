// hub.js: Pulijala Games hub: splash (once per session) + game picker. Owner: HUB.
import { LOGO_SVG, GAMES, LETTER_COLORS, mascotSvg } from './shared/brand.js';

const SPLASH_KEY = 'pulijala.splashSeen';
const SPLASH_MS = 2400;          // full animation, including the fade-out
const SPLASH_REDUCED_MS = 1500;
const NAV_DELAY_MS = 250;

const root = document.documentElement;
const picker = document.getElementById('picker');
const reduced = (() => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
})();

// Sounds come from the dress-up game's fx module; loaded lazily so the hub never breaks without it.
let fxPromise = null;
function loadFx() {
  if (!fxPromise) fxPromise = import('./dress-up/js/fx.js').catch(() => null);
  return fxPromise;
}
function sound(name) {
  loadFx().then((fx) => { try { fx && fx.playSound(name); } catch { /* ignore */ } });
}

/* ---------------- logo ---------------- */

const logo = document.getElementById('hub-logo');
if (logo) logo.innerHTML = LOGO_SVG;

/* ---------------- splash ---------------- */

function markSeen() {
  try { sessionStorage.setItem(SPLASH_KEY, '1'); } catch { /* storage blocked */ }
}

function letters(word, colors) {
  return word
    .split('')
    .map((ch, i) => {
      const [a, b] = colors[i % colors.length];
      return `<span class="splash-letter" data-l="${ch}" style="--i:${i};--a:${a};--b:${b}">${ch}</span>`;
    })
    .join('');
}

const SPARKS = [
  { x: '-8%', y: '6%', s: 26, c: '#ffd23f', d: 0.45 },
  { x: '102%', y: '14%', s: 22, c: '#ff9cc9', d: 0.6 },
  { x: '92%', y: '-4%', s: 16, c: '#8fd8ff', d: 0.75 },
  { x: '4%', y: '-6%', s: 14, c: '#b69cff', d: 0.9 },
  { x: '-4%', y: '78%', s: 20, c: '#7ee0b5', d: 1.05 },
  { x: '100%', y: '84%', s: 24, c: '#ffd23f', d: 1.15 },
  { x: '50%', y: '102%', s: 14, c: '#ff9cc9', d: 1.25 },
];

function showPicker() {
  picker.classList.add('go');
}

function runSplash() {
  const el = document.createElement('div');
  el.className = 'splash';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Pulijala Games');
  const games = [['#cdbdff', '#7b5cff'], ['#f0b5ff', '#c44cf2'], ['#ffa8d2', '#ff4f9a'], ['#ffc08a', '#ff7a2f'], ['#9fe2ff', '#1aa6eb']];
  el.innerHTML =
    `<div class="splash-stage" aria-hidden="true">` +
    `<div class="splash-rays"></div>` +
    `<div class="splash-mascot">${mascotSvg('pgs')}</div>` +
    `<p class="splash-word"><span class="splash-line big">${letters('Pulijala', LETTER_COLORS)}</span>` +
    `<span class="splash-line small">${letters('Games', games)}</span></p>` +
    SPARKS.map((s) => `<i class="splash-spark" style="--x:${s.x};--y:${s.y};--s:${s.s}px;--c:${s.c};--delay:${s.d}s"></i>`).join('') +
    `</div>`;
  document.body.appendChild(el);
  markSeen();

  let done = false;
  const total = reduced ? SPLASH_REDUCED_MS : SPLASH_MS;
  const finish = (fast) => {
    if (done) return;
    done = true;
    clearTimeout(leaveTimer);
    el.classList.add('is-leaving');
    if (fast) el.style.transitionDuration = '.25s';
    showPicker();
    setTimeout(() => el.remove(), fast ? 300 : 450);
  };
  const leaveTimer = setTimeout(() => finish(false), total - 400);
  // any tap (or key) skips
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); loadFx(); finish(true); });
  window.addEventListener('keydown', () => finish(true), { once: true });
}

if (root.classList.contains('splash-on')) runSplash();
else showPicker();

/* ---------------- picker ---------------- */

let navigating = false;

function burst(btn) {
  if (reduced) return;
  const r = btn.querySelector('.bubble').getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const colors = ['#ffd23f', '#ff9cc9', '#8fd8ff', '#b69cff', '#7ee0b5', '#fff'];
  const wrap = document.createElement('div');
  wrap.className = 'burst';
  wrap.style.left = `${cx}px`;
  wrap.style.top = `${cy}px`;
  let html = '';
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
    const d = r.width * (0.5 + Math.random() * 0.25);
    html += `<i class="${i % 3 === 0 ? 'dot' : ''}" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px;--c:${colors[i % colors.length]}"></i>`;
  }
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 700);
}

function go(btn) {
  if (navigating) return;
  const game = GAMES.find((g) => g.id === btn.dataset.game);
  if (!game) return;
  navigating = true;
  btn.classList.add('is-popping');
  sound('pop');
  burst(btn);
  setTimeout(() => { location.href = game.href; }, NAV_DELAY_MS);
}

picker.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('.game');
  if (btn) { btn.classList.add('is-pressed'); loadFx(); }
});
const unpress = () => picker.querySelectorAll('.game.is-pressed').forEach((b) => b.classList.remove('is-pressed'));
picker.addEventListener('pointerup', unpress);
picker.addEventListener('pointercancel', unpress);
picker.addEventListener('pointerleave', unpress);
picker.addEventListener('click', (e) => {
  const btn = e.target.closest('.game');
  if (btn) go(btn);
});
picker.addEventListener('contextmenu', (e) => e.preventDefault());

// Coming back with the browser's back button (page restored from cache): reset the bubbles.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  navigating = false;
  picker.querySelectorAll('.game').forEach((b) => b.classList.remove('is-popping', 'is-pressed'));
  document.querySelectorAll('.splash, .burst').forEach((n) => n.remove());
  showPicker();
});
