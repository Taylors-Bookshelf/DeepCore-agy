---
name: mobile-game-ui-review
description: Systematic mobile puzzle game UI/UX design playbook and mandatory adversarial critique workflow for Deepcore Blocks. Use before presenting any visual review or shipping UI changes.
---

# Mobile Game UI/UX Review Playbook & Adversarial Critique

Use this skill whenever designing, iterating on, or verifying UI layouts, HUD elements, canvas scenes, or map screens in Deepcore Blocks.

## 1. Screen-Budget Reference (Real Devices)

Always validate vertical allocation mathematically BEFORE rendering:

### Standard Modern iPhone w/ Dynamic Island (`393×852` CSS px, `dpr: 2` or `3`)
- **Top Safe Area (Status Bar + Dynamic Island):** `54px` (must remain completely free of interactive buttons/HUD).
- **Top HUD Bar:** `44px`
- **Static Camp Resource Strip:** `38px`
- **8×8 Playable Board:** `376×376px` (`47px × 8`, `2px` crisp recessed border)
- **Next / Then + Miner's Backpack Row:** `66px` (tightly nested directly beneath the board — zero orphaned empty margin!)
- **Mine Cart & Curved Track Scene:** `92px` (clean room for overflowing 3★ haul + upright foreground stars + track curving into Exit Doorway)
- **3-Piece Tray:** `100px`
- **Bottom Grounding Footer + Home Indicator Safe Zone:** `46px` (subtle pixel rock/rubble floor mounds clearing the bottom edge + iOS Home Indicator)
- **Inter-section Gaps:** `6px` × 6 = `36px`
- **Total:** `54 + 44 + 38 + 376 + 66 + 92 + 100 + 46 + 36 = 852px` (100% purposeful allocation, **0px accidental dead band**!)

### Compact Phone (`375×667` iPhone SE, no Dynamic Island)
- Top Safe Area: `12px`, Bottom Clearance: `14px`, Board scales smoothly down to `~320px–336px` while preserving proportional gaps and full touch-target legibility (`>=42px`).

### Tablet Landscape (`1024×768` iPad)
- Two-column layout: Board centered cleanly in primary stage; HUD, Resource Strip, Cart Track, and Piece Tray balanced without over-stretching.

## 2. Capture Protocol (100% Real Engine + Device Chrome)
1. Never hand-code standalone HTML/CSS re-creations of game screens. Always launch the live `DeepCore-agy` app in headless Chromium (`tests/browser.mjs` + `tools/serve.mjs`).
2. On tall-iPhone captures (`393×852`), render a non-intrusive realistic **iOS Status Bar + Dynamic Island pill (`126×36px` centered at `top: 11px`) + Bottom Home Indicator (`134×5px` at `bottom: 8px`)** so safe-area collisions are immediately exposed.
3. Capture all key states needed to evaluate dynamics:
   - Early haul (`1★` or first few mined resources), mid haul (`2★`), overflowing haul (`3★`)
   - Transient overlays open (Backpack drawer, `?` whisper, Cart "Current Haul" popover, Anchored Map Board Card)
   - Empty vs. populated board contrast (confirming empty squares look unmistakably recessed & empty)

## 3. Mandatory Independent Adversarial Critique (`ui-critic`)

NEVER self-approve your own screenshots. Author bias blinds the builder to flaws they got used to while coding.

1. Define/invoke a fresh read-only `ui-critic` subagent (`define_subagent` with `EnableWriteTools: false`, or `research` subagent with a strict adversarial critic prompt).
2. Give `ui-critic`:
   - The exact file paths to ALL captured screenshots.
   - The checklist from `.agents/rules/game-ui-fundamentals.md`.
   - The user's explicit requirements for the current pass.
3. Instruct `ui-critic` to inspect EVERY screenshot via `read_file` and actively look for reasons to **REJECT**:
   - Any Dynamic Island / notch or Home Indicator overlap
   - Any awkward empty dead space above, below, or beside HUD elements
   - Empty board squares reading like filled/raised blocks instead of recessed empty space
   - Resources overlapping a container's foreground rim instead of sitting *inside* it
   - Track/rail perspective or scale mismatch against the cart, abrupt dead-end tracks, or visual clutter
   - Clipped text, overlapping badges, unclear affordances, or misaligned popover carets
   - Unexplored strata spoilers, disjointed shafts, or missing layers (e.g., Core)
4. `ui-critic` MUST output either:
   - **`REJECT`** with numbered, pixel-specific defects (which you MUST fix and re-capture + re-audit), OR
   - **`PASS`** only when zero fundamental UI/UX defects remain.
5. Only present the visual review artifact (or push live code) after `ui-critic` returns **`PASS`**.
