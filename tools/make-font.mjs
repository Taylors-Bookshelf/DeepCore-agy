#!/usr/bin/env node
// Draws Deepcore's own lettering and writes it out as two web fonts:
//   fonts/deepcore-text.woff  5x7 letters, for reading
//   fonts/deepcore-sign.woff  the same letters cut at double size with their corners finished, for signs
// One font pixel is 100 units of a 1000-unit em, so `font-size: calc(var(--u) * 10)` puts it on the art grid.
// Run after changing a letter: node tools/make-font.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Letters, top row first; rows eight and nine hang below the line
const G = {
  '★': '...#.../..###../#######/.#####./.##.##./.#...#.',
  '0': '.##./#..#/#..#/#..#/#..#/#..#/.##.',
  '1': '.#/##/.#/.#/.#/.#/.#',
  '2': '.##./#..#/...#/..#./.#../#.../####',
  '3': '###./...#/...#/.##./...#/...#/###.',
  '4': '#..#/#..#/#..#/####/...#/...#/...#',
  '5': '####/#.../###./...#/...#/#..#/.##.',
  '6': '.##./#.../#.../###./#..#/#..#/.##.',
  '7': '####/...#/...#/..#./..#./.#../.#..',
  '8': '.##./#..#/#..#/.##./#..#/#..#/.##.',
  '9': '.##./#..#/#..#/.###/...#/...#/.##.',
  'A': '.###./#...#/#...#/#####/#...#/#...#/#...#',
  'B': '####./#...#/#...#/####./#...#/#...#/####.',
  'C': '.###./#...#/#..../#..../#..../#...#/.###.',
  'D': '####./#...#/#...#/#...#/#...#/#...#/####.',
  'E': '####/#.../#.../###./#.../#.../####',
  'F': '####/#.../#.../###./#.../#.../#...',
  'G': '.###./#...#/#..../#.###/#...#/#...#/.###.',
  'H': '#...#/#...#/#...#/#####/#...#/#...#/#...#',
  'I': '###/.#./.#./.#./.#./.#./###',
  'J': '..##/...#/...#/...#/...#/#..#/.##.',
  'K': '#...#/#..#./#.#../##.../#.#../#..#./#...#',
  'L': '#.../#.../#.../#.../#.../#.../####',
  'M': '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  'N': '#...#/##..#/##..#/#.#.#/#..##/#..##/#...#',
  'O': '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  'P': '####./#...#/#...#/####./#..../#..../#....',
  'Q': '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
  'R': '####./#...#/#...#/####./#.#../#..#./#...#',
  'S': '.####/#..../#..../.###./....#/....#/####.',
  'T': '#####/..#../..#../..#../..#../..#../..#..',
  'U': '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  'V': '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
  'W': '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
  'X': '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  'Y': '#...#/#...#/.#.#./..#../..#../..#../..#..',
  'Z': '#####/....#/...#./..#../.#.../#..../#####',
  'a': '..../..../.##./...#/.###/#..#/.###',
  'b': '#.../#.../###./#..#/#..#/#..#/###.',
  'c': '.../.../.##/#../#../#../.##',
  'd': '...#/...#/.###/#..#/#..#/#..#/.###',
  'e': '..../..../.##./#..#/####/#.../.###',
  'f': '.##/#../###/#../#../#../#..',
  'g': '..../..../.###/#..#/#..#/#..#/.###/...#/.##.',
  'h': '#.../#.../###./#..#/#..#/#..#/#..#',
  'i': '#/./#/#/#/#/#',
  'j': '.#/../.#/.#/.#/.#/.#/.#/#.',
  'k': '#.../#.../#..#/#.#./##../#.#./#..#',
  'l': '#./#./#./#./#./#./.#',
  'm': '...../...../####./#.#.#/#.#.#/#.#.#/#.#.#',
  'n': '..../..../###./#..#/#..#/#..#/#..#',
  'o': '..../..../.##./#..#/#..#/#..#/.##.',
  'p': '..../..../###./#..#/#..#/#..#/###./#.../#...',
  'q': '..../..../.###/#..#/#..#/#..#/.###/...#/...#',
  'r': '.../.../#.#/##./#../#../#..',
  's': '..../..../.###/#.../.##./...#/###.',
  't': '#../#../###/#../#../#../.##',
  'u': '..../..../#..#/#..#/#..#/#..#/.###',
  'v': '...../...../#...#/#...#/#...#/.#.#./..#..',
  'w': '...../...../#.#.#/#.#.#/#.#.#/#.#.#/.#.#.',
  'x': '..../..../#..#/#..#/.##./#..#/#..#',
  'y': '..../..../#..#/#..#/#..#/#..#/.###/...#/.##.',
  'z': '..../..../####/...#/.##./#.../####',
  ' ': '../../../../../../..',
  '.': '././././././#',
  ',': '../../../../../.#/.#/#.',
  '/': '..#/..#/.#./.#./.#./#../#..',
  ':': '././#/./././#',
  '\'': '#/#/./././././',
  '!': '#/#/#/#/#/./#',
  '?': '.##./#..#/...#/..#./.#../..../.#..',
  '×': '.../.../#.#/.#./#.#/.../...',
  '+': '.../.../.#./###/.#./.../...',
  '-': '.../.../.../###/.../.../...',
  '·': '././././#/././.',
  '(': '.#/#./#./#./#./#./.#',
  ')': '#./.#/.#/.#/.#/.#/#.',
  '%': '#..#/#..#/..#./.#../.#../#..#/#..#',
  '’': '#/#/./././././',
  '"': '#.#/#.#/.../.../.../.../...',
  '“': '#.#/#.#/.../.../.../.../...',
  '”': '#.#/#.#/.../.../.../.../...',
  ';': '../../.#/../.#/.#/#.',
  '–': '..../..../..../####/..../..../....',
  '—': '....../....../....../######/....../....../......',
  '…': '...../...../...../...../...../...../#.#.#',
  '&': '.##../#..#./#.#../.#.../#.#.#/#..#./.##.#',
  '=': '.../.../###/.../###/.../...',
  '_': '..../..../..../..../..../..../####',
  '#': '.#.#./.#.#./#####/.#.#./#####/.#.#./.#.#.',
  '<': '...#/..#./.#../#.../.#../..#./...#',
  '>': '#.../.#../..#./...#/..#./.#../#...',
  '[': '##/#./#./#./#./#./##',
  ']': '##/.#/.#/.#/.#/.#/##',
  '*': '.../#.#/.#./#.#/.../.../...',
  '@': '.###./#...#/#.###/#.#.#/#.###/#..../.###.',
  '±': '.#./###/.#./.../###/.../...',
  '$': '..#../.####/#.#../.###./..#.#/####./..#..',
  '✕': '...../#...#/.#.#./..#../.#.#./#...#/.....',
  '→': '...../..#../...#./#####/...#./..#../.....',
};
// These four close up when thickened, so their heavy forms are drawn by hand. The star is already solid
const BOLD = {
  'm': '......../......../#######./##.##.##/##.##.##/##.##.##/##.##.##',
  'M': '##...##/###.###/#######/##.#.##/##...##/##...##/##...##',
  'w': '......../......../##.##.##/##.##.##/##.##.##/##.##.##/.######.',
  'W': '##...##/##...##/##...##/##.#.##/#######/###.###/##...##',
  '★': '...#.../..###../#######/.#####./.##.##./.#...#.',
};
// Pictures for buttons, one private code each, in this order
const ICONS = {
  pause: ['11100111', '11100111', '11100111', '11100111', '11100111', '11100111', '11100111', '11100111', '11100111', '11100111'],
  back: ['000011000', '000111000', '001110000', '011111111', '111111111', '011111111', '001110000', '000111000', '000011000'],
  turn: ['0001111100010', '0011111110110', '0111000111110', '1110000011110', '1100000111110', '1100000000000', '1100000000011', '1110000000111', '0111000001110', '0011111111100', '0001111111000'],
  check: ['0000000011', '0000000111', '0000001110', '1100011100', '1110111000', '0111110000', '0011100000', '0001000000'],
  lock: ['0011100', '0110110', '0100010', '1111111', '1111111', '1110111', '1110111', '1111111'],
  flame: ['0001000', '0011000', '0011010', '0111110', '1111110', '1110111', '1100011', '0110110'],
  home: ['00000110000', '00001111000', '00011111100', '00111111110', '01111111111', '00111111110', '00111001110', '00111001110', '00111001110'],
  sound: ['0000100010', '0001100101', '0011100001', '1111101001', '1111100101', '1111100101', '1111101001', '0011100001', '0001100101', '0000100010'],
  gear: ['00011011000', '01011111010', '11111111111', '01110001110', '11100000111', '01100000110', '11100000111', '01110001110', '11111111111', '01011111010', '00011011000'],
  book: ['01110001110', '11111011111', '11111011111', '11111011111', '11111011111', '11111011111', '11111011111', '10001010001', '01110101110', '00000100000'],
  log: ['1111111110', '1000000010', '1011111010', '1000000010', '1011110010', '1000000010', '1011111010', '1000000010', '1111111111', '0111111110'],
  map: ['11100111001', '11101111011', '10101010101', '11101111011', '11101111011', '10101010101', '11101111011', '11101111011', '10011100111'],
  close: ['1100000011', '1110000111', '0111001110', '0011111100', '0001111000', '0011111100', '0111001110', '1110000111', '1100000011'],
  go: ['000110000', '000111000', '000011100', '111111110', '111111111', '111111110', '000011100', '000111000', '000110000'],
  down: ['0011100', '0011100', '0011100', '1111111', '0111110', '0011100', '0001000'],
  muted: ['0000100000', '0001100000', '0011100000', '1111101010', '1111100100', '1111100100', '1111101010', '0011100000', '0001100000', '0000100000'],
};

