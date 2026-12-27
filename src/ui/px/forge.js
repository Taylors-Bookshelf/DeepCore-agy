// Camp's three stations share one room; the Forge fills it with a hearth, a mould that fills, and the six steps down.
import { CAMP_ROCK, Px, S, hash, noise, s2x } from './engine.js';
import * as P from './parts.js';
import { beam, shelf } from './board.js';

export const TIERS = ['branch', 'bone', 'copper', 'iron', 'steel', 'diamond'];
const STEP_ROCK = ['dirt', 'limestone', 'slate', 'granite', 'basalt', 'magma'];

// Rock, roof, sign and shelf. cx: left edge of the 295-wide column
function room(W, H, z) {
  const p = new Px(W, H, { rock: CAMP_ROCK }), { cx, y } = z;
  p.rock(0, 0, W, H, { s: 16, seed: 23, k: z.forge ? -0.1 : -0.6 });
  for (let j = 0; j < y + 10; j++) for (let x = 0; x < W; x++) p.dark(x, j, Math.min(1, 0.2 + j / (y + 2)));
  for (const [x, l, q] of [[20, 40, 3], [31, 26, 5], [262, 38, 8], [246, 22, 12], [150, 16, 14]]) P.roots(p, cx + x, 0, Math.round((l * Math.max(0, y - 9)) / 41), q);
  beam(p, y - 9, W, [cx + 60, cx + 196]);
  for (const x of [64, 231]) p.chain(cx + x, y - 6, 8);
  P.sign(p, cx + 46, y, 203, 33, { rows: 2 });
  shelf(p, cx, y + 38, 295);
  if (W > 300) for (const x of [cx - 8, cx + 295]) { p.plank(x, y + 2, 8, H, { vert: true, seed: x, k: 0.1 }); }
  p.light(cx + 147, y + 50, 60, 0.5, 220);
  return p;
}
function foot(p, z) {
  p.drop(0, z.tabs - 5, p.w, 6, 6);
  p.plank(-2, z.tabs - 6, p.w + 4, 7, { seed: 140, k: 0.5, ends: false });
  p.light(z.cx + 147, z.tabs + 32, 50, 0.5, 190);
}

// Bench and Potions: the belt, then one framed list
export function paintBench(W, H, z) {
  const p = room(W, H, z), x = z.cx, y = z.y + 75;
  for (let j = y - 3; j < y + 35; j++) for (let i = 0; i < W; i++) p.dark(i, j, 0.4);
  P.strap(p, x, y + 7, 172);
  P.panel(p, x + 2, z.list, 291, z.listH);
  foot(p, z);
  return p.render();
}

