// Fossils in their slabs: three skeletons of five pieces. A piece you have is bone; one you are missing is only its print.
import { LAYER_ROCK, Px, hash, noise } from './engine.js';
import { INK, inPoly } from './parts.js';

export const SLAB_W = 246, SLAB_H = 134;

// A set of pixels that bones are pressed into, one per piece. Everything below is in half-size units
class Bones {
  constructor() { this.at = new Set(); }
  put(x, y) { if (x > 5 && y > 5 && x < SLAB_W - 6 && y < SLAB_H - 6) this.at.add(y * SLAB_W + x); }
  each(cx, cy, r, fn) { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) fn(x, y); }
  dot(x, y, r) { this.each(x * 2, y * 2, r * 2, (a, b) => this.put(a, b)); return this; }
  hole(x, y, r) { this.each(x * 2, y * 2, r * 2, (a, b) => this.at.delete(b * SLAB_W + a)); return this; }
  line(x0, y0, x1, y1, r0, r1 = r0) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3);
    for (let i = 0; i <= n; i++) { const t = i / n; this.dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t); }
    return this;
  }
  // A long bone with a knuckle at each end
  bone(x0, y0, x1, y1, r = 1) {
    const l = Math.hypot(x1 - x0, y1 - y0), nx = (y1 - y0) / l * r * 0.8, ny = -(x1 - x0) / l * r * 0.8;
    this.line(x0, y0, x1, y1, r);
    for (const [x, y] of [[x0, y0], [x1, y1]]) this.dot(x + nx, y + ny, r * 1.25).dot(x - nx, y - ny, r * 1.25);
    return this;
  }
  poly(pts) {
    const q = pts.map(([x, y]) => [x * 2, y * 2]), xs = q.map((a) => a[0]), ys = q.map((a) => a[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) if (inPoly(q, x + 0.5, y + 0.5)) this.put(x, y);
    return this;
  }
  // Backbone: separate bones along a curve, each with a small spine on its back
  spine(at, n, r0, r1, back = 1) {
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0, [x, y] = at(t), r = r0 + (r1 - r0) * t;
      this.dot(x, y, r);
      if (back) this.line(x, y, x - 0.6, y - r - back, 0.5, 0.4);
    }
    return this;
  }
  // A rib hanging from (x, y), curving by `bow` on its way down
  rib(x, y, len, bow) {
    for (let i = 0; i <= 30; i++) { const t = i / 30; this.dot(x + Math.sin(t * Math.PI * 0.62) * bow, y + len * t, 0.85 - t * 0.35); }
    return this;
  }
}

const along = (...p) => (t) => {
  // Smooth curve through three points
  const [a, b, c] = p, u = 1 - t;
  return [a[0] * u * u + b[0] * 2 * u * t + c[0] * t * t, a[1] * u * u + b[1] * 2 * u * t + c[1] * t * t];
};
const piece = (draw) => { const b = new Bones(); draw(b); return b.at; };

