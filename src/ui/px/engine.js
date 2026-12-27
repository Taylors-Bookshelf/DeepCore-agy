// The pixel painter: one grid, one set of lights, one set of colour ramps for the whole game.
// Things are set down as materials (rock, wood, iron...) with a slope and a tone. render() then lights
// them all together, so every plank, plate and stone on a screen agrees about where the lamps are.
import { SPRITES } from '../../assets.js';

const hexes = new Map();
export const hex = (h) => {
  let c = hexes.get(h);
  if (!c) { c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); hexes.set(h, c); }
  return c;
};
const R = (s) => Uint8Array.from(s.split(' ').flatMap(hex));

const MATS = ['rock', 'wood', 'iron', 'brass', 'leather', 'pit', 'sand'];
const MAT = Object.fromEntries(MATS.map((m, i) => [m, i]));
export const ramps = {
  rock: R('#0b080d #171118 #261c21 #3a2c2b #524037 #6d5645 #8d7258 #b59a78'),
  wood: R('#12080a #24110f #3b1e13 #582e18 #7a4420 #9d602c #c2843f #e6b468'),
  iron: R('#0a0a11 #161822 #252936 #383e4d #525a69 #727b87 #9aa2a6 #d2d3c6'),
  brass: R('#1a0c0a #3a1c0e #653512 #96581a #c98a2a #eebb4a #ffe08a #fff5c6'),
  leather: R('#13070a #280e0e #431a12 #632a18 #854020 #a75c30 #c98149 #e9b47c'),
  pit: R('#070509 #0c090e #130e14 #1b151a #261e20 #352b29 #4a3d36 #655446'),
  sand: R('#150c0a #2b1912 #47301d #694b2b #8f6b3d #b48f56 #d6b578 #f3dca6'),
};
// The rock around you, layer by layer (index = layer)
export const LAYER_ROCK = [
  R('#0c0708 #1c0f0d #331a11 #4e2a17 #6d3f20 #8e5a2e #b07c44 #d3a668'),
  R('#0b0a0d #17161a #272528 #3c3937 #565049 #746b5e #978c78 #c0b598'),
  R('#080a10 #10161f #1c2732 #2b3b48 #3f5462 #58707d #7b939b #adbdb8'),
  R('#0c090b #1b1517 #2e2425 #463735 #624d47 #80675c #a28676 #cbb09a'),
  R('#07070d #10101b #1c1c2c #2b2b40 #3f3f56 #585870 #7b7a8c #aaa6ac'),
  R('#0c0507 #1d0b0c #341210 #511c14 #73291a #9a4122 #c56632 #ee9c54'),
  R('#090609 #160f18 #261a2a #3a283e #523a53 #6f506b #927087 #bd9dab'),
];
export const CAMP_ROCK = R('#0b080d #1a1215 #2b1e1f #422f2a #5c4436 #785c45 #977757 #bd9d75');

// 4 x 4 ordered dither
export const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.47);
export const bayer = (x, y) => B4[(y & 3) * 4 + (x & 3)];

