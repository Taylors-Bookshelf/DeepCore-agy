// World Map Data & Pixel-Craft Canvas Renderers:
// - Vibrant sunlit Surface World with clear Forest trees (100% visible trunks) and central Camp clearing
// - Exact 8-block-tall expanded layer grids with whole-block orthogonal mined tunnels (NO partial rounded cuts!)
// - Exact single-rock-type per layer (zero diagonal rock mixing)
// - Exact 1-block-tall collapsed strata strips (real rock for reached layers, mystery "???" bedrock for unreached)

import { BOARD_COUNT, ZONES, Z_START, rng, hashStr } from './data.js';
import { spriteImg } from './assets.js';

export const COLS = 10;
export const LAYER_ROWS = 8;     // Exact 8 blocks tall per layer (1 row per board 0..7)
export const SURFACE_ROWS = 3.8; // Compact vibrant forest sky + hills + trees + grass

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const ROCK_SPRITE = {
  grass: 'block_topsoil',
  dirt: 'block_dirt',
  stone: 'block_limestone',
  deep: 'block_slate',
  granite: 'block_granite',
  obsidian: 'block_basalt',
  ember: 'block_magma',
  crust: 'block_crust',
};

// Generate deterministic integer grid columns (1..8) per board (0..7) in each mining layer:
// - Forest F-1 enters cleanly under Camp at col 4 (strictly 1-block wide on row 0!)
// - Every subsequent layer starts at the exact exit column of the prior layer (continuous unbroken shaft!)
// - Smooth winding sweep prevents backtracking or merged caverns
export function genMap(seed, day = seed) {
  const rnd = rng(hashStr('map-agy-v4:' + seed) + 7);
  const sky = rng(hashStr('sky-agy:' + day) + 11);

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

  const clouds = [];
  for (let i = 0; i < 4; i++) clouds.push({ x: sky() * 8.2, y: 0.35 + sky() * 1.15, w: 1.2 + sky() * 1.3 });

  return {
    day,
    seed,
    layers,
    clouds,
    entranceCol: layers[0].cols[0],
  };
}

