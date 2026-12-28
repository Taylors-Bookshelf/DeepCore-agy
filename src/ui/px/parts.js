// The things the mine is built from: planks nailed into signs, lamps, track, cart, gate, belt, panels, buttons.
import { S, bayer, hash, hex, noise, ramps, rng } from './engine.js';

export const INK = '#160a09';
export const mul = (c, f) => (typeof c === 'string' ? hex(c) : c).map((q) => Math.min(255, q * f));

// Rows of characters, one colour per character
export function art(p, rows, x, y, C) {
  rows.forEach((r, j) => [...r].forEach((c, i) => { if (C[c]) p.col(x + i, y + j, C[c]); }));
}

export const inPoly = (pts, x, y) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const starPts = (cx, cy, r, ir) => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * ir : r;
  return [cx + Math.cos(a) * q, cy + Math.sin(a) * q];
});

// A star-shaped lantern in brass and glass. This is what a star is
export function starLamp(p, cx, cy, r, lit, chainTop) {
  if (chainTop != null) p.chain(cx, chainTop, cy - r - 3 - chainTop);
  const big = starPts(cx + 0.5, cy + 0.5, r + 1.6, 0.52), mid = starPts(cx + 0.5, cy + 0.5, r, 0.5), inn = starPts(cx + 0.5, cy + 0.5, r - 2.6, 0.48);
  for (let y = cy - r - 3; y <= cy + r + 3; y++) for (let x = cx - r - 3; x <= cx + r + 3; x++) {
    const X = x + 0.5, Y = y + 0.5;
    if (inPoly(inn, X, Y)) {
      const a = Math.atan2(Y - cy - 0.5, X - cx - 0.5) + Math.PI / 2, sec = (((a / (Math.PI / 5)) % 2) + 2) % 2;
      const d = Math.hypot(X - cx - 0.5, Y - cy - 0.5) / r;
      if (lit) p.col(x, y, d < 0.26 ? '#fffbe0' : sec < 1 ? (d < 0.5 ? '#ffe98a' : '#ffcf4a') : d < 0.5 ? '#ffd45a' : '#f2a32a');
      else p.col(x, y, sec < 1 ? '#2b3040' : '#1b1e2a');
    } else if (inPoly(mid, X, Y)) {
      const nx = (X - cx) / r, ny = (Y - cy) / r;
      if (lit) p.col(x, y, ny + nx * 0.5 < -0.1 ? '#ffe9a0' : ny + nx * 0.5 < 0.35 ? '#d8932c' : '#9a5a1a');
      else p.set(x, y, 'iron', nx, ny, 1.4);
    } else if (inPoly(big, X, Y)) p.set(x, y, 'iron', 0, 0, -9);
  }
  p.plate(cx - 3, cy - r - 4, 7, 5, { m: lit ? 'brass' : 'iron', k: 1, cut: 1 });
  if (lit) { p.light(cx, cy + 2, 15, 1.35, 70, cy - r - 4); p.light(cx, cy + 4, 34, 0.42, 110, cy - r - 4); }
}

