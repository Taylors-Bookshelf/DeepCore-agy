// All 51 finalized 32x32 handcrafted pixel-art sprites.
// Preloaded cleanly before first paint so zero fallback code-drawn art is ever needed.
export const SPRITE_PATHS = {
  // Blocks (9)
  block_topsoil: 'assets/sprites/blocks/block_topsoil.png',
  block_dirt: 'assets/sprites/blocks/block_dirt.png',
  block_wood: 'assets/sprites/blocks/block_wood.png',
  block_limestone: 'assets/sprites/blocks/block_limestone.png',
  block_slate: 'assets/sprites/blocks/block_slate.png',
  block_granite: 'assets/sprites/blocks/block_granite.png',
  block_basalt: 'assets/sprites/blocks/block_basalt.png',
  block_magma: 'assets/sprites/blocks/block_magma.png',
  block_crust: 'assets/sprites/blocks/block_crust.png',

  // Ores & Natural Finds (8)
  ore_branch: 'assets/sprites/ores/ore_branch.png',
  ore_bone: 'assets/sprites/ores/ore_bone.png',
  ore_coal: 'assets/sprites/ores/ore_coal.png',
  ore_copper: 'assets/sprites/ores/ore_copper.png',
  ore_iron: 'assets/sprites/ores/ore_iron.png',
  ore_gold: 'assets/sprites/ores/ore_gold.png',
  ore_meteorite: 'assets/sprites/ores/ore_meteorite.png',
  ore_prism: 'assets/sprites/ores/ore_prism.png',

  // Gems (3)
  gem_ruby: 'assets/sprites/gems/gem_ruby.png',
  gem_emerald: 'assets/sprites/gems/gem_emerald.png',
  gem_diamond: 'assets/sprites/gems/gem_diamond.png',

  // Equipment, Finds & Workshop Specials (11)
  icon_drill: 'assets/sprites/specials/icon_drill.png',
  icon_blast: 'assets/sprites/specials/icon_blast.png',
  icon_sledge: 'assets/sprites/specials/icon_sledge.png',
  icon_extractor: 'assets/sprites/specials/icon_extractor.png',
  icon_fossil: 'assets/sprites/specials/icon_fossil.png',
  icon_treasure: 'assets/sprites/specials/icon_treasure.png',
  icon_treasure_open: 'assets/sprites/specials/icon_treasure_open.png',
  icon_treasure_open_front: 'assets/sprites/specials/icon_treasure_open_front.png',
  icon_reroll: 'assets/sprites/specials/icon_reroll.png',
  icon_prism_key: 'assets/sprites/specials/icon_prism_key.png',
  icon_workbench: 'assets/sprites/specials/icon_workbench.png',
  icon_brewing: 'assets/sprites/specials/icon_brewing.png',
  icon_portal: 'assets/sprites/specials/icon_portal.png',

  // Potions (4)
  icon_protection: 'assets/sprites/potions/icon_protection.png',
  icon_fortune: 'assets/sprites/potions/icon_fortune.png',
  icon_sight: 'assets/sprites/potions/icon_sight.png',
  icon_gravity: 'assets/sprites/potions/icon_gravity.png',

  // 6-Tier Hammer & Chisel Tools (6)
  tool_branch: 'assets/sprites/tools/tool_branch.png',
  tool_bone: 'assets/sprites/tools/tool_bone.png',
  tool_copper: 'assets/sprites/tools/tool_copper.png',
  tool_iron: 'assets/sprites/tools/tool_iron.png',
  tool_steel: 'assets/sprites/tools/tool_steel.png',
  tool_diamond: 'assets/sprites/tools/tool_diamond.png',

  // Cohesive Pixel HUD Icons (11)
  hud_anvil: 'assets/sprites/hud/hud_anvil.png',
  hud_map: 'assets/sprites/hud/hud_map.png',
  hud_sound: 'assets/sprites/hud/hud_sound.png',
  hud_settings: 'assets/sprites/hud/hud_settings.png',
  hud_hint: 'assets/sprites/hud/hud_hint.png',
  hud_home: 'assets/sprites/hud/hud_home.png',
  hud_star: 'assets/sprites/hud/hud_star.png',
  hud_satchel: 'assets/sprites/hud/hud_satchel.png',
  hud_backpack: 'assets/sprites/hud/hud_backpack.png',
  hud_guide: 'assets/sprites/hud/hud_guide.png',
  hud_cart: 'assets/sprites/hud/hud_cart.png',
  hud_cart_back: 'assets/sprites/hud/hud_cart_back.png',
  hud_cart_front: 'assets/sprites/hud/hud_cart_front.png',
  hud_rubble: 'assets/sprites/hud/hud_rubble.png',
  hud_exit: 'assets/sprites/hud/hud_exit.png',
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
  rescue: 'icon_protection',
  luck: 'icon_fortune',
  sight: 'icon_sight',
  gravity: 'icon_gravity',
  reroll: 'icon_reroll',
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

export function preloadSprites() {
  if (loadPromise) return loadPromise;
  const entries = Object.entries(SPRITE_PATHS);
  loadPromise = Promise.all(entries.map(([key, src]) => new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { SPRITES[key] = img; resolve(img); };
    img.onerror = () => reject(new Error(`Failed to load sprite ${key} (${src})`));
    img.src = src;
  }))).then(() => SPRITES);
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
