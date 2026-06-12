import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildShip } from './ship.js';
import { buildSpace } from './space.js';
import { createPlayer } from './player.js';
import { createInteractions } from './interact.js';
import { createPost } from './post.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010205);
scene.fog = new THREE.FogExp2(0x0a0d12, 0.055);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 2000);

// PMREM environment so metals have something to reflect
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.07;

const ship = buildShip(scene);
const space = buildSpace(scene);
const player = createPlayer(camera, renderer.domElement);
const interact = createInteractions(camera, ship, player);
const post = createPost(renderer, scene, camera);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.resize();
});

// ---- Debug hooks for the automated screenshot/judge loop ----
window.__demo = {
  scene,
  debugLights: () => {
    const out = [];
    scene.traverse((o) => {
      if (o.isLight) out.push({ type: o.type, color: o.color.getHexString(), i: +o.intensity.toFixed(2) });
    });
    return out;
  },
  setPose: (x, z, yaw, pitch) => player.setPose(x, z, yaw, pitch),
  playerPos: () => ({ x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2) }),
  setRest: (t) => ship.setRest(t),
  hideOverlay: () => {
    window.__noOverlay = true;
    document.getElementById('start').classList.add('hidden');
  },
  fps: 0,
};
{
  const q = new URLSearchParams(location.search);
  if (q.has('shot')) window.__demo.hideOverlay();
  if (q.has('pose')) {
    const [x, z, yaw, pitch] = q.get('pose').split(',').map(Number);
    window.__demo.setPose(x, z, yaw, pitch);
  }
}

let last = performance.now();
let elapsed = 0;
let fpsAcc = 0, fpsN = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  elapsed += dt;
  const t = elapsed;
  player.update(dt, ship.colliders);
  ship.tick(dt, t);
  space.update(dt, t);
  interact.update(t);
  post.update(t);
  post.composer.render();
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 1) {
    window.__demo.fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0; fpsN = 0;
  }
});
