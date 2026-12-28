// Central game state machine & pure gameplay operations.
// Hard invariants enforced here:
// 1. Atomic Save Integrity: board state commits & saves BEFORE celebratory animations run (reloading mid-animation NEVER blanks a tray slot).
// 2. Potion of Protection Integrity: triggers synchronously on cave-in, consumes Protection cleanly (prot = 0), restores undo with fresh solvable tray, clears undo, and saves atomically — zero reload soft-lock & zero infinite re-roll exploit!
// 3. Blast Charge Integrity: collects center AND neighbor Fossils & Buried Treasure cleanly, never deleting them.
// 4. Zero Special/Potion Points: specials & potions never add or subtract points (that includes lines completed by the Sledgehammer).
//    One exception: a line you complete yourself by moving a chunk with Sticky Fingers scores like any other.
// 5. No Missed-Day Setback: returning after any number of days away leaves map progress 100% intact.
// 6. Rotate: clearing lines charges it (ROTATE_STREAK), one charge turns one tray piece 90 degrees clockwise.

import {
  BELT_MAX, BOARD_COUNT, CORE_IDX, DAILY_HINT_COST, DAILY_ROTATE_COST, DROPS, FOSSIL_SPARE, GRAVITY_CHANCE, HINT_COST, HINT_WAIT_S, ROTATE_COST, MATS,
  POTION_MOVES, PRISM_KEY, RECIPES, ROTATE_STREAK, SCORE, TOOLS, WORKSHOP, ZONES, Z_START,
  allClearBonus, boardParams, boardTag, hashStr, ironRichBoards, idxOf, jOfIdx,
  modifierFor, placePoints, rng, specialHaul, starsFromScore, stepStreak,
  toolCost, toolNeeded, zoneOfIdx,
} from './data.js';
import {
  N, ROTATED_SID, SHAPES, SHAPE_STRS, applyMove, bitOf, chooseNext, chooseTray, countHoles,
  dressPiece, hasLockedHole, orePiece, pickBase, rampD, rankMoves, rotatedPiece, solveCount, wildOf,
} from './core.js';
import { newLife, streakNow, touchStreak } from './meta.js';
import { DAILY_IDX, dailyDef, dailyPlan, dailyStars, dailyWorth, dress } from './daily.js';
import { FOSSILS, fossilById } from './fossils.js';
import { anyRung, openChest, pickGift, rungFor } from './rewards.js';
import {
  K_BOARD, K_DAILY, K_LIFE, K_PROFILE, K_RUN, K_SETTINGS, lsDel, lsGet, lsHas, lsSet, readBackup,
  sanitizeBelt, sanitizeMat, validBoardSave, writeBackup,
} from './save.js';
import { analytics, pacificDay } from './analytics.js';
import { configureAudio } from './audio.js';

export function todayKey() {
  return pacificDay(new Date());
}

export function emptyGrid() {
  return Array.from({ length: N }, () => Array(N).fill(null));
}

export function occBits(grid) {
  let lo = 0, hi = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (grid[r][c]) {
        const [a, b] = bitOf(r, c);
        lo |= a;
        hi |= b;
      }
    }
  }
  return [lo >>> 0, hi >>> 0];
}

export function fitsAt(grid, p, r0, c0) {
  if (!p) return false;
  for (const [r, c] of p.cells) {
    const R = r0 + r, C = c0 + c;
    if (R < 0 || C < 0 || R >= N || C >= N || grid[R][C]) return false;
  }
  return true;
}

export function canPlaceAnywhere(grid, p) {
  if (!p) return false;
  for (let r = 0; r <= N - p.h; r++) {
    for (let c = 0; c <= N - p.w; c++) {
      if (fitsAt(grid, p, r, c)) return true;
    }
  }
  return false;
}

export function freshRun(day) {
  return {
    v: 3,
    seed: `${day}#${Math.floor(Math.random() * 1e9).toString(36)}`,
    started: day,
    day,
    lastClear: '',
    days: 0,
    done: [],
    scores: {},
    boardBest: {},
    stars: {},
    attempts: {},
    fails: {},
    tool: 0,
    prismKey: false,
    wk: {},
    pl: { t: 0, z: {}, b: {} },
    mined: {},
  };
}

export function defaultSettings() {
  const mediaReduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    diff: 'casual',
    boardSide: 'left',
    reduce: mediaReduce,
    large: false,
    sfxOn: true,
    musicOn: true,
    sfxVol: 70,
    musicVol: 50,
  };
}

// Singleton game state object
export const G = {
  screen: 'home',
  settings: defaultSettings(),
  life: newLife(),
  run: freshRun(todayKey()),
  bank: {},
  belt: [null, null, null],
  fragments: 0,
  potions: { luck: 0, rescue: 0, sight: 0, gravity: 0 },
  board: null, // Active board object when playing
  listeners: new Set(),
};

export function emit(event = 'change', payload = null) {
  G.listeners.forEach((fn) => { try { fn(event, payload); } catch {} });
}

export function beltCap() {
  const wk = G.run.wk || {};
  return Math.min(BELT_MAX, 1 + (wk.belt2 ? 1 : 0) + (wk.belt3 ? 1 : 0));
}

export function beltFreeSlot() {
  const cap = beltCap();
  for (let i = 0; i < cap; i++) if (!G.belt[i]) return i;
  return -1;
}

export function runStarsEarned() {
  return Object.values(G.run.stars || {}).reduce((a, b) => a + (b || 0), 0);
}

export function runStarsMax() {
  return ZONES.reduce((a, z) => a + (z.core ? 0 : 3 * z.boards), 0);
}

export function runTotalScore() {
  return Object.values(G.run.scores || {}).reduce((a, b) => a + (b || 0), 0);
}

export function zoneStars(z) {
  const st = G.run.stars || {};
  let got = 0;
  for (let j = 0; j < ZONES[z].boards; j++) got += st[idxOf(z, j)] || 0;
  return { got, max: ZONES[z].core ? 0 : 3 * ZONES[z].boards };
}

export function isDone(idx) {
  return (G.run.done || []).includes(idx);
}

export function frontier() {
  for (let i = 0; i < BOARD_COUNT; i++) if (!isDone(i)) return i;
  return BOARD_COUNT;
}

export function currentZone() {
  return Math.min(ZONES.length - 1, zoneOfIdx(Math.min(frontier(), BOARD_COUNT - 1)));
}

export function hasGateRequirement(idx) {
  if (idx === CORE_IDX) return !!G.run.prismKey;
  const z = zoneOfIdx(idx);
  return (G.run.tool || 0) >= toolNeeded(z);
}

export function isUnlocked(idx) {
  if (idx === 0) return true;
  if (isDone(idx)) return true;
  if (!isDone(idx - 1)) return false;
  if (idx === CORE_IDX) return !!G.run.prismKey;
  if (jOfIdx(idx) === 0) return hasGateRequirement(idx);
  return true;
}

export function isGateWaiting(idx) {
  if (idx === 0 || isDone(idx)) return false;
  if (!isDone(idx - 1)) return false;
  if (idx === CORE_IDX) return !G.run.prismKey;
  return jOfIdx(idx) === 0 && !hasGateRequirement(idx);
}

export function boardDefFor(idx, diffOverride = null, dayOverride = null) {
  const zi = zoneOfIdx(idx);
  const j = jOfIdx(idx);
  const day = dayOverride || G.run.day || todayKey();
  const diff = diffOverride || G.settings.diff || 'casual';
  const rich = ironRichBoards(G.run.seed).has(idx);
  return boardParams(zi, j, modifierFor(day), diff, G.fragments, { ironRich: rich });
}

// The Prism Key stays a secret: 0 = a dark shape, 1 = glowing (Magmastone reached), 2 = shown (The Crust reached).
export function keyStage() {
  const reached = (z) => isUnlocked(Z_START[z]) || isGateWaiting(Z_START[z]);
  if (G.run.prismKey || reached(6)) return 2;
  return reached(5) ? 1 : 0;
}

// The next thing worth saving for: the next tool, or the Prism Key once every tool is forged.
// `k` is the resource furthest from done; `gate` is the board that has to be cleared first.
export function nextGoal() {
  const secret = keyStage() < 2;
  const tier = (G.run.tool || 0) + 1;
  const isKey = tier >= TOOLS.length;
  if (isKey && G.run.prismKey) return null;
  const cost = isKey ? PRISM_KEY.cost : toolCost(tier);
  const gate = isKey ? CORE_IDX - 1 : Z_START[tier] - 1;
  const [k, need] = Object.entries(cost).sort((a, b) => (G.bank[a[0]] || 0) / a[1] - (G.bank[b[0]] || 0) / b[1])[0];
  const enough = canAfford(cost);
  return {
    name: isKey ? (secret ? '???' : PRISM_KEY.name) : TOOLS[tier].name,
    secret: isKey && secret,
    sprite: isKey ? PRISM_KEY.sprite : TOOLS[tier].sprite,
    cost, gate, k, need, have: G.bank[k] || 0, enough, ready: enough && isDone(gate),
  };
}

export function canAfford(cost) {
  return Object.entries(cost || {}).every(([k, v]) => (G.bank[k] || 0) >= v);
}

export function spendCost(cost) {
  Object.entries(cost || {}).forEach(([k, v]) => {
    G.bank[k] = Math.max(0, (G.bank[k] || 0) - v);
  });
}

// Persistence helpers
export function saveSettings() {
  lsSet(K_SETTINGS, G.settings);
  applySettingsToRuntime();
}

export function applySettingsToRuntime() {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.reduceMotion = G.settings.reduce ? 'true' : 'false';
    document.documentElement.dataset.largeText = G.settings.large ? 'true' : 'false';
    document.documentElement.dataset.boardSide = G.settings.boardSide === 'right' ? 'right' : 'left';
  }
  configureAudio({
    sfxOn: G.settings.sfxOn,
    musicOn: G.settings.musicOn,
    sfxVol: G.settings.sfxVol,
    musicVol: G.settings.musicVol,
    reduceMotion: G.settings.reduce,
  });
}