// Track seen a little from above: packed stones, sleepers, a far rail and a near one with a worn, shiny head. y: where wheels stand
export function rail(p, x0, x1, y) {
  for (let x = x0; x < x1; x++) for (let j = -3; j < 14; j++) p.set(x, y + j, 'rock', 0, 0, -2.4 + (noise(x / 9, j / 3, 8) - 0.5));
  // Stones in staggered rows, bigger towards you
  for (const [row, gap, r] of [[-1, 5, 2], [5, 6, 2.4], [9, 7, 3], [13, 8, 3.4]]) for (let q = -1; q * gap < x1 - x0 + gap; q++) {
    const n = hash(q, row, 3), cx = x0 + q * gap + (row & 2) * 1.5 + n * 2, cy = y + row + hash(q, row, 4) * 1.6, k = hash(q, row, 5) * 1.6 - 0.3;
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const d = Math.hypot(i * 0.85, j * 1.15);
      if (d <= r) p.set(cx + i, cy + j, 'rock', i / r * 0.7, j / r * 0.9, d > r - 0.8 && j > 0 ? -1.8 : k);
    }
  }
  for (let x = x0 + 4, q = 0; x < x1; x += 15, q++) {
    const w = 9, wear = hash(q, 2, 6) * 0.8 - 0.4;
    // Top of the sleeper, then its sawn end
    for (let j = -4; j < 8; j++) for (let i = 0; i < w; i++) {
      const end = j > 4, g = noise((x + i) / 1.6, end ? j : j / 7, 11 + q);
      p.set(x + i, y + j, 'wood', i === 0 ? -0.5 : i === w - 1 ? 0.6 : 0, end ? 0.7 : -0.5, j === 5 || i === w ? -2.4 : (end ? -0.6 : 0.1) + wear + (g > 0.68 ? -1.1 : g < 0.24 ? 0.4 : 0));
    }
    for (let i = 0; i <= w; i++) p.set(x + i, y + 8, 'wood', 0, 0, -9);
    for (let j = -4; j < 8; j++) p.set(x + w, y + j, 'wood', 0, 0, -9);
  }
  const bar = (Y, k, foot) => { for (let x = x0; x < x1; x++) {
    p.set(x, Y, 'iron', 0, -0.9, 2.2 + k); p.set(x, Y + 1, 'iron', 0, 0, 0.5 + k); p.set(x, Y + 2, 'iron', 0, 0.6, -1.9 + k);
    if (foot) { p.set(x, Y + 3, 'iron', 0, -0.6, -0.4 + k); p.set(x, Y + 4, 'iron', 0, 0, -9); } else p.set(x, Y + 3, 'iron', 0, 0, -9);
  } };
  bar(y - 5, -1.5, false); bar(y, 0, true);
  // A spike each side of every sleeper, and a bolted joint now and then
  for (let x = x0 + 4, q = 0; x < x1; x += 15, q++) {
    p.set(x + 3, y + 3, 'iron', -0.6, -0.8, 2); p.set(x + 4, y + 3, 'iron', 0.4, 0, -0.6); p.set(x + 3, y + 4, 'iron', 0, 0.6, -1);
    if (q % 5 === 2) { p.plate(x + 8, y + 1, 10, 4, { k: 0.6, cut: 0, out: false }); for (const i of [10, 15]) p.set(x + i, y + 2, 'iron', -0.6, -0.7, 2.4); }
  }
}

function wheel(p, cx, cy, r) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d > r + 0.3) continue;
    if (d > r - 0.7) p.set(cx + x, cy + y, 'iron', 0, 0, -9);
    else if (d > r - 2.4) p.set(cx + x, cy + y, 'iron', x / r, y / r, 1.2);
    else if (d < 1.3) p.set(cx + x, cy + y, 'brass', x / 2, y / 2, 1);
    else if (Math.abs(x) < 1 || Math.abs(y) < 1) p.set(cx + x, cy + y, 'iron', 0, 0, 0.4);
    else p.set(cx + x, cy + y, 'pit', 0, 0, -1);
  }
}

