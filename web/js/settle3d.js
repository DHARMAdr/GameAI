/*
 * web/js/settle3d.js - turns town layout DATA into 3D 1800s buildings, streets and lamps
 * ----------------------------------------------------------------------------------------
 * WHY: shared/layout.js only says "a rowhouse with 4 floors at x,z facing rot". This file
 *      builds the actual walls, roofs, windows, chimneys, church spires, clock towers,
 *      factory chimneys, windmills, wells and street lamps in a Victorian / 1800s look.
 * HOW:
 *   - A "Batcher" collects small geometries (a wall box, a roof, a window...) grouped by
 *     material and merges each group into ONE mesh. A whole city becomes about 12 draw
 *     calls instead of thousands, which is what keeps the game at 30+ FPS.
 *   - Every geometry gets a vertex-colour "tint" so buildings of the same material still
 *     differ a little (no copy-paste look).
 *   - Windows use an emissive material: at night they glow warm yellow.
 *   - A building with progress < 1 is drawn half-built with scaffolding posts - that is
 *     what you see when NPC builders are working on it.
 *   - Villages are built only when you are within ~3 km and thrown away when far (memory).
 * IMPROVE: use real modelled GLB buildings (see the repo skill threejs-gltf-loading) instead
 *      of boxes, add interiors, chimneys with smoke particles, and window curtains.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, hashString, clamp } from '../shared/util.js';
import { FLOOR_H } from '../shared/layout.js';
import { themeFor, THEMES } from '../shared/themes.js';
import { buildLandmark } from './landmarks.js';

const TINTS = [[1, 1, 1], [0.92, 0.9, 0.88], [1.08, 1.0, 0.95], [0.86, 0.9, 0.96], [1.0, 0.93, 0.86], [0.95, 1.0, 0.92]];
const AWN = [[0.75, 0.15, 0.15], [0.15, 0.35, 0.65], [0.2, 0.55, 0.3], [0.85, 0.65, 0.15]];

function uvScale(g, sx, sy) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); }
/* A box standing on y=0 with texture repeating once per ~4 m. */
function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0);
  const uv = g.attributes.uv;
  const sc = [[d / 4, h / 4], [d / 4, h / 4], [w / 4, d / 4], [w / 4, d / 4], [w / 4, h / 4], [w / 4, h / 4]];   // px nx py ny pz nz
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * sc[f][0], uv.getY(k) * sc[f][1]); }
  return g;
}
/* Gable roof with ridge along local Z. span = width across, len = length along the ridge. */
function gableGeo(span, len, h, o = 0.5) {
  const hs = span / 2 + o, hl = len / 2 + o;
  const v = [
    -hs, 0, -hl, -hs, 0, hl, 0, h, hl, -hs, 0, -hl, 0, h, hl, 0, h, -hl,
    hs, 0, hl, hs, 0, -hl, 0, h, -hl, hs, 0, hl, 0, h, -hl, 0, h, hl,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const uv = []; for (let i = 0; i < 4; i++) uv.push(0, 0, 0, len / 3, span / 4, len / 3, 0, 0, span / 4, len / 3, span / 4, 0);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/* Triangular gable end (wall colour) to fill the gap under a gable roof. */
function gableEndGeo(span, h) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-span / 2, 0, 0, span / 2, 0, 0, 0, h, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, span / 4, 0, span / 8, h / 4], 2));
  g.computeVertexNormals(); return g;
}
function hipGeo(w, d, h, o = 0.5) {
  const g = new THREE.ConeGeometry(0.7071, h, 4, 1, true); g.rotateY(Math.PI / 4); g.translate(0, h / 2, 0); g.scale(w + o * 2, 1, d + o * 2);
  uvScale(g, 3, 1); return g;
}
function cylGeo(rt, rb, h, seg = 12) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0); uvScale(g, 3, h / 4); return g; }
function sphereGeo(r, ws = 12, hs = 8) { const g = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2); uvScale(g, 3, 2); return g; }   // upper half only
function coneGeo(r, h, seg = 8) { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); uvScale(g, 2, 2); return g; }