export function saveLife() { lsSet(K_LIFE, G.life); }
export function saveRun() { lsSet(K_RUN, G.run); }
export function saveProfile() {
  lsSet(K_PROFILE, {
    bank: G.bank,
    belt: G.belt,
    fragments: G.fragments,
    potions: G.potions,
  });
  saveLife();
}

export function saveBoard() {
  const b = G.board;
  if (!b || !b.pieces) return;
  if (b.daily && (b.reached || b.daily.practice)) { saveProfile(); return; } // a finished dig keeps its result, and practice is not kept
  const snap = {
    daily: b.daily || null,
    seed: G.run.seed,
    day: b.day,
    diff: b.diff,
    idx: b.idx,
    grid: b.grid,
    pieces: b.pieces,
    nextPiece: b.nextPiece,
    nextPiece2: b.nextPiece2,
    score: b.score,
    combo: b.combo,
    streakDim: b.streakDim,
    sinceClear: b.sinceClear,
    hand: b.hand,
    dealt: b.dealt,
    dealtN: b.dealtN,
    moves: b.moves,
    bigNext: b.bigNext,
    acUsed: b.acUsed,
    acQueue: b.acQueue,
    hintsUsed: b.hintsUsed,
    hintShown: b.hintShown || null,
    dodgeUsed: b.dodgeUsed,
    puffsUsed: !!b.puffsUsed,
    rerollCharge: b.rerollCharge,
    rerollReady: b.rerollReady,
    rerollUsed: b.rerollUsed,
    touched: !!b.touched,
    warmup: b.warmup,
    reached: b.reached,
    decided: b.decided,
    over: b.over,
    caveSettled: b.caveSettled,
    lost: b.lost || null,
    undo: b.undo,
  };
  lsSet(b.daily ? K_DAILY : K_BOARD, snap);
  saveProfile();
}

export function clearBoardSave() {
  lsDel(K_BOARD);
}

export function getSavedBoard() {
  const b = lsGet(K_BOARD);
  if (!b) return null;
  if (!validBoardSave(b)) {
    lsDel(K_BOARD);
    return null;
  }
  if (b.seed !== G.run.seed) return null;
  // A caved-in board is only worth reopening while Lucky Dodge can still save it.
  if (b.over && !canLuckyDodge(b)) return null;
  const hasHaul = Object.values(b.hand || {}).some((v) => v > 0);
  const engaged = !!b.touched || b.moves > 0 || !!b.reached || (b.hintsUsed || 0) > 0 || !!b.rerollUsed || !!b.dodgeUsed || hasHaul;
  if (!engaged) return null;
  return b;
}

// Today's dig, if it was left half way
export function getSavedDaily(day = todayKey()) {
  const b = lsGet(K_DAILY);
  if (!b) return null;
  if (!validBoardSave(b) || !b.daily || b.over || b.reached || b.day !== day) return null;
  return b;
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Reads one long-term save. If the text is there but unusable, falls back to the last good copy.
function loadPart(key, name, valid, report) {
  const v = lsGet(key);
  if (isObj(v) && valid(v)) return v;
  if (!lsHas(key)) return null;
  const saved = readBackup();
  const old = saved?.[name];
  const usable = isObj(old) && valid(old);
  report.push({ name, recovered: usable, at: usable ? saved.at : 0 });
  return usable ? old : null;
}

export function saveBackup() {
  writeBackup({
    run: G.run,
    life: G.life,
    profile: { bank: G.bank, belt: G.belt, fragments: G.fragments, potions: G.potions },
  });
}

// Returns the list of damaged saves (empty when all is well) so the UI can tell the player.
export function loadAll() {
  const damaged = [];
  const s = lsGet(K_SETTINGS);
  if (s && typeof s === 'object') G.settings = { ...defaultSettings(), ...s };
  applySettingsToRuntime();

  const l = loadPart(K_LIFE, 'life', () => true, damaged);
  if (l) {
    G.life = { ...newLife(), ...l, records: { ...newLife().records, ...(l.records || {}) }, daily: { ...newLife().daily, ...(l.daily || {}) } };
  }

  const p = loadPart(K_PROFILE, 'profile', () => true, damaged);
  if (p) {
    G.bank = p.bank || {};
    G.fragments = Math.max(0, Math.min(5, p.fragments || 0));
    G.potions = { luck: 0, rescue: 0, sight: 0, gravity: 0, ...(p.potions || {}) };
    G.belt = Array.isArray(p.belt) ? p.belt.slice(0, BELT_MAX) : [null, null, null];
  }

  const run = loadPart(K_RUN, 'run', (r) => !!r.seed, damaged);
  if (run && damaged.some((d) => d.name === 'run')) lsSet(K_RUN, run);
  checkDay();
  G.belt = sanitizeBelt(G.belt, beltCap());
  saveBackup();
  if (damaged.length) {
    saveProfile();
    analytics.track('save_damaged', { parts: damaged.map((d) => d.name), recovered: damaged.every((d) => d.recovered) });
  }
  return damaged;
}

// NO MISSED-DAY SETBACK! Refreshing on a new day only updates the daily boost & clears daily fail tilt.
export function checkDay() {
  const today = todayKey();
  const r = lsGet(K_RUN);
  if (!r || !r.seed) {
    G.run = freshRun(today);
    saveRun();
  } else {
    G.run = { ...freshRun(today), ...r, wk: r.wk || {}, pl: r.pl || { t: 0, z: {}, b: {} } };
    if (G.run.day !== today) {
      G.run.day = today;
      G.run.fails = {};
      G.run.attempts = {};
      saveRun();
    }
  }
  const mod = modifierFor(today);
  if (mod) {
    G.life.twists[mod.id] = true;
    saveLife();
  }
}

// ---- Dealer glue ----
function specialOnField(b) {
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (b.grid[r][c] && MATS[b.grid[r][c]]?.kind === 'special') return true;
    }
  }
  return (b.pieces || []).concat([b.nextPiece, b.nextPiece2]).some((p) => p && p.mats.some((m) => MATS[m]?.kind === 'special'));
}

function mercyTilt(b) {
  if (!b.def.tilt) return 0;
  const fails = (G.run.fails || {})[b.idx] || 0;
  return Math.min(0.75, Math.max(0, fails - 1) * 0.35);
}

function dealOpts(b) {
  const luckOn = G.potions.luck > 0 ? 1 : 0;
  const tilt = mercyTilt(b);
  return {
    luck: luckOn,
    tilt,
    big: b.bigNext > 0,
    mercy: b.def.ramp.mercy,
    acPlan: b.def.acPlan,
    acLeft: (b.def.acMax || 0) - b.acUsed,
    acQueue: b.acQueue,
    onAc: (rest) => { b.acUsed++; b.acQueue.push(...rest); },
    wild: (luckOn ? 0.5 : 1) * (1 - tilt) * wildOf(b.moves, b.def.grace, b.def.ramp),
  };
}

function dealD(b) {
  return rampD(b.def.d, b.moves, b.def.grace, b.def.ramp);
}

function dressAndOre(b, shape, setSoFar = []) {
  b.dealtN++;
  const def = G.potions.luck > 0 ? { ...b.def, specialMul: (b.def.specialMul || 1) * 2 } : b.def;
  const blocked = specialOnField(b) || setSoFar.some((p) => p && p.mats.some((m) => MATS[m]?.kind === 'special'));
  const p = dressPiece(shape, def, { specialBlocked: blocked });
  orePiece(p, b.def, b.dealt);
  return p;
}

export function dealOne(b, extra = []) {
  if (b.daily) { // the same run of pieces for everyone
    const p = dailyPlan(b.day).pieces[b.dealtN++];
    return p ? dress(p, b.def.rock) : null;
  }
  const [lo, hi] = occBits(b.grid);
  const held = (b.pieces || []).filter(Boolean).concat(extra).map((p) => SHAPES[p.sid]);
  const s = chooseNext(lo, hi, held, dealD(b), dealOpts(b));
  if (b.bigNext > 0) b.bigNext--;
  return dressAndOre(b, s, (b.pieces || []).filter(Boolean).concat(extra));
}

export function dealAhead(b) {
  if (!b.daily && G.potions.sight > 0 && b.nextPiece && !b.nextPiece2) {
    b.nextPiece2 = dealOne(b, [b.nextPiece]);
  }
}

export function dealFreshTray(b) {
  const [lo, hi] = occBits(b.grid);
  const set = chooseTray(lo, hi, 3, dealD(b), { ...dealOpts(b), wild: 0 });
  b.nextPiece = null;
  b.nextPiece2 = null;
  b.pieces = [null, null, null];
  set.forEach((sh, i) => {
    b.pieces[i] = dressAndOre(b, sh, b.pieces.filter(Boolean));
  });
  b.nextPiece = dealOne(b);
  dealAhead(b);
}