// The mine cart, side on, with the ore heaped inside it. y is the top of the rail
export const CART_W = 56, CART_UP = 58;
// Middles of the pieces in the cart, measured from the left end of its rim
const HEAP = [[20, 5], [36, 5], [28, 3], [11, 4], [45, 4], [20, -3], [36, -3], [28, -7], [23, -12], [34, -12], [12, -2], [44, -2], [15, -9], [41, -9], [29, -19]];
export function cart(p, x, y, haul, fill) {
  const w = CART_W, h = 25, top = y - h - 6;
  p.shadow(x + 5, y - 3, w - 10, 3, 0.4);
  for (let j = 0; j < 7; j++) for (let i = 2; i < w - 2; i++) p.set(x + i, top - 3 + j, 'pit', 0, 0, j === 0 ? -9 : -0.5);
  // Loose pieces first, then a mound over the rim, then a heap. The back of the pile goes in first
  const spots = HEAP.slice(0, haul.length ? Math.max(1, Math.round(fill * HEAP.length)) : 0).map(([a, b], q) => [a, b, haul[q % haul.length]]);
  for (const [a, b, key] of spots.sort((m, n) => m[1] - n[1])) p.spr(S[key], x + a - 10, top + b - 10, { f: 1.6, clip: (X, Y) => Y < top + 5 && X > x + 2 && X < x + w - 3 });
  // Tapered timber tub with iron straps
  for (let j = 0; j < h; j++) {
    const ins = Math.floor(j * 0.26);
    for (let i = ins; i < w - ins; i++) {
      const X = x + i, Y = top + j, edge = i === ins || i === w - 1 - ins || j === h - 1 || j === 0;
      const strap = i - ins < 5 || w - 1 - ins - i < 5 || (i > w / 2 - 3 && i < w / 2 + 2);
      if (edge) p.set(X, Y, 'wood', 0, 0, -9);
      else if (j < 5) p.set(X, Y, 'iron', 0, j < 2 ? -0.9 : j > 3 ? 0.7 : 0, j < 2 ? 1.6 : 0.8);
      else if (j === 5) p.set(X, Y, 'wood', 0, 0, -9);
      else if (strap) {
        const s = i - ins === 4 || w - 1 - ins - i === 4 || i === w / 2 - 2 || i === w / 2 + 1;
        p.set(X, Y, 'iron', i - ins < 2 ? -0.6 : 0, 0, s ? -1.6 : 0.5);
      } else {
        const pl = (j - 6) % 6, g = noise(X / 9, Y * 1.6, 3);
        p.set(X, Y, 'wood', 0, pl === 0 ? -0.8 : 0, pl === 5 ? -2.6 : g > 0.7 ? 0.2 : 1);
      }
    }
  }
  for (const i of [2, w / 2 - 1, w - 5]) { p.rivet(x + i + (i < 5 ? 1 : i > 50 ? -1 : 0), top + 8); p.rivet(x + i + (i < 5 ? 3 : i > 50 ? -3 : 0), top + 17); }
  p.plate(x + 9, y - 7, w - 18, 4, { k: -0.5, cut: 0 });
  wheel(p, x + 15, y - 5, 6); wheel(p, x + w - 16, y - 5, 6);
}

// The way out: an iron gate that lifts on daylight. y is the floor
export function gate(p, x, y, w, h, open) {
  const top = y - h, cx = x + w / 2, rx = w / 2 - 6;
  const ins = (X, Y) => {
    const dy = top + rx + 7 - Y;
    return X > x + 6 && X < x + w - 7 && Y < y && (dy < 0 || Math.hypot(X - cx + 0.5, dy) < rx);
  };
  for (let Y = top; Y < y; Y++) for (let X = x; X < x + w; X++) {
    if (!ins(X, Y)) continue;
    if (open <= 0.5) { p.set(X, Y, 'pit', 0, 0, -1.5); continue; }
    const u = X - x, hill = y - 8 - Math.round(5 * Math.sin(u / 7) + 2 * Math.sin(X / 2.3)), hill2 = y - 15 - Math.round(6 * Math.sin(u / 9 + 2));
    const sd = Math.hypot(u - w * 0.62, Y - (top + 24));
    const tree = (c, b, hh) => Y <= b && Y > b - hh && Math.abs(u - c) <= ((Y - (b - hh)) % 5) * 0.5 + (Y - (b - hh)) * 0.16;
    p.col(X, Y, Y > hill ? (Y === hill + 1 ? '#b9cf62' : (X + Y * 2) % 7 === 0 ? '#7ca044' : '#5b8438')
      : tree(13, hill + 2, 20) || tree(31, hill + 2, 15) ? ((X + Y) % 3 ? '#2f5a45' : '#3f7150')
      : Y > hill2 ? (Y === hill2 + 1 ? '#8fb8a0' : '#6c9c8c')
      : sd < 4.2 ? '#fff7d2' : sd < 6.2 ? '#ffe9a4'
      : Y > hill2 - 7 ? '#f6dca0'
      : Y > hill2 - 15 ? ((X + Y) % 2 && Y < hill2 - 12 ? '#a8d0d2' : '#e6dcae')
      : (Math.abs(Y - top - 15) < 2 && u % 23 < 11) || (Math.abs(Y - top - 30) < 1 && u % 19 > 9) ? '#e8f0e0' : '#8cc3d4');
  }
  const lift = Math.round(open * (h - 15));
  for (let Y = top; Y < y - lift; Y++) for (let X = x; X < x + w; X++) {
    if (!ins(X, Y)) continue;
    const a = (X - x - 7) % 7, b = (Y + lift - top) % 11;
    if (a < 2) p.set(X, Y, 'iron', a ? 0.5 : -0.6, 0, a ? 0 : 1.6);
    else if (b < 2) p.set(X, Y, 'iron', 0, b ? 0.5 : -0.7, b ? -0.2 : 1);
    if (Y === y - lift - 1 && a < 2) p.set(X, Y, 'iron', 0, 0, -2);
  }
  p.plank(x, top + 6, 8, h - 6, { vert: true, seed: 31, k: 0.2 }); p.plank(x + w - 8, top + 6, 8, h - 6, { vert: true, seed: 32, k: 0.2 });
  p.plank(x - 4, top - 3, w + 8, 11, { seed: 33, k: 0.5 });
  p.plate(x - 3, top - 1, 8, 7); p.rivet(x, top + 1); p.plate(x + w - 5, top - 1, 8, 7); p.rivet(x + w - 2, top + 1);
  if (open > 0.5) p.light(x + w / 2, y - h / 2, 20, 0.95, 70);
}

