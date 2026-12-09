// Map & Camp Screen Controller:
// - Procedural tunnels with finalized 32x32 pixel rock strata
// - Clean layer headers positioned strictly in dedicated HEADER_BAND (zero node/header overlap!)
// - Mining Camp tent+workbench button beside the first board of every unlocked layer opening Full-Screen Forge & Craft
// - Prism Key gate on the Ancient Core
import {
  BOARD_COUNT, CORE_IDX, DROPS, PRISM_KEY, TOOLS, ZONES, Z_START,
  boardTag, ironRichBoards, modifierFor, toolCost, toolNeeded, zoneOfIdx,
} from '../data.js';
import { ROWS, ZONE_TOP, drawMap, genMap } from '../maps.js';
import { spriteUrl } from '../assets.js';
import {
  G, boardDefFor, canAfford, currentZone, frontier, getSavedBoard,
  isDone, isGateWaiting, isUnlocked, restoreSavedBoard, runStarsEarned,
  runStarsMax, zoneStars,
} from '../state.js';
import { showToast, tipOnce } from './onboarding.js';

export function createMapController(nav) {
  let mapData = null;
  let mapKey = '';
  let activeNodeIdx = -1;

  function renderMap(opts = {}) {
    const key = `${G.run.seed}|${G.run.day}`;
    if (!mapData || mapKey !== key) {
      mapData = genMap(G.run.seed, G.run.day);
      mapKey = key;
    }

    const W = Math.min(window.innerWidth, 460);
    const ts = Math.floor(W / 10);
    const canvasW = ts * 10;
    const inner = document.getElementById('mapInner');
    inner.style.width = `${canvasW}px`;
    inner.style.height = `${Math.round(ROWS * ts)}px`;

    let maxY = 6.5;
    mapData.nodes.forEach((n, i) => {
      if ((isUnlocked(i) || isGateWaiting(i)) && n.y > maxY) maxY = n.y;
    });

    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    drawMap(document.getElementById('mapCanvas'), ts, mapData, {
      dug: (i) => isUnlocked(i),
      maxY,
      fragments: G.fragments,
    }, dpr);

    // Top Map stats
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

    const overlay = document.getElementById('mapOverlay');
    overlay.innerHTML = '';

    // 1. Clean Layer Headers (Forest sits high in open sky with zero black bar; underground sits in HEADER_BAND)
    ZONES.forEach((z, zi) => {
      if (zi > 0 && !isUnlocked(Z_START[zi]) && !isGateWaiting(Z_START[zi])) return;
      const hdr = document.createElement('div');
      hdr.className = `zone-header${zi === 0 ? ' zone-header-forest' : ''}`;
      hdr.dataset.zone = String(zi);
      const topPx = (zi === 0 ? 0.42 : ZONE_TOP[zi] + 0.25) * ts;
      hdr.style.top = `${Math.round(topPx)}px`;
      const zs = zoneStars(zi);
      hdr.innerHTML = `<strong>${z.name}</strong><span>${zs.max ? `★ ${zs.got}/${zs.max}` : 'FINALE'}</span>`;
      overlay.append(hdr);
    });

    // 2. Mining Camp tent+workbench buttons beside the first board of every unlocked layer (opens Camp Forge & Craft!)
    mapData.camps.forEach((camp) => {
      if (!isUnlocked(camp.idx)) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'camp-node';
      btn.dataset.campZone = String(camp.zone);
      btn.style.left = `${(camp.x * ts).toFixed(1)}px`;
      btn.style.top = `${(camp.y * ts).toFixed(1)}px`;
      btn.title = `${ZONES[camp.zone].name} Camp — Open Forge & Craft`;
      btn.innerHTML = `<img src="${spriteUrl('hud_home')}" alt="" class="pix"><span>Camp</span>`;
      btn.onclick = () => nav.openCraft(camp.zone);
      overlay.append(btn);
    });

    // 3. Board Nodes
    const sb = getSavedBoard();
    const richSet = ironRichBoards(G.run.seed);
    const savedValid = sb && isUnlocked(sb.idx);
    let focusIdx = opts.justDone !== undefined ? Math.min(BOARD_COUNT - 1, opts.justDone + 1) : (savedValid ? sb.idx : Math.min(frontier(), BOARD_COUNT - 1));

    mapData.nodes.forEach((pos, i) => {
      if (!isUnlocked(i) && !isGateWaiting(i)) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-node';
      btn.dataset.idx = String(i);
      btn.style.left = `${(pos.x * ts).toFixed(1)}px`;
      btn.style.top = `${(pos.y * ts).toFixed(1)}px`;

      if (i === CORE_IDX) {
        btn.classList.add(isGateWaiting(i) ? 'gate' : 'core');
        const ic = isGateWaiting(i) ? 'icon_prism_key' : 'icon_portal';
        btn.innerHTML = `<img src="${spriteUrl(ic)}" alt="" class="pix" style="width:28px;height:28px">`;
        btn.setAttribute('aria-label', isGateWaiting(i) ? 'Ancient Core (requires Prism Key)' : 'Enter The Ancient Core');
      } else if (isGateWaiting(i)) {
        btn.classList.add('gate');
        const tier = toolNeeded(zoneOfIdx(i));
        btn.innerHTML = `<img src="${spriteUrl(TOOLS[tier].sprite)}" alt="" class="pix" style="width:24px;height:24px">`;
        btn.setAttribute('aria-label', `${boardTag(i)}, needs ${TOOLS[tier].name}`);
      } else {
        const done = isDone(i);
        btn.classList.add(done ? 'done' : 'open');
        const st = (G.run.stars || {})[i] || 0;
        btn.innerHTML = `<span class="ntag">${boardTag(i)}</span>`
          + (done ? `<span class="nstars">${'★'.repeat(st)}<em>${'★'.repeat(3 - st)}</em></span>` : '');
        if (richSet.has(i)) {
          btn.innerHTML += `<span class="iron-dot" title="Iron-Rich Board"><img src="${spriteUrl('ore_iron')}" alt="" class="pix"></span>`;
        }
        btn.setAttribute('aria-label', `Board ${boardTag(i)}${done ? `, ${st} stars` : ', ready to mine'}`);
      }

      if (sb && sb.idx === i) btn.classList.add('progress');
      btn.onclick = () => onNodeTap(i);
      overlay.append(btn);
    });

    // Scroll map cleanly to current focus node
    const scroll = document.getElementById('mapScroll');
    const fp = mapData.nodes[focusIdx] || mapData.nodes[0];
    requestAnimationFrame(() => {
      if (scroll && fp) {
        scroll.scrollTop = Math.max(0, fp.y * ts - scroll.clientHeight * 0.48);
      }
    });

    // Contextual one-time tips
    if (opts.justDone === 0) {
      tipOnce('map_camp', 'Tap Camp beside any layer start to open Forge & Craft for tools, equipment, and potions.');
    } else if (isGateWaiting(frontier())) {
      const f = frontier();
      if (f === CORE_IDX) {
        tipOnce('prism_gate', 'The Ancient Core awaits! Visit Camp to forge the Prism Key from Prism Ore, Gold, and Diamonds.');
      } else {
        const t = TOOLS[toolNeeded(zoneOfIdx(f))];
        tipOnce('tool_gate', `${ZONES[zoneOfIdx(f)].name} needs ${t.name}. Visit Camp to forge them, or replay earlier boards for extra ore.`);
      }
    }
  }

  function onNodeTap(idx) {
    if (idx === CORE_IDX && isUnlocked(idx)) {
      nav.openCore();
      return;
    }
    const sb = getSavedBoard();
    // Quick-enter next uncompleted board if no other board is in progress
    if (isUnlocked(idx) && !isDone(idx) && !isGateWaiting(idx) && (!sb || sb.idx === idx)) {
      if (sb && sb.idx === idx) {
        restoreSavedBoard(sb);
        nav.resumeBoard();
      } else {
        nav.playBoard(idx, true);
      }
      return;
    }
    openNodeDialog(idx);
  }

  function openNodeDialog(idx) {
    activeNodeIdx = idx;
    const dlg = document.getElementById('nodeDialog');
    const def = boardDefFor(idx);
    const gate = isGateWaiting(idx);
    const done = isDone(idx);
    const sb = getSavedBoard();

    document.getElementById('ndZone').textContent = def.tag;
    document.getElementById('ndTitle').textContent = def.name;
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
      oresEl.innerHTML = Object.entries(reqCost).map(([k, v]) => {
        const have = G.bank[k] || 0;
        const cls = have < v ? 'cost-chip short' : 'cost-chip';
        return `<span class="${cls}"><img src="${spriteUrl(k)}" alt="" class="pix">${have}/${v}</span>`;
      }).join('');
      noteEl.textContent = canAfford(reqCost)
        ? `You have everything needed! Open Camp Forge & Craft to forge ${reqName}.`
        : `Forge ${reqName} at Camp. Replay earlier boards anytime to gather more ore.`;
      goBtn.textContent = 'Visit Camp Forge';
      goBtn.onclick = () => {
        dlg.close();
        nav.openCraft(Math.max(0, def.zone - 1));
      };
    } else {
      starsEl.textContent = `★ ${def.starAt.map((v) => v.toLocaleString()).join(' / ')}`;
      const resList = [...(def.base?.log ? ['wood'] : []), ...(def.ores || []), ...Object.keys(def.gems || {})];
      oresEl.innerHTML = resList.map((k) =>
        `<span class="nd-ore-chip"><img src="${spriteUrl(k)}" alt="" class="pix">${DROPS[k]?.[0] || k}</span>`
      ).join('');
      const best = (G.run.boardBest || {})[idx] || 0;
      const st = (G.run.stars || {})[idx] || 0;
      const ironNote = def.ironRich ? 'Iron-Rich vein (2× Iron). ' : '';
      if (done) {
        noteEl.textContent = `${ironNote}Cleared (${'★'.repeat(st)}${'☆'.repeat(3 - st)}${best ? `, best ${best.toLocaleString()} pts` : ''}). Replaying gives fresh ore.`;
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

  return {
    openMap(opts = {}) {
      nav.showScreen('map');
      renderMap(opts);
    },
    renderMap,
  };
}
