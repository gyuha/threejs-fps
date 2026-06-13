import * as THREE from 'three';

// ---------------------------------------------------------------------------
// First-person controller.
// WASD + mouse look, eye height 1.7m, subtle head bob, circle(XZ)-vs-AABB
// collision so the player can't pass through walls/furniture.
//
// Mouse look works two ways so the demo is usable everywhere:
//  - Pointer Lock when the browser allows it (proper FPS look).
//  - Drag-to-look fallback (hold the mouse + move) when pointer lock is blocked
//    — e.g. embedded/preview browsers where requestPointerLock fails.
// We own the yaw/pitch math directly instead of PointerLockControls, which only
// rotates while locked and would leave the demo dead if locking fails.
// ---------------------------------------------------------------------------

const EYE = 1.7;
const RADIUS = 0.32;       // player capsule radius (XZ)
const SPEED = 3.2;         // m/s
const ACCEL = 12;          // approach speed
const SENS = 0.0022;       // mouse sensitivity (rad/px)
const BODY_LOW = 0.1, BODY_HIGH = 1.75; // vertical span used for collisions
const PITCH_LIMIT = Math.PI / 2 - 0.05;

export function createPlayer(camera, domElement, colliders) {
  // Camera lives inside a holder: walking moves the holder, head bob offsets the
  // camera locally, look rotates the camera quaternion — all independent.
  const holder = new THREE.Object3D();
  holder.add(camera);
  camera.position.set(0, EYE, 0);
  holder.position.set(0, 0, 4.0); // start in corridor facing the cockpit (-Z)

  // --- look state ---
  let yaw = 0, pitch = 0;            // yaw 0 → looking down -Z
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // --- minimal controls API (pointer-lock + simple event dispatch) ---
  const listeners = { lock: [], unlock: [] };
  const controls = {
    isLocked: false,
    active: false, // true once the player has entered the demo (overlay dismissed)
    lock() { if (domElement.requestPointerLock) { try { domElement.requestPointerLock(); } catch (e) { /* blocked */ } } },
    unlock() { if (document.exitPointerLock) document.exitPointerLock(); },
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
  };
  const emit = (type) => (listeners[type] || []).forEach((f) => f());

  document.addEventListener('pointerlockchange', () => {
    controls.isLocked = document.pointerLockElement === domElement;
    emit(controls.isLocked ? 'lock' : 'unlock');
  });

  // --- mouse look (pointer-lock movement OR drag) ---
  let dragging = false;
  domElement.addEventListener('mousedown', (e) => {
    if (!controls.isLocked && controls.active) { dragging = true; e.preventDefault(); }
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  domElement.addEventListener('mouseleave', () => { dragging = false; });
  document.addEventListener('mousemove', (e) => {
    if (!controls.isLocked && !dragging) return;
    yaw -= (e.movementX || 0) * SENS;
    pitch -= (e.movementY || 0) * SENS;
    pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
  });

  // --- keyboard ---
  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const onKey = (e, down) => {
    // ignore browser/OS shortcut combos so they still work
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    let handled = true;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.w = down; break;
      case 'KeyS': case 'ArrowDown': keys.s = down; break;
      case 'KeyA': case 'ArrowLeft': keys.a = down; break;
      case 'KeyD': case 'ArrowRight': keys.d = down; break;
      case 'ShiftLeft': case 'ShiftRight': keys.shift = down; break;
      case 'KeyE': break; // handled by interactions; swallow here too
      default: handled = false;
    }
    // preventDefault on keys we own stops the macOS "unhandled key" beep on repeat
    if (handled) e.preventDefault();
  };
  document.addEventListener('keydown', (e) => onKey(e, true));
  document.addEventListener('keyup', (e) => onKey(e, false));

  const vel = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  let bobPhase = 0, bobAmt = 0;

  function resolveCollisions(pos) {
    for (let iter = 0; iter < 2; iter++) {
      for (const c of colliders) {
        if (c.max.y <= BODY_LOW || c.min.y >= BODY_HIGH) continue;
        const nx = Math.max(c.min.x, Math.min(pos.x, c.max.x));
        const nz = Math.max(c.min.z, Math.min(pos.z, c.max.z));
        const dx = pos.x - nx, dz = pos.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 < RADIUS * RADIUS) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = (RADIUS - d) / d;
            pos.x += dx * push; pos.z += dz * push;
          } else {
            const toL = pos.x - c.min.x, toR = c.max.x - pos.x;
            const toB = pos.z - c.min.z, toF = c.max.z - pos.z;
            const m = Math.min(toL, toR, toB, toF);
            if (m === toL) pos.x = c.min.x - RADIUS;
            else if (m === toR) pos.x = c.max.x + RADIUS;
            else if (m === toB) pos.z = c.min.z - RADIUS;
            else pos.z = c.max.z + RADIUS;
          }
        }
      }
    }
  }

  function update(dt) {
    // apply look
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);

    // movement basis from yaw (flattened)
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));

    dir.set(0, 0, 0);
    if (keys.w) dir.z -= 1;
    if (keys.s) dir.z += 1;
    if (keys.a) dir.x -= 1;
    if (keys.d) dir.x += 1;
    const moving = dir.lengthSq() > 0;

    const target = new THREE.Vector3();
    target.addScaledVector(fwd, -dir.z);
    target.addScaledVector(right, dir.x);
    if (target.lengthSq() > 0) target.normalize();
    target.multiplyScalar(SPEED * (keys.shift ? 1.55 : 1.0));

    vel.x += (target.x - vel.x) * Math.min(1, ACCEL * dt);
    vel.z += (target.z - vel.z) * Math.min(1, ACCEL * dt);

    const pos = holder.position;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    resolveCollisions(pos);

    // head bob
    const horizSpeed = Math.hypot(vel.x, vel.z);
    const targetBob = moving && horizSpeed > 0.3 ? 1 : 0;
    bobAmt += (targetBob - bobAmt) * Math.min(1, 8 * dt);
    bobPhase += horizSpeed * dt * 2.4;
    const bobY = Math.sin(bobPhase * 2) * 0.045 * bobAmt;
    const bobX = Math.cos(bobPhase) * 0.03 * bobAmt;
    camera.position.set(bobX, EYE + bobY, 0);
  }

  // debug/utility: aim the camera by yaw/pitch directly
  function setLook(y, p) { yaw = y; pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, p)); }

  return { controls, object: holder, holder, update, setLook, EYE };
}
