// Home Screen, Settings, Audio Dialog, Lean Visual Field Guide, Miner's Log & Ancient Core Finale.
// Implements Modern Web Guidance native <dialog> light-dismiss fallback for Safari.

import {
  DROPS, FRAG_BONUS, FRAG_MAX, GRAVITY_CHANCE, MATS, POTION_MOVES, PRISM_KEY,
  RECIPES, REROLL_STREAK, SCORE, TOOLS, WORKSHOP, ZONES, boardTag, modifierFor,
} from '../data.js';
import { LOG, decodeSave, discovered, encodeSave, streakNow } from '../meta.js';
import { spriteImg, spriteUrl } from '../assets.js';
import {
  G, completeAncientCore, currentZone, getSavedBoard, restoreSavedBoard,
  runStarsEarned, runTotalScore, saveProfile, saveRun, saveSettings,
} from '../state.js';
import { K_BOARD, K_LIFE, K_PROFILE, K_RUN, K_SETTINGS, clearAllGameStorage, lsDel, lsGet, lsSet, setSuppressWrites } from '../save.js';
import { SND, setMusicHold, unlockAudio } from '../audio.js';
import { analytics } from '../analytics.js';
import { clearToast, showToast } from './onboarding.js';

export function installDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dlg) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  document.querySelectorAll('dialog[closedby="any"]').forEach((dlg) => {
    let downOut = false;
    dlg.addEventListener('pointerdown', (e) => { downOut = outside(e, dlg); });
    dlg.addEventListener('pointerup', (e) => { if (downOut && outside(e, dlg)) dlg.close(); });
  });
}

