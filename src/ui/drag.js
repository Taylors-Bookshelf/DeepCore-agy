// Multi-touch-safe drag controller for 3-Piece Tray AND Belt Equipment.
// Tracks exact `activePointerId` so a stray second finger never breaks or hijacks an active drag!
import { N } from '../core.js';
import { spriteImg } from '../assets.js';
import { G, fitsAt } from '../state.js';
import { SEAM, drawPieceOnCtx, metrics } from './render.js';
import { unlockAudio } from '../audio.js';

export function createDragManager({ boardCanvas, ghostCanvas, isBlocked, onStateChange, onPieceDrop, onEquipDrop }) {
  let active = null; // { kind: 'piece'|'equip', pointerId, slotIdx, ... }

  function clearGhost() {
    ghostCanvas.hidden = true;
    ghostCanvas.style.transform = '';
    ghostCanvas.style.opacity = '1';
  }

  function boardCellAt(x, y) {
    const rect = boardCanvas.getBoundingClientRect();
    const c = Math.floor((x - rect.left) / metrics.cell);
    const r = Math.floor((y - rect.top) / metrics.cell);
    return (r >= 0 && c >= 0 && r < N && c < N) ? { r, c } : null;
  }

  function drillLineAt(x, y) {
    const rect = boardCanvas.getBoundingClientRect();
    const margin = metrics.cell * 1.6;
    const band = metrics.cell * 2.1;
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
    if (d[side] > band) return null;
    const col = Math.max(0, Math.min(N - 1, Math.floor((x - rect.left) / metrics.cell)));
    const row = Math.max(0, Math.min(N - 1, Math.floor((y - rect.top) / metrics.cell)));
    return (side === 'top' || side === 'bottom') ? { line: 'col', k: col, side } : { line: 'row', k: row, side };
  }

  function startPieceDrag(e, slotIdx) {
    // Multi-touch safety: ignore if another finger is already dragging, or non-primary mouse button!
    if (active || isBlocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const b = G.board;
    if (!b || b.over || b.reached || !b.pieces[slotIdx]) return;
    e.preventDefault();
    unlockAudio();

    const p = b.pieces[slotIdx];
    const gw = p.w * metrics.cell - SEAM;
    const gh = p.h * metrics.cell - SEAM;
    const dpr = metrics.dpr;
    ghostCanvas.width = Math.round(gw * dpr);
    ghostCanvas.height = Math.round(gh * dpr);
    ghostCanvas.style.width = `${gw}px`;
    ghostCanvas.style.height = `${gh}px`;
    const gx = ghostCanvas.getContext('2d');
    gx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gx.clearRect(0, 0, gw, gh);
    drawPieceOnCtx(gx, p, metrics.cell, 0, 0, 1, metrics.bs, b.def.rock, !!G.settings.reduce);
    ghostCanvas.hidden = false;

    active = {
      kind: 'piece',
      pointerId: e.pointerId,
      slotIdx,
      p,
      gw,
      gh,
      touch: e.pointerType !== 'mouse',
      target: null,
    };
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
    ghostCanvas.hidden = false;

    active = {
      kind: 'equip',
      pointerId: e.pointerId,
      slotIdx,
      m,
      sz,
      touch: e.pointerType !== 'mouse',
      target: null,
    };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    movePointer(e);
  }

  function movePointer(e) {
    if (!active || e.pointerId !== active.pointerId) return;
    const b = G.board;
    if (!b) { cancel(); return; }

    if (active.kind === 'piece') {
      const { p, gw, gh, touch } = active;
      const gxp = e.clientX - gw / 2;
      const gyp = touch ? e.clientY - metrics.cell * 1.15 - gh : e.clientY - gh / 2;
      ghostCanvas.style.transform = `translate3d(${gxp}px, ${gyp}px, 0)`;
      const rect = boardCanvas.getBoundingClientRect();
      const c0 = Math.round((gxp - rect.left) / metrics.cell);
      const r0 = Math.round((gyp - rect.top) / metrics.cell);
      active.target = fitsAt(b.grid, p, r0, c0) ? { r0, c0 } : null;
      ghostCanvas.style.opacity = active.target ? '0.32' : '1';
      onStateChange({
        hiddenSlot: active.slotIdx,
        piecePreview: active.target ? { p, r0: active.target.r0, c0: active.target.c0 } : null,
        equipAim: null,
      });
    } else if (active.kind === 'equip') {
      const lift = active.touch ? metrics.cell * 1.15 : 0;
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
    clearGhost();
    onStateChange({ hiddenSlot: -1, piecePreview: null, equipAim: null });

    if (cancelled) return;
    if (cur.kind === 'piece' && cur.target) {
      onPieceDrop(cur.slotIdx, cur.target.r0, cur.target.c0);
    } else if (cur.kind === 'equip') {
      onEquipDrop(cur.slotIdx, cur.m, cur.target);
    }
  }

  function cancel() {
    if (!active) return;
    active = null;
    clearGhost();
    onStateChange({ hiddenSlot: -1, piecePreview: null, equipAim: null });
  }

  window.addEventListener('pointermove', movePointer);
  window.addEventListener('pointerup', (e) => endPointer(e, false));
  window.addEventListener('pointercancel', (e) => endPointer(e, true));
  window.addEventListener('blur', cancel);

  return {
    startPieceDrag,
    startEquipDrag,
    cancel,
    isDragging: () => !!active,
    activePointerId: () => (active ? active.pointerId : null),
  };
}
