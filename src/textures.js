// Procedural canvas textures: albedo / roughness / normal. No external assets.
import * as THREE from 'three';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function tex(c, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let seed = 1337;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

// Soft grime blotches drawn with radial gradients.
function grime(ctx, size, count, color, maxR, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, y = rnd() * size, r = (0.25 + rnd() * 0.75) * maxR;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color},${alpha * (0.4 + rnd() * 0.6)})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function scratches(ctx, size, count, color, alpha) {
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, y = rnd() * size;
    const len = 4 + rnd() * 30, a = rnd() * Math.PI * 2;
    ctx.strokeStyle = `rgba(${color},${alpha * (0.3 + rnd() * 0.7)})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
}

// Sobel height->normal. heightFn samples the canvas luminance.
function normalFromCanvas(src, strength = 2.0) {
  const size = src.width;
  const sctx = src.getContext('2d');
  const data = sctx.getImageData(0, 0, size, size).data;
  const h = (x, y) => {
    x = (x + size) % size; y = (y + size) % size;
    const i = (y * size + x) * 4;
    return (data[i] + data[i + 1] + data[i + 2]) / (3 * 255);
  };
  const [out, octx] = canvas(size);
  const img = octx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * strength;
      const dy = (h(x, y - 1) - h(x, y + 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

// ---- Hull panels: off-white painted, seams, rivets, wear ----
export function hullPanelMaps(size = 1024, base = '#cfc8bc', repeat = [1, 1]) {
  const [c, ctx] = canvas(size);
  const [hc, hctx] = canvas(size);   // height for normal
  const [rc, rctx] = canvas(size);   // roughness

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#9a9a9a'; // painted ~0.6 roughness
  rctx.fillRect(0, 0, size, size);

  // Panel grid with varied tint per cell
  const cols = 4, rows = 4;
  const cw = size / cols, ch = size / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const v = (rnd() - 0.5) * 18;
      ctx.fillStyle = `rgba(${128 + v},${124 + v},${116 + v},0.18)`;
      ctx.fillRect(i * cw + 2, j * ch + 2, cw - 4, ch - 4);
      // some cells get a subtle different roughness
      rctx.fillStyle = `rgba(${150 + (rnd() - 0.5) * 50},0,0,0)`;
      const rv = 140 + (rnd() - 0.5) * 60;
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      if (rnd() > 0.55) rctx.fillRect(i * cw + 2, j * ch + 2, cw - 4, ch - 4);
    }
  }
  // Seams
  ctx.strokeStyle = 'rgba(40,38,35,0.85)';
  ctx.lineWidth = 3;
  hctx.strokeStyle = '#404040';
  hctx.lineWidth = 5;
  for (let i = 0; i <= cols; i++) {
    ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, size); ctx.stroke();
    hctx.beginPath(); hctx.moveTo(i * cw, 0); hctx.lineTo(i * cw, size); hctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    ctx.beginPath(); ctx.moveTo(0, j * ch); ctx.lineTo(size, j * ch); ctx.stroke();
    hctx.beginPath(); hctx.moveTo(0, j * ch); hctx.lineTo(size, j * ch); hctx.stroke();
  }
  // Rivets near seams
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      for (const [px, py] of [[14, 14], [cw - 14, 14], [14, ch - 14], [cw - 14, ch - 14]]) {
        const x = i * cw + px, y = j * ch + py;
        ctx.fillStyle = 'rgba(60,58,54,0.8)';
        ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
        hctx.fillStyle = '#b8b8b8';
        hctx.beginPath(); hctx.arc(x, y, 4, 0, 7); hctx.fill();
      }
    }
  }
  // Wear and grime
  grime(ctx, size, 26, '70,66,58', size * 0.18, 0.16);
  grime(ctx, size, 10, '40,38,34', size * 0.08, 0.22);
  scratches(ctx, size, 90, '90,86,78', 0.35);
  scratches(ctx, size, 40, '210,205,195', 0.3);
  grime(rctx, size, 24, '220,220,220', size * 0.14, 0.4); // rough patches
  grime(rctx, size, 14, '70,70,70', size * 0.1, 0.35);    // polished wear

  return {
    map: tex(c, { repeat }),
    roughnessMap: tex(rc, { srgb: false, repeat }),
    normalMap: tex(normalFromCanvas(hc, 1.6), { srgb: false, repeat }),
  };
}

// ---- Worn dark metal (floors, frames) ----
export function metalMaps(size = 1024, base = '#54565a', repeat = [1, 1], tread = true) {
  const [c, ctx] = canvas(size);
  const [hc, hctx] = canvas(size);
  const [rc, rctx] = canvas(size);

  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#787878'; rctx.fillRect(0, 0, size, size);

  // Plate grid
  const n = 2;
  const cw = size / n;
  ctx.strokeStyle = 'rgba(20,20,22,0.9)'; ctx.lineWidth = 4;
  hctx.strokeStyle = '#383838'; hctx.lineWidth = 6;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cw); ctx.lineTo(size, i * cw); ctx.stroke();
    hctx.beginPath(); hctx.moveTo(i * cw, 0); hctx.lineTo(i * cw, size); hctx.stroke();
    hctx.beginPath(); hctx.moveTo(0, i * cw); hctx.lineTo(size, i * cw); hctx.stroke();
  }
  if (tread) {
    // Diagonal tread marks
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        for (let k = 0; k < 26; k++) {
          const x = i * cw + 20 + rnd() * (cw - 60);
          const y = j * cw + 20 + rnd() * (cw - 60);
          ctx.save(); hctx.save();
          ctx.translate(x, y); ctx.rotate(Math.PI / 4);
          hctx.translate(x, y); hctx.rotate(Math.PI / 4);
          ctx.fillStyle = 'rgba(110,113,118,0.55)';
          ctx.fillRect(-16, -3, 32, 6);
          hctx.fillStyle = '#a8a8a8';
          hctx.fillRect(-16, -3, 32, 6);
          ctx.restore(); hctx.restore();
        }
      }
    }
  }
  grime(ctx, size, 30, '25,26,28', size * 0.16, 0.3);
  grime(ctx, size, 12, '95,90,70', size * 0.07, 0.18); // rust-ish
  scratches(ctx, size, 140, '140,143,148', 0.4);
  grime(rctx, size, 30, '230,230,230', size * 0.13, 0.5);
  grime(rctx, size, 18, '50,50,50', size * 0.09, 0.5);
  scratches(rctx, size, 100, '40,40,40', 0.5);

  return {
    map: tex(c, { repeat }),
    roughnessMap: tex(rc, { srgb: false, repeat }),
    normalMap: tex(normalFromCanvas(hc, 1.8), { srgb: false, repeat }),
  };
}

// ---- Painted accent metal (orange), chipped edges ----
export function paintedMaps(size = 512, base = '#c4622a', repeat = [1, 1]) {
  const [c, ctx] = canvas(size);
  const [rc, rctx] = canvas(size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#8c8c8c'; rctx.fillRect(0, 0, size, size);
  grime(ctx, size, 14, '60,40,25', size * 0.16, 0.18);
  scratches(ctx, size, 26, '125,122,120', 0.3); // chips to metal
  scratches(ctx, size, 20, '80,48,24', 0.25);
  grime(rctx, size, 12, '190,190,190', size * 0.12, 0.4);
  scratches(rctx, size, 26, '70,70,70', 0.4);
  return {
    map: tex(c, { repeat }),
    roughnessMap: tex(rc, { srgb: false, repeat }),
  };
}

// ---- Fabric (bed, seats) ----
export function fabricMaps(size = 512, base = '#46656a', repeat = [2, 2]) {
  const [c, ctx] = canvas(size);
  const [hc, hctx] = canvas(size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080'; hctx.fillRect(0, 0, size, size);
  // Weave
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = `rgba(0,0,0,${0.06 + (y % 8 === 0 ? 0.06 : 0)})`;
    ctx.fillRect(0, y, size, 2);
    hctx.fillStyle = y % 8 === 0 ? '#909090' : '#707070';
    hctx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, 0, 2, size);
  }
  grime(ctx, size, 12, '20,30,32', size * 0.2, 0.18);
  return {
    map: tex(c, { repeat }),
    normalMap: tex(normalFromCanvas(hc, 1.0), { srgb: false, repeat }),
  };
}

// ---- Floor grate (opaque dark grid) ----
export function grateMaps(size = 512, repeat = [1, 1]) {
  const [c, ctx] = canvas(size);
  const [hc, hctx] = canvas(size);
  const [rc, rctx] = canvas(size);
  ctx.fillStyle = '#101114'; ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#303030'; hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#909090'; rctx.fillRect(0, 0, size, size);
  const step = size / 8;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const x = i * step, y = j * step;
      ctx.fillStyle = '#43464c';
      ctx.fillRect(x, y, step - 6, step - 6);
      ctx.fillStyle = '#0a0b0d';
      ctx.fillRect(x + 6, y + 6, step - 18, step - 18);
      hctx.fillStyle = '#c0c0c0';
      hctx.fillRect(x, y, step - 6, step - 6);
      hctx.fillStyle = '#202020';
      hctx.fillRect(x + 6, y + 6, step - 18, step - 18);
    }
  }
  grime(ctx, size, 16, '20,20,20', size * 0.12, 0.4);
  scratches(ctx, size, 60, '120,124,130', 0.35);
  return {
    map: tex(c, { repeat }),
    roughnessMap: tex(rc, { srgb: false, repeat }),
    normalMap: tex(normalFromCanvas(hc, 2.2), { srgb: false, repeat }),
  };
}

// ---- Cockpit / console screens with fake UI ----
export function screenTexture(size = 512, hue = 'teal') {
  const [c, ctx] = canvas(size);
  const col = hue === 'teal' ? ['#062a2c', '#3fd8cf', '#9ef2ec'] :
    hue === 'orange' ? ['#2a1404', '#f59d3d', '#ffd9a8'] : ['#10131f', '#7790ff', '#c7d2ff'];
  ctx.fillStyle = col[0];
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = col[1];
  ctx.fillStyle = col[1];
  ctx.lineWidth = 2;
  // bar chart
  for (let i = 0; i < 10; i++) {
    const h = 20 + rnd() * 90;
    ctx.globalAlpha = 0.7;
    ctx.fillRect(24 + i * 22, size * 0.5 - h, 14, h);
  }
  // waveform
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  for (let x = 0; x < size; x += 6) {
    const y = size * 0.68 + Math.sin(x * 0.07) * 18 + (rnd() - 0.5) * 10;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  // text-ish lines
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 3 === 0 ? col[2] : col[1];
    ctx.fillRect(24, size * 0.78 + i * 14, 40 + rnd() * 120, 6);
  }
  // border + reticle
  ctx.globalAlpha = 1;
  ctx.strokeStyle = col[2];
  ctx.strokeRect(10, 10, size - 20, size - 20);
  ctx.beginPath();
  ctx.arc(size * 0.78, size * 0.26, 40, 0, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.78, size * 0.26, 22, 0, 7);
  ctx.stroke();
  const t = tex(c);
  return t;
}

// ---- Round soft sprite (stars / glow) ----
export function softCircleTexture(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const [c, ctx] = canvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, inner.replace(',1)', ',0.5)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return tex(c);
}

// ---- Nebula billboard ----
export function nebulaTexture(size = 512, tint = [90, 60, 160]) {
  const [c, ctx] = canvas(size);
  for (let i = 0; i < 60; i++) {
    const x = size * 0.5 + (rnd() - 0.5) * size * 0.55;
    const y = size * 0.5 + (rnd() - 0.5) * size * 0.55;
    const r = size * (0.05 + rnd() * 0.16);
    const a = 0.025 + rnd() * 0.05;
    const t = [
      tint[0] + (rnd() - 0.5) * 60,
      tint[1] + (rnd() - 0.5) * 50,
      tint[2] + (rnd() - 0.5) * 70,
    ];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${t[0] | 0},${t[1] | 0},${t[2] | 0},${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  // bright core stars
  for (let i = 0; i < 18; i++) {
    const x = size * 0.5 + (rnd() - 0.5) * size * 0.5;
    const y = size * 0.5 + (rnd() - 0.5) * size * 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 3 + rnd() * 5);
    g.addColorStop(0, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 8, y - 8, 16, 16);
  }
  return tex(c);
}

// ---- Planet surface ----
export function planetTexture(size = 1024) {
  const [c, ctx] = canvas(size);
  // banded gas-terrestrial hybrid: ochre bands + dark seas
  const bands = ['#c08a4e', '#8a5527', '#d8a468', '#6e421f', '#c08f55', '#7c4e26'];
  for (let y = 0; y < size; y++) {
    const t = y / size;
    const idx = Math.floor(t * bands.length + Math.sin(t * 21) * 0.5 + 0.5);
    ctx.fillStyle = bands[Math.max(0, Math.min(bands.length - 1, idx))];
    ctx.fillRect(0, y, size, 1);
  }
  // swirls
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size, y = rnd() * size;
    const w = size * (0.06 + rnd() * 0.22), h = w * (0.12 + rnd() * 0.2);
    ctx.fillStyle = `rgba(${rnd() > 0.5 ? '220,190,150' : '90,60,40'},${0.06 + rnd() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, 7);
    ctx.fill();
  }
  // polar caps
  const cap = ctx.createLinearGradient(0, 0, 0, size * 0.12);
  cap.addColorStop(0, 'rgba(235,240,245,0.9)');
  cap.addColorStop(1, 'rgba(235,240,245,0)');
  ctx.fillStyle = cap;
  ctx.fillRect(0, 0, size, size * 0.12);
  const cap2 = ctx.createLinearGradient(0, size, 0, size * 0.88);
  cap2.addColorStop(0, 'rgba(225,232,240,0.85)');
  cap2.addColorStop(1, 'rgba(225,232,240,0)');
  ctx.fillStyle = cap2;
  ctx.fillRect(0, size * 0.88, size, size * 0.12);
  return tex(c);
}
