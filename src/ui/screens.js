// Home Screen, Settings, Audio Dialog, Lean Visual Field Guide, Miner's Log & Ancient Core Finale.
// Implements Modern Web Guidance native <dialog> light-dismiss fallback for Safari.

import {
  CORE_IDX, DROPS, FRAG_BONUS, FRAG_MAX, MATS, PRISM_KEY,
  RECIPES, SCORE, TOOLS, WORKSHOP, ZONES, boardTag, modifierFor, toolCost,
} from '../data.js';
import { LOG, decodeSave, discovered, encodeSave, streakNow } from '../meta.js';
import { spriteImg, spriteUrl } from '../assets.js';
import {
  G, completeAncientCore, currentZone, frontier, getSavedBoard, isUnlocked, restoreSavedBoard,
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
  // The next board that can be played right now, or -1 when a tool (or the Core) is what comes next.
  function nextDig() {
    const f = frontier();
    return f < CORE_IDX && isUnlocked(f) ? f : -1;
  }

  // "Iron Tools: 8/40 Iron": the next tool and the ore furthest from done.
  function toolGoal() {
    const tier = (G.run.tool || 0) + 1;
    const goal = tier < TOOLS.length ? { name: TOOLS[tier].name, cost: toolCost(tier) } : G.run.prismKey ? null : PRISM_KEY;
    if (!goal) return PRISM_KEY.name;
    const short = Object.entries(goal.cost)
      .map(([k, need]) => ({ k, need, have: Math.min(need, G.bank[k] || 0) }))
      .sort((a, b) => a.have / a.need - b.have / b.need)[0];
    return short.have >= short.need ? `${goal.name} ready to forge` : `${goal.name} ${short.have}/${short.need} ${DROPS[short.k][0]}`;
  }

  function renderHome() {
    const fragBar = document.getElementById('homeFrags');
    fragBar.innerHTML = '';
    const pct = Math.round(FRAG_BONUS * 100);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'homeFragsBtn';
    btn.className = 'frag-bar-btn';
    btn.setAttribute('aria-label', `Core Fragments: ${G.fragments} of ${FRAG_MAX}`);
    btn.title = `Core Fragments: ${G.fragments}/${FRAG_MAX} (+${G.fragments * pct}% ore & gems)`;
    for (let k = 0; k < FRAG_MAX; k++) {
      const on = k < G.fragments;
      const pip = document.createElement('span');
      pip.className = `frag-sock${on ? ' on' : ''}`;
      pip.setAttribute('aria-hidden', 'true');
      pip.textContent = '✦';
      btn.append(pip);
    }
    btn.onclick = () => ask(
      G.fragments > 0 ? 'Core Fragments' : 'Core Fragment Sockets',
      G.fragments > 0
        ? `Each Core Fragment adds +${pct}% ore and gems (additive with Weekend/Holiday boosts). You hold ${G.fragments} of ${FRAG_MAX}: +${G.fragments * pct}%.`
        : `Forge the Prism Key and reach the Ancient Core to earn a Core Fragment (+${pct}% ore and gems, up to +${FRAG_MAX * pct}%).`,
      'Got it',
      null
    );
    fragBar.append(btn);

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
      const next = nextDig();
      contBtn.hidden = true;
      playBtn.hidden = false;
      playBtn.textContent = next < 0 ? 'Open Mine Map' : `Dig ${boardTag(next)}`;
      mapBtn.hidden = next < 0;
    } else {
      // Brand-new player drops straight onto F-1 with gentle Move-1 Warmup!
      contBtn.hidden = true;
      playBtn.hidden = false;
      playBtn.textContent = 'Start Digging';
      mapBtn.hidden = true;
    }

    const z = ZONES[currentZone()];
    document.getElementById('homeDepthLine').textContent = (G.run.done || []).length > 0
      ? `${z.name} · ${toolGoal()}`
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
    } else if (nextDig() >= 0) {
      nav.playBoard(nextDig(), true);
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
    document.querySelectorAll('.sound-trigger.sound-open').forEach((b) => b.classList.remove('sound-open'));
    soundAnchor = null;
  }

  function openSoundPopAt(anchorBtn) {
    if (!soundPop || !anchorBtn) return;
    document.querySelectorAll('.sound-trigger.sound-open').forEach((b) => b.classList.remove('sound-open'));
    anchorBtn.classList.add('sound-open');
    syncSoundButtons();
    soundPop.hidden = false;
    const r = anchorBtn.getBoundingClientRect();
    const popW = soundPop.offsetWidth || 252;
    const popH = soundPop.offsetHeight || 168;
    let anchorBottom = r.bottom + 10;
    if (G.screen === 'board') {
      const strip = document.getElementById('resourceStrip');
      const sr = strip?.getBoundingClientRect();
      if (sr && sr.height > 0) anchorBottom = Math.max(anchorBottom, sr.bottom + 6);
    }
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.right - popW));
    const top = Math.max(12, Math.min(window.innerHeight - popH - 12, anchorBottom));
    soundPop.style.left = `${Math.round(left)}px`;
    soundPop.style.top = `${Math.round(top)}px`;
    const caret = document.getElementById('soundPopCaret');
    if (caret) {
      const cx = Math.max(18, Math.min(popW - 18, (r.left + r.width / 2) - left));
      caret.style.left = `${Math.round(cx)}px`;
      caret.hidden = anchorBottom > r.bottom + 14;
    }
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
    analytics.track('setting_changed', { key: 'music', value: e.target.checked });
    saveSettings();
    unlockAudio();
    syncSoundButtons();
  });
  document.getElementById('sfxToggle').addEventListener('change', (e) => {
    G.settings.sfxOn = e.target.checked;
    analytics.track('setting_changed', { key: 'sfx', value: e.target.checked });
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
    casual: 'Friendlier pieces. Great for relaxed digging.',
    challenging: 'Trickier pieces, but 20% more ore and gems and more treasure.',
  };

  function syncSettingsUI() {
    const diff = G.settings.diff || 'casual';
    document.querySelectorAll('.seg-btn[data-diff]').forEach((btn) => {
      const on = btn.dataset.diff === diff;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
    const side = G.settings.boardSide === 'right' ? 'right' : 'left';
    document.querySelectorAll('.seg-btn[data-side]').forEach((btn) => {
      const on = btn.dataset.side === side;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
    const midBoard = !!getSavedBoard() && (G.board?.diff || getSavedBoard()?.diff) !== diff;
    document.getElementById('diffNote').textContent = DIFF_NOTES[diff] + (midBoard ? ' Starts on your next board.' : '');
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
    dlg.querySelector('.sheet-card')?.focus({ preventScroll: true });
  }

  document.getElementById('setCloseBtn').addEventListener('click', () => document.getElementById('settingsDialog').close());
  document.querySelectorAll('.seg-btn[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      G.settings.diff = btn.dataset.diff;
      analytics.track('setting_changed', { key: 'diff', value: btn.dataset.diff });
      saveSettings();
      syncSettingsUI();
    });
  });
  document.querySelectorAll('.seg-btn[data-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      G.settings.boardSide = btn.dataset.side === 'right' ? 'right' : 'left';
      saveSettings();
      syncSettingsUI();
      window.dispatchEvent(new Event('resize'));
    });
  });
  document.getElementById('reduceMotionToggle').addEventListener('change', (e) => {
    G.settings.reduce = e.target.checked;
    analytics.track('setting_changed', { key: 'reduce', value: e.target.checked });
    saveSettings();
  });
  document.getElementById('largeTextToggle').addEventListener('change', (e) => {
    G.settings.large = e.target.checked;
    analytics.track('setting_changed', { key: 'large', value: e.target.checked });
    saveSettings();
    window.dispatchEvent(new Event('resize'));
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
    analytics.track('save_exported');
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
    document.getElementById('saveCodeMsg').textContent = 'Paste your save code here to restore it.';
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
    const ok = await ask('Restore this save?', 'This replaces all progress on this device, including any board you are playing.', 'Restore', 'Cancel');
    if (!ok) return;
    analytics.track('save_imported');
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
    analytics.track('progress_reset');
    clearAllGameStorage();
    location.reload();
  });

  // ---- Lean Visual Field Guide (Zero Tutorial Replay Clutter!) ----
  // What a resource is spent on, read from the real costs so the Guide can never disagree with Camp.
  function usesOf(k) {
    const has = (cost) => !!cost?.[k];
    const names = [
      ...TOOLS.filter((t) => has(t.cost)).map((t) => t.name),
      ...Object.values(WORKSHOP).filter((w) => has(w.cost)).map((w) => w.name),
      ...RECIPES.filter((rc) => has(rc.cost)).map((rc) => MATS[rc.m].name),
      ...(has(PRISM_KEY.cost) ? [PRISM_KEY.name] : []),
    ];
    return names.length ? ` Used for ${names.join(', ')}.` : '';
  }
  const keyCost = () => Object.entries(PRISM_KEY.cost).map(([k, v]) => `${v} ${DROPS[k][0]}`).join(', ');

  const GUIDE_TABS = {
    Play: () => `
      <h3 class="guide-sec-h">How to Dig</h3>
      <div class="guide-card">
        <img src="${spriteUrl('block_topsoil')}" alt="" class="pix">
        <div><strong>Place Pieces &amp; Clear Veins</strong><p>Drag pieces from your 3-piece tray onto the 8×8 board. Fill any complete row or column to shatter blocks and mine every branch, ore, and gem inside it.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('hud_cart')}" alt="" class="pix">
        <div><strong>Mine Cart &amp; Cave Exit</strong><p>Everything you mine rides in your cart. Tap the cart to see what is in it. Once you have a ★, you can head to camp from there, or keep mining for more.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('block_slate')}" alt="" class="pix">
        <div><strong>Digging On Is a Gamble</strong><p>If no piece fits, the roof caves in: you lose this try's stars and your cart. Head to camp any time after ★.</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('icon_reroll')}" alt="" class="pix">
        <div><strong>Rotate a Piece</strong><p>Clearing lines charges Rotate; streaks charge it faster. When the arrows glow, tap them to turn that piece one quarter clockwise. Each full charge is one turn.</p></div>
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
        <div><strong>Camp Forge &amp; Craft</strong><p>Tap Camp on the sunlit clearing at the top of the Map to forge tools, unlock belt slots with stars, build stations, and stock your belt.</p></div>
      </div>
      ${RECIPES.map((rc) => `
        <div class="guide-card">
          <img src="${spriteUrl(rc.m)}" alt="" class="pix">
          <div><strong>${MATS[rc.m].name}</strong><p>${rc.desc}</p></div>
        </div>
      `).join('')}
      <div class="guide-card">
        <img src="${spriteUrl('icon_prism_key')}" alt="" class="pix glow-prism">
        <div><strong>${PRISM_KEY.name}</strong><p>${PRISM_KEY.desc} Costs ${keyCost()}.</p></div>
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
        <div><strong>Branch</strong><p>Sturdy forest branches embedded in Topsoil and Dirt.${usesOf('wood')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_bone')}" alt="" class="pix">
        <div><strong>Bone</strong><p>Mined in Topsoil, Dirt, and Fossils across every layer.${usesOf('bone')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_coal')}" alt="" class="pix">
        <div><strong>Coal</strong><p>Found in every cavern layer. Also pays for hints.${usesOf('coal')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_copper')}" alt="" class="pix">
        <div><strong>Copper</strong><p>Appears from Limestone Caves onward.${usesOf('copper')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_iron')}" alt="" class="pix">
        <div><strong>Iron</strong><p>Common from Slate Caverns down, with double veins on Iron-Rich boards.${usesOf('iron')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_gold')}" alt="" class="pix glow-gold">
        <div><strong>Gold</strong><p>Precious ore from Granite Halls onward and inside Buried Treasure.${usesOf('gold')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_meteorite')}" alt="" class="pix">
        <div><strong>Pallasite Meteorite</strong><p>Alien iron-olivine ore embedded in Basalt, Magmastone, and The Crust.${usesOf('meteorite')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('ore_prism')}" alt="" class="pix glow-prism">
        <div><strong>Prism Ore</strong><p>First glimpsed rarely in Basalt Depths, then regularly in Magmastone and The Crust.${usesOf('prismore')}</p></div>
      </div>

      <h3 class="guide-sec-h">Gems</h3>
      <div class="guide-card">
        <img src="${spriteUrl('gem_ruby')}" alt="" class="pix glow-ruby">
        <div><strong>Ruby</strong><p>Appears from Limestone Caves downward.${usesOf('ruby')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('gem_emerald')}" alt="" class="pix glow-gem">
        <div><strong>Emerald</strong><p>Rare green gem from Slate Caverns downward and Buried Treasure.${usesOf('emerald')}</p></div>
      </div>
      <div class="guide-card">
        <img src="${spriteUrl('gem_diamond')}" alt="" class="pix glow-gem">
        <div><strong>Diamond</strong><p>Rarest deep gem from Granite Halls downward.${usesOf('diamond')}</p></div>
      </div>
    `,
  };

  function openGuide(tab = 'Play') {
    clearToast();
    analytics.track('guide_open', { tab });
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
    dlg.querySelector('.sheet-card')?.focus({ preventScroll: true });
  }

  document.getElementById('guideCloseBtn').addEventListener('click', () => document.getElementById('guideDialog').close());

  // ---- Discovery Log & Stats Dialog ----
  function openLog(tab = 'Stats') {
    clearToast();
    analytics.track('log_open', { tab });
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
              const safeNote = found ? String(e.note || '').replace(/"/g, '&quot;') : '';
              const safeName = found ? String(e.name || '').replace(/"/g, '&quot;') : '';
              return `<button type="button" class="log-cell${found ? '' : ' undiscovered'}" data-found="${found ? '1' : '0'}" data-name="${safeName}" data-note="${safeNote}" title="${found ? safeNote : 'Undiscovered'}">`
                + `<img src="${spriteUrl(e.sprite)}" alt="" class="pix">`
                + `<span>${found ? e.name : '???'}</span>${count}</button>`;
            }).join('')
            + `</div>`;
        }).join('');
    }
    bodyEl.scrollTop = 0;
    const dlg = document.getElementById('logDialog');
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.sheet-card')?.focus({ preventScroll: true });
  }

  document.getElementById('logBody')?.addEventListener('click', (e) => {
    const cell = e.target.closest('.log-cell');
    if (!cell) return;
    if (cell.dataset.found === '1') {
      showToast(`${cell.dataset.name}: ${cell.dataset.note}`, 2800);
    } else {
      showToast('Undiscovered — dig deeper or craft at Camp to uncover.', 2200);
    }
  });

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
    const isLand = w > h;
    const u = isLand ? Math.min(w / 14, h / 11) : Math.min(w / 10, h / 16);
    const sea = isLand ? h * 0.7 : h * 0.64;
    return { x: w / 2, y: sea - u * 3.1, u, w, h, sea };
  }

  let coreBuf = null;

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
    const reduce = !!G.settings.reduce;
    const t = reduce ? 0 : (now - coreStart) / 1000;

    // 2x integer pixel-art buffer for crisp cohesive Amethyst-Basalt temple & organic magma sea
    const PX = 2;
    const gw = Math.max(120, Math.round(w / PX));
    const gh = Math.max(160, Math.round(h / PX));
    if (!coreBuf) coreBuf = document.createElement('canvas');
    if (coreBuf.width !== gw || coreBuf.height !== gh) {
      coreBuf.width = gw;
      coreBuf.height = gh;
    }
    const p = coreBuf.getContext('2d');
    p.imageSmoothingEnabled = false;

    const seaP = Math.round(S.sea / PX);
    const sxP = Math.round(S.x / PX);
    const syP = Math.round(S.y / PX);
    const uP = S.u / PX;

    // Stepped deep cavern sky bands
    const skyBands = ['#0B0512', '#13081C', '#1D0A20', '#290E18', '#381214', '#4B1710'];
    const bandH = Math.ceil(seaP / skyBands.length);
    skyBands.forEach((col, i) => {
      p.fillStyle = col;
      p.fillRect(0, i * bandH, gw, bandH + 1);
    });

    // Layered pixel cavern ceiling stalactites
    for (let x = 0; x < gw; x += 6) {
      const sh = 10 + Math.round((Math.sin(x * 0.08) * 0.5 + 0.5) * 20 + (Math.cos(x * 0.19) * 0.5 + 0.5) * 10);
      p.fillStyle = '#12081B';
      p.fillRect(x, 0, 6, sh);
      p.fillStyle = '#1D0F29';
      p.fillRect(x + 1, 0, 3, Math.max(0, sh - 2));
      if (x % 18 === 0) {
        p.fillStyle = '#0D0514';
        p.fillRect(x + 2, sh, 2, 10);
      }
    }

    // Atmospheric pixel-art cavern vault ribs arching over the temple + glowing amethyst crystal outcrops
    p.fillStyle = '#170B22';
    p.fillRect(0, 0, 22, seaP);
    p.fillRect(gw - 22, 0, 22, seaP);
    p.fillStyle = '#261438';
    p.fillRect(18, 0, 3, seaP);
    p.fillRect(gw - 21, 0, 3, seaP);
    p.fillStyle = '#381F52';
    p.fillRect(21, 0, 1, seaP);
    p.fillRect(gw - 22, 0, 1, seaP);

    // Sweeping stepped vaulted rib arches bridging side walls overhead
    for (let dx = 0; dx < Math.floor(gw * 0.42); dx += 4) {
      const archY = Math.round(62 - Math.sqrt(Math.max(0, 1 - Math.pow(dx / (gw * 0.42), 2))) * 44);
      p.fillStyle = '#1C0E29';
      p.fillRect(20 + dx, 0, 4, archY);
      p.fillRect(gw - 24 - dx, 0, 4, archY);
      p.fillStyle = '#331B4A';
      p.fillRect(20 + dx, archY - 2, 4, 2);
      p.fillRect(gw - 24 - dx, archY - 2, 4, 2);
    }

    // Distant flanking cavern spires for layered depth
    p.fillStyle = '#1D0D26';
    [[0.18, 0.34], [0.29, 0.24], [0.71, 0.24], [0.82, 0.36]].forEach(([fx, fh]) => {
      const bx = Math.round(gw * fx);
      const bh = Math.round(seaP * fh);
      p.fillRect(bx - 12, seaP - bh, 24, bh);
      p.fillRect(bx - 8, seaP - bh - 12, 16, 12);
      p.fillRect(bx - 4, seaP - bh - 20, 8, 8);
    });

    // Glowing amethyst crystal clusters embedded along the flanking vault walls
    const drawCrystal = (cx, cy, dir, sz) => {
      const cDark = '#581C87';
      const cMid = '#A855F7';
      const cHi = '#F0ABFC';
      p.fillStyle = cDark;
      p.fillRect(cx, cy - sz, sz + 2, sz * 2 + 1);
      p.fillStyle = cMid;
      p.fillRect(cx + dir, cy - sz + 1, sz, sz * 2 - 1);
      p.fillStyle = cHi;
      p.fillRect(cx + (dir > 0 ? 1 : 0), cy - sz + 1, 2, sz);
      p.fillStyle = '#FFFFFF';
      p.fillRect(cx + (dir > 0 ? 2 : 0), cy - sz + 2, 1, 1);
    };
    drawCrystal(16, Math.round(seaP * 0.28), 1, 4);
    drawCrystal(18, Math.round(seaP * 0.56), 1, 3);
    drawCrystal(gw - 21, Math.round(seaP * 0.30), -1, 4);
    drawCrystal(gw - 21, Math.round(seaP * 0.58), -1, 3);

    // Subtle floating violet/amber dust motes across upper vault
    for (let i = 0; i < 18; i++) {
      const mx = Math.round(((i * 41 + 26) % (gw - 52)) + 26);
      const my = Math.round(34 + ((i * 29) % Math.max(40, seaP - 90)));
      const a = reduce ? 0.52 : 0.32 + 0.32 * Math.sin(t * 1.4 + i * 1.7);
      p.fillStyle = i % 2 === 0 ? `rgba(232, 121, 249, ${a.toFixed(2)})` : `rgba(253, 224, 71, ${(a * 0.85).toFixed(2)})`;
      p.fillRect(mx, my, 2, 2);
    }

    // Crisp hard-edged quantized 2x2 virtual px (= 4x4 CSS px) pixel-art lava sea (strictly 4 flat tones — ZERO smooth gradient!)
    const lavaH = Math.max(1, gh - seaP);
    const tile = 2;
    const tFlow = reduce ? 0 : t * 0.24;
    const baseW = Math.round(7.4 * uP);
    const shelfL = sxP - Math.floor(baseW / 2) - 8;
    const shelfR = sxP + Math.floor(baseW / 2) + 8;
    for (let ly = 0; ly < lavaH; ly += tile) {
      const ry = ly * 0.088;
      // Solid cooled basalt-obsidian shoreline along bottom safe area for razor-sharp iOS Home Indicator legibility!
      const distBot = lavaH - ly;
      const isCoolZone = distBot <= 22;
      const isTransition = distBot > 22 && distBot <= 32;
      for (let x = 0; x < gw; x += tile) {
        if (isCoolZone) {
          p.fillStyle = ((x + ly) % 6 === 0) ? '#1B1424' : '#120D18';
          p.fillRect(x, seaP + ly, tile, tile);
          continue;
        }
        const rx = x * 0.072;
        const warpX = rx + Math.sin(ry * 1.4 + tFlow) * 0.85 + Math.cos(rx * 0.65 - ry * 0.75) * 0.4;
        const warpY = ry + Math.cos(rx * 1.2 - tFlow * 0.8) * 0.75;
        const ridge = Math.abs(Math.sin(warpX * 1.75) + Math.cos(warpY * 1.6));
        const r = ridge + (reduce ? 0 : Math.sin(t * 1.4 + rx + ry) * 0.05) + (isTransition ? 0.36 : 0);
        if (r < 0.16) p.fillStyle = '#FACC15';
        else if (r < 0.30) p.fillStyle = '#EA580C';
        else if (r < 0.56) p.fillStyle = '#521810';
        else p.fillStyle = '#1E0E14';
        p.fillRect(x, seaP + ly, tile, tile);
      }
    }

    // Multi-tiered jagged dark obsidian volcanic island grounding the temple pedestal into the magma sea!
    p.fillStyle = '#150F1C';
    p.fillRect(shelfL - 4, seaP - 1, shelfR - shelfL + 9, 8);
    p.fillRect(shelfL, seaP + 6, shelfR - shelfL + 1, 5);
    p.fillStyle = '#2B1F36';
    p.fillRect(shelfL - 2, seaP - 1, shelfR - shelfL + 5, 4);
    p.fillStyle = '#3E2D4D';
    p.fillRect(shelfL, seaP - 1, shelfR - shelfL + 1, 2);
    // Stepped jagged rock crags dipping naturally into glowing molten lava
    for (let sx = shelfL - 4; sx <= shelfR + 2; sx += 6) {
      const hDrop = 4 + ((Math.abs(sx * 13) % 7));
      p.fillStyle = '#1A1221';
      p.fillRect(sx, seaP + 4, 5, hDrop);
      p.fillStyle = '#2D2038';
      p.fillRect(sx + 1, seaP + 4, 3, Math.max(2, hDrop - 2));
      p.fillStyle = '#EA580C';
      p.fillRect(sx, seaP + 4 + hDrop, 5, 2);
    }
    // Warm molten glow bouncing upward onto the lower purple masonry steps
    p.fillStyle = 'rgba(249, 115, 22, 0.32)';
    p.fillRect(shelfL + 6, seaP - 4, shelfR - shelfL - 12, 3);
    p.fillStyle = 'rgba(250, 204, 21, 0.20)';
    p.fillRect(shelfL + 10, seaP - 2, shelfR - shelfL - 20, 2);

    // Carved Amethyst-Basalt Temple Masonry (3 stepped coursed-stone terraces)
    const terraces = [
      { w: 7.4, bg: '#2F233B', top: '#534168', hi: '#7B6496', seam: '#1D1426' },
      { w: 5.9, bg: '#3C2D4C', top: '#65507D', hi: '#8E77AA', seam: '#23192E' },
      { w: 4.5, bg: '#4A395E', top: '#796294', hi: '#A790C4', seam: '#2C2038' },
    ];
    let curTopY = seaP;
    terraces.forEach((tr) => {
      const tw = Math.round(tr.w * uP);
      const th = Math.max(9, Math.round(uP * 0.68));
      const tx = sxP - Math.floor(tw / 2);
      const ty = curTopY - th;
      p.fillStyle = tr.seam;
      p.fillRect(tx - 1, ty - 1, tw + 2, th + 2);
      p.fillStyle = tr.bg;
      p.fillRect(tx, ty, tw, th);
      p.fillStyle = tr.top;
      p.fillRect(tx, ty, tw, 3);
      p.fillStyle = tr.hi;
      p.fillRect(tx + 1, ty, tw - 2, 1);
      // Coursed stone block joints
      for (let bx = tx + 10; bx < tx + tw - 4; bx += 12) {
        p.fillStyle = tr.seam;
        p.fillRect(bx, ty + 2, 1, th - 2);
        p.fillStyle = tr.top;
        p.fillRect(bx + 1, ty + 3, 1, th - 4);
      }
      curTopY = ty;
    });

    // Twin Carved Temple Columns with glowing etched violet runes
    const pillarTop = curTopY - Math.round(uP * 3.1);
    const pillarH = curTopY - pillarTop;
    const pillarW = Math.max(10, Math.round(uP * 0.58));
    const drawColumn = (cx) => {
      p.fillStyle = '#1D1426';
      p.fillRect(cx - 1, pillarTop, pillarW + 2, pillarH);
      p.fillStyle = '#5B4670';
      p.fillRect(cx, pillarTop, pillarW, pillarH);
      p.fillStyle = '#876EA3';
      p.fillRect(cx, pillarTop, 2, pillarH);
      p.fillStyle = '#3B2C4A';
      p.fillRect(cx + pillarW - 2, pillarTop, 2, pillarH);
      // Base & capital plinths
      p.fillStyle = '#9D88B8';
      p.fillRect(cx - 2, curTopY - 4, pillarW + 4, 4);
      p.fillRect(cx - 2, pillarTop, pillarW + 4, 4);
      // Etched glowing violet pixel runes along shaft
      const runeCol = reduce ? '#D8B4FE' : (Math.sin(t * 2.2) > 0 ? '#F0ABFC' : '#C084FC');
      p.fillStyle = runeCol;
      for (let ry = pillarTop + 10; ry < curTopY - 10; ry += 10) {
        p.fillRect(cx + Math.floor(pillarW / 2), ry, 2, 2);
        p.fillRect(cx + Math.floor(pillarW / 2) - 1, ry + 3, 4, 1);
        p.fillRect(cx + Math.floor(pillarW / 2), ry + 5, 2, 2);
      }
    };
    drawColumn(sxP - Math.round(2.05 * uP));
    drawColumn(sxP + Math.round(2.05 * uP) - pillarW);

    // Stepped carved capstone lintel & ornamental crest
    const linW = Math.round(4.9 * uP);
    const linX = sxP - Math.floor(linW / 2);
    const linH = Math.max(8, Math.round(uP * 0.44));
    p.fillStyle = '#1D1426';
    p.fillRect(linX - 1, pillarTop - linH - 1, linW + 2, linH + 2);
    p.fillStyle = '#6A5680';
    p.fillRect(linX, pillarTop - linH, linW, linH);
    p.fillStyle = '#A790C4';
    p.fillRect(linX, pillarTop - linH, linW, 2);
    p.fillStyle = '#3B2C4A';
    p.fillRect(linX, pillarTop - 2, linW, 2);
    // Stepped crown pediment with amethyst jewel
    const crW = Math.round(2.4 * uP);
    p.fillStyle = '#1D1426';
    p.fillRect(sxP - Math.floor(crW / 2) - 1, pillarTop - linH - 7, crW + 2, 7);
    p.fillStyle = '#7C6596';
    p.fillRect(sxP - Math.floor(crW / 2), pillarTop - linH - 6, crW, 6);
    p.fillStyle = '#E879F9';
    p.fillRect(sxP - 2, pillarTop - linH - 5, 4, 4);
    p.fillStyle = '#FFFFFF';
    p.fillRect(sxP - 1, pillarTop - linH - 4, 1, 1);

    // Twin pixel-art burning braziers flanking the altar terrace
    const drawBrazier = (bx, by) => {
      p.fillStyle = '#1C1621';
      p.fillRect(bx - 4, by - 5, 8, 5);
      p.fillStyle = '#535C6D';
      p.fillRect(bx - 3, by - 4, 6, 3);
      p.fillStyle = '#7A869A';
      p.fillRect(bx - 3, by - 4, 6, 1);
      const flick = reduce ? 0 : Math.round(Math.sin(t * 9 + bx) * 1.2);
      p.fillStyle = '#EA580C';
      p.fillRect(bx - 3, by - 9, 6, 5);
      p.fillStyle = '#FACC15';
      p.fillRect(bx - 2, by - 10 + flick, 4, 5);
      p.fillStyle = '#FFF9D6';
      p.fillRect(bx - 1, by - 8 + flick, 2, 3);
    };
    const brazierOff = Math.round(2.9 * uP);
    drawBrazier(sxP - brazierOff, curTopY + Math.max(9, Math.round(uP * 0.68)) * 2);
    drawBrazier(sxP + brazierOff, curTopY + Math.max(9, Math.round(uP * 0.68)) * 2);

    // Stepped soft warm embers floating through the chamber
    const emberCount = reduce ? 12 : 24;
    for (let i = 0; i < emberCount; i++) {
      const seed = i * 41.7;
      const ex = Math.round(((seed * 23.3 + (reduce ? 0 : Math.sin(t * 0.7 + seed) * 10)) % gw + gw) % gw);
      const phase = reduce ? ((i * 0.23 + 0.08) % 0.88) : ((t * (0.10 + (i % 5) * 0.025) + i * 0.17) % 1);
      const ey = Math.round(seaP - phase * (seaP * 0.88));
      const sz = (i % 4 === 0) ? 2 : 1;
      const alpha = Math.max(0.22, (1 - phase) * 0.85);
      p.fillStyle = i % 2 === 0
        ? `rgba(250, 204, 21, ${alpha.toFixed(2)})`
        : `rgba(249, 115, 22, ${alpha.toFixed(2)})`;
      p.fillRect(ex, ey, sz, sz);
    }

    // Blit crisp 2x pixel-art temple & magma sea to main canvas
    ctx.drawImage(coreBuf, 0, 0, gw, gh, 0, 0, gw * PX, gh * PX);

    // Glowing portal aura & socket target at the heart of the temple
    const u = S.u;
    const pulse = reduce ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.5);
    const g = ctx.createRadialGradient(S.x, S.y, 0, S.x, S.y, u * (coreDone ? 2.6 + coreFlash * 5 : 1.8));
    g.addColorStop(0, `rgba(232, 121, 249, ${(coreDone ? 0.92 : 0.36 + 0.26 * pulse).toFixed(2)})`);
    g.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(S.x - u * 6, S.y - u * 6, u * 12, u * 12);

    if (!coreDone) {
      // Crisp symmetric pixel corner brackets (4 identical L-brackets + centered edge ticks!)
      const half = Math.round(u * 0.65);
      const lx = Math.round(S.x - half);
      const rx = Math.round(S.x + half);
      const ty = Math.round(S.y - half);
      const by = Math.round(S.y + half);
      const arm = Math.max(10, Math.round(u * 0.24));
      const tick = Math.max(8, Math.round(u * 0.20));
      const midX = Math.round(S.x - tick / 2);
      const midY = Math.round(S.y - tick / 2);
      ctx.strokeStyle = `rgba(243, 232, 255, ${(0.58 + 0.36 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'square';
      ctx.beginPath();
      // Top-left, Top-right, Bottom-left, Bottom-right
      ctx.moveTo(lx + arm, ty); ctx.lineTo(lx, ty); ctx.lineTo(lx, ty + arm);
      ctx.moveTo(rx - arm, ty); ctx.lineTo(rx, ty); ctx.lineTo(rx, ty + arm);
      ctx.moveTo(lx + arm, by); ctx.lineTo(lx, by); ctx.lineTo(lx, by - arm);
      ctx.moveTo(rx - arm, by); ctx.lineTo(rx, by); ctx.lineTo(rx, by - arm);
      // Centered edge ticks
      ctx.moveTo(midX, ty); ctx.lineTo(midX + tick, ty);
      ctx.moveTo(midX, by); ctx.lineTo(midX + tick, by);
      ctx.moveTo(lx, midY); ctx.lineTo(lx, midY + tick);
      ctx.moveTo(rx, midY); ctx.lineTo(rx, midY + tick);
      ctx.stroke();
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
    document.getElementById('coreBackBtn').hidden = true;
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

  // Leaving before the Portal is placed changes nothing; the Core stays open on the Map.
  document.getElementById('coreBackBtn').addEventListener('click', () => {
    cancelAnimationFrame(coreRaf);
    setMusicHold(false);
    nav.openMap();
  });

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
    document.getElementById('coreBackBtn').hidden = false;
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
