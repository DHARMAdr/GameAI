/*
 * web/js/craft3d.js - the things crystals can create, plus cave doors in mountainsides
 * ---------------------------------------------------------------------------------------
 * WHY: merging 5 crystals of an element must create something visible and useful:
 *   Nature -> trees and flowers      Water -> pond, fountain, rain cloud
 *   Fire   -> campfire, torches      Ice   -> ice spikes, snow patch, ice block
 *   Wind   -> boost gust, whirlwind  Earth -> raise a hill / mountain, carve a cave door, pillar
 *   (the names live in shared/constants.js ELEMENTS[...].shapes)
 * HOW: build(shape) returns a THREE object for each shape name. PlacedRenderer keeps the
 *      objects in sync with state.placed (the list of everything players created), plays a
 *      little "grow" animation when something new appears, and animates flames, water
 *      sparkles, rain and wind. Earth shapes that reshape land do it through
 *      world.addEdit() (terrain.js rebuilds the affected ground).
 *      Wind shapes are "boost pads": players inside the ring are lifted into the air.
 *      Cave doors work with cave.js: walk up, press F, and you enter the cave room.
 * IMPROVE: let players pick up/move placed items, add more shapes per element, make water
 *      shapes really fill terrain with water, and let fire spread/burn trees.
 */
import * as THREE from 'three';
import { makeKinds } from './vegetation.js';
import { ELEMENTS } from '../shared/constants.js';
import { hashString, makeRng } from '../shared/util.js';

const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true, ...o });
let KINDS = null;

/* geometry for plants uses vertex colours: reuse Vegetation's shapes */
function plant(kind, scale = 1.25) {
  KINDS = KINDS || makeKinds();
  const m = new THREE.Mesh(KINDS[kind], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }));
  m.scale.setScalar(scale); m.castShadow = true; return m;
}

export const SHAPES = {
  /* ---------- nature ---------- */
  'Oak Tree': () => plant('oak', 1.5),
  'Pine Tree': () => plant('pine', 1.5),
  'Palm Tree': () => plant('palm', 1.4),
  'Flower Patch': () => { const g = new THREE.Group(); const r = makeRng(3); for (let i = 0; i < 26; i++) { const f = plant(r() < 0.8 ? 'flower' : 'tuft', 1.2); f.position.set((r() - 0.5) * 6, 0, (r() - 0.5) * 6); f.rotation.y = r() * 6; f.material = f.material.clone(); if (f.geometry === KINDS.flower) f.material.color.setHSL(r(), 0.8, 0.8); g.add(f); } return g; },
  /* ---------- water ---------- */
  'Pond': () => { const g = new THREE.Group(); const w = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), new THREE.MeshStandardMaterial({ color: 0x2a86a8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.85 })); w.rotation.x = -Math.PI / 2; w.position.y = 0.12; g.add(w);
    const r = makeRng(9); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + r() * 0.3, 0), std(0x8a8782)); s.position.set(Math.cos(a) * 4.4, 0.2, Math.sin(a) * 4.4); s.castShadow = true; g.add(s); } g.userData.sparkle = true; return g; },
  'Fountain': () => { const g = new THREE.Group(); const stone = std(0xb0aca2); const b = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.9, 16), stone); b.position.y = 0.45; const w = new THREE.Mesh(new THREE.CircleGeometry(2.1, 16), new THREE.MeshStandardMaterial({ color: 0x3a9ac4, transparent: true, opacity: 0.85 })); w.rotation.x = -Math.PI / 2; w.position.y = 0.85; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 2.2, 8), stone); p.position.y = 1.6; const t = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.4, 0.3, 12), stone); t.position.y = 2.6; g.add(b, w, p, t); b.castShadow = true; g.userData.spray = 2.6; return g; },
  'Rain Cloud': () => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshStandardMaterial({ color: 0x8a95a5, roughness: 1, transparent: true, opacity: 0.9 })); c.scale.set(1.8, 0.7, 1.4); c.position.y = 16; g.add(c); for (let k = 0; k < 3; k++) { const s = c.clone(); s.scale.set(1.1, 0.55, 0.9); s.position.set((k - 1) * 3.2, 15.6, (k % 2 - 0.5) * 2); g.add(s); } g.userData.rain = 16; return g; },
  /* ---------- fire ---------- */
  'Campfire': () => { const g = new THREE.Group(); const wood = std(0x5a3d22); for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 6), wood); l.position.y = 0.2; l.rotation.set(Math.PI / 2 - 0.3, (i / 5) * 6.283, 0); l.rotation.order = 'YXZ'; g.add(l); } for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), std(0x777470)); s.position.set(Math.cos(a) * 1.05, 0.15, Math.sin(a) * 1.05); g.add(s); } g.add(flame(0.7, 1.7)); g.userData.flicker = true; return g; },
  'Torch Pillar': () => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 3.2, 8), std(0x7a766e)); p.position.y = 1.6; p.castShadow = true; const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.4, 8), std(0x4a4640)); bowl.position.y = 3.4; g.add(p, bowl); const f = flame(0.5, 1.3); f.position.y = 3.5; g.add(f); g.userData.flicker = true; return g; },
  'Fire Ring': () => { const g = new THREE.Group(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; const f = flame(0.45, 1.2); f.position.set(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2); g.add(f); const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), std(0x3a3636)); s.position.set(Math.cos(a) * 3.2, 0.1, Math.sin(a) * 3.2); g.add(s); } g.userData.flicker = true; return g; },
  /* ---------- ice ---------- */
  'Ice Spikes': () => { const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0xbfeeff, emissive: 0x4aa8d8, emissiveIntensity: 0.35, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85, flatShading: true }); const r = makeRng(5); for (let i = 0; i < 9; i++) { const h = 2 + r() * 4.5; const c = new THREE.Mesh(new THREE.ConeGeometry(0.5 + r() * 0.4, h, 5), m); const a = r() * 6.283, d = r() * 2.4; c.position.set(Math.cos(a) * d, h / 2 - 0.1, Math.sin(a) * d); c.rotation.set((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3); c.castShadow = true; g.add(c); } return g; },
  'Snow Patch': () => { const g = new THREE.Group(); const r = makeRng(7); const m = std(0xf4faff); for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1.6 + r() * 1.6, 8, 5), m); s.scale.y = 0.18; const a = r() * 6.283, d = r() * 4.2; s.position.set(Math.cos(a) * d, 0.05, Math.sin(a) * d); s.receiveShadow = true; g.add(s); } return g; },
  'Ice Block': () => { const m = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 3.2), new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x3a90c8, emissiveIntensity: 0.25, roughness: 0.04, transparent: true, opacity: 0.62 })); m.position.y = 1.6; m.castShadow = true; const g = new THREE.Group(); g.add(m); return g; },
  /* ---------- wind ---------- */
  'Wind Gust (boost)': () => windPad(5, 0xe4e0ff),
  'Whirlwind': () => windPad(9, 0xc8c4ff, true),
  'Wind Chimes': () => { const g = new THREE.Group(); const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 6), std(0x6a4a2a)); post.position.y = 1.6; const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.1), std(0x6a4a2a)); arm.position.set(0.7, 3.1, 0); g.add(post, arm); g.userData.chimes = []; for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8 + i * 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xd8e4f0, metalness: 0.9, roughness: 0.2 })); c.geometry.translate(0, -0.45, 0); c.position.set(0.1 + i * 0.3, 3.0, 0); g.add(c); g.userData.chimes.push(c); } return g; },
  /* ---------- earth ---------- */
  'Raise Hill': () => dust(), 'Raise Mountain': () => dust(),
  'Carve Cave Door': () => caveDoor(),
  'Stone Pillar': () => { const g = new THREE.Group(); const r = makeRng(2); for (let i = 0; i < 4; i++) { const h = 3 + r() * 5; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6 + r() * 0.3, 0.9 + r() * 0.3, h, 6), std(0x8c8780 + Math.floor(r() * 0x080808))); p.position.set((r() - 0.5) * 3, h / 2, (r() - 0.5) * 3); p.castShadow = true; g.add(p); } return g; },
};