function prefillGrid(def) {
  if (!def.pre) return emptyGrid();
  for (let attempt = 0; attempt < 80; attempt++) {
    const g = emptyGrid();
    let count = def.pre + Math.round(Math.random() * 2 - 1);
    const rowN = Array(N).fill(0);
    const colN = Array(N).fill(0);
    const ok = (r, c) => r >= 0 && c >= 0 && r < N && c < N && !g[r][c] && rowN[r] < 4 && colN[c] < 4;
    let guard = 0;
    while (count > 0 && guard++ < 200) {
      let r = Math.floor(Math.random() * N);
      let c = Math.floor(Math.random() * N);
      const clump = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < clump && count > 0; k++) {
        if (!ok(r, c)) break;
        g[r][c] = pickBase(def);
        rowN[r]++;
        colN[c]++;
        count--;
        if (Math.random() < 0.5) r += Math.random() < 0.5 ? 1 : -1;
        else c += Math.random() < 0.5 ? 1 : -1;
      }
    }
    const [lo, hi] = occBits(g);
    if (hasLockedHole(lo, hi)) continue;
    let bad = false;
    const seen = new Uint8Array(64);
    for (let r = 0; r < N && !bad; r++) {
      for (let c = 0; c < N && !bad; c++) {
        if (g[r][c] || seen[r * 8 + c]) continue;
        let size = 0;
        const st = [[r, c]];
        seen[r * 8 + c] = 1;
        while (st.length) {
          const [a, bb] = st.pop();
          size++;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
            const A = a + dr, B = bb + dc;
            if (A < 0 || B < 0 || A >= N || B >= N || seen[A * 8 + B] || g[A][B]) return;
            seen[A * 8 + B] = 1;
            st.push([A, B]);
          });
        }
        if (size <= 2) bad = true;
      }
    }
    if (!bad) return g;
  }
  return emptyGrid();
}

// Pure Just-In-Time Onboarding: gentle rigged Move-1 warmup on F-1 for brand-new players
function setupMove1Warmup(b) {
  const g = emptyGrid();
  // Row 3 has 5 blocks (cols 0,1,5,6,7) leaving exact 3-cell gap at cols 2..4!
  g[3][0] = 'grass';
  g[3][1] = 'bone';
  g[3][5] = 'log';
  g[3][6] = 'coal';
  g[3][7] = 'grass';
  b.grid = g;

  const sBar3 = SHAPES[SHAPE_STRS.indexOf('###')];
  const sSq = SHAPES[SHAPE_STRS.indexOf('##/##')];
  const sL = SHAPES[SHAPE_STRS.indexOf('#./##')];
  const sV2 = SHAPES[SHAPE_STRS.indexOf('#/#')];
  b.pieces = [
    { cells: sBar3.cells, h: sBar3.h, w: sBar3.w, mats: ['grass', 'bone', 'log'], sid: sBar3.id },
    { cells: sSq.cells, h: sSq.h, w: sSq.w, mats: ['grass', 'grass', 'log', 'grass'], sid: sSq.id },
    { cells: sL.cells, h: sL.h, w: sL.w, mats: ['grass', 'coal', 'grass'], sid: sL.id },
  ];
  b.nextPiece = { cells: sV2.cells, h: sV2.h, w: sV2.w, mats: ['grass', 'log'], sid: sV2.id };
  b.nextPiece2 = null;
  b.warmup = { active: true, targetRow: 3, targetCol: 2, slot: 0 };
}

const blankBoard = (idx, day, diff, def) => ({
  idx,
  day,
  diff,
  def,
  grid: emptyGrid(),
  pieces: [null, null, null],
  nextPiece: null,
  nextPiece2: null,
  score: 0,
  combo: 0,
  streakDim: false,
  sinceClear: 0,
  hand: {},
  dealt: {},
  dealtN: 0,
  moves: 0,
  bigNext: 0,
  acUsed: 0,
  acQueue: [],
  hintsUsed: 0,
  hintShown: null,
  hintFrom: performance.now(),
  dodgeUsed: false,
  puffsUsed: false,
  rerollCharge: 0,
  rerollReady: false,
  rerollUsed: false,
  touched: false,
  warmup: null,
  reached: false,
  decided: true,
  over: false,
  caveSettled: true,
  undo: null,
  startedAt: performance.now(),
  lastActAt: performance.now(),
});

export function startBoard(idx) {
  const diff = G.settings.diff || 'casual';
  const day = G.run.day || todayKey();
  const def = boardDefFor(idx, diff, day);
  // Protection lasts for one board. Restarting that same board keeps it.
  if (G.board?.daily) G.board = null; // it is saved, and waits
  const restarting = G.board?.idx === idx && !G.board.reached;
  if (!restarting) {
    G.potions.rescue = 0;
    if (G.board && !G.board.over && !G.board.reached && G.board.moves > 0) trackAbandon(G.board, 'other_board');
  }
  if (restarting && G.board.moves > 0 && !G.board.over) {
    analytics.track('board_restart', { idx, score: G.board.score, moves: G.board.moves, ...boardLoss(G.board) });
  }
  const att = G.run.attempts || (G.run.attempts = {});
  att[idx] = (att[idx] || 0) + 1;
  G.life.zones[def.zone] = true;
  saveRun();
  saveLife();

  const b = blankBoard(idx, day, diff, def);

  if (idx === 0 && !G.life.warmupDone) {
    setupMove1Warmup(b);
  } else {
    b.grid = prefillGrid(def);
    dealFreshTray(b);
  }

  G.board = b;
  saveBoard();
  analytics.setBoard(boardTag(idx));
  analytics.track('board_start', {
    idx,
    tag: boardTag(idx),
    zone: def.zoneName,
    diff,
    iron_rich: def.ironRich,
    attempt: att[idx],
    warmup: !!b.warmup,
  });
  emit('board_start', b);
  return b;
}

// ---- The daily dig ----
// practice: another go at a day already dug, or an older day from a friend's link. It earns nothing and leaves the score alone
export function startDaily(day, { practice = false, rival = null } = {}) {
  const streak = digStreak(), def = dailyDef(day, streak);
  G.board = {
    ...blankBoard(DAILY_IDX, day, 'casual', def),
    daily: { practice, rival, streak, cleared: 0, spent: 0 },
  };
  const b = G.board;
  dailyPlan(day).rock.forEach(([r, c]) => { b.grid[r][c] = def.rock; });
  for (let i = 0; i < 3; i++) b.pieces[i] = dealOne(b);
  b.nextPiece = dealOne(b);
  saveBoard();
  analytics.setBoard('Daily');
  analytics.track('daily_start', { day, practice, rival: rival != null });
  emit('board_start', b);
  return b;
}

export const dailyResult = (day) => G.life.daily?.results?.[day] || null;
export const dailyStreak = () => streakNow(G.life.daily, todayKey());
// The streak today's dig belongs to, whether or not it is dug yet. It decides which rock you see
export const digStreak = () => dailyStreak() + (dailyResult(todayKey()) ? 0 : 1);
const oreIn = (b) => b.hand[dailyPlan(b.day).ore] || 0;
export const dailyTally = (b) => ({ cleared: b.daily.cleared, ore: oreIn(b) });
// Out of 1,000: how much of the perfect dig has been cleared, less anything paid for hints and turns
const scoreDaily = (b) => { b.score = Math.max(0, dailyWorth(b.day, b.daily.cleared, oreIn(b)) - b.daily.spent); };
export const piecesLeft = (b) => b.pieces.filter(Boolean).length + (b.nextPiece ? 1 : 0) + Math.max(0, dailyPlan(b.day).pieces.length - b.dealtN);

// The dig is over, because the pieces ran out or the roof came in. Either way the score stands.
// The first go counts: it keeps the streak, sends what was mined to camp, and earns a chest on the days in LADDER.
function finishDaily(b, events, why) {
  b.reached = true;
  const stars = dailyStars(b.score), counts = !b.daily.practice && !dailyResult(b.day);
  const out = { day: b.day, why, score: b.score, stars, counts, left: piecesLeft(b), ...dailyTally(b), reward: null };
  if (counts) {
    const d = G.life.daily, today = b.day;
    d.results[today] = { score: b.score, stars, left: out.left, why, cleared: out.cleared, ore: out.ore };
    // Two months of results is plenty
    Object.keys(d.results).sort().slice(0, -60).forEach((k) => delete d.results[k]);
    touchStreak(d, today);
    touchStreak(G.life, today);
    out.streak = d.streak.cur;
    for (const [k, v] of Object.entries(b.hand)) G.bank[k] = (G.bank[k] || 0) + v;
    out.reward = giveRung(rungFor(d.streak.cur));
    G.life.records.bestDaily = Math.max(G.life.records.bestDaily || 0, b.score);
  }
  lsDel(K_DAILY);
  saveProfile();
  saveBackup();
  events.dailyOver = out;
  analytics.track('daily_done', { day: b.day, why, score: b.score, stars, practice: b.daily.practice, streak: out.streak || 0, chest: out.reward?.chest || '' });
}

// Everything a rung of the streak ladder holds, put away at once: ore to camp, the item on the belt.
// With no room on the belt, the item comes as what it is made of.
function giveRung(rung) {
  if (!rung) return null;
  const { k, n } = openChest(rung.chest), add = (key, v) => { G.bank[key] = (G.bank[key] || 0) + v; }, out = { day: rung.day, chest: rung.chest, k, n };
  add(k, n);
  if (rung.gear) {
    const gift = pickGift(), slot = beltFreeSlot();
    out.gear = { m: gift.m, slot, parts: slot < 0 ? { ...gift.cost } : null };
    G.life.seen[gift.m] = true;
    if (slot >= 0) G.belt[slot] = gift.m;
    else Object.entries(gift.cost).forEach(([key, v]) => add(key, v));
  }
  return out;
}

// ---- Fossil finds ----
export const fossilWhole = (id) => fossilParts(id).every(Boolean);
export const fossilReward = (id) => fossilWhole(id) && !G.life.fossilsPaid?.[id];
export const fossilRewards = () => FOSSILS.filter((f) => fossilReward(f.id)).length;
// A finished skeleton pays once, with any of the streak rewards
export function claimFossil(id) {
  if (!fossilReward(id)) return null;
  G.life.fossilsPaid = { ...G.life.fossilsPaid, [id]: true };
  const reward = giveRung(anyRung());
  saveProfile();
  saveBackup();
  emit('fossil_claimed', { id, reward });
  analytics.track('fossil_claimed', { id, chest: reward.chest, res: reward.k, n: reward.n });
  return reward;
}

