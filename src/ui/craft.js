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
import { showToast } from './onboarding.js';

const PIXEL_LOCK_SVG = '<svg viewBox="0 0 12 14" width="16" height="18" shape-rendering="crispEdges" aria-hidden="true">'
  + '<rect x="3" y="1" width="6" height="2" fill="#8C735B"/>'
  + '<rect x="2" y="2" width="2" height="4" fill="#8C735B"/>'
  + '<rect x="8" y="2" width="2" height="4" fill="#8C735B"/>'
  + '<rect x="1" y="6" width="10" height="7" fill="#5E4634"/>'
  + '<rect x="2" y="7" width="8" height="5" fill="#7A5C44"/>'
  + '<rect x="5" y="8" width="2" height="3" fill="#231812"/>'
  + '</svg>';

export function createCraftController(nav) {
  let campZone = 0;
  let selectedSlot = -1;
  let equipOpen = true;
  let potionOpen = false;

  function costChipsHtml(cost) {
    return `<div class="cost-row">${Object.entries(cost).map(([k, v]) => {
      const have = G.bank[k] || 0;
      const cls = have < v ? 'cost-chip short' : 'cost-chip';
      return `<span class="${cls}" title="${DROPS[k][0]}: have ${have}, need ${v}"><img src="${spriteUrl(k)}" alt="" class="pix">${v}</span>`;
    }).join('')}</div>`;
  }

  function renderBelt() {
    const box = document.getElementById('craftBeltSlots');
    const actions = document.getElementById('craftBeltActions');
    const cap = beltCap();
    const stars = runStarsEarned();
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
          ? `<img src="${spriteUrl('hud_star')}" alt="" class="pix" style="width:20px;height:20px">`
          : PIXEL_LOCK_SVG;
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

    // Prism Key Card
    const keyCard = document.getElementById('craftPrismKeyCard');
    const reachedCoreGate = isDone(CORE_IDX - 1);
    if (G.run.prismKey) {
      keyCard.innerHTML = `<img src="${spriteUrl('icon_prism_key')}" alt="" class="pix craft-card-ic glow-prism">`
        + `<div class="craft-card-mid"><strong>Prism Key Forged</strong><p>The Ancient Core below The Crust is unlocked!</p></div>`;
    } else {
      const canKey = reachedCoreGate && canAfford(PRISM_KEY.cost);
      const sub = reachedCoreGate
        ? PRISM_KEY.desc
        : 'Prism Ore appears rarely in Basalt, then regularly in Magmastone and The Crust.';
      keyCard.innerHTML = `<img src="${spriteUrl('icon_prism_key')}" alt="" class="pix craft-card-ic glow-prism">`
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
  }

  function renderStationsAndRecipes() {
    const wk = G.run.wk || {};
    const stationsEl = document.getElementById('craftStations');
    stationsEl.innerHTML = '';

    ['bench', 'table'].forEach((id) => {
      if (wk[id]) return;
      const w = WORKSHOP[id];
      const can = canAfford(w.cost);
      const card = document.createElement('div');
      card.className = 'px-well craft-card';
      card.innerHTML = `<img src="${spriteUrl(w.sprite)}" alt="" class="pix craft-card-ic">`
        + `<div class="craft-card-mid"><strong>Build ${w.name}</strong><p>${w.desc}</p>${costChipsHtml(w.cost)}</div>`
        + `<button type="button" class="${can ? 'px-btn-gold' : 'px-btn'} btn-sm"${can ? '' : ' disabled'}>Build</button>`;
      card.querySelector('button').onclick = async () => {
        const ok = await nav.ask(`Build ${w.name}?`, w.desc, 'Build', 'Cancel');
        if (!ok) return;
        const res = buildWorkshopItem(id);
        if (res.ok) {
          SND.build();
          if (id === 'bench') equipOpen = true;
          if (id === 'table') potionOpen = true;
          showToast(`${w.name} built!`);
          renderCraft();
        }
      };
      stationsEl.append(card);
    });

    const renderList = (containerId, kind, stationId, verb) => {
      const box = document.getElementById(containerId);
      const unlocked = !!wk[stationId];
      box.innerHTML = '';
      RECIPES.filter((r) => r.kind === kind).forEach((rc) => {
        const M = MATS[rc.m];
        const can = unlocked && canAfford(rc.cost) && beltFreeSlot() >= 0;
        const card = document.createElement('div');
        card.className = 'px-well craft-card';
        card.dataset.recipe = rc.m;
        card.innerHTML = `<img src="${spriteUrl(rc.m)}" alt="" class="pix craft-card-ic">`
          + `<div class="craft-card-mid"><strong>${M.name}</strong><p>${rc.desc}</p>${costChipsHtml(rc.cost)}</div>`
          + `<button type="button" class="${can ? 'px-btn-gold' : 'px-btn'} btn-sm">${verb}</button>`;
        card.querySelector('button').onclick = async () => {
          if (!unlocked) {
            showToast(`Build the ${WORKSHOP[stationId].name} above first.`);
            return;
          }
          if (!canAfford(rc.cost)) {
            showToast('Not enough resources in your stash.');
            return;
          }
          if (beltFreeSlot() < 0) {
            showToast('Your belt is full. Drop an item or unlock another belt slot.');
            return;
          }
          const ok = await nav.ask(`${verb} ${M.name}?`, 'It will be placed in an open pouch on your belt.', verb, 'Cancel');
          if (!ok) return;
          const res = craftRecipe(rc.m);
          if (res.ok) {
            SND.craft();
            showToast(`${M.name} added to your belt!`);
            renderCraft();
          }
        };
        box.append(card);
      });
    };

    const eqBtn = document.getElementById('toggleEquipBtn');
    const eqMeta = document.getElementById('toggleEquipMeta');
    const eqList = document.getElementById('craftEquipList');
    eqBtn.setAttribute('aria-expanded', String(equipOpen));
    eqMeta.textContent = wk.bench ? (equipOpen ? '▾' : '▸') : 'Needs Workbench';
    eqList.hidden = !equipOpen;
    renderList('craftEquipList', 'equip', 'bench', 'Craft');

    const poBtn = document.getElementById('togglePotionBtn');
    const poMeta = document.getElementById('togglePotionMeta');
    const poList = document.getElementById('craftPotionList');
    poBtn.setAttribute('aria-expanded', String(potionOpen));
    poMeta.textContent = wk.table ? (potionOpen ? '▾' : '▸') : 'Needs Brewing Table';
    poList.hidden = !potionOpen;
    renderList('craftPotionList', 'potion', 'table', 'Brew');
  }

  function renderCraft() {
    document.getElementById('craftLayerTag').textContent = `${ZONES[campZone]?.name || 'Forest'} Camp`;
    renderBelt();
    renderStash();
    renderToolsAndKey();
    renderStationsAndRecipes();
  }

  document.getElementById('toggleEquipBtn').addEventListener('click', () => {
    equipOpen = !equipOpen;
    renderStationsAndRecipes();
  });
  document.getElementById('togglePotionBtn').addEventListener('click', () => {
    potionOpen = !potionOpen;
    renderStationsAndRecipes();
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
      nav.showScreen('craft');
      renderCraft();
    },
    renderCraft,
  };
}
