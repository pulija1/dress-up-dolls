// Story Time: synthesized bedtime lullabies and soft chimes (Web Audio, nothing downloaded).
//
//   createLullaby(audioCtx, destination, { style, seed }) -> { start(), stop(), fadeOut(secs) }
//   chime(audioCtx, destination, kind)                     // 'twinkle' | 'page' | 'sleep'
//   MUSIC_NAMES = ['music-box', 'harp', 'celesta']
//
// All three tunes are original compositions (major pentatonic melodies over I-vi-IV-V style
// progressions). Each loop repeats with a little seeded variation so it never sounds robotic,
// and the same seed always gives the same notes (recordings sound the same every time).
//
// `destination` may be the speakers (audioCtx.destination) or a MediaStreamAudioDestinationNode.
// With an OfflineAudioContext, start() schedules the whole render length up front.
// Never throws: without Web Audio every function is a quiet no-op. Imports cleanly in node.

export const MUSIC_NAMES = ['music-box', 'harp', 'celesta'];

export const MASTER_GAIN = 0.12;      // overall loudness of the lullaby (quiet)
export const LOOKAHEAD_MS = 25;       // scheduler tick
export const SCHEDULE_AHEAD = 0.15;   // seconds of notes scheduled ahead of the clock
export const FADE_IN = 2.5;           // seconds
export const VOICE_GAIN = 3;          // note level into the mix bus (before the master)

/* ------------------------------------------------------------------ */
/* Music: plain data                                                    */
/* ------------------------------------------------------------------ */

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const PENTA = new Set([0, 1, 2, 4, 5]); // scale degrees (mod 7) of the major pentatonic

/** Scale degree (0 = do, 7 = do an octave up, may be negative) -> semitones above the key root. */
export function degToSemi(d) {
  const o = Math.floor(d / 7);
  return o * 12 + MAJOR[((d % 7) + 7) % 7];
}

export function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Chords are scale degrees of their root: 0 = I, 1 = ii, 3 = IV, 4 = V, 5 = vi.
// Melodies: one array per bar of [scaleDegree, beats]; degrees are all major-pentatonic.
export const LULLABIES = {
  'music-box': {
    name: 'Little Star Box',
    key: 'F major', root: 65, bpm: 66, beats: 3,
    character: 'bright, plucky music-box tines with a slight detune, soft oom-pa-pa underneath',
    chords: [0, 5, 3, 4, 0, 5, 3, 4, 0, 5, 3, 4, 3, 0, 4, 0],
    melody: [
      [[2, 1], [4, 1], [7, 1]],
      [[5, 2], [4, 1]],
      [[5, 1], [7, 1], [5, 1]],
      [[4, 3]],
      [[4, 1], [5, 1], [7, 1]],
      [[8, 1.5], [7, 0.5], [5, 1]],
      [[5, 1], [4, 1], [2, 1]],
      [[1, 3]],
      [[0, 1], [2, 1], [4, 1]],
      [[7, 2], [5, 1]],
      [[5, 1.5], [4, 0.5], [2, 1]],
      [[4, 2], [1, 1]],
      [[5, 1], [4, 1], [2, 1]],
      [[4, 1], [2, 1], [0, 1]],
      [[1, 1.5], [2, 0.5], [1, 1]],
      [[0, 3]],
    ],
  },
  harp: {
    name: 'Moonlit Harp',
    key: 'D major', root: 62 + 12, bpm: 63, beats: 3,
    character: 'flowing harp arpeggios in quavers with long ringing decays, a slow singing tune on top',
    chords: [0, 5, 3, 4, 0, 5, 3, 4, 3, 0, 3, 4, 3, 0, 4, 0],
    melody: [
      [[2, 2], [4, 1]],
      [[5, 3]],
      [[7, 2], [5, 1]],
      [[4, 3]],
      [[4, 2], [7, 1]],
      [[9, 2], [7, 1]],
      [[8, 1], [7, 1], [5, 1]],
      [[4, 3]],
      [[5, 2], [7, 1]],
      [[4, 2], [2, 1]],
      [[5, 1], [4, 1], [2, 1]],
      [[1, 3]],
      [[5, 2], [4, 1]],
      [[2, 2], [4, 1]],
      [[4, 1], [1, 2]],
      [[0, 3]],
    ],
  },
  celesta: {
    name: 'Cloud Celesta',
    key: 'G major', root: 67, bpm: 60, beats: 4,
    character: 'airy celesta chimes floating over a warm, slow string-like pad',
    chords: [0, 5, 3, 4, 0, 5, 3, 4, 5, 3, 0, 4, 3, 0, 4, 0],
    melody: [
      [[4, 2], [2, 1], [4, 1]],
      [[5, 3], [4, 1]],
      [[7, 2], [5, 2]],
      [[4, 4]],
      [[7, 1], [8, 1], [9, 2]],
      [[7, 2], [5, 2]],
      [[5, 1], [7, 1], [5, 1], [4, 1]],
      [[1, 4]],
      [[5, 2], [4, 1], [2, 1]],
      [[5, 3], [7, 1]],
      [[4, 2], [2, 2]],
      [[1, 2], [4, 2]],
      [[5, 2], [4, 2]],
      [[2, 1], [4, 1], [2, 1], [0, 1]],
      [[1, 3], [2, 1]],
      [[0, 4]],
    ],
  },
};