// ---- Daily puzzles ----
// Each keeps its own streak on the same ladder. What you find in one stays there: only the chests go to camp
export const puzzleResult = (id, day) => G.life.puzzles?.[id]?.results?.[day] || null;
export const puzzleStreak = (id) => streakNow(G.life.puzzles?.[id], todayKey());
export function finishPuzzle(id, day, { score, stars, says, counts }) {
  const out = { counts: counts && !puzzleResult(id, day), streak: 0, reward: null };
  if (out.counts) {
    const all = (G.life.puzzles ||= {}), p = (all[id] ||= { streak: { cur: 0, best: 0, last: '' }, results: {} });
    p.results[day] = { score, stars, says };
    Object.keys(p.results).sort().slice(0, -60).forEach((k) => delete p.results[k]);
    touchStreak(p, day);
    touchStreak(G.life, day);
    out.streak = p.streak.cur;
    out.reward = giveRung(rungFor(p.streak.cur));
    saveProfile();
    saveBackup();
  }
  analytics.track('puzzle_done', { id, day, score, stars, practice: !out.counts, streak: out.streak, chest: out.reward?.chest || '' });
  return out;
}
export function setPuzzleRival(rival) {
  (G.life.puzzles ||= {}).rival = rival;
  saveLife();
}

export function leaveDaily() {
  if (G.board?.daily) G.board = null;
}

// A friend's score to beat, from a link
export function setRival(rival) {
  G.life.daily.rival = rival;
  saveLife();
}

export function restoreSavedBoard(snap) {
  const def = snap.daily ? dailyDef(snap.day, snap.daily.streak) : boardDefFor(snap.idx, snap.diff || 'casual', snap.day || G.run.day);
  const grid = snap.grid.map((row) => row.map((m) => sanitizeMat(m)));
  const fixPiece = (p) => (p ? { ...p, mats: p.mats.map(sanitizeMat) } : null);
  const b = {
    daily: snap.daily || null,
    idx: snap.idx,
    day: snap.day || G.run.day,
    diff: snap.diff || 'casual',
    def,
    grid,
    pieces: snap.pieces.map(fixPiece),
    nextPiece: fixPiece(snap.nextPiece),
    nextPiece2: fixPiece(snap.nextPiece2),
    score: snap.score || 0,
    combo: snap.combo || 0,
    streakDim: !!snap.streakDim,
    sinceClear: snap.sinceClear || 0,
    hand: { ...(snap.hand || {}) },
    dealt: { ...(snap.dealt || {}) },
    dealtN: snap.dealtN || 0,
    moves: snap.moves || 0,
    bigNext: snap.bigNext || 0,
    acUsed: snap.acUsed || 0,
    acQueue: Array.isArray(snap.acQueue) ? snap.acQueue.filter(Number.isInteger) : [],
    hintsUsed: snap.hintsUsed || 0,
    hintShown: snap.hintShown || null,
    hintFrom: performance.now(),
    dodgeUsed: !!snap.dodgeUsed,
    puffsUsed: !!snap.puffsUsed,
    rerollCharge: snap.rerollCharge || 0,
    rerollReady: !!snap.rerollReady,
    rerollUsed: !!snap.rerollUsed,
    touched: !!snap.touched || (snap.moves || 0) > 0 || !!snap.reached,
    warmup: snap.warmup || null,
    reached: !!snap.reached,
    decided: snap.decided !== false,
    over: !!snap.over,
    caveSettled: snap.caveSettled !== false,
    lost: snap.lost || null,
    undo: snap.undo || null,
    startedAt: performance.now(),
    lastActAt: performance.now(),
  };
  if (!b.daily && !b.nextPiece && !b.over && !b.reached) b.nextPiece = dealOne(b);
  dealAhead(b);
  G.board = b;
  const tag = b.daily ? 'Daily' : boardTag(b.idx);
  analytics.setBoard(tag);
  analytics.track('board_resume', { idx: b.idx, tag, score: b.score, moves: b.moves });
  emit('board_restore', b);
  return b;
}

export function previewLines(grid, p, r0, c0) {
  const occ = grid.map((row) => row.map(Boolean));
  p.cells.forEach(([r, c]) => { occ[r0 + r][c0 + c] = true; });
  const hl = new Set();
  for (let i = 0; i < N; i++) {
    if (occ[i].every(Boolean)) for (let j = 0; j < N; j++) hl.add(i * N + j);
    if (occ.every((row) => row[i])) for (let j = 0; j < N; j++) hl.add(j * N + i);
  }
  return hl;
}

function linesNow(grid) {
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) {
    if (grid[i].every(Boolean)) rows.push(i);
    if (grid.every((row) => row[i])) cols.push(i);
  }
  return { rows, cols };
}

function cloneUndo(b) {
  return JSON.parse(JSON.stringify({
    grid: b.grid,
    pieces: b.pieces,
    nextPiece: b.nextPiece,
    nextPiece2: b.nextPiece2,
    score: b.score,
    combo: b.combo,
    streakDim: b.streakDim,
    sinceClear: b.sinceClear,
    hand: b.hand,
    dealt: b.dealt,
    dealtN: b.dealtN,
    moves: b.moves,
    bigNext: b.bigNext,
    rerollCharge: b.rerollCharge,
    rerollReady: b.rerollReady,
    rerollUsed: b.rerollUsed,
  }));
}

// What leaving or losing this board right now would cost.
export function boardLoss(b) {
  const haul = Object.fromEntries(Object.entries(b?.hand || {}).filter(([, v]) => v > 0));
  return { haul, haul_n: Object.values(haul).reduce((a, v) => a + v, 0), stars: starsFromScore(b?.score || 0, b?.def?.starAt || []) };
}

function mineCellSync(b, r, c, events) {
  const m = b.grid[r][c];
  if (!m) return;
  if (b.daily) b.daily.cleared++;
  const M = MATS[m];
  G.life.mined[m] = (G.life.mined[m] || 0) + 1;
  G.run.mined[m] = (G.run.mined[m] || 0) + 1;
  events.broken.push({ r, c, m });
  if (M && M.drop) {
    b.hand[M.drop] = (b.hand[M.drop] || 0) + 1;
    events.haul.push({ r, c, m, res: M.drop });
    if (M.kind === 'gem') events.gems++;
    if (m === 'prismore') events.prisms++;
  }
  b.grid[r][c] = null;
}

// Which piece of which skeleton turned up. Mostly one you still need, and half of those for the skeleton nearest to done,
// so that one gets finished before the next is begun. Pieces are kept even if the roof falls in.
function findFossil(rnd = Math.random) {
  const own = G.life.fossils || (G.life.fossils = {}), from = (list) => list[Math.floor(rnd() * list.length)];
  const all = FOSSILS.flatMap((f) => f.parts.map((_, part) => ({ f, part, n: fossilParts(f.id)[part] })));
  let list = all.filter((q) => !q.n);
  if (!list.length || rnd() < 0.2) list = all;
  else if (rnd() < 0.5) {
    const toGo = (q) => list.filter((o) => o.f === q.f).length, begun = list.filter((q) => fossilParts(q.f.id).some(Boolean));
    const least = Math.min(...begun.map(toGo));
    if (begun.length) list = begun.filter((q) => toGo(q) === least);
  }
  const { f, part, n } = from(list), before = fossilParts(f.id);
  own[f.id] = before.map((v, k) => v + (k === part ? 1 : 0));
  const got = own[f.id].filter(Boolean).length;
  return { id: f.id, part, spare: n > 0, before, got, whole: !n && got === f.parts.length };
}
export const fossilParts = (id) => fossilById(id).parts.map((_, k) => G.life.fossils?.[id]?.[k] || 0);

function specialHitSync(b, m, r, c, events) {
  G.life.seen[m] = true;
  const h = specialHaul(m, b.def.zone), fossil = m === 'fossil' ? findFossil() : null;
  if (fossil?.spare) h.n += FOSSIL_SPARE;
  b.hand[h.k] = (b.hand[h.k] || 0) + h.n;
  b.grid[r][c] = null;
  events.broken.push({ r, c, m });
  events.specials.push({
    m,
    r,
    c,
    title: MATS[m].name,
    res: h.k,
    n: h.n,
    sub: `+${h.n} ${DROPS[h.k][0]}`,
    ...(fossil && { fossil }),
  });
}

function detonateBlastSync(b, r, c, events) {
  const queue = [[r, c]];
  const visited = new Set([`${r},${c}`]);
  let blasts = 0;
  while (queue.length) {
    const [cr, cc] = queue.shift();
    blasts++;
    events.blasts.push({ r: cr, c: cc });
    // Center cell might be a Fossil/Treasure or rock (if dropped directly on top!)
    const centerMat = b.grid[cr][cc];
    if (centerMat && centerMat !== 'blast') {
      if (MATS[centerMat]?.kind === 'special') specialHitSync(b, centerMat, cr, cc, events);
      else mineCellSync(b, cr, cc, events);
    }
    b.grid[cr][cc] = null;
    for (let a = cr - 1; a <= cr + 1; a++) {
      for (let bb = cc - 1; bb <= cc + 1; bb++) {
        if (a < 0 || bb < 0 || a >= N || bb >= N) continue;
        const cell = b.grid[a][bb];
        if (!cell) continue;
        if (cell === 'blast' && !visited.has(`${a},${bb}`)) {
          visited.add(`${a},${bb}`);
          queue.push([a, bb]);
          continue;
        }
        if (MATS[cell]?.kind === 'special') {
          specialHitSync(b, cell, a, bb, events);
        } else {
          mineCellSync(b, a, bb, events);
        }
      }
    }
  }
  return blasts;
}

