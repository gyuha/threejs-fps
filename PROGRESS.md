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

## TODO / open evaluation points
- Rubric pass: lighting per room, material variety read, palette cohesion.
- Verify interactions + fade + rest cycle in-browser.
- Perf check (60fps target).
- Crew quarters / galley / bathroom dressing review.
