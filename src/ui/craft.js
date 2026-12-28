// Camp: the Forge, the Bench and Potions share one room, one belt and one shelf of stores.
// Every cost shows have / need, and a button that cannot be used says what to do instead.

import {
  BELT_MAX, CORE_IDX, DROPS, MATS, PRISM_KEY, RECIPES, TOOLS,
  WORKSHOP, ZONES, Z_START, boardTag, toolCost, zoneOfIdx,
} from '../data.js';
import { spriteKeyFor } from '../assets.js';
import {
  G, beltCap, beltFreeSlot, boardDefFor, buildWorkshopItem, canAfford, craftLimit, craftRecipe,
  dropBeltSlot, forgeNextTool, forgePrismKey, frontier, isDone, nextGoal, runStarsEarned,
  swapBeltSlots,
} from '../state.js';
import { SND, buzz } from '../audio.js';
import { analytics } from '../analytics.js';
import { showToast } from './onboarding.js';
import { STORE_GEMS, STORE_ORES, costHtml, pic, storeItemsHtml } from './render.js';
import { paintBench, paintForge, steps } from './px/forge.js';
import { paintForged } from './px/cards.js';
import { room } from './px/engine.js';
import { fitCanvas, put, readView, setUnit } from './px/view.js';
import { redress } from './px/skins.js';

