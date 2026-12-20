// Story Time: small stand-ins so the player always runs, even while the real modules are missing.
// Owner: STORY-ENGINE. Used only when stories.js / scenery.js cannot be loaded or lack a name.
//
//   placeholderStory(page)          -> a gentle 6-beat story built from a Color Me page
//   fallbackSky(name)               -> drawSky(ctx, w, h, t, cam)
//   fallbackEffect(name, {w,h,seed}) -> { update(dt), draw(ctx, t, cam), done }
//   seeded(seed)                    -> deterministic random 0..1

export function seeded(seed = 1) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ------------------------------------------------------------------ */
/* Placeholder story                                                    */
/* ------------------------------------------------------------------ */

export function placeholderStory(page, regionIds = []) {
  const name = String(page.name || 'picture').toLowerCase();
  const pick = regionIds.filter((id) => id !== 'bg').slice(0, 2);
  const actors = pick.length ? [{ regions: [pick[0]], move: 'bob', pivot: [300, 300], amount: 0.6 }] : [];
  return {
    id: 'story-' + String(page.id).replace(/^page-/, ''),
    pageId: page.id,
    title: page.name || 'A Sleepy Story',
    sky: 'starry-night',
    music: 'music-box',
    placeholder: true,
    beats: [
      { text: `The sun has gone down, and {friend} comes to see the ${name}.`, secs: 11, camera: { x: 300, y: 300, zoom: 1 }, picture: 'breathe', doll: { at: 'left', move: 'walk-in' }, effects: ['stars'] },
      { text: '{friend} waves hello. Everything is soft and quiet.', secs: 10, camera: { x: 300, y: 260, zoom: 1.4 }, picture: 'sway', actors, doll: { at: 'left', move: 'wave' }, effects: ['stars', 'fireflies'] },
      { text: 'The little stars come out, one, two, three.', secs: 10, camera: { x: 260, y: 220, zoom: 1.7 }, picture: 'breathe', doll: { at: 'left', move: 'idle' }, effects: ['stars', 'twinkle'] },
      { text: '{friend} does a slow, happy twirl.', secs: 10, camera: { x: 340, y: 320, zoom: 1.3 }, picture: 'bob', doll: { at: 'center', move: 'twirl' }, effects: ['stars', 'sparkles'] },
      { text: 'Then she sits down on a fluffy cloud, and gives a big yawn.', secs: 10, camera: { x: 300, y: 330, zoom: 1.15 }, picture: 'breathe', doll: { at: 'right', move: 'yawn' }, effects: ['stars', 'moon'] },
      { text: 'Goodnight, little picture. Goodnight, {friend}. Sweet dreams.', secs: 12, camera: { x: 300, y: 300, zoom: 1 }, picture: 'breathe', doll: { at: 'right', move: 'sleep' }, effects: ['stars', 'zzz', 'dim'] },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Skies                                                                */
/* ------------------------------------------------------------------ */

const SKY_STOPS = {
  night: ['#070b24', '#141a46', '#2b2460'],
  'starry-night': ['#060a22', '#151c4f', '#33286a'],
  'snowy-night': ['#0c1638', '#1f3266', '#4a5d93'],
  dusk: ['#1d1645', '#5b3270', '#c56a78'],
  'underwater-night': ['#031629', '#06324d', '#0d5568'],
  dreamy: ['#1c1846', '#4b3a86', '#b779a8'],
};

export function fallbackSky(name) {
  const stops = SKY_STOPS[name] || SKY_STOPS.night;
  let cache = null, cw = 0, ch = 0;
  return (ctx, w, h, t, cam = {}) => {
    if (!cache || cw !== w || ch !== h) {
      cache = document.createElement('canvas');
      cache.width = Math.ceil(w); cache.height = Math.ceil(h * 1.3);
      cw = w; ch = h;
      const g = cache.getContext('2d');
      const lg = g.createLinearGradient(0, 0, 0, cache.height);
      lg.addColorStop(0, stops[0]); lg.addColorStop(0.55, stops[1]); lg.addColorStop(1, stops[2]);
      g.fillStyle = lg; g.fillRect(0, 0, cache.width, cache.height);
      const rnd = seeded(name.length * 97 + 11);
      for (let i = 0; i < 90; i++) {
        const x = rnd() * cache.width, y = rnd() * cache.height * 0.7, r = 0.4 + rnd() * 1.1;
        g.fillStyle = `rgba(255, 248, 225, ${0.25 + rnd() * 0.5})`;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    }
    const par = cam.parallax ?? 0.15;
    const dy = Math.max(-h * 0.3, Math.min(0, -((cam.y ?? 300) - 300) * par * 0.4 - h * 0.15));
    ctx.drawImage(cache, 0, dy, w, h * 1.3);
  };
}

/* ------------------------------------------------------------------ */
/* Effects (modest particle systems)                                    */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;

function glow(ctx, x, y, r, color, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace('A', a));
  g.addColorStop(1, color.replace('A', 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function particles(count, w, h, seed, init) {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => init(rnd, w, h));
}

const SPEC = {
  stars: { count: 40, init: (r, w, h) => ({ x: r() * w, y: r() * h * 0.6, s: 0.8 + r() * 1.6, p: r() * TAU }), draw(ctx, ps, t) {
    for (const p of ps) { const a = 0.35 + 0.35 * Math.sin(t * 1.3 + p.p); glow(ctx, p.x, p.y, p.s * 4, 'rgba(255,246,214,A)', a); }
  } },
  twinkle: { count: 9, init: (r, w, h) => ({ x: r() * w, y: r() * h * 0.5, s: 4 + r() * 5, p: r() * TAU }), draw(ctx, ps, t) {
    ctx.fillStyle = '#fff6d0';
    for (const p of ps) {
      const k = 0.6 + 0.4 * Math.sin(t * 1.1 + p.p), s = p.s * k;
      ctx.globalAlpha = 0.5 + 0.4 * k;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s); ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
      ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } },
  snow: { count: 60, init: (r, w, h) => ({ x: r() * w, y: r() * h, s: 1 + r() * 2.4, v: 12 + r() * 18, p: r() * TAU }), update(ps, dt, w, h) {
    for (const p of ps) { p.y += p.v * dt; if (p.y > h + 6) { p.y = -6; } }
  }, draw(ctx, ps, t) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const p of ps) { ctx.beginPath(); ctx.arc(p.x + Math.sin(t * 0.6 + p.p) * 8, p.y, p.s, 0, TAU); ctx.fill(); }
  } },
  bubbles: { count: 22, init: (r, w, h) => ({ x: r() * w, y: r() * h, s: 3 + r() * 7, v: 10 + r() * 16, p: r() * TAU }), update(ps, dt, w, h) {
    for (const p of ps) { p.y -= p.v * dt; if (p.y < -10) p.y = h + 10; }
  }, draw(ctx, ps, t) {
    ctx.strokeStyle = 'rgba(200,240,255,0.55)'; ctx.lineWidth = 1.2;
    for (const p of ps) { ctx.beginPath(); ctx.arc(p.x + Math.sin(t + p.p) * 6, p.y, p.s, 0, TAU); ctx.stroke(); }
  } },
  fireflies: { count: 14, init: (r, w, h) => ({ x: r() * w, y: h * (0.4 + r() * 0.55), p: r() * TAU, q: r() * TAU }), draw(ctx, ps, t) {
    for (const p of ps) {
      const x = p.x + Math.sin(t * 0.3 + p.p) * 30, y = p.y + Math.cos(t * 0.25 + p.q) * 18;
      glow(ctx, x, y, 9, 'rgba(255,230,140,A)', 0.4 + 0.35 * Math.sin(t * 1.4 + p.q));
    }
  } },
  sparkles: { count: 18, init: (r, w, h) => ({ x: r() * w, y: r() * h, p: r() * TAU, s: 2 + r() * 3 }), draw(ctx, ps, t) {
    for (const p of ps) glow(ctx, p.x, p.y + Math.sin(t * 0.5 + p.p) * 6, p.s * 3, 'rgba(255,236,250,A)', Math.max(0, Math.sin(t * 0.9 + p.p)) * 0.8);
  } },
  hearts: { count: 10, init: (r, w, h) => ({ x: r() * w, y: r() * h, v: 8 + r() * 10, s: 5 + r() * 5, p: r() * TAU }), update(ps, dt, w, h) {
    for (const p of ps) { p.y -= p.v * dt; if (p.y < -12) p.y = h + 12; }
  }, draw(ctx, ps, t) {
    ctx.fillStyle = 'rgba(255,150,195,0.6)';
    for (const p of ps) {
      const x = p.x + Math.sin(t * 0.7 + p.p) * 10, y = p.y, s = p.s;
      ctx.beginPath(); ctx.moveTo(x, y + s);
      ctx.bezierCurveTo(x - s * 1.4, y, x - s * 0.8, y - s, x, y - s * 0.4);
      ctx.bezierCurveTo(x + s * 0.8, y - s, x + s * 1.4, y, x, y + s); ctx.fill();
    }
  } },
  petals: { count: 18, init: (r, w, h) => ({ x: r() * w, y: r() * h, v: 10 + r() * 12, s: 3 + r() * 3, p: r() * TAU }), update(ps, dt, w, h) {
    for (const p of ps) { p.y += p.v * dt; if (p.y > h + 8) p.y = -8; }
  }, draw(ctx, ps, t) {
    ctx.fillStyle = 'rgba(255,190,215,0.75)';
    for (const p of ps) { ctx.beginPath(); ctx.ellipse(p.x + Math.sin(t * 0.6 + p.p) * 14, p.y, p.s * 1.6, p.s, t + p.p, 0, TAU); ctx.fill(); }
  } },
  lanterns: { count: 7, init: (r, w, h) => ({ x: r() * w, y: h * (0.3 + r() * 0.8), v: 5 + r() * 6, p: r() * TAU }), update(ps, dt, w, h) {
    for (const p of ps) { p.y -= p.v * dt; if (p.y < -20) p.y = h + 20; }
  }, draw(ctx, ps, t) {
    for (const p of ps) { const x = p.x + Math.sin(t * 0.3 + p.p) * 8; glow(ctx, x, p.y, 22, 'rgba(255,190,110,A)', 0.45); ctx.fillStyle = 'rgba(255,214,150,0.9)'; ctx.fillRect(x - 4, p.y - 5, 8, 10); }
  } },
};

export function fallbackEffect(name, { w = 960, h = 540, seed = 1 } = {}) {
  const spec = SPEC[name];
  if (spec) {
    const ps = particles(spec.count, w, h, seed, spec.init);
    return { update(dt) { spec.update && spec.update(ps, dt, w, h); }, draw(ctx, t) { spec.draw(ctx, ps, t); } };
  }
  if (name === 'moon' || name === 'moon-rise') {
    let age = 0;
    return { update(dt) { age += dt; }, draw(ctx, t, cam = {}) {
      const rise = name === 'moon-rise' ? Math.max(0, 1 - age / 8) : 0;
      const x = w * 0.82 - ((cam.x ?? 300) - 300) * 0.1, y = h * (0.2 + rise * 0.25);
      glow(ctx, x, y, 90, 'rgba(255,240,200,A)', 0.35);
      ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(x, y, 26, 0, TAU); ctx.fill();
    } };
  }
  if (name === 'clouds') {
    const rnd = seeded(seed);
    const cs = Array.from({ length: 4 }, () => ({ x: rnd() * w, y: h * (0.1 + rnd() * 0.35), s: 40 + rnd() * 40 }));
    return { update(dt) { for (const c of cs) { c.x += dt * 4; if (c.x > w + 120) c.x = -120; } }, draw(ctx) {
      for (const c of cs) glow(ctx, c.x, c.y, c.s * 1.6, 'rgba(210,200,240,A)', 0.18);
    } };
  }
  if (name === 'northern-lights' || name === 'rainbow-glow') {
    const cols = name === 'rainbow-glow' ? ['255,160,190', '255,230,150', '160,230,200', '160,200,255'] : ['120,255,200', '140,200,255', '210,160,255'];
    return { update() {}, draw(ctx, t) {
      ctx.globalCompositeOperation = 'lighter';
      cols.forEach((c, i) => {
        const g = ctx.createLinearGradient(0, h * 0.05, 0, h * 0.5);
        g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.5, `rgba(${c},0.12)`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, h * 0.5);
        for (let x = 0; x <= w; x += 40) ctx.lineTo(x, h * (0.18 + i * 0.05) + Math.sin(x / 140 + t * 0.25 + i) * 22);
        ctx.lineTo(w, h * 0.5); ctx.fill();
      });
      ctx.globalCompositeOperation = 'source-over';
    } };
  }
  if (name === 'shooting-star') {
    let age = 0;
    return { update(dt) { age += dt; }, draw(ctx) {
      const k = (age % 7) / 1.4; if (k > 1) return;
      const x = w * (0.2 + k * 0.5), y = h * (0.12 + k * 0.15);
      const g = ctx.createLinearGradient(x - 90, y - 27, x, y);
      g.addColorStop(0, 'rgba(255,250,230,0)'); g.addColorStop(1, `rgba(255,250,230,${0.8 * (1 - k)})`);
      ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 90, y - 27); ctx.lineTo(x, y); ctx.stroke();
    } };
  }
  if (name === 'sparkle-burst') {
    let age = 0;
    const rnd = seeded(seed);
    const ps = Array.from({ length: 24 }, () => ({ a: rnd() * TAU, v: 40 + rnd() * 70 }));
    const fx = { done: false, update(dt) { age += dt; if (age > 2.4) fx.done = true; }, draw(ctx) {
      const a = Math.max(0, 1 - age / 2.4);
      for (const p of ps) glow(ctx, w / 2 + Math.cos(p.a) * p.v * age, h * 0.45 + Math.sin(p.a) * p.v * age, 8, 'rgba(255,236,200,A)', a);
    } };
    return fx;
  }
  if (name === 'zzz') {
    let age = 0;
    return { update(dt) { age += dt; }, draw(ctx, t, cam = {}) {
      const ax = cam.doll ? cam.doll.x + 30 : w * 0.2, ay = cam.doll ? cam.doll.y - 20 : h * 0.4;
      ctx.font = '700 22px ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const k = ((age * 0.35 + i / 3) % 1);
        ctx.fillStyle = `rgba(255,244,214,${Math.sin(k * Math.PI) * 0.85})`;
        ctx.font = `700 ${14 + k * 14}px ui-rounded, system-ui, sans-serif`;
        ctx.fillText('z', ax + k * 34 + Math.sin(k * 6) * 4, ay - k * 70);
      }
    } };
  }
  if (name === 'dim') {
    let age = 0;
    return { update(dt) { age += dt; }, draw(ctx) {
      ctx.fillStyle = `rgba(6,6,24,${Math.min(0.3, age * 0.05)})`;
      ctx.fillRect(0, 0, w, h);
    } };
  }
  return { update() {}, draw() {} };
}
