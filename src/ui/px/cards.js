// Scenes that sit behind a card: hanging star lamps, a cave-in, and new tools on the anvil.
import { LAYER_ROCK, Px, S, bayer, hash, hex, noise, rng, s2x } from './engine.js';
import * as P from './parts.js';
import { fitCanvas, put } from './view.js';

// A pit frame standing on the card, with the three stars chained to its beam. Their points go under them
export const RES_STARS = [[52, 58, 24], [139, 54, 28], [226, 58, 24]];
export function paintResultStars(cv, stars) {
  const p = new Px(279, 106, { clear: true });
  // Dark behind the stars, so they and their points read clearly over whatever is left on the board
  for (let y = 12; y < 106; y++) for (let x = 12; x < 267; x++) p.set(x, y, 'rock', 0, 0, -3.1 + (noise(x / 14, y / 10, 5) - 0.5));
  for (const x of [5, 265]) {
    p.plank(x, 12, 9, 94, { vert: true, seed: x, k: 0.3, ends: false });
    for (let q = 0; q < 11; q++) for (let j = 0; j < 4; j++) p.set(x === 5 ? 14 + q : 264 - q, 27 - q + j, 'wood', 0, j ? 0 : -0.8, j === 3 ? -9 : 0.2);
  }
  RES_STARS.forEach(([x, y, r], i) => P.starLamp(p, x, y, r, i < stars, 13));
  p.plank(0, 1, 279, 14, { seed: 24, k: 0.5 });
  for (const x of [3, 263]) { p.plate(x, 0, 13, 16, { k: 0.2 }); p.rivet(x + 5, 3); p.rivet(x + 5, 10); }
  p.light(139, 40, 60, 0.7, 240);
  p.render(cv);
}

// Light turning slowly behind a chest, in hard steps. Frames are painted once and kept
export const RAY_FRAMES = 6;
const rayArt = [];
export function rays(frame) {
  if (rayArt[frame]) return rayArt[frame];
  const N = 210, c = N / 2, cv = document.createElement('canvas'), x = cv.getContext('2d');
  cv.width = cv.height = N;
  const TONES = ['#5a2e14', '#83461a', '#b06a24', '#d9973a', '#f2c05a'].map(hex), im = x.createImageData(N, N);
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const d = Math.hypot(a - c + 0.5, b - c + 0.5) / c, turn = (Math.atan2(b - c, a - c) / Math.PI) * 7 + 14 + (frame / RAY_FRAMES) * 2, lit = turn % 2 < 1;
    const v = (1 - d) * (lit ? 5.6 : 2.6) + bayer(a, b) * 0.9 - 0.5;
    if (v < 0 || d > 1) continue;
    im.data.set([...TONES[Math.min(4, Math.floor(v))], 255], (b * N + a) * 4);
  }
  x.putImageData(im, 0, 0);
  return (rayArt[frame] = cv);
}

// Fallen rock over the top of the screen, for the cave-in card
export function paintDusk(cv, z, zone) {
  const { u, W } = z, H = Math.ceil(z.H * 0.3), p = new Px(W, H, { rock: LAYER_ROCK[zone], clear: true, amb: 0.3 });
  const edge = (x) => H * (0.5 + 0.26 * Math.exp(-(((x - W / 2) / (W * 0.32)) ** 2))) + noise(x / 13, 3, 4) * 34 + noise(x / 4, 5, 6) * 9 - 22;
  const mask = (x, y) => y >= -1 && y < edge(x);
  p.rock(0, 0, W, H, { s: 24, seed: 6, k: 1.1, tilt: 0.9, bev: 3.4, mask });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask(x, y) && !mask(x, y + 1)) p.set(x, y, 'rock', 0, 0, -9);
  for (let i = 0; i < 9; i++) {
    const x = Math.round(W * (0.08 + i * 0.105)), y = Math.round(edge(x) + 7 + hash(i, 4) * 16), s = 3 + Math.round(hash(i, 8) * 5);
    for (let j = -s; j <= s; j++) for (let q = -s - 1; q <= s + 1; q++) {
      const d = Math.abs(q) * 0.8 + Math.abs(j) + hash(q >> 1, j >> 1, i) * 2;
      if (d < s + 1.4) p.set(x + q, y + j, 'rock', q > 0 ? 0.5 : -0.3, j < 0 ? -0.8 : 0.4, d > s + 0.2 ? -9 : j < -1 ? 1.6 : 0.4);
    }
  }
  p.light(W / 2, H, 60, 0.8, 260);
  p.render(cv);
  fitCanvas(cv, u);
  put(cv, u, 0, 0);
}

// New tools, held up over the anvil with the forge blazing behind them. base: where the card starts
export function paintForged(cv, u, W, H, base, sprite) {
  const p = new Px(W, H, { amb: 0.2 }), cx = W >> 1, cy = base - 229;
  const GLOW = ['#0e090c', '#22120d', '#3a1d10', '#5a2e14', '#83461a', '#b06a24', '#d9973a', '#f2c05a'].map(hex);
  for (let y = 0; y < H; y++) for (let a = 0; a < W; a++) {
    const d = Math.hypot(a - cx, y - cy), ray = ((Math.atan2(y - cy, a - cx) / Math.PI) * 9 + 20.5) % 2 < 1, core = Math.max(0, 1 - Math.pow(d / 86, 2.6));
    const v = core * 5.2 + Math.max(0, 1 - d / 205) * (ray ? 3 : 1.7) * (1 - core * 0.75) + bayer(a, y) * 0.7;
    p.col(a, y, GLOW[Math.max(0, Math.min(7, Math.round(v)))]);
  }
  const by = base - 100;
  p.plank(cx - 46, by, 92, 104, { vert: true, seed: 91, k: 0.5 });
  p.plate(cx - 50, by + 15, 100, 9, { k: 0.3 });
  for (const a of [-40, -14, 14, 38]) p.rivet(cx + a, by + 18);
  p.spr(s2x(s2x(S.hud_anvil)), cx - 64, by - 99, { light: 0.1 });
  p.spr(s2x(s2x(S[sprite])), cx - 64, by - 195);
  const r = rng(4);
  for (let i = 0; i < 70; i++) {
    const t = r() * Math.PI, d = 84 + r() * 80, a = (cx + Math.cos(t) * d) | 0, b = (cy + 12 - Math.sin(t) * d) | 0;
    p.col(a, b, ['#fff2b0', '#ffc23c', '#f07a24'][(r() * 3) | 0]);
    if (r() > 0.45) p.col(a + (Math.cos(t) > 0 ? -1 : 1), b + 1, '#d9501c');
  }
  p.light(cx, by - 31, 40, 1.1, 150); p.light(cx, base + 39, 50, 0.5, 200);
  p.render(cv);
  fitCanvas(cv, u);
}
