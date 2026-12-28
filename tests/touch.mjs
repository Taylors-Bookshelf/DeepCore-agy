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

// Every test opens its own page, so they can be shared out: SHARD=1/3 runs every third one. ONLY=word runs those with the word in their name
const { ONLY = '', SHARD = '1/1' } = process.env;
const [part, parts] = SHARD.split('/').map(Number);
let count = 0;

async function test(name, fn) {
  if (!name.includes(ONLY) || count++ % parts !== part - 1) return;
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
  page.touchAt = (type, x, y) => touch(type, type === 'touchEnd' ? [] : [{ x, y }]);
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
  assert.deepEqual(turned, { cost: 0 }, 'A charged turn is free');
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

const later = (ms) => new Promise((r) => setTimeout(r, ms));

await test('Rotate can be paid for in points, never with points that earned a star', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['#/#/#', '#', '#'] });
  const poor = await page.evaluate(() => { const d = window.__deepcore; d.test.setScore(d.G.board.def.starAt[0] + 100); return d.test.rotate(0); });
  assert.equal(poor, false, '100 points past a star cannot pay 150');
  const start = await page.evaluate(() => { const d = window.__deepcore; d.G.board.rerollCharge = 3; d.test.setScore(d.G.board.def.starAt[0] + 200); return d.G.board.score; });
  await later(400);
  await page.tapOn('[data-rotate-slot="0"]');
  assert.equal(await page.evaluate(() => window.__deepcore.G.board.score), start, 'One tap only asks');
  await page.tapOn('.board-card .bc-act');
  const s = await page.evaluate(() => { const b = window.__deepcore.G.board; return [b.score, b.pieces[0].w, b.pieces[0].h, b.rerollCharge]; });
  assert.deepEqual(s, [start - 150, 3, 1, 3], 'Paying turns the piece and keeps the charge');
  await ctx.close();
});

await test('A hint waits 15 seconds, costs 100 points once, and no coal', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page);
  await page.evaluate(() => { const d = window.__deepcore; d.G.board.hand = { coal: 4 }; d.test.setScore(600); d.test.syncUI(); });
  await later(300);
  assert.match(await page.evaluate(() => document.getElementById('hintWait').textContent), /^1[2-5]$/);
  await page.tapOn('#hintBtn');
  assert.equal(await page.evaluate(() => window.__deepcore.G.board.score), 600, 'No hint before its time');
  await page.evaluate(() => { const d = window.__deepcore; d.G.board.hintFrom -= 15000; d.test.syncUI(); });
  for (let i = 0; i < 2; i++) {
    await page.tapOn('#hintBtn');
    if (!i) await page.tapOn('.board-card .bc-act');
    await later(150);
    const s = await page.evaluate(() => { const b = window.__deepcore.G.board; return [b.score, b.hand.coal, !!document.querySelector('.tray-slot.hint')]; });
    assert.deepEqual(s, [500, 4, true], i ? 'Seeing the same hint again is free' : 'The hint costs 100 points');
  }
  await ctx.close();
});

