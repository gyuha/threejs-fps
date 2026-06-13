import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Procedural texture toolkit.
// Everything is canvas-generated: albedo / roughness / normal, plus noise-based
// grime. No image files. Textures are cached by key so shared surfaces reuse
// GPU memory.
// ---------------------------------------------------------------------------

const _cache = new Map();
function cached(key, build) {
  if (_cache.has(key)) return _cache.get(key);
  const v = build();
  _cache.set(key, v);
  return v;
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Cheap deterministic value noise (seeded), tileable-ish via wrap.
function makeNoise(seed = 1) {
  const perm = new Uint8Array(512);
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  const grad = (h, x, y) => {
    const u = h & 1 ? x : -x, v = h & 2 ? y : -y;
    return u + v;
  };
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const A = perm[X] + Y, B = perm[X + 1] + Y;
    return (lerp(
      lerp(grad(perm[A], x, y), grad(perm[B], x - 1, y), u),
      lerp(grad(perm[A + 1], x, y - 1), grad(perm[B + 1], x - 1, y - 1), u),
      v) + 1) * 0.5;
  };
}

function fbm(noise, x, y, oct = 4, lac = 2, gain = 0.5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise(x * freq, y * freq);
    norm += amp; amp *= gain; freq *= lac;
  }
  return sum / norm;
}

