// Frame-rate-independent delta-time (dt) canvas FX engine.
// Runs at identical physical speed at 60Hz, 90Hz, and 120Hz, and honors Reduce Motion strictly.
import { MATS } from '../data.js';
import { N } from '../core.js';
import { spriteImg } from '../assets.js';
import { G } from '../state.js';

const particles = [];
const flashes = [];
const settles = [];
const lineLocks = [];
const lineSweeps = [];
const comboBorders = [];
const allClearWaves = [];
const flyers = [];
const rings = [];
const banners = [];
let shakeUntil = 0;
let cartTargetProvider = null;

const COMBO_LOOK = {
  2: ['DOUBLE!', '#7FE8FF'],
  3: ['TRIPLE!', '#FFD23F'],
  4: ['QUAD!', '#FF7AD9'],
  5: ['MEGA!', '#B8FF7A'],
};

export function setCartTargetProvider(fn) {
  cartTargetProvider = fn;
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const isReduce = () => !!G.settings.reduce;

export function triggerShake(big = false) {
  if (isReduce()) return;
  shakeUntil = performance.now() + (big ? 240 : 150);
  const well = document.getElementById('boardWell');
  if (well) {
    well.classList.remove('shaking');
    void well.offsetWidth;
    well.classList.add('shaking');
  }
}

export function isShaking(now) {
  return !isReduce() && now < shakeUntil;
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

// Crisp 75ms white-gold hitstop rim flash on cleared cells before shatter (20ms under Reduce Motion)
export function spawnLineLock(brokenCells = [], cell = 44) {
  const dur = isReduce() ? 0.02 : 0.075;
  for (const br of brokenCells) {
    if (br && Number.isInteger(br.r) && Number.isInteger(br.c)) {
      lineLocks.push({ r: br.r, c: br.c, age: 0, dur, cell });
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
  const [, col] = COMBO_LOOK[Math.min(5, lines)] || COMBO_LOOK[2];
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

// Crack-and-shatter debris particles on block break (board-local coordinates)
export function spawnBlockShatter(r, c, mat, cell, count = 10, delay = 0) {
  const cols = MATS[mat]?.fx || ['#E2E8F0', '#94A3B8'];
  const cx = (c + 0.5) * cell;
  const cy = (r + 0.5) * cell;
  const n = isReduce() ? Math.min(3, count) : count;
  const startAge = isReduce() ? 0 : -delay;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (105 + Math.random() * 210) * (cell / 44); // px/sec (delta-time!)
    particles.push({
      x: cx + (Math.random() - 0.5) * cell * 0.45,
      y: cy + (Math.random() - 0.5) * cell * 0.45,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 125 * (cell / 44),
      size: cell * (0.13 + Math.random() * 0.14),
      col: cols[i % cols.length],
      age: startAge,
      dur: 0.46 + Math.random() * 0.22,
    });
  }
  flashes.push({ r, c, age: startAge, dur: 0.24 });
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
  const [tx, ty] = targetForResource(resKey);
  const dist = Math.hypot(tx - x0, ty - y0);
  const scaledDur = opts.dur || Math.min(0.76, Math.max(0.52, 0.44 + dist / 1400));
  const scaledLift = (opts.liftY || 32) + Math.abs(tx - x0) * 0.16;
  const dur = isReduce() ? 0.24 : scaledDur;
  const glow = MATS[matKey]?.fx?.[0] || '#FDE047';
  flyers.push({
    img,
    resKey,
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

export function spawnAllClearWave(x, y, pts, boardWidth, rect = null, cell = 44) {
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
  spawnFloatText(x, y - 10, `ALL CLEAR! +${pts}`, '#FEF08A', 1.35);
}

export function clearEffects() {
  particles.length = 0;
  flashes.length = 0;
  settles.length = 0;
  lineLocks.length = 0;
  lineSweeps.length = 0;
  comboBorders.length = 0;
  allClearWaves.length = 0;
  flyers.length = 0;
  rings.length = 0;
  banners.length = 0;
}

// Draw board-local placement settles, hitstop rim locks, line-clear sweeps, break flashes & shatter particles
export function drawBoardFx(ctx, cell, bs, dt) {
  const boardPx = cell * N - (cell - bs);

  for (let i = lineLocks.length - 1; i >= 0; i--) {
    const lk = lineLocks[i];
    lk.age += dt;
    if (lk.age >= lk.dur) { lineLocks.splice(i, 1); continue; }
    const a = (1 - lk.age / lk.dur) * 0.9;
    ctx.save();
    ctx.fillStyle = `rgba(255, 252, 232, ${(a * 0.65).toFixed(3)})`;
    ctx.fillRect(lk.c * cell, lk.r * cell, bs, bs);
    ctx.strokeStyle = `rgba(255, 210, 87, ${a.toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lk.c * cell + 1, lk.r * cell + 1, bs - 2, bs - 2);
    ctx.restore();
  }

  for (let i = settles.length - 1; i >= 0; i--) {
    const s = settles[i];
    s.age += dt;
    if (s.age >= s.dur) { settles.splice(i, 1); continue; }
    const t = s.age / s.dur;
    const a = (1 - t) * 0.55;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 248, 220, ${a.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(s.c * cell + 1, s.r * cell + 1, bs - 2, bs - 2);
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

function targetForResource(resKey) {
  const rsEl = document.querySelector(`.rs-item[data-k="${resKey}"] img`);
  if (rsEl) {
    const r = rsEl.getBoundingClientRect();
    if (r.width && r.height) return [r.left + r.width / 2, r.top + r.height / 2];
  }
  if (typeof cartTargetProvider === 'function') {
    const pt = cartTargetProvider();
    if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) return pt;
  }
  const el = document.querySelector('#cartBar .cart') || document.getElementById('cartTrack');
  if (!el) return [window.innerWidth / 2, window.innerHeight * 0.72];
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height * 0.35];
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
    ctx.strokeStyle = cb.col;
    ctx.globalAlpha = Math.max(0, Math.min(1, 0.85 * a));
    ctx.lineWidth = 4 + cb.lines * 1.2;
    ctx.shadowColor = cb.col;
    ctx.shadowBlur = 16 + cb.lines * 4;
    ctx.strokeRect(B.left - 5, B.top - 5, B.width + 10, B.height + 10);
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
    ctx.strokeStyle = r.col;
    ctx.globalAlpha = 1 - t;
    ctx.lineWidth = 3 * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Tossed-ore arcs originating directly from cleared cell centers
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    f.age += dt;
    if (f.age < 0) continue;
    const t = f.age / f.dur;
    if (t >= 1) {
      if (!f.landed) {
        f.landed = true;
        if (f.onLand) f.onLand();
        const [tx, ty] = targetForResource(f.resKey);
        spawnScreenRing(tx, ty, f.glow, 18, 0.25);
      }
      flyers.splice(i, 1);
      continue;
    }
    const [tx, ty] = targetForResource(f.resKey);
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
    ctx.shadowColor = f.glow;
    ctx.shadowBlur = 10;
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
    ctx.font = '400 22px "Jersey 10", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(bn.text).width + 20;
    const th = 28;
    const bx = Math.max(tw / 2 + 8, Math.min(w - tw / 2 - 8, bn.x));
    ctx.fillStyle = 'rgba(18, 16, 26, 0.92)';
    ctx.fillRect(bx - tw / 2, yy - th / 2, tw, th);
    ctx.strokeStyle = bn.col;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - tw / 2, yy - th / 2, tw, th);
    ctx.fillStyle = bn.col;
    ctx.fillText(bn.text, bx, yy + 1);
    ctx.restore();
  }
}
