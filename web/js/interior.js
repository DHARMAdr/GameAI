/*
 * web/js/interior.js - the rooms you can walk into (houses, taverns, shops, churches, halls...)
 * ----------------------------------------------------------------------------------------------
 * WHY: you asked to be able to ENTER buildings through the door. The outside of a building is
 *      only a hollow-looking shell (cheap, so towns stay fast), so the inside is a separate room
 *      built on demand. This is the same trick the caves use: when you press F at a door we fade
 *      out, build the room far below the map, put you inside, and rebuild the outside when you
 *      leave. That avoids stuck bugs (no clipping through walls) and costs nothing when you are
 *      outside.
 * HOW: Interior(scene, building, village, textures) makes the walls, floor, ceiling, door, windows,
 *      lights and furniture for that building TYPE (see FILL below). It also exposes the same small
 *      interface the player code expects from a cave room:
 *         groundY(x,z)  floor height          inWater()     always false
 *         rect          walkable rectangle    blocked()     slides you around furniture
 *         exitPos       where the door is     counter       shop counter (shops only)
 * HOW TO IMPROVE: add stairs + upper floors, opening/closing doors, NPCs that live in the house,
 *      per-building decoration seeds, and the famous-monument interiors from PROJECT.md's roadmap.
 */
import * as THREE from 'three';
import { Avatar } from './player.js';
import { ELEMENT_IDS, ELEMENTS } from '../shared/constants.js';
import { makeRng } from '../shared/util.js';

export const INT_Y = -1200;                 // interiors are built far below the world, like caves
export const ENTERABLE = new Set(['house', 'rowhouse', 'shop', 'tavern', 'church', 'townhall', 'farmhouse', 'barn', 'warehouse', 'factory']);
export const TYPE_NAMES = { house: 'House', rowhouse: 'Town house', shop: 'Shop', tavern: 'Tavern', church: 'Church', townhall: 'Town Hall', farmhouse: 'Farmhouse', barn: 'Barn', warehouse: 'Warehouse', factory: 'Factory' };

/* room size limits per type: [minW, maxW, minD, maxD, height] (metres) */
const ROOM = {
  house: [6, 9, 6, 9, 3.0], rowhouse: [5.5, 8, 7, 10, 3.0], shop: [7, 11, 7, 10, 3.4], tavern: [10, 14, 9, 12, 3.6],
  church: [10, 14, 20, 26, 11], townhall: [14, 20, 12, 16, 6], farmhouse: [7, 10, 6, 9, 3.0], barn: [11, 15, 9, 12, 6],
  warehouse: [12, 17, 10, 14, 5], factory: [14, 20, 12, 15, 6],
};
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

