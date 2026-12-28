// Multi-touch-safe drag controller for the tray, belt equipment, and chunks of the board (Sticky Fingers).
// Tracks exact `activePointerId` so a stray second finger never breaks or hijacks an active drag!
import { N } from '../core.js';
import { spriteImg } from '../assets.js';
import { G, fitsAt, gridWithout } from '../state.js';
import { drawPieceOnCtx, metrics } from './render.js';
import { blip, buzz, unlockAudio } from '../audio.js';
import { shakeOffset } from './effects.js';

export function createDragManager({ boardCanvas, ghostCanvas, isBlocked, onStateChange, onPieceDrop, onPieceMiss, onChunkDrop, onEquipDrop, onEquipTap }) {
  let active = null; // { kind: 'piece'|'equip', pointerId, slotIdx, ... }
  let returnTimer = 0;
  const TAP_SLOP = 10; // px a press may wander and still count as a tap

  // Position and cell size of the board as it is on screen right now. Always measured live, so a
  // rotation or resize can never leave the aim working from old numbers.
  function boardFrame() {
    const at = boardCanvas.getBoundingClientRect(), [sx, sy] = shakeOffset(); // a shaking board must not spoil the aim
    const rect = { left: at.left - sx, right: at.right - sx, top: at.top - sy, bottom: at.bottom - sy, width: at.width };
    return { rect, cell: rect.width > 0 ? rect.width / N : metrics.cell };
  }

  function clearGhost() {
    clearTimeout(returnTimer);
    returnTimer = 0;
    ghostCanvas.hidden = true;
    ghostCanvas.style.transition = '';
    ghostCanvas.style.transform = '';
    ghostCanvas.style.opacity = '1';
  }

  function restoreTrayOpacities() {
    document.querySelectorAll('.tray-slot canvas').forEach((cv) => { cv.style.opacity = ''; });
  }

  function placeGhost(now) {
    if (!active || active.kind !== 'piece' || active.tx === undefined) return;
    const dur = G.settings.reduce ? 1 : 140;
    const t = Math.min(1, Math.max(0, (now - active.t0) / dur));
    const k = 1 - Math.pow(1 - t, 3);
    const sx = active.cx - active.gw / 2;
    const sy = active.cy - active.gh / 2;
    const sc = active.k0 + (1 - active.k0) * k;
    const px = Math.round(sx + (active.tx - sx) * k);
    const py = Math.round(sy + (active.ty - sy) * k);
    ghostCanvas.style.transform = sc >= 0.999 ? `translate3d(${px}px, ${py}px, 0)` : `translate3d(${px}px, ${py}px, 0) scale(${sc.toFixed(4)})`;
  }

  function flyBack(cur) {
    if (cur.kind !== 'piece') {
      clearGhost();
      return;
    }
    const ms = G.settings.reduce ? 1 : 190;
    const sx = cur.cx - cur.gw / 2;
    const sy = cur.cy - cur.gh / 2;
    ghostCanvas.style.opacity = '1';
    ghostCanvas.style.transition = `transform ${ms}ms cubic-bezier(0.3, 0.7, 0.3, 1)`;
    ghostCanvas.style.transform = `translate3d(${sx}px, ${sy}px, 0) scale(${cur.k0})`;
    clearTimeout(returnTimer);
    returnTimer = setTimeout(() => {
      returnTimer = 0;
      ghostCanvas.hidden = true;
      ghostCanvas.style.transition = '';
      ghostCanvas.style.opacity = '1';
      restoreTrayOpacities();
    }, ms + 20);
  }

  function wouldClearLine(grid, p, r0, c0) {
    const occ = grid.map((row) => row.map(Boolean));
    for (const [dr, dc] of p.cells) occ[r0 + dr][c0 + dc] = true;
    for (let i = 0; i < N; i++) {
      if (occ[i].every(Boolean) || occ.every((row) => row[i])) return true;
    }
    return false;
  }

  function snapTarget(grid, p, rawR, rawC) {
    // The very first move only lands in its glowing gap, from up to a cell away
    const warm = G.board?.warmup;
    if (warm?.active) {
      const near = Math.hypot(warm.targetRow - rawR, warm.targetCol - rawC) <= 1;
      return near && fitsAt(grid, p, warm.targetRow, warm.targetCol) ? { r0: warm.targetRow, c0: warm.targetCol } : null;
    }
    // Check 4 nearest integer cells around (rawR, rawC) within magnetic radius 0.68 (±0.45 per axis)
    const rFl = Math.floor(rawR);
    const cFl = Math.floor(rawC);
    const cands = [
      [rFl, cFl],
      [rFl, cFl + 1],
      [rFl + 1, cFl],
      [rFl + 1, cFl + 1],
    ];
    let best = null;
    for (const [r0, c0] of cands) {
      const dr = r0 - rawR;
      const dc = c0 - rawC;
      const dist = Math.hypot(dr, dc);
      if (dist > 0.68) continue;
      if (!fitsAt(grid, p, r0, c0)) continue;
      const clears = wouldClearLine(grid, p, r0, c0);
      if (!best || (clears && !best.clears && dist - best.dist <= 0.12) || (clears === best.clears && dist < best.dist)) {
        best = { r0, c0, dist, clears };
      }
    }
    return best ? { r0: best.r0, c0: best.c0 } : null;
  }

  function boardCellAt(x, y) {
    const { rect, cell } = boardFrame();
    const c = Math.floor((x - rect.left) / cell);
    const r = Math.floor((y - rect.top) / cell);
    return (r >= 0 && c >= 0 && r < N && c < N) ? { r, c } : null;
  }

  function drillLineAt(x, y) {
    const { rect, cell } = boardFrame();
    const margin = cell * 1.6;
    if (x < rect.left - margin || x > rect.right + margin || y < rect.top - margin || y > rect.bottom + margin) {
      return null;
    }
    const d = {
      top: Math.abs(y - rect.top),
      bottom: Math.abs(rect.bottom - y),
      left: Math.abs(x - rect.left),
      right: Math.abs(rect.right - x),
    };
    const side = Object.keys(d).reduce((a, b) => (d[a] <= d[b] ? a : b));
    const col = Math.max(0, Math.min(N - 1, Math.floor((x - rect.left) / cell)));
    const row = Math.max(0, Math.min(N - 1, Math.floor((y - rect.top) / cell)));
    return (side === 'top' || side === 'bottom') ? { line: 'col', k: col, side } : { line: 'row', k: row, side };
  }

  function startPieceDrag(e, slotIdx) {
    const p = G.board?.pieces[slotIdx];
    if (!p) return;
    const r = (e.currentTarget.querySelector('canvas') || e.currentTarget).getBoundingClientRect();
    liftPiece(e, { p, slotIdx, cx: r.left + r.width / 2, cy: r.top + r.height / 2, k0: Math.max(0.25, metrics.trayCell / Math.max(1, metrics.cell)) });
  }

  // A chunk of the board itself: { cells, mats, w, h, r0, c0 }
  function startChunkDrag(e, p) {
    const { rect, cell } = boardFrame();
    liftPiece(e, { p, slotIdx: -1, chunk: p, grid: gridWithout(G.board.grid, p), cx: rect.left + (p.c0 + p.w / 2) * cell, cy: rect.top + (p.r0 + p.h / 2) * cell, k0: 1 });
  }

  function liftPiece(e, from) {
    // Multi-touch safety: ignore if another finger is already dragging, or non-primary mouse button!
    if (active || isBlocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const b = G.board;
    if (!b || b.over || b.reached) return;
    e.preventDefault();
    unlockAudio();
    clearTimeout(returnTimer);
    returnTimer = 0;
    ghostCanvas.style.transition = '';
    restoreTrayOpacities();

    const { p } = from;
    const gw = p.w * metrics.cell;
    const gh = p.h * metrics.cell;
    const dpr = metrics.dpr;
    ghostCanvas.width = Math.round(gw * dpr);
    ghostCanvas.height = Math.round(gh * dpr);
    ghostCanvas.style.width = `${gw}px`;
    ghostCanvas.style.height = `${gh}px`;
    const gx = ghostCanvas.getContext('2d');
    gx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gx.imageSmoothingEnabled = false;
    gx.clearRect(0, 0, gw, gh);
    drawPieceOnCtx(gx, p, metrics.cell, 0, 0, 1, metrics.bs, b.def.rock, !!G.settings.reduce);
    ghostCanvas.hidden = false;

    const isTouch = e.pointerType === 'touch';

    active = {
      kind: 'piece',
      pointerId: e.pointerId,
      ...from,
      gw,
      gh,
      t0: performance.now(),
      tx: undefined,
      ty: undefined,
      touch: isTouch,
      target: null,
      lastTargetKey: '',
    };
    if (isTouch) buzz(8);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    movePointer(e);
  }

  function startEquipDrag(e, m, slotIdx) {
    if (active || isBlocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const b = G.board;
    if (!b || b.over || b.reached || G.belt[slotIdx] !== m) return;
    e.preventDefault();
    unlockAudio();
    clearTimeout(returnTimer);
    returnTimer = 0;
    ghostCanvas.style.transition = '';

    const sz = Math.round(metrics.cell * 0.95);
    const dpr = metrics.dpr;
    ghostCanvas.width = Math.round(sz * dpr);
    ghostCanvas.height = Math.round(sz * dpr);
    ghostCanvas.style.width = `${sz}px`;
    ghostCanvas.style.height = `${sz}px`;
    const gx = ghostCanvas.getContext('2d');
    gx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gx.imageSmoothingEnabled = false;
    gx.clearRect(0, 0, sz, sz);
    const img = spriteImg(m);
    if (img) gx.drawImage(img, 0, 0, sz, sz);
    // The ghost and aim appear only once the finger really moves; until then this is a tap.
    ghostCanvas.hidden = true;

    const isTouch = e.pointerType === 'touch';
    active = {
      kind: 'equip',
      pointerId: e.pointerId,
      slotIdx,
      m,
      sz,
      touch: isTouch,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
      target: null,
    };
    if (isTouch) buzz(8);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  }

  function movePointer(e) {
    if (!active || e.pointerId !== active.pointerId) return;
    const b = G.board;
    if (!b) { cancel(); return; }

    if (active.kind === 'piece') {
      const { p, gw, gh, touch } = active;
      const gxp = e.clientX - gw / 2;
      const isLand = window.innerWidth >= 820 && window.innerWidth > window.innerHeight;
      const gyp = touch
        ? (isLand
          ? e.clientY - gh / 2 - Math.min(52, metrics.cell * 0.65)
          : e.clientY - Math.min(metrics.cell * 1.15, 56) - Math.min(gh, metrics.cell * 3.2))
        : e.clientY - gh / 2;
      active.tx = gxp;
      active.ty = gyp;
      placeGhost(performance.now());
      const { rect, cell } = boardFrame();
      const rawC = (gxp - rect.left) / cell;
      const rawR = (gyp - rect.top) / cell;
      const nextTarget = snapTarget(active.grid || b.grid, p, rawR, rawC);
      const nextKey = nextTarget ? `${nextTarget.r0},${nextTarget.c0}` : '';
      if (nextKey && nextKey !== active.lastTargetKey) {
        blip(2400, 0.015, 'sine', 0.014);
      }
      active.lastTargetKey = nextKey;
      active.target = nextTarget;
      ghostCanvas.style.opacity = active.target ? '0' : '1';
      onStateChange({
        hiddenSlot: active.slotIdx,
        piecePreview: active.target ? { p, r0: active.target.r0, c0: active.target.c0 } : null,
        lifted: active.chunk ? { chunk: active.chunk, grid: active.grid } : null,
        equipAim: null,
      });
    } else if (active.kind === 'equip') {
      if (!active.dragging) {
        if (Math.hypot(e.clientX - active.startX, e.clientY - active.startY) < TAP_SLOP) return;
        active.dragging = true;
        ghostCanvas.hidden = false;
      }
      const lift = active.touch ? Math.min(56, metrics.cell * 1.15) : 0;
      const x = e.clientX;
      const y = e.clientY - lift;
      ghostCanvas.style.transform = `translate3d(${x - active.sz / 2}px, ${y - active.sz / 2}px, 0)`;
      const at = active.m === 'drill' ? drillLineAt(x, y) : boardCellAt(x, y);
      active.target = at ? { ...at, m: active.m } : null;
      onStateChange({
        hiddenSlot: -1,
        piecePreview: null,
        equipAim: active.target,
      });
    }
  }

  function endPointer(e, cancelled = false) {
    if (!active || e.pointerId !== active.pointerId) return;
    const cur = active;
    active = null;
    onStateChange({ hiddenSlot: -1, piecePreview: null, equipAim: null });

    if (!cancelled && cur.kind === 'piece' && cur.target) {
      clearGhost();
      restoreTrayOpacities();
      if (cur.chunk) onChunkDrop(cur.chunk, cur.target.r0, cur.target.c0);
      else onPieceDrop(cur.slotIdx, cur.target.r0, cur.target.c0);
      return;
    }
    if (!cancelled && cur.kind === 'equip') {
      clearGhost();
      if (!cur.dragging) {
        onEquipTap(cur.slotIdx, cur.m);
        return;
      }
      onEquipDrop(cur.slotIdx, cur.m, cur.target);
      return;
    }
    if (cur.kind === 'piece') {
      const slotEl = document.querySelector(`.tray-slot[data-slot="${cur.slotIdx}"] canvas`);
      if (slotEl) slotEl.style.opacity = '0';
      flyBack(cur);
      const { rect } = boardFrame();
      const overBoard = e.clientX > rect.left && e.clientX < rect.right && e.clientY > rect.top && e.clientY < rect.bottom;
      if (!cancelled && overBoard) onPieceMiss();
    } else {
      clearGhost();
    }
  }

  function cancel() {
    if (!active) return;
    active = null;
    clearGhost();
    restoreTrayOpacities();
    onStateChange({ hiddenSlot: -1, piecePreview: null, equipAim: null });
  }

  // A piece or item drag is never a scroll. Without this the browser can read a quick release as a
  // scroll flick and swallow the next tap, thinking it was meant to stop the scrolling.
  window.addEventListener('touchmove', (e) => { if (active && e.cancelable) e.preventDefault(); }, { passive: false });
  window.addEventListener('pointermove', movePointer);
  window.addEventListener('pointerup', (e) => endPointer(e, false));
  window.addEventListener('pointercancel', (e) => endPointer(e, true));
  window.addEventListener('blur', cancel);

  return {
    startPieceDrag,
    startChunkDrag,
    startEquipDrag,
    tickGhost: placeGhost,
    drillLineAt,
    boardCellAt,
    cancel,
    isDragging: () => !!active,
    activePointerId: () => (active ? active.pointerId : null),
  };
}
