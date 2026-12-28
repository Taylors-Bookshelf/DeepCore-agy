// Fossils in their slabs, one skeleton each. A piece you have is bone; one you are missing is only its print.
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
  tric: () => [
    piece((b) => {
      // Beak, cheek and lower jaw; two long brow horns and a short one on the nose
      b.poly([[84, 27], [90, 22], [99, 23], [108, 28], [115, 35], [115, 41], [111, 39], [106, 36.5], [96, 37], [88, 37]]);
      b.hole(93.5, 27.5, 1.7).hole(103.5, 30, 1.1);
      b.poly([[88, 39], [104, 38.5], [112, 42.5], [109, 44.5], [98, 43.5], [90, 43]]);
      b.line(91, 23, 100, 13, 1.9, 1.2).line(100, 13, 111, 7.5, 1.2, 0.4).line(95, 23.5, 105, 16.5, 1.5, 1).line(105, 16.5, 114, 13, 1, 0.4).line(107, 28, 110.5, 22.5, 1.6, 0.4);
    }),
    piece((b) => {
      b.poly([[86, 35], [80, 34], [73, 28], [69, 20], [69.5, 12], [74, 7.5], [80, 8], [85, 13], [88, 20]]);
      b.hole(77, 18, 2.6).hole(81, 25.5, 1.7);
      for (const [x, y] of [[71.5, 26], [69.2, 21.5], [68.9, 16.5], [70, 11.5], [73.6, 7.8], [78.4, 7.2], [82.6, 10]]) b.dot(x, y, 1.7);
    }),
    piece((b) => {
      b.spine(along([42, 26], [56, 20], [71, 26]), 10, 1.9, 1.8, 1.8);
      for (let i = 0; i < 8; i++) b.rib(45.5 + i * 3.1, 26.4 - Math.sin(i / 7 * Math.PI) * 2.6, 15.5 - Math.abs(i - 4) * 1.1, 3.6);
    }),
    piece((b) => {
      b.poly([[34, 24], [45, 25], [46, 30], [40, 32], [35, 29]]).hole(40.5, 29, 1);
      b.bone(41, 31, 46, 42, 1.7).bone(46, 42, 42, 53, 1.3).line(42, 56, 47, 57.5, 1.3, 0.7).line(42, 56, 41, 58, 1.2);
      b.bone(38, 31, 34, 41, 1.5).bone(34, 41, 32, 52, 1.2).line(32, 55, 37, 57.5, 1.1, 0.6);
      b.poly([[67, 28], [73, 29], [75, 36], [71, 37]]);
      b.bone(73, 36, 70, 45, 1.6).bone(70, 45, 74, 54, 1.2).line(74, 56.5, 79, 57.8, 1.2, 0.7);
      b.bone(75, 36, 80, 44, 1.4).bone(80, 44, 82, 53, 1.1).line(82, 55.5, 87, 57.5, 1.1, 0.6);
    }),
    piece((b) => b.spine(along([32, 26], [18, 29], [7, 45]), 13, 1.8, 0.7, 1.5)),
  ],
  stego: () => [
    piece((b) => {
      b.poly([[99, 43.5], [103, 41.2], [109, 43], [115.5, 47], [115, 48.6], [104, 48], [99, 47]]).hole(104, 44.4, 1).hole(111, 46, 0.6);
      b.poly([[101, 49.2], [114, 49.8], [113.5, 51.2], [103, 51]]);
      b.spine(along([80, 31], [89, 34], [97, 44]), 9, 1.6, 1.1, 0.8);
    }),
    piece((b) => {
      // Two rows, one behind the other, tallest over the hips
      const back = along([20, 32], [56, 2], [97, 41]);
      for (let i = 0; i < 9; i++) {
        const t = 0.1 + i * 0.095, [x, y] = back(t), h = 5.4 + Math.sin(Math.min(0.94, t * 1.1) * Math.PI) * 8.6, w = h * 0.42, tilt = (t - 0.45) * 5;
        b.poly([[x - w * 0.4, y - 1.6], [x + tilt - w, y - h * 0.6], [x + tilt * 1.4, y - h], [x + tilt + w, y - h * 0.55], [x + w * 0.4, y - 1.6]]);
        b.hole(x + tilt * 0.8, y - h * 0.45, 0.45);
      }
    }),
    piece((b) => {
      b.spine(along([44, 25], [59, 17], [78, 30]), 12, 1.8, 1.7, 0);
      for (let i = 0; i < 9; i++) { const [x, y] = along([47, 25], [60, 18.5], [76, 30])(i / 8); b.rib(x, y + 1, 17 - Math.abs(i - 3.5) * 1.4, 2.8); }
    }),
    piece((b) => {
      b.poly([[36, 25], [46, 25], [47, 31], [41, 33], [36, 30]]).hole(41.5, 29.5, 1);
      b.bone(42, 32, 45, 44, 1.7).bone(45, 44, 43, 54, 1.3).line(43, 56.6, 48, 58, 1.2, 0.7);
      b.bone(39, 32, 36, 43, 1.5).bone(36, 43, 34, 53, 1.2).line(34, 56, 39, 57.8, 1.1, 0.6);
      b.poly([[74, 31], [79, 32], [80, 38], [76, 39]]);
      b.bone(77, 38, 74, 46, 1.5).bone(74, 46, 77, 54, 1.2).line(77, 56.6, 82, 58, 1.1, 0.6);
      b.bone(79, 38, 83, 45, 1.3).bone(83, 45, 84, 53.5, 1.1).line(84, 56, 88, 57.7, 1, 0.6);
    }),
    piece((b) => {
      b.spine(along([35, 26], [22, 33], [8, 33]), 13, 1.7, 0.8, 1);
      b.line(13, 33, 7, 22, 1.2, 0.35).line(9.5, 33, 4, 25, 1.1, 0.35).line(13, 33.5, 8, 43, 1.1, 0.35).line(9.5, 33.5, 4.5, 41, 1, 0.35);
    }),
  ],
  smilo: () => [
    piece((b) => {
      b.poly([[84, 14], [88, 9.5], [96, 8], [104, 10.5], [109, 15.5], [109, 19.5], [102, 21], [94, 21], [87, 20]]);
      b.hole(100.5, 13.6, 1.9).hole(106.5, 16, 0.8).hole(92, 16, 1.7);
      b.poly([[89, 23], [95, 25.5], [105, 25.5], [107.5, 28], [104, 30.6], [96, 30], [90, 27.5]]);
      b.dot(98, 22, 0.8).dot(95.5, 22, 0.8).dot(98.5, 24.6, 0.7).dot(108, 20.6, 0.6);
    }),
    piece((b) => {
      b.line(106, 21.5, 107.5, 30, 1.7, 1.35).line(107.5, 30, 105.4, 38.5, 1.35, 0.35);
      b.line(102.5, 21.8, 103.4, 24.4, 1.2, 1);
    }),
    piece((b) => {
      b.spine(along([79, 24], [82, 20], [85, 17]), 4, 1.7, 1.5, 1.2);
      b.spine(along([30, 28], [54, 20], [76, 25]), 17, 1.6, 1.7, 1.9);
      b.spine(along([26, 29], [21, 31], [18, 36]), 5, 1.1, 0.7, 0);
      for (let i = 0; i < 9; i++) b.rib(47 + i * 3.1, 26.2 - Math.sin(i / 8) * 1.4, 12.5 - Math.abs(i - 5) * 0.9, 3);
    }),
    piece((b) => {
      b.poly([[72, 21], [79, 23], [81, 33], [77, 34], [73, 28]]);
      b.bone(79, 33, 74, 43, 1.7).bone(74, 43, 77, 53, 1.4).line(77, 55.6, 85, 57.4, 1.4, 0.8).line(80, 55.4, 85, 55.6, 0.8, 0.5);
      b.bone(81, 32, 87, 41, 1.5).bone(87, 41, 91, 50.5, 1.2).line(91, 53, 99, 54.4, 1.3, 0.7).line(94, 52.6, 99, 52.4, 0.8, 0.5);
    }),
    piece((b) => {
      b.poly([[24, 25], [33, 25], [38, 31], [33, 34], [27, 31]]).hole(31.6, 30.4, 1);
      b.bone(32, 33, 40, 41, 1.6).bone(40, 41, 33, 49.5, 1.3).bone(33, 49.5, 36, 55, 1).line(36, 56.6, 44, 57.8, 1.3, 0.7);
      b.bone(29, 33, 29, 43, 1.4).bone(29, 43, 21, 49, 1.1).bone(21, 49, 22, 55, 0.9).line(22, 56.6, 30, 57.8, 1.1, 0.6);
    }),
  ],
  mammoth: () => [
    piece((b) => {
      // Tall domed skull, deep cheek, short jaw
      b.poly([[80, 20], [82, 11], [87, 6], [93, 7], [97, 13], [99, 21], [100, 29], [94, 30], [88, 28], [82, 26]]);
      b.hole(94, 19.5, 1.7).hole(97.5, 15, 1.3).hole(86.5, 21, 1.5);
      b.poly([[84, 28.5], [90, 31], [97, 32.6], [97, 35], [90, 36.5], [85, 34]]);
    }),
    piece((b) => {
      const tusk = (dx, dy, r) => { let [x, y] = [98 + dx, 30 + dy]; for (let i = 1; i <= 26; i++) { const t = i / 26, a = 1.4 - t * 4.1, s = 1.5, nx = x + Math.cos(a) * s, ny = y + Math.sin(a) * s; b.line(x, y, nx, ny, r * (1 - t * 0.75), r * (1 - t * 0.75)); [x, y] = [nx, ny]; } };
      tusk(0, 0, 1.9); tusk(-4.5, 3, 1.5);
    }),
    piece((b) => {
      b.spine(along([33, 27], [56, 12], [79, 18]), 17, 1.7, 1.8, 2.4);
      for (let i = 0; i < 10; i++) { const [x, y] = along([42, 22.4], [58, 15.5], [76, 18.6])(i / 9); b.rib(x, y + 1.4, 21 - Math.abs(i - 5) * 1.3, 3.2); }
      b.spine(along([30, 29], [26, 33], [25, 41]), 7, 1.1, 0.6, 0);
    }),
    piece((b) => {
      b.poly([[70, 17], [79, 21], [80, 32], [75, 33], [71, 26]]);
      b.bone(77, 32, 73, 42, 1.9).bone(73, 42, 75, 54, 1.6).poly([[72, 55], [78, 55], [79.5, 59], [71.5, 59]]);
      b.bone(80, 31, 84, 41, 1.7).bone(84, 41, 84, 53, 1.4).poly([[81.5, 54], [87, 54], [88.5, 58], [81, 58]]);
    }),
    piece((b) => {
      b.poly([[29, 25], [37, 23], [44, 29], [41, 34], [32, 33]]).hole(39, 31, 1);
      b.bone(39, 33, 42, 44, 1.8).bone(42, 44, 39, 54, 1.5).poly([[36, 55], [42, 55], [43.5, 59], [35.5, 59]]);
      b.bone(34, 33, 33, 43, 1.6).bone(33, 43, 29, 53, 1.3).poly([[26, 54], [31.5, 54], [33, 58], [25.5, 58]]);
    }),
  ],
  // Elrathia, seen from above: a wide head shield, thirteen rings, a small tail
  trilo: () => {
    const cx = 61.5, half = (y) => 20 - ((y - 25) / 30) ** 2 * 7;
    return [
      piece((b) => {
        const rim = []; for (let i = 0; i <= 20; i++) { const a = Math.PI * (1 + i / 20); rim.push([cx + Math.cos(a) * 23, 23 + Math.sin(a) * 17]); }
        b.poly([...rim, [cx + 24.5, 29], [cx + 20, 23.6], [cx - 20, 23.6], [cx - 24.5, 29]]);
        // Grooves: round the raised middle, inside the rim, and the two eyes
        for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 + i / 24); b.hole(cx + Math.cos(a) * 6.8, 21.5 + Math.sin(a) * 10.4, 0.6); if (i > 1 && i < 23) b.hole(cx + Math.cos(a) * 19.8, 22.6 + Math.sin(a) * 13.8, 0.5); }
        for (const s of [-1, 1]) { for (let i = 0; i <= 8; i++) { const a = -0.9 + i * 0.22; b.hole(cx + s * (9 + Math.cos(a) * 2.8), 15.5 + Math.sin(a) * 3.4, 0.45); } b.hole(cx + s * 3.4, 19, 0.5).hole(cx + s * 3.6, 15.8, 0.45); }
      }),
      piece((b) => {
        for (let i = 0; i < 13; i++) {
          const y = 25.6 + i * 2.1, w = half(y);
          b.line(cx - 4.6, y, cx + 4.6, y, 0.8).dot(cx, y, 0.9);
          for (const s of [-1, 1]) b.line(cx + s * 6.4, y, cx + s * (w - 3), y + 0.4, 0.75).line(cx + s * (w - 3), y + 0.4, cx + s * w, y + 2, 0.7, 0.35);
        }
      }),
      piece((b) => {
        b.poly([[cx - 12, 53.4], [cx + 12, 53.4], [cx + 9, 58], [cx + 4, 60.6], [cx - 4, 60.6], [cx - 9, 58]]);
        for (const s of [-1, 1]) b.line(cx, 0, cx, 0, 0.01).hole(cx + s * 4.6, 54.4, 0.5).hole(cx + s * 4.2, 56, 0.5).hole(cx + s * 3.6, 57.6, 0.5).hole(cx + s * 8, 55.8, 0.45).hole(cx + s * 7, 57.4, 0.45);
      }),
    ];
  },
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
