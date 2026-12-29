// Painted places for the daily puzzles: the room with the four tiles, and the timbered pit that the cart and the swaps are played in.
import { CAMP_ROCK, LAYER_ROCK, Px, hash, noise, room } from './engine.js';
import * as P from './parts.js';
import { beam } from './board.js';

// Dark at the roof, with roots and the chains that the sign hangs on. sign: where the sign's top is
function roof(p, sign) {
  const W = p.w;
  for (let j = 0; j < sign + 24; j++) for (let x = 0; x < W; x++) p.dark(x, j, Math.min(1, 0.22 + (j / (sign + 24)) * 0.78));
  for (const [f, l, q] of [[0.07, 46, 3], [0.11, 30, 5], [0.9, 44, 8], [0.84, 26, 12]]) P.roots(p, Math.round(W * f), 0, l, q);
  for (const s of [-1, 1]) p.chain(Math.round(W / 2) + s * 74, 0, sign + 3);
}

// Where you choose a puzzle
export const paintPuzzleRoom = (W, H, sign) => room(['puzzles', W, H, sign], () => {
  const p = new Px(W, H, { rock: CAMP_ROCK });
  p.rock(0, 0, W, H, { s: 17, seed: 27, k: -0.35 });
  roof(p, sign);
  beam(p, sign - 12, W, [Math.round(W * 0.2), Math.round(W * 0.68)]);
  for (const x of [-7, W - 7]) p.plank(x, sign - 2, 14, H, { vert: true, seed: 40 + (x > 0 ? 1 : 0), k: 0.1 });
  P.rail(p, 0, W, H - 14);
  for (const f of [0.14, 0.86]) P.lamp(p, Math.round(W * f), sign + 38, 0.5);
  p.light(W / 2, sign + 70, 60, 0.6, 280); p.light(W / 2, H - 60, 60, 0.7, 260);
  return p.render();
});

// A pit w by h at x, y with timber round it and rock to the edges of the screen. inside(p) lays the floor
export function paintPit(W, H, { layer, seed, sign, x, y, w, h, top = true }, inside) {
  const p = new Px(W, H, { rock: LAYER_ROCK[layer] });
  p.rock(0, 0, W, H, { s: 16, seed, k: -0.1 });
  roof(p, sign);
  p.drop(0, y + h + 6, W, 5, 12, 0.25);
  for (const [a, q] of [[x - 17, 21], [x + w + 1, 22]]) {
    p.plank(a, y - 4, 16, h + 8, { vert: true, seed: q, k: 0.3 });
    for (const j of [8, (h >> 1) - 6, h - 20]) { p.plate(a + 1, y + j, 14, 11, { k: 0.2 }); p.rivet(a + 4, y + j + 4); p.rivet(a + 9, y + j + 4); }
  }
  for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) p.set(x + i, y + j, 'pit', 0, 0, i < 0 || j < 0 || i === w || j === h ? -9 : 0);
  if (top) p.plank(-2, y - 9, W + 4, 9, { seed: 24, k: 0.5, ends: false });
  inside(p);
  p.plank(-2, y + h + 1, W + 4, 10, { seed: 26, k: 0.6, ends: false });
  if (layer < 3) { P.moss(p, x - 12, y + h + 10, 40, 21); P.moss(p, x + w - 40, y + h + 10, 46, 27); }
  for (const a of [x - 9, x + w + 9]) P.lamp(p, a, y + Math.round(h * 0.2), 0.62);
  p.light(W / 2, y + h * 0.3, 70, 0.62, 270); p.light(W / 2, y + h * 0.8, 70, 0.68, 270); p.light(W / 2, sign + 30, 60, 0.5, 240);
  return p.render();
}

// Trodden earth, with a worn rut through every square the cart can cross. open(r, c): can it stand there. up: the column that leads out
export function layEarth(p, x0, y0, S, rows, cols, open, up) {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!open(r, c)) continue;
    const x = x0 + c * S, y = y0 + r * S, across = open(r, c - 1) || open(r, c + 1), down = open(r - 1, c) || open(r + 1, c) || (r === 0 && c === up);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const X = x + i, Y = y + j, a = noise(X / 8, Y / 7, 9), g = hash(X, Y, 3);
      let k = -0.45 + (a - 0.5) * 1.3 + ((r + c) % 2 ? 0.35 : -0.15) + (g > 0.95 ? 0.9 : g < 0.06 ? -1 : 0);
      // Two shallow grooves each way, broken up so they read as wear and not as a cage
      const groove = (v, along) => ((v === 9 || v === 22) && noise(along / 5, v + r * 3 + c, 6) > 0.56 ? -1 : (v === 10 || v === 23) && noise(along / 5, v - 1 + r * 3 + c, 6) > 0.56 ? 0.5 : 0);
      if (across) k += groove(j, X);
      if (down) k += groove(i, Y);
      p.set(X, Y, 'sand', (a - 0.5) * 0.4, 0, k);
    }
  }
}

// Sockets cut in slate, one for each piece
export function laySockets(p, x0, y0, S, n) {
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const X = x0 + c * S + i, Y = y0 + r * S + j, e = Math.min(i, j, S - 1 - i, S - 1 - j), q = noise(X / 6, Y / 6, 5) - 0.5;
    if (e === 0) p.set(X, Y, 'pit', 0, 0, -9);
    else if (e === 1) p.set(X, Y, 'rock', i === 1 ? 0.6 : i === S - 2 ? -0.5 : 0, j === 1 ? 0.7 : j === S - 2 ? -0.8 : 0, (j === S - 2 ? 0.6 : -1.2));
    else p.set(X, Y, 'rock', 0, 0, -1.9 + q * 0.9 + (j < 6 ? -0.6 + j * 0.1 : 0) + (hash(X, Y, 3) > 0.96 ? 0.6 : 0));
  }
}
