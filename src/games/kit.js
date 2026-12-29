// What the four daily puzzles share: the day's dice, painted scenes, flying bits and lettering on the art grid.
// Every puzzle is played on a field of W by H art pixels. z says where that field sits on the screen: { W, H, x, y },
// so a scene can be painted right to the edges while the puzzle itself is the same size, and the same puzzle, for everyone.
import { hashStr, rng } from '../data.js';
import { Px, stamp } from '../ui/px/engine.js';

export const W = 272, H = 400;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The same day and the same names give the same dice on every phone
export function dice(...names) {
  const r = rng(hashStr(`deepcore ${names.join(' ')}`));
  for (let i = 0; i < 4; i++) r();
  return r;
}
export const pick = (r, list) => list[Math.floor(r() * list.length)];

export const pic = (key, size = 32) => stamp(key, size);
export function paint(w, h, draw, opts = {}) { const p = new Px(w, h, opts); draw(p); return p.render(); }

// A picture darkened (f below 1), or flashed pale (f above 1). Kept on the picture, so nothing outlives it
export function toned(cv, f) {
  const kept = (cv.__tones ||= new Map());
  if (kept.has(f)) return kept.get(f);
  const o = document.createElement('canvas'), x = o.getContext('2d');
  o.width = cv.width; o.height = cv.height;
  x.drawImage(cv, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = f > 1 ? '#fff6d8' : `rgba(8, 5, 9, ${1 - f})`;
  x.fillRect(0, 0, o.width, o.height);
  kept.set(f, o);
  return o;
}

// Lettering with hard pixels and a dark edge, like the rest of the game
const words = new Map();
function lettering(s, col, big) {
  const id = `${s}/${col}/${big}`;
  if (words.has(id)) return words.get(id);
  const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true }), font = big ? '20px "Deepcore Sign"' : '10px "Deepcore Text"', h = big ? 48 : 20;
  c.font = font;
  const w = Math.ceil(c.measureText(s).width) + 6;
  cv.width = w; cv.height = h;
  c.font = font; c.textBaseline = 'alphabetic';
  c.fillText(s, 3, h - (big ? 12 : 6));
  const src = c.getImageData(0, 0, w, h), out = c.createImageData(w, h), n = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16));
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && src.data[(y * w + x) * 4 + 3] > 120, reach = big ? 2 : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = on(x, y) ? n : null;
    if (!v) for (let b = -reach; b <= reach && !v; b++) for (let a = -reach; a <= reach; a++) if (on(x + a, y + b)) { v = [22, 10, 9]; break; }
    if (v) out.data.set([...v, 255], (y * w + x) * 4);
  }
  c.putImageData(out, 0, 0);
  if (words.size > 160) words.delete(words.keys().next().value);
  words.set(id, cv);
  return cv;
}
// x, y: middle of the line (or its left end), in field positions. It never leaves the field
export function say(c, s, x, y, col = '#f8e8bf', big = false, left = false) {
  const im = lettering(String(s), col, big);
  c.drawImage(im, Math.round(clamp(left ? x : x - im.width / 2, -6, Math.max(-6, W + 6 - im.width))), Math.round(y - im.height + (big ? 12 : 6)));
}

// Bits that fly and fall, things that travel to a place, and words that rise
export function sparks(still = false) {
  const bits = [], going = [], lines = [];
  let shake = 0;
  return {
    burst(x, y, n, { cols = ['#fff3b0', '#ffcf4a', '#e8842a'], v = 90, g = 260, size = 2, life = 0.6, up = 0.4 } = {}) {
      for (let i = 0; i < n && bits.length < 400; i++) {
        const a = Math.random() * TAU, q = v * (0.3 + Math.random() * 0.9);
        bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - v * up, g, c: cols[i % cols.length], s: Math.max(1, Math.round(size * (0.5 + Math.random()))), t: 0, d: life * (0.5 + Math.random() * 0.7) });
      }
    },
    fly(img, x0, y0, x1, y1, { d = 0.55, lift = 40, wait = 0, done } = {}) { going.push({ img, x0, y0, x1, y1, d, lift, t: -wait, done }); },
    word(x, y, s, c = '#ffe08a', big = false) {
      // Two words at once in one place go one above the other
      while (lines.some((l) => l.t < 0.45 && Math.abs(l.x - x) < 50 && Math.abs(l.y - y) < (big || l.big ? 22 : 11))) y -= big ? 22 : 11;
      lines.push({ x, y, s, c, big, t: 0 });
    },
    shake(n) { if (!still) shake = Math.max(shake, n); },
    get off() { return shake > 0.5 ? [Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake)] : [0, 0]; },
    get busy() { return going.length > 0; },
    step(dt) {
      shake *= Math.exp(-dt * 11);
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.d) { bits.splice(i, 1); continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; }
      for (let i = going.length - 1; i >= 0; i--) { const g = going[i]; g.t += dt; if (g.t >= g.d) { going.splice(i, 1); g.done?.(); } }
      for (let i = lines.length - 1; i >= 0; i--) if ((lines[i].t += dt) > 0.95) lines.splice(i, 1);
    },
    draw(c) {
      for (const b of bits) { c.globalAlpha = b.t > b.d * 0.7 ? 0.5 : 1; c.fillStyle = b.c; c.fillRect(Math.round(b.x), Math.round(b.y), b.s, b.s); }
      c.globalAlpha = 1;
      for (const g of going) {
        if (g.t < 0) continue;
        const q = clamp(g.t / g.d, 0, 1), e = q * q * (3 - 2 * q);
        c.drawImage(g.img, Math.round(g.x0 + (g.x1 - g.x0) * e - g.img.width / 2), Math.round(g.y0 + (g.y1 - g.y0) * e - Math.sin(q * Math.PI) * g.lift - g.img.height / 2));
      }
      for (const w of lines) say(c, w.s, w.x, w.y - Math.round(Math.min(1, w.t * 2.4) * 16), w.c, w.big);
    },
  };
}