const parse = (s) => s.split('/').map((r) => [...r].map((c) => c === '#'));
const pad = (a) => { while (a.length < 9) a.push(Array(a[0].length).fill(false)); return a; };
// One pixel of weight to the right
const thicken = (a) => a.map((r) => r.map((v, i) => v || !!r[i - 1]).concat(!!r[r.length - 1]));

// Double a letter and finish its corners (Scale2x, for both ink and paper)
function double(a) {
  const h = a.length, w = a[0].length;
  const g = (x, y) => y >= 0 && y < h && x >= 0 && x < w && a[y][x];
  const o = Array.from({ length: h * 2 }, () => Array(w * 2).fill(false));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const P = g(x, y), U = g(x, y - 1), R = g(x + 1, y), L = g(x - 1, y), D = g(x, y + 1);
    const q = [P, P, P, P];
    if (P) {
      if (!L && !U && R && D) q[0] = false;
      if (!U && !R && L && D) q[1] = false;
      if (!L && !D && U && R) q[2] = false;
      if (!D && !R && U && L) q[3] = false;
    } else {
      if (L && U && !R && !D && !g(x - 1, y - 1)) q[0] = true;
      if (U && R && !L && !D && !g(x + 1, y - 1)) q[1] = true;
      if (L && D && !U && !R && !g(x - 1, y + 1)) q[2] = true;
      if (D && R && !U && !L && !g(x + 1, y + 1)) q[3] = true;
    }
    [o[y * 2][x * 2], o[y * 2][x * 2 + 1], o[y * 2 + 1][x * 2], o[y * 2 + 1][x * 2 + 1]] = q;
  }
  return o;
}

