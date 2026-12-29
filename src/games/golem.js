// Golem Watch: a full cart, an old stone guard on a ledge above it, and thieves on the paths.
// Whatever has not left the cave when it is over is saved.
import * as P from '../ui/px/parts.js';
import { LAYER_ROCK, hash, noise } from '../ui/px/engine.js';
import { GOLEMS, GOLEM_BOX, golem } from '../ui/px/golems.js';
import { TAU, W, H, clamp, dice, paint, pic, pick, say, sparks, toned } from './kit.js';

export const KIND = {
  ruby: { hp: 1, v: 46, size: 0.95, pay: 1 },
  emerald: { hp: 2, v: 36, size: 1.12, pay: 2 },
  lava: { hp: 2, v: 41, size: 1.05, pay: 2 }, // walls do not stop it
  diamond: { hp: 5, v: 24, size: 1.4, pay: 4 },
};
export const LOAD = 12, TIME = 105, WAVES = 5, COST = { wall: 4, charge: 6 };
const LANE = 17, CART = [136, 330];
const LOOT = ['gem_ruby', 'gem_emerald', 'gem_diamond', 'ore_gold', 'ore_prism'];
// Ways in, each ending at the cart, and where the ledge stands. Some days they are the other way round
const CAVES = [
  { ledge: [136, 142], ways: [[[-18, 78], [78, 78], [78, 158], [34, 158], [34, 252], [98, 252], [98, 330]], [[290, 78], [194, 78], [194, 158], [238, 158], [238, 252], [174, 252], [174, 330]]] },
  { ledge: [128, 108], ways: [[[52, -18], [52, 60], [222, 60], [222, 156], [48, 156], [48, 244], [214, 244], [214, 330], [172, 330]], [[-18, 244], [48, 244], [214, 244], [214, 330], [172, 330]]] },
  { ledge: [134, 134], ways: [[[136, -18], [136, 56], [48, 56], [48, 206], [136, 206], [136, 296]], [[290, 96], [220, 96], [220, 256], [136, 256], [136, 296]]] },
];

// ---- The rules ----
const measure = (pts) => { const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, at, len: at.at(-1) }; };
export function spot(way, s) {
  let i = 1;
  while (i < way.at.length - 1 && s > way.at[i]) i++;
  const [a, b] = [way.pts[i - 1], way.pts[i]], q = clamp((s - way.at[i - 1]) / (way.at[i] - way.at[i - 1]), 0, 1);
  return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
}
// Nearest place on one stretch of path: [how far, x, y]
const toLine = (x, y, [ax, ay], [bx, by]) => {
  const l = (bx - ax) ** 2 + (by - ay) ** 2, q = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l, 0, 1);
  return [Math.hypot(x - ax - (bx - ax) * q, y - ay - (by - ay) * q), ax + (bx - ax) * q, ay + (by - ay) * q];
};

export function make(day) {
  const r = dice(day, 'watch'), cave = pick(r, CAVES), flip = r() < 0.5, turn = ([x, y]) => (flip ? [W - x, y] : [x, y]);
  const ways = cave.ways.map((w) => measure(w.map(turn))), list = [];
  for (let w = 0, t = 2.5; w < WAVES; w++, t += 4) {
    const crowd = 5 + Math.floor(w * 1.5), big = w === 2 ? 1 : w === 4 ? 2 : 0;
    for (let i = 0; i < crowd + big; i++) {
      const q = r(), kind = i >= crowd ? 'diamond' : q < 0.52 - w * 0.07 ? 'ruby' : q < 0.8 || !w ? 'emerald' : 'lava';
      list.push({ t, kind, wave: w + 1, way: w ? Math.floor(r() * ways.length) : 0, side: (r() - 0.5) * 12 });
      t += (1.9 - w * 0.18) * (0.7 + r() * 0.6);
    }
  }
  return { ways, ledge: turn(cave.ledge), list, load: Array.from({ length: LOAD }, () => pick(r, LOOT)), look: pick(r, [2, 3, 4, 6]) };
}
export const starsFor = (saved) => (saved >= LOAD ? 3 : saved >= 9 ? 2 : saved >= 5 ? 1 : 0);

