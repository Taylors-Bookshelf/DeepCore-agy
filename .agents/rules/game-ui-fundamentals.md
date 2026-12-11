---
trigger: always_on
description: Hard mobile game UI/UX fundamentals and visual quality invariants for Deepcore Blocks.
---

# Deepcore Blocks — Mobile Game UI/UX Fundamentals

Every visual mockup, real-engine screenshot capture, CSS layout change, canvas graphic, or HUD update in this workspace MUST satisfy these non-negotiable invariants before being shown to the user or committed.

## 1. Device Safe Areas & Thumb Ergonomics
- **Top Safe Area (Dynamic Island / Notch):** Always reserve real top safe-area clearance (`max(env(safe-area-inset-top), ...)` in CSS; `54px–59px` on modern iPhone `393×852` frames). No interactive button, counter, or label may ever risk colliding with the Dynamic Island or status bar.
- **Bottom Thumb Zone & Grounding:** Keep the 3-piece tray comfortably lifted off the bottom hardware edge (`~36px–56px` above the screen bottom on tall phones, clearing the iOS Home Indicator). Never leave a stark, accidental empty void under the tray—ground it subtly with environmental art (e.g., pixel rock/rubble mounds) or clean intentional framing.
- **Touch Targets:** Minimum `44×44px` hit areas on interactive controls, with unmistakable target boundaries (e.g., tapping the Mine Cart opens the Current Haul summary; tapping the Exit Doorway leaves/banks).

## 2. Vertical Space Budget & Gestalt Proximity
- **Zero Accidental Dead Bands:** Never allow `flex: 1` around a fixed-aspect square `8×8` canvas to manufacture awkward empty horizontal slabs above or below the board.
- **Tight Cohesive Grouping:** Top bar + Resource Strip + Board + Upcoming/Satchel row + Mine Cart Track + Piece Tray must read as one tight, deliberate vertical composition with consistent `6px–10px` gaps (no orphaned floating elements surrounded by excessive blank slate).
- **Consistent Craft Geometry:** Keep corner radii crisp and non-bubbly (`4px–5px` for buttons/slots/wells, `7px–8px` for cards/dialogs), aligned with pixel-art aesthetics.

## 3. Figure-Ground Clarity (Empty vs. Filled)
- **Empty/Mined Grid Cells = Recessed Negative Space:** Unoccupied cells on the `8×8` board MUST immediately read as empty, recessed cavities—NEVER raised, beveled, or textured like filled blocks.
- **Blocks = Foreground Solid Matter:** Texture, bevels, saturation, and crisp silhouettes belong strictly on placed blocks, ores, gems, and specials. Adjust empty-cell legibility through calibrated lightness, soft desaturation, and clean subtle grid lines—never by turning empty squares into pseudo-blocks.

## 4. 2D Sprite Layering, Occlusion & Perspective Integrity
- **True Container Occlusion ("Sandwich Layering"):** Objects meant to sit *inside* a 2D container (e.g., mined ores/gems inside the Mine Cart, loot emerging from an Open Chest) MUST be layered between a back interior layer and a foreground rim/wall layer—never flat-stamped across the front rim.
- **Scale & Perspective Match:** Supporting scene art (rails, ties, curves, doorways, standing stars) MUST match the hero sprite's pixel density, scale, and 3/4 camera angle. Avoid dead-end tracks or unmotivated background noise (like random brick patterns).
- **Immediate Visual Feedback:** From the very first mined resource, the player must see visible accumulation inside the cart; progression should scale clearly across low → medium → overflowing haul states.

## 5. Affordances & Discovery Without Clutter
- **Transient Overlays Signal Dismissibility:** Slide-out drawers (like the Miner's Backpack) should open to partial width so the underlying `Next` area remains partially visible, signaling immediate dismissibility. Anchored popovers (like Map Board Info Cards) must point directly to the tapped node's rim without darkening or obscuring the whole screen.
- **No Unrequested Spoilers or Visual Noise:** Keep unexplored strata dark/unlit using their true rock silhouettes (no spoilers, no `???`, no harsh black bars) and ensure tunnels connect continuously across layer boundaries without hollowing out the ground directly under Camp.

## 6. Mandatory Real-Engine Verification & Adversarial Critique
- **Real Captures Only:** Every visual review MUST be captured from the real running engine (never standalone recreated HTML approximations) and include realistic iOS Dynamic Island + Home Indicator overlays on tall-phone previews.
- **Independent Adversarial Review:** Before presenting ANY visual review or shipping UI changes, run the independent `ui-critic` subagent (`.agents/skills/mobile-game-ui-review/SKILL.md`) on the captured screenshots and resolve every REJECT finding first.
