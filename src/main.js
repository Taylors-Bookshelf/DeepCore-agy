// Application entry point:
// 1. Preloads all 51 finalized 32x32 PNG sprites cleanly before first paint
// 2. Initializes persistent state, audio, and unified pixel-craft UI screens
// 3. Enforces compact-phone portrait lock (while preserving tablet/iPad 2-column landscape!)
// 4. Exposes localhost-only `?debug` test hooks for honest automated verification

import { CONFIG } from './config.js';
import { SPRITE_PATHS, SPRITES, preloadSprites } from './assets.js';
import {
  MATS, RECIPES, TOOLS, WORKSHOP, ZONES, boardParams, boostMultipliers, modifierFor,
} from './data.js';
import { SHAPES, SHAPE_STRS } from './core.js';
import {
  G, applySettingsToRuntime, bankCurrentBoard, beltCap, buildWorkshopItem,
  checkDay, craftRecipe, forgeNextTool, forgePrismKey, getSavedBoard, loadAll,
  restoreSavedBoard, saveBoard, saveProfile, saveRun, saveSettings, startBoard,
  useBankedReroll, useLuckyDodge,
} from './state.js';
import { decodeSave, encodeSave } from './meta.js';
import { SND, getAudioStatus } from './audio.js';
import { analytics } from './analytics.js';
import { createBoardController } from './ui/board.js';
import { createMapController } from './ui/map.js';
import { createCraftController } from './ui/craft.js';
import { createScreensController, installDialogLightDismissFallback } from './ui/screens.js';
import { clearToast } from './ui/onboarding.js';

function updateOrientationLock() {
  const overlay = document.getElementById('rotateOverlay');
  if (!overlay) return;
  const isPhoneLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 520;
  overlay.hidden = !isPhoneLandscape;
}

