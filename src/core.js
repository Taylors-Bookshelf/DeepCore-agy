// Pure game rules: 8x8 bitboard solver, piece dealer, v3.0.1 All-Clear planning setups, and move ranker.
// Zero DOM dependencies, zero global leaks — runs identically in browser and Node.
import { BASE_MATS, ORES, SPECIAL_MIX, SPECIAL_RATE, tierOf } from './data.js';

export const N = 8;
export const NB = 8;

export const SHAPE_STRS = [
  '#', '##', '#/#', '###', '#/#/#', '####', '#/#/#/#', '#####', '#/#/#/#/#',
  '##/##', '###/###/###', '###/###', '##/##/##',
  '#./##', '.#/##', '##/#.', '##/.#',
  '#../#../###', '..#/..#/###', '###/#../#..', '###/..#/..#',
  '#./#./##', '.#/.#/##', '##/#./#.', '##/.#/.#',
  '###/#..', '###/..#', '#../###', '..#/###',
  '###/.#.', '.#./###', '#./##/#.', '.#/##/.#',
  '##./.##', '.##/##.', '#./##/.#', '.#/##/#.',
  '#./.#', '.#/#.',
  '#../.#./..#', '..#/.#./#..',
];

export function pc(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
}

export const ROWM = [0, 1, 2, 3].map((r) => ((0xFF << (r * 8)) >>> 0));
export const COLM = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => ((0x01010101 << c) >>> 0));

export function bitOf(r, c) {
  return r < 4 ? [((1 << (r * 8 + c)) >>> 0), 0] : [0, ((1 << ((r - 4) * 8 + c)) >>> 0)];
}

export function getBit(lo, hi, r, c) {
  return r < 4 ? (lo >>> (r * 8 + c)) & 1 : (hi >>> ((r - 4) * 8 + c)) & 1;
}

export const SHAPES = SHAPE_STRS.map((str, id) => {
  const cells = [];
  str.split('/').forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
  let h = 0, w = 0;
  cells.forEach(([r, c]) => { h = Math.max(h, r + 1); w = Math.max(w, c + 1); });
  const key = cells.map(([r, c]) => `${r},${c}`).sort().join(';');
  const inS = new Set(cells.map(([r, c]) => `${r},${c}`));
  const pl = [];
  for (let r0 = 0; r0 <= NB - h; r0++) {
    for (let c0 = 0; c0 <= NB - w; c0++) {
      let lo = 0, hi = 0, nlo = 0, nhi = 0, border = 0, nbN = 0;
      const seen = new Set();
      cells.forEach(([r, c]) => {
        const [a, b] = bitOf(r0 + r, c0 + c);
        lo |= a;
        hi |= b;
      });
      cells.forEach(([r, c]) => {
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
          const R = r0 + r + dr;
          const C = c0 + c + dc;
          if (inS.has(`${r + dr},${c + dc}`)) return;
          if (R < 0 || C < 0 || R >= NB || C >= NB) { border++; return; }
          const k = R * 8 + C;
          if (seen.has(k)) return;
          seen.add(k);
          nbN++;
          const [a, b] = bitOf(R, C);
          nlo |= a;
          nhi |= b;
        });
      });
      pl.push({ lo: lo >>> 0, hi: hi >>> 0, nlo: nlo >>> 0, nhi: nhi >>> 0, border, nbN, r0, c0 });
    }
  }
  const unusual = cells.length >= 4 && h > 1 && w > 1 && cells.length !== h * w;
  return { id, cells, h, w, n: cells.length, key, pl, unusual };
});

export const SHAPE_BY_KEY = {};
SHAPES.forEach((s) => { SHAPE_BY_KEY[s.key] = s; });

// The same shape turned 90 degrees clockwise. SHAPES holds every orientation, so this always exists.
function rotateCells(cells, h) {
  return cells.map(([r, c]) => [c, h - 1 - r]);
}
const cellKey = (cells) => cells.map(([r, c]) => `${r},${c}`).sort().join(';');
export const ROTATED_SID = SHAPES.map((s) => SHAPE_BY_KEY[cellKey(rotateCells(s.cells, s.h))].id);

