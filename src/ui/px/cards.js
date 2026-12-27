// Scenes that sit behind a card: hanging star lamps, a cave-in, and new tools on the anvil.
import { LAYER_ROCK, Px, S, bayer, hash, hex, noise, rng, s2x } from './engine.js';
import * as P from './parts.js';
import { fitCanvas, put } from './view.js';

export function paintResultStars(cv, stars) {
  const p = new Px(236, 100, { clear: true });
  [[35, 72, 24], [118, 60, 29], [201, 72, 24]].forEach(([x, y, r], i) => P.starLamp(p, x, y, r, i < stars, 0));
  p.light(118, 50, 60, 0.5, 200);
  p.render(cv);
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
