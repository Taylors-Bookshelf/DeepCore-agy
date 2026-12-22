// Board Screen Controller:
// - Top Bar (Pause, Hint, Guide, Sound) with real Dynamic Island safe-area clearance
// - Static 11-Slot Camp Resource Strip (fixed slots, Branch in slot 1, dark silhouettes for 0, no +x green deltas)
// - Recessed C 8x8 Playable Board with embedded Branches/Ores/Gems
// - Unboxed Next + Then (Potion of Sight recessed preview OR tappable '?' whisper) + Partial-Width Rugged Backpack Drawer
// - 3-Layer Cart Sandwich (hud_cart_back -> clipped rarity-sorted haul -> hud_cart_front) on smooth contiguous
//   tight-curve receding pixel-art track into Timber Exit Doorway (^ upward arrow) + upright foreground stars
// - Distinct Cart Tap ("In Cart · Haul" 2x3 popover) vs Exit Doorway Tap
// - Per-Piece Top-Right Corner Streak Re-Roll icons (6 cumulative/contiguous streak placements)
// - Center-Stage Fossil & Open Buried Treasure Discovery Sequence (true front-wall-only chest occlusion + lift-out arcs to Cart)

import {
  BELT_MAX, CORE_IDX, DROPS, GEM_KEYS, MATS, PRISM_KEY, REROLL_STREAK,
  STASH_KEYS, TOOLS, WORKSHOP, ZONES, Z_START, boardTag, jOfIdx, lineName,
  modifierFor, starBonus, starsFromScore, toolCost, toolNeeded, zoneOfIdx,
} from '../data.js';
import { spriteImg, spriteUrl } from '../assets.js';
import {
  G, abandonBoard, bankCurrentBoard, beltCap, canLuckyDodge, computeHint,
  drinkPotion, isDone, nextHintCost, placePiece, runStarsEarned, startBoard,
  triggerCartExit, useBankedReroll, useEquipment, useLuckyDodge,
} from '../state.js';
import { SND, buzz, blip } from '../audio.js';
import {
  clearEffects, drawOverlayFx, setCartTargetProvider, spawnAllClearWave,
  spawnBlastWave, spawnBlockShatter, spawnComboBorder, spawnFloatText,
  spawnLineLock, spawnLineSweep, spawnOreArc, spawnPlaceSettle,
  spawnProtectionShield, spawnScreenRing, triggerShake,
} from './effects.js';
import { metrics, renderBoardFrame, renderNextBay, renderTray, sizeBoardCanvas } from './render.js';
import { createDragManager } from './drag.js';
import { clearToast, showToast, tipOnce } from './onboarding.js';

const PIXEL_LOCK_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<rect x="5" y="11" width="14" height="9" rx="2"/>'
  + '<path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
  + '</svg>';

// Rarity order (most common at bottom of cart -> rarest gems always crowning the top!)
const HAUL_RARITY = ['wood', 'bone', 'coal', 'copper', 'iron', 'ruby', 'gold', 'meteorite', 'prismore', 'emerald', 'diamond'];
const ALL_ORE_KEYS = ['wood', 'bone', 'coal', 'copper', 'iron', 'gold', 'meteorite', 'prismore'];
const ALL_GEM_KEYS = ['ruby', 'emerald', 'diamond'];

// Pre-plotted interior cavity slots inside the 26x21 virtual px (52x42 CSS px) handcrafted Mine Cart (mapped on 32x32 scale!)
// Slots fill from bottom cavity (peeking visibly behind the iron front lip!) up to an overflowing 3★ treasure mound.
const CART_MOUND_SLOTS = [
  // Layer 0 (visible even on very first mined resource, tucked snugly behind the steel front lip!)
  { cx: 16.0, cy: 6.2,  sz: 14 },
  { cx: 10.6, cy: 6.8,  sz: 13 },
  { cx: 21.4, cy: 6.8,  sz: 13 },
  // Layer 1 (medium haul rising gently above the rear oak rim)
  { cx: 12.6, cy: 3.4,  sz: 14 },
  { cx: 19.4, cy: 3.4,  sz: 14 },
  { cx: 16.0, cy: 1.8,  sz: 15 },
  // Layer 2 (rich 2★–3★ overflowing treasure mound!)
  { cx: 10.8, cy: 0.2,  sz: 14 },
  { cx: 21.2, cy: 0.2,  sz: 14 },
  { cx: 16.0, cy: -1.4, sz: 15 },
  { cx: 16.0, cy: -4.2, sz: 16 },
];