// Vibrant sunlit Surface World on a crisp 2x integer pixel-art grid:
// Stepped sky bands, shaded pixel clouds, layered foothills, tiered pine & oak trees framing Camp,
// textured meadow grass blades, wildflowers, and a warm dirt footpath leading into F-1.
export function drawSurfaceCanvas(cv, widthCss, ts, mapData, fragments = 0, dpr = 1) {
  const heightCss = Math.round(SURFACE_ROWS * ts);
  cv.width = Math.round(widthCss * dpr);
  cv.height = Math.round(heightCss * dpr);
  cv.style.width = '100%';
  cv.style.height = `${heightCss}px`;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const PX = 2;
  const gw = Math.max(120, Math.round(widthCss / PX));
  const gh = Math.max(60, Math.round(heightCss / PX));
  const buf = document.createElement('canvas');
  buf.width = gw;
  buf.height = gh;
  const x = buf.getContext('2d');
  x.imageSmoothingEnabled = false;

  const grassH = Math.max(10, Math.round((ts * 0.56) / PX));
  const groundY = gh - grassH;

  // Stepped pixel sky bands (no sterile vector linear gradient!)
  const skyBands = ['#3B94DC', '#4FA7EA', '#6BBBEF', '#8DD0F7', '#B2E2FB', '#CFEFFF'];
  const bandH = Math.ceil(groundY / skyBands.length);
  skyBands.forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(0, i * bandH, gw, bandH + 1);
  });

  // Crisp rounded octagonal pixel sun (zero boxy rectangular halo!)
  const sx = Math.round((ts * 0.78) / PX);
  const sy = Math.round((ts * 0.62) / PX);
  x.fillStyle = 'rgba(255, 245, 184, 0.24)';
  x.fillRect(sx - 5, sy - 8, 10, 16);
  x.fillRect(sx - 8, sy - 5, 16, 10);
  x.fillRect(sx - 7, sy - 6, 14, 12);
  x.fillRect(sx - 6, sy - 7, 12, 14);
  x.fillStyle = '#FFE066';
  x.fillRect(sx - 3, sy - 6, 6, 12);
  x.fillRect(sx - 6, sy - 3, 12, 6);
  x.fillRect(sx - 5, sy - 5, 10, 10);
  x.fillStyle = '#FFF5B8';
  x.fillRect(sx - 2, sy - 4, 4, 8);
  x.fillRect(sx - 4, sy - 2, 8, 4);
  x.fillRect(sx - 3, sy - 3, 6, 6);
  x.fillStyle = '#FFFFFF';
  x.fillRect(sx - 2, sy - 2, 3, 2);

  // Chunky shaded pixel clouds
  mapData.clouds.forEach((cl) => {
    const cx = Math.round((cl.x * ts) / PX);
    const cy = Math.round((cl.y * ts) / PX);
    const cw = Math.max(16, Math.round((cl.w * ts) / PX));
    x.fillStyle = '#FFFFFF';
    x.fillRect(cx + 2, cy + 2, cw - 4, 4);
    x.fillRect(cx + 5, cy, Math.max(6, cw - 12), 3);
    x.fillRect(cx, cy + 4, cw, 3);
    x.fillStyle = '#CBE4F5';
    x.fillRect(cx + 1, cy + 6, cw - 2, 1);
  });

  // Two-layer distant green pixel foothills
  x.fillStyle = '#4B8E76';
  for (let px = 0; px < gw; px += 2) {
    const hh = Math.round((ts * 0.52 + Math.sin(px * 0.045) * (ts * 0.14) + Math.cos(px * 0.024) * (ts * 0.12)) / PX);
    x.fillRect(px, groundY - hh, 2, hh);
  }
  x.fillStyle = '#5CA66C';
  for (let px = 0; px < gw; px += 2) {
    const hh = Math.round((ts * 0.34 + Math.cos(px * 0.055 + 1.2) * (ts * 0.11) + Math.sin(px * 0.03) * (ts * 0.08)) / PX);
    x.fillRect(px, groundY - hh, 2, hh);
  }
  // Highlight ridge line on nearer hills
  x.fillStyle = '#78C278';
  for (let px = 0; px < gw; px += 2) {
    const hh = Math.round((ts * 0.34 + Math.cos(px * 0.055 + 1.2) * (ts * 0.11) + Math.sin(px * 0.03) * (ts * 0.08)) / PX);
    x.fillRect(px, groundY - hh, 2, 1);
  }

  // Handcrafted tiered pixel pine & oak trees framing Camp clearing (visible shaded trunks!)
  const drawPine = (tx, scale) => {
    const tw = Math.max(3, Math.round(3 * scale));
    const th = Math.round(10 * scale);
    x.fillStyle = '#4A2C16';
    x.fillRect(tx - Math.floor(tw / 2), groundY - th, tw, th);
    x.fillStyle = '#7C4D27';
    x.fillRect(tx - Math.floor(tw / 2), groundY - th, Math.max(1, tw - 1), th);

    const tiers = [
      { w: Math.round(16 * scale), h: Math.round(6 * scale), dy: Math.round(9 * scale), d: '#1F5A2B', m: '#2D7B3B', hi: '#4AA14F' },
      { w: Math.round(12 * scale), h: Math.round(6 * scale), dy: Math.round(14 * scale), d: '#226330', m: '#348E43', hi: '#5AB658' },
      { w: Math.round(8 * scale),  h: Math.round(6 * scale), dy: Math.round(19 * scale), d: '#287237', m: '#3EA34E', hi: '#71CA65' },
    ];
    tiers.forEach((tr) => {
      const yTop = groundY - tr.dy;
      const x0 = tx - Math.floor(tr.w / 2);
      x.fillStyle = tr.d;
      x.fillRect(x0, yTop + 1, tr.w, tr.h - 1);
      x.fillStyle = tr.m;
      x.fillRect(x0 + 1, yTop, tr.w - 2, tr.h - 2);
      x.fillStyle = tr.hi;
      x.fillRect(x0 + 2, yTop, Math.max(2, Math.floor(tr.w * 0.45)), 2);
    });
    x.fillStyle = '#71CA65';
    x.fillRect(tx - 1, groundY - Math.round(21 * scale), 2, 2);
  };

  const drawOak = (tx, scale) => {
    const th = Math.round(11 * scale);
    x.fillStyle = '#4A2C16';
    x.fillRect(tx - 2, groundY - th, 4, th);
    x.fillStyle = '#7D4F2A';
    x.fillRect(tx - 1, groundY - th, 2, th);
    const cy = groundY - th - Math.round(8 * scale);
    const rx = Math.round(9 * scale);
    const ry = Math.round(6 * scale);
    x.fillStyle = '#1E5B2A';
    x.fillRect(tx - rx, cy + 1, rx * 2, ry * 2 - 2);
    x.fillRect(tx - rx + 2, cy - 1, rx * 2 - 4, ry * 2 + 2);
    x.fillStyle = '#368E42';
    x.fillRect(tx - rx + 1, cy, rx * 2 - 3, ry * 2 - 4);
    x.fillRect(tx - rx + 3, cy - 2, rx * 2 - 6, 3);
    x.fillStyle = '#6AC85F';
    x.fillRect(tx - rx + 2, cy - 1, Math.max(4, rx), 3);
    x.fillRect(tx - rx + 1, cy + 2, 4, 2);
  };

  const trees = [
    ['pine', 0.48, 1.05],
    ['oak',  1.28, 1.08],
    ['pine', 2.08, 0.92],
    ['pine', 7.90, 0.95],
    ['oak',  8.68, 1.06],
    ['pine', 9.48, 1.02],
  ];
  trees.forEach(([kind, txCell, sc]) => {
    const tx = Math.round((txCell * ts) / PX);
    if (kind === 'pine') drawPine(tx, sc);
    else drawOak(tx, sc);
  });

  // Textured pixel meadow grass foreground
  x.fillStyle = '#3EA341';
  x.fillRect(0, groundY, gw, grassH);
  x.fillStyle = '#6AD95E';
  x.fillRect(0, groundY, gw, 2);
  x.fillStyle = '#8CEE75';
  for (let px = 0; px < gw; px += 4) {
    if ((px * 7) % 11 < 6) x.fillRect(px, groundY, 2, 1);
  }
  // Dark earthy topsoil rim leading cleanly into The Forest layer below
  x.fillStyle = '#4B321C';
  x.fillRect(0, gh - 3, gw, 3);
  x.fillStyle = '#6E4A2C';
  x.fillRect(0, gh - 3, gw, 1);
  // Subtle grass tufts & darker grass flecks
  for (let px = 3; px < gw - 3; px += 7) {
    x.fillStyle = px % 2 === 0 ? '#2D7B33' : '#58BD4F';
    x.fillRect(px, groundY + 4 + (px % 3), 2, 2);
  }

  // Warm dirt footpath under Camp center leading down toward F-1 entrance
  const pathCX = Math.round((mapData.entranceCol + 0.5) * ts / PX);
  x.fillStyle = '#7A5432';
  x.fillRect(pathCX - 12, groundY + 2, 24, grassH - 2);
  x.fillStyle = '#9C7044';
  x.fillRect(pathCX - 10, groundY + 3, 20, grassH - 5);
  x.fillStyle = '#634224';
  x.fillRect(pathCX - 12, groundY + 2, 2, grassH - 2);
  x.fillRect(pathCX + 10, groundY + 2, 2, grassH - 2);

  // Tiny pixel wildflowers flanking the clearing
  [[1.78, '#FDE047'], [2.48, '#FFFFFF'], [2.85, '#FB923C'], [7.22, '#F472B6'], [7.62, '#FDE047'], [8.32, '#FFFFFF']].forEach(([fx, col]) => {
    const px = Math.round((fx * ts) / PX);
    x.fillStyle = col;
    x.fillRect(px, groundY - 1, 2, 2);
    x.fillStyle = '#2A6F2E';
    x.fillRect(px, groundY + 1, 1, 2);
  });

  // Core fragment crystal sparkles along grass edge when earned
  for (let k = 0; k < fragments; k++) {
    const gx = Math.round(((0.8 + k * 0.45) * ts) / PX);
    const gy = groundY + 3;
    x.fillStyle = '#E879F9';
    x.fillRect(gx - 2, gy - 2, 4, 4);
    x.fillStyle = '#FFFFFF';
    x.fillRect(gx - 1, gy - 1, 2, 2);
  }

  ctx.drawImage(buf, 0, 0, gw, gh, 0, 0, gw * PX, gh * PX);
}