/** Small deterministic PRNG (mulberry32). */
export function seededRandom(seed = 1) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  const s = parts.map((p) => String(p)).join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function pentaNeighbour(d, dir) {
  let n = d + dir;
  while (!PENTA.has(((n % 7) + 7) % 7)) n += dir;
  return n;
}

function chordTones(def, chordDeg) {
  // triad as semitones above the key root (root position, inside one octave + a bit)
  return [chordDeg, chordDeg + 2, chordDeg + 4].map(degToSemi);
}

export function normalizeStyle(style) {
  return MUSIC_NAMES.includes(style) ? style : 'music-box';
}

/** Length of one loop in seconds. */
export function loopSeconds(style) {
  const def = LULLABIES[normalizeStyle(style)];
  return def.chords.length * def.beats * (60 / def.bpm);
}

/**
 * The notes of one pass through the loop, as plain data (no audio):
 * [{ beat, dur, midi, vel, voice, jitter }] sorted by beat.
 * voice: 'lead' | 'echo' | 'bass' | 'acc' | 'arp' | 'pad'.
 * rep 0 is the plain theme; later repeats get small seeded variations.
 */
export function composeLoop(style, seed = 1, rep = 0) {
  style = normalizeStyle(style);
  const def = LULLABIES[style];
  const rand = seededRandom(hashSeed(style, seed, rep));
  const events = [];
  const B = def.beats;
  const bars = def.chords.length;
  const root = def.root;

  for (let i = 0; i < bars; i++) {
    const start = i * B;
    const chord = def.chords[i];
    const tones = chordTones(def, chord);
    const cadence = i % 4 === 3 || i === bars - 1;
    const vary = rep > 0 && !cadence;

    // --- bass: one soft low root per bar
    let bassMidi = root - 24 + degToSemi(chord);
    if (bassMidi > root - 17) bassMidi -= 12;
    events.push({ beat: start, dur: B, midi: bassMidi, vel: 0.5 + rand() * 0.06, voice: 'bass', jitter: 0 });

    // --- accompaniment
    if (style === 'music-box') {
      const broken = vary && rand() < 0.3;
      if (broken) {
        // a gentle broken chord in quavers on beats 2 and 3
        const seq = [tones[1], tones[2], tones[0] + 12, tones[2]];
        seq.forEach((s, k) => events.push({
          beat: start + 1 + k * 0.5, dur: 0.5, midi: root - 12 + s,
          vel: 0.2 + rand() * 0.05, voice: 'acc', jitter: (rand() - 0.5) * 0.01,
        }));
      } else {
        for (const b of [1, 2]) {
          for (const s of [tones[1], tones[2]]) {
            events.push({ beat: start + b, dur: 1, midi: root - 12 + s,
              vel: 0.18 + rand() * 0.05, voice: 'acc', jitter: (rand() - 0.5) * 0.008 });
          }
        }
      }
    } else if (style === 'harp') {
      // rolling quaver arpeggio: root, fifth, octave, tenth, octave, fifth (one octave below the tune)
      const base = root - 24;
      const ladder = [tones[0], tones[2], tones[0] + 12, tones[1] + 12, tones[0] + 12, tones[2]];
      const up = vary && rand() < 0.25; // sometimes keep climbing instead of turning back
      if (up) ladder[4] = tones[2] + 12;
      ladder.forEach((s, k) => events.push({
        beat: start + k * 0.5, dur: 0.5, midi: base + s,
        vel: (k === 0 ? 0.36 : 0.26) + rand() * 0.06, voice: 'arp', jitter: (rand() - 0.5) * 0.012,
      }));
    } else {
      // celesta: a warm pad holding the chord, plus a faint high twinkle now and then
      for (const s of tones) {
        events.push({ beat: start, dur: B, midi: root - 12 + s, vel: 0.5, voice: 'pad', jitter: 0 });
      }
      if (i % 2 === 1 || (vary && rand() < 0.35)) {
        const s = tones[Math.floor(rand() * 3)] + 12;
        events.push({ beat: start + B - 1 + 0.5, dur: 0.5, midi: root + s,
          vel: 0.14 + rand() * 0.05, voice: 'echo', jitter: (rand() - 0.5) * 0.01 });
      }
    }

    // --- melody
    let pos = 0;
    const notes = def.melody[i];
    for (let n = 0; n < notes.length; n++) {
      let [deg, len] = notes[n];
      const first = n === 0;
      if (vary && !first && rand() < 0.14) deg = pentaNeighbour(deg, rand() < 0.5 ? -1 : 1);
      const accent = pos === 0 ? 1 : 0.86;
      const vel = (0.62 + rand() * 0.12) * accent;
      const jitter = (rand() - 0.5) * 0.012;
      if (vary && len >= 2 && rand() < 0.2) {
        // a little lilt: hold, then a soft neighbour note leading on
        const nb = pentaNeighbour(deg, rand() < 0.5 ? -1 : 1);
        events.push({ beat: start + pos, dur: len - 0.5, midi: root + degToSemi(deg), vel, voice: 'lead', jitter });
        events.push({ beat: start + pos + len - 0.5, dur: 0.5, midi: root + degToSemi(nb), vel: vel * 0.7, voice: 'lead', jitter: 0 });
      } else {
        events.push({ beat: start + pos, dur: len, midi: root + degToSemi(deg), vel, voice: 'lead', jitter });
      }
      // music-box: an occasional quiet octave echo, like a second tine
      if (style === 'music-box' && rep > 0 && len >= 1 && rand() < 0.16 && pos + 0.5 < B) {
        events.push({ beat: start + pos + 0.5, dur: 0.5, midi: root + degToSemi(deg) + 12,
          vel: 0.22, voice: 'echo', jitter: 0 });
      }
      pos += len;
    }
  }
  events.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
  return events;
}

