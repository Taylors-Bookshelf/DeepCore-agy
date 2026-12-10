// Map & Camp Screen Controller (Map 1 · Tiled Strata Accordion + Compact Surface Camp 3):
// - Vibrant sunlit Surface World at top with clear framing trees & clickable open-air Camp (no box, no "Camp" label)
// - All 7 layers rendered as 1-block-tall rock strata bars; active/selected reached layer expands to 8 blocks tall
// - Strict zero spoilers: unreached layers show "Layer N · ???", unbeaten deeper boards stay buried in solid rock fog-of-war
// - Tapping any available or replayable board opens #nodeDialog with star thresholds & Common / Ordinary / Rare resources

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

const LOCK_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

function resourceRarity(key, def) {
  if (key === 'wood') {
    const share = def.base?.log || 0;
    return share >= 0.25 ? ['Common', 3] : ['Ordinary', 2];
  }
  if (key === 'fossil' || key === 'treasure') return ['Rare', 1];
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

  function highestReachedZone() {
    let maxZ = 0;
    for (let z = 1; z < ZONES.length - 1; z++) {
      if (isUnlocked(Z_START[z]) || isGateWaiting(Z_START[z])) maxZ = z;
    }
    return maxZ;
  }

  function renderMap(opts = {}) {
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

    // Surface World Canvas + Camp 3 trigger
    drawSurfaceCanvas(document.getElementById('mapSurfaceCanvas'), widthCss, ts, mapData, G.fragments, dpr);
    const highestZ = highestReachedZone();
    if (lastFrontierZone !== highestZ || opts.justDone !== undefined) {
      expandedZone = opts.justDone !== undefined ? Math.min(highestZ, zoneOfIdx(Math.min(BOARD_COUNT - 1, opts.justDone + 1))) : highestZ;
      lastFrontierZone = highestZ;
    }
    if (expandedZone > highestZ) expandedZone = highestZ;

    // Collapsible 7-Layer Real Tiled Strata Accordion
    const strataEl = document.getElementById('mapStrata');
    strataEl.innerHTML = '';

    const sb = getSavedBoard();
    const richSet = ironRichBoards(G.run.seed);
    const numMiningLayers = ZONES.length - 1; // 7 layers (0..6)

    for (let zi = 0; zi < numMiningLayers; zi++) {
      const z = ZONES[zi];
      const reached = zi <= highestZ;
      const zs = zoneStars(zi);

      if (reached && zi === expandedZone) {
        // ---- Expanded 8-block-high Single-Rock Layer ----
        const wrap = document.createElement('div');
        wrap.className = 'strata-expanded';
        wrap.dataset.zone = String(zi);
        wrap.style.height = `${8 * ts}px`;

        const cv = document.createElement('canvas');
        drawExpandedLayer(cv, widthCss, ts, mapData, zi, (i) => isUnlocked(i) || isGateWaiting(i), dpr);
        wrap.append(cv);

        const cols = mapData.layers[zi].cols;
        const hdr = document.createElement('div');
        hdr.className = 'strata-header-badge';
        if (cols[0] <= 4) {
          hdr.style.left = 'auto';
          hdr.style.right = '10px';
        }
        hdr.style.maxWidth = `${Math.max(150, (cols[0] <= 4 ? (9 - cols[0]) : cols[0]) * ts - 28)}px`;
        const thumbKey = zi === 0 ? 'block_topsoil' : (ROCK_SPRITE[z.rock] || 'block_dirt');
        hdr.innerHTML = `<img src="${spriteUrl(thumbKey)}" alt="" class="pix"><strong>${z.name}</strong><span>★ ${zs.got}/${zs.max}</span>`;
        wrap.append(hdr);

        const nodesWrap = document.createElement('div');
        nodesWrap.className = 'strata-nodes';
        const startIdx = Z_START[zi];

        for (let j = 0; j < z.boards; j++) {
          const idx = startIdx + j;
          // Strict fog-of-war: NEVER render unreached future boards inside the layer!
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
          btn.onclick = () => onNodeTap(idx);
          nodesWrap.append(btn);
        }

        wrap.append(nodesWrap);
        strataEl.append(wrap);
      } else if (reached) {
        // ---- Collapsed 1-block-high Reached Layer Bar (tap to expand!) ----
        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'strata-collapsed';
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
        // ---- Collapsed 1-block-high Unreached Layer (STRICTLY "Layer N · ???", zero spoilers!) ----
        const bar = document.createElement('div');
        bar.className = 'strata-collapsed mystery';
        bar.dataset.zone = String(zi);
        bar.style.height = `${ts}px`;
        const cv = document.createElement('canvas');
        drawCollapsedStrata(cv, widthCss, ts, zi, true, dpr);
        const content = document.createElement('div');
        content.className = 'strata-bar-content';
        content.innerHTML = `<span class="strata-bar-left">${LOCK_SVG}<span>Layer ${zi + 1} · ???</span></span>`
          + `<span class="strata-bar-right">Unexplored</span>`;
        bar.append(cv, content);
        strataEl.append(bar);
      }
    }

    // Reveal Ancient Core node ONLY once reached or waiting at the Prism Key gate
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
      cbtn.onclick = () => onNodeTap(CORE_IDX);
      const lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:0.88rem;font-weight:700;color:#E9D5FF;';
      lbl.textContent = isGateWaiting(CORE_IDX) ? 'The Ancient Core · Needs Prism Key' : 'Enter The Ancient Core';
      coreWrap.append(cbtn, lbl);
      strataEl.append(coreWrap);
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

  function onNodeTap(idx) {
    if (idx === CORE_IDX && isUnlocked(idx)) {
      nav.openCore();
      return;
    }
    // Always open the Board Info Card for any available or replayable board!
    openNodeDialog(idx);
  }

  function openNodeDialog(idx) {
    const dlg = document.getElementById('nodeDialog');
    const def = boardDefFor(idx);
    const gate = isGateWaiting(idx);
    const done = isDone(idx);
    const sb = getSavedBoard();

    document.getElementById('ndZone').textContent = def.tag;
    document.getElementById('ndTitle').textContent = def.core ? 'The Ancient Core' : `${ZONES[def.zone].name} · Board #${def.j + 1}`;
    const starsEl = document.getElementById('ndStars');
    const oresEl = document.getElementById('ndOres');
    const noteEl = document.getElementById('ndNote');
    const goBtn = document.getElementById('ndGoBtn');

    oresEl.innerHTML = '';
    if (gate) {
      const isCore = idx === CORE_IDX;
      const reqName = isCore ? PRISM_KEY.name : TOOLS[toolNeeded(def.zone)].name;
      const reqCost = isCore ? PRISM_KEY.cost : toolCost(toolNeeded(def.zone));
      starsEl.textContent = `Requires ${reqName}`;
      oresEl.innerHTML = `<div class="cost-row">${Object.entries(reqCost).map(([k, v]) => {
        const have = G.bank[k] || 0;
        const cls = have < v ? 'cost-chip short' : 'cost-chip';
        return `<span class="${cls}"><img src="${spriteUrl(k)}" alt="" class="pix">${have}/${v}</span>`;
      }).join('')}</div>`;
      noteEl.textContent = canAfford(reqCost)
        ? `You have everything needed! Visit Camp to forge ${reqName}.`
        : `Forge ${reqName} at Camp. Replay earlier boards anytime to gather more ore.`;
      goBtn.textContent = 'Visit Camp Forge';
      goBtn.onclick = () => {
        dlg.close();
        nav.openCraft(Math.max(0, def.zone - 1));
      };
    } else {
      starsEl.textContent = `★ ${def.starAt[0]?.toLocaleString()}   ·   ★★ ${def.starAt[1]?.toLocaleString()}   ·   ★★★ ${def.starAt[2]?.toLocaleString()}`;
      const resKeys = [
        ...(def.base?.log ? ['wood'] : []),
        ...(def.ores || []),
        ...Object.keys(def.gems || {}),
        ...(!def.core ? ['fossil', 'treasure'] : []),
      ];
      oresEl.innerHTML = resKeys.map((k) => {
        const [rarity, pips] = resourceRarity(k, def);
        const cls = rarity === 'Common' ? 'rar-common' : rarity === 'Ordinary' ? 'rar-ordinary' : 'rar-rare';
        const label = DROPS[k]?.[0] || (k === 'fossil' ? 'Fossil' : k === 'treasure' ? 'Buried Treasure' : k);
        const pipHtml = [1, 2, 3].map((p) => `<i class="${p <= pips ? 'on' : ''}"></i>`).join('');
        return `<div class="nd-res-row">`
          + `<span class="nd-res-left"><img src="${spriteUrl(k)}" alt="" class="pix">${label}</span>`
          + `<span class="nd-res-right"><span class="nd-pips">${pipHtml}</span><span class="rarity-pill ${cls}">${rarity}</span></span>`
          + `</div>`;
      }).join('');

      const best = (G.run.boardBest || {})[idx] || 0;
      const st = (G.run.stars || {})[idx] || 0;
      const ironNote = def.ironRich ? 'Iron-Rich vein (2× Iron). ' : '';
      if (done) {
        noteEl.textContent = `${ironNote}Best: ${'★'.repeat(st)}${'☆'.repeat(3 - st)}${best ? ` (${best.toLocaleString()} pts)` : ''}. Replaying keeps gathering ore.`;
      } else {
        noteEl.textContent = `${ironNote}${ZONES[def.zone].note}`;
      }
      goBtn.textContent = (sb && sb.idx === idx) ? 'Continue Board' : (done ? 'Mine Again' : 'Mine This Board');
      goBtn.onclick = async () => {
        dlg.close();
        if (sb && sb.idx === idx) {
          restoreSavedBoard(sb);
          nav.resumeBoard();
          return;
        }
        if (sb && sb.idx !== idx) {
          const ok = await nav.ask(
            `Leave ${boardTag(sb.idx)}?`,
            `Starting ${def.tag} ends your in-progress attempt on ${boardTag(sb.idx)}.`,
            'Start New Board',
            'Cancel'
          );
          if (!ok) return;
        }
        nav.playBoard(idx, true);
      };
    }
    if (!dlg.open) dlg.showModal();
  }

  document.getElementById('ndClose').addEventListener('click', () => document.getElementById('nodeDialog').close());
  document.getElementById('mapHomeBtn').addEventListener('click', () => nav.openHome());
  document.getElementById('mapGuideBtn').addEventListener('click', () => nav.openGuide('Play'));
  document.getElementById('mapCampBtn').addEventListener('click', () => nav.openCraft(Math.min(highestReachedZone(), currentZone())));

  return {
    openMap(opts = {}) {
      nav.showScreen('map');
      renderMap(opts);
    },
    renderMap,
  };
}
