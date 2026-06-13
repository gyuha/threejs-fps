import * as THREE from 'three';
import { paintedPanel, wornMetal, floorGrate, fabric, screenPanel } from './textures.js';

// ---------------------------------------------------------------------------
// Ship interior. Used-future, Star Wars freighter feel.
// Layout (metres), corridor runs along +Z (cockpit at -Z front):
//
//        cockpit (-Z)
//        [ viewport ]
//   ┌───────────────────┐
//   │      COCKPIT      │  z: -15 .. -9
//   └────────┬──────────┘
//   galley   │   crew quarters
//  ┌──────┐  │  ┌──────────┐
//  │  -X  │CORRIDOR│   +X   │      z: -3 .. 3
//  └──────┘  │  └──────────┘
//            │  bathroom (+X aft)
//        aft wall (+Z)
// ---------------------------------------------------------------------------

const PALETTE = {
  hull: '#cdc8bc',     // off-white painted hull
  hull2: '#bdb8ac',
  accent: '#c2641f',   // orange accent
  accentDim: '#7c4a22',
  metal: '#8c8e93',
  metalDark: '#54565c',
  teal: 0x5fd6e0,      // emissive practical
  warm: 0xffb057,      // emissive practical / lamps
};

function mat(props) { return new THREE.MeshStandardMaterial(props); }

