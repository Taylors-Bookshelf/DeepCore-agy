// The daily dig: one board a day, the same for everybody. The rock, every piece and the order they come in
// all follow from the date alone, so two people's scores can be compared.
// Changing anything here changes the boards, so treat it like a rule of the game: after a change to layDig,
// run tools/daily-table.mjs again. It finds the boards that can be cleared to the last block, and keeps the moves that do it.
import { DROPS, MATS, MIN_STREAK_ROCK, STREAK_ROCK, boardParams, hashStr, rng, starsFromScore, weekdayOf } from './data.js';
import { N, SHAPES, bitOf, hasLockedHole } from './core.js';
import { DIG_SALTS } from './digs.js';

export const DAILY_PIECES = 30;
export const DAILY_IDX = -1; // not one of the boards on the map
export const DAILY_ROCK = 6; // blocks of rock lying there at the start

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (d) => DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
export const dayLabel = (day, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

// ---- The board ----
// Small and middling pieces, a few of five. Sizes first, then a family, then which way round, so no shape crowds the others out
const SIZES = [[1, 2], [2, 5], [3, 9], [4, 9], [5, 6]];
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

export const bitsOf = (cells) => cells.reduce(([lo, hi], [r, c]) => { const [a, b] = bitOf(r, c); return [(lo | a) >>> 0, (hi | b) >>> 0]; }, [0, 0]);

const MOST_ORE = 6;
// One board by number, and which try at it: { rock: cells, shapes, spots: where ore goes, best places first, blocks }.
// Null if the rock would trap a hole. The blocks always add up to whole lines of eight, or no one could clear them all
export function layDig(slot, salt) {
  const rnd = rng(hashStr(`deepcore daily dig ${slot} ${salt}`));
  for (let i = 0; i < 8; i++) rnd();
  const rock = [];
  while (rock.length < DAILY_ROCK) {
    const r = Math.floor(rnd() * N), c = Math.floor(rnd() * N);
    if (!rock.some(([a, b]) => a === r && b === c)) rock.push([r, c]);
  }
  if (hasLockedHole(...bitsOf(rock))) return null;
  let shapes, blocks;
  do {
    shapes = Array.from({ length: DAILY_PIECES }, () => drawShape(rnd));
    blocks = shapes.reduce((a, s) => a + s.n, DAILY_ROCK);
  } while (blocks % N);
  // Ore turns up all through the dig: one spot in each sixth of the run, handed out in a mixed order
  const sixth = DAILY_PIECES / MOST_ORE;
  const spots = Array.from({ length: MOST_ORE }, (_, i) => {
    const piece = i * sixth + Math.floor(rnd() * sixth);
    return [rnd(), piece, Math.floor(rnd() * shapes[piece].n)];
  }).sort((a, b) => a[0] - b[0]).map(([, piece, cell]) => [piece, cell]);
  return { rock, shapes, spots, blocks };
}

// ---- The day ----
// One kind of ore a day, Sunday first: [which, how many]. Fewer than a board on the map gives
export const DAY_ORE = [['diamond', 2], ['coal', 6], ['copper', 5], ['iron', 4], ['gold', 3], ['ruby', 3], ['emerald', 2]];
// Out of 1,000 every day. A perfect dig clears every block, so it is always possible to prove: each board on the list has been cleared
export const PERFECT = 1000;
export const DAILY_STARS = [500, 750, 900];
const ORE_WORTH = 3; // plain blocks
const FIRST_DAY = '2026-12-01';
export const DIG_COUNT = DIG_SALTS.length / 2;

const plans = new Map();
// Everything about one day's dig: { day, def, rock, pieces, blocks, ore, oreN, worth }. Pieces hold 'rock' where the miner's own kind of rock goes
export function dailyPlan(day) {
  if (plans.has(day)) return plans.get(day);
  const slot = (((dayNumber(day) - dayNumber(FIRST_DAY)) % DIG_COUNT) + DIG_COUNT) % DIG_COUNT;
  const { rock, shapes, spots, blocks } = layDig(slot, parseInt(DIG_SALTS.slice(slot * 2, slot * 2 + 2), 36));
  const [ore, oreN] = DAY_ORE[weekdayOf(day)];
  const pieces = shapes.map((s) => ({ cells: s.cells, h: s.h, w: s.w, mats: s.cells.map(() => 'rock'), sid: s.id }));
  spots.slice(0, oreN).forEach(([p, k]) => { pieces[p].mats[k] = ore; });
  const plan = { day, slot, rock, pieces, blocks, ore, oreN, worth: blocks + oreN * (ORE_WORTH - 1) };
  plans.set(day, plan);
  if (plans.size > 4) plans.delete(plans.keys().next().value);
  return plan;
}

// The rock gets deeper as a streak grows. Only its looks change: the board and the scoring stay the same for everyone
export const streakZone = (streak) => STREAK_ROCK.reduce((z, [from, zone]) => (streak >= from ? zone : z), MIN_STREAK_ROCK);
export function dailyDef(day, streak = 0) {
  const { ore } = dailyPlan(day), def = boardParams(streakZone(streak), 4, null, 'casual', 0, {});
  return { ...def, daily: true, zoneName: 'Daily dig', ironRich: false, ores: [ore], gems: {}, orePer: {}, starAt: DAILY_STARS.slice(), target: DAILY_STARS[0] };
}
export const dress = (piece, rock) => ({ ...piece, mats: piece.mats.map((m) => (m === 'rock' ? rock : m)) });

// What a dig is worth so far: blocks cleared, with ore counting three times
export const dailyWorth = (day, blocks, ore) => {
  const { worth } = dailyPlan(day);
  return Math.floor((blocks + ore * (ORE_WORTH - 1)) / worth * PERFECT);
};
export const dailyStars = (score) => starsFromScore(score, DAILY_STARS);
export const oreName = (day, n = 2) => { const k = dailyPlan(day).ore, name = DROPS[k][0].toLowerCase(); return n !== 1 && MATS[k].kind === 'gem' ? (name === 'ruby' ? 'rubies' : `${name}s`) : name; };

// ---- Challenge links: only a date and a score, after the # so they are never sent to a server ----
export const challengeHash = (day, score) => `#dig=${day}.${score}`;
export function readChallenge(hash, today) {
  const m = /^#dig=(\d{4}-\d{2}-\d{2})\.(\d{1,4})$/.exec(String(hash || ''));
  return m && isDay(m[1]) && m[1] >= FIRST_DAY && m[1] <= today && Number(m[2]) <= PERFECT ? { day: m[1], score: Number(m[2]) } : null;
}

export function dailyShareText({ day, score, stars, streak, url }) {
  return [
    `Deepcore Blocks · Daily dig, ${dayLabel(day, { month: 'short', day: 'numeric' })}`,
    `${'⭐'.repeat(stars)}${'⬛'.repeat(3 - stars)} ${score.toLocaleString('en-US')} of ${PERFECT.toLocaleString('en-US')}${streak > 1 ? ` · ${streak} days in a row` : ''}`,
    'Same rock, same pieces. Can you beat it?',
    url + challengeHash(day, score),
  ].join('\n');
}