export function createBoardController(nav) {
  const boardCanvas = document.getElementById('boardCanvas');
  const fxCanvas = document.getElementById('fxCanvas');
  const ghostCanvas = document.getElementById('ghostCanvas');

  let rafId = 0;
  let lastFrameTime = 0;
  let shownScore = 0;
  let comboBannerTimer = 0;
  let boardBannerTimer = 0;
  let whisperTimer = 0;
  let revealTimer = 0;
  let hintTimer = 0;
  let activeHint = null;
  let dragOverlay = { hiddenSlot: -1, piecePreview: null, equipAim: null };
  let lastCartStars = 0;
  let backpackOpen = false;
  let haulPopOpen = false;
  let cartBounceT = 0;
  let starPopIdx = -1;
  let starPopT = 0;
  let wheelOutActive = false;
  let wheelOutT = 0;
  let wheelOutDoneCb = null;
  let armedEquipSlot = -1;
  let mineGroanNow = 0;
  let resultAction = { type: 'map', nextIdx: -1 };
  let liveCartPos = { x: 80, y: 40, W: 373, H: 102 };
  let dropTimers = [0, 0, 0];
  let boardTapStart = null;
  let layoutObserver = null;

  const isDialogOpen = () => !!document.querySelector('dialog[open]');

  // Fallback flying-item target if resource strip icon is missing
  setCartTargetProvider(() => {
    const cartEl = document.querySelector('#cartBar .cart');
    if (!cartEl) return null;
    const r = cartEl.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [r.left + r.width / 2, r.top + r.height * 0.4];
  });

  function setBackpackOpen() {
    // Inline Belt (A4) is always visible on both Phone and Tablet Landscape.
    backpackOpen = false;
  }

  function clearThenWhisper() {
    clearTimeout(whisperTimer);
    whisperTimer = 0;
    const el = document.getElementById('thenWhisper');
    if (el) el.hidden = true;
  }

  function triggerSlotDropIn(slotIdx) {
    if (G.settings.reduce) return;
    const slotEl = document.querySelector(`#pieceTray .tray-slot[data-slot="${slotIdx}"]`);
    if (!slotEl) return;
    clearTimeout(dropTimers[slotIdx]);
    slotEl.classList.remove('drop');
    void slotEl.offsetWidth;
    slotEl.classList.add('drop');
    dropTimers[slotIdx] = setTimeout(() => {
      slotEl.classList.remove('drop');
      dropTimers[slotIdx] = 0;
    }, 440);
  }

  function setHaulPopOpen(open) {
    haulPopOpen = !!open;
    const pop = document.getElementById('cartHaulPop');
    if (!pop) return;
    if (!haulPopOpen) {
      pop.hidden = true;
      return;
    }
    clearToast();
    document.getElementById('boardBanner')?.classList.remove('show');
    renderCartHaulPop();
    pop.hidden = false;
  }

  function showThenWhisper() {
    const el = document.getElementById('thenWhisper');
    if (!el) return;
    el.hidden = false;
    clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  // Close transient popovers/drawers when tapping anywhere outside
  document.addEventListener('pointerdown', (e) => {
    if (G.screen !== 'board') return;
    if (backpackOpen && !e.target.closest('#backpackDrawer') && !e.target.closest('#backpackBtn')) {
      setBackpackOpen(false);
    }
    if (haulPopOpen && !e.target.closest('#cartHaulPop') && !e.target.closest('#cartHitBtn')) {
      setHaulPopOpen(false);
    }
    if (!e.target.closest('#thenPieceWrap') && !e.target.closest('#thenWhisper')) {
      clearThenWhisper();
    }
  });

  function clearArmedEquip() {
    if (armedEquipSlot >= 0) {
      armedEquipSlot = -1;
      updateBeltUI();
    }
  }

  function toggleArmEquip(slotIdx, m) {
    if (!G.board || G.board.over || G.board.reached || G.belt[slotIdx] !== m) return;
    if (armedEquipSlot === slotIdx) {
      armedEquipSlot = -1;
      updateBeltUI();
      clearToast();
      return;
    }
    armedEquipSlot = slotIdx;
    updateBeltUI();
    const how = m === 'drill' ? 'tap near a board edge to drill that line' : 'tap a board cell to use';
    showToast(`${MATS[m].name} armed — ${how}, or tap again to cancel.`, 2800);
  }

  function startWheelOut(onDone) {
    if (wheelOutActive) return;
    if (G.settings.reduce) {
      onDone?.();
      return;
    }
    wheelOutActive = true;
    wheelOutT = 0;
    wheelOutDoneCb = onDone || null;
    SND.cartRoll();
  }

  const drag = createDragManager({
    boardCanvas,
    ghostCanvas,
    isBlocked: () => G.screen !== 'board' || isDialogOpen() || !G.board || G.board.over || G.board.reached || wheelOutActive,
    onStateChange: (next) => {
      dragOverlay = next;
      renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
    },
    onPieceDrop: (slotIdx, r0, c0) => handlePiecePlace(slotIdx, r0, c0),
    onEquipDrop: (slotIdx, m, target) => handleEquipDrop(slotIdx, m, target),
    onEquipTap: (slotIdx, m) => toggleArmEquip(slotIdx, m),
  });

  // Wire tray slot pointerdown listeners (ignore taps on the corner Re-Roll icon!)
  document.querySelectorAll('#pieceTray .tray-slot').forEach((slotEl) => {
    const idx = Number(slotEl.dataset.slot);
    slotEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.slot-reroll')) return;
      if (activeHint) clearHint();
      clearArmedEquip();
      setBackpackOpen(false);
      setHaulPopOpen(false);
      drag.startPieceDrag(e, idx);
    });
  });

  // Wire per-piece top-right Re-Roll arrow icons
  document.querySelectorAll('#pieceTray .slot-reroll').forEach((btn) => {
    const idx = Number(btn.dataset.rerollSlot);
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!useBankedReroll(idx)) return;
      SND.reroll();
      buzz(28);
      showComboWord('Piece Re-Rolled!');
      syncAllBoardUI();
    });
  });

  // Wire Rugged Backpack open/close
  document.getElementById('backpackBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setHaulPopOpen(false);
    setBackpackOpen(!backpackOpen);
  });
  document.getElementById('backpackCloseBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setBackpackOpen(false);
  });

  // Wire "?" Mystery Then preview tap
  document.getElementById('thenPieceWrap')?.addEventListener('click', (e) => {
    if (e.target.closest('#thenMysteryBtn')) {
      e.stopPropagation();
      showThenWhisper();
    }
  });

  // Wire Mine Cart Tap ("Current Haul" popover) vs Exit Doorway Tap
  document.getElementById('cartHitBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearThenWhisper();
    setBackpackOpen(false);
    setHaulPopOpen(!haulPopOpen);
  });
  document.getElementById('cartHaulClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setHaulPopOpen(false);
  });

  // Tappable Camp Resource Strip field notes
  document.getElementById('resourceStrip')?.addEventListener('click', (e) => {
    const item = e.target.closest('.rs-item[data-k]');
    if (!item || !G.board) return;
    const k = item.dataset.k;
    if (!DROPS[k]) return;
    const bankVal = G.bank[k] || 0;
    const inCart = G.board.hand?.[k] || 0;
    const nextTier = (G.run.tool || 0) + 1;
    const targetCost = nextTier < TOOLS.length ? (toolCost(nextTier) || {}) : (!G.run.prismKey ? (PRISM_KEY.cost || {}) : {});
    const need = targetCost[k] || 0;
    showToast(`${DROPS[k][0]}: ${bankVal} at Camp${inCart ? ` (+${inCart} in cart)` : ''}${need ? ` · Next gate needs ${need}` : ''}`, 2400);
  });

  // Quick-tap (<10px) on board: fire armed equipment OR show block field note
  boardCanvas.addEventListener('pointerdown', (e) => {
    boardTapStart = { x: e.clientX, y: e.clientY };
  });
  boardCanvas.addEventListener('pointerup', (e) => {
    if (!boardTapStart || drag.isDragging() || !G.board || G.board.over || G.board.reached || wheelOutActive) {
      boardTapStart = null;
      return;
    }
    const dist = Math.hypot(e.clientX - boardTapStart.x, e.clientY - boardTapStart.y);
    boardTapStart = null;
    if (dist >= 10) return;
    if (armedEquipSlot >= 0 && G.belt[armedEquipSlot]) {
      const slot = armedEquipSlot;
      const m = G.belt[slot];
      const target = m === 'drill' ? drag.drillLineAt(e.clientX, e.clientY) : drag.boardCellAt(e.clientX, e.clientY);
      armedEquipSlot = -1;
      updateBeltUI();
      handleEquipDrop(slot, m, target ? { ...target, m } : null);
      return;
    }
    const rect = boardCanvas.getBoundingClientRect();
    const c = Math.floor((e.clientX - rect.left) / metrics.cell);
    const r = Math.floor((e.clientY - rect.top) / metrics.cell);
    const m = G.board.grid[r]?.[c];
    if (!m || !MATS[m]) return;
    const M = MATS[m];
    const desc = m === 'log' ? 'Sturdy forest branches. Clear its line to gather for tools.'
      : M.kind === 'ore' ? 'Clear its line to mine into your cart.'
      : M.kind === 'gem' ? 'Rare gem. Clear its line to collect.'
      : M.kind === 'special' ? 'Rare find! Clear its line or blast it to collect.'
      : 'Plain cavern rock. Clear its line to open space.';
    showToast(`${M.name}: ${desc}`, 2400);
  });

  // iPadOS / desktop keyboard shortcuts on Board
  document.addEventListener('keydown', (e) => {
    if (G.screen !== 'board') return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      if (armedEquipSlot >= 0) {
        clearArmedEquip();
        clearToast();
      } else if (haulPopOpen) {
        setHaulPopOpen(false);
      } else if (!isDialogOpen()) {
        openPauseDialog();
      }
      return;
    }
    if (isDialogOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'h') {
      document.getElementById('hintBtn')?.click();
    } else if (key === 'g') {
      nav.openGuide('Play');
    } else if (key === 'm') {
      document.getElementById('boardSoundBtn')?.click();
    } else if (key === '1' || key === '2' || key === '3') {
      const slot = Number(key) - 1;
      const m = slot < beltCap() ? G.belt[slot] : null;
      if (!m) return;
      if (MATS[m]?.kind === 'potion') handleDrinkPotion(slot);
      else toggleArmEquip(slot, m);
    }
  });

  function showComboWord(text) {
    const el = document.getElementById('comboBanner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(comboBannerTimer);
    comboBannerTimer = setTimeout(() => el.classList.remove('show'), 1150);
  }

  function showBoardIntroBanner() {
    const b = G.board;
    const el = document.getElementById('boardBanner');
    if (!b || !el) return;
    if (b.warmup?.active) { el.classList.remove('show'); return; }
    document.getElementById('bbTag').textContent = b.def.tag;
    document.getElementById('bbName').textContent = b.def.zoneName;
    const extra = b.def.ironRich ? ' · Iron-Rich Vein' : '';
    document.getElementById('bbSub').textContent = `Board ${b.def.j + 1} of 8${extra} · ${b.def.target.toLocaleString()} pts (1★)`;
    const flavorEl = document.getElementById('bbFlavor');
    if (flavorEl) {
      const mod = modifierFor(b.day);
      const line = b.def.j === 0
        ? (ZONES[b.def.zone]?.note || '')
        : (mod ? `${mod.name} active today!` : '');
      flavorEl.textContent = line;
      flavorEl.hidden = !line;
    }
    el.classList.add('show');
    clearTimeout(boardBannerTimer);
    boardBannerTimer = setTimeout(() => el.classList.remove('show'), G.settings.reduce ? 1100 : 2100);
  }

  function applyLayerTheme() {
    const b = G.board;
    if (!b) return;
    const pal = b.def.palette;
    const root = document.documentElement.style;
    root.setProperty('--shell', '#555D69');
    root.setProperty('--well', pal.well);
    root.setProperty('--cell', pal.cell);
    root.setProperty('--badge', pal.badgeBg);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', '#555D69');
  }

  function clearHint() {
    activeHint = null;
    clearTimeout(hintTimer);
    renderTray(dragOverlay.hiddenSlot, -1);
  }

  function cellCenterScreen(r, c) {
    const rect = boardCanvas.getBoundingClientRect();
    return [rect.left + (c + 0.5) * metrics.cell, rect.top + (r + 0.5) * metrics.cell];
  }

  // ---- Build Rarity-Sorted Visual Haul Pile for the 3-Layer Cart Sandwich ----
  function buildCartPileSprites(hand) {
    if (!hand) return [];
    const total = Object.values(hand).reduce((s, v) => s + (v || 0), 0);
    if (total <= 0) return [];

    // Choose how many visible slots to occupy based on haul size:
    // 1–2 items -> 1–2 visible nuggets inside cavity; 3–6 -> 3; 7–12 -> 5; 13–20 -> 7; 21–32 -> 9; 33+ -> 10 (overflowing mound!)
    const targetSlots = total === 1 ? 1
      : total === 2 ? 2
      : total <= 6 ? 3
      : total <= 11 ? 5
      : total <= 18 ? 7
      : total <= 28 ? 9
      : CART_MOUND_SLOTS.length;

    // Expand owned resources ordered from MOST COMMON -> RAREST so rarest gems always sit in the highest top slots!
    const expanded = [];
    for (const k of HAUL_RARITY) {
      const cnt = hand[k] || 0;
      if (cnt <= 0) continue;
      // Weight representation so every unique resource collected appears at least once, rarest always guaranteed on top!
      const copies = Math.min(3, Math.max(1, Math.ceil(cnt / 4)));
      for (let i = 0; i < copies; i++) expanded.push(k);
    }

    // Take the top `targetSlots` entries (if more entries than slots, drop most-common items from the bottom first!)
    let chosen;
    if (expanded.length >= targetSlots) {
      chosen = expanded.slice(expanded.length - targetSlots);
    } else {
      chosen = [...expanded];
      // Fill remaining slots with lower-rarity items so the mound looks lush & proportional to total count
      const owned = HAUL_RARITY.filter((k) => (hand[k] || 0) > 0);
      while (chosen.length < targetSlots && owned.length) {
        chosen.unshift(owned[chosen.length % owned.length]);
      }
    }

    return chosen.map((k, idx) => ({
      img: spriteImg(k),
      ...CART_MOUND_SLOTS[idx],
    }));
  }

  // ---- Row 5: Handcrafted Integer 2x Pixel-Art Mine Cart Tunnel Diorama ----
  function boardFilledCount(b) {
    let n = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (b.grid[r]?.[c]) n++;
      }
    }
    return n;
  }

  // Classic DeepCore pixel-art Mine Cart & Exit Doorway sprites
  const CART_ROWS = [
    '................', '................',
    'kkkkkkkkkkkkkkkk', 'kbbbbbbbbbbbbbbk', 'kblllbbbbbbbbbdk',
    '.kbbbbbbbbbbbdk.', '.kbbbbbbbbbbbdk.', '..kkkkkkkkkkkk..',
    '..kwwk....kwwk..', '..kwwk....kwwk..', '...kk......kk...',
  ];
  const DOOR_ROWS = [
    'tttttttttttttttt', 'tTTTTTTTTTTTTTTt', 'tttttttttttttttt',
    '.pp..........pp.', '.pP.oooooooo.Pp.', '.pP.oooooooo.Pp.',
    '.pP.oooooooo.Pp.', '.pP.oooooooo.Pp.', '.pP.oooooooo.Pp.',
    '.pP.oooooooo.Pp.', '.pP.oooooooo.Pp.', '.pP.oooooooo.Pp.',
    '.pP.oooooooo.Pp.', '.pp.oooooooo.pp.',
  ];
  function pixRows(cv, rows, pal) {
    if (!cv) return;
    const x = cv.getContext('2d');
    x.clearRect(0, 0, cv.width, cv.height);
    rows.forEach((r, j) => [...r].forEach((ch, i) => {
      if (pal[ch]) {
        x.fillStyle = pal[ch];
        x.fillRect(i, j, 1, 1);
      }
    }));
  }
  function drawCartArt(on) {
    const bar = document.getElementById('cartBar');
    if (!bar) return;
    pixRows(bar.querySelector('.cart'), CART_ROWS, {
      k: '#140e0a', b: '#7a5a3a', l: '#a8845a', d: '#4f3a26', w: '#6e737c',
    });
    pixRows(bar.querySelector('.door'), DOOR_ROWS, {
      t: '#5a3d20', T: '#8a6234', p: '#5a3d20', P: '#8a6234', o: on ? '#FFD257' : '#141416',
    });
  }
  drawCartArt(false);

  function renderMineCartCanvas() {
    const bar = document.getElementById('cartBar');
    if (bar) drawCartArt(bar.classList.contains('on'));
  }

  function renderCartHaulPop() {}

  let cartCueTimer = 0;
  function updateMineCartUI() {
    const b = G.board;
    if (!b) return;
    const at = b.def.starAt || [];
    const track = document.getElementById('cartTrack');
    const bar = document.getElementById('cartBar');
    if (!track || !bar) return;
    if (!at.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;

    const k = starsFromScore(shownScore, at);
    const on = k >= 1 && !b.over && !b.reached && G.screen === 'board';
    bar.classList.toggle('on', on);
    bar.classList.toggle('off', !on);
    track.classList.toggle('exit-ready', on);
    track.classList.toggle('three-stars', k >= 3);

    const f = Math.max(0, Math.min(1, shownScore / Math.max(1, at[2])));
    const pos = `calc(12px + (100% - 82px) * ${f.toFixed(3)})`;
    const cartEl = bar.querySelector('.cart');
    if (cartEl) cartEl.style.left = pos;

    const loadEl = bar.querySelector('.load');
    if (loadEl) {
      loadEl.style.left = pos;
      const t = '★'.repeat(k);
      if (loadEl.textContent !== t) loadEl.textContent = t;
    }

    const prevK = lastCartStars < 0 ? k : lastCartStars;
    if (k !== lastCartStars) {
      if (lastCartStars >= 0 && k > lastCartStars && b.moves > 0 && !b.over) {
        SND.starGain(k);
      }
      lastCartStars = k;
    }

    bar.querySelectorAll('.mk').forEach((m, i) => {
      m.style.left = `calc(28px + (100% - 82px) * ${Math.min(1, at[i] / Math.max(1, at[2])).toFixed(3)})`;
      const got = shownScore >= at[i];
      m.textContent = got ? '☆' : '★';
      m.classList.toggle('got', got);
      if (got && i >= prevK && k > prevK && G.screen === 'board' && !G.settings.reduce) {
        const fly = document.createElement('span');
        fly.className = 'fly';
        fly.textContent = '★';
        fly.style.left = m.style.left;
        bar.append(fly);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          fly.style.left = `calc(${pos} + 16px)`;
          fly.classList.add('in');
        }));
        setTimeout(() => fly.remove(), 600);
      }
    });

    if (k > prevK && loadEl) {
      loadEl.classList.remove('bump');
      void loadEl.offsetWidth;
      loadEl.classList.add('bump');
    }
    if (prevK === 0 && k >= 1 && G.screen === 'board' && !b.over && !b.reached && !G.settings.reduce) {
      bar.classList.remove('cue');
      void bar.offsetWidth;
      bar.classList.add('cue');
      clearTimeout(cartCueTimer);
      cartCueTimer = setTimeout(() => bar.classList.remove('cue'), 3600);
    }
    if (bar.dataset.on !== String(on)) {
      bar.dataset.on = String(on);
      bar.setAttribute('aria-label', on ? `Leave the board with ${k} star${k > 1 ? 's' : ''} and your haul` : 'Leave the board (earn a star first)');
      drawCartArt(on);
      if (on && k === 1 && b.moves > 0) {
        document.getElementById('boardBanner')?.classList.remove('show');
        tipOnce('cart_exit', 'You have a star! Tap the mine cart bar to leave with your haul, or keep mining for more.');
      }
    }
  }

  // ---- Row 1: Compact Hybrid Center Pill (A2: Board Tag + Live Score + Streak/Grace + Next Star) ----
  function updateTopMidPill() {
    const b = G.board;
    if (!b) return;
    const tagEl = document.getElementById('topBoardTag');
    const scoreEl = document.getElementById('topBoardScore');
    const streakEl = document.getElementById('topStreakChip');
    const nextEl = document.getElementById('topNextStar');
    const potEl = document.getElementById('topPotionsInline');

    if (tagEl) {
      tagEl.textContent = b.def.tag;
      tagEl.style.backgroundColor = b.def.palette.badgeBg;
    }
    if (scoreEl) {
      scoreEl.textContent = Math.round(shownScore).toLocaleString();
    }
    if (streakEl) {
      const showStreak = (b.combo || 0) >= 2;
      streakEl.hidden = !showStreak;
      if (showStreak) {
        streakEl.textContent = `×${b.combo}`;
        streakEl.classList.toggle('dim', !!b.streakDim);
        streakEl.title = b.streakDim
          ? 'Streak grace! Clear a line next move to keep your streak.'
          : `Active clear streak ×${b.combo}`;
      }
    }
    if (nextEl) {
      const at = b.def.starAt || [];
      const stars = starsFromScore(shownScore, at);
      if (at.length && stars < 3) {
        nextEl.textContent = `→ ${stars + 1}★ ${at[stars].toLocaleString()}`;
      } else if (at.length && stars >= 3) {
        nextEl.textContent = '★★★';
      } else {
        nextEl.textContent = '';
      }
    }
    if (potEl) {
      const active = Object.entries(G.potions).filter(([, left]) => left > 0);
      potEl.hidden = active.length === 0;
      potEl.innerHTML = active.map(([k, left]) => {
        if (k === 'rescue') {
          return `<span class="tm-pot" title="Potion of Protection: active for this entire board"><img src="${spriteUrl(k)}" alt="" class="pix"></span>`;
        }
        return `<span class="tm-pot" title="${MATS[k]?.name || k}: ${left} moves left"><img src="${spriteUrl(k)}" alt="" class="pix">${left}</span>`;
      }).join('');
    }
  }

  // ---- Row 2: Fixed 11-Slot Static Camp Resource Strip (A3: brighter 0 silhouettes + gate-target gold underline) ----
  function updateResourceStrip(bumped = []) {
    const oresEl = document.getElementById('rsOres');
    const gemsEl = document.getElementById('rsGems');
    const divEl = document.getElementById('rsDiv');
    if (!oresEl || !gemsEl) return;

    const nextTier = (G.run.tool || 0) + 1;
    let targetCost = {};
    if (nextTier < TOOLS.length) targetCost = toolCost(nextTier) || {};
    else if (!G.run.prismKey) targetCost = PRISM_KEY.cost || {};
    const targetKeys = new Set(Object.keys(targetCost));

    const makeChips = (keys) => keys.map((k) => {
      const bankVal = G.bank[k] || 0;
      const isZero = bankVal === 0;
      const bumpCls = bumped.includes(k) ? ' bump' : '';
      const gateCls = targetKeys.has(k) ? ' gate-target' : '';
      const prismStyle = k === 'prismore' && !isZero ? ' style="color:#E9D5FF"' : '';
      return `<div class="rs-item${isZero ? ' zero' : ''}${bumpCls}${gateCls}" data-k="${k}" title="${DROPS[k][0]} at Camp: ${bankVal}${targetKeys.has(k) ? ` (Next gate needs ${targetCost[k]})` : ''}">`
        + `<img src="${spriteUrl(k)}" alt="${DROPS[k][0]}" class="pix">`
        + `<span class="rs-val"${prismStyle}>${isZero ? '·' : bankVal}</span>`
        + `</div>`;
    }).join('');

    oresEl.innerHTML = makeChips(ALL_ORE_KEYS);
    gemsEl.innerHTML = makeChips(ALL_GEM_KEYS);
    oresEl.style.flexGrow = '8';
    gemsEl.style.flexGrow = '3';
    gemsEl.hidden = false;
    if (divEl) divEl.hidden = false;
  }

  // ---- Row 4 & 6: Always-Visible Inline 3-Slot Belt (A4) + Per-Piece Corner Streak Re-Roll Buttons ----
  function updateBeltUI() {
    const b = G.board;
    const box = document.getElementById('boardBeltSlots');
    const cap = beltCap();
    const lockThresholds = [0, 22, 52];

    if (box) {
      box.innerHTML = '';
      for (let i = 0; i < BELT_MAX; i++) {
        if (i >= cap) {
          const needStars = lockThresholds[i] || 22;
          const locked = document.createElement('button');
          locked.type = 'button';
          locked.className = 'belt-pouch-locked';
          locked.setAttribute('aria-label', `Locked Belt Slot ${i + 1}, unlocks at ${needStars} stars`);
          locked.title = `Unlock at ${needStars}★ at Camp Forge`;
          locked.innerHTML = `${PIXEL_LOCK_SVG}<span class="belt-lock-star">${needStars}★</span>`;
          locked.onclick = () => showToast(`Belt slot ${i + 1} unlocks at ${needStars}★ at Camp Forge on the Map.`);
          box.append(locked);
          continue;
        }
        const m = G.belt[i];
        if (!m) {
          const empty = document.createElement('div');
          empty.className = 'belt-pouch empty';
          empty.setAttribute('aria-label', `Empty belt slot ${i + 1}`);
          box.append(empty);
          continue;
        }
        const M = MATS[m];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `belt-pouch${armedEquipSlot === i ? ' armed' : ''}`;
        btn.dataset.slot = String(i);
        btn.dataset.mat = m;
        btn.title = `${M.name} — ${M.kind === 'potion' ? 'Tap to drink' : 'Drag or tap to arm'}`;
        btn.setAttribute('aria-label', `${M.name}${M.kind === 'potion' ? ', tap to drink' : ', drag or tap to arm'}`);
        btn.innerHTML = `<img src="${spriteUrl(m)}" alt="" class="pix">`;

        if (M.kind === 'potion') {
          btn.addEventListener('click', () => handleDrinkPotion(i));
        } else {
          btn.addEventListener('pointerdown', (e) => drag.startEquipDrag(e, m, i));
        }
        box.append(btn);
      }
    }

    // Per-Piece Top-Right Corner Streak Re-Roll buttons (0..6 cumulative/contiguous streak placements!)
    if (b) {
      const pct = Math.round((Math.min(REROLL_STREAK, b.rerollCharge || 0) / REROLL_STREAK) * 100);
      const ready = !!b.rerollReady && !b.over && !b.reached;
      document.querySelectorAll('#pieceTray .slot-reroll').forEach((btn, idx) => {
        const hasPiece = !!b.pieces[idx];
        btn.disabled = !ready || !hasPiece;
        btn.classList.toggle('ready', ready && hasPiece);
        const fill = btn.querySelector('.sr-fill');
        if (fill) fill.style.height = `${ready ? 100 : pct}%`;
        btn.title = ready
          ? 'Streak Re-Roll Ready! Tap to re-roll this piece'
          : `Streak Re-Roll (${b.rerollCharge || 0}/${REROLL_STREAK} streak clears)`;
      });
    }
  }

  function updateActivePotionsUI() {
    const wrap = document.getElementById('activePotions');
    if (!wrap) return;
    const labels = {
      rescue: 'Protected',
      luck: 'Fortune',
      sight: 'Sight',
      gravity: 'Gravity',
    };
    const active = Object.entries(G.potions).filter(([, left]) => left > 0);
    wrap.hidden = active.length === 0;
    wrap.innerHTML = active.map(([k, left]) =>
      `<span class="pot-pill" data-potion="${k}"><img src="${spriteUrl(k)}" alt="" class="pix">${k === 'rescue' ? labels[k] : `${labels[k]} · ${left}`}</span>`
    ).join('');
  }

  function updateHintButton() {
    const btn = document.getElementById('hintBtn');
    const b = G.board;
    if (!btn || !b) return;
    const cost = nextHintCost();
    const can = !!cost && (G.bank.coal || 0) >= cost && !b.over && !b.reached;
    btn.setAttribute('aria-disabled', String(!can));
    btn.classList.toggle('is-disabled', !can);
    const costEl = document.getElementById('hintCostLbl');
    if (costEl) {
      costEl.textContent = cost ? String(cost) : '';
      costEl.hidden = !cost;
    }
    btn.setAttribute('aria-label', cost ? `Hint (${cost} coal)` : 'No hints left');
    btn.title = cost ? `Hint (${cost} coal)` : 'No hints left on this board';
  }

  function updateWarmupUI() {
    const pill = document.getElementById('warmupPill');
    if (pill) pill.hidden = !(G.board?.warmup?.active);
  }

  function syncAllBoardUI(bumped = []) {
    applyLayerTheme();
    updateTopMidPill();
    updateMineCartUI();
    updateResourceStrip(bumped);
    updateBeltUI();
    updateActivePotionsUI();
    updateHintButton();
    updateWarmupUI();
    renderNextBay();
    renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
  }

  // ---- Center-Stage Fossil & Open Buried Treasure Discovery Sequence ----
  function playSpecialReveal(specials) {
    if (!specials || !specials.length) return;
    const ov = document.getElementById('specialRevealOverlay');
    if (!ov) return;
    const sp = specials[0];
    const isTreasure = sp.m === 'treasure';
    const reduce = !!G.settings.reduce;
    const resKey = sp.res || (isTreasure ? 'iron' : 'bone');
    const count = Math.max(1, sp.n || 1);
    const resLabel = DROPS[resKey]?.[0] || resKey;
    const isGem = GEM_KEYS.includes(resKey);

    clearTimeout(revealTimer);
    ov.hidden = false;
    ov.className = `special-reveal-ov show ${isTreasure ? 'is-treasure' : 'is-fossil'}`;
    ov.innerHTML = `
      <div class="sr-kicker">${isTreasure ? 'BURIED TREASURE!' : 'FOSSIL UNEARTHED!'}</div>
      <div class="sr-pills">
        <span class="sr-pill${isGem ? ' gem' : ''}">+${count} ${resLabel}</span>
      </div>
      <div class="sr-stage" id="srStage">
        <div class="sr-aura"></div>
        <img id="srMainImg" src="${spriteUrl(isTreasure ? 'icon_treasure' : 'icon_fossil')}" alt="" class="pix sr-hero">
        <div id="srCavityGlow" class="sr-cavity-glow" hidden></div>
        <div id="srLootWrap" class="sr-loot-wrap" hidden>
          ${count >= 3 ? `<img src="${spriteUrl(resKey)}" alt="" class="pix sr-loot-sub sr-loot-l">` : ''}
          <img src="${spriteUrl(resKey)}" alt="" class="pix sr-loot-main">
          ${count >= 2 ? `<img src="${spriteUrl(resKey)}" alt="" class="pix sr-loot-sub${count >= 3 ? ' sr-loot-r' : ''}">` : ''}
        </div>
        <img id="srFrontWall" src="${spriteUrl('icon_treasure_open_front')}" alt="" class="pix sr-front-wall" hidden>
      </div>
    `;

    SND.find();
    buzz([25, 35, 55]);

    const tCrack = reduce ? 120 : 320;
    const tLaunch = reduce ? 240 : 620;
    const tDone = reduce ? 520 : 1220;

    setTimeout(() => {
      if (ov.hidden || G.screen !== 'board') return;
      SND.chestCrack();
      const stage = document.getElementById('srStage');
      if (stage) stage.classList.add('cracked');

      if (isTreasure) {
        setTimeout(() => {
          if (ov.hidden || G.screen !== 'board') return;
          SND.chestOpen();
          const mainImg = document.getElementById('srMainImg');
          const cavGlow = document.getElementById('srCavityGlow');
          const lootWrap = document.getElementById('srLootWrap');
          const frontWall = document.getElementById('srFrontWall');
          if (mainImg) mainImg.src = spriteUrl('icon_treasure_open');
          if (cavGlow) cavGlow.hidden = false;
          if (lootWrap) lootWrap.hidden = false;
          if (frontWall) frontWall.hidden = false;
        }, reduce ? 40 : 110);
      } else {
        const lootWrap = document.getElementById('srLootWrap');
        if (lootWrap) lootWrap.hidden = false;
      }
    }, tCrack);

    // Launch the EXACT rolled count of enlarged pieces lifting UP out of the open chest / fossil & arching smoothly DOWN into the Mine Cart!
    setTimeout(() => {
      if (ov.hidden || G.screen !== 'board') return;
      const stage = document.getElementById('srStage');
      const r = stage ? stage.getBoundingClientRect() : { left: window.innerWidth / 2 - 70, top: window.innerHeight * 0.38, width: 140, height: 140 };
      const sx = r.left + r.width / 2;
      const sy = r.top + r.height * 0.44;
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 18;
        spawnOreArc(resKey, resKey, sx + (Math.random() - 0.5) * 14, sy, i * 0.06, () => {
          cartBounceT = 1;
          renderMineCartCanvas();
          SND.cartLand(i);
        }, { liftY: 54, startSize: 38, endSize: 20, spreadX: spread, dur: 0.62 });
      }
      // Also launch arcs directly from any additional specials cleared on the same move
      specials.slice(1).forEach((extra, sIdx) => {
        const ek = extra.res || (extra.m === 'treasure' ? 'iron' : 'bone');
        const en = Math.max(1, extra.n || 1);
        const [esx, esy] = cellCenterScreen(extra.r, extra.c);
        for (let i = 0; i < Math.min(8, en); i++) {
          spawnOreArc(ek, ek, esx, esy, (sIdx + 1) * 0.08 + i * 0.045, () => {
            cartBounceT = 1;
            renderMineCartCanvas();
            SND.cartLand(i);
          });
        }
      });
    }, tLaunch);

    revealTimer = setTimeout(() => {
      ov.classList.remove('show');
      ov.hidden = true;
      renderMineCartCanvas();
    }, tDone);
  }

  // ---- Gameplay Action Handlers ----
  function handlePiecePlace(slotIdx, r0, c0) {
    clearHint();
    clearThenWhisper();
    setBackpackOpen(false);
    setHaulPopOpen(false);
    const ev = placePiece(slotIdx, r0, c0);
    if (!ev) return;

    SND.place();
    const b = G.board;
    const rect = boardCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    spawnPlaceSettle(ev.placed.p.cells, r0, c0, metrics.cell);
    if (ev.rating) {
      const [rx, ry] = cellCenterScreen(r0 + ev.placed.p.h / 2 - 0.5, c0 + ev.placed.p.w / 2 - 0.5);
      spawnFloatText(rx, ry - 8, ev.rating.word, ev.rating.col, 0.95);
      SND.praise();
    }
    if (ev.lines > 0) {
      spawnLineLock(ev.broken, metrics.cell);
      spawnLineSweep(ev.rows, ev.cols, metrics.cell);
    }

    // Boosted shatter debris with 18ms/cell directional ripple after the 75ms line-lock
    const debrisCount = ev.lines >= 3 ? 16 : ev.lines === 2 ? 13 : 10;
    ev.broken.forEach(({ r, c, m }) => {
      const delay = (ev.lines > 0 && !G.settings.reduce)
        ? (0.045 + Math.min(7, ev.rows.includes(r) ? c : r) * 0.018)
        : 0;
      spawnBlockShatter(r, c, m, metrics.cell, debrisCount, delay);
    });

    // Only arc regular cleared-line haul here; specials launch their exact loot count from the center-stage reveal!
    const specialCells = new Set(ev.specials.map((sp) => `${sp.r},${sp.c}`));
    ev.haul.filter((h) => !specialCells.has(`${h.r},${h.c}`)).slice(0, 18).forEach(({ r, c, m, res }, idx) => {
      const [sx, sy] = cellCenterScreen(r, c);
      spawnOreArc(res, m, sx, sy, idx * 0.038, () => {
        cartBounceT = 1;
        renderMineCartCanvas();
        SND.cartLand(idx);
      });
    });

    const brokenCenter = () => {
      if (!ev.broken.length) return cellCenterScreen(ev.placed.r0, ev.placed.c0);
      const ar = ev.broken.reduce((s, x) => s + x.r, 0) / ev.broken.length;
      const ac = ev.broken.reduce((s, x) => s + x.c, 0) / ev.broken.length;
      const [px, py] = cellCenterScreen(ar, ac);
      return [Math.max(rect.left + 74, Math.min(rect.right - 74, px)), py];
    };

    if (ev.prisms > 0) SND.prism();
    else if (ev.gems > 0) SND.gem();

    if (ev.blasts.length) {
      SND.blastBoom();
      triggerShake(true);
      buzz([30, 30, 60]);
      ev.blasts.forEach(({ r, c }) => {
        const [bx, by] = cellCenterScreen(r, c);
        spawnBlastWave(bx, by, metrics.cell);
      });
    }

    if (ev.specials.length) {
      playSpecialReveal(ev.specials);
      tipOnce('special_find', `${ev.specials[0].title}! Rare finds fly straight into your Mine Cart.`);
    }

    if (ev.gravityCells.length) {
      SND.drill();
      showComboWord('Gravity Collapse!');
    }

    if (ev.allClear > 0) {
      SND.allClear();
      triggerShake(true);
      buzz([40, 30, 80]);
      spawnAllClearWave(cx, cy, ev.allClear, rect.width, rect, metrics.cell);
      showComboWord(`ALL CLEAR! +${ev.allClear}`);
    } else if (ev.lines >= 2) {
      SND.combo(ev.lines);
      triggerShake(true);
      buzz(ev.lines >= 4 ? [40, 30, 40, 30, 90] : ev.lines >= 3 ? [40, 30, 70] : 50);
      const [fx, fy] = brokenCenter();
      spawnComboBorder(ev.lines, rect, ev.rows, ev.cols, metrics.cell);
      spawnScreenRing(fx, fy, '#FFD257', rect.width * (ev.lines >= 3 ? 0.56 : 0.38), 0.48);
      spawnFloatText(fx, fy, `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`, '#FEF08A', 1.15);
      showComboWord(`${lineName(ev.lines)}! +${ev.pointsGained}`);
    } else if (ev.lines === 1) {
      const isMilestone = b.combo === 3 || b.combo === 5 || b.combo === 8 || b.combo === 12;
      if (isMilestone) SND.callout(b.combo);
      else SND.clear(1, b.combo);
      buzz(18);
      const [fx, fy] = brokenCenter();
      if (b.combo >= 3) {
        spawnScreenRing(fx, fy, '#5EEAD4', rect.width * 0.28, 0.36);
        showComboWord(`Streak ×${b.combo}!`);
      }
      spawnFloatText(fx, fy, `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`, '#FEF08A', 1.05);
    } else if (ev.streakLost) {
      SND.lost();
    } else if (ev.streakDimmed) {
      SND.dim();
    }

    if (ev.rerollChargedNow) {
      showComboWord('Piece Re-Roll Ready!');
      tipOnce('reroll_ready', 'Your Re-Roll icon is charged! Tap the glowing arrows on any tray piece to swap just that piece.');
    }

    if (ev.warmupCleared) {
      tipOnce('haul_intro', 'Nice clear! Everything you mine fills your Mine Cart. Tap the cart anytime to check your haul.');
    }

    if (ev.potionsExpired.length) {
      SND.wore();
      ev.potionsExpired.forEach((k) => showToast(`${MATS[k].name} wore off.`, 2200));
    }

    if (ev.protectionSaved) {
      SND.saved();
      buzz([30, 40, 30]);
      if (ev.protLine) {
        spawnLineSweep(ev.protLine.isRow ? [ev.protLine.idx] : [], ev.protLine.isRow ? [] : [ev.protLine.idx], metrics.cell);
      }
      spawnProtectionShield(cx, cy, rect.width);
      showToast('Potion of Protection shattered the fullest line and dealt fresh pieces!', 3600);
    }

    syncAllBoardUI();
    triggerSlotDropIn(slotIdx);

    if (ev.reachedThreeStars) {
      SND.mined();
      buzz([30, 40, 70]);
      shownScore = b.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') {
          startWheelOut(() => openResultDialog());
        }
      }, G.settings.reduce ? 220 : (ev.specials.length ? 1200 : 280));
    } else if (ev.caveIn) {
      SND.caveIn();
      setTimeout(() => {
        if (G.board && G.board.over && G.screen === 'board') showCaveInOverlay();
      }, G.settings.reduce ? 120 : 420);
    }
  }

  function handleDrinkPotion(slotIdx) {
    const res = drinkPotion(slotIdx);
    if (!res.ok) {
      if (res.reason === 'already_active') showToast(`${MATS[res.m].name} is already active.`);
      return;
    }
    SND.potion();
    buzz(25);
    const M = MATS[res.m];
    showComboWord(`${M.name}!`);
    if (res.m === 'sight') {
      tipOnce('sight_tip', 'Potion of Sight active! Both Next and Then are now revealed.');
    }
    syncAllBoardUI();
  }

  function handleEquipDrop(slotIdx, m, target) {
    if (!target) {
      if (m === 'drill') showToast('Drop the Star Drill near a board edge to mine a full row or column.');
      return;
    }
    const ev = useEquipment(slotIdx, target);
    if (!ev) return;
    if (ev.empty) {
      showToast(ev.msg);
      return;
    }

    if (ev.lines > 0) spawnLineSweep(ev.rows, ev.cols, metrics.cell);
    ev.broken.forEach(({ r, c, m: mat }) => spawnBlockShatter(r, c, mat, metrics.cell, 11));
    const specialCells = new Set(ev.specials.map((sp) => `${sp.r},${sp.c}`));
    ev.haul.filter((h) => !specialCells.has(`${h.r},${h.c}`)).slice(0, 18).forEach(({ r, c, m: mat, res }, idx) => {
      const [sx, sy] = cellCenterScreen(r, c);
      spawnOreArc(res, mat, sx, sy, idx * 0.038, () => {
        cartBounceT = 1;
        renderMineCartCanvas();
      });
    });

    const rect = boardCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    if (ev.prisms > 0) SND.prism();
    else if (ev.gems > 0) SND.gem();

    if (m === 'blast') {
      SND.blastBoom();
      triggerShake(true);
      buzz([30, 30, 70]);
      ev.blasts.forEach(({ r, c }) => {
        const [bx, by] = cellCenterScreen(r, c);
        spawnBlastWave(bx, by, metrics.cell);
      });
    } else if (m === 'drill') {
      SND.drill();
      buzz(35);
    } else if (m === 'sledgehammer') {
      SND.sledge();
      triggerShake(true);
      buzz([40, 30, 60]);
      if (ev.lines >= 2) showComboWord(`${lineName(ev.lines)}!`);
    } else if (m === 'extractor') {
      SND.prism();
      buzz(35);
    }

    if (ev.specials.length) {
      playSpecialReveal(ev.specials);
    }

    if (ev.allClear > 0) {
      SND.allClear();
      spawnAllClearWave(cx, cy, ev.allClear, rect.width);
    }

    if (ev.protectionSaved) {
      SND.saved();
      buzz([30, 40, 30]);
      if (ev.protLine) {
        spawnLineSweep(ev.protLine.isRow ? [ev.protLine.idx] : [], ev.protLine.isRow ? [] : [ev.protLine.idx], metrics.cell);
      }
      spawnProtectionShield(cx, cy, rect.width);
      showToast('Potion of Protection shattered the fullest line and dealt fresh pieces!', 3600);
    }

    syncAllBoardUI();

    if (ev.reachedThreeStars) {
      SND.mined();
      shownScore = G.board.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') {
          startWheelOut(() => openResultDialog());
        }
      }, G.settings.reduce ? 220 : (ev.specials.length ? 1200 : 240));
    } else if (ev.caveIn) {
      SND.caveIn();
      setTimeout(() => {
        if (G.board && G.board.over && G.screen === 'board') showCaveInOverlay();
      }, G.settings.reduce ? 120 : 380);
    }
  }

  // ---- Top Row Buttons, Exit Doorway, Pause Plaque, Results, Cave-In ----
  document.getElementById('pauseBtn').addEventListener('click', openPauseDialog);

  document.getElementById('hintBtn').addEventListener('click', async () => {
    if (!G.board || G.board.over || G.board.reached) return;
    const cost = nextHintCost();
    if (!cost) {
      showToast('All 3 hints used on this board.', 2200);
      return;
    }
    if ((G.bank.coal || 0) < cost) {
      showToast(`Hint needs ${cost} coal (you have ${G.bank.coal || 0} at Camp).`, 2400);
      return;
    }
    const ok = await nav.ask(
      `Use a hint for ${cost} coal?`,
      `You have ${(G.bank.coal || 0).toLocaleString()} coal. The best placement will glow on the board.`,
      'Use Hint',
      'Cancel'
    );
    if (!ok) return;
    const h = computeHint();
    if (!h) return;
    SND.hint();
    activeHint = h;
    syncAllBoardUI(['coal']);
    clearTimeout(hintTimer);
    hintTimer = setTimeout(clearHint, 4500);
  });

  document.getElementById('guideBtn').addEventListener('click', () => nav.openGuide('Play'));

  document.getElementById('cartBar')?.addEventListener('click', async () => {
    const b = G.board;
    if (!b || b.over || b.reached || wheelOutActive) return;
    const stars = starsFromScore(b.score, b.def.starAt);
    if (stars < 1) {
      SND.noStar();
      showToast(`Earn ${b.def.starAt[0].toLocaleString()} pts for 1★ to leave with your haul.`, 2400);
      return;
    }
    clearThenWhisper();
    clearArmedEquip();
    setHaulPopOpen(false);
    setBackpackOpen(false);
    shownScore = b.score;
    updateMineCartUI();
    const ok = await nav.ask(
      'Done here?',
      `Leave with ${stars} star${stars > 1 ? 's' : ''} and everything you mined on this board.`,
      'Yes',
      'No'
    );
    if (!ok) return;
    if (triggerCartExit()) {
      SND.mined();
      openResultDialog();
    }
  });

  function openPauseDialog() {
    const b = G.board;
    if (!b || G.screen !== 'board') return;
    clearToast();
    clearThenWhisper();
    clearArmedEquip();
    setBackpackOpen(false);
    setHaulPopOpen(false);
    const dlg = document.getElementById('pauseDialog');
    const tagEl = document.getElementById('pTag');
    tagEl.textContent = b.def.tag;
    tagEl.style.backgroundColor = b.def.palette.badgeBg;
    document.getElementById('pLayer').textContent = b.def.zoneName;
    const diffLabel = b.diff === 'challenging' ? 'Challenging' : 'Casual';
    document.getElementById('pSub').textContent = `Board ${b.def.j + 1} of 8 · ${diffLabel} · ${b.moves} placement${b.moves === 1 ? '' : 's'} · ${b.score.toLocaleString()} pts`;
    const stars = starsFromScore(b.score, b.def.starAt);
    const nextEl = document.getElementById('pNextStar');
    if (b.def.starAt.length && stars < 3) {
      nextEl.textContent = `Next star (${stars + 1}★) at ${b.def.starAt[stars].toLocaleString()} pts`;
    } else {
      nextEl.textContent = '3★ reached!';
    }
    const blocksEl = document.getElementById('pBoardBlocks');
    if (blocksEl) {
      const mats = [
        b.def.rock,
        ...(b.def.base?.log ? ['log'] : []),
        ...(b.def.ores || []),
        ...Object.keys(b.def.gems || {}),
      ];
      blocksEl.innerHTML = mats.map((m) =>
        `<span class="pause-block-chip"><img src="${spriteUrl(m)}" alt="" class="pix">${MATS[m]?.name || m}</span>`
      ).join('');
    }
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.pause-card')?.focus({ preventScroll: true });
  }

  document.getElementById('resumeBtn').addEventListener('click', () => {
    document.getElementById('pauseDialog').close();
  });
  document.getElementById('pauseMapBtn').addEventListener('click', () => {
    document.getElementById('pauseDialog').close();
    nav.openMap();
  });
  document.getElementById('pauseRestartBtn').addEventListener('click', async () => {
    document.getElementById('pauseDialog').close();
    const ok = await nav.ask(
      'Restart this board?',
      'Points and unbanked haul in your Mine Cart will start over from zero.',
      'Restart',
      'Cancel'
    );
    if (ok && G.board) {
      enterBoard(G.board.idx, true);
    }
  });
  document.getElementById('pauseSettingsBtn').addEventListener('click', () => {
    document.getElementById('pauseDialog').close();
    nav.openSettings();
  });

  function projectedCampReady(b, stars, prevStars) {
    const projBank = { ...G.bank };
    Object.entries(b.hand || {}).forEach(([k, v]) => { projBank[k] = (projBank[k] || 0) + (v || 0); });
    const affordProj = (cost) => Object.entries(cost || {}).every(([k, v]) => (projBank[k] || 0) >= v);
    const doneProj = (idx) => idx === b.idx || isDone(idx);
    const nextTier = (G.run.tool || 0) + 1;
    if (nextTier < TOOLS.length && doneProj(Z_START[nextTier] - 1) && affordProj(toolCost(nextTier))) return true;
    if (!G.run.prismKey && doneProj(CORE_IDX - 1) && affordProj(PRISM_KEY.cost)) return true;
    const wk = G.run.wk || {};
    if (!wk.bench && affordProj(WORKSHOP.bench.cost)) return true;
    if (!wk.table && affordProj(WORKSHOP.table.cost)) return true;
    const projStars = runStarsEarned() + Math.max(0, stars - prevStars);
    if (!wk.belt2 && projStars >= WORKSHOP.belt2.stars) return true;
    if (wk.belt2 && !wk.belt3 && projStars >= WORKSHOP.belt3.stars) return true;
    return false;
  }

  function openResultDialog() {
    const b = G.board;
    if (!b) return;
    clearToast();
    clearThenWhisper();
    setBackpackOpen(false);
    setHaulPopOpen(false);
    const dlg = document.getElementById('resultDialog');
    const at = b.def.starAt;
    const stars = starsFromScore(b.score, at);
    document.getElementById('resKicker').textContent = stars >= 3 ? 'BOARD MASTERED' : 'CAVE MINED';
    document.getElementById('resTitle').textContent = `${b.score.toLocaleString()} points`;

    document.getElementById('resStarsVisual').innerHTML = [1, 2, 3].map((n) =>
      `<img src="${spriteUrl('hud_star')}" alt="" class="pix${n <= stars ? '' : ' off'}">`
    ).join('');

    const prevStars = (G.run.stars || {})[b.idx] || 0;
    const keptNote = prevStars > stars ? ` Your previous ${prevStars}★ record stays saved on the Map.` : '';
    document.getElementById('resBody').textContent = `${b.moves} placement${b.moves === 1 ? '' : 's'} on ${b.def.tag}. Your stars and mined haul are banked.${keptNote}`;

    document.getElementById('resThresholds').innerHTML = at.map((val, idx) =>
      `<div class="res-th${b.score >= val ? ' got' : ''}"><strong>${'★'.repeat(idx + 1)}</strong><span>${val.toLocaleString()}</span></div>`
    ).join('');

    const bonusEl = document.getElementById('resBonus');
    if (bonusEl) {
      const clearBonus = 150 + 100 * zoneOfIdx(b.idx);
      const sb = starBonus(stars, b.def.target);
      bonusEl.textContent = `Clear +${clearBonus.toLocaleString()}${sb > 0 ? ` · Star Bonus +${sb.toLocaleString()}` : ''}`;
    }

    const haulEntries = STASH_KEYS.filter((k) => (b.hand[k] || 0) > 0).map((k) => [k, b.hand[k]]);
    const haulEl = document.getElementById('resHaul');
    if (haulEntries.length) {
      haulEl.hidden = false;
      haulEl.innerHTML = haulEntries.map(([k, v]) =>
        `<span class="res-haul-item"><img src="${spriteUrl(k)}" alt="" class="pix">+${v} ${DROPS[k][0]}</span>`
      ).join('');
    } else {
      haulEl.hidden = true;
    }

    // Contextual primary CTA (saves 3 taps per board!)
    const primaryBtn = document.getElementById('resPrimaryBtn');
    const mapBtn = document.getElementById('resMapBtn');
    const nextIdx = b.idx + 1;
    if (projectedCampReady(b, stars, prevStars)) {
      resultAction = { type: 'craft', nextIdx: zoneOfIdx(b.idx) };
      if (primaryBtn) primaryBtn.textContent = 'Visit Camp Forge!';
      if (mapBtn) mapBtn.hidden = false;
    } else if (nextIdx === CORE_IDX && G.run.prismKey) {
      resultAction = { type: 'core', nextIdx: CORE_IDX };
      if (primaryBtn) primaryBtn.textContent = 'Enter Ancient Core';
      if (mapBtn) mapBtn.hidden = false;
    } else if (nextIdx < CORE_IDX && (jOfIdx(nextIdx) > 0 || (G.run.tool || 0) >= toolNeeded(zoneOfIdx(nextIdx)))) {
      resultAction = { type: 'next', nextIdx };
      if (primaryBtn) primaryBtn.textContent = `Next: ${boardTag(nextIdx)}`;
      if (mapBtn) mapBtn.hidden = false;
    } else {
      resultAction = { type: 'map', nextIdx: b.idx };
      if (primaryBtn) primaryBtn.textContent = 'Return to Map';
      if (mapBtn) mapBtn.hidden = true;
    }

    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.result-card')?.focus({ preventScroll: true });
  }

  document.getElementById('resPrimaryBtn')?.addEventListener('click', () => {
    document.getElementById('resultDialog').close();
    const act = resultAction;
    const res = bankCurrentBoard();
    if (act.type === 'craft') nav.openCraft(zoneOfIdx(res?.idx ?? act.nextIdx));
    else if (act.type === 'core') nav.openCore();
    else if (act.type === 'next' && act.nextIdx >= 0) nav.playBoard(act.nextIdx, true);
    else nav.openMap({ justDone: res?.idx });
  });

  document.getElementById('resMapBtn')?.addEventListener('click', () => {
    document.getElementById('resultDialog').close();
    const res = bankCurrentBoard();
    nav.openMap({ justDone: res?.idx });
  });

  function showCaveInOverlay() {
    const b = G.board;
    if (!b) return;
    clearThenWhisper();
    const ov = document.getElementById('caveInOverlay');
    document.getElementById('caveInWhy').textContent = `No space left after ${b.moves} placement${b.moves === 1 ? '' : 's'}.`;
    document.getElementById('caveInScore').textContent = `${b.score.toLocaleString()} pts`;
    const canDodge = canLuckyDodge(b);
    document.getElementById('caveInNote').textContent = canDodge
      ? 'Unbanked haul in your cart will spill unless you use Lucky Dodge.'
      : 'Unbanked haul from this attempt was lost. Your Camp stash and belt remain safe.';
    const dodgeBtn = document.getElementById('luckyDodgeBtn');
    const retryBtn = document.getElementById('caveInRetryBtn');
    dodgeBtn.hidden = !canDodge;
    if (retryBtn) {
      retryBtn.classList.toggle('px-btn-gold', !canDodge);
      retryBtn.classList.toggle('px-btn', canDodge);
    }
    if (canDodge) {
      const give = Object.values(b.hand || {}).reduce((a, v) => a + Math.floor((v || 0) / 2), 0);
      const fee = Math.max(1, give);
      document.getElementById('luckyDodgeSub').textContent = `Trade ${fee} haul ore to undo last move & deal fresh pieces`;
    }
    ov.hidden = false;
  }

  document.getElementById('luckyDodgeBtn').addEventListener('click', () => {
    if (!useLuckyDodge()) return;
    document.getElementById('caveInOverlay').hidden = true;
    SND.saved();
    shownScore = G.board.score;
    syncAllBoardUI();
    showComboWord('Lucky Dodge!');
  });

  document.getElementById('caveInRetryBtn').addEventListener('click', () => {
    document.getElementById('caveInOverlay').hidden = true;
    if (G.board) enterBoard(G.board.idx, true);
  });

  document.getElementById('caveInMapBtn').addEventListener('click', () => {
    document.getElementById('caveInOverlay').hidden = true;
    abandonBoard();
    nav.openMap();
  });

  // ---- Render Loop (Delta-Time Frame-Rate Independent) ----
  function tick(now) {
    if (G.screen !== 'board') {
      rafId = 0;
      const ctx = fxCanvas.getContext('2d');
      ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      return;
    }
    const dt = lastFrameTime ? Math.max(0, Math.min(0.05, (now - lastFrameTime) / 1000)) : 1 / 60;
    lastFrameTime = now;

    if (G.board) {
      if (drag.isDragging()) drag.tickGhost(now);
      let needCartRedraw = false;
      if (G.settings.reduce) {
        if (shownScore !== G.board.score) {
          shownScore = G.board.score;
          needCartRedraw = true;
        }
        if (cartBounceT !== 0) {
          cartBounceT = 0;
          needCartRedraw = true;
        }
        if (starPopT !== 0) {
          starPopT = 0;
          starPopIdx = -1;
          needCartRedraw = true;
        }
      } else {
        if (shownScore < G.board.score) {
          const diff = G.board.score - shownScore;
          shownScore = Math.min(G.board.score, shownScore + Math.max(12, Math.ceil(diff * Math.min(1, dt * 14))));
          needCartRedraw = true;
        } else if (shownScore > G.board.score) {
          shownScore = G.board.score;
          needCartRedraw = true;
        }
        if (cartBounceT > 0) {
          cartBounceT = Math.max(0, cartBounceT - dt * 5);
          needCartRedraw = true;
        }
        if (starPopT > 0) {
          starPopT = Math.max(0, starPopT - dt * 2.8);
          if (starPopT === 0) starPopIdx = -1;
          needCartRedraw = true;
        }
        if (wheelOutActive) {
          wheelOutT = Math.min(1, wheelOutT + dt / 0.48);
          if (wheelOutT >= 1) {
            wheelOutActive = false;
            const cb = wheelOutDoneCb;
            wheelOutDoneCb = null;
            if (cb) cb();
          }
        }
      }
      if (needCartRedraw) {
        updateTopMidPill();
        updateMineCartUI();
      }
      renderBoardFrame(boardCanvas, now, dt, { ...dragOverlay, hint: activeHint });
    }
    drawOverlayFx(fxCanvas, metrics.dpr, dt);
    rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (!rafId) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function relayout() {
    if (G.screen !== 'board' || !G.board) return;
    sizeBoardCanvas(boardCanvas);
    renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
    renderMineCartCanvas();
  }

  window.addEventListener('resize', relayout);
  const boardLayoutEl = document.getElementById('boardLayout');
  if (boardLayoutEl && typeof ResizeObserver === 'function') {
    layoutObserver = new ResizeObserver(() => relayout());
    layoutObserver.observe(boardLayoutEl);
  }

  function enterBoard(idx, forceFresh = false) {
    drag.cancel();
    clearHint();
    clearThenWhisper();
    clearEffects();
    armedEquipSlot = -1;
    wheelOutActive = false;
    wheelOutT = 0;
    wheelOutDoneCb = null;
    starPopIdx = -1;
    starPopT = 0;
    setBackpackOpen(false);
    setHaulPopOpen(false);
    document.getElementById('caveInOverlay').hidden = true;
    document.getElementById('specialRevealOverlay').hidden = true;
    if (forceFresh || !G.board || G.board.idx !== idx) {
      startBoard(idx);
    }
    shownScore = G.board.score;
    lastCartStars = -1;
    nav.showScreen('board');
    sizeBoardCanvas(boardCanvas);
    syncAllBoardUI();
    showBoardIntroBanner();
    ensureLoop();

    if (G.board.reached && !G.board.decided) {
      setTimeout(() => openResultDialog(), 250);
    } else if (G.board.over) {
      showCaveInOverlay();
    }
  }

  function resumeCurrentBoard() {
    if (!G.board) return;
    drag.cancel();
    clearHint();
    clearThenWhisper();
    clearEffects();
    armedEquipSlot = -1;
    wheelOutActive = false;
    wheelOutT = 0;
    wheelOutDoneCb = null;
    starPopIdx = -1;
    starPopT = 0;
    setBackpackOpen(false);
    setHaulPopOpen(false);
    document.getElementById('caveInOverlay').hidden = !G.board.over;
    document.getElementById('specialRevealOverlay').hidden = true;
    shownScore = G.board.score;
    lastCartStars = -1;
    nav.showScreen('board');
    sizeBoardCanvas(boardCanvas);
    syncAllBoardUI();
    ensureLoop();

    if (G.board.reached && !G.board.decided) {
      setTimeout(() => openResultDialog(), 250);
    } else if (G.board.over) {
      showCaveInOverlay();
    }
  }

  return {
    enterBoard,
    resumeCurrentBoard,
    relayout,
    syncAllBoardUI,
    snapScore: () => { if (G.board) { shownScore = G.board.score; updateMineCartUI(); } },
    openPauseDialog,
    handlePiecePlace,
    handleEquipDrop,
    handleDrinkPotion,
    setBackpackOpen,
    setHaulPopOpen,
    playSpecialReveal,
    drag,
  };
}
