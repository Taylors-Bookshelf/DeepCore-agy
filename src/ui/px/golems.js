// Stone golems for Golem Watch: hewn blocks with bevelled edges, a gem or a fire inside, and the old guard on the ledge.
import { LAYER_ROCK, Px, S, hash, noise } from './engine.js';
import * as P from './parts.js';

// A hewn block with knocked-off corners, lit like everything else
function hewn(p, x, y, w, h, { k = 0, cut = 2, seed = 1 } = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = Math.min(i, w - 1 - i), b = Math.min(j, h - 1 - j), c = cut + (hash(i < w / 2 ? 0 : 1, j < h / 2 ? 0 : 1, seed) > 0.6 ? 1 : 0);
    if (a + b < c) continue;
    if (a === 0 || b === 0 || a + b === c) { p.set(x + i, y + j, 'rock', 0, 0, -9); continue; }
    const nx = i < 3 ? -0.8 : i > w - 4 ? 0.8 : 0, ny = j < 3 ? -0.9 : j > h - 4 ? 0.8 : 0, n = noise((x + i) / 2.4, (y + j) / 2.4, seed);
    p.set(x + i, y + j, 'rock', nx, ny, k + (j === 1 ? 0.8 : 0) + (n > 0.78 ? -1.1 : n < 0.2 ? 0.6 : 0));
  }
}
// ramp: which rock. size, gem and eyes tell them apart at a glance
export const GOLEMS = {
  ruby: { ramp: 3, gem: 'gem_ruby', size: 0.92, eye: '#ff9aa8', dust: ['#a28676', '#624d47', '#ff5a6e'] },
  emerald: { ramp: 2, gem: 'gem_emerald', size: 1.08, eye: '#a8ffb8', dust: ['#7b939b', '#3f5462', '#4fd87a'] },
  lava: { ramp: 4, gem: '', size: 1.04, eye: '#fff3b0', dust: ['#73291a', '#341210', '#ffb52e'] },
  diamond: { ramp: 6, gem: 'gem_diamond', size: 1.42, eye: '#d8fbff', dust: ['#927087', '#523a53', '#8fe4ff'] },
  guard: { ramp: 1, gem: '', size: 1.42, eye: '#ffe08a', dust: ['#978c78', '#565049', '#8fb544'] },
};
export const GOLEM_BOX = 80; // each picture is this big, feet at the bottom middle, 4 up
const art = new Map();
// pose: walk, carry (arms up), pound (one arm up), throw (arm back). step: 0 or 1
export function golem(kind, pose = 'walk', step = 0) {
  const id = `${kind}/${pose}/${step}`;
  if (art.has(id)) return art.get(id);
  const { ramp, gem, size: s, eye } = GOLEMS[kind], B = GOLEM_BOX, p = new Px(B, B, { clear: true, rock: LAYER_ROCK[ramp], amb: 0.4 });
  const cx = B / 2, foot = B - 4, seed = ramp * 5 + 1, up = pose === 'carry', q = (x, y, w, h, o = {}) => hewn(p, cx + x * s, foot + y * s, w * s, h * s, { seed: seed + Math.round(x), ...o });
  const lift = step ? 2 : 0, drop = step ? 0 : 2, bob = pose === 'walk' || up ? step : 0;
  // Far to near: legs, arms behind, body, head, arms in front
  q(-9, -9 - lift, 8, 9.5, { k: -0.5 }); q(1.5, -9 - drop, 8, 9.5, { k: -0.5 });
  const armUp = (x) => { q(x, -36 - bob, 8, 15, { k: 0.3 }); q(x - 0.5, -43 - bob, 9, 9, { k: 0.8 }); };
  const armDown = (x, swing) => { q(x, -21 + bob, 8, 9, { k: -0.2 }); q(x - 0.8, -14 + bob + swing, 9.6, 10, { k: 0.5 }); };
  const left = up || (pose === 'pound' && step) || pose === 'throw', right = up || (pose === 'pound' && !step);
  q(-11, -25 + bob, 22, 17, { cut: 3, k: 0.1 });
  q(-6, -10 + bob, 12, 4, { k: -1.2, cut: 1 });
  if (left) armUp(-19); else armDown(-18.5, step ? 1 : -1);
  if (right) armUp(11); else armDown(10.5, step ? -1 : 1);
  q(-18.5, -28 + bob, 11, 10, { cut: 3, k: 0.7 }); q(7.5, -28 + bob, 11, 10, { cut: 3, k: 0.7 });
  q(-6.5, -35 + bob, 13, 11, { cut: 2, k: 0.5 });
  // A heavy brow with the eyes glowing out of its shadow
  const ey = Math.round(foot + (-29.5 + bob) * s), ew = Math.max(2, Math.round(2.4 * s)), eh = Math.max(1, Math.round(1.5 * s)), wide = Math.round(4.8 * s);
  for (let x = -wide; x <= wide; x++) for (let y = -1; y <= eh; y++) p.set(cx + x, ey + y, 'rock', 0, 0, -9);
  for (const x of [-Math.round(1.4 * s) - ew, Math.round(1.4 * s)]) for (let i = 0; i < ew; i++) for (let j = 0; j < eh; j++) p.col(cx + x + i, ey + j, eye);
  if (gem) {
    const g = Math.round(13 * s), f = 32 / g, gx = Math.round(cx - g / 2), gy = Math.round(foot + (-24 + bob) * s);
    p.spr(S[gem], gx, gy, { f });
    // More of it growing out of the shoulders
    const c = Math.round(8 * s);
    p.spr(S[gem], Math.round(cx - 17 * s), Math.round(foot + (-33 + bob) * s), { f: 32 / c }); if (s > 1) p.spr(S[gem], Math.round(cx + 10 * s), Math.round(foot + (-33 + bob) * s), { f: 32 / c });
  }
  if (kind === 'lava') {
    const crack = (x, y, path) => path.forEach(([a, b], i) => { const X = Math.round(cx + (x + a) * s), Y = Math.round(foot + (y + b + bob) * s); p.col(X, Y, '#ffe070'); p.col(X + 1, Y, i % 2 ? '#ff9a2a' : '#ffc040'); p.col(X, Y + 1, '#e8541c'); });
    crack(-6, -23, [[0, 0], [1, 1], [1, 2], [2, 3], [3, 4], [3, 5], [4, 6], [6, 6], [7, 5], [8, 4]]); crack(1, -17, [[0, 0], [0, 1], [-1, 2], [-1, 3], [0, 4]]); crack(6, -22, [[0, 0], [1, 1], [1, 2]]);
    if (!left) crack(-15, -12, [[0, 0], [1, 1], [1, 2], [2, 3]]); if (!right) crack(13, -12, [[0, 0], [-1, 1], [0, 2], [-1, 3]]);
    crack(-15, -26, [[0, 0], [1, 1], [2, 1], [3, 2]]); crack(10, -26, [[0, 1], [1, 1], [2, 0], [3, 1]]);
  }
  if (kind === 'guard') {
    P.moss(p, Math.round(cx - 17 * s), Math.round(foot - 27 * s), Math.round(9 * s), 3); P.moss(p, Math.round(cx + 8 * s), Math.round(foot - 27 * s), Math.round(9 * s), 5); P.moss(p, Math.round(cx - 6 * s), Math.round(foot - 34 * s), Math.round(12 * s), 8);
    p.spr(S.hud_star, cx - 9, Math.round(foot - 24 * s), { f: 32 / 18 });
  }
  p.light(cx - 18, 2, 30, 1.25, 120); p.light(cx + 24, B - 30, 24, 0.45, 60);
  const cv = p.render();
  art.set(id, cv);
  return cv;
}
