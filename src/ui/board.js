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
  BELT_MAX, DROPS, GEM_KEYS, MATS, REROLL_STREAK, STASH_KEYS,
  lineName, starsFromScore,
} from '../data.js';
import { spriteImg, spriteUrl } from '../assets.js';
import {
  G, abandonBoard, bankCurrentBoard, beltCap, canLuckyDodge, computeHint,
  drinkPotion, nextHintCost, placePiece, startBoard, triggerCartExit,
  useBankedReroll, useEquipment, useLuckyDodge,
} from '../state.js';
import { SND, buzz, blip } from '../audio.js';
import {
  clearEffects, drawOverlayFx, setCartTargetProvider, spawnAllClearWave,
  spawnBlastWave, spawnBlockShatter, spawnFloatText, spawnLineSweep,
  spawnOreArc, spawnPlaceSettle, spawnProtectionShield, spawnScreenRing, triggerShake,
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

// Pre-plotted interior cavity slots inside hud_cart (in 32x32 sprite coordinates, row 10 = front lip!)
// Slots fill from bottom cavity up to an overflowing pyramid at high haul counts; rarest items always take the top slots!
const CART_MOUND_SLOTS = [
  // Layer 0 (visible even on very first mined resource, tucked snugly behind row-10 lip!)
  { cx: 16.5, cy: 9.0,  sz: 14 },
  { cx: 11.2, cy: 9.8,  sz: 13 },
  { cx: 21.8, cy: 9.8,  sz: 13 },
  // Layer 1 (medium haul rising gently above back rim)
  { cx: 13.0, cy: 6.4,  sz: 14 },
  { cx: 20.2, cy: 6.4,  sz: 14 },
  { cx: 16.5, cy: 4.8,  sz: 15 },
  // Layer 2 (rich 2★–3★ overflowing treasure mound!)
  { cx: 11.4, cy: 3.0,  sz: 15 },
  { cx: 21.4, cy: 3.0,  sz: 15 },
  { cx: 16.5, cy: 1.4,  sz: 16 },
  { cx: 16.5, cy: -1.6, sz: 17 },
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
  let liveCartPos = { x: 80, y: 40, W: 373, H: 102 };

  const isDialogOpen = () => !!document.querySelector('dialog[open]');

  // Aim all flying mined ores/branches/gems & open-chest loot straight into the live Mine Cart cavity!
  setCartTargetProvider(() => {
    const cv = document.getElementById('cartCanvas');
    if (!cv) return null;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [r.left + liveCartPos.x, r.top + liveCartPos.y];
  });

  function setBackpackOpen(open) {
    backpackOpen = !!open;
    if (backpackOpen) {
      clearToast();
      document.getElementById('boardBanner')?.classList.remove('show');
    }
    const drawer = document.getElementById('backpackDrawer');
    const btn = document.getElementById('backpackBtn');
    if (drawer) drawer.hidden = !backpackOpen;
    if (btn) {
      btn.classList.toggle('drawer-open', backpackOpen);
      btn.setAttribute('aria-expanded', String(backpackOpen));
    }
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
  });

  const drag = createDragManager({
    boardCanvas,
    ghostCanvas,
    isBlocked: () => G.screen !== 'board' || isDialogOpen() || !G.board || G.board.over || G.board.reached,
    onStateChange: (next) => {
      dragOverlay = next;
      renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
    },
    onPieceDrop: (slotIdx, r0, c0) => handlePiecePlace(slotIdx, r0, c0),
    onEquipDrop: (slotIdx, m, target) => handleEquipDrop(slotIdx, m, target),
  });

  // Wire tray slot pointerdown listeners (ignore taps on the corner Re-Roll icon!)
  document.querySelectorAll('#pieceTray .tray-slot').forEach((slotEl) => {
    const idx = Number(slotEl.dataset.slot);
    slotEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.slot-reroll')) return;
      if (activeHint) clearHint();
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
    setBackpackOpen(false);
    setHaulPopOpen(!haulPopOpen);
  });
  document.getElementById('cartHaulClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setHaulPopOpen(false);
  });

  // Tap block on board for quick plain-English field note
  boardCanvas.addEventListener('click', (e) => {
    if (drag.isDragging() || !G.board || G.board.over) return;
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
    el.classList.add('show');
    clearTimeout(boardBannerTimer);
    boardBannerTimer = setTimeout(() => el.classList.remove('show'), G.settings.reduce ? 1100 : 1900);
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

  // ---- Row 5: 3-Layer Cart Sandwich + Smooth Contiguous Tight-Curve Receding Exit Track + Upright Stars ----
  function renderMineCartCanvas() {
    const b = G.board;
    const wrap = document.getElementById('cartTrack');
    const cv = document.getElementById('cartCanvas');
    const hitBtn = document.getElementById('cartHitBtn');
    const exitBtn = document.getElementById('exitDoor');
    if (!b || !wrap || !cv) return;

    const at = b.def.starAt;
    const stars = starsFromScore(shownScore, at);
    const dpr = metrics.dpr || Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const W = cv.parentElement?.clientWidth || 373;
    const H = cv.parentElement?.clientHeight || 96;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // 1) Calm, clean cavern floor backdrop (zero brick clutter!)
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#262C35');
    bg.addColorStop(0.49, '#2F3642');
    bg.addColorStop(0.50, '#342E28');
    bg.addColorStop(0.75, '#2A2520');
    bg.addColorStop(0.76, '#221E1A');
    bg.addColorStop(1, '#1B1815');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 2) Timber Mine Exit Doorway (back-right wall with UPWARD ^ arrow!)
    const exitW = 48, exitH = 52;
    const exitX = W - 54;
    const exitY = 5;
    if (stars >= 1) {
      const glow = ctx.createRadialGradient(exitX + 24, exitY + 28, 4, exitX + 24, exitY + 28, 36);
      glow.addColorStop(0, 'rgba(255, 210, 87, 0.54)');
      glow.addColorStop(1, 'rgba(255, 210, 87, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(exitX - 18, 0, 74, H);
    }
    const exitSpr = spriteImg('hud_exit');
    if (exitSpr) ctx.drawImage(exitSpr, exitX, exitY, exitW, exitH);

    // Dark recessed tunnel threshold inside doorway so curved receding track enters cleanly!
    const portalCenterX = exitX + 24;
    const portalFarY = exitY + exitH - 13;
    ctx.fillStyle = '#18110B';
    ctx.fillRect(exitX + 12, portalFarY - 2, 24, 13);

    // 3) Smooth, Tighter-Radius, Contiguous (Zero-Gap!) Receding Perspective Track
    //    Runs straight horizontally, then executes a crisp smooth tight curve turning BACKWARD & tapering smaller/narrower into the cave doorway!
    const trackStartX = 8;
    const curveStartX = W - 76; // tighter curve radius right before the cave door!
    const railBackY = Math.round(H * 0.56);
    const railFrontY = Math.round(H * 0.65);

    const sampleRail = (t, which) => {
      if (t <= 0.76) {
        const u = t / 0.76;
        return {
          x: trackStartX + (curveStartX - trackStartX) * u,
          y: which === 'back' ? railBackY : railFrontY,
          scale: 1,
        };
      }
      const u = (t - 0.76) / 0.24;
      // Smooth tight cubic/quadratic bend into the doorway, tapering gauge from 8.5px down to 4px (farther away!)
      const x0 = curveStartX;
      const y0 = which === 'back' ? railBackY : railFrontY;
      // Inner/outer rails converge gently into the doorway interior (perspective foreshortening!)
      const x2 = which === 'back' ? (portalCenterX - 3.2) : (portalCenterX + 3.2);
      const y2 = portalFarY;
      const x1 = which === 'back' ? (portalCenterX - 7.5) : (portalCenterX + 4.5);
      const y1 = y0;
      const inv = 1 - u;
      return {
        x: inv * inv * x0 + 2 * inv * u * x1 + u * u * x2,
        y: inv * inv * y0 + 2 * inv * u * y1 + u * u * y2,
        scale: 1 - 0.52 * u, // track gets visibly smaller/farther away as it enters the cave door!
      };
    };

    // Subtle earthen railbed shadow along straight + tight curve
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20, 15, 11, 0.42)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let i = 0; i <= 44; i++) {
      const pb = sampleRail(i / 44, 'back');
      const pf = sampleRail(i / 44, 'front');
      const mx = (pb.x + pf.x) / 2, my = (pb.y + pf.y) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();
    ctx.restore();

    // Wooden sleepers (ties) tapering smoothly smaller as they recede into the cave doorway!
    const numTies = 28;
    for (let i = 0; i <= numTies; i++) {
      const t = i / numTies;
      const pb = sampleRail(t, 'back');
      const pf = sampleRail(t, 'front');
      const sc = pb.scale;
      const dx = pf.x - pb.x;
      const dy = pf.y - pb.y;
      const pad = 0.24;
      ctx.save();
      ctx.lineCap = 'butt';
      // Dark outline
      ctx.strokeStyle = '#23160C';
      ctx.lineWidth = Math.max(2.2, 5.2 * sc);
      ctx.beginPath();
      ctx.moveTo(pb.x - dx * pad, pb.y - dy * pad);
      ctx.lineTo(pf.x + dx * pad, pf.y + dy * pad);
      ctx.stroke();
      // Warm timber fill
      ctx.strokeStyle = '#6C4728';
      ctx.lineWidth = Math.max(1.2, 3.2 * sc);
      ctx.beginPath();
      ctx.moveTo(pb.x - dx * (pad * 0.7), pb.y - dy * (pad * 0.7));
      ctx.lineTo(pf.x + dx * (pad * 0.7), pf.y + dy * (pad * 0.7));
      ctx.stroke();
      ctx.restore();
    }

    // CONTIGUOUS, GAP-FREE STEEL RAILS tapering smoothly thinner as they recede into the cave doorway!
    const drawContiguousRail = (which, baseCol, hiCol, thickness) => {
      const segs = 48;
      for (let i = 0; i < segs; i++) {
        const p0 = sampleRail(i / segs, which);
        const p1 = sampleRail((i + 1) / segs, which);
        const sc = (p0.scale + p1.scale) * 0.5;
        ctx.save();
        ctx.lineCap = 'round';
        // Crisp dark lower shadow edge
        ctx.strokeStyle = '#1B2028';
        ctx.lineWidth = Math.max(1.8, (thickness + 1.4) * sc);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + 0.8 * sc);
        ctx.lineTo(p1.x, p1.y + 0.8 * sc);
        ctx.stroke();
        // Steel body
        ctx.strokeStyle = baseCol;
        ctx.lineWidth = Math.max(1.2, thickness * sc);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        // Bright steel top gleam
        ctx.strokeStyle = hiCol;
        ctx.lineWidth = Math.max(0.7, 1.0 * sc);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y - 0.6 * sc);
        ctx.lineTo(p1.x, p1.y - 0.6 * sc);
        ctx.stroke();
        ctx.restore();
      }
    };
    drawContiguousRail('back', '#576172', '#A7B4C8', 2.0);
    drawContiguousRail('front', '#5B6678', '#DCE6F5', 2.5);

    // Re-stamp upper timber doorway lintel so the receding rails visibly enter UNDER the archway!
    if (exitSpr) {
      const lintelH = Math.round(exitSpr.naturalHeight * 0.44);
      ctx.drawImage(exitSpr, 0, 0, exitSpr.naturalWidth, lintelH, exitX, exitY, exitW, Math.round(exitH * 0.44));
    }

    // 4) Mine Cart position smoothly mapped to star thresholds (starts cleanly at left when score === 0!)
    const starXs = [
      Math.round(trackStartX + (curveStartX - trackStartX) * 0.36),
      Math.round(trackStartX + (curveStartX - trackStartX) * 0.65),
      Math.round(trackStartX + (curveStartX - trackStartX) * 0.92),
    ];
    const s0 = at[0] || 1;
    const s1 = at[1] || s0 + 1;
    const s2 = at[2] || s1 + 1;
    const startX = trackStartX + 26;
    let cartCenterX;
    if (shownScore <= 0) {
      cartCenterX = startX;
    } else if (shownScore <= s0) {
      cartCenterX = startX + (shownScore / s0) * (starXs[0] - startX);
    } else if (shownScore <= s1) {
      cartCenterX = starXs[0] + ((shownScore - s0) / Math.max(1, s1 - s0)) * (starXs[1] - starXs[0]);
    } else {
      cartCenterX = starXs[1] + Math.min(1, (shownScore - s1) / Math.max(1, s2 - s1)) * (starXs[2] - starXs[1]);
    }

    const bounceOff = cartBounceT > 0 ? Math.sin(cartBounceT * Math.PI) * 3 : 0;
    const cartSize = 52;
    const cartX = Math.round(cartCenterX - cartSize / 2);
    const cartY = Math.round(railFrontY - cartSize * 0.85 - bounceOff);
    liveCartPos = { x: cartCenterX, y: cartY + cartSize * 0.32, W, H };

    // Wheel shadow on steel rails
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath();
    ctx.ellipse(cartCenterX, railFrontY + 2, 18, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3-LAYER CART SANDWICH:
    // Layer 1: hud_cart_back (back wall + dark interior cavity)
    const cartBack = spriteImg('hud_cart_back');
    const cartFront = spriteImg('hud_cart_front');
    if (cartBack) ctx.drawImage(cartBack, cartX, cartY, cartSize, cartSize);

    // Layer 2: Clipped Dynamic Rarity-Sorted Haul Pile (strictly inside left/right walls & behind front lip!)
    const pile = buildCartPileSprites(b.hand);
    if (pile.length) {
      const scale = cartSize / 32;
      const clipLeft = cartX + 6 * scale;
      const clipRight = cartX + 27 * scale;
      const clipBottom = cartY + 14.5 * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clipLeft, 0, clipRight - clipLeft, clipBottom);
      ctx.clip();
      for (const it of pile) {
        if (!it.img) continue;
        const px = Math.round(cartX + it.cx * scale - it.sz / 2);
        const py = Math.round(cartY + it.cy * scale - it.sz / 2);
        ctx.drawImage(it.img, px, py, it.sz, it.sz);
      }
      ctx.restore();
    }

    // Layer 3: hud_cart_front (pixel-perfect foreground wooden rim, iron bands & wheels!)
    if (cartFront) ctx.drawImage(cartFront, cartX, cartY, cartSize, cartSize);
    else if (spriteImg('hud_cart')) ctx.drawImage(spriteImg('hud_cart'), cartX, cartY, cartSize, cartSize);

    // 5) Foreground Standing Stars ALWAYS UPRIGHT in front of track (clean separation below wheels!)
    const starSpr = spriteImg('hud_star');
    const starBaseY = H - 7;
    starXs.forEach((sx, idx) => {
      const earned = (idx + 1) <= stars;
      ctx.fillStyle = 'rgba(0,0,0,0.50)';
      ctx.beginPath();
      ctx.ellipse(sx, starBaseY + 1, 7.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();

      if (earned) {
        const sg = ctx.createRadialGradient(sx, starBaseY - 8, 1, sx, starBaseY - 8, 13);
        sg.addColorStop(0, 'rgba(255, 210, 87, 0.56)');
        sg.addColorStop(1, 'rgba(255, 210, 87, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(sx - 14, starBaseY - 22, 28, 24);
        if (starSpr) ctx.drawImage(starSpr, sx - 10, starBaseY - 19, 20, 20);
      } else {
        ctx.save();
        ctx.filter = 'grayscale(1) brightness(0.55)';
        ctx.globalAlpha = 0.84;
        if (starSpr) ctx.drawImage(starSpr, sx - 10, starBaseY - 19, 20, 20);
        ctx.restore();
      }
    });

    // Position the two distinct touch targets cleanly (Cart tap vs Exit Doorway tap!)
    if (hitBtn) {
      hitBtn.style.left = `${Math.max(0, Math.round(cartCenterX - 30))}px`;
      hitBtn.style.top = `${Math.max(0, cartY - 4)}px`;
      hitBtn.style.width = '60px';
      hitBtn.style.height = '58px';
    }
    if (exitBtn) {
      exitBtn.style.left = `${exitX - 4}px`;
      exitBtn.style.top = `${exitY}px`;
      exitBtn.style.width = `${exitW + 8}px`;
      exitBtn.style.height = `${exitH + 10}px`;
    }
  }

  function renderCartHaulPop() {
    const b = G.board;
    const pop = document.getElementById('cartHaulPop');
    const itemsEl = document.getElementById('cartHaulItems');
    const caret = document.getElementById('cartHaulCaret');
    if (!b || !pop || !itemsEl) return;

    const entries = STASH_KEYS.filter((k) => (b.hand[k] || 0) > 0).map((k) => [k, b.hand[k]]);
    if (!entries.length) {
      itemsEl.className = 'haul-items empty';
      itemsEl.innerHTML = '<span class="haul-empty">Mine lines to fill your cart!</span>';
    } else {
      itemsEl.className = 'haul-items';
      itemsEl.innerHTML = entries.map(([k, v]) =>
        `<span class="haul-chip" title="${DROPS[k][0]}"><img src="${spriteUrl(k)}" alt="${DROPS[k][0]}" class="pix">${v}</span>`
      ).join('');
    }

    // Center cleanly above the live cart in the open gap between Then (?) and Backpack (never overlapping either border!)
    const W = liveCartPos.W || 373;
    const popW = 172;
    pop.style.width = `${popW}px`;
    const leftEdgeClear = 122; // right edge of Then (?) + 8px breathing room
    const rightEdgeClear = W - 70; // left edge of Rugged Backpack - 10px breathing room
    const minCenter = leftEdgeClear + popW / 2;
    const maxCenter = rightEdgeClear - popW / 2;
    const safeCenter = minCenter <= maxCenter
      ? Math.max(minCenter, Math.min(maxCenter, liveCartPos.x))
      : Math.max(popW / 2 + 6, Math.min(W - popW / 2 - 6, liveCartPos.x));
    pop.style.left = `${safeCenter.toFixed(1)}px`;
    if (caret) {
      const popLeft = safeCenter - popW / 2;
      const cx = Math.max(16, Math.min(popW - 16, liveCartPos.x - popLeft));
      caret.style.left = `${cx.toFixed(1)}px`;
    }
  }

  function updateMineCartUI() {
    const b = G.board;
    if (!b) return;
    const at = b.def.starAt;
    const track = document.getElementById('cartTrack');
    const exitBtn = document.getElementById('exitDoor');
    if (!track || !at.length) return;

    const stars = starsFromScore(shownScore, at);
    if (stars !== lastCartStars) {
      lastCartStars = stars;
      if (stars >= 1 && stars < 3 && b.moves > 0 && !b.over && !b.reached && !haulPopOpen && !backpackOpen) {
        document.getElementById('boardBanner')?.classList.remove('show');
        tipOnce('cart_exit', '1★ earned! Tap the glowing exit doorway anytime to bank your cart, or keep digging.');
      }
    }

    const canExit = stars >= 1 && !b.over && !b.reached;
    track.classList.toggle('exit-ready', canExit);
    track.classList.toggle('three-stars', stars >= 3);
    if (exitBtn) {
      exitBtn.classList.toggle('ready', canExit);
      exitBtn.disabled = !canExit;
      exitBtn.title = canExit
        ? `Wheel out with ${stars}★ and bank your haul`
        : `Earn ${at[0].toLocaleString()} pts for 1★ to open the exit doorway`;
    }
    renderMineCartCanvas();
    if (haulPopOpen) renderCartHaulPop();
  }

  // ---- Row 2: Fixed 11-Slot Static Camp Resource Strip (NO +x green deltas; dark silhouettes for 0!) ----
  function updateResourceStrip(bumped = []) {
    const oresEl = document.getElementById('rsOres');
    const gemsEl = document.getElementById('rsGems');
    const divEl = document.getElementById('rsDiv');
    if (!oresEl || !gemsEl) return;

    const makeChips = (keys) => keys.map((k) => {
      const bankVal = G.bank[k] || 0;
      const isZero = bankVal === 0;
      const bumpCls = bumped.includes(k) ? ' bump' : '';
      const prismStyle = k === 'prismore' && !isZero ? ' style="color:#E9D5FF"' : '';
      return `<div class="rs-item${isZero ? ' zero' : ''}${bumpCls}" data-k="${k}" title="${DROPS[k][0]} at Camp: ${bankVal}">`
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

  // ---- Row 4 & 6: Rugged Backpack Drawer + Per-Piece Corner Streak Re-Roll Buttons ----
  function updateBeltUI() {
    const b = G.board;
    const box = document.getElementById('boardBeltSlots');
    const badge = document.getElementById('backpackBadge');
    const cap = beltCap();

    let itemCount = 0;
    for (let i = 0; i < cap; i++) if (G.belt[i]) itemCount++;
    if (badge) {
      badge.textContent = String(itemCount);
      badge.hidden = itemCount === 0;
    }

    if (box) {
      box.innerHTML = '';
      for (let i = 0; i < BELT_MAX; i++) {
        if (i >= cap) {
          const locked = document.createElement('button');
          locked.type = 'button';
          locked.className = 'belt-pouch-locked';
          locked.setAttribute('aria-label', `Locked Backpack Slot ${i + 1}`);
          locked.title = 'Unlock more slots at Camp Forge on the Map';
          locked.innerHTML = PIXEL_LOCK_SVG;
          locked.onclick = () => showToast('Visit Camp on the Map to unlock extra slots with stars.');
          box.append(locked);
          continue;
        }
        const m = G.belt[i];
        if (!m) {
          const empty = document.createElement('div');
          empty.className = 'belt-pouch empty';
          empty.setAttribute('aria-label', `Empty backpack slot ${i + 1}`);
          box.append(empty);
          continue;
        }
        const M = MATS[m];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'belt-pouch';
        btn.dataset.slot = String(i);
        btn.dataset.mat = m;
        btn.title = `${M.name} — ${M.kind === 'potion' ? 'Tap to drink' : 'Drag onto the board'}`;
        btn.setAttribute('aria-label', `${M.name}${M.kind === 'potion' ? ', tap to drink' : ', drag onto the board'}`);
        btn.innerHTML = `<img src="${spriteUrl(m)}" alt="" class="pix">`;

        if (M.kind === 'potion') {
          btn.addEventListener('click', () => {
            setBackpackOpen(false);
            handleDrinkPotion(i);
          });
        } else {
          btn.addEventListener('pointerdown', (e) => {
            setBackpackOpen(false);
            drag.startEquipDrag(e, m, i);
          });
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
      `<span class="pot-pill" data-potion="${k}"><img src="${spriteUrl(k)}" alt="" class="pix">${labels[k]} · ${left}</span>`
    ).join('');
  }

  function updateHintButton() {
    const btn = document.getElementById('hintBtn');
    const b = G.board;
    if (!btn || !b) return;
    const cost = nextHintCost();
    const can = !!cost && (G.bank.coal || 0) >= cost && !b.over && !b.reached;
    btn.disabled = !can;
    btn.title = cost ? `Hint (${cost} coal)` : 'No hints left on this board';
  }

  function updateWarmupUI() {
    const pill = document.getElementById('warmupPill');
    if (pill) pill.hidden = !(G.board?.warmup?.active);
  }

  function syncAllBoardUI(bumped = []) {
    applyLayerTheme();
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
          <img src="${spriteUrl(resKey)}" alt="" class="pix sr-loot-main">
          ${count >= 2 ? `<img src="${spriteUrl(resKey)}" alt="" class="pix sr-loot-sub">` : ''}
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
          blip(920 + i * 55, 0.055, 'sine', 0.032);
        }, { liftY: 54, startSize: 38, endSize: 20, spreadX: spread, dur: 0.62 });
      }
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
    setBackpackOpen(false);
    setHaulPopOpen(false);
    const ev = placePiece(slotIdx, r0, c0);
    if (!ev) return;

    SND.place();
    const b = G.board;
    spawnPlaceSettle(ev.placed.p.cells, r0, c0, metrics.cell);
    if (ev.lines > 0) spawnLineSweep(ev.rows, ev.cols, metrics.cell);

    // Boosted shatter debris & individual ore/branch arcs originating directly from cleared cells -> Mine Cart!
    const debrisCount = ev.lines >= 3 ? 16 : ev.lines === 2 ? 13 : 10;
    ev.broken.forEach(({ r, c, m }) => spawnBlockShatter(r, c, m, metrics.cell, debrisCount));

    // Only arc regular cleared-line haul here; specials launch their exact loot count from the center-stage reveal!
    const specialCells = new Set(ev.specials.map((sp) => `${sp.r},${sp.c}`));
    ev.haul.filter((h) => !specialCells.has(`${h.r},${h.c}`)).slice(0, 18).forEach(({ r, c, m, res }, idx) => {
      const [sx, sy] = cellCenterScreen(r, c);
      spawnOreArc(res, m, sx, sy, idx * 0.038, () => {
        cartBounceT = 1;
        renderMineCartCanvas();
        blip(880 + Math.random() * 260, 0.05, 'sine', 0.03);
      });
    });

    const rect = boardCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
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
      buzz([35, 30, 75]);
      spawnAllClearWave(cx, cy, ev.allClear, rect.width);
      showComboWord(`ALL CLEAR! +${ev.allClear}`);
    } else if (ev.lines >= 2) {
      SND.combo(ev.lines);
      triggerShake(true);
      buzz(ev.lines >= 3 ? [30, 25, 65] : [25, 20, 45]);
      const [fx, fy] = brokenCenter();
      spawnScreenRing(fx, fy, '#FFD257', rect.width * (ev.lines >= 3 ? 0.56 : 0.38), 0.48);
      spawnFloatText(fx, fy, `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`, '#FEF08A', 1.15);
      showComboWord(`${lineName(ev.lines)}! +${ev.pointsGained}`);
    } else if (ev.lines === 1) {
      SND.clear(1, b.combo);
      const [fx, fy] = brokenCenter();
      if (b.combo >= 3) {
        SND.callout(b.combo);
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
      tipOnce('haul_intro', 'Nice clear! Everything you mine fills your Mine Cart below. Tap the cart anytime to check your haul.');
    }

    if (ev.potionsExpired.length) {
      SND.wore();
      ev.potionsExpired.forEach((k) => showToast(`${MATS[k].name} wore off.`, 2200));
    }

    if (ev.protectionSaved) {
      SND.saved();
      buzz([30, 40, 30]);
      spawnProtectionShield(cx, cy, rect.width);
      showToast('Potion of Protection undid the cave-in and dealt fresh pieces!', 3600);
    }

    syncAllBoardUI();

    if (ev.reachedThreeStars) {
      SND.mined();
      buzz([30, 40, 70]);
      shownScore = b.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') {
          openResultDialog();
        }
      }, G.settings.reduce ? 220 : (ev.specials.length ? 1300 : 560));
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
      spawnProtectionShield(cx, cy, rect.width);
      showToast('Potion of Protection undid the cave-in and dealt fresh pieces!', 3600);
    }

    syncAllBoardUI();

    if (ev.reachedThreeStars) {
      SND.mined();
      shownScore = G.board.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') openResultDialog();
      }, G.settings.reduce ? 220 : (ev.specials.length ? 1300 : 480));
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
    const cost = nextHintCost();
    if (!cost || !G.board || G.board.over || G.board.reached) return;
    if ((G.bank.coal || 0) < cost) {
      showToast(`A hint costs ${cost} coal.`);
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

  document.getElementById('exitDoor').addEventListener('click', async () => {
    const b = G.board;
    if (!b || b.over || b.reached) return;
    const stars = starsFromScore(b.score, b.def.starAt);
    if (stars < 1) return;
    setHaulPopOpen(false);
    setBackpackOpen(false);
    shownScore = b.score;
    updateMineCartUI();
    const ok = await nav.ask(
      `Wheel out with ${stars}★?`,
      'Bank your stars and every ore, gem, and branch in your Mine Cart, then return to the Map.',
      'Wheel Out',
      'Keep Digging'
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

  function openResultDialog() {
    const b = G.board;
    if (!b) return;
    clearToast();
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

    if (!dlg.open) dlg.showModal();
  }

  document.getElementById('resContinueBtn').addEventListener('click', () => {
    document.getElementById('resultDialog').close();
    const res = bankCurrentBoard();
    nav.openMap({ justDone: res?.idx });
  });

  function showCaveInOverlay() {
    const b = G.board;
    if (!b) return;
    const ov = document.getElementById('caveInOverlay');
    document.getElementById('caveInWhy').textContent = `No space left after ${b.moves} placement${b.moves === 1 ? '' : 's'}.`;
    document.getElementById('caveInScore').textContent = `${b.score.toLocaleString()} pts`;
    const canDodge = canLuckyDodge(b);
    document.getElementById('caveInNote').textContent = canDodge
      ? 'Unbanked haul in your cart will spill unless you use Lucky Dodge.'
      : 'Unbanked haul from this attempt was lost. Your Camp stash and backpack remain safe.';
    const dodgeBtn = document.getElementById('luckyDodgeBtn');
    dodgeBtn.hidden = !canDodge;
    if (canDodge) {
      const give = Object.values(b.hand || {}).reduce((a, v) => a + Math.floor((v || 0) / 2), 0);
      document.getElementById('luckyDodgeSub').textContent = give > 0
        ? `Trade ${give} haul ore to undo last move & deal fresh pieces`
        : 'Undo last move & deal fresh pieces';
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
      let needCartRedraw = false;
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
      if (needCartRedraw) updateMineCartUI();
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

  function enterBoard(idx, forceFresh = false) {
    drag.cancel();
    clearHint();
    clearEffects();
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
    clearEffects();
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
