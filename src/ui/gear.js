// Equipment, played out in three beats: the wait, the hit, and what is left behind. The rules have already run and
// saved by the time any of this shows. Blocks the tool removed stand as cracking blocks until their moment comes.
import { N } from '../core.js';
import { G } from '../state.js';
import { SND, buzz, soundAt } from '../audio.js';
import { stamp } from './px/engine.js';
import {
  CRACK_RIPPLE_S, act, crackTime, cue, freeze, kick, onScreen, pixelDisc, pixelGlow, shake, spawnBlastWave, spawnBlockBreak,
  spawnFalls, spawnLineSweep, spawnSmoke, spawnSparks,
} from './effects.js';

const FUSE_S = 0.95, CHAIN_S = 0.24;       // Blast Charge: burn time, then the wait before each charge it sets off
const SPIN_S = 0.32, BITE_S = 0.062;       // Star Drill: spin-up at the wall, then time per block
const SWING_S = 0.5;                       // Sledgehammer: up and over
const HUM_S = 0.55, PULL_S = 0.07;         // Matter Extractor: gathering, then time per step away
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// A sprite turned by `deg` and kept on the art grid
const turnedArt = new Map();
function turned(key, deg, { size = 32, flip = false } = {}) {
  const id = `${key}/${deg}/${size}/${flip}`;
  if (turnedArt.has(id)) return turnedArt.get(id);
  const img = stamp(key, size), w = Math.ceil(size * 1.5), cv = document.createElement('canvas');
  cv.width = cv.height = w;
  const x = cv.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.translate(w / 2, w / 2);
  x.rotate((deg * Math.PI) / 180);
  if (flip) { x.rotate(-Math.PI / 4); x.scale(1, -1); x.rotate(Math.PI / 4); }
  x.drawImage(img, -size / 2, -size / 2);
  turnedArt.set(id, cv);
  return cv;
}
let whiteCharge = null;
function whiteOut(img) {
  if (whiteCharge) return whiteCharge;
  whiteCharge = document.createElement('canvas');
  whiteCharge.width = whiteCharge.height = 32;
  const x = whiteCharge.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fffbe6';
  x.fillRect(0, 0, 32, 32);
  return whiteCharge;
}
const put = (ctx, img, cx, cy, u, k = 1) => {
  const w = img.width * u * k;
  ctx.drawImage(img, Math.round((cx - w / 2) / u) * u, Math.round((cy - w / 2) / u) * u, w, w);
};

// The rest of the board goes dark; the squares in question stay lit
function spotlight(r0, c0, r1, c1, at, dur, most = 0.55) {
  act('board', at, dur, (ctx, t, age, cell) => {
    const W = N * cell;
    ctx.fillStyle = `rgba(10, 4, 8, ${(Math.ceil(Math.min(1, age * 5, (1 - t) * 6) * 5) / 5 * most).toFixed(2)})`;
    ctx.fillRect(0, 0, W, r0 * cell);
    ctx.fillRect(0, r1 * cell, W, W - r1 * cell);
    ctx.fillRect(0, r0 * cell, c0 * cell, (r1 - r0) * cell);
    ctx.fillRect(c1 * cell, r0 * cell, W - c1 * cell, (r1 - r0) * cell);
  });
}

// ---- Blast Charge ----
const FUSE_PATH = Array.from({ length: 15 }, (_, i) => [1 + i * 0.72, -13 - Math.round(Math.sin(i / 5) * 6)]);