function tickPotionsSync(b, events) {
  if (b.daily) return; // nothing from your belt counts there
  // Protection lasts for the entire board (only luck/sight/gravity tick down per placement)
  for (const key of ['luck', 'sight', 'gravity']) {
    if (G.potions[key] > 0) {
      G.potions[key]--;
      if (G.potions[key] === 0) {
        events.potionsExpired.push(key);
      }
    }
  }
}

function checkAllClearSync(b, events, awardPoints = true) {
  if (b.grid.every((row) => row.every((v) => !v))) {
    b.bigNext = 3;
    if (awardPoints) {
      const bonus = b.daily ? 1 : allClearBonus(b.def.starAt); // the daily dig pays for blocks, not for tricks
      b.score += bonus;
      events.allClear = bonus;
      analytics.track('all_clear', { idx: b.idx, bonus, score: b.score });
    }
  }
}

function checkCaveInAndProtectionSync(b, events) {
  if (b.daily && !b.pieces.some(Boolean)) { finishDaily(b, events, 'done'); return; }
  const stuck = b.pieces.every((q) => !q || !canPlaceAnywhere(b.grid, q));
  if (!stuck) return;

  // A Rotate that makes a piece fit, charged or paid for with points, is still a move, so the roof holds.
  if (!b.reached && b.pieces.some((_, i) => canRotate(i, b))) {
    events.rotateCanSave = b.rerollReady ? 'charged' : 'paid';
    return;
  }

  if (b.daily) { finishDaily(b, events, 'stuck'); return; }

  // POTION OF PROTECTION INTEGRITY FIX:
  // Execute synchronously BEFORE animations, consume Protection (rescue = 0), clear undo, deal fresh solvable tray,
  // and commit atomically to storage — zero infinite re-roll exploit and zero reload soft-lock!
  if (G.potions.rescue > 0 && !b.reached) {
    G.potions.rescue = 0; // Consumed cleanly on save!
    G.life.seen.rescue = true;
    if (b.undo) rewind(b);
    b.touched = true;
    b.over = false;
    b.caveSettled = true;
    // Shatter the fullest row or column (0 points added — preserves zero-potion-points invariant!)
    let best = { isRow: true, idx: 0, count: 0 };
    for (let r = 0; r < N; r++) {
      let cnt = 0;
      for (let c = 0; c < N; c++) if (b.grid[r][c]) cnt++;
      if (cnt > best.count) best = { isRow: true, idx: r, count: cnt };
    }
    for (let c = 0; c < N; c++) {
      let cnt = 0;
      for (let r = 0; r < N; r++) if (b.grid[r][c]) cnt++;
      if (cnt > best.count) best = { isRow: false, idx: c, count: cnt };
    }
    if (best.count > 0) {
      events.protLine = { isRow: best.isRow, idx: best.idx };
      const blasts = [];
      for (let j = 0; j < N; j++) {
        const rr = best.isRow ? best.idx : j;
        const cc = best.isRow ? j : best.idx;
        const m = b.grid[rr][cc];
        if (!m) continue;
        if (m === 'blast') { blasts.push([rr, cc]); continue; }
        if (MATS[m]?.kind === 'special') specialHitSync(b, m, rr, cc, events);
        else mineCellSync(b, rr, cc, events);
      }
      for (const [br, bc] of blasts) if (b.grid[br][bc] === 'blast') detonateBlastSync(b, br, bc, events);
    }
    dealFreshTray(b);
    events.protectionSaved = true;
    analytics.track('protection_saved', { idx: b.idx, score: b.score, moves: b.moves });
    return;
  }

  // Real cave-in
  const fails = G.run.fails || (G.run.fails = {});
  fails[b.idx] = (fails[b.idx] || 0) + 1;
  G.life.caveIns++;
  b.over = true;
  const canDodge = canLuckyDodge(b);
  b.lost = boardLoss(b); // Copied before the cart is emptied, so the card and analytics report the real loss.
  b.caveSettled = !canDodge;
  if (b.caveSettled) {
    b.hand = {};
  }
  events.caveIn = true;
  analytics.track('board_fail', {
    idx: b.idx, score: b.score, moves: b.moves, can_dodge: canDodge, play_ms: playMs(b), ...b.lost,
  });
}

function playMs(b) {
  return Math.round(performance.now() - (b.startedAt || performance.now()));
}

// Put the board back to before the last move, returning a spent belt item with it.
function rewind(b) {
  const { beltItem, ...snap } = JSON.parse(JSON.stringify(b.undo));
  Object.assign(b, snap);
  b.hintShown = null;
  if (beltItem && !G.belt[beltItem.slotIdx]) {
    G.belt[beltItem.slotIdx] = beltItem.m;
    if (beltItem.m === 'puffs') b.puffsUsed = false;
  }
  b.undo = null;
}

function countPlacementStat(b) {
  if (b.daily) return;
  const pl = G.run.pl || (G.run.pl = { t: 0, z: {}, b: {} });
  pl.t++;
  pl.z[b.def.zone] = (pl.z[b.def.zone] || 0) + 1;
  pl.b[b.idx] = (pl.b[b.idx] || 0) + 1;
  saveRun();
}

// How special was that placement? Counts the spots that keep the rest of the tray playable (praise only, 0 points).
function rateMove(b, slotIdx, r0, c0) {
  const p = b.pieces[slotIdx];
  if (!p) return null;
  const s = SHAPES[p.sid];
  if (!s) return null;
  const [lo, hi] = occBits(b.grid);
  const base = countHoles(lo, hi);
  const rest = b.pieces
    .filter((q, j) => q && j !== slotIdx)
    .concat(b.nextPiece ? [b.nextPiece] : [])
    .map((q) => SHAPES[q.sid])
    .filter(Boolean);
  const fits = s.pl.filter((q) => !(lo & q.lo) && !(hi & q.hi));
  const chosen = fits.find((q) => q.r0 === r0 && q.c0 === c0);
  if (fits.length < 4 || !chosen) return null;
  let good = [];
  if (rest.length) {
    // The chosen spot first: if it is no good, or a fourth good one turns up, there is nothing to praise
    for (const q of [chosen, ...fits.filter((o) => o !== chosen)]) {
      const nb = applyMove(lo, hi, q.lo, q.hi);
      if (countHoles(nb[0], nb[1]) <= base && solveCount(nb[0], nb[1], rest, 1, 3000, true, false).count) good.push(q);
      if (good[0] !== chosen || good.length > 3) return null;
    }
  } else {
    let maxL = 0;
    const ls = fits.map((q) => {
      const nb = applyMove(lo, hi, q.lo, q.hi);
      const l = countHoles(nb[0], nb[1]) > base ? -1 : nb[2];
      if (l > maxL) maxL = l;
      return l;
    });
    if (maxL < 1) return null;
    good = fits.filter((_, k) => ls[k] === maxL);
  }
  if (!good.includes(chosen) || good.length > 3) return null;
  return good.length === 1
    ? { word: 'Perfect!', col: '#FFD257' }
    : { word: 'Great fit!', col: '#5EEAD4' };
}

// Full lines from a placement or a moved chunk: streak, Rotate charge, points and everything in them
function clearLinesSync(b, events) {
  const { rows, cols, lines: n } = events;
  const prevCombo = b.combo;
  ({ st: b.combo, dim: b.streakDim } = stepStreak(b.combo, b.streakDim, n));
  b.sinceClear = 0;
  events.streakGrew = b.combo > prevCombo;

  // Every clear charges Rotate; streaks and multi-line clears charge it twice as fast.
  // (Fields keep their old `reroll*` names so saves from before v3.3 still load.)
  if (!b.rerollReady) {
    const chargeAdd = (b.combo >= 2 || n >= 2) ? 2 : 1;
    b.rerollCharge = Math.min(ROTATE_STREAK, (b.rerollCharge || 0) + chargeAdd);
    if (b.rerollCharge >= ROTATE_STREAK) {
      b.rerollReady = true;
      events.rotateChargedNow = true;
    }
  }

  if (b.combo > G.life.records.bestCombo) G.life.records.bestCombo = b.combo;
  if (n > G.life.records.bestLines) G.life.records.bestLines = n;

  const kill = new Set();
  rows.forEach((r) => { for (let c = 0; c < N; c++) kill.add(r * N + c); });
  cols.forEach((c) => { for (let r = 0; r < N; r++) kill.add(r * N + c); });

  const blasts = [];
  kill.forEach((k) => {
    const r = Math.floor(k / N), c = k % N, m = b.grid[r][c];
    if (!m) return;
    if (m === 'blast') { blasts.push([r, c]); return; }
    if (MATS[m]?.kind === 'special') { specialHitSync(b, m, r, c, events); return; }
    mineCellSync(b, r, c, events);
  });

  b.score += placePoints(0, n, b.combo, false).total;
  for (const [br, bc] of blasts) {
    if (b.grid[br][bc] === 'blast') detonateBlastSync(b, br, bc, events);
  }
  checkAllClearSync(b, events);
}

// Everything a placement or a moved chunk can set off, for the screen to act out
const moveEvents = (placed, rating = null) => ({
  placed,
  rating,
  lines: 0,
  rows: [],
  cols: [],
  pointsGained: 0,
  broken: [],
  haul: [],
  gems: 0,
  prisms: 0,
  specials: [],
  blasts: [],
  gravityCells: [],
  allClear: 0,
  streakGrew: false,
  streakDimmed: false,
  streakLost: false,
  rotateChargedNow: false,
  rotateCanSave: false,
  potionsExpired: [],
  reachedThreeStars: false,
  protectionSaved: false,
  protLine: null,
  caveIn: false,
  warmupCleared: false,
});

