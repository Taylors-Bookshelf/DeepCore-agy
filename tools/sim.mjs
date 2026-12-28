#!/usr/bin/env node
// Honest Board Simulator using real src/core.js solver & dealer, real src/data.js economy tables,
// real stepStreak (streakGrace = 1), zero double-counted stars, and zero nonexistent boards.

import {
  MATS, ROTATE_COST, ROTATE_STREAK, SCORE, ZONES, allClearBonus, boardParams, ironRichBoards, idxOf,
  placePoints, rng, specialHaul, starsFromScore, stepStreak,
} from '../src/data.js';
import {
  N, ROTATED_SID, SHAPES, bitOf, chooseNext, chooseTray, dressPiece, hasLockedHole,
  orePiece, pickBase, rampD, rankMoves, rotatedPiece, wildOf,
} from '../src/core.js';

function emptyGrid() {
  return Array.from({ length: N }, () => Array(N).fill(null));
}

function occBits(grid) {
  let lo = 0, hi = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (grid[r][c]) {
        const [a, b] = bitOf(r, c);
        lo |= a;
        hi |= b;
      }
    }
  }
  return [lo >>> 0, hi >>> 0];
}

function prefill(def, rnd) {
  if (!def.pre) return emptyGrid();
  for (let attempt = 0; attempt < 40; attempt++) {
    const g = emptyGrid();
    let count = def.pre;
    const rowN = Array(N).fill(0), colN = Array(N).fill(0);
    let guard = 0;
    while (count > 0 && guard++ < 150) {
      const r = Math.floor(rnd() * N), c = Math.floor(rnd() * N);
      if (g[r][c] || rowN[r] >= 4 || colN[c] >= 4) continue;
      g[r][c] = pickBase(def, rnd);
      rowN[r]++;
      colN[c]++;
      count--;
    }
    const [lo, hi] = occBits(g);
    if (!hasLockedHole(lo, hi)) return g;
  }
  return emptyGrid();
}

// Profiles:
// - cautious1: exits immediately upon reaching 1★
// - typical:   plays good-but-human moves, exits at 1★ if crowded or at 2★ (sometimes pushes to 3★ when open)
// - skilled3:  plays top ranked moves, uses Rotate if stuck, pushes cleanly to 3★
export function simulateBoard({
  zi,
  j,
  profile = 'typical',
  diff = 'casual',
  mod = null,
  frags = 0,
  seed = 12345,
  ironRich = false,
}) {
  const rnd = rng(seed);
  const def = boardParams(zi, j, mod, diff, frags, { ironRich });
  const grid = prefill(def, rnd);
  const dealt = {};
  const haul = {};
  let score = 0;
  let moves = 0;
  let combo = 0;
  let streakDim = false;
  let rotateCharge = 0;
  let bigNext = 0;
  let acUsed = 0;
  const acQueue = [];

  const specialOnField = (pcs, next) => {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (grid[r][c] && MATS[grid[r][c]]?.kind === 'special') return true;
    return pcs.concat([next]).some((p) => p && p.mats.some((m) => MATS[m]?.kind === 'special'));
  };

  const makePiece = (sh, pcs, next) => {
    const p = dressPiece(sh, def, { rnd, specialBlocked: specialOnField(pcs, next) });
    orePiece(p, def, dealt, rnd);
    return p;
  };

  const dealOpts = () => ({
    rnd,
    luck: 0,
    tilt: 0,
    big: bigNext > 0,
    mercy: def.ramp.mercy,
    acPlan: def.acPlan,
    acLeft: (def.acMax || 0) - acUsed,
    acQueue,
    onAc: (rest) => { acUsed++; acQueue.push(...rest); },
    wild: wildOf(moves, def.grace, def.ramp),
  });

  const [lo0, hi0] = occBits(grid);
  const d0 = rampD(def.d, 0, def.grace, def.ramp);
  let pieces = chooseTray(lo0, hi0, 3, d0, { ...dealOpts(), wild: 0 }).map((sh) => makePiece(sh, [], null));
  let nextPiece = makePiece(
    chooseNext(lo0, hi0, pieces.map((p) => SHAPES[p.sid]), d0, dealOpts()),
    pieces,
    null
  );

  for (let step = 0; step < 90; step++) {
    const [lo, hi] = occBits(grid);
    const ranked = rankMoves(lo, hi, pieces.map((p) => (p ? SHAPES[p.sid] : null)), nextPiece ? SHAPES[nextPiece.sid] : null);
    if (!ranked.length) {
      // A Rotate saves the board if one turn makes a piece fit: free when charged, else paid from points above the last star
      const got = starsFromScore(score, def.starAt), spare = score - (got ? def.starAt[got - 1] : 0), free = rotateCharge >= ROTATE_STREAK;
      if (free || spare >= ROTATE_COST) {
        const i = pieces.findIndex((p) => SHAPES[ROTATED_SID[p.sid]].pl.some((q) => !(lo & q.lo) && !(hi & q.hi)));
        if (i >= 0) {
          if (free) rotateCharge = 0;
          else score -= ROTATE_COST;
          pieces[i] = rotatedPiece(pieces[i]);
          continue;
        }
      }
      return { cleared: false, stars: 0, score, moves, haul: {} };
    }

    // Human-like pick based on profile
    let pickIdx = 0;
    if (profile === 'typical') {
      const topN = Math.min(ranked.length, rnd() < 0.7 ? 2 : 4);
      pickIdx = Math.floor(rnd() * topN);
    } else if (profile === 'cautious1') {
      const topN = Math.min(ranked.length, 3);
      pickIdx = Math.floor(rnd() * topN);
    }
    const chosen = ranked[pickIdx];
    const p = pieces[chosen.i];
    p.cells.forEach(([r, c], k) => { grid[chosen.pl.r0 + r][chosen.pl.c0 + c] = p.mats[k]; });
    score += SCORE.block * p.cells.length;
    moves++;

    // Clear full lines
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      if (grid[i].every(Boolean)) rows.push(i);
      if (grid.every((row) => row[i])) cols.push(i);
    }
    const lines = rows.length + cols.length;
    if (lines > 0) {
      ({ st: combo, dim: streakDim } = stepStreak(combo, streakDim, lines));
      rotateCharge = Math.min(ROTATE_STREAK, rotateCharge + (combo >= 2 || lines >= 2 ? 2 : 1));
      const kill = new Set();
      rows.forEach((r) => { for (let c = 0; c < N; c++) kill.add(r * N + c); });
      cols.forEach((c) => { for (let r = 0; r < N; r++) kill.add(r * N + c); });
      kill.forEach((k) => {
        const r = Math.floor(k / N), c = k % N, m = grid[r][c];
        if (!m) return;
        const M = MATS[m];
        if (M?.kind === 'special') {
          const h = specialHaul(m, zi, rnd);
          haul[h.k] = (haul[h.k] || 0) + h.n;
        } else if (M?.drop) {
          haul[M.drop] = (haul[M.drop] || 0) + 1;
        }
        grid[r][c] = null;
      });
      score += placePoints(0, lines, combo, false).total;
      if (grid.every((row) => row.every((v) => !v))) {
        score += allClearBonus(def.starAt);
        bigNext = 3;
      }
    } else {
      ({ st: combo, dim: streakDim } = stepStreak(combo, streakDim, 0));
    }

    // Refill rolling tray
    pieces[chosen.i] = nextPiece;
    const [lo2, hi2] = occBits(grid);
    const dd = rampD(def.d, moves, def.grace, def.ramp);
    const shNext = chooseNext(lo2, hi2, pieces.map((q) => SHAPES[q.sid]), dd, dealOpts());
    if (bigNext > 0) bigNext--;
    nextPiece = makePiece(shNext, pieces, null);

    // Check exit criteria
    const stars = starsFromScore(score, def.starAt);
    if (stars >= 3) {
      return { cleared: true, stars: 3, score, moves, haul };
    }
    if (profile === 'cautious1' && stars >= 1) {
      return { cleared: true, stars, score, moves, haul };
    }
    if (profile === 'typical') {
      let filled = 0;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (grid[r][c]) filled++;
      // Typical 1★-2★ player wheels out at 1★ if board is getting crowded, or at 2★ reliably
      if (stars >= 2 || (stars === 1 && filled >= 34)) {
        return { cleared: true, stars, score, moves, haul };
      }
    }
  }

  const stars = starsFromScore(score, def.starAt);
  return { cleared: stars >= 1, stars, score, moves, haul: stars >= 1 ? haul : {} };
}

