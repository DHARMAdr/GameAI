/*
 * web/js/textures.js - paints every texture with code (no image files, no copyright worries)
 * -------------------------------------------------------------------------------------------
 * WHY: you asked for realistic scenery from free images. Pulling pictures from Pinterest or
 *      Reddit is not allowed (they belong to their owners), so for now everything is drawn
 *      procedurally on a hidden <canvas>. Later you can drop CC0 photo textures (ambientCG.com
 *      or polyhaven.com - both free for any use) into web/assets and swap the loaders below.
 * HOW: each function paints noise / bricks / tiles into a canvas, then wraps it as a
 *      THREE.CanvasTexture that repeats (tiles) across surfaces.
 * IMPROVE: replace with real PBR texture sets (colour + normal + roughness), add mipmaps
 *      with anisotropy, and a texture atlas so more things share one draw call.
 */
import * as THREE from 'three';
import { makeRng } from '../shared/util.js';

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }
function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
/* grayscale grainy noise used as a "detail" layer on terrain so it is not flat-coloured */
function noiseCanvas(size, base, amp, seed) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(seed);
  const img = g.createImageData(size, size);
  const cells = new Float32Array(size * size);
  for (let pass = 0; pass < 3; pass++) {
    const step = 4 << pass, w = size / step;
    const grid = []; for (let i = 0; i < (w + 1) * (w + 1); i++) grid.push(rng());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / step, gy = y / step, x0 = Math.floor(gx) % w, y0 = Math.floor(gy) % w, x1 = (x0 + 1) % w, y1 = (y0 + 1) % w;
      const fx = gx - Math.floor(gx), fy = gy - Math.floor(gy);
      const a = grid[y0 * (w + 1) + x0], b = grid[y0 * (w + 1) + x1], c2 = grid[y1 * (w + 1) + x0], d = grid[y1 * (w + 1) + x1];
      cells[y * size + x] += (a + (b - a) * fx + (c2 - a) * fy + (a - b - c2 + d) * fx * fy) / (1 << pass);
    }
  }
  for (let i = 0; i < size * size; i++) { const v = Math.max(0, Math.min(255, base + (cells[i] / 1.75 - 0.5) * amp)); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
function bricks(size, brick, mortar, rows, seed, stagger = true) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(seed);
  g.fillStyle = mortar; g.fillRect(0, 0, size, size);
  const h = size / rows, cols = Math.round(rows * 0.75), w = size / cols;
  for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
    const off = stagger && r % 2 ? w / 2 : 0;
    const v = 0.82 + rng() * 0.3;
    g.fillStyle = shade(brick, v);
    g.fillRect(k * w + off + 1.5, r * h + 1.5, w - 3, h - 3);
  }
  addGrain(g, size, 22, seed);
  return c;
}
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); const r = Math.min(255, ((n >> 16) & 255) * f), gg = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f); return `rgb(${r | 0},${gg | 0},${b | 0})`; }
function addGrain(g, size, amt, seed) {
  const rng = makeRng(seed + 99);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) { const n = (rng() - 0.5) * amt; img.data[i * 4] += n; img.data[i * 4 + 1] += n; img.data[i * 4 + 2] += n; }
  g.putImageData(img, 0, 0);
}
function tiles(size, base, rows, seed) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(seed);
  const h = size / rows, w = h * 1.3, cols = Math.ceil(size / w) + 1;
  g.fillStyle = '#222'; g.fillRect(0, 0, size, size);
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    g.fillStyle = shade(base, 0.8 + rng() * 0.35);
    g.beginPath(); g.roundRect(k * w + (r % 2 ? w / 2 : 0) - w / 2 + 1, r * h + 1, w - 2, h * 1.15, 3); g.fill();
  }
  addGrain(g, size, 16, seed);
  return c;
}
function cobble(size, seed) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(seed);
  g.fillStyle = '#3d3a36'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) { const x = rng() * size, y = rng() * size, r = 9 + rng() * 8; g.fillStyle = shade('#8c8678', 0.7 + rng() * 0.5); g.beginPath(); g.ellipse(x, y, r, r * 0.8, rng() * 3, 0, 7); g.fill(); }
  addGrain(g, size, 20, seed);
  return c;
}
function planks(size, base, seed) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(seed);
  const n = 8, w = size / n;
  for (let i = 0; i < n; i++) { g.fillStyle = shade(base, 0.75 + rng() * 0.4); g.fillRect(i * w, 0, w - 1, size); for (let k = 0; k < 14; k++) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(i * w + rng() * w, 0, 1, size); } }
  addGrain(g, size, 14, seed);
  return c;
}
function plaster(size, base, seed) {
  const c = canvas(size), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  addGrain(g, size, 28, seed);
  return c;
}
function waterNormal(size) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(7);
  const img = g.createImageData(size, size);
  const h = new Float32Array(size * size);
  for (let o = 0; o < 4; o++) {
    const f = 2 << o, ph = []; for (let i = 0; i < 6; i++) ph.push([rng() * 6.28, rng() * 6.28]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] += Math.sin((x / size) * 6.2832 * f + ph[0][0] + Math.sin((y / size) * 6.2832 * f + ph[0][1])) / (1 << o);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = h[y * size + (x + size - 1) % size], r = h[y * size + (x + 1) % size], u = h[((y + size - 1) % size) * size + x], d = h[((y + 1) % size) * size + x];
    const nx = (l - r) * 1.2, ny = (u - d) * 1.2, i = (y * size + x) * 4;
    img.data[i] = 128 + nx * 40; img.data[i + 1] = 128 + ny * 40; img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function streaks(w, h, rgb) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), rng = makeRng(3);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { const x = rng() * w, len = h * (0.3 + rng() * 0.7), y = rng() * h; const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(0.4, `rgba(${rgb},${0.5 + rng() * 0.4})`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(x, y, 1 + rng() * 3, len); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function cloudTex(size) {
  const c = canvas(size), g = c.getContext('2d'), rng = makeRng(11);
  g.clearRect(0, 0, size, size);
  for (let i = 0; i < 140; i++) { const x = rng() * size, y = rng() * size, r = 14 + rng() * 38; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { g.save(); g.translate(ox, oy); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function glow(size = 64) {
  const c = canvas(size), g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
function lava(size) {
  const c = noiseCanvas(size, 140, 200, 5), g = c.getContext('2d');
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) { const v = img.data[i * 4] / 255; img.data[i * 4] = 255; img.data[i * 4 + 1] = 60 + v * 150; img.data[i * 4 + 2] = v * v * 40; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* Build everything once at start-up. */
export function makeTextures(quality = 1) {
  const S = quality > 0 ? 256 : 128;
  const T = {};
  T.detail = tex(noiseCanvas(S, 190, 120, 1));
  T.brick = tex(bricks(S, '#a4543a', '#6b625a', 12, 2));
  T.brickDark = tex(bricks(S, '#7a3a2c', '#5a524a', 12, 3));
  T.stone = tex(bricks(S, '#9a968c', '#5d5a54', 8, 4, true));
  T.plaster = tex(plaster(S, '#d8c9a6', 5));
  T.timber = tex(planks(S, '#8a6a43', 6));
  T.roofRed = tex(tiles(S, '#a8452f', 12, 7));
  T.roofSlate = tex(tiles(S, '#4d5560', 14, 8));
  T.cobble = tex(cobble(S, 9));
  T.wood = tex(planks(S, '#6e4f30', 10));
  T.waterNormal = waterNormal(S);
  T.fall = streaks(64, 256, '235,248,255');
  T.cloud = cloudTex(S * 2);
  T.glow = glow();
  T.lava = lava(S);
  return T;
}