// Planks nailed together, held by iron straps
export function sign(p, x, y, w, h, { rows = Math.max(1, Math.round(h / 13)), seed = 8, k = 0.35, straps = true, drop = true } = {}) {
  if (drop) p.drop(x, y, w, h, 5);
  for (let r = 0; r < rows; r++) {
    const a = Math.round((r * h) / rows), b = Math.round(((r + 1) * h) / rows);
    p.plank(x, y + a, w, b - a + (r < rows - 1 ? 1 : 0), { seed: seed + r * 3, k });
  }
  if (straps) for (const sx of [x + 5, x + w - 12]) { p.plate(sx, y - 1, 7, h + 2, { k: 0.2, cut: 0 }); p.rivet(sx + 2, y + 2); p.rivet(sx + 2, y + h - 5); }
}

// Buttons: thick, square-cut, flat-faced
const BTN = {
  brass: { m: 'brass', pal: ['#ffe9a0', '#f0bd4c', '#e2a838'], side: ['#5a2f10', '#8a4e18'] },
  timber: { m: 'wood', pal: ['#c2843f', '#8a5026', '#7a4420'], side: ['#1d0c0b', '#3b1e13'] },
  spent: { m: 'wood', pal: ['#7a5a3c', '#54382a', '#4b3125'], side: ['#1d0c0b', '#2d1812'] },
  red: { m: 'wood', pal: ['#e08a5a', '#9c3a22', '#8a301c'], side: ['#1d0c0b', '#4c1812'] },
  iron: { m: 'iron', pal: ['#9aa2a6', '#525a69', '#454c5a'], side: ['#10121a', '#252936'] },
};
export function button(p, x, y, w, h, kind = 'timber', { down = false } = {}) {
  const { m, pal, side } = BTN[kind], t = down ? 1 : 4;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const cx = Math.min(i, w - 1 - i), cy = Math.min(j, h - 1 - j), X = x + i, Y = y + j;
    if (cx + cy < 2) continue;
    if (cx === 0 || cy === 0 || cx + cy === 2) { p.set(X, Y, m, 0, 0, -9); continue; }
    if (j >= h - 1 - t) { p.col(X, Y, side[j === h - 1 - t ? 0 : 1]); continue; }
    p.col(X, Y, j === 1 || i === 1 ? pal[0] : (m === 'wood' && noise(X / 9, Y * 1.5, w + h) > 0.62) || j >= h - 3 - t ? pal[2] : pal[1]);
  }
  if (kind === 'brass' && w > 60) for (const [a, b] of [[7, 6], [w - 9, 6], [7, h - 12], [w - 9, h - 12]]) {
    p.col(x + a, y + b, '#fff0b8'); p.col(x + a + 1, y + b, '#b9771f'); p.col(x + a, y + b + 1, '#b9771f'); p.col(x + a + 1, y + b + 1, '#7a4314');
  }
}

