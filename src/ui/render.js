// Canvas renderers for the board, the tray and the Next/Then previews. One art pixel is metrics.u CSS pixels.
import { BASE_MATS, DROPS } from '../data.js';
import { N } from '../core.js';
import { spriteKeyFor } from '../assets.js';
import { G, canPlaceAnywhere, hammerBand, extractorCluster, previewLines } from '../state.js';
import { drawActs, drawBoardFx, drawCracks, isFalling, tileKick } from './effects.js';
import { picUrl, stamp } from './px/engine.js';
import { pieceCanvas, pitFloor } from './px/board.js';

export { isWideLayout } from './px/view.js';

const CELL = 32; // art pixels
export const metrics = { u: 4 / 3, cell: 128 / 3, bs: 128 / 3, trayCell: 64 / 3, dpr: 3 };

// Every art pixel becomes a whole number of canvas pixels, so blocks never blur or wobble
export function sizeBoardCanvas(canvas, u) {
  const k = Math.max(1, Math.round(u * Math.max(1, Math.min(3, window.devicePixelRatio || 1))));
  Object.assign(metrics, { u, cell: CELL * u, bs: CELL * u, dpr: k / u });
  if (canvas.width !== CELL * N * k) canvas.width = canvas.height = CELL * N * k;
}

// What a block is made of: [rock underneath, what sits in it]
export function spriteOf(mat, rock) {
  const base = BASE_MATS.includes(mat) && mat !== 'log'; // a branch lies in the soil like any other find
  return [spriteKeyFor(base ? mat : rock || 'dirt'), base ? null : spriteKeyFor(mat)];
}

const tiles = new Map();
function tileStamp(mat, rock) {
  const id = `${mat}/${rock}`;
  if (tiles.has(id)) return tiles.get(id);
  const [base, over] = spriteOf(mat, rock);
  const cv = document.createElement('canvas');
  cv.width = cv.height = CELL;
  const x = cv.getContext('2d');
  x.drawImage(stamp(base, CELL), 0, 0);
  x.fillStyle = 'rgba(12, 7, 9, 0.42)';
  x.fillRect(0, CELL - 1, CELL, 1);
  x.fillRect(CELL - 1, 0, 1, CELL - 1);
  if (over) {
    const shade = document.createElement('canvas');
    shade.width = shade.height = CELL;
    const s = shade.getContext('2d');
    s.drawImage(stamp(over, CELL), 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = 'rgba(12, 7, 9, 0.5)';
    s.fillRect(0, 0, CELL, CELL);
    x.drawImage(shade, 0, 1);
    x.drawImage(stamp(over, CELL), 0, 0);
  }
  tiles.set(id, cv);
  return cv;
}

// Rare things twinkle: [colour, how many at once]
const TWINKLE = {
  fossil: ['#ffe9a0', 3], treasure: ['#ffe9a0', 3], prismore: ['#d9b8ff', 2],
  gold: ['#fff3b0', 1], ruby: ['#ffd0d8', 1], emerald: ['#d8ffe2', 1], diamond: ['#e8fdff', 1],
};
export function drawTile(ctx, mat, x, y, size, rockMat, now, seed = 0, reduce = false) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tileStamp(mat, rockMat), x, y, size, size);
  const tw = TWINKLE[mat];
  if (!tw || !size) return;
  const u = size / CELL;
  ctx.fillStyle = tw[0];
  for (let k = 0; k < tw[1]; k++) {
    const beat = reduce ? 0.5 : (now / 2600 + seed * 0.37 + k * 0.4) % 1;
    if (beat > 0.34 && !reduce) continue;
    const n = Math.floor(reduce ? seed : now / 2600 + seed * 0.37 + k * 0.4) * 7 + seed * 3 + k * 11;
    const px = x + (8 + (n * 5) % 16) * u, py = y + (7 + (n * 3) % 15) * u, arm = reduce || beat < 0.08 || beat > 0.26 ? 1 : 2;
    ctx.fillRect(px - arm * u, py, (arm * 2 + 1) * u, u);
    ctx.fillRect(px, py - arm * u, u, (arm * 2 + 1) * u);
  }
}

export function drawPieceOnCtx(ctx, p, pitch, ox, oy, alpha, size, rockMat, reduce = false) {
  ctx.save();
  ctx.globalAlpha = alpha;
  p.cells.forEach(([r, c], k) => drawTile(ctx, p.mats[k], ox + c * pitch, oy + r * pitch, size, rockMat, 0, k, reduce));
  ctx.restore();
}