const DRAW = {
  rex: () => [
    piece((b) => {
      b.poly([[84, 14], [86, 9], [93, 6], [103, 8], [112, 13], [114, 19], [101, 20], [90, 21], [84, 20]]);
      b.hole(91, 12, 2.1).hole(98.5, 14, 1.8).hole(108, 14.5, 0.9);
      b.poly([[86, 23.5], [98, 23.2], [111, 22.2], [112, 24], [102, 28], [90, 28]]).hole(93, 25.6, 0.9);
      for (let i = 0; i < 8; i++) { b.poly([[93 + i * 2.5, 19.5], [94.7 + i * 2.5, 19.5], [94 + i * 2.5, 22]]); if (i < 7) b.poly([[95 + i * 2.3, 23.8], [96.6 + i * 2.3, 23.8], [95.8 + i * 2.3, 21.9]]); }
    }),
    piece((b) => {
      b.spine(along([70, 25], [79, 25], [82, 17]), 6, 1.7, 1.4, 1.6);
      b.bone(74, 31, 79, 36, 0.8).bone(79, 36, 85, 34, 0.7).line(85, 34, 88, 35.5, 0.5).line(85, 34, 88, 32.8, 0.5);
      b.bone(71, 33, 74, 39, 0.8).bone(74, 39, 80, 40, 0.7).line(80, 40, 83, 42, 0.5).line(80, 40, 83.5, 39.5, 0.5);
    }),
    piece((b) => {
      b.spine(along([49, 28], [59, 23.5], [67, 25]), 7, 1.9, 1.8, 2.2);
      for (let i = 0; i < 6; i++) b.rib(52 + i * 3.1, 28 - Math.sin(i / 2) * 1.2, 11 + i * 0.9 - (i > 4 ? 2 : 0), 3.4);
    }),
    piece((b) => {
      b.poly([[40, 27], [48, 29], [49, 34], [44, 36], [40, 33]]).hole(44.5, 32, 1.1).line(41, 34, 38, 40, 0.8, 0.6);
      b.bone(45, 34, 54, 42, 1.6).bone(54, 42, 48, 51, 1.3).bone(48, 51, 53, 57.5, 1).line(53, 58.5, 61, 59.5, 0.8, 0.5).line(53, 58, 60, 56.6, 0.7, 0.4);
      b.bone(42, 35, 40, 44, 1.4).bone(40, 44, 31, 49, 1.1).bone(31, 49, 33, 57, 0.9).line(33, 58.3, 41, 59.5, 0.8, 0.5).line(33, 58, 40, 56.8, 0.7, 0.4);
    }),
    piece((b) => b.spine(along([37, 28.5], [22, 33], [6, 20]), 14, 1.8, 0.7, 1.8)),
  ],
  ptero: () => [
    piece((b) => {
      b.poly([[59, 8], [66, 7.5], [92, 15.5], [66, 14], [59, 14]]).poly([[62, 8], [60, 13.5], [41, 4.5]]);
      b.poly([[62, 15.2], [68, 15.4], [87, 17.6], [66, 17.6]]).hole(64, 10.8, 1.5).hole(70, 11.7, 0.8);
    }),
    piece((b) => {
      b.bone(54, 27, 43, 21, 1.4).bone(43, 21, 28, 27, 1.2).bone(28, 27, 15, 42, 1).line(15, 42, 5, 59, 0.9, 0.5);
      b.line(28, 26, 26, 20.5, 0.5).line(28, 26, 23.5, 22, 0.5).line(28, 26, 30, 21, 0.5);
    }),
    piece((b) => {
      b.bone(65, 27, 76, 21, 1.4).bone(76, 21, 91, 27, 1.2).bone(91, 27, 104, 42, 1).line(104, 42, 114, 59, 0.9, 0.5);
      b.line(91, 26, 93, 20.5, 0.5).line(91, 26, 95.5, 22, 0.5).line(91, 26, 89, 21, 0.5);
    }),
    piece((b) => {
      b.spine(along([60, 18], [58, 23], [59.5, 27]), 4, 1.2, 1.3, 0).spine(along([59.5, 29.5], [59.5, 36], [59.5, 43]), 6, 1.6, 1.2, 0);
      b.poly([[55, 28], [59.5, 26.5], [64, 28], [59.5, 31]]);
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.line(59.5, 31 + i * 3, 59.5 + s * (5.6 - i * 0.7), 33 + i * 3, 0.7).line(59.5 + s * (5.6 - i * 0.7), 33 + i * 3, 59.5 + s * (4 - i * 0.6), 36.5 + i * 2.6, 0.7, 0.5);
    }),
    piece((b) => {
      b.poly([[55.5, 45], [63.5, 45], [61.5, 49], [57.5, 49]]).line(59.5, 49, 59.5, 57, 0.7, 0.4);
      for (const s of [-1, 1]) b.bone(59.5 + s * 3, 47.5, 59.5 + s * 11, 50, 0.9).bone(59.5 + s * 11, 50, 59.5 + s * 14, 57, 0.8).line(59.5 + s * 14, 58, 59.5 + s * 18, 59.5, 0.5).line(59.5 + s * 14, 58, 59.5 + s * 14.5, 60, 0.5);
    }),
  ],
  ichthy: () => [
    piece((b) => {
      b.poly([[82, 22], [88, 18.5], [95, 20], [100, 25], [116, 29.6], [100, 29], [84, 29.5]]).hole(91, 24, 3.4);
      for (let a = 0; a < 12; a++) b.dot(91 + Math.cos(a / 6 * Math.PI) * 2.6, 24 + Math.sin(a / 6 * Math.PI) * 2.6, 0.55);
      b.poly([[85, 31.5], [100, 30.8], [115, 31], [100, 33.8], [88, 34.5]]);
    }),
    piece((b) => b.spine(along([79, 26], [58, 18], [37, 26]), 15, 1.7, 1.4, 2.6)),
    piece((b) => { for (let i = 0; i < 10; i++) b.rib(76 - i * 3.7, 27.6 - Math.sin(i / 9 * Math.PI) * 3.4, 15 - Math.abs(i - 3) * 1.2, -3.2); }),
    piece((b) => {
      const paddle = (x, y, n, dx, dy) => { for (let i = 0; i < n; i++) for (let j = -1; j <= 1; j++) if (i < n - 1 || !j) b.dot(x + dx * i * 2.5 - dy * j * 2.1, y + dy * i * 2.5 + dx * j * 2.1, 1.15 - i * 0.1); };
      b.bone(77, 42, 74, 45, 1.1); paddle(72, 47.5, 5, -0.66, 0.75);
      b.bone(43, 38, 41, 41, 0.9); paddle(39.5, 43.2, 4, -0.7, 0.71);
      b.poly([[57, 17], [50, 8], [47, 8.5], [50, 17.5]]);
    }),
    piece((b) => {
      b.spine(along([34, 27.4], [24, 32], [14, 41]), 9, 1.3, 0.6, 0.8);
      b.poly([[22, 31], [17, 20], [8, 11], [6, 12.5], [12, 23], [16, 34]]).line(17, 27, 9, 14.5, 0.01);
      for (let i = 0; i < 4; i++) { b.hole(18.5 - i * 2.4, 26.5 - i * 3.5, 0.55); }
      b.poly([[17, 36], [11, 45], [7, 56], [9.5, 56], [17, 47], [21, 34]]);
      for (let i = 0; i < 3; i++) b.hole(15 - i * 1.7, 43 + i * 3.6, 0.5);
    }),
  ],
};
const shapes = {};
const pieces = (id) => (shapes[id] ||= DRAW[id]());