const LOCK = ['..###..', '.##.##.', '.#...#.', '#######', '#######', '###.###', '###.###', '#######'];
const FLAME = ['....#....', '...##....', '...##.#..', '..######.', '.###o###.', '.##ooo##.', '###oyo###', '##ooyyo##', '##oyyyo##', '.#oyyyo#.', '..#oyo#..'];
export const flame = (p, x, y, on = true) => art(p, FLAME, x, y, on ? { '#': '#e8542a', o: '#ffb52e', y: '#fff3b0' } : { '#': '#4a3a35', o: '#5a4840', y: '#6b574c' });

// ---- Things that grow and hang ----
export function roots(p, x, y, len, seed) {
  let X = x;
  for (let j = 0; j < len; j++) {
    if (hash(j >> 2, seed) > 0.62) X += hash(j >> 2, seed + 1) > 0.5 ? 1 : -1;
    p.col(X, y + j, '#4a2a18', 0.25);
    if (j < len * 0.6) p.col(X + 1, y + j, '#2c1710', 0.25);
    if (j % 7 === 4 && hash(j, seed + 5) > 0.4) { const d = hash(j, seed + 6) > 0.5 ? 1 : -1; for (let q = 1; q < 5; q++) p.col(X + d * q, y + j + (q >> 1), '#2c1710', 0.25); }
  }
}
export function moss(p, x, y, w, seed = 1) {
  if (p.noMoss) return;
  for (let i = 0; i < w; i++) {
    const d = Math.floor((1.2 + hash(i >> 1, seed) * 5) * Math.sin((Math.PI * (i + 0.5)) / w) + 0.5);
    for (let j = -1; j < d; j++) p.col(x + i, y + j, j < 0 ? '#7f9a3c' : j === d - 1 ? '#2c4120' : hash(i, j, seed) > 0.55 ? '#4a6829' : '#5f8030', 0.1);
  }
}
const LAMP = ['..#####..', '.#######.', '#########', '#ooooooo#', '#ooyyyoo#', '#oyywyyo#', '#oywwwyo#', '#oywwwyo#', '#oyywyyo#', '#ooyyyoo#', '#ooooooo#', '#########', '.#######.'];
export function lamp(p, cx, y, i = 1) {
  p.set(cx, y - 2, 'iron', 0, 0, 1); p.set(cx - 1, y - 1, 'iron', 0, 0, 1); p.set(cx + 1, y - 1, 'iron', 0, 0, 0);
  LAMP.forEach((r, j) => [...r].forEach((c, q) => {
    if (c === '.') return;
    const edge = j === 0 || j === 2 || j > 10;
    p.col(cx - 4 + q, y + j, c === '#' ? (edge ? (q < 5 ? '#e0a03c' : '#96581a') : j < 3 ? '#c98a2a' : '#5a3010') : { o: '#f0922c', y: '#ffc94a', w: '#fff6d0' }[c]);
  }));
  for (let j = 2; j < 12; j++) { p.col(cx - 5, y + j, INK); p.col(cx + 5, y + j, INK); }
  p.light(cx, y + 6, 15, i, 118); p.light(cx, y + 6, 40, i * 0.3, 230);
}

