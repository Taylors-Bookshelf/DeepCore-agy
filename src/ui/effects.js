// Frame-rate-independent delta-time (dt) canvas FX engine.
// Runs at identical physical speed at 60Hz, 90Hz, and 120Hz, and honors Reduce Motion strictly.
import { MATS } from '../data.js';
import { N } from '../core.js';
import { spriteImg } from '../assets.js';
import { G } from '../state.js';

// Stepped, square-edged light: three flat discs instead of a blur
function pixelGlow(ctx, x, y, r, col, a) {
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
let cartTargetProvider = null;

// Clearing a line plays: cracks spread -> block breaks into falling rubble -> ore flies to the cart.
// Gems pause in between to swell and sparkle. Purely visual: the board is already saved and playable.
export const CRACK_S = 0.42;
const CRACK_RIPPLE_S = 0.016;
export const GEM_POP_S = 0.62;

// When the block at (r, c) actually breaks, in seconds after the move.
export function breakTime(r, c, rows = [], fast = false) {
  if (isReduce() || fast) return 0;
  return CRACK_S + (rows.includes(r) ? c : r) * CRACK_RIPPLE_S;
}

const COMBO_LOOK = { 2: '#7FE8FF', 3: '#FFD23F', 4: '#FF7AD9', 5: '#B8FF7A' };

export function setCartTargetProvider(fn) {
  cartTargetProvider = fn;
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const isReduce = () => !!G.settings.reduce;

export function triggerShake() {
  if (isReduce()) return;
  const well = document.getElementById('boardWell');
  if (well) {
    well.classList.remove('shaking');
    void well.offsetWidth;
    well.classList.add('shaking');
  }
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

// Show a cleared block cracking for `breakAt` seconds, then burst it into rubble.
export function spawnBlockBreak(r, c, mat, rock, cell, breakAt = 0) {
  cracks.push({ r, c, mat, rock, cell, age: 0, breakAt: isReduce() ? 0.14 : breakAt });
}

// Draw blocks that are cracking but not broken yet. Runs right after the grid, under previews and hints.
export function drawCracks(ctx, cell, bs, dt, now, drawTile) {
  for (let i = cracks.length - 1; i >= 0; i--) {
    const k = cracks[i];
    k.age += dt;
    // A new piece already sits here: the old block gives way at once.
    const covered = !!G.board?.grid[k.r]?.[k.c];
    if (k.age >= k.breakAt || covered) {
      cracks.splice(i, 1);
      if (!isReduce()) spawnRubble(k.r, k.c, k.mat, k.rock, cell);
      continue;
    }
    const t = k.age / k.breakAt;
    const seed = k.r * N + k.c;
    const x = k.c * cell;
    const y = k.r * cell;
    if (isReduce()) {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      drawTile(ctx, k.mat, x, y, bs, k.rock, now, seed, true);
      ctx.restore();
      continue;
    }
    // Trembles harder as it is about to go
    const amp = t < 0.35 ? 0 : (t - 0.35) * 0.075 * cell;
    const jx = amp * Math.sin(now / 11 + seed * 2.1);
    const jy = amp * Math.cos(now / 9 + seed * 1.7);
    drawTile(ctx, k.mat, x + jx, y + jy, bs, k.rock, now, seed, false);
    const px = bs / 16;
    const grown = Math.min(1, t * 1.25);
    const pts = FRACTURES[seed % FRACTURES.length];
    ctx.fillStyle = 'rgba(255, 246, 220, 0.42)';
    for (const [gx, gy, at] of pts) if (at <= grown) ctx.fillRect(x + jx + (gx + 1) * px, y + jy + (gy + 1) * px, px, px);
    ctx.fillStyle = 'rgba(12, 9, 8, 0.92)';
    for (const [gx, gy, at] of pts) if (at <= grown) ctx.fillRect(x + jx + gx * px, y + jy + gy * px, px * 1.15, px * 1.15);
    // Strike flash at the start, light leaking out at the end
    const glow = t < 0.16 ? (1 - t / 0.16) * 0.5 : t > 0.8 ? (t - 0.8) * 1.3 : 0;
    if (glow > 0) {
      ctx.fillStyle = `rgba(255, 248, 220, ${glow.toFixed(3)})`;
      ctx.fillRect(x + jx, y + jy, bs, bs);
    }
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
  const dur = isReduce() ? 0.45 : 1.05;
  comboBorders.push({ lines, col, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, age: 0, dur });
  if (!isReduce()) {
    const nSparks = lines >= 3 ? 3 : 2;
    const spawnSparks = (px, py) => {
      for (let i = 0; i < nSparks; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 55 + Math.random() * 145;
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
function spawnRubble(r, c, mat, rock, cell) {
  const M = MATS[mat];
  const tex = spriteImg(M?.kind === 'base' ? mat : rock);
  const cols = M?.fx || ['#E2E8F0', '#94A3B8'];
  const u = cell / 44;
  for (let i = 0; i < 9; i++) {
    const gx = i % 3;
    const gy = Math.floor(i / 3);
    const size = cell * (0.17 + Math.random() * 0.15);
    rubble.push({
      tex,
      col: cols[i % cols.length],
      sx: gx * 10 + 1,
      sy: gy * 10 + 1,
      x: (c + (gx + 0.5) / 3) * cell,
      y: (r + (gy + 0.5) / 3) * cell,
      vx: ((gx - 1) * 46 + (Math.random() - 0.5) * 70) * u,
      vy: (-70 - Math.random() * 90 + gy * 26) * u,
      g: 820 * u,
      rot: (Math.random() - 0.5) * 0.8,
      vr: (Math.random() - 0.5) * 9,
      size,
      age: 0,
      dur: 0.62 + Math.random() * 0.26,
    });
  }
  for (let i = 0; i < 4; i++) {
    particles.push({
      x: (c + Math.random()) * cell,
      y: (r + Math.random()) * cell,
      vx: (Math.random() - 0.5) * 150 * u,
      vy: (-30 - Math.random() * 90) * u,
      size: Math.max(2, cell * 0.07),
      col: cols[i % cols.length],
      age: 0,
      dur: 0.4 + Math.random() * 0.2,
    });
  }
  flashes.push({ r, c, age: 0, dur: 0.12 });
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
    pop: opts.gemPop && !isReduce() ? GEM_POP_S : 0,
    popSize: opts.popSize || 40,
    landed: false,
  });
}

export function spawnFloatText(x, y, text, col = '#FEF08A', dur = 1.0) {
  banners.push({ x, y, text, col, age: 0, dur });
}

export function spawnBlastWave(x, y, cell) {
  spawnScreenRing(x, y, '#FEF08A', cell * 1.8, 0.28);
  spawnScreenRing(x, y, '#F59E0B', cell * 2.8, 0.42);
  spawnScreenRing(x, y, '#EA580C', cell * 3.6, 0.55);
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
  return cracks.length + rubble.length + particles.length + flashes.length + settles.length + lineSweeps.length
    + comboBorders.length + allClearWaves.length + flyers.length + rings.length + banners.length > 0;
}

export function clearEffects() {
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
    if (f.pop && f.age < f.pop) { drawGemPop(ctx, f, f.age / f.pop); continue; }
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
