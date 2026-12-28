// The daily dig: one board a day, the same for everybody. The rock, every piece and the order they come in
// all follow from the date alone, so two people's scores can be compared.
// Changing anything here changes the boards, so treat it like a rule of the game.
import { ZONES, boardParams, allClearBonus, hashStr, placePoints, rng, starsFromScore, stepStreak } from './data.js';
import { N, SHAPES, bitOf, dressPiece, hasLockedHole, orePiece, pickBase, rankMoves } from './core.js';

export const DAILY_PIECES = 30;
export const DAILY_IDX = -1; // not one of the boards on the map
export const CHEST_DAYS = [3, 7]; // of every seven days in a row

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (d) => DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
export const dayLabel = (day, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

// Small and middling pieces, a few of five. Sizes first, then a family, then which way round, so no shape crowds the others out
const SIZES = [[1, 2], [2, 5], [3, 9], [4, 9], [5, 5]];
const BY_SIZE = SIZES.map(([n]) => {
  const fams = new Map();
  SHAPES.filter((s) => s.n === n).forEach((s) => fams.set(s.fam, [...(fams.get(s.fam) || []), s]));
  return [...fams.values()];
});
const from = (list, rnd) => list[Math.floor(rnd() * list.length)];
function drawShape(rnd) {
  let v = Math.floor(rnd() * SIZES.reduce((a, [, w]) => a + w, 0)), k = 0;
  while (v >= SIZES[k][1]) v -= SIZES[k++][1];
  return from(from(BY_SIZE[k], rnd), rnd);
}

const bits = (grid) => {
  let lo = 0, hi = 0;
  grid.forEach((row, r) => row.forEach((m, c) => { if (m) { const [a, b] = bitOf(r, c); lo |= a; hi |= b; } }));
  return [lo >>> 0, hi >>> 0];
};

// The foreman digs the same board first, always taking the best-looking move. Null if the roof falls in on them
function foreman(rock, shapes, starAt) {
  const grid = rock.map((row) => row.slice()), tray = shapes.slice(0, 3);
  let score = 0, st = 0, dim = false;
  for (let i = 0; i < shapes.length; i++) {
    const [lo, hi] = bits(grid), best = rankMoves(lo, hi, tray, shapes[i + 3] || null)[0];
    if (!best) return null;
    const s = tray[best.i], full = [];
    s.cells.forEach(([r, c]) => { grid[best.pl.r0 + r][best.pl.c0 + c] = 'x'; });
    for (let a = 0; a < N; a++) {
      if (grid[a].every(Boolean)) full.push(grid[a].map((_, c) => [a, c]));
      if (grid.every((row) => row[a])) full.push(grid.map((_, r) => [r, a]));
    }
    full.flat().forEach(([r, c]) => { grid[r][c] = null; });
    ({ st, dim } = stepStreak(st, dim, full.length));
    score += placePoints(s.n, full.length, st, full.length && grid.every((row) => !row.some(Boolean)) ? allClearBonus(starAt) : false).total;
    tray[best.i] = shapes[i + 3] || null;
  }
  return score;
}

const plans = new Map();
// Everything about one day's dig: { day, def, grid, pieces, par }
export function dailyPlan(day) {
  if (plans.has(day)) return plans.get(day);
  // A new rock every day, once through all seven layers a week
  const zone = dayNumber(day) % (ZONES.length - 1);
  const def = {
    ...boardParams(zone, 4, null, 'casual', 0, {}), daily: true, zoneName: 'Daily dig', ironRich: false,
    // Everyday ore only, whatever the rock, so it is fair to new and old miners alike
    ores: ['coal', 'copper', 'iron'], gems: {}, orePer: { coal: 0.3, copper: 0.2, iron: 0.14 },
  };
  let plan = null;
  for (let go = 0; !plan; go++) {
    const rnd = rng(hashStr(`deepcore daily dig ${day} ${go}`));
    for (let i = 0; i < 8; i++) rnd();
    const grid = Array.from({ length: N }, () => Array(N).fill(null));
    for (let left = 6; left > 0;) {
      const r = Math.floor(rnd() * N), c = Math.floor(rnd() * N);
      if (!grid[r][c]) { grid[r][c] = pickBase(def, rnd); left--; }
    }
    if (hasLockedHole(...bits(grid))) continue;
    const shapes = Array.from({ length: DAILY_PIECES }, () => drawShape(rnd)), par = foreman(grid, shapes, [0, 0, 2400]);
    if (!par) continue; // not even the foreman could finish it
    const third = Math.round(par / 50) * 50;
    def.starAt = [Math.round(par * 0.5 / 50) * 50, Math.round(par * 0.8 / 50) * 50, third];
    def.target = def.starAt[0];
    plan = { day, def, grid, par: third, pieces: shapes.map((s) => orePiece(dressPiece(s, def, { rnd, specialBlocked: true }), def, {}, rnd)) };
  }
  plans.set(day, plan);
  if (plans.size > 4) plans.delete(plans.keys().next().value);
  return plan;
}

export const dailyStars = (day, score) => starsFromScore(score, dailyPlan(day).def.starAt);

// ---- Challenge links: only a date and a score, after the # so they are never sent to a server ----
export const challengeHash = (day, score) => `#dig=${day}.${score}`;
export function readChallenge(hash, today) {
  const m = /^#dig=(\d{4}-\d{2}-\d{2})\.(\d{1,5})$/.exec(String(hash || ''));
  return m && isDay(m[1]) && m[1] >= '2026-12-01' && m[1] <= today ? { day: m[1], score: Number(m[2]) } : null;
}

export function dailyShareText({ day, score, stars, streak, url }) {
  return [
    `Deepcore Blocks · Daily dig, ${dayLabel(day, { month: 'short', day: 'numeric' })}`,
    `${'⭐'.repeat(stars)}${'⬛'.repeat(3 - stars)} ${score.toLocaleString('en-US')} points${streak > 1 ? ` · ${streak} days in a row` : ''}`,
    'Same rock, same pieces. Can you beat it?',
    url + challengeHash(day, score),
  ].join('\n');
}
