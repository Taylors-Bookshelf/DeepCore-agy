// Frame-rate-independent delta-time (dt) canvas FX engine.
// Runs at identical physical speed at 60Hz, 90Hz, and 120Hz, and honors Reduce Motion strictly.
import { MATS } from '../data.js';
import { N } from '../core.js';
import { spriteImg } from '../assets.js';
import { G } from '../state.js';

// Stepped, square-edged light: three flat discs instead of a blur
export function pixelGlow(ctx, x, y, r, col, a) {
  const s = Math.max(2, r / 7);
  ctx.fillStyle = col;
  for (const [k, f] of [[1, 0.16], [0.72, 0.24], [0.46, 0.34]]) {
    ctx.globalAlpha = a * f;
    for (let j = -Math.floor((r * k) / s); j <= (r * k) / s; j++) {
      const w = Math.round(Math.sqrt(Math.max(0, r * r * k * k - j * j * s * s)) / s) * s;
      ctx.fillRect(x - w, y + j * s - s / 2, w * 2, s);
    }
  }
  ctx.globalAlpha = 1;
}
const unit = () => Number(document.documentElement.dataset.u) || 4 / 3;

// A filled disc made of square steps, `s` thick
export function pixelDisc(ctx, x, y, r, s) {
  for (let j = -Math.floor(r / s); j <= r / s; j++) {
    const w = Math.round(Math.sqrt(Math.max(0, r * r - j * j * s * s)) / s) * s;
    if (w > 0) ctx.fillRect(Math.round((x - w) / s) * s, Math.round((y + j * s) / s) * s, w * 2, s);
  }
}

const particles = [];
const flashes = [];
const settles = [];
const cracks = [];
const rubble = [];
const lineSweeps = [];
const comboBorders = [];
const allClearWaves = [];
const flyers = [];
const rings = [];
const banners = [];
const acts = [];
const cues = [];
const kicks = [];
const falls = [];
const sparks = [];
const smoke = [];
let cartTargetProvider = null;

// Clearing a line plays: cracks spread -> block breaks into falling rubble -> ore flies to the cart.
// Gems pause in between to swell and sparkle. Purely visual: the board is already saved and playable.
// The more lines at once, the longer the rock groans and the harder it goes.
const CRACK_S = [0.42, 0.42, 0.5, 0.58, 0.64, 0.68];
const CRACK_RIPPLE_S = 0.016;
export const GEM_POP_S = 0.62;
export const crackTime = (lines = 1) => (isReduce() ? 0 : CRACK_S[Math.min(5, Math.max(1, lines))]);

// When the block at (r, c) actually breaks, in seconds after the move.
export function breakTime(r, c, rows = [], lines = 1) {
  if (isReduce()) return 0;
  return crackTime(lines) + (rows.includes(r) ? c : r) * CRACK_RIPPLE_S;
}

const COMBO_LOOK = { 2: '#7FE8FF', 3: '#FFD23F', 4: '#FF7AD9', 5: '#B8FF7A' };