function flame(r, h) {
  const g = new THREE.Group();
  const m1 = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), new THREE.MeshBasicMaterial({ color: 0xff7a1f, transparent: true, opacity: 0.85 })); m1.position.y = h / 2 + 0.2;
  const m2 = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.7, 6), new THREE.MeshBasicMaterial({ color: 0xffd45a })); m2.position.y = h * 0.35 + 0.2;
  g.add(m1, m2); g.userData.isFlame = true; return g;
}
function windPad(r, color, tall = false) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.4, r, 32), m); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(r * (tall ? 0.45 : 0.6), r * 0.9, tall ? 26 : 10, 20, 1, true), m.clone()); cone.position.y = tall ? 13 : 5; g.add(cone);
  g.userData.wind = { r, lift: tall ? 20 : 15, cone }; return g;
}
function dust() { const g = new THREE.Group(); g.userData.edit = true; return g; }
function caveDoor() { return buildCaveFrame(); }

/* stone arch that frames a cave entrance; the dark hole is a black plane, faces local +z */
export function buildCaveFrame() {
  const g = new THREE.Group(); const stone = std(0x6e6a64);
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.6), new THREE.MeshBasicMaterial({ color: 0x020205 })); hole.position.set(0, 2.3, 0.2); g.add(hole);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.4, 2.2), stone); p.position.set(sx * 2.8, 2.7, 0); p.castShadow = true; g.add(p); }
  const l = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.4, 2.4), stone); l.position.set(0, 5.3, 0); l.castShadow = true; g.add(l);
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 0), std(0x58544e)); top.scale.set(1.4, 0.8, 0.9); top.position.set(0, 6.5, -1.1); g.add(top);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x6aa0ff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.set(7, 7, 1); glow.position.set(0, 2.5, 0.6); g.add(glow);
  g.userData.caveDoor = true; return g;
}