function lightCharge(r, c, len) {
  const r0 = Math.max(0, r - 1), r1 = Math.min(N, r + 2), c0 = Math.max(0, c - 1), c1 = Math.min(N, c + 2);
  spotlight(r0, c0, r1, c1, 0.08, len + 0.1, 0.62);
  act('board', 0.08, len - 0.08, (ctx, t, age, cell) => {
    const u = cell / 32;
    // Fire light on the blocks around it, beating faster and faster
    const beat = Math.sin(age * age * 26) > 0;
    ctx.fillStyle = `rgba(255, 122, 36, ${(0.1 + 0.3 * t * (beat ? 1 : 0.45)).toFixed(2)})`;
    ctx.fillRect(c0 * cell, r0 * cell, (c1 - c0) * cell, (r1 - r0) * cell);
    ctx.fillStyle = beat ? '#ffe27a' : '#f0641e';
    const L = 8 * u, w = 2 * u;
    for (const [x, y, sx, sy] of [[c0, r0, 1, 1], [c1, r0, -1, 1], [c0, r1, 1, -1], [c1, r1, -1, -1]]) {
      ctx.fillRect(x * cell + (sx < 0 ? -L : 0), y * cell + (sy < 0 ? -w : 0), L, w);
      ctx.fillRect(x * cell + (sx < 0 ? -w : 0), y * cell + (sy < 0 ? -L : 0), w, L);
    }
  });
  let spat = 0;
  act('over', 0, len, (ctx, t, age, cell) => {
    const u = cell / 32, img = stamp('icon_blast', 32), x = (c + 0.5) * cell, y = (r + 0.5) * cell;
    const drop = age < 0.12 ? (1 - Math.pow(age / 0.12, 2)) * cell * 1.3 : 0;
    const beat = Math.sin(age * age * 26) > 0;
    if (!drop) pixelGlow(ctx, x, y, cell * (0.7 + 0.8 * t + (beat ? 0.25 : 0)), '#ff8a1f', 0.5 + 0.5 * t);
    const swell = 1 + Math.round((beat ? 5 : 1) * t * t) / 16;
    const jit = t > 0.6 ? Math.round(Math.sin(age * 90) * t) * u : 0;
    put(ctx, t > 0.93 || (t > 0.7 && beat) ? whiteOut(img) : img, x + jit, y - drop, u, swell);
    if (t > 0.95) return;
    const left = Math.ceil(FUSE_PATH.length * (1 - t));
    FUSE_PATH.slice(0, left).forEach(([fx, fy], i) => {
      ctx.fillStyle = '#160a09';
      ctx.fillRect(x + (fx - 1) * u, y - drop + (fy - 1) * u, 3 * u, 3 * u);
      ctx.fillStyle = i % 3 ? '#c9a06a' : '#8a6234';
      ctx.fillRect(x + fx * u, y - drop + fy * u, u, u);
    });
    if (drop) return;
    const [fx, fy] = FUSE_PATH[left - 1], sx = x + fx * u, sy = y + fy * u, z = (beat ? 4 : 2) * u;
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(sx - z, sy, z * 2 + u, u);
    ctx.fillRect(sx, sy - z, u, z * 2 + u);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - u, sy - u, 3 * u, 3 * u);
    if (age - spat > 0.03) { spat = age; spawnSparks(sx, sy, 2, cell, { speed: 3.2, dir: -Math.PI / 2, spread: 2.6, life: 0.35, size: 0.06 }); }
  });
}