// Square-cornered outline, t thick, inside the box
export function box(ctx, x, y, w, h, t) {
  ctx.fillRect(x, y, w, t);
  ctx.fillRect(x, y + h - t, w, t);
  ctx.fillRect(x, y + t, t, h - t * 2);
  ctx.fillRect(x + w - t, y + t, t, h - t * 2);
}
// One outline round a whole piece, t thick: the piece grown by t, with its own blocks left out
function outlinePiece(ctx, p, ox, oy, s, t, color) {
  const blocks = p.cells.map(([r, c]) => [ox + c * s, oy + r * s]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox - s, oy - s, (p.w + 2) * s, (p.h + 2) * s);
  blocks.forEach(([x, y]) => ctx.rect(x, y, s, s));
  ctx.clip('evenodd');
  ctx.beginPath();
  blocks.forEach(([x, y]) => ctx.rect(x - t, y - t, s + t * 2, s + t * 2));
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

// Sticky Fingers: the rock split into chunks, each with a dark gap round it and a cheesy edge that glows in turn
function drawChunks(ctx, chunks, lifted, cell, now, reduce) {
  const { u } = metrics;
  chunks.forEach((p, i) => {
    if (p === lifted) return;
    const own = new Set(p.cells.map(([r, c]) => `${r},${c}`)), pu = reduce ? 0.8 : 0.62 + 0.38 * Math.sin(now / 240 + i * 1.7);
    for (const [t0, t, color] of [[0, 3, '#160a09'], [3, 1, `rgba(255, 172, 52, ${pu.toFixed(2)})`]]) {
      ctx.fillStyle = color;
      p.cells.forEach(([r, c]) => {
        const x = (p.c0 + c) * cell, y = (p.r0 + r) * cell, a = t0 * u, d = t * u, has = (j, k) => own.has(`${r + j},${c + k}`);
        const up = has(-1, 0), dn = has(1, 0), lf = has(0, -1), rt = has(0, 1), l = lf ? 0 : a, w = cell - l - (rt ? 0 : a), q = up ? 0 : a, h = cell - q - (dn ? 0 : a);
        if (!up) ctx.fillRect(x + l, y + a, w, d);
        if (!dn) ctx.fillRect(x + l, y + cell - a - d, w, d);
        if (!lf) ctx.fillRect(x + a, y + q, d, h);
        if (!rt) ctx.fillRect(x + cell - a - d, y + q, d, h);
      });
    }
  });
}

export function renderBoardFrame(canvas, now, dt, overlayState) {
  const b = G.board;
  if (!b) return;
  const { cell, u, dpr } = metrics;
  const px = cell * N;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const rock = b.def.rock;
  const reduce = !!G.settings.reduce;
  const pv = overlayState.piecePreview;
  const grid = overlayState.lifted?.grid || b.grid; // a chunk in the hand has left the board
  const hl = pv ? previewLines(grid, pv.p, pv.r0, pv.c0) : new Set();

  // Empty squares are holes into bare rock. Blocks sit on top and throw a shadow into them
  ctx.drawImage(pitFloor(), 0, 0, px, px);
  drawActs(ctx, 'ground', cell);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const m = isFalling(r, c) ? null : grid[r][c], [kx, ky] = m ? tileKick(r, c, cell) : [0, 0], x = c * cell + kx, y = r * cell + ky;
      if (m) {
        drawTile(ctx, m, x, y, cell, rock, now, r * N + c, reduce);
        if (hl.has(r * N + c)) { ctx.fillStyle = 'rgba(255, 233, 160, 0.34)'; ctx.fillRect(x, y, cell, cell); }
        continue;
      }
      ctx.fillStyle = 'rgba(8, 4, 7, 0.3)';
      if (grid[r - 1]?.[c] && !isFalling(r - 1, c)) for (const t of [2, 4, 7]) ctx.fillRect(x, y, cell, t * u);
      if (grid[r][c - 1] && !isFalling(r, c - 1)) for (const t of [1, 3]) ctx.fillRect(x, y, t * u, cell);
    }
  }

  if (overlayState.chunks) drawChunks(ctx, overlayState.chunks, overlayState.lifted?.chunk, cell, now, reduce);

  // Cleared blocks cracking apart, before they turn to rubble
  drawCracks(ctx, cell, cell, dt, now, drawTile);

  // The very first move: a glowing gap to fill
  if (b.warmup?.active && !pv) {
    const pu = reduce ? 0.8 : 0.55 + 0.35 * Math.sin(now / 260);
    const { targetRow, targetCol } = b.warmup;
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = `rgba(255, 212, 96, ${(0.28 * pu).toFixed(2)})`;
      ctx.fillRect((targetCol + k) * cell, targetRow * cell, cell, cell);
    }
    ctx.fillStyle = `rgba(255, 233, 160, ${pu.toFixed(2)})`;
    box(ctx, targetCol * cell, targetRow * cell, cell * 3, cell, 2 * u);
  }

  // Where the piece will land, and any line it would clear
  if (pv) {
    const pu = reduce ? 0.95 : 0.76 + 0.24 * Math.sin(now / 130);
    if (hl.size) {
      hl.forEach((k) => {
        const x = (k % N) * cell, y = Math.floor(k / N) * cell;
        ctx.fillStyle = 'rgba(255, 233, 160, 0.3)';
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = `rgba(255, 246, 218, ${pu.toFixed(2)})`;
        box(ctx, x + u, y + u, cell - 2 * u, cell - 2 * u, 2 * u);
      });
    }
    const ox = pv.c0 * cell, oy = pv.r0 * cell;
    drawPieceOnCtx(ctx, pv.p, cell, ox, oy, 1, cell, rock, reduce);
    outlinePiece(ctx, pv.p, ox, oy, cell, 3 * u, '#160a09');
    outlinePiece(ctx, pv.p, ox, oy, cell, 2 * u, `rgba(255, 246, 218, ${pu.toFixed(2)})`);
  }

  // What the held tool would hit
  const aim = overlayState.equipAim;
  if (aim) {
    const pu = reduce ? 0.85 : 0.65 + 0.3 * Math.sin(now / 140);
    const zone = (x, y, w, h, rgb) => {
      ctx.fillStyle = `rgba(${rgb}, 0.3)`;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#160a09';
      box(ctx, x, y, w, h, 3 * u);
      ctx.fillStyle = `rgba(255, 233, 160, ${pu.toFixed(2)})`;
      box(ctx, x, y, w, h, 2 * u);
    };
    if (aim.m === 'blast') {
      const c0 = Math.max(0, aim.c - 1), r0 = Math.max(0, aim.r - 1), c1 = Math.min(N - 1, aim.c + 1), r1 = Math.min(N - 1, aim.r + 1);
      zone(c0 * cell, r0 * cell, (c1 - c0 + 1) * cell, (r1 - r0 + 1) * cell, '240, 122, 36');
    } else if (aim.m === 'drill') {
      if (aim.line === 'row') zone(0, aim.k * cell, px, cell, '255, 212, 96');
      else zone(aim.k * cell, 0, cell, px, '255, 212, 96');
    } else if (aim.m === 'sledgehammer') {
      zone(hammerBand(aim.c)[0][1] * cell, 0, 3 * cell, px, '255, 212, 96');
    } else if (aim.m === 'puffs') {
      zone(0, 0, px, px, '255, 172, 52');
    } else if (aim.m === 'extractor') {
      extractorCluster(b.grid, aim.r, aim.c).forEach(([y, x]) => zone(x * cell, y * cell, cell, cell, '192, 132, 252'));
    }
  }

  // The hint
  const hint = overlayState.hint;
  if (hint && b.pieces[hint.i]) {
    const hp = b.pieces[hint.i], pu = reduce ? 0.9 : 0.65 + 0.35 * Math.sin(now / 200), ox = hint.c0 * cell, oy = hint.r0 * cell;
    drawPieceOnCtx(ctx, hp, cell, ox, oy, 0.55, cell, rock, reduce);
    outlinePiece(ctx, hp, ox, oy, cell, 2 * u, `rgba(255, 212, 96, ${pu.toFixed(2)})`);
  }

  // Falling rubble, dust, sweeps and flashes
  drawBoardFx(ctx, cell, cell, dt);
  drawActs(ctx, 'board', cell);
}