// The piece turned 90 degrees clockwise, each ore travelling with its own block.
export function rotatedPiece(p) {
  const shape = SHAPES[ROTATED_SID[p.sid]];
  const matAt = new Map(rotateCells(p.cells, p.h).map(([r, c], k) => [`${r},${c}`, p.mats[k]]));
  return {
    ...p,
    sid: shape.id,
    cells: shape.cells,
    h: shape.h,
    w: shape.w,
    mats: shape.cells.map(([r, c]) => matAt.get(`${r},${c}`)),
  };
}

export const CHECK3 = SHAPES.filter((s) => ['###', '#/#/#', '#./##', '##/##'].includes(SHAPE_STRS[s.id]));
const CHECK3_AT = CHECK3.flatMap((s) => s.pl);

// Drop a shape's bits on the board and clear what fills up. The answer lands in outLo, outHi and outLines,
// so the solver below can ask a hundred thousand times without leaving anything behind to tidy up
let outLo = 0, outHi = 0, outLines = 0;
function settle(lo, hi) {
  let cl = 0, ch = 0, lines = 0;
  // Columns: a bit survives the folding only if all eight rows have it
  let full = lo & hi;
  full &= full >>> 16;
  full = full & (full >>> 8) & 0xFF;
  if (full) { cl = ch = Math.imul(full, 0x01010101); lines = pc(full); }
  for (let m = 0xFF, r = 0; r < 4; r++, m <<= 8) {
    if ((lo & m) === m) { cl |= m; lines++; }
    if ((hi & m) === m) { ch |= m; lines++; }
  }
  outLo = lo & ~cl; outHi = hi & ~ch; outLines = lines;
}
export function applyMove(lo, hi, mlo, mhi) {
  settle(lo | mlo, hi | mhi);
  return [outLo >>> 0, outHi >>> 0, outLines];
}

// Empty squares shut in on all four sides. The whole board is shifted one step each way and compared at once,
// because the dealer asks this many thousands of times per piece
export function countHoles(lo, hi) {
  const a = ~lo & ((lo << 8) | 0xFF) & ((lo >>> 8) | (hi << 24)) & ((lo << 1) | 0x01010101) & ((lo >>> 1) | 0x80808080);
  const b = ~hi & ((hi << 8) | (lo >>> 24)) & ((hi >>> 8) | 0xFF000000) & ((hi << 1) | 0x01010101) & ((hi >>> 1) | 0x80808080);
  return (a ? pc(a) : 0) + (b ? pc(b) : 0);
}

export const hasLockedHole = (lo, hi) => countHoles(lo, hi) > 0;

export function healthy(lo, hi, baseHoles) {
  if (countHoles(lo, hi) > baseHoles) return false;
  for (let i = 0; i < CHECK3_AT.length; i++) if (!(lo & CHECK3_AT[i].lo) && !(hi & CHECK3_AT[i].hi)) return true;
  return false;
}

// Every shape's spots as plain numbers, two per spot, and one set of scratch lists for each step of the search
const SPOTS = SHAPES.map((s) => Int32Array.from(s.pl.flatMap((p) => [p.lo | 0, p.hi | 0])));
const bench = [];

