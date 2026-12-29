// Mine Match: swap two neighbours to line up three or more. Fill the day's three orders before the swaps run out.
import * as P from '../ui/px/parts.js';
import { laySockets, paintPit } from '../ui/px/puzzles.js';
import { W, clamp, dice, pic, say, sparks, toned } from './kit.js';

export const N = 7, SWAPS = 20, ORDERS = [20, 20, 20];
const S = 36, X0 = 10, Y0 = 106, KINDS = 6, BLAST = 6, DRILL = 7;
const ORE = ['gem_ruby', 'gem_emerald', 'gem_diamond', 'ore_gold', 'ore_coal', 'ore_copper'], NAME = ['rubies', 'emeralds', 'diamonds', 'gold', 'coal', 'copper'];
const TILES = [...ORE, 'icon_blast', 'icon_drill'];
const DUST = [['#ff9aa8', '#e8344e'], ['#9af5b0', '#2fb35a'], ['#d8fbff', '#5fd2ee'], ['#ffe98a', '#e8a22a'], ['#8a94a4', '#3b4254'], ['#ffc08a', '#d8702c'], ['#fff3b0', '#ff8a2a'], ['#fff3b0', '#c8d2e0']];

// ---- The rules ----
const inside = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
const beside = (a, b) => Math.abs((a % N) - (b % N)) + Math.abs(Math.floor(a / N) - Math.floor(b / N)) === 1;
// Lines of three or more: [{ v, cells }]
function runs(g) {
  const out = [];
  for (let l = 0; l < N * 2; l++) for (let i = 0; i < N;) {
    const at = (k) => (l < N ? l * N + k : k * N + l - N), v = g[at(i)];
    let e = i + 1;
    while (e < N && g[at(e)] === v) e++;
    if (e - i >= 3 && v >= 0 && v < KINDS) out.push({ v, cells: Array.from({ length: e - i }, (_, k) => at(i + k)) });
    i = e;
  }
  return out;
}
const swapped = (g, a, b) => { const o = g.slice(); [o[a], o[b]] = [o[b], o[a]]; return o; };
export const works = (g, a, b) => beside(a, b) && (g[a] >= BLAST || g[b] >= BLAST || runs(swapped(g, a, b)).length > 0);
export function moves(g) {
  const out = [];
  for (let i = 0; i < N * N; i++) { if (i % N < N - 1 && works(g, i, i + 1)) out.push([i, i + 1]); if (i < N * (N - 1) && works(g, i, i + N)) out.push([i, i + N]); }
  return out;
}
// Every column has its own endless supply, so the same swaps bring the same drops to everyone
export function make(day) {
  const cols = Array.from({ length: N }, (_, c) => { const r = dice(day, 'match', c), q = []; return (i) => { while (q.length <= i) q.push(Math.floor(r() * KINDS)); return q[i]; }; });
  const r = dice(day, 'orders'), want = [0, 1, 2, 3, 4, 5].map((k) => [r(), k]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, k]) => k).sort();
  let grid;
  do { grid = Array.from({ length: N * N }, () => Math.floor(r() * KINDS)); } while (runs(grid).length || moves(grid).length < 4);
  return { grid, cols, used: Array(N).fill(0), want };
}
// What goes this round. set: tools to set off. first: the squares just swapped, where a new tool should appear
export function blast(g, set = [], first = []) {
  const go = new Set(), tools = [], bang = [], found = runs(g);
  for (const q of found) {
    q.cells.forEach((i) => go.add(i));
    const cross = found.find((o) => o !== q && o.v === q.v && o.cells.some((i) => q.cells.includes(i)));
    const spot = q.cells.find((i) => first.includes(i)) ?? q.cells[q.cells.length >> 1];
    if (q.cells.length >= 5) tools.push([spot, DRILL]);
    else if (cross ? found.indexOf(cross) > found.indexOf(q) : q.cells.length === 4) tools.push([cross ? cross.cells.find((i) => q.cells.includes(i)) : spot, BLAST]);
  }
  const lit = [...set], done = new Set();
  while (lit.length) {
    const i = lit.pop(), r = Math.floor(i / N), c = i % N;
    if (done.has(i)) continue;
    done.add(i); go.add(i); bang.push([i, g[i]]);
    const hit = (y, x) => { if (!inside(y, x)) return; const q = y * N + x; if (g[q] >= BLAST) lit.push(q); else go.add(q); };
    if (g[i] === DRILL) for (let k = 0; k < N; k++) { hit(r, k); hit(k, c); } else for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) hit(y, x);
  }
  return go.size ? { go: [...go], tools: tools.filter(([i]) => !done.has(i)), bang } : null;
}
export function settle(m, g, hit) {
  const o = g.slice(), from = Array(N * N).fill(0);
  hit.go.forEach((i) => { o[i] = -1; }); hit.tools.forEach(([i, t]) => { o[i] = t; });
  for (let c = 0; c < N; c++) {
    let w = N - 1;
    for (let r = N - 1; r >= 0; r--) { const v = o[r * N + c]; if (v < 0) continue; if (w !== r) { o[w * N + c] = v; o[r * N + c] = -1; } from[w * N + c] = w - r; w--; }
    for (let r = w, k = w + 1; r >= 0; r--) { o[r * N + c] = m.cols[c](m.used[c]++); from[r * N + c] = k; }
  }
  return { grid: o, from };
}
// Swap and let everything fall, all at once. For the tests
export function play(m, g, a, b) {
  const tools = [a, b].filter((i) => swapped(g, a, b)[i] >= BLAST), got = Array(KINDS).fill(0);
  g = swapped(g, a, b);
  for (let hit = blast(g, tools, [a, b]); hit; hit = blast(g)) { hit.go.forEach((i) => { if (g[i] < KINDS) got[g[i]]++; }); g = settle(m, g, hit).grid; }
  return { g, got };
}
// No swap left: the same pieces, mixed again
export function mix(g, day, n) {
  const r = dice(day, 'mix', n);
  for (let k = 0; ; k++) {
    const o = g.map((v) => [r(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => (k > 400 && v < KINDS ? Math.floor(r() * KINDS) : v));
    if (!runs(o).length && moves(o).length) return o;
  }
}

export default {
  id: 'match', name: 'Mine Match', say: 'Fill the three orders', top: 60 + SWAPS, view: [136, 190],
  rules: `Swap two neighbours to line up three or more of a kind. Fill the three orders in ${SWAPS} swaps.`,
  more: 'Four in a line leave a blast charge, five a star drill. Swap one with a neighbour to set it off.',
  goals: () => ['1 order', '2 orders', '3 orders'],
  scoreSays: (n) => (n >= 60 ? `all 3 orders, ${n - 60} swap${n === 61 ? '' : 's'} to spare` : `${n} of 60 ore`),
  start(day, api, z) {
    const m = make(day), fx = sparks(api.still), layer = 1 + Math.floor(dice(day, 'look')() * 6), x0 = z.x + X0, y0 = z.y + Y0;
    const room = paintPit(z.W, z.H, { layer, seed: 11 + layer, sign: z.sign, x: x0, y: y0, w: N * S, h: N * S }, (p) => {
      laySockets(p, x0, y0, S, N);
      // The order board, hung on the beam
      const sx = z.x + 6, sy = z.y + 14, sw = W - 12;
      for (const a of [sx + 20, sx + sw - 21]) p.chain(a, sy + 60, 24);
      P.sign(p, sx, sy, sw, 64, { rows: 3, seed: 14 });
      m.want.forEach((k, i) => p.recess(z.x + 24 + i * 78, z.y + 21, 68, 50, { k: 0.4 }));
      for (const q of [58, 214]) p.light(z.x + q, z.y + 46, 44, 0.5, 170);
    });
    let g = m.grid.slice(), left = SWAPS, drag = null, picked = -1, go = null, busy = null, over = false, t = 0, chain = 0, mixes = 0, idle = 0, tip = null;
    const got = Array(KINDS).fill(0), landed = Array(KINDS).fill(0), pop = [0, 0, 0];
    const filled = () => m.want.filter((k, i) => got[k] >= ORDERS[i]).length, mined = () => m.want.reduce((a, k, i) => a + Math.min(ORDERS[i], got[k]), 0);
    const hud = () => api.hud([['icon_reroll', left, left === 1 ? 'swap left' : 'swaps left'], ['hud_star', `${filled()} of 3`, 'orders']]);
    hud();
    const mid = (i) => [X0 + (i % N) * S + S / 2, Y0 + Math.floor(i / N) * S + S / 2], slot = (k) => [58 + k * 78, 40];
    const at = (x, y) => { const c = Math.floor((x - X0) / S), r = Math.floor((y - Y0) / S); return inside(r, c) ? r * N + c : -1; };
    const finish = () => {
      over = true;
      const n = filled(), short = m.want.map((k, i) => (got[k] < ORDERS[i] ? `${ORDERS[i] - got[k]} more ${NAME[k]}` : '')).filter(Boolean);
      api.snd(n === 3 ? 'allClear' : n ? 'praise' : 'noStar');
      api.end({ score: mined() + (n === 3 ? left : 0), stars: n, big: n === 3 ? 'All orders filled!' : `${n} of 3 orders`, note: n === 3 ? (left ? `With ${left} swap${left > 1 ? 's' : ''} to spare.` : 'With your very last swap.') : `Still wanted: ${short.join(', ')}.` }, 900);
    };
    const round = (set = [], first = []) => {
      const h = blast(g, set, first);
      if (!h) {
        busy = null; idle = 0;
        if (chain > 2) fx.word(W / 2, Y0 + 130, `${chain} in a chain!`, '#ffe08a', true);
        if (filled() === 3 || !left) finish();
        else if (!moves(g).length) { g = mix(g, day, mixes++); fx.word(W / 2, Y0 + 130, 'Mixed up again', '#ffe08a', true); api.snd('rotate'); }
        return;
      }
      chain++;
      let sent = 0;
      h.go.forEach((i) => {
        const [x, y] = mid(i), v = g[i], k = m.want.indexOf(v);
        fx.burst(x, y, 9, { cols: DUST[v], v: 110 });
        if (v >= KINDS) return;
        const full = k >= 0 && got[v] >= ORDERS[k];
        got[v]++;
        if (k < 0 || full) return;
        const n = sent++;
        fx.fly(pic(ORE[v], 20), x, y, ...slot(k), { wait: 0.08 + n * 0.035, d: 0.45, lift: 24, done: () => {
          landed[v]++; pop[k] = 1;
          if (landed[v] === ORDERS[k]) { api.snd('starGain', filled()); fx.burst(...slot(k), 30, { v: 140 }); } else if (n % 2 === 0) api.snd('cartLand');
        } });
      });
      hud();
      h.bang.forEach(([i, v]) => { fx.burst(...mid(i), 44, { v: v === DRILL ? 260 : 190, size: 4 }); fx.shake(12); });
      if (h.bang.length) api.snd(h.bang.some(([, v]) => v === DRILL) ? 'drill' : 'blastBoom');
      if (h.tools.length) { const [i, v] = h.tools[0]; fx.word(...mid(i), v === DRILL ? 'Star drill!' : 'Blast charge!'); api.snd('lootLand', 4); }
      fx.shake(chain * 1.6); api.snd('crack', 0, Math.min(3, chain)); api.snd('clear', Math.min(4, chain), chain);
      busy = { go: new Set(h.go), old: g, t: 0, wait: 0.13, bang: h.bang.map(([i, v]) => [i, v]), ...settle(m, g, h) };
    };
    const swap = (a, b) => {
      picked = -1; tip = null;
      if (a < 0 || b < 0 || !beside(a, b)) return;
      go = { a, b, t: 0, ok: works(g, a, b) }; api.snd(go.ok ? 'cartLand' : 'nudge');
    };
    return {
      plan: m, state: () => ({ g, left, got, busy: !!busy || !!go, over }),
      down(x, y) {
        if (busy || go || over) return;
        const i = at(x, y);
        if (i < 0) { picked = -1; return; }
        if (picked >= 0 && beside(picked, i)) { swap(picked, i); return; }
        drag = { i, x, y }; picked = picked === i ? -1 : i; idle = 0;
      },
      move(x, y) {
        if (!drag) return;
        const dx = x - drag.x, dy = y - drag.y, { i } = drag, r = Math.floor(i / N), c = i % N;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 11) return;
        drag = null;
        const [a, b] = Math.abs(dx) > Math.abs(dy) ? [r, c + Math.sign(dx)] : [r + Math.sign(dy), c];
        swap(i, inside(a, b) ? a * N + b : -1);
      },
      up() { drag = null; },
      frame(c, dt) {
        t += dt; fx.step(dt); pop.forEach((v, i) => { pop[i] = Math.max(0, v - dt * 7); });
        if (go) {
          go.t += dt / 0.14;
          if (go.ok && go.t >= 1) { const { a, b } = go; go = null; g = swapped(g, a, b); left--; chain = 0; hud(); round([a, b].filter((i) => g[i] >= BLAST), [a, b]); } else if (!go.ok && go.t >= 2) go = null;
        }
        if (busy) { busy.t += dt; if (busy.t > busy.wait + 0.36) { g = busy.grid; round(); } } else if (!go && !over && dt) { idle += dt; if (idle > 7 && !tip) tip = moves(g)[0]; }
        const [ox, oy] = fx.off;
        c.drawImage(room, ox, oy);
        c.save(); c.translate(z.x + ox, z.y + oy);
        m.want.forEach((k, i) => {
          const [x, y] = slot(i), n = Math.min(ORDERS[i], landed[k]), ok = n >= ORDERS[i];
          c.drawImage(pic(ORE[k], 32), x - 16, y - 17 - Math.round(pop[i] * 3));
          say(c, `${n}/${ORDERS[i]}`, x, y + 25, ok ? '#d6ee8a' : '#ffe08a');
          if (ok) c.drawImage(pic('hud_star', 20), x + 14, y - 20);
        });
        c.save(); c.beginPath(); c.rect(X0, Y0, N * S, N * S); c.clip();
        const falling = busy && busy.t > busy.wait, view = busy ? (falling ? busy.grid : busy.old) : g;
        for (let i = 0; i < N * N; i++) {
          let [x, y] = [X0 + (i % N) * S, Y0 + Math.floor(i / N) * S];
          const art = pic(TILES[view[i]], 32);
          if (busy && !falling && busy.go.has(i)) { c.drawImage(toned(art, 9), x + 2, y + 2); continue; }
          if (falling) y -= Math.max(0, busy.from[i] - (busy.t - busy.wait) * (8 + (busy.t - busy.wait) * 40)) * S;
          if (go && (i === go.a || i === go.b)) { const o = i === go.a ? go.b : go.a, q = go.t > 1 ? 2 - go.t : go.t, e = clamp(q, 0, 1) * (go.ok ? 1 : 0.5); x += ((o % N) - (i % N)) * S * e; y += (Math.floor(o / N) - Math.floor(i / N)) * S * e; }
          x = Math.round(x); y = Math.round(y);
          if (view[i] >= BLAST) { const lit = Math.floor(t * 4 + i) % 2; c.fillStyle = lit ? '#8a4e18' : '#653512'; c.fillRect(x + 2, y + 2, S - 4, S - 4); c.fillStyle = lit ? '#ffd460' : '#c98a2a'; c.fillRect(x + 2, y + 2, S - 4, 1); c.fillRect(x + 2, y + S - 3, S - 4, 1); c.fillRect(x + 2, y + 2, 1, S - 4); c.fillRect(x + S - 3, y + 2, 1, S - 4); }
          const hop = tip && tip.includes(i) && !busy && !go ? -Math.round(Math.abs(Math.sin(t * 5)) * 4) : 0;
          c.fillStyle = 'rgba(12, 7, 9, 0.4)'; c.fillRect(x + 8, y + 30, 20, 3);
          c.drawImage(art, x + 2, y + 1 + hop);
          if (i === picked && !go) { c.fillStyle = '#ffe08a'; for (const [a, b] of [[1, 1], [S - 9, 1], [1, S - 3], [S - 9, S - 3]]) c.fillRect(x + a, y + b, 8, 2); for (const [a, b] of [[1, 1], [S - 3, 1], [1, S - 9], [S - 3, S - 9]]) c.fillRect(x + a, y + b, 2, 8); }
        }
        // A drill cuts a bright line both ways
        if (busy && !falling) for (const [i, v] of busy.bang) if (v === DRILL) { const [x, y] = mid(i), w = Math.round(12 * (1 - busy.t / busy.wait)) + 2; c.fillStyle = '#fff6d8'; c.fillRect(X0, y - (w >> 1), N * S, w); c.fillRect(x - (w >> 1), Y0, w, N * S); }
        c.restore(); fx.draw(c); c.restore();
      },
    };
  },
};