function showPiece(host, p, rock, size) {
  const cv = pieceCanvas(p.cells, p.mats, spriteOf, rock, size);
  cv.className = 'px';
  cv.style.width = `${cv.width * metrics.u}px`;
  cv.style.height = `${cv.height * metrics.u}px`;
  host.replaceChildren(cv);
}

export function renderNextBay(shrink = 0) {
  const b = G.board;
  const bay = document.getElementById('nextBay'), nextBox = document.getElementById('nextPieces'), thenBox = document.getElementById('thenPieceWrap');
  if (!b) return;
  if (shrink !== undefined) renderNextBay.dz = shrink || renderNextBay.dz || 0;
  const sight = G.potions.sight > 0 && !!b.nextPiece2;
  bay.classList.toggle('sight-on', sight);
  if (!b.nextPiece) { nextBox.replaceChildren(); thenBox.replaceChildren(); return; }
  const fit = (p) => Math.min(p.w > 4 ? 6 : p.w > 3 ? 7 : 10, p.h > 4 ? 5 : p.h > 3 ? 6 : p.h > 2 ? 8 : 10) - (p.h > 3 || p.w > 4 ? 0 : renderNextBay.dz);
  showPiece(nextBox, b.nextPiece, b.def.rock, fit(b.nextPiece));
  if (sight) showPiece(thenBox, b.nextPiece2, b.def.rock, fit(b.nextPiece2));
  else thenBox.innerHTML = '<button type="button" class="then-mystery" id="thenMysteryBtn" aria-label="The piece after next is hidden. Tap to find out more"><span class="sign-t">?</span></button>';
}