// Synchronous, atomic piece placement! Commits full post-move state & saves BEFORE returning animation events.
export function placePiece(slotIdx, r0, c0) {
  const b = G.board;
  if (!b || b.over || b.reached) return null;
  const p = b.pieces[slotIdx];
  if (!p || !fitsAt(b.grid, p, r0, c0)) return null;

  const events = moveEvents({ slotIdx, r0, c0, p }, b.warmup?.active ? null : rateMove(b, slotIdx, r0, c0));

  b.undo = cloneUndo(b);
  b.hintShown = null;
  b.hintFrom = performance.now();
  p.cells.forEach(([r, c], k) => { b.grid[r0 + r][c0 + c] = p.mats[k]; });
  const scoreBefore = b.score;
  b.score += SCORE.block * p.cells.length;
  b.pieces[slotIdx] = null;
  b.moves++;
  b.touched = true;

  const { rows, cols } = linesNow(b.grid);
  const n = rows.length + cols.length;
  if (b.warmup?.active && n > 0) {
    b.warmup = null;
    G.life.warmupDone = true;
    events.warmupCleared = true;
    analytics.track('warmup_done');
  }
  events.lines = n;
  events.rows = rows;
  events.cols = cols;
  countPlacementStat(b);

  if (n > 0) {
    clearLinesSync(b, events);
  } else {
    b.sinceClear++;
    const had = b.combo;
    ({ st: b.combo, dim: b.streakDim } = stepStreak(b.combo, b.streakDim, 0));
    if (had >= 2 && !b.combo) events.streakLost = true;
    else if (b.streakDim) events.streakDimmed = true;
  }

  // Potion of Gravity (zero points added; mines piece + orthogonal neighbors)
  if (!b.daily && G.potions.gravity > 0 && Math.random() < GRAVITY_CHANCE) {
    const hit = new Set();
    p.cells.forEach(([r, c]) => {
      const R = r0 + r, C = c0 + c;
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, bb]) => {
        const y = R + a, x = C + bb;
        if (y >= 0 && x >= 0 && y < N && x < N && b.grid[y][x]) hit.add(y * N + x);
      });
    });
    if (hit.size > 0) {
      const blasts = [];
      hit.forEach((k) => {
        const r = Math.floor(k / N), c = k % N, m = b.grid[r][c];
        if (!m) return;
        events.gravityCells.push({ r, c });
        if (m === 'blast') { blasts.push([r, c]); return; }
        if (MATS[m]?.kind === 'special') { specialHitSync(b, m, r, c, events); return; }
        mineCellSync(b, r, c, events);
      });
      for (const [br, bc] of blasts) {
        if (b.grid[br][bc] === 'blast') detonateBlastSync(b, br, bc, events);
      }
      if (!events.allClear) checkAllClearSync(b, events, false);
    }
  }

  if (b.daily) scoreDaily(b);
  events.pointsGained = b.score - scoreBefore;

  // Rolling tray refill (atomic BEFORE saving so slot is NEVER null in saved state!)
  b.pieces[slotIdx] = b.nextPiece;
  if (b.nextPiece2) {
    b.nextPiece = b.nextPiece2;
    b.nextPiece2 = null;
  } else {
    b.nextPiece = dealOne(b);
  }
  dealAhead(b);

  if (wonThreeStars(b, events)) {
    tickPotionsSync(b, events);
    saveBoard();
    trackPlace(b, p, n);
    emit('place', events);
    return events;
  }

  // Check cave-in BEFORE ticking potions (so Protection active on its last turn still protects!)
  checkCaveInAndProtectionSync(b, events);
  if (!events.caveIn && !events.protectionSaved) {
    tickPotionsSync(b, events);
  }

  // Atomic commit BEFORE any animation plays!
  saveBoard();
  trackPlace(b, p, n);
  emit('place', events);
  return events;
}

// The third star ends the board by itself
function wonThreeStars(b, events) {
  if (b.daily || !b.def.starAt.length || starsFromScore(b.score, b.def.starAt) < 3) return false;
  b.reached = true;
  b.decided = false;
  events.reachedThreeStars = true;
  analytics.track('board_three_stars', { idx: b.idx, score: b.score, moves: b.moves });
  return true;
}

function trackPlace(b, p, lines) {
  analytics.track('piece_place', {
    idx: b.idx,
    sid: p.sid,
    cells: p.cells.length,
    lines,
    combo: b.combo,
    score: b.score,
    moves: b.moves,
  });
}

// A single block, or a square of one kind of rock: turning it would change nothing and waste the charge.
// A square with ore in it can turn, because that moves the ore.
export const turnsIntoItself = (p) => ROTATED_SID[p.sid] === p.sid && rotatedPiece(p).mats.every((m, k) => m === p.mats[k]);

// Points that can be spent without losing a star already earned
export function sparePoints(b = G.board) {
  const at = b?.def?.starAt || [], got = starsFromScore(b?.score || 0, at);
  return (b?.score || 0) - (got ? at[got - 1] : 0);
}

// What a turn or a hint costs on this board
export const rotateCost = (b = G.board) => (b?.daily ? DAILY_ROTATE_COST : ROTATE_COST);
export const hintCost = (b = G.board) => (b?.daily ? DAILY_HINT_COST : HINT_COST);
function spend(b, cost) {
  b.score -= cost;
  if (b.daily) b.daily.spent += cost;
}

// Free with a full charge, otherwise paid for with points.
export const canPayRotate = (b = G.board) => !!b && (b.rerollReady || sparePoints(b) >= rotateCost(b));

// Allowed only when it leaves a legal move somewhere, so a turn can never cause a cave-in.
export function canRotate(slotIdx, b = G.board) {
  const p = b?.pieces?.[slotIdx];
  if (!p || !canPayRotate(b) || turnsIntoItself(p)) return false;
  return canPlaceAnywhere(b.grid, rotatedPiece(p))
    || b.pieces.some((q, i) => i !== slotIdx && q && canPlaceAnywhere(b.grid, q));
}

export function rotatePiece(slotIdx) {
  const b = G.board;
  if (!b || b.over || b.reached || !canRotate(slotIdx, b)) return false;
  b.pieces[slotIdx] = rotatedPiece(b.pieces[slotIdx]);
  const cost = b.rerollReady ? 0 : rotateCost(b);
  if (cost) spend(b, cost); // the charge so far is kept
  else {
    b.rerollReady = false;
    b.rerollCharge = 0;
  }
  b.hintShown = null;
  b.touched = true;
  b.undo = null;
  G.life.rotates = (G.life.rotates || 0) + 1;
  saveBoard();
  analytics.track('piece_rotated', { idx: b.idx, slot: slotIdx, sid: b.pieces[slotIdx].sid, cost, score: b.score, moves: b.moves });
  emit('rotate', { board: b, slotIdx });
  return { cost };
}

// Drink a potion from the belt (zero points added or subtracted)
export function drinkPotion(slotIdx) {
  const b = G.board;
  if (!b || b.over || b.reached || b.daily) return { ok: false, reason: 'inactive' };
  const m = G.belt[slotIdx];
  if (!m || MATS[m]?.kind !== 'potion') return { ok: false, reason: 'invalid' };
  if (G.potions[m] > 0) return { ok: false, reason: 'already_active', m };

  G.belt[slotIdx] = null;
  G.potions[m] = (m === 'rescue') ? 1 : POTION_MOVES;
  G.life.seen[m] = true;
  b.touched = true;
  if (m === 'sight') dealAhead(b);
  saveBoard();
  analytics.track('potion_drunk', { m, idx: b.idx, score: b.score, moves: b.moves });
  emit('potion_drunk', { m, slotIdx });
  return { ok: true, m };
}

// Equipment targeting helpers
export function hammerBand(c) {
  const c0 = Math.max(0, Math.min(N - 3, c - 1));
  const out = [];
  for (let x = c0; x < c0 + 3; x++) for (let y = 0; y < N; y++) out.push([y, x]);
  return out;
}

export function extractorCluster(grid, r, c) {
  if (!grid[r] || !grid[r][c]) return [];
  const seen = new Set([r * N + c]);
  const st = [[r, c]];
  const out = [];
  while (st.length) {
    const [y, x] = st.pop();
    const m = grid[y][x];
    const k = MATS[m]?.kind;
    if (k === 'ore' || k === 'gem' || (k === 'special' && m !== 'blast')) out.push([y, x]);
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
      const ny = y + dr, nx = x + dc;
      if (ny < 0 || nx < 0 || ny >= N || nx >= N) return;
      if (!grid[ny][nx] || seen.has(ny * N + nx)) return;
      seen.add(ny * N + nx);
      st.push([ny, nx]);
    });
  }
  return out;
}

