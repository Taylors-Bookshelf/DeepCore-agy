// Preserved & refined acoustic audio engine:
// - Exact v3.0.1 ambient C-major pentatonic music (createMusic)
// - All 28 hand-tuned modal-synthesis sounds
// - All 6 locked Checkpoint 3 upgrades:
//   clear: A (v2.9.2 Kalimba) · prism: B (Tink + Prism Chord) · blast: B (Deep Acoustic Thump + Rubble)
//   place: B (Warmer Stone) · reroll: A (Warm Wood Shuffle) · key: B (Radiant Bell Cascade)

let ac = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let music = null;
let musicHold = false;
let lastAudioTime = 0;
let lastAudioCheckAt = 0;
let needsRebuildOnGesture = false;

const audioState = {
  sfxOn: true,
  musicOn: true,
  sfxVol: 70,
  musicVol: 50,
  reduceMotion: false,
};

function createMusic(ctx, dest) {
  let nodes = [];
  let timers = [];
  let on = false;
  const BEAT = 0.78;
  const root = 261.63;
  const hz = (semi) => root * Math.pow(2, semi / 12);
  const chords = [
    { r: 0, tones: [0, 4, 7, 12] },
    { r: -5, tones: [-5, -1, 2, 7] },
    { r: -3, tones: [-3, 0, 4, 9] },
    { r: -7, tones: [-7, -3, 0, 5] },
  ];
  const scale = [0, 2, 4, 7, 9];
  const note = (i) => scale[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);

  function start() {
    if (on) return;
    on = true;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, ctx.currentTime);
    out.connect(dest);
    out.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 2.5);

    const dry = ctx.createGain();
    dry.gain.value = 0.8;
    dry.connect(out);

    const echo = ctx.createDelay(1.5);
    echo.delayTime.value = BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const elp = ctx.createBiquadFilter();
    elp.type = 'lowpass';
    elp.frequency.value = 1400;
    echo.connect(elp);
    elp.connect(fb);
    fb.connect(echo);
    elp.connect(out);

    const send = ctx.createGain();
    send.gain.value = 0.5;
    send.connect(echo);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    lp.Q.value = 0.3;
    lp.connect(dry);
    lp.connect(send);
    nodes = [out, dry, echo, fb, elp, send, lp];

    const voice = (freq, t, len, type, peak, bright) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      o.type = type;
      o.frequency.value = freq;
      f.type = 'lowpass';
      f.frequency.value = bright;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(f);
      f.connect(g);
      g.connect(dry);
      g.connect(send);
      o.start(t);
      o.stop(t + len + 0.05);
    };

    const pluck = (semi, t, peak) => {
      voice(hz(semi), t, 1.5, 'triangle', peak, 1200);
      voice(hz(semi), t, 1.8, 'sine', peak * 0.6, 900);
    };

    const pad = (c, t, len) => {
      c.tones.slice(0, 3).forEach((s, k) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = hz(s - 12);
        o.detune.value = (k - 1) * 5;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.07, t + 1.4);
        g.gain.setValueAtTime(0.07, t + len - 1.6);
        g.gain.linearRampToValueAtTime(0, t + len + 0.4);
        o.connect(g);
        g.connect(lp);
        o.start(t);
        o.stop(t + len + 0.5);
      });
    };

    let bar = 0, step = 0, pos = 6, next = ctx.currentTime + 0.4;
    let timer = 0;
    const plan = () => {
      if (!on) return;
      if (next < ctx.currentTime) next = ctx.currentTime + 0.1;
      while (next < ctx.currentTime + 2.5) {
        const c = chords[Math.floor(bar / 2) % 4];
        const beatInBar = step % 4;
        if (step % 8 === 0) pad(c, next, BEAT * 8);
        if (beatInBar === 0) pluck(c.r - 12, next, 0.16);
        if (beatInBar === 2) pluck(c.r - 5, next, 0.11);
        const quiet = Math.floor(bar / 2) % 4 === 3 && step % 8 >= 4;
        if (!quiet) {
          [0, 0.5].forEach((off) => {
            if (Math.random() < (off ? 0.28 : 0.62)) {
              const goal = 4 + Math.round(Math.random() * 4);
              pos += Math.max(-2, Math.min(2, Math.round((goal - pos) * 0.4 + (Math.random() * 3 - 1.5))));
              pos = Math.max(2, Math.min(9, pos));
              pluck(note(pos), next + off * BEAT, 0.07 + Math.random() * 0.03);
            }
          });
        }
        step++;
        if (step % 4 === 0) bar++;
        next += BEAT;
      }
      clearTimeout(timer);
      timer = setTimeout(plan, 900);
      timers = [timer];
    };
    plan();
  }

  function stop() {
    if (!on) return;
    on = false;
    timers.forEach(clearTimeout);
    timers = [];
    const [out] = nodes;
    try {
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    } catch {}
    const old = nodes;
    nodes = [];
    setTimeout(() => old.forEach((n) => { try { n.disconnect(); } catch {} }), 2500);
  }

  return { start, stop, isOn: () => on };
}

