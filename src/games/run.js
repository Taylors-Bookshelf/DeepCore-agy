// Lantern Run: three tracks and one light. Coal keeps the lantern burning, and the cleaner you ride the faster you go.
import * as P from '../ui/px/parts.js';
import { LAYER_ROCK, bayer, hash, noise, ramps } from '../ui/px/engine.js';
import { W, clamp, dice, paint, pic, pick, sparks, toned } from './kit.js';

export const LONG = 480, WORTH = { gem_ruby: 10, gem_emerald: 20, gem_diamond: 50 };
const F = 172, HORIZON = 118, CAM = 2.2, HALF = 1.72, ROOF = 1.7, CART_Z = 2.1, LANE = 1.02, SEG = 4, TX = 32, SPARE = 32;

export function make(day) {
  const r = dice(day, 'run'), rows = [];
  let safe = 1;
  for (let z = 16; z < LONG - 12;) {
    const hard = z / LONG, open = clamp(safe + pick(r, [-1, 0, 0, 1]), 0, 2), row = { z, at: [null, null, null] };
    for (let l = 0; l < 3; l++) if (l !== open && r() < 0.42 + hard * 0.4) row.at[l] = 'rock';
    const q = r();
    row.at[open] = q < 0.17 ? 'ore_coal' : q < 0.55 ? 'gem_ruby' : q < 0.75 ? 'gem_emerald' : q < 0.81 ? 'gem_diamond' : null;
    // Now and then a tempting gem on a side track
    for (let l = 0; l < 3; l++) if (!row.at[l] && l !== open && r() < 0.25) row.at[l] = pick(r, ['gem_ruby', 'gem_emerald', 'ore_coal']);
    rows.push(row); safe = open; z += 6.6 - hard * 1.6 + r() * 1.4;
  }
  // The most a perfect ride can carry, moving one track over between rows at most
  let top = [0, 0, 0];
  for (const { at } of rows) top = [0, 1, 2].map((l) => (at[l] === 'rock' ? -1e6 : Math.max(...[0, 1, 2].filter((k) => Math.abs(k - l) < 2).map((k) => top[k])) + (WORTH[at[l]] || 0)));
  return { rows, top: Math.max(...top) };
}
const NEED = [0.52, 0.78];
export const needs = (top) => NEED.map((q) => Math.floor((top * q) / 10) * 10 + 10);
export const starsFor = (gems, top) => { const [a, b] = needs(top); return gems >= b ? 3 : gems >= a ? 2 : 1; };

// Rock, timber frames, sleepers and rails as tones, one length of tunnel long
let tex = null;
function textures() {
  if (tex) return tex;
  const L = SEG * TX, side = Math.ceil((CAM + ROOF) * TX), flat = Math.ceil(HALF * 2 * TX), mk = (w) => ({ w, m: new Uint8Array(w * L), v: new Float32Array(w * L) });
  const rock = (o, seed, f = 1) => { for (let j = 0; j < L; j++) for (let i = 0; i < o.w; i++) {
    let a = 9, b = 9, id = 0;
    const gx = Math.floor(i / 15), gy = Math.floor(j / 16);
    for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
      const cy = (gy + y + 8) % 8, px = (gx + x + 0.5 + (hash(gx + x, cy, seed) - 0.5) * 0.8) * 15, py = (gy + y + 0.5 + (hash(gx + x, cy, seed + 1) - 0.5) * 0.8) * 16, d = Math.hypot(i - px, j - py) / 10;
      if (d < a) { b = a; a = d; id = hash(gx + x, cy, seed + 2); } else if (d < b) b = d;
    }
    o.v[j * o.w + i] = (b - a < 0.13 ? 1.4 : 3.6 + id * 1.6 + (hash(i >> 1, j >> 1, 4) - 0.5) * 0.8) * f;
  } };
  const floor = mk(flat), wall = mk(side), roof = mk(flat);
  rock(floor, 1, 0.72); rock(wall, 5); rock(roof, 9);
  for (let l = -1; l <= 1; l++) {
    const cx = (l * LANE + HALF) * TX;
    for (let j = 0; j < L; j++) for (let d = -15; d <= 15; d++) {
      const i = Math.round(cx + d), q = j * flat + i;
      if (i < 0 || i >= flat) continue;
      if (Math.abs(Math.abs(d) - 10) <= 1) { floor.m[q] = 2; floor.v[q] = Math.abs(d) === 10 ? 7 : 4.6; }
      else if (j % 16 < 6) { floor.m[q] = 1; floor.v[q] = j % 16 === 0 ? 2 : 4.4 + (noise(i / 6, j, 3) - 0.5); }
    }
  }
  // A timber frame at the start of every length, with an iron plate on each post
  for (const o of [wall, roof]) for (let j = 0; j < 13; j++) for (let i = 0; i < o.w; i++) { o.m[j * o.w + i] = 1; o.v[j * o.w + i] = j === 0 || j === 12 ? 1 : 5.2 + (noise(i / 14, j, 2) - 0.5) * 2; }
  for (const [o, at] of [[wall, 46], [wall, 98], [roof, 12], [roof, flat - 24]]) for (let j = 1; j < 12; j++) for (let i = at; i < at + 11; i++) { o.m[j * o.w + i] = 2; o.v[j * o.w + i] = i === at || i === at + 10 ? 1.5 : (i === at + 5 && j === 6) ? 7 : 4.4; }
  return (tex = { floor, wall, roof });
}

