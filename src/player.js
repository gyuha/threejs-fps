import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';

// ---------------------------------------------------------------------------
// First-person controller.
// WASD + mouse look (pointer lock), eye height 1.7m, subtle head bob,
// circle(XZ)-vs-AABB collision so the player can't pass through walls/furniture.
// ---------------------------------------------------------------------------

const EYE = 1.7;
const RADIUS = 0.32;       // player capsule radius (XZ)
const SPEED = 3.2;         // m/s
const ACCEL = 12;          // approach speed
const BODY_LOW = 0.1, BODY_HIGH = 1.75; // vertical span used for collisions

export function createPlayer(camera, domElement, colliders) {
  // PointerLockControls rotates the camera's quaternion only. We keep the
  // camera inside a holder so walking (holder translation) stays independent
  // of head bob (camera-local offset) and look direction (camera rotation).
  const holder = new THREE.Object3D();
  holder.add(camera);
  camera.position.set(0, EYE, 0);

  const controls = new PointerLockControls(camera, domElement);
  const obj = holder;

  obj.position.set(0, 0, 4.0); // start in corridor facing the cockpit

  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const onKey = (e, down) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.w = down; break;
      case 'KeyS': case 'ArrowDown': keys.s = down; break;
      case 'KeyA': case 'ArrowLeft': keys.a = down; break;
      case 'KeyD': case 'ArrowRight': keys.d = down; break;
      case 'ShiftLeft': case 'ShiftRight': keys.shift = down; break;
    }
  };
  document.addEventListener('keydown', (e) => onKey(e, true));
  document.addEventListener('keyup', (e) => onKey(e, false));

  const vel = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  let bobPhase = 0;
  let bobAmt = 0;

  function resolveCollisions(pos) {
    // circle (radius RADIUS) in XZ vs each AABB that overlaps the body span
    for (let iter = 0; iter < 2; iter++) {
      for (const c of colliders) {
        if (c.max.y <= BODY_LOW || c.min.y >= BODY_HIGH) continue; // not at body height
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
            // center inside the box: push out along the least-penetrating axis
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
    // desired direction in camera space (flattened to XZ)
    dir.set(0, 0, 0);
    if (keys.w) dir.z -= 1;
    if (keys.s) dir.z += 1;
    if (keys.a) dir.x -= 1;
    if (keys.d) dir.x += 1;
    const moving = dir.lengthSq() > 0;
    if (moving) dir.normalize();

    camera.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    right.crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();

    const target = new THREE.Vector3();
    target.addScaledVector(fwd, -dir.z);
    target.addScaledVector(right, dir.x);
    if (target.lengthSq() > 0) target.normalize();
    const speed = SPEED * (keys.shift ? 1.55 : 1.0);
    target.multiplyScalar(speed);

    // smooth accel
    vel.x += (target.x - vel.x) * Math.min(1, ACCEL * dt);
    vel.z += (target.z - vel.z) * Math.min(1, ACCEL * dt);

    const pos = obj.position;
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
    // bob applied to camera-local position; look rotation (quaternion) untouched
    camera.position.set(bobX, EYE + bobY, 0);
  }

  return { controls, object: obj, holder, update, EYE };
}