/* ------------------------------------------------------------------ */
/* Audio helpers                                                        */
/* ------------------------------------------------------------------ */

function hasAudio(ctx) {
  return !!(ctx && typeof ctx.createGain === 'function' && typeof ctx.createOscillator === 'function');
}

function isOffline(ctx) {
  return !!(ctx && typeof ctx.startRendering === 'function');
}

function now(ctx) {
  const t = Number(ctx && ctx.currentTime);
  return Number.isFinite(t) ? t : 0;
}

function safeDisconnect(node) {
  try { node && node.disconnect && node.disconnect(); } catch { /* ignore */ }
}

const impulseCache = new WeakMap();

/** A warm reverb impulse: seeded, decaying, slightly darkened stereo noise. */
function reverbImpulse(ctx, secs = 2.6) {
  try {
    const cached = impulseCache.get(ctx);
    if (cached) return cached;
    const rate = ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(rate * secs));
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const data = buf.getChannelData(c);
      const rand = seededRandom(1234 + c * 77);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        const env = Math.pow(1 - x, 2.4) * Math.exp(-3 * x);
        lp += 0.45 * ((rand() * 2 - 1) - lp); // one-pole low-pass: warmer tail
        data[i] = lp * env * (i < rate * 0.012 ? i / (rate * 0.012) : 1);
      }
    }
    impulseCache.set(ctx, buf);
    return buf;
  } catch {
    return null;
  }
}

