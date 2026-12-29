// Runaway Cart: push the cart and it rolls until it hits rock. Three gems, then the gate, in as few pushes as you can.
import * as P from '../ui/px/parts.js';
import { layEarth, paintPit } from '../ui/px/puzzles.js';
import { H, dice, pic, pick, sparks, toned } from './kit.js';

const C = 8, R = 10, S = 32, X0 = 8, Y0 = 62;
const DIR = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] }, KEYS = Object.keys(DIR);
const GEMS = ['gem_ruby', 'gem_emerald', 'gem_diamond'], SHINE = [['#ff9aa8', '#e8344e'], ['#9af5b0', '#2fb35a'], ['#d8fbff', '#5fd2ee']];
const LAYERS = [['block_limestone', 1], ['block_slate', 2], ['block_granite', 3], ['block_basalt', 4]];

// Roll from a square: where it ends, which gems it has by then, and whether it leaves by the gate
export function roll(m, at, got, dir) {
  const [dr, dc] = DIR[dir], path = [at];
  let r = Math.floor(at / C), c = at % C;
  for (;;) {
    if (dir === 'up' && r === 0 && c === m.exit && got === 7) return { at, got, out: true, path };
    const a = r + dr, b = c + dc;
    if (a < 0 || b < 0 || a >= R || b >= C || m.rock[a * C + b]) return { at, got, out: false, path };
    r = a; c = b; at = r * C + c; path.push(at);
    const g = m.gems.indexOf(at);
    if (g >= 0) got |= 1 << g;
  }
}
// Fewest pushes to get out with every gem, or null
export function best(m) {
  const seen = new Set([m.start * 8]);
  for (let n = 1, edge = [[m.start, 0]]; edge.length && n < 40; n++) {
    const next = [];
    for (const [at, got] of edge) for (const d of KEYS) {
      const q = roll(m, at, got, d), id = q.at * 8 + q.got;
      if (q.out) return n;
      if (!seen.has(id)) { seen.add(id); next.push([q.at, q.got]); }
    }
    edge = next;
  }
  return null;
}
const made = new Map();
export function make(day) {
  if (made.has(day)) return made.get(day);
  const r = dice(day, 'cart');
  let back = null;
  for (let n = 0; n < 4000; n++) {
    const rock = Array.from({ length: C * R }, () => r() < 0.19), open = rock.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    const start = (R - 1) * C + Math.floor(r() * C), exit = Math.floor(r() * C);
    if (rock[start] || rock[exit]) continue;
    const spots = open.filter((i) => i !== start && i !== exit), gems = [];
    while (gems.length < 3) { const g = pick(r, spots); if (!gems.includes(g)) gems.push(g); }
    const m = { rock, start, exit, gems }, par = best(m);
    if (par && (!back || par > back.par)) back = { ...m, par };
    if (par >= 9 && par <= 13) { back = { ...m, par }; break; }
  }
  made.set(day, back);
  return back;
}
export const starsFor = (pushes, par) => (pushes <= par ? 3 : pushes <= par + 3 ? 2 : 1);

