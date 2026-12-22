// Handcrafted Integer 2x Pixel-Art Mine Cart Tunnel Diorama
// - Layer-themed tiled pixel rock back wall (recessed cavern glaze, zero flat gradient!)
// - Timber mine-shaft crossbeam, vertical support posts & knee braces
// - Hanging pixel-art lanterns with stepped 3-band concentric warm amber light pools
// - Edge-to-edge packed earth trackbed + foreground carved stone curb (zero left dead-end!)
// - Crisp pixel-stepped perspective curve receding cleanly under the Timber Exit Archway
// - True 3-Layer Cart Sandwich: oak back cavity -> clipped rarity-sorted haul -> oak/iron front wall & spoked wheels
// - Handcrafted 11x11 pixel-art Standing Star milestones seated on stone plinths along the curb

import { starsFromScore } from '../data.js';
import { spriteImg } from '../assets.js';

const PX = 2; // Exact 2x integer pixel scale (virtual pixel = 2x2 CSS px)

// Deterministic lightweight hash for rock/earth speckles (zero flicker across frames!)
function pHash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Handcrafted 11x11 pixel-art star pattern:
// '.' transparent, 'o' outline, 'd' shadow, 'm' mid, 'h' highlight, 's' sparkle
const STAR_ART = [
  '.....o.....',
  '....oho....',
  '....omo....',
  'oooohmmmooo',
  'ohhhmmmmdmo',
  '.odmmmmmmo.',
  '..ommmmdo..',
  '..ommdmdo..',
  '.omdo.odmo.',
  '.ooo...ooo.',
  '...........',
];

function drawPixelStar(ctx, cx, bottomY, earned, popLift = 0) {
  const pal = earned
    ? { o: '#5C3206', d: '#D98A16', m: '#FFD257', h: '#FFF3A1', s: '#FFFFFF' }
    : { o: '#161A20', d: '#434C5B', m: '#637085', h: '#8A98B0', s: '#A3B0C6' };

  const x0 = Math.round(cx - 5);
  const y0 = Math.round(bottomY - 10 - popLift);

  // Carved stone plinth socket seated on foreground curb (high contrast for both lit & unlit milestones!)
  ctx.fillStyle = '#14181E';
  ctx.fillRect(cx - 6, bottomY - 1, 13, 3);
  ctx.fillStyle = earned ? '#6B5A3C' : '#4C5667';
  ctx.fillRect(cx - 5, bottomY - 1, 11, 2);
  ctx.fillStyle = earned ? '#D9A74A' : '#738096';
  ctx.fillRect(cx - 4, bottomY - 1, 9, 1);

  // Stepped amber plinth glint behind earned star
  if (earned) {
    ctx.fillStyle = popLift > 0 ? 'rgba(255, 210, 87, 0.24)' : 'rgba(255, 210, 87, 0.14)';
    ctx.fillRect(x0 - 2, y0 - 1, 15, 11);
    ctx.fillStyle = popLift > 0 ? 'rgba(255, 210, 87, 0.36)' : 'rgba(255, 210, 87, 0.24)';
    ctx.fillRect(x0, y0 + 1, 11, 8);
  }

  for (let r = 0; r < STAR_ART.length; r++) {
    const row = STAR_ART[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x0 + c, y0 + r, 1, 1);
    }
  }
  if (earned) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x0 + 5, y0 + 2, 1, 1);
    ctx.fillRect(x0 + 3, y0 + 4, 1, 1);
    if (popLift > 0) {
      ctx.fillRect(x0 + 5, y0 - 2, 1, 1);
      ctx.fillRect(x0 + 4, y0 - 1, 3, 1);
      ctx.fillRect(x0 + 5, y0, 1, 1);
    }
  }
}

function drawHangingLantern(ctx, lx, beamBottomY, chainLen, glowOn, wallYMax) {
  const bodyY = beamBottomY + chainLen;
  // Stepped 3-band concentric warm amber light pool (strictly pixel-rect steps, zero smooth gradients!)
  if (glowOn) {
    const stepDraw = (rx, ry, alpha) => {
      const x0 = Math.max(0, lx - rx);
      const y0 = Math.max(beamBottomY, bodyY + 2 - ry);
      const y1 = Math.min(wallYMax, bodyY + 3 + ry);
      if (y1 > y0) {
        ctx.fillStyle = `rgba(255, 198, 92, ${alpha})`;
        ctx.fillRect(x0, y0, rx * 2 + 1, y1 - y0);
      }
    };
    stepDraw(14, 10, 0.08);
    stepDraw(9, 7, 0.14);
    stepDraw(5, 4, 0.24);
  }

  // Iron chain
  ctx.fillStyle = '#1E232B';
  for (let y = beamBottomY; y < bodyY; y++) {
    ctx.fillRect(lx, y, 1, 1);
  }
  // Lantern cap, glass & base (5x6 virtual px)
  ctx.fillStyle = '#252B34';
  ctx.fillRect(lx - 2, bodyY, 5, 1);
  ctx.fillRect(lx - 1, bodyY - 1, 3, 1);
  ctx.fillStyle = '#2B313B';
  ctx.fillRect(lx - 2, bodyY + 1, 1, 4);
  ctx.fillRect(lx + 2, bodyY + 1, 1, 4);
  ctx.fillRect(lx - 2, bodyY + 5, 5, 1);

  if (glowOn) {
    ctx.fillStyle = '#FFD257';
    ctx.fillRect(lx - 1, bodyY + 1, 3, 4);
    ctx.fillStyle = '#FFF7C2';
    ctx.fillRect(lx, bodyY + 2, 1, 2);
  } else {
    ctx.fillStyle = '#475060';
    ctx.fillRect(lx - 1, bodyY + 1, 3, 4);
  }
}

