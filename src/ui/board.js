// Board Screen Controller (Exact v6 Spec):
// - Compact 34px Pause / Hint / Guide / Sound + roomy 1-or-2 piece NEXT bay
// - Mine Cart Rail with picked-up stars riding visibly INSIDE the cart trough & Star 3 right next to Timber Exit Doorway
// - Always-visible compact Resource Strip directly above the 8x8 grid
// - Stitched Leather Specials Belt (no buckle, no stack numbers, no board Anvil) + Banked Streak Re-Roll pouch
// - Wooden Mine-Plaque Pause Screen + Board Results + Cave-In / Lucky Dodge
// - Frame-rate-independent delta-time render loop

import {
  BELT_MAX, DROPS, GEM_KEYS, MATS, POTION_MOVES, REROLL_STREAK, STASH_KEYS,
  boardTag, lineName, starsFromScore,
} from '../data.js';
import { spriteUrl } from '../assets.js';
import {
  G, abandonBoard, bankCurrentBoard, beltCap, canLuckyDodge, computeHint,
  drinkPotion, nextHintCost, placePiece, startBoard, triggerCartExit,
  useBankedReroll, useEquipment, useLuckyDodge,
} from '../state.js';
import { SND, buzz, blip } from '../audio.js';
import {
  clearEffects, drawOverlayFx, spawnAllClearWave, spawnBlastWave,
  spawnBlockShatter, spawnFloatText, spawnLineSweep, spawnOreArc,
  spawnPlaceSettle, spawnProtectionShield, triggerShake,
} from './effects.js';
import { metrics, renderBoardFrame, renderNextBay, renderTray, sizeBoardCanvas } from './render.js';
import { createDragManager } from './drag.js';
import { clearToast, showToast, tipOnce } from './onboarding.js';

const PIXEL_LOCK_SVG = '<svg viewBox="0 0 12 14" width="16" height="18" shape-rendering="crispEdges" aria-hidden="true">'
  + '<rect x="3" y="1" width="6" height="2" fill="#8C735B"/>'
  + '<rect x="2" y="2" width="2" height="4" fill="#8C735B"/>'
  + '<rect x="8" y="2" width="2" height="4" fill="#8C735B"/>'
  + '<rect x="1" y="6" width="10" height="7" fill="#5E4634"/>'
  + '<rect x="2" y="7" width="8" height="5" fill="#7A5C44"/>'
  + '<rect x="5" y="8" width="2" height="3" fill="#231812"/>'
  + '</svg>';

