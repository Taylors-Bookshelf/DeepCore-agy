// The Daily puzzles screen: a tile for each, the puzzle itself, and the card before and after it.
// The rules of each puzzle live in src/games/. Nothing found in one goes to camp; its streak earns chests.
import { PUZZLES, ahead, puzzleById, puzzleShareText, readPuzzle } from '../puzzles.js';
import { G, finishPuzzle, puzzleResult, puzzleStreak, setPuzzleRival, todayKey } from '../state.js';
import { dayLabel } from '../daily.js';
import { LADDER, nextRung } from '../rewards.js';
import { SND, buzz } from '../audio.js';
import { analytics } from '../analytics.js';
import { pic } from './render.js';
import { picUrl } from './px/engine.js';
import { paintPuzzleRoom } from './px/puzzles.js';
import { paintResultStars } from './px/cards.js';
import { paintFlame } from './px/board.js';
import { fitCanvas, put, readView, setUnit } from './px/view.js';
import { redress } from './px/skins.js';
import { clearToast, showToast } from './onboarding.js';

const FIELD_W = 272, FIELD_H = 400, SHORT = ['Ore', 'Gold or gems', 'Heap of gems', 'Gems and an item'];
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

export function createPuzzleController(nav) {
  const el = (id) => document.getElementById(id), screen = el('screenPuzzles'), stage = el('pzStage'), field = el('pzField'), dlg = el('puzzleDialog');
  let z = null, puzzle = null, day = '', play = null, live = false, counts = false, state = 'tiles', loop = 0, last = 0, held = null, ending = 0, turn = 0;

  // ---- Where everything goes ----
  // The puzzle keeps the size it was painted at. If the window changes under it, it is only shown bigger or smaller
  function measure(fresh) {
    const v = readView();
    if (fresh || !z) {
      const u = Math.min(v.u, (v.vh - v.st - v.sb) / 522), W = Math.ceil(v.vw / u - 0.02), H = Math.ceil(v.vh / u - 0.02), top = Math.round(v.st / u) + 6, base = H - Math.max(6, Math.round(v.sb / u));
      const spare = Math.max(0, base - top - 516);
      z = { u, W, H, sign: top, hud: top + 38, y: top + 72 + Math.round(spare * 0.35), x: Math.round((W - FIELD_W) / 2), base };
    }
    const u = Math.min(v.vw / z.W, v.vh / z.H) > z.u * 0.98 ? z.u : Math.min(v.vw / z.W, v.vh / z.H);
    if (stage.dataset.u !== String(u)) { setUnit(stage, u); redress(); }
    put(stage, 1, Math.round((v.vw - z.W * u) / 2), 0, z.W * u, z.H * u);
    const side = Math.round((z.W - 283) / 2);
    put(el('pzTop'), u, side, z.sign, 283);
    put(el('pzHud'), u, side, z.hud, 283, 30);
    put(el('pzTools'), u, side, Math.min(z.base - 42, z.y + FIELD_H + 6), 283);
    fitCanvas(field, u);
    return u;
  }

  // ---- The tiles ----
  const shots = new Map();
  function tiles() {
    stop();
    state = 'tiles'; puzzle = null; play = null; day = todayKey();
    const u = measure(true), scene = el('pzScene'), art = paintPuzzleRoom(z.W, z.H, z.sign);
    scene.width = art.width; scene.height = art.height;
    scene.getContext('2d').drawImage(art, 0, 0);
    fitCanvas(scene, u);
    show(false);
    el('pzTitle').textContent = 'Daily puzzles';
    el('pzDay').textContent = dayLabel(day, { weekday: 'long', month: 'long', day: 'numeric' });
    const wide = z.W > 520, room = z.base - z.sign - 48;
    const list = el('pzTiles');
    list.classList.toggle('in-row', wide);
    list.innerHTML = PUZZLES.map((g) => {
      const got = puzzleResult(g.id, day), n = puzzleStreak(g.id), next = nextRung(n).day - n;
      return `<button type="button" class="pz-tile" data-id="${g.id}" data-skin="panel">
        <span class="pz-shot" data-skin="well"><canvas class="px" width="114" height="150" aria-hidden="true"></canvas></span>
        <strong class="sign-t">${g.name}</strong>
        <span class="pz-say">${got ? got.says[0].toUpperCase() + got.says.slice(1) : g.say}</span>
        <span class="pz-foot">${got ? stars(got.stars) : '<b>New</b>'}<span class="pz-run">${n ? `<canvas class="px pz-flame" width="9" height="11" aria-hidden="true"></canvas>${days(n)}` : ''}</span></span>
        <span class="pz-chest">${pic('icon_treasure', 16)}<span>${next === 1 && !got ? 'Chest today' : `Chest in ${days(next)}`}</span></span>
      </button>`;
    }).join('') + '<p class="pz-note" data-skin="sign">New every day, and the same for everyone. The first go you finish is the one that counts.</p>';
    list.querySelectorAll('.pz-flame').forEach((cv) => paintFlame(cv, true));
    const w = wide ? Math.min(z.W - 24, 4 * 150) : 283;
    list.style.maxHeight = '';
    put(list, z.u, Math.round((z.W - w) / 2), 0, w);
    // The pictures give way until everything fits
    const over = Math.ceil(list.offsetHeight / z.u - room), h = Math.max(40, 150 - (over > 0 ? Math.ceil(over / (wide ? 1 : 2)) + 1 : 0));
    list.querySelectorAll('.pz-shot .px').forEach((cv) => { if (!cv.matches('.skin')) cv.height = h; });
    const t = z.sign + 46 + (wide ? Math.max(0, Math.round((room - list.offsetHeight / z.u) * 0.4)) : 0);
    put(list, z.u, Math.round((z.W - w) / 2), t, w);
    list.style.maxHeight = `${(z.base - t + 2) * z.u}px`;
    drawShots(day);
  }
  const stars = (n) => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => pic('hud_star', 16).replace('class="', `class="${i < n ? '' : 'unlit '}`)).join('')}</span>`;

  // Each tile shows today's own puzzle. One at a time, so the screen never stalls
  async function drawShots(k) {
    const mine = ++turn;
    for (const g of PUZZLES) {
      const id = `${g.id}/${k}`;
      if (!shots.has(id)) {
        await new Promise((r) => setTimeout(r, 30));
        if (mine !== turn) return;
        const cv = document.createElement('canvas'), c = cv.getContext('2d');
        cv.width = FIELD_W; cv.height = FIELD_H;
        c.imageSmoothingEnabled = false;
        const quiet = { hud() {}, snd() {}, tools() {}, end() {}, still: true }, p = g.start(k, quiet, { W: FIELD_W, H: FIELD_H, x: 0, y: 0, sign: -60 });
        const view = p.preview?.() || g.view;
        p.frame(c, 0);
        if (shots.size > 7) shots.clear();
        shots.set(id, [cv, view]);
      }
      const cv = el('pzTiles').querySelector(`[data-id="${g.id}"] .pz-shot canvas.px`);
      if (!cv) return;
      const [shot, [x, y]] = shots.get(id), c = cv.getContext('2d'), w = cv.width, h = cv.height;
      c.imageSmoothingEnabled = false;
      c.drawImage(shot, Math.max(0, Math.min(FIELD_W - w, Math.round(x - w / 2))), Math.max(0, Math.round(y - h / 2)), w, h, 0, 0, w, h);
    }
  }

  // ---- Playing ----
  function show(playing) {
    el('pzScene').hidden = playing; el('pzTiles').hidden = playing;
    field.hidden = !playing; el('pzHud').hidden = !playing; el('pzTools').hidden = !playing;
    el('pzPauseBtn').hidden = !playing;
  }
  // Built once and then only updated, so a press is never lost to a rebuilt button
  const art = (a) => (!a ? '' : typeof a === 'string' ? picUrl(a, 20) : (a.__url ||= a.toDataURL()));
  function hud(list) {
    const box = el('pzHud');
    if (box.children.length - (box.querySelector(':scope > .skin') ? 1 : 0) !== list.length || box.dataset.for !== puzzle.id) {
      box.dataset.for = puzzle.id;
      box.querySelectorAll('.pz-cell').forEach((c) => c.remove());
      box.insertAdjacentHTML('beforeend', list.map(([a, , , frac]) => `<span class="pz-cell">${a ? `<img src="${art(a)}" alt="" class="pix p20">` : ''}${frac === undefined ? '<b></b>' : ''}<span></span>${frac === undefined ? '' : '<span class="bar"><i></i></span>'}</span>`).join(''));
    }
    [...box.querySelectorAll('.pz-cell')].forEach((c, i) => {
      const [, v, name, frac] = list[i], b = c.querySelector('b'), s = c.querySelector('span'), f = c.querySelector('.bar i');
      if (b && b.textContent !== String(v)) b.textContent = v;
      if (s.textContent !== name) s.textContent = name;
      if (f) { const w = `${Math.round(frac * 25) * 4}%`; if (f.style.width !== w) f.style.width = w; c.classList.toggle('low', frac < 0.25); }
    });
  }
  let acts = [];
  function tools(list) {
    const box = el('pzTools');
    acts = list;
    if (box.children.length !== list.length || box.dataset.for !== puzzle.id) {
      box.dataset.for = puzzle.id;
      box.innerHTML = list.map((t, i) => `<button type="button" class="px-btn btn-md" data-i="${i}">${t.art ? `<img src="${art(t.art)}" alt="" class="pix p20">` : ''}<span></span><b></b></button>`).join('');
    }
    list.forEach((t, i) => {
      const b = box.children[i], name = b.querySelector('span'), cost = b.querySelector('b');
      if (name.textContent !== t.name) name.textContent = t.name;
      if (cost.textContent !== String(t.cost ?? '')) cost.textContent = t.cost ?? '';
      b.classList.toggle('dim', !!t.off); b.classList.toggle('active', !!t.on);
      if (t.on !== undefined) b.setAttribute('aria-pressed', String(!!t.on));
      if (t.off) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    });
  }
  const api = {
    hud, tools,
    snd(k, ...a) { SND[k]?.(...a); if (k === 'blastBoom' || k === 'lost') buzz(30); },
    get still() { return !!G.settings.reduce; },
    // It is over, but the last sparks still fly for a moment
    end(out, wait = 600) { if (ending) return; ending = setTimeout(() => { ending = 0; finish(out); }, G.settings.reduce ? 300 : wait); },
  };
  const ctx = field.getContext('2d');
  function draw(dt) { ctx.imageSmoothingEnabled = false; play.frame(ctx, dt); }
  function tick(now) {
    loop = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (play) draw(dt);
  }
  function stop() { live = false; held = null; cancelAnimationFrame(loop); loop = 0; clearTimeout(ending); ending = 0; }
  function go() {
    live = true; last = performance.now();
    if (!loop) loop = requestAnimationFrame(tick);
  }
  // Lay the puzzle out behind its card
  function set() {
    stop();
    measure(true);
    field.width = z.W; field.height = z.H;
    fitCanvas(field, z.u);
    show(true);
    el('pzTitle').textContent = puzzle.name;
    el('pzDay').textContent = dayLabel(day);
    el('pzHud').dataset.for = ''; el('pzTools').dataset.for = '';
    el('pzTools').innerHTML = '';
    play = puzzle.start(day, api, z);
    draw(0);
  }

  // ---- The card ----
  function goals(got) {
    return puzzle.goals(day).map((g, i) => `<li class="${got > i ? 'got' : ''}">${g}</li>`).join('');
  }
  function streakBox(done) {
    const n = puzzleStreak(puzzle.id), next = nextRung(n), left = next.day - n;
    el('pzStreak').textContent = n ? `${days(n)} in a row${done ? '' : '. Play today to keep it'}` : 'Play every day for chests';
    el('pzRungs').innerHTML = LADDER.map((r, i) => {
      const end = i === LADDER.length - 1, at = end && next.day > r.day ? next.day : r.day, got = n >= at;
      return `<li class="${got ? 'got' : at === next.day ? 'next' : ''}">${pic(got ? 'icon_treasure_open' : 'icon_treasure', 25)}<b>Day ${at}</b><span>${SHORT[i]}</span></li>`;
    }).join('');
    el('pzNext').textContent = left === 1 ? (done ? 'Your next chest is tomorrow' : 'There is a chest in it today') : `Next chest in ${days(left)}`;
  }
  // out: the go that has just finished, if one has. paused: half way through one
  function card({ out = null, paused = false } = {}) {
    clearToast();
    const today = day === todayKey(), kept = puzzleResult(puzzle.id, day), shown = out || (paused ? null : kept), rival = G.life.puzzles.rival, vs = rival?.id === puzzle.id && rival.day === day ? rival.score : null;
    const text = (id, s) => { el(id).textContent = s; el(id).hidden = !s; };
    paintResultStars(el('pzStars'), shown ? shown.stars : 0);
    el('pzGoals').innerHTML = goals(shown ? shown.stars : 0);
    el('pzGoals').setAttribute('aria-label', shown ? `${shown.stars} of 3 stars` : 'What each star takes');
    text('pzTag', out ? `${counts ? puzzle.name : 'Practice'} · ${dayLabel(day)}` : dayLabel(day));
    text('pzCardTitle', out ? out.big : paused ? 'Paused' : puzzle.name);
    text('pzRules', out ? out.note : puzzle.rules);
    text('pzMore', out ? (counts || !kept ? '' : `Your score that counts is still ${kept.says}.`) : paused ? '' : kept ? `Your score: ${kept.says}. Another go is only practice.` : puzzle.more);
    const lead = vs == null ? 0 : shown ? ahead(puzzle.id, shown.score, vs) : 0;
    text('pzRival', vs == null ? '' : !shown ? `Your friend's score: ${puzzle.scoreSays(vs)}. Beat it!` : lead > 0 ? 'You beat your friend!' : lead < 0 ? `Your friend is ahead: ${puzzle.scoreSays(vs)}` : 'Level with your friend!');
    el('pzStreakBox').hidden = !today || paused || (!!out && !counts);
    if (!el('pzStreakBox').hidden) streakBox(!!kept);
    const send = !!out && (counts || !today) || (!out && !paused && !!kept);
    el('pzMainBtn').textContent = paused ? 'Keep going' : send ? 'Challenge a friend' : out ? 'Play again' : 'Play';
    el('pzMainBtn').onclick = paused ? () => dlg.close() : send ? () => share(out && (counts || !kept) ? out : kept) : out ? again : begin;
    el('pzAgainBtn').hidden = !(paused || send);
    el('pzAgainBtn').textContent = paused ? 'Start over' : 'Play again';
    el('pzAgainBtn').onclick = again;
    state = paused ? 'paused' : out ? 'over' : 'ready';
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.result-card').focus({ preventScroll: true });
  }
  function begin() {
    counts = day === todayKey() && !puzzleResult(puzzle.id, day);
    state = 'playing';
    dlg.close();
    SND.belt();
    analytics.track('puzzle_start', { id: puzzle.id, day, practice: !counts });
    go();
  }
  function again() { set(); begin(); }
  function pause() {
    if (!live || ending) return;
    cancelAnimationFrame(loop); loop = 0; live = false; held = null;
    card({ paused: true });
  }
  async function finish(out) {
    stop();
    const done = finishPuzzle(puzzle.id, day, { score: out.score, stars: out.stars, says: puzzle.scoreSays(out.score), counts });
    counts = done.counts;
    if (done.reward) await nav.openChest(`${days(done.streak)} in a row!`, done.reward);
    if (!puzzle) return;
    card({ out });
    for (let i = 0; i < out.stars; i++) setTimeout(() => { if (dlg.open) SND.starGain(i + 1); }, 200 + i * 220);
  }
  async function share(shown) {
    const text = puzzleShareText({ id: puzzle.id, day, score: shown.score, stars: shown.stars, streak: day === todayKey() ? puzzleStreak(puzzle.id) : 0, url: location.origin + location.pathname });
    analytics.track('puzzle_share', { id: puzzle.id, day, score: shown.score });
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      el('pzMainBtn').textContent = 'Copied. Paste it to a friend';
    } catch { showToast('This browser would not share or copy the link.'); }
  }

  // ---- Getting in and out ----
  function open(id = '', forDay = todayKey()) {
    clearToast();
    nav.showScreen('puzzles');
    if (!id) { tiles(); analytics.track('puzzles_open', { done: PUZZLES.filter((g) => puzzleResult(g.id, todayKey())).length }); return; }
    turn++;
    puzzle = puzzleById(id); day = forDay;
    set();
    card();
  }
  function followLink() {
    if (!location.hash.startsWith('#puzzle=')) return false;
    const c = readPuzzle(location.hash, todayKey());
    history.replaceState(null, '', location.pathname + location.search);
    if (!c) { showToast('That challenge link is not one we can read.'); return false; }
    const mine = puzzleResult(c.id, c.day);
    if (mine?.score !== c.score) setPuzzleRival(c); // your own link is no challenge
    analytics.track('puzzle_link', { id: c.id, day: c.day });
    if (G.screen === 'board') nav.openHome();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    open(c.id, c.day);
    return true;
  }
  window.addEventListener('hashchange', followLink);

  el('pzTiles').addEventListener('click', (e) => { const id = e.target.closest('.pz-tile')?.dataset.id; if (id) { SND.belt(); open(id); } });
  // Buttons used in play answer the finger as it lifts: a browser may send no click for a tap that comes quickly after a
  // swipe, or for a second finger. Clicks still count from a keyboard or a screen reader. When the click of the same tap
  // does come it is dropped, wherever it lands, so it cannot press something on the card that has just opened
  const downOn = new Map();
  let spent = -1e9;
  const onLift = (box, act) => {
    box.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && e.button === 0) downOn.set(e.pointerId, [b, act]); });
    box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act(b); });
  };
  window.addEventListener('pointerdown', () => { spent = -1e9; }, true);
  window.addEventListener('pointercancel', (e) => downOn.delete(e.pointerId));
  window.addEventListener('pointerup', (e) => {
    const [b, act] = downOn.get(e.pointerId) || [];
    if (!downOn.delete(e.pointerId)) return;
    const r = b.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; // slid off: changed their mind
    spent = performance.now();
    act(b);
  });
  window.addEventListener('click', (e) => {
    if (!e.detail || performance.now() - spent > 700) return;
    spent = -1e9;
    e.preventDefault(); e.stopPropagation();
  }, true);
  onLift(el('pzTools'), (b) => { if (live) acts[b.dataset.i]?.act(); });
  onLift(el('pzPauseBtn'), pause);
  onLift(el('pzBackBtn'), () => { if (state === 'tiles') nav.openHome(); else if (live) pause(); else if (!ending) tiles(); });
  el('pzOutBtn').addEventListener('click', () => { tiles(); dlg.close(); });
  // Closing the card any other way goes on with a paused puzzle, or back to the tiles
  dlg.addEventListener('close', () => {
    if (G.screen !== 'puzzles' || dlg.open) return; // it tells us a moment later, when the next card may be up already
    if (state === 'paused') { state = 'playing'; go(); } else if (state === 'ready' || state === 'over') tiles();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pause(); });
  window.addEventListener('resize', () => { if (G.screen !== 'puzzles') return; if (state === 'tiles') tiles(); else { measure(); if (!live && play) draw(0); } });

  // ---- Fingers and keys ----
  const at = (e) => { const r = field.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * z.W - z.x, ((e.clientY - r.top) / r.height) * z.H - z.y]; };
  field.addEventListener('pointerdown', (e) => {
    if (!live || held) return;
    const [x, y] = at(e);
    held = { id: e.pointerId, x, y, moved: false };
    try { field.setPointerCapture(e.pointerId); } catch {}
    play.down?.(x, y);
  });
  field.addEventListener('pointermove', (e) => {
    if (!live || held?.id !== e.pointerId) return;
    const [x, y] = at(e), dx = x - held.x, dy = y - held.y;
    play.move?.(x, y);
    if (!play.swipe || Math.max(Math.abs(dx), Math.abs(dy)) < 14) return;
    if (held.moved && !puzzle.live) return; // one push for each swipe
    play.swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    Object.assign(held, { x, y, moved: true });
  });
  const lift = (e) => {
    if (held?.id !== e.pointerId) return;
    const { moved } = held;
    held = null;
    if (!live) return;
    play.up?.();
    if (play.tap && !moved && e.type === 'pointerup') play.tap(...at(e));
  };
  field.addEventListener('pointerup', lift);
  field.addEventListener('pointercancel', lift);
  window.addEventListener('keydown', (e) => {
    if (G.screen !== 'puzzles') return;
    if (e.key === 'Escape' && live) { e.preventDefault(); pause(); } else if (ARROWS[e.key] && live && play.key) { e.preventDefault(); play.key(ARROWS[e.key]); }
  });

  return { open, followLink, pause, get play() { return play; }, get z() { return z; }, state: () => ({ state, live, ending: !!ending, id: puzzle?.id || '', day }), begin, shots };
}