export function setCartTargetProvider(fn) {
  cartTargetProvider = fn;
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const isReduce = () => !!G.settings.reduce;

// ---- The show clock. Everything below runs on it, so sound, light and rubble stay together ----
let hold = 0;
const jolt = { age: 0, dur: 0, amp: 0 };
let shook = [0, 0];

// Run fn once, `at` seconds into the show
export function cue(at, fn) {
  if (at <= 0) fn();
  else cues.push({ at, fn });
}
// Draw something for `dur` seconds, starting `at` seconds from now. Coordinates are the board's own.
// Layers: 'ground' under the blocks, 'board' over them, 'over' also outside the board.
export function act(layer, at, dur, draw) { acts.push({ layer, age: -at, dur, draw }); }
// Stop everything for a blink, so a big hit is felt
export function freeze(sec) { if (!isReduce()) hold = Math.max(hold, sec); }

// Shake the board. 1 is one line breaking, 5 a Blast Charge; from 3 up the whole screen goes with it
export function shake(power = 1) {
  if (isReduce()) return;
  const p = Math.min(5, Math.max(1, power));
  const left = jolt.dur ? jolt.amp * (1 - jolt.age / jolt.dur) : 0;
  const amp = [0, 1.6, 3, 4.6, 6, 8][p];
  if (amp < left) return;
  Object.assign(jolt, { age: 0, dur: 0.14 + p * 0.1, amp });
}
// How far the shake has pushed the board right now, so aiming can ignore it
export const shakeOffset = () => shook;

function stepShake(dt) {
  if (!jolt.dur && !shook[0] && !shook[1]) return;
  const screen = document.getElementById('screenBoard'), well = document.getElementById('boardWell');
  jolt.age += dt;
  const a = jolt.age < jolt.dur ? jolt.amp * Math.pow(1 - jolt.age / jolt.dur, 1.4) : 0;
  if (!a) jolt.dur = 0;
  const u = Number(screen.dataset.u) || unit();
  const at = (k) => [Math.round(Math.cos(jolt.age * 74) * a * k) * u, Math.round(Math.sin(jolt.age * 57 + 0.8) * a * k * 0.8) * u];
  const w = at(1), s = jolt.amp > 4 ? at(0.5) : [0, 0];
  well.style.translate = a ? `${w[0]}px ${w[1]}px` : '';
  screen.style.translate = a ? `${s[0]}px ${s[1]}px` : '';
  shook = a ? [w[0] + s[0], w[1] + s[1]] : [0, 0];
}

// A shockwave through the blocks that are still standing. Leave out r or c for a wave from a whole line
export function kick({ r = null, c = null, amp = 3 }) { if (!isReduce()) kicks.push({ r, c, amp, age: 0 }); }
const KICK_S = 0.24;
export function tileKick(r, c, cell) {
  if (!kicks.length) return [0, 0];
  let x = 0, y = 0;
  for (const k of kicks) {
    const dy = k.r === null ? 0 : r - k.r, dx = k.c === null ? 0 : c - k.c, d = Math.hypot(dx, dy), t = (k.age - d * 0.035) / KICK_S;
    if (d < 0.1 || t <= 0 || t >= 1) continue;
    const m = (k.amp * Math.sin(Math.PI * t)) / (0.8 + d * 0.3);
    x += (dx / d) * m;
    y += (dy / d) * m;
  }
  const u = cell / 32;
  return [Math.round(x) * u, Math.round(y) * u];
}

// Blocks dropping down their column. The board already has them at the bottom; they stay hidden there until they land
export function spawnFalls(moves, at) {
  if (isReduce()) return 0;
  let end = 0;
  for (const m of moves) {
    const dur = Math.sqrt(m.tr - m.fr) * 0.15;
    falls.push({ ...m, age: -at, dur });
    end = Math.max(end, at + dur);
  }
  return end;
}
export const isFalling = (r, c) => falls.length > 0 && falls.some((f) => f.tr === r && f.tc === c);

// Glowing bits thrown off by a blast or a drill: white hot, then yellow, orange and red. Drawn outside the board too
export function spawnSparks(x, y, n, cell, { speed = 6, spread = Math.PI * 2, dir = 0, g = 9, life = 0.7, size = 0.09, cool = false } = {}) {
  if (isReduce()) return;
  for (let i = 0; i < n && sparks.length < 260; i++) {
    const a = dir + (Math.random() - 0.5) * spread, sp = speed * (0.25 + Math.random() * 0.75) * cell;
    sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: g * cell, size: cell * size * (0.6 + Math.random() * 0.9), cool, age: 0, dur: life * (0.5 + Math.random() * 0.8) });
  }
}
// Rolling dust or smoke, in square steps
export function spawnSmoke(x, y, cell, { r = 0.3, vx = 0, vy = -0.6, dur = 0.8, col = '#8a705a', delay = 0, a = 0.4 } = {}) {
  if (isReduce() || smoke.length > 90) return;
  smoke.push({ x, y, vx: vx * cell, vy: vy * cell, r: r * cell, dur, col, a, age: -delay });
}

// Move the show on. Returns the time that really passed for the effects: none while a big hit freezes the picture
export function stepEffects(raw) {
  const held = Math.min(hold, raw), dt = raw - held;
  hold -= held;
  stepShake(dt);
  const due = [];
  for (let i = cues.length - 1; i >= 0; i--) if ((cues[i].at -= dt) <= 0) due.unshift(...cues.splice(i, 1));
  due.sort((a, b) => a.at - b.at).forEach((c) => c.fn());
  for (let i = kicks.length - 1; i >= 0; i--) if ((kicks[i].age += dt) > 0.7) kicks.splice(i, 1);
  for (let i = acts.length - 1; i >= 0; i--) if ((acts[i].age += dt) >= acts[i].dur) acts.splice(i, 1);
  return dt;
}
export function drawActs(ctx, layer, cell) {
  for (const a of [...acts]) {
    if (a.layer !== layer || a.age < 0) continue;
    ctx.save();
    a.draw(ctx, a.age / a.dur, a.age, cell);
    ctx.restore();
  }
}
// Where a board square's centre is on the screen, with the shake taken out
export function onScreen(r, c, cell) {
  const B = document.getElementById('boardCanvas').getBoundingClientRect();
  return [B.left - shook[0] + (c + 0.5) * cell, B.top - shook[1] + (r + 0.5) * cell];
}