function bindCtxLifecycle(ctx) {
  try {
    ctx.addEventListener('statechange', () => {
      if (ctx !== ac) return;
      if (ctx.state === 'interrupted') {
        // iOS phone call / Siri / alarm interruption: stop scheduler cleanly & recover on return!
        stopMusic();
        needsRebuildOnGesture = true;
      } else if (ctx.state === 'running') {
        lastAudioTime = ctx.currentTime;
        lastAudioCheckAt = Date.now();
        if (wantMusic() && (!music || !music.isOn())) startMusic();
      } else if (ctx.state === 'closed') {
        needsRebuildOnGesture = true;
      }
    });
  } catch {}
}

function teardownCtx() {
  stopMusic();
  music = null;
  const old = ac;
  ac = null;
  master = null;
  sfxBus = null;
  musicBus = null;
  if (old) { try { old.close(); } catch {} }
}

function getCtx() {
  if (!ac && typeof window !== 'undefined') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = 1;
      sfxBus = ac.createGain();
      musicBus = ac.createGain();
      sfxBus.connect(master);
      musicBus.connect(master);
      const comp = ac.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ac.destination);
      applyBusVolumes();
      bindCtxLifecycle(ac);
      lastAudioTime = ac.currentTime;
      lastAudioCheckAt = Date.now();
      needsRebuildOnGesture = false;
    } catch {
      ac = null;
    }
  }
  return ac;
}

function isAudioClockFrozen(c) {
  if (!c) return false;
  if (c.state === 'closed' || c.state === 'interrupted') return true;
  if (c.state === 'running') {
    const now = Date.now();
    if (lastAudioCheckAt > 0 && now - lastAudioCheckAt > 350) {
      const frozen = Math.abs(c.currentTime - lastAudioTime) < 0.0005;
      lastAudioTime = c.currentTime;
      lastAudioCheckAt = now;
      return frozen;
    }
    if (lastAudioCheckAt === 0) {
      lastAudioTime = c.currentTime;
      lastAudioCheckAt = now;
    }
  }
  return false;
}

const wantMusic = () => audioState.musicOn && !musicHold;

function startMusic() {
  const c = getCtx();
  if (!c || !wantMusic()) return;
  if (!music) music = createMusic(c, musicBus);
  if (!music.isOn()) music.start();
}

export function stopMusic() {
  if (music && music.isOn()) music.stop();
}

export function setMusicHold(hold) {
  musicHold = !!hold;
  if (musicHold) stopMusic();
  else if (wantMusic()) wakeAudio();
}

function applyBusVolumes() {
  if (sfxBus) sfxBus.gain.value = audioState.sfxOn ? Math.max(0, Math.min(1, audioState.sfxVol / 100)) : 0;
  if (musicBus) musicBus.gain.value = audioState.musicOn ? Math.max(0, Math.min(1, audioState.musicVol / 100)) : 0;
}