function explode(r, c, cell, big) {
  freeze(big ? 0.075 : 0.04);
  shake(5);
  buzz(big ? [60, 30, 90] : 50);
  kick({ r, c, amp: 7 });
  const x = (c + 0.5) * cell, y = (r + 0.5) * cell;
  const [sx, sy] = onScreen(r, c, cell);
  spawnBlastWave(sx, sy, cell);
  // One white blink, then firelight dying away on the whole board
  act('board', 0, 0.5, (ctx, t, age) => {
    ctx.fillStyle = age < 0.05 ? 'rgba(255, 251, 230, 0.74)' : `rgba(255, 150, 50, ${(Math.ceil((1 - t) * 6) / 6 * 0.42).toFixed(2)})`;
    ctx.fillRect(0, 0, N * cell, N * cell);
  });
  // The fireball: rolling puffs, dark at the rim and hot inside, that cool from white to red and then to smoke
  const FIRE = ['#fffbe6', '#ffe27a', '#ffb02e', '#f0641e', '#a8301a', '#5e3029', '#3a2a28', '#2c2120'];
  const puffs = Array.from({ length: 30 }, (_, i) => ({ a: i * 2.4 + Math.random() * 0.5, d: Math.sqrt(i / 30) * 1.95, z: 0.86 - (i / 30) * 0.36 + Math.random() * 0.26, w: (i / 30) * 0.1, k: Math.random() * 0.9 - 0.3 }));
  act('over', 0, 1.05, (ctx, t, age) => {
    const s = (cell / 32) * 2;
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i], q = age - p.w;
      if (q <= 0) continue;
      const out = easeOut(Math.min(1, q / 0.26)), late = Math.min(1, Math.max(0, (q - 0.34) / 0.6));
      const rad = p.z * cell * (0.4 + 0.8 * out) * (1 - late * 0.72);
      const px = x + Math.cos(p.a) * p.d * cell * out, py = y + Math.sin(p.a) * p.d * cell * out - late * late * cell * (0.7 + p.d * 0.3);
      const heat = Math.min(6, Math.max(0, q * 9.5 + p.d * 0.7 + p.k));
      ctx.globalAlpha = late < 0.5 ? 1 : Math.max(0, Math.ceil((1 - late) * 6) / 3);
      for (const [size, up, cooler] of [[1, 0, 1], [0.76, 0.12, 0], [0.42, 0.26, -1]]) {
        ctx.fillStyle = FIRE[Math.min(7, Math.max(0, Math.round(heat) + cooler))];
        pixelDisc(ctx, px - rad * up * 0.5, py - rad * up, rad * size, s);
      }
    }
  });
  spawnSparks(x, y, 58, cell, { speed: 11, g: 7, life: 0.95, size: 0.13 });
  // Embers drifting up out of the hole, and smoke that takes its time
  for (let i = 0; i < 5; i++) cue(0.35 + i * 0.22, () => spawnSparks(x + (Math.random() - 0.5) * cell * 2.4, y + (Math.random() - 0.5) * cell * 2, 4, cell, { speed: 1.4, dir: -Math.PI / 2, spread: 1.6, g: -1.6, life: 1.1, size: 0.07 }));
  for (let i = 0; i < 9; i++) spawnSmoke(x + (Math.random() - 0.5) * cell * 2.6, y + (Math.random() - 0.3) * cell * 2, cell, { r: 0.3 + Math.random() * 0.25, vy: -0.7 - Math.random() * 0.5, dur: 0.9 + Math.random() * 0.6, col: i % 2 ? '#5b4a45' : '#77604f', delay: 0.4 + Math.random() * 0.5, a: 0.3 });
  // Scorched rock with embers in it, cooling
  const burnt = Array.from({ length: 58 }, () => ({ a: Math.random() * Math.PI * 2, d: Math.sqrt(Math.random()) * 1.45, w: 2 + Math.floor(Math.random() * 5), hot: Math.random() }));
  act('ground', 0, 3.4, (ctx, t, age) => {
    const u = cell / 32, fade = Math.ceil(Math.min(1, (1 - t) * 1.8) * 6) / 6;
    ctx.beginPath();
    ctx.rect(0, 0, N * cell, N * cell);
    ctx.clip();
    ctx.fillStyle = '#0a0406';
    ctx.globalAlpha = 0.34 * fade;
    pixelDisc(ctx, x, y, cell * 1.6, 3 * u);
    pixelDisc(ctx, x, y, cell * 1.1, 3 * u);
    for (const b of burnt) {
      const bx = Math.round((x + Math.cos(b.a) * b.d * cell) / u) * u, by = Math.round((y + Math.sin(b.a) * b.d * cell) / u) * u;
      ctx.globalAlpha = 0.6 * fade;
      ctx.fillStyle = '#0a0406';
      ctx.fillRect(bx, by, b.w * u, 2 * u);
      const glow = 1 - age / (1.2 + b.hot * 2);
      if (b.hot < 0.4 || glow <= 0) continue;
      ctx.globalAlpha = Math.min(1, glow * 1.4) * (0.7 + 0.3 * Math.sin(age * 9 + b.a * 5));
      ctx.fillStyle = glow > 0.6 ? '#ffb02e' : glow > 0.3 ? '#f0641e' : '#a8301a';
      ctx.fillRect(bx, by, 3 * u, 2 * u);
    }
  });
}

