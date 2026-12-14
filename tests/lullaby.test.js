// Unit tests for Story Time's lullaby music (public/story/js/lullaby.js). No browser, no DOM.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLullaby, chime, MUSIC_NAMES, LULLABIES, composeLoop, loopSeconds, midiToFreq,
  chimeRecipe, MASTER_GAIN, SCHEDULE_AHEAD,
} from '../public/story/js/lullaby.js';

/* ---------- a minimal fake AudioContext that records what is built and scheduled ---------- */
function fakeParam(value = 0) {
  const calls = [];
  const p = { value, calls };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime',
    'setTargetAtTime', 'cancelScheduledValues']) {
    p[m] = (...args) => {
      if (m !== 'cancelScheduledValues' && !args.every(Number.isFinite)) throw new Error(`${m} non-finite`);
      if (m === 'exponentialRampToValueAtTime' && !(args[0] > 0)) throw new Error('exp ramp to <= 0');
      calls.push([m, ...args]);
      if (m !== 'cancelScheduledValues') p.value = args[0];
      return p;
    };
  }
  return p;
}

function fakeCtx({ sampleRate = 44100 } = {}) {
  const created = [];
  const oscillators = [];
  const ctx = {
    currentTime: 0, sampleRate, state: 'running',
    destination: { kind: 'destination', connect() {}, disconnect() {} },
    created, oscillators,
    resume() { return Promise.resolve(); },
  };
  function node(kind, extra = {}) {
    const n = { kind, connections: [], disconnected: false,
      connect(to) { n.connections.push(to); return to; },
      disconnect() { n.disconnected = true; n.connections = []; }, ...extra };
    created.push(n);
    return n;
  }
  ctx.createGain = () => node('gain', { gain: fakeParam(1) });
  ctx.createBiquadFilter = () => node('biquad', { type: 'lowpass', frequency: fakeParam(350), Q: fakeParam(1) });
  ctx.createConvolver = () => node('convolver', { buffer: null, normalize: true });
  ctx.createBuffer = (ch, len, rate) => {
    const data = Array.from({ length: ch }, () => new Float32Array(len));
    return { numberOfChannels: ch, length: len, sampleRate: rate, getChannelData: (c) => data[c] };
  };
  ctx.createBufferSource = () => node('source', { buffer: null, start() {}, stop() {} });
  ctx.createOscillator = () => {
    const o = node('osc', {
      type: 'sine', frequency: fakeParam(440), detune: fakeParam(0), startAt: null, stopAt: null, onended: null,
      start(t = 0) { o.startAt = t; }, stop(t = 0) { o.stopAt = t; },
    });
    oscillators.push(o);
    return o;
  };
  return ctx;
}

const freqOf = (o) => o.frequency.calls.find((c) => c[0] === 'setValueAtTime')[1];

/* ---------- tests ---------- */

test('imports in node without a DOM or Web Audio', () => {
  assert.equal(typeof globalThis.AudioContext, 'undefined');
  assert.equal(typeof createLullaby, 'function');
  assert.equal(typeof chime, 'function');
});

test('MUSIC_NAMES equals the contract', () => {
  assert.deepEqual(MUSIC_NAMES, ['music-box', 'harp', 'celesta']);
  assert.deepEqual(Object.keys(LULLABIES).sort(), [...MUSIC_NAMES].sort());
});

test('never throws without Web Audio', () => {
  for (const ctx of [undefined, null, {}, { createGain: 1 }]) {
    const l = createLullaby(ctx, null, { style: 'harp' });
    assert.doesNotThrow(() => { l.start(); l.fadeOut(2); l.stop(); l.stop(); });
    assert.equal(chime(ctx, null, 'sleep'), 0);
  }
  assert.doesNotThrow(() => createLullaby());
});