export function buildShip(scene, env) {
  const group = new THREE.Group();
  scene.add(group);

  const colliders = [];      // {min:Vector3,max:Vector3}
  const interactables = [];  // {mesh, name, prompt, action}
  const practicalLights = []; // for rest-cycle dimming
  const emissiveMats = [];

  // -- shared materials -----------------------------------------------------
  const tHull = paintedPanel({ key: 'hull', color: PALETTE.hull, tiles: 2, dirt: 0.55, rust: 0.05 });
  const tHull2 = paintedPanel({ key: 'hull2', color: PALETTE.hull2, tiles: 3, dirt: 0.6, rust: 0.08 });
  const tAccent = paintedPanel({ key: 'accent', color: PALETTE.accent, tiles: 2, dirt: 0.5, rust: 0.12 });
  const tMetal = wornMetal({ key: 'struct', color: PALETTE.metal, rust: 0.2 });
  const tMetalDark = wornMetal({ key: 'dark', color: PALETTE.metalDark, rust: 0.3 });
  const tGrate = floorGrate({ key: 'floor', cells: 5 });
  const tFabricBed = fabric({ key: 'bed', color: '#39525a' });
  const tFabricSheet = fabric({ key: 'sheet', color: '#8a948f' });
  const tFabricSeat = fabric({ key: 'seat', color: '#4a3326' });

  const hullMat = mat({ ...tHull, envMap: env, envMapIntensity: 0.7, metalness: 0.55, roughness: 0.8 });
  const hull2Mat = mat({ ...tHull2, envMap: env, envMapIntensity: 0.7, metalness: 0.5, roughness: 0.85 });
  const accentMat = mat({ ...tAccent, envMap: env, envMapIntensity: 0.8, metalness: 0.6, roughness: 0.7 });
  const metalMat = mat({ ...tMetal, envMap: env, envMapIntensity: 1.1, metalness: 1.0, roughness: 0.55 });
  const metalDarkMat = mat({ ...tMetalDark, envMap: env, envMapIntensity: 1.0, metalness: 1.0, roughness: 0.6 });
  const grateMat = mat({ ...tGrate, envMap: env, envMapIntensity: 0.3, metalness: 0.25, roughness: 0.92 });
  const pipeMat = mat({ ...tMetal, envMap: env, envMapIntensity: 1.2, metalness: 1.0, roughness: 0.4, color: 0x9aa0a6 });
  // shared window glass — transparent, slight tint, lightly reflective
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0a1a22, metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.14,
    envMap: env, envMapIntensity: 0.4, side: THREE.DoubleSide,
  });
  const bedMat = mat({ ...tFabricBed, envMap: env, envMapIntensity: 0.3, roughness: 1.0, metalness: 0.0 });
  const sheetMat = mat({ ...tFabricSheet, envMap: env, envMapIntensity: 0.3, roughness: 1.0, metalness: 0.0 });
  const seatMat = mat({ ...tFabricSeat, envMap: env, envMapIntensity: 0.3, roughness: 0.95, metalness: 0.05 });

  // tile the textures appropriately per use by cloning
  function tile(material, rx, ry) {
    const m = material.clone();
    for (const k of ['map', 'roughnessMap', 'normalMap']) {
      if (m[k]) { m[k] = m[k].clone(); m[k].needsUpdate = true; m[k].repeat.set(rx, ry); m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; }
    }
    return m;
  }

  // -- primitive helpers ----------------------------------------------------
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  function box(w, h, d, material, x, y, z, collide = false) {
    const m = new THREE.Mesh(BOX, material);
    m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    if (collide) addCollider(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2);
    return m;
  }
  function addCollider(x0, y0, z0, x1, y1, z1) {
    colliders.push({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
  }
  function cyl(r, h, material, x, y, z, axis = 'y', rotZ = 0) {
    const g = new THREE.CylinderGeometry(r, r, h, 14);
    const m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.rotation.z += rotZ;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  }

  // emissive strip helper
  function strip(w, h, d, x, y, z, color, intensity = 2.4) {
    const m = new THREE.MeshStandardMaterial({
      color: 0x111111, emissive: new THREE.Color(color), emissiveIntensity: intensity,
      roughness: 0.4, metalness: 0.0,
    });
    emissiveMats.push({ m, base: intensity, color: new THREE.Color(color) });
    const mesh = box(w, h, d, m, x, y, z, false);
    return mesh;
  }

  // greeble cluster: random little boxes + pipes on a wall panel
  function greebleWall(cx, cy, cz, w, h, face) {
    const n = 5 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const gw = 0.08 + Math.random() * 0.22;
      const gh = 0.08 + Math.random() * 0.3;
      const gd = 0.04 + Math.random() * 0.08;
      const ox = (Math.random() - 0.5) * w;
      const oy = (Math.random() - 0.5) * h;
      const m = Math.random() > 0.5 ? metalMat : metalDarkMat;
      if (face === 'x') box(gd, gh, gw, m, cx, cy + oy, cz + ox);
      else box(gw, gh, gd, m, cx + ox, cy + oy, cz);
    }
  }

  // ===========================================================================
  // DIMENSIONS
  // ===========================================================================
  const CW = 1.7;      // corridor half-width (x)
  const CH = 2.8;      // ceiling height
  const Z_AFT = 6.5;   // aft wall
  const Z_COCK = -9;   // corridor->cockpit transition
  const COCK_Z = -15;  // cockpit front (viewport)
  const COCK_W = 3.6;  // cockpit half-width

  // ---------------------------------------------------------------------------
  // FLOORS & CEILINGS
  // ---------------------------------------------------------------------------
  // corridor floor (grate)
  const corrFloorMat = tile(grateMat, 3, (Z_AFT - Z_COCK) / 1.5);
  box(CW * 2, 0.12, Z_AFT - Z_COCK, corrFloorMat, 0, -0.06, (Z_AFT + Z_COCK) / 2, true);
  // corridor ceiling
  const corrCeilMat = tile(hull2Mat, 2, 6);
  box(CW * 2, 0.12, Z_AFT - Z_COCK, corrCeilMat, 0, CH + 0.06, (Z_AFT + Z_COCK) / 2, true);

  // ---------------------------------------------------------------------------
  // CORRIDOR WALLS (with openings cut for rooms by composing segments)
  // ---------------------------------------------------------------------------
  const wallT = 0.2;
  // +X corridor wall: opening for crew quarters (z -3..3) and bathroom (z 3.8..5.8)
  // build as segments
  const PORT_W = 0.9, PORT_Y0 = 0.95, PORT_Y1 = 2.05; // porthole window band
  function corridorWallX(side) {
    const x = side * CW;
    const mtl = tile(hullMat, 4, 2);
    // door openings (full height) and porthole z-positions (window band only)
    let doors, ports;
    if (side > 0) { doors = [[-3.0, 3.0], [3.8, 5.8]]; ports = [-5.5]; } // crew + bathroom
    else { doors = [[-3.2, 2.6]]; ports = [4.6]; }                       // galley
    // both doors and porthole columns are z-gaps in the main wall run
    const gaps = doors.slice();
    for (const pz of ports) gaps.push([pz - PORT_W / 2, pz + PORT_W / 2]);
    gaps.sort((a, b) => a[0] - b[0]);
    const segs = [];
    let z = Z_COCK;
    for (const [o0, o1] of gaps) { if (o0 > z) segs.push([z, o0]); z = Math.max(z, o1); }
    if (z < Z_AFT) segs.push([z, Z_AFT]);
    for (const [s0, s1] of segs) box(wallT, CH, s1 - s0, mtl, x, CH / 2, (s0 + s1) / 2, true);
    // door lintels
    for (const [o0, o1] of doors) box(wallT, 0.7, o1 - o0, tile(accentMat, 2, 1), x, CH - 0.35, (o0 + o1) / 2, false);
    // porthole: fill below + above the window band, leaving the band open to space, then frame it
    for (const pz of ports) {
      box(wallT, PORT_Y0, PORT_W, mtl, x, PORT_Y0 / 2, pz, true);
      box(wallT, CH - PORT_Y1, PORT_W, mtl, x, (CH + PORT_Y1) / 2, pz, true);
      addPorthole(x, side, (PORT_Y0 + PORT_Y1) / 2, pz, PORT_Y1 - PORT_Y0, PORT_W, group, metalMat, glassMat);
    }
  }
  corridorWallX(1);
  corridorWallX(-1);

  // aft wall
  box(CW * 2 + 0.4, CH, wallT, tile(hull2Mat, 3, 2), 0, CH / 2, Z_AFT, true);
  greebleWall(0, 1.4, Z_AFT - 0.15, 2.6, 1.8, 'z');
  // aft door panel (decorative, closed)
  box(1.3, 2.2, 0.06, tile(accentMat, 1, 2), 0, 1.1, Z_AFT - 0.12, false);
  box(1.5, 0.12, 0.16, metalMat, 0, 2.25, Z_AFT - 0.12, false);

  // ---------------------------------------------------------------------------
  // COCKPIT
  // ---------------------------------------------------------------------------
  // floor + ceiling
  box(COCK_W * 2, 0.12, Z_COCK - COCK_Z, tile(grateMat, 4, 3), 0, -0.06, (Z_COCK + COCK_Z) / 2, true);
  box(COCK_W * 2, 0.12, Z_COCK - COCK_Z, tile(hull2Mat, 3, 3), 0, CH + 0.06, (Z_COCK + COCK_Z) / 2, true);
  // side walls
  box(wallT, CH, Z_COCK - COCK_Z, tile(hullMat, 3, 2), COCK_W, CH / 2, (Z_COCK + COCK_Z) / 2, true);
  box(wallT, CH, Z_COCK - COCK_Z, tile(hullMat, 3, 2), -COCK_W, CH / 2, (Z_COCK + COCK_Z) / 2, true);
  greebleWall(COCK_W - 0.12, 1.5, -11, 0, 2, 'x');
  greebleWall(-COCK_W + 0.12, 1.5, -11, 0, 2, 'x');
  // walls connecting corridor (CW) to cockpit (COCK_W) at z=Z_COCK
  box(COCK_W - CW, CH, wallT, tile(accentMat, 2, 2), (COCK_W + CW) / 2, CH / 2, Z_COCK, true);
  box(COCK_W - CW, CH, wallT, tile(accentMat, 2, 2), -(COCK_W + CW) / 2, CH / 2, Z_COCK, true);

  // ---- viewport front wall: frame around a big opening ----
  // We leave the centre open (glass) so space shows through. Frame = mullions.
  const vpY0 = 0.9, vpY1 = 2.5, vpHalf = 2.7;
  // top + bottom hull around the viewport
  box(COCK_W * 2, vpY0, wallT, tile(hull2Mat, 4, 1), 0, vpY0 / 2, COCK_Z, true);
  box(COCK_W * 2, CH - vpY1, wallT, tile(hull2Mat, 4, 1), 0, (CH + vpY1) / 2, COCK_Z, true);
  // side hull beyond viewport
  box(COCK_W - vpHalf, vpY1 - vpY0, wallT, tile(accentMat, 1, 2), (COCK_W + vpHalf) / 2, (vpY0 + vpY1) / 2, COCK_Z, true);
  box(COCK_W - vpHalf, vpY1 - vpY0, wallT, tile(accentMat, 1, 2), -(COCK_W + vpHalf) / 2, (vpY0 + vpY1) / 2, COCK_Z, true);
  // mullions (vertical frame bars)
  for (const mx of [-vpHalf, -vpHalf / 3, vpHalf / 3, vpHalf]) {
    box(0.12, vpY1 - vpY0, 0.18, metalMat, mx, (vpY0 + vpY1) / 2, COCK_Z + 0.02, false);
  }
  box(vpHalf * 2, 0.12, 0.18, metalMat, 0, vpY0, COCK_Z + 0.02, false);
  box(vpHalf * 2, 0.12, 0.18, metalMat, 0, vpY1, COCK_Z + 0.02, false);
  // glass pane (transparent, slight tint + reflective) — shared glassMat
  const glass = box(vpHalf * 2, vpY1 - vpY0, 0.03, glassMat, 0, (vpY0 + vpY1) / 2, COCK_Z + 0.05, false);
  glass.castShadow = false;

  // cockpit console: angled dashboard under the viewport with screens
  const consoleMat = tile(metalDarkMat, 2, 1);
  const dash = box(vpHalf * 2 + 0.4, 0.5, 0.7, consoleMat, 0, 0.75, COCK_Z + 1.0, true);
  dash.rotation.x = -0.25; dash.position.y = 0.85;
  // screens on console
  for (let i = -1; i <= 1; i++) {
    const s = screenPanel({ key: 'cock' + i, hue: i === 0 ? '#ffb057' : '#5fd6e0' });
    const sm = new THREE.MeshStandardMaterial({
      map: s.map, emissive: 0xffffff, emissiveMap: s.map, emissiveIntensity: 1.4, roughness: 0.3,
    });
    emissiveMats.push({ m: sm, base: 1.4, color: new THREE.Color(0xffffff) });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), sm);
    screen.position.set(i * 1.3, 1.0, COCK_Z + 0.72); screen.rotation.x = -0.55;
    group.add(screen);
  }
  // pilot seat
  box(0.9, 0.2, 0.9, seatMat, 0, 0.55, COCK_Z + 2.6, true);
  box(0.9, 1.0, 0.2, seatMat, 0, 1.05, COCK_Z + 3.0, true);
  cyl(0.08, 0.5, metalMat, 0, 0.3, COCK_Z + 2.6, 'y');

  // ---------------------------------------------------------------------------
  // CREW QUARTERS  (+X side, z -3..3)
  // ---------------------------------------------------------------------------
  const CQ = { x0: CW, x1: 6.4, z0: -3.2, z1: 3.2 };
  buildRoom(CQ, '#bdb8ac');
  // bed — pushed against the far (+X) wall, long axis along Z, head at aft end
  const bedX = CQ.x1 - 0.85; // 5.55
  const bedZ = 1.2, headZ = 2.55;
  const bedFrame = box(1.55, 0.42, 2.6, metalDarkMat, bedX, 0.21, bedZ, true);
  const mattress = box(1.42, 0.26, 2.45, sheetMat, bedX, 0.55, bedZ, false);
  // blanket folded over the foot half (teal)
  box(1.46, 0.12, 1.1, bedMat, bedX, 0.64, bedZ - 0.75, false);
  const pillow = box(1.2, 0.2, 0.5, tile(sheetMat, 1, 1), bedX, 0.74, headZ - 0.35, false);
  // headboard panel + reading light
  const headboard = box(1.55, 0.95, 0.14, tile(accentMat, 1, 1), bedX, 0.85, headZ + 0.05, false);
  strip(1.3, 0.05, 0.05, bedX, 1.45, headZ - 0.05, PALETTE.warm, 2.0);
  interactables.push({
    mesh: mattress, name: 'bed', prompt: 'Sleep',
    highlightMeshes: [mattress, bedFrame, pillow, headboard],
  });
  // storage lockers along aft wall
  for (let i = 0; i < 3; i++) box(0.95, 1.5, 0.55, tile(accentMat, 1, 1), CQ.x0 + 0.8 + i * 1.0, 0.75, CQ.z1 - 0.32, true);
  // desk + stool + monitor on the -Z end wall
  box(1.4, 0.08, 0.6, tile(metalMat, 1, 1), CQ.x0 + 1.4, 0.78, CQ.z0 + 0.4, true);
  box(0.08, 0.78, 0.5, metalDarkMat, CQ.x0 + 0.85, 0.39, CQ.z0 + 0.4, false);
  box(0.08, 0.78, 0.5, metalDarkMat, CQ.x0 + 1.95, 0.39, CQ.z0 + 0.4, false);
  cyl(0.22, 0.1, seatMat, CQ.x0 + 1.4, 0.5, CQ.z0 + 0.95, 'y');
  cyl(0.05, 0.5, metalMat, CQ.x0 + 1.4, 0.25, CQ.z0 + 0.95, 'y');
  addWallScreen(CQ.x0 + 1.4, 1.45, CQ.z0 + 0.16, 'z', 1, env, emissiveMats, group);
  // ceiling pipe run + wall greebles so no bare panels
  cyl(0.06, CQ.z1 - CQ.z0, pipeMat, CQ.x0 + 0.4, CH - 0.22, (CQ.z0 + CQ.z1) / 2, 'z');
  greebleWall(CQ.x1 - 0.12, 1.7, -1.6, 1.6, 1.4, 'x');
  greebleWall(CQ.x0 + 2.6, 1.6, CQ.z0 + 0.12, 1.4, 1.4, 'z');

  // ---------------------------------------------------------------------------
  // GALLEY  (-X side, z -3..2.4)
  // ---------------------------------------------------------------------------
  const GAL = { x0: -6.0, x1: -CW, z0: -3.2, z1: 2.6 };
  buildRoom(GAL, '#bdb8ac');
  // counter
  const galX = (GAL.x0 + GAL.x1) / 2;
  box(0.9, 0.95, 3.4, tile(metalMat, 1, 3), GAL.x0 + 0.55, 0.475, -0.3, true);
  // counter top lip
  box(1.0, 0.08, 3.5, metalMat, GAL.x0 + 0.55, 0.96, -0.3, false);
  // sink + appliances (greebles on counter)
  box(0.5, 0.12, 0.5, metalDarkMat, GAL.x0 + 0.55, 1.02, -1.2, false);
  cyl(0.04, 0.3, pipeMat, GAL.x0 + 0.55, 1.15, -1.2, 'y');
  // overhead cabinets with emissive underglow
  box(0.7, 0.6, 3.2, tile(accentMat, 1, 3), GAL.x0 + 0.45, 2.1, -0.3, false);
  strip(0.5, 0.04, 3.0, GAL.x0 + 0.6, 1.78, -0.3, PALETTE.teal, 2.6);
  // food dispenser panel — interaction target
  const disp = box(0.7, 0.9, 0.7, tile(metalDarkMat, 1, 1), galX + 0.2, 1.2, 1.8, true);
  const dispScreen = screenPanel({ key: 'galley', hue: '#5fd6e0' });
  const dispMat = new THREE.MeshStandardMaterial({ map: dispScreen.map, emissive: 0xffffff, emissiveMap: dispScreen.map, emissiveIntensity: 1.6, roughness: 0.3 });
  emissiveMats.push({ m: dispMat, base: 1.6, color: new THREE.Color(0xffffff) });
  const dispFace = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), dispMat);
  dispFace.position.set(galX + 0.2, 1.35, 1.8 + 0.36); dispFace.rotation.y = 0;
  group.add(dispFace);
  interactables.push({ mesh: disp, name: 'galley', prompt: 'Eat', highlightMeshes: [disp, dispFace] });
  greebleWall(GAL.x0 + 0.12, 1.8, 1.5, 1.2, 1.0, 'x');
  greebleWall(galX + 0.5, 1.6, GAL.z0 + 0.12, 1.6, 1.4, 'z');
  // ceiling pipe run + a hanging conduit
  cyl(0.06, GAL.z1 - GAL.z0, pipeMat, GAL.x1 - 0.4, CH - 0.22, (GAL.z0 + GAL.z1) / 2, 'z');
  cyl(0.04, GAL.z1 - GAL.z0, metalDarkMat, GAL.x1 - 0.55, CH - 0.34, (GAL.z0 + GAL.z1) / 2, 'z');
  // stacked supply crates in the corner
  box(0.5, 0.5, 0.5, tile(metalMat, 1, 1), GAL.x0 + 1.3, 0.25, GAL.z1 - 0.5, true);
  box(0.5, 0.5, 0.5, tile(accentMat, 1, 1), GAL.x0 + 1.3, 0.75, GAL.z1 - 0.5, false);
  box(0.45, 0.45, 0.45, tile(metalDarkMat, 1, 1), GAL.x0 + 0.8, 0.22, GAL.z1 - 0.55, true);

  // ---------------------------------------------------------------------------
  // BATHROOM  (+X side aft, z 3.8..5.8) — tiny
  // ---------------------------------------------------------------------------
  const BR = { x0: CW, x1: 3.6, z0: 3.8, z1: 5.9 };
  buildRoom(BR, '#a9b0b2');
  const brX = (BR.x0 + BR.x1) / 2;
  // basin
  box(0.6, 0.12, 0.5, metalMat, BR.x1 - 0.4, 0.9, 4.4, true);
  box(0.5, 0.85, 0.45, metalDarkMat, BR.x1 - 0.4, 0.45, 4.4, true);
  cyl(0.03, 0.25, pipeMat, BR.x1 - 0.4, 1.05, 4.3, 'y');
  // shower stall frame
  box(0.06, 2.2, 1.0, metalMat, BR.x0 + 0.1, 1.1, 5.3, false);
  strip(0.04, 0.04, 1.6, brX, 2.3, 4.8, PALETTE.teal, 2.2);
  // mirror (reflective-ish dark panel)
  box(0.04, 0.7, 0.5, new THREE.MeshStandardMaterial({ color: 0x223038, metalness: 1.0, roughness: 0.08, envMap: env, envMapIntensity: 1.0 }), BR.x1 - 0.06, 1.5, 4.4, false);
  // door interaction target (a recessed panel on the bathroom back wall)
  const brPanel = box(0.06, 1.6, 0.7, tile(accentMat, 1, 2), BR.x0 + 0.06, 1.1, 5.3, false);
  interactables.push({ mesh: brPanel, name: 'bathroom', prompt: 'Freshen up', highlightMeshes: [brPanel] });

  // ---------------------------------------------------------------------------
  // CORRIDOR DRESSING — pipes, conduits, emissive strips, portholes
  // ---------------------------------------------------------------------------
  // ceiling light strips down corridor
  for (let z = Z_COCK + 1; z < Z_AFT; z += 2.2) {
    strip(0.5, 0.05, 0.9, 0, CH - 0.04, z, PALETTE.warm, 2.2);
  }
  // floor accent strips (edge lighting)
  strip(0.06, 0.05, Z_AFT - Z_COCK, CW - 0.12, 0.05, (Z_AFT + Z_COCK) / 2, PALETTE.teal, 1.6);
  strip(0.06, 0.05, Z_AFT - Z_COCK, -CW + 0.12, 0.05, (Z_AFT + Z_COCK) / 2, PALETTE.teal, 1.6);

  // pipes running along the ceiling corners
  for (const sx of [-1, 1]) {
    cyl(0.07, Z_AFT - Z_COCK, pipeMat, sx * (CW - 0.18), CH - 0.25, (Z_AFT + Z_COCK) / 2, 'z');
    // pipe brackets
    for (let z = Z_COCK + 1; z < Z_AFT; z += 1.8) box(0.16, 0.16, 0.1, metalDarkMat, sx * (CW - 0.18), CH - 0.25, z, false);
  }
  // conduit bundle low on one wall
  for (let i = 0; i < 3; i++)
    cyl(0.04, Z_AFT - Z_COCK, metalDarkMat, -(CW - 0.1), 0.4 + i * 0.12, (Z_AFT + Z_COCK) / 2, 'z');

  // (corridor portholes are built inside corridorWallX, with real wall openings)

  // a readout near aft on +X solid wall (z ~ 5.9..6.5 region is solid)
  addWallScreen(CW - 0.12, 1.6, 6.0, 'x', -1, env, emissiveMats, group);

  // ---------------------------------------------------------------------------
  // LIGHTS
  // ---------------------------------------------------------------------------
  // ambient fill (very low, GTAO + emissive carry the rest)
  const amb = new THREE.AmbientLight(0x3a4452, 0.65);
  scene.add(amb);
  practicalLights.push({ light: amb, baseIntensity: 0.65, baseColor: amb.color.clone(), warmShift: 0x4a3a30 });

  // cool space key light through the viewport (shadow-casting)
  const spaceLight = new THREE.DirectionalLight(0xbcd2ff, 0.4);
  spaceLight.position.set(0.5, 3.5, COCK_Z - 4);
  spaceLight.target.position.set(0, 1, 0);
  spaceLight.castShadow = true;
  spaceLight.shadow.mapSize.set(2048, 2048);
  spaceLight.shadow.camera.near = 0.5; spaceLight.shadow.camera.far = 40;
  spaceLight.shadow.camera.left = -10; spaceLight.shadow.camera.right = 10;
  spaceLight.shadow.camera.top = 8; spaceLight.shadow.camera.bottom = -2;
  spaceLight.shadow.bias = -0.0004;
  spaceLight.shadow.normalBias = 0.02;
  scene.add(spaceLight); scene.add(spaceLight.target);
  practicalLights.push({ light: spaceLight, baseIntensity: 0.4, baseColor: spaceLight.color.clone(), warmShift: 0x6a4a3a, restIntensity: 0.15 });

  // warm practicals (point lights, no shadow) — one per zone
  function practical(x, y, z, color, intensity, dist) {
    const l = new THREE.PointLight(color, intensity, dist, 2.0);
    l.position.set(x, y, z);
    scene.add(l);
    practicalLights.push({ light: l, baseIntensity: intensity, baseColor: l.color.clone(), warmShift: color });
    return l;
  }
  practical(0, CH - 0.3, -3, PALETTE.warm, 7, 9);     // corridor mid
  practical(0, CH - 0.3, 3.5, PALETTE.warm, 6, 9);    // corridor aft
  practical(0, CH - 0.4, -13, 0xbcd2ff, 2.4, 8);      // cockpit cool key (deep, dim)
  practical(0, 1.2, -14, PALETTE.warm, 2.4, 5);       // cockpit warm console glow
  practical((CQ.x0 + CQ.x1) / 2, CH - 0.4, 0, PALETTE.warm, 8, 7); // crew
  practical((GAL.x0 + GAL.x1) / 2, CH - 0.4, -0.3, 0x8fd8df, 7, 7); // galley teal
  practical((BR.x0 + BR.x1) / 2, CH - 0.4, 4.8, 0x9fd0d8, 4, 5);   // bathroom

  // ---------------------------------------------------------------------------
  // REST CYCLE: t=0 normal "day", t=1 dim warm "night". Lerp light intensities.
  // ---------------------------------------------------------------------------
  const _restCol = new THREE.Color();
  function setRestCycle(t) {
    for (const p of practicalLights) {
      const restMul = p.restIntensity !== undefined ? p.restIntensity / p.baseIntensity : 0.28;
      const mul = 1 - t * (1 - restMul);
      p.light.intensity = p.baseIntensity * mul;
      if (p.warmShift !== undefined) {
        _restCol.set(p.warmShift);
        p.light.color.copy(p.baseColor).lerp(_restCol, t * 0.7);
      }
    }
    for (const e of emissiveMats) {
      e.m.emissiveIntensity = e.base * (1 - t * 0.45);
    }
  }

  return {
    group, colliders, interactables, setRestCycle,
    bounds: { Z_AFT, Z_COCK, COCK_Z, CW, COCK_W, CH },
  };

  // ---------------------------------------------------------------------------
  // helper: build a side-room shell (floor, ceiling, far + side walls, open to corridor)
  // ---------------------------------------------------------------------------
  function buildRoom(R) {
    const w = R.x1 - R.x0, d = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
    // floor
    box(w, 0.12, d, tile(grateMat, Math.ceil(w / 1.5), Math.ceil(d / 1.5)), cx, -0.06, cz, false);
    // ceiling
    box(w, 0.12, d, tile(hull2Mat, Math.ceil(w / 2), Math.ceil(d / 2)), cx, CH + 0.06, cz, true);
    // far wall (the x-extreme away from corridor)
    const farX = R.x0 < 0 ? R.x0 : R.x1;
    box(wallT, CH, d, tile(hullMat, Math.ceil(d / 1.5), 2), farX, CH / 2, cz, true);
    // two end walls (z extremes)
    box(w, CH, wallT, tile(hullMat, Math.ceil(w / 1.5), 2), cx, CH / 2, R.z0, true);
    box(w, CH, wallT, tile(hullMat, Math.ceil(w / 1.5), 2), cx, CH / 2, R.z1, true);
  }
}