await test('Sticky Fingers: a chunk dragged by finger lands, finishes a line, and uses the bag once', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { belt: ['puffs', null, null] });
  await page.evaluate(() => { const d = window.__deepcore; for (let c = 0; c < 7; c++) d.test.setCell(4, c, 'deep'); d.test.setCell(2, 7, 'copper'); });
  const at = async (r, c) => page.evaluate(([y, x]) => { const q = document.getElementById('boardCanvas').getBoundingClientRect(); return [q.left + (x + 0.5) * q.width / 8, q.top + (y + 0.5) * q.height / 8]; }, [r, c]);
  await page.dragTo('.belt-pouch[data-mat="puffs"]', ...await at(3, 3));
  await later(200);
  assert.ok(await page.evaluate(() => window.__deepcore.test.chunks()?.length > 1), 'The board must come apart in chunks');
  const [x, y] = await at(2, 7), lift = await page.evaluate(() => window.__deepcore.test.chunks().find((k) => k.r0 === 2 && k.c0 === 7).cells.length);
  assert.equal(lift, 1);
  // The chunk rides above the finger, so aim by where it is drawn
  await page.touchAt('touchStart', x, y);
  await page.touchAt('touchMove', x, y + 12);
  await later(300);
  const g = await page.center('#ghostCanvas'), [tx, ty] = await at(4, 7);
  for (let i = 1; i <= 8; i++) { await page.touchAt('touchMove', x + (tx - g.x) * i / 8, y + 12 + (ty - g.y) * i / 8); await later(25); }
  await later(250);
  const g2 = await page.center('#ghostCanvas');
  await page.touchAt('touchMove', x + (tx - g.x) + (tx - g2.x), y + 12 + (ty - g.y) + (ty - g2.y));
  await later(200);
  await page.touchAt('touchEnd');
  await later(900);
  const s = await page.evaluate(() => { const { board: b, belt } = window.__deepcore.G; return { row: b.grid[4].filter(Boolean).length, from: b.grid[2][7], bag: belt[0], copper: b.hand.copper, scored: b.score > 0, moves: b.moves, open: !!window.__deepcore.test.chunks() }; });
  assert.deepEqual(s, { row: 0, from: null, bag: null, copper: 1, scored: true, moves: 0, open: false });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test('A fossil takes three taps, and its piece joins the skeleton even before that', async () => {
  const { ctx, page } = await open(393, 852);
  await setBoard(page, { pieces: ['###', '#', '#'] });
  await page.evaluate(() => { const d = window.__deepcore; ['deep', 'deep', 'fossil', 'deep', 'deep'].forEach((m, c) => d.test.setCell(3, c, m)); d.test.setCell(7, 7, 'deep'); });
  await page.dragTo('.tray-slot[data-slot="0"]', ...await dropPoint(page, 0, 3, 5));
  await later(1500);
  const look = () => page.evaluate(() => ({ open: !document.getElementById('specialRevealOverlay').hidden, found: Object.values(window.__deepcore.G.life.fossils).flat().reduce((a, b) => a + b, 0), freed: !!document.querySelector('.sr-stage.freed') }));
  assert.deepEqual(await look(), { open: true, found: 1, freed: false });
  await page.tapOn('#srStage'); await page.tapOn('#srStage');
  assert.deepEqual(await look(), { open: true, found: 1, freed: false }, 'Two taps are not enough');
  await page.tapOn('#srStage');
  assert.equal((await look()).freed, true);
  await later(2600);
  assert.equal((await look()).open, false);
  await page.again();
  assert.equal((await look()).found, 1, 'The piece is saved');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

// Plays the open daily dig to its end with the best-looking moves
const digAll = (page) => page.evaluate(async () => {
  const { bitOf, rankMoves, SHAPES } = await import('/src/core.js'), d = window.__deepcore;
  for (let i = 0; i < 40 && d.G.board && !d.G.board.reached; i++) {
    let lo = 0, hi = 0;
    d.G.board.grid.forEach((row, r) => row.forEach((m, c) => { if (m) { const [a, b] = bitOf(r, c); lo |= a; hi |= b; } }));
    const b = d.G.board, m = rankMoves(lo >>> 0, hi >>> 0, b.pieces.map((p) => p && SHAPES[p.sid]), b.nextPiece && SHAPES[b.nextPiece.sid])[0];
    d.test.place(m.i, m.pl.r0, m.pl.c0);
    await new Promise((r) => setTimeout(r, 15));
  }
  return { score: d.G.board.score, moves: d.G.board.moves };
});

await test('The daily dig: 30 pieces, saved half way, first try counts, streak and chest on day three', async () => {
  const { ctx, page } = await open(393, 852);
  await page.evaluate(() => {
    const d = window.__deepcore, today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    d.G.life.warmupDone = true;
    d.G.life.daily.streak = { cur: 2, best: 2, last: new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10) };
    d.test.setSettings({ reduce: true }); d.test.startBoard(2); d.G.board.hand = { bone: 1 }; d.test.setScore(77); d.test.openHome();
  });
  const camp = await page.evaluate(() => localStorage.getItem('deepcore-agy-board'));
  await page.tapOn('#homeDailyBtn');
  await page.tapOn('#dayMainBtn');
  const first = await page.evaluate(() => { const b = window.__deepcore.G.board; const p = b.pieces.findIndex((q) => q); for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b.moves === 0) window.__deepcore.test.place(p, r, c); return [b.moves, b.score, JSON.stringify(b.grid)]; });
  assert.equal(first[0], 1);
  await page.again();
  assert.equal(await page.evaluate(() => document.getElementById('homeDailyNote').textContent), 'Half way');
  await page.tapOn('#homeDailyBtn');
  await page.tapOn('#dayMainBtn');
  assert.deepEqual(await page.evaluate(() => { const b = window.__deepcore.G.board; return [b.moves, b.score, JSON.stringify(b.grid)]; }), first, 'A dig left half way must come back as it was');
  await digAll(page);
  await later(1200);
  await page.tapOn('#chestStage');
  await later(700);
  assert.match(await page.evaluate(() => document.getElementById('chestSay').textContent), /^\+\d+ (Coal|Copper|Iron|Gold|Ruby|Emerald)$/, 'Day three is a small chest');
  await page.tapOn('#chestSay');
  await page.waitForSelector('#dailyDialog[open]');
  const s = await page.evaluate(() => { const { life, bank } = window.__deepcore.G; const [res] = Object.values(life.daily.results); return { streak: life.daily.streak.cur, score: res.score, ore: Object.values(bank).reduce((a, b) => a + b, 0) > 0, camp: localStorage.getItem('deepcore-agy-board'), half: localStorage.getItem('deepcore-agy-daily') }; });
  assert.deepEqual([s.streak, s.ore, s.half], [3, true, null]);
  assert.equal(s.camp, camp, 'The board left on the map must not change');
  await page.tapOn('#dayAgainBtn');
  await later(200);
  const again = await page.evaluate(() => [window.__deepcore.G.board.daily.practice, JSON.stringify(window.__deepcore.G.bank)]);
  await digAll(page);
  await page.waitForSelector('#dailyDialog[open]');
  assert.deepEqual(await page.evaluate(() => [true, JSON.stringify(window.__deepcore.G.bank)]), again, 'Practice earns nothing');
  assert.equal(await page.evaluate(() => Object.values(window.__deepcore.G.life.daily.results)[0].score), s.score, 'Practice leaves the score alone');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test('Every day gives everyone the same dig, and challenge links are checked before use', async () => {
  const D = await import('../src/daily.js');
  const { ctx, page } = await open(393, 852);
  const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 11, 28) + i * 864e5).toISOString().slice(0, 10));
  const here = days.map((d) => JSON.stringify(D.dailyPlan(d)));
  const there = await page.evaluate(async (list) => { const M = await import('/src/daily.js'); return list.map((d) => JSON.stringify(M.dailyPlan(d))); }, days);
  assert.deepEqual(there, here, 'The browser and this machine must agree on every day');
  assert.equal(new Set(here.map((p) => JSON.stringify(JSON.parse(p).pieces))).size, days.length, 'No two days alike');
  // One ore a day, Monday to Sunday, and nothing else in the pieces
  assert.deepEqual(days.slice(0, 7).map((d) => D.dailyPlan(d).ore), ['coal', 'copper', 'iron', 'gold', 'ruby', 'emerald', 'diamond']);
  for (const d of days) { const p = D.dailyPlan(d), all = p.pieces.flatMap((q) => q.mats); assert.deepEqual([[...new Set(all)].sort(), all.filter((m) => m === p.ore).length, all.length + p.rock.length], [[p.ore, 'rock'].sort(), p.oreN, p.blocks], d); }
  assert.deepEqual([0, 2, 3, 6, 7, 10, 11, 15, 16, 20, 21, 90].map((n) => D.dailyDef(days[0], n).rock), ['stone', 'stone', 'deep', 'deep', 'granite', 'granite', 'obsidian', 'obsidian', 'ember', 'ember', 'crust', 'crust'], 'The rock follows the streak');
  // Recorded so that a later change cannot quietly give people different digs on the same day
  const { hashStr } = await import('../src/data.js');
  assert.equal(hashStr(here.join()), 3012268982, 'The daily digs changed. If that is meant, players on old and new versions will not match that day');
  for (const [hash, want] of [
    ['#dig=2026-12-28.830', { day: '2026-12-28', score: 830 }], ['#dig=2026-12-28.1000', { day: '2026-12-28', score: 1000 }], ['#dig=2026-12-29.830', null], ['#dig=2026-02-31.10', null],
    ['#dig=2026-12-28.1001', null], ['#dig=2026-12-28.<b>', null], ['#dig=2020-01-01.5', null], ['', null],
  ]) assert.deepEqual(D.readChallenge(hash, '2026-12-28'), want, hash);
  const text = D.dailyShareText({ day: '2026-12-28', score: 841, stars: 2, streak: 3, url: 'https://example.test/' });
  assert.deepEqual(D.readChallenge(new URL(text.split('\n').pop()).hash, '2026-12-28'), { day: '2026-12-28', score: 841 }, 'A shared link must open');
  // A brand-new player can follow a link straight to the dig
  await page.evaluate(() => { location.hash = `#dig=${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })}.734`; });
  await page.waitForSelector('#dailyDialog[open]');
  assert.deepEqual(await page.evaluate(() => [document.getElementById('dayRival').textContent, location.hash]), ['Your friend dug 734. Beat it!', '']);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test('Every daily dig has a perfect 1,000, and the real game agrees', async () => {
  const { readFileSync } = await import('node:fs'), D = await import('../src/daily.js'), { DIG_SALTS } = await import('../src/digs.js'), { applyMove } = await import('../src/core.js');
  const proofs = readFileSync(new URL('./digs.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => l.match(/../g).map((m) => parseInt(m, 36)));
  assert.equal(proofs.length, D.DIG_COUNT);
  proofs.forEach((moves, slot) => {
    const dig = D.layDig(slot, parseInt(DIG_SALTS.slice(slot * 2, slot * 2 + 2), 36)), tray = dig.shapes.slice(0, 3);
    let [lo, hi] = D.bitsOf(dig.rock);
    assert.equal(moves.length, D.DAILY_PIECES);
    moves.forEach((m, i) => {
      const pl = tray[m >> 6].pl.find((q) => q.r0 === ((m >> 3) & 7) && q.c0 === (m & 7));
      assert.ok(pl && !(lo & pl.lo) && !(hi & pl.hi), `Dig ${slot}, move ${i + 1} does not fit`);
      [lo, hi] = applyMove(lo, hi, pl.lo, pl.hi);
      tray[m >> 6] = dig.shapes[i + 3] || null;
    });
    assert.deepEqual([lo, hi], [0, 0], `Dig ${slot} is not cleared to the last block`);
  });
  const { ctx, page } = await open(393, 852);
  for (const day of ['2026-12-28', '2027-01-03']) {
    const got = await page.evaluate(([d, moves]) => {
      const t = window.__deepcore;
      t.test.setSettings({ reduce: true });
      t.test.startDaily(d, { practice: true });
      for (const m of moves) t.test.place(m >> 6, (m >> 3) & 7, m & 7);
      return [t.G.board.score, t.G.board.daily.cleared, t.G.board.reached];
    }, [day, proofs[D.dailyPlan(day).slot]]);
    assert.deepEqual(got, [1000, D.dailyPlan(day).blocks, true], day);
  }
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await test('Streak chests come on the right days, with the right things in them', async () => {
  const R = await import('../src/rewards.js');
  assert.deepEqual(Array.from({ length: 60 }, (_, i) => i + 1).filter((d) => R.rungFor(d)), [3, 7, 14, 20, 30, 40, 50, 60]);
  assert.deepEqual([0, 3, 13, 14, 20, 34].map((n) => R.nextRung(n).day), [3, 7, 14, 20, 30, 40]);
  assert.deepEqual([3, 7, 14, 20, 30].map((d) => [R.rungFor(d).chest, !!R.rungFor(d).gear]), [['small', false], ['miner', false], ['deep', false], ['deep', true], ['deep', true]]);
  const odds = {};
  for (const kind of Object.keys(R.CHESTS)) { odds[kind] = {}; for (let i = 0; i < 20000; i++) { const { k, n } = R.openChest(kind); assert.ok(n >= 1 && Number.isInteger(n)); odds[kind][k] = (odds[kind][k] || 0) + 1 / 20000; } }
  const share = (kind, keys) => keys.reduce((a, k) => a + (odds[kind][k] || 0), 0);
  assert.equal(Object.values(odds).some((o) => o.wood || o.bone), false, 'Never branches or bone');
  assert.ok(share('small', ['coal', 'copper', 'iron']) > 0.9);
  assert.ok(share('miner', ['gold', 'ruby', 'emerald', 'diamond']) > 0.75);
  assert.equal(share('deep', ['coal', 'copper', 'iron', 'gold']), 0, 'A deep chest never holds everyday ore');
  assert.equal(R.GIFTS.length, 8);
  assert.equal(R.GIFTS.some((g) => g.m === 'puffs'), false, 'The free bag is no gift');
});

await test('A finished skeleton: a notice at home, one chest, then its page. A full belt gets the makings instead', async () => {
  const { ctx, page } = await open(393, 852);
  await page.evaluate(() => {
    const { G, test: t } = window.__deepcore;
    G.life.warmupDone = true; G.life.fossils = { trilo: [1, 2, 1], rex: [1, 0, 0, 0, 0] }; G.belt = ['drill', null, null]; G.bank = {};
    t.setSettings({ reduce: true }); t.openHome();
  });
  assert.equal(await page.evaluate(() => document.getElementById('homeFossilNote').textContent), 'Reward!');
  await page.tapOn('#homeFossilBtn');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#fossilBody .slab')].map((e) => [e.dataset.open, e.disabled]));
  assert.deepEqual([rows.length, rows[0], rows.filter(([, off]) => off).length], [8, ['trilo', false], 6], 'The one with a reward comes first, and those not begun cannot be opened');
  await page.evaluate(() => { Math.random = () => 0.999; }); // the last rung: a deep chest and an item
  await page.tapOn('[data-open="trilo"]');
  await later(100);
  await page.tapOn('#chestStage');
  await later(700);
  const { RECIPES } = await import('../src/data.js'), last = RECIPES.filter((q) => Object.keys(q.cost).length).pop();
  const got = await page.evaluate(() => { const { bank, belt } = window.__deepcore.G; return { bank, belt }; });
  assert.deepEqual(got, { bank: { ...last.cost, prismore: 3 }, belt: ['drill', null, null] });
  await page.tapOn('#chestSay');
  assert.deepEqual(await page.evaluate(() => [document.getElementById('fossilTitle').textContent, document.querySelectorAll('.fossil-facts dt').length]), ['Trilobite', 3]);
  await page.tapOn('#fossilBackBtn');
  await page.tapOn('[data-open="trilo"]');
  assert.deepEqual(await page.evaluate(() => [document.getElementById('chestDialog').open, window.__deepcore.G.bank]), [false, got.bank], 'It pays once');
  await page.tapOn('#fossilCloseBtn');
  assert.equal(await page.evaluate(() => document.getElementById('homeFossilNote').textContent), '');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await browser.close();
server?.close();
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
