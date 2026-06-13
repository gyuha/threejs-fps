import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Exterior space, seen through the cockpit viewport and portholes.
// - Parallax starfield (two layers) that slowly drifts.
// - One large planet with an atmosphere rim glow, sliding past over ~75s.
// - Distant nebula billboards.
// Everything sits far from the ship so it reads as "outside".
// ---------------------------------------------------------------------------

export function buildSpace(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // ---- starfield: two Points layers for parallax ----
  function starLayer(count, radius, size) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      // bias stars toward -Z hemisphere (out the viewport) but fill sphere
      const u = Math.random(), v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = radius * (0.8 + Math.random() * 0.2);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = r * Math.cos(phi);
      // star colour: mostly white, some blue/orange
      const t = Math.random();
      if (t > 0.85) c.setRGB(0.7, 0.8, 1.0);
      else if (t > 0.7) c.setRGB(1.0, 0.85, 0.7);
      else c.setRGB(1, 1, 1);
      const b = 0.65 + Math.random() * 0.55;
      col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tex = starTexture();
    const mat = new THREE.PointsMaterial({
      size, map: tex, vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false,
      fog: false, // space must not be eaten by the interior fog
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    return pts;
  }

  const farStars = starLayer(4200, 900, 2.0);
  const nearStars = starLayer(2200, 480, 3.0);

  // ---- planet ----
  const planet = makePlanet();
  planet.group.position.set(120, 38, -430);
  group.add(planet.group);

  // ---- nebulae (additive billboards) ----
  const nebulae = [];
  const nebCfg = [
    { x: -160, y: 110, z: -640, s: 560, hue: '#7a4fd0' }, // purple, upper-left of viewport
    { x: 300, y: -150, z: -720, s: 640, hue: '#b04a78' }, // magenta, lower-right
    { x: 60, y: 230, z: -700, s: 500, hue: '#3a86a8' },   // teal, top
  ];
  for (const n of nebCfg) {
    const spr = makeNebula(n.hue);
    spr.position.set(n.x, n.y, n.z);
    spr.scale.set(n.s, n.s, 1);
    group.add(spr);
    nebulae.push(spr);
  }

  // ---- distant sun glow sprite for the key direction (kept subtle) ----
  const sun = makeGlow('#fff3d8', 0.4);
  sun.position.set(-260, 150, -700);
  sun.scale.set(220, 220, 1);
  group.add(sun);

  // ---------------------------------------------------------------------------
  // animation: drift starfield, slide planet across over ~75s loop.
  // ---------------------------------------------------------------------------
  const driftPeriod = 78; // seconds for the planet to traverse
  let elapsed = 0;
  const planetStartX = 200, planetEndX = -240;
  const planetY = 34, planetZ = -430;

  function update(dt) {
    elapsed += dt;
    // starfield slow rotation = sense of motion/parallax
    farStars.rotation.y += dt * 0.004;
    farStars.rotation.x += dt * 0.0015;
    nearStars.rotation.y += dt * 0.009;
    nearStars.rotation.x += dt * 0.003;

    // planet traverse with eased loop
    const tp = (elapsed % driftPeriod) / driftPeriod; // 0..1
    const ease = tp; // linear traverse reads as steady flight
    planet.group.position.x = planetStartX + (planetEndX - planetStartX) * ease;
    planet.group.position.y = planetY + Math.sin(tp * Math.PI) * 18;
    planet.group.position.z = planetZ;
    planet.mesh.rotation.y += dt * 0.012;

    // nebula gentle parallax
    for (let i = 0; i < nebulae.length; i++) {
      nebulae[i].position.x -= dt * (2.5 + i * 1.5);
      if (nebulae[i].position.x < -900) nebulae[i].position.x += 1800;
    }

    // update atmosphere rim to face camera-ish (sun from +x)
  }

  return { group, update, planet };
}

// soft round star sprite
let _starTex = null;
function starTexture() {
  if (_starTex) return _starTex;
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  _starTex = new THREE.CanvasTexture(c);
  return _starTex;
}

// procedural planet: self-lit surface shader + fresnel atmosphere shell.
// We bypass the scene lighting entirely (three filters lights by camera layers,
// so a light can't be isolated to just the planet). A fixed world-space sun
// direction in the shader gives a clean terminator that drifts as it rotates.
function makePlanet() {
  const group = new THREE.Group();

  const tex = planetTexture();
  const surfMat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      map: { value: tex },
      sunDir: { value: new THREE.Vector3(-0.5, 0.35, 0.8).normalize() },
      ambient: { value: new THREE.Color(0x2b3a55) },
      sunColor: { value: new THREE.Color(0xfff1da) },
    },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec2 vUv;
      void main(){
        vN = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform vec3 sunDir; uniform vec3 ambient; uniform vec3 sunColor;
      varying vec3 vN; varying vec2 vUv;
      void main(){
        vec3 base = texture2D(map, vUv).rgb;
        base = pow(base, vec3(2.2)); // sRGB -> linear (custom shader, no auto decode)
        float ndl = dot(normalize(vN), normalize(sunDir));
        float lit = smoothstep(-0.12, 0.30, ndl); // soft terminator
        vec3 col = base * (ambient + sunColor * lit * 1.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(110, 64, 48), surfMat);
  group.add(mesh);

  // atmosphere rim glow (additive backside fresnel shader)
  const atmoMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
    uniforms: { glowColor: { value: new THREE.Color(0x5fa8ff) }, coef: { value: 0.9 }, power: { value: 3.2 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vView;
      void main(){
        vec4 wp = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal);
        vView = normalize(-wp.xyz);
        gl_Position = projectionMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 glowColor; uniform float coef; uniform float power;
      varying vec3 vN; varying vec3 vView;
      void main(){
        float rim = pow(coef - dot(vN, vView), power);
        rim = clamp(rim, 0.0, 1.0);
        gl_FragColor = vec4(glowColor, rim);
      }`,
  });
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(118, 64, 48), atmoMat);
  group.add(atmo);

  return { group, mesh, atmo };
}

let _planetTex = null;
function planetTexture() {
  if (_planetTex) return _planetTex;
  const w = 1024, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  // base gradient bands (warm ochre -> rust)
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#c98a4a');
  base.addColorStop(0.3, '#a8633a');
  base.addColorStop(0.5, '#caa06a');
  base.addColorStop(0.7, '#8a4e30');
  base.addColorStop(1, '#b07a48');
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  // horizontal turbulent bands
  for (let y = 0; y < h; y++) {
    const band = Math.sin(y * 0.05) * 0.5 + 0.5;
    const wobble = Math.sin(y * 0.3 + Math.cos(y * 0.07) * 3) * 8;
    ctx.globalAlpha = 0.06 + band * 0.05;
    ctx.fillStyle = band > 0.5 ? '#e0b884' : '#6e3e26';
    ctx.fillRect(wobble, y, w, 1);
  }
  ctx.globalAlpha = 1;
  // swirl spots
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const r = 10 + Math.random() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = Math.random() > 0.5;
    g.addColorStop(0, warm ? 'rgba(230,190,140,0.5)' : 'rgba(110,70,45,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r, 0, 0, 7); ctx.fill();
  }
  _planetTex = new THREE.CanvasTexture(c);
  _planetTex.colorSpace = THREE.SRGBColorSpace;
  return _planetTex;
}

// additive nebula billboard
function makeNebula(hue) {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  const col = new THREE.Color(hue);
  const rgb = `${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0}`;
  // layered soft blobs
  for (let i = 0; i < 30; i++) {
    const x = s / 2 + (Math.random() - 0.5) * s * 0.8;
    const y = s / 2 + (Math.random() - 0.5) * s * 0.8;
    const r = 26 + Math.random() * 82;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${0.16 + Math.random() * 0.22})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  // a few brighter star-forming cores
  for (let i = 0; i < 5; i++) {
    const x = s / 2 + (Math.random() - 0.5) * s * 0.5;
    const y = s / 2 + (Math.random() - 0.5) * s * 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 30);
    g.addColorStop(0, `rgba(255,255,255,0.18)`);
    g.addColorStop(0.4, `rgba(${rgb},0.22)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 30, 0, 7); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 1.0 });
  return new THREE.Sprite(mat);
}

function makeGlow(hue, opacity) {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, hue); g.addColorStop(0.2, hue);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity });
  return new THREE.Sprite(mat);
}