// kind: 'tool' or 'key' in the mould. pct: how much of the cost is in hand
export function paintForge(W, H, z, { tier, next, pct, ready, art, n, own }) {
  const p = room(W, H, { ...z, forge: true }), x0 = z.cx, d = z.y - 50; // positions below are from the 50-line
  const Y = (y) => y + d;
  // ---- Hearth
  const hx = x0 + 2, hw = 74, hf = Y(258), hot = ready ? 1 : 0.72;
  p.rock(hx, Y(124), hw, 134, { s: 11, seed: 44, k: 0.5, ax: 1.6, mask: (x, y) => x < hx + hw - Math.max(0, (Y(150) - y) * 0.5) });
  const ins = (x, y) => { const cx = hx + 36, dy = Y(205) - y; return Math.abs(x - cx) < 25 && y < hf - 8 && (dy < 0 || Math.hypot(x - cx, dy) < 25); };
  for (let y = Y(170); y < hf; y++) for (let x = hx; x < hx + hw; x++) if (ins(x, y)) p.set(x, y, 'pit', 0, 0, -4 + (y > Y(228) ? 1.5 : 0));
  for (let x = hx + 10; x < hx + 63; x++) {
    const h = Math.round((10 + noise((x - x0) / 4.5, 1, 3) * 26) * hot * (1 - Math.abs(x - hx - 36) / 42)), e = Math.abs(x - hx - 36) / 26;
    for (let j = 0; j < h; j++) {
      const y = hf - 15 - j, t = j / h + (hash(x >> 1, j >> 1) - 0.5) * 0.16;
      if (ins(x, y)) p.col(x, y, t + e * 0.35 < 0.35 ? '#fff2b0' : t + e * 0.3 < 0.62 ? '#ffc23c' : t + e * 0.2 < 0.86 ? '#f07a24' : '#b63a18');
    }
  }
  for (let x = hx + 11; x < hx + 62; x++) for (let y = hf - 16; y < hf - 8; y++) { const q = hash(x >> 2, y >> 2, 8); if (ins(x, y)) p.col(x, y, q > 0.72 ? '#ffb038' : q > 0.45 ? '#d9501c' : q > 0.25 ? '#6b1f14' : '#1d0d10'); }
  p.plate(hx, hf - 9, hw + 4, 10, { k: 0.2 });
  for (let x = 6; x < hw; x += 14) p.rivet(hx + x, hf - 5);
  p.light(hx + 36, Y(212), 30, 1.5 * hot, 190);
  // ---- The mould, filling with metal
  const mx = x0 + 92, my = Y(152), mw = 112, mh = 102;
  p.drop(mx, my, mw, mh, 8); p.plank(mx, my, mw, mh, { seed: 71, k: 0.3 });
  p.plate(mx + 2, my + 2, mw - 4, mh - 4, { k: 0.1, cut: 3 });
  for (const [a, b] of [[7, 7], [mw - 10, 7], [7, mh - 10], [mw - 10, mh - 10], [mw / 2, 4], [mw / 2, mh - 7]]) p.rivet(mx + a, my + b);
  for (let y = 0; y < mh - 22; y++) for (let x = 0; x < mw - 22; x++) {
    const e = x === 0 || y === 0 || x === mw - 23 || y === mh - 23, q = hash(x, y, 3);
    p.set(mx + 11 + x, my + 11 + y, 'sand', 0, 0, e ? -9 : (y < 4 ? -1.6 : x < 3 ? -1 : 0) + (q > 0.9 ? 0.9 : q < 0.12 ? -0.9 : 0) - 0.3);
  }
  const big = s2x(S[art]), bw = big.w, bx = (mx + mw / 2 - bw / 2) | 0, by = (my + mh / 2 - bw / 2) | 0;
  const on = (x, y) => x >= 0 && y >= 0 && x < bw && y < bw && big.d[(y * bw + x) * 4 + 3] > 0;
  let a = bw, b = 0;
  for (let y = 0; y < bw; y++) for (let x = 0; x < bw; x++) if (on(x, y)) { a = Math.min(a, y); b = Math.max(b, y); }
  const line = Math.round(b - (b - a) * pct);
  for (let y = 0; y < bw; y++) for (let x = 0; x < bw; x++) {
    const X = bx + x, Q = by + y;
    if (!on(x, y)) { if (on(x, y - 1) || on(x - 1, y)) p.set(X, Q, 'sand', 0.5, 0.7, 1.9); continue; }
    if (own) continue;
    const edge = !on(x - 1, y) || !on(x, y - 1) || !on(x + 1, y) || !on(x, y + 1), deep = !on(x, y - 3) || !on(x - 2, y);
    if (y >= line && !edge) { const t = (y - line) / Math.max(8, b - line), q = noise(x / 5, y / 4, 9); p.col(X, Q, y - line < 2 ? '#fff6cf' : t + q * 0.5 < 0.45 ? '#ffd75a' : t + q * 0.4 < 0.8 ? '#ffab35' : '#ee7a22'); }
    else if (y >= line) p.col(X, Q, '#9c3a18');
    else { const i = (y * bw + x) * 4, k = big.d[i] + big.d[i + 1] + big.d[i + 2]; p.col(X, Q, deep || edge ? '#120a0c' : k > 380 ? '#34231f' : k > 200 ? '#291a19' : '#1d1214'); }
  }
  if (own) p.spr(big, bx, by);
  p.light(mx + mw / 2, by + line + (b - line) / 2, 22, 0.35 + 0.6 * pct, 80);
  p.plate(hx + 66, Y(204), 30, 9, { k: 0.3 });
  for (let x = hx + 68; x < hx + 92; x++) { p.col(x, Y(207), '#ffd75a'); p.col(x, Y(208), '#ffab35'); p.col(x, Y(209), '#d9501c'); }
  // ---- Anvil on its stump
  p.plank(x0 + 228, Y(226), 50, 34, { vert: true, seed: 91, k: 0.3 }); p.plate(x0 + 226, Y(236), 54, 6, { k: 0.2 });
  p.shadow(x0 + 224, Y(224), 56, 4, 0.5); p.spr(s2x(S.hud_anvil), x0 + 221, Y(178), { light: 0.35 }); p.spr(S.icon_sledge, x0 + 242, Y(166), { light: 0.2 });
  p.drop(0, Y(258), W, 6, 6); p.plank(-2, Y(256), W + 4, 9, { seed: 95, k: 0.5, ends: false });
  // ---- Name plank and crates
  P.sign(p, x0 + 83, Y(124), 206, 24, { rows: 1, seed: 99, k: 0.3, straps: false });
  for (const x of [87, 281]) { p.rivet(x0 + x, Y(128)); p.rivet(x0 + x, Y(140)); }
  const cw = n ? Math.floor((289 - (n - 1) * 3) / n) : 0;
  for (let i = 0; i < n; i++) { const x = x0 + 3 + i * (cw + 3); p.drop(x, Y(269), cw, 46, 4); p.plank(x, Y(269), cw, 47, { seed: 110 + i, k: 0.15 }); p.recess(x + 4, Y(273), cw - 8, 31, { k: 0.4 }); }
  // ---- Six steps down, one per tool
  const bottom = z.tabs - 2, st0 = bottom - 140, sw = 48;
  for (let y = Y(364); y < bottom; y++) for (let x = 0; x < W; x++) p.dark(x, y, 0.62);
  p.plank(-2, Y(362), W + 4, 8, { seed: 120, k: 0.3, ends: false });
  TIERS.forEach((t, i) => {
    const x = x0 + 4 + i * sw, y = st0 + i * 20 - 22, have = i <= tier, cur = i === next, s = S[`block_${STEP_ROCK[i]}`];
    for (let q = y; q < bottom; q++) for (let c = 0; c < sw; c++) {
      const k = (((q - y) % 32) * 32 + (c % 32)) * 4, depth = Math.max(0, (q - y) / 90), f = have ? 1 - depth * 0.62 : cur ? 0.62 - depth * 0.4 : 0.2 - depth * 0.1, m = Math.max(0.05, Math.round(f * 10) / 10);
      if (have || cur) p.col(x + c, q, [s.d[k] * m * 1.03, s.d[k + 1] * m, s.d[k + 2] * m * 0.92]);
      else { const l = ((s.d[k] + s.d[k + 1] + s.d[k + 2]) / 3) * m; p.col(x + c, q, [l * 1.05, l * 0.9, l * 0.95]); }
    }
    for (let c = 0; c < sw; c++) p.col(x + c, y - 1, '#0c0709');
    for (let j = 0; j < 20 && i; j++) p.col(x - 1, y - 20 + j, '#0c0709');
    p.plank(x - 1, y - 5, sw + 1, 6, { seed: 130 + i, k: have || cur ? 0.7 : -1.6 });
    if (have) p.spr(S[`tool_${t}`], x + 8, y - 35, { shadow: 2 });
    else p.spr(S[`tool_${t}`], x + 8, y - 35, { sil: (X, Q) => p.col(X, Q, cur ? ((X + Q) % 2 ? '#7a4a22' : '#5f3518') : '#1f1719') });
    if (cur) for (let c = 0; c < sw; c++) p.col(x + c, y - 5, c % 6 < 4 ? '#ffd460' : '#160a09');
  });
  const at = next < 0 ? tier : next, lx = x0 + 3 + at * sw + 24, ly = Math.max(Y(376), Math.min(st0 + at * 20 - 82, Y(440)));
  p.chain(lx, Y(368), ly - Y(370)); P.lamp(p, lx, ly, 0.95);
  foot(p, z);
  p.light(x0 + 110, st0 - 6, 60, 0.4, 220); p.light(x0 + 250, Y(200), 40, 0.4, 120);
  return p.render();
}
// Where the six steps are, for the buttons over them: [x, y of the tread]
export const steps = (z) => TIERS.map((_, i) => [z.cx + 4 + i * 48, z.tabs - 2 - 140 + i * 20 - 22]);