export function configureAudio({ sfxOn, musicOn, sfxVol, musicVol, reduceMotion } = {}) {
  if (sfxOn !== undefined) audioState.sfxOn = !!sfxOn;
  if (musicOn !== undefined) audioState.musicOn = !!musicOn;
  if (sfxVol !== undefined) audioState.sfxVol = +sfxVol;
  if (musicVol !== undefined) audioState.musicVol = +musicVol;
  if (reduceMotion !== undefined) audioState.reduceMotion = !!reduceMotion;
  applyBusVolumes();
  if (wantMusic()) wakeAudio();
  else stopMusic();
}

export function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  if (ac && (needsRebuildOnGesture || ac.state === 'closed' || ac.state === 'interrupted' || isAudioClockFrozen(ac))) {
    teardownCtx();
  }
  const c = getCtx();
  if (!c) return;
  if (c.state !== 'running') {
    c.resume().then(() => {
      if (c !== ac) return;
      lastAudioTime = c.currentTime;
      lastAudioCheckAt = Date.now();
      needsRebuildOnGesture = false;
      if (wantMusic()) startMusic();
    }).catch(() => {
      // If iOS refuses resume on a broken interrupted context, rebuild cleanly inside this gesture
      teardownCtx();
      const fresh = getCtx();
      if (fresh) fresh.resume().then(() => { if (wantMusic()) startMusic(); }).catch(() => {});
    });
  } else if (wantMusic() && (!music || !music.isOn())) {
    startMusic();
  }
  try {
    const b = c.createBuffer(1, 1, 22050);
    const src = c.createBufferSource();
    src.buffer = b;
    src.connect(c.destination);
    src.start(0);
  } catch {}
}

export function wakeAudio() {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  if (!ac) return;
  if (ac.state === 'interrupted' || ac.state === 'closed' || isAudioClockFrozen(ac)) {
    needsRebuildOnGesture = true;
    teardownCtx();
    const fresh = getCtx();
    if (!fresh) return;
    fresh.resume().then(() => {
      needsRebuildOnGesture = false;
      if (wantMusic()) startMusic();
    }).catch(() => { needsRebuildOnGesture = true; });
    return;
  }
  const go = () => {
    lastAudioTime = ac ? ac.currentTime : 0;
    lastAudioCheckAt = Date.now();
    if (wantMusic() && (!music || !music.isOn())) startMusic();
  };
  if (ac.state !== 'running') ac.resume().then(go).catch(() => { needsRebuildOnGesture = true; });
  else go();
}

if (typeof document !== 'undefined') {
  ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach((ev) =>
    document.addEventListener(ev, unlockAudio, { capture: true, passive: true })
  );
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.visibilityState === 'visible') {
      // Returning from phone call or background: re-verify clock & recover after brief iOS audio-session handoff
      wakeAudio();
      setTimeout(wakeAudio, 320);
    } else {
      stopMusic();
      if (ac.state === 'running') ac.suspend().catch(() => {});
    }
  });
  window.addEventListener('pageshow', () => { wakeAudio(); setTimeout(wakeAudio, 300); });
  window.addEventListener('focus', () => { wakeAudio(); setTimeout(wakeAudio, 300); });
  setInterval(() => {
    if (ac && document.visibilityState === 'visible') {
      if (isAudioClockFrozen(ac) || (wantMusic() && (ac.state !== 'running' || !music || !music.isOn()))) {
        wakeAudio();
      }
    }
  }, 3000);
}

// Modal synthesis primitives (C major pentatonic)
const semi = (s) => 261.63 * Math.pow(2, s / 12);
const PENTA = [0, 2, 4, 7, 9];
const pn = (i) => PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
const jit = (s, amt = 0.12) => s + (Math.random() * 2 - 1) * amt;

function sfxAt(w) {
  if (!audioState.sfxOn) return null;
  const c = getCtx();
  if (!c || c.state !== 'running') return null;
  return [c, c.currentTime + 0.025 + w];
}

const bq = (c, type, f, q = 0.7) => {
  const x = c.createBiquadFilter();
  x.type = type;
  x.frequency.value = f;
  x.Q.value = q;
  return x;
};