// Subtle placement settle rim pop + dust specks on placed piece cells (board-local coordinates)
export function spawnPlaceSettle(cells, r0, c0, cell) {
  const nDust = isReduce() ? 0 : 2;
  cells.forEach(([dr, dc]) => {
    const r = r0 + dr;
    const c = c0 + dc;
    settles.push({ r, c, age: 0, dur: isReduce() ? 0.08 : 0.16 });
    const cx = (c + 0.5) * cell;
    const cy = (r + 0.5) * cell;
    for (let i = 0; i < nDust; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (35 + Math.random() * 55) * (cell / 44);
      particles.push({
        x: cx + (Math.random() - 0.5) * cell * 0.55,
        y: cy + (Math.random() - 0.5) * cell * 0.55,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30 * (cell / 44),
        size: Math.max(2, cell * 0.08),
        col: 'rgba(254, 240, 138, 0.75)',
        age: 0,
        dur: 0.24,
      });
    }
  });
}

// Four jagged fracture patterns on a 16x16 pixel grid. Each point is [x, y, when], when = 0..1 through the crack.
const FRACTURES = Array.from({ length: 4 }, (_, seed) => {
  let s = 97 + seed * 7919;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = [];
  const cx = 6 + rnd() * 4;
  const cy = 6 + rnd() * 4;
  const arms = 5;
  for (let a = 0; a < arms; a++) {
    let ang = (a / arms) * Math.PI * 2 + rnd() * 0.9;
    let x = cx, y = cy;
    for (let k = 0; k < 15; k++) {
      x += Math.cos(ang);
      y += Math.sin(ang);
      ang += (rnd() - 0.5) * 1.1;
      if (x < 0 || y < 0 || x > 15 || y > 15) break;
      pts.push([Math.floor(x), Math.floor(y), Math.min(0.95, 0.08 + k * 0.062)]);
      if (k === 5 && rnd() < 0.7) {
        const side = ang + (rnd() < 0.5 ? 1.1 : -1.1);
        for (let j = 1; j < 5; j++) {
          const sx = x + Math.cos(side) * j;
          const sy = y + Math.sin(side) * j;
          if (sx >= 0 && sy >= 0 && sx <= 15 && sy <= 15) pts.push([Math.floor(sx), Math.floor(sy), 0.5 + j * 0.08]);
        }
      }
    }
  }
  return pts;
});

// Show a cleared block cracking until `breakAt`, then burst it into rubble. It stands whole until `crackFrom`.
// power (1 to 5): how hard it goes. from: the square a blast throws it away from.
export function spawnBlockBreak(r, c, mat, rock, cell, breakAt = 0, { crackFrom = 0, power = 1, from = null } = {}) {
  cracks.push({ r, c, mat, rock, cell, age: 0, power, from, crackFrom: isReduce() ? 0 : crackFrom, breakAt: isReduce() ? 0.14 : breakAt });
}

// Draw blocks that are cracking but not broken yet. Runs right after the grid, under previews and hints.
export function drawCracks(ctx, cell, bs, dt, now, drawTile) {
  drawFalls(ctx, cell, dt, now, drawTile);
  for (let i = cracks.length - 1; i >= 0; i--) {
    const k = cracks[i];
    k.age += dt;
    // A new piece already sits here: the old block gives way at once.
    const covered = !!G.board?.grid[k.r]?.[k.c];
    if (k.age >= k.breakAt || covered) {
      cracks.splice(i, 1);
      if (!isReduce()) spawnRubble(k.r, k.c, k.mat, k.rock, cell, k.power, k.from);
      continue;
    }
    if (isFalling(k.r, k.c)) continue;
    const t = Math.max(0, (k.age - k.crackFrom) / (k.breakAt - k.crackFrom));
    const seed = k.r * N + k.c;
    const [kx, ky] = tileKick(k.r, k.c, cell);
    const x = k.c * cell + kx;
    const y = k.r * cell + ky;
    if (k.age < k.crackFrom) {
      drawTile(ctx, k.mat, x, y, bs, k.rock, now, seed, false);
      continue;
    }
    if (isReduce()) {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      drawTile(ctx, k.mat, x, y, bs, k.rock, now, seed, true);
      ctx.restore();
      continue;
    }
    // Trembles harder as it is about to go
    const amp = t < 0.35 ? 0 : (t - 0.35) * (0.05 + 0.025 * k.power) * cell;
    const jx = amp * Math.sin(now / 11 + seed * 2.1);
    const jy = amp * Math.cos(now / 9 + seed * 1.7);
    drawTile(ctx, k.mat, x + jx, y + jy, bs, k.rock, now, seed, false);
    const px = bs / 16;
    const grown = Math.min(1, t * 1.25);
    const pts = FRACTURES[seed % FRACTURES.length];
    // Several lines at once: the cracks fill with light before it all goes
    ctx.fillStyle = k.power > 1 ? `rgba(255, ${Math.round(236 - 70 * t)}, ${Math.round(190 - 110 * t)}, ${Math.min(1, 0.42 + t * 0.16 * k.power).toFixed(2)})` : 'rgba(255, 246, 220, 0.42)';
    for (const [gx, gy, at] of pts) if (at <= grown) ctx.fillRect(x + jx + (gx + 1) * px, y + jy + (gy + 1) * px, px, px);
    ctx.fillStyle = 'rgba(12, 9, 8, 0.92)';
    for (const [gx, gy, at] of pts) if (at <= grown) ctx.fillRect(x + jx + gx * px, y + jy + gy * px, px * 1.15, px * 1.15);
    // Strike flash at the start, light leaking out at the end
    const glow = t < 0.16 ? (1 - t / 0.16) * 0.5 : t > 0.8 ? (t - 0.8) * (1 + 0.3 * k.power) : 0;
    if (glow > 0) {
      ctx.fillStyle = `rgba(255, 248, 220, ${glow.toFixed(3)})`;
      ctx.fillRect(x + jx, y + jy, bs, bs);
    }
  }
}

