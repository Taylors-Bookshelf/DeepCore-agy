// Pure game data, economy tables, layer palettes, and boost math.
// No DOM dependencies — shared cleanly by the browser app, economy simulator, and tests.

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function hashStr(str) {
  let h = 2166136261;
  for (const ch of String(str)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export const ORES = {
  bone:      { p: 0.12,  vein: [1, 2] },
  coal:      { p: 0.185, vein: [1, 3] },
  copper:    { p: 0.175, vein: [1, 2] },
  iron:      { p: 0.04,  vein: [1, 2] },
  gold:      { p: 0.038, vein: [1, 1] },
  meteorite: { p: 0.05,  vein: [1, 1] },
  prismore:  { p: 0.04,  vein: [1, 1] },
  ruby:      { p: 0.078, vein: [1, 2] },
};


export const SPECIAL_RATE = { Easy: 0.005, Medium: 0.009, Hard: 0.015, Expert: 0.022 };
export const SPECIAL_MIX = { fossil: 0.56, treasure: 0.44 };

export const DROPS = {
  wood:      ['Branch', 'log'],
  bone:      ['Bone', 'bone'],
  coal:      ['Coal', 'coal'],
  copper:    ['Copper', 'copper'],
  iron:      ['Iron', 'iron'],
  gold:      ['Gold', 'gold'],
  meteorite: ['Meteorite', 'meteorite'],
  prismore:  ['Prism Ore', 'prismore'],
  ruby:      ['Ruby', 'ruby'],
  emerald:   ['Emerald', 'emerald'],
  diamond:   ['Diamond', 'diamond'],
};

export const MATS = {
  grass:        { name: 'Topsoil',     kind: 'base',    drop: null,        fx: ['#7CC96B', '#6E4C2F'] },
  dirt:         { name: 'Dirt',        kind: 'base',    drop: null,        fx: ['#A6764C', '#6E4C2F'] },
  log:          { name: 'Branch',      kind: 'ore',     drop: 'wood',      fx: ['#C69257', '#6E4521'] },
  stone:        { name: 'Limestone',   kind: 'base',    drop: null,        fx: ['#C4C0B3', '#7A776E'] },
  deep:         { name: 'Slate',       kind: 'base',    drop: null,        fx: ['#7B8EA8', '#445269'] },
  granite:      { name: 'Granite',     kind: 'base',    drop: null,        fx: ['#B88D92', '#6C4B50'] },
  obsidian:     { name: 'Basalt',      kind: 'base',    drop: null,        fx: ['#6B6C8F', '#393A57'] },
  ember:        { name: 'Magmastone',  kind: 'base',    drop: null,        fx: ['#E37146', '#692B24'] },
  crust:        { name: 'Crust Rock',  kind: 'base',    drop: null,        fx: ['#9C6BC4', '#4B2A6B'] },

  bone:         { name: 'Bone',        kind: 'ore',     drop: 'bone',      fx: ['#FAF0D7', '#D4C29A'] },
  coal:         { name: 'Coal',        kind: 'ore',     drop: 'coal',      fx: ['#7E8BA3', '#363D4A'] },
  copper:       { name: 'Copper',      kind: 'ore',     drop: 'copper',    fx: ['#F5A35C', '#B85A21'] },
  iron:         { name: 'Iron',        kind: 'ore',     drop: 'iron',      fx: ['#D8E0EB', '#7D8796'] },
  gold:         { name: 'Gold',        kind: 'ore',     drop: 'gold',      fx: ['#FFE066', '#D99B1C'] },
  meteorite:    { name: 'Meteorite',   kind: 'ore',     drop: 'meteorite', fx: ['#92E3A9', '#4A6E61'] },
  prismore:     { name: 'Prism Ore',   kind: 'ore',     drop: 'prismore',  fx: ['#D8B4FE', '#67E8F9'] },

  ruby:         { name: 'Ruby',        kind: 'gem',     drop: 'ruby',      fx: ['#FB7185', '#BE123C'] },
  emerald:      { name: 'Emerald',     kind: 'gem',     drop: 'emerald',   fx: ['#4ADE80', '#15803D'] },
  diamond:      { name: 'Diamond',     kind: 'gem',     drop: 'diamond',   fx: ['#7DD3FC', '#E0F2FE'] },

  fossil:       { name: 'Fossil',          kind: 'special', drop: null, fx: ['#FEF08A', '#E6C37A'] },
  treasure:     { name: 'Buried Treasure', kind: 'special', drop: null, fx: ['#FDE047', '#F59E0B'] },
  drill:        { name: 'Star Drill',      kind: 'equip',   drop: null, fx: ['#E8ECF2', '#FDE047'] },
  blast:        { name: 'Blast Charge',    kind: 'equip',   drop: null, fx: ['#FDE047', '#F97316'] },
  sledgehammer: { name: 'Sledgehammer',    kind: 'equip',   drop: null, fx: ['#FDE047', '#93C5FD'] },
  extractor:    { name: 'Matter Extractor',kind: 'equip',   drop: null, fx: ['#D8B4FE', '#67E8F9'] },
  puffs:        { name: 'Bag of Cheesy Puffs', kind: 'equip', drop: null, fx: ['#FFAC34', '#C2520C'] },
  rescue:       { name: 'Potion of Protection', kind: 'potion', drop: null, fx: ['#FDA4AF', '#FFE4E6'] },
  luck:         { name: 'Potion of Fortune',    kind: 'potion', drop: null, fx: ['#86EFAC', '#FEF08A'] },
  sight:        { name: 'Potion of Sight',      kind: 'potion', drop: null, fx: ['#93C5FD', '#E0F2FE'] },
  gravity:      { name: 'Potion of Gravity',    kind: 'potion', drop: null, fx: ['#C084FC', '#F0ABFC'] },
};

export const tierOf = (d) => (d < 0.2 ? 'Easy' : d < 0.5 ? 'Medium' : d < 0.8 ? 'Hard' : 'Expert');

// How the one painting is relit for each layer: washTop/wash tint the rock (above/below the board),
// shade darkens it, glow is the light in the air, cell is the bare rock behind the board.
export const LAYER_PALETTES = {
  f1:     { washTop: '#62803AB8', wash: '#7B6238B8', shade: '#1E1A0805', glow: '#FFDE786B', cell: '#3D3524', badgeBg: '#86EFAC', rock: 'grass', secondary: 'log' },
  forest: { washTop: '#62803AB8', wash: '#7B6238B8', shade: '#1E1A0805', glow: '#FFDE786B', cell: '#3D3524', badgeBg: '#FDBA74', rock: 'dirt', secondary: 'log' },
  lime:   { washTop: '#7A6A5000', wash: '#7A6A5000', shade: '#00000000', glow: '#FFBE5A38', cell: '#37302A', badgeBg: '#E2E8F0', rock: 'stone', secondary: 'dirt' },
  slate:  { washTop: '#4A6C82D1', wash: '#4A6C82D1', shade: '#06121E1F', glow: '#78C8F03D', cell: '#26313A', badgeBg: '#93C5FD', rock: 'deep', secondary: 'stone' },
  gran:   { washTop: '#7D6260CC', wash: '#7D6260CC', shade: '#280E0E1A', glow: '#FFB49647', cell: '#3A292B', badgeBg: '#F9A8D4', rock: 'granite', secondary: 'deep' },
  basalt: { washTop: '#4F5284CC', wash: '#4F5284CC', shade: '#0808203D', glow: '#9696FF33', cell: '#1C1C2E', badgeBg: '#C4B5FD', rock: 'obsidian', secondary: 'granite' },
  magma:  { washTop: '#8F4020C7', wash: '#8F4020C7', shade: '#14020038', glow: '#FF601480', cell: '#291512', badgeBg: '#FB923C', rock: 'ember', secondary: 'obsidian' },
  crust:  { washTop: '#6F4A96CC', wash: '#6F4A96CC', shade: '#12042233', glow: '#D678FF57', cell: '#22162E', badgeBg: '#E879F9', rock: 'crust', secondary: 'ember' },
  core:   { washTop: '#4A34B4D6', wash: '#4A34B4D6', shade: '#0A02186B', glow: '#9AB8FF80', cell: '#1A1630', badgeBg: '#E879F9', rock: 'crust', secondary: 'crust' },
};

// 7 layers x 8 boards + Ancient Core (57 boards total)
// Forest rule: ONLY F-1 uses mossy Topsoil (grass) + Wood; F-2..F-8 use cozy Dirt + Wood.
export const ZONES = [
  {
    id: 'forest', letter: 'F', name: 'The Forest', rock: 'dirt', boards: 8, d: [0, 0.14], pre: [0, 1],
    note: 'Mossy topsoil gives way to warm roots and timber.',
    mixes: [{ log: 0.69, dirt: 1 }, { log: 0.45, dirt: 1.5 }, { log: 0.30, dirt: 2 }, { dirt: 1, log: 0.18 }],
    ores: ['bone', 'coal'], oreFrom: { coal: 0 },
  },
  {
    id: 'lime', letter: 'L', name: 'Limestone Caves', rock: 'stone', boards: 8, d: [0.20, 0.34], pre: [2, 4],
    note: 'Pale chalky walls threaded with coal and bright copper seams.',
    mixes: [{ dirt: 1, stone: 1 }, { stone: 2, dirt: 0.8 }, { stone: 3, dirt: 0.5 }, { stone: 6, dirt: 0.25 }],
    ores: ['coal', 'copper', 'ruby', 'bone'],
  },
  {
    id: 'slate', letter: 'S', name: 'Slate Caverns', rock: 'deep', boards: 8, d: [0.32, 0.46], pre: [4, 6],
    note: 'Cool layered slate hiding rich iron veins and deep emeralds.',
    mixes: [{ stone: 1, deep: 1 }, { deep: 2, stone: 0.8 }, { deep: 3, stone: 0.5 }, { deep: 6, stone: 0.25 }],
    ores: ['coal', 'copper', 'iron', 'ruby'], gems: { emerald: { p: 0.008, cap: 1 } },
  },
  {
    id: 'gran', letter: 'G', name: 'Granite Halls', rock: 'granite', boards: 8, d: [0.44, 0.58], pre: [5, 7],
    note: 'Rose-tinted granite vaulted over the first seams of gold and diamond.',
    mixes: [{ deep: 1, granite: 1 }, { granite: 2, deep: 0.8 }, { granite: 3, deep: 0.5 }, { granite: 6, deep: 0.25 }],
    ores: ['coal', 'iron', 'copper', 'ruby', 'gold'], gems: { emerald: { p: 0.010, cap: 1 }, diamond: { p: 0.007, cap: 1 } },
  },
  {
    id: 'basalt', letter: 'B', name: 'Basalt Depths', rock: 'obsidian', boards: 8, d: [0.56, 0.70], pre: [6, 8],
    note: 'Dark volcanic pillars flecked with Pallasite Meteorite and rare Prism Ore.',
    mixes: [{ granite: 1, obsidian: 1 }, { obsidian: 2, granite: 0.8 }, { obsidian: 3, granite: 0.5 }, { obsidian: 6, granite: 0.25 }],
    ores: ['coal', 'iron', 'copper', 'gold', 'ruby', 'meteorite', 'prismore'],
    gems: { emerald: { p: 0.015, cap: 2 }, diamond: { p: 0.012, cap: 2 } },
  },
  {
    id: 'magma', letter: 'M', name: 'Magmastone', rock: 'ember', boards: 8, d: [0.66, 0.76], pre: [7, 9],
    note: 'Glowing veins of heat and shimmering Prism Ore.',
    mixes: [{ obsidian: 1, ember: 1 }, { ember: 2, obsidian: 0.6 }, { ember: 4, obsidian: 0.3 }, { ember: 6, obsidian: 0.15 }],
    ores: ['coal', 'iron', 'copper', 'gold', 'ruby', 'meteorite', 'prismore'],
    gems: { emerald: { p: 0.016, cap: 2 }, diamond: { p: 0.014, cap: 2 } },
  },
  {
    id: 'crust', letter: 'C', name: 'The Crust', rock: 'crust', boards: 8, d: [0.80, 0.87], pre: [9, 10],
    note: 'Ancient crystal-veined bedrock guarding the approach to the Core.',
    mixes: [{ ember: 1, crust: 1 }, { crust: 3, ember: 0.5 }, { crust: 1 }],
    ores: ['coal', 'iron', 'copper', 'gold', 'ruby', 'meteorite', 'prismore'],
    gems: { emerald: { p: 0.016, cap: 2 }, diamond: { p: 0.015, cap: 2 } },
  },
  {
    id: 'core', letter: '★', name: 'Ancient Core', rock: 'crust', boards: 1, core: true, d: [0, 0], pre: [0, 0],
    note: 'The quiet heart of the world.',
    mixes: [{ crust: 1 }], ores: [],
  },
];

export const Z_START = [];
{
  let n = 0;
  ZONES.forEach((z, i) => { Z_START[i] = n; n += z.boards; });
}
export const BOARD_COUNT = ZONES.reduce((a, z) => a + z.boards, 0);
export const CORE_IDX = BOARD_COUNT - 1;

export const zoneOfIdx = (i) => {
  let z = 0;
  for (let k = 0; k < ZONES.length; k++) if (i >= Z_START[k]) z = k;
  return z;
};
export const jOfIdx = (i) => i - Z_START[zoneOfIdx(i)];
export const idxOf = (z, j) => Z_START[z] + j;
export const boardTag = (i) => (i === CORE_IDX ? 'Core' : `${ZONES[zoneOfIdx(i)].letter}-${jOfIdx(i) + 1}`);
export const boardLabel = (i) => (i === CORE_IDX ? 'Core' : `${zoneOfIdx(i) + 1}-${jOfIdx(i) + 1}`);
export const boardName = (zi, j) => (ZONES[zi].core ? 'The Ancient Core' : `${ZONES[zi].name.replace(/^The /, '')} Board #${j + 1}`);

export function paletteFor(zi, j) {
  if (zi === 0 && j === 0) return LAYER_PALETTES.f1;
  return LAYER_PALETTES[ZONES[zi]?.id || 'forest'] || LAYER_PALETTES.forest;
}

// 1 Iron-Rich board each in Slate (z=2), Granite (z=3), Basalt (z=4) at random positions per run seed
export function ironRichBoards(seed) {
  const out = new Set();
  for (const z of [2, 3, 4]) {
    const pick = hashStr(`ironrich:${seed}:${z}`) % ZONES[z].boards;
    out.add(idxOf(z, pick));
  }
  return out;
}

// 6-tier Hammer & Chisel tool progression (locked Checkpoint 4 costs)
export const TOOLS = [
  { id: 'branch',  name: 'Branch Tools',  short: 'Branch',  sprite: 'tool_branch',  cost: {} },
  { id: 'bone',    name: 'Bone Tools',    short: 'Bone',    sprite: 'tool_bone',    cost: { wood: 10, bone: 24 } },
  { id: 'copper',  name: 'Copper Tools',  short: 'Copper',  sprite: 'tool_copper',  cost: { wood: 10, copper: 44 } },
  { id: 'iron',    name: 'Iron Tools',    short: 'Iron',    sprite: 'tool_iron',    cost: { wood: 10, iron: 40 } },
  { id: 'steel',   name: 'Steel Tools',   short: 'Steel',   sprite: 'tool_steel',   cost: { wood: 10, coal: 90, iron: 45 } },
  { id: 'diamond', name: 'Diamond Tools', short: 'Diamond', sprite: 'tool_diamond', cost: { wood: 10, iron: 35, meteorite: 17, diamond: 11 } },
];

export const PRISM_KEY = {
  id: 'prism_key',
  name: 'Prism Key',
  sprite: 'icon_prism_key',
  cost: { prismore: 22, gold: 8, diamond: 3 },
  desc: 'Unlocks the Ancient Core below The Crust.',
};

export const toolNeeded = (z) => Math.min(z, TOOLS.length - 1);

export const FOSSIL_BONE = [6, 10];
export const FOSSIL_SPARE = 4; // extra bone when you already have that piece
export const FOSSILS = [
  { id: 'rex', name: 'Tyrannosaur', parts: ['Skull', 'Neck and arms', 'Ribs', 'Legs', 'Tail'] },
  { id: 'ptero', name: 'Pteranodon', parts: ['Skull', 'Left wing', 'Right wing', 'Ribs', 'Legs'] },
  { id: 'ichthy', name: 'Ichthyosaur', parts: ['Skull', 'Backbone', 'Ribs', 'Flippers', 'Tail fin'] },
];
export const TREASURE = [
  ['iron', 5, 9, 0.34, 0.20],
  ['gold', 4, 7, 0.30, 0.24],
  ['emerald', 2, 4, 0.21, 0.30],
  ['diamond', 1, 3, 0.15, 0.26],
];

export function specialHaul(m, zi, rnd = Math.random) {
  if (m === 'fossil') {
    return {
      k: 'bone',
      n: FOSSIL_BONE[0] + Math.floor(rnd() * (FOSSIL_BONE[1] - FOSSIL_BONE[0] + 1)),
      pts: 0,
    };
  }
  const deep = zi >= 3;
  const rows = TREASURE.map(([k, lo, hi, a, b]) => ({ k, lo, hi, w: deep ? b : a }));
  const tot = rows.reduce((t, r) => t + r.w, 0);
  let u = rnd() * tot;
  let pick = rows[rows.length - 1];
  for (const r of rows) {
    u -= r.w;
    if (u < 0) { pick = r; break; }
  }
  let v = rnd();
  if (deep && (pick.k === 'emerald' || pick.k === 'diamond')) v = Math.pow(v, 0.55);
  return {
    k: pick.k,
    n: pick.lo + Math.min(pick.hi - pick.lo, Math.floor(v * (pick.hi - pick.lo + 1))),
    pts: 0,
  };
}

export const POTION_MOVES = 15;
export const GRAVITY_CHANCE = 0.25;
export const ROTATE_STREAK = 8; // Charge needed for one free Rotate (a clear adds 1; streak or multi-line clears add 2)
// Paid from the board's own score, but never from a star already earned
export const ROTATE_COST = 150;
export const HINT_COST = 100;
export const HINT_WAIT_S = 15; // seconds after a placement before a hint is ready

// Complete craft set (Confirmed Decision: all 4 equipment + all 4 potions + Workbench + Brewing Table + Prism Key)
export const RECIPES = [
  {
    m: 'drill', kind: 'equip',
    cost: { coal: 9, copper: 3 },
    short: 'Mines a row or column',
    desc: 'Mines one full row or column.',
  },
  {
    m: 'blast', kind: 'equip',
    cost: { coal: 14, copper: 4, iron: 3 },
    short: 'Mines a 3×3 patch',
    desc: 'Mines a 3×3 patch and collects every find inside it.',
  },
  {
    m: 'sledgehammer', kind: 'equip',
    cost: { wood: 6, coal: 14, copper: 10, iron: 4, ruby: 3 },
    short: 'Drops 3 columns',
    desc: 'Drops 3 columns to the bottom, then clears any full rows.',
  },
  {
    m: 'extractor', kind: 'equip',
    cost: { coal: 18, copper: 8, iron: 4, ruby: 4, emerald: 1 },
    short: 'Pulls in a cluster of finds',
    desc: 'Pulls a connected cluster of ore, gems and finds into your cart.',
  },
  {
    m: 'puffs', kind: 'equip', cost: {}, max: 1, // free, but one bag at a time and one per board
    short: 'Move one chunk of rock',
    desc: 'Sticky fingers! The rock splits into chunks. Pick up any one and put it down wherever it fits.',
  },
  {
    m: 'rescue', kind: 'potion',
    cost: { bone: 6, ruby: 8, emerald: 1 },
    short: 'Stops one cave-in',
    desc: 'Stops one cave-in on this board: it clears the fullest line and deals you fresh pieces.',
  },
  {
    m: 'luck', kind: 'potion',
    cost: { bone: 5, ruby: 5, gold: 2 },
    short: 'Twice as many finds',
    desc: `Friendlier pieces and twice as many finds. Lasts ${POTION_MOVES} placements.`,
  },
  {
    m: 'sight', kind: 'potion',
    cost: { bone: 5, coal: 8, copper: 6, ruby: 3 },
    short: 'See 2 pieces ahead',
    desc: `See the next 2 pieces before they arrive. Lasts ${POTION_MOVES} placements.`,
  },
  {
    m: 'gravity', kind: 'potion',
    cost: { bone: 6, coal: 16, gold: 2, ruby: 5, emerald: 2 },
    short: 'Blocks mine themselves',
    desc: `Each piece has a 1 in 4 chance to mine itself and the blocks it touches. Lasts ${POTION_MOVES} placements.`,
  },
];

export const BELT_MAX = 3;
export const WORKSHOP = {
  bench: { id: 'bench', name: 'Workbench',     sprite: 'icon_workbench', cost: { wood: 8, coal: 20 }, desc: 'Build it once to unlock your gear.' },
  table: { id: 'table', name: 'Brewing Table', sprite: 'icon_brewing',   cost: { wood: 8, bone: 4, copper: 8, iron: 4, ruby: 8 }, desc: 'Build it once to unlock your potions.' },
  belt2: { id: 'belt2', name: 'Belt Slot 2',   sprite: 'hud_satchel',    cost: {}, stars: 22, desc: 'Carry a second item on your belt.' },
  belt3: { id: 'belt3', name: 'Belt Slot 3',   sprite: 'hud_satchel',    cost: {}, stars: 52, desc: 'Carry a third item on your belt.', needs: 'belt2' },
};

// Exact stackable additive boosts (Design Bible Section 5):
// Core Fragments: +3% per fragment, up to +15% max (5 fragments).
// Weekends (Fri/Sat/Sun): +10% resources, +5% special drops.
// Holidays: +20% resources, +10% special drops.
// Additive stacking: e.g. 1 Fragment + Weekend = +13% resources; 5 Fragments + Holiday = +35% resources.
export const FRAG_BONUS = 0.03;
export const FRAG_MAX = 5;

export const HOLIDAYS = {
  '01-01': "New Year's Day",
  '02-14': "Valentine's Day",
  '10-31': 'Halloween',
  '12-24': 'Christmas Eve',
  '12-25': 'Christmas Day',
  '12-31': "New Year's Eve",
};

const GREET = {
  "New Year's Day": 'Happy New Year!',
  'Christmas Eve': 'Merry Christmas!',
  'Christmas Day': 'Merry Christmas!',
  "New Year's Eve": 'Happy New Year!',
};

export function holidayFor(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  if (!y || !m || !d) return null;
  const md = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (HOLIDAYS[md]) return HOLIDAYS[md];
  if (m === 11) {
    const first = new Date(Date.UTC(y, 10, 1)).getUTCDay();
    const thu = 1 + ((4 - first + 7) % 7) + 21;
    if (d === thu) return 'Thanksgiving';
  }
  return null;
}

export const weekdayOf = (day) => {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

export const MODIFIERS = [
  { id: 'weekend_boost', name: 'Weekend Boost',  resAdd: 0.10, specialAdd: 0.05, strong: false, desc: '+10% resources and +5% special finds today.' },
  { id: 'holiday_boost', name: 'Holiday Bounty', resAdd: 0.20, specialAdd: 0.10, strong: true,  desc: '+20% resources and +10% special finds today.' },
];

export function modifierFor(day) {
  const hol = holidayFor(day);
  if (hol) {
    const base = MODIFIERS[1];
    return {
      ...base,
      holiday: hol,
      desc: `${GREET[hol] || `Happy ${hol}!`} ${base.desc}`,
    };
  }
  const wd = weekdayOf(day);
  if (wd === 5 || wd === 6 || wd === 0) return { ...MODIFIERS[0] };
  return null;
}

export function boostMultipliers(mod, frags = 0, diff = 'casual') {
  const clampedFrags = Math.max(0, Math.min(FRAG_MAX, frags || 0));
  const fragAdd = clampedFrags * FRAG_BONUS;
  const dayResAdd = (mod && mod.resAdd) || 0;
  const daySpecAdd = (mod && mod.specialAdd) || 0;
  const df = diffOf(diff);
  // Additive stacking for Core Fragments + Weekend/Holiday, then difficulty multiplier
  const resourceMul = (1 + fragAdd + dayResAdd) * df.oreMul;
  const specialMul = (1 + daySpecAdd) * df.findMul;
  return {
    fragAdd,
    dayResAdd,
    daySpecAdd,
    additiveResPct: Math.round((fragAdd + dayResAdd) * 100),
    additiveSpecPct: Math.round(daySpecAdd * 100),
    resourceMul,
    specialMul,
  };
}

export const toolCost = (tier) => ({ ...(TOOLS[tier]?.cost || {}) });

// Scoring & Stars (v3.0.1 unified rules — specials & potions NEVER add or subtract points)
export const SCORE = {
  block: 10,
  line: 100,
  combo: [0, 0, 250, 600, 1200],
  streakStep: 30,
  streakMax: 300,
  streakGrace: 1,
  allClear: 250,
};

export const comboBonus = (n) => (n < 2 ? 0 : SCORE.combo[Math.min(n, SCORE.combo.length - 1)]);
export const streakBonus = (st) => (st < 2 ? 0 : Math.min(SCORE.streakMax, SCORE.streakStep * (st - 1)));

export function stepStreak(st, dim, lines) {
  if (lines > 0) return { st: st + 1, dim: false };
  if (SCORE.streakGrace && st >= 2 && !dim) return { st, dim: true };
  return { st: 0, dim: false };
}

export function placePoints(cells, lines, streak, allClear) {
  const p = {
    block: SCORE.block * cells,
    line: SCORE.line * lines,
    combo: comboBonus(lines),
    streak: lines ? streakBonus(streak) : 0,
    allClear: lines && allClear ? (allClear === true ? SCORE.allClear : +allClear) : 0,
  };
  p.total = p.block + p.line + p.combo + p.streak + p.allClear;
  return p;
}

export const DEALS = [4, 5, 5, 6, 6, 7, 7, 0];
export const GRACE = 12;

export const DIFFS = {
  casual: {
    id: 'casual', name: 'Casual',
    ramp: { wild0: 0, graceMul: 1, mercy: 1 },
    tilt: true, oreRate: 0.62, oreMul: 1.0, findMul: 1.0, ease: 0,
  },
  challenging: {
    id: 'challenging', name: 'Challenging',
    ramp: { wild0: 0.25, graceMul: 0.4, mercy: 0 },
    tilt: false, oreRate: 0.72, oreMul: 1.2, findMul: 1.3,
    ease: [-0.07, 0.03, 0.22, 0.15, 0.10, 0.06, 0.09, 0],
  },
};

export const diffOf = (id) => DIFFS[id] || DIFFS.casual;

// Unified star lines tuned for ~52% / 76% / 100% push-your-luck tension (~1.5x 3-star haul gap)
export const STAR_LINES = [
  [1950, 2800, 3700],
  [2150, 3100, 4100],
  [2550, 3700, 4850],
  [2700, 3900, 5150],
  [2750, 3950, 5200],
  [2750, 4000, 5250],
  [2800, 4050, 5350],
  [],
];
export const FIRST_BOARD_STARS = [1350, 2450, 3550];

export const AC_PLAN = [
  [2, 2, 2],
  [2, 2, 2],
  [3, 4, 2],
  [3, 4, 2],
  [3, 4, 2],
  [4, 4, 1],
  [4, 4, 1],
  [0, 0, 0],
];

export const allClearBonus = (starAt) => (starAt && starAt[2] ? Math.round((starAt[2] * 0.05) / 10) * 10 : SCORE.allClear);
export const starsFromScore = (score, at) => (at || []).reduce((n, v) => n + (score >= v ? 1 : 0), 0);

// Calibrated per-board ore budgets (verified by tools/economy-check.mjs so typical 1★-2★ players
// land at ~1-2 replays per layer across all 6 gates including Prism Key, and 3★ players land at 0 replays).
export const ORE_BUDGET = [
  // 0: Forest (target ~2.6 bone, ~2.2 coal per 1★-2★ board; ~87% supply for Bone Tools -> 1-2 replays, 0 at 3★)
  { coal: 2.25, bone: 1.85 },
  // 1: Limestone (target ~5.1 copper, ~6.8 coal, ~1.2 bone, ~1.1 ruby; ~82% supply for Copper Tools -> 1-2 replays, 0 at 3★)
  { coal: 7.4, copper: 6.65, ruby: 1.65, bone: 1.15 },
  // 2: Slate (target ~3.8 iron, ~4.0 copper, ~6.8 coal, ~2.0 ruby, ~0.6 emerald; ~85% supply for Iron Tools -> 1-2 replays, 0 at 3★)
  { coal: 7.2, copper: 4.1, iron: 4.18, ruby: 2.3, emerald: 0.75 },
  // 3: Granite (target ~4.2 iron, ~6.2 coal, ~3.0 copper, ~2.2 ruby, ~0.8 gold, ~0.9 emerald, ~0.4 diamond; ~85% for Steel Tools)
  { coal: 7.6, iron: 4.95, copper: 3.6, ruby: 2.7, gold: 1.15, emerald: 0.95, diamond: 0.58 },
  // 4: Basalt (target ~1.8 meteorite, ~0.4 prismore, ~3.8 iron, ~5.5 coal, ~0.9 gold, ~1.8 ruby, ~1.0 emerald, ~0.8 diamond; ~90% for Diamond Tools, 0 replays at 3★)
  { coal: 6.6, iron: 3.7, copper: 2.6, gold: 1.2, ruby: 2.3, meteorite: 2.18, prismore: 0.42, emerald: 1.15, diamond: 1.05 },
  // 5: Magmastone (target ~0.9 prismore, ~2.0 meteorite, ~4.5 coal, ~2.8 iron, ~1.1 gold, ~1.5 ruby, ~1.0 emerald, ~0.9 diamond)
  { coal: 6.2, iron: 3.8, copper: 2.8, gold: 1.55, ruby: 2.1, meteorite: 2.8, prismore: 1.32, emerald: 1.25, diamond: 1.25 },
  // 6: The Crust (target ~1.1 prismore, ~2.0 meteorite, ~4.0 coal, ~2.2 iron, ~1.2 gold, ~1.2 ruby, ~1.0 emerald, ~1.0 diamond; ~87% for Prism Key)
  { coal: 5.6, iron: 3.1, copper: 2.8, gold: 1.7, ruby: 1.8, meteorite: 2.8, prismore: 1.55, emerald: 1.35, diamond: 1.45 },
  // 7: Ancient Core
  {},
];

export const STASH_KEYS = ['wood', 'bone', 'coal', 'copper', 'iron', 'gold', 'meteorite', 'prismore', 'ruby', 'emerald', 'diamond'];
export const GEM_KEYS = ['ruby', 'emerald', 'diamond'];
export const BASE_MATS = ['grass', 'dirt', 'log', 'stone', 'granite', 'deep', 'ember', 'obsidian', 'crust'];

export function boardParams(zi, j, mod, diff = 'casual', frags = 0, opts = {}) {
  const df = diffOf(diff);
  const z = ZONES[zi];
  const n = z.boards;
  const f = n > 1 ? j / (n - 1) : 0;
  const boosts = boostMultipliers(mod, frags, diff);
  const ironRich = !!opts.ironRich;

  const ores = z.ores.filter((k) => ((z.oreFrom && z.oreFrom[k]) || 0) <= j);
  const gems = {};
  Object.entries(z.gems || {}).forEach(([k, g]) => {
    gems[k] = { p: g.p * boosts.resourceMul, cap: g.cap };
  });

  const budget = {};
  Object.entries(ORE_BUDGET[zi] || {}).forEach(([k, v]) => {
    const isGem = !!(z.gems && z.gems[k]);
    if (!ores.includes(k) && !isGem) return;
    let val = v * boosts.resourceMul;
    if (ironRich && k === 'iron') val *= 2;
    budget[k] = val;
  });

  const orePer = {};
  const oreCap = {};
  Object.entries(budget).forEach(([k, v]) => {
    if (!DEALS[zi]) return;
    orePer[k] = (df.oreRate * v) / (DEALS[zi] * 3);
    if (!ORES[k]) oreCap[k] = Math.max(1, Math.ceil(v * 2));
  });

  // Forest rule: ONLY F-1 uses mossy Topsoil (grass) + Wood; F-2..F-8 use Dirt + Wood.
  let base;
  if (zi === 0 && j === 0) {
    base = { grass: 1, log: 0.65 };
  } else {
    base = z.mixes[Math.min(z.mixes.length - 1, Math.round(f * (z.mixes.length - 1)))];
  }

  const starAt = z.core ? [] : (zi === 0 && j === 0 ? FIRST_BOARD_STARS : STAR_LINES[zi]).slice();
  const ease = (df.ease && df.ease[zi]) || 0;
  const pal = paletteFor(zi, j);

  return {
    zone: zi,
    j,
    idx: idxOf(zi, j),
    tag: boardTag(idxOf(zi, j)),
    name: boardName(zi, j),
    zoneName: z.name,
    rock: pal.rock,
    palette: pal,
    ironRich,
    starAt,
    deals: DEALS[zi],
    budget,
    orePer,
    oreCap,
    base,
    ores,
    gems,
    specialMul: boosts.specialMul,
    boosts,
    tilt: df.tilt,
    acPlan: AC_PLAN[zi].slice(0, 2),
    acMax: AC_PLAN[zi][2],
    target: starAt[0] || 0,
    grace: GRACE,
    ramp: ease
      ? { ...df.ramp, wild0: Math.max(0, df.ramp.wild0 - ease), graceMul: Math.min(1, df.ramp.graceMul + Math.max(0, ease)) }
      : df.ramp,
    diff: df.id,
    core: !!z.core,
    d: Math.min(0.97, Math.max(0, z.d[0] + (z.d[1] - z.d[0]) * f - ease)),
    pre: Math.round(z.pre[0] + (z.pre[1] - z.pre[0]) * f),
  };
}

export const lineName = (n) => (n >= 5 ? 'Mega!' : n === 4 ? 'Quad!' : n === 3 ? 'Triple!' : n === 2 ? 'Double!' : '');