export function createBoardController(nav) {
  const boardCanvas = document.getElementById('boardCanvas');
  const fxCanvas = document.getElementById('fxCanvas');
  const ghostCanvas = document.getElementById('ghostCanvas');

  let rafId = 0;
  let lastFrameTime = 0;
  let shownScore = 0;
  let comboBannerTimer = 0;
  let boardBannerTimer = 0;
  let hintTimer = 0;
  let activeHint = null;
  let dragOverlay = { hiddenSlot: -1, piecePreview: null, equipAim: null };
  let lastCartStars = 0;

  const isDialogOpen = () => !!document.querySelector('dialog[open]');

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

  // Wire tray slot pointerdown listeners
  document.querySelectorAll('#pieceTray .tray-slot').forEach((slotEl) => {
    const idx = Number(slotEl.dataset.slot);
    slotEl.addEventListener('pointerdown', (e) => {
      if (activeHint) clearHint();
      drag.startPieceDrag(e, idx);
    });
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
    const desc = M.kind === 'ore' ? 'Clear its line to mine into your haul.'
      : M.kind === 'gem' ? 'Rare gem. Clear its line to collect.'
      : M.kind === 'special' ? 'Rare find! Clear its line or blast it to collect.'
      : m === 'log' ? 'Wood log. Clear its line to gather timber for tools.'
      : 'Plain cavern rock. Clear its line to open space.';
    showToast(`${M.name}: ${desc}`, 2400);
  });

  function showComboWord(text) {
    const el = document.getElementById('comboBanner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(comboBannerTimer);
    comboBannerTimer = setTimeout(() => el.classList.remove('show'), 1100);
  }

  function showBoardIntroBanner() {
    const b = G.board;
    const el = document.getElementById('boardBanner');
    if (!b || !el) return;
    if (b.warmup?.active) { el.classList.remove('show'); return; }
    document.getElementById('bbTag').textContent = b.def.tag;
    document.getElementById('bbName').textContent = b.def.zoneName;
    const extra = b.def.ironRich ? ' · Iron-Rich Vein' : '';
    document.getElementById('bbSub').textContent = `Board ${b.def.j + 1} of 8${extra} · ${b.def.target.toLocaleString()} pts for 1★`;
    el.classList.add('show');
    clearTimeout(boardBannerTimer);
    boardBannerTimer = setTimeout(() => el.classList.remove('show'), G.settings.reduce ? 1100 : 1900);
  }

  function applyLayerTheme() {
    const b = G.board;
    if (!b) return;
    const pal = b.def.palette;
    const root = document.documentElement.style;
    root.setProperty('--shell', pal.shell);
    root.setProperty('--well', pal.well);
    root.setProperty('--cell', pal.cell);
    root.setProperty('--badge', pal.badgeBg);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', pal.shell);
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

  // Row 2: Mine Cart Rail Track (exact v6 visual behavior: stars inside cart, Star 3 right beside Exit Doorway)
  function updateMineCartUI() {
    const b = G.board;
    if (!b) return;
    const at = b.def.starAt;
    const track = document.getElementById('cartTrack');
    const fill = document.getElementById('railFill');
    const cartWrap = document.getElementById('mineCartWrap');
    const cartStarsEl = document.getElementById('cartStars');
    const exitBtn = document.getElementById('exitDoor');
    if (!track || !at.length) return;

    // Balanced rail markers (Star 3 sits right beside the Timber Exit Doorway!)
    // Cart maps piece-wise smoothly between star thresholds so it hits each star at the exact moment earned.
    const stars = starsFromScore(shownScore, at);
    const starPct = [44, 63, 81];
    [1, 2, 3].forEach((n, idx) => {
      const stEl = document.getElementById(`railStar${n}`);
      if (!stEl) return;
      stEl.style.left = `${starPct[idx]}%`;
      stEl.classList.toggle('collected', stars >= n);
    });

    const s0 = at[0] || 1;
    const s1 = at[1] || s0 + 1;
    const s2 = at[2] || s1 + 1;
    let cartLeft;
    let fillPct;
    if (shownScore <= 0) {
      cartLeft = 0.8;
      fillPct = 0;
    } else if (shownScore <= s0) {
      cartLeft = 0.8 + (shownScore / s0) * 39.2; // 0.8% -> 40%
      fillPct = Math.max(0, cartLeft + 2);
    } else if (shownScore <= s1) {
      cartLeft = 40 + ((shownScore - s0) / Math.max(1, s1 - s0)) * 19; // 40% -> 59%
      fillPct = cartLeft + 2;
    } else {
      cartLeft = 59 + Math.min(1, (shownScore - s1) / Math.max(1, s2 - s1)) * 18; // 59% -> 77%
      fillPct = Math.min(82, cartLeft + 3);
    }
    cartWrap.style.left = `${cartLeft.toFixed(1)}%`;
    fill.style.width = `${fillPct.toFixed(1)}%`;

    if (stars !== lastCartStars) {
      lastCartStars = stars;
      cartStarsEl.innerHTML = Array.from({ length: stars }, () =>
        `<img src="${spriteUrl('hud_star')}" alt="" class="pix">`
      ).join('');
      if (stars >= 1 && stars < 3 && !b.over && !b.reached) {
        tipOnce('cart_exit', '1★ aboard! Tap the glowing exit door to bank your haul, or keep digging.');
      }
    }

    const canExit = stars >= 1 && !b.over && !b.reached;
    track.classList.toggle('exit-ready', canExit);
    track.classList.toggle('three-stars', stars >= 3);
    exitBtn.classList.toggle('ready', canExit);
    exitBtn.disabled = !canExit;
    exitBtn.title = canExit
      ? `Wheel out with ${stars}★ and bank your haul`
      : `Earn ${at[0].toLocaleString()} pts for 1★ to open the exit`;
  }

  // Row 3: Always-Visible Compact Resource Strip directly above board
  function updateResourceStrip(bumped = []) {
    const b = G.board;
    if (!b) return;
    const oresEl = document.getElementById('rsOres');
    const gemsEl = document.getElementById('rsGems');
    const divEl = document.getElementById('rsDiv');
    if (!oresEl || !gemsEl) return;

    const here = new Set([
      ...(b.def.ores || []),
      ...Object.keys(b.def.gems || {}),
      ...(b.def.base?.log ? ['wood'] : []),
    ]);

    const visibleKeys = STASH_KEYS.filter((k) => (G.bank[k] || 0) > 0 || (b.hand[k] || 0) > 0 || here.has(k));
    const oreKeys = visibleKeys.filter((k) => !GEM_KEYS.includes(k));
    const gemKeys = visibleKeys.filter((k) => GEM_KEYS.includes(k));

    const makeChips = (keys) => keys.map((k) => {
      const bankVal = G.bank[k] || 0;
      const haulVal = b.hand[k] || 0;
      const zeroCls = !bankVal && !haulVal ? ' zero' : '';
      const bumpCls = bumped.includes(k) ? ' bump' : '';
      const prismStyle = k === 'prismore' ? ' style="color:#E9D5FF"' : '';
      return `<div class="rs-item${zeroCls}${bumpCls}" data-k="${k}" title="${DROPS[k][0]}: ${bankVal}${haulVal ? ` (+${haulVal} this board)` : ''}">`
        + `<img src="${spriteUrl(k)}" alt="${DROPS[k][0]}" class="pix">`
        + `<span class="rs-val"${prismStyle}>${bankVal}${haulVal ? `<span class="rs-plus">+${haulVal}</span>` : ''}</span>`
        + `</div>`;
    }).join('');

    oresEl.innerHTML = makeChips(oreKeys);
    gemsEl.innerHTML = makeChips(gemKeys);
    oresEl.style.flexGrow = String(Math.max(1, oreKeys.length));
    gemsEl.style.flexGrow = String(Math.max(1, gemKeys.length));
    gemsEl.hidden = gemKeys.length === 0;
    divEl.hidden = gemKeys.length === 0;
  }

  // Row 5: Stitched Leather Specials Belt (NO buckle, NO stack counts, NO board Anvil) + Banked Re-Roll pouch
  function updateBeltUI() {
    const b = G.board;
    const box = document.getElementById('boardBeltSlots');
    if (!box) return;
    box.innerHTML = '';
    const cap = beltCap();

    for (let i = 0; i < BELT_MAX; i++) {
      if (i >= cap) {
        const locked = document.createElement('button');
        locked.type = 'button';
        locked.className = 'belt-pouch-locked';
        locked.setAttribute('aria-label', `Locked Belt Slot ${i + 1}`);
        locked.title = 'Unlock more belt slots at Camp Forge & Craft on the Map';
        locked.innerHTML = PIXEL_LOCK_SVG;
        locked.onclick = () => showToast('Visit Camp on the Map to unlock extra belt slots with stars.');
        box.append(locked);
        continue;
      }
      const m = G.belt[i];
      if (!m) {
        const empty = document.createElement('div');
        empty.className = 'belt-pouch empty';
        empty.setAttribute('aria-label', `Empty belt pouch ${i + 1}`);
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
        btn.addEventListener('click', () => handleDrinkPotion(i));
      } else {
        btn.addEventListener('pointerdown', (e) => drag.startEquipDrag(e, m, i));
      }
      box.append(btn);
    }

    // Banked Streak Re-Roll pouch
    const rerollBtn = document.getElementById('rerollBtn');
    const pipsEl = document.getElementById('rerollPips');
    if (rerollBtn && b) {
      const ready = b.rerollReady && !b.rerollUsed && !b.over && !b.reached;
      rerollBtn.disabled = !ready;
      rerollBtn.classList.toggle('ready', ready);
      rerollBtn.classList.toggle('used', b.rerollUsed);
      rerollBtn.title = b.rerollUsed
        ? 'Banked Re-Roll used on this board'
        : ready
          ? 'Banked Streak Re-Roll Ready! Tap to swap your tray once'
          : `Banked Streak Re-Roll (${b.rerollCharge}/${REROLL_STREAK} streak clears)`;
      if (pipsEl) {
        const lit = b.rerollUsed ? 0 : (b.rerollReady ? REROLL_STREAK : b.rerollCharge);
        pipsEl.innerHTML = Array.from({ length: REROLL_STREAK }, (_, k) => `<i class="${k < lit ? 'on' : ''}"></i>`).join('');
      }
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

  // ---- Gameplay Action Handlers ----
  function handlePiecePlace(slotIdx, r0, c0) {
    clearHint();
    const ev = placePiece(slotIdx, r0, c0);
    if (!ev) return;

    SND.place();
    const b = G.board;
    spawnPlaceSettle(ev.placed.p.cells, r0, c0, metrics.cell);
    if (ev.lines > 0) spawnLineSweep(ev.rows, ev.cols, metrics.cell);

    // Shatter particles & tossed-ore arcs originating from the exact cleared cells
    ev.broken.forEach(({ r, c, m }) => spawnBlockShatter(r, c, m, metrics.cell, 10));
    ev.haul.slice(0, 16).forEach(({ r, c, m, res }, idx) => {
      const [sx, sy] = cellCenterScreen(r, c);
      spawnOreArc(res, m, sx, sy, idx * 0.04, () => {
        updateResourceStrip([res]);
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
      SND.find();
      buzz([25, 35, 50]);
      ev.specials.forEach((sp) => {
        const [sx, sy] = cellCenterScreen(sp.r, sp.c);
        spawnFloatText(sx, sy, `${sp.title} ${sp.sub}`, '#FEF08A', 1.25);
        tipOnce('special_find', `${sp.title}! Clearing its line or blasting it adds bonus resources straight to your haul.`);
      });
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
    } else if (ev.lines >= 2) {
      SND.combo(ev.lines);
      triggerShake(ev.lines >= 3);
      buzz(ev.lines >= 3 ? [30, 25, 60] : 40);
      const [fx, fy] = brokenCenter();
      spawnFloatText(fx, fy, `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`, '#FEF08A', 1.1);
      showComboWord(`${lineName(ev.lines)} +${ev.pointsGained}`);
    } else if (ev.lines === 1) {
      SND.clear(1, b.combo);
      const [fx, fy] = brokenCenter();
      spawnFloatText(fx, fy, `+${ev.pointsGained}${b.combo > 1 ? ` · Streak ${b.combo}` : ''}`, '#FEF08A', 1.05);
    } else if (ev.streakLost) {
      SND.lost();
    } else if (ev.streakDimmed) {
      SND.dim();
    }

    if (ev.rerollChargedNow) {
      showComboWord('Streak Re-Roll Ready!');
      tipOnce('reroll_ready', 'Your Banked Streak Re-Roll is charged! Tap the brass pouch on your belt anytime to swap a tough tray once.');
    }

    if (ev.warmupCleared) {
      tipOnce('haul_intro', 'Nice clear! Mined ore and wood appear as green +numbers above the board. Reach 1★ to bank them.');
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

    syncAllBoardUI(ev.haul.map((h) => h.res));

    if (ev.reachedThreeStars) {
      SND.mined();
      buzz([30, 40, 70]);
      shownScore = b.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') {
          openResultDialog();
        }
      }, G.settings.reduce ? 180 : 520);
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
      tipOnce('sight_tip', 'Potion of Sight active! The NEXT bay now shows two pieces ahead.');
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
    ev.broken.forEach(({ r, c, m: mat }) => spawnBlockShatter(r, c, mat, metrics.cell, 10));
    ev.haul.slice(0, 16).forEach(({ r, c, m: mat, res }, idx) => {
      const [sx, sy] = cellCenterScreen(r, c);
      spawnOreArc(res, mat, sx, sy, idx * 0.04, () => updateResourceStrip([res]));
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
      if (ev.lines >= 2) showComboWord(lineName(ev.lines));
    } else if (m === 'extractor') {
      SND.prism();
      buzz(35);
    }

    ev.specials.forEach((sp) => {
      const [sx, sy] = cellCenterScreen(sp.r, sp.c);
      spawnFloatText(sx, sy, `${sp.title} ${sp.sub}`, '#FEF08A', 1.3);
    });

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

    syncAllBoardUI(ev.haul.map((h) => h.res));

    if (ev.reachedThreeStars) {
      SND.mined();
      shownScore = G.board.score;
      updateMineCartUI();
      setTimeout(() => {
        if (G.board && G.board.reached && !G.board.decided && G.screen === 'board') openResultDialog();
      }, G.settings.reduce ? 180 : 480);
    } else if (ev.caveIn) {
      SND.caveIn();
      setTimeout(() => {
        if (G.board && G.board.over && G.screen === 'board') showCaveInOverlay();
      }, G.settings.reduce ? 120 : 380);
    }
  }

  // ---- Top Row Buttons, Exit Door, Banked Re-Roll, Pause Plaque, Results, Cave-In ----
  document.getElementById('pauseBtn').addEventListener('click', openPauseDialog);

  document.getElementById('rerollBtn').addEventListener('click', () => {
    if (!useBankedReroll()) return;
    SND.reroll();
    buzz(30);
    showComboWord('Tray Re-Rolled!');
    syncAllBoardUI();
  });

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
    shownScore = b.score;
    updateMineCartUI();
    const ok = await nav.ask(
      `Wheel out with ${stars}★?`,
      'Bank your stars and every ore, gem, and wood mined on this board, then return to the Map.',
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
      'Points and unbanked haul from this attempt will start over from zero.',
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
    document.getElementById('resBody').textContent = `${b.moves} placement${b.moves === 1 ? '' : 's'} on ${b.def.tag}. Bank & Continue keeps your stars and mined haul.${keptNote}`;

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

  document.getElementById('resRetryBtn').addEventListener('click', () => {
    document.getElementById('resultDialog').close();
    if (G.board) enterBoard(G.board.idx, true);
  });

  function showCaveInOverlay() {
    const b = G.board;
    if (!b) return;
    const ov = document.getElementById('caveInOverlay');
    document.getElementById('caveInWhy').textContent = `No space left after ${b.moves} placement${b.moves === 1 ? '' : 's'}.`;
    document.getElementById('caveInScore').textContent = `${b.score.toLocaleString()} pts`;
    const canDodge = canLuckyDodge(b);
    document.getElementById('caveInNote').textContent = canDodge
      ? 'Unbanked haul from this attempt will spill unless you use Lucky Dodge.'
      : 'Unbanked haul from this attempt was lost. Your stash and belt remain safe.';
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
      if (shownScore < G.board.score) {
        const diff = G.board.score - shownScore;
        shownScore = Math.min(G.board.score, shownScore + Math.max(12, Math.ceil(diff * Math.min(1, dt * 14))));
        updateMineCartUI();
      } else if (shownScore > G.board.score) {
        shownScore = G.board.score;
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
  }

  window.addEventListener('resize', relayout);

  function enterBoard(idx, forceFresh = false) {
    drag.cancel();
    clearHint();
    clearEffects();
    document.getElementById('caveInOverlay').hidden = true;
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
    document.getElementById('caveInOverlay').hidden = !G.board.over;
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
    drag,
  };
}
