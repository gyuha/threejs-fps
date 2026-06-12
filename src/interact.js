// Raycast interactions: hover highlight, prompts, bed/galley/bath actions, HUD.
import * as THREE from 'three';

export function createInteractions(camera, ship, player) {
  const ray = new THREE.Raycaster();
  ray.far = 2.6;
  const center = new THREE.Vector2(0, 0);

  const promptEl = document.getElementById('prompt');
  const messageEl = document.getElementById('message');
  const statusEl = document.getElementById('status');
  const fadeEl = document.getElementById('fade');

  let hovered = null;
  let busy = false;
  let energy = 72;
  let shipMinutes = 6 * 60 + 40;

  const targets = [];
  for (const it of ship.interactables) targets.push(it.object);
  const byId = Object.fromEntries(ship.interactables.map((i) => [i.id, i]));

  // emissive pulse highlight on hovered group
  const highlightMats = new Map(); // mat -> originalEmissiveIntensity? we add overlay instead
  function setHighlight(group, on) {
    group.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.emissive) return;
      if (on) {
        if (!highlightMats.has(o.material)) {
          highlightMats.set(o.material, {
            e: o.material.emissive.clone(), i: o.material.emissiveIntensity,
          });
        }
      } else {
        const orig = highlightMats.get(o.material);
        if (orig) {
          o.material.emissive.copy(orig.e);
          o.material.emissiveIntensity = orig.i;
        }
      }
    });
    if (!on) highlightMats.clear();
  }
  function pulseHighlight(t) {
    if (!hovered) return;
    const k = 0.10 + Math.sin(t * 6) * 0.05;
    hovered.object.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.emissive) return;
      const orig = highlightMats.get(o.material);
      if (!orig) return;
      o.material.emissive.copy(orig.e).lerp(new THREE.Color(0xffc878), 0.8);
      o.material.emissiveIntensity = orig.i + k;
    });
  }

  function status() {
    const hh = String(Math.floor(shipMinutes / 60) % 24).padStart(2, '0');
    const mm = String(Math.floor(shipMinutes % 60)).padStart(2, '0');
    statusEl.textContent = `SHIP TIME ${hh}:${mm} // ENERGY ${Math.round(energy)}% // DRIVE NOMINAL`;
  }
  function showMessage(text, ms = 2400) {
    messageEl.textContent = text;
    messageEl.style.opacity = 1;
    clearTimeout(showMessage.t);
    showMessage.t = setTimeout(() => { messageEl.style.opacity = 0; }, ms);
  }
  function fade(toBlack) {
    fadeEl.style.opacity = toBlack ? 1 : 0;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function doSleep() {
    busy = true;
    player.setEnabled(false);
    fade(true);
    await sleep(1100);
    ship.setRest(1);
    showMessage('8 HOURS PASS', 2600);
    shipMinutes = (shipMinutes + 480) % 1440;
    energy = 100;
    status();
    await sleep(1400);
    fade(false);
    await sleep(2400); // wake up under rest-cycle lights
    // lights ramp back to day
    const t0 = performance.now();
    const ramp = () => {
      const k = Math.min(1, (performance.now() - t0) / 2000);
      ship.setRest(1 - k);
      if (k < 1) requestAnimationFrame(ramp);
    };
    ramp();
    player.setEnabled(true);
    busy = false;
  }
  async function doEat() {
    busy = true;
    energy = Math.min(100, energy + 18);
    shipMinutes = (shipMinutes + 25) % 1440;
    showMessage('YOU EAT. ENERGY RESTORED.');
    status();
    await sleep(900);
    busy = false;
  }
  async function doRefresh() {
    busy = true;
    player.setEnabled(false);
    fade(true);
    await sleep(1000);
    shipMinutes = (shipMinutes + 15) % 1440;
    showMessage('REFRESHED.');
    status();
    await sleep(600);
    fade(false);
    player.setEnabled(true);
    busy = false;
  }
  const actions = { bed: doSleep, galley: doEat, bath: doRefresh };

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || busy || !hovered) return;
    setHighlight(hovered.object, false);
    promptEl.style.opacity = 0;
    const act = actions[hovered.id];
    hovered = null;
    act();
  });

  function update(t) {
    if (busy) return;
    ray.setFromCamera(center, camera);
    const hits = ray.intersectObjects(targets, true);
    let found = null;
    if (hits.length) {
      const id = hits[0].object.userData.interactRoot;
      if (id && byId[id]) found = byId[id];
    }
    if (found !== hovered) {
      if (hovered) setHighlight(hovered.object, false);
      hovered = found;
      if (hovered) {
        setHighlight(hovered.object, true);
        promptEl.textContent = hovered.prompt;
        promptEl.style.opacity = 1;
      } else {
        promptEl.style.opacity = 0;
      }
    }
    pulseHighlight(t);
  }

  status();
  return { update };
}
