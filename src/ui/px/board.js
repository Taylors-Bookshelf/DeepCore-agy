// The board screen: one lit mine, painted once per layer and size. Blocks, pieces, numbers and the cart go on top.
import { LAYER_ROCK, Px, noise, stamp } from './engine.js';
import * as P from './parts.js';

const GREEN = 3; // moss only grows in the first layers

function roof(p, y, W) {
  for (let j = 0; j < y + 19; j++) for (let x = 0; x < W; x++) p.dark(x, j, Math.min(1, 0.2 + j / (y + 11)));
  const s = W / 295;
  for (const [x, l, q] of [[20, 40, 3], [31, 26, 5], [262, 38, 8], [246, 22, 12], [150, 16, 14]]) P.roots(p, Math.round(x * s), 0, Math.round((l * y) / 41), q);
}
export function beam(p, y, W, [a, b] = [60, 196]) {
  p.drop(0, y + 3, W, 9, 8);
  p.plank(-2, y, W + 4, 12, { seed: 4, k: 0.15, ends: false });
  P.moss(p, a, y + 11, 34, 4); P.moss(p, b, y + 11, 26, 9);
}
export function shelf(p, x, y, w) {
  p.recess(x + 3, y, w - 6, 29, { seed: 9 });
  p.plank(x, y + 28, w, 7, { seed: 12, k: 0.7, ends: false });
}

function frame(p, bx, by, { span, lamp = 0.62 }) {
  const W = p.w, bs = 256, L = span ? -2 : bx - 21, wd = span ? W + 4 : bs + 42;
  p.drop(Math.max(0, L), by + bs + 6, Math.min(W, wd), 5, 12, 0.25);
  p.plank(bx - 18, by - 4, 17, bs + 8, { vert: true, seed: 21, k: 0.3 }); p.plank(bx + bs + 1, by - 4, 18, bs + 8, { vert: true, seed: 22, k: 0.3 });
  p.plank(L, by - 6, wd, 7, { seed: 24, k: 0.5, ends: false });
  for (const x of [bx - 17, bx + bs + 2]) for (const y of [by + 6, by + 124, by + 238]) { p.plate(x, y, 15, 11, { k: 0.2 }); p.rivet(x + 3, y + 4); p.rivet(x + 9, y + 4); }
  for (let y = 0; y < bs + 2; y++) for (let x = 0; x < bs + 2; x++) p.set(bx - 1 + x, by - 1 + y, 'pit', 0, 0, -9);
  p.plank(L, by + bs + 1, wd, 10, { seed: 26, k: 0.6, ends: false });
  P.moss(p, bx - 13, by + bs + 10, 40, 21); P.moss(p, bx + 217, by + bs + 10, 46, 27);
  P.lamp(p, bx - 10, by + 44, lamp); P.lamp(p, bx + bs + 10, by + 44, lamp);
}

// One heavy bench top, seen from slightly above
function bench(p, x0, W, bt) {
  for (let y = 0; y < 30; y++) for (let x = 0; x < W; x++) {
    const row = y < 9 ? 0 : y < 19 ? 1 : 2, g = noise(x / 22, y * 1.3 + row * 9, 43);
    p.set(x0 + x, bt + y, 'wood', 0, y < 2 ? -0.7 : -0.25, y === 9 || y === 19 ? -1.6 : (g > 0.7 ? -0.35 : g < 0.22 ? 1.3 : 0.55) + row * 0.18);
  }
  for (let x = 0; x < W; x++) p.set(x0 + x, bt - 1, 'wood', 0, 0, -9);
  p.plank(x0 - 2, bt + 29, W + 4, 24, { seed: 51, ends: false });
  for (const x of [x0 + 3, x0 + W - 11]) { p.plate(x, bt + 29, 9, 24, { k: 0.2 }); p.rivet(x + 3, bt + 33); p.rivet(x + 3, bt + 45); }
}

