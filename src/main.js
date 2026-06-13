import * as THREE from 'three';
import { buildShip } from './ship.js';
import { buildSpace } from './space.js';
import { createPlayer } from './player.js';
import { createPost } from './post.js';
import { createInteractions } from './interact.js';
import { interiorEnvCanvas } from './textures.js';

// ---------------------------------------------------------------------------
// Bootstrap + main loop.
// ---------------------------------------------------------------------------

const app = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
// light fog down the corridor for depth (kept subtle so space stays clear)
scene.fog = new THREE.FogExp2(0x0a0f16, 0.018);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 3000);

// ---- PMREM environment from a procedural interior equirect ----
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envEquirect = interiorEnvCanvas();
const envRT = pmrem.fromEquirectangular(envEquirect);
const env = envRT.texture;
scene.environment = env;
envEquirect.dispose();

// ---- build world ----
const ship = buildShip(scene, env);
const space = buildSpace(scene);
const player = createPlayer(camera, renderer.domElement, ship.colliders);
scene.add(player.holder);
const interactions = createInteractions(camera, ship, player.controls);
const post = createPost(renderer, scene, camera);

// ---- start overlay / pointer lock ----
const startEl = document.getElementById('start');
const loadingEl = document.getElementById('loading');

// Entering the demo always dismisses the overlay and activates controls. We try
// pointer lock for proper FPS look; if the browser blocks it (embedded/preview
// browsers), the player falls back to drag-to-look — so the demo is never stuck.
let lockBlocked = false;
function enter() {
  startEl.classList.add('hide');
  player.controls.active = true;
  if (!lockBlocked) player.controls.lock();
}
startEl.addEventListener('click', enter);
// after ESC released a real pointer lock, clicking the view resumes it
renderer.domElement.addEventListener('click', () => {
  if (player.controls.active && !player.controls.isLocked && !lockBlocked) player.controls.lock();
});
player.controls.addEventListener('lock', () => startEl.classList.add('hide'));
player.controls.addEventListener('unlock', () => { if (!lockBlocked) startEl.classList.remove('hide'); });
// pointer lock unavailable → stay in drag-look mode, keep the overlay dismissed
document.addEventListener('pointerlockerror', () => { lockBlocked = true; });

// ---- resize ----
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post.setSize(w, h);
});

// ---- loop ----
const clock = new THREE.Clock();
let started = false;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  player.update(dt);
  space.update(dt);
  interactions.update(dt);
  post.update(dt);
  post.composer.render();

  if (!started) {
    started = true;
    loadingEl.classList.add('hide');
    startEl.classList.remove('hide');
  }
}
animate();

// debug hooks for headless screenshotting / camera posing
window.THREE = THREE;
window.__demo = {
  scene, camera, renderer, ship, space, player, interactions,
  // place the camera holder + aim via yaw/pitch (the loop sets the quaternion)
  pose(px, py, pz, lx, ly, lz) {
    player.holder.position.set(px, 0, pz);
    camera.position.set(0, py, 0);
    const dx = lx - px, dy = ly - py, dz = lz - pz;
    const h = Math.hypot(dx, dz);
    player.setLook(Math.atan2(-dx, -dz), Math.atan2(dy, h));
  },
};
