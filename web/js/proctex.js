/*
 * web/js/proctex.js - procedural nature textures drawn by code: bark, moss, wood grain and a leaf atlas
 * ----------------------------------------------------------------------------------------
 * WHY: realistic trees need real-looking surfaces. We have no photo files, so every texture here
 *      is PAINTED FROM CODE with layered noise ("fractal Brownian motion", fbm). The same seed
 *      always gives the same picture, so it is identical for every player and costs 0 bytes to download.
 * HOW:
 *   - valueNoise(): a tiny tileable random-gradient noise. fbm() adds several octaves of it.
 *   - makeBark():   vertical ridges + dark cracks + patches of green moss (colour map) and a matching
 *                   height map that we also use as a bump map so the bark catches the light.
 *   - makeWoodGrain(): growth rings bent by noise, used for planks and logs.
 *   - makeMoss():   soft green clumps (used by the cliff shader and rocks).
 *   - makeLeafAtlas(): 4 cut-out pictures in one 512 px sheet with a TRANSPARENT background:
 *       cell 0 oak/broadleaf cluster, 1 fern frond, 2 hanging vine with heart leaves, 3 palm frond.
 *     Trees draw these on flat cards; the transparent pixels are discarded by "alpha masking"
 *     (alphaTest), so a flat card looks like dozens of separate leaves.
 * IMPROVE: add a normal map for leaves, autumn colour variants, flowers on the vine cell, and
 *      generate the textures in a Web Worker so the title screen never stutters.
 */
import * as THREE from 'three';

/* ---------- tiny tileable noise ---------- */
function hash(ix, iy, seed) { let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
/* x, y in noise units; period px,py makes the pattern repeat so the texture tiles without seams */
function valueNoise(x, y, px, py, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (i, j) => hash(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const a = w(x0, y0), b = w(x0 + 1, y0), c = w(x0, y0 + 1), d = w(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, px, py, seed, oct = 4) {
  let v = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { v += a * valueNoise(x * f, y * f, px * f, py * f, seed + o * 17); n += a; a *= 0.5; f *= 2; }
  return v / n;
}
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function mk(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }
function toTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

/* Bark: returns { map, bump }. u wraps around the trunk, v runs up it. */
export function makeBark(S = 256, seed = 11, mossAmount = 0.35) {
  const c = mk(S), b = mk(S), g = c.getContext('2d'), gb = b.getContext('2d');
  const im = g.createImageData(S, S), ib = gb.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    /* ridges: noise stretched along the trunk (little change in v, lots in u) */
    const warp = fbm(u * 6, v * 3, 6, 3, seed + 3, 3) * 1.2;
    const n = fbm(u * 12 + warp, v * 2.5, 12, 3, seed, 4);
    const ridge = 1 - Math.abs(n * 2 - 1);                         // 1 on a ridge top, 0 in a crack
    const crack = 1 - sstep(0.0, 0.42, ridge);                      // dark lines between ridges
    const h = Math.min(1, ridge * 1.15 - crack * 0.4);
    let r = mix(130, 205, h), gr = mix(102, 160, h), bl = mix(74, 122, h);
    /* grey-brown variation + moss patches on the shaded, lower parts */
    const tone = fbm(u * 3, v * 3, 3, 3, seed + 9, 3);
    r *= 0.8 + tone * 0.4; gr *= 0.8 + tone * 0.4; bl *= 0.8 + tone * 0.4;
    const mm = sstep(1 - mossAmount, 1 - mossAmount + 0.18, fbm(u * 5, v * 4, 5, 4, seed + 21, 4)) * (0.35 + 0.65 * (1 - crack));
    r = mix(r, 56 + ridge * 30, mm); gr = mix(gr, 92 + ridge * 52, mm); bl = mix(bl, 36 + ridge * 18, mm);
    const k = (y * S + x) * 4; im.data[k] = r; im.data[k + 1] = gr; im.data[k + 2] = bl; im.data[k + 3] = 255;
    const hv = Math.round(255 * (h * 0.85 + mm * 0.15)); ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = hv; ib.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); gb.putImageData(ib, 0, 0);
  return { map: toTex(c), bump: toTex(b, false) };
}

/* Wood grain: concentric rings seen on a plank, bent by noise, plus tiny pores. */
export function makeWoodGrain(S = 256, seed = 4, base = [150, 104, 62]) {
  const c = mk(S), g = c.getContext('2d'), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const bend = fbm(u * 2, v * 6, 2, 6, seed, 3) * 3.2;
    const ring = Math.sin((u * 7 + bend) * Math.PI * 2) * 0.5 + 0.5;
    const pores = fbm(u * 40, v * 6, 40, 6, seed + 5, 2);
    const t = 0.72 + ring * 0.28 - (pores > 0.62 ? 0.12 : 0);
    const k = (y * S + x) * 4; im.data[k] = base[0] * t; im.data[k + 1] = base[1] * t; im.data[k + 2] = base[2] * t; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); return toTex(c);
}

/* Moss: green clumps with brighter tips, black where the clump is thin (used as a tint/mask) */
export function makeMoss(S = 128, seed = 31) {
  const c = mk(S), g = c.getContext('2d'), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, n = fbm(u * 10, v * 10, 10, 10, seed, 4), s = fbm(u * 38, v * 38, 38, 38, seed + 2, 2);
    const k = (y * S + x) * 4, l = 0.5 + n * 0.6 + (s - 0.5) * 0.4;
    im.data[k] = 50 * l; im.data[k + 1] = 105 * l; im.data[k + 2] = 38 * l; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); return toTex(c);
}

