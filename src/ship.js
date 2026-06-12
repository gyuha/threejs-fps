// Ship interior: corridor + cockpit + quarters + galley + bathroom.
// Kit-bashed from primitives, procedural materials, deliberate lighting.
import * as THREE from 'three';
import {
  hullPanelMaps, metalMaps, paintedMaps, fabricMaps, grateMaps, screenTexture,
} from './textures.js';

const CEIL = 2.6;

export function buildShip(scene) {
  const group = new THREE.Group();
  const colliders = [];
  const interactables = [];
  const practicals = [];   // { light, day, night }
  const emissives = [];    // { mat, day, night }

  // ---------- Materials ----------
  const hull = hullPanelMaps(1024, '#b8b0a2', [1, 1]);
  const matHull = new THREE.MeshStandardMaterial({
    ...hull, roughness: 1, metalness: 0.18, envMapIntensity: 0.5,
  });
  const hullCeil = hullPanelMaps(1024, '#9a948a', [1, 1]);
  const matCeil = new THREE.MeshStandardMaterial({
    ...hullCeil, roughness: 1, metalness: 0.15, envMapIntensity: 0.4,
  });
  const floorMaps = metalMaps(1024, '#54565a', [1, 1]);
  const matFloor = new THREE.MeshStandardMaterial({
    ...floorMaps, roughness: 1, metalness: 0.85, envMapIntensity: 0.8,
  });
  const grate = grateMaps(512, [1, 7]);
  const matGrate = new THREE.MeshStandardMaterial({
    ...grate, roughness: 1, metalness: 0.9, envMapIntensity: 0.7,
  });
  const painted = paintedMaps(512, '#c4622a');
  const matAccent = new THREE.MeshStandardMaterial({
    ...painted, roughness: 1, metalness: 0.45, envMapIntensity: 0.6,
  });
  const fabric = fabricMaps(512, '#46656a');
  const matFabric = new THREE.MeshStandardMaterial({ ...fabric, roughness: 0.95, metalness: 0 });
  const fabricLight = fabricMaps(512, '#8d9499');
  const matFabricLight = new THREE.MeshStandardMaterial({ ...fabricLight, roughness: 0.95, metalness: 0 });
  const matRubber = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.92, metalness: 0.05 });
  const matDarkMetal = new THREE.MeshStandardMaterial({
    color: 0x3a3d42, roughness: 0.55, metalness: 0.9, envMapIntensity: 0.9,
  });
  const matPipe = new THREE.MeshStandardMaterial({
    color: 0x6a6d72, roughness: 0.45, metalness: 0.95, envMapIntensity: 1.0,
  });
  const matPipeCopper = new THREE.MeshStandardMaterial({
    color: 0x8c5a38, roughness: 0.5, metalness: 0.9, envMapIntensity: 0.9,
  });
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xbfe2e8, transparent: true, opacity: 0.025, roughness: 0.04,
    metalness: 0, envMapIntensity: 0.12, side: THREE.DoubleSide, depthWrite: false,
  });

  const emit = (color, day, night = 0) => {
    const m = new THREE.MeshStandardMaterial({
      color: 0x050505, emissive: new THREE.Color(color), emissiveIntensity: day,
    });
    emissives.push({ mat: m, day, night });
    return m;
  };
  const matStripWarm = emit(0xffb46e, 2.4, 0.15);
  const matStripTeal = emit(0x39e6d8, 1.8, 0.5);
  const matPanelLight = emit(0xffe5c4, 1.7, 0.06);
  const matNightRed = emit(0xff5a3c, 0.12, 1.6); // rest-cycle strips, faint by day
  const matBtnRed = emit(0xff4830, 1.8, 1.0);
  const matBtnGreen = emit(0x52ff7a, 1.6, 0.8);

  // ---------- Helpers ----------
  function addCollider(mesh, pad = 0) {
    mesh.updateWorldMatrix(true, false); // parents first: groups may have stale matrices
    const b = new THREE.Box3().setFromObject(mesh);
    b.expandByScalar(pad);
    colliders.push(b);
  }
  function box(mat, w, h, d, x, y, z, opts = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (opts.ry) m.rotation.y = opts.ry;
    if (opts.rx) m.rotation.x = opts.rx;
    if (opts.rz) m.rotation.z = opts.rz;
    m.castShadow = opts.cast ?? false;
    m.receiveShadow = opts.receive ?? true;
    (opts.parent || group).add(m);
    if (opts.collide) addCollider(m);
    return m;
  }
  function cyl(mat, r, len, x, y, z, axis = 'z', opts = {}) {
    const g = new THREE.CylinderGeometry(r, r, len, opts.seg || 10);
    const m = new THREE.Mesh(g, mat);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    (opts.parent || group).add(m);
    return m;
  }

  // Wall running along Z at constant x (thickness t). Optional door/window holes.
  function wallX(x, z0, z1, mat, { door = null, win = null, t = 0.14, h = CEIL } = {}) {
    const segs = [];
    const len = z1 - z0;
    if (!door && !win) {
      segs.push([z0 + len / 2, h / 2, len, h]);
    } else if (door) {
      const { z, w = 0.9, dh = 2.12 } = door;
      // recess wall ends/lintel into the frame trim so faces aren't coplanar (z-fighting)
      const e = w / 2 + 0.05;
      if (z - e > z0 + 0.01) segs.push([(z0 + z - e) / 2, h / 2, (z - e) - z0, h]);
      if (z1 > z + e + 0.01) segs.push([(z + e + z1) / 2, h / 2, z1 - (z + e), h]);
      segs.push([z, (dh + 0.05 + h) / 2, 2 * e, h - dh - 0.05]); // lintel
    } else if (win) {
      const { z, w = 0.78, y = 1.45, wh = 0.72 } = win;
      if (z - w / 2 > z0 + 0.01) segs.push([(z0 + z - w / 2) / 2, h / 2, (z - w / 2) - z0, h]);
      if (z1 > z + w / 2 + 0.01) segs.push([(z + w / 2 + z1) / 2, h / 2, z1 - (z + w / 2), h]);
      segs.push([z, (y - wh / 2) / 2, w, y - wh / 2]); // sill
      segs.push([z, (y + wh / 2 + h) / 2, w, h - y - wh / 2]); // lintel
    }
    for (const [zc, yc, zl, yl] of segs) box(mat, t, yl, zl, x, yc, zc, { collide: true });
    if (win) {
      const { z, w = 0.78, y = 1.45, wh = 0.72 } = win;
      // chunky frame + glass. ov: rails overlap into the opening so the wall
      // edge faces sit behind the frame instead of coplanar with it (z-fighting)
      const ft = 0.07, ov = 0.025;
      box(matAccent, t + 0.1, ft + ov, w + ft * 2, x, y - wh / 2 - ft / 2 + ov / 2, z);
      box(matAccent, t + 0.1, ft + ov, w + ft * 2, x, y + wh / 2 + ft / 2 - ov / 2, z);
      box(matAccent, t + 0.1, wh, ft + ov, x, y, z - w / 2 - ft / 2 + ov / 2);
      box(matAccent, t + 0.1, wh, ft + ov, x, y, z + w / 2 + ft / 2 - ov / 2);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, wh), matGlass);
      glass.rotation.y = Math.PI / 2;
      glass.position.set(x, y, z);
      group.add(glass);
    }
    if (door) {
      const { z, w = 0.9, dh = 2.12 } = door;
      // door frame trim
      box(matAccent, t + 0.12, dh, 0.1, x, dh / 2, z - w / 2 - 0.05, { collide: true });
      box(matAccent, t + 0.12, dh, 0.1, x, dh / 2, z + w / 2 + 0.05, { collide: true });
      box(matAccent, t + 0.12, 0.1, w + 0.2, x, dh + 0.05, z);
      // recessed door panel slid open (fully clear of the opening)
      box(matDarkMetal, 0.05, dh - 0.04, w * 0.85, x, dh / 2, z + w * 0.98);
    }
  }
  // Wall running along X at constant z.
  function wallZ(z, x0, x1, mat, { door = null, t = 0.14, h = CEIL } = {}) {
    const segs = [];
    const len = x1 - x0;
    if (!door) {
      segs.push([x0 + len / 2, h / 2, len, h]);
    } else {
      const { x, w = 0.9, dh = 2.12 } = door;
      if (x - w / 2 > x0 + 0.01) segs.push([(x0 + x - w / 2) / 2, h / 2, (x - w / 2) - x0, h]);
      if (x1 > x + w / 2 + 0.01) segs.push([(x + w / 2 + x1) / 2, h / 2, x1 - (x + w / 2), h]);
      segs.push([x, dh + (h - dh) / 2, w, h - dh]);
    }
    for (const [xc, yc, xl, yl] of segs) box(mat, xl, yl, t, xc, yc, z, { collide: true });
  }
  function floorPlate(x0, x1, z0, z1, mat = matFloor) {
    const m = box(mat, x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, -0.05, (z0 + z1) / 2, { receive: true });
    m.material = mat;
  }
  function ceiling(x0, x1, z0, z1, mat = matCeil) {
    box(mat, x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, CEIL + 0.05, (z0 + z1) / 2);
  }

  // ---------- Corridor (x -1.1..1.1, z -6..6) ----------
  floorPlate(-1.1, 1.1, -6, 6);
  // center grate strip (continuous)
  box(matGrate, 0.9, 0.04, 11.8, 0, 0.021, 0);
  ceiling(-1.1, 1.1, -6, 6);

  // +X wall: quarters door, bathroom door, porthole
  wallX(1.1, -6, -4.5, matHull);
  wallX(1.1, -4.5, -1.2, matHull, { door: { z: -2.85 } });
  wallX(1.1, -1.2, 2.6, matHull);
  wallX(1.1, 2.6, 4.6, matHull, { door: { z: 3.6, w: 0.8 } });
  wallX(1.1, 4.6, 6, matHull, { win: { z: 5.3 } });
  // -X wall: galley door, two portholes
  wallX(-1.1, -6, -2.2, matHull, { win: { z: -3.6 } });
  wallX(-1.1, -2.2, 0, matHull);
  wallX(-1.1, 0, 3, matHull, { door: { z: 1.5 } });
  wallX(-1.1, 3, 6, matHull, { win: { z: 4.5 } });
  // Aft bulkhead with sealed door
  wallZ(6, -1.1, 1.1, matHull);
  box(matDarkMetal, 1.3, 2.2, 0.08, 0, 1.1, 5.9, { collide: false });
  box(matAccent, 1.5, 0.12, 0.12, 0, 2.26, 5.88);
  box(matAccent, 0.12, 2.2, 0.12, -0.71, 1.1, 5.88);
  box(matAccent, 0.12, 2.2, 0.12, 0.71, 1.1, 5.88);
  cyl(matDarkMetal, 0.18, 0.1, 0, 1.25, 5.84, 'z');
  box(matBtnRed, 0.1, 0.1, 0.03, 0.45, 1.5, 5.82);

  // Corridor ribs (orange frames) every 2.4m
  for (const z of [-5.2, -2.0, -0.4, 2.6, 4.4]) {
    box(matAccent, 0.1, CEIL, 0.16, -1.02, CEIL / 2, z, { collide: false });
    box(matAccent, 0.1, CEIL, 0.16, 1.02, CEIL / 2, z, { collide: false });
    box(matAccent, 2.14, 0.1, 0.16, 0, CEIL - 0.06, z);
  }
  // Floor edge glow strips (teal)
  box(matStripTeal, 0.05, 0.02, 11.8, -0.98, 0.012, 0);
  box(matStripTeal, 0.05, 0.02, 11.8, 0.98, 0.012, 0);
  // Night strips (red, off during day)
  box(matNightRed, 0.04, 0.015, 11.8, -0.9, 0.012, 0);
  box(matNightRed, 0.04, 0.015, 11.8, 0.9, 0.012, 0);

  // Ceiling pipes along corridor
  cyl(matPipe, 0.06, 11.9, -0.85, 2.42, 0, 'z');
  cyl(matPipe, 0.045, 11.9, -0.7, 2.48, 0, 'z');
  cyl(matPipeCopper, 0.05, 11.9, 0.82, 2.44, 0, 'z');
  for (const z of [-4.5, -1.5, 1.5, 4.5]) {
    cyl(matDarkMetal, 0.085, 0.1, -0.85, 2.42, z, 'z');
    cyl(matDarkMetal, 0.075, 0.1, 0.82, 2.44, z, 'z');
  }
  // Wall conduits + junction boxes
  box(matPipe, 0.05, 0.05, 11.8, -1.0, 2.1, 0);
  box(matDarkMetal, 0.16, 0.24, 0.3, -1.0, 2.0, -1.4);
  box(matDarkMetal, 0.16, 0.24, 0.3, -1.0, 2.0, 3.4);
  box(matBtnGreen, 0.04, 0.05, 0.05, -0.95, 2.05, -1.4);

  // Corridor ceiling light fixtures
  function ceilingLight(x, z, color = 0xffc488, intensity = 3.2, dist = 6, night = 0.25) {
    box(matDarkMetal, 0.5, 0.06, 0.9, x, CEIL - 0.03, z);
    box(matPanelLight, 0.36, 0.02, 0.76, x, CEIL - 0.062, z);
    const L = new THREE.PointLight(color, intensity, dist, 2);
    L.position.set(x, CEIL - 0.25, z);
    group.add(L);
    practicals.push({ light: L, day: intensity, night: intensity * night });
    return L;
  }
  ceilingLight(0, -4.2);
  const midLight = ceilingLight(0, 0);
  ceilingLight(0, 4.2);

  // Crates near aft corner
  box(matDarkMetal, 0.55, 0.5, 0.55, -0.75, 0.25, 5.5, { collide: true, cast: true });
  box(matAccent, 0.45, 0.42, 0.45, -0.72, 0.71, 5.45, { collide: true, cast: true });
  box(matRubber, 0.5, 0.06, 0.5, -0.75, 0.53, 5.5);

  // Kick plates along wall bases (between doorways)
  for (const [x, z0, z1] of [
    [1.06, -6, -3.35], [1.06, -2.35, 3.15], [1.06, 4.05, 6],
    [-1.06, -6, 1.0], [-1.06, 2.0, 6],
  ]) {
    box(matRubber, 0.05, 0.16, z1 - z0, x, 0.08, (z0 + z1) / 2);
  }
  // Orange handrail on -X wall with brackets
  for (const [z0, z1] of [[-5.6, 0.9], [2.1, 5.6]]) {
    cyl(matAccent, 0.028, z1 - z0, -1.0, 1.02, (z0 + z1) / 2, 'z', { seg: 8 });
    for (let z = z0 + 0.4; z < z1; z += 1.6) {
      box(matDarkMetal, 0.08, 0.05, 0.05, -1.015, 1.02, z);
    }
  }
  // Accent stripe down the +X wall
  box(matAccent, 0.012, 0.1, 5.4, 1.045, 1.7, 0.35);
  box(matAccent, 0.012, 0.1, 2.5, 1.045, 1.7, -4.75);
  // Piping manifold greeble on -X wall (bare section z -2.2..0)
  {
    const mx = -1.02, mz = -1.1;
    box(matDarkMetal, 0.12, 1.4, 0.7, mx, 1.15, mz);
    for (let i = 0; i < 3; i++) {
      cyl(matPipeCopper, 0.035, 1.3, mx + 0.04, 1.15, mz - 0.22 + i * 0.22, 'y', { seg: 8 });
    }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 20), matAccent);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(mx + 0.1, 1.55, mz);
    group.add(wheel);
    box(matBtnGreen, 0.03, 0.05, 0.05, mx + 0.05, 0.75, mz + 0.25);
  }
  // Intercom panel on +X wall (bare section near cockpit)
  {
    box(matDarkMetal, 0.07, 0.5, 0.36, 1.05, 1.5, -5.1);
    box(matStripTeal, 0.02, 0.1, 0.2, 1.015, 1.62, -5.1);
    box(matBtnRed, 0.02, 0.05, 0.06, 1.015, 1.4, -5.18);
    box(matBtnGreen, 0.02, 0.05, 0.06, 1.015, 1.4, -5.02);
  }
  // Air vents near the floor
  for (const [x, z] of [[1.04, 2.0], [-1.04, 4.0]]) {
    box(matDarkMetal, 0.06, 0.3, 0.55, x, 0.35, z);
    box(matGrate, 0.03, 0.22, 0.45, x + (x > 0 ? -0.025 : 0.025), 0.35, z);
  }

  // Exterior hull cladding so window views read as ship hull, not interior panels
  const matHullExt = new THREE.MeshStandardMaterial({
    color: 0x2e3136, roughness: 0.6, metalness: 0.85, envMapIntensity: 0.5,
  });
  // galley shell
  box(matHullExt, 3.3, 3.0, 0.1, -2.65, 1.4, -0.13);
  box(matHullExt, 3.3, 3.0, 0.1, -2.65, 1.4, 3.13);
  box(matHullExt, 0.1, 3.0, 3.5, -4.23, 1.4, 1.5);
  box(matHullExt, 3.3, 0.1, 3.5, -2.65, 2.9, 1.5);
  // quarters shell
  box(matHullExt, 3.4, 3.0, 0.1, 2.75, 1.4, -4.63);
  box(matHullExt, 3.4, 3.0, 0.1, 2.75, 1.4, -1.07);
  box(matHullExt, 0.1, 3.0, 3.7, 4.43, 1.4, -2.85);
  box(matHullExt, 3.4, 0.1, 3.7, 2.75, 2.9, -2.85);
  // bathroom shell
  box(matHullExt, 2.2, 3.0, 0.1, 2.15, 1.4, 2.47);
  box(matHullExt, 2.2, 3.0, 0.1, 2.15, 1.4, 4.73);
  box(matHullExt, 0.1, 3.0, 2.5, 3.23, 1.4, 3.6);
  box(matHullExt, 2.2, 0.1, 2.5, 2.15, 2.9, 3.6);
  // corridor + cockpit roof/floor shell (hides bare backs at oblique angles)
  box(matHullExt, 2.6, 0.1, 12.4, 0, 2.95, 0);
  box(matHullExt, 2.6, 0.1, 12.4, 0, -0.35, 0);
  box(matHullExt, 4.8, 0.1, 4.6, 0, 2.95, -8.1);
  box(matHullExt, 4.8, 0.1, 4.6, 0, -0.35, -8.1);

  // ---------- Cockpit (x -2.2..2.2, z -10.2..-6) ----------
  floorPlate(-2.2, 2.2, -10.2, -6);
  ceiling(-2.2, 2.2, -10.2, -6);
  wallX(-2.2, -10.2, -6, matHull);
  wallX(2.2, -10.2, -6, matHull);
  wallZ(-6, -2.2, -1.1, matHull);
  wallZ(-6, 1.1, 2.2, matHull);

  // Front viewport wall: 3 panes, tilted back
  const front = new THREE.Group();
  front.position.set(0, 0, -10.2);
  front.rotation.x = -0.16;
  group.add(front);
  const panes = [[-1.5, 0.94], [0, 1.44], [1.5, 0.94]];
  const winY = 1.15, winH = 1.3;
  // pillars filling the gaps between panes exactly
  box(matHull, 0.36, CEIL + 0.2, 0.2, -0.875, CEIL / 2, 0, { parent: front });
  box(matHull, 0.36, CEIL + 0.2, 0.2, 0.875, CEIL / 2, 0, { parent: front });
  box(matHull, 0.4, CEIL + 0.2, 0.2, -2.13, CEIL / 2, 0, { parent: front });
  box(matHull, 0.4, CEIL + 0.2, 0.2, 2.13, CEIL / 2, 0, { parent: front });
  for (const [px, pw] of panes) {
    box(matHull, pw + 0.1, winY - winH / 2, 0.2, px, (winY - winH / 2) / 2, 0, { parent: front }); // sill
    box(matHull, pw + 0.1, CEIL + 0.2 - (winY + winH / 2), 0.2, px, (winY + winH / 2 + CEIL + 0.2) / 2, 0, { parent: front }); // top
    box(matAccent, pw + 0.08, 0.07, 0.26, px, winY - winH / 2 - 0.035, 0, { parent: front });
    box(matAccent, pw + 0.08, 0.07, 0.26, px, winY + winH / 2 + 0.035, 0, { parent: front });
    box(matAccent, 0.07, winH + 0.14, 0.26, px - pw / 2 - 0.035, winY, 0, { parent: front });
    box(matAccent, 0.07, winH + 0.14, 0.26, px + pw / 2 + 0.035, winY, 0, { parent: front });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(pw, winH), matGlass);
    glass.position.set(px, winY, 0);
    front.add(glass);
  }
  // seal the tilt gap at the ceiling junction and the side corner wedges
  box(matCeil, 4.6, 0.12, 0.7, 0, CEIL - 0.02, -9.95);
  box(matHull, 0.18, CEIL, 0.8, -2.12, CEIL / 2, -9.9);
  box(matHull, 0.18, CEIL, 0.8, 2.12, CEIL / 2, -9.9);
  // collider for the viewport wall (straight AABB is fine)
  {
    const b = new THREE.Box3(new THREE.Vector3(-2.3, 0, -10.6), new THREE.Vector3(2.3, CEIL, -9.9));
    colliders.push(b);
  }
  // Exterior nose plate visible below viewport
  box(matDarkMetal, 5.6, 0.25, 3.6, 0, -0.65, -12.4, { rx: 0.12 });

  // Console dash
  const dash = new THREE.Group();
  dash.position.set(0, 0, -9.0);
  group.add(dash);
  box(matDarkMetal, 3.6, 0.78, 0.9, 0, 0.39, -0.3, { parent: dash, collide: true, cast: true });
  box(matRubber, 3.6, 0.08, 1.05, 0, 0.82, -0.32, { parent: dash, rx: -0.18, cast: true });
  // screens
  const scrT = screenTexture(512, 'teal');
  const scrO = screenTexture(512, 'orange');
  const scrB = screenTexture(512, 'blue');
  function screen(map, w, h, x, y, z, rx, parent, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry; g.rotation.x = rx;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, h + 0.07, 0.05), matRubber);
    g.add(bezel);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 2.2,
      roughness: 0.35,
    }));
    m.position.z = 0.028;
    g.add(m);
    (parent || group).add(g);
    emissives.push({ mat: m.material, day: 2.2, night: 1.4 });
    return g;
  }
  screen(scrT, 0.62, 0.4, -0.95, 0.95, -0.42, -0.42, dash);
  screen(scrB, 0.62, 0.4, 0, 0.98, -0.46, -0.42, dash);
  screen(scrO, 0.62, 0.4, 0.95, 0.95, -0.42, -0.42, dash);
  // button clusters between the screens, on the sloped top
  for (let i = 0; i < 12; i++) {
    const side = i < 6 ? -1 : 1;
    const k = i % 6;
    const bx = side * (0.34 + (k % 3) * 0.11);
    const bz = -0.02 + Math.floor(k / 3) * 0.14;
    box(k % 3 === 0 ? matBtnRed : k % 3 === 1 ? matBtnGreen : matStripWarm,
      0.06, 0.03, 0.06, bx, 0.875 - (bz + 0.02) * 0.18, bz, { parent: dash, rx: -0.18 });
  }
  // throttle levers in a recessed slot
  box(matRubber, 0.26, 0.02, 0.18, -0.13, 0.878, 0.06, { parent: dash, rx: -0.18 });
  for (const lx of [-0.18, -0.08]) {
    box(matDarkMetal, 0.03, 0.12, 0.03, lx, 0.93, 0.04, { parent: dash, rx: 0.35 });
    box(matAccent, 0.05, 0.04, 0.05, lx, 0.985, 0.02, { parent: dash, rx: 0.35 });
  }
  // Pilot seats
  function seat(x, z) {
    const s = new THREE.Group();
    s.position.set(x, 0, z);
    group.add(s);
    box(matDarkMetal, 0.16, 0.34, 0.16, 0, 0.17, 0, { parent: s });
    box(matRubber, 0.58, 0.09, 0.55, 0, 0.4, 0, { parent: s, cast: true });
    box(matFabric, 0.52, 0.07, 0.5, 0, 0.47, 0, { parent: s, cast: true });
    box(matRubber, 0.58, 0.62, 0.12, 0, 0.78, 0.28, { parent: s, rx: 0.12, cast: true });
    box(matFabric, 0.5, 0.55, 0.07, 0, 0.79, 0.245, { parent: s, rx: 0.12 });
    box(matDarkMetal, 0.1, 0.05, 0.42, -0.32, 0.52, 0.02, { parent: s });
    box(matDarkMetal, 0.1, 0.05, 0.42, 0.32, 0.52, 0.02, { parent: s });
    const b = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 0.6, z + 0.1), new THREE.Vector3(0.6, 1.2, 0.7));
    colliders.push(b);
    return s;
  }
  seat(-0.65, -8.3);
  seat(0.65, -8.3);
  // Side consoles with greebles
  for (const sx of [-1, 1]) {
    box(matDarkMetal, 0.5, 0.9, 1.6, sx * 1.9, 0.45, -8.6, { collide: true });
    box(matRubber, 0.52, 0.06, 1.62, sx * 1.9, 0.93, -8.6);
    screen(sx < 0 ? scrO : scrT, 0.5, 0.34, sx * 1.78, 1.35, -8.6, 0, group, sx < 0 ? Math.PI / 2 : -Math.PI / 2);
    box(matPipe, 0.06, 0.5, 0.06, sx * 2.05, 1.7, -7.6);
    box(matDarkMetal, 0.2, 0.3, 0.4, sx * 2.05, 2.1, -7.6);
  }
  // cockpit side wall dressing: stripes, conduit runs, small panels
  for (const sx of [-1, 1]) {
    box(matAccent, 0.012, 0.14, 3.4, sx * 2.12, 1.9, -8.1);
    cyl(matPipe, 0.03, 3.6, sx * 2.1, 2.25, -8.0, 'z', { seg: 8 });
    box(matDarkMetal, 0.08, 0.4, 0.5, sx * 2.1, 1.3, -7.0);
    box(sx < 0 ? matBtnGreen : matBtnRed, 0.03, 0.06, 0.08, sx * 2.05, 1.42, -7.0);
    box(matGrate, 0.06, 0.3, 0.5, sx * 2.11, 0.5, -9.4);
  }
  // Overhead switch panel
  box(matDarkMetal, 1.4, 0.08, 0.7, 0, CEIL - 0.16, -8.9, { rx: 0.3 });
  for (let i = 0; i < 8; i++) {
    box(i % 2 ? matStripTeal : matStripWarm, 0.06, 0.03, 0.1,
      -0.55 + i * 0.16, CEIL - 0.2, -8.85, { rx: 0.3 });
  }
  // Cockpit lighting: cool space light + warm console glow
  const coolSpot = new THREE.SpotLight(0x86b8ff, 7, 14, 0.9, 0.5, 1.6);
  coolSpot.position.set(0, 2.2, -10.4);
  coolSpot.target.position.set(0, 0.6, -6.5);
  coolSpot.castShadow = true;
  coolSpot.shadow.mapSize.set(1024, 1024);
  coolSpot.shadow.bias = -0.002;
  group.add(coolSpot, coolSpot.target);
  practicals.push({ light: coolSpot, day: 7, night: 5.5 });
  const consoleGlow = new THREE.PointLight(0xff9a4d, 2.0, 4, 2);
  consoleGlow.position.set(0, 1.2, -9.0);
  group.add(consoleGlow);
  practicals.push({ light: consoleGlow, day: 2.0, night: 1.4 });
  ceilingLight(0, -6.8, 0xffc488, 2.2, 5);

  // ---------- Crew quarters (x 1.1..4.3, z -4.5..-1.2) ----------
  floorPlate(1.24, 4.3, -4.5, -1.2);
  // rubber mat floor inset
  box(matRubber, 2.4, 0.022, 2.6, 2.8, 0.012, -2.85);
  ceiling(1.1, 4.3, -4.5, -1.2);
  wallX(4.3, -4.5, -1.2, matHull);
  wallZ(-4.5, 1.1, 4.3, matHull);
  wallZ(-1.2, 1.1, 4.3, matHull);

  // Bed along far wall
  const bed = new THREE.Group();
  bed.position.set(3.45, 0, -2.85);
  group.add(bed);
  box(matDarkMetal, 1.1, 0.32, 2.2, 0, 0.16, 0, { parent: bed, collide: true, cast: true });
  box(matFabricLight, 1.0, 0.16, 2.1, 0, 0.4, 0, { parent: bed, cast: true });
  box(matFabric, 1.02, 0.1, 1.35, 0, 0.46, 0.38, { parent: bed }); // blanket
  box(matFabricLight, 0.6, 0.12, 0.4, 0, 0.51, -0.8, { parent: bed }); // pillow
  box(matAccent, 1.1, 0.5, 0.08, 0, 0.55, -1.13, { parent: bed }); // headboard
  bed.traverse((o) => { if (o.isMesh) o.userData.interactRoot = 'bed'; });
  interactables.push({ id: 'bed', object: bed, prompt: 'E: Sleep' });

  // Shelf + lamp
  box(matHull, 0.9, 0.06, 0.35, 3.8, 1.5, -1.45);
  box(matRubber, 0.2, 0.12, 0.18, 3.6, 1.59, -1.45);
  box(matStripWarm, 0.12, 0.04, 0.12, 3.6, 1.66, -1.45);
  // Far wall: fabric acoustic panels + locker bank + status screen
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      box(i % 2 === j % 2 ? matFabric : matFabricLight, 0.05, 0.62, 0.62,
        4.2, 1.05 + j * 0.68, -3.0 + i * 0.68);
    }
  }
  box(matDarkMetal, 0.8, 2.1, 0.35, 1.7, 1.05, -4.2, { collide: true });
  box(matAccent, 0.6, 0.5, 0.03, 1.7, 1.5, -4.01);
  box(matRubber, 0.05, 0.16, 0.04, 1.5, 0.9, -4.0);
  box(matRubber, 0.05, 0.16, 0.04, 1.9, 0.9, -4.0);
  screen(scrT, 0.4, 0.3, 4.21, 2.25, -2.32, 0, group, -Math.PI / 2);
  // entry wall: vent + stripe + cable run
  box(matAccent, 0.012, 0.12, 1.6, 1.18, 1.8, -2.0);
  cyl(matPipe, 0.03, 1.4, 1.95, 2.3, -1.28, 'x', { seg: 8 });
  box(matDarkMetal, 0.3, 0.24, 0.1, 2.8, 2.25, -1.28);
  // ceiling vent grille
  box(matGrate, 0.5, 0.02, 0.4, 3.6, CEIL - 0.015, -2.0);
  // Quarters light: warm + small
  const qLight = new THREE.PointLight(0xffb070, 2.6, 6, 2);
  qLight.position.set(2.7, CEIL - 0.3, -2.85);
  qLight.castShadow = true;
  qLight.shadow.mapSize.set(512, 512);
  qLight.shadow.bias = -0.004;
  group.add(qLight);
  practicals.push({ light: qLight, day: 2.6, night: 0.35 });
  box(matDarkMetal, 0.5, 0.06, 0.5, 2.7, CEIL - 0.03, -2.85);
  box(matPanelLight, 0.38, 0.02, 0.38, 2.7, CEIL - 0.062, -2.85);
  // night reading strip above bed (recessed housing against the wall)
  box(matDarkMetal, 0.9, 0.07, 0.09, 3.45, 1.9, -4.38);
  box(matNightRed, 0.8, 0.03, 0.04, 3.45, 1.9, -4.34);

  // ---------- Galley (x -4.1..-1.1, z 0..3) ----------
  floorPlate(-4.1, -1.24, 0, 3);
  ceiling(-4.1, -1.1, 0, 3);
  wallX(-4.1, 0, 3, matHull);
  wallZ(0, -4.1, -1.1, matHull);
  wallZ(3, -4.1, -1.1, matHull);

  const galley = new THREE.Group();
  galley.position.set(-3.55, 0, 1.5);
  group.add(galley);
  box(matDarkMetal, 0.85, 0.85, 2.7, 0, 0.43, 0, { parent: galley, collide: true, cast: true });
  box(matHull, 0.9, 0.06, 2.75, 0, 0.9, 0, { parent: galley });
  // cooktop with emissive rings
  box(matRubber, 0.6, 0.025, 0.7, 0, 0.94, -0.6, { parent: galley });
  for (const [cx, cz] of [[-0.13, -0.75], [0.13, -0.75], [-0.13, -0.45], [0.13, -0.45]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 24), matStripWarm);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.956, cz);
    galley.add(ring);
  }
  // sink
  box(matDarkMetal, 0.5, 0.04, 0.45, 0, 0.92, 0.5, { parent: galley });
  box(matRubber, 0.36, 0.03, 0.32, 0, 0.93, 0.5, { parent: galley });
  cyl(matPipe, 0.025, 0.3, 0.18, 1.05, 0.62, 'y', { parent: galley });
  // upper cabinets
  box(matHull, 0.6, 0.7, 2.5, -0.14, 2.05, 0, { parent: galley, cast: true });
  box(matAccent, 0.04, 0.5, 0.7, 0.17, 2.05, -0.7, { parent: galley });
  box(matAccent, 0.04, 0.5, 0.7, 0.17, 2.05, 0.1, { parent: galley });
  box(matRubber, 0.05, 0.12, 0.04, 0.2, 2.05, -0.45, { parent: galley });
  box(matRubber, 0.05, 0.12, 0.04, 0.2, 2.05, 0.35, { parent: galley });
  // under-cabinet glow strip
  box(matStripTeal, 0.04, 0.03, 2.4, 0.15, 1.66, 0, { parent: galley });
  // small table + stools
  box(matDarkMetal, 0.1, 0.78, 0.1, -1.8, 0.39, 2.4);
  box(matHull, 0.9, 0.05, 0.7, -1.8, 0.8, 2.4, { collide: true, cast: true });
  for (const sx of [-2.15, -1.45]) {
    box(matDarkMetal, 0.08, 0.45, 0.08, sx, 0.22, 1.95);
    box(matFabric, 0.34, 0.07, 0.34, sx, 0.48, 1.95, { collide: true, cast: true });
  }
  // z=0 wall: shelf with canisters + poster panel + pipe run
  box(matHull, 1.4, 0.05, 0.3, -2.7, 1.45, 0.25);
  box(matRubber, 1.4, 0.03, 0.04, -2.7, 1.52, 0.39); // retaining lip
  for (let i = 0; i < 4; i++) {
    cyl(i % 2 ? matPipeCopper : matDarkMetal, 0.07, 0.26, -3.2 + i * 0.34, 1.61, 0.25, 'y', { seg: 10 });
  }
  box(matFabric, 0.7, 0.5, 0.04, -1.9, 1.7, 0.1);
  box(matAccent, 0.76, 0.05, 0.05, -1.9, 1.98, 0.1);
  cyl(matPipe, 0.035, 2.6, -2.6, 2.25, 0.12, 'x', { seg: 8 });
  // z=3 wall: storage cabinet + vent + stripe
  box(matDarkMetal, 0.8, 1.1, 0.3, -3.5, 0.55, 2.78, { collide: true });
  box(matAccent, 0.7, 0.04, 0.26, -3.5, 1.12, 2.78);
  box(matGrate, 0.5, 0.3, 0.04, -2.3, 2.2, 2.9);
  box(matAccent, 1.8, 0.1, 0.012, -2.2, 1.7, 2.92);
  // ceiling vent
  box(matGrate, 0.5, 0.02, 0.4, -3.4, CEIL - 0.015, 1.0);
  // galley light: neutral white
  const gLight = new THREE.PointLight(0xffe9c8, 2.8, 6, 2);
  gLight.position.set(-2.6, CEIL - 0.3, 1.5);
  group.add(gLight);
  practicals.push({ light: gLight, day: 2.8, night: 0.4 });
  box(matDarkMetal, 0.5, 0.06, 0.7, -2.6, CEIL - 0.03, 1.5);
  box(matPanelLight, 0.38, 0.02, 0.56, -2.6, CEIL - 0.062, 1.5);
  galley.traverse((o) => { if (o.isMesh) o.userData.interactRoot = 'galley'; });
  interactables.push({ id: 'galley', object: galley, prompt: 'E: Eat' });

  // ---------- Bathroom (x 1.1..3.1, z 2.6..4.6) ----------
  floorPlate(1.24, 3.1, 2.6, 4.6);
  ceiling(1.1, 3.1, 2.6, 4.6);
  wallX(3.1, 2.6, 4.6, matHull);
  wallZ(2.6, 1.1, 3.1, matHull);
  wallZ(4.6, 1.1, 3.1, matHull);

  const bath = new THREE.Group();
  bath.position.set(2.55, 0, 4.1);
  group.add(bath);
  // toilet-ish recycler unit
  box(matHull, 0.5, 0.45, 0.5, 0, 0.22, 0, { parent: bath, collide: true, cast: true });
  box(matRubber, 0.42, 0.06, 0.42, 0, 0.48, 0, { parent: bath });
  box(matDarkMetal, 0.5, 0.7, 0.18, 0, 0.8, 0.24, { parent: bath });
  box(matBtnGreen, 0.08, 0.04, 0.03, 0.12, 0.95, 0.14, { parent: bath });
  // sink + mirror
  box(matDarkMetal, 0.55, 0.12, 0.4, 0, 0.85, -0.85, { parent: bath, collide: true });
  box(matRubber, 0.4, 0.05, 0.28, 0, 0.9, -0.85, { parent: bath });
  cyl(matPipe, 0.02, 0.25, 0, 1.02, -0.98, 'y', { parent: bath });
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6),
    new THREE.MeshStandardMaterial({ color: 0xaebfc6, roughness: 0.1, metalness: 0.9, envMapIntensity: 6.0 }));
  mirror.position.set(2.55, 1.65, 2.705);
  group.add(mirror);
  box(matAccent, 0.58, 0.68, 0.03, 2.55, 1.65, 2.69);
  // towel rail + supply shelf + plumbing
  cyl(matAccent, 0.02, 0.7, 2.95, 1.2, 4.0, 'z', { seg: 8 });
  box(matFabricLight, 0.06, 0.5, 0.35, 2.98, 0.95, 4.0); // towel
  box(matHull, 0.5, 0.04, 0.25, 1.45, 1.7, 4.4);
  box(matRubber, 0.14, 0.18, 0.14, 1.4, 1.81, 4.4);
  box(matDarkMetal, 0.12, 0.14, 0.12, 1.6, 1.79, 4.4);
  cyl(matPipeCopper, 0.03, 0.9, 2.55, 0.45, 3.1, 'y', { seg: 8 });
  box(matGrate, 0.4, 0.02, 0.3, 1.7, CEIL - 0.015, 3.4);
  const bLight = new THREE.PointLight(0xd8ecff, 1.7, 4, 2);
  bLight.position.set(2.1, CEIL - 0.3, 3.6);
  group.add(bLight);
  practicals.push({ light: bLight, day: 1.7, night: 0.25 });
  box(matPanelLight, 0.3, 0.02, 0.3, 2.1, CEIL - 0.062, 3.6);
  bath.traverse((o) => { if (o.isMesh) o.userData.interactRoot = 'bath'; });
  interactables.push({ id: 'bath', object: bath, prompt: 'E: Refresh' });

  // ---------- Room fill lights (soft, no shadow) ----------
  const corridorFill = new THREE.PointLight(0x88aabb, 0.7, 16, 2);
  corridorFill.position.set(0, 1.8, 0);
  group.add(corridorFill);
  practicals.push({ light: corridorFill, day: 0.7, night: 0.25 });

  // ---------- Rest cycle ----------
  let restT = 0;
  function setRest(t) {
    restT = t;
    for (const p of practicals) p.light.intensity = THREE.MathUtils.lerp(p.day, p.night, t);
    for (const e of emissives) e.mat.emissiveIntensity = THREE.MathUtils.lerp(e.day, e.night, t);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.07, 0.018, t);
  }

  // Subtle light flicker on the mid corridor light
  let flickerT = 0;
  function tick(dt, time) {
    flickerT -= dt;
    const base = THREE.MathUtils.lerp(3.2, 0.6, restT);
    if (flickerT <= 0) {
      flickerT = 2 + Math.random() * 6;
      midLight.userData.flick = 0.35;
    }
    if (midLight.userData.flick > 0) {
      midLight.userData.flick -= dt;
      midLight.intensity = base * (0.82 + 0.18 * Math.abs(Math.sin(time * 47)));
    } else {
      midLight.intensity = base;
    }
  }

  scene.add(group);
  return { group, colliders, interactables, setRest, tick };
}