// Tray blocks are one size on a given screen, whatever is in the tray. boardLayout() leaves room for five in a row, both ways
let trayBlock = 0;
export function setTrayBlock(size) { trayBlock = size; }
export function renderTray(hiddenSlot = -1, hintSlot = -1) {
  const b = G.board;
  if (!b || !trayBlock) return;
  const { u } = metrics, cell = trayBlock;
  metrics.trayCell = cell * u;
  document.querySelectorAll('#pieceTray .tray-slot').forEach((slotEl, i) => {
    const cv = slotEl.querySelector('canvas.piece'), p = b.pieces[i];
    slotEl.classList.toggle('hint', hintSlot === i);
    slotEl.classList.toggle('warmup-glow', !!(b.warmup?.active && b.warmup.slot === i));
    cv.hidden = !p;
    slotEl.classList.toggle('nofit', !!p && !canPlaceAnywhere(b.grid, p));
    if (!p) { cv.dataset.id = ''; return; }
    cv.style.opacity = hiddenSlot === i ? '0' : '1';
    const id = `${cell}/${b.def.rock}/${p.cells}/${p.mats}`;
    if (cv.dataset.id !== id) {
      cv.dataset.id = id;
      const art = pieceCanvas(p.cells, p.mats, spriteOf, b.def.rock, cell);
      cv.width = art.width; cv.height = art.height;
      cv.getContext('2d').drawImage(art, 0, 0);
    }
    cv.style.width = `${cv.width * u}px`;
    cv.style.height = `${cv.height * u}px`;
  });
}

// A sprite on the art grid, drawn `size` art pixels wide
export const pic = (id, size, { shape = false, alt = '', cls = '' } = {}) => `<img src="${picUrl(spriteKeyFor(id), size, shape)}" alt="${alt}" class="pix p${size}${cls ? ` ${cls}` : ''}">`;

// A row of stars as pictures: n lit, and dark ones up to `of`
export const starRow = (n, size = 16, of = n) => `<span class="stars">${pic('hud_star', size).repeat(n)}${pic('hud_star', size, { cls: 'unlit' }).repeat(Math.max(0, of - n))}</span>`;

// One cost: what you have against what you need, with a bar that fills
export function costHtml(k, have, need) {
  const ok = have >= need;
  return `<span class="cost${ok ? ' ok' : ''}" title="${DROPS[k][0]}: you have ${have}, it needs ${need}">${pic(k, 20, { alt: DROPS[k][0] })}`
    + `<span><span class="cost-n"><b>${have}</b>/${need}</span><span class="bar"><i style="width:${Math.min(100, Math.round((have / need) * 100))}%"></i></span></span></span>`;
}

export const STORE_ORES = ['wood', 'bone', 'coal', 'copper', 'iron', 'gold', 'meteorite', 'prismore'];
export const STORE_GEMS = ['ruby', 'emerald', 'diamond'];

// Everything stored at camp, one icon and number each. A dark shape means none yet
export function storeItemsHtml(keys, bank, bumped = []) {
  return keys.map((k) => {
    const n = bank[k] || 0;
    return `<div class="rs-item${n ? '' : ' zero'}${bumped.includes(k) ? ' bump' : ''}" data-k="${k}" title="${DROPS[k][0]} at camp: ${n}">`
      + `${pic(k, 20, { shape: !n, alt: DROPS[k][0] })}<span class="rs-val">${n > 9999 ? `${Math.floor(n / 1000)}k` : n}</span></div>`;
  }).join('');
}
