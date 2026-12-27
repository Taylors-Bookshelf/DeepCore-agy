// The mine map: where each board sits.

import { ZONES, rng, hashStr } from './data.js';

export const COLS = 10;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Generate deterministic integer grid columns (1..8) per board (0..7) in each mining layer:
// - Forest F-1 enters cleanly under Camp at col 4 (strictly 1-block wide on row 0!)
// - Every subsequent layer starts at the exact exit column of the prior layer (continuous unbroken shaft!)
// - Smooth winding sweep prevents backtracking or merged caverns
export function genMap(seed) {
  const rnd = rng(hashStr('map-agy-v4:' + seed) + 7);

  const layers = [];
  let prevExitCol = 4;

  for (let zi = 0; zi < ZONES.length - 1; zi++) {
    const z = ZONES[zi];
    const cols = [];
    let c = zi === 0 ? 4 : prevExitCol;
    let dir = c <= 4 ? -1 : 1;
    if (zi === 0) dir = rnd() < 0.5 ? -1 : 1;

    for (let j = 0; j < z.boards; j++) {
      if (j > 0) {
        // Flip sweep direction smoothly only near outer rock margins (zero messy zig-zag backtracking!)
        if (c <= 2) dir = 1;
        else if (c >= COLS - 3) dir = -1;
        const step = 1 + Math.floor(rnd() * 2); // 1..2 whole blocks sideways per depth step
        c = clamp(c + dir * step, 1, COLS - 2);
      }
      cols.push(c);
    }
    prevExitCol = cols[cols.length - 1];
    layers.push({ zi, cols });
  }

  return { seed, layers };
}