const scenes = new Map();
export function boardScene(z, zone) {
  const id = JSON.stringify([z, zone]);
  if (scenes.has(id)) return scenes.get(id);
  const { W, H } = z, p = new Px(W, H, { rock: LAYER_ROCK[zone] });
  p.noMoss = zone >= GREEN;
  p.rock(0, 0, W, H, { s: 16, seed: 3, k: -0.1 });
  if (z.wide) for (let y = 0; y < 26; y++) for (let x = 0; x < W; x++) p.dark(x, y, 0.5 + y / 52);
  else { roof(p, Math.max(0, z.top), W); if (z.sign) beam(p, z.top, W, [W * 0.2, W * 0.66].map(Math.round)); }
  if (z.sign) {
    const [x, y, w] = z.sign;
    for (const q of [x + 18, x + w - 19]) p.chain(q, z.wide ? 0 : y - 6, z.wide ? y + 2 : 8);
    P.sign(p, x, y, w, 33, { rows: 2 });
  }
  shelf(p, ...z.shelf);
  const [ax, ay, aw, , buckle] = z.belt;
  P.strap(p, ax, ay + 2, aw, { buckle });
  p.recess(z.next[0], z.next[1] - 1, z.next[2], 28, { seed: 31 });
  if (z.wide) p.plank(z.bar, 0, 3, z.T, { vert: true, seed: 3, k: -1 });
  frame(p, ...z.board, z);
  bench(p, ...z.bench.slice(0, 3));
  const [bx, by] = z.board, bt = z.bench[2];
  if (z.wide) {
    const [x, w] = z.col;
    p.light(bx + 128, bt - 20, 55, 0.55, 230); p.light(W / 2, 40, 60, 0.55, 260); p.light(x + w / 2, bt - 43, 50, 0.5, 170);
  } else {
    p.light(W / 2, bt + 3, 55, 0.62, 230); p.light(W / 2, by - 57, 60, 0.5, 260);
    if (W > 330) for (const x of [bx - 40, bx + 296]) p.light(x, bt + 3, 55, 0.4, 200);
  }
  const cv = p.render();
  if (scenes.size > 3) scenes.delete(scenes.keys().next().value);
  scenes.set(id, cv);
  return cv;
}

// ---- Under the bench: star lamps, the track, and the gate to daylight ----
// Each star's points are lettered on the beam right above it
export const BEAM = 16;
export const lampSpots = (W) => [0.332, 0.536, 0.74].map((f) => Math.round(W * f));
export const lampY = (sr) => BEAM - 2 + sr;
// Where the middle of the cart is for a score: under a star's lamp at the very moment that star is earned
export function cartSpot(W, score, at) {
  const xs = [32, ...lampSpots(W)], pts = [0, ...at];
  for (let i = 1; i < pts.length; i++) if (score < pts[i]) return xs[i - 1] + ((xs[i] - xs[i - 1]) * (score - pts[i - 1])) / (pts[i] - pts[i - 1]);
  return xs.at(-1);
}
const tunnels = new Map();
export function tunnelScene(W, th, sr, zone, stars) {
  const id = [W, th, sr, zone, stars].join();
  if (tunnels.has(id)) return tunnels.get(id);
  const T = 4, floor = T + th, H = floor + 40, p = new Px(W, H, { rock: LAYER_ROCK[zone] }), lx = lampSpots(W);
  p.noMoss = zone >= GREEN;
  p.rock(0, 0, W, H, { s: 12, seed: 12, k: -0.6, tilt: 0.7 });
  for (let y = T; y < floor; y++) for (let x = 0; x < W; x++) p.dark(x, y, 0.8);
  P.rail(p, 0, W, floor);
  const posts = [...lx.map((x) => x - 37), ...(W > 480 ? [W - 92] : [])];
  for (const x of posts) {
    p.plank(x, T + 9, 9, floor - T - 9, { vert: true, seed: x, k: 0.1 });
    for (let q = 0; q < 9; q++) for (let j = 0; j < 4; j++) {
      const k = j === 3 ? -9 : 0.2;
      p.set(x + 9 + q, T + 23 - q + j, 'wood', 0, j === 0 ? -0.8 : 0, k); p.set(x - 1 - q, T + 23 - q + j, 'wood', 0, j === 0 ? -0.8 : 0, j === 3 ? -9 : -0.2);
    }
  }
  P.gate(p, W - 48, floor, 46, th - 17, stars > 0 ? 1 : 0);
  p.drop(0, T - 2, W, BEAM - 2, 8);
  p.plank(-2, T - 3, W + 4, BEAM, { seed: 61, k: 0.35, ends: false });
  for (const x of posts) { p.plate(x - 1, T - 4, 11, BEAM + 2, { k: 0.2 }); p.rivet(x + 3, T - 1); p.rivet(x + 3, T + BEAM - 7); }
  lamps(p, W, sr, stars);
  P.moss(p, 4, floor + 10, 30, 3); P.moss(p, 120, floor + 11, 22, 5);
  for (let x = 40; x < W + 60; x += 110) p.light(x, floor - 4, 30, 0.55, 84, floor - 7);
  p.light(W / 2, -57, 55, 0.62, 230); p.light(30, T + 60, 26, 0.35, 90);
  const cv = p.render();
  if (tunnels.size > 8) tunnels.delete(tunnels.keys().next().value);
  tunnels.set(id, cv);
  return cv;
}