function modal(f, w, p, parts, bright = 9000, att = 0.002) {
  const a = sfxAt(w);
  if (!a) return;
  const [c, t] = a;
  try {
    const g = c.createGain();
    const lp = bq(c, 'lowpass', bright);
    g.gain.value = p;
    g.connect(lp);
    lp.connect(sfxBus);
    parts.forEach(([r, amp, d]) => {
      const o = c.createOscillator();
      const e = c.createGain();
      o.frequency.value = f * r;
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(amp, t + att);
      e.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(e);
      e.connect(g);
      o.start(t);
      o.stop(t + d + 0.03);
    });
  } catch {}
}

function noiseHit(w, p, dur, shape, filt) {
  const a = sfxAt(w);
  if (!a) return;
  const [c, t] = a;
  try {
    const n = Math.max(1, Math.floor(c.sampleRate * dur));
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i / n);
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = b;
    g.gain.value = p;
    let node = s;
    filt(c, t).forEach((f) => { node.connect(f); node = f; });
    node.connect(g);
    g.connect(sfxBus);
    s.start(t);
  } catch {}
}

const click = (w = 0, p = 0.03, f = 2500, dur = 0.014, q = 1.2) =>
  noiseHit(w, p, dur, (x) => Math.pow(1 - x, 3), (c) => [bq(c, 'bandpass', f, q)]);
const dull = (w = 0, p = 0.08, cut = 700, dur = 0.09) =>
  noiseHit(w, p, dur, (x) => Math.pow(1 - x, 2.5), (c) => [bq(c, 'lowpass', cut), bq(c, 'highpass', 110)]);
const wash = (w = 0, dur = 0.55, p = 0.055, from = 1200, to = 340, att = 0.04) =>
  noiseHit(w, p, dur, (x) => Math.min(1, (x * dur) / att) * Math.pow(1 - x, 1.8), (c, t) => {
    const lp = bq(c, 'lowpass', from);
    lp.frequency.setValueAtTime(from, t);
    lp.frequency.exponentialRampToValueAtTime(to, t + dur);
    return [lp, bq(c, 'highpass', 140)];
  });

const MAR = [[1, 1, 0.55], [3.99, 0.32, 0.12], [10.65, 0.07, 0.035]];
const KAL = [[1, 1, 1.1], [5.4, 0.16, 0.14], [13.1, 0.04, 0.03]];
const CRY = [[1, 1, 1.9], [2.32, 0.42, 1], [4.25, 0.2, 0.5], [6.63, 0.08, 0.25]];
const BEL = [[1, 1, 1.5], [2, 0.45, 0.9], [3.01, 0.22, 0.45], [4.17, 0.1, 0.22]];
const PNO = [[1, 1, 1.3], [2, 0.32, 0.6], [3, 0.1, 0.28], [4, 0.04, 0.12]];
const WOOD = [[1, 1, 0.075], [2.57, 0.42, 0.035], [4.1, 0.14, 0.02]];
const STONE = [[1, 1, 0.055], [1.58, 0.58, 0.036], [2.31, 0.28, 0.025], [3.4, 0.1, 0.018]];
const TINK = [[1, 1, 0.4], [2.76, 0.45, 0.2], [5.4, 0.2, 0.09], [8.93, 0.07, 0.045]];

