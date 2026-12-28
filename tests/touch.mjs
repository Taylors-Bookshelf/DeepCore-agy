#!/usr/bin/env node
// Real-touch play tests (`npm run test:touch`).
// The other suites call game functions directly. This one sends actual finger presses, because the
// worst v3.2 bugs (taps spending equipment, a result card that could be dismissed) only showed that way.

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
const { browser, baseUrl } = await launchBrowser(httpUrl);
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try { await fn(); console.log(`  ✓ ${name}`); passed++; } catch (err) { console.error(`  ✗ ${name}\n    ${err.message}`); failed++; }
}

async function setSize(page, w, h) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h,
    screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 },
  });
}

async function open(w, h, before = null) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${baseUrl}/index.html?debug`, { waitUntil: 'networkidle' });
  const ready = () => page.waitForFunction(() => window.__dcAgyReady === true, { timeout: 10000 });
  await ready();
  page.again = async () => { await page.reload({ waitUntil: 'networkidle' }); await ready(); };
  if (before) { await page.evaluate(before); await page.again(); }
  const touch = (type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  page.center = (sel) => page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.x, top: r.y, w: r.width, h: r.height };
  }, sel);
  page.tapOn = async (sel) => {
    const { x, y } = await page.center(sel);
    await touch('touchStart', [{ x, y }]);
    await page.waitForTimeout(30);
    await touch('touchEnd', []);
    await page.waitForTimeout(120);
  };
  page.dragTo = async (sel, x1, y1) => {
    const { x, y } = await page.center(sel);
    await touch('touchStart', [{ x, y }]);
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', [{ x: x + ((x1 - x) * i) / 6, y: y + ((y1 - y) * i) / 6 }]);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(80);
  };
  return { ctx, page };
}

// A mid-game board with an empty grid and three known pieces.
const setBoard = (page, { idx = 20, pieces = ['###', '#/#', '#./##'], belt = [null, null, null] } = {}) => page.evaluate(([i, shapes, b]) => {
  const d = window.__deepcore;
  d.G.life.warmupDone = true;
  d.test.markDone([...Array(i).keys()]);
  d.test.setTool(4);
  d.test.unlockWorkshop('belt2');
  d.test.unlockWorkshop('belt3');
  d.test.startBoard(i);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) d.G.board.grid[r][c] = null;
  d.test.setPieces(shapes.map((str) => {
    const s = d.SHAPES[d.SHAPE_STRS.indexOf(str)];
    return { cells: s.cells, h: s.h, w: s.w, sid: s.id, mats: s.cells.map(() => 'deep') };
  }));
  d.test.setBelt(b);
  document.getElementById('boardBanner').classList.remove('show');
}, [idx, pieces, belt]);

// Where to drop a finger so a piece lands with its top-left block on (r, c).
const dropPoint = async (page, slot, r, c) => {
  const b = await page.center('#boardCanvas');
  const { h, w } = await page.evaluate((s) => window.__deepcore.G.board.pieces[s], slot);
  const cell = (b.w + 2) / 8;
  return [b.left + (c + w / 2) * cell, b.top + r * cell + Math.min(cell * 1.15, 56) + Math.min(h * cell - 2, cell * 3.2)];
};

const SIZES = [[393, 852], [375, 667], [768, 1024], [1024, 768]];
console.log('\n=== Real-touch play tests ===\n');

for (const [w, h] of SIZES) {
  await test(`${w}x${h}: tapping belt items only explains them; potions wait for "Drink!"`, async () => {
    const { ctx, page } = await open(w, h);
    await setBoard(page, { belt: ['drill', 'blast', 'luck'] });
    await page.evaluate(() => { for (let r = 4; r < 8; r++) for (let c = 0; c < 7; c++) window.__deepcore.test.setCell(r, c, 'coal'); });
    for (const [slot, name] of [[0, 'Star Drill'], [1, 'Blast Charge'], [2, 'Potion of Fortune']]) {
      await page.tapOn(`#boardBeltSlots [data-slot="${slot}"]`);
      const s = await page.evaluate(() => {
        const c = document.getElementById('boardCard');
        const r = c.getBoundingClientRect();
        const overlaps = [...document.querySelectorAll('#boardBeltSlots [data-slot]')].some((el) => { const q = el.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; });
        return { overlaps, open: !c.hidden, text: c.innerText, belt: window.__deepcore.G.belt, luck: window.__deepcore.G.potions.luck, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
      });
      assert.ok(s.open && s.text.includes(name), `${name} card must open, got: ${s.text}`);
      assert.ok(s.inside, `${name} card must stay on screen`);
      assert.equal(s.overlaps, false, `${name} card must not cover the belt`);
      assert.deepEqual(s.belt, ['drill', 'blast', 'luck'], `${name} must not be spent by a tap`);
      assert.equal(s.luck, 0, 'Potion must not start until Drink! is pressed');
    }
    await page.tapOn('.bc-act');
    const after = await page.evaluate(() => ({ belt: window.__deepcore.G.belt, luck: window.__deepcore.G.potions.luck }));
    assert.deepEqual(after, { belt: ['drill', 'blast', null], luck: 15 });
    const b = await page.center('#boardCanvas');
    await page.dragTo('#boardBeltSlots [data-slot="1"]', b.left + b.w * 0.4, b.top + b.h * 0.75 + 50);
    assert.equal(await page.evaluate(() => window.__deepcore.G.belt[1]), null, 'Dragging equipment onto the board must use it');
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });
}