// The whole fight without a picture, so a test can play it too. tell(what, x, y, more) reports what happens
export function battle(m, tell = () => {}) {
  const b = { t: 0, cart: m.load.slice(), walkers: [], drops: [], rocks: [], built: [], lost: 0, crushed: 0, rubble: 4, cool: 0, wave: 0, over: false, next: 0 };
  const place = (w) => {
    const way = m.ways[w.way], [x, y] = spot(way, w.s), [x2, y2] = spot(way, w.s + 1), across = Math.abs(x2 - x) > Math.abs(y2 - y);
    w.x = x + (across ? 0 : w.side); w.y = y + (across ? w.side * 0.6 : 0);
  };
  const hurt = (x, y, reach, harm) => {
    let any = 0;
    for (const w of b.walkers) {
      const k = KIND[w.kind];
      if (w.dead || Math.hypot(w.x - x, w.y - 8 * k.size - y) > reach + 7 * k.size) continue;
      any++; w.hp -= harm; w.hit = 0.14; w.stun = 0.35;
      if (w.hp > 0) { tell('hit', w.x, w.y, w); continue; }
      w.dead = true; b.crushed++; b.rubble += k.pay; tell('crush', w.x, w.y, w);
      if (w.carry) { b.drops.push({ item: w.carry, x: w.x, y: w.y, age: 0 }); w.carry = null; }
    }
    return any;
  };
  const boom = (q) => { q.hp = 0; tell('boom', q.x, q.y); hurt(q.x, q.y, 34, 3); };
  b.flight = (x, y) => 0.26 + Math.hypot(x - m.ledge[0], y - m.ledge[1] + 26) / 520;
  b.throwAt = (x, y) => {
    if (b.cool > 0 || b.over) return false;
    b.rocks.push({ x, y, t: 0, d: b.flight(x, y) }); b.cool = 0.8; tell('throw', x, y);
    return true;
  };
  // Walls and charges go on the nearest bit of path, clear of the cart and of each other
  b.site = (x, y) => {
    let top = null;
    for (const w of m.ways) for (let i = 1; i < w.pts.length; i++) { const q = toLine(x, y, w.pts[i - 1], w.pts[i]); if (!top || q[0] < top[0]) top = q; }
    const [far, X, Y] = top;
    return far < 26 && X > 8 && X < W - 8 && Y > 8 && Math.hypot(X - CART[0], Y - CART[1]) > 46 && !b.built.some((o) => Math.hypot(o.x - X, o.y - Y) < 24) ? [X, Y] : null;
  };
  b.build = (kind, x, y) => {
    const at = b.site(x, y);
    if (!at || b.rubble < COST[kind] || b.over) return false;
    b.rubble -= COST[kind]; b.built.push({ kind, x: at[0], y: at[1], hp: kind === 'wall' ? 5 : 1, shake: 0 }); tell('build', ...at, kind);
    return true;
  };
  b.saved = () => b.cart.length + b.drops.length + b.walkers.filter((w) => w.carry && !w.dead).length;
  b.step = (dt) => {
    if (b.over) return;
    b.t += dt; b.cool = Math.max(0, b.cool - dt);
    while (b.next < m.list.length && m.list[b.next].t <= b.t) {
      const g = m.list[b.next++], w = { ...g, hp: KIND[g.kind].hp, s: 0, out: false, carry: null, age: 0, hit: 0, stun: 0 };
      if (g.wave !== b.wave) { b.wave = g.wave; tell('wave', W / 2, 200, g.wave); }
      place(w); b.walkers.push(w);
    }
    for (const q of b.rocks) if ((q.t += dt) >= q.d) { q.done = true; tell('land', q.x, q.y, hurt(q.x, q.y, 10, 1)); }
    b.rocks = b.rocks.filter((q) => !q.done);
    for (const d of b.drops) d.age += dt;
    for (const w of b.walkers) {
      const k = KIND[w.kind], way = m.ways[w.way];
      w.hit = Math.max(0, w.hit - dt); w.stun = Math.max(0, w.stun - dt); w.pound = false;
      if (w.dead || w.stun) continue;
      const ahead = spot(way, w.s + (w.out ? -9 : 9));
      const wall = b.built.find((q) => q.hp > 0 && Math.hypot(q.x - ahead[0], q.y - ahead[1]) < (q.kind === 'wall' ? 12 : 9));
      if (wall?.kind === 'charge') { boom(wall); continue; }
      if (wall && w.kind === 'lava') { wall.hp = 0; tell('melt', wall.x, wall.y); }
      else if (wall) { w.age += dt; w.pound = true; wall.hp -= dt * k.size; wall.shake = 0.1; if (wall.hp <= 0) tell('broke', wall.x, wall.y); continue; }
      w.age += dt; w.s += k.v * dt * (w.out ? -(w.carry ? 0.82 : 1.1) : 1); place(w);
      if (!w.carry) {
        const d = b.drops.find((o) => o.age > 0.5 && Math.hypot(o.x - w.x, o.y - w.y) < 13);
        if (d) { b.drops.splice(b.drops.indexOf(d), 1); w.carry = d.item; w.out = true; tell('take', w.x, w.y, d.item); continue; }
      }
      if (!w.out && w.s >= way.len) { w.out = true; if (b.cart.length) { w.carry = b.cart.pop(); tell('grab', w.x, w.y, w.carry); } }
      else if (w.out && w.s <= 0) { w.dead = true; if (w.carry) { b.lost++; tell('gone', w.x, w.y, w.carry); w.carry = null; } }
    }
    b.walkers = b.walkers.filter((w) => !w.dead); b.built = b.built.filter((q) => q.hp > 0);
    if (b.t >= TIME || (b.next === m.list.length && !b.walkers.length)) { b.over = true; tell('over', 0, 0, b.saved()); }
  };
  return b;
}