class Batcher {
  constructor() { this.m = new Map(); }
  add(key, geo, tint) {
    if (tint) {
      const n = geo.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = tint[0]; c[i * 3 + 1] = tint[1]; c[i * 3 + 2] = tint[2]; }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    let a = this.m.get(key); if (!a) this.m.set(key, (a = [])); a.push(geo);
  }
  build(materials, group) {
    for (const [key, list] of this.m) {
      const prepared = list.map((g) => {
        let x = g.index ? g.toNonIndexed() : g;                          // merge needs all geometries in the same form
        if (!x.attributes.uv) x.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
        if (!x.attributes.color) { const n = x.attributes.position.count, c = new Float32Array(n * 3).fill(1); x.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
        if (!x.attributes.normal) x.computeVertexNormals();
        for (const name of Object.keys(x.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) x.deleteAttribute(name);
        return x;
      });
      const merged = mergeGeometries(prepared, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.castShadow = !['window', 'road', 'plaza'].includes(key);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

export class SettlementRenderer {
  constructor(scene, state, tex, settings) {
    this.scene = scene; this.state = state; this.tex = tex; this.settings = settings;
    this.group = new THREE.Group(); scene.add(this.group);
    this.built = new Map();          // villageId -> { group, ver, windmills[] }
    this.nightGlow = 0;
    const std = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9, metalness: 0, ...extra });
    this.mats = {
      wall0: std(tex.brick), wall1: std(tex.stone), wall2: std(tex.plaster), wall3: std(tex.timber),
      roofRed: std(tex.roofRed, { side: THREE.DoubleSide }), roofSlate: std(tex.roofSlate, { side: THREE.DoubleSide }),
      wood: std(tex.wood), brickDark: std(tex.brickDark), stone: std(tex.stone), cloth: std(tex.plaster, { side: THREE.DoubleSide }),
      window: new THREE.MeshStandardMaterial({ color: 0x20303f, emissive: 0xffc060, emissiveIntensity: 0, roughness: 0.3, metalness: 0.2, vertexColors: true }),
      gold: std(null, { color: 0xd9b44a, roughness: 0.35, metalness: 0.25 }), copper: std(null, { color: 0x4aa38a, roughness: 0.5 }),
      neon: new THREE.MeshBasicMaterial({ vertexColors: true }),
      lamp: new THREE.MeshStandardMaterial({ color: 0xffe6a0, emissive: 0xffc060, emissiveIntensity: 0, vertexColors: true }),
      road: std(tex.cobble, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      plaza: std(tex.cobble, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    };
    this.mats.road.map = tex.cobble; this.mats.plaza.map = tex.cobble;
    this.bladeMat = new THREE.MeshStandardMaterial({ color: 0xcdb78a, roughness: 0.9, side: THREE.DoubleSide });
  }

  /* ---------------- one building ---------------- */
  addBuilding(B, b, ground) {
    const rng = makeRng(hashString(b.id));
    const tint = TINTS[Math.floor(rng() * TINTS.length)];
    const bm = new THREE.Matrix4().makeTranslation(b.x, ground, b.z).multiply(new THREE.Matrix4().makeRotationY(b.rot));
    const th = b.type === 'landmark' ? null : THEMES[this.curTheme || 'victorian'];      // town theme tints walls and roofs (landmarks keep their own colours)
    const part = (key, geo, lx = 0, ly = 0, lz = 0, t = tint, ry = 0, rx = 0) => {
      if (th && th !== THEMES.victorian && t === tint) { const m = key.startsWith('wall') || key === 'brickDark' ? th.wall : key.startsWith('roof') ? th.roof : null; if (m) t = [tint[0] * m[0], tint[1] * m[1], tint[2] * m[2]]; }
      if (ry) geo.rotateY(ry); if (rx) geo.rotateX(rx);
      geo.translate(lx, ly, lz); geo.applyMatrix4(bm); B.add(key, geo, t);
    };
    const wallKey = 'wall' + (b.mat % 4);
    const prog = clamp(b.progress, 0.02, 1);
    const wallFrac = Math.min(1, prog / 0.7), done = prog >= 1;
    const w = b.w, d = b.d;
    const fullH = b.floors * FLOOR_H, H = Math.max(0.6, fullH * wallFrac);
    const roofKey = b.mat % 2 === 0 ? 'roofRed' : 'roofSlate';
    const t = b.type;

    if (t === 'landmark') { buildLandmark(part, b, { box: boxGeo, cyl: cylGeo, cone: coneGeo, sphere: sphereGeo }); return; }

    /* --- types without a normal house body --- */
    if (t === 'well') {
      part('stone', cylGeo(1.5, 1.6, 1.1, 14), 0, -0.1, 0); part('wood', boxGeo(0.2, 2.6, 0.2), -1.3, 0, 0); part('wood', boxGeo(0.2, 2.6, 0.2), 1.3, 0, 0);
      part('roofRed', hipGeo(3, 1.6, 0.9, 0.4), 0, 2.6, 0); return;
    }
    if (t === 'column') { const h = 3 + b.floors * 1.6; part('stone', cylGeo(0.55, 0.65, h * (rng() < 0.4 ? 0.55 : 1), 10), 0, 0, 0, [0.85, 0.9, 0.82]); return; }
    if (t === 'ruinwall') {
      const parts = Math.max(2, Math.round(w / 2.4));
      for (let i = 0; i < parts; i++) { const hh = (0.8 + rng() * 1.8) * b.floors * 1.2; part('wall1', boxGeo(w / parts - 0.05, hh, 1.2), -w / 2 + (i + 0.5) * (w / parts), -0.3, 0, [0.78, 0.84, 0.72]); }
      return;
    }
    if (t === 'tent') {
      const g = coneGeo(4, 3.6, 4); g.rotateY(Math.PI / 4); g.scale(1.1, 1, 0.9); part('cloth', g, 0, 0, 0, [0.85, 0.35, 0.28]); return;
    }
    if (t === 'windmill') {
      part('stone', cylGeo(2.2, 3.4, 12, 12), 0, -0.5, 0, [1, 0.97, 0.92]);
      part('roofSlate', coneGeo(3, 3.2, 12), 0, 11.5, 0);
      part('wood', boxGeo(1, 1.4, 0.4), 0, -0.4, 3.2, [0.7, 0.55, 0.4]);
      B.windmills = B.windmills || []; B.windmills.push({ x: b.x, y: ground + 9.8, z: b.z, rot: b.rot, id: b.id });
      return;
    }
    if (t === 'lighthouse') {
      part('wall2', cylGeo(2.2, 3.6, 17, 14), 0, -0.5, 0, [1, 1, 1]); part('wall0', cylGeo(2.28, 2.5, 3, 14), 0, 8, 0, [1, 0.9, 0.9]);
      part('stone', cylGeo(3, 3, 0.6, 14), 0, 16.5, 0); part('lamp', cylGeo(1.4, 1.4, 2.4, 10), 0, 17.1, 0, [1, 1, 1]); part('roofRed', coneGeo(2.4, 2.4, 12), 0, 19.5, 0); B.lampGlow = true; return;
    }

    /* --- foundation (hides terrain gaps) --- */
    part('stone', boxGeo(w + 0.5, 3.4, d + 0.5), 0, -3, 0, [0.8, 0.8, 0.8]);

    /* --- walls --- */
    if (t === 'church') {
      part(wallKey, boxGeo(w, H, d), 0, 0, 0);
      if (wallFrac >= 1 || done) {
        part('wall1', boxGeo(5, fullH + 8, 5), 0, 0, d / 2 + 0.5, [0.9, 0.9, 0.95]);                   // bell tower
        part('roofSlate', hipGeo(5, 5, 9, 0.3), 0, fullH + 8, d / 2 + 0.5);
        part('lamp', boxGeo(1.8, 1.8, 0.2), 0, fullH + 4.4, d / 2 + 3.05, [0.9, 0.9, 0.9]);            // clock face
        part('roofSlate', gableGeo(w, d, 4.2, 0.6), 0, fullH + 5, 0);
        part('wall1', gableEndGeo(w, 4.2), 0, fullH + 5, -d / 2, tint);
        for (let k = -1; k <= 1; k += 2) for (let r = 0; r < 4; r++) part('window', new THREE.PlaneGeometry(1.1, 3), k * (w / 2 + 0.03), 3.2, -d / 2 + 3 + r * 4.2, [1, 1, 1], k * Math.PI / 2);
      }
      this.scaffold(B, part, w, d, fullH, wallFrac, done); return;
    }
    if (t === 'townhall') {
      part('wall1', boxGeo(w, H, d), 0, 0, 0);
      if (wallFrac >= 1 || done) {
        part('roofSlate', hipGeo(w, d, 5, 0.8), 0, fullH, 0);
        part('wall1', boxGeo(6, 7, 6), 0, fullH, 0, [0.95, 0.95, 1]); part('roofSlate', hipGeo(6, 6, 6, 0.4), 0, fullH + 7, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) part('lamp', boxGeo(1.5, 1.5, 0.15), sx * 0, fullH + 4, sz * 3.05, [0.9, 0.9, 0.9]);
        for (let i = -2; i <= 2; i++) part('stone', cylGeo(0.4, 0.4, FLOOR_H * 2, 10), i * 4, 0, d / 2 + 1.2, [1, 1, 1]);
        part('stone', boxGeo(w * 0.9, 0.5, 3), 0, FLOOR_H * 2, d / 2 + 0.9, [1, 1, 1]);
      }
      this.windows(B, part, b, H, wallFrac, done); this.door(part, b, 2.4);
      this.scaffold(B, part, w, d, fullH, wallFrac, done); return;
    }
    part(wallKey, boxGeo(w, H, d), 0, 0, 0);
    if (t === 'factory') {
      if (wallFrac >= 1 || done) {
        part('roofSlate', gableGeo(d, w, 2.6, 0.3), 0, fullH, 0, tint, Math.PI / 2);
        part('brickDark', cylGeo(1.1, 1.5, 26, 10), w / 2 - 2.5, 0, -d / 2 + 2.5, [0.9, 0.8, 0.75]);
        part('stone', cylGeo(1.4, 1.4, 0.8, 10), w / 2 - 2.5, 25.4, -d / 2 + 2.5, [0.7, 0.7, 0.7]);
      }
    } else if (t === 'warehouse' || t === 'barn') {
      if (wallFrac >= 1 || done) {
        part(t === 'barn' ? 'roofRed' : 'roofSlate', gableGeo(w, d, t === 'barn' ? 4.5 : 3.2, 0.4), 0, fullH, 0, tint, Math.PI / 2);
        part('wall3', gableEndGeo(d, t === 'barn' ? 4.5 : 3.2), w / 2, fullH, 0, tint, Math.PI / 2);
        part('wall3', gableEndGeo(d, t === 'barn' ? 4.5 : 3.2), -w / 2, fullH, 0, tint, -Math.PI / 2);
      }
    } else if (done || wallFrac >= 1) {
      /* houses, shops, taverns, farmhouses */
      const rh = 2.6 + Math.min(w, d) * 0.22;
      if (b.roof === 'hip' && t !== 'rowhouse') part(roofKey, hipGeo(w, d, rh, 0.6), 0, fullH, 0);
      else if (w >= d) {                                                     // ridge along x: gable ends at the sides
        part(roofKey, gableGeo(d, w, rh, 0.5), 0, fullH, 0, tint, Math.PI / 2);
        part(wallKey, gableEndGeo(d, rh), w / 2, fullH, 0, tint, Math.PI / 2); part(wallKey, gableEndGeo(d, rh), -w / 2, fullH, 0, tint, -Math.PI / 2);
      } else {                                                                // ridge along z: gable at front and back
        part(roofKey, gableGeo(w, d, rh, 0.5), 0, fullH, 0);
        part(wallKey, gableEndGeo(w, rh), 0, fullH, d / 2); part(wallKey, gableEndGeo(w, rh), 0, fullH, -d / 2, tint, Math.PI);
      }
      /* chimney */
      if (t !== 'well') part('brickDark', boxGeo(0.9, rh + 1.4, 0.9), w * 0.28, fullH - 0.2, -d * 0.18, [0.85, 0.75, 0.7]);
      if (t === 'rowhouse' && b.floors >= 4) part('brickDark', boxGeo(0.9, rh + 1.4, 0.9), -w * 0.28, fullH - 0.2, d * 0.18, [0.85, 0.75, 0.7]);
      if (t === 'shop') {                                                      // awning + sign
        const a = boxGeo(w * 0.85, 0.12, 1.7); a.rotateX(0.38); part('cloth', a, 0, 2.7, d / 2 + 0.7, AWN[Math.floor(rng() * AWN.length)]);
        part('wood', boxGeo(w * 0.5, 0.7, 0.15), 0, FLOOR_H + 0.1, d / 2 + 0.1, [0.9, 0.8, 0.6]);
      }
      if (t === 'tavern') { part('wood', boxGeo(0.12, 0.12, 1.4), w * 0.3, 3.3, d / 2 + 0.7); part('wood', boxGeo(0.9, 0.7, 0.1), w * 0.3, 2.45, d / 2 + 1.35, [0.85, 0.65, 0.4]); }
    }
    if (done || wallFrac >= 1) { this.windows(B, part, b, H, wallFrac, done); this.door(part, b, t === 'barn' ? 3.2 : 2.2); }
    /* theme decorations: Eastern towns get a wide eave plate under the roof, Neon towns glowing edge strips */
    if (done && ['house', 'rowhouse', 'shop', 'tavern', 'farmhouse', 'warehouse'].includes(t)) {
      if (this.curTheme === 'asian') part('wood', boxGeo(w + 1.6, 0.35, d + 1.6), 0, fullH - 0.1, 0, [0.55, 0.14, 0.12]);
      if (this.curTheme === 'neon') { const c = [[0.1, 1.6, 2], [2, 0.2, 1.6], [0.2, 2, 0.8]][Math.floor(rng() * 3)]; for (const sd of [-1, 1]) part('neon', boxGeo(w + 0.3, 0.22, 0.22), 0, fullH - 0.4, sd * (d / 2 + 0.12), c); part('neon', boxGeo(0.22, fullH * 0.8, 0.22), w / 2 + 0.12, 0.4, d / 2 + 0.12, c); }
    }
    this.scaffold(B, part, w, d, fullH, wallFrac, done);
  }

  door(part, b, h) { part('wood', boxGeo(1.3, h, 0.25), 0, 0, b.d / 2 + 0.06, [0.7, 0.5, 0.35]); }

  windows(B, part, b, H, wallFrac, done) {
    if (!(done || wallFrac >= 1) || b.type === 'barn') return;
    const n = Math.max(1, Math.floor((b.w - 1.5) / 3));
    const sp = (b.w - 1.5) / n;
    const ww = b.type === 'church' ? 1.1 : 1.15, wh = 1.55;
    for (let f = 0; f < b.floors; f++) {
      for (let i = 0; i < n; i++) {
        const x = -b.w / 2 + 0.75 + sp * (i + 0.5);
        if (f === 0 && Math.abs(x) < 1.1) continue;                      // leave room for the door
        part('window', new THREE.PlaneGeometry(ww, wh), x, f * FLOOR_H + 1.5, b.d / 2 + 0.04, [1, 1, 1]);
        part('window', new THREE.PlaneGeometry(ww, wh), x, f * FLOOR_H + 1.5, -b.d / 2 - 0.04, [1, 1, 1], Math.PI);
      }
      if (b.d > 8) {
        const m = Math.max(1, Math.floor((b.d - 2) / 3.4));
        for (let i = 0; i < m; i++) { const z = -b.d / 2 + 1.2 + (b.d - 2.4) * ((i + 0.5) / m); part('window', new THREE.PlaneGeometry(ww, wh), b.w / 2 + 0.04, f * FLOOR_H + 1.5, z, [1, 1, 1], Math.PI / 2); part('window', new THREE.PlaneGeometry(ww, wh), -b.w / 2 - 0.04, f * FLOOR_H + 1.5, z, [1, 1, 1], -Math.PI / 2); }
      }
    }
  }

  /* Wooden scaffolding around a building that is still being built. */
  scaffold(B, part, w, d, fullH, wallFrac, done) {
    if (done) return;
    const h = Math.max(2, fullH * Math.min(1, wallFrac + 0.2));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part('wood', boxGeo(0.18, h, 0.18), sx * (w / 2 + 0.9), 0, sz * (d / 2 + 0.9), [0.8, 0.65, 0.45]);
    for (let y = 2.5; y < h; y += 2.5) { part('wood', boxGeo(w + 1.9, 0.12, 0.12), 0, y, d / 2 + 0.9, [0.8, 0.65, 0.45]); part('wood', boxGeo(w + 1.9, 0.12, 0.12), 0, y, -d / 2 - 0.9, [0.8, 0.65, 0.45]); }
  }

  /* ---------------- roads, plaza, lamps ---------------- */
  addRoads(B, v) {
    const w = this.state.world;
    for (const r of v.roads) {
      const pts = r.pts, pos = [], uv = [], idx = [];
      let acc = 0, prev = null, n = 0;
      /* resample every ~5 m so the road follows the ground */
      const dense = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 5));
        for (let s = 0; s < steps; s++) dense.push([ax + (bx - ax) * s / steps, az + (bz - az) * s / steps]);
      }
      dense.push(pts[pts.length - 1]);
      for (let i = 0; i < dense.length; i++) {
        const p = dense[i], q = dense[Math.min(dense.length - 1, i + 1)], o = dense[Math.max(0, i - 1)];
        let tx = q[0] - o[0], tz = q[1] - o[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const nx = -tz * r.w / 2, nz = tx * r.w / 2;
        if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p;
        const ax = p[0] - nx, az = p[1] - nz, bx = p[0] + nx, bz = p[1] + nz;
        pos.push(ax, w.height(ax, az) + 0.14, az, bx, w.height(bx, bz) + 0.14, bz);
        uv.push(0, acc / 4, r.w / 4, acc / 4);
        if (i < dense.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals(); B.add('road', g, [0.85, 0.85, 0.85]);
    }
    for (const p of v.props) {
      if (p.type === 'plaza') {
        const g = new THREE.CircleGeometry(p.r, 28); g.rotateX(-Math.PI / 2); uvScale(g, p.r / 3, p.r / 3);
        g.translate(p.x, w.height(p.x, p.z) + 0.16, p.z); B.add('plaza', g, p.ruin ? [0.65, 0.72, 0.6] : [1, 1, 1]);
      } else if (p.type === 'lamp') {
        const y = w.height(p.x, p.z);
        const g1 = cylGeo(0.07, 0.1, 3.3, 6); g1.translate(p.x, y, p.z); B.add('wood', g1, [0.25, 0.25, 0.25]);
        const g2 = boxGeo(0.35, 0.5, 0.35); g2.translate(p.x, y + 3.3, p.z); B.add('lamp', g2, [1, 1, 1]);
        B.lampGlow = true;
      } else if (p.type === 'altar') {
        const y = w.height(p.x, p.z); const g = boxGeo(2.2, 1.1, 1.2); g.translate(p.x, y, p.z); B.add('stone', g, [0.7, 0.78, 0.68]);
      }
    }
  }

  /* ---------------- whole village ---------------- */
  buildVillage(v) {
    const B = new Batcher();
    const g = new THREE.Group();
    const w = this.state.world;
    this.curTheme = themeFor(w, v);
    for (const b of v.buildings) this.addBuilding(B, b, w.height(b.x, b.z));
    this.addRoads(B, v);
    B.build(this.mats, g);
    const winds = [];
    for (const m of B.windmills || []) {
      const blades = new THREE.Group(); blades.position.set(m.x + Math.sin(m.rot) * 3.6, m.y, m.z + Math.cos(m.rot) * 3.6); blades.rotation.y = m.rot;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.8, 8), this.mats.wood); hub.rotation.x = Math.PI / 2; blades.add(hub);
      for (let k = 0; k < 4; k++) { const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9, 0.12), this.bladeMat); arm.geometry.translate(0, 4.8, 0); arm.rotation.z = k * Math.PI / 2; arm.castShadow = true; blades.add(arm); }
      g.add(blades); winds.push(blades);
    }
    return { group: g, ver: v.ver, winds, bcount: v.buildings.length };
  }

  update(cam, dt, hour) {
    const night = hour >= 19 || hour < 6;
    const glow = night ? 1 : (hour >= 17.5 && hour < 19 ? (hour - 17.5) / 1.5 : (hour >= 5 && hour < 6 ? 1 - (hour - 5) : 0));
    this.mats.window.emissiveIntensity = glow * 1.8; this.mats.lamp.emissiveIntensity = glow * 2.2;
    let builtThisFrame = 0;
    const show = this.settings.townDist || 3200;
    for (const v of this.state.villages) {
      const d = Math.hypot(v.x - cam.x, v.z - cam.z);
      const e = this.built.get(v.id);
      const range = (v.kind === 'city' ? show * 1.4 : show) + v.radius;
      if (d < range) {
        if (!e || e.ver !== v.ver) {
          if (builtThisFrame >= 1) continue;
          if (e) { this.group.remove(e.group); this.dispose(e.group); }
          const ne = this.buildVillage(v); this.group.add(ne.group); this.built.set(v.id, ne); builtThisFrame++;
        } else for (const w of e.winds) w.children[0].parent.rotation.z += dt * 0.5;
      } else if (e && d > range + 600) { this.group.remove(e.group); this.dispose(e.group); this.built.delete(v.id); }
    }
  }
  dispose(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
}