export default {
  id: 'cart', name: 'Runaway Cart', say: 'Out in the fewest pushes', low: true, top: 999, view: [136, 118],
  rules: 'Swipe to push the cart. It has no brake, so it rolls until it hits rock. Pick up all three gems, then roll out of the gate at the top.',
  more: 'Take back as many pushes as you like.',
  goals: (day) => { const n = make(day).par; return ['Get out', `${n + 3} pushes`, `${n} pushes`]; },
  scoreSays: (n) => `out in ${n} push${n === 1 ? '' : 'es'}`,
  start(day, api, z) {
    const m = make(day), [block, layer] = pick(dice(day, 'look'), LAYERS), fx = sparks(api.still), x0 = z.x + X0, y0 = z.y + Y0;
    const open = (a, b) => a >= 0 && b >= 0 && a < R && b < C && !m.rock[a * C + b];
    const scene = (gate) => paintPit(z.W, z.H, { layer, seed: 5 + layer, sign: z.sign, x: x0, y: y0, w: C * S, h: R * S }, (p) => {
      layEarth(p, x0, y0, S, R, C, open, m.exit);
      for (let a = 0; a < R; a++) for (let b = 0; b < C; b++) if (m.rock[a * C + b]) {
        const x = x0 + b * S, y = y0 + a * S;
        P.tile(p, block, x, y, S, S);
        if (open(a + 1, b)) for (let i = 0; i < S; i++) for (let j = 0; j < 7; j++) p.dark(x + i, y + S + j, 0.36 + j * 0.09);
        if (open(a, b + 1)) for (let j = 0; j < S; j++) for (let i = 0; i < 3; i++) p.dark(x + S + i, y + j, 0.55 + i * 0.13);
      }
      for (let i = 0; i < C * S; i++) for (let j = 0; j < 8; j++) p.dark(x0 + i, y0 + j, 0.45 + j * 0.07);
      P.gate(p, x0 + m.exit * S - 5, y0, 42, 46, gate ? 1 : 0);
    });
    const shut = scene(false), lit = scene(true), cart = pic('hud_cart');
    let at = m.start, got = 0, moves = 0, past = [], run = null, wish = null, over = false, bump = [0, 0], t = 0;
    const xy = (i) => [X0 + (i % C) * S, Y0 + Math.floor(i / C) * S], held = () => [0, 1, 2].filter((i) => (got >> i) & 1).length;
    const hud = () => {
      api.hud([['hud_cart', moves, moves === 1 ? 'push' : 'pushes'], ['hud_star', m.par, 'fewest'], ['gem_ruby', `${held()}/3`, 'gems']]);
      const off = !past.length || over;
      api.tools([{ name: 'Undo', art: 'icon_reroll', off, act: undo }, { name: 'Start over', off, act: restart }]);
    };
    // Both also work while the cart is rolling
    const undo = () => { if (over || !past.length) return; run = wish = null; [at, got] = past.pop(); moves--; hud(); api.snd('rotate'); };
    const restart = () => { if (over || !past.length) return; run = wish = null; at = m.start; got = 0; past = []; moves = 0; hud(); api.snd('rotate'); };
    const push = (dir) => {
      if (over) return;
      if (run) { wish = dir; return; }
      const q = roll(m, at, got, dir);
      if (q.path.length < 2 && !q.out) { bump = DIR[dir].map((v) => v * 5); api.snd('nudge'); return; }
      past.push([at, got]); moves++;
      run = { ...q, dir, k: 0, v: 5 };
      hud(); api.snd('cartRoll');
    };
    hud();
    return {
      plan: m, state: () => ({ at, got, moves, rolling: !!run, over }),
      swipe: push, key: push,
      frame(c, dt) {
        t += dt; fx.step(dt); bump = bump.map((v) => v * Math.exp(-dt * 16));
        let [x, y] = xy(at);
        if (run) {
          run.v = Math.min(24, run.v + dt * 60);
          const was = Math.floor(run.k), end = run.path.length - 1 + (run.out ? 2.4 : 0);
          run.k = Math.min(end, run.k + run.v * dt);
          for (let i = was + 1; i <= Math.min(run.path.length - 1, Math.floor(run.k)); i++) {
            const g = m.gems.indexOf(run.path[i]);
            if (g < 0 || (got >> g) & 1) continue;
            got |= 1 << g;
            const [a, b] = xy(run.path[i]);
            fx.burst(a + 16, b + 16, 22, { cols: SHINE[g], v: 110 }); api.snd('gem'); hud();
            if (got === 7) { api.snd('prismKey'); fx.word(X0 + m.exit * S + 16, Y0 + 30, 'Gate open!'); fx.burst(X0 + m.exit * S + 16, Y0 - 20, 24, { v: 70 }); }
          }
          const i = Math.min(run.path.length - 1, Math.floor(run.k)), f = run.k - i, [a, b] = xy(run.path[i]), [dr, dc] = DIR[run.dir];
          x = a + dc * S * f; y = b + dr * S * f;
          if (dt && Math.random() < 0.7) fx.burst(x + 16 - dc * 10, y + 22 - dr * 10, 1, { v: 40, life: 0.3 });
          if (run.k >= end) {
            const { out } = run;
            at = run.at; run = null; bump = [dr * 5, dc * 5];
            if (out) {
              over = true; api.snd('mined'); hud();
              api.end({ score: moves, stars: starsFor(moves, m.par), big: moves === m.par ? 'Fewest there is!' : `Out in ${moves}`, note: moves === m.par ? `Nobody can do it in fewer than ${m.par}.` : `It can be done in ${m.par}.` }, 500);
            } else {
              hud(); fx.shake(5); api.snd('place'); fx.burst(x + 16 + dc * 14, y + 16 + dr * 14, 9, { cols: ['#b0a090', '#7a6a5c'], v: 60 });
              if (wish) { const w = wish; wish = null; push(w); }
            }
          }
        }
        const [ox, oy] = fx.off, [fr, fc] = bump.map(Math.round);
        c.drawImage(got === 7 ? lit : shut, ox, oy);
        c.save(); c.translate(z.x + ox, z.y + oy);
        m.gems.forEach((g, i) => {
          if ((got >> i) & 1) return;
          const [a, b] = xy(g), up = Math.round(Math.sin(t * 3 + i * 2) * 2), wink = (t * 0.7 + i * 0.33) % 1;
          c.fillStyle = 'rgba(12, 7, 9, 0.5)'; c.fillRect(a + 8, b + 26, 16, 3);
          c.drawImage(pic(GEMS[i], 32), a, b - 2 + up);
          if (wink < 0.16) { c.fillStyle = '#fff6d8'; c.fillRect(a + 18, b + 7 + up, 5, 1); c.fillRect(a + 20, b + 5 + up, 1, 5); }
        });
        // A lock on the gate until every gem is aboard
        if (got !== 7) { c.fillStyle = 'rgba(12, 7, 9, 0.7)'; c.fillRect(X0 + m.exit * S - 1, Y0 - 24, 34, 13); [0, 1, 2].forEach((i) => c.drawImage((got >> i) & 1 ? pic(GEMS[i], 10) : toned(pic(GEMS[i], 10), 0.3), X0 + m.exit * S + 1 + i * 10, Y0 - 23)); }
        if (!over || run) {
          c.save(); c.beginPath(); c.rect(0, Y0 - 34, 272, H); c.clip();
          c.fillStyle = 'rgba(12, 7, 9, 0.55)'; c.fillRect(Math.round(x) + 3, Math.round(y) + 26, 26, 4);
          c.drawImage(cart, Math.round(x) + fc, Math.round(y) + fr - 2);
          c.restore();
        }
        fx.draw(c); c.restore();
      },
    };
  },
};