export function rng(s) {
  return () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (x, y = 0, z = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise = (x, y, z = 0) => {
  const a = Math.floor(x), b = Math.floor(y), f = x - a, g = y - b;
  const s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g);
  const p = hash(a, b, z), q = hash(a + 1, b, z), r = hash(a, b + 1, z), u = hash(a + 1, b + 1, z);
  const m = p + (q - p) * s;
  return m + (r + (u - r) * s - m) * t;
};

export class Px {
  // `clear` leaves untouched pixels see-through; a shadow cast on nothing becomes soft black.
  constructor(w, h, { rock = null, amb = 0.2, clear = false } = {}) {
    this.w = w; this.h = h; this.amb = amb; this.clear = clear;
    const n = w * h;
    this.kind = new Uint8Array(n); // 0 nothing, 1 material, 2 flat colour
    this.mat = new Uint8Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.k = new Float32Array(n);
    this.sh = new Float32Array(n).fill(1);
    this.lit = new Float32Array(n);
    this.c = new Uint8ClampedArray(n * 3);
    this.lights = [];
    this.ramps = MATS.map((m) => (m === 'rock' && rock) || ramps[m]);
  }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x, y, m, nx = 0, ny = 0, k = 0) {
    x |= 0; y |= 0;
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    this.kind[i] = 1; this.mat[i] = MAT[m]; this.nx[i] = nx; this.ny[i] = ny; this.k[i] = k; this.sh[i] = 1; this.lit[i] = 0;
  }
  // A colour of its own. lit 1 = never changed by the lamps
  col(x, y, c, lit = 1) {
    x |= 0; y |= 0;
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    const q = typeof c === 'string' ? hex(c) : c;
    this.kind[i] = 2; this.c[i * 3] = q[0]; this.c[i * 3 + 1] = q[1]; this.c[i * 3 + 2] = q[2]; this.lit[i] = lit; this.sh[i] = 1;
  }
  // Brighten or darken a flat colour, or blend another one into it
  mul(x, y, f) {
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    if (this.kind[i] === 2) for (let z = 0; z < 3; z++) this.c[i * 3 + z] = Math.min(255, this.c[i * 3 + z] * f);
  }
  mix(x, y, q, t) {
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    if (this.kind[i] === 2) for (let z = 0; z < 3; z++) this.c[i * 3 + z] = this.c[i * 3 + z] * (1 - t) + q[z] * t;
  }
  dark(x, y, v) {
    x |= 0; y |= 0;
    if (this.in(x, y)) this.sh[y * this.w + x] *= v;
  }
  shadow(x, y, w, h, v = 0.5) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.dark(i, j, v); }
  drop(x, y, w, h, len = 6, v = 0.42) { for (let j = 0; j < len; j++) this.shadow(x + 1, y + h + j, w - 1, 1, v + ((1 - v) * j) / len); }
  light(x, y, z = 26, i = 1, r = 120, top = -1) { this.lights.push({ x, y, z, i, r, top }); }

  // ---- Materials ----
  rock(x0, y0, w, h, { s = 15, k = 0, ax = 1.35, seed = 1, mask = null, bev = 2.6, tilt = 0.5 } = {}) {
    x0 |= 0; y0 |= 0;
    for (let y = Math.max(0, y0); y < Math.min(this.h, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(this.w, x0 + w); x++) {
      if (mask && !mask(x, y)) continue;
      const wx = x + (noise(x / 7, y / 7, seed) - 0.5) * 5, wy = y + (noise(x / 7, y / 7, seed + 9) - 0.5) * 5;
      const gx = Math.floor(wx / (s * ax)), gy = Math.floor(wy / s);
      let d1 = 1e9, d2 = 1e9, ca = 0, cb = 0, cx = 0, cy = 0, ex = 0, ey = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const a = gx + i, b = gy + j;
        const px = (a + 0.5 + (hash(a, b, seed) - 0.5) * 0.8 + (b & 1 ? 0.35 : 0)) * s * ax;
        const py = (b + 0.5 + (hash(a, b, seed + 1) - 0.5) * 0.75) * s;
        const u = (wx - px) / ax, v = wy - py, d = Math.sqrt(u * u + v * v);
        if (d < d1) { d2 = d1; ex = cx; ey = cy; d1 = d; ca = a; cb = b; cx = px; cy = py; } else if (d < d2) { d2 = d; ex = px; ey = py; }
      }
      const e = (d2 - d1) / 2;
      let nx = (hash(ca, cb, seed + 2) - 0.5) * tilt, ny = (hash(ca, cb, seed + 3) - 0.5) * tilt - 0.12;
      let q = k + (hash(ca, cb, seed + 4) - 0.5) * 1.1;
      if (e < 0.75) q -= 2.2;
      else if (e < bev) {
        const vx = ex - cx, vy = ey - cy, l = Math.sqrt(vx * vx + vy * vy) || 1;
        nx += (vx / l) * 0.75; ny += (vy / l) * 0.75;
      } else {
        const n = noise(x / 2.6, y / 2.6, seed + 5);
        if (n > 0.83) q -= 0.9; else if (n < 0.13) q += 0.7;
      }
      this.set(x, y, 'rock', nx, ny, q);
    }
  }
  plank(x0, y0, w, h, { vert = false, m = 'wood', k = 0, seed = 1, out = true, ends = true, bev = 1 } = {}) {
    x0 |= 0; y0 |= 0;
    const L = vert ? h : w, T = vert ? w : h;
    const knots = [];
    for (let q = 0; q < Math.ceil(L / 60); q++) if (T > 9 && hash(q, seed, 5) > 0.45) knots.push([(q + hash(q, seed, 3)) * 60, T * (0.3 + 0.4 * hash(q, seed, 4))]);
    for (let v = 0; v < T; v++) for (let u = 0; u < L; u++) {
      const x = vert ? x0 + v : x0 + u, y = vert ? y0 + u : y0 + v;
      if (!this.in(x, y)) continue;
      if (out && (v === 0 || v === T - 1 || (ends && (u === 0 || u === L - 1)))) { this.set(x, y, m, 0, 0, -9); continue; }
      const g = noise(u / 16, v * 1.7, seed), g2 = noise(u / 34 + 7, v * 0.8 + 3, seed + 4);
      let k0 = k + (g2 - 0.5) * 1.3;
      if (g > 0.72) k0 -= 0.95; else if (g < 0.2) k0 += 0.5;
      let kn = null;
      for (const [ku, kv] of knots) { const d = Math.hypot((u - ku) / 1.7, v - kv); if (d < 2.7) kn = d; }
      if (kn !== null) k0 += kn < 1.1 ? -2 : kn < 2 ? -0.4 : -1.2;
      const o = out ? 1 : 0;
      const a = v < o + bev ? -0.8 : v >= T - o - bev ? 0.8 : 0;
      const b = ends && u < o + 1 ? -0.6 : ends && u >= L - o - 1 ? 0.6 : 0;
      this.set(x, y, m, vert ? a : b, vert ? b : a, k0);
    }
  }
  plate(x0, y0, w, h, { m = 'iron', k = 0, out = true, seed = 2, cut = 1, bev = 1 } = {}) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = Math.min(x, w - 1 - x), cy = Math.min(y, h - 1 - y);
      if (cx + cy < cut) continue;
      if (out && (cx === 0 || cy === 0 || cx + cy === cut)) { this.set(x0 + x, y0 + y, m, 0, 0, -9); continue; }
      const o = out ? 1 : 0;
      const ny = y < o + bev ? -0.85 : y >= h - o - bev ? 0.85 : 0, nx = x < o + bev ? -0.6 : x >= w - o - bev ? 0.6 : 0;
      const n = noise((x0 + x) / 5, (y0 + y) / 2.2, seed);
      this.set(x0 + x, y0 + y, m, nx, ny, k + (n > 0.78 ? 0.45 : n < 0.2 ? -0.5 : 0));
    }
  }
  rivet(x, y, m = 'iron') {
    this.set(x, y, m, -0.6, -0.7, 1.6); this.set(x + 1, y, m, 0.3, -0.4, 0.8); this.set(x, y + 1, m, -0.2, 0.5, -0.3);
    this.set(x + 1, y + 1, m, 0.7, 0.7, -1.6); this.set(x + 2, y + 1, m, 0, 0, -2.5); this.set(x + 1, y + 2, m, 0, 0, -2.5);
  }
  recess(x0, y0, w, h, { k = 0, seed = 5 } = {}) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let q = k + (noise((x0 + x) / 6, (y0 + y) / 6, seed) - 0.5) * 1.1;
      if (y === 0 || x === 0 || x === w - 1 || y === h - 1) q = -9;
      else if (y < 4) q -= 2 - (y / 4) * 1.4;
      else if (x < 3) q -= 1;
      if (y === h - 2) q += 1.2;
      this.set(x0 + x, y0 + y, 'pit', 0, 0, q);
    }
  }
  chain(x, y, h) {
    for (let j = 0; j < h; j++) {
      if (j % 4 < 2) { this.set(x, y + j, 'iron', -0.4, -0.4, 1); this.set(x + 1, y + j, 'iron', 0, 0, -9); }
      else { this.set(x - 1, y + j, 'iron', -0.4, 0, 0.4); this.set(x + 1, y + j, 'iron', 0.3, 0, -0.6); }
    }
  }
  // f: how much smaller (32 / f pixels wide). light: how far the lamps tint it. sil: draw only its shape
  spr(img, x, y, { f = 1, light = 0, clip = null, sil = null, shadow = 0 } = {}) {
    if (!img) return;
    x |= 0; y |= 0;
    const s = f === 1 ? img : shrink(img, f);
    const { d, w, h } = s;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = (j * w + i) * 4;
      if (d[q + 3] < 128) continue;
      if (shadow) this.dark(x + i + 1, y + j + shadow, 0.5);
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = (j * w + i) * 4;
      if (d[q + 3] < 128 || (clip && !clip(x + i, y + j))) continue;
      if (sil) sil(x + i, y + j); else this.col(x + i, y + j, [d[q], d[q + 1], d[q + 2]], 1 - light);
    }
  }

  // Light everything and put it on a canvas
  render(cv = document.createElement('canvas')) {
    const { w, h, kind, mat, nx, ny, k, sh, lit, c, amb } = this;
    const n = w * h, im = new ImageData(w, h), out = im.data, L = new Float32Array(n), NZ = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = nx[i], b = ny[i], nl = 1 / Math.sqrt(a * a + b * b + 1);
      NZ[i] = nl;
      L[i] = amb * (1 + (-a * 0.55 - b * 0.9) * nl);
    }
    for (const l of this.lights) {
      const x1 = Math.min(w - 1, Math.floor(l.x + l.r)), y1 = Math.min(h - 1, Math.floor(l.y + l.r));
      for (let y = Math.max(0, Math.ceil(l.y - l.r), l.top); y <= y1; y++) for (let x = Math.max(0, Math.ceil(l.x - l.r)); x <= x1; x++) {
        const i = y * w + x;
        if (!kind[i] || (kind[i] === 2 && lit[i] === 1)) continue;
        const dx = l.x - x, dy = l.y - y, dd = Math.sqrt(dx * dx + dy * dy), at = 1 - dd / l.r;
        if (at <= 0) continue;
        const nd = ((nx[i] * dx + ny[i] * dy + l.z) * NZ[i]) / Math.sqrt(dd * dd + l.z * l.z);
        L[i] += l.i * at * at * (0.35 + 0.8125 * Math.max(0, nd));
      }
    }
    for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const o = i * 4;
      if (!kind[i]) {
        if (!this.clear) out[o + 3] = 255; else if (sh[i] < 1) out[o + 3] = Math.round((1 - sh[i]) * 255);
        continue;
      }
      const b = B4[(y & 3) * 4 + (x & 3)];
      out[o + 3] = 255;
      if (kind[i] === 2) {
        const f = lit[i];
        if (f === 1) { out[o] = c[i * 3]; out[o + 1] = c[i * 3 + 1]; out[o + 2] = c[i * 3 + 2]; continue; }
        const q = Math.round((Math.min(1.12, 0.55 + L[i] * sh[i] * 0.95) * sh[i] + b * 0.03) * 10) / 10, m = f + (1 - f) * q;
        out[o] = c[i * 3] * m * 1.05; out[o + 1] = c[i * 3 + 1] * m * 0.985; out[o + 2] = c[i * 3 + 2] * m * 0.87;
      } else {
        const rp = this.ramps[mat[i]];
        let q = k[i] < -8 ? 0 : L[i] * sh[i] * 6.2 + k[i] * 0.8 + b * 0.5;
        q = Math.round(Math.max(0, Math.min(mat[i] === MAT.brass ? 7 : 6.4, q))) * 3;
        out[o] = rp[q]; out[o + 1] = rp[q + 1]; out[o + 2] = rp[q + 2];
      }
    }
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    cv.getContext('2d').putImageData(im, 0, 0);
    return cv;
  }
}

