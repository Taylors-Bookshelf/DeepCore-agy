// Board, Tray, and NEXT Bay pixel-craft canvas renderers.
// Uses all 51 finalized 32x32 PNG sprites with crisp square-cornered tiles,
// full-brightness layer rock under ores/gems, larger Fossil & Treasure with golden shimmer & motes,
// and 2-piece Potion of Sight NEXT preview (2nd piece faded at 45%).
import { BASE_MATS, MATS } from '../data.js';
import { N } from '../core.js';
import { spriteImg, spriteUrl } from '../assets.js';
import { G, canPlaceAnywhere, hammerBand, extractorCluster, previewLines } from '../state.js';
import { drawBoardFx } from './effects.js';

export const SEAM = 2;

export const metrics = {
  cell: 44,
  bs: 42,
  trayCell: 22,
  dpr: Math.max(1, Math.min(3, window.devicePixelRatio || 1)),
};

export function sizeBoardCanvas(canvas) {
  const col = canvas.closest('.board-col-main');
  const stage = canvas.closest('.board-stage');
  const isWide = window.matchMedia('(orientation: landscape) and (min-width: 820px) and (min-height: 560px)').matches;
  const isPortTablet = !isWide && window.innerWidth >= 640;
  const vh = window.innerHeight || 852;
  const chromeBudget = isPortTablet ? 396 : (vh >= 780 ? 402 : (vh >= 700 ? 366 : 298));
  let maxW;
  let availH;
  if (isWide) {
    const colW = (col && col.clientWidth > 200) ? col.clientWidth : (stage ? stage.clientWidth : window.innerWidth * 0.56);
    const colH = (col && col.clientHeight > 200) ? col.clientHeight : (vh - 80);
    maxW = Math.min(colW - 24, 580);
    availH = Math.min(colH - 20, vh - 64, 580);
  } else {
    maxW = isPortTablet ? Math.min(window.innerWidth - 48, 560) : Math.min(window.innerWidth - 24, 420);
    availH = Math.min(maxW, Math.max(232, vh - chromeBudget));
  }
  const size = Math.max(224, Math.min(maxW, availH));
  let cell = Math.max(28, Math.min(72, Math.floor((size + SEAM) / N)));
  // Snap wide tablet cells to exact 2x integer pixel scale (64px sprite tile -> 66px pitch -> 526px board)
  if ((isWide || isPortTablet) && cell >= 66 && cell <= 71) cell = 66;
  else cell = Math.min(cell, 66);
  metrics.cell = cell;
  metrics.bs = metrics.cell - SEAM;
  const px = metrics.cell * N - SEAM;
  metrics.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  canvas.style.width = `${px}px`;
  canvas.style.height = `${px}px`;
  canvas.width = Math.round(px * metrics.dpr);
  canvas.height = Math.round(px * metrics.dpr);
  return px;
}

// Draw a single cell block: full-brightness layer rock underneath ores/branches/gems/specials
export function drawTile(ctx, mat, x, y, size, rockMat, now, seed = 0, reduce = false) {
  ctx.imageSmoothingEnabled = false;
  // Branch ('log') renders embedded inside base Topsoil/Dirt just like every other mineable resource!
  const isBase = BASE_MATS.includes(mat) && mat !== 'log';
  const bgKey = isBase ? mat : (rockMat || 'dirt');
  const bgImg = spriteImg(bgKey);

  // Base square-cornered rock tile
  if (bgImg) {
    ctx.drawImage(bgImg, x, y, size, size);
  } else {
    ctx.fillStyle = '#4B5563';
    ctx.fillRect(x, y, size, size);
  }

  // Subtle 1px crisp pixel bevel highlight/shadow
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(x, y, size, 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(x, y + size - 1, size, 1);

  if (isBase) return;

  const ovImg = spriteImg(mat);
  if (!ovImg) return;

  const isSpecial = mat === 'fossil' || mat === 'treasure';
  const isPrism = mat === 'prismore';
  const pulse = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(now / 360 + seed);

  ctx.save();
  if (isSpecial) {
    // Fossil & Buried Treasure render slightly larger on full-brightness rock with golden shimmer + floating motes
    const scale = reduce ? 0.96 : 0.94 + 0.05 * pulse;
    const sz = size * scale;
    const ox = x + (size - sz) / 2;
    const oy = y + (size - sz) / 2;
    ctx.shadowColor = 'rgba(253, 224, 71, 0.85)';
    ctx.shadowBlur = reduce ? 5 : 5 + 5 * pulse;
    ctx.drawImage(ovImg, ox, oy, sz, sz);
    ctx.shadowBlur = 0;

    // Gentle floating light motes (static soft dots if Reduce Motion is on)
    for (let k = 0; k < 3; k++) {
      const phase = reduce ? 0.45 : ((now / 2000 + seed * 0.17 + k * 0.33) % 1);
      const mx = x + size * (0.2 + k * 0.28);
      const my = y + size * (0.72 - phase * 0.55);
      const alpha = reduce ? 0.65 : Math.sin(phase * Math.PI) * 0.95;
      ctx.fillStyle = `rgba(254, 240, 138, ${alpha.toFixed(2)})`;
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }
  } else {
    const pad = size * 0.05;
    if (isPrism) {
      ctx.shadowColor = pulse > 0.5 ? 'rgba(103, 232, 249, 0.9)' : 'rgba(192, 132, 252, 0.9)';
      ctx.shadowBlur = reduce ? 5 : 5 + 4 * pulse;
    } else if (mat === 'gold') {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.65)';
      ctx.shadowBlur = 4;
    } else if (mat === 'ruby') {
      ctx.shadowColor = 'rgba(244, 63, 94, 0.72)';
      ctx.shadowBlur = 4;
    } else if (mat === 'emerald' || mat === 'diamond') {
      ctx.shadowColor = 'rgba(96, 230, 255, 0.72)';
      ctx.shadowBlur = 4;
    }
    ctx.drawImage(ovImg, x + pad, y + pad, size - pad * 2, size - pad * 2);
  }
  ctx.restore();
}