// Square framed porthole over a real opening in a corridor side wall.
// x: wall plane x, side: +1/-1 (wall is at +/-CW), cy/cz: window centre,
// winH/winW: opening size. Builds a chunky metal frame + glass + corner bolts.
function addPorthole(x, side, cy, cz, winH, winW, group, frameMat, glassMat) {
  const inX = x - side * 0.02; // a touch inward
  const frame = frameMat;
  const t = 0.1, p = 0.12; // bar cross-section, proud depth
  // top / bottom bars (run along z)
  for (const sy of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(p, t, winW + 0.18), frame);
    bar.position.set(inX, cy + sy * (winH / 2 + 0.02), cz);
    bar.castShadow = bar.receiveShadow = true; group.add(bar);
  }
  // left / right bars (run along y)
  for (const sz of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(p, winH + 0.18, t), frame);
    bar.position.set(inX, cy, cz + sz * (winW / 2 + 0.02));
    bar.castShadow = bar.receiveShadow = true; group.add(bar);
  }
  // corner bolts
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8),
      new THREE.MeshStandardMaterial({ color: 0x70747a, metalness: 1, roughness: 0.5 }));
    b.position.set(inX - side * 0.04, cy + sy * (winH / 2 + 0.02), cz + sz * (winW / 2 + 0.02));
    b.rotation.z = Math.PI / 2; group.add(b);
  }
  // glass pane filling the opening
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.04, winH, winW), glassMat);
  glass.position.set(x, cy, cz); group.add(glass);
}

// small glowing wall readout
function addWallScreen(x, y, z, axis, sx, env, emissiveMats, group) {
  const s = screenPanel({ key: 'wall' + z, hue: '#5fd6e0' });
  const m = new THREE.MeshStandardMaterial({ map: s.map, emissive: 0xffffff, emissiveMap: s.map, emissiveIntensity: 1.3, roughness: 0.3 });
  emissiveMats.push({ m, base: 1.3, color: new THREE.Color(0xffffff) });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), m);
  mesh.position.set(x, y, z);
  const bezMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.9, roughness: 0.5, envMap: env });
  let bz;
  if (axis === 'x') {
    mesh.rotation.y = sx * Math.PI / 2;
    bz = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.82), bezMat);
    bz.position.set(x + sx * 0.02, y, z);
  } else { // 'z' wall, faces +z
    bz = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.62, 0.06), bezMat);
    bz.position.set(x, y, z - sx * 0.02);
  }
  group.add(mesh);
  group.add(bz);
}
