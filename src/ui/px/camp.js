// Above ground: the owner's camp picture standing in the forest, in the same colours and outline as everything else.
import { S, bayer, hash, hex, noise, ramps } from './engine.js';

const DAY = ['#2f6f9f', '#3f86b3', '#58a0c3', '#7bbacd', '#a3d0cf', '#cfe0c6', '#f1e3b2', '#fbd796'].map(hex);
const FAR = ['#8fb9a6', '#79a897'], MID = ['#5f9377', '#4c7f6a'];
const PINE = { back: ['#2f6650', '#285846', '#214a3f', '#1b3d38'], front: ['#86a83c', '#4f8040', '#2f6039', '#1f4532', '#14302a'] };

function sky(p, h) {
  for (let y = 0; y < h; y++) for (let x = 0; x < p.w; x++) {
    const t = Math.pow(y / h, 1.05) * (DAY.length - 1) + bayer(x, y) * 0.62;
    p.col(x, y, DAY[Math.max(0, Math.min(DAY.length - 1, Math.round(t)))]);
  }
}
// Stepped, flat-based cumulus in three tones
function cloud(p, x, y, s, w) {
  const puffs = [[0.02, 0.42], [0.26, 0.72], [0.52, 1], [0.76, 0.62], [0.97, 0.34]];
  for (let j = 0; j < s; j++) for (let i = -6; i < w + 6; i++) {
    const Y = s - 1 - j;
    let top = 0;
    for (const [c, q] of puffs) { const d = (i - c * w) / (w * 0.21); if (Math.abs(d) < 1) top = Math.max(top, q * s * Math.sqrt(1 - d * d)); }
    top = Math.round(top / 2) * 2;
    if (Y >= top) continue;
    const l = top - Y;
    p.col(x + i, y + j, Y < 2 ? '#a9cdd0' : l <= 2 ? '#fffaf0' : l < 5 || Y > s * 0.4 ? '#f7ecd2' : '#d9dfd0');
  }
}
function hills(p, base, amp, per, [hi, c], seed, to) {
  for (let x = 0; x < p.w; x++) {
    const t = (base - amp * noise(x / per, 1, seed) - amp * 0.25 * noise(x / (per / 4), 2, seed)) | 0;
    for (let y = t; y < to; y++) p.col(x, y, y < t + 2 ? hi : c);
  }
}
function pine(p, cx, base, h, pal, seed = 1) {
  const n = Math.max(4, Math.round(h / 9)), wd = h * 0.27, L = pal.length - 1;
  for (let j = 0; j < 4 + h * 0.06; j++) for (let i = -1; i <= (h > 50 ? 2 : 1); i++) p.col(cx + i, base - j, i < 0 ? '#7a4a26' : i < 1 ? '#54301b' : '#341c14');
  for (let k = n - 1; k >= 0; k--) {
    const y1 = (base - 3 - (h - 6) * (1 - (k + 1) / n)) | 0, ht = ((h / n) * 1.9) | 0, w1 = 2 + (wd * (k + 1)) / n;
    for (let j = 0; j < ht; j++) {
      const y = y1 - ht + j + 1, hw = w1 * Math.pow((j + 1) / ht, 0.85);
      for (let i = -Math.ceil(hw); i <= hw; i++) {
        const rag = hash((cx + i) >> 1, k, seed) * 3.2;
        if ((j > ht - 1 - rag && (cx + i) % 2 === 0) || Math.abs(i) > hw - (j % 3 === 0 ? 1 : 0)) continue;
        let q = ((i / hw) * 0.9 + (j / ht) * 0.9 + 0.25) * L * 0.62 + (hash((cx + i) >> 1, y >> 1, seed) - 0.5) * 1.15;
        if (j >= ht - 2) q += 1;
        p.col(cx + i, y, pal[Math.max(0, Math.min(L, Math.round(q)))]);
      }
    }
    for (let i = -Math.ceil(w1 * 0.9); i < w1 * 0.9; i++) if (k < n - 1 && hash(cx + i, k, seed + 2) > 0.35) p.col(cx + i, y1 + 1, pal[L]);
  }
}