// ---- Star Drill ----
function runDrill({ line, k, side }, cell) {
  const back = side === 'right' || side === 'bottom', row = line === 'row';
  const deg = row ? (back ? 225 : 45) : (back ? -45 : 135);
  const at = (s) => (back ? N - s : s); // squares travelled in from the wall
  const xy = (s) => (row ? [at(s) * cell, (k + 0.5) * cell] : [(k + 0.5) * cell, at(s) * cell]);
  const away = row ? (back ? 0 : Math.PI) : (back ? Math.PI / 2 : -Math.PI / 2);
  if (row) spotlight(k, 0, k + 1, N, 0, SPIN_S + BITE_S * N);
  else spotlight(0, k, N, k + 1, 0, SPIN_S + BITE_S * N);
  let spat = 0;
  act('over', 0, SPIN_S + BITE_S * N + 0.24, (ctx, _, age) => {
    const u = cell / 32, bite = (age - SPIN_S) / BITE_S;
    const tip = age < SPIN_S ? -1.1 + easeOut(age / SPIN_S) * 1.05 : Math.min(bite, N) + Math.max(0, bite - N) * 0.5;
    const [x, y] = xy(tip - 0.9), [tx, ty] = xy(tip);
    const j = Math.round(Math.sin(age * 120)) * u;
    ctx.globalAlpha = bite > N ? Math.max(0, Math.ceil((1 - (bite - N) / 3.8) * 4) / 4) : 1;
    put(ctx, turned('icon_drill', deg, { size: 64, flip: Math.floor(age * (age < SPIN_S ? 14 : 26)) % 2 === 1 }), x + (row ? 0 : j), y + (row ? j : 0), u);
    if (age - spat > 0.028 && age > SPIN_S * 0.6 && bite < N) {
      spat = age;
      spawnSparks(tx, ty, age < SPIN_S ? 2 : 5, cell, { speed: 7, dir: away, spread: 2.2, life: 0.4, size: 0.08, cool: true });
      if (bite > 0) spawnSmoke(tx, ty, cell, { r: 0.2, vx: Math.random() - 0.5, vy: -0.5, dur: 0.6, a: 0.34 });
    }
  });
  for (let i = 0; i < N; i += 2) cue(SPIN_S + i * BITE_S, () => shake(2));
  cue(SPIN_S + N * BITE_S, () => { shake(3); const [x, y] = xy(N - 0.1); spawnSparks(x, y, 18, cell, { speed: 8, dir: away + Math.PI, spread: 2, life: 0.5, cool: true }); });
}