await test('Mined ore lands in the cart, and the cart card lists it', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page);
  await page.evaluate(() => {
    const d = window.__deepcore;
    ['coal', 'ruby', 'deep', 'iron', 'coal'].forEach((m, c) => d.test.setCell(3, c, m));
    d.test.setCell(7, 7, 'deep');
    // Record where the overlay canvas draws ore pictures
    window.__drawn = [];
    const ctx2 = document.getElementById('fxCanvas').getContext('2d');
    const orig = ctx2.drawImage.bind(ctx2);
    ctx2.drawImage = (img, x, y, w2, h2) => { window.__drawn.push([x + w2 / 2, y + h2 / 2, w2]); orig(img, x, y, w2, h2); };
  });
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 3, 5));
  const mid = await page.evaluate(() => window.__deepcore.G.board.hand);
  assert.deepEqual(mid, { coal: 2, ruby: 1, iron: 1 });
  await page.waitForTimeout(2300);
  const cart = await page.center('#cartBar .cart');
  const { last, biggest } = await page.evaluate(() => ({ last: window.__drawn.at(-1), biggest: Math.max(...window.__drawn.map((d) => d[2])) }));
  // The ore speeds up as it lands, so the last drawn frame can be a little short of the cart
  assert.ok(Math.abs(last[0] - cart.x) < 60 && Math.abs(last[1] - cart.y) < 100, `Ore must end at the cart (${cart.x},${cart.y}), ended at ${last}`);
  assert.ok(biggest > 50, `The gem must swell before it flies, biggest was ${biggest}px`);
  await page.tapOn('#cartBar');
  const text = await page.evaluate(() => [document.getElementById('boardCard').innerText, ...[...document.querySelectorAll('#boardCard .haul-item')].map((el) => el.getAttribute('aria-label'))].join(' '));
  for (const want of ['2 Coal', '1 Ruby', '1 Iron']) assert.ok(text.includes(want), `Cart card must list ${want}: ${text}`);
  assert.ok(!text.includes('Head to camp'), 'No way to leave before the first star');
  await ctx.close();
});

await test('Play goes on during the break animation: a second piece lands straight away', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['###', '###', '###'] });
  await page.evaluate(() => { for (let c = 0; c < 5; c++) window.__deepcore.test.setCell(3, c, 'deep'); window.__deepcore.test.setCell(7, 7, 'deep'); });
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 3, 5));
  await page.dragTo('.tray-slot[data-slot="1"]', ...await dropPoint(page, 1, 3, 0));
  assert.equal(await page.evaluate(() => window.__deepcore.G.board.moves), 2);
  await ctx.close();
});

