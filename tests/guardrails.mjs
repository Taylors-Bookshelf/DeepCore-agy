#!/usr/bin/env node
// Automated Design-System, Multi-Viewport Geometry & A11y Guardrails (`npm run test:guardrails`)
// Hard-asserts invariants including Choice D ground, bundled fonts, pixelated canvas,
// zero horizontal scroll, PWA Dynamic Island safety, Reduce Motion stops infinite animations,
// >=44x44px hit targets, idempotent tablet board sizing, --ts Larger Text scaling, and 0 errors.

import assert from 'node:assert/strict';
import { createServer } from '../tools/serve.mjs';
import { launchBrowser } from './browser.mjs';

let server = null;
let httpUrl = 'http://localhost:8080';
try {
  const srv = await createServer(0, '127.0.0.1');
  server = srv.server;
  httpUrl = srv.url;
} catch {}

const { browser, mode, baseUrl } = await launchBrowser(httpUrl);
console.log(`=== Deepcore Blocks Guardrails (${mode}) ===\n`);

let passed = 0;
let failed = 0;
const pageErrors = [];
const consoleErrors = [];
const burndown = [];

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
    failed++;
  }
}

async function openViewport(viewport, { pwaInsets = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${viewport.width}x${viewport.height}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${viewport.width}x${viewport.height}: ${m.text()}`); });
  await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
  if (pwaInsets) {
    await page.evaluate(() => {
      const st = document.createElement('style');
      st.id = '__pwaSim';
      st.textContent = `
        :root { --safe-top: 59px !important; --safe-bottom: 34px !important; }
      `;
      document.head.appendChild(st);
    });
  }
  return { ctx, page };
}

try {
  // ---- Suite A: Multi-Viewport Spec & Safe-Area Invariants ----
  const viewports = [
    { name: 'iPhone 15/16 PWA (393x852)', vw: 393, vh: 852, pwaInsets: true },
    { name: 'iPhone SE (375x667)',        vw: 375, vh: 667, pwaInsets: false },
    { name: 'iPad Portrait (768x1024)',   vw: 768, vh: 1024, pwaInsets: false },
    { name: 'iPad Landscape (1024x768)',  vw: 1024, vh: 768, pwaInsets: false },
  ];

  for (const vp of viewports) {
    const { ctx, page } = await openViewport({ width: vp.vw, height: vp.vh }, { pwaInsets: vp.pwaInsets });

    await check(`${vp.name}: tokens, fonts, pixelated board, zero horizontal scroll`, async () => {
      await page.evaluate(() => {
        window.__deepcore.test.startBoard(9);
        document.getElementById('boardBanner')?.classList.remove('show');
      });
      await page.waitForTimeout(160);
      const info = await page.evaluate(() => {
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const boardRender = getComputedStyle(document.getElementById('boardCanvas')).imageRendering;
        const fontsOk = [
          document.fonts.check('20px "Deepcore Text"'),
          document.fonts.check('20px "Deepcore Sign"'),
        ];
        const homeVer = document.getElementById('homeVer')?.textContent || '';
        const setVer = document.getElementById('settingsVer')?.textContent || '';
        const hOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;

        // Tracked burn-down: sub-44px enabled buttons on board
        const smallBtns = [];
        document.querySelectorAll('button').forEach((el) => {
          if (el.disabled || el.closest('[hidden]') || el.closest('dialog:not([open])')) return;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') return;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          if (r.width < 43.5 || r.height < 43.5) {
            smallBtns.push(`${el.id || el.className.toString().split(' ')[0]}(${Math.round(r.width)}x${Math.round(r.height)})`);
          }
        });

        // Dynamic Island collision check under PWA safe-area simulation
        const islandHits = [];
        if (document.getElementById('__pwaSim')) {
          document.querySelectorAll('button').forEach((el) => {
            if (el.closest('[hidden]') || el.closest('dialog:not([open])')) return;
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return;
            if (r.top < 50 && r.bottom > 10 && r.right > window.innerWidth / 2 - 66 && r.left < window.innerWidth / 2 + 66) {
              islandHits.push(el.id || el.className);
            }
          });
        }

        // Board idempotency check (re-enter board twice and compare width)
        const w1 = Math.round(document.getElementById('boardCanvas').getBoundingClientRect().width);
        window.__deepcore.test.startBoard(9);
        const w2 = Math.round(document.getElementById('boardCanvas').getBoundingClientRect().width);
        window.__deepcore.test.startBoard(9);
        const w3 = Math.round(document.getElementById('boardCanvas').getBoundingClientRect().width);

        return { bodyBg, boardRender, fontsOk, homeVer, setVer, hOverflow, smallBtns, islandHits, widths: [w1, w2, w3] };
      });

      assert.equal(info.bodyBg, 'rgb(23, 16, 10)', `Expected #17100A ground, got ${info.bodyBg}`);
      assert.ok(info.boardRender === 'pixelated' || info.boardRender === 'crisp-edges', `Expected pixelated/crisp-edges rendering on #boardCanvas, got ${info.boardRender}`);
      assert.ok(info.fontsOk.every(Boolean), 'Our own lettering must be loaded');
      assert.equal(info.hOverflow, false, `Horizontal scroll overflow detected on ${vp.name}`);
      assert.deepEqual(info.islandHits, [], `Dynamic Island collision on ${vp.name}: ${info.islandHits.join(', ')}`);
      assert.ok(info.homeVer.startsWith('Deepcore Blocks v') && info.setVer.startsWith('Deepcore Blocks v'), 'Player-facing version strings must use Deepcore Blocks prefix');

      // Strict assertion: idempotent board sizing across re-entry + tablet minimum width
      assert.ok(
        info.widths[0] === info.widths[1] && info.widths[1] === info.widths[2],
        `Board canvas shrank across re-entry on ${vp.name}: ${info.widths.join(' -> ')}px`
      );
      if (vp.vw >= 768 && vp.vh >= 768) {
        assert.ok(info.widths[0] >= 500, `Expected tablet board >= 500px on ${vp.name}, got ${info.widths[0]}px`);
      }

      // Strict assertion: zero enabled controls < 44x44px on primary viewports (393x852, 768x1024, 1024x768)
      if (vp.vw >= 390) {
        assert.deepEqual(
          info.smallBtns,
          [],
          `Sub-44px enabled controls on ${vp.name}: ${info.smallBtns.join(', ')}`
        );
      } else if (info.smallBtns.length) {
        burndown.push(`[Compact SE note] ${vp.name}: ${info.smallBtns.join(', ')}`);
      }
    });

    await check(`${vp.name}: daily puzzles fit, with their buttons clear of the edges and big enough`, async () => {
      for (const id of ['', 'cart', 'run', 'match', 'golem']) for (const step of id ? ['card', 'play'] : ['tiles']) for (const large of [false, true]) {
        const out = await page.evaluate(([puzzle, part, big]) => {
          const { G, test: t } = window.__deepcore;
          G.life.warmupDone = true;
          document.querySelectorAll('dialog[open]').forEach((d) => d.close());
          t.setSettings({ large: big, reduce: true });
          t.openPuzzles(puzzle);
          if (part === 'play') document.getElementById('pzMainBtn').click();
          const cs = getComputedStyle(document.documentElement), top = parseFloat(cs.getPropertyValue('--safe-top')) || 0, foot = innerHeight - (parseFloat(cs.getPropertyValue('--safe-bottom')) || 0), bad = [];
          const root = part === 'card' ? document.getElementById('puzzleDialog') : document.getElementById('screenPuzzles');
          for (const el of root.querySelectorAll('button, .pz-cell, .pz-note, .pz-goals li')) {
            const r = el.getBoundingClientRect(), name = el.id || el.dataset.id || el.className;
            if (!r.width || !r.height) continue;
            if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < top - 0.5 || r.bottom > foot + 0.5) bad.push(`${name} off the edge (${Math.round(r.top)} to ${Math.round(r.bottom)} of ${Math.round(foot)})`);
            if (el.matches('button') && (r.width < 43.5 || r.height < 43.5)) bad.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
            if (el.scrollWidth > el.clientWidth + 1) bad.push(`${name} text too wide`);
          }
          return bad;
        }, [id, step, large]);
        assert.deepEqual(out, [], `${id || 'tiles'} ${step}${large ? ', larger text' : ''}`);
      }
      await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); window.__deepcore.test.setSettings({ large: false, reduce: false }); window.__deepcore.test.openHome(); });
    });

    await ctx.close();
  }

  // ---- Suite B: A11y (Larger Text & Reduce Motion) ----
  {
    const { ctx, page } = await openViewport({ width: 393, height: 852 }, { pwaInsets: true });

    await check('A11y: Reduce Motion stops infinite animations cleanly (zero strobe)', async () => {
      await page.evaluate(() => window.__deepcore.test.setSettings({ reduce: true }));
      const res = await page.evaluate(() => {
        const el = document.querySelector('#screenHome .glow-emerald');
        const cs = getComputedStyle(el);
        return { attr: document.documentElement.dataset.reduceMotion, animName: cs.animationName, animDur: cs.animationDuration };
      });
      assert.equal(res.attr, 'true');
      assert.equal(res.animName, 'none', `Expected animationName "none", got ${res.animName}`);
      assert.notEqual(res.animDur, '0.01ms');
      await page.evaluate(() => window.__deepcore.test.setSettings({ reduce: false }));
    });

    await check('A11y: Larger Text produces zero horizontal overflow across main screens (tracks non-scaling text)', async () => {
      const screens = [
        ['home', () => window.__deepcore.test.openHome()],
        ['board', () => { window.__deepcore.test.startBoard(9); document.getElementById('boardBanner')?.classList.remove('show'); }],
        ['map', () => window.__deepcore.test.openMap()],
        ['craft', () => window.__deepcore.test.openCraft(1)],
      ];

      for (const [name, opener] of screens) {
        await page.evaluate(() => window.__deepcore.test.setSettings({ large: false }));
        await page.evaluate(opener);
        await page.waitForTimeout(120);
        const before = await page.evaluate(() => {
          const out = {};
          document.querySelectorAll('body *').forEach((el, i) => {
            if (['SCRIPT', 'STYLE', 'svg', 'path', 'CANVAS'].includes(el.tagName)) return;
            if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
            if (el.closest('[hidden]') || el.closest('dialog:not([open])')) return;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0') {
              out[i] = { px: parseFloat(cs.fontSize), label: (el.id || el.className.toString().split(' ')[0] || el.tagName) };
            }
          });
          return out;
        });

        await page.evaluate(() => window.__deepcore.test.setSettings({ large: true }));
        await page.waitForTimeout(120);
        const after = await page.evaluate(() => {
          const out = {};
          document.querySelectorAll('body *').forEach((el, i) => {
            if (['SCRIPT', 'STYLE', 'svg', 'path', 'CANVAS'].includes(el.tagName)) return;
            if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
            if (el.closest('[hidden]') || el.closest('dialog:not([open])')) return;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0') {
              out[i] = parseFloat(cs.fontSize);
            }
          });
          const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
          return { out, overflow };
        });

        assert.equal(after.overflow, false, `Larger Text caused horizontal overflow on ${name}`);
        const missed = Object.entries(before)
          .filter(([k, v]) => v.px < 40 && after.out[k] !== undefined && after.out[k] < v.px * 1.1)
          .map(([, v]) => `${v.label}(${Math.round(v.px)}px)`);
        assert.deepEqual(
          missed,
          [],
          `Larger Text non-scaling nodes (<40px) on ${name}: ${[...new Set(missed)].join(', ')}`
        );
      }
      await page.evaluate(() => window.__deepcore.test.setSettings({ large: false }));
    });

    await ctx.close();
  }

  await check('Zero page or console errors across all guardrail checks', async () => {
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(' | ')}`);
  });

  if (burndown.length) {
    console.log('\n--- Tracked Step 2 Burn-Down Items (will become strict assertions after Step 2) ---');
    for (const line of burndown) console.log(`  • ${line}`);
  }

  console.log(`\nGuardrails: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.close();
}
