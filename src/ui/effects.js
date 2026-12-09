// Frame-rate-independent delta-time (dt) canvas FX engine.
// Runs at identical physical speed at 60Hz, 90Hz, and 120Hz, and honors Reduce Motion strictly.
import { MATS } from '../data.js';
import { spriteImg } from '../assets.js';
import { G } from '../state.js';

const particles = [];
const flashes = [];
const flyers = [];
const rings = [];
const banners = [];
let shakeUntil = 0;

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

// Crack-and-shatter debris particles on block break (board-local coordinates)
export function spawnBlockShatter(r, c, mat, cell, count = 8) {
  const cols = MATS[mat]?.fx || ['#E2E8F0', '#94A3B8'];
  const cx = (c + 0.5) * cell;
  const cy = (r + 0.5) * cell;
  const n = isReduce() ? Math.min(3, count) : count;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (95 + Math.random() * 195) * (cell / 41); // px/sec (delta-time!)
    particles.push({
      x: cx + (Math.random() - 0.5) * cell * 0.45,
      y: cy + (Math.random() - 0.5) * cell * 0.45,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 115 * (cell / 41),
      size: cell * (0.12 + Math.random() * 0.14),
      col: cols[i % cols.length],
      age: 0,
      dur: 0.46 + Math.random() * 0.22,
    });
  }
  flashes.push({ r, c, age: 0, dur: 0.22 });
}

export function spawnScreenRing(x, y, col, maxR, dur = 0.42) {
  if (isReduce()) return;
  rings.push({ x, y, col, maxR, age: 0, dur });
}

// Tossed-ore arc flying from mined board cell into its Resource Strip icon
export function spawnOreArc(resKey, matKey, x0, y0, delay = 0, onLand = null) {
  const img = spriteImg(resKey) || spriteImg(matKey);
  if (!img) {
    if (onLand) onLand();
    return;
  }
  const dur = isReduce() ? 0.22 : 0.48;
  const glow = MATS[matKey]?.fx?.[0] || '#FDE047';
  flyers.push({
    img,
    resKey,
    x0,
    y0,
    age: -delay,
    dur,
    glow,
    onLand,
    landed: false,
  });
}

export function spawnFloatText(x, y, text, col = '#FEF08A', dur = 0.95) {
  banners.push({ x, y, text, col, age: 0, dur });
}

export function spawnBlastWave(x, y, cell) {
  spawnScreenRing(x, y, '#FEF08A', cell * 1.7, 0.28);
  spawnScreenRing(x, y, '#F59E0B', cell * 2.7, 0.42);
  spawnScreenRing(x, y, '#EA580C', cell * 3.5, 0.55);
}

export function spawnProtectionShield(x, y, boardWidth) {
  spawnScreenRing(x, y, '#FDA4AF', boardWidth * 0.52, 0.65);
  spawnFloatText(x, y - 16, 'Saved!', '#FFE4E6', 1.2);
}

export function spawnAllClearWave(x, y, pts, boardWidth) {
  spawnScreenRing(x, y, '#FDE047', boardWidth * 0.65, 0.72);
  spawnFloatText(x, y - 10, `ALL CLEAR! +${pts}`, '#FEF08A', 1.35);
}

export function clearEffects() {
  particles.length = 0;
  flashes.length = 0;
  flyers.length = 0;
  rings.length = 0;
  banners.length = 0;
}

// Draw board-local break flashes & shatter particles
export function drawBoardFx(ctx, cell, bs, dt) {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.age += dt;
    if (f.age >= f.dur) { flashes.splice(i, 1); continue; }
    const a = (1 - f.age / f.dur) * 0.65;
    ctx.fillStyle = `rgba(255, 244, 214, ${a.toFixed(3)})`;
    ctx.fillRect(f.c * cell, f.r * cell, bs, bs);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.dur) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 620 * dt; // Gravity in px/sec^2
    const alpha = Math.max(0, 1 - p.age / p.dur);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.3);
    ctx.fillStyle = p.col;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    ctx.restore();
  }
}

function targetForResource(resKey) {
  const el = document.querySelector(`.rs-item[data-k="${resKey}"] img`) || document.getElementById('resourceStrip');
  if (!el) return [window.innerWidth / 2, 100];
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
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
  const ctx = fxCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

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

  // Tossed-ore arcs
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
        spawnScreenRing(tx, ty, f.glow, 16, 0.24);
      }
      flyers.splice(i, 1);
      continue;
    }
    const [tx, ty] = targetForResource(f.resKey);
    const pop = 0.28;
    let x, y, s;
    if (t < pop) {
      const e = easeOut(t / pop);
      x = f.x0;
      y = f.y0 - 16 * e;
      s = 22 + 12 * e;
    } else {
      const e = easeIn((t - pop) / (1 - pop));
      const sx = f.x0, sy = f.y0 - 16;
      const cx = (sx + tx) / 2 + (sx < tx ? -24 : 24);
      const cy = Math.min(sy, ty) - 48;
      x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * tx;
      y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * ty;
      s = 34 - 16 * e;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.shadowColor = f.glow;
    ctx.shadowBlur = 10;
    ctx.drawImage(f.img, x - s / 2, y - s / 2, s, s);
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
    ctx.font = '800 17px "Avenir Next", -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(bn.text).width + 18;
    const th = 26;
    ctx.fillStyle = 'rgba(16, 13, 20, 0.88)';
    ctx.fillRect(bn.x - tw / 2, yy - th / 2, tw, th);
    ctx.strokeStyle = bn.col;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bn.x - tw / 2, yy - th / 2, tw, th);
    ctx.fillStyle = bn.col;
    ctx.fillText(bn.text, bn.x, yy + 0.5);
    ctx.restore();
  }
}
