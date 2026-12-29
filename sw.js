const CACHE_NAME = 'deepcore-agy-v3-8-0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './fonts/deepcore-text.woff',
  './fonts/deepcore-sign.woff',
  './assets/sprites/camp_scene.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './src/styles/tokens.css',
  './src/styles.css',
  './src/main.js',
  './src/config.js',
  './src/analytics.js',
  './src/assets.js',
  './src/data.js',
  './src/daily.js',
  './src/digs.js',
  './src/fossils.js',
  './src/puzzles.js',
  './src/games/kit.js',
  './src/games/cart.js',
  './src/games/run.js',
  './src/games/match.js',
  './src/games/golem.js',
  './src/rewards.js',
  './src/core.js',
  './src/meta.js',
  './src/maps.js',
  './src/audio.js',
  './src/save.js',
  './src/state.js',
  './src/ui/effects.js',
  './src/ui/render.js',
  './src/ui/gear.js',
  './src/ui/px/engine.js',
  './src/ui/px/parts.js',
  './src/ui/px/camp.js',
  './src/ui/px/view.js',
  './src/ui/px/skins.js',
  './src/ui/px/home.js',
  './src/ui/px/board.js',
  './src/ui/px/map.js',
  './src/ui/px/forge.js',
  './src/ui/px/fossils.js',
  './src/ui/px/puzzles.js',
  './src/ui/px/golems.js',
  './src/ui/px/cards.js',
  './src/ui/drag.js',
  './src/ui/board.js',
  './src/ui/map.js',
  './src/ui/craft.js',
  './src/ui/daily.js',
  './src/ui/chest.js',
  './src/ui/fossils.js',
  './src/ui/puzzles.js',
  './src/ui/screens.js',
  './src/ui/onboarding.js',
  './assets/sprites/blocks/block_topsoil.png',
  './assets/sprites/blocks/block_dirt.png',
  './assets/sprites/blocks/block_limestone.png',
  './assets/sprites/blocks/block_slate.png',
  './assets/sprites/blocks/block_granite.png',
  './assets/sprites/blocks/block_basalt.png',
  './assets/sprites/blocks/block_magma.png',
  './assets/sprites/blocks/block_crust.png',
  './assets/sprites/ores/ore_branch.png',
  './assets/sprites/ores/ore_bone.png',
  './assets/sprites/ores/ore_coal.png',
  './assets/sprites/ores/ore_copper.png',
  './assets/sprites/ores/ore_iron.png',
  './assets/sprites/ores/ore_gold.png',
  './assets/sprites/ores/ore_meteorite.png',
  './assets/sprites/ores/ore_prism.png',
  './assets/sprites/gems/gem_ruby.png',
  './assets/sprites/gems/gem_emerald.png',
  './assets/sprites/gems/gem_diamond.png',
  './assets/sprites/specials/icon_drill.png',
  './assets/sprites/specials/icon_blast.png',
  './assets/sprites/specials/icon_sledge.png',
  './assets/sprites/specials/icon_extractor.png',
  './assets/sprites/specials/icon_puffs.png',
  './assets/sprites/specials/icon_fossil.png',
  './assets/sprites/specials/icon_treasure.png',
  './assets/sprites/specials/icon_treasure_open.png',
  './assets/sprites/specials/icon_treasure_open_front.png',
  './assets/sprites/specials/icon_reroll.png',
  './assets/sprites/specials/icon_prism_key.png',
  './assets/sprites/specials/icon_workbench.png',
  './assets/sprites/specials/icon_brewing.png',
  './assets/sprites/specials/icon_portal.png',
  './assets/sprites/potions/icon_protection.png',
  './assets/sprites/potions/icon_fortune.png',
  './assets/sprites/potions/icon_sight.png',
  './assets/sprites/potions/icon_gravity.png',
  './assets/sprites/tools/tool_branch.png',
  './assets/sprites/tools/tool_bone.png',
  './assets/sprites/tools/tool_copper.png',
  './assets/sprites/tools/tool_iron.png',
  './assets/sprites/tools/tool_steel.png',
  './assets/sprites/tools/tool_diamond.png',
  './assets/sprites/hud/hud_anvil.png',
  './assets/sprites/hud/hud_hint.png',
  './assets/sprites/hud/hud_home.png',
  './assets/sprites/hud/hud_star.png',
  './assets/sprites/hud/hud_satchel.png',
  './assets/sprites/hud/hud_cart.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isAppShell = request.mode === 'navigate'
    || /\.(html|js|css|webmanifest)$/i.test(url.pathname);

  if (isAppShell) {
    // Network-first for app shell so reloads immediately pick up new versions; fallback to cache offline
    event.respondWith(
      fetch(request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for immutable static PNG sprites & fonts
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