/** bus -> low-pass -> (dry + reverb) -> master -> destination. Returns the nodes. */
function buildChain(ctx, destination, { cutoff = 3600, wet = 0.32, gain = MASTER_GAIN, level = VOICE_GAIN } = {}) {
  const nodes = [];
  const bus = ctx.createGain(); nodes.push(bus);
  bus.gain.value = level;
  const master = ctx.createGain(); nodes.push(master);
  master.gain.value = gain;
  let tone = bus;
  if (typeof ctx.createBiquadFilter === 'function') {
    const lp = ctx.createBiquadFilter(); nodes.push(lp);
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    lp.Q.value = 0.5;
    bus.connect(lp);
    tone = lp;
  }
  const dry = ctx.createGain(); nodes.push(dry);
  dry.gain.value = 1 - wet * 0.5;
  tone.connect(dry);
  dry.connect(master);
  if (typeof ctx.createConvolver === 'function') {
    const ir = reverbImpulse(ctx);
    if (ir) {
      const conv = ctx.createConvolver(); nodes.push(conv);
      conv.normalize = true;
      conv.buffer = ir;
      const wetG = ctx.createGain(); nodes.push(wetG);
      wetG.gain.value = wet;
      tone.connect(conv);
      conv.connect(wetG);
      wetG.connect(master);
    }
  }
  master.connect(destination || ctx.destination);
  return { bus, master, nodes };
}

/**
 * One decaying oscillator partial into `out`. Returns the oscillator (already started/stopped).
 */
function partial(ctx, out, track, { type = 'sine', freq, t, peak, attack = 0.005, decay, detune = 0, hold = 0 }) {
  const g = ctx.createGain();
  const p = Math.max(0.0002, peak);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(p, t + attack);
  if (hold > 0) g.gain.setValueAtTime(p, t + attack + hold);
  const end = t + attack + hold + decay;
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.min(freq, 12000), t);
  if (detune) { try { o.detune.setValueAtTime(detune, t); } catch { /* ignore */ } }
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(end + 0.03);
  if (track) track(o, g);
  return o;
}

/** Plays one composed event at time t (seconds). */
function playEvent(ctx, out, style, ev, t, spb, track, rand) {
  const f = midiToFreq(ev.midi);
  const v = ev.vel;
  const det = () => (rand() - 0.5) * 8; // ±4 cents

  if (ev.voice === 'bass') {
    const len = Math.min(ev.dur * spb, 3.2);
    partial(ctx, out, track, { freq: f, t, peak: 0.34 * v, attack: 0.04, hold: len * 0.3, decay: len * 0.9 + 0.6 });
    partial(ctx, out, track, { type: 'triangle', freq: f * 2, t, peak: 0.05 * v, attack: 0.03, decay: 1.2 });
    return;
  }
  if (ev.voice === 'pad') {
    const len = ev.dur * spb;
    for (const d of [-7, 7]) {
      partial(ctx, out, track, { type: 'triangle', freq: f, t, peak: 0.045 * v, attack: 1.1, hold: Math.max(0, len - 1.1), decay: 1.6, detune: d });
    }
    return;
  }
  if (style === 'music-box') {
    // tine: detuned sine + triangle body, a quick bright "tink" two octaves up
    const decay = ev.voice === 'acc' ? 1.0 : 1.7;
    partial(ctx, out, track, { freq: f, t, peak: 0.34 * v, attack: 0.004, decay, detune: 3 + det() * 0.3 });
    partial(ctx, out, track, { type: 'triangle', freq: f, t, peak: 0.12 * v, attack: 0.004, decay: decay * 0.6, detune: -4 + det() * 0.3 });
    partial(ctx, out, track, { freq: f * 4.02, t, peak: 0.06 * v, attack: 0.002, decay: 0.16 });
    return;
  }
  if (style === 'harp') {
    const decay = ev.voice === 'lead' ? 2.8 : 2.1;
    partial(ctx, out, track, { type: 'triangle', freq: f, t, peak: 0.26 * v, attack: 0.006, decay, detune: det() * 0.4 });
    partial(ctx, out, track, { freq: f * 2, t, peak: 0.07 * v, attack: 0.004, decay: decay * 0.35 });
    partial(ctx, out, track, { freq: f * 3, t, peak: 0.025 * v, attack: 0.003, decay: 0.25 });
    return;
  }
  // celesta: airy sine with a soft fourth-partial chime that dies fast
  const decay = ev.voice === 'lead' ? 2.2 : 1.4;
  partial(ctx, out, track, { freq: f, t, peak: 0.3 * v, attack: 0.004, decay, detune: det() * 0.3 });
  partial(ctx, out, track, { freq: f * 2.0, t, peak: 0.05 * v, attack: 0.004, decay: decay * 0.4, detune: 5 });
  partial(ctx, out, track, { freq: f * 4.0, t, peak: 0.05 * v, attack: 0.002, decay: 0.3 });
}

/* ------------------------------------------------------------------ */
/* createLullaby                                                        */
/* ------------------------------------------------------------------ */

const NOOP = Object.freeze({ start() {}, stop() {}, fadeOut() { return Promise.resolve(); } });