const mar = (s, w = 0, p = 0.11) => { modal(semi(s), w, p, MAR, 6000); click(w, p * 0.15, 3200, 0.006); };
const marS = (s, w = 0, p = 0.07, bright = 1900) => modal(semi(s), w, p, MAR, bright, 0.005);
const kal = (s, w = 0, p = 0.09) => modal(semi(s), w, p, KAL, 7000);
const kalS = (s, w = 0, p = 0.06, bright = 2600) => modal(semi(s), w, p, KAL, bright, 0.006);
const cry = (s, w = 0, p = 0.07) => modal(semi(s), w, p, CRY, 9000);
const bel = (s, w = 0, p = 0.07) => modal(semi(s), w, p, BEL, 7000);
const pno = (s, w = 0, p = 0.1, bright = 2400) => modal(semi(s), w, p, PNO, bright, 0.004);
const wood = (s, w = 0, p = 0.1) => { modal(semi(s), w, p, WOOD, 3800, 0.001); click(w, p * 0.2, 1800, 0.008); };
const stone = (s, w = 0, p = 0.09, bright = 3200) => { modal(semi(s), w, p, STONE, bright, 0.0015); click(w, p * 0.28, 1650, 0.014, 0.75); };
const stoneS = (s, w = 0, p = 0.06, bright = 2000) => { modal(semi(s), w, p, STONE, bright, 0.004); click(w, p * 0.18, 1200, 0.016, 0.7); };
const tnk = (s, w = 0, p = 0.06) => { modal(semi(s), w, p, TINK, 10000, 0.001); click(w, p * 0.2, 6000, 0.004); };

const GL = [24, 26, 28, 31, 33, 36];
const glints = (w = 0, n = 6, p = 0.03, gap = 0.06) => {
  for (let k = 0; k < n; k++) {
    modal(semi(GL[Math.floor(Math.random() * GL.length)]), w + k * gap + Math.random() * 0.015, p, [[1, 1, 0.35], [2.76, 0.2, 0.08]], 9000, 0.001);
  }
};

function sOsc(w, type, f0, f1, glide, len, p, cut) {
  const a = sfxAt(w);
  if (!a) return;
  const [c, t] = a;
  try {
    const o = c.createOscillator();
    const g = c.createGain();
    const lp = bq(c, 'lowpass', cut);
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + glide);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(p, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(lp);
    lp.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + len + 0.03);
  } catch {}
}

const thump = (w = 0, p = 0.12, lo = 52) => sOsc(w, 'sine', lo * 2.1, lo, 0.3, 0.38, p, 4000);
const bubble = (s, w = 0, p = 0.05, up = true, len = 0.16) => {
  const f = semi(s);
  sOsc(w, 'sine', up ? f * 0.6 : f * 1.35, f, len * 0.45, len, p, 3200);
};