// ---- The game's own sprites as pixel data ----
const EMPTY = { d: new Uint8ClampedArray(32 * 32 * 4), w: 32, h: 32 };
const data = new Map();
export function sprite(key) {
  const img = SPRITES[key];
  if (!img) return EMPTY; // still loading or missing: draw nothing, and try again next time
  let s = data.get(key);
  if (!s) {
    const cv = document.createElement('canvas');
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const x = cv.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    s = { d: x.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height, key };
    data.set(key, s);
  }
  return s;
}

const small = new Map();
function shrink(img, f) {
  const id = img.key && `${img.key}/${f}`;
  if (id && small.has(id)) return small.get(id);
  const { d, w, h } = img, ow = Math.round(w / f), oh = Math.round(h / f), o = new Uint8ClampedArray(ow * oh * 4);
  for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let v = Math.floor(j * f); v < Math.max(Math.floor(j * f) + 1, Math.floor((j + 1) * f)); v++) {
      for (let u = Math.floor(i * f); u < Math.max(Math.floor(i * f) + 1, Math.floor((i + 1) * f)); u++) {
        const q = (Math.min(h - 1, v) * w + Math.min(w - 1, u)) * 4, al = d[q + 3] / 255;
        r += d[q] * al; g += d[q + 1] * al; b += d[q + 2] * al; a += al; n++;
      }
    }
    if (a / n < 0.5) continue;
    o.set([r / a, g / a, b / a, 255], (j * ow + i) * 4);
  }
  const s = { d: o, w: ow, h: oh };
  if (id) small.set(id, s);
  return s;
}

