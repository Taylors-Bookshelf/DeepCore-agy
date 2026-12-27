// The map: the forest on top, then one continuous cut of rock with your diggings tunnelled through it.
import { Px, S, hash, noise } from './engine.js';
import * as P from './parts.js';
import { surface, turf } from './camp.js';

export const ROW = 33, BAND = 28;
const ROCK = ['topsoil', 'limestone', 'slate', 'granite', 'basalt', 'magma', 'crust'];
const DEEP = ['dirt', ...ROCK.slice(1)];
const CHALK = '#9aa19e';
// Colour of the back wall and of broken edges, by layer
const WALL = [[1.25, 0.98, 0.82], [1.06, 1, 0.96], [0.92, 1.06, 1.2], [1.12, 0.98, 1], [0.94, 0.96, 1.2], [1.35, 0.85, 0.75], [1.08, 0.92, 1.12]];
const LIP = ['#c08a58', '#9d9a8b', '#8aa0a6', '#c09a90', '#8c8aa6', '#d9804e', '#b795ad'];

// bands: [{ zone, y, h, open }] top to bottom. at: stops of the open layer. cur: the last one dug to. dug: how many stops the tunnel joins
export function paintMap(W, H, { G, bands, at, cur, lit, rich = [], deeper, sunY }) {
  const p = new Px(W, H, { amb: 0.34 }), open = bands.find((b) => b.open), y0 = open.y + open.h, z = open.zone, mid = W >> 1;
  surface(p, G, { sun: [36, sunY], big: 0.86, clouds: [[W - 81, sunY - 16, 15, 56], [mid - 77, sunY - 14, 13, 46]] });
  for (const b of bands) {
    const f = b.open ? 0.5 : b.zone === 0 ? 0.62 : 0.42;
    P.tile(p, `block_${ROCK[b.zone]}`, 0, b.y, W, b.h, () => f);
    for (let x = 0; x < W; x++) { p.col(x, b.y + b.h - 1, '#0c0709'); p.col(x, b.y + b.h - 2, [20, 14, 14]); }
  }
  turf(p, G);
  const [lx, ly] = lit, last = y0 + (cur + 1) * ROW, bottom = y0 + 8 * ROW;
  P.tile(p, `block_${DEEP[z]}`, 0, y0, W, 8 * ROW, (a, b) => {
    const d = Math.hypot(a - lx, (b - ly) * 1.15), deep = Math.max(0, (b - last) / (4 * ROW));
    return Math.max(0.16, Math.min(0.95, 0.52 + 0.5 * Math.max(0, 1 - d / 95) - deep * 0.36));
  });

  // ---- The diggings ----
  const segs = [], rooms = [], bur = (...s) => segs.push(s), i0 = bands.indexOf(open), sx = Math.round(W * 0.7);
  let top = y0 + 2;
  if (i0 > 0) {
    top = bands[1].y;
    bur(sx, top + 6, sx - 2, y0 + 2, 7.5); bur(sx - 2, y0 + 2, at[0][0] + 6, at[0][1], 8);
  } else bur(at[0][0] + 10, y0 + 5, at[0][0], at[0][1], 8);
  for (let j = 0; j <= cur; j++) {
    const [cx, cy] = at[j];
    rooms.push([cx, cy, j === cur ? 31 : 25, j === cur ? 16 : 14]);
    if (j >= cur) continue;
    const [nx, ny] = at[j + 1], mx = (cx + nx) / 2 + (nx < cx ? -7 : 7), my = (cy + ny) / 2 - 3;
    bur(cx, cy + 2, mx, my, 8); bur(mx, my, nx, ny, 8);
  }
  // Older layer: the way on down runs through the bands below it
  const below = bands.slice(i0 + 1);
  let floor = last + 8;
  if (below.length) {
    const end = below[below.length - 1], [cx, cy] = at[7];
    floor = end.y + end.h - 2;
    bur(cx, cy, sx, bottom + 6, 8); bur(sx, bottom + 6, sx + 2, end.y + 14, 7.5);
  }
  floor = Math.min(H, floor);
  const inside = (a, b) => {
    let d = -99;
    for (const [x0, q0, x1, q1, r] of segs) {
      const vx = x1 - x0, vy = q1 - q0, t = Math.max(0, Math.min(1, ((a - x0) * vx + (b - q0) * vy) / (vx * vx + vy * vy || 1)));
      d = Math.max(d, r - Math.hypot(a - x0 - vx * t, b - q0 - vy * t));
    }
    for (const [cx, cy, rx, ry] of rooms) {
      if (Math.abs(b - cy) > 24) continue;
      const q = Math.pow(Math.abs((a - cx) / rx), 2.6) + Math.pow(Math.abs((b - cy) / ry), 2.6);
      d = Math.max(d, (1 - Math.pow(q, 1 / 2.6)) * ry);
    }
    return d < -8 ? d : d + (noise(a / 6, b / 6, 21) - 0.5) * 5 + (noise(a / 2.4, b / 2.4, 22) - 0.5) * 2.4;
  };
  const F = new Float32Array(W * H).fill(-99);
  for (let b = top; b < floor; b++) for (let a = 0; a < W; a++) F[b * W + a] = inside(a, b);
  const f = (a, b) => (a < 0 || a >= W || b < 0 || b >= H ? -99 : F[b * W + a]);
  const zoneAt = (b) => { if (b >= y0 && b < bottom) return z; const n = bands.find((q) => b >= q.y && b < q.y + q.h); return n ? n.zone : z; };
  for (let b = top; b < floor; b++) {
    const zi = zoneAt(b), s = S[`block_${DEEP[zi]}`], [wr, wg, wb] = WALL[zi];
    for (let a = 0; a < W; a++) {
      const d = f(a, b);
      if (d <= 0) {
        // Broken lip: light catches the rock just under the hollow, and a dark crack runs round it
        if (d > -1.3) p.col(a, b, '#0b080c');
        else if (d > -9 && f(a, b - 3) > 0 && hash(a >> 1, b, 3) > 0.25) p.col(a, b, LIP[zi]);
        continue;
      }
      // The back wall is the same rock, further from the lamp
      const k = ((b % 32) * 32 + (a % 32)) * 4, L = (s.d[k] + s.d[k + 1] + s.d[k + 2]) / 3;
      let up = 0, dn = 0;
      while (up < 9 && f(a, b - up - 1) > 0) up++;
      while (dn < 4 && f(a, b + dn + 1) > 0) dn++;
      let q = 0.13 + 0.13 * Math.min(1, up / 9) + (noise(a / 5, b / 4, 31) - 0.5) * 0.1 + Math.max(0, 1 - Math.hypot(a - lx, (b - ly) * 1.4) / 62) * 0.2;
      if ((a * 2 + b * 3) % 17 < 2 && hash(a >> 3, b >> 3, 9) > 0.62 && up > 3 && dn > 3) q += 0.1;
      if (up < 2) q *= 0.35;
      const m = Math.round(q * 22) / 22;
      p.col(a, b, [L * m * wr + 4, L * m * wg + 3, L * m * wb + 5]);
    }
  }
  // Spoil left along the floors
  for (let b = y0; b < Math.min(floor, bottom); b++) for (let a = 1; a < W - 1; a++) {
    if (f(a, b) <= 0 || f(a, b + 1) > 0 || hash(a >> 1, b >> 2, 41) <= 0.58) continue;
    const h = (1 + hash(a >> 1, 7, 42) * 2.6) | 0;
    for (let j = 0; j < h; j++) if (f(a, b - j) > 0) p.col(a, b - j, P.mul(LIP[z], j === h - 1 ? 0.92 : hash(a, j) > 0.5 ? 0.6 : 0.48));
  }
  for (const j of rich) if (j <= cur) {
    const away = at[Math.min(7, j + 1)][0] < at[j][0] ? 28 : -52;
    p.spr(S.ore_iron, Math.max(2, Math.min(W - 27, at[j][0] + away)), at[j][1] - 20, { f: 1.28 });
  }
  // Chalk marks where the next boards wait
  for (let j = cur + 1; j < 8; j++) {
    const [cx, cy] = at[j], [px, py] = at[j - 1];
    for (let q = 0; q <= 1; q += 0.02) {
      const a = px + (cx - px) * q, b = py + (cy - py) * q;
      if (Math.round(q * 50) % 5 < 2 && Math.hypot(a - cx, b - cy) > 11 && Math.hypot(a - px, b - py) > (j > cur + 1 ? 11 : 24)) p.col(a | 0, b | 0, '#8c8f8c');
    }
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) {
      const d = Math.hypot(a, b);
      if (d < 8.4 && d > 7 && hash((cx + a) >> 1, (cy + b) >> 1, 5) > 0.2) p.col(cx + a, cy + b, CHALK);
    }
  }
  // Deeper rock: unlit and unnamed
  for (const { zone, y, h, dim } of deeper) {
    const s = S[`block_${DEEP[zone]}`];
    for (let j = 0; j < h && y + j < H; j++) for (let x = 0; x < W; x++) {
      const k = ((j % 32) * 32 + ((x + zone * 9) % 32)) * 4, l = ((s.d[k] + s.d[k + 1] + s.d[k + 2]) / 3) * dim * (j < 6 ? 0.6 : 1), m = Math.round(l / 4) * 4;
      p.col(x, y + j, j < 2 ? '#0c0709' : [m * 1.05, m * 0.95, m]);
    }
  }
  return p.render();
}
