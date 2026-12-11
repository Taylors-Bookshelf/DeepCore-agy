// Map & Camp Screen Controller:
// - Vibrant sunlit Surface World with clear framing trees & clickable open-air Camp (no box, no "Camp" label)
// - Dynamic Island top safe-area clearance & Home Indicator bottom safe-area clearance
// - All 7 mining layers + 8th Ancient Core row rendered at the bottom
// - Unexplored strata rendered as dark/unlit rows of each layer's true base rock with larger centered "UNEXPLORED" (zero black bars, zero Layer x, zero ???)
// - Smooth simultaneous collapse + illuminate/expand transition when unlocking the next layer (continuous shaft, name revealed once lit!)
// - Non-Modal Anchored Board Popover Card (Card B) with Ores & Gems only, 3-segment "- - -" prevalence pips, and "Enter Mine" CTA

import {
  BOARD_COUNT, CORE_IDX, DROPS, GEM_KEYS, ORES, PRISM_KEY, TOOLS, ZONES, Z_START,
  boardTag, ironRichBoards, modifierFor, toolCost, toolNeeded, zoneOfIdx,
} from '../data.js';
import {
  COLS, ROCK_SPRITE, drawCollapsedStrata, drawExpandedLayer, drawSurfaceCanvas, genMap,
} from '../maps.js';
import { spriteUrl } from '../assets.js';
import {
  G, boardDefFor, canAfford, currentZone, frontier, getSavedBoard,
  isDone, isGateWaiting, isUnlocked, restoreSavedBoard, runStarsEarned,
  runStarsMax, zoneStars,
} from '../state.js';
import { tipOnce } from './onboarding.js';

function resourceRarity(key, def) {
  if (key === 'wood') {
    const share = def.base?.log || 0;
    return share >= 0.25 ? ['Common', 3] : ['Ordinary', 2];
  }
  if (key === 'ruby') {
    const b = def.budget?.ruby ?? 1.5;
    return b >= 2.2 ? ['Ordinary', 2] : ['Rare', 1];
  }
  if (GEM_KEYS.includes(key)) {
    return (def.gems?.[key]?.p ?? 0.01) >= 0.025 ? ['Ordinary', 2] : ['Rare', 1];
  }
  const budget = def.budget?.[key] ?? ((ORES[key]?.p || 0.05) * 40);
  if (budget >= 3.2) return ['Common', 3];
  if (budget >= 1.1) return ['Ordinary', 2];
  return ['Rare', 1];
}