function drawFalls(ctx, cell, dt, now, drawTile) {
  const rock = G.board?.def.rock;
  for (let i = falls.length - 1; i >= 0; i--) {
    const f = falls[i];
    f.age += dt;
    const t = Math.max(0, f.age / f.dur);
    if (t >= 1) {
      falls.splice(i, 1);
      for (const side of [-1, 1]) spawnSmoke((f.tc + 0.5 + side * 0.4) * cell, (f.tr + 0.92) * cell, cell, { r: 0.13, vx: side * 0.9, vy: -0.3, dur: 0.4 });
      if (f.tr < N - 1) kick({ r: f.tr, c: f.tc, amp: 1.4 });
      continue;
    }
    const u = cell / 32;
    drawTile(ctx, f.m, f.tc * cell, Math.round(((f.fr + (f.tr - f.fr) * t * t) * cell) / u) * u, cell, rock, now, f.fr * N + f.fc, false);
  }
}

// Golden sweep flash across exact cleared rows/columns (board-local coordinates)
export function spawnLineSweep(rows = [], cols = [], cell) {
  const dur = isReduce() ? 0.12 : 0.26;
  rows.forEach((r) => lineSweeps.push({ isRow: true, idx: r, age: 0, dur }));
  cols.forEach((c) => lineSweeps.push({ isRow: false, idx: c, age: 0, dur }));
}

// Glowing combo border around the board + spark bursts along cleared lines
export function spawnComboBorder(lines, rect, rows = [], cols = [], cell = 44) {
  if (!rect || lines < 2) return;
  const col = COMBO_LOOK[Math.min(5, lines)] || COMBO_LOOK[2];
  const dur = isReduce() ? 0.45 : 0.85 + lines * 0.12;
  comboBorders.push({ lines, col, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, age: 0, dur });
  if (!isReduce()) {
    const nSparks = Math.min(5, lines);
    const spawnSparks = (px, py) => {
      for (let i = 0; i < nSparks; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (55 + Math.random() * 145) * (1 + (lines - 2) * 0.25);
        particles.push({
          x: px,
          y: py,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 45,
          size: Math.max(2.5, cell * 0.1),
          col: i % 2 === 0 ? col : '#FFF8DC',
          age: 0,
          dur: 0.36 + Math.random() * 0.2,
        });
      }
    };
    rows.forEach((r) => { for (let c = 0; c < N; c++) spawnSparks((c + 0.5) * cell, (r + 0.5) * cell); });
    cols.forEach((c) => { for (let r = 0; r < N; r++) spawnSparks((c + 0.5) * cell, (r + 0.5) * cell); });
  }
}