// ---- The belt ----
const LINING = ['#120b0e', '#1c1214', '#2a1b19', '#3d281f', '#553826', '#6e4a2e'];
// A loaded loop: brass rim and a lamplit lining, so it reads at a glance against the leather
export function pocket(p, x, y, w, h, { rim = 1, hot = false } = {}) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = Math.min(i, w - 1 - i), b = Math.min(j, h - 1 - j), e = Math.min(a, b);
    if (a + b < 2) continue;
    if (e === 0 || a + b === 2 || e === rim + 1) p.col(x + i, y + j, '#120809');
    else if (e <= rim) {
      const up = j <= rim || (i <= rim && j < h - 1 - rim);
      p.col(x + i, y + j, hot ? '#fff0a8' : up ? (e === 1 ? '#ffd970' : '#d99a34') : e === 1 ? '#96581a' : '#c98a2a');
    } else {
      const d = Math.hypot((i - w / 2) / (w * 0.5), (j - h * 0.52) / (h * 0.52));
      p.col(x + i, y + j, LINING[Math.max(0, Math.min(5, Math.round((1 - d) * 6.6 + bayer(x + i, y + j) * 0.9)))]);
    }
  }
}
// An empty one: a flat dark hollow with a stitched edge
export function hollow(p, x, y, w, h, { hot = false } = {}) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = Math.min(i, w - 1 - i), b = Math.min(j, h - 1 - j), e = Math.min(a, b);
    if (a + b < 3) continue;
    p.col(x + i, y + j, e === 0 || a + b === 3 ? '#120809' : e === 3 && (b === 3 ? i : j) % 5 < 3 ? (hot ? '#ffd460' : '#7a4a2a') : e < 3 ? '#3a1a14' : '#1a0f10');
  }
}
// A loop that is still sewn shut, with the stars it takes to open
export function sewn(p, x, y, w, h, { hot = false } = {}) {
  p.plate(x, y, w, h, { m: hot ? 'brass' : 'leather', k: hot ? -0.6 : -1.5, cut: 3 });
  if (!hot) art(p, LOCK, x + ((w - 7) >> 1), y + 4, { '#': '#a8683c' });
}
export function strap(p, x0, y0, w, { buckle = true } = {}) {
  p.drop(x0, y0, w, 18, 5);
  for (let y = 0; y < 18; y++) for (let x = 0; x < w; x++) {
    const e = y === 0 || y === 17 || x === w - 1, st = (y === 3 || y === 14) && x % 6 < 3;
    p.set(x0 + x, y0 + y, 'leather', 0, y === 1 ? -0.8 : y === 16 ? 0.8 : 0, e ? -9 : st ? 2.4 : noise(x / 11, y / 2.5, 4) > 0.68 ? -0.9 : -0.2);
  }
  if (buckle) { p.plate(x0 + w - 14, y0 - 2, 11, 22, { m: 'brass', k: 0.2, cut: 2 }); p.recess(x0 + w - 11, y0 + 2, 5, 14); p.plank(x0 + w - 18, y0 + 7, 14, 4, { m: 'brass', k: 0.6 }); }
}

