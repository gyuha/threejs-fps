// First-person controller: pointer lock, WASD, head bob, circle-vs-AABB collision.
import * as THREE from 'three';

const EYE = 1.7;
const RADIUS = 0.32;
const SPEED = 2.6;

export function createPlayer(camera, dom) {
  const pos = new THREE.Vector3(0, EYE, -7.6); // start in cockpit looking out
  let yaw = Math.PI; // facing -Z
  let pitch = 0;
  const keys = {};
  let bobT = 0;
  let bobAmt = 0;
  let locked = false;
  let enabled = true;

  yaw = 0; // three: yaw 0 looks down -Z with this euler order

  // listen on document: the #start overlay covers the canvas, so canvas clicks never fire
  document.addEventListener('click', () => {
    if (!locked) dom.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === dom;
    document.getElementById('start').classList.toggle('hidden', locked || window.__noOverlay);
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked || !enabled) return;
    yaw -= e.movementX * 0.0022;
    pitch -= e.movementY * 0.0022;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
  });
  document.addEventListener('keydown', (e) => { keys[e.code] = true; });
  document.addEventListener('keyup', (e) => { keys[e.code] = false; });

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();

  function collide(colliders) {
    // circle vs AABB in XZ, with vertical overlap test
    for (const b of colliders) {
      if (b.max.y < 0.25 || b.min.y > 1.85) continue;
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
      const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < RADIUS * RADIUS) {
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          pos.x = cx + (dx / d) * RADIUS;
          pos.z = cz + (dz / d) * RADIUS;
        } else {
          // center inside the box: push out along smallest penetration axis
          const px1 = pos.x - b.min.x + RADIUS, px2 = b.max.x - pos.x + RADIUS;
          const pz1 = pos.z - b.min.z + RADIUS, pz2 = b.max.z - pos.z + RADIUS;
          const m = Math.min(px1, px2, pz1, pz2);
          if (m === px1) pos.x = b.min.x - RADIUS;
          else if (m === px2) pos.x = b.max.x + RADIUS;
          else if (m === pz1) pos.z = b.min.z - RADIUS;
          else pos.z = b.max.z + RADIUS;
        }
      }
    }
  }

  function update(dt, colliders) {
    if (!enabled) {
      camera.position.copy(pos);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return;
    }
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(-fwd.z, 0, fwd.x);
    move.set(0, 0, 0);
    if (keys.KeyW) move.add(fwd);
    if (keys.KeyS) move.sub(fwd);
    if (keys.KeyA) move.sub(right);
    if (keys.KeyD) move.add(right);
    const moving = move.lengthSq() > 0;
    if (moving) {
      move.normalize().multiplyScalar(SPEED * dt);
      pos.add(move);
      collide(colliders);
      collide(colliders); // second pass settles corner cases
    }
    // head bob: subtle, fades in/out
    bobAmt += ((moving && locked ? 1 : 0) - bobAmt) * Math.min(1, dt * 8);
    if (moving) bobT += dt * 9.5;
    const bobY = Math.sin(bobT * 2) * 0.022 * bobAmt;
    const bobX = Math.cos(bobT) * 0.012 * bobAmt;

    camera.position.set(
      pos.x + right.x * bobX,
      EYE + bobY,
      pos.z + right.z * bobX,
    );
    camera.rotation.set(pitch, yaw, Math.cos(bobT) * 0.0035 * bobAmt, 'YXZ');
  }

  return {
    update,
    get position() { return pos; },
    get isLocked() { return locked; },
    setEnabled(v) { enabled = v; },
    // debug hook for automated screenshots
    setPose(x, z, newYaw, newPitch) {
      pos.set(x, EYE, z);
      yaw = newYaw; pitch = newPitch;
      camera.position.set(x, EYE, z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    },
  };
}