// Scale2x: a doubled sprite that stays on the fine grid
export function s2x(s) {
  const { d, w, h } = s, o = new Uint8ClampedArray(w * h * 16);
  const g = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    const k = (y * w + x) * 4;
    return d[k + 3] < 128 ? 0 : (1 << 24) | (d[k] << 16) | (d[k + 1] << 8) | d[k + 2];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const P = g(x, y), A = g(x, y - 1), B = g(x + 1, y), C = g(x - 1, y), D = g(x, y + 1);
    const q = [C === A && C !== D && A !== B ? A : P, A === B && A !== C && B !== D ? B : P, D === C && D !== B && C !== A ? C : P, B === D && B !== A && D !== C ? D : P];
    q.forEach((c, i) => {
      if (!c) return;
      const k = ((y * 2 + (i >> 1)) * w * 2 + x * 2 + (i & 1)) * 4;
      o[k] = (c >> 16) & 255; o[k + 1] = (c >> 8) & 255; o[k + 2] = c & 255; o[k + 3] = 255;
    });
  }
  return { d: o, w: w * 2, h: h * 2, key: s.key && `${s.key}*2` };
}

// A sprite's own canvas at a given size on the grid, for drawing pieces and pictures
const stamps = new Map();
export function stamp(key, size) {
  const id = `${key}@${size}`;
  let cv = stamps.get(id);
  if (cv) return cv;
  const s = size === 64 ? s2x(sprite(key)) : size === 32 ? sprite(key) : shrink(sprite(key), 32 / size);
  cv = document.createElement('canvas');
  cv.width = s.w; cv.height = s.h;
  cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(s.d), s.w, s.h), 0, 0);
  if (s.key || SPRITES[key]) stamps.set(id, cv);
  return cv;
}