export function createCraftController(nav) {
  let selectedSlot = -1;
  let activeTab = 'tools'; // 'tools' | 'equip' | 'potions'

  const picked = { equip: '', potions: '' }; // the row that is open in each list
  let z = null;
  let stage = '';
  const el = (id) => document.getElementById(id);
  const amount = (n) => n.toLocaleString();

  // The ore you are furthest from having enough of
  function firstShort(cost) {
    return Object.entries(cost).map(([k, v]) => [k, v - (G.bank[k] || 0), (G.bank[k] || 0) / v]).filter(([, n]) => n > 0).sort((a, b) => a[2] - b[2])[0];
  }
  // The deepest layer you have reached that holds it
  function whereIs(k) {
    for (let zone = zoneOfIdx(Math.min(frontier(), CORE_IDX - 1)); zone >= 0; zone--) {
      const def = boardDefFor(Z_START[zone] + 3);
      if ((k === 'wood' && def.base?.log) || def.ores?.includes(k) || def.gems?.[k]) return `Dig in ${ZONES[zone].name}`;
    }
    return 'Try buried treasure, or dig deeper';
  }
  // Gold when it can be done now. Otherwise it says what is missing, and takes you to the map to get it
  function actionHtml(id, label, cost, block = null) {
    const short = firstShort(cost);
    const attr = id ? ` id="${id}"` : '';
    if (!short && !block) return `<button type="button"${attr} class="px-btn-gold btn-act">${label}</button>`;
    const [icon, line, sub] = short ? [pic(short[0], 32), `Find ${amount(short[1])} more ${DROPS[short[0]][0].toLowerCase()}`, whereIs(short[0])] : ['', ...block];
    return `<button type="button"${attr} class="px-btn btn-act is-short">${icon}<span><b>${line}</b><small>${sub}</small></span><i class="ic ic-go" aria-hidden="true"></i></button>`;
  }

  function renderBelt() {
    const box = el('craftBeltSlots');
    const actions = el('craftBeltActions');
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
        btn.className = `belt-pouch locked${canUnlock ? ' unlockable' : ''}`;
        btn.dataset.slot = String(i);
        btn.innerHTML = `<span class="loop${canUnlock ? ' hot' : ''}" data-loop="sewn"><span class="belt-lock-star">${canUnlock ? 'Open' : `${pic('hud_star', 12)}${w.stars}`}</span></span>`;
        btn.setAttribute('aria-label', canUnlock ? `Open belt slot ${i + 1}` : `Belt slot ${i + 1}, locked until ${w.stars} stars`);
        btn.title = `${w.name} (${stars}/${w.stars} stars)`;
        btn.onclick = async () => {
          selectedSlot = -1;
          if (!prevOk) {
            showToast('Open belt slot 2 first.');
            renderCraft();
            return;
          }
          if (!canUnlock) {
            showToast(`Earn ${w.stars} stars to open this slot. You have ${stars}.`);
            renderCraft();
            return;
          }
          const ok = await nav.ask('Open this belt slot?', `You have ${stars} stars. Opening it does not spend them.`, 'Open it', 'Cancel');
          if (!ok) return;
          const res = buildWorkshopItem(w.id);
          if (res.ok) {
            SND.build();
            showToast('New belt slot open!');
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
        btn.innerHTML = `<span class="loop${selectedSlot === i ? ' hot' : ''}" data-loop="loaded">${pic(m, 28, { alt: MATS[m].name })}</span>`;
        btn.title = MATS[m].name;
      } else {
        btn.innerHTML = `<span class="loop${selectedSlot >= 0 ? ' hot' : ''}" data-loop="empty"></span>`;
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

    const free = G.belt.slice(0, cap).filter((q) => !q).length;
    el('craftBeltFree').textContent = free ? `Room for ${free}` : 'Full';
    el('craftBeltNote').hidden = selectedSlot >= 0;
    if (selectedSlot >= 0 && G.belt[selectedSlot]) {
      const m = G.belt[selectedSlot];
      actions.hidden = false;
      actions.innerHTML = `<span>Tap a slot<br>to move it</span><button id="craftDropBtn" type="button" class="px-btn btn-danger">Drop</button>`;
      el('craftDropBtn').onclick = async () => {
        const idx = selectedSlot;
        selectedSlot = -1;
        const ok = await nav.ask(`Drop ${MATS[m].name}?`, 'It is gone for good. You do not get the ore back.', 'Drop', 'Keep');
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
    el('craftOres').innerHTML = storeItemsHtml(STORE_ORES, G.bank);
    el('craftGems').innerHTML = storeItemsHtml(STORE_GEMS, G.bank);
  }

  // ---- The Forge: what is in the mould, what it needs, and the six steps down ----
  function renderForge() {
    const goal = nextGoal(), tier = G.run.tool || 0, next = tier + 1 < TOOLS.length ? tier + 1 : -1;
    const card = el('craftNextToolCard'), steps6 = el('craftToolBar');
    const cost = goal && !goal.secret ? Object.entries(goal.cost) : [];
    const pct = goal && !goal.secret ? cost.reduce((a, [k, n]) => a + Math.min(1, (G.bank[k] || 0) / n), 0) / cost.length : 0;
    el('craftSub').textContent = next > 0 ? `Next: ${ZONES[next].name}` : goal?.secret ? 'Something glows deep below' : 'The Ancient Core';
    paint(['forge', tier, next, Math.round(pct * 60), goal?.sprite, cost.length, !goal], () => paintForge(z.W, z.H, z, {
      tier, next, pct, ready: !!goal?.ready, art: goal ? spriteKeyFor(goal.sprite) : 'icon_prism_key', n: cost.length, own: !goal,
    }));

    const block = goal && !isDone(goal.gate) ? [`Clear ${boardTag(goal.gate)} first`, 'Then you can forge it'] : null;
    card.innerHTML = `<strong class="forge-name sign-t">${goal ? goal.name : 'Prism Key forged'}</strong>`
      + (cost.length ? `<div class="crates">${cost.map(([k, n]) => {
        const have = G.bank[k] || 0;
        return `<span class="crate${have >= n ? ' ok' : ''}" title="${DROPS[k][0]}: you have ${have}, it needs ${n}">${pic(k, 32, { alt: DROPS[k][0] })}<span><b class="sign-t">${Math.min(999, have)}</b><small>of ${n}</small></span>`
          + `<span class="bar"><i style="width:${Math.min(100, Math.round((have / n) * 100))}%"></i></span></span>`;
      }).join('')}</div>${actionHtml(next > 0 ? 'forgeToolBtn' : 'forgePrismKeyBtn', `Forge ${goal.name}`, goal.cost, block)}`
        : `<p class="forge-word">${goal ? 'Something special is deep below. Keep digging.' : 'The Ancient Core below The Crust is open.'}</p>`);
    const go = card.querySelector('.btn-act');
    if (go) go.onclick = goal.ready ? (next > 0 ? handleForgeTool : handleForgePrismKey) : () => nav.openMap();

    steps6.innerHTML = '';
    const at = steps(z);
    TOOLS.forEach((t, k) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tool-tile${k <= tier ? ' have' : ''}${k === next ? ' next' : ''}`;
      btn.setAttribute('aria-label', `${t.name}${k <= tier ? ', forged' : ''}`);
      btn.innerHTML = k <= tier || k === next ? `<span>${t.short}</span>` : '';
      put(btn, z.u, at[k][0], at[k][1] - 37, 48, 56);
      btn.onclick = () => showToast(k <= tier ? `${t.name}: forged.` : k === next ? `${t.name}: next to forge.` : `Forge ${TOOLS[next].name} first.`);
      steps6.append(btn);
    });
  }

  async function handleForgeTool() {
    const nextTier = (G.run.tool || 0) + 1;
    if (nextTier >= TOOLS.length) return;
    const ok = await nav.ask(`Forge ${TOOLS[nextTier].name}?`, `Opens ${ZONES[nextTier].name}.`, 'Forge', 'Cancel');
    if (!ok) return;
    const res = forgeNextTool();
    if (!res.ok) return;
    SND.forge();
    buzz([30, 40, 30, 40, 60]);
    showForgeMoment(res.tool.sprite, `${res.tool.name} forged!`, `${res.zone.name} is now open.`, res.zone.rock);
  }

  async function handleForgePrismKey() {
    if (G.run.prismKey) return;
    const ok = await nav.ask('Forge the Prism Key?', 'It opens the Ancient Core below The Crust.', 'Forge it', 'Cancel');
    if (!ok) return;
    const res = forgePrismKey();
    if (!res.ok) return;
    SND.prismKey();
    buzz([35, 35, 70]);
    showForgeMoment('icon_prism_key', 'Prism Key forged!', 'The Ancient Core is open on the map.');
  }

  function showForgeMoment(spriteKey, title, sub, rock = '') {
    const dlg = el('forgeDialog');
    el('fmTitle').textContent = title;
    el('fmSub').textContent = sub;
    el('fmRock').innerHTML = rock ? pic(rock, 32).repeat(4) : '';
    renderCraft();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.forge-card')?.focus({ preventScroll: true });
    const base = Math.round(dlg.querySelector('.ui-card').getBoundingClientRect().top / z.u);
    paintForged(el('fmScene'), z.u, z.W, z.H, base, spriteKeyFor(spriteKey));
  }

  // ---- Bench and Potions: one list, one row open at a time ----
  const LIMITS = { have_one: ['On your belt', 'One at a time'], used: ['All gone', 'Refills after the board you are on'] };
  function renderList(tab) {
    const [boxId, kind, station, verb] = tab === 'equip' ? ['craftPanelEquip', 'equip', 'bench', 'Craft'] : ['craftPanelPotions', 'potion', 'table', 'Brew'];
    const box = el(boxId), built = !!G.run.wk?.[station], w = WORKSHOP[station], full = beltFreeSlot() < 0;
    const list = RECIPES.filter((q) => q.kind === kind);
    const open = !built ? '' : list.some((q) => q.m === picked[tab]) ? picked[tab] : (list.find((q) => canAfford(q.cost) && !craftLimit(q)) || list[0]).m;
    const name = (m) => MATS[m].name.replace('Potion of ', '');
    const openRow = (icon, title, text, cost, action) => `<div class="cl-open" data-skin="open"${icon in MATS ? ` data-recipe="${icon}"` : ''}>
        <div class="cl-head"><span class="cl-pic">${pic(icon, 64)}</span><div><strong class="sign-t">${title}</strong><p>${text}</p></div></div>
        <div class="costs">${Object.entries(cost).map(([k, v]) => costHtml(k, G.bank[k] || 0, v)).join('') || '<span class="cost-free">Free to make</span>'}</div>${action}</div>`;
    const row = (q) => {
      const need = Object.keys(q.cost).filter((k) => (G.bank[k] || 0) < q.cost[k]), ok = built && !need.length;
      return `<button type="button" class="cl-row${ok ? ' ready' : ''}${built ? '' : ' locked'}" data-recipe="${q.m}" aria-expanded="false"${built ? '' : ' disabled'}>${pic(q.m, 32)}`
        + `<span class="cl-name"><b class="sign-t">${name(q.m)}</b><span>${q.short}</span></span>`
        + (!built ? '' : ok && craftLimit(q) ? `<span class="cl-need">${LIMITS[craftLimit(q)][0]}</span>` : ok ? '<span class="cl-ok">Ready<i class="ic ic-check" aria-hidden="true"></i></span>'
          : `<span class="cl-need">Needs<span>${need.slice(0, 3).map((k) => pic(k, 20, { alt: DROPS[k][0] })).join('')}</span></span>`)
        + '</button>';
    };
    box.innerHTML = (built ? '' : openRow(w.sprite, w.name, w.desc, w.cost, actionHtml('', 'Build', w.cost)))
      + list.map((q) => (q.m === open
        ? openRow(q.m, name(q.m), q.desc, q.cost, actionHtml('', verb, q.cost, LIMITS[craftLimit(q)] || (full ? ['Your belt is full', 'Use or drop an item first'] : null)))
        : row(q))).join('');

    box.querySelectorAll('.cl-row').forEach((btn) => { btn.onclick = () => { picked[tab] = btn.dataset.recipe; renderList(tab); }; });
    const act = box.querySelector('.btn-act'), cost = built ? list.find((q) => q.m === open).cost : w.cost;
    act.onclick = built ? () => make(open) : () => build(station);
    if (!canAfford(cost)) act.onclick = () => { analytics.track('craft_blocked', { m: built ? open : station, why: 'short' }); nav.openMap(); };
  }

  async function build(station) {
    const w = WORKSHOP[station];
    const ok = await nav.ask(`Build the ${w.name}?`, 'You only need to build it once.', 'Build', 'Cancel');
    if (!ok || !buildWorkshopItem(station).ok) return;
    SND.build();
    showToast(`${w.name} built!`);
    renderCraft();
  }

  // One tap makes it: only tools, stations and dropping things ask first
  function make(m) {
    const limit = craftLimit(RECIPES.find((q) => q.m === m));
    if (limit) {
      showToast(limit === 'used' ? 'You can fill another bag once the board you are on is done.' : 'You can carry one bag at a time.');
      return;
    }
    if (beltFreeSlot() < 0) {
      showToast('Your belt is full. Use or drop an item first.');
      analytics.track('craft_blocked', { m, why: 'belt_full' });
      return;
    }
    const res = craftRecipe(m);
    if (!res.ok) return;
    SND.craft();
    buzz(14);
    showToast(`${MATS[m].name} is on your belt!`);
    renderCraft();
    if (!G.settings.reduce) document.querySelector(`#craftBeltSlots .belt-pouch[data-slot="${res.slot}"]`)?.classList.add('just-crafted');
  }

  function syncTabs() {
    const wk = G.run.wk || {};
    const curTier = G.run.tool || 0;
    const nextTier = curTier + 1 < TOOLS.length ? curTier + 1 : -1;
    const toolReady = (nextTier > 0 && isDone(Z_START[nextTier] - 1) && canAfford(toolCost(nextTier)))
      || (!G.run.prismKey && isDone(CORE_IDX - 1) && canAfford(PRISM_KEY.cost));
    const equipReady = (!wk.bench && canAfford(WORKSHOP.bench.cost))
      || (!!wk.bench && beltFreeSlot() >= 0 && RECIPES.some((r) => r.kind === 'equip' && canAfford(r.cost) && !craftLimit(r)));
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
    el('craftPanelTools').hidden = activeTab !== 'tools';
    el('craftPanelEquip').hidden = activeTab !== 'equip';
    el('craftPanelPotions').hidden = activeTab !== 'potions';
    el('craftBelt').hidden = activeTab === 'tools';
    el('craftTitle').textContent = { tools: 'The Forge', equip: 'Workbench', potions: 'Potions' }[activeTab];
    if (activeTab === 'equip') el('craftSub').textContent = 'Gear for your belt';
    if (activeTab === 'potions') el('craftSub').textContent = 'Brews for your belt';
  }

  // The room is painted for this screen; only what changes is painted again
  function paint(parts, draw) {
    const id = JSON.stringify([z, ...parts]);
    if (id === stage) return;
    stage = id;
    const cv = el('craftCanvas'), art = room(['camp', z, ...parts], draw);
    cv.width = art.width; cv.height = art.height;
    cv.getContext('2d').drawImage(art, 0, 0);
    fitCanvas(cv, z.u);
  }

  function layOut() {
    const v = readView(), sc = el('screenCraft');
    const u = Math.min(v.u, (v.vh - v.st - Math.max(8, v.sb)) / 562), W = Math.ceil(v.vw / u - 0.02), H = Math.ceil(v.vh / u - 0.02);
    const y = Math.round(v.st / u) + 6, tabs = H - Math.max(7, Math.round(v.sb / u)) - 39, list = y + 114;
    z = { u, W, H, cx: Math.round((W - 295) / 2 - 0.01), y, tabs, list, listH: tabs - 7 - list };
    if (sc.dataset.u !== String(u)) { setUnit(sc, u); redress(); }
    put(el('craftCol'), u, z.cx, 0, 295, H);
    put(el('craftBackBtn'), u, 5, y, 35, 34);
    put(el('craftSign'), u, 46, y, 203, 33);
    put(el('craftStash'), u, 0, y + 38, 295, 34);
    put(el('craftBelt'), u, 0, y + 74, 295, 38);
    put(el('craftPanelTools'), u, 0, y + 74, 295, tabs - y - 80);
    for (const id of ['craftPanelEquip', 'craftPanelPotions']) put(el(id), u, 9, list + 7, 277, z.listH - 14);
    put(el('craftTabs'), u, 3, tabs, 289, 38);
    put(el('craftNextToolCard'), u, 0, 0, 295, 212);
    put(el('craftToolBar'), u, -z.cx, -(y + 74), 0, 0);
  }
  window.addEventListener('resize', () => { if (G.screen === 'craft') renderCraft(); });

  function renderCraft() {
    layOut();
    renderStash();
    if (activeTab === 'tools') renderForge();
    else {
      paint(['bench'], () => paintBench(z.W, z.H, z));
      renderBelt();
      renderList(activeTab);
    }
    syncTabs();
  }

  function setTab(tab) {
    activeTab = tab;
    selectedSlot = -1;
    renderCraft();
  }
  document.querySelectorAll('#craftTabs .craft-tab').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  el('craftBackBtn').addEventListener('click', () => nav.openMap());
  el('fmDoneBtn').addEventListener('click', () => {
    el('forgeDialog').close();
    nav.openMap();
  });

  return {
    openCraft() {
      selectedSlot = -1;
      activeTab = 'tools';
      nav.showScreen('craft');
      renderCraft();
    },
    setTab,
    renderCraft,
  };
}
