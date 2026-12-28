// Board screen controller: HUD, belt, Mine Cart, tray, results and cave-in, plus the render loop.
// Rules and saving live in state.js. By the time anything here animates, the move is already saved.

import {
  BELT_MAX, CORE_IDX, DROPS, GEM_KEYS, MATS, PRISM_KEY, RECIPES, ROTATE_STREAK,
  STASH_KEYS, TOOLS, WORKSHOP, ZONES, Z_START, jOfIdx, lineName,
  modifierFor, starsFromScore, toolCost, toolNeeded, zoneOfIdx,
} from '../data.js';
import { spriteKeyFor } from '../assets.js';
import {
  G, abandonBoard, bankCurrentBoard, piecesLeft, startDaily, beltCap, canLuckyDodge, canPayRotate, canRotate, computeHint, hintCost, rotateCost,
  carveBoard, drinkPotion, hintState, isDone, moveChunk, placePiece, rotatePiece, runStarsEarned, startBoard,
  triggerCartExit, turnsIntoItself, useEquipment, useLuckyDodge,
} from '../state.js';
import { dailyPlan, dayLabel, oreName } from '../daily.js';
import { fossilById } from '../fossils.js';
import { SND, buzz, soundAt } from '../audio.js';
import { analytics } from '../analytics.js';
import {
  GEM_POP_S, act, breakTime, clearEffects, crackTime, cue, drawOverlayFx, effectsActive, kick, setCartTargetProvider,
  shake, spawnAllClearWave, spawnBlastWave, spawnBlockBreak, spawnComboBorder, spawnFloatText,
  spawnLineSweep, spawnOreArc, spawnSparks, spawnPlaceSettle, spawnProtectionShield, spawnScreenRing, stepEffects,
} from './effects.js';
import { playGear } from './gear.js';
import {
  STORE_GEMS, STORE_ORES, metrics, pic, renderBoardFrame, renderNextBay, renderTray, setTrayBlock, sizeBoardCanvas,
  starRow, storeItemsHtml,
} from './render.js';
import { BEAM, CART, boardScene, cartSpot, lampScene, lampSpots, lampY, paintCart, paintFlame, tunnelScene } from './px/board.js';
import { picUrl, room } from './px/engine.js';
import { RAY_FRAMES, paintDusk, paintResultStars, rays } from './px/cards.js';
import { SLAB_H, SLAB_W, paintSlab, pieceSpot } from './px/fossils.js';
import { boardLayout, fitCanvas, put, setUnit } from './px/view.js';
import { redress } from './px/skins.js';
import { createDragManager } from './drag.js';
import { clearToast, showToast, tipOnce } from './onboarding.js';

