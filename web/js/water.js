/*
 * web/js/water.js - the sea, every lake and pond, and the waterfalls
 * -------------------------------------------------------------------
 * WHY: water is a big part of the landscape you asked for: multiple lakes, the sea and
 *      waterfalls. Each lake has a "level" (height of its surface) in the world data.
 * HOW:
 *   - Sea: one huge flat plane at height 0 that follows the camera so it always looks
 *     infinite. A scrolling normal map makes small waves; fog hides the far edge.
 *   - Lakes: a flat polygon at each lake's level. The outline is found by marching
 *     outwards from the centre until the lake formula says "this is the shore"
 *     (the terrain itself is carved into a basin, so the polygon only shows inside).
 *   - Waterfalls: a ribbon of animated white streaks that follows the stream path, plus a
 *     soft mist glow where it lands.
 * IMPROVE: a real water shader (depth-based colour, foam at the shore, refraction), flowing
 *      rivers between lakes, splash particles, and waterfall sound that gets louder nearby.
 */
import * as THREE from 'three';

import { makeWaterMaterial, waterShaderDef, makeMist, Reflector } from './lakes.js';

export class Water {
  constructor(scene, world, tex) {
    this.scene = scene; this.world = world; this.tex = tex;
    this.group = new THREE.Group(); scene.add(this.group);
    tex.waterNormal.repeat.set(220, 220);
    /* water shaders (flow map, foam, fresnel, sun glints) - see lakes.js */
    this.seaMat = makeWaterMaterial(tex.waterNormal, { flowScale: 46, opacity: 0.9, deep: 0x0a3a5e, shallow: 0x1b78a0, foam: 0.35 });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000, 1, 1), this.seaMat);
    this.sea.rotation.x = -Math.PI / 2; this.sea.renderOrder = 2; this.group.add(this.sea);
    this.lakeMat = makeWaterMaterial(tex.waterNormal, { flowScale: 16, opacity: 0.82, edge: true, deep: 0x0e4a68, shallow: 0x2f9db0 });
    this.saltMat = makeWaterMaterial(tex.waterNormal, { flowScale: 20, opacity: 0.9, edge: true, deep: 0x6fa8a8, shallow: 0xb9e0dc, foam: 0.5 });
    this.mats = [this.seaMat, this.lakeMat, this.saltMat]; this.reflMesh = null; this.reflFor = null; this.tier = 0;
    this.lakes = [];
    for (const L of world.lakes) this.addLake(L);

    this.falls = [];
    for (const f of world.waterfalls) this.addFall(f);
    /* sun glitter and scroll */
    this.t = 0;
  }

  addLake(L) {
    /* march along 48 angles to find where lakeR == 1.03 (a bit past the shore, hidden by terrain) */
    const n = 48, pos = [0, 0, 0], idx = [];
    const R = Math.max(L.rx, L.rz) * 1.8;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      let lo = 0, hi = R;
      for (let s = 0; s < 18; s++) { const mid = (lo + hi) / 2; if (this.world.lakeR(L, L.x + dx * mid, L.z + dz * mid) < 1.03) lo = mid; else hi = mid; }
      pos.push(dx * lo, 0, dz * lo);
    }
    for (let k = 0; k < n; k++) idx.push(0, 1 + ((k + 1) % n), 1 + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 40, pos[i + 2] / 40);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const edge = new Float32Array(n + 1); for (let k = 1; k <= n; k++) edge[k] = 1;       // 0 in the middle, 1 at the rim: used for shore foam
    g.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    g.setIndex(idx); g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), R + 5);
    const m = new THREE.Mesh(g, L.salt ? this.saltMat : this.lakeMat);
    m.position.set(L.x, L.level, L.z); m.renderOrder = 2;
    this.group.add(m);
    m.userData.lake = L; this.lakes.push(m);
  }

  addFall(f) {
    const pts = f.pts, n = pts.length, W = 3.2;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const y = p.y + 0.5, widen = 1 + i * 0.12;
      pos.push(p.x - nx * W * widen, y, p.z - nz * W * widen, p.x + nx * W * widen, y, p.z + nz * W * widen);
      uv.push(0, i / 2.2, 1, i / 2.2);
      if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const t = this.tex.fall.clone(); t.needsUpdate = true; t.repeat.set(1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, color: 0xdff6ff }));
    m.renderOrder = 3; this.group.add(m);
    /* mist at the bottom */
    const end = pts[n - 1];
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xdff2ff, transparent: true, opacity: 0.25, depthWrite: false }));
    mist.scale.set(26, 16, 1); mist.position.set(end.x, end.y + 5, end.z); this.group.add(mist);
    /* GPU spray + mist particles that rise from the foot of the fall */
    const ps = makeMist(this.tex.glow, new THREE.Vector3(end.x, end.y + 1, end.z), Math.min(1.8, 0.8 + pts.length * 0.05)); this.group.add(ps.group);
    this.falls.push({ mesh: m, tex: t, mist, ps, x: end.x, z: end.z });
  }

  update(cam, dt, env, tier = 0) {
    this.t += dt; this.tier = tier;
    this.sea.position.set(cam.x, 0, cam.z);
    for (const m of this.mats) {
      const u = m.uniforms; u.time.value = this.t;
      if (env) { u.skyTop.value.copy(env.top); u.skyHor.value.copy(env.hor); u.sunCol.value.copy(env.sunC); u.sunDir.value.copy(env.sun.position).sub(env.sun.target.position).normalize(); }
    }
    for (const f of this.falls) { f.tex.offset.y -= dt * 1.1; f.mist.material.opacity = 0.2 + 0.1 * Math.sin(this.t * 2 + f.x); for (const mm of f.ps.mats) mm.uniforms.time.value = this.t; }
    this.updateReflection(cam, env);
  }

  /* tier 3: give ONLY the nearest lake a real planar reflection (it costs a second scene render) */
  updateReflection(cam, env) {
    let want = null;
    if (this.tier >= 3) {
      let bd = 420;
      for (const m of this.lakes) { const L = m.userData.lake; if (L.salt) continue; const d = Math.hypot(cam.x - L.x, cam.z - L.z) - Math.max(L.rx, L.rz); if (d < bd) { bd = d; want = m; } }
    }
    if (want === this.reflFor) { this.syncRefl(env); return; }
    if (this.reflMesh) { this.group.remove(this.reflMesh); this.reflMesh.dispose(); this.reflMesh = null; if (this.reflFor) this.reflFor.visible = true; }
    this.reflFor = want;
    if (want) {
      const r = new Reflector(want.geometry, { shader: waterShaderDef(this.tex.waterNormal), textureWidth: 640, textureHeight: 360, clipBias: 0.003, multisample: 0 });
      r.material.transparent = true; r.material.fog = true; r.material.depthWrite = false; r.material.defines = { USE_EDGE: '' }; r.material.needsUpdate = true;
      const u = r.material.uniforms; u.reflOn.value = 1; u.flowScale.value = 16; u.opacity.value = 0.82;
      u.deep.value.set(0x0e4a68); u.shallow.value.set(0x2f9db0);
      /* the AO pass draws the scene again with a normals override material - the mirror must not re-render then */
      const ob = r.onBeforeRender; r.onBeforeRender = function (rd, sc, cam, g, m, gr) { if (sc.overrideMaterial) return; ob.call(this, rd, sc, cam, g, m, gr); };
      r.position.copy(want.position); r.renderOrder = 2; this.group.add(r); want.visible = false; this.reflMesh = r;
    }
  }
  syncRefl(env) {
    if (!this.reflMesh) return; const u = this.reflMesh.material.uniforms; u.time.value = this.t;
    if (env) { u.skyTop.value.copy(env.top); u.skyHor.value.copy(env.hor); u.sunCol.value.copy(env.sunC); u.sunDir.value.copy(env.sun.position).sub(env.sun.target.position).normalize(); }
  }
}