export function createMapController(nav) {
  let mapData = null;
  let mapKey = '';
  let expandedZone = 0;
  let lastFrontierZone = -1;
  let openPopIdx = -1;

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
      mapData = genMap(G.run.seed, G.run.day);
      mapKey = key;
    }

    const inner = document.getElementById('mapInner');
    const W = Math.min(window.innerWidth, 460);
    const ts = Math.max(30, Math.floor(W / COLS));
    const widthCss = ts * COLS;
    inner.style.width = `${widthCss}px`;

    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));

    // Top bar stats
    document.getElementById('mapStars').textContent = `${runStarsEarned()}/${runStarsMax()}`;
    document.getElementById('mapPlaced').textContent = (G.run.pl?.t || 0).toLocaleString();

    const mod = modifierFor(G.run.day);
    const boostBar = document.getElementById('mapBoostBar');
    if (mod) {
      boostBar.hidden = false;
      boostBar.textContent = `${mod.name} · ${mod.desc}`;
    } else {
      boostBar.hidden = true;
    }

    drawSurfaceCanvas(document.getElementById('mapSurfaceCanvas'), widthCss, ts, mapData, G.fragments, dpr);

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

    // Collapsible 7-Layer Real Tiled Rock Strata Accordion + 8th Core Row
    const strataEl = document.getElementById('mapStrata');
    strataEl.innerHTML = '';

    const sb = getSavedBoard();
    const richSet = ironRichBoards(G.run.seed);
    const numMiningLayers = ZONES.length - 1; // 7 mining layers (0..6)

    for (let zi = 0; zi < numMiningLayers; zi++) {
      const z = ZONES[zi];
      const reached = zi <= highestZ;
      const zs = zoneStars(zi);

      if (reached && zi === expandedZone) {
        // ---- Expanded 8-block-high Single-Rock Layer ----
        const wrap = document.createElement('div');
        wrap.className = `strata-expanded${newlyUnlockedLayer && zi === highestZ ? ' layer-illuminating' : ''}`;
        wrap.dataset.zone = String(zi);
        wrap.style.height = `${8 * ts}px`;

        const cv = document.createElement('canvas');
        drawExpandedLayer(cv, widthCss, ts, mapData, zi, (i) => isUnlocked(i) || isGateWaiting(i), dpr);
        wrap.append(cv);

        const cols = mapData.layers[zi].cols;
        const hdr = document.createElement('div');
        hdr.className = `strata-header-badge${newlyUnlockedLayer && zi === highestZ ? ' reveal-after-lit' : ''}`;
        if (cols[0] <= 4) {
          hdr.style.left = 'auto';
          hdr.style.right = '10px';
        }
        hdr.style.maxWidth = `${Math.max(150, (cols[0] <= 4 ? (9 - cols[0]) : cols[0]) * ts - 22)}px`;
        const thumbKey = zi === 0 ? 'block_topsoil' : (ROCK_SPRITE[z.rock] || 'block_dirt');
        hdr.innerHTML = `<img src="${spriteUrl(thumbKey)}" alt="" class="pix"><strong>${z.name}</strong><span>★ ${zs.got}/${zs.max}</span>`;
        wrap.append(hdr);

        const nodesWrap = document.createElement('div');
        nodesWrap.className = 'strata-nodes';
        const startIdx = Z_START[zi];

        for (let j = 0; j < z.boards; j++) {
          const idx = startIdx + j;
          // Strict fog-of-war: NEVER render unreached deeper boards!
          if (!isUnlocked(idx) && !isGateWaiting(idx)) continue;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'map-node';
          btn.dataset.idx = String(idx);
          btn.style.left = `${((cols[j] + 0.5) * ts).toFixed(1)}px`;
          btn.style.top = `${((j + 0.5) * ts).toFixed(1)}px`;

          if (isGateWaiting(idx)) {
            btn.classList.add('gate');
            const tier = toolNeeded(zi);
            btn.innerHTML = `<img src="${spriteUrl(TOOLS[tier].sprite)}" alt="" class="pix" style="width:22px;height:22px">`;
            btn.setAttribute('aria-label', `${boardTag(idx)}, requires ${TOOLS[tier].name}`);
          } else {
            const done = isDone(idx);
            btn.classList.add(done ? 'done' : 'open');
            const st = (G.run.stars || {})[idx] || 0;
            btn.innerHTML = `<span class="ntag">${boardTag(idx)}</span>`
              + (done ? `<span class="nstars">${'★'.repeat(st)}<em>${'★'.repeat(3 - st)}</em></span>` : '');
            if (richSet.has(idx)) {
              btn.innerHTML += `<span class="iron-dot" title="Iron-Rich Vein"><img src="${spriteUrl('ore_iron')}" alt="" class="pix"></span>`;
            }
            btn.setAttribute('aria-label', `${z.name} Board ${j + 1}${done ? `, ${st} stars` : ', available'}`);
          }

          if (sb && sb.idx === idx) btn.classList.add('progress');
          btn.onclick = (e) => {
            e.stopPropagation();
            onNodeTap(idx, btn);
          };
          nodesWrap.append(btn);
        }

        wrap.append(nodesWrap);
        strataEl.append(wrap);
      } else if (reached) {
        // ---- Collapsed 1-block-high Reached Layer Bar (tap to expand!) ----
        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = `strata-collapsed${newlyUnlockedLayer && zi === prevHighest ? ' layer-collapsing' : ''}`;
        bar.dataset.zone = String(zi);
        bar.style.height = `${ts}px`;
        const cv = document.createElement('canvas');
        drawCollapsedStrata(cv, widthCss, ts, zi, false, dpr);
        const thumbKey = zi === 0 ? 'block_topsoil' : (ROCK_SPRITE[z.rock] || 'block_dirt');
        const content = document.createElement('div');
        content.className = 'strata-bar-content';
        content.innerHTML = `<span class="strata-bar-left"><img src="${spriteUrl(thumbKey)}" alt="" class="pix"><span>${z.name}</span></span>`
          + `<span class="strata-bar-right">${zs.got}/${zs.max} ★ ▼</span>`;
        bar.append(cv, content);
        bar.onclick = () => {
          expandedZone = zi;
          renderMap();
        };
        strataEl.append(bar);
      } else {
        // ---- Unexplored Layer: Dark/Unlit True Base Rock + Larger Centered "UNEXPLORED" (NO black bars, NO Layer x, NO ???) ----
        const bar = document.createElement('div');
        bar.className = 'strata-unlit';
        bar.dataset.zone = String(zi);
        bar.style.height = `${ts}px`;
        const cv = document.createElement('canvas');
        drawCollapsedStrata(cv, widthCss, ts, zi, true, dpr, false, ts);
        const lbl = document.createElement('span');
        lbl.className = 'strata-unlit-lbl';
        lbl.textContent = 'Unexplored';
        bar.append(cv, lbl);
        strataEl.append(bar);
      }
    }

    // ---- Row 8: The Ancient Core (ALWAYS present at bottom — dark/unlit "Unexplored" until reached!) ----
    if (isUnlocked(CORE_IDX) || isGateWaiting(CORE_IDX)) {
      const coreWrap = document.createElement('div');
      coreWrap.className = 'core-row-section';
      const cbtn = document.createElement('button');
      cbtn.type = 'button';
      cbtn.className = `map-node ${isGateWaiting(CORE_IDX) ? 'gate' : 'core'}`;
      cbtn.style.position = 'static';
      cbtn.style.transform = 'none';
      const ic = isGateWaiting(CORE_IDX) ? 'icon_prism_key' : 'icon_portal';
      cbtn.innerHTML = `<img src="${spriteUrl(ic)}" alt="" class="pix" style="width:28px;height:28px">`;
      cbtn.onclick = (e) => {
        e.stopPropagation();
        onNodeTap(CORE_IDX, cbtn);
      };
      const lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:0.9rem;font-weight:700;color:#E9D5FF;';
      lbl.textContent = isGateWaiting(CORE_IDX) ? 'The Ancient Core · Needs Prism Key' : 'Enter The Ancient Core';
      coreWrap.append(cbtn, lbl);
      strataEl.append(coreWrap);
    } else {
      const coreH = ts + 36; // Extra distinct dark Core bedrock below label to clear iOS Home Indicator generously!
      const coreBar = document.createElement('div');
      coreBar.className = 'strata-unlit core-row';
      coreBar.dataset.zone = 'core';
      coreBar.style.height = `${coreH}px`;
      const cv = document.createElement('canvas');
      drawCollapsedStrata(cv, widthCss, ts, 6, true, dpr, true, coreH);
      const lbl = document.createElement('span');
      lbl.className = 'strata-unlit-lbl';
      lbl.textContent = 'Unexplored';
      coreBar.append(cv, lbl);
      strataEl.append(coreBar);
    }

    // Contextual one-time tips
    if (opts.justDone === 0) {
      tipOnce('map_camp', 'Tap the Camp on the grass clearing above to forge tools and brew potions.');
    } else if (isGateWaiting(frontier())) {
      const f = frontier();
      if (f === CORE_IDX) {
        tipOnce('prism_gate', 'The Ancient Core awaits! Tap Camp above to forge the Prism Key from Prism Ore, Gold, and Diamonds.');
      } else {
        const t = TOOLS[toolNeeded(zoneOfIdx(f))];
        tipOnce('tool_gate', `${ZONES[zoneOfIdx(f)].name} needs ${t.name}. Tap Camp above to forge them, or replay earlier boards for ore.`);
      }
    }
  }

  function onNodeTap(idx, anchorEl = null) {
    if (idx === CORE_IDX && isUnlocked(idx)) {
      closeBoardPop();
      nav.openCore();
      return;
    }
    if (openPopIdx === idx) {
      closeBoardPop();
      return;
    }
    openAnchoredCard(idx, anchorEl);
  }

  // Non-Modal Anchored Board Popover Card (Card B): Ores & Gems only, "- - -" prevalence pips, Enter Mine CTA!
  function openAnchoredCard(idx, anchorEl) {
    const pop = document.getElementById('mapBoardPop');
    const inner = document.getElementById('mapInner');
    if (!pop || !inner) return;
    openPopIdx = idx;

    const def = boardDefFor(idx);
    const gate = isGateWaiting(idx);
    const done = isDone(idx);
    const sb = getSavedBoard();

    document.getElementById('mpCode').textContent = def.tag;
    document.getElementById('mpTitle').textContent = def.core ? 'The Ancient Core' : ZONES[def.zone].name;
    const starsEl = document.getElementById('mpStars');
    const rowsEl = document.getElementById('mpRows');
    const enterBtn = document.getElementById('mpEnter');

    if (gate) {
      const isCore = idx === CORE_IDX;
      const reqName = isCore ? PRISM_KEY.name : TOOLS[toolNeeded(def.zone)].name;
      const reqCost = isCore ? PRISM_KEY.cost : toolCost(toolNeeded(def.zone));
      starsEl.innerHTML = `<span>Requires ${reqName}</span>`;
      rowsEl.innerHTML = Object.entries(reqCost).map(([k, v]) => {
        const have = G.bank[k] || 0;
        const ok = have >= v;
        return `<div class="mp-row">`
          + `<span class="mp-row-l"><img src="${spriteUrl(k)}" alt="" class="pix">${DROPS[k]?.[0] || k}</span>`
          + `<span class="mp-row-r"><span class="mp-rar ${ok ? 'common' : 'rare'}">${have}/${v}</span></span>`
          + `</div>`;
      }).join('');
      enterBtn.textContent = 'Visit Camp Forge';
      enterBtn.onclick = () => {
        closeBoardPop();
        nav.openCraft(Math.max(0, def.zone - 1));
      };
    } else {
      starsEl.innerHTML = `<span>★ ${def.starAt[0]?.toLocaleString()}</span><span>★★ ${def.starAt[1]?.toLocaleString()}</span><span>★★★ ${def.starAt[2]?.toLocaleString()}</span>`;

      // STRICTLY Ores & Gems only (NO Fossil, NO Buried Treasure!)
      const resKeys = [
        ...(def.base?.log ? ['wood'] : []),
        ...(def.ores || []),
        ...Object.keys(def.gems || {}),
      ];
      rowsEl.innerHTML = resKeys.map((k) => {
        const [rarity, pips] = resourceRarity(k, def);
        const cls = rarity === 'Common' ? 'common' : rarity === 'Ordinary' ? 'ordinary' : 'rare';
        const label = DROPS[k]?.[0] || k;
        const pipHtml = [1, 2, 3].map((p) => `<i class="mp-pip${p <= pips ? ` on ${cls}` : ''}"></i>`).join('');
        return `<div class="mp-row">`
          + `<span class="mp-row-l"><img src="${spriteUrl(k)}" alt="" class="pix">${label}</span>`
          + `<span class="mp-row-r"><span class="mp-pips" aria-hidden="true">${pipHtml}</span><span class="mp-rar ${cls}">${rarity}</span></span>`
          + `</div>`;
      }).join('');

      enterBtn.textContent = (sb && sb.idx === idx) ? 'Continue Mine' : 'Enter Mine';
      enterBtn.onclick = async () => {
        closeBoardPop();
        if (sb && sb.idx === idx) {
          restoreSavedBoard(sb);
          nav.resumeBoard();
          return;
        }
        if (sb && sb.idx !== idx) {
          const ok = await nav.ask(
            `Leave ${boardTag(sb.idx)}?`,
            `Starting ${def.tag} ends your in-progress attempt on ${boardTag(sb.idx)}.`,
            'Enter Mine',
            'Cancel'
          );
          if (!ok) return;
        }
        nav.playBoard(idx, true);
      };
    }

    // Measure & position anchored Card B cleanly right above (or below if near top!) the tapped node!
    pop.hidden = false;
    pop.classList.remove('below');
    const cardW = Math.min(264, inner.clientWidth - 16);
    pop.style.width = `${cardW}px`;
    const cardH = pop.offsetHeight || 205;

    const innerRect = inner.getBoundingClientRect();
    const target = anchorEl || inner.querySelector(`.map-node[data-idx="${idx}"]`);
    let nodeCenterX = inner.clientWidth / 2;
    let nodeTop = 180;
    let nodeBottom = 224;
    if (target) {
      const tr = target.getBoundingClientRect();
      nodeCenterX = tr.left - innerRect.left + tr.width / 2;
      nodeTop = tr.top - innerRect.top;
      nodeBottom = tr.bottom - innerRect.top;
    }

    const left = Math.max(8, Math.min(inner.clientWidth - cardW - 8, nodeCenterX - cardW / 2));
    const placeBelow = nodeTop < cardH + 22;
    const top = placeBelow ? (nodeBottom + 12) : (nodeTop - cardH - 12);
    pop.classList.toggle('below', placeBelow);
    pop.style.left = `${left.toFixed(1)}px`;
    pop.style.top = `${Math.max(8, top).toFixed(1)}px`;

    const caret = document.getElementById('mpCaret');
    if (caret) {
      const cx = Math.max(18, Math.min(cardW - 18, nodeCenterX - left));
      caret.style.left = `${cx.toFixed(1)}px`;
    }
  }

  document.getElementById('mpClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeBoardPop();
  });
  document.getElementById('ndClose')?.addEventListener('click', () => document.getElementById('nodeDialog')?.close());
  document.getElementById('mapHomeBtn').addEventListener('click', () => { closeBoardPop(); nav.openHome(); });
  document.getElementById('mapGuideBtn').addEventListener('click', () => { closeBoardPop(); nav.openGuide('Play'); });
  document.getElementById('mapCampBtn').addEventListener('click', () => { closeBoardPop(); nav.openCraft(Math.min(highestReachedZone(), currentZone())); });

  return {
    openMap(opts = {}) {
      nav.showScreen('map');
      renderMap(opts);
    },
    renderMap,
    closeBoardPop,
  };
}
