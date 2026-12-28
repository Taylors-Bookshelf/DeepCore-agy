#!/usr/bin/env node
// Deterministic Golden Screenshot Regression Suite (`npm run test:screens`)
// Ported from DeepCore/tests/screens.mjs and adapted for browser.mjs (Playwright OR pipe-CDP).
// - UPDATE=1 node tests/screens.mjs   -> record/refresh baselines in reference/screens/
// - node tests/screens.mjs            -> compare against baselines; fail if >0.15% pixels drift
//                                        (writes <name>.now.png beside baseline for visual diffing)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../tools/serve.mjs';
import { launchBrowser } from './browser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REF_DIR = path.join(ROOT, 'reference', 'screens');
const UPDATE = !!process.env.UPDATE;
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;

const PIX_DELTA = 10; // per-channel RGB difference threshold (0..255)
const MAX_SHARE = 0.0015; // 0.15% of pixels allowed to drift (font antialiasing tolerance)

let server = null;
let httpUrl = 'http://localhost:8080';
try {
  const srv = await createServer(0, '127.0.0.1');
  server = srv.server;
  httpUrl = srv.url;
} catch {}

const { browser, mode, baseUrl } = await launchBrowser(httpUrl);
console.log(`=== Deepcore Blocks Golden Screenshots (${mode}) ===\n`);

let passed = 0;
let failed = 0;
const pageErrors = [];

const check = (ok, msg) => {
  if (ok) { console.log(`  ✓ ${msg}`); passed++; }
  else { console.error(`  ✗ ${msg}`); failed++; }
};

// Inject deterministic PRNG + stop CSS animations/transitions so captures are repeatable pixel-for-pixel
async function prepDeterministicPage(page, { pwaInsets = false } = {}) {
  await page.evaluate((simPwa) => {
    let s = 42;
    Math.random = () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.__seed = (n) => { s = n; };

    const st = document.createElement('style');
    st.id = '__goldenFreeze';
    st.textContent = `
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        caret-color: transparent !important;
      }
      ${simPwa ? `
      :root { --safe-top: 59px !important; --safe-bottom: 34px !important; }
      ` : ''}
    `;
    document.head.appendChild(st);

    // Ensure consistent neutral motion setting (freeze animations via stylesheet above)
    window.__deepcore.test.setSettings({ reduce: true, large: false, music: false });
    window.__deepcore.test.openHome();
  }, pwaInsets);
  await page.waitForTimeout(160);
}

// Compute pixel diff inside Chromium via Canvas (works with zero native image dependencies!)
async function pixelDiff(page, bufA, bufB) {
  return page.evaluate(async ([a, b, delta]) => {
    const load = (src) => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = 'data:image/png;base64,' + src;
    });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      return { sizeMismatch: `${ib.width}x${ib.height} vs ${ia.width}x${ia.height}` };
    }
    const grab = (img) => {
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, cv.width, cv.height).data;
    };
    const pa = grab(ia);
    const pb = grab(ib);
    let changed = 0;
    for (let i = 0; i < pa.length; i += 4) {
      if (Math.abs(pa[i] - pb[i]) > delta || Math.abs(pa[i + 1] - pb[i + 1]) > delta || Math.abs(pa[i + 2] - pb[i + 2]) > delta) {
        changed++;
      }
    }
    return { share: changed / (pa.length / 4), changed, total: pa.length / 4 };
  }, [bufA.toString('base64'), bufB.toString('base64'), PIX_DELTA]);
}

async function capture(page, name, setupFn) {
  if (ONLY && !ONLY.has(name)) return null;
  await page.evaluate(() => window.__seed(99));
  await setupFn();
  await page.waitForTimeout(180);
  const outTmp = path.join(REF_DIR, `.__tmp_${name}.png`);
  await page.screenshot({ path: outTmp });
  const buf = fs.readFileSync(outTmp);
  fs.unlinkSync(outTmp);
  return { name, buf };
}