await test('Leaving from the cart, then Escape on the result card, still banks the board', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page);
  const scored = await page.evaluate(() => { const d = window.__deepcore; d.G.board.hand = { coal: 4 }; d.test.setScore(d.G.board.def.starAt[0]); return d.G.board.score; });
  await page.waitForTimeout(100);
  await page.tapOn('#cartBar');
  await page.tapOn('.bc-act');
  await page.waitForSelector('#resultDialog[open]');
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await page.waitForTimeout(200);
  const s = await page.evaluate(() => ({ screen: window.__deepcore.G.screen, coal: window.__deepcore.G.bank.coal, done: window.__deepcore.G.run.done.includes(20), kept: window.__deepcore.G.run.scores[20] }));
  assert.deepEqual(s, { screen: 'map', coal: 4, done: true, kept: scored }, 'What was scored is what is kept, with no bonus on top');
  await ctx.close();
});

await test('Rotate turns the piece a quarter clockwise, keeps its ore, and costs one charge', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['###/#..', '##/##', '#'] });
  await page.evaluate(() => { const d = window.__deepcore; d.G.board.pieces[0].mats = ['coal', 'iron', 'gold', 'ruby']; d.test.setRotateReady(); });
  await page.tapOn('[data-rotate-slot="1"]');
  assert.equal(await page.evaluate(() => window.__deepcore.G.board.rerollReady), true, 'A square must not waste the charge');
  await page.tapOn('[data-rotate-slot="0"]');
  const s = await page.evaluate(() => {
    const { cells, mats } = window.__deepcore.G.board.pieces[0];
    return { at: Object.fromEntries(cells.map(([r, c], i) => [`${r},${c}`, mats[i]])), ready: window.__deepcore.G.board.rerollReady, charge: window.__deepcore.G.board.rerollCharge };
  });
  assert.deepEqual(s.at, { '0,0': 'ruby', '0,1': 'coal', '1,1': 'iron', '2,1': 'gold' });
  assert.deepEqual([s.ready, s.charge], [false, 0]);
  await ctx.close();
});

await test('A square with ore in it can turn, because the ore moves', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['##/##', '#', '##/##'] });
  await page.evaluate(() => { const d = window.__deepcore; d.G.board.pieces[0].mats = ['coal', 'deep', 'deep', 'deep']; d.test.setRotateReady(); });
  await page.tapOn('[data-rotate-slot="0"]');
  const s = await page.evaluate(() => { const { pieces, rerollReady } = window.__deepcore.G.board; return { at: pieces[0].cells[pieces[0].mats.indexOf('coal')], ready: rerollReady }; });
  assert.deepEqual(s, { at: [0, 1], ready: false });
  await ctx.close();
});

await test('Tray pieces keep one block size next to a five-long piece, and the cart stands under each star as it is earned', async () => {
  for (const [w, h] of [[393, 852], [375, 667], [1024, 768]]) {
    const { ctx, page } = await open(w, h);
    const sizes = async (pieces) => {
      await setBoard(page, { pieces });
      return page.evaluate(() => [...document.querySelectorAll('.tray-slot')].map((el, i) => {
        const p = window.__deepcore.G.board.pieces[i], cv = el.querySelector('canvas');
        return Math.round(cv.getBoundingClientRect().height / p.h * 2) / 2;
      }));
    };
    const short = await sizes(['##/##', '##/##', '##/##']), long = await sizes(['#/#/#/#/#', '##/##', '#####']);
    assert.ok(Math.abs(short[1] - long[1]) < 0.6, `${w}x${h}: a square went from ${short[1]} to ${long[1]} px a block`);
    for (let i = 0; i < 3; i++) {
      await page.evaluate((k) => { const d = window.__deepcore; d.test.setScore(d.G.board.def.starAt[k]); }, i);
      await page.waitForTimeout(900);
      const [cart, star] = await page.evaluate((k) => ['#cartBar .cart', `#starMarks span:nth-child(${k + 1})`].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.left + r.width / 2; }), i);
      assert.ok(Math.abs(cart - star) < 5, `${w}x${h}: at star ${i + 1} the cart is at ${cart}, the star at ${star}`);
    }
    await ctx.close();
  }
});

