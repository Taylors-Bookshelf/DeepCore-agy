// The daily puzzles: which there are, and the links that challenge a friend to one.
import { dayLabel, isDay } from './daily.js';
import cart from './games/cart.js';
import run from './games/run.js';
import match from './games/match.js';
import golem from './games/golem.js';

export const PUZZLES = [cart, run, match, golem];
export const puzzleById = (id) => PUZZLES.find((g) => g.id === id) || null;

const FIRST = '2026-12-28';
export const puzzleHash = (id, day, score) => `#puzzle=${id}.${day}.${score}`;
// A friend's link, or null if it is not one
export function readPuzzle(hash, today) {
  const m = /^#puzzle=([a-z]+)\.(\d{4}-\d{2}-\d{2})\.(\d{1,4})$/.exec(String(hash || '')), g = m && puzzleById(m[1]);
  return g && isDay(m[2]) && m[2] >= FIRST && m[2] <= today && Number(m[3]) <= g.top ? { id: g.id, day: m[2], score: Number(m[3]) } : null;
}
export function puzzleShareText({ id, day, score, stars, streak, url }) {
  const g = puzzleById(id), says = g.scoreSays(score);
  return [
    `Deepcore Blocks · ${g.name}, ${dayLabel(day, { month: 'short', day: 'numeric' })}`,
    `${'⭐'.repeat(stars)}${'⬛'.repeat(3 - stars)} ${says[0].toUpperCase()}${says.slice(1)}${streak > 1 ? ` · ${streak} days in a row` : ''}`,
    'The same puzzle for everyone. Can you beat it?',
    url + puzzleHash(id, day, score),
  ].join('\n');
}
// Above 0: the first score is the better one
export const ahead = (id, a, b) => (puzzleById(id).low ? b - a : a - b);
