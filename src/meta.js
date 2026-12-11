// Meta-game helpers: lifetime profile, Discovery Log, Pacific day math, save codes, share text.
import { ZONES, idxOf, MODIFIERS } from './data.js';

export function newLife() {
  return {
    v: 2,
    firstDay: '',
    days: 0,
    points: 0,
    cleared: 0,
    stars: 0,
    caveIns: 0,
    specialsCrafted: 0,
    hints: 0,
    rerolls: 0,
    runs: 0,
    streak: { cur: 0, best: 0, last: '' },
    mined: {},
    seen: {},
    zones: { '0': true },
    twists: {},
    tips: {},
    warmupDone: false,
    hall: [],
    lastName: '',
    records: { bestBoard: 0, bestCombo: 0, bestLines: 0, deepest: 0, bestRun: 0 },
  };
}

export function prevDay(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

export function touchStreak(life, today) {
  const s = life.streak || (life.streak = { cur: 0, best: 0, last: '' });
  if (s.last === today) return s;
  s.cur = s.last === prevDay(today) ? s.cur + 1 : 1;
  s.last = today;
  if (s.cur > s.best) s.best = s.cur;
  return s;
}

export function streakNow(life, today) {
  const s = life?.streak || { cur: 0, last: '' };
  return (s.last === today || s.last === prevDay(today)) ? s.cur : 0;
}

export function shareText({ day, run, zone, tool, total, streak, fragments, url }) {
  const done = new Set(run.done || []);
  const rows = [];
  ZONES.forEach((z, zi) => {
    if (z.core) return;
    let row = '';
    for (let k = 0; k < z.boards; k++) {
      const i = idxOf(zi, k);
      row += done.has(i) ? '🟧' : '⬛';
    }
    rows.push(row);
  });
  const [y, m, d] = String(day).split('-').map(Number);
  const when = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const head = `Deepcore Blocks · ${when}` + (fragments ? ' ' + '✦'.repeat(fragments) : '');
  const line2 = `${zone} · ${tool}`;
  const line3 = `${total.toLocaleString()} pts` + (streak > 1 ? ` · ${streak}-day streak` : '');
  return [head, line2, line3, ...rows, url || ''].filter(Boolean).join('\n');
}

const b64 = (s) => (typeof btoa === 'function'
  ? btoa(unescape(encodeURIComponent(s)))
  : Buffer.from(s, 'utf8').toString('base64'));
const unb64 = (s) => (typeof atob === 'function'
  ? decodeURIComponent(escape(atob(s)))
  : Buffer.from(s, 'base64').toString('utf8'));

function checksum(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

export function encodeSave(data) {
  const body = b64(JSON.stringify(data));
  return 'DC2.' + checksum(body) + '.' + body;
}

export function decodeSave(code) {
  try {
    const m = /^DC2\.([a-z0-9]+)\.([A-Za-z0-9+/=]+)$/.exec(String(code).trim());
    if (!m || checksum(m[2]) !== m[1]) return null;
    const data = JSON.parse(unb64(m[2]));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!data.profile || typeof data.profile !== 'object' || Array.isArray(data.profile)) return null;
    if (data.run && (typeof data.run !== 'object' || typeof data.run.seed !== 'string')) return null;
    if (data.life && typeof data.life !== 'object') return null;
    if (data.settings && typeof data.settings !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

// Discovery Log catalogue with cozy field-notes descriptions
export const LOG = [
  { id: 'grass', name: 'Topsoil', sprite: 'block_topsoil', group: 'Rock and earth', kind: 'mined', note: 'Mossy surface earth on the first descent.' },
  { id: 'dirt', name: 'Dirt', sprite: 'block_dirt', group: 'Rock and earth', kind: 'mined', note: 'Warm forest soil under the roots.' },
  { id: 'log', name: 'Branch', sprite: 'ore_branch', group: 'Ore', kind: 'mined', note: 'Sturdy fallen branches buried in forest earth, used for tool handles and workbenches.' },
  { id: 'stone', name: 'Limestone', sprite: 'block_limestone', group: 'Rock and earth', kind: 'mined', note: 'Pale sedimentary rock rich in copper.' },
  { id: 'deep', name: 'Slate', sprite: 'block_slate', group: 'Rock and earth', kind: 'mined', note: 'Cool dark sheets streaked with iron.' },
  { id: 'granite', name: 'Granite', sprite: 'block_granite', group: 'Rock and earth', kind: 'mined', note: 'Speckled rose stone deep below the caves.' },
  { id: 'obsidian', name: 'Basalt', sprite: 'block_basalt', group: 'Rock and earth', kind: 'mined', note: 'Dense volcanic rock holding fallen star-iron.' },
  { id: 'ember', name: 'Magmastone', sprite: 'block_magma', group: 'Rock and earth', kind: 'mined', note: 'Warm glowing bedrock near the mantle.' },
  { id: 'crust', name: 'Crust Rock', sprite: 'block_crust', group: 'Rock and earth', kind: 'mined', note: 'Crystal-veined stone above the Ancient Core.' },

  { id: 'bone', name: 'Bone', sprite: 'ore_bone', group: 'Ore', kind: 'mined', note: 'Ancient bones buried in topsoil and deep fossils.' },
  { id: 'coal', name: 'Coal', sprite: 'ore_coal', group: 'Ore', kind: 'mined', note: 'Fires the forge and fuels hints.' },
  { id: 'copper', name: 'Copper', sprite: 'ore_copper', group: 'Ore', kind: 'mined', note: 'Bright ductile ore from Limestone caves.' },
  { id: 'iron', name: 'Iron', sprite: 'ore_iron', group: 'Ore', kind: 'mined', note: 'Heavy ore forged into sturdy picks and steel.' },
  { id: 'gold', name: 'Gold', sprite: 'ore_gold', group: 'Ore', kind: 'mined', note: 'Gleaming seams prized for potions and keys.' },
  { id: 'meteorite', name: 'Meteorite', sprite: 'ore_meteorite', group: 'Ore', kind: 'mined', note: 'Pallasite stone glittering with green olivine.' },
  { id: 'prismore', name: 'Prism Ore', sprite: 'ore_prism', group: 'Ore', kind: 'mined', note: 'Iridescent crystal first glimpsed in Basalt.' },

  { id: 'ruby', name: 'Ruby', sprite: 'gem_ruby', group: 'Gems', kind: 'mined', note: 'Deep crimson gem treasured for brewing.' },
  { id: 'emerald', name: 'Emerald', sprite: 'gem_emerald', group: 'Gems', kind: 'mined', note: 'Verdant crystal cut from deep slate.' },
  { id: 'diamond', name: 'Diamond', sprite: 'gem_diamond', group: 'Gems', kind: 'mined', note: 'Hardest gem in the earth.' },

  { id: 'tool_branch', name: 'Branch Tools', sprite: 'tool_branch', group: 'Tools forged', kind: 'start', note: 'Humble starter hammer and chisel.' },
  { id: 'tool_bone', name: 'Bone Tools', sprite: 'tool_bone', group: 'Tools forged', kind: 'seen', note: 'Opens the Limestone Caves.' },
  { id: 'tool_copper', name: 'Copper Tools', sprite: 'tool_copper', group: 'Tools forged', kind: 'seen', note: 'Opens the Slate Caverns.' },
  { id: 'tool_iron', name: 'Iron Tools', sprite: 'tool_iron', group: 'Tools forged', kind: 'seen', note: 'Opens the Granite Halls.' },
  { id: 'tool_steel', name: 'Steel Tools', sprite: 'tool_steel', group: 'Tools forged', kind: 'seen', note: 'Opens the Basalt Depths.' },
  { id: 'tool_diamond', name: 'Diamond Tools', sprite: 'tool_diamond', group: 'Tools forged', kind: 'seen', note: 'Opens Magmastone and The Crust.' },
  { id: 'prism_key', name: 'Prism Key', sprite: 'icon_prism_key', group: 'Tools forged', kind: 'seen', note: 'Unlocks the Ancient Core.' },

  { id: 'fossil', name: 'Fossil', sprite: 'icon_fossil', group: 'Specials & Potions', kind: 'seen', note: 'Rare find yielding a cache of Bone.' },
  { id: 'treasure', name: 'Buried Treasure', sprite: 'icon_treasure', group: 'Specials & Potions', kind: 'seen', note: 'Hidden chest brimming with ore or gems.' },
  { id: 'drill', name: 'Star Drill', sprite: 'icon_drill', group: 'Specials & Potions', kind: 'seen', note: 'Clears one full row or column.' },
  { id: 'blast', name: 'Blast Charge', sprite: 'icon_blast', group: 'Specials & Potions', kind: 'seen', note: 'Mines a 3×3 patch cleanly.' },
  { id: 'sledgehammer', name: 'Sledgehammer', sprite: 'icon_sledge', group: 'Specials & Potions', kind: 'seen', note: 'Drops 3 columns down to settle the rock.' },
  { id: 'extractor', name: 'Matter Extractor', sprite: 'icon_extractor', group: 'Specials & Potions', kind: 'seen', note: 'Pulls connected ore and gems straight to your haul.' },
  { id: 'rescue', name: 'Potion of Protection', sprite: 'icon_protection', group: 'Specials & Potions', kind: 'seen', note: 'Catches one cave-in and deals a fresh tray.' },
  { id: 'luck', name: 'Potion of Fortune', sprite: 'icon_fortune', group: 'Specials & Potions', kind: 'seen', note: 'Draws friendlier shapes and twice the finds.' },
  { id: 'sight', name: 'Potion of Sight', sprite: 'icon_sight', group: 'Specials & Potions', kind: 'seen', note: 'Reveals two pieces ahead in the NEXT bay.' },
  { id: 'gravity', name: 'Potion of Gravity', sprite: 'icon_gravity', group: 'Specials & Potions', kind: 'seen', note: 'May collapse placed blocks and neighbors.' },

  ...ZONES.map((z, i) => ({
    id: String(i),
    name: z.name,
    sprite: z.core ? 'icon_portal' : (i === 0 ? 'block_topsoil' : `block_${z.rock === 'stone' ? 'limestone' : z.rock === 'deep' ? 'slate' : z.rock === 'obsidian' ? 'basalt' : z.rock === 'ember' ? 'magma' : z.rock}`),
    group: 'Layers reached',
    kind: 'zones',
    note: z.note,
  })),
  ...MODIFIERS.map((m) => ({
    id: m.id,
    name: m.name,
    sprite: m.strong ? 'gem_diamond' : 'ore_gold',
    group: 'Seasonal boosts',
    kind: 'twists',
    note: m.desc,
  })),
];

export function discovered(life, e) {
  if (e.kind === 'start') return true;
  if (e.kind === 'mined') return (life.mined?.[e.id] || 0) > 0;
  if (e.kind === 'seen') return !!life.seen?.[e.id];
  if (e.kind === 'zones') return !!life.zones?.[e.id];
  return !!life.twists?.[e.id];
}