export function simulateLayer({ zi, profile = 'typical', diff = 'casual', mod = null, frags = 0, runs = 4, seedBase = 1000 }) {
  const z = ZONES[zi];
  const totals = {};
  let clears = 0;
  let attempts = 0;
  let starSum = 0;
  let moveSum = 0;

  for (let r = 0; r < runs; r++) {
    const rich = ironRichBoards(`sim-${seedBase + r}`);
    for (let j = 0; j < z.boards; j++) {
      let res = null;
      for (let tries = 0; tries < 5; tries++) {
        attempts++;
        res = simulateBoard({
          zi,
          j,
          profile,
          diff,
          mod,
          frags,
          seed: seedBase + r * 997 + zi * 131 + j * 17 + tries * 5003,
          ironRich: rich.has(idxOf(zi, j)),
        });
        if (res.cleared) break;
      }
      if (res && res.cleared) {
        clears++;
        starSum += res.stars;
        moveSum += res.moves;
        Object.entries(res.haul).forEach(([k, v]) => { totals[k] = (totals[k] || 0) + v; });
      }
    }
  }

  const avgPerBoard = {};
  Object.entries(totals).forEach(([k, v]) => { avgPerBoard[k] = v / Math.max(1, clears); });
  return {
    zone: z.name,
    clears,
    attempts,
    clearRate: clears / Math.max(1, attempts),
    avgStars: starSum / Math.max(1, clears),
    avgMoves: moveSum / Math.max(1, clears),
    avgPerBoard,
  };
}

if (process.argv[1] && process.argv[1].endsWith('sim.mjs')) {
  const profile = process.argv[2] || 'typical';
  const diff = process.argv[3] || 'casual';
  console.log(`Simulating 7 layers (profile=${profile}, diff=${diff})...`);
  for (let zi = 0; zi < 7; zi++) {
    const res = simulateLayer({ zi, profile, diff, runs: 3 });
    console.log(
      `${res.zone.padEnd(16)} clearRate=${(res.clearRate * 100).toFixed(0)}% avgStars=${res.avgStars.toFixed(2)} avgMoves=${res.avgMoves.toFixed(1)}`,
      Object.fromEntries(Object.entries(res.avgPerBoard).map(([k, v]) => [k, +v.toFixed(2)]))
    );
  }
}
