# Deepcore Blocks — Design & Cohesion Contract

This document is the authoritative visual, ergonomic, and anti-drift contract for `Deepcore-agy`. Paired with `design/tokens.json` and `src/styles/tokens.css`, it locks in the "bones" before we restore tactile game feel (Step 2) and execute the visual spruce-up & Cart diorama rework (Step 3).

## Locked Foundation Decisions (A1–A5)

- **A1 — Base Palette & Corner Geometry:** **Choice D Bright Workshop Slate** (`#555D69` ground, `#434A55` panel, `#6F798A` line, `#FFD257` gold) with crisp pixel-craft radii (`--r-sm: 4px`, `--r-md: 5px`, `--r-lg: 7px`).
- **A2 — Board HUD Readout:** **Compact hybrid top-bar pill** centered in `.board-top-row` between `Pause` and `Hint`, showing Board Tag + Live Score + Streak-Grace (`×3`) + next-star cue without adding a tall extra row.
- **A3 — Resource Strip:** **Fixed 11-slot Camp Resource Strip** (preserving spatial muscle memory) with clearly legible `0`-count silhouettes and a subtle gold bottom accent marking the 2–3 resources needed for the Next Tool Gate. Haul stays visually inside the Mine Cart.
- **A4 — Equipment & Potion Access:** **Always-visible 3-slot inline Belt** on **both** Phone (alongside `Next / Then` on the same row, keeping the full `366×366px` board) and Tablet Landscape (centered `Next / Then` above a crisp 3-slot belt rail).
- **A5 — Surface Grounding & Polish:** **Grounded pixel-craft diorama** — crisp pixel-tiled bottom rubble (`repeat-x`, never horizontally stretched), zero drop shadows on top-bar system icons, and restrained, flat borders/shadows aligned with pixel art.

## Interaction Rules (v3.3)

- **A tap explains, it never spends.** Tapping a belt item opens one small card. Equipment is used only by dragging it onto the board; a potion only by its `Drink!` button.
- **The cart holds the haul.** Mined ore flies to the cart, never to the resource strip. Tapping the cart lists what is in it, and from 1★ offers the way to camp.
- **Breaking has three beats:** cracks (about 0.4 s), rubble that falls and fades, then ore to the cart. Gems swell and sparkle before they fly. The move is already saved and the next piece can be dragged throughout.
- **Rotate** turns one tray piece 90° clockwise for one full charge.
- **No `position: fixed`** outside dialogs. Layers are `absolute` inside a page that cannot scroll, so turning an iPhone cannot shift touches.

## Non-Negotiable Visual Cohesion Rules

1. **Single Token Source of Truth:** Raw hex colors, radii, spacing, touch-target floors, and `z-index` values belong in `design/tokens.json` → `src/styles/tokens.css`. `tools/ds-lint.mjs` ratchets `src/styles.css` so drift can only go down, never up.
2. **Pixel-Art Density Parity:** Render sprites with `image-rendering: pixelated` at crisp scales (targeting `64px` = exact `2×` integer scale on tablet `526×526px` boards). Never stretch raster pixel art with `object-fit: fill` or mix mushy blur halos onto crisp sprites.
3. **Recessed Figure-Ground Clarity:** Empty `8×8` board cells remain flat, recessed negative space; texture, bevels, and highlights belong strictly on solid foreground blocks, ores, gems, and specials.
4. **Touch Ergonomics & Accessibility:**
   - Every interactive control must provide at least `44×44px` (`--tap-min`) hit area.
   - Use `:focus-visible` only (never harsh blue `:focus` rings on touch modal opens).
   - Every readable `font-size` must scale via `--ts` (`html[data-large-text="true"] { --ts: 1.15; }`).
   - `Reduce Motion` must stop infinite animations cleanly (`animation-name: none`), never using `0.01ms` strobe hacks.
5. **Safe Areas & Idempotent Layouts:**
   - Respect `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` on notched phones and iPadOS multitasking bars.
   - Board sizing must measure the container track (not a shrink-wrapped child canvas) so repeated resizes/rotations produce identical pixel dimensions.
6. **Version & Terminology Integrity:**
   - Derive all player-facing version strings from `CONFIG.displayVersion` (`Deepcore Blocks vX.Y.Z`). Keep `agy` strictly internal to analytics/SW cache keys.

## Phased Roadmap

### Step 1 — Design System Bones & Automated Guardrails *(this pass)*
- `design/tokens.json`, `design/DESIGN_CONTRACT.md`, `src/styles/tokens.css`
- Unified version metadata (`CONFIG.displayVersion`), `black-translucent` status-bar meta, `"orientation": "any"` in `manifest.webmanifest`, global `:focus-visible` contract
- `tools/ds-lint.mjs` (+ ratchet baseline `tools/ds-baseline.json`)
- `tests/guardrails.mjs` (multi-viewport safe-area/spec/a11y checks + burn-down metrics)
- `tests/screens.mjs` (deterministic seeded golden screenshot harness in `reference/screens/`)

### Step 2 — Tactile Feel Restoration, Locked Layout (A2–A5) & P0 Fixes
- Restore `DeepCore`'s comfort mechanics: `placeGhost` (140ms pickup glide), `flyBack` (190ms return glide), `dropIn` (`NEXT → slot` refill motion), 92% crisp placement preview, `±0.45`-cell magnetic snap, `rateMove` (`Perfect!`/`Great fit!`), `playCombo` glowing board border, diagonal `playAllClear`, Hint coal flight, tap-to-skip, tap-block-for-name, and animated pixel-art Ancient Core lava.
- Wire A2 (top-bar pill), A3 (brighter silhouettes + gold gate highlight), A4 (always-visible 3-slot inline Belt on Phone & Tablet), and A5 (pixel-tiled `repeat-x` rubble + flat borders).
- Fix P0 bugs: Streak Re-Roll charge wipe (`state.js`), iPad Landscape shrink loop (`render.js`), Ancient Core / tall-sheet Dynamic Island clearance, Camp Forge `"Belt Full"` UX, Apple Pencil `pointerType === 'touch'`, Star Drill deadzone, Cave-In overlay & `#thenWhisper` cleanup.
- Flip `tests/guardrails.mjs` burn-down checks (`>=44px` hit areas, idempotent tablet resize, `--ts` text scaling) to strict enforcement and ratchet `tools/ds-baseline.json` down.

### Step 3 — Visual Spruce-Up & Mine Cart Diorama Rework
- Rework the **Mine Cart, Curved Track, Exit Doorway, and Standing Stars** into cohesive, crisp pixel-art sprites matching the `32×32` game aesthetic (eliminating smooth canvas gradients that clash with the UI).
- Layer tasteful pixel-craft atmosphere & depth across Home, Board, Map, Camp Forge, and Ancient Core (warm lamp vignette, subtle biome particles inside the Cart diorama, Map Camp ready badge, tighter Home composition, native 2-column Tablet Atlas & Workshop) so every screen feels handcrafted, cozy, and alive without cluttering the puzzle grid.
