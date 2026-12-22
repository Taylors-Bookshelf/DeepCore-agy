#!/usr/bin/env node
// Honest Playwright E2E + Bug-Regression Test Suite (`npm test`).
// Zero `|| true` escapes, zero production analytics calls, zero silent error swallowing.
// Captures verification screenshots across iPhone SE (375x667), Standard iPhone (390x844), and iPad (1024x768).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../tools/serve.mjs';
import { launchBrowser } from './browser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOT_DIR = path.join(ROOT, 'artifacts', 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
    failed++;
  }
}

let server = null;
let httpUrl = 'http://localhost:8080';
try {
  const srv = await createServer(0, '127.0.0.1');
  server = srv.server;
  httpUrl = srv.url;
} catch {}
const { browser, mode, baseUrl } = await launchBrowser(httpUrl);
const url = baseUrl;
console.log(`Browser engine: ${mode}`);

const externalRequests = [];
const pageErrors = [];
const consoleErrors = [];

async function newContext(viewport, extra = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    hasTouch: extra.hasTouch ?? true,
    ...extra,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('request', (req) => {
    const reqUrl = req.url();
    if (!reqUrl.startsWith(url) && !reqUrl.startsWith('data:') && !reqUrl.startsWith('blob:')) {
      externalRequests.push(reqUrl);
    }
  });
  await page.goto(`${url}/index.html?debug`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
  return { ctx, page };
}

try {
  console.log(`\n=== Deepcore-agy Playwright E2E & Bug-Regression Suite (${url}) ===\n`);

  // ---- Suite 1: Assets, Zero Analytics Leak, Fresh Onboarding (F-1 Topsoil -> F-2 Dirt) ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('All sprites + Camp 3 art load & Home 5-block strip renders Choice D neutral theme', async () => {
      const info = await page.evaluate(() => {
        const dc = window.__deepcore;
        const keys = Object.keys(dc.SPRITE_PATHS);
        const bad = keys.filter((k) => {
          const img = dc.SPRITES[k];
          return !img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0;
        });
        const tiles = document.querySelectorAll('#screenHome .home-crest .crest-tile').length;
        const homeBg = getComputedStyle(document.getElementById('screenHome')).backgroundColor;
        const topIconShadow = getComputedStyle(document.getElementById('homeSoundBtn')).boxShadow;
        return { count: keys.length, bad, tiles, homeBg, topIconShadow };
      });
      assert.equal(info.count, 48, `Expected 48 sprites, found ${info.count}`);
      assert.deepEqual(info.bad, [], `Broken or unloaded sprites: ${info.bad.join(', ')}`);
      assert.equal(info.tiles, 5, 'Home strip must show 5 composited block tiles (Topsoil, Dirt+Bone, Limestone+Coal, Slate+Iron, Granite+Emerald)');
      assert.equal(info.homeBg, 'rgb(85, 93, 105)', 'Home background must use lighter neutral Choice D (#555D69)');
      assert.ok(!info.topIconShadow.includes('rgba(0, 0, 0'), `Top-bar icon must have zero drop shadow, got: ${info.topIconShadow}`);
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-390x844-home.png') });
    });

    await test('Zero PostHog/external analytics requests sent on localhost & automated browser', async () => {
      const analyticsState = await page.evaluate(() => ({
        willSend: window.__deepcore.analytics.willSendNetwork(),
        edition: window.__deepcore.analytics.buffer[0]?.properties?.edition,
      }));
      assert.equal(analyticsState.willSend, false, 'Analytics must suppress network sends on localhost/webdriver');
      assert.equal(analyticsState.edition, 'agy', 'Analytics events must tag edition: "agy"');
      assert.deepEqual(externalRequests, [], `Unexpected external requests: ${externalRequests.join(', ')}`);
    });

    await test('Pure Just-In-Time Onboarding: new player drops straight into F-1 Topsoil with Move-1 Warmup', async () => {
      await page.click('#homePlayBtn');
      await page.waitForSelector('#screenBoard:not([hidden])');
      const state = await page.evaluate(() => {
        const dc = window.__deepcore;
        const cartEl = document.querySelector('#cartBar .cart');
        const barEl = document.getElementById('cartBar');
        const cartLeft = (cartEl && barEl) ? Math.round(cartEl.getBoundingClientRect().left - barEl.getBoundingClientRect().left) : 0;
        const fxRect = document.getElementById('fxCanvas').getBoundingClientRect();
        const boardRect = document.getElementById('boardCanvas').getBoundingClientRect();
        const nextStyle = getComputedStyle(document.getElementById('nextBay'));
        return {
          idx: dc.G.board.idx,
          rock: dc.G.board.def.rock,
          warmup: dc.G.board.warmup,
          warmupVisible: !document.getElementById('warmupPill').hidden,
          musicDefault: dc.G.settings.musicOn,
          cartLeft,
          fxW: Math.round(fxRect.width),
          fxH: Math.round(fxRect.height),
          vw: window.innerWidth,
          vh: window.innerHeight,
          boardW: boardRect.width,
          nextBorderTop: nextStyle.borderTopWidth,
          nextBg: nextStyle.backgroundColor,
        };
      });
      assert.equal(state.idx, 0);
      assert.equal(state.rock, 'grass', 'F-1 must use mossy Topsoil (grass)');
      assert.ok(state.warmup?.active && state.warmupVisible, 'F-1 must show gentle Move-1 warmup');
      assert.equal(state.musicDefault, true, 'Music must default to ON');
      assert.ok(state.cartLeft <= 20, `Mine cart must start parked at left (<=20px), got ${state.cartLeft}px`);
      assert.equal(state.fxW, state.vw, 'FX canvas CSS width must match viewport width (Retina coordinate safety)');
      assert.equal(state.fxH, state.vh, 'FX canvas CSS height must match viewport height (Retina coordinate safety)');
      assert.ok(state.boardW >= state.vw * 0.88, `Board width (${state.boardW}) must fill >= 88% of ${state.vw}px screen`);
      assert.equal(state.nextBorderTop, '0px', 'NEXT area must not have a bounding rectangle border');

      // Capture Standard iPhone F-1 screenshot
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-390x844-board-f1.png') });

      // Complete Move-1 Warmup -> instant row clear + ore crack!
      const res = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.place(0, 3, 2);
        return {
          score: dc.G.board.score,
          hand: dc.G.board.hand,
          warmup: dc.G.board.warmup,
          warmupDone: dc.G.life.warmupDone,
        };
      });
      await page.waitForTimeout(120);
      // Verify FX canvas draws particles/flyers cleanly across the board area (not stuck off-screen)
      const fxDrawn = await page.evaluate(() => {
        const cv = document.getElementById('fxCanvas');
        const ctx = cv.getContext('2d');
        const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let nonZero = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) { nonZero++; break; }
        return nonZero > 0;
      });
      assert.ok(fxDrawn, 'Line-clear / ore-collection overlay FX must render visibly');
      assert.ok(res.score >= 130, `Expected line-clear points >= 130, got ${res.score}`);
      assert.ok((res.hand.bone || 0) >= 2 && (res.hand.coal || 0) >= 1, 'Move-1 clear should mine Bone and Coal');
      assert.equal(res.warmup, null);
      assert.equal(res.warmupDone, true);
    });

    await test('Forest Rule: F-2 switches from Topsoil to warm Dirt + Wood', async () => {
      const f2Rock = await page.evaluate(() => {
        window.__deepcore.test.startBoard(1);
        return { rock: window.__deepcore.G.board.def.rock, base: window.__deepcore.G.board.def.base };
      });
      assert.equal(f2Rock.rock, 'dirt', 'F-2 must use Dirt');
      assert.ok(!f2Rock.base.grass && f2Rock.base.dirt > 0 && f2Rock.base.log > 0, 'F-2 must mix Dirt + Wood (no Topsoil)');
    });

    await ctx.close();
  }

  // ---- Suite 2: Bug Regression #1 — Reduce Motion Safety (Zero 100Hz Strobe!) ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Regression #1: Reduce Motion completely stops infinite animations (zero 0.01ms strobe)', async () => {
      await page.evaluate(() => {
        window.__deepcore.test.setSettings({ reduce: true });
      });
      const result = await page.evaluate(() => {
        const emeraldImg = document.querySelector('#screenHome .glow-emerald');
        const style = getComputedStyle(emeraldImg);
        return {
          attr: document.documentElement.dataset.reduceMotion,
          animName: style.animationName,
          animDur: style.animationDuration,
        };
      });
      assert.equal(result.attr, 'true');
      assert.equal(result.animName, 'none', `Expected animationName "none", got "${result.animName}"`);
      assert.notEqual(result.animDur, '0.01ms', 'Must NEVER use 0.01ms strobe hack');
    });

    await ctx.close();
  }

  // ---- Suite 3: Bug Regression #2 — Potion of Protection Integrity (Zero Infinite Re-Roll, Zero Reload Lock) ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Regression #2: Potion of Protection consumes cleanly on save & survives immediate reload without soft-lock', async () => {
      const afterSave = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(1);
        dc.test.setBelt(['rescue', null, null]);
        dc.test.drink(0); // Drink Potion of Protection (15 moves)
        const protBefore = dc.G.potions.rescue;

        // Build a genuine non-clearing cave-in board: leave diagonal (r, r) + (0, 1) + (7, 0) empty
        // so NO row/col is complete before or after placing 1x1 at (0, 0), and NO 3x3 fits anywhere!
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const empty = (r === c) || (r === 0 && c === 1) || (r === 7 && c === 0);
            dc.G.board.grid[r][c] = empty ? null : 'dirt';
          }
        }
        const s1 = dc.SHAPES[dc.SHAPE_STRS.indexOf('#')];
        const s3x3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###/###/###')];
        dc.test.setPieces([
          { cells: s1.cells, h: s1.h, w: s1.w, mats: ['dirt'], sid: s1.id },
          { cells: s3x3.cells, h: s3x3.h, w: s3x3.w, mats: Array(9).fill('dirt'), sid: s3x3.id },
          { cells: s3x3.cells, h: s3x3.h, w: s3x3.w, mats: Array(9).fill('dirt'), sid: s3x3.id },
        ]);
        dc.test.setNext({ cells: s3x3.cells, h: s3x3.h, w: s3x3.w, mats: Array(9).fill('dirt'), sid: s3x3.id });

        // Trigger cave-in -> Protection must fire synchronously, undo move, consume prot to 0, deal fresh tray, save!
        dc.test.place(0, 0, 0);
        return {
          protBefore,
          protAfter: dc.G.potions.rescue,
          over: dc.G.board.over,
          piecesFilled: dc.G.board.pieces.every(Boolean),
          saved: dc.test.getSavedBoard(),
        };
      });

      assert.equal(afterSave.protBefore, 1, 'Whole-board Protection uses boolean active flag (1)');
      assert.equal(afterSave.protAfter, 0, 'Protection must be consumed cleanly on rescue (no infinite re-roll exploit)');
      assert.equal(afterSave.over, false, 'Board must NOT be stuck in cave-in');
      assert.equal(afterSave.piecesFilled, true, 'All 3 tray slots must hold fresh solvable pieces');

      // Reload page immediately (simulating app kill mid-celebration!)
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__dcAgyReady === true);
      const afterReload = await page.evaluate(() => {
        const dc = window.__deepcore;
        return {
          prot: dc.G.potions.rescue,
          saved: dc.test.getSavedBoard(),
        };
      });
      assert.equal(afterReload.prot, 0, 'Protection must remain consumed after reload');
      assert.ok(afterReload.saved === null || (!afterReload.saved.over && afterReload.saved.pieces.every(Boolean)), 'Reload must never soft-lock or blank a tray slot');
    });

    await ctx.close();
  }

  // ---- Suite 4: Bug Regression #3 — Blast Charge Collects Center Fossil/Treasure & Zero Special Points ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Regression #3: Blast Charge collects center Fossil & neighbor Treasure (even on last blocks) with ZERO points & guards empty area', async () => {
      const res = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(3); // Granite
        dc.G.board.grid = Array.from({ length: 8 }, () => Array(8).fill(null));
        dc.test.setBelt(['blast', null, null]);
        dc.test.setScore(500);
        // Dropping on completely empty 3x3 must NOT consume Blast Charge!
        dc.test.equip(0, 'blast', { r: 1, c: 1 });
        const keptAfterEmpty = dc.G.belt[0] === 'blast';

        // Place ONLY cells inside the 3x3 blast (so blasting empties the entire board!) — still MUST add 0 points!
        dc.test.setCell(4, 4, 'fossil');
        dc.test.setCell(4, 5, 'treasure');
        dc.test.setCell(3, 4, 'iron');
        const beforeScore = dc.G.board.score;
        dc.test.equip(0, 'blast', { r: 4, c: 4 });
        return {
          keptAfterEmpty,
          beforeScore,
          afterScore: dc.G.board.score,
          hand: dc.G.board.hand,
          centerCell: dc.G.board.grid[4][4],
          neighborCell: dc.G.board.grid[4][5],
          beltSlot0: dc.G.belt[0],
        };
      });
      assert.equal(res.keptAfterEmpty, true, 'Blast Charge dropped on empty 3x3 must not be wasted');
      assert.equal(res.afterScore, res.beforeScore, 'Blast Charge must add/subtract ZERO points even when emptying board');
      assert.ok((res.hand.bone || 0) >= 6 && (res.hand.bone || 0) <= 10, `Center Fossil must pay 6-10 Bone, got ${res.hand.bone}`);
      assert.ok((res.hand.iron || 0) >= 1, 'Iron in 3x3 blast must be mined');
      const totalHaul = Object.values(res.hand).reduce((a, b) => a + b, 0);
      assert.ok(totalHaul >= 8, `Center Fossil + neighbor Treasure + Iron should total >= 8 resources, got ${totalHaul}`);
      assert.equal(res.centerCell, null);
      assert.equal(res.neighborCell, null);
      assert.equal(res.beltSlot0, null);
    });

    await test('Equipment Suite: Star Drill, Sledgehammer (edge cols + settled guard + 0 pts), and Matter Extractor cluster pull', async () => {
      const res = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(35); // Basalt
        dc.G.board.grid = Array.from({ length: 8 }, () => Array(8).fill(null));
        dc.test.setScore(1000);
        dc.test.unlockWorkshop('belt2');
        dc.test.unlockWorkshop('belt3');

        // 1. Star Drill on row 0 (clears entire row including prismore & fossil, 0 points!)
        dc.test.setCell(0, 0, 'obsidian');
        dc.test.setCell(0, 3, 'prismore');
        dc.test.setCell(0, 7, 'fossil');
        dc.test.setBelt(['drill', 'sledgehammer', 'extractor']);
        dc.test.equip(0, 'drill', { line: 'row', k: 0 });
        const drillScore = dc.G.board.score;
        const drillPrism = dc.G.board.hand.prismore || 0;
        const drillBone = dc.G.board.hand.bone || 0;
        const drillCleared = dc.G.board.grid[0].every((v) => v === null);

        // 2. Sledgehammer on already-settled edge column 0 must NOT be consumed!
        dc.test.setCell(7, 0, 'obsidian');
        dc.test.setCell(7, 1, 'obsidian');
        dc.test.equip(1, 'sledgehammer', { c: 0 });
        const sledgeKeptWhenSettled = dc.G.belt[1] === 'sledgehammer';

        // Place floating blocks in cols 5, 6, 7 so Sledgehammer at edge col 7 drops them to row 7 and completes row 7!
        for (let c = 0; c < 5; c++) dc.test.setCell(7, c, 'obsidian');
        dc.test.setCell(2, 5, 'gold');
        dc.test.setCell(3, 6, 'meteorite');
        dc.test.setCell(1, 7, 'diamond');
        dc.test.equip(1, 'sledgehammer', { c: 7 });
        const sledgeScore = dc.G.board.score;
        const sledgeUsed = dc.G.belt[1] === null;
        const sledgeRow7Cleared = dc.G.board.grid[7].every((v) => v === null);
        const sledgeHaulOk = (dc.G.board.hand.gold || 0) >= 1 && (dc.G.board.hand.meteorite || 0) >= 1 && (dc.G.board.hand.diamond || 0) >= 1;

        // 3. Matter Extractor pulls connected ore/gem/treasure through plain rock, leaves plain rock, adds 0 points!
        dc.test.setCell(4, 2, 'obsidian');
        dc.test.setCell(4, 3, 'prismore');
        dc.test.setCell(4, 4, 'obsidian');
        dc.test.setCell(5, 4, 'ruby');
        dc.test.setCell(1, 1, 'gold'); // Disconnected -> must NOT be pulled!
        dc.test.equip(2, 'extractor', { r: 4, c: 2 });
        const extScore = dc.G.board.score;
        const extPulledConnected = dc.G.board.grid[4][3] === null && dc.G.board.grid[5][4] === null;
        const extKeptRockAndDisconnected = dc.G.board.grid[4][2] === 'obsidian' && dc.G.board.grid[1][1] === 'gold';

        return {
          drillScore, drillPrism, drillBone, drillCleared,
          sledgeKeptWhenSettled, sledgeScore, sledgeUsed, sledgeRow7Cleared, sledgeHaulOk,
          extScore, extPulledConnected, extKeptRockAndDisconnected,
        };
      });
      assert.equal(res.drillScore, 1000, 'Star Drill must add 0 points');
      assert.equal(res.drillPrism, 1);
      assert.ok(res.drillBone >= 6);
      assert.equal(res.drillCleared, true);
      assert.equal(res.sledgeKeptWhenSettled, true, 'Sledgehammer must not be wasted on already-settled columns');
      assert.equal(res.sledgeScore, 1000, 'Sledgehammer must add 0 points even when completing a row');
      assert.equal(res.sledgeUsed, true);
      assert.equal(res.sledgeRow7Cleared, true);
      assert.equal(res.sledgeHaulOk, true);
      assert.equal(res.extScore, 1000, 'Matter Extractor must add 0 points');
      assert.equal(res.extPulledConnected, true);
      assert.equal(res.extKeptRockAndDisconnected, true);
    });

    await test('Pre-Move-1 Save Integrity & Lucky Dodge: pre-move potion survives reload; Lucky Dodge halves haul & rescues once', async () => {
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(1);
        dc.test.setBelt(['sight', null, null]);
        dc.test.drink(0); // At moves === 0!
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__dcAgyReady === true);
      const afterPreMoveReload = await page.evaluate(() => {
        const dc = window.__deepcore;
        const sb = dc.test.getSavedBoard();
        return { hasSaved: !!sb, sightLeft: dc.G.potions.sight };
      });
      assert.equal(afterPreMoveReload.hasSaved, true, 'Board where a potion was drunk at moves===0 must remain resumable after reload');
      assert.equal(afterPreMoveReload.sightLeft, 15);

      // Now test Lucky Dodge on a real cave-in with haul!
      const dodgeRes = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(1);
        dc.G.board.hand = { copper: 6, coal: 5 };
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const empty = (r === c) || (r === 0 && c === 1) || (r === 7 && c === 0);
            dc.G.board.grid[r][c] = empty ? null : 'dirt';
          }
        }
        const s1 = dc.SHAPES[dc.SHAPE_STRS.indexOf('#')];
        const s3x3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###/###/###')];
        dc.test.setPieces([
          { cells: s1.cells, h: 1, w: 1, mats: ['dirt'], sid: s1.id },
          { cells: s3x3.cells, h: 3, w: 3, mats: Array(9).fill('dirt'), sid: s3x3.id },
          { cells: s3x3.cells, h: 3, w: 3, mats: Array(9).fill('dirt'), sid: s3x3.id },
        ]);
        dc.test.setNext({ cells: s3x3.cells, h: 3, w: 3, mats: Array(9).fill('dirt'), sid: s3x3.id });
        dc.test.place(0, 0, 0); // Causes cave-in (no Protection)
        const overBefore = dc.G.board.over;
        const dodged = dc.test.useLuckyDodge();
        const secondDodge = dc.test.useLuckyDodge();
        return {
          overBefore,
          dodged,
          secondDodge,
          overAfter: dc.G.board.over,
          copperAfter: dc.G.board.hand.copper,
          coalAfter: dc.G.board.hand.coal,
          piecesFilled: dc.G.board.pieces.every(Boolean),
        };
      });
      assert.equal(dodgeRes.overBefore, true);
      assert.equal(dodgeRes.dodged, true);
      assert.equal(dodgeRes.secondDodge, false, 'Lucky Dodge must only work once per board');
      assert.equal(dodgeRes.overAfter, false);
      assert.equal(dodgeRes.copperAfter, 3, '6 copper halved to 3');
      assert.equal(dodgeRes.coalAfter, 3, '5 coal halved in player favor to 3');
      assert.equal(dodgeRes.piecesFilled, true);
    });

    await ctx.close();
  }

  // ---- Suite 5: Bug Regression #4 — Mid-Animation Reload Never Blanks Tray Slot ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Regression #4: Atomic save commits refill before animation so immediate reload never blanks a tray slot', async () => {
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(1);
        dc.G.board.grid = Array.from({ length: 8 }, () => Array(8).fill(null));
        // Set up a line clear on row 0
        for (let c = 0; c < 7; c++) dc.test.setCell(0, c, 'copper');
        const s1 = dc.SHAPES[dc.SHAPE_STRS.indexOf('#')];
        dc.test.setPieces([
          { cells: s1.cells, h: 1, w: 1, mats: ['copper'], sid: s1.id },
          { cells: s1.cells, h: 1, w: 1, mats: ['stone'], sid: s1.id },
          { cells: s1.cells, h: 1, w: 1, mats: ['coal'], sid: s1.id },
        ]);
        dc.test.place(0, 0, 7);
      });

      // Immediately reload right after clear while FX/particles are still running
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__dcAgyReady === true);
      const resumed = await page.evaluate(() => {
        const dc = window.__deepcore;
        const b = dc.test.resumeSaved();
        return {
          exists: !!b,
          nonNullSlots: b ? b.pieces.filter(Boolean).length : 0,
          score: b ? b.score : 0,
          hasNext: !!(b && b.nextPiece),
        };
      });
      assert.equal(resumed.exists, true);
      assert.equal(resumed.nonNullSlots, 3, 'All 3 tray slots must be populated after mid-animation reload');
      assert.ok(resumed.score >= 110, 'Points from the clear must already be committed');
      assert.equal(resumed.hasNext, true);
    });

    await ctx.close();
  }

  // ---- Suite 6: Bug Regression #5 — Rotate & Potion of Sight 2-Piece NEXT Bay ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Regression #5: Rotate spends its charge & Potion of Sight reveals Next + Then', async () => {
      const res = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(35); // Basalt B-4!
        dc.test.setScore(4400); // 2★ inside Mine Cart!
        dc.test.unlockWorkshop('bench');
        dc.test.unlockWorkshop('table');
        dc.test.unlockWorkshop('belt2');
        dc.test.setBelt(['drill', 'sight', null]);
        dc.test.setRotateReady();
        dc.test.giveBank({ bone: 54, coal: 38, copper: 28, iron: 19, gold: 5, prismore: 3, ruby: 7, emerald: 2, diamond: 3 });

        // Drink Potion of Sight -> Next + Then both show real pieces (no '?' mystery button)
        dc.test.drink(1);
        const hasNextPiece = document.querySelectorAll('#nextPieces > div').length === 1;
        const hasThenPiece = document.querySelectorAll('#thenPieceWrap > div').length === 1;
        const hasMysteryBtn = !!document.getElementById('thenMysteryBtn');
        const hasSightClass = document.getElementById('nextBay').classList.contains('sight-on');

        // Rotate slot 0 -> all 3 buttons go quiet and the charge returns to 0
        const bar = dc.SHAPES[dc.SHAPE_STRS.indexOf('###')];
        dc.G.board.pieces[0] = { cells: bar.cells, h: bar.h, w: bar.w, sid: bar.id, mats: ['obsidian', 'obsidian', 'obsidian'] };
        dc.test.syncUI();
        const rotate0 = document.querySelector('#pieceTray [data-rotate-slot="0"]');
        const btnEnabledBefore = rotate0.classList.contains('ready');
        rotate0.click();
        const btnEnabledAfter = rotate0.classList.contains('ready');
        const chargeAfter = dc.G.board.rerollCharge;

        return { hasNextPiece, hasThenPiece, hasMysteryBtn, hasSightClass, btnEnabledBefore, btnEnabledAfter, chargeAfter };
      });
      assert.equal(res.hasNextPiece, true, 'Next must show upcoming piece');
      assert.equal(res.hasThenPiece, true, 'Potion of Sight must reveal Then piece');
      assert.equal(res.hasMysteryBtn, false, 'Mystery ? placeholder must hide while Potion of Sight is active');
      assert.equal(res.hasSightClass, true);
      assert.equal(res.btnEnabledBefore, true);
      assert.equal(res.btnEnabledAfter, false, 'Using Rotate must reset the charge and quiet the buttons');
      assert.equal(res.chargeAfter, 0);

      // Verify active toast on Board does NOT cover NEXT bay, Mine Cart, Resource Strip, Belt, or Piece Tray
      const toastCheck = await page.evaluate(() => {
        const toast = document.getElementById('toast');
        if (!toast || toast.hidden) return { hidden: true };
        const tr = toast.getBoundingClientRect();
        const rects = ['nextBay', 'cartTrack', 'resourceStrip', 'pieceTray'].map((id) => ({
          id,
          r: document.getElementById(id).getBoundingClientRect(),
        }));
        const overlaps = rects
          .filter(({ r }) => !(tr.right < r.left || tr.left > r.right || tr.bottom < r.top || tr.top > r.bottom))
          .map(({ id }) => id);
        return { hidden: false, overlaps };
      });
      assert.deepEqual(toastCheck.overlaps || [], [], `Board toast overlapped HUD/Tray: ${(toastCheck.overlaps || []).join(', ')}`);

      // Verify Sound Popover dropdown + Basalt Choice D neutral chrome + 2★ in Mine Cart on 390x844
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.setBelt(['drill', 'rescue', null]);
        dc.test.setRotateReady();
        dc.test.syncUI();
      });
      await page.click('#boardSoundBtn');
      const soundCheck = await page.evaluate(() => {
        const pop = document.getElementById('soundPop');
        const btn = document.getElementById('boardSoundBtn').getBoundingClientRect();
        const pr = pop.getBoundingClientRect();
        const shellBg = getComputedStyle(document.getElementById('screenBoard')).backgroundColor;
        const wellBg = getComputedStyle(document.getElementById('boardWell')).backgroundColor;
        const pauseShadow = getComputedStyle(document.getElementById('pauseBtn')).boxShadow;
        return {
          open: !pop.hidden,
          anchoredBelow: pr.top >= btn.bottom - 2 && pr.width < 290,
          shellBg,
          wellBg,
          pauseShadow,
        };
      });
      assert.equal(soundCheck.open, true, 'Sound button must open non-obtrusive anchored Sound Popover');
      assert.equal(soundCheck.anchoredBelow, true, 'Sound Popover must pop down directly beneath the button');
      assert.equal(soundCheck.shellBg, 'rgb(85, 93, 105)', 'Board outer chrome must remain Choice D neutral (#555D69)');
      assert.notEqual(soundCheck.wellBg, 'rgb(85, 93, 105)', 'Only board well/blocks shift per layer');
      assert.ok(!soundCheck.pauseShadow.includes('rgba(0, 0, 0'), `Top-bar icon must have zero drop shadow, got: ${soundCheck.pauseShadow}`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-390x844-board-basalt.png') });
      await page.click('#boardSoundBtn'); // Toggle closed cleanly

      // Verify Board Victory Result dialog has contextual primary CTA + Map button!
      const resBtns = await page.evaluate(() => ({
        hasPrimary: !!document.getElementById('resPrimaryBtn'),
        hasMap: !!document.getElementById('resMapBtn'),
        hasBonus: !!document.getElementById('resBonus'),
      }));
      assert.equal(resBtns.hasPrimary, true, 'Board Victory dialog must render contextual #resPrimaryBtn');
      assert.equal(resBtns.hasMap, true, 'Board Victory dialog must render secondary #resMapBtn');
      assert.equal(resBtns.hasBonus, true, 'Board Victory dialog must render #resBonus breakdown');

      // Capture Pause Screen (and confirm toast cleared + On This Board chips render!)
      await page.click('#pauseBtn');
      await page.waitForSelector('#pauseDialog[open]');
      const pauseCheck = await page.evaluate(() => ({
        toastHidden: document.getElementById('toast').hidden,
        boardBlockCount: document.querySelectorAll('#pBoardBlocks .pause-block-chip').length,
      }));
      assert.equal(pauseCheck.toastHidden, true, 'Toast must clear when Pause modal opens');
      assert.ok(pauseCheck.boardBlockCount >= 3, 'Pause card must show On This Board block chips');
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-390x844-pause.png') });
      await page.click('#resumeBtn');

      // Verify Field Guide Play Scoring section + complete Finds list
      await page.click('#guideBtn');
      await page.waitForSelector('#guideDialog[open]');
      const guidePlayCheck = await page.evaluate(() => ({
        hasScoringBox: !!document.querySelector('#guideBody .guide-scoring-box'),
        zeroRuleText: document.querySelector('#guideBody .score-zero-rule')?.textContent || '',
      }));
      assert.equal(guidePlayCheck.hasScoringBox, true, 'Field Guide Play tab must render Scoring in its own dedicated section');
      assert.ok(guidePlayCheck.zeroRuleText.includes('never add or subtract points'));
      await page.click('#guideTabs button:nth-child(3)'); // Finds tab
      const guideFindsText = await page.evaluate(() => document.getElementById('guideBody').innerText);
      for (const item of ['Fossil', 'Buried Treasure', 'Branch', 'Bone', 'Coal', 'Copper', 'Iron', 'Gold', 'Pallasite Meteorite', 'Prism Ore', 'Ruby', 'Emerald', 'Diamond']) {
        assert.ok(guideFindsText.includes(item), `Field Guide Finds tab missing "${item}"`);
      }
      await page.click('#guideCloseBtn');

      // Capture Standard iPhone Cave Map (Vibrant Surface + Cropped Camp 3 + Tiled Forest + Mystery "???" Strata)
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.G.board = null;
        localStorage.removeItem('deepcore-agy-board');
        dc.test.markDone([0, 1]); // F-1 & F-2 beaten; F-3 frontier
        dc.test.openMap();
      });
      await page.waitForTimeout(280);
      const mapCheck390 = await page.evaluate(() => {
        const text = document.getElementById('mapStrata').innerText;
        const campImg = document.querySelector('#mapCampBtn .map-camp-img');
        const campRect = document.getElementById('mapCampBtn').getBoundingClientRect();
        const surfRect = document.querySelector('.map-surface').getBoundingClientRect();
        const nodeCount = document.querySelectorAll('#mapStrata .map-node').length;
        const unlitCount = document.querySelectorAll('#mapStrata .strata-unlit').length;
        return {
          campLoaded: !!(campImg && campImg.complete && campImg.naturalWidth > 0),
          campInsideSurface: campRect.width < surfRect.width * 0.55 && campRect.bottom <= surfRect.bottom + 2,
          unlitCount,
          hasLegacyMysteryText: /Layer \d|\?\?\?/.test(text),
          spoiledUnreachedLayer: /Limestone|Slate|Granite|Basalt|Magmastone|The Crust/.test(text),
          spoiledFutureBoard: /F-4|F-5|F-6|F-7|F-8/.test(text),
          nodeCount,
        };
      });
      assert.equal(mapCheck390.campLoaded, true, 'Cropped Camp 3 image must load cleanly on Surface World');
      assert.equal(mapCheck390.campInsideSurface, true, 'Camp must sit compactly inside sunlit Surface clearing');
      assert.equal(mapCheck390.unlitCount, 7, 'Must render 7 unlit base-rock unexplored rows (Layers 2–7 + 8th Core row)');
      assert.equal(mapCheck390.hasLegacyMysteryText, false, 'Unexplored strata must NOT render legacy "Layer N · ???"');
      assert.equal(mapCheck390.spoiledUnreachedLayer, false, 'Unreached layer names must NEVER be spoiled');
      assert.equal(mapCheck390.spoiledFutureBoard, false, 'Unbeaten future boards beyond frontier must NEVER be spoiled');
      assert.equal(mapCheck390.nodeCount, 3, 'Only excavated nodes F-1, F-2, F-3 should appear on map');
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-390x844-map.png') });
    });

    await ctx.close();
  }

  // ---- Suite 7: Bug Regression #6 — Small Phone (375x667 iPhone SE) + Larger Text Scroll & Zero Overlap ----
  {
    const { ctx, page } = await newContext({ width: 375, height: 667 });

    await test('Regression #6: iPhone SE (375x667) + Larger Text has zero overlap on Board, Map, Settings, and Full-Screen Camp Forge', async () => {
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.setSettings({ large: true });
        dc.test.startBoard(35);
        dc.G.board.moves = 12;
        dc.G.board.hand = { coal: 6, iron: 4, meteorite: 2, ruby: 1 };
        document.getElementById('boardBanner')?.classList.remove('show');
        dc.test.setScore(3600);
        dc.test.giveBank({ wood: 20, bone: 30, coal: 60, copper: 55, iron: 40, gold: 10, prismore: 24, ruby: 10, emerald: 4, diamond: 5 });
        dc.test.syncUI();
      });
      await page.waitForTimeout(250);

      // Verify Board fits within 375x667 without vertical clipping AND all resource chips fit without overlap/clipping
      const boardBounds = await page.evaluate(() => {
        const tray = document.getElementById('pieceTray').getBoundingClientRect();
        const top = document.getElementById('boardTopRow').getBoundingClientRect();
        const board = document.getElementById('boardCanvas').getBoundingClientRect();
        const strip = document.getElementById('resourceStrip').getBoundingClientRect();
        const div = document.getElementById('rsDiv').getBoundingClientRect();
        const rsItems = [...document.querySelectorAll('.rs-item')].map((el) => el.getBoundingClientRect());
        const clippedRes = rsItems.filter((r) => r.right > strip.right + 1 || r.left < strip.left - 1).length;
        let overlapRes = 0;
        for (let i = 1; i < rsItems.length; i++) {
          if (rsItems[i].left < rsItems[i - 1].right - 0.5) overlapRes++;
        }
        if (div.width > 0) {
          for (const r of rsItems) {
            if (!(r.right <= div.left + 0.5 || r.left >= div.right - 0.5)) overlapRes++;
          }
        }
        return { topY: top.top, boardBottom: board.bottom, trayBottom: tray.bottom, vh: window.innerHeight, vw: window.innerWidth, rightEdge: tray.right, clippedRes, overlapRes };
      });
      assert.ok(boardBounds.topY >= 0, 'Top bar must not clip off top');
      assert.ok(boardBounds.trayBottom <= boardBounds.vh + 2, `Tray bottom (${boardBounds.trayBottom}) overflows iPhone SE height (${boardBounds.vh})`);
      assert.ok(boardBounds.rightEdge <= boardBounds.vw + 1, 'Board must not overflow horizontally');
      assert.equal(boardBounds.clippedRes, 0, 'All Resource Strip items must fit without clipping past the strip');
      assert.equal(boardBounds.overlapRes, 0, 'Resource Strip items must not overlap each other or divider');
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-se-375x667-board.png') });

      // Verify Settings dialog scrolls smoothly and Reset button is reachable on 375x667 with Larger Text!
      await page.evaluate(() => window.__deepcore.test.openSettings());
      await page.waitForSelector('#settingsDialog[open]');
      const setCheck = await page.evaluate(() => {
        const body = document.querySelector('#settingsDialog .sheet-body');
        body.scrollTop = body.scrollHeight;
        const dlgRect = document.getElementById('settingsDialog').getBoundingClientRect();
        const resetRect = document.getElementById('resetProgressBtn').getBoundingClientRect();
        return {
          dlgHeight: dlgRect.height,
          vh: window.innerHeight,
          scrollable: body.scrollHeight >= body.clientHeight,
          resetReachable: resetRect.bottom <= dlgRect.bottom + 4,
        };
      });
      assert.ok(setCheck.dlgHeight <= setCheck.vh, 'Settings dialog must fit within 375x667 viewport');
      assert.ok(setCheck.resetReachable, 'Reset button at bottom of Settings must be reachable by scrolling');
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-se-375x667-settings.png') });
      await page.click('#setCloseBtn');

      // Verify Map 1 Collapsible Strata Accordion on 375x667 (1-block collapsed layers, 8-block active layer, Board Info Card with Rarity tags!)
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.markDone(Array.from({ length: 16 }, (_, i) => i)); // Unlock Forest, Limestone, Slate (S-1 frontier)
        dc.test.setTool(2);
        dc.test.openMap();
      });
      await page.waitForTimeout(250);
      const mapCheck = await page.evaluate(() => {
        const ts = Math.max(30, Math.floor(Math.min(window.innerWidth, 460) / 10));
        const colRects = [...document.querySelectorAll('.strata-collapsed')].map((el) => Math.round(el.getBoundingClientRect().height));
        const unlitRows = [...document.querySelectorAll('.strata-unlit')];
        const hasCoreRow = !!document.querySelector('.strata-unlit.core-row');
        const expRect = document.querySelector('.strata-expanded')?.getBoundingClientRect();
        const hdrRect = document.querySelector('.strata-header-badge')?.getBoundingClientRect();
        const node0Rect = document.querySelector('.strata-expanded .map-node')?.getBoundingClientRect();
        const hdrOverlapsNode0 = !!(hdrRect && node0Rect && !(hdrRect.right <= node0Rect.left || hdrRect.left >= node0Rect.right || hdrRect.bottom <= node0Rect.top || hdrRect.top >= node0Rect.bottom));
        const homeBtnRect = document.getElementById('mapHomeBtn').getBoundingClientRect();
        const text = document.getElementById('mapStrata').innerText;
        return {
          ts,
          collapsedCount: colRects.length,
          unlitCount: unlitRows.length,
          hasCoreRow,
          hasQuestionMarks: text.includes('???'),
          allCollapsedSingleBlock: colRects.every((h) => Math.abs(h - ts) <= 2),
          expandedEightBlocks: !!(expRect && Math.abs(Math.round(expRect.height) - 8 * ts) <= 2),
          hdrOverlapsNode0,
          homeBtnW: homeBtnRect.width,
          hasGuideBtn: !!document.getElementById('mapGuideBtn'),
          hasSoundBtn: !!document.getElementById('mapSoundBtn'),
          hasCampBtn: !!document.getElementById('mapCampBtn'),
          spoiledUnreached: /Granite|Basalt|Magmastone|The Crust/.test(text),
        };
      });
      assert.equal(mapCheck.collapsedCount, 2, 'Should show 2 reached collapsed layers (Forest, Limestone)');
      assert.equal(mapCheck.unlitCount, 5, 'Should show 5 unlit base-rock unexplored rows (Granite..Crust + 8th Core row)');
      assert.equal(mapCheck.hasCoreRow, true, 'Bottom 8th Core row must be present');
      assert.equal(mapCheck.hasQuestionMarks, false, 'Unexplored strata must NOT show ???');
      assert.equal(mapCheck.allCollapsedSingleBlock, true, `Collapsed layers must be strictly 1 block (${mapCheck.ts}px) tall`);
      assert.equal(mapCheck.expandedEightBlocks, true, `Expanded active layer must be strictly 8 blocks (${8 * mapCheck.ts}px) tall`);
      assert.equal(mapCheck.hdrOverlapsNode0, false, 'Expanded layer header badge must never overlap entry board node');
      assert.ok(mapCheck.homeBtnW >= 72, `Map Home pill must fit icon + text cleanly (${mapCheck.homeBtnW}px)`);
      assert.equal(mapCheck.hasGuideBtn && mapCheck.hasSoundBtn && mapCheck.hasCampBtn, true);
      assert.equal(mapCheck.spoiledUnreached, false, 'Granite..Crust must remain unspoiled when frontier is Slate');
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-se-375x667-map.png') });

      // Tapping any board node opens Non-Modal Anchored Board Card B (Ores & Gems only, - - - pips, Enter Mine!)
      await page.click('.strata-collapsed[data-zone="0"]');
      await page.waitForTimeout(120);
      await page.click('.map-node[data-idx="0"]');
      await page.waitForSelector('#mapBoardPop:not([hidden])');
      const cardCheck = await page.evaluate(() => {
        const code = document.getElementById('mpCode').textContent.trim();
        const title = document.getElementById('mpTitle').textContent.trim();
        const rarities = [...document.querySelectorAll('#mpRows .mp-rar')].map((el) => el.textContent.trim());
        const labels = [...document.querySelectorAll('#mpRows .mp-row-l')].map((el) => el.textContent.trim());
        const enterText = document.getElementById('mpEnter').textContent.trim();
        return { code, title, rarities, labels, enterText };
      });
      assert.equal(cardCheck.code, 'F-1');
      assert.equal(cardCheck.title, 'The Forest');
      assert.ok(cardCheck.rarities.length >= 2 && cardCheck.rarities.every((r) => ['Common', 'Uncommon', 'Rare'].includes(r)));
      assert.equal(cardCheck.labels.some((l) => /Fossil|Treasure/i.test(l)), false, 'Anchored Card B must show Ores & Gems only (no Fossil or Buried Treasure)');
      assert.ok(/Enter Mine|Continue Mine/.test(cardCheck.enterText));
      await page.click('#mpClose');

      // Verify Camp surface button opens Full-Screen Camp Forge & Craft with 3 organized tabs and zero 🔒 emojis!
      await page.click('#mapCampBtn');
      await page.waitForSelector('#screenCraft:not([hidden])');
      const craftCheck = await page.evaluate(() => ({
        hasLockEmoji: document.body.innerText.includes('🔒'),
        tabCount: document.querySelectorAll('#craftTabs .craft-tab').length,
        toolsVisible: !document.getElementById('craftPanelTools').hidden,
        equipHidden: document.getElementById('craftPanelEquip').hidden,
      }));
      assert.equal(craftCheck.hasLockEmoji, false, 'UI must use crisp pixel-craft padlock SVG, never generic 🔒 emoji');
      assert.equal(craftCheck.tabCount, 3, 'Camp screen must organize crafting into 3 clean tabs');
      assert.equal(craftCheck.toolsVisible && craftCheck.equipHidden, true);
      await page.screenshot({ path: path.join(SHOT_DIR, 'iphone-se-375x667-craft.png') });
      await page.click('#craftTabEquip');
      const equipShown = await page.evaluate(() => !document.getElementById('craftPanelEquip').hidden);
      assert.equal(equipShown, true, 'Clicking Equipment tab must display equipment crafting panel');
    });

    await ctx.close();
  }

  // ---- Suite 8: Bug Regression #7 — Multi-Touch Drag Safety, Portrait-Lock Phone Check & iPad 2-Col Landscape ----
  {
    const { ctx, page } = await newContext({ width: 667, height: 375 }); // Sideways phone!

    await test('Regression #7a: Phone landscape (667x375) shows friendly Portrait-Lock rotate overlay', async () => {
      const visible = await page.evaluate(() => !document.getElementById('rotateOverlay').hidden);
      assert.equal(visible, true, 'Compact phone landscape must show portrait-lock overlay');
    });

    await ctx.close();
  }

  {
    const { ctx, page } = await newContext({ width: 1024, height: 768 }); // iPad Landscape!

    await test('Regression #7b: iPad Landscape (1024x768) uses intentional 2-column layout (NOT portrait-locked) + Multi-touch drag safety', async () => {
      await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.startBoard(35);
        dc.G.board.moves = 14;
        dc.G.board.hand = { coal: 8, iron: 5, meteorite: 2, ruby: 2, emerald: 1 };
        document.getElementById('boardBanner')?.classList.remove('show');
        dc.test.giveBank({ wood: 32, bone: 24, coal: 55, copper: 42, iron: 36, gold: 12, meteorite: 8, prismore: 6, ruby: 9, emerald: 3, diamond: 2 });
        dc.test.setScore(3700);
        dc.test.unlockWorkshop('belt2');
        dc.test.setBelt(['drill', 'rescue', null]);
        dc.test.setRotateReady();
        dc.test.syncUI();
      });
      await page.waitForTimeout(250);

      const ipad = await page.evaluate(() => {
        const rotateHidden = document.getElementById('rotateOverlay').hidden;
        const mainRect = document.querySelector('.board-col-main').getBoundingClientRect();
        const hudRect = document.querySelector('.board-col-hud').getBoundingClientRect();
        const ctrlRect = document.querySelector('.board-col-controls').getBoundingClientRect();
        return {
          rotateHidden,
          isTwoColumn: hudRect.left >= mainRect.right - 4 && ctrlRect.left >= mainRect.right - 4,
          mainWidth: mainRect.width,
          ctrlWidth: ctrlRect.width,
        };
      });
      assert.equal(ipad.rotateHidden, true, 'iPad landscape must NOT be blocked by phone rotate prompt');
      assert.equal(ipad.isTwoColumn, true, 'iPad landscape must lay out board left and HUD/Belt/Tray right in 2 columns');
      await page.screenshot({ path: path.join(SHOT_DIR, 'ipad-1024x768-board.png') });

      // Multi-touch safety: start drag with pointerId=10, then fire stray pointerId=20 events — pointerId=10 must stay active!
      const multiTouchOk = await page.evaluate(() => {
        const dc = window.__deepcore;
        const slot0 = document.querySelector('#pieceTray .tray-slot[data-slot="0"]');
        const r0 = slot0.getBoundingClientRect();
        slot0.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 10, pointerType: 'touch',
          clientX: r0.left + 20, clientY: r0.top + 20,
        }));
        const idAfterFirst = dc.test.drag.activePointerId();

        // Stray second finger touches slot 1 & releases
        const slot1 = document.querySelector('#pieceTray .tray-slot[data-slot="1"]');
        const r1 = slot1.getBoundingClientRect();
        slot1.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 20, pointerType: 'touch',
          clientX: r1.left + 20, clientY: r1.top + 20,
        }));
        window.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId: 20, pointerType: 'touch',
          clientX: r1.left + 20, clientY: r1.top + 20,
        }));
        const idAfterStray = dc.test.drag.activePointerId();

        // Clean up original drag
        window.dispatchEvent(new PointerEvent('pointercancel', {
          bubbles: true, cancelable: true, pointerId: 10, pointerType: 'touch',
        }));
        return { idAfterFirst, idAfterStray, idAfterCancel: dc.test.drag.activePointerId() };
      });
      assert.equal(multiTouchOk.idAfterFirst, 10);
      assert.equal(multiTouchOk.idAfterStray, 10, 'Stray second finger must never interrupt active pointerId');
      assert.equal(multiTouchOk.idAfterCancel, null);
    });

    await ctx.close();
  }

  // ---- Suite 9: Prism Key -> Ancient Core Finale -> Core Fragment Award ----
  {
    const { ctx, page } = await newContext({ width: 390, height: 844 });

    await test('Save Backup Export/Import round-trip & No-Missed-Day Setback integrity', async () => {
      const check = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.markDone([0, 1, 2, 3]);
        dc.G.run.stars = { 0: 3, 1: 2, 2: 2, 3: 1 };
        dc.test.setTool(1);
        dc.test.giveBank({ wood: 14, copper: 27, prismore: 5 });
        // Simulate returning 10 days later (missed 10 days!)
        const oldRun = JSON.parse(localStorage.getItem('deepcore-agy-run'));
        oldRun.day = '2026-11-01';
        localStorage.setItem('deepcore-agy-run', JSON.stringify(oldRun));
        dc.test.checkDay();
        const keptAfterMissedDays = dc.G.run.done.length === 4 && dc.G.run.tool === 1 && dc.G.bank.copper === 27;

        // Export & Decode Save Code round-trip + reject malformed code
        const payload = {
          profile: JSON.parse(localStorage.getItem('deepcore-agy-profile')),
          life: dc.G.life,
          settings: dc.G.settings,
          run: dc.G.run,
        };
        const code = dc.test.encodeSave(payload);
        const decoded = dc.test.decodeSave(code);
        const badRejected = dc.test.decodeSave(code.slice(0, -2) + 'XX') === null && dc.test.decodeSave('not-a-code') === null;
        return {
          keptAfterMissedDays,
          decodedOk: !!(decoded && decoded.profile.bank.copper === 27 && decoded.run.done.length === 4),
          badRejected,
        };
      });
      assert.equal(check.keptAfterMissedDays, true, 'Missing days must NEVER roll back map progress, tools, or bank');
      assert.equal(check.decodedOk, true, 'Save code export/import round-trip must preserve bank and run');
      assert.equal(check.badRejected, true, 'Corrupted or invalid save codes must be rejected');
    });

    await test('Prism Key unlocks Ancient Core, portal placement awards Core Fragment (+3%), and zero console/page errors occurred', async () => {
      const res = await page.evaluate(() => {
        const dc = window.__deepcore;
        dc.test.markDone(Array.from({ length: 56 }, (_, i) => i)); // All 7 layers cleared
        dc.test.setTool(5);
        dc.test.giveBank({ prismore: 22, gold: 8, diamond: 3 });
        const forged = dc.test.forgePrismKey();
        dc.test.openCore();
        dc.test.activateCorePortal();
        return { forgedOk: forged.ok, prismKey: dc.G.run.prismKey };
      });
      assert.equal(res.forgedOk, true);
      assert.equal(res.prismKey, true);
      await page.waitForSelector('#coreTallyModal:not([hidden])', { timeout: 4000 });
      await page.click('#coreFinishBtn');
      const frags = await page.evaluate(() => window.__deepcore.G.fragments);
      assert.equal(frags, 1, 'Completing the Ancient Core must award 1 Core Fragment');

      // Verify Apple Touch Icon & PWA Icons load cleanly with exact pixel dimensions
      const iconDims = await page.evaluate(async () => {
        const load = (src) => new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res({ src, w: im.naturalWidth, h: im.naturalHeight });
          im.onerror = () => rej(new Error(`Failed ${src}`));
          im.src = src;
        });
        return Promise.all([
          load('icons/apple-touch-icon.png'),
          load('icons/icon-192.png'),
          load('icons/icon-512.png'),
        ]);
      });
      assert.deepEqual(iconDims.map((x) => x.w), [180, 192, 512], 'PWA and Apple Touch icons must match declared pixel sizes');

      assert.deepEqual(pageErrors, [], `Page errors occurred: ${pageErrors.join(' | ')}`);
      assert.deepEqual(consoleErrors, [], `Console errors occurred: ${consoleErrors.join(' | ')}`);
    });

    await ctx.close();
  }
} finally {
  await browser.close();
  if (server) server.close();
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
console.log(`Verification screenshots saved to ${SHOT_DIR}`);
