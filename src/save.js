// Atomic offline-first localStorage persistence under dedicated `deepcore-agy-*` keys.
// Never collides with DeepCore v3.0.1 saves, never rolls back progress on missed days,
// and strictly validates saved boards so partial/corrupted state is impossible.
import { BOARD_COUNT, MATS, RECIPES } from './data.js';
import { N, SHAPES } from './core.js';

export const K_PROFILE = 'deepcore-agy-profile';
export const K_RUN = 'deepcore-agy-run';
export const K_BOARD = 'deepcore-agy-board';
export const K_DAILY = 'deepcore-agy-daily'; // the daily dig keeps its own place, so it never replaces the board you left
export const K_LIFE = 'deepcore-agy-life';
export const K_SETTINGS = 'deepcore-agy-settings';

// Last good copy of the long-term progress, and the raw text of any save that could not be read.
export const K_BACKUP = 'deepcore-agy-backup';
const DAMAGED_SUFFIX = '-damaged';

let suppressWrites = false;
let writeFailed = false;
let problemHandler = null;

// The UI registers one handler: called with 'write_failed' the first time a save cannot be written.
export function onStorageProblem(fn) {
  problemHandler = fn;
}

export function setSuppressWrites(flag) {
  suppressWrites = !!flag;
}

export function lsGet(key) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    // Never let the next write destroy a save we could not read.
    if (raw) { try { localStorage.setItem(key + DAMAGED_SUFFIX, raw); } catch {} }
    return null;
  }
}

export function lsHas(key) {
  try { return !!localStorage.getItem(key); } catch { return false; }
}

export function writeBackup(parts) {
  lsSet(K_BACKUP, { at: Date.now(), ...parts });
}

export function readBackup() {
  const b = lsGet(K_BACKUP);
  return b && typeof b === 'object' && !Array.isArray(b) ? b : null;
}

export function lsSet(key, val) {
  if (suppressWrites) return;
  try {
    localStorage.setItem(key, JSON.stringify(val));
    writeFailed = false;
  } catch {
    if (!writeFailed) {
      writeFailed = true;
      if (problemHandler) problemHandler('write_failed');
    }
  }
}

export function lsDel(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function clearAllGameStorage() {
  suppressWrites = true;
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('deepcore-agy-') && k !== 'deepcore-agy-aid' && k !== 'deepcore-agy-analytics')
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
}

export function validBoardSave(b) {
  try {
    if (!b || typeof b !== 'object') return false;
    if (!Array.isArray(b.grid) || b.grid.length !== N || !b.grid.every((r) => Array.isArray(r) && r.length === N)) return false;
    if (!Array.isArray(b.pieces) || b.pieces.length !== 3) return false;
    // Atomic invariant: an active non-over non-reached saved board must never have an empty tray slot!
    // (The daily dig runs out of pieces, so its last few slots may be.)
    if (!b.daily && !b.over && !b.reached && b.pieces.some((p) => !p)) return false;
    if (b.daily && !b.pieces.some(Boolean)) return false;
    const validPiece = (p) => !p || (
      Array.isArray(p.cells) &&
      Array.isArray(p.mats) &&
      p.cells.length === p.mats.length &&
      Number.isInteger(p.sid) &&
      !!SHAPES[p.sid]
    );
    if (!b.pieces.every(validPiece)) return false;
    if (!validPiece(b.nextPiece) || !validPiece(b.nextPiece2)) return false;
    if (!Number.isInteger(b.idx) || b.idx < (b.daily ? -1 : 0) || b.idx >= BOARD_COUNT) return false;
    if (typeof b.score !== 'number' || Number.isNaN(b.score)) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeMat(m) {
  if (!m) return null;
  if (MATS[m]) return m;
  return 'copper';
}

export function sanitizeBelt(arr, cap) {
  const out = [null, null, null];
  if (!Array.isArray(arr)) return out;
  let cursor = 0;
  for (let i = 0; i < arr.length; i++) {
    const m = arr[i];
    if (!m || !RECIPES.some((r) => r.m === m)) continue;
    if (i < cap && !out[i]) {
      out[i] = m;
    } else {
      while (cursor < cap && out[cursor]) cursor++;
      if (cursor < cap) out[cursor] = m;
    }
  }
  return out;
}