function body(f, w = 0, dur = 0.26, p = 0.13, drop = 0.55) {
  const a = sfxAt(w);
  if (!a) return;
  const [c, t] = a;
  try {
    const o = c.createOscillator();
    const ws = c.createWaveShaper();
    const g = c.createGain();
    const lp = bq(c, 'lowpass', 2200);
    const cur = new Float32Array(256);
    for (let i = 0; i < 256; i++) cur[i] = Math.tanh(2.1 * (i / 128 - 1));
    ws.curve = cur;
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * drop, t + dur);
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(p, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(ws);
    ws.connect(g);
    g.connect(lp);
    lp.connect(sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {}
}

const thunk = (w = 0, p = 0.13, f = 170) => { body(f, w, 0.3, p, 0.55); dull(w, p * 0.8, 750, 0.1); };

function swell(ss, w = 0, len = 1.8, p = 0.035, att = 0.5) {
  const a = sfxAt(w);
  if (!a) return;
  const [c, t] = a;
  try {
    ss.forEach((s, k) => {
      const o = c.createOscillator();
      const g = c.createGain();
      const lp = bq(c, 'lowpass', 1600);
      o.type = 'sine';
      o.frequency.value = semi(s);
      o.detune.value = k % 2 ? 5 : -5;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(p, t + att);
      g.gain.setValueAtTime(p, t + len * 0.5);
      g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(lp);
      lp.connect(g);
      g.connect(sfxBus);
      o.start(t);
      o.stop(t + len + 0.05);
    });
  } catch {}
}

export function blip(freq, dur = 0.08, type = 'triangle', vol = 0.05, when = 0) {
  const a = sfxAt(when);
  if (!a) return;
  const [c, t] = a;
  try {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.72, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {}
}

// Complete sound suite with all 6 locked Checkpoint 3 picks
export const SND = {
  // Pick B: Slightly Warmer Stone
  place: () => stone(jit(-7, 0.35), 0, 0.075, 2500),
  // Boosted Kalimba + sparkling harmonic fanfare on line clears, combos, streaks & all-clears!
  clear: (lines = 1, streak = 1) => {
    const base = 5 + Math.min(Math.max(0, streak - 1), 8);
    const count = Math.min(5, 2 + Math.max(1, lines));
    for (let j = 0; j < count; j++) {
      kal(pn(base + j), j * 0.048, 0.095);
    }
    if (lines >= 2) {
      bel(pn(base + count), 0.14, 0.055);
      glints(0.16, lines + 2, 0.022);
    }
  },
  praise: () => { pno(7, 0, 0.032); pno(12, 0.08, 0.024); },
  // Pick B: Tink + Shimmering Prism Chord (gems & Prism Ore)
  gem: () => { tnk(31, 0.08, 0.055); [16, 19, 24, 28].forEach((s, j) => cry(s, 0.12 + j * 0.045, 0.036)); glints(0.24, 5, 0.024); },
  prism: () => { tnk(33, 0.04, 0.06); [12, 16, 19, 24, 28].forEach((s, j) => cry(s, 0.08 + j * 0.05, 0.042)); glints(0.28, 6, 0.026); },
  // Pick B: Deep Acoustic Thump + Stone Rubble (Blast Charge)
  blastBoom: (w = 0) => {
    thump(w, 0.18, 46);
    body(135, w, 0.34, 0.16, 0.45);
    dull(w + 0.01, 0.12, 650, 0.14);
    wash(w + 0.03, 0.62, 0.08, 1250, 290, 0.04);
  },
  // Pick A: Warm Wood Shuffle (Banked Streak Re-Roll)
  reroll: () => {
    [4, 7, 9, 12, 16].forEach((s, j) => wood(jit(s, 0.25), j * 0.048, 0.085));
    marS(12, 0.24, 0.06, 2200);
  },
  // Pick B: Radiant Bell Cascade (Prism Key Forged)
  prismKey: () => {
    swell([0, 7, 12], 0, 2.0, 0.032, 0.3);
    [12, 16, 19, 24, 28, 31, 36].forEach((s, j) => bel(s, 0.06 + j * 0.085, 0.065));
    glints(0.45, 8, 0.028);
  },
  combo: (n) => {
    if (n <= 2) { kal(16, 0, 0.10); kal(19, 0.09, 0.105); bel(24, 0.18, 0.052); glints(0.20, 4, 0.022); }
    else if (n === 3) { kal(12, 0, 0.10); kal(16, 0.08, 0.105); kal(19, 0.16, 0.11); bel(24, 0.24, 0.068); glints(0.26, 6, 0.026); }
    else { mar(-12, 0, 0.11); [12, 14, 16, 19, 21, 24].forEach((s, j) => kal(s, j * 0.065, 0.095)); bel(28, 0.36, 0.075); glints(0.38, 8, 0.028); }
  },
  callout: (st) => {
    const l = Math.min(10, Math.max(0, Math.floor((st - 2) * 1.2)));
    [9, 12, 16, 21].forEach((s, j) => kalS(s + l, j * 0.055, 0.068));
    bel(19 + l, 0.22, 0.048);
  },
  dim: () => cry(0, 0, 0.042),
  cartLand: (idx = 0) => {
    const step = pn(Math.min(14, 5 + (idx % 8)));
    cry(step + 12, 0, 0.038);
    tnk(step + 24, 0.025, 0.022);
  },
  cartRoll: () => {
    [0, 0.11, 0.21, 0.30].forEach((t, j) => {
      wood(pn(3 + j), t, 0.034 + j * 0.004);
      tnk(pn(10 + j), t + 0.02, 0.018);
    });
    bel(16, 0.34, 0.05);
  },
  starGain: (starNum = 1) => {
    const notes = starNum >= 3 ? [12, 16, 19, 24] : starNum === 2 ? [12, 16, 19] : [12, 16];
    notes.forEach((s, j) => bel(s, j * 0.08, 0.058));
    glints(0.18, 2 + starNum, 0.024);
  },
  lost: () => mar(-5, 0, 0.022),
  allClear: () => {
    swell([0, 7, 12], 0, 1.5, 0.032, 0.25);
    [0, 4, 7, 12, 16, 19, 24, 28].forEach((s, j) => mar(s, j * 0.052, 0.11));
    bel(24, 0.38, 0.082);
    bel(31, 0.50, 0.072);
    glints(0.45, 9, 0.028);
  },
  find: () => {
    swell([0, 7], 0, 1.1, 0.026, 0.2);
    [12, 16, 19, 24, 28].forEach((s, j) => kal(s, 0.06 + j * 0.075, 0.095));
    bel(24, 0.36, 0.065);
    glints(0.42, 7, 0.026);
  },
  chestCrack: () => {
    stone(jit(-4, 0.3), 0, 0.11, 2200);
    thump(0.02, 0.10, 62);
    dull(0.03, 0.09, 900, 0.12);
  },
  chestOpen: () => {
    wood(7, 0, 0.08);
    [12, 16, 19, 24, 28, 31].forEach((s, j) => cry(s, 0.06 + j * 0.055, 0.048));
    bel(24, 0.24, 0.072);
    glints(0.28, 8, 0.028);
  },
  drill: () => { for (let j = 0; j < 8; j++) wood(pn(12 - j), j * 0.04, 0.07); cry(24, 0.36, 0.05); },
  sledge: () => { thunk(0, 0.12, 155); SND.blastBoom(0.02); [0, 4, 7].forEach((s, j) => marS(s, 0.55 + j * 0.05, 0.055, 1400)); },
  potion: () => { for (let j = 0; j < 5; j++) bubble(pn(10 + j), j * 0.07, 0.05); },
  wore: () => bubble(12, 0, 0.045),
  saved: () => { swell([0, 7], 0, 1.4, 0.025, 0.3); [12, 19, 24].forEach((s, j) => cry(s, 0.05 + j * 0.1, 0.05)); },
  mined: () => { [-5, 2, 7].forEach((s, j) => pno(s, j * 0.04, 0.06)); [0, 4, 7, 12].forEach((s, j) => pno(s, 0.3 + j * 0.04, 0.07)); },
  noStar: () => { wood(4, 0, 0.07); wood(0, 0.12, 0.07); },
  caveIn: () => { [0, 0.14, 0.32].forEach((w, j) => stoneS(jit(pn(6 - j * 2), 0.3), w, 0.05, 1800)); marS(-5, 0.5, 0.065, 1400); },
  craft: () => { wood(4, 0, 0.07); wood(7, 0.1, 0.07); mar(16, 0.22, 0.1); },
  forge: () => { [0, 0.2, 0.4].forEach((w) => { thump(w, 0.05, 90); tnk(7, w, 0.05); }); bel(24, 0.62, 0.07); },
  build: () => { [0, 4, 7].forEach((s, j) => pno(s, j * 0.04, 0.06)); bel(12, 0.15, 0.055); bel(19, 0.28, 0.055); },
  belt: () => wood(12, 0, 0.07),
  notice: () => cry(19, 0, 0.04),
  coal: (q) => wood(pn(8 + Math.min(q, 6)), 0, 0.055),
  hint: () => cry(24, 0, 0.045),
  nudge: () => { stone(0, 0, 0.06); stone(0, 0.12, 0.06); },
  vol: () => mar(12, 0, 0.11),
  core: () => [-5, 0, 4, 7].forEach((s, j) => cry(s, j * 0.4, 0.05)),
  portal: () => { swell([-12, 0, 4, 7, 12], 0, 3.2, 0.03, 1); [0, 4, 7, 12, 16, 19, 24, 28].forEach((s, j) => kal(s, j * 0.17, 0.08)); },
};

export function buzz(pattern) {
  if (!audioState.sfxOn || audioState.reduceMotion) return;
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

export function getAudioStatus() {
  return {
    state: ac ? ac.state : 'uninitialized',
    musicPlaying: !!(music && music.isOn()),
    ...audioState,
  };
}
