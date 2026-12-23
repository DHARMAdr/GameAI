/*
 * web/js/terrain.js - draws the 25 x 25 km ground with "level of detail" (LOD)
 * -----------------------------------------------------------------------------
 * WHY: 25 km of ground at 4 m detail would be ~39 million triangles - far too many for
 *      30 FPS. The trick: show the ground near you in high detail and far ground in
 *      low detail. That is what a quadtree does.
 *
 * HOW it works:
 *   - The map is one big square. Every frame-ish we ask: "is this square close to the
 *     camera?" If yes, split it into 4 smaller squares and ask again. Squares that are
 *     far stay big. The final set of squares ("leaves") covers the map with no overlap.
 *   - Each leaf is a 32x32 grid whose heights come from world.height(x,z) (shared code,
 *     so server and client agree). Vertex colours come from the biome + slope.
 *   - Leaf meshes are built a couple per frame (budget) and cached. While a new leaf
 *     is not ready, its older parent/child mesh stays visible, so no holes appear.
 *   - Tiny "skirts" (walls hanging down the leaf edges) hide the hairline cracks
 *     between leaves of different detail.
 *   - When a player raises land (earth crystal) the affected leaves are rebuilt.
 *
 * HOW TO IMPROVE: geomorphing (smooth vertex blending between LODs), a texture splat map
 *      for real grass/rock/sand textures, moving height generation into a Web Worker.
 */
import * as THREE from 'three';
import { patchTerrain } from './terrainfx.js';
import { BIOMES, WORLD_SIZE } from '../shared/constants.js';
import { clamp, smoothstep, lerp } from '../shared/util.js';

const ROOT = 102400;             // size of the top-level square (covers the 100 km world: 50 km land + 25 km sea each side)
const MIN_SIZE = 200;            // smallest leaf: 200 m (grid cell ~6 m)
const SEG = 32;                  // grid cells per leaf side

/* base colours per biome (linear-ish RGB 0..1) */
const COL = {
  [BIOMES.sea]: [0.36, 0.5, 0.52], [BIOMES.beach]: [0.86, 0.79, 0.58], [BIOMES.desert]: [0.84, 0.6, 0.34],
  [BIOMES.savanna]: [0.66, 0.6, 0.3], [BIOMES.grass]: [0.3, 0.54, 0.2], [BIOMES.forest]: [0.17, 0.4, 0.16],
  [BIOMES.rainforest]: [0.06, 0.34, 0.13], [BIOMES.rock]: [0.43, 0.4, 0.38], [BIOMES.snow]: [0.93, 0.96, 1.0],
  [BIOMES.volcanic]: [0.13, 0.1, 0.1], [BIOMES.lake]: [0.3, 0.38, 0.34], [BIOMES.saltlake]: [0.9, 0.9, 0.86],
};
export function biomeRGB(b) { return COL[b] || [0.5, 0.5, 0.5]; }

/* Colour for one terrain vertex. */
function vertexColor(world, x, z, h, slope, out) {
  const b = world.biomeAt(x, z, h);
  const c = COL[b];
  let r = c[0], g = c[1], bl = c[2];
  const n = world.noiseB(x / 40, z / 40) * 0.07 + world.noiseC(x / 9, z / 9) * 0.04;
  r += n; g += n; bl += n;
  /* steep slopes turn to bare rock (desert rock is reddish) */
  if (b !== BIOMES.sea && b !== BIOMES.snow && b !== BIOMES.volcanic) {
    const t = smoothstep(0.75, 1.5, slope);
    const rock = b === BIOMES.desert ? [0.55, 0.32, 0.22] : [0.4, 0.38, 0.36];
    r = lerp(r, rock[0], t); g = lerp(g, rock[1], t); bl = lerp(bl, rock[2], t);
  }
  if (b === BIOMES.snow) { const t = smoothstep(1.3, 2.0, slope) * 0.5; r = lerp(r, 0.55, t); g = lerp(g, 0.58, t); bl = lerp(bl, 0.62, t); }
  /* grass fades to dry near high ground; snow line is already a biome */
  if (b === BIOMES.volcanic) {
    /* glowing lava veins: bright where a ridged noise is close to zero */
    const v = 1 - Math.abs(world.noiseB(x / 55, z / 55 + 100));
    const veins = smoothstep(0.93, 0.985, v) * smoothstep(40, 200, h);
    r = lerp(r, 1.0, veins); g = lerp(g, 0.38, veins); bl = lerp(bl, 0.05, veins);
  }
  if (h < 1.5 && b !== BIOMES.sea) { /* wet sand near water */ const t = smoothstep(1.5, 0.2, h) * 0.3; r *= 1 - t; g *= 1 - t; bl *= 1 - t; }
  /* underwater: darker, bluer with depth */
  if (h < 0) { const t = clamp(-h / 40, 0, 0.8); r = lerp(r, 0.02, t); g = lerp(g, 0.1, t); bl = lerp(bl, 0.2, t); }
  out[0] = clamp(r, 0, 1); out[1] = clamp(g, 0, 1); out[2] = clamp(bl, 0, 1);
}