export class Interior {
  constructor(scene, b, village, tex) {
    this.scene = scene; this.b = b; this.village = village; this.tex = tex;
    const R = ROOM[b.type] || ROOM.house;
    this.W = clampN(b.w, R[0], R[1]); this.D = clampN(b.d, R[2], R[3]); this.H = R[4];
    this.group = new THREE.Group(); this.group.position.y = INT_Y; scene.add(this.group);
    this.crystals = []; this.lights = []; this.boxes = []; this.flick = []; this.npcs = []; this.spin = []; this.counter = null;
    this.style = { lava: false, tint: 0x1b1510 };
    this.rng = makeRng((b.id + '').split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    this.pool = null;
    const hw = this.W / 2, hd = this.D / 2;
    this.rect = { x0: -hw + 0.45, x1: hw - 0.45, z0: -hd + 0.45, z1: hd - 0.45 };      // where feet may go
    this.exitPos = { x: 0, z: hd - 0.7, r: 2.4 };
    this.entry = { x: 0, z: hd - 1.8 };
    this.mats();
    this.shell();
    this.lighting();
    (FILL[b.type] || FILL.house)(this);
    this.group.updateMatrixWorld(true);
  }

  /* ---------- materials: textures are cloned so each room can repeat them its own way ---------- */
  T(name, rx, rz) { const t = this.tex[name]; if (!t) return null; const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, rz); c.needsUpdate = true; return c; }
  mats() {
    const T = (n, rx, rz, color, rough = 0.9) => new THREE.MeshStandardMaterial({ map: this.T(n, rx, rz), color, roughness: rough });
    const church = this.b.type === 'church' || this.b.type === 'townhall';
    this.m = {
      wall: T(church ? 'stone' : 'plaster', this.W / 3, this.H / 3, church ? 0xcfc8bc : 0xe6d8bd),
      wallSide: T(church ? 'stone' : 'plaster', this.D / 3, this.H / 3, church ? 0xcfc8bc : 0xe6d8bd),
      floor: church ? T('cobble', this.W / 2.5, this.D / 2.5, 0xb0aaa0, 0.7) : T('wood', this.W / 2, this.D / 2, 0xb08a60, 0.75),
      ceil: T('plaster', this.W / 3, this.D / 3, 0xd8c8a8),
      beam: new THREE.MeshStandardMaterial({ color: 0x4b3622, roughness: 0.85 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0x45301e, roughness: 0.85 }),
      cloth: new THREE.MeshStandardMaterial({ color: 0x9c2f2f, roughness: 0.95 }),
      cloth2: new THREE.MeshStandardMaterial({ color: 0x2f4f8c, roughness: 0.95 }),
      linen: new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.95 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.4, metalness: 0.8 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd8a62a, roughness: 0.35, metalness: 0.8, emissive: 0x3a2a00 }),
      stone: new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.95 }),
      marble: new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.3, metalness: 0.05 }),
      fire: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
      glass: new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    };
  }

  /* add a box. solid=true also makes it a collider the player slides around */
  box(x, y, z, w, h, d, mat, solid = false, ry = 0) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y + h / 2, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; this.group.add(o);
    if (solid) this.boxes.push({ x0: x - w / 2 - 0.05, x1: x + w / 2 + 0.05, z0: z - d / 2 - 0.05, z1: z + d / 2 + 0.05 });
    return o;
  }
  cyl(x, y, z, r, h, mat, seg = 12, solid = false) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); o.position.set(x, y + h / 2, z); o.castShadow = true; this.group.add(o);
    if (solid) this.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
    return o;
  }
  light(x, y, z, color, intensity, dist, flicker = 0) {
    const l = new THREE.PointLight(color, intensity, dist, 1.4); l.position.set(x, y, z); this.group.add(l); this.lights.push(l);
    if (flicker) this.flick.push({ l, base: intensity, f: flicker, ph: Math.random() * 9 });
    return l;
  }

  /* walls, floor, ceiling, door opening, windows */
  shell() {
    const { W, D, H, m } = this, hw = W / 2, hd = D / 2, g = this.group;
    const plane = (w, h, mat, x, y, z, ry = 0, rx = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.receiveShadow = true; g.add(o); return o; };
    plane(W, D, m.floor, 0, 0, 0, 0, -Math.PI / 2);                              // floor
    plane(W, D, m.ceil, 0, H, 0, 0, Math.PI / 2);                                // ceiling
    plane(W, H, m.wall, 0, H / 2, -hd, 0);                                       // back wall (faces +z)
    plane(D, H, m.wallSide, -hw, H / 2, 0, Math.PI / 2);                         // left wall
    plane(D, H, m.wallSide, hw, H / 2, 0, -Math.PI / 2);                         // right wall
    /* front wall with a 1.6 m x 2.5 m doorway in the middle */
    const dw = 1.7, dh = 2.5, sideW = (W - dw) / 2;
    plane(sideW, H, m.wall, -(dw / 2 + sideW / 2), H / 2, hd, Math.PI); plane(sideW, H, m.wall, dw / 2 + sideW / 2, H / 2, hd, Math.PI);
    plane(dw, H - dh, m.wall, 0, dh + (H - dh) / 2, hd, Math.PI);
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.95 })); sun.position.set(0, dh / 2, hd + 0.05); sun.rotation.y = Math.PI; g.add(sun);   // the bright street outside
    this.box(-dw / 2 - 0.08, 0, hd - 0.05, 0.16, dh, 0.2, m.woodDark); this.box(dw / 2 + 0.08, 0, hd - 0.05, 0.16, dh, 0.2, m.woodDark); this.box(0, dh, hd - 0.05, dw + 0.32, 0.16, 0.2, m.woodDark);
    /* ceiling beams */
    const nb = Math.max(2, Math.round(D / 2.6)); if (this.H < 7) for (let i = 0; i < nb; i++) this.box(0, H - 0.2, -hd + (i + 0.5) * (D / nb), W, 0.2, 0.22, m.beam);
    /* skirting boards */
    this.box(0, 0, -hd + 0.03, W, 0.18, 0.06, m.beam); this.box(-hw + 0.03, 0, 0, 0.06, 0.18, D, m.beam); this.box(hw - 0.03, 0, 0, 0.06, 0.18, D, m.beam);
    /* windows on the side walls: a glowing pane with a frame, daylight patch on the floor */
    const nw = Math.max(1, Math.floor(D / 3.6)); this.windows = [];
    if (this.b.type !== 'church') for (const s of [-1, 1]) for (let i = 0; i < nw; i++) {
      const z = -hd + (i + 0.5) * (D / nw), y = 1.7;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshBasicMaterial({ color: 0xd8ecff })); pane.position.set(s * (hw - 0.02), y, z); pane.rotation.y = -s * Math.PI / 2; g.add(pane); this.windows.push(pane);
      this.box(s * (hw - 0.05), y - 0.7, z, 0.1, 0.08, 1.3, m.woodDark); this.box(s * (hw - 0.05), y + 0.62, z, 0.1, 0.08, 1.3, m.woodDark);
      this.box(s * (hw - 0.05), y - 0.65, z - 0.58, 0.1, 1.3, 0.08, m.woodDark); this.box(s * (hw - 0.05), y - 0.65, z + 0.58, 0.1, 1.3, 0.08, m.woodDark);
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), new THREE.MeshBasicMaterial({ color: 0xffeeb0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })); patch.rotation.x = -Math.PI / 2; patch.position.set(s * (hw - 1.4), 0.02, z); g.add(patch);
    }
  }

  lighting() {
    const { W, D, H } = this;
    this.light(0, H - 0.6, 0, 0xffd9a0, 22 + W * D * 0.12, Math.max(W, D) * 2.2);
    if (D > 11) { this.light(0, H - 0.6, -D / 4, 0xffd9a0, 18, D); this.light(0, H - 0.6, D / 4, 0xffd9a0, 18, D); }
  }

  /* ---------- helpers the furniture builders use ---------- */
  table(x, z, w = 1.6, d = 0.9, h = 0.8, rot = 0) {
    const m = this.m; const top = this.box(x, h - 0.07, z, w, 0.07, d, m.wood, false, rot);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(x + (sx * (w / 2 - 0.1)) * Math.cos(rot) + (sz * (d / 2 - 0.1)) * Math.sin(rot), 0, z - (sx * (w / 2 - 0.1)) * Math.sin(rot) + (sz * (d / 2 - 0.1)) * Math.cos(rot), 0.08, h - 0.07, 0.08, m.woodDark);
    this.boxes.push({ x0: x - w / 2 - 0.1, x1: x + w / 2 + 0.1, z0: z - d / 2 - 0.1, z1: z + d / 2 + 0.1 }); return top;
  }
  chair(x, z, ry = 0) { const m = this.m; this.box(x, 0.42, z, 0.42, 0.06, 0.42, m.wood, false, ry); for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(x + sx * 0.17, 0, z + sz * 0.17, 0.05, 0.42, 0.05, m.woodDark); const back = this.box(x - Math.sin(ry) * 0.2, 0.45, z - Math.cos(ry) * 0.2, 0.42, 0.5, 0.05, m.wood, false, ry); return back; }
  stool(x, z) { this.cyl(x, 0, z, 0.2, 0.45, this.m.wood, 8); }
  barrel(x, z, h = 0.9) { const b = this.cyl(x, 0, z, 0.38, h, this.m.wood, 10, true); this.cyl(x, h * 0.25, z, 0.4, 0.05, this.m.metal, 10); this.cyl(x, h * 0.7, z, 0.4, 0.05, this.m.metal, 10); return b; }
  crate(x, z, s = 0.7) { return this.box(x, 0, z, s, s, s, this.m.wood, true, this.rng() * 0.6); }
  shelf(x, z, ry, w = 2, rows = 4) {                       // a bookcase against a wall; ry 0 faces +z
    const m = this.m, c = Math.cos(ry), s = Math.sin(ry);
    const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const [px, pz] = at(0, 0);
    const back = this.box(px, 0, pz, w, 2.0, 0.08, m.woodDark, false, ry);
    for (let r = 0; r <= rows; r++) { const [qx, qz] = at(0, 0.18); this.box(qx, 0.1 + r * (1.8 / rows), qz, w, 0.05, 0.36, m.wood, false, ry); }
    for (const sx of [-1, 1]) { const [qx, qz] = at(sx * w / 2, 0.18); this.box(qx, 0, qz, 0.05, 2.0, 0.36, m.wood, false, ry); }
    this.boxes.push({ x0: px - Math.abs(c) * w / 2 - Math.abs(s) * 0.4, x1: px + Math.abs(c) * w / 2 + Math.abs(s) * 0.4, z0: pz - Math.abs(s) * w / 2 - Math.abs(c) * 0.4, z1: pz + Math.abs(s) * w / 2 + Math.abs(c) * 0.4 });
    /* books / bottles on the shelves */
    for (let r = 0; r < rows; r++) for (let i = 0; i < 6; i++) { const [qx, qz] = at(-w / 2 + 0.2 + i * (w - 0.4) / 5, 0.18); const col = [0x7a2a2a, 0x2a4a7a, 0x3a6a3a, 0x8a6a2a, 0x5a3a6a][Math.floor(this.rng() * 5)]; this.box(qx, 0.15 + r * (1.8 / rows), qz, 0.1, 0.28 + this.rng() * 0.1, 0.2, new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 }), false, ry); }
  }
  fireplace(x, z, ry = 0) {                                 // stone fireplace in a wall, with a real flickering light
    const m = this.m, c = Math.cos(ry), s = Math.sin(ry);
    const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    let [qx, qz] = at(0, 0.5); this.box(qx, 0, qz, 2.0, 1.5, 0.9, m.stone, false, ry);
    [qx, qz] = at(0, 0.62); const hole = this.box(qx, 0.1, qz, 1.1, 0.9, 0.7, new THREE.MeshBasicMaterial({ color: 0x120a06 }), false, ry);
    for (let i = 0; i < 3; i++) { [qx, qz] = at((i - 1) * 0.2, 0.7); const f = new THREE.Mesh(new THREE.ConeGeometry(0.18 - i * 0.02, 0.6 + i * 0.1, 7), m.fire); f.position.set(qx, 0.5, qz); this.group.add(f); this.flick.push({ mesh: f, ph: i * 2 }); }
    [qx, qz] = at(0, 1.2); this.light(qx, 1.0, qz, 0xff8a3a, 28, 12, 0.35);
    [qx, qz] = at(0, 0.5); this.boxes.push({ x0: qx - 1.2, x1: qx + 1.2, z0: qz - 1.2, z1: qz + 1.2 });
    [qx, qz] = at(0, 0.45); this.box(qx, 1.5, qz, 2.3, 0.15, 1.0, m.wood, false, ry);                 // mantel
  }
  bed(x, z, ry = 0) { const m = this.m; this.box(x, 0.25, z, 1.1, 0.3, 2.1, m.wood, true, ry); this.box(x, 0.55, z, 1.0, 0.2, 2.0, m.linen, false, ry); this.box(x - Math.sin(ry) * -0.8, 0.7, z - Math.cos(ry) * -0.8, 0.8, 0.14, 0.4, m.linen, false, ry); this.box(x + Math.sin(ry) * 0.45, 0.68, z + Math.cos(ry) * 0.45, 1.02, 0.12, 1.0, m.cloth2, false, ry); }
  rug(x, z, w, d, mat) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat || this.m.cloth); o.rotation.x = -Math.PI / 2; o.position.set(x, 0.02, z); o.receiveShadow = true; this.group.add(o); return o; }
  person(x, z, color, ry = 0, hat = 0, character = 'explorer') { const a = new Avatar(color, hat, character); a.group.position.set(x, 0, z); a.group.rotation.y = ry; a.animate(0, 0, 'walk'); this.group.add(a.group); this.npcs.push(a); this.boxes.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 }); return a; }
  crystalProp(x, y, z, id, s = 0.18) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(s), new THREE.MeshStandardMaterial({ color: ELEMENTS[id].color, emissive: ELEMENTS[id].color, emissiveIntensity: 1.3, roughness: 0.2 })); c.scale.y = 1.6; c.position.set(x, y, z); this.group.add(c); this.spin.push(c); return c; }
  candle(x, y, z) { this.cyl(x, y, z, 0.03, 0.18, this.m.linen, 6); const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), this.m.fire); f.position.set(x, y + 0.21, z); f.scale.y = 1.8; this.group.add(f); this.flick.push({ mesh: f, ph: Math.random() * 9, small: true }); }

  /* ---------- interface used by the player and main loop ---------- */
  groundY() { return INT_Y; }
  floorY() { return 0; }
  inWater() { return false; }
  /* furniture: if the new spot is inside a box, try sliding along one axis, else stay put */
  blocked(nx, nz, px, pz) {
    const R = 0.32, hit = (x, z) => this.boxes.some((q) => x > q.x0 - R && x < q.x1 + R && z > q.z0 - R && z < q.z1 + R);
    if (!hit(nx, nz)) return [nx, nz];
    if (!hit(nx, pz)) return [nx, pz];
    if (!hit(px, nz)) return [px, nz];
    return [px, pz];
  }
  update(dt, t) {
    for (const f of this.flick) {
      f.ph += dt * 9; const k = 1 + Math.sin(f.ph * 1.7) * 0.5 * (f.f || 0.3) + Math.sin(f.ph * 3.1) * 0.3 * (f.f || 0.3);
      if (f.l) f.l.intensity = f.base * k; else if (f.mesh) { f.mesh.scale.y = (f.small ? 1.8 : 1) * (0.8 + Math.sin(f.ph * 1.3) * 0.25); f.mesh.scale.x = f.mesh.scale.z = 0.9 + Math.sin(f.ph * 0.9) * 0.15; }
    }
    for (const s of this.spin) s.rotation.y += dt * 1.2;
    for (const n of this.npcs) n.phase += dt;
  }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); }); }
}