// Chunks of the block's own picture that hop, tumble, fall and fade, plus a little dust.
function spawnRubble(r, c, mat, rock, cell, power = 1, from = null) {
  const M = MATS[mat];
  const tex = spriteImg(M?.kind === 'base' ? mat : rock);
  const cols = M?.fx || ['#E2E8F0', '#94A3B8'];
  const u = cell / 44;
  const p = power - 1;
  const k = 1 + p * 0.28;
  let ox = 0, oy = 0;
  if (from) {
    const dx = c - from.c, dy = r - from.r, d = Math.hypot(dx, dy) || 1;
    ox = (dx / d) * 210 * u;
    oy = (dy / d) * 170 * u - 60 * u;
  }
  const n = Math.min(9 + p * 3, 640 - rubble.length);
  for (let i = 0; i < n; i++) {
    const gx = i % 3;
    const gy = Math.floor(i / 3) % 3;
    rubble.push({
      tex,
      col: cols[i % cols.length],
      sx: gx * 10 + 1,
      sy: gy * 10 + 1,
      x: (c + (gx + 0.5) / 3) * cell,
      y: (r + (gy + 0.5) / 3) * cell,
      vx: ((gx - 1) * 46 + (Math.random() - 0.5) * 70) * u * k + ox * (0.5 + Math.random() * 0.8),
      vy: (-70 - Math.random() * 90 + gy * 26) * u * k + oy * (0.5 + Math.random() * 0.8),
      g: 820 * u,
      rot: (Math.random() - 0.5) * 0.8,
      vr: (Math.random() - 0.5) * 9 * k,
      size: cell * (i < 9 ? 0.17 + Math.random() * (0.15 + p * 0.03) : 0.09 + Math.random() * 0.08),
      age: 0,
      dur: 0.62 + Math.random() * 0.26 + p * 0.07,
    });
  }
  for (let i = 0; i < 4 + p * 2; i++) {
    particles.push({
      x: (c + Math.random()) * cell,
      y: (r + Math.random()) * cell,
      vx: (Math.random() - 0.5) * 150 * u * k,
      vy: (-30 - Math.random() * 90) * u * k,
      size: Math.max(2, cell * 0.07),
      col: cols[i % cols.length],
      age: 0,
      dur: 0.4 + Math.random() * 0.2,
    });
  }
  if (p && Math.random() < 0.35 + p * 0.15) spawnSmoke((c + Math.random()) * cell, (r + 0.6) * cell, cell, { r: 0.16 + p * 0.05, vx: Math.random() - 0.5, vy: -0.4 - Math.random() * 0.5, dur: 0.6 + p * 0.16, delay: 0.06, a: 0.34 });
  flashes.push({ r, c, age: 0, dur: 0.12 + p * 0.02 });
}

export function spawnScreenRing(x, y, col, maxR, dur = 0.42) {
  if (isReduce()) return;
  rings.push({ x, y, col, maxR, age: 0, dur });
}

// Tossed-ore arc flying cleanly from mined board cell OR open chest mouth into the live Mine Cart!
export function spawnOreArc(resKey, matKey, x0, y0, delay = 0, onLand = null, opts = {}) {
  const img = spriteImg(resKey) || spriteImg(matKey);
  if (!img) {
    if (onLand) onLand();
    return;
  }
  const [tx, ty] = cartTarget();
  const dist = Math.hypot(tx - x0, ty - y0);
  const scaledDur = opts.dur || Math.min(0.76, Math.max(0.52, 0.44 + dist / 1400));
  const scaledLift = (opts.liftY || 32) + Math.abs(tx - x0) * 0.16;
  const dur = isReduce() ? 0.24 : scaledDur;
  const glow = MATS[matKey]?.fx?.[0] || '#FDE047';
  flyers.push({
    img,
    x0,
    y0,
    liftY: scaledLift,
    startSize: opts.startSize || 28,
    endSize: opts.endSize || 18,
    spreadX: opts.spreadX || 0,
    age: -delay,
    dur,
    glow,
    onLand,
    pop: isReduce() ? 0 : opts.gemPop ? GEM_POP_S : opts.rest || 0,
    popSize: opts.popSize || 40,
    gem: !!opts.gemPop,
    landed: false,
  });
}

export function spawnFloatText(x, y, text, col = '#FEF08A', dur = 1.0) {
  banners.push({ x, y, text, col, age: 0, dur });
}

export function spawnBlastWave(x, y, cell) {
  spawnScreenRing(x, y, '#FFF6B8', cell * 2, 0.3);
  spawnScreenRing(x, y, '#FFD23F', cell * 3.4, 0.48);
  spawnScreenRing(x, y, '#FF6A1F', cell * 5, 0.65);
}

export function spawnProtectionShield(x, y, boardWidth) {
  spawnScreenRing(x, y, '#FDA4AF', boardWidth * 0.52, 0.65);
  spawnFloatText(x, y - 16, 'Saved!', '#FFE4E6', 1.2);
}

export function spawnAllClearWave(x, y, boardWidth, rect = null, cell = 44) {
  if (rect) {
    allClearWaves.push({
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      cell,
      age: 0,
      dur: isReduce() ? 0.55 : 1.25,
    });
  }
  spawnScreenRing(x, y, '#FDE047', boardWidth * 0.68, 0.72);
  spawnScreenRing(x, y, '#FEF08A', boardWidth * 0.42, 0.52);
}

// Anything still moving? The render loop rests when this is false.
export function effectsActive() {
  return hold + jolt.dur + acts.length + cues.length + kicks.length + falls.length + sparks.length + smoke.length + cracks.length + rubble.length + particles.length + flashes.length + settles.length + lineSweeps.length
    + comboBorders.length + allClearWaves.length + flyers.length + rings.length + banners.length > 0;
}