const IDLE_FRAME_MS = 100;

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
  let reveal = null; // a chest or fossil on its way or on show: { waiting: [things to do afterwards], finish }
  let rayTimer = 0;
  let hintTimer = 0;
  let hintWaitShown = 0; // seconds on the Hint button
  let activeHint = null;
  let dragOverlay = { hiddenSlot: -1, piecePreview: null, equipAim: null };
  let lastCartStars = 0;
  let cartInFlight = 0; // ore still on its way, so the cart fills as pieces land
  let wheelOutActive = false;
  let wheelOutT = 0;
  let wheelOutDoneCb = null;
  let resultAction = { type: 'map', nextIdx: -1 };
  let dropTimers = [0, 0, 0];
  let boardTapStart = null;
  let dirty = true;
  let lastDraw = 0;
  let z = null; // where everything is, in art pixels
  let stage = '';
  let flowTimers = [];
  let sticky = null; // Sticky Fingers at work: { slotIdx, chunks }. The bag is only used up once a chunk has moved
  let gearBusy = false; // a tool is going off: hands off the board until it has

  const isDialogOpen = () => !!document.querySelector('dialog[open]');

  // Timed steps of the current board's animations. All cancelled when the board changes.
  function later(fn, ms) {
    flowTimers.push(setTimeout(() => { if (G.screen === 'board') fn(); }, ms));
  }

  setCartTargetProvider(() => {
    const cartEl = document.querySelector('#cartBar .cart');
    if (!cartEl) return null;
    const r = cartEl.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [r.left + r.width / 2, r.top + r.height * 0.3];
  });

  // ---- One small card for "what is this?": belt items and the Mine Cart ----
  const cardEl = document.getElementById('boardCard');
  let cardAnchor = null;

  function closeCard() {
    if (cardEl.hidden) return;
    cardEl.hidden = true;
    cardAnchor?.setAttribute('aria-expanded', 'false');
    cardAnchor = null;
  }

  // Opens above the thing that was tapped, or below it when there is no room, so it never covers it. Tapping it again, anywhere else, or Escape closes it.
  function openCard(anchor, { kind, title, body, foot = '', action = null }) {
    const again = cardAnchor === anchor;
    closeCard();
    if (again) return;
    clearToast();
    clearThenWhisper();
    document.getElementById('boardBanner')?.classList.remove('show');
    cardEl.dataset.kind = kind;
    cardEl.setAttribute('aria-label', title);
    cardEl.innerHTML = `
      <div class="bc-head"><strong class="${kind === 'cart' ? 'lbl' : 'sign-t'}">${title}</strong>
        <button type="button" class="card-x" aria-label="Close"><i class="ic ic-close" aria-hidden="true"></i></button></div>
      <div class="bc-body">${body}</div>
      ${foot ? `<p class="bc-foot">${foot}</p>` : ''}
      ${action ? `<button type="button" class="px-btn-gold btn-md bc-act${action.plain ? ' plain' : ''}"${action.disabled ? ' disabled' : ''}>${action.label}</button>` : ''}
      <span class="caret" data-skin="down" aria-hidden="true"></span>`;
    cardEl.querySelector('.card-x').onclick = closeCard;
    if (action) cardEl.querySelector('.bc-act').onclick = () => { closeCard(); action.run(); };
    cardEl.hidden = false;
    cardAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    const host = document.getElementById('screenBoard').getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const w = cardEl.offsetWidth;
    const h = cardEl.offsetHeight;
    const mid = a.left - host.left + (kind === 'cart' ? cartCenterX(a) : a.width / 2);
    const gap = 9 * z.u;
    const left = Math.max(10, Math.min(host.width - w - 10, mid - w / 2));
    cardEl.style.left = `${Math.round(left)}px`;
    const above = a.top - host.top - h - gap;
    const below = above < 10;
    cardEl.classList.toggle('below', below);
    cardEl.style.top = `${Math.round(below ? a.bottom - host.top + gap : above)}px`;
    const caret = cardEl.querySelector('.caret');
    caret.dataset.skin = below ? 'up' : 'down';
    caret.style.left = `${Math.round(Math.max(18 * z.u, Math.min(w - 18 * z.u, mid - left)))}px`;
  }

  function cartCenterX(barRect) {
    const c = document.querySelector('#cartBar .cart')?.getBoundingClientRect();
    return c ? c.left + c.width / 2 - barRect.left : barRect.width / 2;
  }

  function openItemCard(slotIdx) {
    const m = G.belt[slotIdx];
    const b = G.board;
    const anchor = document.querySelector(`#boardBeltSlots [data-slot="${slotIdx}"]`);
    if (!m || !anchor || !b || b.over || b.reached || wheelOutActive || gearBusy) return;
    const M = MATS[m];
    const isPotion = M.kind === 'potion';
    const left = G.potions[m] || 0;
    openCard(anchor, {
      kind: 'item',
      title: M.name,
      body: `<div class="bc-item">${pic(m, 64)}<div><p>${RECIPES.find((rc) => rc.m === m)?.desc || ''}</p>${isPotion ? '' : '<p class="dim-t">Drag it onto the board to use it.</p>'}</div></div>`,
      action: isPotion
        ? { label: left > 0 ? 'Already working' : 'Drink!', disabled: left > 0, run: () => handleDrinkPotion(slotIdx) }
        : null,
    });
    analytics.track('item_card', { m });
  }

  // What was mined: one row of pictures and numbers. Names are there for screen readers and on hover
  function haulChips(hand, plus = '') {
    return STASH_KEYS.filter((k) => (hand?.[k] || 0) > 0)
      .map((k) => `<span class="haul-item" role="img" aria-label="${hand[k]} ${DROPS[k][0]}" title="${DROPS[k][0]}">${pic(k, 20)}<b>${plus}${hand[k]}</b></span>`)
      .join('');
  }

  function openCartCard() {
    const b = G.board;
    if (!b || b.over || b.reached || wheelOutActive || gearBusy) return;
    const chips = haulChips(b.hand);
    const stars = starsFromScore(b.score, b.def.starAt);
    openCard(document.getElementById('cartBar'), {
      kind: 'cart',
      title: 'In your cart',
      body: chips
        ? `<div class="haul">${chips}</div>`
        : '<p>Nothing yet. Clear a line to mine what is in it.</p>',
      foot: b.daily ? (b.daily.practice ? 'This is only practice, so it stays here.' : 'This goes to camp when the dig is over.') : stars < 1
        ? `Reach ${b.def.starAt[0].toLocaleString()} points for your first star to take it to camp.`
        : 'If the mine caves in, this cart and these stars are lost.',
      action: b.daily || stars < 1 ? null : { label: `Head to camp <span class="star-inset" role="img" aria-label="with ${stars} star${stars > 1 ? 's' : ''}">${starRow(stars)}</span>`, plain: true, run: leaveWithCart },
    });
    analytics.track('cart_opened', { stars, haul_n: Object.values(b.hand || {}).reduce((x, v) => x + v, 0) });
  }

  function leaveWithCart() {
    if (!triggerCartExit()) return;
    clearThenWhisper();
    shownScore = G.board.score;
    updateMineCartUI();
    SND.mined();
    startWheelOut(() => openResultDialog());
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
    if (!cardEl.hidden && !e.target.closest('#boardCard') && !cardAnchor?.contains(e.target)) closeCard();
    if (!e.target.closest('#thenPieceWrap') && !e.target.closest('#thenWhisper')) {
      clearThenWhisper();
    }
  });

  function startWheelOut(onDone) {
    if (wheelOutActive) return;
    if (G.settings.reduce) {
      onDone?.();
      return;
    }
    wheelOutActive = true;
    wheelOutT = 0;
    wheelOutDoneCb = onDone || null;
    document.getElementById('cartBar')?.classList.add('leaving');
    SND.cartRoll();
  }

  const drag = createDragManager({
    boardCanvas,
    ghostCanvas,
    isBlocked: () => G.screen !== 'board' || isDialogOpen() || !G.board || G.board.over || G.board.reached || wheelOutActive || gearBusy || !!reveal,
    onStateChange: (next) => {
      dragOverlay = next;
      dirty = true;
      if (next.equipAim) closeCard();
      renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
    },
    onPieceDrop: (slotIdx, r0, c0) => handlePiecePlace(slotIdx, r0, c0),
    onChunkDrop: (chunk, r0, c0) => dropChunk(chunk, r0, c0),
    onPieceMiss: () => {
      SND.nudge();
      if (G.board?.warmup?.active) showToast('Almost! Try the glowing gap.', 2200);
    },
    onEquipDrop: (slotIdx, m, target) => handleEquipDrop(slotIdx, m, target),
    onEquipTap: (slotIdx) => (sticky?.slotIdx === slotIdx ? endSticky() : openItemCard(slotIdx)),
  });

  // Wire tray slot pointerdown listeners (ignore taps on the corner Rotate button)
  document.querySelectorAll('#pieceTray .tray-slot').forEach((slotEl) => {
    const idx = Number(slotEl.dataset.slot);
    slotEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.slot-rotate')) return;
      if (activeHint) clearHint();
      closeCard();
      endSticky();
      const warm = G.board?.warmup;
      if (warm?.active && warm.slot !== idx) {
        SND.nudge();
        showToast('Drag the glowing piece into the glowing gap.', 2200);
        return;
      }
      drag.startPieceDrag(e, idx);
    });
  });

  // Turn one tray piece 90 degrees clockwise
  document.querySelectorAll('#pieceTray .slot-rotate').forEach((btn) => {
    const idx = Number(btn.dataset.rotateSlot);
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = G.board;
      const p = b?.pieces[idx];
      if (!p || b.over || b.reached || wheelOutActive || gearBusy) return;
      if (turnsIntoItself(p)) {
        showToast('Turning this piece would change nothing.', 2000);
        return;
      }
      if (!canPayRotate(b)) {
        showToast(`Clear lines to charge Rotate, or save up ${rotateCost()} points above your last star.`, 2800);
        return;
      }
      if (!canRotate(idx)) {
        SND.nudge();
        showToast('Turned that way, nothing would fit. Try another piece.', 2400);
        return;
      }
      if (b.rerollReady) { turnPiece(idx); return; }
      openCard(btn, {
        kind: 'pay',
        title: 'Rotate now?',
        body: '<p>It is free once clearing lines has filled the arrow.</p>',
        action: { label: `Pay ${rotateCost()} points`, run: () => turnPiece(idx) },
      });
    });
  });

  function turnPiece(idx) {
    const done = rotatePiece(idx);
    if (!done) return;
    clearHint();
    SND.rotate();
    buzz(20);
    syncAllBoardUI();
    spinPiece(idx);
    if (done.cost) showSpent(done.cost);
  }

  // Points leave the score, and the cart rolls back to match
  function showSpent(n) {
    const r = document.getElementById('topBoardScore').getBoundingClientRect();
    spawnFloatText(r.left + r.width / 2, r.top - 4, `-${n}`, '#F2A65A', 1);
  }

  function spinPiece(slotIdx) {
    const cv = document.querySelector(`#pieceTray .tray-slot[data-slot="${slotIdx}"] canvas.piece`);
    if (!cv || G.settings.reduce || !cv.animate) return;
    cv.animate(
      [{ transform: 'rotate(-90deg)' }, { transform: 'rotate(6deg)', offset: 0.78 }, { transform: 'rotate(0deg)' }],
      { duration: 260, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' }
    );
  }

  // Wire "?" Mystery Then preview tap
  document.getElementById('thenPieceWrap')?.addEventListener('click', (e) => {
    if (e.target.closest('#thenMysteryBtn')) {
      e.stopPropagation();
      showThenWhisper();
    }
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
    showToast(`${DROPS[k][0]}: ${bankVal} at camp${inCart ? `, ${inCart} in the cart` : ''}${need ? `. Next tools need ${need}` : ''}`, 2400);
  });

  // Quick tap (<10px) on the board names the block
  boardCanvas.addEventListener('pointerdown', (e) => {
    if (sticky) {
      const at = drag.boardCellAt(e.clientX, e.clientY);
      const chunk = at && sticky.chunks.find((p) => p.cells.some(([r, c]) => p.r0 + r === at.r && p.c0 + c === at.c));
      if (chunk) { SND.puffGrab(); drag.startChunkDrag(e, chunk); }
      return;
    }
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
    const at = drag.boardCellAt(e.clientX, e.clientY);
    if (!at) return;
    const { r, c } = at;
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
    if (G.screen !== 'board' || reveal) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      if (!cardEl.hidden) {
        closeCard();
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
      nav.toggleSound();
    } else if (key === '1' || key === '2' || key === '3') {
      const slot = Number(key) - 1;
      if (slot < beltCap()) openItemCard(slot);
    }
  });

  // big: 0 for a word, 1 for a triple, 2 for a quad and up
  function showComboWord(text, big = 0) {
    const el = document.getElementById('comboBanner');
    if (!el) return;
    el.classList.remove('show');
    void el.offsetWidth;
    el.textContent = text;
    el.dataset.big = String(big);
    el.classList.add('show');
    clearTimeout(comboBannerTimer);
    comboBannerTimer = setTimeout(() => el.classList.remove('show'), 1150);
  }

  function showBoardIntroBanner() {
    const b = G.board;
    const el = document.getElementById('boardBanner');
    if (!b || !el) return;
    if (b.warmup?.active) { el.classList.remove('show'); return; }
    document.getElementById('bbTag').textContent = b.daily ? dayLabel(b.day) : `Board ${b.def.j + 1} of 8${b.def.ironRich ? ' · Iron-rich' : ''}`;
    document.getElementById('bbName').textContent = b.def.zoneName;
    document.getElementById('bbSub').textContent = b.daily ? `Perfect: ${dailyPlan(b.day).blocks} blocks and ${dailyPlan(b.day).oreN} ${oreName(b.day)}` : `${b.def.target.toLocaleString()} points for your first star`;
    const flavorEl = document.getElementById('bbFlavor');
    if (flavorEl) {
      const mod = modifierFor(b.day);
      const line = b.daily ? (b.daily.rival != null ? `Your friend dug ${b.daily.rival.toLocaleString()}` : '') : b.def.j === 0
        ? (ZONES[b.def.zone]?.note || '')
        : (mod ? `${mod.name} active today!` : '');
      flavorEl.textContent = line;
      flavorEl.hidden = !line;
    }
    el.classList.add('show');
    clearTimeout(boardBannerTimer);
    boardBannerTimer = setTimeout(() => el.classList.remove('show'), G.settings.reduce ? 1100 : 2100);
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

  // The load grows with the stars: loose pieces, a mound by the second star, a heap by the third.
  // What is in it is what has been mined and has already landed
  function renderMineCartCanvas() {
    const cv = document.querySelector('#cartBar .cart');
    const at = G.board?.def.starAt || [];
    const hand = G.board?.hand || {};
    const kinds = STASH_KEYS.filter((k) => (hand[k] || 0) > 0).sort((a, c) => hand[c] - hand[a]);
    const total = kinds.reduce((a, k) => a + hand[k], 0) - cartInFlight;
    const got = starsFromScore(shownScore, at), from = got ? at[got - 1] : 0;
    const way = got >= 3 ? 3 : got + (at.length ? (shownScore - from) / (at[got] - from) : 0);
    const pieces = way < 1 ? 1 + 4 * way : way < 2 ? 5 + 5 * (way - 1) : 10 + 5 * (way - 2);
    const fill = total > 0 ? Math.round(pieces) / 15 : 0;
    const id = `${kinds}/${fill}`;
    if (cv.dataset.id === id) return;
    cv.dataset.id = id;
    paintCart(cv, kinds.map(spriteKeyFor), fill);
  }

  // Send mined ore from its block to the cart. `delayOf` says when each block breaks.
  function flyHaulToCart(haul, skip, delayOf, rest = 0) {
    const list = haul.filter((h) => !skip.has(`${h.r},${h.c}`));
    const isGem = (h) => GEM_KEYS.includes(h.res) || h.res === 'prismore';
    const ordered = [...list.filter(isGem), ...list.filter((h) => !isGem(h))].slice(0, 18);
    cartInFlight += ordered.length;
    ordered.forEach((h, i) => {
      const [sx, sy] = cellCenterScreen(h.r, h.c);
      const gem = isGem(h);
      spawnOreArc(h.res, h.m, sx, sy, delayOf(h) + i * 0.03, () => landInCart(i), gem
        ? { gemPop: true, startSize: metrics.cell * 0.86, popSize: metrics.cell * 0.9, endSize: 20 }
        : { startSize: metrics.cell * 0.72, rest });
    });
  }

  function landInCart(i = 0, rare = false) {
    cartInFlight = Math.max(0, cartInFlight - 1);
    renderMineCartCanvas();
    if (rare) SND.lootLand(i);
    else SND.cartLand();
    const cartEl = document.querySelector('#cartBar .cart');
    if (!cartEl || G.settings.reduce) return;
    cartEl.classList.remove('bump');
    void cartEl.offsetWidth;
    cartEl.classList.add('bump');
  }

  // Ore, gems and rare finds a tool or a line set free
  function mineShow(ev, delayOf, at, rest = 0) {
    const skip = new Set(ev.specials.map((sp) => `${sp.r},${sp.c}`));
    flyHaulToCart(ev.haul, skip, delayOf, rest);
    if (ev.prisms > 0) soundAt(at, SND.prism);
    else if (ev.gems > 0) soundAt(at, SND.gem);
  }

  // Crack and break every block a move mined; returns when the last of the show is over (ms).
  function playBreaks(ev) {
    const lines = Math.max(1, ev.lines), brk = ev.broken.length ? crackTime() : 0;
    const delayOf = ({ r, c }) => breakTime(r, c, ev.rows);
    ev.broken.forEach(({ r, c, m }) => spawnBlockBreak(r, c, m, G.board.def.rock, metrics.cell, delayOf({ r, c }), { power: Math.min(5, lines) }));
    mineShow(ev, delayOf, brk);
    if (brk) SND.crack(brk, lines);
    if (!ev.broken.length) return 0;
    return G.settings.reduce ? 260 : Math.round((brk + 0.75 + (ev.gems + ev.prisms > 0 ? GEM_POP_S : 0)) * 1000);
  }

  let cartCueTimer = 0;
  function updateMineCartUI() {
    const b = G.board;
    if (!b) return;
    const at = b.def.starAt || [];
    const track = document.getElementById('cartTrack');
    const bar = document.getElementById('cartBar');
    if (!track || !bar) return;
    bar.hidden = !at.length;
    if (!at.length) return;

    const k = starsFromScore(shownScore, at);
    const on = k >= 1 && !b.daily && !b.over && !b.reached && G.screen === 'board';
    bar.classList.toggle('on', on);
    bar.classList.toggle('off', !on);
    track.classList.toggle('exit-ready', on);
    track.classList.toggle('three-stars', k >= 3);

    // The cart rolls towards the gate, and is right under a star when it earns it
    bar.querySelector('.cart').style.left = `${Math.round(cartSpot(z.W, shownScore, at) - CART.w / 2) * z.u}px`;
    renderMineCartCanvas();

    const prevK = lastCartStars < 0 ? k : lastCartStars;
    if (k !== lastCartStars) {
      const gained = lastCartStars >= 0 && k > lastCartStars && b.moves > 0 && !b.over;
      lastCartStars = k;
      paintTunnel();
      if (gained) {
        SND.starGain(k);
        const host = document.getElementById('screenBoard').getBoundingClientRect();
        for (let i = prevK; i < k; i++) spawnScreenRing(host.left + lampSpots(z.W)[i] * z.u, host.top + (z.T + lampY(z.sr)) * z.u, '#FFD460', z.sr * 2.4 * z.u, 0.5);
      }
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
      bar.setAttribute('aria-label', on ? `Mine cart, ${k} star${k > 1 ? 's' : ''}. Open to see your haul or head to camp` : 'Mine cart. Open to see your haul');
      if (on && k === 1 && b.moves > 0) {
        document.getElementById('boardBanner')?.classList.remove('show');
        afterReveal(() => tipOnce('cart_exit', 'First star! Tap the cart to head to camp, or keep mining for more.'));
      }
    }
  }

  // ---- Location plate, score and streak ----
  function updateTopMidPill() {
    const b = G.board;
    if (!b) return;
    const left = b.daily ? piecesLeft(b) : 0;
    document.getElementById('topBoardTag').textContent = b.daily ? `${left} piece${left === 1 ? '' : 's'} left${b.daily.rival != null ? ` · Beat ${b.daily.rival.toLocaleString()}` : ''}` : `Board ${b.def.j + 1}`;
    document.getElementById('topLayerName').textContent = b.def.zoneName;

    document.getElementById('topBoardScore').textContent = Math.round(shownScore).toLocaleString();
    const at = b.def.starAt || [];
    const stars = starsFromScore(shownScore, at), marks = document.getElementById('starMarks');
    marks.setAttribute('aria-label', !at.length ? '' : stars < 3 ? `${stars} of 3 stars. Next at ${at[stars].toLocaleString()} points` : 'All 3 stars');
    [...marks.children].forEach((el, i) => {
      el.textContent = at.length ? at[i].toLocaleString() : '';
      el.className = i < stars ? 'got' : i === stars ? 'next' : '';
    });

    const streakEl = document.getElementById('topStreakChip');
    const n = b.combo || 0;
    const live = n >= 2 && !b.streakDim;
    document.getElementById('streakNum').textContent = `×${Math.max(1, n)}`;
    streakEl.classList.toggle('dim', !live);
    paintFlame(streakEl.querySelector('canvas'), live);
    streakEl.title = b.streakDim && n >= 2 ? 'Clear a line on the next move to keep your streak.'
      : live ? `Clear streak ×${n}` : 'Clear lines on moves in a row to build a streak.';
  }

  // ---- Everything stored at camp: a dash and a dark shape for what you have none of ----
  function updateResourceStrip(bumped = []) {
    const oresEl = document.getElementById('rsOres');
    const gemsEl = document.getElementById('rsGems');
    oresEl.innerHTML = storeItemsHtml(STORE_ORES, G.bank, bumped);
    gemsEl.innerHTML = storeItemsHtml(STORE_GEMS, G.bank, bumped);
  }

  // ---- Belt and Rotate buttons ----
  function updateBeltUI() {
    if (cardEl.dataset.kind === 'item') closeCard();
    const b = G.board;
    const box = document.getElementById('boardBeltSlots');
    const cap = beltCap();
    const lockThresholds = [0, 22, 52];

    if (box) {
      box.innerHTML = '';
      box.classList.toggle('at-camp', !!b?.daily);
      for (let i = 0; i < BELT_MAX; i++) {
        if (i >= cap) {
          const needStars = lockThresholds[i] || 22;
          const locked = document.createElement('button');
          locked.type = 'button';
          locked.className = 'belt-pouch locked';
          locked.setAttribute('aria-label', `Belt slot ${i + 1}, locked until ${needStars} stars`);
          locked.title = `Opens at camp with ${needStars} stars`;
          locked.innerHTML = `<span class="loop" data-loop="sewn"><span class="belt-lock-star">${pic('hud_star', 12)}${needStars}</span></span>`;
          locked.onclick = () => showToast(`This belt slot opens at camp once you have ${needStars} stars.`);
          box.append(locked);
          continue;
        }
        const m = G.belt[i];
        if (!m) {
          const empty = document.createElement('div');
          empty.className = 'belt-pouch empty';
          empty.setAttribute('aria-label', `Empty belt slot ${i + 1}`);
          empty.innerHTML = '<span class="loop" data-loop="empty"></span>';
          box.append(empty);
          continue;
        }
        const M = MATS[m];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'belt-pouch';
        btn.dataset.slot = String(i);
        btn.dataset.mat = m;
        btn.title = M.name;
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', M.kind === 'potion' ? M.name : `${M.name}. Drag onto the board to use`);
        btn.classList.toggle('in-use', sticky?.slotIdx === i);
        btn.innerHTML = `<span class="loop" data-loop="loaded">${pic(m, 28)}</span>`;

        if (b?.daily) {
          btn.addEventListener('click', () => showToast('Belts stay at camp for the daily dig, so everyone digs alike.'));
        } else if (M.kind === 'potion') {
          btn.addEventListener('click', () => openItemCard(i));
        } else {
          btn.addEventListener('pointerdown', (e) => { if (sticky && sticky.slotIdx !== i) endSticky(); drag.startEquipDrag(e, m, i); });
          btn.addEventListener('click', (e) => { if (e.detail === 0) openItemCard(i); }); // keyboard
        }
        box.append(btn);
      }
    }

    if (b) {
      const charge = Math.min(ROTATE_STREAK, b.rerollCharge || 0);
      const ready = !!b.rerollReady && !b.over && !b.reached, pay = canPayRotate(b) && !b.over && !b.reached;
      // New players meet Rotate once they have started charging it.
      const known = ready || charge > 0 || G.life.rotates > 0 || !!G.life.tips?.rotate_ready;
      document.getElementById('pieceTray').classList.toggle('no-rotate', !known);
      document.querySelectorAll('#pieceTray .slot-rotate').forEach((btn, idx) => {
        const p = b.pieces[idx];
        const turns = !!p && !turnsIntoItself(p), usable = ready && turns;
        btn.classList.toggle('ready', usable);
        btn.setAttribute('aria-disabled', String(!(pay && turns)));
        btn.setAttribute('aria-label', ready ? `Rotate piece ${idx + 1} clockwise` : `Rotate piece ${idx + 1} for ${rotateCost()} points. ${charge} of ${ROTATE_STREAK} charged`);
        btn.title = ready ? 'Rotate this piece' : `Rotate (${charge}/${ROTATE_STREAK} charged)`;
        const fill = btn.querySelector('.sr-fill');
        if (fill) fill.style.height = `calc(var(--u) * ${ready ? (usable ? 15 : 0) : Math.round((charge / ROTATE_STREAK) * 15)})`;
      });
    }
  }

  // Potions at work show on the belt with the moves they have left
  function updateActivePotionsUI() {
    const wrap = document.getElementById('activePotions');
    const active = G.board?.daily ? [] : Object.entries(G.potions).filter(([, left]) => left > 0);
    wrap.hidden = active.length === 0 && !sticky;
    wrap.innerHTML = (sticky ? `<span class="pot-pill">${pic('puffs', 16)}Move one chunk. Tap the bag to stop</span>` : '') + active.map(([k, left]) => {
      const note = k === 'rescue' ? `${MATS[k].name}: for this whole board` : `${MATS[k].name}: ${left} moves left`;
      return `<span class="pot-pill" data-potion="${k}" role="img" aria-label="${note}" title="${note}">${pic(k, 16)}${k === 'rescue' ? 'On' : left}</span>`;
    }).join('');
  }

  function updateHintButton() {
    const btn = document.getElementById('hintBtn');
    const b = G.board;
    if (!btn || !b) return;
    const { ready, wait = 0, cost } = hintState(b), say = ready ? (cost ? `Hint for ${cost} points` : 'Show the hint again') : wait ? 'Hint, not ready yet' : 'Hint';
    btn.setAttribute('aria-disabled', String(!ready));
    btn.classList.toggle('is-disabled', !ready);
    btn.setAttribute('aria-label', say);
    btn.title = say;
    document.getElementById('hintWait').textContent = wait || '';
    hintWaitShown = wait;
  }

  function updateWarmupUI() {
    const pill = document.getElementById('warmupPill');
    if (pill) pill.hidden = !(G.board?.warmup?.active);
  }

  function syncAllBoardUI(bumped = []) {
    dirty = true;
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

  // ---- Rare finds. The loot is already saved; this is only the unwrapping ----
  const isChest = (sp) => sp.m === 'treasure';

  // A move turned one up. Anything big that follows (points, the results, a cave-in) waits until it has been seen
  function announce(specials) {
    reveal?.finish?.();
    reveal = { waiting: reveal?.waiting || [], finish: null };
  }
  function afterReveal(fn) { if (reveal) reveal.waiting.push(fn); else fn(); }
  function endReveal() {
    const done = reveal?.waiting || [], next = reveal?.next || [];
    if (next.length) {
      reveal = { waiting: done, finish: null };
      playSpecialReveal(next);
      return;
    }
    reveal = null;
    clearInterval(rayTimer);
    document.getElementById('specialRevealOverlay').hidden = true;
    renderMineCartCanvas();
    done.forEach((fn) => fn());
  }

  function playSpecialReveal(specials) {
    if (!specials?.length) return;
    if (!reveal || reveal.finish) announce(specials);
    // One takes the stage, a chest if there is one. Fossils wait their turn; other chests from the same move fly along with its loot
    const sp = specials.find(isChest) || specials[0], others = specials.filter((o) => o !== sp && !o.fossil);
    reveal.next = specials.filter((o) => o !== sp && o.fossil);
    const chest = isChest(sp), reduce = !!G.settings.reduce;
    const resKey = sp.res || (chest ? 'iron' : 'bone'), count = Math.max(1, sp.n || 1);
    const ov = document.getElementById('specialRevealOverlay');
    ov.className = `special-reveal-ov ${chest ? 'is-chest' : 'is-fossil'}`;
    ov.innerHTML = `
      <strong id="srTitle" class="sr-title sign-t">${chest ? 'Buried treasure!' : 'Fossil found!'}</strong>
      <button type="button" class="sr-stage" id="srStage" aria-label="${chest ? 'Open the chest' : 'Chisel out the fossil'}">
        ${chest ? `<canvas class="sr-rays" width="210" height="210" aria-hidden="true"></canvas>
        <img id="srMainImg" src="${picUrl('icon_treasure', 96)}" alt="" class="pix sr-hero">
        <span id="srLootWrap" class="sr-loot-wrap" hidden>${pic(resKey, 32).repeat(Math.min(5, count))}</span>
        <img id="srFrontWall" src="${picUrl('icon_treasure_open_front', 96)}" alt="" class="pix sr-front-wall" hidden>`
    : `<canvas id="srSlab" class="px sr-slab" width="${SLAB_W}" height="${SLAB_H}" aria-hidden="true"></canvas>
        <img id="srTool" src="${picUrl(spriteKeyFor(`tool_${TOOLS[G.run.tool || 0].id}`), 32)}" alt="" class="pix p32 sr-tool">
        <span id="srLootWrap" hidden></span>`}
      </button>
      <span id="srSay" class="sr-say sr-gain"></span>
      <span id="srNote" class="sr-note" aria-live="polite"></span>`;
    ov.hidden = false;
    const stage = document.getElementById('srStage'), say = document.getElementById('srSay'), lootEl = document.getElementById('srLootWrap');

    // Everything in it lifts out and drops into the cart, once
    let sent = false;
    const send = () => {
      if (sent) return;
      sent = true;
      const r = stage.getBoundingClientRect(), sx = r.left + r.width / 2, sy = r.top + r.height * 0.4;
      lootEl.hidden = true;
      cartInFlight += count;
      for (let i = 0; i < count; i++) {
        spawnOreArc(resKey, resKey, sx + (Math.random() - 0.5) * 14, sy, i * 0.05, () => landInCart(i, true),
          { liftY: 54, startSize: 38, endSize: 20, spreadX: (i - (count - 1) / 2) * 18, dur: 0.62 });
      }
      others.forEach((o, j) => {
        const k = o.res || 'bone', n = Math.min(8, Math.max(1, o.n || 1)), [x, y] = cellCenterScreen(o.r, o.c);
        cartInFlight += n;
        for (let i = 0; i < n; i++) spawnOreArc(k, k, x, y, (j + 1) * 0.08 + i * 0.045, () => landInCart(i));
      });
    };
    reveal.finish = () => { send(); endReveal(); };
    const mine = reveal, step = (fn, ms) => later(() => { if (reveal === mine) fn(); }, ms);

    if (!chest) { chiselOut(sp, { ov, stage, say, count, step, send }); return; }

    // The chest drops in, light turns behind it, and it waits for you
    const ray = ov.querySelector('.sr-rays').getContext('2d');
    let frame = 0, ready = false, opened = false;
    const turn = () => { ray.clearRect(0, 0, 210, 210); ray.drawImage(rays(frame), 0, 0); frame = (frame + 1) % RAY_FRAMES; };
    const spin = (ms) => { clearInterval(rayTimer); if (!reduce) rayTimer = setInterval(turn, ms); };
    stage.classList.add('falling');
    step(() => {
      ready = true;
      stage.classList.replace('falling', 'waiting');
      say.textContent = 'Tap to open';
      SND.chestLand();
      shake(4);
      buzz([40, 30, 20]);
      turn();
      spin(150);
      stage.focus({ preventScroll: true });
    }, reduce ? 0 : 340);

    ov.onclick = () => {
      if (!ready || opened) return;
      opened = true;
      stage.classList.replace('waiting', 'opened');
      document.getElementById('srMainImg').src = picUrl('icon_treasure_open', 96);
      document.getElementById('srFrontWall').hidden = false;
      lootEl.hidden = false;
      [...lootEl.children].forEach((el, i) => { el.style.animationDelay = `${i * 60}ms`; });
      say.textContent = `+${count} ${DROPS[resKey][0]}`;
      SND.chestOpen();
      soundAt(0.05, SND.find);
      shake(3);
      buzz([30, 30, 70]);
      spin(60);
      const r = stage.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.5;
      const at = boardCanvas.getBoundingClientRect(); // sparks are placed from the board's corner
      spawnSparks(x - at.left, y - at.top, 46, metrics.cell, { dir: -Math.PI / 2, spread: 2.4, speed: 12, life: 1.1, g: 9, size: 0.12 });
      spawnScreenRing(x, y, '#FFD460', metrics.cell * 4.4, 0.5);
      step(send, reduce ? 500 : 1050);
      step(endReveal, reduce ? 700 : 1300);
    };
  }

  // A new piece of a skeleton, still under rock. Each tap knocks some of it away
  const CHISEL_TAPS = 3;
  function chiselOut(sp, { ov, stage, say, count, step, send }) {
    const { id, part, spare, before, got, whole } = sp.fossil, f = fossilById(id), reduce = !!G.settings.reduce;
    const slab = document.getElementById('srSlab'), tool = document.getElementById('srTool'), title = document.getElementById('srTitle'), note = document.getElementById('srNote');
    const have = before.map((n, k) => n + (k === part ? 1 : 0)), [px, py] = pieceSpot(id, part);
    const zone = G.board?.def.zone || 0, paint = (left) => paintSlab(slab, id, have, { cover: part, left, zone });
    let taps = 0, last = 0;
    paint(1);
    tool.style.left = `${px / SLAB_W * 100}%`;
    tool.style.top = `${py / SLAB_H * 100}%`;
    stage.classList.add('waiting');
    say.textContent = 'Tap to chisel';
    SND.find();
    buzz([25, 35, 55]);
    stage.focus({ preventScroll: true });

    ov.onclick = (e) => {
      const now = performance.now();
      if (taps >= CHISEL_TAPS || now - last < 90) return;
      last = now;
      taps++;
      stage.classList.remove('waiting');
      const r = slab.getBoundingClientRect(), at = boardCanvas.getBoundingClientRect(), k = r.width / SLAB_W;
      // The tool strikes where you tap, if that is on the rock; a key press strikes the middle
      const inside = e.detail && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
      const x = inside ? e.clientX : r.left + px * k, y = inside ? e.clientY : r.top + py * k;
      tool.style.left = `${(x - r.left) / r.width * 100}%`;
      tool.style.top = `${(y - r.top) / r.height * 100}%`;
      for (const el of [tool, slab]) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
      paint(1 - taps / CHISEL_TAPS);
      SND.chip(taps);
      buzz(taps < CHISEL_TAPS ? 22 : [30, 30, 70]);
      spawnSparks(x - at.left, y - at.top, 16 + taps * 8, metrics.cell, { speed: 9, life: 0.8, g: 16, size: 0.13 });
      if (taps < CHISEL_TAPS) return;

      tool.hidden = true;
      stage.classList.add('freed');
      spawnScreenRing(r.left + px * k, r.top + py * k, '#FFF6DE', metrics.cell * 3, 0.5);
      title.textContent = whole ? 'Skeleton complete!' : spare ? `Spare ${f.parts[part].toLowerCase()}` : f.parts[part];
      say.textContent = `+${count} ${DROPS.bone[0]}`;
      note.textContent = spare ? 'You had this piece, so it gives extra bone' : whole ? `A reward is waiting in Fossil finds, on the home screen` : `${f.name}: ${got} of ${f.parts.length} pieces found`;
      if (whole) SND.allClear(); else SND.praise();
      step(send, reduce ? 700 : 1100);
      step(endReveal, whole ? 3000 : reduce ? 1700 : 1900);
    };
  }

  // ---- Gameplay Action Handlers ----
  function handlePiecePlace(slotIdx, r0, c0) {
    clearHint();
    clearThenWhisper();
    closeCard();
    document.getElementById('boardBanner')?.classList.remove('show');
    const ev = placePiece(slotIdx, r0, c0);
    if (!ev) return;
    SND.place();
    showMove(ev);
  }

  // Act out a placed piece or a moved chunk. It is already saved
  function showMove(ev) {
    const b = G.board, { slotIdx, r0, c0 } = ev.placed;
    const rect = boardCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    spawnPlaceSettle(ev.placed.p.cells, r0, c0, metrics.cell);
    if (ev.rating) {
      const [rx, ry] = cellCenterScreen(r0 + ev.placed.p.h / 2 - 0.5, c0 + ev.placed.p.w / 2 - 0.5);
      spawnFloatText(rx, ry - 8, ev.rating.word, ev.rating.col, 0.95);
      SND.praise();
    }
    if (ev.lines > 0) spawnLineSweep(ev.rows, ev.cols, metrics.cell);
    const showMs = playBreaks(ev);
    // The rock gives way at `brk`. Everything that celebrates the clear waits for that moment
    const brk = ev.broken.length ? crackTime() : 0;
    const crackMs = brk * 1000;
    const atBreak = (fn) => cue(brk, fn);
    if (ev.specials.length) announce(ev.specials);

    const brokenCenter = () => {
      if (!ev.broken.length) return cellCenterScreen(ev.placed.r0, ev.placed.c0);
      const ar = ev.broken.reduce((s, x) => s + x.r, 0) / ev.broken.length;
      const ac = ev.broken.reduce((s, x) => s + x.c, 0) / ev.broken.length;
      const [px, py] = cellCenterScreen(ar, ac);
      return [Math.max(rect.left + 74, Math.min(rect.right - 74, px)), py];
    };

    // A chest or fossil goes first; the points wait their turn.
    const pts = `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`;
    const scorePopup = (x, y, dur) => afterReveal(() => spawnFloatText(x, y, pts, '#FEF08A', dur));

    if (ev.blasts.length) {
      soundAt(brk, SND.blastBoom);
      atBreak(() => {
        shake(5);
        buzz([30, 30, 60]);
        ev.blasts.forEach(({ r, c }) => {
          kick({ r, c, amp: 5 });
          spawnBlastWave(...cellCenterScreen(r, c), metrics.cell);
        });
      });
    }

    if (ev.specials.length) {
      later(() => playSpecialReveal(ev.specials), crackMs);
      afterReveal(() => tipOnce(ev.specials[0].fossil ? 'fossil_find' : 'special_find', ev.specials[0].fossil ? 'Your skeletons are in Fossil finds, on the home screen.' : `${ev.specials[0].title}! Rare finds fly straight into your Mine Cart.`));
    }

    if (ev.gravityCells.length) {
      soundAt(brk, SND.drill);
      atBreak(() => { shake(2); showComboWord('Gravity Collapse!'); });
    }

    // One tune per move, the biggest one: All Clear, then a combo, a streak milestone, or the plain line
    if (ev.lines > 0) {
      const n = Math.min(5, ev.lines);
      const [fx, fy] = brokenCenter();
      soundAt(brk, () => {
        if (ev.allClear > 0) SND.allClear();
        else if (n >= 2) SND.combo(n);
        else if ([3, 5, 8, 12].includes(b.combo)) SND.callout(b.combo);
        else SND.clear(1, b.combo);
      });
      atBreak(() => {
        shake(n);
        ev.rows.forEach((r) => kick({ r, amp: 1.5 + n }));
        ev.cols.forEach((c) => kick({ c, amp: 1.5 + n }));
        if (n >= 2) breakTogether(n, ev, rect);
        if (ev.allClear > 0) return;
        if (n >= 2) {
          buzz(n >= 4 ? [40, 30, 40, 30, 90] : n >= 3 ? [40, 30, 70] : 50);
          spawnScreenRing(fx, fy, '#FFD257', rect.width * (0.26 + n * 0.1), 0.4 + n * 0.05);
          // Let the rock go first, then the word
          cue(0.1, () => showComboWord(`${lineName(ev.lines)} +${ev.pointsGained}`, Math.min(2, n - 2)));
        } else {
          buzz(18);
          if (b.combo >= 3) {
            spawnScreenRing(fx, fy, '#5EEAD4', rect.width * 0.28, 0.36);
            showComboWord(`Streak ×${b.combo}!`);
          }
        }
        if (n < 2 || b.combo > 1) scorePopup(fx, fy, 1.1);
      });
    } else if (ev.streakLost) {
      SND.lost();
    } else if (ev.streakDimmed) {
      SND.dim();
    }

    if (ev.allClear > 0) {
      if (!ev.lines) soundAt(brk, SND.allClear);
      atBreak(() => {
        shake(4);
        buzz([40, 30, 80]);
        spawnAllClearWave(cx, cy, rect.width, rect, metrics.cell);
        showComboWord(b.daily ? 'ALL CLEAR!' : `ALL CLEAR! +${ev.allClear}`);
      });
    }

    if (ev.rotateCanSave) {
      SND.nudge();
      sayRotateSaves(ev.rotateCanSave);
    } else if (ev.rotateChargedNow) {
      if (!ev.allClear && ev.lines < 2) cue(brk ? brk + 0.7 : 0, () => showComboWord('Rotate ready!'));
      afterReveal(() => tipOnce('rotate_ready', 'Rotate is charged! Tap a glowing arrow to turn that piece.'));
    }

    if (ev.warmupCleared) {
      afterReveal(() => tipOnce('haul_intro', 'Nice! Ore from cleared lines rides in your cart. Tap the cart to peek.'));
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
      showToast('Saved! Potion of Protection cleared the fullest line and dealt fresh pieces.', 3600);
    }

    syncAllBoardUI();
    if (slotIdx >= 0) triggerSlotDropIn(slotIdx);

    if (ev.dailyOver) endDaily(ev.dailyOver, showMs);
    else if (ev.reachedThreeStars) {
      shownScore = b.score;
      updateMineCartUI();
      later(() => afterReveal(() => {
        if (!G.board?.reached || G.board.decided) return;
        SND.mined();
        buzz([30, 40, 70]);
        startWheelOut(() => openResultDialog());
      }), Math.max(280, showMs));
    } else if (ev.caveIn) caveInSoon(showMs, 420);
  }

  // The dig is over: the cart rolls out, or the roof comes in. Then a chest if the streak earned one, then the card
  function endDaily(out, ms) {
    const show = () => nav.openDaily(out.day, out);
    const chest = () => {
      nav.openChest(`${out.streak} days in a row!`, out.reward).then(show);
    };
    later(() => afterReveal(() => {
      if (out.why === 'stuck') {
        SND.caveIn();
        shake(4);
        buzz([50, 40, 80]);
        showToast('No room for another piece', 1600);
        later(chest, G.settings.reduce ? 300 : 1300);
        return;
      }
      SND.mined();
      buzz([30, 40, 70]);
      later(() => (out.reward ? chest() : startWheelOut(show)), 200);
    }), Math.max(280, ms));
  }

  const sayRotateSaves = (how) => showToast(how === 'paid' ? `Nothing fits as it is. Rotate a piece for ${rotateCost()} points to keep digging!` : 'Nothing fits as it is. Rotate a piece to keep digging!', 4200);

  function caveInSoon(ms, more) {
    later(() => afterReveal(() => {
      SND.caveIn();
      later(() => { if (G.board?.over) showCaveInOverlay(); }, G.settings.reduce ? 120 : more);
    }), ms);
  }

  // Two lines or more going at once: light across the board and dust rolling out
  function breakTogether(n, ev, rect) {
    spawnComboBorder(n, rect, ev.rows, ev.cols, metrics.cell);
    if (G.settings.reduce) return;
    act('board', 0, 0.1 + n * 0.02, (ctx, t, age, cell) => {
      ctx.fillStyle = `rgba(255, 244, 214, ${(Math.ceil((1 - t) * 4) / 4 * (n * 0.09 - 0.04)).toFixed(2)})`;
      ctx.fillRect(0, 0, cell * 8, cell * 8);
    });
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

  // Open the bag: the rock splits into chunks to grab, until one has been moved or the bag is tapped again
  function startSticky(slotIdx) {
    const chunks = carveBoard();
    if (!chunks.length) { showToast('There is no rock to grab yet.', 2200); return; }
    clearHint();
    closeCard();
    sticky = { slotIdx, chunks };
    SND.puffOpen();
    buzz([12, 30, 12]);
    showComboWord('Sticky fingers!');
    const r = boardCanvas.getBoundingClientRect();
    if (!G.settings.reduce) for (let i = 0; i < 3; i++) spawnSparks(r.width * (0.2 + i * 0.3), r.height * 0.5, 14, metrics.cell, { dir: -Math.PI / 2, spread: 5, speed: 7, life: 0.7, g: 12, size: 0.09 });
    syncAllBoardUI();
  }

  function endSticky() {
    if (!sticky) return;
    sticky = null;
    syncAllBoardUI();
  }

  function dropChunk(chunk, r0, c0) {
    if (!sticky || (chunk.r0 === r0 && chunk.c0 === c0)) return; // put back where it was: the bag stays open
    const { slotIdx } = sticky, ev = moveChunk(slotIdx, chunk, r0, c0);
    if (!ev) return;
    sticky = null;
    clearToast();
    SND.place();
    showMove(ev);
  }

  function handleEquipDrop(slotIdx, m, target) {
    if (m === 'puffs' && target) { startSticky(slotIdx); return; }
    if (!target) {
      if (m === 'drill') showToast('Drop the Star Drill near a board edge to mine a full row or column.');
      else showToast(`Drop the ${MATS[m].name} on the board to use it.`, 2200);
      return;
    }
    const ev = useEquipment(slotIdx, target);
    if (!ev) return;
    if (ev.empty) {
      showToast(ev.msg);
      return;
    }

    const show = playGear(ev, target, metrics.cell);
    const isBlast = m === 'blast' && show.hit > 0;
    // Blown-out ore lies in the crater for a moment before it goes
    mineShow(ev, (h) => show.breakAt(h) + (isBlast ? 0.2 : 0), show.hit, isBlast ? 0.55 : 0);
    const showMs = Math.round(show.end * 1000) + (ev.haul.length ? 500 : 200);
    if (show.free > 0) {
      gearBusy = true;
      cue(show.free, () => { gearBusy = false; });
    }

    const rect = boardCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    // Say what it did, once the dust lets you read it
    const n = ev.broken.length;
    cue(show.hit ? Math.max(show.hit + (isBlast ? 1.05 : 0.7), show.end - 0.1) : 0, () => {
      if (ev.allClear > 0) return;
      if (ev.lines) showComboWord(ev.lines > 1 ? lineName(ev.lines) : 'Line cleared!', Math.min(2, ev.lines - 2));
      else if (m === 'extractor') showComboWord(`${n} pulled free!`);
      else if (n) showComboWord(`${n} block${n > 1 ? 's' : ''} ${m === 'blast' ? 'blasted' : 'drilled'}!`);
    });

    if (ev.specials.length) {
      announce(ev.specials);
      later(() => playSpecialReveal(ev.specials), show.end * 1000);
    }

    if (ev.allClear > 0) {
      soundAt(show.end, SND.allClear);
      cue(show.end, () => {
        spawnAllClearWave(cx, cy, rect.width, rect, metrics.cell);
        showComboWord('ALL CLEAR!');
      });
    }

    syncAllBoardUI();

    // What it means for the board comes after the show
    if (ev.protectionSaved) {
      later(() => {
        SND.saved();
        buzz([30, 40, 30]);
        if (ev.protLine) spawnLineSweep(ev.protLine.isRow ? [ev.protLine.idx] : [], ev.protLine.isRow ? [] : [ev.protLine.idx], metrics.cell);
        spawnProtectionShield(cx, cy, rect.width);
        showToast('Saved! Potion of Protection cleared the fullest line and dealt fresh pieces.', 3600);
      }, show.end * 1000);
    }
    if (ev.rotateCanSave) {
      later(() => {
        SND.nudge();
        sayRotateSaves(ev.rotateCanSave);
      }, show.end * 1000);
    } else if (ev.caveIn) caveInSoon(showMs, 380);
  }

  // ---- Top Row Buttons, Exit Doorway, Pause Plaque, Results, Cave-In ----
  document.getElementById('pauseBtn').addEventListener('click', openPauseDialog);

  document.getElementById('hintBtn').addEventListener('click', () => {
    if (!G.board || G.board.over || G.board.reached || wheelOutActive || gearBusy || reveal) return;
    const { ready, wait, cost } = hintState();
    if (wait) showToast(`Take a look first. A hint is ready in ${wait} second${wait > 1 ? 's' : ''}.`, 2200);
    else if (!ready) showToast(`A hint costs ${hintCost()} points, and points that earned a star are safe. Score a little more first.`, 3000);
    else if (!cost) showHint();
    else {
      openCard(document.getElementById('hintBtn'), {
        kind: 'pay',
        title: 'Need a hint?',
        body: '<p>The best move will glow on the board.</p>',
        action: { label: `Pay ${cost} points`, run: showHint },
      });
    }
  });

  function showHint() {
    const h = computeHint();
    if (!h) return;
    if (h.cost) SND.coal();
    soundAt(h.cost ? 0.14 : 0, SND.hint);
    activeHint = h;
    syncAllBoardUI();
    if (h.cost) showSpent(h.cost);
    clearTimeout(hintTimer);
    hintTimer = setTimeout(clearHint, 4500);
  }

  document.getElementById('guideBtn').addEventListener('click', () => {
    document.getElementById('pauseDialog').close();
    nav.openGuide('Play');
  });

  document.getElementById('cartBar')?.addEventListener('click', openCartCard);

  function openPauseDialog() {
    const b = G.board;
    if (!b || G.screen !== 'board') return;
    clearToast();
    clearThenWhisper();
    closeCard();
    const dlg = document.getElementById('pauseDialog');
    document.getElementById('pLayer').textContent = b.def.zoneName;
    const diffLabel = b.diff === 'challenging' ? 'Challenging' : 'Casual';
    document.getElementById('pSub').textContent = b.daily ? `${dayLabel(b.day)}${b.daily.practice ? ' · Practice' : ''} · ${piecesLeft(b)} pieces left` : `Board ${b.def.j + 1} of 8 · ${diffLabel}`;
    document.getElementById('pauseRestartBtn').hidden = !!b.daily; // the first try is the one that counts
    document.getElementById('pauseMapBtn').textContent = b.daily ? 'Back home' : 'Back to the map';
    document.getElementById('pPoints').textContent = `${b.score.toLocaleString()} points · ${b.moves} move${b.moves === 1 ? '' : 's'}`;
    const stars = starsFromScore(b.score, b.def.starAt);
    const nextEl = document.getElementById('pNextStar');
    if (b.def.starAt.length && stars < 3) {
      nextEl.innerHTML = `${pic('hud_star', 16)}Next star at ${b.def.starAt[stars].toLocaleString()} points`;
    } else {
      nextEl.textContent = 'All 3 stars earned';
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
        `<span class="pause-block-chip">${pic(m, 32)}<span>${DROPS[m]?.[0] || MATS[m]?.short || MATS[m]?.name || m}</span></span>`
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
    if (G.board?.daily) nav.openHome(); else nav.openMap();
  });
  document.getElementById('pauseRestartBtn').addEventListener('click', async () => {
    document.getElementById('pauseDialog').close();
    const ok = await nav.ask(
      'Restart this board?',
      lossText(G.board, 'Your points start over.'),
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

  // Say what a choice would cost, using this board's real cart.
  function lossText(b, lead) {
    const list = STASH_KEYS.filter((k) => (b?.hand?.[k] || 0) > 0).map((k) => `${b.hand[k]} ${DROPS[k][0]}`);
    return list.length ? `${lead} Your cart (${list.join(', ')}) will be emptied.` : lead;
  }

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
    closeCard();
    const dlg = document.getElementById('resultDialog');
    const at = b.def.starAt;
    const stars = starsFromScore(b.score, at);
    document.getElementById('resTitle').textContent = `${b.score.toLocaleString()} points`;
    paintResultStars(document.getElementById('resStars'), stars);
    const marks = document.getElementById('resMarks');
    marks.setAttribute('aria-label', `${stars} of 3 stars`);
    [...marks.children].forEach((el, i) => { el.textContent = at[i].toLocaleString(); el.className = i < stars ? 'got' : ''; });

    const prevStars = (G.run.stars || {})[b.idx] || 0, kept = document.getElementById('resKept');
    kept.hidden = prevStars <= stars;
    kept.textContent = `Your best of ${prevStars} stars stays on the map.`;

    const haulEl = document.getElementById('resHaul');
    haulEl.innerHTML = haulChips(b.hand, '+');
    haulEl.hidden = !haulEl.innerHTML;

    // Contextual primary CTA (saves 3 taps per board!)
    const primaryBtn = document.getElementById('resPrimaryBtn');
    const mapBtn = document.getElementById('resMapBtn');
    const nextIdx = b.idx + 1;
    if (projectedCampReady(b, stars, prevStars)) {
      resultAction = { type: 'craft', nextIdx: zoneOfIdx(b.idx) };
      if (primaryBtn) primaryBtn.textContent = 'Visit camp';
      if (mapBtn) mapBtn.hidden = false;
    } else if (nextIdx === CORE_IDX && G.run.prismKey) {
      resultAction = { type: 'core', nextIdx: CORE_IDX };
      if (primaryBtn) primaryBtn.textContent = 'Enter the Ancient Core';
      if (mapBtn) mapBtn.hidden = false;
    } else if (nextIdx < CORE_IDX && (jOfIdx(nextIdx) > 0 || (G.run.tool || 0) >= toolNeeded(zoneOfIdx(nextIdx)))) {
      resultAction = { type: 'next', nextIdx };
      if (primaryBtn) primaryBtn.textContent = 'Next';
      if (mapBtn) mapBtn.hidden = false;
    } else {
      resultAction = { type: 'map', nextIdx: b.idx };
      if (primaryBtn) primaryBtn.textContent = 'Back to the map';
      if (mapBtn) mapBtn.hidden = true;
    }

    analytics.track('result_shown', { idx: b.idx, stars, cta: resultAction.type });
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.result-card')?.focus({ preventScroll: true });
  }

  // Every way out of the result card banks the board, including Escape and the Android Back gesture.
  const resultDlg = document.getElementById('resultDialog');
  function finishResult(act) {
    const res = bankCurrentBoard();
    if (resultDlg.open) resultDlg.close();
    if (!res) return;
    analytics.track('result_choice', { idx: res.idx, choice: act.type });
    if (act.type === 'craft') nav.openCraft();
    else if (act.type === 'core') nav.openCore();
    else if (act.type === 'next' && act.nextIdx >= 0) nav.playBoard(act.nextIdx, true);
    else nav.openMap({ justDone: res.idx });
  }
  document.getElementById('resPrimaryBtn').addEventListener('click', () => finishResult(resultAction));
  document.getElementById('resMapBtn').addEventListener('click', () => finishResult({ type: 'map' }));
  resultDlg.addEventListener('close', () => {
    if (G.board?.reached && !G.board.decided && G.screen === 'board') finishResult({ type: 'map' });
  });

  function lostText(b) {
    const { stars = 0, haul = {} } = b.lost || {};
    const parts = STASH_KEYS.filter((k) => haul[k] > 0).map((k) => `${haul[k]} ${DROPS[k][0]}`);
    if (stars) parts.unshift(`${stars} star${stars > 1 ? 's' : ''}`);
    return parts.length ? `Lost: ${parts.join(' · ')}. Everything at camp is safe.` : '';
  }

  function showCaveInOverlay() {
    const b = G.board;
    if (!b) return;
    clearToast();
    clearThenWhisper();
    const ov = document.getElementById('caveInOverlay');
    document.getElementById('caveInWhy').textContent = `No room for another piece after ${b.moves} move${b.moves === 1 ? '' : 's'}.`;
    document.getElementById('caveInScore').textContent = `${b.score.toLocaleString()} points`;
    const canDodge = canLuckyDodge(b);
    document.getElementById('caveInNote').textContent = lostText(b) || 'Nothing was lost. Try again!';
    const dodgeBtn = document.getElementById('luckyDodgeBtn');
    const retryBtn = document.getElementById('caveInRetryBtn');
    dodgeBtn.hidden = !canDodge;
    if (retryBtn) {
      retryBtn.className = `btn-md ${canDodge ? 'px-btn' : 'px-btn-gold'}`;
    }
    if (canDodge) {
      // The dodge rewinds one move, then takes half of what the cart held at that point.
      const held = Object.values(b.undo?.hand || {});
      const give = held.reduce((a, v) => a + Math.floor((v || 0) / 2), 0) || (held.some((v) => v > 0) ? 1 : 0);
      document.getElementById('luckyDodgeSub').textContent = `${give ? `Give up ${give} ore to undo` : 'Undo'} that move`;
    }
    ov.hidden = false;
    paintDusk(document.getElementById('caveInScene'), z, b.def.zone);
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

    let needCartRedraw = false;
    if (G.board) {
      if (drag.isDragging()) drag.tickGhost(now);
      if (G.settings.reduce) {
        if (shownScore !== G.board.score) {
          shownScore = G.board.score;
          needCartRedraw = true;
        }
      } else {
        if (shownScore < G.board.score) {
          const diff = G.board.score - shownScore;
          shownScore = Math.min(G.board.score, shownScore + Math.max(12, Math.ceil(diff * Math.min(1, dt * 14))));
          needCartRedraw = true;
        } else if (shownScore > G.board.score) {
          shownScore = Math.max(G.board.score, shownScore - Math.max(6, Math.ceil((shownScore - G.board.score) * Math.min(1, dt * 10))));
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
      if (hintWaitShown && hintState().wait !== hintWaitShown) updateHintButton();
    }
    // Full speed while something moves; a still board only refreshes its ore glints.
    const b = G.board;
    const busy = dirty || needCartRedraw || effectsActive() || drag.isDragging() || !!activeHint || !!sticky || !!b?.warmup?.active;
    if (busy || now - lastDraw >= IDLE_FRAME_MS) {
      dirty = false;
      lastDraw = now;
      const fxDt = stepEffects(dt);
      if (b) renderBoardFrame(boardCanvas, now, fxDt, { ...dragOverlay, hint: activeHint, chunks: sticky?.chunks });
      drawOverlayFx(fxCanvas, metrics.dpr, fxDt);
    }
    rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (!rafId) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  // Star lamps, track and gate: painted again only when a star is earned or the screen changes
  function paintTunnel() {
    const { zone } = G.board.def, at = Math.max(0, lastCartStars), { W, th, sr } = z;
    const lit = (n) => room(['tunnel', W, th, sr, zone, n], () => tunnelScene(W, th, sr, zone, n));
    const art = lit(at);
    // Have the next star's light ready, so earning it never holds up play
    if (at < 3) setTimeout(() => lit(at + 1), 600);
    const stars = room(['lamps', W, sr, at], () => lampScene(W, sr, at));
    for (const [id, pic] of [['tunnelScene', art], ['lampScene', stars]]) {
      const cv = document.getElementById(id);
      cv.width = pic.width; cv.height = pic.height;
      cv.getContext('2d').drawImage(pic, 0, 0);
      fitCanvas(cv, z.u);
      put(cv, z.u, 0, z.T - 4);
    }
  }

  // Paint the mine for this layer and screen, and put every part in its place
  function layOut() {
    const screen = document.getElementById('screenBoard');
    const el = (id) => document.getElementById(id);
    z = boardLayout(G.settings.boardSide);
    const { u } = z;
    const id = JSON.stringify([z, G.board.def.zone]);
    if (id === stage) return;
    const resized = screen.dataset.u !== String(u);
    stage = id;
    setUnit(screen, u);
    sizeBoardCanvas(boardCanvas, u);
    const cv = el('boardScene'), art = room(['board', z, G.board.def.zone], () => boardScene(z, G.board.def.zone));
    cv.width = art.width; cv.height = art.height;
    cv.getContext('2d').drawImage(art, 0, 0);
    fitCanvas(cv, u);
    put(cv, u, 0, 0);

    put(el('pauseBtn'), u, ...z.pause);
    put(el('hintBtn'), u, ...z.hint);
    el('boardTopRow').hidden = !z.sign;
    if (z.sign) put(el('boardTopRow'), u, ...z.sign, 33);
    put(el('resourceStrip'), u, ...z.shelf, 34);
    const [ax, ay, , pitch] = z.belt;
    put(el('boardBeltSlots'), u, ax + (z.belt[4] ? 9 : 1) - (pitch - 34) / 2, ay - 9, pitch * 3, 39);
    const [nx, ny, nw, a, b, c, dz] = z.next;
    put(el('nextBay'), u, nx, ny - 1, nw, 28);
    put(el('nextLbl'), u, 4, 9); put(el('thenLbl'), u, b, 9);
    put(el('nextPieces'), u, a - 20, 0, 40, 28); put(el('thenPieceWrap'), u, c - 17, -4, 34, 36);
    put(el('boardWell'), u, ...z.board, 256, 256);
    put(el('activePotions'), u, z.board[0] + 2, z.board[1] + 249);

    // Tray: three equal places on the bench, with Rotate on its front edge
    const [bx, , bt, block, cx] = z.bench, top = z.wide ? z.belt[1] + 40 : z.board[1] + 268, half = Math.min(cx[0] - bx, (cx[1] - cx[0]) / 2) - 1;
    put(el('pieceTray'), u, 0, 0, 0, 0);
    document.querySelectorAll('#pieceTray .tray-slot').forEach((slot, i) => put(slot, u, cx[i] - half, top, half * 2, bt + 28 - top));
    setTrayBlock(block);

    // Score and streak on the rock above the bench, each star's points on the beam above that star
    const [sx, sy, sw] = z.score;
    put(el('topBoardScore'), u, sx, sy);
    put(el('topStreakChip'), u, sx + sw - 60, sy, 60, 20);
    [...el('starMarks').children].forEach((m, i) => put(m, u, lampSpots(z.W)[i] - 24, 0, 48, BEAM - 2));
    put(el('starMarks'), u, 0, z.T - 3, z.W, BEAM - 2);
    put(el('cartTrack'), u, 0, z.T + BEAM - 4, z.W, z.th - BEAM + 5);
    renderNextBay(dz);
    paintTunnel();
    if (resized) redress();
  }

  function relayout() {
    if (G.screen !== 'board' || !G.board) return;
    dirty = true;
    closeCard();
    layOut();
    updateMineCartUI();
    renderNextBay();
    renderTray(dragOverlay.hiddenSlot, activeHint ? activeHint.i : -1);
    renderMineCartCanvas();
    if (!document.getElementById('caveInOverlay').hidden) paintDusk(document.getElementById('caveInScene'), z, G.board.def.zone);
  }

  window.addEventListener('resize', relayout);
  const boardLayoutEl = document.getElementById('boardLayout');
  if (boardLayoutEl && typeof ResizeObserver === 'function') {
    new ResizeObserver(() => relayout()).observe(boardLayoutEl);
  }

  // Drop every leftover drag, timer and effect from the previous board.
  function resetTransient() {
    drag.cancel();
    clearHint();
    clearThenWhisper();
    closeCard();
    clearEffects();
    gearBusy = false;
    sticky = null;
    flowTimers.forEach(clearTimeout);
    flowTimers = [];
    clearInterval(rayTimer);
    reveal = null;
    cartInFlight = 0;
    wheelOutActive = false;
    wheelOutT = 0;
    wheelOutDoneCb = null;
    document.getElementById('cartBar')?.classList.remove('leaving');
    document.getElementById('caveInOverlay').hidden = true;
    document.getElementById('specialRevealOverlay').hidden = true;
  }

  function showBoard(withIntro) {
    shownScore = G.board.score;
    lastCartStars = -1;
    nav.showScreen('board');
    layOut();
    syncAllBoardUI();
    renderMineCartCanvas();
    if (withIntro) showBoardIntroBanner();
    ensureLoop();
    if (G.board.reached && !G.board.decided) later(openResultDialog, 250);
    else if (G.board.over) showCaveInOverlay();
  }

  function enterBoard(idx, forceFresh = false) {
    resetTransient();
    if (forceFresh || !G.board || G.board.idx !== idx) startBoard(idx);
    showBoard(true);
  }

  function enterDaily(day, opts) {
    resetTransient();
    startDaily(day, opts);
    showBoard(true);
  }

  function resumeCurrentBoard() {
    if (!G.board) return;
    resetTransient();
    showBoard(false);
  }

  return {
    enterBoard,
    enterDaily,
    resumeCurrentBoard,
    relayout,
    syncAllBoardUI,
    snapScore: () => { if (G.board) { shownScore = G.board.score; updateMineCartUI(); } },
    openPauseDialog,
    handlePiecePlace,
    handleEquipDrop,
    dropChunk,
    chunks: () => sticky?.chunks || null,
    handleDrinkPotion,
    playSpecialReveal,
    openItemCard,
    openCartCard,
    settle: () => { drag.cancel(); relayout(); },
    drag,
  };
}