// ---- Panels ----
// Chalk slate in a timber frame with iron corners: every card and pop-up
export function panel(p, x, y, w, h, { seed = 5 } = {}) {
  p.plank(x, y, 8, h, { vert: true, seed: seed + 1, k: 0.4 }); p.plank(x + w - 8, y, 8, h, { vert: true, seed: seed + 2, k: 0.4 });
  p.plank(x, y, w, 8, { seed: seed + 3, k: 0.6 }); p.plank(x, y + h - 8, w, 8, { seed: seed + 4, k: 0.4 });
  for (let j = 0; j < h - 14; j++) for (let i = 0; i < w - 14; i++) {
    const X = x + 7 + i, Y = y + 7 + j, e = !i || !j || i === w - 15 || j === h - 15;
    const n = noise(X / 13, Y / 5, seed) + noise(X / 3, Y / 2.2, seed + 3) * 0.35;
    p.col(X, Y, e ? '#0b080d' : j < 4 ? '#15131a' : n > 1.02 ? '#25262f' : n < 0.32 ? '#1a1a22' : '#1f2029');
  }
  corners(p, x, y, w, h);
  for (const [a, b] of [[0.2, 0], [0.8, 0], [0.2, 1], [0.8, 1]]) p.light(x + w * a, y + h * b, 26, 0.55, Math.max(90, w * 0.5));
}
export function corners(p, x, y, w, h) {
  for (const [a, b] of [[-1, -1], [w - 13, -1], [-1, h - 13], [w - 13, h - 13]]) { p.plate(x + a, y + b, 14, 14, { k: 0.2, cut: 2 }); p.rivet(x + a + 6, y + b + 6); }
}
// The lighter slate of an open row
export function tint(p, x, y, w, h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = noise((x + i) / 13, (y + j) / 5, 3);
    p.col(x + i, y + j, j === 0 ? '#4a4857' : j === h - 1 ? '#0f0e13' : n > 0.68 ? '#34343f' : n < 0.25 ? '#2b2b35' : '#2f2f3a');
  }
}
export function rule(p, x, y, w) { for (let i = 0; i < w; i++) if (hash(i, y) > 0.12) p.col(x + i, y, hash(i >> 1, y, 2) > 0.5 ? '#4a4a55' : '#3b3b46'); }
export function lever(p, x, y, on) {
  p.plate(x, y + 2, 46, 20, { k: -0.4, cut: 2 }); p.recess(x + 4, y + 7, 38, 10, { k: -0.5 });
  if (on) for (let i = 0; i < 20; i++) for (let j = 0; j < 6; j++) p.col(x + 6 + i, y + 9 + j, j === 0 ? '#ffe08a' : '#e8962e');
  button(p, on ? x + 24 : x + 4, y, 18, 23, on ? 'brass' : 'iron');
}
// A pointer on the edge of a card. up: tip at the top
export function notch(p, x, y, up) {
  for (let j = 0; j < 8; j++) for (let i = -7 + j; i <= 7 - j; i++) p.set(x + i, up ? y + 7 - j : y + j, 'wood', 0, -0.3, Math.abs(i) === 7 - j ? -9 : 0.7);
}
// Warm light behind the thing being made
export function halo(p, x, y, r) {
  for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) {
    const q = 1 - Math.hypot(i - r, j - r) / r, z = ((i + j) & 1) * 0.08;
    if (q > 0 && q + z > 0.16) p.col(x + i, y + j, q + z > 0.62 ? '#6b4a2c' : q + z > 0.36 ? '#53392a' : '#403030');
  }
}

// Block tiles as rock face, brightness from `lit`
export function tile(p, bl, x0, y0, w, h, lit = () => 1, { off = 0, grey = 0 } = {}) {
  const s = S[bl];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y, k = ((((y % 32) + 32) % 32) * 32 + ((X + off + 320) % 32)) * 4;
    const m = Math.round((lit(X, Y) + bayer(X, Y) * 0.07) * 11) / 11;
    let c = [s.d[k] * m * 1.02, s.d[k + 1] * m * 0.985, s.d[k + 2] * m];
    if (grey) { const l = ((s.d[k] + s.d[k + 1] + s.d[k + 2]) / 3) * m; c = [l * 1.05, l * 0.95, l]; }
    p.col(X, Y, c);
  }
}

// The heap of stone a cave-in brings down
export function boulder(p, cx, cy, s, sd) {
  const pt = Array.from({ length: 6 }, (_, i) => {
    const t = ((i + hash(i, sd) * 0.55) / 6) * 6.283, q = s * (0.75 + hash(i, sd, 2) * 0.4);
    return [cx + Math.cos(t) * q * 1.15, cy + Math.sin(t) * q];
  });
  for (let y = (cy - s * 1.3) | 0; y < cy + s * 1.3; y++) for (let x = (cx - s * 1.5) | 0; x < cx + s * 1.5; x++) {
    if (!inPoly(pt, x + 0.5, y + 0.5)) continue;
    const e = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([q, w]) => !inPoly(pt, x + q + 0.5, y + w + 0.5));
    const u = (x - cx) / s, v = (y - cy) / s, top = v < -0.15 - u * 0.35;
    p.set(x, y, 'rock', top ? -0.3 : u > 0.2 ? 0.7 : -0.2, top ? -0.9 : 0.3, e ? -9 : top ? 1.8 : 0.5);
  }
}
export { ramps, rng };