// ---- Sledgehammer ----
function swingHammer(col, cell) {
  const c0 = Math.max(0, Math.min(N - 3, col - 1)), hx = (c0 + 1.5) * cell, hy = cell * 0.45;
  spotlight(0, c0, N, c0 + 3, 0, SWING_S + 0.1);
  act('over', 0, SWING_S + 0.34, (ctx, _, age) => {
    // Up slowly, a breath at the top, then down in one go. The hand stays where it is, the head travels
    const u = cell / 32, up = SWING_S - 0.09;
    const deg = age < up ? -18 - 52 * easeOut(Math.min(1, age / (up - 0.08))) : age < SWING_S ? -70 + 113 * Math.pow((age - up) / 0.09, 2) : 43;
    const step = Math.round(deg / 6) * 6, art = turned('icon_sledge', step, { size: 64 });
    // Head centre is 13 right and 11 up of the middle of the 64 px picture; the hand 25 left, 25 down
    const a = (step * Math.PI) / 180, hand = [hx - 52 * u, hy];
    ctx.globalAlpha = age > SWING_S + 0.16 ? Math.max(0, Math.ceil((1 - (age - SWING_S - 0.16) / 0.18) * 4) / 4) : 1;
    put(ctx, art, hand[0] - (Math.cos(a) * -25 - Math.sin(a) * 25) * u, hand[1] - (Math.sin(a) * -25 + Math.cos(a) * 25) * u, u);
  });
  cue(SWING_S, () => {
    freeze(0.06);
    shake(5);
    buzz([50, 30, 60]);
    kick({ r: 0, c: c0 + 1, amp: 5 });
    spawnSparks(hx, hy, 34, cell, { speed: 9, life: 0.5, cool: true });
    for (let i = 0; i < 8; i++) spawnSmoke(hx + (i - 3.5) * cell * 0.4, hy, cell, { r: 0.24, vx: (i - 3.5) * 0.6, vy: -0.3, dur: 0.6 });
    const [sx, sy] = onScreen(0, c0 + 1, cell);
    spawnBlastWave(sx, sy, cell * 0.7);
  });
}

// ---- Matter Extractor ----
function gather(cells, r, c, cell) {
  act('over', 0, HUM_S + 0.12, (ctx, t, age) => {
    const u = cell / 32, x = (c + 0.5) * cell, y = (r + 0.5) * cell;
    for (const b of cells) {
      const d = Math.hypot(b.r - r, b.c - c), on = age - d * 0.05;
      if (on <= 0) continue;
      const lit = Math.sin(on * 24) > -0.2;
      ctx.fillStyle = lit ? 'rgba(217, 184, 255, 0.42)' : 'rgba(150, 96, 230, 0.3)';
      ctx.fillRect(b.c * cell, b.r * cell, cell, cell);
      // Light running from each find to the crystal
      ctx.fillStyle = '#e8d4ff';
      for (let i = 0; i < 4; i++) {
        const q = (on * 2.2 + i / 4) % 1, w = (i % 2 ? 2 : 3) * u;
        ctx.fillRect(Math.round(((b.c + 0.5) * cell * (1 - q) + x * q) / u) * u, Math.round(((b.r + 0.5) * cell * (1 - q) + y * q) / u) * u, w, w);
      }
    }
    pixelGlow(ctx, x, y, cell * (0.5 + t * 0.9), '#c084fc', 0.4 + 0.5 * t);
    put(ctx, stamp('icon_extractor', 32), x, y - Math.round(Math.sin(age * 8) * 2) * u, u, 1.25);
  });
}

