import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Interaction system: centre-screen raycast, hover highlight, "E:" prompt,
// and the three actions (sleep / eat / freshen up). Drives a one-line HUD and
// the fade-to-black overlay. Lighting rest-cycle is animated via ship.setRestCycle.
// ---------------------------------------------------------------------------

const MAX_DIST = 3.2;
const HILITE = new THREE.Color(0xffb057);

export function createInteractions(camera, ship, controls) {
  const ray = new THREE.Raycaster();
  ray.far = MAX_DIST + 2;
  const center = new THREE.Vector2(0, 0);

  const reticle = document.getElementById('reticle');
  const promptEl = document.getElementById('prompt');
  const hudEl = document.getElementById('hud');
  const fadeEl = document.getElementById('fade');
  const fadeMsg = document.getElementById('fadeMsg');

  // give every highlight mesh a unique material so hover never bleeds across
  // meshes that happened to share a base material.
  const targets = [];
  for (const it of ship.interactables) {
    const meshes = it.highlightMeshes || [it.mesh];
    const stored = [];
    for (const m of meshes) {
      if (Array.isArray(m.material)) m.material = m.material.map((x) => x.clone());
      else m.material = m.material.clone();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mm of mats) {
        stored.push({ mat: mm, emissive: mm.emissive ? mm.emissive.clone() : null, intensity: mm.emissiveIntensity ?? 1 });
      }
    }
    it.mesh.userData.interactable = it;
    targets.push(it.mesh);
    it._stored = stored;
  }

  let hovered = null;
  let busy = false;

  // ---- HUD state ----
  const state = { energy: 68, timeMin: 14 * 60 + 12 };
  function fmtTime(min) {
    min = ((min % 1440) + 1440) % 1440;
    const h = Math.floor(min / 60), m = Math.floor(min % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  function renderHud(msg) {
    const energyCol = state.energy > 50 ? 'accent' : 'label';
    hudEl.innerHTML =
      `<span class="accent">●</span> <span class="label">SYS</span> NOMINAL` +
      ` &nbsp;·&nbsp; <span class="label">ENERGY</span> <span class="${energyCol}">${Math.round(state.energy)}%</span>` +
      ` &nbsp;·&nbsp; <span class="label">SHIP TIME</span> ${fmtTime(state.timeMin)}` +
      (msg ? ` &nbsp;·&nbsp; <span class="accent">${msg}</span>` : '');
  }
  renderHud();

  // ---- rest-cycle animation (lerp current -> target) ----
  let restCur = 0, restTarget = 0, restSpeed = 0.5;

  // ---- highlight helpers ----
  function setHighlight(it, on) {
    for (const s of it._stored) {
      if (!s.mat.emissive) continue;
      if (on) {
        s.mat.emissive.copy(HILITE);
        s.mat.emissiveIntensity = Math.max(0.6, s.intensity);
      } else {
        s.mat.emissive.copy(s.emissive);
        s.mat.emissiveIntensity = s.intensity;
      }
    }
  }

  function showPrompt(it) {
    promptEl.innerHTML = `<span class="key">E</span>${it.prompt}`;
    promptEl.classList.add('show');
    reticle.classList.add('active');
  }
  function hidePrompt() {
    promptEl.classList.remove('show');
    reticle.classList.remove('active');
  }

  // ---- fade overlay ----
  function fade(on) { fadeEl.classList.toggle('on', on); }
  function fadeMessage(text) {
    fadeMsg.textContent = text;
    fadeEl.classList.toggle('msg', !!text);
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- actions ----
  async function doSleep() {
    busy = true; hidePrompt();
    fade(true);
    await wait(1100);
    fadeMessage('8 HOURS PASS');
    restTarget = 1; restCur = 1;            // snap to rest while dark
    ship.setRestCycle(1);
    state.timeMin += 8 * 60;
    state.energy = 100;
    renderHud('RESTED');
    await wait(2200);
    fadeMessage('');
    await wait(500);
    fade(false);                            // fade in on the rest (dim warm) cycle
    await wait(1200);
    restTarget = 0;                         // then ease back to day
    restSpeed = 0.32;
    busy = false;
  }
  async function doEat() {
    busy = true; hidePrompt();
    state.energy = 100;
    renderHud('ENERGY RESTORED');
    // brief galley confirmation flash via HUD only (no fade)
    await wait(1800);
    renderHud();
    busy = false;
  }
  async function doFreshen() {
    busy = true; hidePrompt();
    fade(true);
    await wait(1100);
    fadeMessage('REFRESHED');
    state.timeMin += 18;
    renderHud('REFRESHED');
    await wait(1800);
    fadeMessage('');
    await wait(400);
    fade(false);
    await wait(900);
    busy = false;
  }

  const ACTIONS = { bed: doSleep, galley: doEat, bathroom: doFreshen };

  // ---- input ----
  document.addEventListener('keydown', (e) => {
    if (e.code === 'KeyE' && hovered && !busy && controls.isLocked) {
      const fn = ACTIONS[hovered.userData.interactable.name];
      if (fn) fn();
    }
  });

  // ---- per-frame ----
  function update(dt) {
    // rest cycle lerp
    if (restCur !== restTarget) {
      const d = Math.sign(restTarget - restCur) * restSpeed * dt;
      restCur = Math.abs(restTarget - restCur) <= Math.abs(d) ? restTarget : restCur + d;
      ship.setRestCycle(restCur);
    }

    if (busy || !controls.isLocked) { if (hovered) { setHighlight(hovered.userData.interactable, false); hovered = null; hidePrompt(); } return; }

    ray.setFromCamera(center, camera);
    const hits = ray.intersectObjects(targets, false);
    const hit = hits.length && hits[0].distance <= MAX_DIST ? hits[0].object : null;

    if (hit !== hovered) {
      if (hovered) setHighlight(hovered.userData.interactable, false);
      hovered = hit;
      if (hovered) { setHighlight(hovered.userData.interactable, true); showPrompt(hovered.userData.interactable); }
      else hidePrompt();
    }
  }

  return { update, _actions: ACTIONS };
}
