// Exterior space: parallax starfield, drifting planet with atmosphere rim, nebulas.
import * as THREE from 'three';
import { softCircleTexture, nebulaTexture, planetTexture } from './textures.js';

export function buildSpace(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const starSprite = softCircleTexture(64);

  // --- Two star layers for parallax (rotating at different speeds) ---
  function starLayer(count, radius, size, speed, tintVar) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // uniform sphere
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      pos[i * 3] = r * Math.cos(a) * radius;
      pos[i * 3 + 1] = u * radius;
      pos[i * 3 + 2] = r * Math.sin(a) * radius;
      const warm = Math.random();
      const b = 0.55 + Math.random() * 0.45;
      col[i * 3] = b * (warm > 0.8 ? 1.0 : 0.85 + tintVar);
      col[i * 3 + 1] = b * 0.9;
      col[i * 3 + 2] = b * (warm > 0.8 ? 0.8 : 1.0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.PointsMaterial({
      size, map: starSprite, transparent: true, depthWrite: false,
      vertexColors: true, sizeAttenuation: false, fog: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, m);
    pts.userData.speed = speed;
    pts.frustumCulled = false;
    group.add(pts);
    return pts;
  }
  const layerFar = starLayer(2600, 700, 1.6, 0.009, 0.05);
  const layerNear = starLayer(1200, 420, 2.4, 0.022, 0.0);
  const layerBright = starLayer(140, 550, 4.0, 0.015, 0.1);

  // --- Planet with atmosphere rim, drifting past the windows ---
  const planetGroup = new THREE.Group();
  group.add(planetGroup);
  const planetR = 70;
  // self-shaded planet: fixed sun dir baked into the shader so no scene light
  // is needed (a real DirectionalLight would flood the ship interior).
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(planetR, 48, 32),
    new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        map: { value: planetTexture(1024) },
        sunDir: { value: new THREE.Vector3(-0.55, 0.35, 0.35).normalize() },
      },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec2 vUv;
        void main() {
          vN = normalize(mat3(modelMatrix) * normal);
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 sunDir;
        varying vec3 vN; varying vec2 vUv;
        void main() {
          vec3 alb = texture2D(map, vUv).rgb;
          float ndl = dot(normalize(vN), sunDir);
          float day = smoothstep(-0.08, 0.25, ndl);
          vec3 col = alb * (0.03 + 1.15 * day);
          // warm terminator band
          float term = smoothstep(-0.12, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.3, ndl));
          col += vec3(0.35, 0.16, 0.05) * term * alb;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  planetGroup.add(planet);
  // atmosphere rim: backside fresnel shell
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(planetR * 1.045, 48, 32),
    new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color(0x6fb8ff) } },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec3 vV;
        void main() {
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vN; varying vec3 vV; uniform vec3 c;
        void main() {
          float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
          gl_FragColor = vec4(c, f * 1.8);
        }`,
    }),
  );
  planetGroup.add(atmo);

  // --- Nebula billboards ---
  const nebTints = [[90, 60, 160], [40, 90, 150], [150, 70, 110]];
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(512, nebTints[i % 3]),
      transparent: true, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending, opacity: 0.85,
    }));
    const a = (i / 4) * Math.PI * 2 + 0.7;
    sp.position.set(Math.cos(a) * 620, -60 + i * 70, Math.sin(a) * 620);
    sp.scale.setScalar(420 + i * 90);
    group.add(sp);
  }

  // --- Planet drift: slides across the cockpit view (-Z hemisphere) over ~75s ---
  const DRIFT_PERIOD = 78;
  function placePlanet(t) {
    // angle sweeps so the planet crosses the forward view, then loops around
    const a = ((t % DRIFT_PERIOD) / DRIFT_PERIOD) * Math.PI * 2;
    const dist = 240;
    // path: mostly ahead and to the left, sweeping right and below
    planetGroup.position.set(
      Math.sin(a) * dist * 0.9 - 30,
      -40 + Math.cos(a * 0.5) * 30,
      -Math.cos(a) * dist - 60,
    );
    planet.rotation.y = t * 0.01;
  }
  placePlanet(0);

  function update(dt, t) {
    layerFar.rotation.y += dt * layerFar.userData.speed;
    layerFar.rotation.z += dt * layerFar.userData.speed * 0.3;
    layerNear.rotation.y += dt * layerNear.userData.speed;
    layerNear.rotation.x += dt * layerNear.userData.speed * 0.25;
    layerBright.rotation.y += dt * layerBright.userData.speed;
    placePlanet(t);
  }

  return { group, update };
}
