// The mine map: daylight and the camp on top, one band per layer below, the current layer open.
// Tapping a stop shows a small card; a tablet on its side shows the same details beside the map.

import {
  BOARD_COUNT, CORE_IDX, DROPS, GEM_KEYS, ORES, PRISM_KEY, TOOLS,
  WORKSHOP, ZONES, Z_START, boardTag, ironRichBoards, modifierFor, toolCost,
  toolNeeded, zoneOfIdx,
} from '../data.js';
import { COLS, genMap } from '../maps.js';
import { spriteKeyFor } from '../assets.js';
import { BAND, ROW, paintMap } from './px/map.js';
import { picUrl } from './px/engine.js';
import { put, readView, setUnit } from './px/view.js';
import { redress } from './px/skins.js';
import {
  G, boardDefFor, canAfford, frontier, getSavedBoard,
  isDone, isGateWaiting, isUnlocked, nextGoal, restoreSavedBoard, runStarsEarned, zoneStars,
} from '../state.js';
import { tipOnce, clearToast } from './onboarding.js';
import { costHtml, pic } from './render.js';

function resourceRarity(key, def) {
  if (key === 'wood') {
    const share = def.base?.log || 0;
    return share >= 0.25 ? ['Common', 3] : ['Uncommon', 2];
  }
  if (key === 'ruby') {
    const b = def.budget?.ruby ?? 1.5;
    return b >= 2.2 ? ['Uncommon', 2] : ['Rare', 1];
  }
  if (GEM_KEYS.includes(key)) {
    return (def.gems?.[key]?.p ?? 0.01) >= 0.025 ? ['Uncommon', 2] : ['Rare', 1];
  }
  const budget = def.budget?.[key] ?? ((ORES[key]?.p || 0.05) * 40);
  if (budget >= 3.2) return ['Common', 3];
  if (budget >= 1.1) return ['Uncommon', 2];
  return ['Rare', 1];
}

