// Every sprite the game draws, preloaded before first paint. Remove a line here (and in sw.js) when its art goes.
export const SPRITE_PATHS = {
  // Blocks
  block_topsoil: 'assets/sprites/blocks/block_topsoil.png',
  camp: 'assets/sprites/camp_scene.png',
  block_dirt: 'assets/sprites/blocks/block_dirt.png',
  block_limestone: 'assets/sprites/blocks/block_limestone.png',
  block_slate: 'assets/sprites/blocks/block_slate.png',
  block_granite: 'assets/sprites/blocks/block_granite.png',
  block_basalt: 'assets/sprites/blocks/block_basalt.png',
  block_magma: 'assets/sprites/blocks/block_magma.png',
  block_crust: 'assets/sprites/blocks/block_crust.png',

  // Ores & Natural Finds
  ore_branch: 'assets/sprites/ores/ore_branch.png',
  ore_bone: 'assets/sprites/ores/ore_bone.png',
  ore_coal: 'assets/sprites/ores/ore_coal.png',
  ore_copper: 'assets/sprites/ores/ore_copper.png',
  ore_iron: 'assets/sprites/ores/ore_iron.png',
  ore_gold: 'assets/sprites/ores/ore_gold.png',
  ore_meteorite: 'assets/sprites/ores/ore_meteorite.png',
  ore_prism: 'assets/sprites/ores/ore_prism.png',

  // Gems
  gem_ruby: 'assets/sprites/gems/gem_ruby.png',
  gem_emerald: 'assets/sprites/gems/gem_emerald.png',
  gem_diamond: 'assets/sprites/gems/gem_diamond.png',

  // Equipment, Finds & Workshop Specials
  icon_drill: 'assets/sprites/specials/icon_drill.png',
  icon_blast: 'assets/sprites/specials/icon_blast.png',
  icon_sledge: 'assets/sprites/specials/icon_sledge.png',
  icon_extractor: 'assets/sprites/specials/icon_extractor.png',
  icon_puffs: 'assets/sprites/specials/icon_puffs.png',
  icon_fossil: 'assets/sprites/specials/icon_fossil.png',
  icon_treasure: 'assets/sprites/specials/icon_treasure.png',
  icon_treasure_open: 'assets/sprites/specials/icon_treasure_open.png',
  icon_treasure_open_front: 'assets/sprites/specials/icon_treasure_open_front.png',
  icon_reroll: 'assets/sprites/specials/icon_reroll.png',
  icon_prism_key: 'assets/sprites/specials/icon_prism_key.png',
  icon_workbench: 'assets/sprites/specials/icon_workbench.png',
  icon_brewing: 'assets/sprites/specials/icon_brewing.png',
  icon_portal: 'assets/sprites/specials/icon_portal.png',

  // Potions
  icon_protection: 'assets/sprites/potions/icon_protection.png',
  icon_fortune: 'assets/sprites/potions/icon_fortune.png',
  icon_sight: 'assets/sprites/potions/icon_sight.png',
  icon_gravity: 'assets/sprites/potions/icon_gravity.png',

  // 6-Tier Hammer & Chisel Tools
  tool_branch: 'assets/sprites/tools/tool_branch.png',
  tool_bone: 'assets/sprites/tools/tool_bone.png',
  tool_copper: 'assets/sprites/tools/tool_copper.png',
  tool_iron: 'assets/sprites/tools/tool_iron.png',
  tool_steel: 'assets/sprites/tools/tool_steel.png',
  tool_diamond: 'assets/sprites/tools/tool_diamond.png',

  // Cohesive Pixel HUD Icons
  hud_anvil: 'assets/sprites/hud/hud_anvil.png',
  hud_hint: 'assets/sprites/hud/hud_hint.png',
  hud_home: 'assets/sprites/hud/hud_home.png',
  hud_star: 'assets/sprites/hud/hud_star.png',
  hud_satchel: 'assets/sprites/hud/hud_satchel.png',
  hud_cart: 'assets/sprites/hud/hud_cart.png',

};

// Map internal material/resource/item ids to finalized sprite keys
export const MAT_SPRITE = {
  grass: 'block_topsoil',
  dirt: 'block_dirt',
  log: 'ore_branch',
  wood: 'ore_branch',
  stone: 'block_limestone',
  deep: 'block_slate',
  granite: 'block_granite',
  obsidian: 'block_basalt',
  ember: 'block_magma',
  crust: 'block_crust',

  bone: 'ore_bone',
  coal: 'ore_coal',
  copper: 'ore_copper',
  iron: 'ore_iron',
  gold: 'ore_gold',
  meteorite: 'ore_meteorite',
  prismore: 'ore_prism',
  ruby: 'gem_ruby',
  emerald: 'gem_emerald',
  diamond: 'gem_diamond',

  fossil: 'icon_fossil',
  treasure: 'icon_treasure',
  drill: 'icon_drill',
  blast: 'icon_blast',
  sledgehammer: 'icon_sledge',
  extractor: 'icon_extractor',
  puffs: 'icon_puffs',
  rescue: 'icon_protection',
  luck: 'icon_fortune',
  sight: 'icon_sight',
  gravity: 'icon_gravity',
  rotate: 'icon_reroll',
  prism_key: 'icon_prism_key',
  bench: 'icon_workbench',
  table: 'icon_brewing',
  portal: 'icon_portal',

  tool_branch: 'tool_branch',
  tool_bone: 'tool_bone',
  tool_copper: 'tool_copper',
  tool_iron: 'tool_iron',
  tool_steel: 'tool_steel',
  tool_diamond: 'tool_diamond',
  tool_galaxy: 'tool_diamond',
};

export const SPRITES = {};
let loadPromise = null;

const loadOne = (key, src) => new Promise((resolve) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => { SPRITES[key] = img; resolve(true); };
  img.onerror = () => resolve(false);
  img.src = src;
});

// Resolves with how many failed. The renderers draw plain colour for a missing picture, and each one is retried later.
export function preloadSprites() {
  if (loadPromise) return loadPromise;
  const entries = Object.entries(SPRITE_PATHS);
  loadPromise = Promise.all(entries.map(([key, src]) => loadOne(key, src))).then((oks) => {
    const missing = entries.filter((_, i) => !oks[i]);
    missing.forEach(([key, src]) => setTimeout(() => loadOne(key, `${src}?retry=1`), 4000));
    return { total: entries.length, failed: missing.length };
  });
  return loadPromise;
}

export function spriteKeyFor(id) {
  return SPRITE_PATHS[id] ? id : (MAT_SPRITE[id] || null);
}

export function spriteImg(id) {
  const k = spriteKeyFor(id);
  return k ? SPRITES[k] || null : null;
}

export function spriteUrl(id) {
  const k = spriteKeyFor(id);
  return k ? SPRITE_PATHS[k] : '';
}