const backCart = () => paint(66, 62, (p) => {
  const w = 58, top = 20, h = 30;
  for (const x of [9, 49]) for (let j = 0; j < 14; j++) for (let i = 0; i < 7; i++) p.set(x + i, 46 + j, 'iron', i < 2 ? -0.6 : 0.4, 0, j === 13 || !i || i === 6 ? -9 : i === 2 ? 1.4 : -0.6);
  for (let j = 0; j < h; j++) {
    const a = 4 + Math.floor(j * 0.2), b = 4 + w - (a - 4);
    for (let i = a; i < b; i++) {
      if (i === a || i === b - 1 || j === h - 1 || !j || j === 5) p.set(i, top + j, 'wood', 0, 0, -9);
      else if (j < 5) p.set(i, top + j, 'iron', 0, j < 2 ? -0.9 : 0.5, 1.4);
      else if (i - a < 5 || b - i < 7 || Math.abs(i - 33) < 3) p.set(i, top + j, 'iron', 0, 0, 0.3);
      else p.set(i, top + j, 'wood', 0, (j - 6) % 8 === 0 ? -0.8 : 0, (j - 6) % 8 === 7 ? -2.6 : (noise(i / 9, j * 1.6, 3) > 0.7 ? 0 : 0.8));
    }
  }
  for (const x of [8, 33, 57]) { p.rivet(x, top + 9); p.rivet(x, top + 22); }
  // The lantern's hook
  for (let j = 0; j < 14; j++) p.set(54, top - 14 + j, 'iron', -0.5, 0, 0.6);
  p.light(33, -6, 34, 1.6, 90); p.light(52, 8, 14, 1.1, 40);
}, { clear: true, amb: 0.35 });
// What waits at the far end: morning, with the forest you came from
const morning = () => paint(110, 124, (p) => {
  for (let y = 0; y < 124; y++) for (let x = 0; x < 110; x++) {
    const h1 = 84 - Math.round(7 * Math.sin(x / 13)), h2 = 70 - Math.round(8 * Math.sin(x / 17 + 2)), d = Math.hypot(x - 68, y - 34);
    const tree = [[14, 96, 52], [34, 92, 36], [92, 98, 60], [76, 90, 30]].some(([c, b, h]) => y <= b && y > b - h && Math.abs(x - c) <= ((y - (b - h)) % 9) * 0.7 + (y - (b - h)) * 0.2);
    p.col(x, y, y > h1 + 10 ? ((x + y * 2) % 7 ? '#5b8438' : '#7ca044') : tree ? ((x + y) % 3 ? '#2f5a45' : '#3f7150') : y > h1 ? (y === h1 + 1 ? '#b9cf62' : '#6f9a40') : y > h2 ? '#6c9c8c' : d < 9 ? '#fff7d2' : d < 13 ? '#ffe9a4' : y > h2 - 16 ? '#f6dca0' : y > h2 - 34 ? '#cfdcba' : '#8cc3d4');
  }
});