// Convert a grayscale height canvas into a tangent-space normal map texture.
function heightToNormal(heightCanvas, strength = 2.0) {
  const size = heightCanvas.width;
  const hctx = heightCanvas.getContext('2d');
  const hd = hctx.getImageData(0, 0, size, size).data;
  const out = canvas(size);
  const octx = out.getContext('2d');
  const img = octx.createImageData(size, size);
  const at = (x, y) => {
    x = (x + size) % size; y = (y + size) % size;
    return hd[(y * size + x) * 4] / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = at(x - 1, y), r = at(x + 1, y);
      const u = at(x, y - 1), d = at(x, y + 1);
      let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const i = (y * size + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function texFrom(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function dataTexFrom(c) {
  // non-color data (roughness/metalness)
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Paint a base of grime / streaks / scratches shared by metal surfaces.
function grime(ctx, size, noise, opts = {}) {
  const { streaks = true, rust = 0.0, dirt = 0.5 } = opts;
  // soft dirt blotches
  ctx.globalCompositeOperation = 'multiply';
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = fbm(noise, x / 70, y / 70, 5);
      const v = 1 - dirt * 0.5 * Math.pow(n, 2);
      const a = Math.floor(v * 255);
      ctx.fillStyle = `rgb(${a},${Math.floor(a * 0.97)},${Math.floor(a * 0.92)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  // vertical drip streaks
  if (streaks) {
    for (let i = 0; i < size / 9; i++) {
      const x = Math.floor(noise(i * 3.1, 7.7) * size);
      const len = 30 + noise(i, 2.2) * (size * 0.5);
      const y0 = noise(i * 1.7, 9.3) * size;
      const w = 1 + noise(i, 5) * 2;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
      g.addColorStop(0, 'rgba(20,15,10,0.0)');
      g.addColorStop(0.2, `rgba(25,18,12,${0.10 + noise(i, 3) * 0.12})`);
      g.addColorStop(1, 'rgba(20,15,10,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y0, w, len);
    }
  }
  // rust spots
  if (rust > 0) {
    for (let i = 0; i < size * rust * 0.4; i++) {
      const x = noise(i * 2.3, 1.1) * size, y = noise(i * 1.9, 4.4) * size;
      const r = 1 + noise(i, 8) * 4;
      ctx.fillStyle = `rgba(${120 + noise(i, 2) * 60 | 0},${50 + noise(i, 3) * 30 | 0},20,${0.25 + noise(i, 9) * 0.3})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  }
  // fine scratches
  for (let i = 0; i < size / 5; i++) {
    const x = noise(i * 4.4, 2.2) * size, y = noise(i * 2.1, 6.6) * size;
    const ang = noise(i, 1) * Math.PI;
    const len = 4 + noise(i, 7) * 22;
    ctx.strokeStyle = `rgba(255,250,240,${0.04 + noise(i, 3) * 0.08})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Painted metal panel — the workhorse wall/ceiling material.
// color: base paint; accent panels use orange, hull uses off-white.
// ---------------------------------------------------------------------------
export function paintedPanel({ key, color = '#c9c5bb', size = 512, tiles = 2, rust = 0.0, dirt = 0.6, bolts = true } = {}) {
  return cached('paint_' + key, () => {
    const c = canvas(size), ctx = c.getContext('2d');
    const noise = makeNoise(key.length + size);

    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);

    // subtle paint mottling
    ctx.globalCompositeOperation = 'overlay';
    for (let y = 0; y < size; y += 3)
      for (let x = 0; x < size; x += 3) {
        const n = fbm(noise, x / 40, y / 40, 4);
        const v = (n - 0.5) * 36 + 128 | 0;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    ctx.globalCompositeOperation = 'source-over';

    // panel seams (grid)
    const cell = size / tiles;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
    }
    // seam highlight (worn edge)
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell + 1.5, 0); ctx.lineTo(i * cell + 1.5, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell + 1.5); ctx.lineTo(size, i * cell + 1.5); ctx.stroke();
    }

    // bolts at panel corners
    if (bolts) {
      for (let gy = 0; gy <= tiles; gy++)
        for (let gx = 0; gx <= tiles; gx++) {
          const x = gx * cell, y = gy * cell;
          const r = size * 0.012;
          const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
          g.addColorStop(0, 'rgba(220,215,205,0.9)');
          g.addColorStop(0.6, 'rgba(90,85,78,0.9)');
          g.addColorStop(1, 'rgba(20,18,15,0.7)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        }
    }

    grime(ctx, size, noise, { rust, dirt, streaks: true });

    // ---- roughness map: paint is mid-rough, scratches & seams shinier ----
    const rc = canvas(size), rctx = rc.getContext('2d');
    rctx.fillStyle = '#b8b8b8'; // ~0.72 roughness base
    rctx.fillRect(0, 0, size, size);
    rctx.drawImage(c, 0, 0); // reuse albedo variation as roughness perturbation
    rctx.globalCompositeOperation = 'overlay';
    rctx.globalAlpha = 0.5;
    rctx.fillStyle = '#888'; rctx.fillRect(0, 0, size, size);
    rctx.globalAlpha = 1; rctx.globalCompositeOperation = 'source-over';

    // ---- height -> normal: seams recessed, bolts raised ----
    const hc = canvas(size), hctx = hc.getContext('2d');
    hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, size, size);
    // panel micro
    for (let y = 0; y < size; y += 2)
      for (let x = 0; x < size; x += 2) {
        const n = fbm(noise, x / 24, y / 24, 4);
        const v = 120 + n * 28 | 0;
        hctx.fillStyle = `rgb(${v},${v},${v})`; hctx.fillRect(x, y, 2, 2);
      }
    hctx.strokeStyle = '#202020'; hctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i++) {
      hctx.beginPath(); hctx.moveTo(i * cell, 0); hctx.lineTo(i * cell, size); hctx.stroke();
      hctx.beginPath(); hctx.moveTo(0, i * cell); hctx.lineTo(size, i * cell); hctx.stroke();
    }
    if (bolts)
      for (let gy = 0; gy <= tiles; gy++)
        for (let gx = 0; gx <= tiles; gx++) {
          hctx.fillStyle = '#f0f0f0';
          hctx.beginPath(); hctx.arc(gx * cell, gy * cell, size * 0.012, 0, 7); hctx.fill();
        }

    const map = texFrom(c);
    const roughnessMap = dataTexFrom(rc);
    const normalMap = heightToNormal(hc, 1.6);
    return { map, roughnessMap, normalMap };
  });
}

// ---------------------------------------------------------------------------
// Bare worn metal (greebles, pipes, structure).
// ---------------------------------------------------------------------------
export function wornMetal({ key, color = '#8b8d92', size = 512, rust = 0.25 } = {}) {
  return cached('metal_' + key, () => {
    const c = canvas(size), ctx = c.getContext('2d');
    const noise = makeNoise(key.length * 3 + 11);
    ctx.fillStyle = color; ctx.fillRect(0, 0, size, size);
    // brushed streaks
    ctx.globalCompositeOperation = 'overlay';
    for (let y = 0; y < size; y++) {
      const n = fbm(noise, 0.5, y / 8, 3);
      const v = (n - 0.5) * 50 + 128 | 0;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
    grime(ctx, size, noise, { rust, dirt: 0.5, streaks: true });

    const rc = canvas(size), rctx = rc.getContext('2d');
    rctx.fillStyle = '#6a6a6a'; rctx.fillRect(0, 0, size, size); // shinier metal
    rctx.globalCompositeOperation = 'overlay'; rctx.drawImage(c, 0, 0);

    const hc = canvas(size), hctx = hc.getContext('2d');
    hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2)
      for (let x = 0; x < size; x += 2) {
        const n = fbm(noise, x / 30, y / 6, 3);
        const v = 110 + n * 40 | 0;
        hctx.fillStyle = `rgb(${v},${v},${v})`; hctx.fillRect(x, y, 2, 2);
      }
    return { map: texFrom(c), roughnessMap: dataTexFrom(rc), normalMap: heightToNormal(hc, 1.2), metalness: 1.0 };
  });
}

// ---------------------------------------------------------------------------
// Floor grate — dark metal with a regular slot pattern, strong normal.
// ---------------------------------------------------------------------------
export function floorGrate({ key = 'grate', size = 512, cells = 6, color = '#3a3d42' } = {}) {
  return cached('grate_' + key, () => {
    const c = canvas(size), ctx = c.getContext('2d');
    const noise = makeNoise(99);
    ctx.fillStyle = '#15171b'; ctx.fillRect(0, 0, size, size); // dark void under slots
    const cell = size / cells, bar = cell * 0.34;
    ctx.fillStyle = color;
    for (let i = 0; i < cells; i++)
      for (let j = 0; j < cells; j++) {
        ctx.fillRect(i * cell, j * cell, bar, cell);
        ctx.fillRect(i * cell, j * cell, cell, bar);
      }
    // bevel highlight on bars
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    for (let i = 0; i < cells; i++)
      for (let j = 0; j < cells; j++) {
        ctx.strokeRect(i * cell + 0.5, j * cell + 0.5, bar, bar);
      }
    grime(ctx, size, noise, { rust: 0.3, dirt: 0.7, streaks: false });

    const rc = canvas(size), rctx = rc.getContext('2d');
    rctx.fillStyle = '#7a7a7a'; rctx.fillRect(0, 0, size, size);

    const hc = canvas(size), hctx = hc.getContext('2d');
    hctx.fillStyle = '#000'; hctx.fillRect(0, 0, size, size);
    hctx.fillStyle = '#fff';
    for (let i = 0; i < cells; i++)
      for (let j = 0; j < cells; j++) {
        hctx.fillRect(i * cell, j * cell, bar, cell);
        hctx.fillRect(i * cell, j * cell, cell, bar);
      }
    return { map: texFrom(c), roughnessMap: dataTexFrom(rc), normalMap: heightToNormal(hc, 3.2) };
  });
}

// ---------------------------------------------------------------------------
// Fabric / rubber — bed sheets, seat padding. Soft weave, high roughness.
// ---------------------------------------------------------------------------
export function fabric({ key, color = '#2f4f55', size = 256 } = {}) {
  return cached('fabric_' + key, () => {
    const c = canvas(size), ctx = c.getContext('2d');
    const noise = makeNoise(key.length + 41);
    ctx.fillStyle = color; ctx.fillRect(0, 0, size, size);
    // weave
    ctx.globalCompositeOperation = 'overlay';
    for (let y = 0; y < size; y += 3) {
      for (let x = 0; x < size; x += 3) {
        const w = ((x + y) % 6 < 3 ? 1 : 0);
        const n = fbm(noise, x / 30, y / 30, 3);
        const v = 128 + (w ? 18 : -18) + (n - 0.5) * 30 | 0;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    grime(ctx, size, noise, { rust: 0, dirt: 0.4, streaks: false });

    const rc = canvas(size), rctx = rc.getContext('2d');
    rctx.fillStyle = '#e0e0e0'; rctx.fillRect(0, 0, size, size); // very rough

    const hc = canvas(size), hctx = hc.getContext('2d');
    hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 3)
      for (let x = 0; x < size; x += 3) {
        const w = ((x + y) % 6 < 3 ? 1 : 0);
        const v = 128 + (w ? 40 : -40) | 0;
        hctx.fillStyle = `rgb(${v},${v},${v})`; hctx.fillRect(x, y, 3, 3);
      }
    return { map: texFrom(c), roughnessMap: dataTexFrom(rc), normalMap: heightToNormal(hc, 1.0) };
  });
}

// ---------------------------------------------------------------------------
// Emissive label / screen panel — glowing readouts.
// ---------------------------------------------------------------------------
export function screenPanel({ key = 'scr', size = 256, hue = '#5fd6e0' } = {}) {
  return cached('screen_' + key, () => {
    const c = canvas(size), ctx = c.getContext('2d');
    ctx.fillStyle = '#04161a'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = hue;
    // fake readout bars and ticks
    for (let i = 0; i < 7; i++) {
      const y = 26 + i * 30;
      const w = 40 + (Math.sin(i * 2.3) * 0.5 + 0.5) * (size - 90);
      ctx.globalAlpha = 0.85; ctx.fillRect(24, y, w, 7);
      ctx.globalAlpha = 0.4; ctx.fillRect(24, y + 10, size - 48, 2);
    }
    ctx.globalAlpha = 1;
    // grid scan
    ctx.strokeStyle = 'rgba(95,214,224,0.18)'; ctx.lineWidth = 1;
    for (let x = 0; x < size; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke(); }
    const t = texFrom(c);
    return { map: t };
  });
}

// A small env-equirect-ish gradient used to seed PMREM reflections (interior look).
export function interiorEnvCanvas() {
  const w = 512, h = 256;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1a2230');   // cool ceiling
  g.addColorStop(0.45, '#39322b'); // warm mid
  g.addColorStop(0.5, '#2a2620');
  g.addColorStop(1, '#0a0c10');   // dark floor
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // a few warm + teal light blobs so metals catch colored highlights
  const blob = (x, y, r, col) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  };
  blob(w * 0.2, h * 0.35, 80, 'rgba(255,176,87,0.55)');
  blob(w * 0.75, h * 0.3, 70, 'rgba(95,214,224,0.45)');
  blob(w * 0.5, h * 0.15, 120, 'rgba(220,225,235,0.3)');
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