export class Terrain {
  constructor(world, scene, textures, settings) {
    this.world = world; this.scene = scene; this.tex = textures; this.settings = settings;
    this.group = new THREE.Group(); scene.add(this.group);
    this.cache = new Map();             // key -> {mesh, level, ix, iz}
    this.queue = [];
    this.lastCam = new THREE.Vector3(1e9, 0, 1e9);
    this.timer = 0;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, map: textures.detail, roughness: 0.95, metalness: 0 });
    patchTerrain(this.material);                       // cliff cracks + moss (terrainfx.js)
    world.editListeners.push((e) => this.invalidate(e.x, e.z, e.r + 20));
    this.rebuilds = 0;
  }

  key(L, ix, iz) { return L + '_' + ix + '_' + iz; }

  /* Build one leaf mesh: heights, normals, colours. */
  build(L, ix, iz) {
    const size = ROOT / (1 << L), x0 = ix * size, z0 = iz * size;
    const step = size / SEG, N = SEG + 1, E = N + 2;
    const w = this.world;
    /* heights on a 1-cell border so normals match across leaf edges */
    const H = new Float32Array(E * E);
    for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) H[j * E + i] = w.height(x0 + (i - 1) * step, z0 + (j - 1) * step);
    const skirt = Math.max(4, size * 0.02);
    const vcount = N * N + 4 * N;
    const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3), uv = new Float32Array(vcount * 2);
    const c = [0, 0, 0];
    let minY = 1e9, maxY = -1e9;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, hi = (j + 1) * E + (i + 1), h = H[hi];
      const wx = x0 + i * step, wz = z0 + j * step;
      pos[k * 3] = i * step; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * step;
      const dx = (H[hi + 1] - H[hi - 1]) / (2 * step), dz = (H[hi + E] - H[hi - E]) / (2 * step);
      const inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      nor[k * 3] = -dx * inv; nor[k * 3 + 1] = inv; nor[k * 3 + 2] = -dz * inv;
      vertexColor(w, wx, wz, h, Math.sqrt(dx * dx + dz * dz), c);
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
      uv[k * 2] = wx / 14; uv[k * 2 + 1] = wz / 14;
      if (h < minY) minY = h; if (h > maxY) maxY = h;
    }
    const idx = [];
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * N + i, b = a + 1, d = a + N, e = d + 1; idx.push(a, d, b, b, d, e); }
    /* skirts: copy each edge vertex, push it down, stitch a wall */
    let v = N * N;
    const edges = [
      [(t) => t, () => 0], [(t) => t, () => SEG], [() => 0, (t) => t], [() => SEG, (t) => t],
    ];
    edges.forEach(([fi, fj], e) => {
      const base = v;
      for (let t = 0; t < N; t++) {
        const i = fi(t), j = fj(t), src = j * N + i;
        pos[v * 3] = pos[src * 3]; pos[v * 3 + 1] = pos[src * 3 + 1] - skirt; pos[v * 3 + 2] = pos[src * 3 + 2];
        nor[v * 3] = nor[src * 3]; nor[v * 3 + 1] = nor[src * 3 + 1]; nor[v * 3 + 2] = nor[src * 3 + 2];
        col[v * 3] = col[src * 3]; col[v * 3 + 1] = col[src * 3 + 1]; col[v * 3 + 2] = col[src * 3 + 2];
        uv[v * 2] = uv[src * 2]; uv[v * 2 + 1] = uv[src * 2 + 1];
        v++;
      }
      for (let t = 0; t < SEG; t++) {
        const s0 = fj(t) * N + fi(t), s1 = fj(t + 1) * N + fi(t + 1), k0 = base + t, k1 = base + t + 1;
        idx.push(s0, k0, s1, s1, k0, k1, s0, s1, k0, s1, k1, k0);        // both windings: skirts are visible from either side
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, (minY + maxY) / 2, size / 2), Math.hypot(size / 2, size / 2, (maxY - minY) / 2 + skirt) + 2);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(x0, 0, z0);
    mesh.receiveShadow = L >= 5;
    mesh.userData = { L, ix, iz, size, x0, z0 };
    return mesh;
  }

  /* quadtree walk: which squares do we want right now? */
  collect(cam, L, ix, iz, out) {
    const size = ROOT / (1 << L), cx = (ix + 0.5) * size, cz = (iz + 0.5) * size;
    if (cx - size / 2 > WORLD_SIZE + 200 || cz - size / 2 > WORLD_SIZE + 200) return;                 // outside the world
    const d = Math.hypot(cam.x - cx, cam.z - cz) - size * 0.5;
    const split = size > MIN_SIZE && d < size * this.settings.lodScale;
    if (split) { for (let q = 0; q < 4; q++) this.collect(cam, L + 1, ix * 2 + (q & 1), iz * 2 + (q >> 1), out); }
    else out.push({ L, ix, iz, d: Math.max(0, d) });
  }

  update(cam, dt) {
    this.timer -= dt;
    const moved = Math.hypot(cam.x - this.lastCam.x, cam.z - this.lastCam.z);
    if (this.timer <= 0 && (moved > 8 || this.dirty)) {
      this.timer = 0.2; this.lastCam.copy(cam); this.dirty = false;
      const want = [];
      this.collect(cam, 0, 0, 0, want);
      this.want = want;
      this.queue = want.filter((l) => !this.cache.has(this.key(l.L, l.ix, l.iz))).sort((a, b) => a.d - b.d);
    }
    /* build a couple of leaves per frame (more while loading) */
    const budget = this.loading ? 12 : 2;
    for (let n = 0; n < budget && this.queue.length; n++) {
      const l = this.queue.shift();
      const k = this.key(l.L, l.ix, l.iz);
      if (this.cache.has(k)) continue;
      const mesh = this.build(l.L, l.ix, l.iz);
      mesh.visible = false;
      this.group.add(mesh);
      this.cache.set(k, mesh);
      this.visDirty = true;
    }
    if (this.want && (this.visDirty || this.timer > 0.19)) { this.updateVisibility(); this.visDirty = false; }
  }

  /* show built leaves; for unbuilt ones keep the nearest built ancestor/descendants visible */
  updateVisibility() {
    const show = new Set();
    for (const l of this.want) {
      const k = this.key(l.L, l.ix, l.iz);
      if (this.cache.has(k)) { show.add(k); continue; }
      let found = false, L = l.L, ix = l.ix, iz = l.iz;
      while (L > 0) { L--; ix >>= 1; iz >>= 1; const pk = this.key(L, ix, iz); if (this.cache.has(pk)) { show.add(pk); found = true; break; } }
      if (!found) this.showDescendants(l.L, l.ix, l.iz, show, 0);
    }
    for (const [k, m] of this.cache) m.visible = show.has(k);
    /* free far-away cached leaves to save memory */
    if (this.cache.size > 450) {
      for (const [k, m] of this.cache) {
        if (!m.visible && this.cache.size > 380) { this.group.remove(m); m.geometry.dispose(); this.cache.delete(k); }
      }
    }
  }
  showDescendants(L, ix, iz, show, depth) {
    if (depth > 3) return;
    for (let q = 0; q < 4; q++) {
      const cl = L + 1, cx = ix * 2 + (q & 1), cz = iz * 2 + (q >> 1), k = this.key(cl, cx, cz);
      if (this.cache.has(k)) show.add(k); else this.showDescendants(cl, cx, cz, show, depth + 1);
    }
  }

  /* land was edited: throw away overlapping leaves so they rebuild */
  invalidate(x, z, r) {
    for (const [k, m] of this.cache) {
      const u = m.userData;
      if (x + r > u.x0 && x - r < u.x0 + u.size && z + r > u.z0 && z - r < u.z0 + u.size) { this.group.remove(m); m.geometry.dispose(); this.cache.delete(k); }
    }
    this.dirty = true; this.timer = 0; this.rebuilds++;
  }

  /* Build everything near the start position immediately (used by the loading screen). */
  prime(cam, onProgress) {
    this.loading = true;
    this.update(cam, 1);
    const total = this.queue.length;
    return { step: () => { this.update(cam, 1); if (onProgress) onProgress(1 - this.queue.length / Math.max(1, total)); if (!this.queue.length) { this.loading = false; this.updateVisibility(); return true; } return false; } };
  }
}