// Draw Collapsed 1-Block-High Rock Strata Strip (Reached Layer OR Dark/Unlit True Base-Rock Unexplored Layer / Core)
export function drawCollapsedStrata(cv, widthCss, ts, zi, isUnexplored, dpr = 1, isCore = false, customH = null) {
  const heightCss = Math.round(customH || ts);
  cv.width = Math.round(widthCss * dpr);
  cv.height = Math.round(heightCss * dpr);
  cv.style.width = '100%';
  cv.style.height = `${heightCss}px`;
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.imageSmoothingEnabled = false;

  const spriteKey = isCore
    ? 'block_crust'
    : (zi === 0 ? 'block_topsoil' : (ROCK_SPRITE[ZONES[zi]?.rock] || 'block_dirt'));
  const img = spriteImg(spriteKey);

  const rows = Math.ceil(heightCss / ts);
  // Distinct dark unlit Core bedrock (deep obsidian-crystalline blocks with faint radial fractures, distinct from Layer 7 Crust!)
  if (isCore && isUnexplored) {
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < COLS; col++) {
        const px = col * ts, py = r * ts;
        x.fillStyle = (r + col) % 2 === 0 ? '#181124' : '#140E1F';
        x.fillRect(px, py, ts, ts);
        // Subtle dark chiseled bedrock bevel & crystalline core fleck
        x.fillStyle = 'rgba(148, 86, 210, 0.14)';
        x.fillRect(px + 2, py + 2, ts - 4, 2);
        x.fillRect(px + 2, py + 2, 2, ts - 4);
        x.fillStyle = 'rgba(216, 130, 255, 0.16)';
        x.fillRect(px + ((col * 11 + r * 7) % (ts - 8)) + 4, py + ((col * 5 + r * 9) % (ts - 8)) + 4, 3, 3);
        x.fillStyle = 'rgba(0, 0, 0, 0.55)';
        x.fillRect(px, py, ts, 1);
        x.fillRect(px, py, 1, ts);
      }
    }
    return;
  }

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < COLS; col++) {
      if (img) x.drawImage(img, col * ts, r * ts, ts, ts);
      else {
        x.fillStyle = '#2B303A';
        x.fillRect(col * ts, r * ts, ts, ts);
      }
      x.fillStyle = 'rgba(0, 0, 0, 0.30)';
      x.fillRect(col * ts, r * ts, ts, 1);
      x.fillRect(col * ts, r * ts, 1, ts);
    }
  }

  // Unexplored layers look like real unlit stone with the lights off (never flat black bars!)
  if (isUnexplored) {
    x.fillStyle = isCore ? 'rgba(20, 9, 36, 0.78)' : 'rgba(11, 13, 19, 0.74)';
    x.fillRect(0, 0, widthCss, heightCss);
  } else {
    x.fillStyle = 'rgba(13, 16, 23, 0.36)';
    x.fillRect(0, 0, widthCss, heightCss);
  }
}