const BONE = ['#7c5a40', '#b08a62', '#dcbf92', '#f3e0ba', '#fff6de'], PRINT = ['#0f0a0b', '#1a1213', '#241a19'];

// have: how many of each piece. cover: the piece still under rock, `left` of it (1 all, 0 none) in that layer's rock
export function paintSlab(cv, id, have, { cover = -1, left = 0, zone = 0 } = {}) {
  const p = new Px(SLAB_W, SLAB_H, { clear: true, amb: 0.44, rock: LAYER_ROCK[zone] }), W = SLAB_W, H = SLAB_H;
  // The slab: split stone with a chipped edge
  const rim = (x, y) => Math.min(x, W - 1 - x, y, H - 1 - y) - noise(x / 9, y / 9, 3) * 3.4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const e = rim(x, y);
    if (e < 0) continue;
    const n = noise(x / 11, y / 6, 7), g = noise(x / 2.4, y / 2.4, 9);
    if (e < 1) p.col(x, y, INK);
    else p.set(x, y, 'sand', x < 5 ? -0.5 : x > W - 6 ? 0.5 : 0, y < 5 ? -0.8 : y > H - 6 ? 0.8 : 0, (n - 0.5) * 1.5 - 1.9 + (g > 0.84 ? -0.8 : g < 0.12 ? 0.6 : 0));
  }
  pieces(id).forEach((set, k) => {
    const found = have[k] > 0, on = (x, y) => set.has(y * W + x);
    if (found) for (const i of set) { const x = i % W, y = (i / W) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [0, 2]]) if (!on(x + a, y + b)) p.col(x + a, y + b, '#2a1a14'); }
    for (const i of set) {
      const x = i % W, y = (i / W) | 0;
      if (!found) { p.col(x, y, !on(x, y - 1) || !on(x - 1, y) ? PRINT[0] : !on(x, y + 1) ? PRINT[2] : PRINT[1]); continue; }
      const up = !on(x, y - 1) || !on(x - 1, y), low = !on(x, y + 1) || !on(x + 1, y), deep = !on(x, y + 2) && !up;
      p.col(x, y, BONE[up && !low ? 4 : low ? 1 : deep ? 2 : hash(x, y, 4) > 0.94 ? 2 : 3]);
    }
  });
  // Rock still over a piece comes away in lumps, nearest the edge last
  if (cover >= 0 && left > 0) {
    const set = pieces(id)[cover], xs = [...set].map((i) => i % W), ys = [...set].map((i) => (i / W) | 0);
    const x0 = Math.min(...xs) - 7, x1 = Math.max(...xs) + 7, y0 = Math.min(...ys) - 7, y1 = Math.max(...ys) + 7, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const over = (x, y) => {
      const a = (x - cx) / ((x1 - x0) / 2), b = (y - cy) / ((y1 - y0) / 2), wob = (noise(x / 8, y / 8, 21) - 0.5) * 0.3;
      if (rim(x, y) < 2 || Math.max(Math.abs(a), Math.abs(b)) + wob > 1.02 || a * a + b * b + wob > 1.6) return false;
      const lx = Math.floor((x + noise(x / 5, y / 5, 31) * 7) / 13), ly = Math.floor((y + noise(x / 5, y / 5, 33) * 7) / 11);
      return hash(lx, ly, 17) < left;
    };
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (over(x, y) && !over(x, y + 1)) for (let j = 1; j < 4; j++) p.mul(x + 1, y + j, 0.55);
    p.rock(x0, y0, x1 - x0 + 1, y1 - y0 + 1, { s: 13, seed: 11, k: 1.5, tilt: 0.9, bev: 2.6, mask: over });
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (over(x, y) && (!over(x, y + 1) || !over(x + 1, y) || !over(x - 1, y))) p.set(x, y, 'rock', 0, 0, -9);
  }
  p.light(W * 0.3, 14, 70, 0.75, 260);
  p.render(cv);
}

// Middle of a piece on the slab, in art pixels
export function pieceSpot(id, k) {
  const list = [...pieces(id)[k]];
  return [list.reduce((a, i) => a + (i % SLAB_W), 0) / list.length, list.reduce((a, i) => a + ((i / SLAB_W) | 0), 0) / list.length];
}
