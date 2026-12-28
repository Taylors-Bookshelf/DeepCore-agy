// How big one art pixel is on this screen, and where everything goes on the board screen.
// All positions below are in art pixels; CSS reads the size as --u.

const probe = document.createElement('div');
probe.style.cssText = 'position:absolute;visibility:hidden;width:0;padding:var(--safe-top) 0 var(--safe-bottom)';

export const isWideLayout = () => window.matchMedia('(orientation: landscape) and (min-width: 820px) and (min-height: 560px)').matches;

// The window in CSS pixels, and the art pixel most screens use
export function readView() {
  if (!probe.isConnected) document.body.append(probe);
  const cs = getComputedStyle(probe);
  const vw = window.innerWidth, vh = window.innerHeight, st = parseFloat(cs.paddingTop) || 0, sb = parseFloat(cs.paddingBottom) || 0;
  const wide = isWideLayout(), pad = wide || (vw >= 640 && vh >= 640);
  let u = vw / 295;
  if (wide) u = Math.min(vw / 520, vh / 400);
  else if (pad) u = Math.min(vw / 400, vh / 585);
  else if (vw > vh) u = vh / 295;
  return { vw, vh, st, sb, u, W: vw / u, H: vh / u, wide, pad };
}

export function setUnit(el, u) {
  el.style.setProperty('--u', `${u}px`);
  el.dataset.u = String(u);
}
export const unitOf = (el) => Number(el.closest('[data-u]')?.dataset.u) || Number(document.documentElement.dataset.u) || 4 / 3;

// Place an element at art coordinates inside its screen
export function put(el, u, x, y, w, h) {
  if (!el) return;
  el.style.left = `${x * u}px`;
  el.style.top = `${y * u}px`;
  if (w != null) el.style.width = `${w * u}px`;
  if (h != null) el.style.height = `${h * u}px`;
}
// Size a canvas so each of its pixels is one art pixel
export function fitCanvas(cv, u) {
  cv.style.width = `${cv.width * u}px`;
  cv.style.height = `${cv.height * u}px`;
}

const mid = (W, w) => Math.round((W - w) / 2 - 0.01);

// ---- The board screen ----
export function boardLayout(side = 'left') {
  const v = readView();
  return v.wide ? landscape(v, side) : portrait(v);
}

function portrait(v) {
  const { vw, vh, st, sb } = v, cap = vw / 295;
  const uFull = Math.min(cap, (vh - st - Math.max(sb + 2, 18)) / 568);
  const uSnug = Math.min(cap, (vh - st - sb) / 522);
  const full = uFull >= uSnug * 0.96 || uFull * 256 >= 500;
  const u = full ? uFull : uSnug, W = Math.ceil(vw / u - 0.02), H = Math.ceil(vh / u - 0.02), top = st / u, z = { u, W, H, full };
  const ox = mid(W, 295), spread = Math.min(1, W / 420);
  // Middles of the three places on the bench. Score and streak stand on the rock either side of a tall piece
  const reach = 85.5 + (W - 295) * 0.31, cx = [W / 2 - reach, W / 2, W / 2 + reach].map(Math.round);
  if (full) {
    // Spare height goes to the tunnel first, then between the frame and the bench
    const y = Math.round(top + 6), base = H - Math.max(14, Math.round(sb / u + 2)), spare = Math.max(0, base - y - 562), lift = Math.min(16, Math.round(spare * 0.4));
    const sw = Math.min(W - 92, 242);
    Object.assign(z, {
      top: y - 9,
      pause: [5, y, 35, 34], hint: [W - 40, y, 35, 34], sign: [mid(W, sw), y, sw],
      shelf: [0, y + 38, W], belt: [W > 330 ? ox : 0, y + 76, 164, 46, true], next: [W > 330 ? ox + 174 : W - 125, y + 76, 121, 49, 70, 107, 0],
      board: [mid(W, 256), y + 107], bench: [0, W, y + 428 + lift, 16, cx], T: y + 485 + lift, sr: 13, score: [2, y + 375, W - 4],
    });
    z.th = base - z.T;
  } else {
    const y = Math.round(top), base = H - Math.max(8, Math.round(sb / u)), spare = Math.max(0, base - y - 514);
    const row = y + 50;
    Object.assign(z, {
      top: y - 8,
      pause: [2, row - 1, 36, 35], hint: [W - 38, row - 1, 36, 35], shelf: [0, y + 8, W],
      belt: [W > 330 ? mid(W, 233) : 41, row + 5, 108, 36, false], next: [W > 330 ? mid(W, 233) + 128 : 151, row + 5, 105, 42, 57, 93, 2],
      board: [mid(W, 256), y + 92], bench: [0, W, y + 393 + Math.min(10, spare >> 1), 12, cx], T: y + 448 + Math.min(10, spare >> 1), sr: 11, score: [2, y + 358, W - 4],
    });
    z.th = base - z.T;
  }
  z.spread = spread;
  z.span = true;
  return z;
}

function landscape(v, side) {
  const { vw, vh, st, sb } = v, free = vh - st - sb;
  const u = Math.min(vw / 520, free / (vw / free > 1.42 ? 405 : 390), 2.35);
  const W = Math.ceil(vw / u - 0.02), H = Math.ceil(vh / u - 0.02), top = Math.round(st / u), base = H - Math.max(12, Math.round(sb / u + 4));
  const L = W - 300, roomy = L >= 288, left = side === 'left', x = left ? 300 : 0; // x: where the tools column starts
  const T = Math.max(top + 288, base - 96), th = base - T;
  const z = { u, W, H, full: true, wide: true, top: top - 40, col: [x, L], board: [left ? 22 : W - 278, top + 13], T, th, sr: 12, lamp: 0.42, bar: left ? 300 : L - 3 };
  const y = top + 8, bt = T - 58, cx = [1 / 6, 0.5, 5 / 6].map((f) => Math.round(x + L * f)), size = Math.min(24, Math.floor((L / 3 - 3) / 5));
  if (roomy) {
    const p = Math.round((L - 288) / 2);
    Object.assign(z, {
      pause: [x + 5, y, 35, 34], hint: [x + L - 41, y, 35, 34], sign: [x + 46, y, L - 92], shelf: [x, y + 40, L],
      belt: [x + p, y + 84, 164, 46, true], next: [x + p + 170, y + 84, 121, 49, 70, 107, 0], bench: [x, L, bt, size, cx], score: [x + 6, y + 118, L - 12],
    });
  } else {
    Object.assign(z, {
      pause: [x + 5, y, 35, 34], sign: [x + 45, y, L - 49], shelf: [x, y + 40, L],
      belt: [x + 8, y + 84, 124, 40, false], hint: [x + L - 41, y + 79, 35, 34], next: [x + ((L - 121) >> 1), y + 120, 121, 49, 70, 107, 0], bench: [x, L, bt, size, cx], score: [x + 6, y + 152, L - 12],
    });
  }
  return z;
}
