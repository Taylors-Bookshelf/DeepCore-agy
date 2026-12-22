// Full-Screen Camp Forge & Craft Controller (accessible ONLY from Camp on the Map).
// Features: Stitched Leather Belt (move/drop/unlock slots with stars), Stash summary,
// 6-tier Hammer & Chisel bar, Prism Key forge card, Workbench & Brewing Table,
// and collapsible Mining Equipment & Potions sections.

import {
  BELT_MAX, CORE_IDX, DROPS, MATS, PRISM_KEY, RECIPES, STASH_KEYS, TOOLS,
  WORKSHOP, ZONES, Z_START, toolCost,
} from '../data.js';
import { spriteUrl } from '../assets.js';
import {
  G, beltCap, beltFreeSlot, buildWorkshopItem, canAfford, craftRecipe,
  dropBeltSlot, forgeNextTool, forgePrismKey, isDone, runStarsEarned,
  swapBeltSlots,
} from '../state.js';
import { SND, buzz } from '../audio.js';
import { analytics } from '../analytics.js';
import { showToast } from './onboarding.js';

const PIXEL_LOCK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<rect x="5" y="11" width="14" height="9" rx="2"/>'
  + '<path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
  + '</svg>';

export function createCraftController(nav) {
  let campZone = 0;
  let selectedSlot = -1;
  let activeTab = 'tools'; // 'tools' | 'equip' | 'potions'

  function costChipsHtml(cost) {
    return `<div class="cost-row">${Object.entries(cost).map(([k, v]) => {
      const have = G.bank[k] || 0;
      const isShort = have < v;
      const cls = isShort ? 'cost-chip short' : 'cost-chip ok';
      return `<span class="${cls}" title="${DROPS[k][0]}: have ${have}, need ${v}"><img src="${spriteUrl(k)}" alt="" class="pix">${have}/${v}</span>`;
    }).join('')}</div>`;
  }

  function renderBelt() {
    const box = document.getElementById('craftBeltSlots');
    const actions = document.getElementById('craftBeltActions');
    const hintEl = document.getElementById('craftBeltHint');
    const cap = beltCap();
    const stars = runStarsEarned();
    let used = 0;
    for (let i = 0; i < cap; i++) if (G.belt[i]) used++;
    if (hintEl) {
      if (used >= cap) {
        hintEl.textContent = `Belt Full (${used}/${cap})`;
        hintEl.classList.add('belt-full-hint');
      } else if (used === 0) {
        hintEl.textContent = 'Forge or equip items to carry them';
        hintEl.classList.remove('belt-full-hint');
      } else {
        hintEl.textContent = 'Tap an item to move or drop';
        hintEl.classList.remove('belt-full-hint');
      }
    }
    box.innerHTML = '';

    for (let i = 0; i < BELT_MAX; i++) {
      if (i >= cap) {
        const w = WORKSHOP[`belt${i + 1}`];
        const prevOk = !w.needs || !!G.run.wk?.[w.needs];
        const canUnlock = prevOk && stars >= w.stars;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `belt-pouch-locked${canUnlock ? ' unlockable' : ''}`;
        btn.dataset.slot = String(i);
        btn.innerHTML = canUnlock
          ? `<img src="${spriteUrl('hud_star')}" alt="" class="pix" style="width:20px;height:20px"><span class="belt-lock-star">Tap</span>`
          : `${PIXEL_LOCK_SVG}<span class="belt-lock-star">${w.stars}★</span>`;
        btn.title = `${w.name} (${stars}/${w.stars} stars)`;
        btn.onclick = async () => {
          selectedSlot = -1;
          if (!prevOk) {
            showToast('Unlock Belt Slot 2 first.');
            renderCraft();
            return;
          }
          if (!canUnlock) {
            showToast(`${w.name} unlocks at ${w.stars} stars this run (you have ${stars}★). Stars are never spent.`);
            renderCraft();
            return;
          }
          const ok = await nav.ask(`Unlock ${w.name}?`, `You have earned ${stars}★ this run. Stars are never spent.`, 'Unlock', 'Cancel');
          if (!ok) return;
          const res = buildWorkshopItem(w.id);
          if (res.ok) {
            SND.build();
            showToast(`${w.name} unlocked!`);
            renderCraft();
          }
        };
        box.append(btn);
        continue;
      }

      const m = G.belt[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `belt-pouch${!m ? ' empty' : ''}${selectedSlot === i ? ' selected' : ''}${!m && selectedSlot >= 0 ? ' target' : ''}`;
      btn.dataset.slot = String(i);
      if (m) {
        btn.innerHTML = `<img src="${spriteUrl(m)}" alt="${MATS[m].name}" class="pix">`;
        btn.title = MATS[m].name;
      } else {
        btn.setAttribute('aria-label', `Empty belt slot ${i + 1}`);
      }
      btn.onclick = () => {
        if (selectedSlot >= 0) {
          if (selectedSlot !== i) {
            swapBeltSlots(selectedSlot, i);
            SND.belt();
          }
          selectedSlot = -1;
          renderCraft();
          return;
        }
        if (!m) return;
        selectedSlot = i;
        renderCraft();
      };
      box.append(btn);
    }

    if (selectedSlot >= 0 && G.belt[selectedSlot]) {
      const m = G.belt[selectedSlot];
      actions.hidden = false;
      actions.innerHTML = `<span><strong>${MATS[m].name}</strong> · Tap another slot to move</span>`
        + `<button id="craftDropBtn" type="button" class="px-btn btn-danger btn-sm">Drop</button>`;
      document.getElementById('craftDropBtn').onclick = async () => {
        const idx = selectedSlot;
        selectedSlot = -1;
        const ok = await nav.ask(`Drop ${MATS[m].name}?`, 'It will be removed from your belt without refunding ore.', 'Drop', 'Keep');
        if (ok) {
          dropBeltSlot(idx);
          SND.belt();
        }
        renderCraft();
      };
    } else {
      actions.hidden = true;
    }
  }

  function renderStash() {
    const el = document.getElementById('craftStash');
    const keys = STASH_KEYS.filter((k) => (G.bank[k] || 0) > 0);
    if (!keys.length) {
      el.innerHTML = '<span class="craft-hint">Your stash is empty. Clear boards on the Map to gather wood, ore, and gems.</span>';
      return;
    }
    el.innerHTML = keys.map((k) =>
      `<span class="cs-chip" title="${DROPS[k][0]}"><img src="${spriteUrl(k)}" alt="" class="pix">${G.bank[k]}</span>`
    ).join('');
  }

  function renderToolsAndKey() {
    const curTier = G.run.tool || 0;
    const nextTier = curTier + 1 < TOOLS.length ? curTier + 1 : -1;
    const reachedNext = nextTier > 0 && isDone(Z_START[nextTier] - 1);
    const nextCost = nextTier > 0 ? toolCost(nextTier) : null;
    const bar = document.getElementById('craftToolBar');
    bar.innerHTML = '';

    TOOLS.forEach((t, k) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isReady = k === nextTier && reachedNext && canAfford(nextCost);
      btn.className = `tool-tile${k <= curTier ? ' have' : ''}${k === curTier ? ' cur' : ''}${isReady ? ' ready' : ''}`;
      btn.innerHTML = `<img src="${spriteUrl(t.sprite)}" alt="" class="pix"><span>${t.short}</span>`;
      btn.onclick = () => {
        if (k === nextTier) handleForgeTool();
        else if (k <= curTier) showToast(`${t.name} already forged.`);
        else showToast(`Forge ${TOOLS[nextTier].name} first.`);
      };
      bar.append(btn);
    });

    document.getElementById('craftToolSub').textContent = `Current: ${TOOLS[curTier].name}`;
    const card = document.getElementById('craftNextToolCard');
    if (nextTier < 0) {
      card.innerHTML = `<img src="${spriteUrl('tool_diamond')}" alt="" class="pix craft-card-ic">`
        + `<div class="craft-card-mid"><strong>Diamond Tools Forged</strong><p>Strong enough to dig through Magmastone and The Crust.</p></div>`;
    } else {
      const T = TOOLS[nextTier];
      const can = reachedNext && canAfford(nextCost);
      const status = !reachedNext
        ? `Clear the final board of ${ZONES[nextTier - 1].name} first.`
        : `Opens ${ZONES[nextTier].name}.`;
      card.innerHTML = `<img src="${spriteUrl(T.sprite)}" alt="" class="pix craft-card-ic">`
        + `<div class="craft-card-mid"><strong>Next: ${T.name}</strong><p>${status}</p>${costChipsHtml(nextCost)}</div>`
        + `<button id="forgeToolBtn" type="button" class="${can ? 'px-btn-gold' : 'px-btn'} btn-sm"${can ? '' : ' disabled'}>Forge</button>`;
      document.getElementById('forgeToolBtn').onclick = handleForgeTool;
    }

    // Prism Key Card (calm styling in early layers, glowing Prism accent from Basalt onward)
    const keyCard = document.getElementById('craftPrismKeyCard');
    const reachedCoreGate = isDone(CORE_IDX - 1);
    const showPrismGlow = !!(G.run.prismKey || reachedCoreGate || (G.bank.prismore || 0) > 0 || campZone >= 4);
    keyCard.classList.toggle('prism-key-card', showPrismGlow);
    if (G.run.prismKey) {
      keyCard.innerHTML = `<img src="${spriteUrl('icon_prism_key')}" alt="" class="pix craft-card-ic glow-prism">`
        + `<div class="craft-card-mid"><strong>Prism Key Forged</strong><p>The Ancient Core below The Crust is unlocked!</p></div>`;
    } else {
      const canKey = reachedCoreGate && canAfford(PRISM_KEY.cost);
      const sub = reachedCoreGate
        ? PRISM_KEY.desc
        : 'Prism Ore appears in Basalt, Magmastone, and The Crust.';
      keyCard.innerHTML = `<img src="${spriteUrl('icon_prism_key')}" alt="" class="pix craft-card-ic${showPrismGlow ? ' glow-prism' : ''}">`
        + `<div class="craft-card-mid"><strong>${PRISM_KEY.name}</strong><p>${sub}</p>${costChipsHtml(PRISM_KEY.cost)}</div>`
        + `<button id="forgePrismKeyBtn" type="button" class="${canKey ? 'px-btn-gold' : 'px-btn'} btn-sm"${canKey ? '' : ' disabled'}>Forge</button>`;
      document.getElementById('forgePrismKeyBtn').onclick = handleForgePrismKey;
    }
  }

  async function handleForgeTool() {
    const nextTier = (G.run.tool || 0) + 1;
    if (nextTier >= TOOLS.length) return;
    if (!isDone(Z_START[nextTier] - 1)) {
      showToast(`Clear the last board of ${ZONES[nextTier - 1].name} first.`);
      return;
    }
    const cost = toolCost(nextTier);
    if (!canAfford(cost)) {
      showToast('Not enough resources yet. Replay cleared boards to mine more.');
      return;
    }
    const ok = await nav.ask(`Forge ${TOOLS[nextTier].name}?`, `Opens ${ZONES[nextTier].name}.`, 'Forge', 'Cancel');
    if (!ok) return;
    const res = forgeNextTool();
    if (!res.ok) return;
    SND.forge();
    buzz([30, 40, 30, 40, 60]);
    showForgeMoment(res.tool.sprite, `${res.tool.name} Forged!`, `${res.zone.name} is now open.`);
  }

  async function handleForgePrismKey() {
    if (G.run.prismKey) return;
    if (!isDone(CORE_IDX - 1)) {
      showToast('Reach the bottom of The Crust first to unlock the Ancient Core.');
      return;
    }
    if (!canAfford(PRISM_KEY.cost)) {
      showToast('Gather 22 Prism Ore, 8 Gold, and 3 Diamonds to forge the Prism Key.');
      return;
    }
    const ok = await nav.ask('Forge the Prism Key?', 'Unlocks the Ancient Core below The Crust.', 'Forge Key', 'Cancel');
    if (!ok) return;
    const res = forgePrismKey();
    if (!res.ok) return;
    SND.prismKey();
    buzz([35, 35, 70]);
    showForgeMoment('icon_prism_key', 'Prism Key Forged!', 'The Ancient Core is now open on the Map.');
  }

  function showForgeMoment(spriteKey, title, sub) {
    const dlg = document.getElementById('forgeDialog');
    document.getElementById('fmSprite').src = spriteUrl(spriteKey);
    document.getElementById('fmTitle').textContent = title;
    document.getElementById('fmSub').textContent = sub;
    renderCraft();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.forge-card')?.focus({ preventScroll: true });
    // Trigger 3 spark bursts synced at 0ms, 200ms, 400ms with SND.forge() hammer strikes
    const sparks = document.getElementById('forgeSparks');
    if (sparks && !G.settings.reduce) {
      sparks.classList.remove('burst');
      void sparks.offsetWidth;
      sparks.classList.add('burst');
    }
  }

  function renderStationsAndRecipes() {
    const wk = G.run.wk || {};
    const renderStationSlot = (slotId, stationId) => {
      const slot = document.getElementById(slotId);
      if (!slot) return;
      slot.innerHTML = '';
      if (wk[stationId]) {
        slot.hidden = true;
        return;
      }
      slot.hidden = false;
      const w = WORKSHOP[stationId];
      const can = canAfford(w.cost);
      const card = document.createElement('div');
      card.className = 'px-well craft-card station-card';
      card.innerHTML = `<img src="${spriteUrl(w.sprite)}" alt="" class="pix craft-card-ic">`
        + `<div class="craft-card-mid"><strong>Build ${w.name}</strong><p>${w.desc}</p>${costChipsHtml(w.cost)}</div>`
        + `<button type="button" class="${can ? 'px-btn-gold' : 'px-btn'} btn-sm"${can ? '' : ' disabled'}>Build</button>`;
      card.querySelector('button').onclick = async () => {
        const ok = await nav.ask(`Build ${w.name}?`, w.desc, 'Build', 'Cancel');
        if (!ok) return;
        const res = buildWorkshopItem(stationId);
        if (res.ok) {
          SND.build();
          showToast(`${w.name} built!`);
          renderCraft();
        }
      };
      slot.append(card);
    };

    const curTier = G.run.tool || 0;
    const nextTier = curTier + 1 < TOOLS.length ? curTier + 1 : -1;
    const nextToolCost = nextTier > 0 ? (toolCost(nextTier) || {}) : {};
    const nextToolLabel = nextTier > 0 ? TOOLS[nextTier].short : '';

    const renderList = (containerId, kind, stationId, verb) => {
      const box = document.getElementById(containerId);
      const unlocked = !!wk[stationId];
      const isFull = beltFreeSlot() < 0;
      box.innerHTML = '';
      box.classList.toggle('locked-list', !unlocked);
      RECIPES.filter((r) => r.kind === kind).forEach((rc) => {
        const M = MATS[rc.m];
        const affordable = canAfford(rc.cost);
        const can = unlocked && affordable && !isFull;
        const blockedByBelt = unlocked && affordable && isFull;
        const slowsNext = nextTier > 0 && Object.keys(rc.cost).some((k) => (nextToolCost[k] || 0) > 0);
        const warnPill = slowsNext ? `<span class="slows-tool-pill">Slows ${nextToolLabel} tools</span>` : '';
        const btnLabel = blockedByBelt ? 'Belt Full' : verb;
        const btnCls = can ? 'px-btn-gold btn-sm' : 'px-btn btn-sm is-short';
        const card = document.createElement('div');
        card.className = `px-well craft-card${unlocked ? '' : ' muted-card'}`;
        card.dataset.recipe = rc.m;
        card.innerHTML = `<img src="${spriteUrl(rc.m)}" alt="" class="pix craft-card-ic">`
          + `<div class="craft-card-mid"><strong>${M.name}</strong><p>${rc.desc}</p>${warnPill}${costChipsHtml(rc.cost)}</div>`
          + `<button type="button" class="${btnCls}">${btnLabel}</button>`;
        card.querySelector('button').onclick = async () => {
          if (!unlocked) {
            showToast(`Build the ${WORKSHOP[stationId].name} above first.`);
            return;
          }
          if (!canAfford(rc.cost)) {
            showToast('Not enough resources in your stash.');
            analytics.track('craft_blocked', { m: rc.m, why: 'short' });
            return;
          }
          if (beltFreeSlot() < 0) {
            showToast('Your belt is full. Drop an item or unlock another belt slot.');
            analytics.track('craft_blocked', { m: rc.m, why: 'belt_full' });
            return;
          }
          // Instant 1-tap craft for Equipment & Potions (confirm modal reserved for Tools, Prism Key & drops!)
          const res = craftRecipe(rc.m);
          if (res.ok) {
            SND.craft();
            buzz(14);
            showToast(`${M.name} added to your belt!`);
            renderCraft();
            const pouch = document.querySelector(`#craftBeltSlots .belt-pouch[data-slot="${res.slot}"]`);
            if (pouch && !G.settings.reduce) {
              pouch.classList.remove('just-crafted');
              void pouch.offsetWidth;
              pouch.classList.add('just-crafted');
              setTimeout(() => pouch.classList.remove('just-crafted'), 420);
            }
          }
        };
        box.append(card);
      });
    };

    renderStationSlot('craftBenchSlot', 'bench');
    renderStationSlot('craftTableSlot', 'table');
    renderList('craftEquipList', 'equip', 'bench', 'Craft');
    renderList('craftPotionList', 'potion', 'table', 'Brew');
  }

  function syncTabs() {
    const wk = G.run.wk || {};
    const curTier = G.run.tool || 0;
    const nextTier = curTier + 1 < TOOLS.length ? curTier + 1 : -1;
    const toolReady = (nextTier > 0 && isDone(Z_START[nextTier] - 1) && canAfford(toolCost(nextTier)))
      || (!G.run.prismKey && isDone(CORE_IDX - 1) && canAfford(PRISM_KEY.cost));
    const equipReady = (!wk.bench && canAfford(WORKSHOP.bench.cost))
      || (!!wk.bench && beltFreeSlot() >= 0 && RECIPES.some((r) => r.kind === 'equip' && canAfford(r.cost)));
    const potionReady = (!wk.table && canAfford(WORKSHOP.table.cost))
      || (!!wk.table && beltFreeSlot() >= 0 && RECIPES.some((r) => r.kind === 'potion' && canAfford(r.cost)));

    const readyMap = { tools: toolReady, equip: equipReady, potions: potionReady };
    document.querySelectorAll('#craftTabs .craft-tab').forEach((btn) => {
      const t = btn.dataset.tab;
      const on = t === activeTab;
      btn.classList.toggle('active', on);
      btn.classList.toggle('has-ready', !!readyMap[t] && !on);
      btn.setAttribute('aria-selected', String(on));
    });
    document.getElementById('craftPanelTools').hidden = activeTab !== 'tools';
    document.getElementById('craftPanelEquip').hidden = activeTab !== 'equip';
    document.getElementById('craftPanelPotions').hidden = activeTab !== 'potions';
  }

  function renderCraft() {
    document.getElementById('craftLayerTag').textContent = ZONES[campZone]?.name || 'Forest';
    renderBelt();
    renderStash();
    renderToolsAndKey();
    renderStationsAndRecipes();
    syncTabs();
  }

  document.querySelectorAll('#craftTabs .craft-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      syncTabs();
      const sc = document.querySelector('#screenCraft .craft-scroll');
      if (sc) sc.scrollTop = 0;
    });
  });
  document.getElementById('craftBackBtn').addEventListener('click', () => nav.openMap());
  document.getElementById('fmDoneBtn').addEventListener('click', () => {
    document.getElementById('forgeDialog').close();
    nav.openMap();
  });

  return {
    openCraft(zoneIdx = 0) {
      campZone = zoneIdx;
      selectedSlot = -1;
      activeTab = 'tools';
      nav.showScreen('craft');
      renderCraft();
    },
    setTab(tab) {
      activeTab = tab;
      syncTabs();
    },
    renderCraft,
  };
}