// Synchronous, atomic equipment activation (never scores, including lines the Sledgehammer completes)
export function useEquipment(slotIdx, target) {
  const b = G.board;
  if (!b || b.over || b.reached || b.daily) return null;
  const m = G.belt[slotIdx];
  if (!m || MATS[m]?.kind !== 'equip') return null;

  const events = {
    m,
    rows: [],
    cols: [],
    broken: [],
    haul: [],
    gems: 0,
    prisms: 0,
    specials: [],
    blasts: [],
    sledgeMoves: [],
    lines: 0,
    allClear: 0,
    protectionSaved: false,
    protLine: null,
    caveIn: false,
  };

  if (m === 'drill') {
    const hasAny = Array.from({ length: N }, (_, j) => (target.line === 'row' ? b.grid[target.k][j] : b.grid[j][target.k])).some(Boolean);
    if (!hasAny) return { empty: true, msg: 'Nothing to drill in that line.' };
    G.belt[slotIdx] = null;
    G.life.seen.drill = true;
    b.touched = true;
    b.undo = null;
    const blasts = [];
    for (let j = 0; j < N; j++) {
      const r = target.line === 'row' ? target.k : j;
      const c = target.line === 'row' ? j : target.k;
      const cell = b.grid[r][c];
      if (!cell) continue;
      if (cell === 'blast') { blasts.push([r, c]); continue; }
      if (MATS[cell]?.kind === 'special') specialHitSync(b, cell, r, c, events);
      else mineCellSync(b, r, c, events);
    }
    for (const [br, bc] of blasts) if (b.grid[br][bc] === 'blast') detonateBlastSync(b, br, bc, events);
    checkAllClearSync(b, events, false);
  } else if (m === 'blast') {
    let hasAny = false;
    for (let a = target.r - 1; a <= target.r + 1 && !hasAny; a++) {
      for (let cc = target.c - 1; cc <= target.c + 1; cc++) {
        if (a >= 0 && cc >= 0 && a < N && cc < N && b.grid[a][cc]) { hasAny = true; break; }
      }
    }
    if (!hasAny) return { empty: true, msg: 'Nothing to blast in that 3×3 area.' };
    G.belt[slotIdx] = null;
    G.life.seen.blast = true;
    b.touched = true;
    b.undo = null;
    // Collects center cell (INCLUDING Fossil/Treasure!) + all 8 neighbors cleanly (0 points)
    detonateBlastSync(b, target.r, target.c, events);
    checkAllClearSync(b, events, false);
  } else if (m === 'sledgehammer') {
    const band = hammerBand(target.c);
    if (!band.some(([r, c]) => b.grid[r][c])) return { empty: true, msg: 'Nothing to drop in those columns.' };
    const cols = [...new Set(band.map(([, x]) => x))];
    let canFall = false;
    for (const cc of cols) {
      let seenEmpty = false;
      for (let rr = N - 1; rr >= 0; rr--) {
        if (!b.grid[rr][cc]) seenEmpty = true;
        else if (seenEmpty) { canFall = true; break; }
      }
      if (canFall) break;
    }
    if (!canFall) return { empty: true, msg: 'Those columns are already settled at the bottom.' };
    // The only item that can cause a cave-in, so a rescue can rewind it and hand it back.
    b.undo = { ...cloneUndo(b), beltItem: { slotIdx, m } };
    G.belt[slotIdx] = null;
    G.life.seen.sledgehammer = true;
    b.touched = true;
    for (const cc of cols) {
      let dst = N - 1;
      for (let rr = N - 1; rr >= 0; rr--) {
        const v = b.grid[rr][cc];
        if (!v) continue;
        if (rr !== dst) {
          b.grid[dst][cc] = v;
          b.grid[rr][cc] = null;
          events.sledgeMoves.push({ m: v, fr: rr, fc: cc, tr: dst, tc: cc });
        }
        dst--;
      }
    }
    const { rows, cols: fullCols } = linesNow(b.grid);
    const n = rows.length + fullCols.length;
    events.lines = n;
    events.rows = rows;
    events.cols = fullCols;
    if (n > 0) {
      const kill = new Set();
      rows.forEach((y) => { for (let x = 0; x < N; x++) kill.add(y * N + x); });
      fullCols.forEach((x) => { for (let y = 0; y < N; y++) kill.add(y * N + x); });
      const blasts = [];
      kill.forEach((k) => {
        const y = Math.floor(k / N), x = k % N, mm = b.grid[y][x];
        if (!mm) return;
        if (mm === 'blast') { blasts.push([y, x]); return; }
        if (MATS[mm]?.kind === 'special') { specialHitSync(b, mm, y, x, events); return; }
        mineCellSync(b, y, x, events);
      });
      // Design Bible hard rule: specials & potions NEVER add or subtract points!
      for (const [br, bc] of blasts) if (b.grid[br][bc] === 'blast') detonateBlastSync(b, br, bc, events);
    }
    checkAllClearSync(b, events, false);
  } else if (m === 'extractor') {
    const cl = extractorCluster(b.grid, target.r, target.c);
    if (!cl.length) return { empty: true, msg: 'No ore, gems, or finds in that cluster.' };
    G.belt[slotIdx] = null;
    G.life.seen.extractor = true;
    b.touched = true;
    b.undo = null;
    for (const [y, x] of cl) {
      const mm = b.grid[y][x];
      if (MATS[mm]?.kind === 'special') specialHitSync(b, mm, y, x, events);
      else mineCellSync(b, y, x, events);
    }
    checkAllClearSync(b, events, false);
  }

  b.hintShown = null;
  checkCaveInAndProtectionSync(b, events);
  saveBoard();
  analytics.track('equipment_used', { m, idx: b.idx, score: b.score });
  emit('equipment_used', events);
  return events;
}

// ---- Bag of Cheesy Puffs: Sticky Fingers ----
const CHUNK_MAX = 5;

// Splits all the rock on the board into connected chunks of up to five blocks. The same board always splits the same way.
export function carveBoard(b = G.board) {
  const rnd = rng(hashStr(`${b.day}/${b.idx}/${b.moves}`)), free = new Map(), chunks = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (b.grid[r][c]) free.set(r * N + c, rnd());
  const around = (k) => [k >= N ? k - N : -1, k < N * (N - 1) ? k + N : -1, k % N ? k - 1 : -1, k % N < N - 1 ? k + 1 : -1].filter((q) => q >= 0);
  const openSides = (k) => around(k).filter((q) => free.has(q)).length;
  const best = (list, score) => list.reduce((a, q) => (score(q) > score(a) ? q : a));
  while (free.size) {
    // Start in the tightest corner, so nothing is left over on its own, and grow into a compact shape
    const chunk = [], add = (k) => { chunk.push(k); near.delete(k); free.delete(k); around(k).forEach((q) => { if (free.has(q)) near.add(q); }); }, near = new Set();
    const luck = new Map(free);
    add(best([...free.keys()], (k) => luck.get(k) - openSides(k) * 2));
    while (chunk.length < CHUNK_MAX && near.size) add(best([...near], (k) => luck.get(k) + around(k).filter((q) => chunk.includes(q)).length - openSides(k)));
    const rs = chunk.map((k) => Math.floor(k / N)), cs = chunk.map((k) => k % N), r0 = Math.min(...rs), c0 = Math.min(...cs);
    chunks.push({
      r0, c0, h: Math.max(...rs) - r0 + 1, w: Math.max(...cs) - c0 + 1,
      cells: chunk.map((_, i) => [rs[i] - r0, cs[i] - c0]), mats: chunk.map((_, i) => b.grid[rs[i]][cs[i]]),
    });
  }
  return chunks;
}

export function gridWithout(grid, p) {
  const g = grid.map((row) => row.slice());
  p.cells.forEach(([r, c]) => { g[p.r0 + r][p.c0 + c] = null; });
  return g;
}

// Put one chunk down somewhere else and use up the bag. Moving earns nothing; a line it completes scores as usual.
export function moveChunk(slotIdx, p, r0, c0) {
  const b = G.board;
  if (!b || b.over || b.reached || b.daily || G.belt[slotIdx] !== 'puffs' || (r0 === p.r0 && c0 === p.c0)) return null;
  if (p.cells.some(([r, c], k) => b.grid[p.r0 + r]?.[p.c0 + c] !== p.mats[k])) return null;
  const grid = gridWithout(b.grid, p);
  if (!fitsAt(grid, p, r0, c0)) return null;

  const events = moveEvents({ slotIdx: -1, r0, c0, p }), before = b.score;
  b.undo = { ...cloneUndo(b), beltItem: { slotIdx, m: 'puffs' } }; // it can end in a cave-in, so a rescue hands it back
  G.belt[slotIdx] = null;
  G.life.seen.puffs = true;
  b.puffsUsed = true;
  b.touched = true;
  b.hintShown = null;
  b.grid = grid;
  p.cells.forEach(([r, c], k) => { grid[r0 + r][c0 + c] = p.mats[k]; });
  const { rows, cols } = linesNow(grid);
  Object.assign(events, { rows, cols, lines: rows.length + cols.length });
  if (events.lines) clearLinesSync(b, events);
  events.pointsGained = b.score - before;
  if (!wonThreeStars(b, events)) checkCaveInAndProtectionSync(b, events);
  saveBoard();
  analytics.track('equipment_used', { m: 'puffs', idx: b.idx, lines: events.lines, score: b.score });
  emit('equipment_used', events);
  return events;
}

// A hint is ready a while after each placement and costs points. Seeing the same one again is free.
export function hintState(b = G.board) {
  if (!b || b.over || b.reached) return { ready: false };
  if (b.hintShown) return { ready: true, cost: 0 };
  const wait = Math.ceil(HINT_WAIT_S - (performance.now() - (b.hintFrom || 0)) / 1000);
  if (wait > 0) return { ready: false, wait };
  if (sparePoints(b) < hintCost(b)) return { ready: false, short: true };
  return { ready: true, cost: hintCost(b) };
}

export function computeHint() {
  const b = G.board, { ready, cost } = hintState(b);
  if (!ready) return null;
  if (!cost) return { ...b.hintShown, cost };
  const [lo, hi] = occBits(b.grid);
  const ranked = rankMoves(lo, hi, b.pieces.map((p) => (p ? SHAPES[p.sid] : null)), b.nextPiece ? SHAPES[b.nextPiece.sid] : null);
  if (!ranked.length) return null;
  spend(b, cost);
  b.hintsUsed++;
  b.touched = true;
  G.life.hints++;
  const best = ranked[0];
  b.hintShown = { i: best.i, r0: best.pl.r0, c0: best.pl.c0 };
  saveBoard();
  analytics.track('hint_used', { idx: b.idx, cost, sid: b.pieces[best.i].sid });
  return { ...b.hintShown, cost };
}

// Mine Cart Exit (at 1★+) & Banking the Board
export function triggerCartExit() {
  const b = G.board;
  if (!b || b.over || b.reached || b.daily) return false; // the daily dig ends when the pieces do
  if (starsFromScore(b.score, b.def.starAt) < 1) return false;
  b.reached = true;
  b.decided = false;
  saveBoard();
  emit('board_reached', b);
  return true;
}

