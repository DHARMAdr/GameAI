/*
 * web/js/vegetation.js - trees, palms, cacti, rocks and bushes that fill the landscape
 * ---------------------------------------------------------------------------------------
 * WHY: bare ground does not feel like a rainforest or a desert. Plants and rocks sell the
 *      biome. There can be tens of thousands of them, so we cannot make one object each.
 * HOW:
 *   - The world is cut into 256 m squares ("chunks"). When a chunk is within view range we
 *     scatter plants in it using the chunk's coordinates as the random seed (so it is the
 *     same every time and for every player).
 *   - What grows depends on the biome at each spot: oaks in forests, tall jungle giants
 *     and palms in the rainforest, acacias on the savanna, cacti and dead trees in the
 *     desert, pines in the snow, only rocks on bare mountain.
 *   - Each plant TYPE is a single merged low-poly mesh with vertex colours. A chunk draws
 *     each type as ONE InstancedMesh (thousands of copies in one draw call).
 *   - We never plant inside towns, in water or on very steep ground.
 * IMPROVE: add grass blades with wind sway, flowers, fallen logs, LOD billboards for far
 *      trees, and collision/harvesting for trees (wood for the NPC woodcutters).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BIOMES, WORLD_SIZE } from '../shared/constants.js';
import { hash2, makeRng, clamp } from '../shared/util.js';
import { buildTree, makeTreeMaterials, buildCardPlant } from './trees.js';

const CH = 256;

function paint(g, hex) { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }
const cyl = (r1, r2, h, y, hex, seg = 6) => { const g = new THREE.CylinderGeometry(r1, r2, h, seg); g.translate(0, y + h / 2, 0); return paint(g, hex); };
const cone = (r, h, y, hex, seg = 7) => { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, y + h / 2, 0); return paint(g, hex); };
const ball = (r, x, y, z, hex, sx = 1, sy = 1, sz = 1, det = 1) => { const g = new THREE.IcosahedronGeometry(r, det); g.scale(sx, sy, sz); g.translate(x, y, z); return paint(g, hex); };
const box = (w, h, d, x, y, z, hex, rx = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return paint(g, hex); };

/* Build the shared geometry for each plant type. Heights are in metres. */
export function makeKinds() {
  const K = {};
  K.oak = mergeGeometries([cyl(0.28, 0.38, 3.2, 0, 0x5a3f28), ball(2.3, 0, 4.6, 0, 0x3f7a2a, 1, 0.85, 1), ball(1.7, 1.2, 5.4, 0.6, 0x4a8a30), ball(1.6, -1.1, 5.0, -0.7, 0x376a24)]);
  K.pine = mergeGeometries([cyl(0.22, 0.32, 2.2, 0, 0x4b3524), cone(2.3, 3.4, 1.8, 0x1f5a34), cone(1.8, 3.0, 3.8, 0x256a3a), cone(1.2, 2.6, 5.8, 0x2a7a42)]);
  K.snowpine = mergeGeometries([cyl(0.22, 0.32, 2.2, 0, 0x4b3524), cone(2.3, 3.4, 1.8, 0xdce8ef), cone(1.8, 3.0, 3.8, 0xeef6fa), cone(1.2, 2.6, 5.8, 0xffffff)]);
  const fr = []; for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283; const g = box(0.5, 0.08, 3.4, 0, 0, 1.7, 0x3a8a34, -0.6); g.rotateY(a); g.translate(0, 8.6, 0); fr.push(g); }
  K.palm = mergeGeometries([box(0.4, 3, 0.4, 0, 1.5, 0, 0x8a6b45, 0, 0.12), box(0.36, 3, 0.36, 0.38, 4.2, 0, 0x8a6b45, 0, 0.12), box(0.32, 3, 0.32, 0.8, 6.9, 0, 0x8a6b45, 0, 0.16), ...fr.map((g) => { g.translate(0.9, 0, 0); return g; })]);
  K.acacia = mergeGeometries([cyl(0.2, 0.34, 4.6, 0, 0x6b5238), box(0.3, 2.4, 0.3, 1.0, 5, 0, 0x6b5238, 0, -0.5), ball(3.6, 0.3, 6.6, 0, 0x7a8a35, 1, 0.22, 1), ball(2.4, 2.2, 6.4, 0.6, 0x84923a, 1, 0.2, 1)]);
  K.cactus = mergeGeometries([cyl(0.36, 0.4, 3.4, 0, 0x3f7a3a, 7), cyl(0.2, 0.22, 1.3, 1.5, 0x3f7a3a, 6).translate(0.8, 0, 0) || cyl(0.2, 0.22, 1.3, 1.5, 0x3f7a3a, 6), cyl(0.2, 0.22, 1.0, 1.1, 0x3f7a3a, 6).translate(-0.7, 0, 0)]);
  K.dead = mergeGeometries([cyl(0.14, 0.26, 3.4, 0, 0x6a5a48), box(0.12, 1.6, 0.12, 0.7, 2.6, 0, 0x6a5a48, 0, -0.9), box(0.1, 1.3, 0.1, -0.6, 2.9, 0.2, 0x6a5a48, 0, 0.8), box(0.1, 1.0, 0.1, 0.1, 3.3, -0.4, 0x6a5a48, 0.7, 0.1)]);
  const rg = new THREE.IcosahedronGeometry(1, 1); const pa = rg.attributes.position; const rr = makeRng(5);
  for (let i = 0; i < pa.count; i++) { const f = 0.75 + (Math.sin(pa.getX(i) * 7.1) * Math.cos(pa.getZ(i) * 5.3) * 0.5 + 0.5) * 0.45; pa.setXYZ(i, pa.getX(i) * f * 1.2, pa.getY(i) * f * 0.8, pa.getZ(i) * f); }
  rg.computeVertexNormals(); rg.translate(0, 0.3, 0); K.rock = paint(rg, 0x8a8782);
  K.rockDark = paint(rg.clone(), 0x3a3434);
  K.rockSand = paint(rg.clone(), 0xb08a5a);
  K.bush = mergeGeometries([ball(0.9, 0, 0.7, 0, 0x3a7a2e, 1, 0.8, 1), ball(0.6, 0.7, 0.5, 0.3, 0x468a34)]);
  K.jungle = mergeGeometries([cyl(0.5, 0.9, 10, 0, 0x4d3a28, 7), box(0.9, 0.5, 0.2, 0.9, 0.3, 0, 0x4d3a28, 0, 0.9), ball(4.8, 0, 12.5, 0, 0x1c5a22, 1, 0.7, 1), ball(3.6, 3.2, 11.2, 1, 0x226a28), ball(3.4, -3.0, 11.8, -1, 0x1a5020)]);
  K.fern = mergeGeometries([cone(0.9, 1.2, 0, 0x2d8a3a, 5), cone(0.7, 1.4, 0, 0x3a9a44, 5).rotateY(0.6)]);
  K.tuft = mergeGeometries([cone(0.12, 0.7, 0, 0x7ba33a, 3), cone(0.1, 0.6, 0, 0x6c9430, 3).translate(0.2, 0, 0.1), cone(0.1, 0.55, 0, 0x8ab040, 3).translate(-0.15, 0, 0.1)]);
  K.drygrass = mergeGeometries([cone(0.12, 0.8, 0, 0xc2b060, 3), cone(0.1, 0.7, 0, 0xb8a458, 3).translate(0.2, 0, 0.1), cone(0.1, 0.6, 0, 0xd0c070, 3).translate(-0.15, 0, 0.1)]);
  K.flower = mergeGeometries([cyl(0.02, 0.02, 0.5, 0, 0x3a7a30, 4), ball(0.12, 0, 0.55, 0, 0xffd34a, 1, 0.6, 1, 0)]);
  return K;
}