const ICON_CP = 0xE000;
const iconNames = Object.keys(ICONS);
function letters(sign) {
  const out = [];
  for (const [ch, s] of Object.entries(G)) {
    if (ch === ' ') { out.push([32, null, sign ? 8 : 4]); continue; }
    const a = sign ? thicken(double(pad(parse(s)))) : BOLD[ch] ? pad(parse(BOLD[ch])) : thicken(pad(parse(s)));
    out.push([ch.codePointAt(0), a, a[0].length + (sign ? 2 : 1), sign ? 14 : 7]);
  }
  // Pictures sit centred on the capitals
  iconNames.forEach((n, i) => {
    const a = ICONS[n].map((r) => [...r].map((c) => c === '1' || c === '#'));
    const cap = sign ? 14 : 7;
    out.push([ICON_CP + i, a, a[0].length + 1, Math.round((a.length + cap) / 2)]);
  });
  out.push([0xA0, null, sign ? 8 : 4]);
  return out.sort((x, y) => x[0] - y[0]);
}

// Walk the edges of the filled pixels into closed outlines, so neighbours share no seam
function outline(a, base) {
  const h = a.length, w = a[0].length, on = (x, y) => y >= 0 && y < h && x >= 0 && x < w && a[y][x];
  const from = new Map();
  const add = (x1, y1, x2, y2) => { const k = `${x1},${y1}`; if (!from.has(k)) from.set(k, []); from.get(k).push([x2, y2]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    const t = base - y, b = t - 1;
    if (!on(x - 1, y)) add(x, b, x, t);
    if (!on(x, y - 1)) add(x, t, x + 1, t);
    if (!on(x + 1, y)) add(x + 1, t, x + 1, b);
    if (!on(x, y + 1)) add(x + 1, b, x, b);
  }
  const loops = [];
  while (from.size) {
    const [k0] = from.keys();
    let [cx, cy] = k0.split(',').map(Number), dx = 0, dy = 0;
    const pts = [];
    for (;;) {
      const k = `${cx},${cy}`, list = from.get(k);
      if (!list) break;
      // Where two pixels touch at a corner, turn right and keep them apart
      let i = 0;
      if (list.length > 1) i = Math.max(0, list.findIndex(([x, y]) => dx * (y - cy) - dy * (x - cx) < 0));
      const [n] = list.splice(i, 1);
      if (!list.length) from.delete(k);
      const ndx = Math.sign(n[0] - cx), ndy = Math.sign(n[1] - cy);
      if (ndx !== dx || ndy !== dy) pts.push([cx, cy]);
      dx = ndx; dy = ndy; [cx, cy] = n;
    }
    const [p, q, r] = [pts[pts.length - 1], pts[0], pts[1]];
    if ((p[0] === q[0] && q[0] === r[0]) || (p[1] === q[1] && q[1] === r[1])) pts.shift();
    loops.push(pts);
  }
  return loops;
}

class Buf {
  constructor() { this.b = []; }
  u8(...v) { v.forEach((x) => this.b.push(x & 255)); return this; }
  u16(...v) { v.forEach((x) => this.b.push((x >> 8) & 255, x & 255)); return this; }
  u32(...v) { v.forEach((x) => this.b.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255)); return this; }
  str(s) { [...s].forEach((c) => this.b.push(c.charCodeAt(0))); return this; }
  get out() { return Buffer.from(this.b); }
}