export function createLullaby(audioCtx, destination, { style = 'music-box', seed } = {}) {
  if (!hasAudio(audioCtx)) return { ...NOOP };
  style = normalizeStyle(style);
  const def = LULLABIES[style];
  const spb = 60 / def.bpm;
  const loopBeats = def.chords.length * def.beats;
  const baseSeed = Number.isFinite(Number(seed)) ? Number(seed) : hashSeed(style, 'lullaby');

  let chain = null;
  let timer = null;
  let stopTimer = null;
  let running = false;
  let rep = 0;
  let events = [];
  let idx = 0;
  let loopStart = 0;
  let rand = seededRandom(1);
  const active = new Set();

  function track(osc, gain) {
    const pair = { osc, gain };
    active.add(pair);
    try {
      osc.onended = () => { active.delete(pair); safeDisconnect(osc); safeDisconnect(gain); };
    } catch { /* ignore */ }
  }

  function nextLoop() {
    events = composeLoop(style, baseSeed, rep);
    idx = 0;
  }

  function scheduleUntil(limit) {
    // schedule every event whose time falls before `limit`
    let guard = 0;
    while (running && guard++ < 100000) {
      if (idx >= events.length) {
        rep += 1;
        loopStart += loopBeats * spb;
        nextLoop();
        continue;
      }
      const ev = events[idx];
      const t = loopStart + ev.beat * spb + (ev.jitter || 0);
      if (t >= limit) break;
      idx += 1;
      try { playEvent(audioCtx, chain.bus, style, ev, Math.max(t, 0), spb, track, rand); } catch { /* ignore */ }
    }
  }

  function tick() {
    if (!running) return;
    scheduleUntil(now(audioCtx) + SCHEDULE_AHEAD);
  }

  function cleanup() {
    if (timer) { clearInterval(timer); timer = null; }
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    for (const { osc, gain } of active) {
      try { osc.onended = null; } catch { /* ignore */ }
      try { osc.stop(); } catch { /* ignore */ }
      safeDisconnect(osc);
      safeDisconnect(gain);
    }
    active.clear();
    if (chain) chain.nodes.forEach(safeDisconnect);
    chain = null;
  }

  function start() {
    if (running) return;
    try {
      cleanup();
      chain = buildChain(audioCtx, destination);
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function' && !isOffline(audioCtx)) {
        try { const p = audioCtx.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
      running = true;
      rep = 0;
      rand = seededRandom(hashSeed(style, baseSeed, 'timbre'));
      nextLoop();
      const t0 = now(audioCtx) + 0.08;
      loopStart = t0;
      const g = chain.master.gain;
      g.cancelScheduledValues(t0 - 0.08);
      g.setValueAtTime(0, t0 - 0.08);
      g.linearRampToValueAtTime(MASTER_GAIN, t0 + FADE_IN);
      if (isOffline(audioCtx)) {
        // an offline render cannot tick in real time: schedule its whole length now
        const total = (audioCtx.length || 0) / (audioCtx.sampleRate || 44100);
        scheduleUntil(Math.max(total, 1));
      } else {
        tick();
        timer = setInterval(tick, LOOKAHEAD_MS);
      }
    } catch {
      running = false;
      cleanup();
    }
  }

  function stop() {
    const wasRunning = running;
    running = false;
    try {
      if (wasRunning && chain && !isOffline(audioCtx)) {
        // a very quick fade so the stop never clicks, then free everything
        const t = now(audioCtx);
        const g = chain.master.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(Math.max(g.value || MASTER_GAIN, 0.0001), t);
        g.linearRampToValueAtTime(0, t + 0.05);
      }
    } catch { /* ignore */ }
    if (timer) { clearInterval(timer); timer = null; }
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    // free the nodes right after the 50 ms fade
    const old = chain;
    const oldActive = [...active];
    active.clear();
    chain = null;
    const free = () => {
      for (const { osc, gain } of oldActive) {
        try { osc.onended = null; } catch { /* ignore */ }
        try { osc.stop(); } catch { /* ignore */ }
        safeDisconnect(osc);
        safeDisconnect(gain);
      }
      if (old) old.nodes.forEach(safeDisconnect);
    };
    if (old && wasRunning && !isOffline(audioCtx)) {
      try { setTimeout(free, 80); } catch { free(); }
    } else {
      free();
    }
  }

  function fadeOut(secs = 4) {
    const d = Math.max(0.05, Number(secs) || 4);
    if (!running || !chain) return Promise.resolve();
    try {
      const t = now(audioCtx);
      const g = chain.master.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(g.value || MASTER_GAIN, 0.0001), t);
      g.exponentialRampToValueAtTime(0.0001, t + d);
    } catch { /* ignore */ }
    if (isOffline(audioCtx)) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        if (stopTimer) clearTimeout(stopTimer);
        stopTimer = setTimeout(() => { stopTimer = null; stop(); resolve(); }, d * 1000 + 30);
      } catch { stop(); resolve(); }
    });
  }

  return {
    start, stop, fadeOut,
    get style() { return style; },
    get playing() { return running; },
  };
}

