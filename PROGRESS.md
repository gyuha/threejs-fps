# PROGRESS

Self-evaluating build loop for the first-person starship interior demo (`plan.md`).

## Iteration 1 — base build
- Vite + three 0.180, modules: `main / player / ship / space / interact / post / textures`.
- Procedural textures (painted panel, worn metal, floor grate, fabric, screen) with canvas albedo/roughness/normal.
- Ship layout: corridor + cockpit (viewport) + crew quarters (bed) + galley + bathroom. Greebles, pipes, conduits, emissive strips, portholes.
- First-person controller: pointer lock, WASD, eye height 1.7, head bob, circle-vs-AABB collision.
- Space: parallax starfield, planet, nebulae, ~78s drift.
- Post: GTAO + bloom + ACES (OutputPass) + vignette/grain. FogExp2 corridor depth.
- 3 interactions: bed (sleep/rest-cycle), galley (eat), bathroom (freshen).

### Fixes during iteration 1
- `planet.position` → `planet.group.position` (crash).
- **Fog ate all space** → `fog:false` on star/planet materials.
- **Planet surface black**: layer-isolated lights don't work (three filters lights by *camera* layers). Replaced planet lighting with a self-lit ShaderMaterial (fixed sun dir + terminator). Bypasses scene lighting entirely.
- Planet was occluded by the console (too low) → raised planet Y into upper viewport.
- **Corridor-end white blowout**: the cool space `DirectionalLight` (1.5) made a specular hotspot on the glossy floor. Lowered to 0.7 + rougher floor grate.
- Reduced glass envMap reflection; subtler sun glow; brighter/denser stars.

## Iteration 2 — room dressing, lighting balance, verification
- **Corridor-end blowout** fixed: dropped the cool space `DirectionalLight` to 0.4,
  raised bloom threshold to 1.0 — cockpit/planet now reads through the corridor.
- **Bed** rebuilt: pushed to far wall, headboard + reading light, light sheet +
  teal blanket, pillow — now reads clearly as a bed.
- **Dressing**: crew desk + stool + wall screen, ceiling pipes, more greeble
  clusters; galley pipes + stacked crates; raised ambient so corners aren't black.
- Exposure 1.05 → 0.98.

### Verified in-browser (headless Chromium)
- **Perf**: 144 fps @ 1280×720 (target 60) — large headroom.
- **Movement**: W drives forward 7.78 m down the corridor, stays centred.
- **Collision**: strafing into the +X wall clamps at x=1.28 (wall face 1.6 − r 0.32). No pass-through.
- **Interactions**: bed → fade + "8 HOURS PASS" + rest cycle + time/energy; galley →
  "ENERGY RESTORED" (no fade); bathroom → fade + "REFRESHED" + 18 min. All error-free.
- **Rest cycle**: `setRestCycle(1)` dims + warms lighting, emissives persist.
- **Space**: planet (self-lit shader + atmosphere rim) + starfield read as flight.

## Iteration 3 — porthole fix
- **Portholes were decorative** (no wall opening → showed the wall behind the glass).
  Rebuilt `corridorWallX` to cut a real window-band opening (sill + header fillers),
  and replaced the torus ring with a square chunky metal frame + glass + corner bolts.
- Now both corridor portholes look out onto the drifting starfield. Shared `glassMat`
  hoisted to the materials block (was a TDZ ref from the wall builder).

## Iteration 4 — nebula visibility
- Nebulae rendered but were too dark (low-alpha additive over black). Brightened
  hues + per-blob alpha, added star-forming cores, repositioned into the viewport
  view cone. Now a faint colored haze reads as "occasional distant nebula."
- Re-verified: 0 console errors, 144 fps.

## Iteration 5 — start/controls robustness (bug: "click does nothing")
- Root cause: console showed **"root document not valid for pointer lock"** — the
  user's browser (embedded/preview context) blocks Pointer Lock. The overlay only
  hid on the `lock` event, which never fired → nothing happened. A first patch that
  re-showed the overlay on `pointerlockerror` just made it flicker back (same symptom).
- Fix: rewrote `player.js` with an **own yaw/pitch look controller** — Pointer Lock
  when available, **drag-to-look fallback** (hold mouse + move) when blocked. `enter()`
  dismisses the overlay and sets `controls.active`; interactions gate on `active`,
  not `isLocked`. `pointerlockerror` → stay in drag mode, overlay stays dismissed.
- Verified with Pointer Lock blocked (same as the user): click hides overlay & it
  stays hidden, `active=true`, simulated drag rotates the view 15°, scene renders.

## Rubric status (plan.md "The look") — all met
- ACES + bloom + GTAO + vignette/grain + fog ✓
- key/fill/accent per room, warm interior vs cool space ✓
- ≥3 PBR families (painted panel / worn metal / fabric / grate) + PMREM env ✓
- palette: off-white hull, orange accents, teal practicals ✓
- emissive strips/panels/screens glow with bloom ✓

## Demo scope — all met
- FP pointer-lock, WASD, eye 1.7, head bob, capsule-vs-box collision ✓
- corridor + cockpit(viewport) + crew(bed) + galley + bathroom, greebled ✓
- 3 raycast interactions (sleep/eat/freshen) w/ hover highlight + "E:" prompt ✓
- one-line HUD ✓
- cockpit viewport + 2 portholes; drifting starfield, planet w/ atmosphere rim
  (~78 s traverse), nebulae ✓