/* ---------- the leaf atlas (transparent background) ---------- */
function leafShape(g, len, wid, fill, vein) {            // one pointed leaf pointing up from (0,0)
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.75, 0, -len);
  g.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.25, 0, 0);
  const gr = g.createLinearGradient(0, 0, 0, -len); gr.addColorStop(0, fill[0]); gr.addColorStop(1, fill[1]);
  g.fillStyle = gr; g.fill();
  g.strokeStyle = vein; g.lineWidth = Math.max(0.6, len * 0.025); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len * 0.92); g.stroke();
  g.lineWidth = Math.max(0.4, len * 0.012);
  for (let i = 1; i < 5; i++) { const y = -len * i * 0.18; g.beginPath(); g.moveTo(0, y); g.lineTo(wid * 0.6, y - len * 0.1); g.moveTo(0, y); g.lineTo(-wid * 0.6, y - len * 0.1); g.stroke(); }
}
export function makeLeafAtlas(S = 512, seed = 7) {
  const c = mk(S), g = c.getContext('2d'); g.clearRect(0, 0, S, S);
  const H = S / 2; let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  /* cell 0 (top-left): a spray of broad leaves on a twig */
  g.save(); g.translate(0, 0);
  g.strokeStyle = '#4a3a22'; g.lineWidth = 3; g.beginPath(); g.moveTo(H * 0.5, H * 0.97); g.quadraticCurveTo(H * 0.55, H * 0.5, H * 0.5, H * 0.1); g.stroke();
  for (let i = 0; i < 17; i++) {
    const t = i / 16, side = i % 2 ? 1 : -1, y = H * (0.92 - t * 0.78), ang = side * (0.7 + rnd() * 0.5) + (rnd() - 0.5) * 0.3, len = H * (0.34 - t * 0.12 + rnd() * 0.05);
    g.save(); g.translate(H * 0.5 + side * 2, y); g.rotate(ang); leafShape(g, len, len * 0.38, [`hsl(${95 + rnd() * 25},55%,${22 + rnd() * 8}%)`, `hsl(${85 + rnd() * 25},60%,${36 + rnd() * 10}%)`], 'rgba(20,50,15,.7)'); g.restore();
  }
  g.restore();
  /* cell 1 (top-right): fern frond - a curved rachis with many small leaflets */
  g.save(); g.translate(H, 0);
  const rx = (t) => H * (0.5 + Math.sin(t * 1.6) * 0.14 * t), ry = (t) => H * (0.97 - t * 0.9);
  g.strokeStyle = '#2f5a24'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 30; i++) { const t = i / 30; i ? g.lineTo(rx(t), ry(t)) : g.moveTo(rx(t), ry(t)); } g.stroke();
  for (let i = 1; i < 28; i++) {
    const t = i / 28, size = H * 0.3 * Math.sin(Math.min(1, t * 1.15 + 0.1) * Math.PI * 0.9) + H * 0.02;
    for (const side of [-1, 1]) { g.save(); g.translate(rx(t), ry(t)); g.rotate(side * (1.25 - t * 0.35)); leafShape(g, size, size * 0.2, [`hsl(${105 + rnd() * 15},60%,${20 + t * 10}%)`, `hsl(${100 + rnd() * 15},65%,${34 + t * 8}%)`], 'rgba(15,45,10,.6)'); g.restore(); }
  }
  g.restore();
  /* cell 2 (bottom-left): a hanging vine - wavy stem with heart-shaped leaves */
  g.save(); g.translate(0, H);
  g.strokeStyle = '#3d5a22'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 30; i++) { const t = i / 30, x = H * (0.5 + Math.sin(t * 9) * 0.06), y = H * (0.02 + t * 0.96); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9, x = H * (0.5 + Math.sin(t * 9) * 0.06), y = H * (0.02 + t * 0.96), side = i % 2 ? 1 : -1, sz = H * (0.13 + rnd() * 0.05);
    g.save(); g.translate(x, y); g.rotate(side * 1.1 + 3.14 * 0.0); g.fillStyle = `hsl(${100 + rnd() * 20},55%,${28 + rnd() * 10}%)`;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(sz * 1.1, -sz * 0.4, sz * 0.9, -sz * 1.3, 0, -sz * 0.95); g.bezierCurveTo(-sz * 0.9, -sz * 1.3, -sz * 1.1, -sz * 0.4, 0, 0); g.fill();
    g.strokeStyle = 'rgba(15,45,10,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -sz * 0.8); g.stroke(); g.restore();
  }
  g.restore();
  /* cell 3 (bottom-right): palm frond - a long arched rib with narrow drooping leaflets */
  g.save(); g.translate(H, H);
  const px = (t) => H * (0.08 + t * 0.86), py = (t) => H * (0.55 - Math.sin(t * Math.PI) * 0.2 + t * 0.25);
  g.strokeStyle = '#4a6a2a'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 30; i++) { const t = i / 30; i ? g.lineTo(px(t), py(t)) : g.moveTo(px(t), py(t)); } g.stroke();
  for (let i = 2; i < 29; i++) {
    const t = i / 30, len = H * 0.36 * Math.sin(t * Math.PI) + H * 0.04;
    for (const side of [-1, 1]) { g.save(); g.translate(px(t), py(t)); g.rotate(Math.PI / 2 + side * 1.1 + 0.25); leafShape(g, len, len * 0.1, [`hsl(${100 + rnd() * 10},55%,24%)`, `hsl(${96 + rnd() * 10},60%,38%)`], 'rgba(15,45,10,.5)'); g.restore(); }
  }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = false; t.needsUpdate = true;
  return t;
}
/* UV rectangle of an atlas cell: [u0, v0, u1, v1] (canvas top-left is cell 0, but UV v starts at the bottom) */
export const LEAF_CELL = [[0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1], [0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5]];