export function clearEffects() {
  hold = 0;
  jolt.dur = 0;
  if (shook[0] || shook[1]) { shook = [1, 0]; stepShake(0); }
  for (const list of [acts, cues, kicks, falls, sparks, smoke]) list.length = 0;
  particles.length = 0;
  flashes.length = 0;
  settles.length = 0;
  cracks.length = 0;
  rubble.length = 0;
  lineSweeps.length = 0;
  comboBorders.length = 0;
  allClearWaves.length = 0;
  flyers.length = 0;
  rings.length = 0;
  banners.length = 0;
}

// Draw board-local placement settles, line-clear sweeps, break flashes, falling rubble and dust
export function drawBoardFx(ctx, cell, bs, dt) {
  const boardPx = cell * N - (cell - bs);

  for (let i = settles.length - 1; i >= 0; i--) {
    const s = settles[i];
    s.age += dt;
    if (s.age >= s.dur) { settles.splice(i, 1); continue; }
    const t = s.age / s.dur;
    const a = (1 - t) * 0.55;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 246, 218, ${a.toFixed(3)})`;
    ctx.lineWidth = bs / 16;
    ctx.strokeRect(s.c * cell + bs / 32, s.r * cell + bs / 32, bs * 15 / 16, bs * 15 / 16);
    ctx.restore();
  }

  for (let i = lineSweeps.length - 1; i >= 0; i--) {
    const sw = lineSweeps[i];
    sw.age += dt;
    if (sw.age >= sw.dur) { lineSweeps.splice(i, 1); continue; }
    const t = sw.age / sw.dur;
    const a = (1 - t) * 0.52;
    ctx.save();
    ctx.fillStyle = `rgba(254, 240, 138, ${a.toFixed(3)})`;
    if (sw.isRow) ctx.fillRect(0, sw.idx * cell, boardPx, bs);
    else ctx.fillRect(sw.idx * cell, 0, bs, boardPx);
    ctx.restore();
  }

  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.age += dt;
    if (f.age < 0) continue;
    if (f.age >= f.dur) { flashes.splice(i, 1); continue; }
    const a = (1 - f.age / f.dur) * 0.72;
    ctx.fillStyle = `rgba(255, 244, 214, ${a.toFixed(3)})`;
    ctx.fillRect(f.c * cell, f.r * cell, bs, bs);
  }

  for (let i = rubble.length - 1; i >= 0; i--) {
    const p = rubble[i];
    p.age += dt;
    if (p.age >= p.dur) { rubble.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.g * dt;
    p.rot += p.vr * dt;
    const t = p.age / p.dur;
    const sz = p.size * (1 - t * 0.35);
    ctx.save();
    ctx.globalAlpha = t < 0.5 ? 1 : (1 - t) / 0.5;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.tex) ctx.drawImage(p.tex, p.sx, p.sy, 10, 10, -sz / 2, -sz / 2, sz, sz);
    else { ctx.fillStyle = p.col; ctx.fillRect(-sz / 2, -sz / 2, sz, sz); }
    ctx.restore();
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age < 0) continue;
    if (p.age >= p.dur) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 640 * dt; // Gravity in px/sec^2
    const alpha = Math.max(0, 1 - p.age / p.dur);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.3);
    ctx.fillStyle = p.col;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    ctx.restore();
  }
}

function drawSmoke(ctx, cell, dt) {
  const s = (cell / 32) * 2;
  for (let i = smoke.length - 1; i >= 0; i--) {
    const p = smoke[i];
    p.age += dt;
    if (p.age < 0) continue;
    if (p.age >= p.dur) { smoke.splice(i, 1); continue; }
    const t = p.age / p.dur;
    p.x += p.vx * dt * (1 - t);
    p.y += p.vy * dt;
    ctx.fillStyle = p.col;
    ctx.globalAlpha = Math.ceil((1 - t) * 4) / 4 * p.a;
    pixelDisc(ctx, p.x, p.y, p.r * (0.6 + 0.9 * easeOut(t)), s);
  }
  ctx.globalAlpha = 1;
}

const HOT = ['#fffbe6', '#ffe27a', '#ffb02e', '#f0641e', '#a8301a'];
const COOL = ['#ffffff', '#e8ecf2', '#ffe27a', '#ffb02e', '#8a705a'];
function drawSparks(ctx, dt) {
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.age += dt;
    if (p.age >= p.dur) { sparks.splice(i, 1); continue; }
    const t = p.age / p.dur, drag = Math.pow(0.12, dt);
    p.vx *= drag;
    p.vy = p.vy * drag + p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const z = Math.max(2, p.size * (1 - t * 0.6));
    ctx.fillStyle = (p.cool ? COOL : HOT)[Math.min(4, Math.floor(t * 5))];
    ctx.fillRect(Math.round(p.x - z / 2), Math.round(p.y - z / 2), Math.round(z), Math.round(z));
  }
}

// Mined ore always lands in the Mine Cart; Camp's totals only change when the board is banked.
function cartTarget() {
  const pt = cartTargetProvider?.();
  return pt || [window.innerWidth / 2, window.innerHeight * 0.72];
}

// Four-point pixel sparkle
function drawSparkle(ctx, x, y, r, col) {
  ctx.fillStyle = col;
  const w = Math.max(1.5, r * 0.22);
  ctx.fillRect(x - r, y - w / 2, r * 2, w);
  ctx.fillRect(x - w / 2, y - r, w, r * 2);
  ctx.fillRect(x - w, y - w, w * 2, w * 2);
}

const SPARKLES = [[-0.62, -0.5, 0.18], [0.66, -0.28, 0.3], [0.3, 0.6, 0.42], [-0.5, 0.42, 0.52], [0.1, -0.74, 0.6]];

// A freed gem swells, glitters, then settles back to size before it flies.
function drawGemPop(ctx, f, t) {
  const grow = t < 0.3 ? easeOut(t / 0.3) : t > 0.74 ? 1 - easeOut((t - 0.74) / 0.26) : 1;
  const s = f.startSize + (f.popSize * 1.55 - f.startSize) * grow;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  pixelGlow(ctx, f.x0, f.y0, s * 0.72, f.glow, grow);
  ctx.drawImage(f.img, Math.round(f.x0 - s / 2), Math.round(f.y0 - s / 2), Math.round(s), Math.round(s));
  for (const [dx, dy, at] of SPARKLES) {
    const k = (t - at) / 0.3;
    if (k <= 0 || k >= 1) continue;
    drawSparkle(ctx, f.x0 + dx * f.popSize, f.y0 + dy * f.popSize, Math.sin(k * Math.PI) * f.popSize * 0.24, '#FFFFFF');
  }
  ctx.restore();
}

// Ore lying where it was blown free, until it flies
function drawRest(ctx, f) {
  const px = unit(), hop = f.age < 0.18 ? Math.round(Math.sin((f.age / 0.18) * Math.PI) * 7) * px : 0;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  pixelGlow(ctx, f.x0, f.y0, f.startSize * 0.6, f.glow, 0.7);
  ctx.drawImage(f.img, Math.round(f.x0 - f.startSize / 2), Math.round(f.y0 - f.startSize / 2 - hop), Math.round(f.startSize), Math.round(f.startSize));
  ctx.restore();
}

// Draw full-viewport overlay FX (flying ore arcs, shockwave rings, floating text)
export function drawOverlayFx(fxCanvas, dpr, dt) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (fxCanvas.width !== targetW || fxCanvas.height !== targetH) {
    fxCanvas.width = targetW;
    fxCanvas.height = targetH;
  }
  if (fxCanvas.style.width !== `${w}px` || fxCanvas.style.height !== `${h}px`) {
    fxCanvas.style.width = `${w}px`;
    fxCanvas.style.height = `${h}px`;
  }
  const ctx = fxCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Whatever is happening on the board that may spill over its edge
  if (acts.length + sparks.length + smoke.length) {
    const cell = document.getElementById('boardCanvas').getBoundingClientRect().width / N;
    const [ox, oy] = onScreen(-0.5, -0.5, cell);
    ctx.save();
    ctx.translate(ox + shook[0], oy + shook[1]);
    ctx.imageSmoothingEnabled = false;
    drawSmoke(ctx, cell, dt);
    drawActs(ctx, 'over', cell);
    drawSparks(ctx, dt);
    ctx.restore();
  }

  // Glowing board border for multi-line combos (DOUBLE/TRIPLE/QUAD/MEGA)
  for (let i = comboBorders.length - 1; i >= 0; i--) {
    const cb = comboBorders[i];
    cb.age += Math.max(0, dt);
    if (cb.age >= cb.dur) { comboBorders.splice(i, 1); continue; }
    const t = Math.max(0, Math.min(1, cb.age / cb.dur));
    const a = t < 0.1 ? t / 0.1 : t > 0.72 ? (1 - t) / 0.28 : 1;
    const B = cb.rect;
    ctx.save();
    const px = unit();
    ctx.strokeStyle = cb.col;
    ctx.lineWidth = px * 2;
    for (let q = 0; q < 2 + cb.lines; q++) {
      const o = px * (1 + q * 2);
      ctx.globalAlpha = Math.max(0, Math.min(1, a * (q === 0 ? 1 : 0.6 / q)));
      ctx.strokeRect(B.left - o, B.top - o, B.width + o * 2, B.height + o * 2);
    }
    ctx.restore();
  }

  // Diagonal golden tile sweep across all 64 cells on All Clear
  for (let i = allClearWaves.length - 1; i >= 0; i--) {
    const wv = allClearWaves[i];
    wv.age += Math.max(0, dt);
    if (wv.age >= wv.dur) { allClearWaves.splice(i, 1); continue; }
    const t = Math.max(0, Math.min(1, wv.age / wv.dur));
    const front = t * 22 - 4;
    const fade = t > 0.8 ? (1 - t) / 0.2 : 1;
    const B = wv.rect;
    const cell = wv.cell;
    ctx.save();
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const dd = Math.abs((r + c) - front);
        if (dd > 3) continue;
        const a = (1 - dd / 3) * fade;
        ctx.fillStyle = `rgba(255, 214, 90, ${(0.52 * a).toFixed(3)})`;
        ctx.fillRect(B.left + c * cell + 2, B.top + r * cell + 2, cell - 4, cell - 4);
        ctx.fillStyle = `rgba(255, 255, 230, ${(0.58 * a * a).toFixed(3)})`;
        ctx.fillRect(B.left + c * cell + cell * 0.3, B.top + r * cell + cell * 0.3, cell * 0.4, cell * 0.4);
      }
    }
    ctx.restore();
  }

  // Rings
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.age += Math.max(0, dt);
    if (r.age >= r.dur) { rings.splice(i, 1); continue; }
    const t = Math.max(0, Math.min(1, r.age / r.dur));
    const rad = Math.max(0.5, r.maxR * easeOut(t));
    ctx.save();
    ctx.fillStyle = r.col;
    ctx.globalAlpha = 1 - t;
    const px = unit() * 2, n = Math.max(12, Math.round((rad * 4) / px));
    for (let q = 0; q < n; q++) {
      const an = (q / n) * Math.PI * 2;
      ctx.fillRect(Math.round((r.x + Math.cos(an) * rad) / px) * px, Math.round((r.y + Math.sin(an) * rad) / px) * px, px, px);
    }
    ctx.restore();
  }

  // Tossed-ore arcs originating directly from cleared cell centers
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    f.age += dt;
    if (f.age < 0) continue;
    if (f.pop && f.age < f.pop) {
      if (f.gem) drawGemPop(ctx, f, f.age / f.pop);
      else drawRest(ctx, f);
      continue;
    }
    const t = (f.age - f.pop) / f.dur;
    if (t >= 1) {
      if (!f.landed) {
        f.landed = true;
        if (f.onLand) f.onLand();
        const [tx, ty] = cartTarget();
        spawnScreenRing(tx, ty, f.glow, 18, 0.25);
      }
      flyers.splice(i, 1);
      continue;
    }
    const [tx, ty] = cartTarget();
    // Smooth continuous lift-out-and-down parabolic arc (lifts smoothly UP out of chest/block then arcs cleanly INTO the cart!)
    const u = Math.max(0, Math.min(1, t));
    const lift = f.liftY || 32;
    const sx = f.x0;
    const sy = f.y0;
    const cx = (sx + tx) / 2 + (f.spreadX || (sx < tx ? -22 : 22));
    const cy = Math.min(sy, ty) - lift - 26;
    const e = u < 0.35 ? easeOut(u / 0.35) * 0.35 : 0.35 + easeIn((u - 0.35) / 0.65) * 0.65;
    const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * tx;
    const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * ty;
    const s0 = f.startSize || 28;
    const s1 = f.endSize || 18;
    const s = s0 + (s1 - s0) * u;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(f.img, Math.round(x - s / 2), Math.round(y - s / 2), Math.round(s), Math.round(s));
    ctx.restore();
  }

  // Floating score/praise text
  for (let i = banners.length - 1; i >= 0; i--) {
    const bn = banners[i];
    bn.age += dt;
    if (bn.age >= bn.dur) { banners.splice(i, 1); continue; }
    const t = bn.age / bn.dur;
    const alpha = t > 0.72 ? (1 - t) / 0.28 : 1;
    const yy = bn.y - 34 * easeOut(t);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    const px = unit();
    ctx.font = `${px * 10}px "Deepcore Sign"`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const tw = Math.ceil((ctx.measureText(bn.text).width + px * 12) / px) * px;
    const th = px * 22;
    const bx = Math.max(tw / 2 + 8, Math.min(w - tw / 2 - 8, bn.x));
    ctx.fillStyle = '#160a09';
    ctx.fillRect(bx - tw / 2, yy - th / 2, tw, th);
    ctx.fillStyle = '#ffd460';
    ctx.fillRect(bx - tw / 2 + px, yy - th / 2 + px, tw - px * 2, th - px * 2);
    ctx.fillStyle = '#2a1512';
    ctx.fillRect(bx - tw / 2 + px * 2, yy - th / 2 + px * 2, tw - px * 4, th - px * 4);
    ctx.fillStyle = '#fff6da';
    ctx.fillText(bn.text, bx, yy + px * 6);
    ctx.restore();
  }
}