// How many ways the pieces in `set` can all be placed, in any order
export function solveCount(lo, hi, set, cap, budget, needHealthy, ordered, late = -1) {
  let count = 0, nodes = 0, maxLines = 0, allClear = false;
  const baseHoles = needHealthy ? countHoles(lo, hi) : 0;
  const done = (a, b, lines) => {
    if (needHealthy && (a !== 0 || b !== 0) && !healthy(a, b, baseHoles)) return;
    count++;
    if (lines > maxLines) maxLines = lines;
  };
  const rec = (lo2, hi2, rem, lines, top) => {
    const n = rem.length;
    if (!n) { done(lo2, hi2, lines); return; }
    for (let i = 0; i < n; i++) {
      const id = rem[i];
      if (top && i === late) continue;
      let again = false;
      for (let j = 0; j < i; j++) if (rem[j] === id && !(top && j === late)) again = true;
      if (again) continue;
      const rest = n > 1 ? rem.filter((_, j) => j !== i) : null, spots = SPOTS[id];
      if (!ordered) {
        for (let k = 0; k < spots.length; k += 2) {
          if ((lo2 & spots[k]) || (hi2 & spots[k + 1])) continue;
          if (++nodes > budget) return;
          settle(lo2 | spots[k], hi2 | spots[k + 1]);
          if (outLo === 0 && outHi === 0) allClear = true;
          if (rest) rec(outLo, outHi, rest, lines + outLines, false); else done(outLo, outHi, lines + outLines);
          if (nodes > budget || count >= cap) return;
        }
        continue;
      }
      // Ordered: the spots that clear the most lines are followed first
      const B = bench[n] || (bench[n] = { lo: new Int32Array(64), hi: new Int32Array(64), lines: new Int32Array(64) });
      let m = 0, most = 0;
      for (let k = 0; k < spots.length; k += 2) {
        if ((lo2 & spots[k]) || (hi2 & spots[k + 1])) continue;
        if (++nodes > budget) return;
        settle(lo2 | spots[k], hi2 | spots[k + 1]);
        if (outLo === 0 && outHi === 0) allClear = true;
        B.lo[m] = outLo; B.hi[m] = outHi; B.lines[m++] = outLines;
        if (outLines > most) most = outLines;
      }
      for (let l = most; l >= 0; l--) for (let k = 0; k < m; k++) {
        if (B.lines[k] !== l) continue;
        if (rest) rec(B.lo[k], B.hi[k], rest, lines + l, false); else done(B.lo[k], B.hi[k], lines + l);
        if (nodes > budget || count >= cap) return;
      }
    }
  };
  rec(lo | 0, hi | 0, set.map((s) => s.id), 0, late >= 0);
  return { count, exhausted: nodes > budget, maxLines, allClear };
}

export function pocketInfo(lo, hi) {
  const boost = SHAPES.map(() => 1);
  const exact = new Set();
  const seen = new Uint8Array(64);
  for (let r = 0; r < NB; r++) {
    for (let c = 0; c < NB; c++) {
      if (getBit(lo, hi, r, c) || seen[r * 8 + c]) continue;
      const comp = [];
      const st = [[r, c]];
      seen[r * 8 + c] = 1;
      while (st.length) {
        const [a, b] = st.pop();
        comp.push([a, b]);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
          const A = a + dr, B = b + dc;
          if (A < 0 || B < 0 || A >= NB || B >= NB || seen[A * 8 + B] || getBit(lo, hi, A, B)) return;
          seen[A * 8 + B] = 1;
          st.push([A, B]);
        });
      }
      if (comp.length >= 2 && comp.length <= 9) {
        const mr = Math.min(...comp.map((x) => x[0]));
        const mc = Math.min(...comp.map((x) => x[1]));
        const s = SHAPE_BY_KEY[comp.map(([a, b]) => `${a - mr},${b - mc}`).sort().join(';')];
        if (s) {
          exact.add(s.id);
          boost[s.id] *= s.unusual ? 10 : 6;
        }
      }
    }
  }
  SHAPES.forEach((s) => {
    if (s.n < 3 || exact.has(s.id)) return;
    let bestR = 0;
    for (const p of s.pl) {
      if ((lo & p.lo) || (hi & p.hi)) continue;
      const ratio = (p.border + pc(lo & p.nlo) + pc(hi & p.nhi)) / (p.border + p.nbN);
      if (ratio > bestR) bestR = ratio;
    }
    if (bestR >= 0.85) boost[s.id] *= s.unusual ? 3 : 2;
  });
  return { boost, exact };
}

function dihedralKey(cells) {
  const norm = (cs) => {
    const mr = Math.min(...cs.map((x) => x[0]));
    const mc = Math.min(...cs.map((x) => x[1]));
    return cs.map(([r, c]) => `${r - mr},${c - mc}`).sort().join(';');
  };
  const out = [];
  let cur = cells;
  for (let k = 0; k < 4; k++) {
    cur = cur.map(([r, c]) => [c, -r]);
    out.push(norm(cur));
    out.push(norm(cur.map(([r, c]) => [r, -c])));
  }
  return out.sort()[0];
}

export const FAMSIZE = {};
SHAPES.forEach((s) => {
  const k = dihedralKey(s.cells);
  s.fam = k;
  FAMSIZE[k] = (FAMSIZE[k] || 0) + 1;
});

const famBias = (s) => {
  const str = SHAPE_STRS[s.id];
  if (str === '#../#../###' || str === '..#/..#/###' || str === '###/#../#..' || str === '###/..#/..#') return 0.6;
  if (s.cells.length <= 3 && s.h > 1 && s.w > 1 && s.cells.length === s.h && s.cells.length === s.w) return 0.7;
  if (str === '#./.#' || str === '.#/#.') return 0.75;
  return 1;
};