// Play a tool. Returns seconds from now: when each block goes, when the board is free again, when everything is over
export function playGear(ev, target, cell) {
  const rock = G.board.def.rock, m = ev.m, still = !!G.settings.reduce;
  const chainAt = new Map();
  const near = (b) => ev.blasts.findIndex((q) => Math.max(Math.abs(q.r - b.r), Math.abs(q.c - b.c)) <= 1);
  const chain = (first) => ev.blasts.forEach((b, i) => chainAt.set(i, first + i * CHAIN_S));
  const blown = (b) => {
    const i = Math.max(0, near(b)), o = ev.blasts[i];
    return { at: chainAt.get(i) + Math.hypot(b.r - o.r, b.c - o.c) * 0.025, crack: 0.45, power: 4, from: o };
  };
  if (still) {
    ({ blast: SND.blast, drill: SND.drill, sledgehammer: SND.sledge, extractor: SND.find })[m]();
    ev.broken.forEach((b) => spawnBlockBreak(b.r, b.c, b.m, rock, cell));
    return { breakAt: () => 0, hit: 0, free: 0, end: 0.26 };
  }

  let when, hit, end;
  if (m === 'blast') {
    chain(FUSE_S);
    ev.blasts.forEach((b, i) => lightCharge(b.r, b.c, chainAt.get(i)));
    SND.fuse(FUSE_S);
    when = blown;
    hit = FUSE_S;
    end = chainAt.get(ev.blasts.length - 1) + 0.55;
  } else if (m === 'drill') {
    const last = SPIN_S + BITE_S * N, back = target.side === 'right' || target.side === 'bottom', row = target.line === 'row';
    chain(last + 0.4);
    runDrill(target, cell);
    SND.drillRun(SPIN_S, BITE_S);
    buzz([20, 40, 20, 40, 20, 40, 60]);
    when = (b) => {
      if ((row ? b.r : b.c) !== target.k) return blown(b);
      const i = row ? b.c : b.r;
      return { at: SPIN_S + ((back ? N - 1 - i : i) + 0.6) * BITE_S, crack: 0.14, power: 2, from: null };
    };
    hit = SPIN_S;
    end = last + 0.3;
  } else if (m === 'sledgehammer') {
    swingHammer(target.c, cell);
    SND.swing();
    soundAt(SWING_S, SND.sledge);
    const landed = spawnFalls(ev.sledgeMoves, SWING_S + 0.03), crackS = crackTime();
    hit = landed + 0.1 + (ev.lines ? crackS : 0);
    chain(hit + 0.4);
    when = (b) => (ev.rows.includes(b.r) || ev.cols.includes(b.c)
      ? { at: hit + (ev.rows.includes(b.r) ? b.c : b.r) * CRACK_RIPPLE_S, crack: crackS, power: Math.min(5, ev.lines + 1), from: null }
      : blown(b));
    if (ev.lines) {
      cue(landed + 0.1, () => spawnLineSweep(ev.rows, ev.cols, cell));
      soundAt(landed + 0.1, () => SND.crack(crackS, ev.lines));
      soundAt(hit, () => (ev.lines > 1 ? SND.combo(ev.lines) : SND.clear(1, 1)));
      cue(hit, () => { shake(ev.lines + 1); if (ev.lines > 2) freeze(0.05); });
    }
    end = hit + (ev.lines ? 0.5 : 0.25);
  } else {
    const far = Math.max(0, ...ev.broken.map((b) => Math.hypot(b.r - target.r, b.c - target.c)));
    gather(ev.broken, target.r, target.c, cell);
    SND.extract(HUM_S);
    buzz([10, 60, 14, 60, 20, 60, 40]);
    when = (b) => ({ at: HUM_S + Math.hypot(b.r - target.r, b.c - target.c) * PULL_S, crack: 0.3, power: 2, from: { r: 2 * b.r - target.r, c: 2 * b.c - target.c } });
    cue(HUM_S, () => { shake(3); kick({ r: target.r, c: target.c, amp: -3 }); });
    hit = HUM_S;
    end = HUM_S + far * PULL_S + 0.35;
  }

  // Charges in the board that this tool set off (or the one that was dropped)
  ev.blasts.forEach((b, i) => {
    const at = chainAt.get(i);
    if (m !== 'blast') act('over', 0, at, (ctx, t, age) => put(ctx, stamp('icon_blast', 32), (b.c + 0.5) * cell, (b.r + 0.5) * cell, cell / 32, 1 + (age > at - 0.4 && Math.sin(age * 40) > 0 ? 0.13 : 0)));
    soundAt(at, i ? SND.blastBoom : SND.blast);
    cue(at, () => explode(b.r, b.c, cell, !i));
    end = Math.max(end, at + 0.55);
  });
  ev.broken.forEach((b) => {
    const { at, crack, power, from } = when(b);
    spawnBlockBreak(b.r, b.c, b.m, rock, cell, at, { crackFrom: Math.max(0, at - crack), power, from });
  });
  return { breakAt: (b) => when(b).at, hit, free: end - 0.2, end };
}