async function boot() {
  const statusEl = document.getElementById('bootStatus');
  try {
    await preloadSprites();
  } catch (err) {
    if (statusEl) statusEl.textContent = 'Could not load sprites. Reload to retry.';
    console.error(err);
    return;
  }

  loadAll();
  installDialogLightDismissFallback();

  let boardCtrl = null;
  let mapCtrl = null;
  let craftCtrl = null;
  let screensCtrl = null;

  const nav = {
    showScreen(which) {
      clearToast();
      G.screen = which;
      document.body.dataset.screen = which;
      analytics.setScreen(which);
      document.getElementById('screenHome').hidden = which !== 'home';
      document.getElementById('screenBoard').hidden = which !== 'board';
      document.getElementById('screenMap').hidden = which !== 'map';
      document.getElementById('screenCraft').hidden = which !== 'craft';
      document.getElementById('screenCore').hidden = which !== 'core';
      const soundPop = document.getElementById('soundPop');
      if (soundPop) soundPop.hidden = true;
      document.documentElement.style.setProperty('--shell', '#555D69');
      analytics.track('screen_view', { screen: which });
    },
    openHome() {
      if (G.screen === 'board' && G.board) saveBoard();
      screensCtrl.renderHome();
      nav.showScreen('home');
    },
    openMap(opts = {}) {
      if (G.screen === 'board' && G.board) saveBoard();
      mapCtrl.openMap(opts);
    },
    openCraft(zoneIdx = 0) {
      craftCtrl.openCraft(zoneIdx);
    },
    playBoard(idx, fresh = true) {
      boardCtrl.enterBoard(idx, fresh);
    },
    resumeBoard() {
      boardCtrl.resumeCurrentBoard();
    },
    openSettings() {
      screensCtrl.openSettings();
    },
    openGuide(tab = 'Play') {
      screensCtrl.openGuide(tab);
    },
    openCore() {
      screensCtrl.openCore();
    },
    ask(title, text, yesLabel, noLabel) {
      return screensCtrl.ask(title, text, yesLabel, noLabel);
    },
  };

  screensCtrl = createScreensController(nav);
  boardCtrl = createBoardController(nav);
  mapCtrl = createMapController(nav);
  craftCtrl = createCraftController(nav);

  window.addEventListener('resize', updateOrientationLock);
  window.addEventListener('orientationchange', updateOrientationLock);
  window.addEventListener('pagehide', () => {
    if (G.screen === 'board' && G.board) saveBoard();
    saveProfile();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (G.screen === 'board' && G.board) saveBoard();
      saveProfile();
    }
  });

  updateOrientationLock();
  const homeVer = document.getElementById('homeVer');
  if (homeVer) homeVer.textContent = `Deepcore Blocks v${CONFIG.displayVersion}`;
  const settingsVer = document.getElementById('settingsVer');
  if (settingsVer) settingsVer.textContent = `Deepcore Blocks v${CONFIG.displayVersion} · Local offline-first save`;
  nav.openHome();

  const veil = document.getElementById('bootVeil');
  if (veil) veil.hidden = true;
  window.__dcAgyReady = true;

  // Register Service Worker offline cache on http(s) non-localhost or standard PWA host
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Localhost-only ?debug hooks for Playwright E2E & bug-regression verification
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && /[?&]debug\b/.test(location.search)) {
    window.__deepcore = {
      SPRITES,
      SPRITE_PATHS,
      G,
      MATS,
      RECIPES,
      TOOLS,
      WORKSHOP,
      ZONES,
      SHAPES,
      SHAPE_STRS,
      SND,
      analytics,
      boostMultipliers,
      modifierFor,
      boardParams,
      getAudioStatus,
      test: {
        startBoard: (idx) => { boardCtrl.enterBoard(idx, true); return G.board; },
        resumeSaved: () => { const sb = getSavedBoard(); if (!sb) return null; restoreSavedBoard(sb); boardCtrl.resumeCurrentBoard(); return G.board; },
        place: (slot, r, c) => boardCtrl.handlePiecePlace(slot, r, c),
        equip: (slot, m, target) => boardCtrl.handleEquipDrop(slot, m, target),
        drink: (slot) => boardCtrl.handleDrinkPotion(slot),
        reroll: () => { const ok = useBankedReroll(); boardCtrl.syncAllBoardUI(); return ok; },
        setCell: (r, c, m) => { if (G.board) { G.board.grid[r][c] = m; saveBoard(); } },
        setPieces: (ps) => { if (G.board) { G.board.pieces = ps; saveBoard(); boardCtrl.syncAllBoardUI(); } },
        setNext: (p1, p2 = null) => { if (G.board) { G.board.nextPiece = p1; G.board.nextPiece2 = p2; saveBoard(); boardCtrl.syncAllBoardUI(); } },
        setScore: (s) => { if (G.board) { G.board.score = s; saveBoard(); boardCtrl.snapScore(); boardCtrl.syncAllBoardUI(); } },
        setRerollReady: () => { if (G.board) { G.board.rerollCharge = 3; G.board.rerollReady = true; G.board.rerollUsed = false; saveBoard(); boardCtrl.syncAllBoardUI(); } },
        giveBank: (o) => { Object.assign(G.bank, o); saveProfile(); if (G.screen === 'board') boardCtrl.syncAllBoardUI(); },
        setBelt: (arr) => { G.belt = arr.slice(0, 3); saveProfile(); if (G.screen === 'board') boardCtrl.syncAllBoardUI(); },
        unlockWorkshop: (id) => { G.run.wk[id] = 1; saveRun(); if (G.screen === 'board') boardCtrl.syncAllBoardUI(); },
        markDone: (arr) => { G.run.done = arr.slice(); saveRun(); },
        setTool: (t) => { G.run.tool = t; saveRun(); },
        forgeNextTool,
        forgePrismKey,
        buildWorkshopItem,
        craftRecipe,
        bankCurrentBoard,
        useLuckyDodge,
        checkDay,
        encodeSave,
        decodeSave,
        openMap: () => nav.openMap(),
        openCraft: (z = 0) => nav.openCraft(z),
        openHome: () => nav.openHome(),
        openPause: () => boardCtrl.openPauseDialog(),
        openSettings: () => nav.openSettings(),
        openGuide: (t = 'Play') => nav.openGuide(t),
        openLog: (t = 'Discovery Log') => screensCtrl.openLog(t),
        openCore: () => nav.openCore(),
        activateCorePortal: () => screensCtrl.activateCorePortal(),
        setSettings: (patch) => { Object.assign(G.settings, patch); saveSettings(); applySettingsToRuntime(); },
        getSavedBoard,
        syncUI: () => boardCtrl.syncAllBoardUI(),
        beltCap,
        drag: boardCtrl.drag,
      },
    };
  }
}

boot();