// S.ore_iron is the iron sprite's pixels
export const S = new Proxy({}, { get: (_, k) => sprite(k) });

// Sprites as pictures for the page: at a size on the grid, or only their dark shape
const urls = new Map();
export function picUrl(key, size = 32, shape = false) {
  const id = `${key}@${size}${shape ? '#' : ''}`;
  if (urls.has(id)) return urls.get(id);
  if (!SPRITES[key]) return '';
  let cv = stamp(key, size);
  if (shape) {
    const p = new Px(cv.width, cv.height, { clear: true });
    const s = size === 32 ? sprite(key) : size === 64 ? s2x(sprite(key)) : shrink(sprite(key), 32 / size);
    p.spr(s, 0, 0, { sil: (x, y) => p.col(x, y, hash(x, y) > 0.5 ? '#4a3a35' : '#413330') });
    cv = p.render();
  }
  const url = cv.toDataURL();
  urls.set(id, url);
  return url;
}

// A painted room is kept, so coming back to it costs nothing. The oldest goes first.
const rooms = new Map();
export function room(parts, draw) {
  const id = JSON.stringify(parts), art = rooms.get(id) || draw();
  rooms.delete(id);
  rooms.set(id, art);
  if (rooms.size > 10) rooms.delete(rooms.keys().next().value);
  return art;
}