// Draw Expanded 8-Block-High Single-Rock Layer with Whole-Block Mined Tunnel + Anti-Spoiler Fog of War
export function drawExpandedLayer(cv, widthCss, ts, mapData, zi, dugFn, dpr = 1) {
  const heightCss = LAYER_ROWS * ts; // Strictly 8 blocks high (rows 0..7)!
  cv.width = Math.round(widthCss * dpr);
  cv.height = Math.round(heightCss * dpr);
  cv.style.width = '100%';
  cv.style.height = `${heightCss}px`;
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.imageSmoothingEnabled = false;

  const z = ZONES[zi];
  const cols = mapData.layers[zi].cols;
  const startIdx = Z_START[zi];
  const rockImg = spriteImg(ROCK_SPRITE[z.rock] || 'block_dirt');
  const topsoilImg = spriteImg('block_topsoil');

  // Determine how far down this layer has been excavated (strictly hidden past maxDug!)
  let maxDug = -1;
  for (let j = 0; j < z.boards; j++) {
    if (dugFn(startIdx + j)) maxDug = j;
  }

  // 1) Carve WHOLE-BLOCK orthogonal mined grid (8 rows x 10 cols):
  //    ALWAYS step straight DOWN first (prevC on row j), THEN carve horizontally to c on row j!
  //    Guarantees row 0 under Camp stays strictly 1-block wide and every layer continues seamlessly from above!
  const carved = Array.from({ length: LAYER_ROWS }, () => Array(COLS).fill(false));
  const pathPoints = [];

  for (let j = 0; j <= maxDug; j++) {
    const c = cols[j];
    carved[j][c] = true;
    pathPoints.push([c, j]);
    if (j > 0) {
      const prevC = cols[j - 1];
      carved[j][prevC] = true; // Drop straight down into row j FIRST!
      const cMin = Math.min(prevC, c);
      const cMax = Math.max(prevC, c);
      for (let cc = cMin; cc <= cMax; cc++) {
        carved[j][cc] = true;
      }
    }
  }

  // 2) Draw every cell as either SOLID single-rock block OR WHOLE MINED dark tunnel block
  const wellBg = {
    forest: '#141D17',
    lime: '#1A1E26',
    slate: '#141B29',
    gran: '#21171F',
    basalt: '#151626',
    magma: '#221311',
    crust: '#1A1128',
  }[z.id] || '#161922';

  for (let r = 0; r < LAYER_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const px = c * ts;
      const py = r * ts;
      if (carved[r][c]) {
        // Excavated whole block: deep rocky tunnel recess
        x.fillStyle = wellBg;
        x.fillRect(px, py, ts, ts);
        // Subtle rocky inner border wherever carved touches intact rock
        x.fillStyle = 'rgba(0, 0, 0, 0.52)';
        if (r === 0 || !carved[r - 1][c]) x.fillRect(px, py, ts, 3);
        if (r === LAYER_ROWS - 1 || !carved[r + 1][c]) x.fillRect(px, py + ts - 3, ts, 3);
        if (c === 0 || !carved[r][c - 1]) x.fillRect(px, py, 3, ts);
        if (c === COLS - 1 || !carved[r][c + 1]) x.fillRect(px + ts - 3, py, 3, ts);
      } else {
        // Uncarved whole block: STRICTLY this layer's own rock block (Forest row 0 uses Topsoil grass lip)
        const blkImg = (zi === 0 && r === 0 && topsoilImg) ? topsoilImg : rockImg;
        if (blkImg) x.drawImage(blkImg, px, py, ts, ts);
        else {
          x.fillStyle = '#3A404D';
          x.fillRect(px, py, ts, ts);
        }
        // Subtle 1px block seam for crisp grid readability
        x.fillStyle = 'rgba(0, 0, 0, 0.22)';
        x.fillRect(px, py, ts, 1);
        x.fillRect(px, py, 1, ts);
      }
    }
  }

  // Timber entrance arch over Forest F-1 where mine meets the grassy Surface
  if (zi === 0 && maxDug >= 0) {
    const ex = cols[0] * ts;
    x.fillStyle = '#5C3920';
    x.fillRect(ex + 2, 0, ts - 4, 5);
    x.fillRect(ex + 2, 0, 4, Math.round(ts * 0.35));
    x.fillRect(ex + ts - 6, 0, 4, Math.round(ts * 0.35));
  }

  // 3) Crisp orthogonal lantern-gold path connecting carved centers cleanly
  if (pathPoints.length > 1) {
    x.save();
    x.strokeStyle = 'rgba(255, 210, 87, 0.72)';
    x.lineWidth = Math.max(2, Math.round(ts * 0.08));
    x.setLineDash([Math.max(4, Math.round(ts * 0.14)), Math.max(4, Math.round(ts * 0.14))]);
    x.beginPath();
    for (let k = 0; k < pathPoints.length; k++) {
      const [cx, cy] = pathPoints[k];
      const px = (cx + 0.5) * ts;
      const py = (cy + 0.5) * ts;
      if (k === 0) {
        x.moveTo(px, py);
      } else {
        const [pcx, pcy] = pathPoints[k - 1];
        // Orthogonal path matching the down-then-sideways corridor: drop straight down at pcx -> turn along row cy
        x.lineTo((pcx + 0.5) * ts, py);
        if (pcx !== cx) x.lineTo(px, py);
      }
    }
    x.stroke();
    x.restore();
  }

  // 4) Unexplored fog-of-war below maxDug row (never exposes unbeaten deeper boards!)
  if (maxDug < LAYER_ROWS - 1) {
    const fy = (maxDug + 1) * ts;
    const fog = x.createLinearGradient(0, fy, 0, Math.min(heightCss, fy + ts * 2.2));
    fog.addColorStop(0, 'rgba(13, 15, 22, 0.18)');
    fog.addColorStop(1, 'rgba(13, 15, 22, 0.72)');
    x.fillStyle = fog;
    x.fillRect(0, fy, widthCss, heightCss - fy);
  }
}

export const BOARD_TOTAL = BOARD_COUNT;