// Draw handcrafted pixel-art Timber Exit Archway (split into full back+posts vs upper lintel over receding rails)
function drawExitArchway(ctx, x0, y0, w, h, ready, pass, pulseAmt = 0) {
  const innerX = x0 + 5;
  const innerW = w - 10;
  const innerTop = y0 + 7;
  const innerH = h - 7;

  if (pass === 'base') {
    // Stepped warm amber glow spilling onto wall when 1★+ earned
    if (ready) {
      const outerA = 0.12 + pulseAmt * 0.10;
      const innerA = 0.20 + pulseAmt * 0.12;
      ctx.fillStyle = `rgba(255, 210, 87, ${outerA.toFixed(3)})`;
      ctx.fillRect(x0 - 6, y0 - 2, w + 12, h + 4);
      ctx.fillStyle = `rgba(255, 210, 87, ${innerA.toFixed(3)})`;
      ctx.fillRect(x0 - 3, y0 + 1, w + 6, h + 1);
    }

    // Dark recessed stone tunnel threshold interior
    ctx.fillStyle = '#120E0B';
    ctx.fillRect(innerX, innerTop, innerW, innerH);

    // Warm exit shaft light & crisp golden upward chevron when 1★+ unlocked
    if (ready) {
      ctx.fillStyle = '#4E3112';
      ctx.fillRect(innerX + 1, innerTop + 1, innerW - 2, innerH - 1);
      ctx.fillStyle = '#855218';
      ctx.fillRect(innerX + 2, innerTop + 2, innerW - 4, innerH - 4);
      ctx.fillStyle = '#C98A28';
      ctx.fillRect(innerX + 4, innerTop + 4, innerW - 8, innerH - 8);
      ctx.fillStyle = '#FFD257';
      ctx.fillRect(innerX + 6, innerTop + 6, innerW - 12, innerH - 12);

      // Bold pixel-art upward chevron ▲ inside glowing doorway (zero thin cross/dagger!)
      const cx = Math.floor(innerX + innerW / 2);
      const cy = innerTop + 6;
      const chevRows = [
        { dy: 0, hw: 0 },
        { dy: 1, hw: 1 },
        { dy: 2, hw: 2 },
        { dy: 3, hw: 3 },
        { dy: 4, hw: 4 },
      ];
      ctx.fillStyle = '#4A2806';
      chevRows.forEach(({ dy, hw }) => {
        ctx.fillRect(cx - hw - 1, cy + dy, hw * 2 + 3, 2);
      });
      ctx.fillStyle = '#FFF9D6';
      ctx.fillRect(cx, cy, 1, 2);
      ctx.fillRect(cx - 1, cy + 1, 3, 1);
      ctx.fillRect(cx - 2, cy + 2, 2, 1);
      ctx.fillRect(cx + 1, cy + 2, 2, 1);
      ctx.fillRect(cx - 3, cy + 3, 2, 1);
      ctx.fillRect(cx + 2, cy + 3, 2, 1);
      ctx.fillRect(cx - 4, cy + 4, 2, 1);
      ctx.fillRect(cx + 3, cy + 4, 2, 1);
      // Secondary echo chevron lower for crisp upward exit readability
      const cy2 = cy + 6;
      ctx.fillStyle = '#6E3E0B';
      for (let row = 0; row <= 2; row++) {
        ctx.fillRect(cx - row - 1, cy2 + row, 2, 1);
        ctx.fillRect(cx + row, cy2 + row, 2, 1);
      }
    } else {
      // Subtle cool recessed cavern arch hint inside locked doorway
      ctx.fillStyle = '#1D1815';
      ctx.fillRect(innerX + 3, innerTop + 2, innerW - 6, innerH - 2);
      ctx.fillStyle = '#251F1B';
      ctx.fillRect(innerX + 5, innerTop + 4, innerW - 10, innerH - 5);
    }

    // Timber side posts (outer dark outline + warm oak + highlight grain)
    const drawPost = (px) => {
      ctx.fillStyle = '#1E140C';
      ctx.fillRect(px, y0 + 5, 5, h - 5);
      ctx.fillStyle = '#6B4423';
      ctx.fillRect(px + 1, y0 + 6, 3, h - 6);
      ctx.fillStyle = '#926036';
      ctx.fillRect(px + 1, y0 + 6, 1, h - 6);
      ctx.fillStyle = '#4A2E17';
      ctx.fillRect(px + 3, y0 + 6, 1, h - 6);
      // Stone plinth base at bottom of post
      ctx.fillStyle = '#3A404B';
      ctx.fillRect(px, y0 + h - 3, 5, 3);
      ctx.fillStyle = '#565F6F';
      ctx.fillRect(px + 1, y0 + h - 3, 3, 1);
    };
    drawPost(x0);
    drawPost(x0 + w - 5);

    // Corner diagonal knee-braces
    ctx.fillStyle = '#59371B';
    ctx.fillRect(x0 + 5, y0 + 7, 3, 2);
    ctx.fillRect(x0 + 5, y0 + 9, 2, 2);
    ctx.fillRect(x0 + w - 8, y0 + 7, 3, 2);
    ctx.fillRect(x0 + w - 7, y0 + 9, 2, 2);
    return;
  }

  // Pass === 'lintel': heavy overhead crossbeam + iron straps + crown lantern stamped OVER receding rails
  ctx.fillStyle = '#1E140C';
  ctx.fillRect(x0 - 2, y0 + 1, w + 4, 6);
  ctx.fillStyle = '#734925';
  ctx.fillRect(x0 - 1, y0 + 2, w + 2, 4);
  ctx.fillStyle = '#9E693B';
  ctx.fillRect(x0 - 1, y0 + 2, w + 2, 1);
  ctx.fillStyle = '#4D3018';
  ctx.fillRect(x0 - 1, y0 + 5, w + 2, 1);
  // Wrought-iron brackets & steel rivets
  ctx.fillStyle = '#2B323D';
  ctx.fillRect(x0 + 1, y0 + 2, 3, 4);
  ctx.fillRect(x0 + w - 4, y0 + 2, 3, 4);
  ctx.fillStyle = '#8B96A8';
  ctx.fillRect(x0 + 2, y0 + 3, 1, 1);
  ctx.fillRect(x0 + w - 3, y0 + 3, 1, 1);

  // Archway mounted lantern on top center
  const lx = Math.floor(x0 + w / 2);
  ctx.fillStyle = '#232932';
  ctx.fillRect(lx - 2, y0 - 3, 5, 4);
  if (ready) {
    ctx.fillStyle = '#FFD257';
    ctx.fillRect(lx - 1, y0 - 2, 3, 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(lx, y0 - 2, 1, 1);
  } else {
    ctx.fillStyle = '#495262';
    ctx.fillRect(lx - 1, y0 - 2, 3, 2);
  }
}

// Handcrafted 26x21 virtual px Mine Cart (split into BACK cavity and FRONT wall+wheels for true 3-layer sandwich!)
const CART_W = 26;
const CART_H = 21;

function drawCartBack(ctx, x0, y0) {
  // Back wall upper rim (gives 3/4 interior depth where ore sits!)
  ctx.fillStyle = '#1B1109';
  ctx.fillRect(x0 + 2, y0, CART_W - 4, 3);
  ctx.fillStyle = '#7C4E27';
  ctx.fillRect(x0 + 3, y0 + 1, CART_W - 6, 1);
  // Left & right angled upper side walls framing the interior cavity
  ctx.fillStyle = '#1B1109';
  ctx.fillRect(x0 + 1, y0 + 1, 2, 6);
  ctx.fillRect(x0 + CART_W - 3, y0 + 1, 2, 6);
  ctx.fillStyle = '#6E4523';
  ctx.fillRect(x0 + 2, y0 + 2, 1, 5);
  ctx.fillRect(x0 + CART_W - 3, y0 + 2, 1, 5);
  // Dark interior cavity shadow bed
  ctx.fillStyle = '#17110D';
  ctx.fillRect(x0 + 3, y0 + 2, CART_W - 6, 7);
  ctx.fillStyle = '#2B1E14';
  ctx.fillRect(x0 + 4, y0 + 2, CART_W - 8, 2);
}

function drawCartFront(ctx, x0, y0) {
  // Outer dark outline of front body
  ctx.fillStyle = '#1A1109';
  ctx.fillRect(x0, y0 + 5, CART_W, 11);
  ctx.fillRect(x0 + 1, y0 + 15, CART_W - 2, 2);

  // Heavy top reinforced steel lip rim
  ctx.fillStyle = '#333A46';
  ctx.fillRect(x0 + 1, y0 + 5, CART_W - 2, 2);
  ctx.fillStyle = '#7A869A';
  ctx.fillRect(x0 + 1, y0 + 5, CART_W - 2, 1);

  // Warm planked oak front wall (3 horizontal timber boards!)
  const boardCols = [
    ['#A86B36', '#945B2C', '#563317'],
    ['#9C6130', '#875024', '#4B2B12'],
    ['#8A5326', '#72421C', '#3F230E'],
  ];
  boardCols.forEach(([hi, mid, lo], idx) => {
    const by = y0 + 7 + idx * 3;
    ctx.fillStyle = hi;
    ctx.fillRect(x0 + 1, by, CART_W - 2, 1);
    ctx.fillStyle = mid;
    ctx.fillRect(x0 + 1, by + 1, CART_W - 2, 1);
    ctx.fillStyle = lo;
    ctx.fillRect(x0 + 1, by + 2, CART_W - 2, 1);
  });

  // Twin vertical wrought-iron corner brackets + edge straps + steel rivets
  const drawStrap = (sx) => {
    ctx.fillStyle = '#2A313C';
    ctx.fillRect(sx, y0 + 6, 3, 10);
    ctx.fillStyle = '#535E70';
    ctx.fillRect(sx + 1, y0 + 6, 1, 9);
    ctx.fillStyle = '#B8C4D6';
    ctx.fillRect(sx + 1, y0 + 8, 1, 1);
    ctx.fillRect(sx + 1, y0 + 12, 1, 1);
  };
  drawStrap(x0 + 1);
  drawStrap(x0 + CART_W - 4);
  // Subtle center iron brace
  ctx.fillStyle = '#2A313C';
  ctx.fillRect(x0 + 12, y0 + 7, 2, 8);
  ctx.fillStyle = '#7A869A';
  ctx.fillRect(x0 + 12, y0 + 8, 1, 1);
  ctx.fillRect(x0 + 12, y0 + 13, 1, 1);

  // Steel axle chassis bar beneath wooden bed
  ctx.fillStyle = '#1E232B';
  ctx.fillRect(x0 + 2, y0 + 16, CART_W - 4, 2);
  ctx.fillStyle = '#4B5566';
  ctx.fillRect(x0 + 3, y0 + 16, CART_W - 6, 1);

  // Two chunky spoked iron wheels (5x5 virtual px seated cleanly on the front steel rail!)
  const drawWheel = (wx, wy) => {
    ctx.fillStyle = '#15191F';
    ctx.fillRect(wx + 1, wy, 3, 5);
    ctx.fillRect(wx, wy + 1, 5, 3);
    ctx.fillStyle = '#596375';
    ctx.fillRect(wx + 1, wy + 1, 3, 3);
    ctx.fillStyle = '#8B96A8';
    ctx.fillRect(wx + 1, wy + 1, 2, 1);
    ctx.fillStyle = '#2B313C';
    ctx.fillRect(wx + 2, wy + 1, 1, 3);
    ctx.fillRect(wx + 1, wy + 2, 3, 1);
    // Brass hubcap rivet
    ctx.fillStyle = '#D9A74A';
    ctx.fillRect(wx + 2, wy + 2, 1, 1);
  };
  drawWheel(x0 + 3, y0 + 16);
  drawWheel(x0 + CART_W - 8, y0 + 16);
}

// Module-level reusable virtual pixel buffers (zero GC churn on score ticks)
let bgBuf = null;
let frontBuf = null;
let backBuf = null;
let lintelBuf = null;
let starBuf = null;

function ensureBuf(cur, w, h) {
  if (!cur) cur = document.createElement('canvas');
  if (cur.width !== w || cur.height !== h) {
    cur.width = w;
    cur.height = h;
  }
  return cur;
}

export function renderCartDiorama({
  canvas, b, shownScore, cartBounceT, dpr, hitBtn, exitBtn, pileSprites,
  wheelOutT = 0, starPopIdx = -1, starPopT = 0, mineGroan = false, now = 0,
}) {
  const at = b.def.starAt || [];
  const stars = starsFromScore(shownScore, at);
  const W = canvas.parentElement?.clientWidth || 373;
  const H = canvas.parentElement?.clientHeight || 104;
  const targetW = Math.round(W * dpr);
  const targetH = Math.round(H * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const gw = Math.max(120, Math.round(W / PX));
  const gh = Math.max(40, Math.round(H / PX));
  bgBuf = ensureBuf(bgBuf, gw, gh);
  const pctx = bgBuf.getContext('2d');
  pctx.imageSmoothingEnabled = false;
  pctx.clearRect(0, 0, gw, gh);

  // Vertical layout coordinates in virtual pixel space
  const curbY = gh - 12;          // Carved stone foreground curb where standing stars sit
  const floorY = curbY - 12;      // Back wall meets packed earth trackbed
  const railBackY = floorY + 3;   // Rear steel rail
  const railFrontY = floorY + 8;  // Foreground steel rail where cart wheels rest

  // 1) Layer-themed pixel rock back wall (tiled 16x16 virtual px rock sprite + recessed cavern glaze)
  const rockImg = spriteImg(b.def.rock) || spriteImg('dirt');
  if (rockImg) {
    for (let row = 0, y = 0; y < floorY + 2; row++, y += 16) {
      const ox = (row % 2 === 1) ? -8 : 0;
      for (let x = ox; x < gw; x += 16) {
        pctx.drawImage(rockImg, x, y, 16, 16);
      }
    }
  } else {
    pctx.fillStyle = '#38404B';
    pctx.fillRect(0, 0, gw, floorY + 2);
  }
  // Recessed atmospheric cavern glaze (lets layer color/texture whisper through without competing with the bright board!)
  pctx.fillStyle = 'rgba(14, 18, 24, 0.62)';
  pctx.fillRect(0, 0, gw, floorY + 1);
  // Crisp dark ceiling shadow band under beam & subtle side edge depth
  pctx.fillStyle = 'rgba(10, 12, 18, 0.42)';
  pctx.fillRect(0, 0, gw, 7);
  pctx.fillStyle = 'rgba(10, 12, 18, 0.25)';
  pctx.fillRect(0, 0, 5, floorY);

  // 2) Exit Archway anchor (flush near right wall)
  const doorW = 28;
  const doorH = 29;
  const doorX = gw - doorW - 3;
  const doorY = Math.max(4, railBackY - doorH + 3);
  const doorCenterX = doorX + Math.floor(doorW / 2);
  const doorThresholdY = doorY + doorH - 3;

  // 3) Overhead timber mine-shaft crossbeam & vertical support posts (skip right exit zone!)
  pctx.fillStyle = '#1D130B';
  pctx.fillRect(0, 0, gw, 4);
  pctx.fillStyle = '#6B4525';
  pctx.fillRect(0, 0, gw, 3);
  pctx.fillStyle = '#8F5E34';
  pctx.fillRect(0, 0, gw, 1);
  pctx.fillStyle = '#472D17';
  pctx.fillRect(0, 2, gw, 1);

  const postSpacing = Math.max(48, Math.floor((doorX - 10) / 3));
  const lanternXs = [];
  for (let px = 14; px < doorX - 12; px += postSpacing) {
    // Timber vertical support post + knee braces
    pctx.fillStyle = '#1B120A';
    pctx.fillRect(px, 3, 5, floorY - 2);
    pctx.fillStyle = '#5C3B20';
    pctx.fillRect(px + 1, 3, 3, floorY - 2);
    pctx.fillStyle = '#80542E';
    pctx.fillRect(px + 1, 3, 1, floorY - 2);
    pctx.fillStyle = '#3C2512';
    pctx.fillRect(px + 3, 3, 1, floorY - 2);
    // Diagonal knee braces up to overhead beam
    pctx.fillStyle = '#4F321A';
    pctx.fillRect(px - 2, 4, 2, 2);
    pctx.fillRect(px - 1, 6, 1, 2);
    pctx.fillRect(px + 5, 4, 2, 2);
    pctx.fillRect(px + 5, 6, 1, 2);
    // Iron rivet on beam
    pctx.fillStyle = '#8C97A9';
    pctx.fillRect(px + 2, 1, 1, 1);

    const lx = px + Math.floor(postSpacing / 2);
    if (lx < doorX - 10) lanternXs.push(lx);
  }
  // Ensure at least 2 lanterns symmetrically across the tunnel
  if (lanternXs.length === 0) {
    lanternXs.push(Math.round(doorX * 0.35), Math.round(doorX * 0.72));
  }
  lanternXs.forEach((lx) => drawHangingLantern(pctx, lx, 4, 4, true, floorY + 1));

  // Subtle ambient warm dust/ember motes when animated (now > 0; skipped for deterministic golden screenshots!)
  if (now > 0) {
    const tSec = now / 1000;
    for (let i = 0; i < 5; i++) {
      const mx = Math.round(((i * 37 + 18 + Math.sin(tSec * 0.45 + i * 1.9) * 6) % Math.max(20, doorX - 10)) + 4);
      const my = Math.round(8 + ((i * 11 + tSec * (1.8 + (i % 3) * 0.5)) % Math.max(12, floorY - 12)));
      const a = 0.22 + 0.20 * Math.sin(tSec * 1.6 + i * 2.1);
      pctx.fillStyle = `rgba(255, 224, 130, ${a.toFixed(2)})`;
      pctx.fillRect(mx, my, 1, 1);
    }
  }

  // 4) Packed earth trackbed (zero plain flat gradient!)
  pctx.fillStyle = '#2B231C';
  pctx.fillRect(0, floorY, gw, curbY - floorY);
  pctx.fillStyle = '#1B1510';
  pctx.fillRect(0, floorY, gw, 1);
  pctx.fillStyle = '#392F26';
  pctx.fillRect(0, floorY + 1, gw, curbY - floorY - 2);
  // Subtle deterministic gravel/earth pixel speckles along trackbed
  for (let y = floorY + 1; y < curbY; y++) {
    for (let x = 0; x < gw; x++) {
      const h = pHash(x, y, b.idx || 0);
      if (h > 0.90) {
        pctx.fillStyle = '#4C3F33';
        pctx.fillRect(x, y, 1, 1);
      } else if (h < 0.08) {
        pctx.fillStyle = '#211A14';
        pctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Foreground carved stone curb with masonry joints
  pctx.fillStyle = '#1B1F26';
  pctx.fillRect(0, curbY, gw, 1);
  pctx.fillStyle = '#464E5C';
  pctx.fillRect(0, curbY + 1, gw, 1);
  pctx.fillStyle = '#2E343F';
  pctx.fillRect(0, curbY + 2, gw, gh - curbY - 2);
  pctx.fillStyle = '#20242C';
  pctx.fillRect(0, gh - 2, gw, 2);
  for (let x = 14; x < gw; x += 22) {
    pctx.fillStyle = '#20242C';
    pctx.fillRect(x, curbY + 2, 1, gh - curbY - 4);
    pctx.fillStyle = '#3A414E';
    pctx.fillRect(x + 1, curbY + 2, 1, gh - curbY - 5);
  }
  for (let y = curbY + 3; y < gh - 2; y++) {
    for (let x = 0; x < gw; x++) {
      const h = pHash(x, y, 71);
      if (h > 0.93) {
        pctx.fillStyle = '#3D4554';
        pctx.fillRect(x, y, 1, 1);
      } else if (h < 0.05) {
        pctx.fillStyle = '#222730';
        pctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 5) Exit Archway base behind receding rails (gently pulses when mineGroan urgency is active)
  const pulseAmt = (stars >= 1 && mineGroan && now > 0) ? (0.5 + 0.5 * Math.sin(now / 360)) : 0;
  drawExitArchway(pctx, doorX, doorY, doorW, doorH, stars >= 1, 'base', pulseAmt);

  // 6) Edge-to-Edge Pixel Track & Sleepers (starts flush at x = 0 — ZERO left dead-end, clean curve into archway!)
  const curveStartX = doorX - 20;
  const sampleRail = (t, which) => {
    if (t <= 0.80) {
      const u = t / 0.80;
      return {
        x: curveStartX * u,
        y: which === 'back' ? railBackY : railFrontY,
        curved: false,
      };
    }
    const u = (t - 0.80) / 0.20;
    const x0 = curveStartX;
    const y0 = which === 'back' ? railBackY : railFrontY;
    const x1 = which === 'back' ? doorCenterX - 6 : doorCenterX + 1;
    const y1 = y0;
    const x2 = which === 'back' ? doorCenterX - 3 : doorCenterX + 2;
    const y2 = doorThresholdY;
    const inv = 1 - u;
    return {
      x: inv * inv * x0 + 2 * inv * u * x1 + u * u * x2,
      y: inv * inv * y0 + 2 * inv * u * y1 + u * u * y2,
      curved: true,
    };
  };

  // Wooden sleepers (ties) drawn strictly on integer pixels from x = 0 smoothly into the archway
  const tieCount = Math.max(24, Math.floor(gw / 6));
  for (let i = 0; i <= tieCount; i++) {
    const t = i / tieCount;
    const pb = sampleRail(t, 'back');
    const pf = sampleRail(t, 'front');
    const bx = Math.round(pb.x);
    const by = Math.round(pb.y);
    const fx = Math.round(pf.x);
    const fy = Math.round(pf.y);
    const tieW = t > 0.86 ? 1 : 2;
    const steps = Math.max(1, Math.abs(fy - by), Math.abs(fx - bx));
    for (let s = -1; s <= steps + 1; s++) {
      const r = s / steps;
      const px = Math.round(bx + (fx - bx) * r);
      const py = Math.round(by + (fy - by) * r);
      pctx.fillStyle = '#1C120B';
      pctx.fillRect(px, py + 1, tieW, 1);
      pctx.fillStyle = s === -1 || s === steps + 1 ? '#472E19' : '#734B2A';
      pctx.fillRect(px, py, tieW, 1);
    }
  }

  // Thin crisp 1px pixel steel rails (ZERO thick white wedge smearing on curve!)
  const drawPixelRail = (which, colShadow, colMid, colHi) => {
    const steps = Math.max(140, gw * 2);
    let lastKey = '';
    for (let i = 0; i <= steps; i++) {
      const pt = sampleRail(i / steps, which);
      const rx = Math.round(pt.x);
      const ry = Math.round(pt.y);
      const key = `${rx},${ry}`;
      if (key === lastKey) continue;
      lastKey = key;
      // Uniform crisp steel tone across straight & curved rail segments (no value jump at jamb!)
      pctx.fillStyle = colShadow;
      pctx.fillRect(rx, ry + 2, 1, 1);
      pctx.fillStyle = colMid;
      pctx.fillRect(rx, ry + 1, 1, 1);
      pctx.fillStyle = pt.curved ? colMid : colHi;
      pctx.fillRect(rx, ry, 1, 1);
    }
  };
  drawPixelRail('back', '#191D24', '#5C677A', '#8C99B0');
  drawPixelRail('front', '#191D24', '#8A98B0', '#C4D0E2');

  // Re-stamp Exit Archway overhead lintel OVER receding rails so rails visibly enter under the doorway!
  drawExitArchway(pctx, doorX, doorY, doorW, doorH, stars >= 1, 'lintel');

  // 7) Compute Mine Cart position mapped cleanly to star milestones (aligned smoothly with tunnel bay rhythm)
  const starXs = [
    Math.round(curveStartX * 0.30),
    Math.round(curveStartX * 0.60),
    Math.round(curveStartX * 0.90),
  ];
  const s0 = at[0] || 1;
  const s1 = at[1] || s0 + 1;
  const s2 = at[2] || s1 + 1;
  const startX = 18;
  let cartCX;
  if (shownScore <= 0) {
    cartCX = startX;
  } else if (shownScore <= s0) {
    cartCX = startX + (shownScore / s0) * (starXs[0] - startX);
  } else if (shownScore <= s1) {
    cartCX = starXs[0] + ((shownScore - s0) / Math.max(1, s1 - s0)) * (starXs[1] - starXs[0]);
  } else {
    cartCX = starXs[1] + Math.min(1, (shownScore - s1) / Math.max(1, s2 - s1)) * (starXs[2] - starXs[1]);
  }
  const bounceV = cartBounceT > 0 ? Math.round(Math.sin(cartBounceT * Math.PI) * 1.6) : 0;
  const rolling = wheelOutT > 0;
  let cartScale = 1;
  let cartAlpha = 1;
  let cartScreenX;
  let cartScreenY;
  let cartScreenW;
  let cartScreenH;
  let cartCenterScreenX;

  if (!rolling) {
    const cartX0 = Math.round(cartCX - CART_W / 2);
    const cartY0 = Math.round(railFrontY - CART_H + 1 - bounceV);
    // Subtle shadow directly under wheels on trackbed
    pctx.fillStyle = 'rgba(10, 8, 6, 0.58)';
    pctx.fillRect(cartX0 + 2, railFrontY + 1, CART_W - 4, 2);
    // LAYER 1 (Cart Back Wall + Cavity) drawn directly into background buffer
    drawCartBack(pctx, cartX0, cartY0);
    cartScreenX = cartX0 * PX;
    cartScreenY = cartY0 * PX;
    cartScreenW = CART_W * PX;
    cartScreenH = CART_H * PX;
    cartCenterScreenX = Math.round(cartScreenX + cartScreenW / 2);
  } else {
    const clamped = Math.max(0, Math.min(1, wheelOutT));
    const u = clamped * clamped;
    const tStart = Math.min(0.80, (cartCX / Math.max(1, curveStartX)) * 0.80);
    const pt = sampleRail(tStart + (1 - tStart) * u, 'front');
    cartScale = 1 - u * 0.44;
    cartAlpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
    cartScreenW = CART_W * PX * cartScale;
    cartScreenH = CART_H * PX * cartScale;
    const anchorX = pt.x * PX;
    const anchorY = (pt.y + 1) * PX;
    cartScreenX = anchorX - cartScreenW / 2;
    cartScreenY = anchorY - cartScreenH;
    cartCenterScreenX = Math.round(anchorX);
  }

  // 8) Blit entire integer 2x pixel-art diorama to main canvas!
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(bgBuf, 0, 0, gw, gh, 0, 0, gw * PX, gh * PX);

  if (rolling && cartAlpha > 0) {
    // Rolling wheel-out shadow on rail + LAYER 1 (Cart Back Wall) scaled smoothly into tunnel
    ctx.save();
    ctx.globalAlpha = cartAlpha;
    ctx.fillStyle = 'rgba(10, 8, 6, 0.45)';
    ctx.fillRect(cartScreenX + 4 * cartScale, cartScreenY + cartScreenH - 2, cartScreenW - 8 * cartScale, Math.max(2, 4 * cartScale));
    backBuf = ensureBuf(backBuf, CART_W, CART_H);
    const bctx = backBuf.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    bctx.clearRect(0, 0, CART_W, CART_H);
    drawCartBack(bctx, 0, 0);
    ctx.drawImage(backBuf, 0, 0, CART_W, CART_H, cartScreenX, cartScreenY, cartScreenW, cartScreenH);
    ctx.restore();
  }

  // LAYER 2 (Clipped Rarity-Sorted Haul Pile — crisp 32x32 sprites sitting strictly INSIDE the cart bed!)
  if (pileSprites && pileSprites.length && cartAlpha > 0) {
    const clipLeft = cartScreenX + 5 * cartScale;
    const clipRight = cartScreenX + cartScreenW - 5 * cartScale;
    const clipBottom = cartScreenY + 13 * cartScale;
    ctx.save();
    ctx.globalAlpha = cartAlpha;
    ctx.beginPath();
    ctx.rect(clipLeft, 0, clipRight - clipLeft, clipBottom);
    ctx.clip();
    const scale = cartScreenW / 32;
    for (const it of pileSprites) {
      if (!it.img) continue;
      const sz = it.sz * cartScale;
      const sx = Math.round(cartScreenX + it.cx * scale - sz / 2);
      const sy = Math.round(cartScreenY + it.cy * scale - sz / 2);
      ctx.drawImage(it.img, sx, sy, sz, sz);
    }
    ctx.restore();
  }

  // LAYER 3 (Foreground Oak Planks, Iron Brackets, Steel Lip & Spoked Wheels — drawn OVER haul pile!)
  if (cartAlpha > 0) {
    frontBuf = ensureBuf(frontBuf, CART_W, CART_H);
    const fctx = frontBuf.getContext('2d');
    fctx.imageSmoothingEnabled = false;
    fctx.clearRect(0, 0, CART_W, CART_H);
    drawCartFront(fctx, 0, 0);
    ctx.save();
    ctx.globalAlpha = cartAlpha;
    ctx.drawImage(frontBuf, 0, 0, CART_W, CART_H, cartScreenX, cartScreenY, cartScreenW, cartScreenH);
    ctx.restore();
  }

  // Stamp Exit Archway overhead lintel OVER rolling cart so it visibly disappears under the timber beam!
  if (rolling && wheelOutT > 0.30) {
    lintelBuf = ensureBuf(lintelBuf, gw, gh);
    const lctx = lintelBuf.getContext('2d');
    lctx.imageSmoothingEnabled = false;
    lctx.clearRect(0, 0, gw, gh);
    drawExitArchway(lctx, doorX, doorY, doorW, doorH, stars >= 1, 'lintel');
    ctx.drawImage(lintelBuf, 0, 0, gw, gh, 0, 0, gw * PX, gh * PX);
  }

  // 9) Handcrafted pixel-art Standing Stars along foreground carved stone curb (always crisp & upright!)
  starBuf = ensureBuf(starBuf, gw, gh);
  const sctx = starBuf.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.clearRect(0, 0, gw, gh);
  starXs.forEach((sx, idx) => {
    const popLift = (idx === starPopIdx && starPopT > 0) ? Math.round(Math.sin(starPopT * Math.PI) * 3) : 0;
    drawPixelStar(sctx, sx, gh - 2, (idx + 1) <= stars, popLift);
  });
  ctx.drawImage(starBuf, 0, 0, gw, gh, 0, 0, gw * PX, gh * PX);

  // 10) Sync accessible interactive touch targets (>=44x44px) for Mine Cart & Exit Doorway
  if (hitBtn) {
    hitBtn.style.left = `${Math.max(0, cartCenterScreenX - 30)}px`;
    hitBtn.style.top = `${Math.max(0, cartScreenY - 8)}px`;
    hitBtn.style.width = '60px';
    hitBtn.style.height = '58px';
  }
  if (exitBtn) {
    const dx = doorX * PX;
    const dy = doorY * PX;
    const dw = doorW * PX;
    const dh = doorH * PX;
    exitBtn.style.left = `${dx - 2}px`;
    exitBtn.style.top = `${Math.max(0, dy - 4)}px`;
    exitBtn.style.width = `${Math.max(48, dw + 4)}px`;
    exitBtn.style.height = `${Math.max(48, dh + 6)}px`;
  }

  return {
    liveCartPos: { x: cartCenterScreenX, y: cartScreenY + cartScreenH * 0.34, W, H },
  };
}
