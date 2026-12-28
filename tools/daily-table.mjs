// Finds the daily digs: boards that can be cleared to the very last block, with the moves that do it as proof.
//   node tools/daily-table.mjs find 0/6 [seconds]   one share of the work, printed as "slot salt moves" lines; run the shares side by side
//   node tools/daily-table.mjs write FILES...       puts them in src/digs.js and tests/digs.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { applyMove, pc, rankMoves } from '../src/core.js';
import { bitsOf, layDig } from '../src/daily.js';

const COUNT = 728; // two years of whole weeks
const pop = (x) => pc(x >>> 0);

// Fewest blocks still to come before everything on the board could be cleared
const rows = new Int32Array(8);
function need(lo, hi) {
  let all = 0, best = 99;
  for (let r = 0; r < 8; r++) { rows[r] = r < 4 ? (lo >>> (r * 8)) & 255 : (hi >>> ((r - 4) * 8)) & 255; if (rows[r]) all |= 1 << r; }
  for (let s = all; ; s = (s - 1) & all) { // s: the rows that go; whatever is left goes by columns
    let cols = 0, n = 0;
    for (let r = 0; r < 8; r++) if (!((s >> r) & 1)) cols |= rows[r];
    for (let r = 0; r < 8; r++) n += (s >> r) & 1 ? 8 - pop(rows[r]) : pop(cols & ~rows[r]);
    best = Math.min(best, n);
    if (!s) return best;
  }
}
// Tidy boards first: few edges between rock and air, and little rock
const tidy = (lo, hi) => -(pop((lo ^ (lo >>> 1)) & 0x7f7f7f7f) + pop((hi ^ (hi >>> 1)) & 0x7f7f7f7f) + pop((lo ^ (lo >>> 8)) & 0xffffff)
  + pop((hi ^ (hi >>> 8)) & 0xffffff) + pop(((lo >>> 24) ^ hi) & 0xff)) - (pop(lo) + pop(hi)) * 0.45;

const END = 6; // the last few moves are searched much wider
function clearAll([lo, hi], shapes, narrow = 100, wide = 1000) {
  const last = shapes.length;
  let beam = [{ lo: lo | 0, hi: hi | 0, tray: [0, 1, 2], from: null, rem: shapes.reduce((a, s) => a + s.n, 0) }];
  for (let s = 0; s < last; s++) {
    const seen = new Set(), next = [], left = last - s - 1;
    for (const b of beam) for (let i = 0; i < 3; i++) {
      if (b.tray[i] < 0 || b.tray.some((q, j) => j < i && q >= 0 && shapes[q].id === shapes[b.tray[i]].id)) continue;
      const sh = shapes[b.tray[i]], tray = b.tray.slice(), rem = b.rem - sh.n;
      tray[i] = s + 3 < last ? s + 3 : -1;
      const held = tray.map((q) => (q < 0 ? 99 : shapes[q].id)).sort((x, y) => x - y).join();
      for (const pl of sh.pl) {
        if ((b.lo & pl.lo) || (b.hi & pl.hi)) continue;
        const nb = applyMove(b.lo, b.hi, pl.lo, pl.hi), x = nb[0] | 0, y = nb[1] | 0, key = `${x},${y},${held}`;
        if (seen.has(key)) continue;
        seen.add(key);
        let v = tidy(x, y);
        if (left < END) {
          const n = need(x, y);
          if (n > rem) continue;
          v -= n * (1.2 - left * 0.05);
        }
        next.push({ lo: x, hi: y, tray, from: b, rem, move: i * 64 + pl.r0 * 8 + pl.c0, v });
      }
    }
    if (!next.length) return null;
    next.sort((a, b) => b.v - a.v);
    beam = next.slice(0, left < END ? wide : narrow);
  }
  let b = beam.find((o) => !o.lo && !o.hi);
  if (!b) return null;
  const moves = [];
  for (; b.from; b = b.from) moves.push(b.move);
  return moves.reverse();
}

// A steady player who never looks further than the next piece. They must be able to finish, but not close to perfectly
function steady([lo, hi], shapes, blocks) {
  const tray = shapes.slice(0, 3);
  for (let i = 0; i < shapes.length; i++) {
    const best = rankMoves(lo, hi, tray, shapes[i + 3] || null)[0];
    if (!best) return false;
    [lo, hi] = best.nb;
    tray[best.i] = shapes[i + 3] || null;
  }
  return pop(lo) + pop(hi) > blocks * 0.12;
}

const [, , job, ...args] = process.argv;
if (job === 'find') {
  const [k, of] = args[0].split('/').map(Number), until = performance.now() + (Number(args[1]) || 50) * 1000, done = new Set((args[2] || '').split(',').filter(Boolean).map(Number));
  for (let slot = k; slot < COUNT && performance.now() < until; slot += of) {
    if (done.has(slot)) continue;
    for (let salt = 0; salt < 36 * 36; salt++) {
      const dig = layDig(slot, salt);
      if (!dig || !steady(bitsOf(dig.rock), dig.shapes, dig.blocks)) continue;
      const moves = clearAll(bitsOf(dig.rock), dig.shapes);
      if (moves) { console.log(slot, salt, moves.map((m) => m.toString(36).padStart(2, '0')).join('')); break; }
    }
  }
} else if (job === 'write') {
  const got = new Map(args.flatMap((f) => readFileSync(f, 'utf8').trim().split('\n')).filter(Boolean).map((l) => l.split(' ')).map(([s, ...r]) => [Number(s), r]));
  const missing = Array.from({ length: COUNT }, (_, i) => i).filter((i) => !got.has(i));
  if (missing.length) { console.error(`${missing.length} of ${COUNT} digs still to find`); process.exit(1); }
  const all = Array.from({ length: COUNT }, (_, i) => got.get(i)), lines = all.map(([salt]) => Number(salt).toString(36).padStart(2, '0')).join('').match(/.{1,120}/g);
  writeFileSync(new URL('../src/digs.js', import.meta.url), `// Made by tools/daily-table.mjs: which try at each board can be cleared to the last block. Two letters a day, ${COUNT} days, then round again.\n// The moves that prove it are in tests/digs.txt.\nexport const DIG_SALTS = [\n${lines.map((l) => `  '${l}',`).join('\n')}\n].join('');\n`);
  writeFileSync(new URL('../tests/digs.txt', import.meta.url), `${all.map(([, moves]) => moves).join('\n')}\n`);
  console.log(`${COUNT} digs written`);
} else { console.error('find or write'); process.exit(1); }