// The camp picture with each colour snapped to the shared ramps, and the dark outline every sprite has
const MOSS = '#141b10 #22301a #35491f #526b26 #789035 #a5b64c #d4d97c'.split(' ').map(hex);
const EXTRA = ['#5fd04a', '#2f9a3c', '#a2f1a2', '#cf3a5c', '#811330', '#e98aa0', '#8fb9bd', '#c9e4e0', '#5d7f8c', '#4a3f78', '#8b83b8', '#2f5a2c', '#4c7f34', '#fff2b0', '#ffc23c', '#f07a24', '#b63a18'].map(hex);
const steps = (k, from) => { const r = ramps[k], o = []; for (let i = from * 3; i < r.length; i += 3) o.push([r[i], r[i + 1], r[i + 2]]); return o; };
const PAL = [...steps('wood', 1), ...steps('iron', 1), ...steps('brass', 1), ...steps('leather', 1), ...steps('sand', 1), ...MOSS, ...steps('rock', 2), ...EXTRA];
let art = null;
function campArt() {
  if (art) return art;
  const s = S.camp, w = s.w + 2, h = s.h + 2, d = new Uint8ClampedArray(w * h * 4), seen = new Map();
  if (s.w < 100) return { d, w, h };
  const near = (r, g, b) => {
    const id = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let q = seen.get(id);
    if (q) return q;
    let m = 1e9;
    for (const c of PAL) {
      const e = (c[0] - r) ** 2 * 0.35 + (c[1] - g) ** 2 * 0.5 + (c[2] - b) ** 2 * 0.18 + Math.abs(c[0] - c[2] - (r - b)) * 4;
      if (e < m) { m = e; q = c; }
    }
    seen.set(id, q);
    return q;
  };
  const on = (x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.d[(y * s.w + x) * 4 + 3] > 110;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x - 1, Y = y - 1, k = (y * w + x) * 4;
    if (on(X, Y)) {
      const q = (Y * s.w + X) * 4, r = s.d[q], g = s.d[q + 1], b = s.d[q + 2], l = r * 0.3 + g * 0.6 + b * 0.1;
      const m = near(...[r, g, b].map((v) => Math.max(0, Math.min(255, (l + (v - l) * 1.18 - 104) * 1.2 + 110))));
      d.set([m[0], m[1], m[2], 255], k);
    } else if (Y < s.h - 9 && (on(X - 1, Y) || on(X + 1, Y) || on(X, Y - 1) || on(X, Y + 1))) d.set([26, 13, 10, 255], k);
  }
  art = { d, w, h };
  return art;
}

// G: the ground line. big: how tall the trees stand
export function surface(p, G, { sun = [48, 96], big = 1, clouds = [] } = {}) {
  const W = p.w, mid = W >> 1;
  sky(p, G);
  const [sx, sy] = sun;
  for (let b = -22; b <= 22; b++) for (let a = -22; a <= 22; a++) {
    const d = Math.hypot(a, b);
    if (d <= 10.5) p.col(sx + a, sy + b, d > 9 ? '#f7c95a' : a + b < -5 ? '#fffbe6' : '#ffe99a');
    else if (d < 21 && (d < 15 || ((a + b) & 1) === 0)) p.mul(sx + a, sy + b, d < 15 ? 1.16 : 1.09);
  }
  for (const c of clouds) cloud(p, ...c);
  hills(p, G - 62, 30, 70, FAR, 4, G); hills(p, G - 40, 26, 46, MID, 9, G);
  for (let i = 0; i < W / 7.4; i++) pine(p, (i * 8 + hash(i, 2) * 6) | 0, (G - 6 - hash(i, 4) * 8) | 0, (34 * big + hash(i, 5) * 30 * big) | 0, PINE.back, i);
  for (let y = G - 14; y < G; y++) for (let x = 0; x < W; x++) if (y > G - 13 + noise(x / 14, 3) * 4) p.col(x, y, hash(x >> 1, y >> 1, 4) > 0.72 ? '#7f9f3c' : y < G - 8 ? '#587f36' : '#6d9238');
  const stand = [[4, 92], [W - 4, 100], [27, 66], [W - 23, 62]];
  // More forest either side where there is room for it
  for (let i = 0; i < (W - 330) / 44; i++) stand.push([44 + i * 22, 74 + hash(i, 8) * 30], [W - 44 - i * 22, 70 + hash(i, 9) * 34]);
  for (const [x, h] of stand.reverse()) pine(p, x | 0, G - 3, (h * big) | 0, PINE.front, x | 0);
  // Smoke off the fire
  for (let q = 0; q < 9; q++) {
    const y = (G - 34 - q * (5 + big * 2)) | 0, x = (mid + 15 + Math.sin(q * 0.9) * 3 + q * 1.1) | 0, r = 1 + q * 0.32;
    for (let b = -r | 0; b <= r; b++) for (let a = -r | 0; a <= r; a++) if (Math.hypot(a, b) <= r && ((x + a + y + b) & 1 || q < 3)) p.mix(x + a, y + b, [232, 226, 206], 0.4);
  }
  const c = campArt(), off = (c.w - W) >> 1;
  for (let y = 0; y < c.h; y++) for (let x = Math.max(0, -off); x < Math.min(W, c.w - off); x++) {
    const k = (y * c.w + x + off) * 4;
    if (c.d[k + 3]) p.col(x, G - c.h + 2 + y, [c.d[k], c.d[k + 1], c.d[k + 2]]);
  }
}
// Grass along the ground line, in front of the camp
export function turf(p, G) {
  for (let x = 0; x < p.w; x++) {
    const g = (1 + hash(x, 7) * 3.4 * (noise(x / 17, 6) > 0.42 ? 1.25 : 0.45)) | 0;
    for (let j = 0; j <= g; j++) p.col(x, G - j, j === g ? '#a9c04e' : hash(x, j) > 0.5 ? '#7fa03c' : '#5f8634');
  }
}
