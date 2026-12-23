/*
 * web/js/crystals3d.js - draws the glowing element crystals and the little pickup bursts
 * -------------------------------------------------------------------------------------------
 * WHY: crystals are the core of the game, so they must be easy to spot from far away:
 *      bright emissive colours, a soft glow halo, a gentle float and spin.
 * HOW: the world data (shared/worldgen.js) says which crystals exist and where. Every
 *      0.4 s we ask the game state for crystals near the camera and make/remove meshes so
 *      only nearby ones exist. Each element has ONE shared material, so the colour pulse
 *      is one number per element, not per crystal.
 *      Cave crystals use the same code, with positions inside the cave room.
 * IMPROVE: add a refraction/glass shader, glow bloom post-processing, and unique crystal
 *      shapes per element (ice shards, fire flames, leaf-like nature crystals).
 */
import * as THREE from 'three';
import { ELEMENTS, ELEMENT_IDS } from '../shared/constants.js';

export class CrystalRenderer {
  constructor(scene, state, tex) {
    this.scene = scene; this.state = state; this.tex = tex;
    this.group = new THREE.Group(); scene.add(this.group);
    this.mats = {}; this.glow = {};
    for (const id of ELEMENT_IDS) {
      const c = ELEMENTS[id].color;
      this.mats[id] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.93 });
      this.glow[id] = new THREE.SpriteMaterial({ map: tex.glow, color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 });
    }
    /* one prism: a stretched octahedron looks like a gem shard */
    this.geo = new THREE.OctahedronGeometry(0.5, 0); this.geo.scale(0.7, 1.7, 0.7); this.geo.translate(0, 0.9, 0);
    this.live = new Map(); this.timer = 0; this.t = 0;
    this.cave = null;       // when set, only these crystals are shown (cave mode)
  }

  makeMesh(c) {
    const g = new THREE.Group();
    const big = c.tier ? 1.9 : 1;
    const main = new THREE.Mesh(this.geo, this.mats[c.type]); main.scale.setScalar(big);
    const a = new THREE.Mesh(this.geo, this.mats[c.type]); a.scale.setScalar(0.55 * big); a.position.set(0.6 * big, 0, 0.2 * big); a.rotation.set(0.35, 0.5, 0.45);
    const b = new THREE.Mesh(this.geo, this.mats[c.type]); b.scale.setScalar(0.45 * big); b.position.set(-0.5 * big, 0, -0.3 * big); b.rotation.set(-0.3, 1.2, -0.5);
    const s = new THREE.Sprite(this.glow[c.type]); s.scale.setScalar(4.5 * big); s.position.y = 1.2 * big;
    g.add(main, a, b, s);
    g.position.set(c.x, c.y, c.z); g.rotation.y = (c.x * 12.9898 + c.z * 78.233) % 6.28; g.userData = { c, spin: 0.4 + (c.x % 3) * 0.1, phase: c.x * 0.37 };
    return g;
  }

  /* all crystals that should exist right now */
  wanted(cam) {
    if (this.cave) return this.cave.filter((c) => !this.state.isCollected(c.id));
    return this.state.crystalsNear(cam.x, cam.z, 260).concat(this.landmarks.filter((c) => Math.hypot(c.x - cam.x, c.z - cam.z) < 600 && !this.state.isCollected(c.id)));
  }

  setLandmarks(list) { this.landmarks = list; }

  update(cam, dt) {
    this.t += dt; this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      const want = new Map(); for (const c of this.wanted(cam)) want.set(c.id, c);
      for (const [id, m] of this.live) if (!want.has(id)) { this.group.remove(m); this.live.delete(id); }
      for (const [id, c] of want) if (!this.live.has(id)) { const m = this.makeMesh(c); this.group.add(m); this.live.set(id, m); }
    }
    const p = 0.75 + 0.35 * Math.sin(this.t * 2.2);
    for (const id of ELEMENT_IDS) { this.mats[id].emissiveIntensity = p * 1.5; this.glow[id].opacity = 0.55 + 0.3 * p; }
    for (const m of this.live.values()) { m.rotation.y += dt * m.userData.spin; m.position.y = m.userData.c.y + Math.sin(this.t * 1.5 + m.userData.phase) * 0.18; }
  }
  /* remove one crystal immediately (just picked up) */
  remove(id) { const m = this.live.get(id); if (m) { this.group.remove(m); this.live.delete(id); } }
  /* nearest crystal that can be picked up: within r metres of (x,y,z) */
  nearest(x, z, r) {
    let best = null, bd = r * r;
    for (const m of this.live.values()) { const c = m.userData.c; const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  clear() { for (const m of this.live.values()) this.group.remove(m); this.live.clear(); this.timer = 0; }
}

/* ---------------- small particle bursts (pickup, craft, build dust) ---------------- */
export class Effects {
  constructor(scene, tex) {
    this.scene = scene; this.tex = tex; this.items = [];
    this.geo = new THREE.BufferGeometry();
  }
  burst(x, y, z, color, n = 18, speed = 5, size = 0.9, up = 3) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      sp.scale.setScalar(size); sp.position.set(x, y, z); this.scene.add(sp);
      const a = Math.random() * 6.283, e = Math.random() * 1.2;
      this.items.push({ sp, vx: Math.cos(a) * speed * (0.4 + Math.random()), vy: up + Math.random() * speed * e, vz: Math.sin(a) * speed * (0.4 + Math.random()), life: 0.8 + Math.random() * 0.5, age: 0 });
    }
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.age += dt;
      it.vy -= 9 * dt; it.sp.position.x += it.vx * dt; it.sp.position.y += it.vy * dt; it.sp.position.z += it.vz * dt;
      it.sp.material.opacity = Math.max(0, 1 - it.age / it.life);
      if (it.age >= it.life) { this.scene.remove(it.sp); it.sp.material.dispose(); this.items.splice(i, 1); }
    }
  }
}