test('each lullaby is slow, 16-32 bars, and only uses pleasant pitches', () => {
  for (const name of MUSIC_NAMES) {
    const def = LULLABIES[name];
    assert.ok(def.bpm >= 60 && def.bpm <= 72, `${name} bpm`);
    assert.ok(def.chords.length >= 16 && def.chords.length <= 32, `${name} bars`);
    assert.equal(def.melody.length, def.chords.length);
    def.melody.forEach((bar, i) => {
      const beats = bar.reduce((s, [, b]) => s + b, 0);
      assert.equal(beats, def.beats, `${name} bar ${i + 1} has ${beats} beats`);
      for (const [deg] of bar) assert.ok([0, 1, 2, 4, 5].includes(((deg % 7) + 7) % 7), `${name} pentatonic`);
    });
    assert.equal(def.chords.at(-1), 0, `${name} ends on the home chord`);
    const secs = loopSeconds(name);
    assert.ok(secs > 30 && secs < 90, `${name} loop ${secs}s`);
    for (let rep = 0; rep < 6; rep++) {
      const ev = composeLoop(name, 7, rep);
      assert.ok(ev.length > 40);
      for (const e of ev) {
        assert.ok(e.midi >= 36 && e.midi <= 96, `${name} midi ${e.midi} out of range`);
        assert.ok(e.vel > 0 && e.vel <= 1);
        assert.ok(e.beat >= 0 && e.beat < def.chords.length * def.beats);
        assert.ok(Math.abs(e.jitter) <= 0.01);
      }
      const lead = ev.filter((e) => e.voice === 'lead').map((e) => e.midi);
      assert.ok(Math.min(...lead) >= 60 && Math.max(...lead) <= 92, `${name} lead range`);
      // no big leaps in the tune (max a sixth)
      for (let i = 1; i < lead.length; i++) assert.ok(Math.abs(lead[i] - lead[i - 1]) <= 9, `${name} leap`);
    }
  }
});

test('same seed gives the same notes; repeats vary a little; seeds differ', () => {
  for (const name of MUSIC_NAMES) {
    assert.deepEqual(composeLoop(name, 3, 2), composeLoop(name, 3, 2));
    assert.notDeepEqual(composeLoop(name, 3, 1), composeLoop(name, 3, 2));
    assert.notDeepEqual(composeLoop(name, 3, 1), composeLoop(name, 4, 1));
    // the variation is small: most of the tune stays the theme
    const a = composeLoop(name, 3, 0).filter((e) => e.voice === 'lead');
    const b = composeLoop(name, 3, 1).filter((e) => e.voice === 'lead');
    const theme = new Set(a.map((e) => `${e.beat}:${e.midi}`));
    const same = b.filter((e) => theme.has(`${e.beat}:${e.midi}`)).length;
    assert.ok(same / a.length > 0.7, `${name} keeps the theme (${same}/${a.length})`);
  }
});

test('createLullaby schedules notes ahead with a lookahead timer, and stop() clears it', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  try {
    for (const name of MUSIC_NAMES) {
      const ctx = fakeCtx();
      const l = createLullaby(ctx, ctx.destination, { style: name, seed: 11 });
      l.start();
      assert.ok(ctx.created.some((n) => n.kind === 'convolver' && n.buffer && n.buffer.length > 44100), 'reverb');
      assert.ok(ctx.created.some((n) => n.kind === 'biquad' && n.type === 'lowpass'), 'low-pass');
      // the master gain fades in to ~0.12 and is wired to the destination
      const master = ctx.created.find((n) => n.kind === 'gain' && n.connections.includes(ctx.destination));
      assert.ok(master, 'master to destination');
      const ramp = master.gain.calls.find((c) => c[0] === 'linearRampToValueAtTime');
      assert.ok(Math.abs(ramp[1] - MASTER_GAIN) < 1e-9 && ramp[2] > 1, 'soft fade-in');
      const first = ctx.oscillators.length;
      assert.ok(first > 0, `${name} scheduled the first notes`);
      // nothing is scheduled further ahead than the window
      for (const o of ctx.oscillators) assert.ok(o.startAt <= 0.08 + SCHEDULE_AHEAD + 0.02);
      // advance the clock 10 s in 25 ms ticks
      for (let i = 0; i < 400; i++) { ctx.currentTime += 0.025; mock.timers.tick(25); }
      assert.ok(ctx.oscillators.length > first * 3, `${name} kept scheduling`);
      for (const o of ctx.oscillators) {
        assert.ok(o.startAt <= ctx.currentTime + SCHEDULE_AHEAD + 0.02, 'within lookahead');
        assert.ok(o.stopAt > o.startAt, 'every note ends');
        const f = freqOf(o);
        assert.ok(f >= 60 && f <= 12000, `freq ${f}`);
      }
      // stop(): the timer is gone, no more notes, every node gets freed
      l.stop();
      const count = ctx.oscillators.length;
      for (let i = 0; i < 200; i++) { ctx.currentTime += 0.025; mock.timers.tick(25); }
      assert.equal(ctx.oscillators.length, count, 'no notes after stop');
      const chainNodes = ctx.created.filter((n) => ['biquad', 'convolver'].includes(n.kind));
      assert.ok(chainNodes.every((n) => n.disconnected), 'chain disconnected');
      assert.ok(master.disconnected, 'master disconnected');
      l.stop(); // twice is fine
    }
  } finally {
    mock.timers.reset();
  }
});