try {
  fs.mkdirSync(REF_DIR, { recursive: true });
  const shots = [];

  // ---- Phone 393x852 (emulated iOS PWA safe areas) ----
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
    await prepDeterministicPage(page, { pwaInsets: true });

    shots.push(await capture(page, 'home-fresh', () => page.evaluate(() => {
      window.__deepcore.test.openHome();
    })));

    shots.push(await capture(page, 'board-f1', () => page.evaluate(() => {
      window.__deepcore.test.startBoard(0);
    })));

    shots.push(await capture(page, 'board-l2-1star', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.giveBank({ wood: 24, bone: 14, coal: 9, copper: 32, iron: 2, ruby: 1 });
      dc.test.markDone([0, 1, 2, 3, 4, 5, 6, 7, 8]);
      dc.test.setTool(1);
      dc.test.unlockWorkshop('bench');
      dc.test.unlockWorkshop('belt2');
      dc.test.setBelt(['blast', 'drill', null]);
      dc.test.startBoard(9);
      dc.G.board.hintFrom -= 60000; // Hint is ready, so its countdown is not in the picture
      const layout = [
        ['stone', 'stone', 'coal',  null,   null,    'stone', 'copper', null],
        ['stone', 'ruby',  null,    null,   'stone', 'stone', null,     null],
        [null,    'stone', 'stone', 'coal', null,    null,    'stone',  'stone'],
        ['copper', null,   null,    null,   null,    'stone', 'fossil', 'stone'],
        [null,    null,    'stone', 'stone', 'stone', null,   null,     null],
        ['stone', 'stone', null,    null,   'copper', 'stone', null,    'coal'],
        [null,    'stone', 'coal',  null,   null,    null,    'stone',  null],
        ['stone', null,    null,    'stone', 'stone', null,   null,     null],
      ];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) dc.test.setCell(r, c, layout[r][c]);
      const sL = dc.SHAPES[dc.SHAPE_STRS.indexOf('#./##')];
      const s2 = dc.SHAPES[dc.SHAPE_STRS.indexOf('##/##')];
      const s3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###')];
      const sNext = dc.SHAPES[dc.SHAPE_STRS.indexOf('##/.#')];
      dc.test.setPieces([
        { cells: sL.cells, h: sL.h, w: sL.w, mats: ['stone', 'copper', 'stone'], sid: sL.id },
        { cells: s2.cells, h: s2.h, w: s2.w, mats: ['stone', 'stone', 'ruby', 'stone'], sid: s2.id },
        { cells: s3.cells, h: s3.h, w: s3.w, mats: ['stone', 'coal', 'stone'], sid: s3.id },
      ]);
      dc.test.setNext({ cells: sNext.cells, h: sNext.h, w: sNext.w, mats: ['stone', 'copper', 'stone'], sid: sNext.id });
      dc.G.board.hand = { coal: 3, copper: 2, ruby: 1 };
      dc.test.setScore(Math.round(dc.G.board.def.starAt[0] * 1.15));
      document.getElementById('boardBanner')?.classList.remove('show');
    })));

    shots.push(await capture(page, 'map-mid', () => page.evaluate(() => {
      const dc = window.__deepcore;
      // Pin run seed & day so the map tunnels and Weekend/weekday banner are 100% deterministic!
      dc.G.run.seed = 'golden-map-seed';
      dc.G.run.day = '2026-12-09';
      dc.test.setTool(2);
      dc.test.markDone([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      dc.G.run.stars = { 0: 3, 1: 3, 2: 2, 3: 2, 4: 3, 5: 1, 6: 2, 7: 3, 8: 2, 9: 3, 10: 1 };
      dc.test.openMap();
    })));

    shots.push(await capture(page, 'craft-tools', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.openCraft(2);
    })));

    shots.push(await capture(page, 'core-finale', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.openCore();
    })));

    await ctx.close();
  }

  // ---- iPad Portrait 768x1024 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
    await prepDeterministicPage(page, { pwaInsets: false });

    shots.push(await capture(page, 'ipad-port-board', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.setTool(1);
      dc.test.giveBank({ wood: 24, bone: 14, coal: 9, copper: 32, iron: 2, ruby: 1 });
      dc.test.startBoard(9);
      dc.G.board.hintFrom -= 60000; // Hint is ready, so its countdown is not in the picture
      const sL = dc.SHAPES[dc.SHAPE_STRS.indexOf('#./##')];
      const s2 = dc.SHAPES[dc.SHAPE_STRS.indexOf('##/##')];
      const s3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###')];
      dc.test.setPieces([
        { cells: sL.cells, h: sL.h, w: sL.w, mats: ['stone', 'copper', 'stone'], sid: sL.id },
        { cells: s2.cells, h: s2.h, w: s2.w, mats: ['stone', 'stone', 'ruby', 'stone'], sid: s2.id },
        { cells: s3.cells, h: s3.h, w: s3.w, mats: ['stone', 'coal', 'stone'], sid: s3.id },
      ]);
      dc.test.setNext({ cells: s2.cells, h: s2.h, w: s2.w, mats: ['stone', 'stone', 'stone', 'stone'], sid: s2.id });
      document.getElementById('boardBanner')?.classList.remove('show');
    })));

    await ctx.close();
  }

  // ---- Compact iPhone SE 375x667 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
    await prepDeterministicPage(page, { pwaInsets: false });

    shots.push(await capture(page, 'se-board', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.giveBank({ wood: 14, bone: 8, coal: 5, copper: 3 });
      dc.test.startBoard(9);
      dc.G.board.hintFrom -= 60000; // Hint is ready, so its countdown is not in the picture
      const s1 = dc.SHAPES[dc.SHAPE_STRS.indexOf('#')];
      const s2 = dc.SHAPES[dc.SHAPE_STRS.indexOf('##')];
      const s3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###')];
      dc.test.setPieces([
        { cells: s1.cells, h: 1, w: 1, mats: ['stone'], sid: s1.id },
        { cells: s2.cells, h: 1, w: 2, mats: ['stone', 'copper'], sid: s2.id },
        { cells: s3.cells, h: 1, w: 3, mats: ['stone', 'coal', 'stone'], sid: s3.id },
      ]);
      dc.test.setNext({ cells: s2.cells, h: 1, w: 2, mats: ['stone', 'stone'], sid: s2.id });
      document.getElementById('boardBanner')?.classList.remove('show');
    })));

    await ctx.close();
  }

  // ---- iPad Landscape 1024x768 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
    await prepDeterministicPage(page, { pwaInsets: false });

    shots.push(await capture(page, 'ipad-land-board', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.setTool(1);
      dc.test.giveBank({ wood: 24, bone: 14, coal: 9, copper: 32, iron: 2, ruby: 1 });
      dc.test.startBoard(9);
      dc.G.board.hintFrom -= 60000; // Hint is ready, so its countdown is not in the picture
      const sL = dc.SHAPES[dc.SHAPE_STRS.indexOf('#./##')];
      const s2 = dc.SHAPES[dc.SHAPE_STRS.indexOf('##/##')];
      const s3 = dc.SHAPES[dc.SHAPE_STRS.indexOf('###')];
      dc.test.setPieces([
        { cells: sL.cells, h: sL.h, w: sL.w, mats: ['stone', 'copper', 'stone'], sid: sL.id },
        { cells: s2.cells, h: s2.h, w: s2.w, mats: ['stone', 'stone', 'ruby', 'stone'], sid: s2.id },
        { cells: s3.cells, h: s3.h, w: s3.w, mats: ['stone', 'coal', 'stone'], sid: s3.id },
      ]);
      dc.test.setNext({ cells: s2.cells, h: s2.h, w: s2.w, mats: ['stone', 'stone', 'stone', 'stone'], sid: s2.id });
      document.getElementById('boardBanner')?.classList.remove('show');
    })));

    shots.push(await capture(page, 'ipad-land-craft', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.test.giveBank({ wood: 24, bone: 14, coal: 9, copper: 32, iron: 2, ruby: 1 });
      dc.test.markDone([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      dc.test.setTool(2);
      dc.test.openCraft(2);
    })));

    shots.push(await capture(page, 'ipad-land-map', () => page.evaluate(() => {
      const dc = window.__deepcore;
      dc.G.run.seed = 'golden-map-seed';
      dc.G.run.day = '2026-12-09';
      dc.test.giveBank({ wood: 24, bone: 14, coal: 18, copper: 32, iron: 12, ruby: 4 });
      dc.test.markDone(Array.from({ length: 16 }, (_, i) => i));
      dc.G.run.stars = { 0: 3, 1: 3, 2: 2, 3: 2, 4: 3, 5: 1, 6: 2, 7: 3, 8: 2, 9: 3, 10: 2, 11: 3, 12: 2, 13: 1, 14: 2, 15: 3 };
      dc.test.setTool(2);
      dc.test.openMap();
    })));

    await ctx.close();
  }

  const validShots = shots.filter(Boolean);
  if (UPDATE) {
    for (const s of validShots) {
      fs.writeFileSync(path.join(REF_DIR, `${s.name}.png`), s.buf);
      const nowPath = path.join(REF_DIR, `${s.name}.now.png`);
      if (fs.existsSync(nowPath)) fs.unlinkSync(nowPath);
      console.log(`  ✓ saved reference/screens/${s.name}.png`);
    }
    console.log(`\nRecorded ${validShots.length} golden baseline screenshots.`);
  } else {
    const cmpCtx = await browser.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 1, hasTouch: false });
    const cmpPage = await cmpCtx.newPage();
    await cmpPage.goto('about:blank');

    for (const s of validShots) {
      const refPath = path.join(REF_DIR, `${s.name}.png`);
      if (!fs.existsSync(refPath)) {
        check(false, `${s.name}: missing baseline (run npm run refs:update)`);
        continue;
      }
      const refBuf = fs.readFileSync(refPath);
      const d = await pixelDiff(cmpPage, refBuf, s.buf);
      if (d.sizeMismatch) {
        check(false, `${s.name}: size mismatch (${d.sizeMismatch})`);
        fs.writeFileSync(path.join(REF_DIR, `${s.name}.now.png`), s.buf);
      } else if (d.share > MAX_SHARE) {
        check(false, `${s.name}: drifted ${(d.share * 100).toFixed(2)}% (> ${(MAX_SHARE * 100).toFixed(2)}% max)`);
        fs.writeFileSync(path.join(REF_DIR, `${s.name}.now.png`), s.buf);
      } else {
        check(true, `${s.name}: matches baseline (${(d.share * 100).toFixed(3)}% diff)`);
        const nowPath = path.join(REF_DIR, `${s.name}.now.png`);
        if (fs.existsSync(nowPath)) fs.unlinkSync(nowPath);
      }
    }
    await cmpCtx.close();
  }

  check(pageErrors.length === 0, `zero page errors${pageErrors.length ? ': ' + pageErrors.join(' | ') : ''}`);
  console.log(`\nScreens: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.close();
}