export function bankCurrentBoard() {
  const b = G.board;
  if (!b || !b.reached || b.decided) return null;
  const stars = starsFromScore(b.score, b.def.starAt);
  if (stars < 1) return null;
  b.decided = true;

  const idx = b.idx;
  const today = G.run.day || todayKey();

  // Move haul into permanent bank
  const haul = { ...b.hand };
  Object.entries(haul).forEach(([k, v]) => {
    G.bank[k] = (G.bank[k] || 0) + v;
  });
  b.hand = {};

  if (!G.life.firstDay) G.life.firstDay = today;
  touchStreak(G.life, today);
  if (!G.run.done.includes(idx)) {
    G.run.done.push(idx);
    G.life.cleared++;
  }
  if (G.run.lastClear !== today) {
    G.run.lastClear = today;
    G.run.days = (G.run.days || 0) + 1;
    G.life.days++;
  }
  const prevStars = G.run.stars[idx] || 0;
  if (stars > prevStars) {
    G.life.stars += stars - prevStars;
    G.run.stars[idx] = stars;
  }
  const prevScore = G.run.scores[idx] || 0;
  if (b.score > prevScore) {
    G.life.points += b.score - prevScore;
    G.run.scores[idx] = b.score;
  }
  G.run.boardBest = G.run.boardBest || {};
  if (b.score > (G.run.boardBest[idx] || 0)) G.run.boardBest[idx] = b.score;

  G.life.records.deepest = Math.max(G.life.records.deepest || 0, zoneOfIdx(idx));
  G.life.records.bestBoard = Math.max(G.life.records.bestBoard || 0, b.score);

  G.potions.rescue = 0;
  saveRun();
  saveProfile();
  clearBoardSave();
  G.board = null;
  saveBackup();
  analytics.track('board_complete', { idx, tag: boardTag(idx), stars, score: b.score, moves: b.moves, play_ms: playMs(b), haul });
  emit('board_banked', { idx, stars, score: b.score, haul });
  return { idx, stars, score: b.score, haul };
}

export function canLuckyDodge(b = G.board) {
  if (!b || b.dodgeUsed || !b.undo) return false;
  return Object.values(b.hand || {}).reduce((a, v) => a + (v || 0), 0) > 0;
}

export function useLuckyDodge() {
  const b = G.board;
  if (!b || !b.over || !canLuckyDodge(b)) return false;
  const before = { ...b.hand };
  b.dodgeUsed = true;
  rewind(b);
  b.touched = true;
  b.over = false;
  b.lost = null;
  b.caveSettled = true;
  // Half the board haul (rounded in player's favor), minimum 1 item fee
  let totalGiven = 0;
  Object.keys(before).forEach((k) => {
    const v = b.hand[k] || 0;
    const give = Math.floor(v / 2);
    if (give) {
      b.hand[k] = v - give;
      totalGiven += give;
    }
  });
  if (totalGiven === 0) {
    const firstKey = Object.keys(before).find((k) => (b.hand[k] || 0) > 0);
    if (firstKey) {
      b.hand[firstKey] = Math.max(0, (b.hand[firstKey] || 0) - 1);
      if (b.hand[firstKey] === 0) delete b.hand[firstKey];
    }
  }
  dealFreshTray(b);
  G.life.seen.dodge = true;
  saveBoard();
  analytics.track('lucky_dodge', { idx: b.idx, score: b.score, moves: b.moves });
  emit('lucky_dodge', b);
  return true;
}

function trackAbandon(b, via) {
  analytics.track('board_abandon', { idx: b.idx, via, score: b.score, moves: b.moves, play_ms: playMs(b), ...boardLoss(b) });
}

export function abandonBoard() {
  if (G.board?.over) trackAbandon(G.board, 'cave_in');
  G.potions.rescue = 0;
  clearBoardSave();
  G.board = null;
  saveProfile();
  emit('board_abandoned');
}

// Crafting & Forging (only from Camp on the Map!)
export function forgeNextTool() {
  const nextTier = (G.run.tool || 0) + 1;
  if (nextTier >= TOOLS.length) return { ok: false, reason: 'max' };
  const neededBoard = Z_START[nextTier] - 1;
  if (!isDone(neededBoard)) return { ok: false, reason: 'not_reached', layer: ZONES[nextTier - 1].name };
  const cost = toolCost(nextTier);
  if (!canAfford(cost)) return { ok: false, reason: 'short', cost };
  spendCost(cost);
  G.run.tool = nextTier;
  G.life.seen['tool_' + TOOLS[nextTier].id] = true;
  saveRun();
  saveProfile();
  saveBackup();
  analytics.track('tool_forged', { tier: nextTier, id: TOOLS[nextTier].id });
  emit('tool_forged', { tier: nextTier, tool: TOOLS[nextTier], zone: ZONES[nextTier] });
  return { ok: true, tier: nextTier, tool: TOOLS[nextTier], zone: ZONES[nextTier] };
}

export function forgePrismKey() {
  if (G.run.prismKey) return { ok: false, reason: 'already_forged' };
  if (!isDone(CORE_IDX - 1)) return { ok: false, reason: 'not_reached' };
  if (!canAfford(PRISM_KEY.cost)) return { ok: false, reason: 'short', cost: PRISM_KEY.cost };
  spendCost(PRISM_KEY.cost);
  G.run.prismKey = true;
  G.life.seen.prism_key = true;
  saveRun();
  saveProfile();
  saveBackup();
  analytics.track('prism_key_forged', { days: G.run.days });
  emit('prism_key_forged', PRISM_KEY);
  return { ok: true };
}

export function buildWorkshopItem(id) {
  const w = WORKSHOP[id];
  if (!w) return { ok: false, reason: 'invalid' };
  const wk = G.run.wk || (G.run.wk = {});
  if (wk[id]) return { ok: false, reason: 'already_built' };
  if (w.needs && !wk[w.needs]) return { ok: false, reason: 'needs_prev' };
  if (w.stars) {
    if (runStarsEarned() < w.stars) return { ok: false, reason: 'short_stars', need: w.stars };
  } else if (!canAfford(w.cost)) {
    return { ok: false, reason: 'short', cost: w.cost };
  }
  spendCost(w.cost);
  wk[id] = 1;
  G.life.seen['ws_' + id] = true;
  G.belt = sanitizeBelt(G.belt, beltCap());
  saveRun();
  saveProfile();
  saveBackup();
  analytics.track('workshop_built', { id });
  emit('workshop_built', { id, item: w });
  return { ok: true, item: w };
}

// Why this can't be made right now, apart from what it costs: 'have_one' on the belt already, or 'used' on the board you are in the middle of
export function craftLimit(rc) {
  if (!rc.max) return null;
  if (G.belt.filter((m) => m === rc.m).length >= rc.max) return 'have_one';
  return getSavedBoard()?.puffsUsed ? 'used' : null;
}

export function craftRecipe(m) {
  const rc = RECIPES.find((r) => r.m === m);
  if (!rc) return { ok: false, reason: 'invalid' };
  const wk = G.run.wk || {};
  const req = rc.kind === 'equip' ? 'bench' : 'table';
  if (!wk[req]) return { ok: false, reason: 'needs_station', station: WORKSHOP[req].name };
  if (!canAfford(rc.cost)) return { ok: false, reason: 'short', cost: rc.cost };
  const limit = craftLimit(rc);
  if (limit) return { ok: false, reason: limit };
  const slot = beltFreeSlot();
  if (slot < 0) return { ok: false, reason: 'belt_full' };
  spendCost(rc.cost);
  G.belt[slot] = rc.m;
  G.life.specialsCrafted++;
  G.life.seen[rc.m] = true;
  saveProfile();
  saveBackup();
  analytics.track('item_crafted', { m: rc.m, kind: rc.kind });
  emit('item_crafted', { m: rc.m, slot, rc });
  return { ok: true, slot, rc };
}

export function swapBeltSlots(a, b) {
  const cap = beltCap();
  if (a < 0 || b < 0 || a >= cap || b >= cap || a === b) return false;
  const tmp = G.belt[a];
  G.belt[a] = G.belt[b];
  G.belt[b] = tmp;
  saveProfile();
  emit('belt_changed');
  return true;
}

export function dropBeltSlot(idx) {
  const cap = beltCap();
  if (idx < 0 || idx >= cap || !G.belt[idx]) return false;
  G.belt[idx] = null;
  saveProfile();
  emit('belt_changed');
  return true;
}

export function completeAncientCore(playerName = 'Miner') {
  const cleanName = String(playerName || 'Miner').trim().slice(0, 18) || 'Miner';
  const total = runTotalScore();
  const stars = runStarsEarned();
  const days = Math.max(1, G.run.days || 1);
  G.life.lastName = cleanName;
  G.life.runs = (G.life.runs || 0) + 1;
  G.life.zones[String(ZONES.length - 1)] = true;
  G.life.records.deepest = ZONES.length - 1;
  G.life.records.bestRun = Math.max(G.life.records.bestRun || 0, total);
  G.life.hall = [...(G.life.hall || []), { name: cleanName, total, days, stars, day: G.run.day }].slice(-10);

  G.fragments = Math.min(5, (G.fragments || 0) + 1);
  G.run = freshRun(todayKey());
  G.bank = {};
  G.belt = [null, null, null];
  G.potions = { luck: 0, rescue: 0, sight: 0, gravity: 0 };
  G.board = null;
  clearBoardSave();
  saveRun();
  saveProfile();
  saveBackup();
  analytics.track('core_completed', { fragments: G.fragments, total, stars, days });
  emit('core_completed', { fragments: G.fragments, total, stars, days });
}