// ---- The picture ----
// Paths run on to the edge of the screen, whatever its shape
const beyond = (pts) => { const [a, b] = pts, far = 600; return [[a[0] + Math.sign(a[0] - b[0]) * far, a[1] + Math.sign(a[1] - b[1]) * far], ...pts.slice(1)]; };
function paintCave(m, day, z) {
  const { x: X, y: Y } = z, ways = m.ways.map((w) => beyond(w.pts)), n = z.W * z.H, field = new Float32Array(n);
  for (let j = 0; j < z.H; j++) for (let i = 0; i < z.W; i++) {
    const x = i - X, y = j - Y;
    let d = Math.hypot(x - CART[0], (y - CART[1]) * 1.3) - 34;
    for (const w of ways) for (let k = 1; k < w.length; k++) d = Math.min(d, toLine(x, y, w[k - 1], w[k])[0]);
    field[j * z.W + i] = d - LANE + (noise(x / 9, y / 9, 4) - 0.5) * 7 + (hash(i >> 1, j >> 1, 2) - 0.5) * 1.6;
  }
  const at = (i, j) => (i < 0 || j < 0 || i >= z.W || j >= z.H ? 99 : field[j * z.W + i]), wall = (i, j) => at(i, j) > 0;
  return paint(z.W, z.H, (p) => {
    p.rock(0, 0, z.W, z.H, { s: 19, seed: 21 + m.look, k: 0.35, ax: 1.4, tilt: 0.7, bev: 3.4, mask: (i, j) => wall(i, j) });
    // Trodden earth, with a worn line down the middle of every path
    for (let j = 0; j < z.H; j++) for (let i = 0; i < z.W; i++) if (!wall(i, j)) {
      const d = at(i, j), a = noise(i / 7, j / 6, 9), g = hash(i, j, 3);
      p.set(i, j, 'sand', (a - 0.5) * 0.5, 0, -0.55 + (a - 0.5) * 1.5 + (d < -11 ? 0.5 : 0) + (g > 0.94 ? 0.9 : g < 0.07 ? -1.1 : 0));
      let up = 0;
      while (up < 11 && !wall(i, j - up)) up++;
      if (up < 11) p.dark(i, j, 0.34 + up * 0.055); else if (d > -3) p.dark(i, j, 0.72);
    }
    for (let j = 0; j < z.H; j++) for (let i = 0; i < z.W; i++) if (wall(i, j)) {
      const d = at(i, j), lip = !wall(i, j + 1) || !wall(i, j + 2);
      if (!wall(i, j + 1) || !wall(i + 1, j) || !wall(i - 1, j) || !wall(i, j - 1)) p.set(i, j, 'rock', 0, 0, -9);
      else if (d < 3 && !lip) p.set(i, j, 'rock', -0.2, -0.7, 1.4);
      else p.dark(i, j, Math.max(0.34, 1 - Math.max(0, d - 4) / 46)); // the rock goes quiet away from the paths
    }
    const r = dice(day, 'pebbles');
    for (let k = 0; k < 90; k++) { const i = Math.floor(r() * z.W), j = Math.floor(r() * z.H), q = 1 + r() * 1.7, d = at(i, j); if (d < -4 && d > -15) P.boulder(p, i, j, q, k); }
    // The cart stands on a short length of track
    P.rail(p, X + CART[0] - 45, X + CART[0] + 45, Y + CART[1] + 11);
    for (const s of [-1, 1]) { const x = X + CART[0] + s * 48 - 4; p.plank(x, Y + CART[1] - 2, 8, 20, { vert: true, seed: 5 + s, k: 0.4 }); p.plate(x, Y + CART[1] + 2, 8, 4, { k: 0.3 }); }
    // The guard's ledge: a stack of rock with a timber deck and a lantern each side
    const lx = X + m.ledge[0], ly = Y + m.ledge[1];
    for (const [a, b, q, sd] of [[0, 22, 13, 4], [-21, 17, 12, 2], [21, 17, 12, 3], [-10, 10, 11, 5], [11, 10, 11, 6]]) P.boulder(p, lx + a, ly + b, q, sd);
    p.drop(lx - 31, ly - 4, 62, 8, 5); p.plank(lx - 32, ly - 5, 64, 10, { seed: 8, k: 0.6 });
    for (const s of [-29, 23]) { p.plate(lx + s, ly - 6, 7, 12, { k: 0.3 }); p.rivet(lx + s + 2, ly - 3); }
    for (const s of [-1, 1]) { p.plank(lx + s * 29 - 2, ly - 32, 4, 28, { vert: true, seed: 9 + s, k: 0.2 }); P.lamp(p, lx + s * 29, ly - 42, 0.7); }
    p.light(lx, ly - 24, 46, 0.55, 150); p.light(X + CART[0], Y + CART[1] - 16, 40, 0.95, 150);
    // A lantern wherever a path turns
    m.ways.forEach((w, k) => w.pts.slice(1, -1).forEach(([a, b], i) => { if ((i + k) % 2 === 0) p.light(X + a, Y + b, 34, 0.75, 105); }));
    // The paths come in out of the dark
    for (let j = 0; j < z.H; j++) for (let i = 0; i < z.W; i++) { const o = Math.max(-(i - X) - 2, i - X - W - 2, 0); if (o) p.dark(i, j, Math.max(0.25, 1 - o / 60)); }
  }, { rock: LAYER_ROCK[m.look], amb: 0.33 });
}