await test('A chest waits to be tapped, and the results wait for the chest', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page);
  await page.evaluate(() => {
    const d = window.__deepcore;
    ['deep', 'deep', 'treasure', 'deep', 'deep'].forEach((m, c) => d.test.setCell(3, c, m));
    d.test.setCell(7, 7, 'deep');
    d.test.setScore(d.G.board.def.starAt[2] - 1);
  });
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 3, 5));
  await page.waitForTimeout(2600);
  const look = () => page.evaluate(() => ({ open: !document.getElementById('specialRevealOverlay').hidden, results: document.getElementById('resultDialog').open, tip: !document.getElementById('toast').hidden && !document.getElementById('specialRevealOverlay').hidden, loot: Object.values(window.__deepcore.G.board.hand).reduce((a, b) => a + b, 0) > 0 }));
  assert.deepEqual(await look(), { open: true, results: false, tip: false, loot: true }, 'The chest must wait with nothing over it, and its loot already saved');
  await page.tapOn('#srStage');
  await page.waitForSelector('#resultDialog[open]');
  assert.deepEqual(await look(), { open: false, results: true, tip: false, loot: true });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test('A charged Rotate that would make a piece fit holds off the cave-in', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['#', '#/#/#', '#/#/#'] });
  const s = await page.evaluate(() => {
    const d = window.__deepcore;
    const g = d.G.board.grid;
    // Full board except one single gap (0,0) and one flat three-wide gap in row 4; no line can complete.
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) g[r][c] = 'deep';
    g[0][0] = null; g[4][2] = null; g[4][3] = null; g[4][4] = null;
    for (let i = 0; i < 8; i++) if (i !== 0 && i !== 4) g[i][(i * 3 + 5) % 8] = null;
    g[0][6] = null;
    d.test.setNext({ ...d.G.board.pieces[1] });
    d.test.setRotateReady();
    d.test.place(0, 0, 0);
    return { over: d.G.board.over, fits: d.G.board.pieces.length };
  });
  assert.equal(s.over, false, 'Rotate can still save this board');
  const turned = await page.evaluate(() => window.__deepcore.test.rotate(1));
  assert.equal(turned, true);
  await ctx.close();
});

for (const mid of ['nothing', 'a drag', 'an open card']) {
  await test(`Turning to landscape and back (during ${mid}) leaves every touch on target`, async () => {
    const { ctx, page } = await open(393, 852);
    await setSize(page, 393, 852);
    await setBoard(page, { belt: ['drill', null, null] });
    await page.waitForTimeout(200);
    const before = await page.center('#boardCanvas');
    if (mid === 'a drag') {
      const t = await page.center('.tray-slot[data-slot="0"]');
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: t.x, y: t.y }] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 400 }] });
    }
    if (mid === 'an open card') await page.tapOn('#cartBar');
    await setSize(page, 852, 393);
    await page.waitForTimeout(250);
    // What iOS does: the page is left scrolled by the landscape offset
    const scrolled = await page.evaluate(() => { document.body.scrollTop = 80; window.scrollTo(0, 80); return !document.getElementById('rotateOverlay').hidden; });
    assert.equal(scrolled, true, 'Landscape phones see the turn-upright card');
    if (mid === 'a drag') await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await setSize(page, 393, 852);
    await page.waitForTimeout(1500);
    const after = await page.center('#boardCanvas');
    assert.deepEqual(after, before, 'The board must return to exactly where it was');
    const s = await page.evaluate(() => ({ y: window.scrollY + document.body.scrollTop + document.documentElement.scrollTop, fixed: [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && !e.closest('dialog')).length, dragging: window.__deepcore.test.drag.isDragging() }));
    assert.deepEqual(s, { y: 0, fixed: 0, dragging: false });
    await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 5, 2));
    const cells = await page.evaluate(() => [2, 3, 4].map((c) => !!window.__deepcore.G.board.grid[5][c]));
    assert.deepEqual(cells, [true, true, true], 'The piece must land where the finger let go');
    await page.evaluate(() => {
      window.__taps = [];
      const note = (e) => window.__taps.push(`${e.type}@${Math.round(performance.now())} on ${e.target.id || e.target.className || e.target.nodeName}`);
      ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click'].forEach((t) => window.addEventListener(t, note, true));
      document.getElementById('pauseDialog').addEventListener('close', note);
    });
    await page.tapOn('#pauseBtn');
    const opened = () => page.evaluate(() => document.getElementById('pauseDialog').open);
    const atOnce = await opened();
    if (!atOnce) await page.waitForTimeout(800);
    assert.ok(atOnce, `Pause must open on a tap. Open 0.8 s later: ${await opened()}. Events: ${await page.evaluate(() => window.__taps.join(', '))}. Chrome: ${await page.evaluate(() => navigator.userAgent)}`);
    await ctx.close();
  });
}