/* =====================================================================================
 *  FILL: what goes inside each kind of building. (x runs left-right, z runs from the back
 *  wall (-D/2) to the door (+D/2). All furniture stays away from the door and the walkway.)
 * ===================================================================================== */
const FILL = {
  house(r) {
    const { W, D, m } = r, hw = W / 2, hd = D / 2;
    r.fireplace(0, -hd, 0);
    r.bed(-hw + 1.0, -hd + 1.6, 0);
    r.table(hw - 1.8, -0.5, 1.4, 0.9); r.chair(hw - 1.8, 0.4, Math.PI); r.chair(hw - 1.8, -1.4, 0); r.chair(hw - 2.9, -0.5, Math.PI / 2);
    r.shelf(hw - 0.3, -hd + 2.2, -Math.PI / 2, 1.8, 3);
    r.rug(0, 0.5, Math.min(3.4, W - 2), 2.4, m.cloth);
    r.barrel(-hw + 0.6, hd - 1.0); r.crate(-hw + 1.5, hd - 0.7, 0.55);
    r.candle(hw - 1.8, 0.8, -0.5);
    if (r.b.id.charCodeAt(r.b.id.length - 1) % 2) r.person(-0.5, -hd + 2.4, 0x8a6a3a, Math.PI * 0.9, 2);
  },
  rowhouse(r) { FILL.house(r); },
  farmhouse(r) { FILL.house(r); r.crate(-r.W / 2 + 0.7, 0.2, 0.7); r.box(0, 0, r.D / 2 - 1.2, 0.9, 0.9, 0.5, r.m.wood, true); },
  shop(r) {
    const { W, D, m } = r, hw = W / 2, hd = D / 2;
    /* counter across the back third with a merchant behind it */
    const cz = -hd + 2.6;
    r.box(0, 0, cz, W - 3.2, 1.05, 0.9, m.wood, true); r.box(0, 1.05, cz, W - 3.0, 0.07, 1.05, m.woodDark);
    r.counter = { x: 0, z: cz + 1.1, r: 2.8 };
    r.person(0, cz - 1.0, 0xcfa84a, 0, 1, 'explorer');
    const ids = ELEMENT_IDS; ids.forEach((id, i) => r.crystalProp(-1.8 + i * 0.72, 1.28, cz, id, 0.16));
    r.light(0, 2.2, cz + 0.3, 0xffe2a8, 14, 8);
    /* shelves along the side walls with crystals and goods */
    r.shelf(-hw + 0.25, -0.5, Math.PI / 2, 3.2, 4); r.shelf(hw - 0.25, -0.5, -Math.PI / 2, 3.2, 4);
    ids.forEach((id, i) => { r.crystalProp(-hw + 0.7, 0.55 + (i % 3) * 0.45, -1.6 + Math.floor(i / 3) * 2.2, id, 0.12); });
    r.box(0, 2.2, -hd + 0.07, W * 0.5, 0.5, 0.06, m.woodDark);            // sign board
    r.barrel(hw - 0.9, hd - 1.2); r.crate(hw - 1.7, hd - 0.9, 0.6); r.crate(-hw + 0.9, hd - 1.0, 0.7);
    r.rug(0, 1.8, 2.2, 2.6, m.cloth2);
  },
  tavern(r) {
    const { W, D, m } = r, hw = W / 2, hd = D / 2;
    r.fireplace(-hw + 3, -hd, 0);
    r.box(hw - 3.2, 0, -hd + 1.2, 5.2, 1.1, 0.8, m.wood, true); r.box(hw - 3.2, 1.1, -hd + 1.2, 5.4, 0.07, 1.0, m.woodDark);      // bar
    for (let i = 0; i < 5; i++) r.stool(hw - 5 + i * 1.1, -hd + 2.3);
    for (let i = 0; i < 4; i++) { const tx = -hw + 2 + (i % 2) * 4.2, tz = 0.4 + Math.floor(i / 2) * 3.1; r.table(tx, tz, 1.3, 1.3, 0.8); r.stool(tx - 1, tz); r.stool(tx + 1, tz); r.stool(tx, tz - 1); r.stool(tx, tz + 1); r.candle(tx, 0.8, tz); }
    r.barrel(hw - 0.7, -hd + 3.4, 1.1); r.barrel(hw - 0.7, -hd + 4.3, 1.1); r.barrel(hw - 1.6, -hd + 3.6, 1.1);
    r.shelf(hw - 3.2, -hd + 0.18, 0, 3, 3);
    r.person(hw - 3.2, -hd + 0.55, 0x8a3a3a, 0, 0);
    r.person(-hw + 3.5, 1.2, 0x3a6a4a, Math.PI * 0.5, 2);
    r.light(hw - 3, 2.4, -hd + 2, 0xffc080, 14, 9, 0.2);
  },
  church(r) {
    const { W, D, H, m } = r, hw = W / 2, hd = D / 2;
    r.rug(0, -1, 1.8, D - 5, m.cloth);                                            // red aisle carpet
    /* pews: two columns of benches facing the altar */
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const z = -hd + 7 + i * 2.1, x = s * (hw / 2 + 0.5); r.box(x, 0, z, hw - 2.2, 0.45, 0.5, m.wood, true); r.box(x, 0.45, z + 0.28, hw - 2.2, 0.55, 0.08, m.wood); }
    /* altar on a platform, marble statue, candles */
    r.box(0, 0, -hd + 2.0, W - 4, 0.4, 4, m.marble, false); r.box(0, 0.4, -hd + 1.6, 3.2, 1.0, 1.0, m.marble, true); r.box(0, 1.4, -hd + 1.6, 3.4, 0.1, 1.2, m.cloth);
    const st = new THREE.Group(); st.position.set(0, 0.4, -hd + 0.9);                                       // statue built from shapes
    const mk = (geo, y) => { const o = new THREE.Mesh(geo, m.marble); o.position.y = y; o.castShadow = true; st.add(o); return o; };
    mk(new THREE.CylinderGeometry(0.45, 0.6, 1.0, 10), 0.5); mk(new THREE.CylinderGeometry(0.3, 0.42, 1.5, 10), 1.75); mk(new THREE.SphereGeometry(0.28, 12, 10), 2.8);
    const arm = mk(new THREE.BoxGeometry(1.6, 0.18, 0.2), 2.15); arm.rotation.z = 0.2; r.group.add(st);
    for (const s of [-1, 1]) { r.cyl(s * 2.2, 0.4, -hd + 1.2, 0.08, 1.2, m.gold, 8); r.light(s * 2.2, 2.0, -hd + 1.4, 0xffd890, 12, 10, 0.25); r.candle(s * 2.2, 1.6, -hd + 1.2); }
    /* tall stained-glass windows on both side walls + coloured light on the floor */
    const cols = [0x2a4aff, 0xd02a2a, 0x8a2acf, 0xe0a020, 0x20a060];
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const z = -hd + 4 + i * 5.2, col = cols[(i + (s > 0 ? 2 : 0)) % cols.length];
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 5.0), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, side: THREE.DoubleSide })); g.position.set(s * (hw - 0.03), 5.2, z); g.rotation.y = -s * Math.PI / 2; r.group.add(g);
      const arch = new THREE.Mesh(new THREE.CircleGeometry(0.75, 14, 0, Math.PI), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); arch.position.set(s * (hw - 0.03), 7.7, z); arch.rotation.y = -s * Math.PI / 2; r.group.add(arch);
      for (const px of [-0.78, 0.78]) r.box(s * (hw - 0.06), 2.7, z + px, 0.1, 5.1, 0.07, m.stone);
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })); patch.rotation.x = -Math.PI / 2; patch.position.set(s * (hw - 2.6), 0.03, z + 1.2); r.group.add(patch);
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 9), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); beam.position.set(s * (hw - 1.6), 4.0, z + 0.6); beam.rotation.set(0, 0, s * 0.45); r.group.add(beam);
    }
    /* a big round rose window above the altar */
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.9, 24), new THREE.MeshBasicMaterial({ color: 0xb02a6a })); rose.position.set(0, 7.6, -hd + 0.04); r.group.add(rose);
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; const p = new THREE.Mesh(new THREE.CircleGeometry(0.5, 10), new THREE.MeshBasicMaterial({ color: [0x2a4aff, 0xe0a020, 0x20a060, 0xd02a2a][k % 4] })); p.position.set(Math.cos(a) * 1.2, 7.6 + Math.sin(a) * 1.2, -hd + 0.06); r.group.add(p); }
    r.light(0, 7.4, -hd + 2, 0xd9a0ff, 30, 16);
    /* organ pipes above the entrance */
    for (let i = 0; i < 11; i++) { const h = 3.5 - Math.abs(i - 5) * 0.4; r.cyl(-2.4 + i * 0.48, 4.6, hd - 0.5, 0.13, h, m.metal, 8); }
    r.box(0, 3.9, hd - 0.5, 6, 0.8, 0.9, m.woodDark);
    /* hanging chandeliers with candles */
    for (const z of [-hd * 0.25, hd * 0.45]) { r.cyl(0, H - 3.2, z, 0.04, 3.2, m.metal, 5); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 6, 18), m.gold); ring.rotation.x = Math.PI / 2; ring.position.set(0, H - 3.3, z); r.group.add(ring); for (let k = 0; k < 8; k++) r.candle(Math.cos(k * 0.785) * 0.9, H - 3.3, z + Math.sin(k * 0.785) * 0.9); r.light(0, H - 3.4, z, 0xffd890, 24, 16, 0.2); }
    /* columns with carved tops along the nave */
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -hd + 4.5 + i * 5; r.cyl(s * (hw - 1.1), 0, z, 0.38, H - 1.2, m.stone, 10, true); r.box(s * (hw - 1.1), H - 1.2, z, 1.0, 0.35, 1.0, m.stone); }
    r.person(-hw / 2, hd - 5, 0x6a4a8a, 0, 0); r.person(hw / 2 + 0.4, -hd + 6.5, 0x4a4a4a, Math.PI, 0);
  },
  townhall(r) {
    const { W, D, H, m } = r, hw = W / 2, hd = D / 2;
    r.rug(0, -1, W * 0.45, D - 4, m.cloth2);
    r.box(0, 0, -hd + 2.4, 6, 0.95, 1.1, m.woodDark, true); r.box(0, 0.95, -hd + 2.4, 6.2, 0.07, 1.3, m.wood);                   // mayor's desk
    r.chair(0, -hd + 1.4, 0); r.person(0, -hd + 1.0, 0x2a2a3a, 0, 1);
    for (const s of [-1, 1]) { r.box(s * (hw - 1), 0, -hd + 0.4, 0.07, 3.6, 0.07, m.beam); r.box(s * (hw - 1), 2.2, -hd + 0.45, 1.8, 1.4, 0.04, s < 0 ? m.cloth : m.cloth2); }  // banners
    const clock = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshBasicMaterial({ color: 0xf0e8d0 })); clock.position.set(0, 4.3, -hd + 0.05); r.group.add(clock);
    r.box(0, 4.3, -hd + 0.07, 0.04, 0.5, 0.02, m.beam); r.box(0.15, 4.3, -hd + 0.07, 0.3, 0.04, 0.02, m.beam);
    r.shelf(-hw + 0.3, -1, Math.PI / 2, 4, 5); r.shelf(hw - 0.3, -1, -Math.PI / 2, 4, 5);
    r.table(-hw / 2, hd / 2 - 1, 2.6, 1.4); r.table(hw / 2, hd / 2 - 1, 2.6, 1.4);
    for (let i = 0; i < 3; i++) { r.chair(-hw / 2 - 1.2 + i * 1.2, hd / 2 + 0.4, Math.PI); r.chair(hw / 2 - 1.2 + i * 1.2, hd / 2 + 0.4, Math.PI); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) r.cyl(s * (hw - 1.8), 0, -hd + 5 + i * 3.2, 0.3, H, m.stone, 10, true);
    r.light(0, H - 0.8, -hd + 3, 0xffe0b0, 26, 14);
  },
  barn(r) {
    const { W, D, H, m } = r, hw = W / 2, hd = D / 2;
    for (let i = 0; i < 6; i++) r.box(-hw + 1.3 + (i % 3) * 1.5, (i > 2 ? 0.75 : 0), -hd + 1.3 + Math.floor(i / 3) * 0, 1.2, 0.75, 1.0, new THREE.MeshStandardMaterial({ color: 0xd8b84a, roughness: 1 }), true);   // hay bales
    r.crate(hw - 1, -hd + 1, 0.8); r.crate(hw - 1.9, -hd + 1, 0.8); r.barrel(hw - 1, 1); r.barrel(hw - 1, 2);
    r.box(0, 0, -hd + 0.5, 2.5, 0.9, 1.0, m.wood, true);
    r.light(0, H - 1, -2, 0xffd9a0, 16, 12);
  },
  warehouse(r) {
    const { W, D, m } = r, hw = W / 2, hd = D / 2;
    for (let i = 0; i < 9; i++) r.crate(-hw + 1.2 + (i % 3) * 1.1, -hd + 1.2 + Math.floor(i / 3) * 1.1, 0.9);
    for (let i = 0; i < 6; i++) r.barrel(hw - 1 - (i % 3) * 0.9, -hd + 1 + Math.floor(i / 3) * 0.9);
    r.table(hw - 2.5, hd - 2.5, 2.4, 1.0); r.shelf(hw - 0.3, 0, -Math.PI / 2, 3, 4);
  },
  factory(r) {
    const { W, D, H, m } = r, hw = W / 2, hd = D / 2;
    const boiler = r.cyl(-hw / 2, 0, -hd + 3, 1.5, 3.6, m.metal, 16, true); r.light(-hw / 2, 1.2, -hd + 4.8, 0xff7a30, 30, 14, 0.35);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), new THREE.MeshBasicMaterial({ color: 0xff8a30 })); glow.position.set(-hw / 2, 1.0, -hd + 4.52); r.group.add(glow);
    r.cyl(-hw / 2, 3.6, -hd + 3, 0.4, H - 3.6, m.metal, 10);
    for (let i = 0; i < 3; i++) { r.box(hw / 2, 0, -hd + 2.5 + i * 3.2, 3.2, 1.0, 1.4, m.woodDark, true); r.cyl(hw / 2, 1.0, -hd + 2.5 + i * 3.2, 0.5, 0.2, m.metal, 12); }
    for (let i = 0; i < 6; i++) r.crate(hw - 1 - (i % 3) * 0.9, hd - 1.5 - Math.floor(i / 3) * 0.9, 0.8);
  },
};
