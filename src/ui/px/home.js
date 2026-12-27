// Home: the forest and your camp, with the ground cut open below to show what you are digging for.
import { Px, S, hash } from './engine.js';
import { surface, turf } from './camp.js';

// The title, in the pixels of the lettering the game has always used for its name
const TITLE = {
  Deepcore: [
    '######........................................................',
    '#######.......................................................',
    '##..###..#####...#####..##.###...#####...#####..##.##...#####.',
    '##...##.#######.#######.#######.#######.#######.######.#######',
    '##...##.##...##.##...##.##...##.##...##.##...##.###.#..##...##',
    '##...##.#######.#######.##...##.##......##...##.##.....#######',
    '##...##.#######.#######.##...##.##......##...##.##.....#######',
    '##..###.##......##......##...##.##...##.##...##.##.....##.....',
    '#######.#######.#######.#######.#######.#######.##.....#######',
    '######...#####...#####..######...#####...#####..##......#####.',
    '........................##....................................',
    '........................##....................................',
  ],
  Blocks: [
    '######..##.................##..........',
    '#######.##.................##..........',
    '##...##.##..#####...#####..##..##..####.',
    '##...##.##.#######.#######.##..##.######',
    '######..##.##...##.##...##.##.##..##....',
    '#######.##.##...##.##......####...#####.',
    '##...##.##.##...##.##......##.##...#####',
    '##...##.##.##...##.##...##.##..##.....##',
    '#######.##.#######.#######.##..##.######',
    '######..##..#####...#####..##..##..####.',
  ],
};

// base: the line the letters stand on. n: art pixels per letter pixel
function title(p, word, cx, base, n, [face, ...sides]) {
  const rows = TITLE[word], cells = [], w = Math.max(...rows.map((r) => r.length)), x0 = Math.round(cx - (w * n) / 2);
  rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') cells.push([i, j - 10]); }));
  const block = (c, r, dy, col) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) p.col(x0 + c * n + i, base + r * n + j + dy, col);
  };
  for (const [c, r] of cells) for (let j = -2; j < n + sides.length * 2 + 2; j++) for (let i = -2; i < n + 2; i++) p.col(x0 + c * n + i, base + r * n + j, '#1a0d0a');
  for (let k = sides.length * 2; k > 0; k--) for (const [c, r] of cells) block(c, r, k, sides[Math.ceil(k / 2) - 1]);
  for (const [c, r] of cells) block(c, r, 0, face);
}

const STONE = ['dirt', 'limestone', 'slate', 'granite', 'basalt', 'magma', 'crust'];
const FINDS = [
  ['ore_branch', 'ore_bone', 'ore_coal', 'ore_branch', 'ore_bone'], ['ore_copper', 'ore_coal', 'gem_ruby', 'ore_copper'], ['ore_iron', 'gem_ruby', 'ore_iron', 'gem_emerald', 'ore_copper'],
  ['ore_gold', 'ore_iron', 'gem_diamond', 'gem_ruby'], ['ore_meteorite', 'ore_gold', 'gem_emerald', 'ore_iron'], ['ore_prism', 'gem_diamond', 'ore_meteorite', 'ore_gold'], ['ore_prism', 'ore_meteorite', 'gem_diamond', 'gem_emerald'],
];

// G: ground line. zone: the deepest layer reached; nothing below it is shown. from, to: the rows covered by buttons
export function paintHome(W, H, { G, zone = 0, titleY, from, to }) {
  const p = new Px(W, H, { amb: 0.26 }), mid = W / 2;
  surface(p, G, { sun: [34 + ((W - 295) >> 2), titleY - 80], big: 1.12, clouds: [[mid - 78, titleY - 78, 20, 66], [mid - 174, titleY + 44, 16, 56], [mid + 84, titleY + 54, 17, 62], ...(W > 360 ? [[W - 70, titleY - 30, 18, 60]] : [])] });
  const rows = Math.ceil((H - G) / 32), cols = Math.ceil(W / 32) + 1, x0 = Math.round((W - cols * 32) / 2) + (W < 320 ? 3 : 0);
  const each = zone ? Math.max(1, Math.floor((rows - 3) / (zone + 1)) + 1) : 99;
  const layerAt = (r) => (r < 3 ? 0 : Math.min(zone, 1 + Math.floor((r - 3) / each)));
  const lit = (y) => Math.max(0.2, 1 - ((y - G) / (H - G)) * 1.02);
  const lay = (s, x, y, k) => {
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      const a = (j * 32 + i) * 4;
      if (s.d[a + 3] > 128) p.col(x + i, y + j, [s.d[a] * k * 1.02, s.d[a + 1] * k * 0.98, s.d[a + 2] * k * (0.9 + 0.1 * k)]);
    }
  };
  for (let r = 0; r < rows; r++) {
    const y = G + r * 32, k = lit(y), z = layerAt(r), open = y + 26 < from || (y > to && y + 34 < H - 26) ? r : 0;
    for (let c = 0; c < cols; c++) {
      lay(S[`block_${r ? STONE[z] : 'topsoil'}`], x0 + c * 32, y, k);
      // A find or two in every row the buttons leave clear
      if (open && (c * 2 + r * 3) % 5 === 1 + (hash(c, r, 5) > 0.7 ? 1 : 0) && c > 0 && c < cols - 1) lay(S[FINDS[z][Math.floor(hash(c, r, 3) * FINDS[z].length)]], x0 + c * 32, y, Math.min(1, k + 0.3));
    }
  }
  turf(p, G);
  title(p, 'Deepcore', mid, titleY, 4, ['#fff3d6', '#d9b36f', '#8a5426', '#4a2a12']);
  title(p, 'Blocks', mid, titleY + 52, 3, ['#ffcf4a', '#d98f1c', '#8a5426', '#4a2a12']);
  return p.render();
}