export const FAMW = SHAPES.map((s) => famBias(s) / Math.pow(FAMSIZE[s.fam], 0.7));

export function sizeWeight(s, d) {
  if (s.n === 1) return 0.45 * (1 - d) + 0.08;
  if (s.n === 2) return 0.8 - 0.4 * d;
  if (s.n <= 4) return 1.2 - 0.45 * d;
  if (s.n === 5) return 0.6 + 0.8 * d;
  if (s.n === 6) return 0.3 + 1.0 * d;
  return 0.12 + 1.1 * d;
}

export function pickIdx(ws, rnd = Math.random) {
  const tot = ws.reduce((a, b) => a + b, 0);
  if (tot <= 0) return 0;
  let v = rnd() * tot;
  for (let i = 0; i < ws.length; i++) {
    v -= ws[i];
    if (v <= 0) return i;
  }
  return ws.length - 1;
}

export const TUNE = {
  waysFloor: 8, waysExp: 0.78, assistExp: 1.5, mercy: 1, mercyStart: 0.35,
  acPull: 14, acCells: 22, acTries: 90, acLean: 0.75,
};

export const targetWays = (d) => Math.max(TUNE.waysFloor, Math.pow(400, 1 - d * TUNE.waysExp));
export const assistOf = (d) => Math.pow(1 - d, TUNE.assistExp);

export const BIG_SET = [['###/###/###'], ['###/###', '##/##/##'], ['#####', '#/#/#/#/#']];
export const BIG_IDS = BIG_SET.map((o) => o.map((x) => SHAPE_STRS.indexOf(x)));

export const ROLL = { ways: 4, tries: 22, cap: 900, budget: 24000 };
export const RAMP = { step: 0.02, max: 0.97, wild: 0.08, wildMax: 0.9, awk: 3, wild0: 0.25, graceMul: 0.4, mercy: 0 };

export const rampD = (d, placed, grace, r) =>
  Math.min(Math.max(d, RAMP.max), d + RAMP.step * Math.max(0, placed - Math.round((grace || 0) * ((r && r.graceMul) ?? RAMP.graceMul))));

export const wildOf = (placed, grace, r) =>
  Math.min(RAMP.wildMax, ((r && r.wild0) ?? RAMP.wild0) + RAMP.wild * Math.max(0, placed - Math.round((grace || 0) * ((r && r.graceMul) ?? RAMP.graceMul))));

export function acHoleFit(lo, hi) {
  const R = [], Cl = [];
  for (let a = 0; a < 8; a++) {
    let r = 0, c = 0;
    for (let b = 0; b < 8; b++) { r |= getBit(lo, hi, a, b); c |= getBit(lo, hi, b, a); }
    if (r) R.push(a);
    if (c) Cl.push(a);
  }
  const out = new Set();
  for (const [L, rows] of [[R, true], [Cl, false]]) {
    if (!L.length || L.length > 2) continue;
    let hl = 0, hh = 0;
    for (const a of L) {
      for (let b = 0; b < 8; b++) {
        const r = rows ? a : b, c = rows ? b : a;
        if (!getBit(lo, hi, r, c)) { const [x, y] = bitOf(r, c); hl |= x; hh |= y; }
      }
    }
    SHAPES.forEach((sh) => {
      if (sh.pl.some((pl) => !(pl.lo & ~hl) && !(pl.hi & ~hh))) out.add(sh);
    });
  }
  return [...out];
}