/* biome -> list of [kind, attempts per chunk, minSlope..maxSlope] */
function plan(b, h, big) {
  switch (b) {
    case BIOMES.forest: return [['oak', 80], ['pine', 60], ['bush', 50], ['fern', 40], ['tuft', 90], ['rock', 5]];
    case BIOMES.rainforest: return [['jungle', 55], ['palm', 24], ['fern', 120], ['bush', 80], ['tuft', 60]];
    case BIOMES.grass: return [['oak', 10], ['bush', 26], ['tuft', 200], ['flower', 90], ['rock', 5]];
    case BIOMES.savanna: return [['acacia', 12], ['bush', 20], ['drygrass', 220], ['rockSand', 8]];
    case BIOMES.desert: return [['cactus', 8], ['dead', 5], ['rockSand', 14], ['drygrass', 30]];
    case BIOMES.snow: return h > 330 ? [['rock', 12]] : [['snowpine', 70], ['rock', 12]];
    case BIOMES.rock: return [['rock', 38], ['pine', 8], ['drygrass', 20]];
    case BIOMES.volcanic: return [['rockDark', 40], ['dead', 3]];
    case BIOMES.beach: return [['palm', 12], ['rockSand', 4], ['drygrass', 40]];
    default: return [];
  }
}

export class Vegetation {
  constructor(scene, state, settings) {
    this.scene = scene; this.state = state; this.settings = settings;
    this.group = new THREE.Group(); scene.add(this.group);
    this.K = makeKinds();
    /* FRACTAL trees (see trees.js): two seeds per species for variety, full detail + a cheaper far version.
       Bark + leaf materials are shared by every tree. */
    this.TM = makeTreeMaterials();
    this.hiKinds = {};
    for (const sp of ['oak', 'jungle', 'acacia', 'dead', 'bush']) this.hiKinds[sp] = [0, 1].map((v) => [buildTree(sp, 3 + v * 11, 0), buildTree(sp, 3 + v * 11, 1)]);
    this.hiKinds.fern = [0, 1].map((v) => { const g = buildCardPlant(1, 1.7, 5, 4 + v), lo = buildCardPlant(1, 1.7, 3, 4 + v); return [g, lo]; });
    this.leafOnly = [this.TM.leaf];
    this.detailDist = settings.detailDist || 150;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    this.matTwo = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
    this.burned = [];                                   // circles {x,z,r} where spells destroyed plants (see destroy())
    this.chunks = new Map(); this.queue = []; this.timer = 0; this.last = new THREE.Vector2(1e9, 1e9);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
    state.world.editListeners.push((e) => this.invalidate(e.x, e.z, e.r));
  }
  invalidate(x, z, r) { for (const [k, ch] of this.chunks) { const [cx, cz] = k.split('_').map(Number); if (x + r > cx * CH && x - r < (cx + 1) * CH && z + r > cz * CH && z - r < (cz + 1) * CH) { this.drop(k); this.last.set(1e9, 1e9); } } }
  /* A spell destroyed everything green in a circle: remember it and rebuild the chunks it touches.
     buildChunk() skips plants inside any burned circle, so trees, bushes and grass disappear. */
  destroy(x, z, r) { this.burned.push({ x, z, r }); if (this.burned.length > 200) this.burned.shift(); this.invalidate(x, z, r + 2); }
  isBurned(x, z) { for (const b of this.burned) if ((b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r) return true; return false; }
  drop(k) { const ch = this.chunks.get(k); if (!ch) return; for (const m of ch.meshes) { this.group.remove(m); m.dispose(); } this.chunks.delete(k); }

  buildChunk(cx, cz, hi = false) {
    const w = this.state.world, seed = w.seed, meshes = [];
    const density = this.settings.vegDensity;
    const lists = {};
    const perKind = {};
    const sample = (kind, attempts, ci) => {
      const n = Math.floor(attempts * density);
      for (let i = 0; i < n; i++) {
        const x = cx * CH + hash2(cx * 131 + i, cz * 17 + ci, seed + 5) * CH, z = cz * CH + hash2(cx * 7 + ci, cz * 211 + i, seed + 6) * CH;
        if (x < 0 || z < 0 || x > WORLD_SIZE || z > WORLD_SIZE) continue;
        const h = w.height(x, z);
        if (h < 0.7) continue;
        const b = w.biomeAt(x, z, h);
        const pl = plan(b, h);
        const entry = pl.find((e) => e[0] === kind);
        if (!entry) continue;
        if (w.lakeAt(x, z)) continue;
        if (this.burned.length && this.isBurned(x, z) && kind !== 'rock' && kind !== 'rockDark' && kind !== 'rockSand') continue;
        let blocked = false;
        for (const s of w.settlements) { const dd = Math.hypot(s.x - x, s.z - z); if (dd < s.radius * (s.kind === 'city' ? 1.25 : 1.2) + 6) { blocked = true; break; } }
        if (blocked) continue;
        const sl = w.slope(x, z, 2.5);
        const bigPlant = ['oak', 'pine', 'snowpine', 'palm', 'acacia', 'jungle', 'cactus'].includes(kind);
        if (sl > (bigPlant ? 0.75 : 1.5)) continue;
        /* player-made terrain: skip things close to placed objects */
        (lists[kind] = lists[kind] || []).push([x, h, z, hash2(i, ci, seed + cx * 3 + cz)]);
      }
    };
    /* every kind that appears in any biome is tried with its own budget; the biome check filters at the exact spot */
    const kinds = {
      oak: 80, pine: 70, snowpine: 70, bush: 60, fern: 120, tuft: 200, flower: 90, jungle: 55, palm: 24, acacia: 14, cactus: 8, dead: 5, rock: 40, rockSand: 14, rockDark: 40, drygrass: 220,
    };
    let ci = 0;
    for (const [k, a] of Object.entries(kinds)) sample(k, a, ci++);
    for (const [kind, arr] of Object.entries(lists)) {
      if (!arr.length) continue;
      const fractal = this.hiKinds[kind];
      /* fractal species: split the instances over the 2 seeded variants; others use the old merged geometry */
      const groups = fractal ? [arr.filter((e) => e[3] < 0.5), arr.filter((e) => e[3] >= 0.5)] : [arr];
      groups.forEach((list, gi) => {
        if (!list.length) return;
        const geo = fractal ? this.hiKinds[kind][gi][hi ? 0 : 1] : this.K[kind]; if (!geo) return;
        const mat = fractal ? (kind === 'fern' ? this.leafOnly[0] : (geo.groups.length > 1 ? [this.TM.bark, this.TM.leaf] : [this.TM.bark])) : (['palm', 'tuft', 'drygrass', 'acacia'].includes(kind) ? this.matTwo : this.mat);
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        for (let i = 0; i < list.length; i++) {
          const [x, h, z, r] = list[i];
          const sc = (['tuft', 'drygrass', 'flower'].includes(kind) ? 0.7 + r * 0.9 : kind === 'jungle' ? 0.8 + r * 0.7 : 0.75 + r * 0.7);
          this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r * 40);
          this.p.set(x, h - 0.1, z); this.s.set(sc, sc * (0.9 + r * 0.3), sc);
          this.m.compose(this.p, this.q, this.s); im.setMatrixAt(i, this.m);
          const t = 0.85 + hash2(i, 3, seed) * 0.3; im.setColorAt(i, this.c.setRGB(t, t * (0.97 + r * 0.06), t));
        }
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        const big = ['oak', 'pine', 'snowpine', 'palm', 'acacia', 'jungle', 'cactus', 'dead', 'rock', 'rockDark', 'rockSand'].includes(kind);
        im.castShadow = big && this.settings.shadows; im.receiveShadow = !!fractal && kind !== 'fern';
        im.userData.kind = kind; im.frustumCulled = true;
        this.group.add(im); meshes.push(im);
      });
    }
    return { meshes, hi };
  }