/* ------------------------------------------------------------------ */
/* chime                                                                */
/* ------------------------------------------------------------------ */

export const CHIME_KINDS = ['twinkle', 'page', 'sleep'];

/** The notes of a chime as plain data: [{ at, midi, vel, decay }] (plus noise for 'page'). */
export function chimeRecipe(kind = 'twinkle') {
  if (kind === 'page') {
    return { notes: [{ at: 0.12, midi: 84, vel: 0.35, decay: 0.9 }, { at: 0.2, midi: 91, vel: 0.18, decay: 0.7 }], swish: true };
  }
  if (kind === 'sleep') {
    // a slow, sleepy fall down the C pentatonic: C7 ... C5, slowing as it goes
    const degs = [14, 12, 11, 9, 8, 7, 5, 4, 2, 0];
    let at = 0;
    const notes = degs.map((d, i) => {
      const n = { at, midi: 72 + degToSemi(d), vel: 0.5 - i * 0.025, decay: 1.2 + i * 0.12 };
      at += 0.13 + i * 0.03;
      return n;
    });
    return { notes, swish: false };
  }
  // twinkle: three soft rising bells
  return { notes: [
    { at: 0, midi: 88, vel: 0.4, decay: 0.9 },
    { at: 0.09, midi: 91, vel: 0.36, decay: 0.9 },
    { at: 0.18, midi: 96, vel: 0.3, decay: 1.3 },
  ], swish: false };
}

/** Plays a soft chime. Returns its length in seconds (0 if there is no audio). Never throws. */
export function chime(audioCtx, destination, kind = 'twinkle') {
  if (!hasAudio(audioCtx)) return 0;
  if (!CHIME_KINDS.includes(kind)) kind = 'twinkle';
  try {
    const chain = buildChain(audioCtx, destination, { cutoff: 5200, wet: 0.4, gain: 0.1, level: VOICE_GAIN });
    const t0 = now(audioCtx) + 0.02;
    const recipe = chimeRecipe(kind);
    let end = t0;
    for (const n of recipe.notes) {
      const t = t0 + n.at;
      const f = midiToFreq(n.midi);
      partial(audioCtx, chain.bus, null, { freq: f, t, peak: 0.5 * n.vel, attack: 0.004, decay: n.decay });
      partial(audioCtx, chain.bus, null, { freq: f * 2.01, t, peak: 0.1 * n.vel, attack: 0.003, decay: n.decay * 0.3 });
      end = Math.max(end, t + n.decay);
    }
    if (recipe.swish && typeof audioCtx.createBufferSource === 'function' && typeof audioCtx.createBiquadFilter === 'function') {
      // a soft paper "shhh": band-passed noise sweeping up then fading
      const rate = audioCtx.sampleRate || 44100;
      const len = Math.floor(rate * 0.5);
      const buf = audioCtx.createBuffer(1, len, rate);
      const data = buf.getChannelData(0);
      const rand = seededRandom(42);
      for (let i = 0; i < len; i++) data[i] = rand() * 2 - 1;
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(700, t0);
      bp.frequency.exponentialRampToValueAtTime(2600, t0 + 0.4);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48);
      src.connect(bp); bp.connect(g); g.connect(chain.bus);
      src.start(t0);
      src.stop(t0 + 0.5);
      end = Math.max(end, t0 + 0.5);
    }
    const length = end - t0 + 2.7; // plus the reverb tail
    if (!isOffline(audioCtx)) {
      try {
        const h = setTimeout(() => chain.nodes.forEach(safeDisconnect), length * 1000 + 200);
        if (h && typeof h.unref === 'function') h.unref(); // never keeps node alive
      } catch { /* ignore */ }
    }
    return length;
  } catch {
    return 0;
  }
}