await test('First move: only the glowing gap accepts the piece', async () => {
  const { ctx, page } = await open(393, 852);
  await page.tapOn('#homePlayBtn');
  await page.waitForTimeout(200);
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 6, 4));
  assert.equal(await page.evaluate(() => window.__deepcore.G.board.moves), 0, 'A stray drop must not count');
  await page.waitForTimeout(250);
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 3.4, 2.5));
  const s = await page.evaluate(() => ({ moves: window.__deepcore.G.board.moves, done: window.__deepcore.G.life.warmupDone, haul: window.__deepcore.G.board.hand.bone }));
  assert.deepEqual([s.moves, s.done], [1, true]);
  assert.ok(s.haul >= 1);
  await ctx.close();
});

await test('A damaged save comes back from the last good copy, and the player is told', async () => {
  const { ctx, page } = await open(393, 852, () => {
    const d = window.__deepcore;
    d.G.bank = { coal: 77 };
    d.test.markDone([0, 1, 2]);
    d.test.setSettings({});
    localStorage.setItem('deepcore-agy-profile', JSON.stringify({ bank: { coal: 77 }, belt: [null, null, null], fragments: 1, potions: {} }));
  });
  assert.equal(await page.evaluate(() => window.__deepcore.G.bank.coal), 77);
  await page.evaluate(() => {
    // Leave the page without its closing save, as a crash would
    window.addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true);
    Storage.prototype.setItem.call(localStorage, 'deepcore-agy-run', '{"v":3,"seed":"x","done":[0,1');
  });
  await page.again();
  const s = await page.evaluate(() => ({ done: window.__deepcore.G.run.done, coal: window.__deepcore.G.bank.coal, told: document.getElementById('askDialog').open, title: document.getElementById('askTitle').textContent, raw: localStorage.getItem('deepcore-agy-run-damaged') }));
  assert.deepEqual(s.done, [0, 1, 2]);
  assert.equal(s.coal, 77);
  assert.ok(s.told && /recovered/i.test(s.title), s.title);
  assert.ok(s.raw?.startsWith('{"v":3'), 'The unreadable text is kept');
  await ctx.close();
});

await test('When the device refuses to save, the player is told once', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page);
  const s = await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    window.__deepcore.test.place(0, 0, 0);
    const first = document.getElementById('askDialog').open;
    document.getElementById('askYesBtn').click();
    window.__deepcore.test.place(1, 4, 4);
    return { first, again: document.getElementById('askDialog').open, moves: window.__deepcore.G.board.moves };
  });
  assert.deepEqual(s, { first: true, again: false, moves: 2 });
  await ctx.close();
});

await test('Closing the app on the cave-in card keeps the Lucky Dodge offer', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['#', '###/###/###', '###/###/###'] });
  const over = await page.evaluate(() => {
    const d = window.__deepcore;
    const g = d.G.board.grid;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) g[r][c] = (r + c) % 2 ? 'deep' : null;
    d.G.board.hand = { coal: 6 };
    d.test.setNext({ ...d.G.board.pieces[1] });
    d.test.place(0, 0, 0);
    return d.G.board.over;
  });
  assert.equal(over, true);
  await page.again();
  await page.tapOn('#homeContinueBtn');
  await page.waitForTimeout(150);
  const s = await page.evaluate(() => ({ card: !document.getElementById('caveInOverlay').hidden, dodge: !document.getElementById('luckyDodgeBtn').hidden, note: document.getElementById('caveInNote').textContent }));
  assert.ok(s.card && s.dodge, 'Cave-in card and Lucky Dodge must return');
  assert.ok(s.note.includes('6 Coal'), `The card must name the real loss: ${s.note}`);
  await page.tapOn('#luckyDodgeBtn');
  assert.deepEqual(await page.evaluate(() => [window.__deepcore.G.board.over, window.__deepcore.G.board.hand.coal]), [false, 3]);
  await ctx.close();
});

await browser.close();
server?.close();
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