/* ===================================================================================== */
export class PlacedRenderer {
  constructor(scene, state, tex) {
    this.scene = scene; this.state = state; this.tex = tex;
    this.group = new THREE.Group(); scene.add(this.group);
    this.objs = new Map(); this.doors = new Map(); this.t = 0; this.winds = [];
    this.sparkMat = new THREE.PointsMaterial({ color: 0xcfefff, size: 0.18, transparent: true, opacity: 0.9, depthWrite: false });
  }
  /* create meshes for placed objects that do not have one yet; natural cave doors too */
  sync() {
    const s = this.state, w = s.world;
    for (const o of s.placed) if (!this.objs.has(o.id)) this.add(o, true);
    for (const c of s.allCaves()) if (!this.doors.has(c.id) && c.range !== 'carved') {
      const f = buildCaveFrame(); f.position.set(c.x, w.height(c.x, c.z) - 0.6, c.z); f.rotation.y = Math.atan2(Math.cos(c.dir), Math.sin(c.dir)) * 0 + (c.dir * -1 + Math.PI / 2);
      this.group.add(f); this.doors.set(c.id, f);
    }
  }
  add(o, animate) {
    const build = SHAPES[o.shape];
    if (!build) return;
    const obj = build();
    obj.position.set(o.x, o.y, o.z);
    obj.rotation.y = o.rot || 0;
    if (obj.userData.caveDoor) obj.rotation.y = o.rot;
    obj.userData.born = animate ? this.t : -10;
    obj.userData.o = o;
    obj.scale.setScalar(animate ? 0.05 : 1);
    this.group.add(obj); this.objs.set(o.id, obj);
    if (obj.userData.wind) this.winds.push({ x: o.x, y: o.y, z: o.z, r: obj.userData.wind.r, lift: obj.userData.wind.lift });
    if (obj.userData.rain) this.addRain(obj);
    if (obj.userData.spray) this.addSpray(obj);
    if (obj.userData.sparkle) this.addSparkle(obj);
  }
  addRain(obj) {
    const n = 140, p = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, d = Math.random() * 6; p[i * 3] = Math.cos(a) * d; p[i * 3 + 1] = Math.random() * 16; p[i * 3 + 2] = Math.sin(a) * d; s[i] = 10 + Math.random() * 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaad4ff, size: 0.16, transparent: true, opacity: 0.8, depthWrite: false })); pts.userData.speeds = s; obj.add(pts); obj.userData.rainPts = pts;
  }
  addSpray(obj) {
    const n = 90, p = new Float32Array(n * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, this.sparkMat); pts.userData.ph = Array.from({ length: n }, () => Math.random()); obj.add(pts); obj.userData.sprayPts = pts;
  }
  addSparkle(obj) {
    const n = 24, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, d = Math.random() * 3.8; p[i * 3] = Math.cos(a) * d; p[i * 3 + 1] = 0.2; p[i * 3 + 2] = Math.sin(a) * d; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const pts = new THREE.Points(g, this.sparkMat); obj.add(pts); obj.userData.sparkPts = pts;
  }
  /* wind boost: how much upward push at (x,y,z)? */
  windAt(x, y, z) {
    for (const w of this.winds) { const d = Math.hypot(x - w.x, z - w.z); if (d < w.r && y < w.y + 34) return w.lift * (1 - d / w.r * 0.4); }
    return 0;
  }
  update(dt) {
    this.t += dt; const t = this.t;
    for (const [id, o] of this.objs) {
      const u = o.userData, age = t - u.born;
      if (age < 1.2) o.scale.setScalar(Math.min(1, 0.05 + (1 - Math.pow(1 - age / 1.2, 3)) * 0.95));
      if (u.flicker) o.traverse((c) => { if (c.userData.isFlame) { c.scale.set(1 + Math.sin(t * 13 + o.id) * 0.08, 1 + Math.sin(t * 9 + o.id * 2) * 0.18, 1); } });
      if (u.chimes) u.chimes.forEach((c, i) => { c.rotation.z = Math.sin(t * 2 + i) * 0.18; c.rotation.x = Math.cos(t * 1.7 + i) * 0.12; });
      if (u.wind) { u.wind.cone.rotation.y = t * 2.2; u.wind.cone.material.opacity = 0.25 + 0.12 * Math.sin(t * 3); }
      if (u.rainPts) { const a = u.rainPts.geometry.attributes.position, sp = u.rainPts.userData.speeds; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - sp[i] * dt; if (y < 0) y += 16; a.setY(i, y); } a.needsUpdate = true; }
      if (u.sprayPts) { const a = u.sprayPts.geometry.attributes.position, ph = u.sprayPts.userData.ph; for (let i = 0; i < a.count; i++) { const k = (t * 0.7 + ph[i]) % 1; const ang = ph[i] * 40; const r = Math.sin(k * Math.PI) * 1.4 * (0.4 + ph[i]); a.setXYZ(i, Math.cos(ang) * r, 2.7 + Math.sin(k * Math.PI) * 1.6 - k * 1.2, Math.sin(ang) * r); } a.needsUpdate = true; }
      if (u.sparkPts) u.sparkPts.material.opacity = 0.5 + 0.4 * Math.sin(t * 3);
    }
  }
}
export { ELEMENTS };