function build(family, sign) {
  const U = 100, EM = 1000, asc = sign ? 1600 : 900, desc = sign ? 400 : 300;
  const list = letters(sign);
  const box = Array.from({ length: 7 }, (_, j) => Array.from({ length: 5 }, (_, i) => j === 0 || j === 6 || i === 0 || i === 4));
  const glyphs = [{ cp: -1, a: box, adv: 6, base: 7 }, ...list.map(([cp, a, adv, base]) => ({ cp, a, adv, base }))];
  const glyf = [], loca = [0];
  let maxPts = 0, maxCon = 0, off = 0;
  const all = [1e9, 1e9, -1e9, -1e9];
  for (const g of glyphs) {
    g.lsb = 0;
    if (g.a && g.a.some((r) => r.some(Boolean))) {
      const loops = outline(g.a, g.base).map((l) => l.map(([x, y]) => [x * U, y * U]));
      const pts = loops.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      g.bb = bb; g.lsb = bb[0];
      [0, 1].forEach((i) => { all[i] = Math.min(all[i], bb[i]); all[i + 2] = Math.max(all[i + 2], bb[i + 2]); });
      const b = new Buf().u16(loops.length, ...bb);
      let e = -1;
      loops.forEach((l) => b.u16((e += l.length)));
      b.u16(0);
      pts.forEach(() => b.u8(1));
      for (const i of [0, 1]) { let last = 0; pts.forEach((p) => { b.u16(p[i] - last); last = p[i]; }); }
      while (b.b.length % 4) b.u8(0);
      glyf.push(b.out); off += b.b.length;
      maxPts = Math.max(maxPts, pts.length); maxCon = Math.max(maxCon, loops.length);
    }
    loca.push(off);
  }
  const n = glyphs.length, advMax = Math.max(...glyphs.map((g) => g.adv)) * U;
  const cps = glyphs.map((g, i) => [g.cp, i]).filter(([c]) => c >= 0);
  const seg = [];
  for (const [c, i] of cps) { const s = seg[seg.length - 1]; if (s && c === s[1] + 1) s[1] = c; else seg.push([c, c, i - c]); }
  seg.push([0xFFFF, 0xFFFF, 1]);
  const sc = seg.length, lg = Math.floor(Math.log2(sc)), sr = 2 * 2 ** lg;
  const sub = new Buf().u16(4, 16 + sc * 8, 0, sc * 2, sr, lg, sc * 2 - sr, ...seg.map((s) => s[1]), 0, ...seg.map((s) => s[0]), ...seg.map((s) => s[2]), ...seg.map(() => 0));
  const names = [[1, family], [2, 'Regular'], [3, `${family} 1`], [4, family], [5, 'Version 1.0'], [6, family.replace(/ /g, '')]];
  const nb = new Buf().u16(0, names.length, 6 + names.length * 12);
  const ns = new Buf();
  names.forEach(([id, s]) => { nb.u16(3, 1, 0x409, id, s.length * 2, ns.b.length); [...s].forEach((c) => ns.u16(c.charCodeAt(0))); });
  const T = {
    'OS/2': new Buf().u16(4, 600, 400, 5, 0, 500, 500, 0, 0, 500, 500, 0, 400, 50, 300, 0).u8(...Array(10).fill(0)).u32(1, 0, 0, 0).str('DCOR').u16(0x40, cps[0][0], Math.min(0xFFFF, cps[cps.length - 1][0]), asc, -desc, 0, asc, desc).u32(1, 0).u16(500, sign ? 1400 : 700, 0, 32, 1).out,
    cmap: new Buf().u16(0, 1, 3, 1).u32(12).u8(...sub.b).out,
    glyf: Buffer.concat(glyf),
    head: new Buf().u32(0x10000, 0x10000, 0, 0x5F0F3CF5).u16(0xB, EM).u32(0, 0, 0, 0).u16(...all, 0, 8, 2, 1, 0).out,
    hhea: new Buf().u32(0x10000).u16(asc, -desc, 0, advMax, 0, 0, all[2], 1, 0, 0, 0, 0, 0, 0, 0, n).out,
    hmtx: new Buf().u16(...glyphs.flatMap((g) => [g.adv * U, g.lsb])).out,
    loca: new Buf().u32(...loca).out,
    maxp: new Buf().u32(0x10000).u16(n, maxPts, maxCon, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0).out,
    name: new Buf().u8(...nb.b, ...ns.b).out,
    post: new Buf().u32(0x30000, 0).u16(-100, 100).u32(0, 0, 0, 0, 0).out,
  };
  const tags = Object.keys(T).sort();
  const sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] || 0) << 24) | ((b[i + 1] || 0) << 16) | ((b[i + 2] || 0) << 8) | (b[i + 3] || 0))) >>> 0; return s; };
  const nt = tags.length, e2 = Math.floor(Math.log2(nt)), rng = 16 * 2 ** e2, dir = new Buf().u32(0x10000).u16(nt, rng, e2, nt * 16 - rng);
  let at = 12 + nt * 16, whole = 0;
  const pad4 = (v) => (v + 3) & ~3;
  tags.forEach((t) => { const c = sum(T[t]); dir.str(t.padEnd(4)).u32(c, at, T[t].length); at += pad4(T[t].length); whole = (whole + c) >>> 0; });
  const total = at;
  T.head.writeUInt32BE((0xB1B0AFBA - ((whole + sum(dir.out)) >>> 0)) >>> 0, 8);
  // Wrap as WOFF
  const parts = tags.map((t) => { const z = zlib.deflateSync(T[t], { level: 9 }); return z.length < T[t].length ? z : T[t]; });
  const head = new Buf(), wd = new Buf();
  let wo = 44 + nt * 20;
  const headSum = sum(Buffer.concat([T.head.subarray(0, 8), Buffer.alloc(4), T.head.subarray(12)]));
  tags.forEach((t, i) => { wd.str(t.padEnd(4)).u32(wo, parts[i].length, T[t].length, t === 'head' ? headSum : sum(T[t])); wo += pad4(parts[i].length); });
  head.u32(0x774F4646, 0x10000, wo).u16(nt, 0).u32(total).u16(1, 0).u32(0, 0, 0, 0, 0);
  return Buffer.concat([head.out, wd.out, ...parts.flatMap((b) => [b, Buffer.alloc(pad4(b.length) - b.length)])]);
}

for (const [file, family, sign] of [['deepcore-text.woff', 'Deepcore Text', false], ['deepcore-sign.woff', 'Deepcore Sign', true]]) {
  const b = build(family, sign);
  fs.writeFileSync(path.join(ROOT, 'fonts', file), b);
  console.log(`${file}: ${b.length} bytes`);
}
console.log(iconNames.map((n, i) => `.ic-${n}::before { content: "\\${(ICON_CP + i).toString(16)}"; }`).join('\n'));