export function createScreensController(nav) {
  // ---- Confirm / Ask Dialog ----
  let askResolve = null;
  const askDlg = document.getElementById('askDialog');

  function ask(title, text = '', yesLabel = 'Confirm', noLabel = 'Cancel') {
    clearToast();
    if (askResolve) askResolve(false);
    document.getElementById('askTitle').textContent = title;
    const textEl = document.getElementById('askText');
    textEl.textContent = text;
    textEl.hidden = !text;
    document.getElementById('askYesBtn').textContent = yesLabel;
    const noBtn = document.getElementById('askNoBtn');
    noBtn.textContent = noLabel || '';
    noBtn.hidden = !noLabel;
    if (!askDlg.open) askDlg.showModal();
    return new Promise((resolve) => {
      askResolve = (val) => {
        askResolve = null;
        if (askDlg.open) askDlg.close();
        resolve(val);
      };
    });
  }

  document.getElementById('askYesBtn').addEventListener('click', () => askResolve && askResolve(true));
  document.getElementById('askNoBtn').addEventListener('click', () => askResolve && askResolve(false));
  askDlg.addEventListener('cancel', () => { if (askResolve) askResolve(false); });

  // ---- Home Screen ----
  function renderHome() {
    const fragBar = document.getElementById('homeFrags');
    fragBar.innerHTML = '';
    const pct = Math.round(FRAG_BONUS * 100);
    for (let k = 0; k < FRAG_MAX; k++) {
      const on = k < G.fragments;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `frag-sock${on ? ' on' : ''}`;
      b.textContent = '✦';
      b.setAttribute('aria-label', on ? `Core Fragment ${k + 1}` : 'Empty Core Fragment socket');
      b.onclick = () => ask(
        on ? 'Core Fragment' : 'Empty Fragment Socket',
        on
          ? `Each Core Fragment adds +${pct}% ore and gems (additive with Weekend/Holiday boosts). You hold ${G.fragments}: +${G.fragments * pct}%.`
          : `Forge the Prism Key and reach the Ancient Core to earn a Core Fragment (+${pct}% ore and gems, up to +${FRAG_MAX * pct}%).`,
        'Got it',
        null
      );
      fragBar.append(b);
    }

    const sb = getSavedBoard();
    const contBtn = document.getElementById('homeContinueBtn');
    const playBtn = document.getElementById('homePlayBtn');
    const mapBtn = document.getElementById('homeMapBtn');

    if (sb) {
      contBtn.hidden = false;
      contBtn.textContent = `Continue Board ${boardTag(sb.idx)}`;
      playBtn.hidden = true;
      mapBtn.hidden = false;
    } else if ((G.run.done || []).length > 0 || G.life.warmupDone) {
      contBtn.hidden = true;
      playBtn.hidden = false;
      playBtn.textContent = 'Open Mine Map';
      mapBtn.hidden = true;
    } else {
      // Brand-new player drops straight onto F-1 with gentle Move-1 Warmup!
      contBtn.hidden = true;
      playBtn.hidden = false;
      playBtn.textContent = 'Start Digging';
      mapBtn.hidden = true;
    }

    const z = ZONES[currentZone()];
    document.getElementById('homeDepthLine').textContent = (G.run.done || []).length > 0
      ? `${z.name} · ${TOOLS[G.run.tool || 0].name}`
      : 'Ready at the edge of The Forest';

    const mod = modifierFor(G.run.day);
    const boostBanner = document.getElementById('homeBoostBanner');
    if (mod) {
      boostBanner.hidden = false;
      document.getElementById('homeBoostIcon').src = spriteUrl(mod.strong ? 'gem_diamond' : 'ore_gold');
      document.getElementById('homeBoostTitle').textContent = mod.name;
      document.getElementById('homeBoostDesc').textContent = mod.desc;
    } else {
      boostBanner.hidden = true;
    }

    const st = streakNow(G.life, G.run.day);
    document.getElementById('homeStreakText').textContent = st > 0 ? `${st}-day digging streak` : 'Calm own-pace descent';
    syncSoundButtons();
  }

  document.getElementById('homeContinueBtn').addEventListener('click', () => {
    const sb = getSavedBoard();
    if (!sb) { nav.openMap(); return; }
    restoreSavedBoard(sb);
    nav.resumeBoard();
  });

  document.getElementById('homePlayBtn').addEventListener('click', () => {
    if ((G.run.done || []).length === 0 && !G.life.warmupDone) {
      // Pure Just-In-Time Onboarding: drop brand-new players straight onto F-1!
      nav.playBoard(0, true);
    } else {
      nav.openMap();
    }
  });

  document.getElementById('homeMapBtn').addEventListener('click', () => nav.openMap());
  document.getElementById('homeSettingsBtn').addEventListener('click', openSettings);
  document.getElementById('homeLogBtn').addEventListener('click', () => openLog('Stats'));

  // ---- Non-Obtrusive Anchored Sound Popover ----
  const soundPop = document.getElementById('soundPop');
  let soundAnchor = null;

  function closeSoundPop() {
    if (soundPop) soundPop.hidden = true;
    soundAnchor = null;
  }

  function openSoundPopAt(anchorBtn) {
    if (!soundPop || !anchorBtn) return;
    syncSoundButtons();
    soundPop.hidden = false;
    const r = anchorBtn.getBoundingClientRect();
    const popW = soundPop.offsetWidth || 252;
    const popH = soundPop.offsetHeight || 168;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.right - popW));
    const top = Math.max(12, Math.min(window.innerHeight - popH - 12, r.bottom + 8));
    soundPop.style.left = `${Math.round(left)}px`;
    soundPop.style.top = `${Math.round(top)}px`;
  }

  function syncSoundButtons() {
    const muted = !G.settings.sfxOn && !G.settings.musicOn;
    document.querySelectorAll('.sound-trigger').forEach((btn) => {
      btn.classList.toggle('muted', muted);
      btn.setAttribute('aria-pressed', String(!muted));
    });
    document.getElementById('musicToggle').checked = !!G.settings.musicOn;
    document.getElementById('sfxToggle').checked = !!G.settings.sfxOn;
    document.getElementById('musicSlider').value = String(G.settings.musicVol);
    document.getElementById('sfxSlider').value = String(G.settings.sfxVol);
    document.getElementById('musicSlider').disabled = !G.settings.musicOn;
    document.getElementById('sfxSlider').disabled = !G.settings.sfxOn;
  }

  document.querySelectorAll('.sound-trigger').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearToast();
      unlockAudio();
      if (soundPop && !soundPop.hidden && soundAnchor === btn) {
        closeSoundPop();
      } else {
        soundAnchor = btn;
        openSoundPopAt(btn);
      }
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!soundPop || soundPop.hidden) return;
    if (soundPop.contains(e.target) || e.target.closest('.sound-trigger')) return;
    closeSoundPop();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && soundPop && !soundPop.hidden) closeSoundPop();
  });
  document.getElementById('musicToggle').addEventListener('change', (e) => {
    G.settings.musicOn = e.target.checked;
    saveSettings();
    unlockAudio();
    syncSoundButtons();
  });
  document.getElementById('sfxToggle').addEventListener('change', (e) => {
    G.settings.sfxOn = e.target.checked;
    saveSettings();
    unlockAudio();
    syncSoundButtons();
    if (G.settings.sfxOn) SND.vol();
  });
  document.getElementById('musicSlider').addEventListener('input', (e) => {
    G.settings.musicVol = Number(e.target.value);
    saveSettings();
  });
  document.getElementById('sfxSlider').addEventListener('input', (e) => {
    G.settings.sfxVol = Number(e.target.value);
    saveSettings();
  });
  document.getElementById('sfxSlider').addEventListener('change', () => {
    unlockAudio();
    SND.vol();
  });

  // ---- Settings Dialog ----
  const DIFF_NOTES = {
    casual: 'Forgiving piece dealer with steady placements and generous breathing room.',
    challenging: 'Stingier dealer that rewards careful planning with +20% ore & gems and 1.3× Fossils & Treasure.',
  };

  function syncSettingsUI() {
    const diff = G.settings.diff || 'casual';
    document.querySelectorAll('.seg-btn[data-diff]').forEach((btn) => {
      const on = btn.dataset.diff === diff;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
    document.getElementById('diffNote').textContent = DIFF_NOTES[diff];
    document.getElementById('reduceMotionToggle').checked = !!G.settings.reduce;
    document.getElementById('largeTextToggle').checked = !!G.settings.large;
    const aRow = document.getElementById('analyticsRow');
    aRow.hidden = !analytics.canConfigure();
    document.getElementById('analyticsToggle').checked = analytics.isOn();
    document.getElementById('saveCodeBox').hidden = true;
  }

  function openSettings() {
    clearToast();
    syncSettingsUI();
    const dlg = document.getElementById('settingsDialog');
    if (!dlg.open) dlg.showModal();
  }

  document.getElementById('setCloseBtn').addEventListener('click', () => document.getElementById('settingsDialog').close());
  document.querySelectorAll('.seg-btn[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      G.settings.diff = btn.dataset.diff;
      saveSettings();
      syncSettingsUI();
    });
  });
  document.getElementById('reduceMotionToggle').addEventListener('change', (e) => {
    G.settings.reduce = e.target.checked;
    saveSettings();
  });
  document.getElementById('largeTextToggle').addEventListener('change', (e) => {
    G.settings.large = e.target.checked;
    saveSettings();
  });
  document.getElementById('analyticsToggle').addEventListener('change', (e) => {
    analytics.setOptOut(!e.target.checked);
  });

  document.getElementById('backupCodeBtn').addEventListener('click', () => {
    saveProfile();
    saveRun();
    saveSettings();
    const code = encodeSave({
      profile: lsGet(K_PROFILE) || { bank: G.bank, belt: G.belt, fragments: G.fragments, potions: G.potions },
      life: G.life,
      settings: G.settings,
      run: lsGet(K_RUN) || G.run,
    });
    const box = document.getElementById('saveCodeBox');
    const txt = document.getElementById('saveCodeText');
    txt.value = code;
    txt.readOnly = true;
    document.getElementById('copySaveCodeBtn').hidden = false;
    document.getElementById('applySaveCodeBtn').hidden = true;
    document.getElementById('saveCodeMsg').textContent = 'Copy and keep this code safe to restore your progress later.';
    box.hidden = false;
  });

  document.getElementById('restoreCodeBtn').addEventListener('click', () => {
    const box = document.getElementById('saveCodeBox');
    const txt = document.getElementById('saveCodeText');
    txt.value = '';
    txt.readOnly = false;
    document.getElementById('copySaveCodeBtn').hidden = true;
    document.getElementById('applySaveCodeBtn').hidden = false;
    document.getElementById('saveCodeMsg').textContent = 'Paste a Deepcore-agy save code here to restore.';
    box.hidden = false;
  });

  document.getElementById('copySaveCodeBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById('saveCodeText').value);
      showToast('Save code copied!');
    } catch {
      document.getElementById('saveCodeText').select();
      showToast('Select the code above and copy it.');
    }
  });

  document.getElementById('applySaveCodeBtn').addEventListener('click', async () => {
    const decoded = decodeSave(document.getElementById('saveCodeText').value);
    if (!decoded) {
      document.getElementById('saveCodeMsg').textContent = 'That save code did not look right. Check that you copied all of it.';
      return;
    }
    const ok = await ask('Restore this save?', 'This replaces the local progress on this device.', 'Restore', 'Cancel');
    if (!ok) return;
    lsSet(K_PROFILE, decoded.profile);
    if (decoded.life) lsSet(K_LIFE, decoded.life);
    if (decoded.settings) lsSet(K_SETTINGS, decoded.settings);
    if (decoded.run) lsSet(K_RUN, decoded.run);
    lsDel(K_BOARD);
    setSuppressWrites(true);
    location.reload();
  });

  document.getElementById('resetProgressBtn').addEventListener('click', async () => {
    const ok = await ask(
      'Erase all progress?',
      'Your run, stash, tools, stars, and discovery log will be permanently cleared from this device.',
      'Erase Everything',
      'Cancel'
    );
    if (!ok) return;
    clearAllGameStorage();
    location.reload();
  });

  // ---- Lean Visual Field Guide (Zero Tutorial Replay Clutter!) ----
  const GUIDE_TABS = {
    Play: () => `
      <h3 class="guide-sec-h">How to Dig</h3>
      <div class="guide-card">
        <img src="${spriteUrl('block_topsoil')}" alt="" class="pix">
        <div><strong>Place Pieces &amp; Clear Veins</strong><p>Drag pieces from your 3-piece tray onto the 8×8 board. Fill any complete row or column to shatter blocks and mine every branch, ore, and gem inside it.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('hud_cart')}" alt="" class="pix">
        <div><strong>Mine Cart &amp; Cave Exit</strong><p>Everything you mine fills your Mine Cart visibly along the rail. Tap the cart anytime to inspect your current haul, and once 1★ lights up in front of the track, tap the glowing Cave Exit Doorway to bank your haul—or push to 3★!</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('icon_reroll')}" alt="" class="pix">
        <div><strong>Streak Piece Re-Roll</strong><p>Maintain a streak across ${REROLL_STREAK} placements (contiguous or across shorter streaks) to fill the corner Re-Roll icon on each tray piece. Tap a glowing Re-Roll icon to swap just that piece and reset the charge.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('hud_hint')}" alt="" class="pix">
        <div><strong>Lantern Hints</strong><p>Stuck on a tight board? Tap Hint to highlight the best move. Hints cost 5, 10, then 20 coal per board.</p></div>
      </div>

      <h3 class="guide-sec-h">Scoring</h3>
      <div class="guide-scoring-box">
        <div class="score-grid">
          <div><span>Block placed</span><strong>+${SCORE.block}</strong></div>
          <div><span>Line cleared</span><strong>+${SCORE.line}</strong></div>
          <div><span>Double clear</span><strong>+${SCORE.combo[2]}</strong></div>
          <div><span>Triple clear</span><strong>+${SCORE.combo[3]}</strong></div>
          <div><span>Quad clear</span><strong>+${SCORE.combo[4]}</strong></div>
          <div><span>All Clear</span><strong>+5% of 3★</strong></div>
        </div>
        <p class="score-streak-line">Consecutive clears build a streak (+${SCORE.streakStep} per step, up to +${SCORE.streakMax}).</p>
        <p class="score-zero-rule">Specials and potions never add or subtract points.</p>
      </div>
    `,
    Gear: () => `
      <h3 class="guide-sec-h">Camp Forge &amp; Belt</h3>
      <div class="guide-card">
        <img src="${spriteUrl('hud_home')}" alt="" class="pix">
        <div><strong>Camp Forge &amp; Craft</strong><p>Tap Camp beside the first board of any layer on the Map to forge tools, unlock belt slots with stars, build stations, and stock your belt.</p></div>
      </div>
      ${RECIPES.map((rc) => `
        <div class="guide-card">
          <img src="${spriteUrl(rc.m)}" alt="" class="pix">
          <div><strong>${MATS[rc.m].name}</strong><p>${rc.desc}</p></div>
        </div>
      `).join('')}
      <div class="guide-card">
        <img src="${spriteUrl('icon_prism_key')}" alt="" class="pix glow-prism">
        <div><strong>${PRISM_KEY.name}</strong><p>${PRISM_KEY.desc} Forged from 22 Prism Ore, 8 Gold, and 3 Diamonds.</p></div>
      </div>
    `,
    Finds: () => `
      <h3 class="guide-sec-h">Rare Finds</h3>
      <div class="guide-card">
        <img src="${spriteUrl('icon_fossil')}" alt="" class="pix">
        <div><strong>Fossil</strong><p>Glows golden on full-brightness cavern rock. Clear its line or blast it to collect 6–10 Bone for deep-layer potions.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('icon_treasure')}" alt="" class="pix">
        <div><strong>Buried Treasure</strong><p>Yields a generous cache of Iron, Gold, Emeralds, or Diamonds. Never deleted by a Blast Charge!</p></div>
      </div>

      <h3 class="guide-sec-h">Branches &amp; Ores</h3>
      <div class="guide-card">
        <img src="${spriteUrl('ore_branch')}" alt="" class="pix">
        <div><strong>Branch</strong><p>Sturdy forest branches embedded in Topsoil and Dirt. Builds tool handles, the Workbench, and the Brewing Table.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_bone')}" alt="" class="pix">
        <div><strong>Bone</strong><p>Mined in Topsoil, Dirt, and Fossils across every layer. Forges Bone Tools and brews all Potions.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_coal')}" alt="" class="pix">
        <div><strong>Coal</strong><p>Found in every cavern layer. Fuels Hints, the Workbench, Equipment, and Steel Tools.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_copper')}" alt="" class="pix">
        <div><strong>Copper</strong><p>Appears from Limestone Caves onward. Forges Copper Tools and core mining equipment.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_iron')}" alt="" class="pix">
        <div><strong>Iron</strong><p>Common from Slate Caverns down (with double-vein Iron-Rich boards). Essential for Iron &amp; Steel Tools.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_gold')}" alt="" class="pix glow-gold">
        <div><strong>Gold</strong><p>Precious ore from Granite Halls onward and inside Buried Treasure. Fuels Sledgehammer, Potions, and the Prism Key.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_meteorite')}" alt="" class="pix">
        <div><strong>Pallasite Meteorite</strong><p>Alien iron-olivine ore embedded in Basalt, Magmastone, and The Crust. Needed for Diamond Tools and deep crafting.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_prism')}" alt="" class="pix glow-prism">
        <div><strong>Prism Ore</strong><p>First glimpsed rarely in Basalt Depths, then regularly in Magmastone and The Crust. Forges the Prism Key, Matter Extractor, and Potion of Gravity.</p></div>
      </div>

      <h3 class="guide-sec-h">Gems</h3>
      <div class="guide-card">
        <img src="${spriteUrl('gem_ruby')}" alt="" class="pix glow-ruby">
        <div><strong>Ruby</strong><p>Appears from Limestone Caves downward. Used to brew Potions, Sledgehammer, and the Brewing Table.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('gem_emerald')}" alt="" class="pix glow-gem">
        <div><strong>Emerald</strong><p>Rare green gem from Slate Caverns downward and Buried Treasure. Key ingredient for Matter Extractor and Potions.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('gem_diamond')}" alt="" class="pix glow-gem">
        <div><strong>Diamond</strong><p>Rarest deep gem from Granite Halls downward. Forges Diamond Tools, Potion of Gravity, and the Prism Key.</p></div>
      </div>
    `,
  };

  function openGuide(tab = 'Play') {
    clearToast();
    const tabsEl = document.getElementById('guideTabs');
    const bodyEl = document.getElementById('guideBody');
    tabsEl.innerHTML = '';
    Object.keys(GUIDE_TABS).forEach((name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `px-btn tab-btn${name === tab ? ' active' : ''}`;
      btn.textContent = name;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(name === tab));
      btn.onclick = () => openGuide(name);
      tabsEl.append(btn);
    });
    bodyEl.innerHTML = GUIDE_TABS[tab]();
    bodyEl.scrollTop = 0;
    const dlg = document.getElementById('guideDialog');
    if (!dlg.open) dlg.showModal();
  }

  document.getElementById('guideCloseBtn').addEventListener('click', () => document.getElementById('guideDialog').close());

  // ---- Discovery Log & Stats Dialog ----
  function openLog(tab = 'Stats') {
    clearToast();
    const tabsEl = document.getElementById('logTabs');
    const bodyEl = document.getElementById('logBody');
    tabsEl.innerHTML = '';
    ['Stats', 'Discovery Log'].forEach((name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `px-btn tab-btn${name === tab ? ' active' : ''}`;
      btn.textContent = name;
      btn.onclick = () => openLog(name);
      tabsEl.append(btn);
    });

    if (tab === 'Stats') {
      const st = streakNow(G.life, G.run.day);
      const deep = ZONES[Math.max(G.life.records.deepest || 0, currentZone())];
      bodyEl.innerHTML = `
        <div class="stat-grid">
          <div class="stat-box"><strong>${(G.life.points || 0).toLocaleString()}</strong><span>Total Points</span></div>
          <div class="stat-box"><strong>${(G.life.stars || 0).toLocaleString()}</strong><span>Stars Earned</span></div>
          <div class="stat-box"><strong>${st}</strong><span>Day Streak</span></div>
        </div>
        <div class="guide-card">
          <img src="${spriteUrl('tool_' + TOOLS[G.run.tool || 0].id)}" alt="" class="pix">
          <div><strong>Deepest Layer Reached</strong><p>${deep.name} · ${(G.life.cleared || 0).toLocaleString()} boards cleared · ${G.fragments} Core Fragment${G.fragments === 1 ? '' : 's'}</p></div>
        </div>
        <div class="guide-card">
          <img src="${spriteUrl('icon_reroll')}" alt="" class="pix">
          <div><strong>Personal Records</strong><p>Best Board: ${(G.life.records.bestBoard || 0).toLocaleString()} pts · Longest Streak: ${G.life.records.bestCombo || 0} · Most Lines at Once: ${G.life.records.bestLines || 0}</p></div>
        </div>
      `;
    } else {
      const got = LOG.filter((e) => discovered(G.life, e)).length;
      const groups = [...new Set(LOG.map((e) => e.group))];
      bodyEl.innerHTML = `<p class="modal-note">${got} of ${LOG.length} discovered. Dig deeper and craft at Camp to fill your field notes.</p>`
        + groups.map((grp) => {
          const items = LOG.filter((e) => e.group === grp);
          return `<h3 class="guide-sec-h">${grp}</h3><div class="log-grid">`
            + items.map((e) => {
              const found = discovered(G.life, e);
              const count = found && e.kind === 'mined' ? `<small>×${(G.life.mined[e.id] || 0).toLocaleString()}</small>` : '';
              return `<div class="log-cell${found ? '' : ' undiscovered'}" title="${found ? e.note : 'Undiscovered'}">`
                + `<img src="${spriteUrl(e.sprite)}" alt="" class="pix">`
                + `<span>${found ? e.name : '???'}</span>${count}</div>`;
            }).join('')
            + `</div>`;
        }).join('');
    }
    bodyEl.scrollTop = 0;
    const dlg = document.getElementById('logDialog');
    if (!dlg.open) dlg.showModal();
  }

  document.getElementById('logCloseBtn').addEventListener('click', () => document.getElementById('logDialog').close());

  // ---- Ancient Core Finale ----
  let coreRaf = 0;
  let coreDone = false;
  let coreStart = 0;
  let coreFlash = 0;

  function coreSocket() {
    const cv = document.getElementById('coreCanvas');
    const w = cv.clientWidth || window.innerWidth;
    const h = cv.clientHeight || window.innerHeight;
    const u = Math.min(w / 10, h / 16);
    return { x: w / 2, y: h * 0.45 - u * 0.8, u, w, h };
  }

  function drawCoreFrame(now) {
    const cv = document.getElementById('coreCanvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || window.innerWidth;
    const h = cv.clientHeight || window.innerHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const S = coreSocket();
    const u = S.u;
    const t = G.settings.reduce ? 0 : (now - coreStart) / 1000;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0D0616');
    bg.addColorStop(0.58, '#280E10');
    bg.addColorStop(1, '#5A1B0A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Temple terraces & pillars
    const sea = h * 0.64;
    ctx.fillStyle = '#B8330E';
    ctx.fillRect(0, sea, w, h - sea);
    ctx.fillStyle = '#F97316';
    ctx.fillRect(0, sea, w, 4);

    [[7.0, '#443554'], [5.6, '#564469'], [4.2, '#6A5680']].forEach(([wd, col], k) => {
      ctx.fillStyle = col;
      ctx.fillRect(S.x - (wd / 2) * u, sea - (k + 1) * u * 0.65, wd * u, u * 0.65);
    });
    const top = sea - u * 1.95;
    const ph = u * 3.0;
    ctx.fillStyle = '#7E6A96';
    ctx.fillRect(S.x - 2.0 * u, top - ph, u * 0.55, ph);
    ctx.fillRect(S.x + 1.45 * u, top - ph, u * 0.55, ph);
    ctx.fillStyle = '#9D88B8';
    ctx.fillRect(S.x - 2.4 * u, top - ph - u * 0.35, 4.8 * u, u * 0.35);

    const pulse = G.settings.reduce ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.5);
    const g = ctx.createRadialGradient(S.x, S.y, 0, S.x, S.y, u * (coreDone ? 2.6 + coreFlash * 5 : 1.7));
    g.addColorStop(0, `rgba(232, 121, 249, ${(coreDone ? 0.92 : 0.32 + 0.25 * pulse).toFixed(2)})`);
    g.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(S.x - u * 6, S.y - u * 6, u * 12, u * 12);

    if (!coreDone) {
      ctx.strokeStyle = `rgba(243, 232, 255, ${(0.55 + 0.4 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(S.x - u * 0.65, S.y - u * 0.65, u * 1.3, u * 1.3);
      ctx.setLineDash([]);
    } else {
      const portalImg = spriteImg('icon_portal');
      const r = u * (0.65 + coreFlash * 1.2);
      if (portalImg) ctx.drawImage(portalImg, S.x - r, S.y - r, r * 2, r * 2);
      if (coreFlash > 0.85) {
        ctx.fillStyle = `rgba(255, 255, 255, ${((coreFlash - 0.85) / 0.15).toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    if (G.screen === 'core') coreRaf = requestAnimationFrame(drawCoreFrame);
  }

  function activateCorePortal() {
    if (coreDone) return;
    coreDone = true;
    document.getElementById('corePortalPiece').hidden = true;
    document.getElementById('coreHint').hidden = true;
    SND.portal();
    const t0 = performance.now();
    const dur = G.settings.reduce ? 350 : 2200;
    const step = () => {
      coreFlash = Math.min(1, (performance.now() - t0) / dur);
      if (coreFlash < 1) requestAnimationFrame(step);
      else showCoreTally();
    };
    requestAnimationFrame(step);
  }

  function showCoreTally() {
    const modal = document.getElementById('coreTallyModal');
    const days = Math.max(1, G.run.days || 1);
    const stars = runStarsEarned();
    const total = runTotalScore();
    const nextFrags = Math.min(FRAG_MAX, (G.fragments || 0) + 1);
    document.getElementById('coreTallyLine').textContent = `You reached the heart of the world in ${days} day${days === 1 ? '' : 's'}.`;
    document.getElementById('coreTallyRows').innerHTML = `
      <div><span>Boards Cleared</span><strong>${(G.run.done || []).length}</strong></div>
      <div><span>Stars Earned</span><strong>${stars} ★</strong></div>
    `;
    document.getElementById('coreTallyTotal').textContent = total.toLocaleString();
    document.getElementById('coreFragText').textContent = nextFrags >= FRAG_MAX
      ? 'All 5 Core Fragments held (+15% max permanent ore & gem boost)!'
      : `Core Fragment #${nextFrags} earned (+${nextFrags * 3}% ore & gems on future runs).`;
    document.getElementById('coreNameInput').value = G.life.lastName || '';
    modal.hidden = false;
  }

  // Portal drag-or-tap placement
  {
    const piece = document.getElementById('corePortalPiece');
    let pDrag = null;
    piece.addEventListener('pointerdown', (e) => {
      if (coreDone) return;
      e.preventDefault();
      unlockAudio();
      const r = piece.getBoundingClientRect();
      pDrag = { id: e.pointerId, x0: r.left + r.width / 2, y0: r.top + r.height / 2, moved: 0 };
      try { piece.setPointerCapture(e.pointerId); } catch {}
    });
    piece.addEventListener('pointermove', (e) => {
      if (!pDrag || e.pointerId !== pDrag.id) return;
      pDrag.moved = Math.max(pDrag.moved, Math.hypot(e.clientX - pDrag.x0, e.clientY - pDrag.y0));
      piece.style.transform = `translate(calc(-50% + ${e.clientX - pDrag.x0}px), ${e.clientY - pDrag.y0 - 32}px)`;
    });
    const endP = (e) => {
      if (!pDrag || e.pointerId !== pDrag.id) return;
      const moved = pDrag.moved;
      pDrag = null;
      const S = coreSocket();
      const dist = Math.hypot(e.clientX - S.x, (e.clientY - 32) - S.y);
      if (dist < S.u * 1.9 || moved < 10) activateCorePortal();
      else piece.style.transform = 'translateX(-50%)';
    };
    piece.addEventListener('pointerup', endP);
    piece.addEventListener('pointercancel', () => { pDrag = null; piece.style.transform = 'translateX(-50%)'; });
    piece.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') activateCorePortal(); });
  }

  document.getElementById('coreFinishBtn').addEventListener('click', () => {
    const name = document.getElementById('coreNameInput').value;
    cancelAnimationFrame(coreRaf);
    setMusicHold(false);
    completeAncientCore(name);
    document.getElementById('coreTallyModal').hidden = true;
    nav.openHome();
  });

  function openCore() {
    coreDone = false;
    coreFlash = 0;
    coreStart = performance.now();
    document.getElementById('coreTallyModal').hidden = true;
    const piece = document.getElementById('corePortalPiece');
    piece.hidden = false;
    piece.style.transform = 'translateX(-50%)';
    document.getElementById('coreHint').hidden = false;
    setMusicHold(true);
    SND.core();
    nav.showScreen('core');
    cancelAnimationFrame(coreRaf);
    coreRaf = requestAnimationFrame(drawCoreFrame);
  }

  return {
    ask,
    renderHome,
    openSettings,
    openGuide,
    openLog,
    openCore,
    activateCorePortal,
    syncSoundButtons,
  };
}