export function createMapController(nav) {
  let mapData = null;
  let mapKey = '';
  let expandedZone = 0;
  let lastFrontierZone = -1;
  let openPopIdx = -1;
  let selectedDeskIdx = -1;
  let resizeTimer = 0;

  let unit = 4 / 3;
  let painted = '';

  const isLandscapeTabletMap = () => window.innerWidth >= 820 && window.innerWidth > window.innerHeight;

  function campActionFlags() {
    const nextTier = (G.run.tool || 0) + 1;
    const toolReady = (nextTier < TOOLS.length && isDone(Z_START[nextTier] - 1) && canAfford(toolCost(nextTier)))
      || (!G.run.prismKey && isDone(CORE_IDX - 1) && canAfford(PRISM_KEY.cost));
    const wk = G.run.wk || {};
    const stars = runStarsEarned();
    const readyUnlockNames = [];
    if (!wk.bench && canAfford(WORKSHOP.bench.cost)) readyUnlockNames.push('Workbench');
    if (!wk.table && canAfford(WORKSHOP.table.cost)) readyUnlockNames.push('Brewing table');
    if (!wk.belt2 && stars >= WORKSHOP.belt2.stars) readyUnlockNames.push('belt slot 2');
    if (wk.belt2 && !wk.belt3 && stars >= WORKSHOP.belt3.stars) readyUnlockNames.push('belt slot 3');
    const otherReady = readyUnlockNames.length > 0;
    return { toolReady, otherReady, readyUnlockNames, anyReady: toolReady || otherReady };
  }

  function buildBoardDetailMarkup(idx) {
    const def = boardDefFor(idx);
    const gate = isGateWaiting(idx);
    const sb = getSavedBoard();
    let starsHtml = '';
    let rowsHtml = '';
    let ctaLabel = '';
    if (gate) {
      const isCore = idx === CORE_IDX;
      const reqName = isCore ? PRISM_KEY.name : TOOLS[toolNeeded(def.zone)].name;
      const reqCost = isCore ? PRISM_KEY.cost : toolCost(toolNeeded(def.zone));
      starsHtml = `<span class="mp-gate">Needs ${isCore ? 'the ' : ''}${reqName}</span>`;
      rowsHtml = Object.entries(reqCost).map(([k, v]) => {
        const have = G.bank[k] || 0;
        const ok = have >= v;
        return `<div class="mp-row">`
          + `${pic(k, 18)}<span class="mp-row-l">${DROPS[k]?.[0] || k}</span>`
          + `<span class="mp-need ${ok ? 'ok' : 'short'}">${have} / ${v}</span>`
          + `</div>`;
      }).join('');
      ctaLabel = 'Go to camp';
    } else {
      starsHtml = def.starAt.slice(0, 3).map((n, s) => `<span class="mp-star"><i>${'★'.repeat(s + 1)}</i> ${n.toLocaleString()}</span>`).join('')
        + (def.ironRich ? `<span class="mp-rich">${pic('iron', 16)}Iron-rich: twice the iron</span>` : '');
      const resKeys = [
        ...(def.base?.log ? ['wood'] : []),
        ...(def.ores || []),
        ...Object.keys(def.gems || {}),
      ];
      rowsHtml = resKeys.map((k) => {
        const [rarity, pips] = resourceRarity(k, def);
        const cls = rarity === 'Common' ? 'common' : rarity === 'Uncommon' ? 'uncommon' : 'rare';
        const label = DROPS[k]?.[0] || k;
        const pipHtml = [1, 2, 3].map((p) => `<i class="mp-pip${p <= pips ? ` on ${cls}` : ''}"></i>`).join('');
        return `<div class="mp-row">`
          + `${pic(k, 18)}<span class="mp-row-l">${label}</span>`
          + `<span class="mp-pips" aria-hidden="true">${pipHtml}</span><span class="mp-rar ${cls}">${rarity}</span>`
          + `</div>`;
      }).join('');
      ctaLabel = (sb && sb.idx === idx) ? 'Continue' : 'Enter mine';
    }
    return { def, gate, sb, starsHtml, rowsHtml, ctaLabel };
  }

  function leaveText(sb) {
    const cart = Object.entries(sb.hand || {}).filter(([k, v]) => v > 0 && DROPS[k]).map(([k, v]) => `${v} ${DROPS[k][0]}`);
    return cart.length ? `Your cart (${cart.join(', ')}) will be lost.` : 'That try will end.';
  }

  async function launchBoardFromMap(idx, def, gate, sb) {
    closeBoardPop();
    if (gate) {
      nav.openCraft();
      return;
    }
    if (idx === CORE_IDX && isUnlocked(idx)) {
      nav.openCore();
      return;
    }
    if (sb && sb.idx === idx) {
      restoreSavedBoard(sb);
      nav.resumeBoard();
      return;
    }
    if (sb && sb.idx !== idx) {
      const ok = await nav.ask(
        `Leave ${boardTag(sb.idx)}?`,
        leaveText(sb),
        'Enter mine',
        'Cancel'
      );
      if (!ok) return;
    }
    nav.playBoard(idx, true);
  }

  function renderScoutDesk(idx) {
    const desk = document.getElementById('mapScoutDesk');
    if (!desk) return;
    if (!isLandscapeTabletMap()) {
      desk.innerHTML = '';
      return;
    }
    const sb = getSavedBoard();
    const safeIdx = (idx >= 0 && idx < BOARD_COUNT && (isUnlocked(idx) || isGateWaiting(idx)))
      ? idx
      : (sb ? sb.idx : Math.min(frontier(), BOARD_COUNT - 1));
    selectedDeskIdx = safeIdx;

    const { def, gate, starsHtml, rowsHtml, ctaLabel } = buildBoardDetailMarkup(safeIdx);
    const goal = nextGoal();
    const { toolReady, otherReady, readyUnlockNames } = campActionFlags();
    const readyNote = toolReady ? 'Ready to forge' : otherReady ? `Ready: ${readyUnlockNames.join(', ')}` : '';
    const chips = goal && !goal.secret
      ? `<div class="cost-row">${Object.entries(goal.cost).map(([k, v]) => costHtml(k, G.bank[k] || 0, v)).join('')}</div>`
      : '';

    desk.innerHTML = `
      <div class="ui-card scout-card" data-skin="panel">
        <div class="mp-head"><strong class="sign-t">${def.tag}</strong><span class="mp-title">${def.core ? 'The Ancient Core' : ZONES[def.zone].name}</span></div>
        <div class="mp-stars">${starsHtml}</div>
        <div class="rule" data-skin="rule" aria-hidden="true"></div>
        <div class="mp-rows">${rowsHtml}</div>
        <button id="scoutEnterBtn" type="button" class="px-btn-gold btn-md mp-enter">${ctaLabel}</button>
      </div>
      <div class="ui-card scout-card" data-skin="panel">
        <div class="scout-tool-row">
          <span class="card-pic" data-skin="well"><img src="${picUrl(spriteKeyFor(goal ? goal.sprite : TOOLS[G.run.tool || 0].sprite), 32, !!goal?.secret)}" alt="" class="pix p32"></span>
          <p><strong>${goal ? `Next: ${goal.name}` : 'Everything is forged'}</strong><br>${readyNote || (goal?.enough ? `Clear ${boardTag(goal.gate)} first` : `You have ${TOOLS[G.run.tool || 0].name}`)}</p>
        </div>
        ${chips}
        <button id="scoutForgeBtn" type="button" class="px-btn btn-md">Go to camp</button>
      </div>
    `;

    document.getElementById('scoutEnterBtn')?.addEventListener('click', () => launchBoardFromMap(safeIdx, def, gate, sb));
    document.getElementById('scoutForgeBtn')?.addEventListener('click', () => {
      closeBoardPop();
      nav.openCraft();
    });
  }

  function highestReachedZone() {
    let maxZ = 0;
    for (let z = 1; z < ZONES.length - 1; z++) {
      if (isUnlocked(Z_START[z]) || isGateWaiting(Z_START[z])) maxZ = z;
    }
    return maxZ;
  }

  function closeBoardPop() {
    openPopIdx = -1;
    const pop = document.getElementById('mapBoardPop');
    if (pop) pop.hidden = true;
    document.getElementById('mapInner').classList.remove('popped');
    document.querySelector('.map-node.picked')?.classList.remove('picked');
  }

  // Dismiss anchored Card B when tapping outside on the map
  document.addEventListener('pointerdown', (e) => {
    if (G.screen !== 'map' || openPopIdx < 0) return;
    if (!e.target.closest('#mapBoardPop') && !e.target.closest('.map-node')) {
      closeBoardPop();
    }
  });

  function renderMap(opts = {}) {
    closeBoardPop();
    const key = `${G.run.seed}|${G.run.day}`;
    if (!mapData || mapKey !== key) {
      mapData = genMap(G.run.seed);
      mapKey = key;
    }

    const v = readView(), wide = isLandscapeTabletMap(), screen = document.getElementById('screenMap'), inner = document.getElementById('mapInner');
    unit = wide ? Math.max(1.6, v.u) : v.u;
    const W = Math.ceil((wide ? v.vw - 232 * unit : v.vw) / unit - 0.02), head = Math.round(v.st / unit) + 6;
    if (screen.dataset.u !== String(unit)) { setUnit(screen, unit); redress(); }

    document.getElementById('mapCampBtn').classList.toggle('has-ready', campActionFlags().anyReady);
    document.getElementById('mapStars').textContent = String(runStarsEarned());
    const goal = nextGoal();
    const goalEl = document.getElementById('mapGoal');
    goalEl.hidden = !goal;
    if (goal) {
      goalEl.title = `Next: ${goal.name}`;
      goalEl.classList.toggle('ready', goal.ready);
      goalEl.innerHTML = `<img src="${picUrl(spriteKeyFor(goal.sprite), 25, goal.secret)}" alt="Next: ${goal.name}" class="pix p25">`
        + (goal.enough ? `<b>${goal.ready ? 'Ready' : 'Saved up'}</b>` : `<b>${goal.have}<br>of ${goal.need}</b><img src="${picUrl(spriteKeyFor(goal.k), 20)}" alt="${DROPS[goal.k][0]}" class="pix p20">`);
    }

    const mod = modifierFor(G.run.day);
    const boostBar = document.getElementById('mapBoostBar');
    boostBar.hidden = !mod;
    if (mod) boostBar.textContent = `${mod.name} today`;

    const prevHighest = lastFrontierZone;
    const highestZ = highestReachedZone();
    const newlyUnlockedLayer = prevHighest >= 0 && highestZ > prevHighest && opts.justDone !== undefined;
    if (lastFrontierZone !== highestZ || opts.justDone !== undefined) {
      expandedZone = opts.justDone !== undefined
        ? Math.min(highestZ, zoneOfIdx(Math.min(BOARD_COUNT - 1, opts.justDone + 1)))
        : highestZ;
      lastFrontierZone = highestZ;
    }
    if (expandedZone > highestZ) expandedZone = highestZ;

    // ---- One tall picture: sky and camp, a band per layer you know, the open layer's diggings, then dark rock
    const ground = head + 146, bands = [], deeper = [];
    let y = ground;
    for (let zone = 0; zone <= highestZ; zone++) {
      const open = zone === expandedZone;
      bands.push({ zone, y, h: BAND, open });
      y += BAND + (open ? ROW * 8 : 0);
    }
    const layers = ZONES.length - 1; // the Core is not a layer of rock
    for (let zone = highestZ + 1; zone < layers; zone++) {
      deeper.push({ zone, y, h: 34, dim: Math.max(0.07, 0.2 - 0.04 * deeper.length) });
      y += 34;
    }
    const coreOpen = isUnlocked(CORE_IDX) || isGateWaiting(CORE_IDX), coreY = y;
    y += coreOpen ? 78 : 40;
    const H = Math.max(y + Math.round(v.sb / unit), Math.ceil(v.vh / unit));
    deeper.push({ zone: layers - 1, y: coreY, h: H - coreY, dim: 0.06 });

    const openBand = bands.find((q) => q.open), y0 = openBand.y + BAND, cols = mapData.layers[expandedZone].cols, startIdx = Z_START[expandedZone];
    const pitch = Math.min(36, (W / 295) * 30), at = cols.map((c, j) => [Math.round(W / 2 + 3 + (c - (COLS - 1) / 2) * pitch), y0 + j * ROW + 17]);
    const known = (idx) => isUnlocked(idx) || isGateWaiting(idx);
    let cur = 0;
    while (cur < 7 && known(startIdx + cur + 1)) cur++;
    const sb = getSavedBoard(), richSet = ironRichBoards(G.run.seed), rich = cols.map((_, j) => j).filter((j) => richSet.has(startIdx + j));

    const id = JSON.stringify([W, H, ground, bands, at, cur, rich, coreOpen]);
    const cv = document.getElementById('mapCanvas');
    if (painted !== id) {
      const art = paintMap(W, H, { G: ground, bands, at, cur, lit: at[cur], rich, deeper, sunY: head + 50 });
      cv.width = art.width; cv.height = art.height;
      cv.getContext('2d').drawImage(art, 0, 0);
      painted = id;
    }
    put(cv, unit, 0, 0, W, H);
    inner.style.width = `${W * unit}px`;
    inner.style.height = `${H * unit}px`;
    put(document.getElementById('mapSurface'), unit, 0, 0, W, ground);

    const strataEl = document.getElementById('mapStrata');
    strataEl.innerHTML = '';
    const place = (el, ...box) => { put(el, unit, ...box); strataEl.append(el); return el; };
    for (const { zone, y: top, open } of bands) {
      const zs = zoneStars(zone), el = document.createElement(open ? 'div' : 'button');
      el.className = open ? 'strata-head' : 'strata-collapsed';
      el.dataset.zone = String(zone);
      el.innerHTML = `<span class="strata-bar-content"><span class="strata-name sign-t">${ZONES[zone].name}</span><span class="strata-stars">${zs.got} of ${zs.max} <em>★</em></span></span>`;
      if (!open) {
        el.type = 'button';
        el.onclick = () => { expandedZone = zone; renderMap(); };
      }
      place(el, 0, top, W, BAND);
    }

    const wrap = document.createElement('div');
    wrap.className = `strata-expanded${newlyUnlockedLayer && expandedZone === highestZ ? ' layer-illuminating' : ''}`;
    wrap.dataset.zone = String(expandedZone);
    place(wrap, 0, y0, W, ROW * 8);
    for (let j = 0; j < 8; j++) {
      const idx = startIdx + j;
      if (!known(idx)) continue; // boards further down are only chalk circles on the rock
      const btn = document.createElement('button'), gate = isGateWaiting(idx), done = !gate && isDone(idx), st = (G.run.stars || {})[idx] || 0;
      btn.type = 'button';
      btn.className = `map-node ${gate ? 'gate' : done ? 'done' : 'open'}`;
      btn.dataset.idx = String(idx);
      put(btn, unit, at[j][0] - 24, j * ROW, 48, ROW);
      const resume = sb && sb.idx === idx;
      btn.innerHTML = gate ? `<span class="node-face" data-skin="brass">${pic(TOOLS[toolNeeded(expandedZone)].sprite, 25)}</span>`
        : done && !resume ? `<span class="ntag">${boardTag(idx)}</span><span class="nstars">${'★'.repeat(st)}<em>${'★'.repeat(3 - st)}</em></span>`
        : `<span class="node-face" data-skin="brass"><b class="sign-t">${boardTag(idx)}</b></span>`;
      btn.setAttribute('aria-label', gate ? `${boardTag(idx)}, needs ${TOOLS[toolNeeded(expandedZone)].name}`
        : `${ZONES[expandedZone].name} Board ${j + 1}${done ? `, ${st} stars` : ', available'}${rich.includes(j) ? ', iron-rich' : ''}${resume ? ', in progress' : ''}`);
      if (resume) btn.classList.add('progress');
      if (wide && selectedDeskIdx === idx) btn.classList.add('selected-desk');
      btn.onclick = (e) => { e.stopPropagation(); onNodeTap(idx, btn); };
      wrap.append(btn);
    }

    deeper.forEach(({ zone, y: top, h }, i) => {
      const core = i === deeper.length - 1;
      if (core && coreOpen) return;
      const el = document.createElement('div');
      el.className = `strata-unlit${core ? ' core-row' : ''}`;
      el.dataset.zone = core ? 'core' : String(zone);
      if (i === 0) el.textContent = 'Unexplored';
      place(el, 0, top, W, core ? 40 : h);
    });
    if (coreOpen) {
      const gate = isGateWaiting(CORE_IDX), btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-node core-row-section';
      btn.dataset.idx = String(CORE_IDX);
      btn.innerHTML = `<span class="node-face" data-skin="${gate ? 'timber' : 'brass'}">${pic(gate ? 'icon_prism_key' : 'icon_portal', 32)}</span><span>${gate ? 'The Ancient Core needs the Prism Key' : 'Enter the Ancient Core'}</span>`;
      btn.onclick = (e) => { e.stopPropagation(); onNodeTap(CORE_IDX, btn); };
      place(btn, (W >> 1) - 110, coreY + 6, 220, 62);
    }

    // Refresh Tablet Landscape Expedition Scout Desk
    if (isLandscapeTabletMap()) {
      const targetDesk = (opts.justDone !== undefined)
        ? Math.min(BOARD_COUNT - 1, opts.justDone + 1)
        : (selectedDeskIdx >= 0 ? selectedDeskIdx : (sb ? sb.idx : Math.min(frontier(), BOARD_COUNT - 1)));
      renderScoutDesk(targetDesk);
    } else {
      const desk = document.getElementById('mapScoutDesk');
      if (desk) desk.innerHTML = '';
    }

    // Contextual one-time tips
    if (opts.justDone === 0) {
      tipOnce('map_camp', 'Tap the camp to forge tools and brew potions.');
    } else if (isGateWaiting(frontier())) {
      const f = frontier();
      if (f === CORE_IDX) {
        tipOnce('prism_gate', 'The Ancient Core is waiting. Tap the camp to forge the Prism Key.');
      } else {
        const t = TOOLS[toolNeeded(zoneOfIdx(f))];
        tipOnce('tool_gate', `${ZONES[zoneOfIdx(f)].name} needs ${t.name}. Tap the camp to forge them, or dig earlier boards again for more ore.`);
      }
    }
  }

  function onNodeTap(idx, anchorEl = null) {
    if (idx === CORE_IDX && isUnlocked(idx)) {
      closeBoardPop();
      nav.openCore();
      return;
    }
    if (isLandscapeTabletMap()) {
      closeBoardPop();
      document.querySelectorAll('#mapStrata .map-node.selected-desk').forEach((el) => el.classList.remove('selected-desk'));
      anchorEl?.classList.add('selected-desk');
      renderScoutDesk(idx);
      return;
    }
    if (openPopIdx === idx) {
      closeBoardPop();
      return;
    }
    openAnchoredCard(idx, anchorEl);
  }

  // Where the plates at the top end; they lie over the map on phones
  const headBottom = () => Math.max(document.getElementById('mapTop').getBoundingClientRect().bottom, document.getElementById('mapScroll').getBoundingClientRect().top);

  // The small card for a tapped stop: star scores, what is in the rock, and the way in
  function openAnchoredCard(idx, anchorEl) {
    const pop = document.getElementById('mapBoardPop');
    const inner = document.getElementById('mapInner');
    if (!pop || !inner) return;
    clearToast();
    document.querySelector('.map-node.picked')?.classList.remove('picked');
    anchorEl?.classList.add('picked');
    inner.classList.add('popped');
    openPopIdx = idx;

    const { def, gate, sb, starsHtml, rowsHtml, ctaLabel } = buildBoardDetailMarkup(idx);
    document.getElementById('mpCode').textContent = def.tag;
    document.getElementById('mpTitle').textContent = def.core ? 'The Ancient Core' : ZONES[def.zone].name;
    document.getElementById('mpStars').innerHTML = starsHtml;
    document.getElementById('mpRows').innerHTML = rowsHtml;
    const enterBtn = document.getElementById('mpEnter');
    enterBtn.textContent = ctaLabel;
    enterBtn.onclick = () => launchBoardFromMap(idx, def, gate, sb);

    // Above the stop, or below it when there is more room
    pop.hidden = false;
    pop.classList.remove('below');
    const cardW = Math.min(214 * unit, inner.clientWidth - 16);
    pop.style.width = `${cardW}px`;
    const cardH = pop.offsetHeight || 205;

    const innerRect = inner.getBoundingClientRect();
    const scrollEl = document.getElementById('mapScroll');
    const scrollRect = scrollEl ? scrollEl.getBoundingClientRect() : innerRect;
    const target = anchorEl || inner.querySelector(`.map-node[data-idx="${idx}"]`);
    let nodeCenterX = inner.clientWidth / 2;
    let nodeTop = 180;
    let nodeBottom = 224;
    let tr = null;
    if (target) {
      tr = target.getBoundingClientRect();
      nodeCenterX = tr.left - innerRect.left + tr.width / 2;
      nodeTop = tr.top - innerRect.top;
      nodeBottom = tr.bottom - innerRect.top;
    }

    const left = Math.max(8, Math.min(inner.clientWidth - cardW - 8, nodeCenterX - cardW / 2));
    const spaceAbove = tr ? (tr.top - headBottom() - 12) : nodeTop;
    const spaceBelow = tr ? (scrollRect.bottom - tr.bottom - 42) : (inner.clientHeight - nodeBottom);
    const placeBelow = (spaceBelow >= cardH + 12) ? (nodeTop < cardH + 22 || spaceBelow >= spaceAbove) : (spaceAbove < cardH + 12 && spaceBelow > spaceAbove);
    let top = placeBelow ? (nodeBottom + 8 * unit) : (nodeTop - cardH - 9 * unit);

    // Clamp strictly within visible scroll viewport (clearing top header AND bottom iOS Home Indicator!)
    if (scrollEl) {
      const minVisTop = scrollEl.scrollTop + headBottom() - scrollRect.top + 8;
      const maxVisTop = scrollEl.scrollTop + Math.max(8, scrollEl.clientHeight - cardH - 42);
      top = Math.max(minVisTop, Math.min(maxVisTop, top));
    } else {
      top = Math.max(8, top);
    }

    pop.classList.toggle('below', placeBelow);
    pop.style.left = `${left.toFixed(1)}px`;
    pop.style.top = `${top.toFixed(1)}px`;

    const caret = document.getElementById('mpCaret');
    if (caret) {
      const cx = Math.max(18 * unit, Math.min(cardW - 18 * unit, nodeCenterX - left));
      caret.dataset.skin = placeBelow ? 'up' : 'down';
      caret.style.left = `${cx.toFixed(1)}px`;
    }
  }

  document.getElementById('mpClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeBoardPop();
  });
  document.getElementById('mapHomeBtn').addEventListener('click', () => { closeBoardPop(); nav.openHome(); });
  document.getElementById('mapGuideBtn').addEventListener('click', () => { closeBoardPop(); nav.openGuide('Play'); });
  document.getElementById('mapCampBtn').addEventListener('click', () => { closeBoardPop(); nav.openCraft(); });

  window.addEventListener('resize', () => {
    if (G.screen !== 'map') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (G.screen === 'map') renderMap();
    }, 120);
  });

  // Bring the board you are up to into view
  function scrollToStop() {
    const box = document.getElementById('mapScroll'), stops = document.querySelectorAll('#mapStrata .map-node'), last = stops[stops.length - 1];
    box.scrollTop = 0;
    if (!last) return;
    const a = last.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollTop = Math.max(0, a.bottom - b.bottom + 70 * unit);
  }

  return {
    openMap(opts = {}) {
      nav.showScreen('map');
      selectedDeskIdx = -1;
      renderMap(opts);
      scrollToStop();
    },
    renderMap,
    closeBoardPop,
  };
}