export default {
  id: 'golem', name: 'Golem Watch', say: 'Guard the full cart', live: true, top: LOAD,
  rules: `Thieves are after the ${LOAD} finds in your cart. Tap to throw a stone, a little ahead of them. A crushed golem drops what it took, but the next one can pick it up.`,
  more: 'Rubble buys walls and charges for the paths. Lava golems burn through walls. What has not left the cave at the end is saved.',
  goals: () => ['5 saved', '9 saved', `All ${LOAD}`],
  scoreSays: (n) => (n === LOAD ? `all ${LOAD} saved` : `${n} of ${LOAD} saved`),
  tint: (day) => LAYER_ROCK[make(day).look],
  start(day, api, z) {
    const m = make(day), fx = sparks(api.still), stone = paint(16, 16, (p) => { P.boulder(p, 8, 8, 5.2, 4); p.light(3, 0, 12, 1.4, 40); }, { clear: true, rock: LAYER_ROCK[1], amb: 0.5 });
    const scene = paintCave(m, day, z), carts = {};
    const cartArt = (n) => (carts[n] ||= paint(70, 66, (p) => { P.cart(p, 7, 62, n ? ['gem_ruby', 'gem_emerald', 'ore_gold', 'gem_diamond'] : [], n / 6); p.light(35, 0, 34, 1.3, 100); }, { clear: true, amb: 0.42 }));
    const wall = paint(46, 32, (p) => { for (const [x, y, q, s] of [[10, 22, 8, 1], [35, 22, 8, 2], [23, 23, 9, 3], [16, 12, 7, 4], [30, 12, 7, 5]]) P.boulder(p, x, y, q, s); p.light(8, 0, 24, 1.3, 80); }, { clear: true, rock: LAYER_ROCK[1], amb: 0.45 });
    let t = 0, bonk = 0, hand = '', last = '', banner = null;
    const chips = (n) => ({ cols: ['#c0b098', '#7a6a5c', '#4c4038'], v: n, size: 3 });
    const TELL = {
      throw: () => { api.snd('swing'); bonk = 1; },
      land: (x, y, n) => { fx.burst(x, y, 12, chips(90)); fx.shake(n ? 4 : 2); api.snd('place'); },
      crush: (x, y, w) => {
        const k = KIND[w.kind];
        fx.burst(x, y - 14 * k.size, 30, { cols: GOLEMS[w.kind].dust, v: 140, size: 4 }); fx.word(x, y - 34 * k.size, w.carry ? 'Dropped it!' : `+${k.pay} rubble`, w.carry ? '#a8ffb8' : '#e8dcc4');
        api.snd('crack', 0.02, Math.ceil(k.size * 2));
      },
      grab: (x, y) => { fx.word(x, y - 36, 'Stolen!', '#ff9a8a'); api.snd('lost'); },
      take: (x, y) => { fx.word(x, y - 36, 'Picked it up!', '#ff9a8a'); api.snd('nudge'); },
      gone: (x, y) => { fx.word(clamp(x, 40, W - 40), Math.max(y, 34), 'Lost one', '#ff7a6a'); fx.shake(7); api.snd('lost'); },
      boom: (x, y) => { fx.burst(x, y, 60, { v: 210, size: 4 }); fx.shake(13); api.snd('blastBoom'); },
      melt: (x, y) => { fx.burst(x, y - 8, 30, { v: 110 }); fx.word(x, y - 24, 'Melted!', '#ffb04a'); api.snd('fuse'); },
      broke: (x, y) => { fx.burst(x, y - 8, 24, chips(100)); api.snd('crack', 0, 2); },
      build: (x, y) => { fx.burst(x, y, 10, chips(60)); api.snd('chestLand'); },
      wave: (x, y, n) => { banner = { s: n === WAVES ? 'Last wave' : `Wave ${n}`, t: 0 }; api.snd('notice'); },
      over: (x, y, n) => {
        const st = starsFor(n), need = [5, 9, LOAD][st];
        api.snd(st ? 'mined' : 'caveIn');
        api.end({ score: n, stars: st, big: n === LOAD ? 'Not one lost!' : `${n} of ${LOAD} saved`, note: `${b.crushed} golem${b.crushed === 1 ? '' : 's'} crushed.${st < 3 ? ` Save ${need === LOAD ? `all ${LOAD}` : need} for ${['one star', 'two stars', 'three stars'][st]}.` : ''}` }, 900);
      },
    };
    const b = battle(m, (what, ...more) => TELL[what]?.(...more));
    const tools = () => {
      const id = `${Math.min(b.rubble, 6)}/${hand}`;
      if (last === id) return;
      last = id;
      api.tools([['wall', 'Wall', wall], ['charge', 'Charge', 'icon_blast']].map(([k, name, art]) => ({ name: hand === k ? 'Tap a path' : name, art, cost: hand === k ? '' : COST[k], on: hand === k, off: b.rubble < COST[k], act: () => hold(k) })));
    };
    const hold = (k) => {
      if (b.over) return;
      if (b.rubble < COST[k]) { api.snd('nudge'); fx.word(W / 2, H - 14, 'Crush golems for rubble', '#ffb0a0'); return; }
      hand = hand === k ? '' : k; tools();
    };
    const hud = () => api.hud([['hud_cart', `${b.cart.length + b.drops.length}`, 'safe'], [stone, b.rubble, 'rubble'], ['', Math.max(0, Math.ceil(TIME - b.t)), 'seconds']]);
    hud(); tools();
    return {
      battle: b, plan: m,
      // For its tile: the first thieves on their way past the ledge
      preview() {
        for (let i = 0; i < 240; i++) b.step(1 / 30);
        banner = null;
        const near = b.walkers.slice().sort((p, q) => Math.hypot(p.x - m.ledge[0], p.y - m.ledge[1]) - Math.hypot(q.x - m.ledge[0], q.y - m.ledge[1]))[0];
        return [(m.ledge[0] * 1.2 + near.x * 0.8) / 2, (m.ledge[1] - 20 + near.y) / 2];
      },
      down(x, y) {
        if (!hand) { b.throwAt(clamp(x, 0, W), clamp(y, 0, H)); return; }
        if (b.build(hand, x, y)) hand = '';
        else { fx.word(x, y, 'Put it on a clear path', '#ffb0a0'); api.snd('nudge'); }
        tools();
      },
      frame(c, dt) {
        t += dt; fx.step(dt); bonk *= Math.exp(-dt * 6); b.step(dt);
        if (dt) { tools(); hud(); }
        const [ox, oy] = fx.off, [lx, ly] = m.ledge, B = GOLEM_BOX;
        c.drawImage(scene, ox, oy);
        c.save(); c.translate(z.x + ox, z.y + oy);
        if (hand) for (const w of m.ways) for (let s = 30; s < w.len - 40; s += 10) { const [x, y] = spot(w, s); c.fillStyle = Math.floor(s / 10 + t * 5) % 3 ? 'rgba(255, 212, 96, 0.45)' : '#ffd460'; c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); }
        for (const q of b.rocks) {
          const r = 4 + Math.round(4 * (1 - q.t / q.d)), x = Math.round(q.x), y = Math.round(q.y);
          c.fillStyle = 'rgba(12, 7, 9, 0.5)'; c.fillRect(x - r, y - 2, r * 2, 4);
          c.fillStyle = '#ffd460'; for (const [a, e] of [[-11, -7], [11, -7], [-11, 7], [11, 7]]) { c.fillRect(x + a - (a > 0 ? 3 : 0), y + e, 4, 1); c.fillRect(x + a, y + e - (e > 0 ? 3 : 0), 1, 4); }
        }
        // Everything standing on the ground, furthest first
        const all = [[CART[1] + 8, () => c.drawImage(cartArt(Math.ceil((b.cart.length / LOAD) * 6)), CART[0] - 35, CART[1] - 51)]];
        for (const d of b.drops) all.push([d.y - 4, () => {
          const y = Math.round(d.y - 14 - Math.abs(Math.sin(Math.min(d.age, 0.5) * TAU)) * 8), x = Math.round(d.x), g = Math.floor(t * 4) % 4;
          c.fillStyle = 'rgba(12, 7, 9, 0.45)'; c.fillRect(x - 8, Math.round(d.y) + 3, 16, 3);
          c.drawImage(pic(d.item, 20), x - 10, y);
          c.fillStyle = '#fff6d8'; const [a, e] = [[-9, 2], [8, 6], [-5, 14], [6, -1]][g]; c.fillRect(x + a - 1, y + e, 3, 1); c.fillRect(x + a, y + e - 1, 1, 3);
        }]);
        for (const q of b.built) all.push([q.y + 2, () => {
          const x = Math.round(q.x), y = Math.round(q.y);
          if (q.kind === 'wall') c.drawImage(q.hp < 2.5 ? toned(wall, 0.7) : wall, x - 23 + (q.shake > 0 ? Math.round(Math.sin(t * 60)) : 0), y - 22);
          else c.drawImage(pic('icon_blast', 32), x - 16, y - 22);
          q.shake = 0;
        }]);
        for (const w of b.walkers) all.push([w.y, () => {
          const k = KIND[w.kind], s = k.size, pace = Math.floor(w.age * (w.pound ? 6 : k.v / 7)) % 2, f = golem(w.kind, w.pound ? 'pound' : w.carry ? 'carry' : 'walk', pace), x = Math.round(w.x), y = Math.round(w.y);
          c.fillStyle = 'rgba(12, 7, 9, 0.45)'; c.fillRect(Math.round(x - 14 * s), y - 2, Math.round(28 * s), 4); c.fillRect(Math.round(x - 11 * s), y + 2, Math.round(22 * s), 1);
          if (w.carry) c.drawImage(pic(w.carry, 20), x - 10, y - Math.round(43 * s) - 10 - pace);
          c.drawImage(w.hit ? toned(f, 9) : f, x - B / 2, y - B + 4);
          if (k.hp > 1 && w.hp < k.hp) for (let i = 0; i < k.hp; i++) { const a = x - Math.round(k.hp * 2.5) + i * 5, e = y - Math.round((w.carry ? 56 : 41) * s); c.fillStyle = '#160a09'; c.fillRect(a, e, 6, 5); c.fillStyle = i < w.hp ? GOLEMS[w.kind].eye : '#4a3a35'; c.fillRect(a + 1, e + 1, 4, 3); }
        }]);
        all.sort((p, q) => p[0] - q[0]).forEach(([, draw]) => draw());
        const ready = !b.cool && !b.over;
        c.drawImage(golem('guard', ready || bonk > 0.5 ? 'throw' : 'walk', bonk > 0.75 ? 1 : 0), lx - B / 2, ly - B - 1 + Math.round(bonk * 2));
        if (ready) c.drawImage(stone, lx - 29, ly - 78 + Math.round(Math.sin(t * 5)));
        for (const q of b.rocks) {
          const e = q.t / q.d, x = lx - 20 + (q.x - lx + 20) * e, y = ly - 66 + (q.y - ly + 66) * e - Math.sin(e * Math.PI) * 30;
          c.save(); c.translate(Math.round(x), Math.round(y)); c.rotate((Math.floor(e * 8) * Math.PI) / 2); c.drawImage(stone, -8, -8); c.restore();
        }
        fx.draw(c);
        if (banner && (banner.t += dt) < 1.6) say(c, banner.s, W / 2, 204, '#ffe08a', true);
        c.restore();
      },
    };
  },
};
