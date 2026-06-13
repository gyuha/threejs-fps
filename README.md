# Starship Interior — first-person demo

A tiny first-person walk through the interior of a used-future starship in flight,
built with Three.js. Everything is procedural — no downloaded models or textures.
The point of the project is how it looks.

## Run

```bash
npm install
npm run dev
```

Open the printed local URL, click to start (pointer lock).

## Controls

- **WASD / arrows** — move
- **Mouse** — look
- **Shift** — move faster
- **E** — interact (look at the bed, the galley dispenser, or the bathroom)
- **ESC** — release the mouse

## What's inside

- A main corridor connecting a **cockpit** (large viewport onto space), **crew
  quarters** (bed), a **galley**, and a **tiny bathroom**.
- Three interactions: sleep (8 hours pass, lighting shifts to a rest cycle and
  back), eat (energy restored), freshen up.
- Out the windows: a parallax starfield, a large planet with an atmosphere rim
  glow sliding past over ~75 s, and distant nebulae.

## Tech

Vite + Three.js. Procedural canvas textures (albedo / roughness / normal), kit-bashed
primitive geometry. Post: ACES tone mapping, GTAO, bloom, vignette + film grain, fog.
PMREM environment for metal reflections.

| Module | Role |
|--------|------|
| `main.js` | bootstrap, render loop, PMREM env |
| `ship.js` | interior geometry, materials, lights, colliders, interaction targets |
| `space.js` | starfield, planet, nebulae, drift |
| `player.js` | pointer-lock FP controller, head bob, capsule-vs-box collision |
| `interact.js` | centre-screen raycast, hover highlight, prompts, HUD, fade |
| `post.js` | post-processing pipeline |
| `textures.js` | procedural texture toolkit |