export default {
  id: 'run', name: 'Lantern Run', say: 'Out before the light dies', live: true, top: 9999, 
  rules: 'Swipe or tap left and right to change track. Grab gems and dodge rocks. Coal feeds your lantern, and a clean ride goes faster.',
  more: 'A bump costs you 30 and your speed. The quicker you are out, the bigger the bonus.',
  goals: (day) => { const [a, b] = needs(make(day).top); return ['Reach the end', `${a} in gems`, `${b} in gems`]; },
  scoreSays: (n) => `${n} points`,
  start(day, api, z) {
    const g = make(day), T = textures(), fx = sparks(api.still), rock = LAYER_ROCK[1 + Math.floor(dice(day, 'look')() * 6)], pal = new Uint32Array(24), WW = z.W, HH = z.H;
    [rock, ramps.wood, ramps.iron].forEach((q, m) => { for (let i = 0; i < 8; i++) pal[m * 8 + i] = 0xff000000 | (q[i * 3 + 2] << 16) | (q[i * 3 + 1] << 8) | q[i * 3]; });
    // For every pixel: which surface it looks at, where on it, and how far off. Wider than the screen, so the view can lean
    const wide = WW + SPARE, HY = z.y + HORIZON, im = new ImageData(WW, HH), px = new Uint32Array(im.data.buffer), face = new Uint8Array(wide * HH), along = new Uint16Array(wide * HH), far = new Float32Array(wide * HH);
    for (let y = 0; y < HH; y++) for (let x = 0; x < wide; x++) {
      const dx = (x - wide / 2 + 0.5) / F, dy = (y - HY + 0.5) / F, i = y * wide + x, zs = HALF / Math.abs(dx), zf = dy > 0 ? CAM / dy : ROOF / -dy;
      if (zf < zs) { face[i] = dy > 0 ? 0 : 2; far[i] = zf; along[i] = Math.floor((dx * zf + HALF) * TX); } else { face[i] = 1; far[i] = zs; along[i] = Math.floor((dy * zs + ROOF) * TX); }
    }
    const sheet = document.createElement('canvas'), sc = sheet.getContext('2d');
    sheet.width = WW; sheet.height = HH;
    const cart = backCart(), end = morning(), rocks = [1, 2, 3].map((s) => paint(48, 40, (p) => { P.boulder(p, 24, 24, 15, s); P.boulder(p, 13, 30, 8, s + 4); P.boulder(p, 36, 31, 7, s + 7); p.light(16, 2, 26, 1.7, 70); }, { clear: true, rock: LAYER_ROCK[1], amb: 0.4 }));
    const flames = [0, 1].map((k) => paint(13, 14, (p) => { P.flame(p, 2, 1 + k); }, { clear: true })), load = [];
    let pos = 0, v = 9, lane = 1, x = 0, fuel = 1, gems = 0, bumps = 0, clock = 0, next = 0, hurt = 0, over = false, t = 0, sway = 0, clean = 0;
    const steer = (d) => { const l = clamp(lane + d, 0, 2); if (!over && l !== lane) { lane = l; api.snd('cartLand'); } };
    const hud = () => api.hud([['gem_diamond', gems, 'in gems'], ['', `${clock.toFixed(1)}s`, 'time'], ['ore_coal', '', 'Light', fuel]]);
    const at = (l, d) => { const s = F / d; return [W / 2 - sway + l * LANE * s, HORIZON + CAM * s, s]; };
    hud();
    return {
      plan: g, state: () => ({ pos, lane, gems, fuel, bumps, over }),
      preview() { pos = 12; load.push('gem_ruby', 'gem_emerald', 'ore_gold'); return [136, 232]; },
      swipe: (d) => steer(d === 'left' ? -1 : d === 'right' ? 1 : 0), key: (d) => steer(d === 'left' ? -1 : d === 'right' ? 1 : 0),
      tap: (a) => steer(a < W / 2 ? -1 : 1),
      frame(c, dt) {
        t += dt; fx.step(dt); hurt = Math.max(0, hurt - dt);
        if (!over) {
          clock += dt; v = Math.min(9 + (pos / LONG) * 6 + clean * 0.12, v + dt * 4.5); pos += v * dt; fuel = Math.max(0, fuel - dt / 13);
          if (dt) hud();
        } else { v *= Math.exp(-dt * 0.7); pos += v * dt; }
        x += (lane - 1 - x) * Math.min(1, dt * 15); sway += (x * 13 - sway) * Math.min(1, dt * 9);
        const reach = 3.4 + fuel * 10 + (api.still ? 0 : Math.sin(t * 13) * 0.25), off = Math.round(SPARE / 2 + sway), bob = api.still ? 0 : Math.round(Math.sin(pos * 3.1) * 0.8);
        const L = SEG * TX, base = pos * TX, TT = [T.floor, T.wall, T.roof];
        for (let y = 0, i = 0; y < HH; y++) {
          let j = y * wide + off;
          for (let q = 0; q < WW; q++, i++, j++) {
            const d = far[j], li = 1.22 - d / reach;
            if (li <= 0) { px[i] = 0xff09060b; continue; }
            const s = face[j], o = TT[s], k = (Math.floor(d * TX + base) % L) * o.w + Math.min(o.w - 1, along[j]);
            const n = o.v[k] * li * (s === 1 ? 0.86 : s === 2 ? 0.7 : 1) + bayer(q, y) * 0.9;
            px[i] = pal[o.m[k] * 8 + (n < 0 ? 0 : n > 7 ? 7 : n | 0)];
          }
        }
        sc.putImageData(im, 0, 0);
        const [ox, oy] = fx.off;
        c.drawImage(sheet, ox, oy + bob);
        c.save(); c.translate(z.x + ox, z.y + oy + bob);
        const left = LONG + 2 - pos;
        if (left < 60 && left > 0.4) { const s = F / left; c.drawImage(end, Math.round(W / 2 - sway - HALF * s), Math.round(HORIZON - ROOF * s), Math.ceil(HALF * 2 * s), Math.ceil((ROOF + CAM) * s)); }
        for (let i = Math.min(g.rows.length - 1, next + 9); i >= next; i--) {
          const row = g.rows[i], d = row.z - pos;
          if (d < CART_Z || d > reach * 1.3) continue;
          const lit = clamp(Math.round((1.3 - d / reach) * 6) / 6, 0.12, 1);
          row.at.forEach((k, l) => {
            if (!k) return;
            const [sx, sy, s] = at(l - 1, d);
            if (k === 'rock') { const w = s * 0.92; c.drawImage(lit < 1 ? toned(rocks[i % 3], lit) : rocks[i % 3], Math.round(sx - w / 2), Math.round(sy - w * 0.8), Math.round(w), Math.round(w * 0.84)); }
            else { const w = s * 0.58, up = Math.sin(t * 5 + i) * s * 0.04, q = Math.min(1, lit + 0.25); c.drawImage(q < 1 ? toned(pic(k), q) : pic(k), Math.round(sx - w / 2), Math.round(sy - w * 1.25 + up), Math.round(w), Math.round(w)); }
          });
        }
        if (!over && next < g.rows.length && g.rows[next].z - pos <= CART_Z + 0.05) {
          const k = g.rows[next++].at[Math.round(clamp(x, -1, 1)) + 1], [sx, sy] = at(x, CART_Z);
          if (k === 'rock') {
            const lost = Math.min(30, gems);
            bumps++; clean = 0; v = 3.4; hurt = 0.7; gems -= lost; load.splice(-2);
            fx.shake(12); api.snd('blastBoom'); fx.burst(sx, sy - 20, 30, { cols: ['#b0a090', '#7a6a5c', '#4c4038'], v: 140, size: 5 }); fx.word(sx, sy - 74, lost ? `-${lost}` : 'Bump!', '#ff9a7a', true);
          } else if (k === 'ore_coal') { fuel = Math.min(1, fuel + 0.42); clean++; api.snd('coal', 3); fx.burst(sx, sy - 40, 16, { v: 70, g: -60 }); fx.word(sx, sy - 74, 'More light!', '#ffcf6a'); }
          else if (k) { gems += WORTH[k]; clean++; load.push(k); if (load.length > 9) load.shift(); api.snd('gem'); fx.word(sx, sy - 74, `+${WORTH[k]}`, '#ffe08a', WORTH[k] > 30); fx.burst(sx, sy - 34, 10, { v: 70 }); }
        }
        // The cart, what is in it, and its lantern
        const [cx, cy] = at(x, CART_Z), a = Math.round(cx), b = Math.round(cy), lean = Math.round((lane - 1 - x) * 7);
        if (!(hurt && Math.floor(t * 18) % 2)) {
          c.fillStyle = 'rgba(12, 7, 9, 0.55)'; c.fillRect(a - 26, b - 2, 52, 5);
          load.forEach((k, i) => c.drawImage(pic(k, 20), a - 28 + ((i * 17) % 35) + lean, b - 53 - Math.floor(i / 3) * 5));
          c.drawImage(cart, a - 33 + lean, b - 60);
          if (fuel > 0.02) {
            const fl = api.still ? 0 : Math.floor(t * 9) % 2;
            c.fillStyle = `rgba(255, 176, 82, ${(0.07 + fuel * 0.07).toFixed(2)})`;
            for (const q of [26, 18, 11]) for (let j = -q; j <= q; j += 2) { const w = Math.round(Math.sqrt(q * q - j * j)); c.fillRect(a + 21 + lean - w, b - 58 + j, w * 2, 2); }
            c.drawImage(flames[fl], a + 15 + lean, b - 66);
          }
          if (dt && Math.abs(lane - 1 - x) > 0.25) fx.burst(a - lean * 3, b - 2, 2, { v: 60, life: 0.3 });
        }
        fx.draw(c); c.restore();
        if (!over && fuel < 0.25 && Math.floor(t * 3) % 2) { c.fillStyle = '#b63a18'; c.fillRect(0, 0, WW, 2); c.fillRect(0, HH - 2, WW, 2); c.fillRect(0, 0, 2, HH); c.fillRect(WW - 2, 0, 2, HH); }
        if (!over && pos >= LONG - 1) {
          over = true; api.snd('mined');
          const bonus = Math.max(0, Math.round((52 - clock) * 8));
          api.end({ score: gems + bonus, stars: starsFor(gems, g.top), big: `${gems + bonus} points`, note: `${gems} in gems, and ${bonus} for a ${clock.toFixed(1)} second ride${bumps ? '' : ' without a bump'}.` }, 700);
        }
      },
    };
  },
};