const lamps = (p, W, sr, stars, litOnly = false) => lampSpots(W).forEach((x, i) => { if (!litOnly || i < stars) P.starLamp(p, x, 4 + lampY(sr), sr, i < stars, BEAM - 1); });
// The lit stars once more, on nothing: they hang nearer than the cart, so a full load never hides one you have earned
export function lampScene(W, sr, stars) {
  const p = new Px(W, BEAM + sr * 2 + 8, { clear: true });
  lamps(p, W, sr, stars, true);
  p.light(W / 2, -57, 55, 0.62, 230);
  return p.render();
}

// The cart on its own, so it can roll. Its wheels stand on the last row
export const CART = { w: 58, h: 60 };
export function paintCart(cv, haul, fill) {
  const p = new Px(CART.w, CART.h, { clear: true, amb: 0.2 });
  P.cart(p, 1, CART.h - 1, haul, fill);
  p.light(29, 0, 34, 0.9, 110); p.light(29, 30, 40, 0.35, 90);
  p.render(cv);
}
export function paintFlame(cv, on) {
  const p = new Px(9, 11, { clear: true });
  P.flame(p, 0, 0, on);
  p.render(cv);
}

// ---- The pit behind the blocks ----
let pit = null;
export function pitFloor() {
  if (pit) return pit;
  const p = new Px(256, 256, { amb: 0.62 });
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const x = c * 32 + i, y = r * 32 + j;
    let k = (noise((x + 19) / 6, (y + 157) / 6, 6) - 0.5) * 0.7;
    if (i === 31 || j === 31) k -= 1.3;
    if (r === 0 && j < 7) k -= 1.9 - j * 0.27;
    if (c === 0 && i < 4) k -= 1;
    p.set(x, y, 'pit', 0, 0, k);
  }
  pit = p.render();
  return pit;
}

// ---- A piece at any size on the grid: whole blocks, a dark outline, one shared light ----
export function pieceCanvas(cells, mats, spriteOf, rockKey, size, { pad = 1 } = {}) {
  const w = Math.max(...cells.map((q) => q[1])) + 1, h = Math.max(...cells.map((q) => q[0])) + 1;
  const cv = document.createElement('canvas');
  cv.width = w * size + pad * 2; cv.height = h * size + pad * 2;
  const x = cv.getContext('2d');
  x.fillStyle = '#0c0709';
  if (pad) for (const [r, c] of cells) x.fillRect(c * size, r * size, size + 2, size + 2);
  cells.forEach(([r, c], i) => {
    const X = c * size + pad, Y = r * size + pad, [base, over] = spriteOf(mats[i], rockKey);
    x.drawImage(stamp(base, size), X, Y);
    x.fillStyle = 'rgba(12, 7, 9, 0.28)';
    x.fillRect(X, Y + size - 1, size, 1); x.fillRect(X + size - 1, Y, 1, size);
    if (over) x.drawImage(stamp(over, size), X, Y);
  });
  return cv;
}