export function drawPieceOnCtx(ctx, p, pitch, ox, oy, alpha, size, rockMat, reduce = false) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;
  p.cells.forEach(([r, c], k) => {
    drawTile(ctx, p.mats[k], ox + c * pitch, oy + r * pitch, size, rockMat, 0, k, reduce);
  });
  ctx.restore();
}

function outlinePiece(ctx, p, ox, oy, pitch, size, color, w) {
  const set = new Set(p.cells.map(([r, c]) => `${r},${c}`));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  p.cells.forEach(([r, c]) => {
    const x = ox + c * pitch;
    const y = oy + r * pitch;
    if (!set.has(`${r - 1},${c}`)) { ctx.moveTo(x, y); ctx.lineTo(x + size, y); }
    if (!set.has(`${r + 1},${c}`)) { ctx.moveTo(x, y + size); ctx.lineTo(x + size, y + size); }
    if (!set.has(`${r},${c - 1}`)) { ctx.moveTo(x, y); ctx.lineTo(x, y + size); }
    if (!set.has(`${r},${c + 1}`)) { ctx.moveTo(x + size, y); ctx.lineTo(x + size, y + size); }
  });
  ctx.stroke();
  ctx.restore();
}

export function renderBoardFrame(canvas, now, dt, overlayState) {
  const b = G.board;
  if (!b) return;
  const { cell, bs, dpr } = metrics;
  const px = cell * N - SEAM;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, px, px);

  const pal = b.def.palette;
  const rock = b.def.rock;
  const reduce = !!G.settings.reduce;
  const pv = overlayState.piecePreview;
  const hl = pv ? previewLines(b.grid, pv.p, pv.r0, pv.c0) : new Set();

  // 8x8 Grid cells (clean, flat RECESSED negative space for unoccupied squares — NEVER raised pseudo-blocks!)
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = c * cell;
      const y = r * cell;
      ctx.fillStyle = pal.cell;
      ctx.fillRect(x, y, bs, bs);
      // Subtle top/left sunken cavity shadow so empty cells unmistakably read as recessed empty space
      ctx.fillStyle = 'rgba(14, 18, 24, 0.30)';
      ctx.fillRect(x, y, bs, 2);
      ctx.fillRect(x, y, 1, bs);

      const m = b.grid[r][c];
      if (m) {
        drawTile(ctx, m, x, y, bs, rock, now, r * N + c, reduce);
        if (hl.has(r * N + c)) {
          ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
          ctx.fillRect(x, y, bs, bs);
        }
      }
    }
  }

  // Move-1 Warmup glowing target guide
  if (b.warmup?.active && !pv) {
    const pu = reduce ? 0.8 : 0.55 + 0.35 * Math.sin(now / 260);
    const { targetRow, targetCol } = b.warmup;
    for (let k = 0; k < 3; k++) {
      const x = (targetCol + k) * cell;
      const y = targetRow * cell;
      ctx.fillStyle = `rgba(134, 239, 172, ${(0.22 * pu).toFixed(2)})`;
      ctx.fillRect(x, y, bs, bs);
      ctx.strokeStyle = `rgba(134, 239, 172, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, bs - 2, bs - 2);
    }
  }

  // Drag placement preview & line-clear highlight
  if (pv) {
    const pu = reduce ? 0.9 : 0.72 + 0.25 * Math.sin(now / 130);
    if (hl.size) {
      ctx.fillStyle = 'rgba(255, 238, 170, 0.34)';
      ctx.strokeStyle = `rgba(255, 250, 210, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      hl.forEach((k) => {
        const rr = Math.floor(k / N), cc = k % N;
        ctx.fillRect(cc * cell, rr * cell, bs, bs);
        ctx.strokeRect(cc * cell + 1.5, rr * cell + 1.5, bs - 3, bs - 3);
      });
    }
    ctx.fillStyle = 'rgba(255, 238, 170, 0.34)';
    pv.p.cells.forEach(([dr, dc]) => {
      ctx.fillRect((pv.c0 + dc) * cell, (pv.r0 + dr) * cell, bs, bs);
    });
    drawPieceOnCtx(ctx, pv.p, cell, pv.c0 * cell, pv.r0 * cell, 0.92, bs, rock, reduce);
    outlinePiece(ctx, pv.p, pv.c0 * cell, pv.r0 * cell, cell, bs, '#0E0B0D', 5);
    outlinePiece(ctx, pv.p, pv.c0 * cell, pv.r0 * cell, cell, bs, `rgba(255, 248, 220, ${pu.toFixed(2)})`, 2.5);
  }

  // Equipment aim overlay
  const aim = overlayState.equipAim;
  if (aim) {
    const pu = reduce ? 0.78 : 0.55 + 0.35 * Math.sin(now / 140);
    if (aim.m === 'blast') {
      ctx.fillStyle = `rgba(249, 115, 22, ${(0.32 * pu).toFixed(2)})`;
      for (let a = aim.r - 1; a <= aim.r + 1; a++) {
        for (let cc = aim.c - 1; cc <= aim.c + 1; cc++) {
          if (a >= 0 && cc >= 0 && a < N && cc < N) ctx.fillRect(cc * cell, a * cell, bs, bs);
        }
      }
      ctx.strokeStyle = `rgba(253, 224, 71, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      const x0 = Math.max(0, aim.c - 1) * cell;
      const y0 = Math.max(0, aim.r - 1) * cell;
      const w = (Math.min(N - 1, aim.c + 1) - Math.max(0, aim.c - 1) + 1) * cell - SEAM;
      const h = (Math.min(N - 1, aim.r + 1) - Math.max(0, aim.r - 1) + 1) * cell - SEAM;
      ctx.strokeRect(x0, y0, w, h);
    } else if (aim.m === 'drill') {
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.3 * pu).toFixed(2)})`;
      for (let j = 0; j < N; j++) {
        const rr = aim.line === 'row' ? aim.k : j;
        const cc = aim.line === 'row' ? j : aim.k;
        ctx.fillRect(cc * cell, rr * cell, bs, bs);
      }
      ctx.strokeStyle = `rgba(253, 224, 71, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      if (aim.line === 'row') ctx.strokeRect(0, aim.k * cell, px, bs);
      else ctx.strokeRect(aim.k * cell, 0, bs, px);
    } else if (aim.m === 'sledgehammer') {
      const band = hammerBand(aim.c);
      const c0 = band[0][1];
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.24 * pu).toFixed(2)})`;
      band.forEach(([y, x]) => ctx.fillRect(x * cell, y * cell, bs, bs));
      ctx.strokeStyle = `rgba(250, 204, 21, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(c0 * cell, 0, 3 * cell - SEAM, px);
    } else if (aim.m === 'extractor') {
      const cl = extractorCluster(b.grid, aim.r, aim.c);
      ctx.fillStyle = `rgba(192, 132, 252, ${(0.36 * pu).toFixed(2)})`;
      ctx.strokeStyle = `rgba(103, 232, 249, ${pu.toFixed(2)})`;
      ctx.lineWidth = 2;
      cl.forEach(([y, x]) => {
        ctx.fillRect(x * cell, y * cell, bs, bs);
        ctx.strokeRect(x * cell + 1, y * cell + 1, bs - 2, bs - 2);
      });
    }
  }

  // Hint glow
  const hint = overlayState.hint;
  if (hint && b.pieces[hint.i]) {
    const hp = b.pieces[hint.i];
    const pu = reduce ? 0.85 : 0.6 + 0.35 * Math.sin(now / 200);
    ctx.fillStyle = `rgba(245, 200, 91, ${(0.22 * pu).toFixed(2)})`;
    hp.cells.forEach(([r, c]) => ctx.fillRect((hint.c0 + c) * cell, (hint.r0 + r) * cell, bs, bs));
    drawPieceOnCtx(ctx, hp, cell, hint.c0 * cell, hint.r0 * cell, 0.45, bs, rock, reduce);
    outlinePiece(ctx, hp, hint.c0 * cell, hint.r0 * cell, cell, bs, `rgba(245, 200, 91, ${pu.toFixed(2)})`, 2.5);
  }

  // Board-local crack-and-shatter FX
  drawBoardFx(ctx, cell, bs, dt);
}

// Mini pixel piece HTML for the roomy NEXT bay (matches full_art_review_v6.html)
function miniPieceHtml(p, rock, px, opacity = 1) {
  if (!p) return '';
  const grid = Array.from({ length: p.h }, () => Array(p.w).fill(null));
  p.cells.forEach(([r, c], idx) => { grid[r][c] = p.mats[idx]; });
  let cellsHtml = '';
  for (let r = 0; r < p.h; r++) {
    for (let c = 0; c < p.w; c++) {
      const m = grid[r][c];
      if (!m) {
        cellsHtml += `<div style="width:${px}px;height:${px}px"></div>`;
      } else {
        const isBase = BASE_MATS.includes(m) && m !== 'log';
        const bgUrl = spriteUrl(isBase ? m : rock);
        const ovUrl = isBase ? '' : spriteUrl(m);
        cellsHtml += `<div style="position:relative;width:${px}px;height:${px}px;border-radius:1px;overflow:hidden">`
          + `<img src="${bgUrl}" class="pix" style="width:100%;height:100%;display:block" alt="">`
          + (ovUrl ? `<img src="${ovUrl}" class="pix" style="position:absolute;inset:0;width:100%;height:100%" alt="">` : '')
          + `</div>`;
      }
    }
  }
  return `<div style="display:grid;gap:1.5px;grid-template-columns:repeat(${p.w},${px}px);opacity:${opacity}">${cellsHtml}</div>`;
}

export function renderNextBay() {
  const b = G.board;
  const bay = document.getElementById('nextBay');
  const nextBox = document.getElementById('nextPieces');
  const thenBox = document.getElementById('thenPieceWrap');
  if (!bay || !nextBox || !b) return;
  const sightOn = G.potions.sight > 0 && !!b.nextPiece2;
  bay.classList.toggle('sight-on', sightOn);
  const rock = b.def.rock;
  if (!b.nextPiece) {
    nextBox.innerHTML = '';
    if (thenBox) thenBox.innerHTML = '';
    return;
  }
  const calcPx = (p, maxBox) => {
    const dim = Math.max(p.w, p.h, 2);
    return Math.max(8, Math.min(16, Math.floor((maxBox - (dim - 1) * 1.5) / dim)));
  };
  nextBox.innerHTML = miniPieceHtml(b.nextPiece, rock, calcPx(b.nextPiece, 42), 1);

  if (thenBox) {
    if (sightOn) {
      thenBox.innerHTML = miniPieceHtml(b.nextPiece2, rock, calcPx(b.nextPiece2, 38), 0.78);
    } else {
      thenBox.innerHTML = '<button type="button" class="then-mystery" id="thenMysteryBtn" aria-label="Future piece hidden — tap for hint">?</button>';
    }
  }
}

export function renderTray(hiddenSlot = -1, hintSlot = -1) {
  const b = G.board;
  if (!b) return;
  const slots = [...document.querySelectorAll('#pieceTray .tray-slot')];
  if (!slots.length) return;
  const sw = slots[0].clientWidth || 110;
  const sh = slots[0].clientHeight || 96;
  // Uniform scale across all 3 pieces based on the largest piece in the tray (boldly fills slots without touching top-right Re-Roll icon!)
  const maxDim = Math.max(2, ...b.pieces.filter(Boolean).map((p) => Math.max(p.w, p.h)));
  const maxCap = window.innerWidth >= 640 ? 32 : 26;
  const isCompact = sh <= 86;
  const padW = isCompact ? 38 : 30;
  const padH = isCompact ? 22 : 18;
  metrics.trayCell = Math.max(
    11,
    Math.min(maxCap, Math.floor((sw - padW) / maxDim) - 2, Math.floor((sh - padH) / maxDim) - 2)
  );
  const pitch = metrics.trayCell + 2;
  const dpr = metrics.dpr;
  const rock = b.def.rock;
  const reduce = !!G.settings.reduce;

  slots.forEach((slotEl, i) => {
    const cv = slotEl.querySelector('canvas');
    const p = b.pieces[i];
    slotEl.classList.toggle('hint', hintSlot === i);
    slotEl.classList.toggle('warmup-glow', !!(b.warmup?.active && b.warmup.slot === i));
    if (!p) {
      cv.hidden = true;
      slotEl.classList.remove('nofit');
      return;
    }
    const w = p.w * pitch - 2;
    const h = p.h * pitch - 2;
    cv.hidden = false;
    cv.style.opacity = hiddenSlot === i ? '0' : '1';
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawPieceOnCtx(ctx, p, pitch, 0, 0, 1, metrics.trayCell, rock, reduce);
    slotEl.classList.toggle('nofit', !canPlaceAnywhere(b.grid, p));
  });
}