  update(cam, dt) {
    this.timer -= dt;
    const dist = this.settings.vegDist;
    if (this.timer <= 0 && (Math.hypot(cam.x - this.last.x, cam.z - this.last.y) > 24)) {
      this.timer = 0.3; this.last.set(cam.x, cam.z);
      const r = Math.ceil(dist / CH), cx0 = Math.floor(cam.x / CH), cz0 = Math.floor(cam.z / CH);
      this.queue = [];
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const cx = cx0 + dx, cz = cz0 + dz;
        if (cx < 0 || cz < 0 || cx > Math.floor(WORLD_SIZE / CH) || cz > Math.floor(WORLD_SIZE / CH)) continue;
        const d = Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z);
        if (d > dist + CH * 0.7) continue;
        if (!this.chunks.has(cx + '_' + cz)) this.queue.push([cx, cz, d]);
      }
      this.queue.sort((a, b) => a[2] - b[2]);
      for (const [k] of this.chunks) { const [cx, cz] = k.split('_').map(Number); if (Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z) > dist + CH * 1.6) this.drop(k); }
    }
    const budget = this.loading ? 6 : 1;
    for (let n = 0; n < budget && this.queue.length; n++) { const [cx, cz] = this.queue.shift(); const k = cx + '_' + cz; if (!this.chunks.has(k)) this.chunks.set(k, this.buildChunk(cx, cz, Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z) < this.detailDist + CH * 0.5)); }
    /* level of detail: swap one chunk per frame when the player walks close to it (or far from it) */
    for (const [k, ch] of this.chunks) { const [cx, cz] = k.split('_').map(Number), d = Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z), want = d < this.detailDist + CH * 0.5; if (want !== ch.hi) { this.drop(k); this.chunks.set(k, this.buildChunk(cx, cz, want)); break; } }
  }
  setVisible(v) { this.group.visible = v; }
}