export function acSetup(lo, hi, held, plan, rnd = Math.random) {
  if (!plan || !plan[1]) return null;
  let rs = 0, cs = 0;
  const R = [], Cl = [];
  for (let a = 0; a < 8; a++) {
    let r = 0, c = 0;
    for (let b = 0; b < 8; b++) { r |= getBit(lo, hi, a, b); c |= getBit(lo, hi, b, a); }
    if (r) { rs++; R.push(a); }
    if (c) { cs++; Cl.push(a); }
  }
  if (!rs) return null;
  const holes = (useRows) => {
    let hl = 0, hh = 0;
    for (const a of (useRows ? R : Cl)) {
      for (let b = 0; b < 8; b++) {
        const r = useRows ? a : b, c = useRows ? b : a;
        if (!getBit(lo, hi, r, c)) { const [x, y] = bitOf(r, c); hl |= x; hh |= y; }
      }
    }
    return [hl >>> 0, hh >>> 0];
  };
  const tile = (hl, hh, pcs, limit) => {
    if (!hl && !hh) return 0;
    if (limit <= 0) return Infinity;
    let k = 0;
    while (k < 64 && !(k < 32 ? (hl >>> k) & 1 : (hh >>> (k - 32)) & 1)) k++;
    const [fl, fh] = k < 32 ? [(1 << k) >>> 0, 0] : [0, (1 << (k - 32)) >>> 0];
    let best = Infinity;
    const seen = {};
    for (let i = 0; i < pcs.length; i++) {
      const sh = pcs[i];
      if (seen[sh.id]) continue;
      seen[sh.id] = 1;
      const rest = pcs.slice(0, i).concat(pcs.slice(i + 1));
      for (const pl of sh.pl) {
        if (!((pl.lo & fl) || (pl.hi & fh))) continue;
        if ((pl.lo & ~hl) || (pl.hi & ~hh)) continue;
        const n = 1 + tile((hl & ~pl.lo) >>> 0, (hh & ~pl.hi) >>> 0, rest, Math.min(limit, best) - 1);
        if (n < best) best = n;
      }
    }
    return best;
  };
  const sides = [];
  if (rs <= 2) sides.push(true);
  if (cs <= 2) sides.push(false);
  for (const useRows of rnd() < 0.5 ? sides : sides.reverse()) {
    const [hl, hh] = holes(useRows);
    if (pc(hl) + pc(hh) > 20) continue;
    if (tile(hl, hh, held, plan[1]) < Infinity) continue;
    const order = SHAPES.map((sh) => [rnd(), sh]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    for (const sh of order) {
      const n = tile(hl, hh, held.concat([sh]), plan[1]);
      if (n >= Math.max(2, plan[0]) && n <= plan[1] && tile(hl, hh, held, n) === Infinity) return [sh];
    }
    if (plan[1] >= 3) {
      for (let t = 0; t < 240; t++) {
        const a = order[t % order.length];
        const b = SHAPES[Math.floor(rnd() * SHAPES.length)];
        if (a.n + b.n > pc(hl) + pc(hh)) continue;
        const n = tile(hl, hh, held.concat([a, b]), plan[1]);
        if (n >= Math.max(3, plan[0]) && n <= plan[1] && tile(hl, hh, held.concat([a]), n) === Infinity) return [a, b];
      }
    }
  }
  return null;
}

export function chooseSet(lo, hi, d, opts = {}) {
  const rnd = opts.rnd || Math.random;
  const luck = opts.luck || 0;
  if (opts.tilt) d = d * (1 - 0.4 * opts.tilt);
  const fill = (pc(lo) + pc(hi)) / 64;
  const mercy = TUNE.mercy * Math.max(0, Math.min(1, (fill - TUNE.mercyStart) / 0.3));
  const tilt = opts.tilt || 0;
  const merc = 1 - (1 - mercy) * (1 - tilt);
  const A0 = assistOf(d);
  const A = Math.max(A0 + (1 - A0) * merc, luck ? 0.8 : 0);
  const { boost, exact } = pocketInfo(lo, hi);
  const fits = SHAPES.map((s) => s.pl.some((p) => !(lo & p.lo) && !(hi & p.hi)));
  const ws = SHAPES.map((s, i) => (fits[i] ? sizeWeight(s, d) * FAMW[i] * Math.pow(boost[i], A) : 0));
  const cw = SHAPES.map(() => 0);
  SHAPES.forEach((s, i) => {
    if (!fits[i]) return;
    let bl = 0;
    for (const p of s.pl) {
      if ((lo & p.lo) || (hi & p.hi)) continue;
      const l = applyMove(lo, hi, p.lo, p.hi)[2];
      if (l > bl) bl = l;
    }
    cw[i] = (bl ? bl * bl * 2 : 0) + (exact.has(i) ? 4 : 0);
    if (cw[i]) cw[i] *= (0.5 + sizeWeight(s, d)) * FAMW[i] * 3;
  });
  const hasC = cw.some((x) => x > 0);
  const target = targetWays(d) * (luck ? 3 : 1) * (1 + merc * 3);
  let best = null;
  const sample = () => {
    const out = [], fams = new Set();
    for (let k = 0; k < 3; k++) {
      const base = (hasC && rnd() < A * (k === 0 ? 0.95 : 0.55)) ? cw : ws;
      const w = base.map((x, i) => (fams.has(SHAPES[i].fam) ? x * 0.3 : x));
      const sh = SHAPES[pickIdx(w, rnd)];
      out.push(sh);
      fams.add(sh.fam);
    }
    return out;
  };
  const cells = pc(lo) + pc(hi);
  const acHunt = cells <= TUNE.acCells;
  const acPull = acHunt ? TUNE.acPull : TUNE.acPull * 0.15;
  const tries = (needHealthy, K) => {
    for (let k = 0; k < K; k++) {
      const set = sample();
      const res = solveCount(lo, hi, set, 400, 20000, needHealthy, A > 0.1);
      if (!res.count) continue;
      const cnt = res.exhausted ? Math.max(res.count, 250) : res.count;
      const tight = -Math.abs(Math.log(cnt) - Math.log(target));
      const help = res.maxLines * (luck ? 2.2 : 1.4) + (res.allClear ? (luck ? 16 : 10) : 0)
        + set.filter((s) => exact.has(s.id)).length * 2.5 + (luck && res.maxLines > 0 ? 14 : 0);
      const sc = (1 - A) * tight + A * help + (res.allClear ? acPull : 0) + rnd() * (0.3 + 0.9 * (1 - A));
      if (!best || sc > best.sc) best = { set, sc };
    }
  };
  tries(true, luck ? 60 : (acHunt ? TUNE.acTries : (A > 0.3 ? 36 : 30)));
  if (d > 0.45 && (!best || best.sc < -1)) {
    SHAPES.forEach((s, i) => { if (s.n >= 4) ws[i] *= 1.8; });
    tries(true, 30);
  }
  if (!best) tries(false, 26);
  if (!best) {
    const small = SHAPES.filter((s, i) => fits[i] && s.n <= 3);
    outer: for (const a of small) for (const b of small) for (const c of small) {
      if (solveCount(lo, hi, [a, b, c], 1, 30000, false, false).count) { best = { set: [a, b, c] }; break outer; }
    }
  }
  if (!best) {
    const f = SHAPES.filter((s, i) => fits[i]);
    best = { set: [0, 1, 2].map(() => (f.length ? f[0] : SHAPES[0])) };
  }
  return best.set.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

export function chooseNext(lo, hi, held, d, opts = {}) {
  const rnd = opts.rnd || Math.random;
  const luck = opts.luck || 0;
  if (opts.tilt) d = d * (1 - 0.4 * opts.tilt);
  const fill = (pc(lo) + pc(hi)) / 64;
  const mercy = TUNE.mercy * (opts.mercy ?? 1) * Math.max(0, Math.min(1, (fill - TUNE.mercyStart) / 0.3));
  const tilt = opts.tilt || 0;
  const merc = 1 - (1 - mercy) * (1 - tilt);
  const A0 = assistOf(d);
  const A = Math.max(A0 + (1 - A0) * merc, luck ? 0.8 : 0);
  const { boost, exact } = pocketInfo(lo, hi);
  const fits = SHAPES.map((s) => s.pl.some((p) => !(lo & p.lo) && !(hi & p.hi)));
  const fams = new Set(held.map((s) => s.fam));
  const ws = SHAPES.map((s, i) => (fits[i] ? sizeWeight(s, d) * FAMW[i] * Math.pow(boost[i], A) * (fams.has(s.fam) ? 0.3 : 1) : 0));
  const cw = SHAPES.map(() => 0);
  SHAPES.forEach((s, i) => {
    if (!fits[i]) return;
    let bl = 0;
    for (const p of s.pl) {
      if ((lo & p.lo) || (hi & p.hi)) continue;
      const l = applyMove(lo, hi, p.lo, p.hi)[2];
      if (l > bl) bl = l;
    }
    cw[i] = (bl ? bl * bl * 2 : 0) + (exact.has(i) ? 4 : 0);
    if (cw[i]) cw[i] *= (0.5 + sizeWeight(s, d)) * FAMW[i] * 3 * (fams.has(s.fam) ? 0.3 : 1);
  });
  const hasC = cw.some((x) => x > 0);
  if (opts.acQueue && opts.acQueue.length) {
    const id = opts.acQueue.shift();
    if (fits[id]) return SHAPES[id];
  }
  if (opts.acPlan && opts.acLeft > 0 && held.length) {
    const set = acSetup(lo, hi, held, opts.acPlan, rnd);
    if (set && fits[set[0].id]) {
      if (opts.onAc) opts.onAc(set.slice(1).map((s) => s.id));
      return set[0];
    }
    if (rnd() < TUNE.acLean) {
      const fit = acHoleFit(lo, hi);
      if (fit.length) return fit[Math.floor(rnd() * fit.length)];
    }
  }
  if (opts.wild && rnd() < opts.wild && !opts.big) {
    const room = SHAPES
      .map((s, i) => (fits[i] && s.n >= 3 ? { s, k: s.pl.filter((p) => !(lo & p.lo) && !(hi & p.hi)).length } : null))
      .filter(Boolean)
      .sort((a, b) => a.k - b.k);
    if (room.length) return room[Math.floor(rnd() * Math.min(RAMP.awk, room.length))].s;
  }
  const n = held.length + 1;
  const target = targetWays(d) * Math.pow(ROLL.ways, n - 3) * (luck ? 3 : 1) * (1 + merc * 3);
  const cells = pc(lo) + pc(hi);
  const acHunt = cells <= TUNE.acCells;
  const acPull = acHunt ? TUNE.acPull : TUNE.acPull * 0.15;
  const tried = {};
  let best = null;
  const judge = (sh, needHealthy) => {
    const key = sh.id + (needHealthy ? 'h' : '');
    if (tried[key]) return;
    tried[key] = 1;
    const set = held.concat([sh]);
    const res = solveCount(lo, hi, set, ROLL.cap, ROLL.budget, needHealthy, A > 0.1, held.length ? set.length - 1 : -1);
    if (!res.count) return;
    const cnt = res.exhausted ? Math.max(res.count, ROLL.cap * 0.6) : res.count;
    const tight = -Math.abs(Math.log(cnt) - Math.log(target));
    const help = res.maxLines * (luck ? 2.2 : 1.4) + (res.allClear ? (luck ? 16 : 10) : 0)
      + (exact.has(sh.id) ? 2.5 : 0) + (luck && res.maxLines > 0 ? 14 : 0);
    const sc = (1 - A) * tight + A * help + (res.allClear ? acPull : 0)
      + rnd() * (0.3 + 0.9 * (1 - A)) + (opts.big && BIG_IDS.some((o) => o.includes(sh.id)) ? 50 : 0);
    if (!best || sc > best.sc) best = { sh, sc };
  };
  if (opts.big) {
    BIG_IDS.forEach((o) => {
      const id = o[Math.floor(rnd() * o.length)];
      if (fits[id]) judge(SHAPES[id], true);
    });
  }
  const K = luck ? ROLL.tries + 10 : (acHunt ? ROLL.tries + 14 : ROLL.tries);
  for (let k = 0; k < K; k++) {
    const base = (hasC && rnd() < A * 0.75) ? cw : ws;
    judge(SHAPES[pickIdx(base, rnd)], true);
  }
  if (!best) SHAPES.forEach((s, i) => { if (fits[i]) judge(s, true); });
  if (!best) SHAPES.forEach((s, i) => { if (fits[i]) judge(s, false); });
  if (!best) {
    const f = SHAPES.filter((s, i) => fits[i] && s.n <= 3);
    return f.length ? f[Math.floor(rnd() * f.length)] : (SHAPES.find((s, i) => fits[i]) || SHAPES[0]);
  }
  return best.sh;
}

export function chooseTray(lo, hi, k, d, opts = {}) {
  if (k >= 3) return chooseSet(lo, hi, d, opts);
  const out = [];
  for (let i = 0; i < k; i++) out.push(chooseNext(lo, hi, out, d, opts));
  return out;
}

export function pickWeighted(items, rnd = Math.random) {
  const tot = items.reduce((a, x) => a + x.w, 0);
  if (tot <= 0) return null;
  let v = rnd() * tot;
  for (const x of items) {
    v -= x.w;
    if (v <= 0) return x;
  }
  return items[items.length - 1];
}

export function pickBase(def, rnd = Math.random) {
  return pickWeighted(Object.entries(def.base).map(([k, w]) => ({ k, w })), rnd).k;
}

export function veinCells(s, mats, count, rnd = Math.random) {
  const free = s.cells.map((_, i) => i).filter((i) => BASE_MATS.includes(mats[i]));
  if (!free.length) return [];
  const out = [free[Math.floor(rnd() * free.length)]];
  while (out.length < count) {
    const nb = free.filter((i) => !out.includes(i) && out.some((j) =>
      Math.abs(s.cells[i][0] - s.cells[j][0]) + Math.abs(s.cells[i][1] - s.cells[j][1]) === 1
    ));
    if (!nb.length) break;
    out.push(nb[Math.floor(rnd() * nb.length)]);
  }
  return out;
}

export function dressPiece(s, def, o = {}) {
  const rnd = o.rnd || Math.random;
  const base = pickBase(def, rnd);
  const mats = s.cells.map(() => base);
  const rate = SPECIAL_RATE[tierOf(def.d)] * (def.specialMul || 1);
  if (rate && !o.specialBlocked && rnd() < rate) {
    mats[Math.floor(rnd() * s.n)] = pickWeighted(Object.entries(SPECIAL_MIX).map(([k, w]) => ({ k, w })), rnd).k;
  }
  return { cells: s.cells, h: s.h, w: s.w, mats, sid: s.id };
}

export function orePiece(p, def, dealt = {}, rnd = Math.random) {
  for (const [k, e] of Object.entries(def.orePer || {})) {
    const vein = (ORES[k] && ORES[k].vein) || [1, 1];
    const avg = (vein[0] + vein[1]) / 2;
    const isGem = !ORES[k];
    if (isGem && (dealt[k] || 0) >= ((def.oreCap || {})[k] || 1)) continue;
    if (rnd() >= e / avg) continue;
    const n = vein[0] + Math.floor(rnd() * (vein[1] - vein[0] + 1));
    const cells = veinCells(SHAPES[p.sid], p.mats, n, rnd);
    cells.forEach((i) => { p.mats[i] = k; });
    if (isGem && cells.length) dealt[k] = (dealt[k] || 0) + cells.length;
  }
  return p;
}

export function evalBoard(lo, hi) {
  let tight = 0, trans = 0, filled = 0, near = 0;
  const rowN = Array(8).fill(0);
  const colN = Array(8).fill(0);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const v = getBit(lo, hi, r, c);
      if (v) {
        filled++;
        rowN[r]++;
        colN[c]++;
      } else {
        let n = 0;
        if (r === 0 || getBit(lo, hi, r - 1, c)) n++;
        if (r === 7 || getBit(lo, hi, r + 1, c)) n++;
        if (c === 0 || getBit(lo, hi, r, c - 1)) n++;
        if (c === 7 || getBit(lo, hi, r, c + 1)) n++;
        if (n >= 3) tight++;
      }
      if (c < 7 && v !== getBit(lo, hi, r, c + 1)) trans++;
      if (r < 7 && v !== getBit(lo, hi, r + 1, c)) trans++;
    }
  }
  for (let i = 0; i < 8; i++) {
    if (rowN[i] >= 6 && rowN[i] < 8) near++;
    if (colN[i] >= 6 && colN[i] < 8) near++;
  }
  return -countHoles(lo, hi) * 14 - tight * 1.4 - trans * 0.35 - filled * 0.15 + near * 0.8;
}

export function rankMoves(lo, hi, shapes, next = null) {
  const opts = [];
  shapes.forEach((sh, i) => {
    if (!sh) return;
    const rest = shapes.filter((q, j) => q && j !== i).concat(next ? [next] : []);
    for (const pl of sh.pl) {
      if ((lo & pl.lo) || (hi & pl.hi)) continue;
      const nb = applyMove(lo, hi, pl.lo, pl.hi);
      opts.push({ i, pl, nb, rest, v: 0 });
    }
  });
  for (const o of opts) {
    o.v = evalBoard(o.nb[0], o.nb[1]) + o.nb[2] * 9 + (o.nb[0] === 0 && o.nb[1] === 0 ? 30 : 0);
    if (o.rest.length && solveCount(o.nb[0], o.nb[1], o.rest, 1, 2500, false, false).count === 0) o.v -= 400;
  }
  return opts.sort((a, b) => b.v - a.v);
}