test('timing: notes land on the beat grid of the tempo', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  try {
    const ctx = fakeCtx();
    const l = createLullaby(ctx, ctx.destination, { style: 'harp', seed: 5 });
    l.start();
    for (let i = 0; i < 200; i++) { ctx.currentTime += 0.025; mock.timers.tick(25); }
    const spb = 60 / LULLABIES.harp.bpm;
    const starts = [...new Set(ctx.oscillators.map((o) => o.startAt))];
    for (const t of starts) {
      const halfBeats = (t - 0.08) / (spb / 2);
      assert.ok(Math.abs(halfBeats - Math.round(halfBeats)) * (spb / 2) < 0.012, `off-grid ${t}`);
    }
    l.stop();
  } finally {
    mock.timers.reset();
  }
});

test('same seed schedules identical audio', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  try {
    const run = (seed) => {
      const ctx = fakeCtx();
      const l = createLullaby(ctx, ctx.destination, { style: 'celesta', seed });
      l.start();
      for (let i = 0; i < 120; i++) { ctx.currentTime += 0.025; mock.timers.tick(25); }
      l.stop();
      return ctx.oscillators.map((o) => [o.type, +o.startAt.toFixed(5), +freqOf(o).toFixed(3)]);
    };
    assert.deepEqual(run(9), run(9));
    assert.notDeepEqual(run(9), run(10));
  } finally {
    mock.timers.reset();
  }
});

test('fadeOut ramps down and then stops', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  try {
    const ctx = fakeCtx();
    const l = createLullaby(ctx, ctx.destination, { style: 'music-box', seed: 1 });
    l.start();
    assert.equal(l.playing, true);
    const p = l.fadeOut(3);
    const master = ctx.created.find((n) => n.kind === 'gain' && n.connections.includes(ctx.destination));
    const last = master.gain.calls.at(-1);
    assert.equal(last[0], 'exponentialRampToValueAtTime');
    assert.ok(last[1] < 0.001 && Math.abs(last[2] - 3) < 0.01);
    for (let i = 0; i < 130; i++) { ctx.currentTime += 0.025; mock.timers.tick(25); }
    await p;
    assert.equal(l.playing, false);
  } finally {
    mock.timers.reset();
  }
});

test('offline contexts get the whole render scheduled up front', () => {
  const ctx = fakeCtx();
  ctx.length = 44100 * 20;
  ctx.startRendering = () => Promise.resolve();
  const l = createLullaby(ctx, ctx.destination, { style: 'music-box', seed: 2 });
  l.start();
  const latest = Math.max(...ctx.oscillators.map((o) => o.startAt));
  assert.ok(latest > 19 && latest < 20.1, `latest note ${latest}`);
  l.stop();
});

test('chimes: twinkle, page, sleep', () => {
  for (const kind of ['twinkle', 'page', 'sleep', 'nonsense']) {
    const ctx = fakeCtx();
    const secs = chime(ctx, ctx.destination, kind);
    assert.ok(secs > 0 && secs < 8, `${kind} length ${secs}`);
    assert.ok(ctx.oscillators.length >= 2);
    for (const o of ctx.oscillators) assert.ok(freqOf(o) < 12000);
  }
  const sleep = chimeRecipe('sleep').notes;
  for (let i = 1; i < sleep.length; i++) {
    assert.ok(sleep[i].midi < sleep[i - 1].midi, 'sleep descends');
    assert.ok(sleep[i].at > sleep[i - 1].at);
  }
  const ctx = fakeCtx();
  chime(ctx, ctx.destination, 'page');
  assert.ok(ctx.created.some((n) => n.kind === 'source'), 'page has a soft swish');
  assert.ok(midiToFreq(69) === 440);
});
