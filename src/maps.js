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

// Vibrant sunlit Surface World (Sky, Clouds, Rolling Hills, Left/Right Framing Trees with Visible Trunks, Lush Meadow)
export function drawSurfaceCanvas(cv, widthCss, ts, mapData, fragments = 0, dpr = 1) {
  const heightCss = Math.round(SURFACE_ROWS * ts);
  cv.width = Math.round(widthCss * dpr);
  cv.height = Math.round(heightCss * dpr);
  cv.style.width = `${widthCss}px`;
  cv.style.height = `${heightCss}px`;
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.imageSmoothingEnabled = false;

  const W = widthCss;
  const H = heightCss;
  const grassH = Math.max(18, Math.round(ts * 0.56));
  const groundY = H - grassH;

  // Bright cheerful daylight sky
  const skyGrad = x.createLinearGradient(0, 0, 0, groundY);
  skyGrad.addColorStop(0, '#49A3E6');
  skyGrad.addColorStop(0.65, '#89D1FA');
  skyGrad.addColorStop(1, '#CFEFFF');
  x.fillStyle = skyGrad;
  x.fillRect(0, 0, W, groundY);

  // Sun & clouds
  const sunSz = Math.round(ts * 0.58);
  x.fillStyle = '#FFF5B8';
  x.fillRect(Math.round(ts * 0.55), Math.round(ts * 0.35), sunSz, sunSz);
  x.fillStyle = '#FFE066';
  x.fillRect(Math.round(ts * 0.55) + 3, Math.round(ts * 0.35) + 3, sunSz - 6, sunSz - 6);

  mapData.clouds.forEach((cl) => {
    const cx = Math.round(cl.x * ts);
    const cy = Math.round(cl.y * ts);
    const cw = Math.round(cl.w * ts);
    x.fillStyle = 'rgba(255, 255, 255, 0.92)';
    x.fillRect(cx, cy + 4, cw, 8);
    x.fillRect(cx + 6, cy, Math.max(10, cw - 12), 10);
  });

  // Distant green foothills
  x.fillStyle = '#5CA177';
  for (let px = 0; px < W; px += 4) {
    const hh = Math.round(ts * 0.45 + Math.sin(px * 0.022) * (ts * 0.16) + Math.cos(px * 0.011) * (ts * 0.12));
    x.fillRect(px, groundY - hh, 4, hh);
  }

  // Lush left & right forest trees with 100% VISIBLE WOODEN TRUNKS (framing Camp clearing!)
  const woodImg = spriteImg('block_wood');
  const trees = [
    [0.52, 1.55, '#2B7A37'],
    [1.38, 1.85, '#378E43'],
    [2.12, 1.32, '#2F823A'],
    [7.88, 1.40, '#2F823A'],
    [8.62, 1.82, '#378E43'],
    [9.42, 1.48, '#2B7A37'],
  ];
  trees.forEach(([txCell, thScale, crownCol]) => {
    const tx = Math.round(txCell * ts);
    const th = Math.round(thScale * ts);
    const trunkW = Math.max(6, Math.round(ts * 0.24));
    const trunkH = Math.round(th * 0.46);
    if (woodImg) {
      x.drawImage(woodImg, tx - trunkW / 2, groundY - trunkH, trunkW, trunkH);
    } else {
      x.fillStyle = '#744827';
      x.fillRect(tx - trunkW / 2, groundY - trunkH, trunkW, trunkH);
    }
    const cw = Math.round(ts * 0.86);
    const ch = Math.round(th * 0.62);
    x.fillStyle = crownCol;
    x.fillRect(tx - cw / 2, groundY - th, cw, ch);
    x.fillStyle = '#62BD65';
    x.fillRect(tx - Math.round(cw * 0.36), groundY - th - Math.round(ts * 0.12), Math.round(cw * 0.72), Math.round(ch * 0.38));
  });

  // Bright sunny grass foreground & soft dirt footpath lip
  x.fillStyle = '#4CB848';
  x.fillRect(0, groundY, W, grassH);
  x.fillStyle = '#7CE268';
  x.fillRect(0, groundY, W, 3);
  x.fillStyle = '#6C492B';
  x.fillRect(0, H - 5, W, 5);

  // Tiny wildflowers
  [[1.85, '#FDE047'], [2.55, '#FFFFFF'], [7.45, '#F472B6'], [8.25, '#FDE047']].forEach(([fx, col]) => {
    x.fillStyle = col;
    x.fillRect(Math.round(fx * ts), groundY - 2, 3, 3);
  });

  // Core fragment crystal sparkles along grass edge when earned
  for (let k = 0; k < fragments; k++) {
    const gx = Math.round((0.8 + k * 0.45) * ts);
    const gy = groundY + 6;
    x.fillStyle = '#E879F9';
    x.fillRect(gx - 3, gy - 3, 6, 6);
    x.fillStyle = '#FFFFFF';
    x.fillRect(gx - 1, gy - 1, 2, 2);
  }
}

// Draw Collapsed 1-Block-High Rock Strata Strip (Reached Layer OR Dark/Unlit True Base-Rock Unexplored Layer / Core)
export function drawCollapsedStrata(cv, widthCss, ts, zi, isUnexplored, dpr = 1, isCore = false, customH = null) {
  const heightCss = Math.round(customH || ts);
  cv.width = Math.round(widthCss * dpr);
  cv.height = Math.round(heightCss * dpr);
  cv.style.width = `${widthCss}px`;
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
  cv.style.width = `${widthCss}px`;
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
