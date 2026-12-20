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

export class Water {
  constructor(scene, world, tex) {
    this.scene = scene; this.world = world; this.tex = tex;
    this.group = new THREE.Group(); scene.add(this.group);
    tex.waterNormal.repeat.set(220, 220);
    this.seaMat = new THREE.MeshStandardMaterial({ color: 0x1b6f9a, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.86, normalMap: tex.waterNormal, normalScale: new THREE.Vector2(0.5, 0.5) });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000, 1, 1), this.seaMat);
    this.sea.rotation.x = -Math.PI / 2; this.sea.renderOrder = 2; this.group.add(this.sea);

    this.lakeMat = new THREE.MeshStandardMaterial({ color: 0x2a86a8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82, normalMap: tex.waterNormal.clone(), normalScale: new THREE.Vector2(0.4, 0.4) });
    this.lakeMat.normalMap.repeat.set(30, 30); this.lakeMat.normalMap.needsUpdate = true;
    this.saltMat = new THREE.MeshStandardMaterial({ color: 0xa6d3d0, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.88 });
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
    g.setIndex(idx); g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), R + 5);
    const m = new THREE.Mesh(g, L.salt ? this.saltMat : this.lakeMat);
    m.position.set(L.x, L.level, L.z); m.renderOrder = 2;
    this.group.add(m);
    this.lakes.push(m);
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
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xdff2ff, transparent: true, opacity: 0.5, depthWrite: false }));
    mist.scale.set(26, 16, 1); mist.position.set(end.x, end.y + 5, end.z); this.group.add(mist);
    this.falls.push({ mesh: m, tex: t, mist, x: end.x, z: end.z });
  }

  update(cam, dt) {
    this.t += dt;
    this.sea.position.set(cam.x, 0, cam.z);
    this.tex.waterNormal.offset.set(this.t * 0.004, this.t * 0.0025);
    this.lakeMat.normalMap.offset.set(this.t * 0.01, -this.t * 0.006);
    for (const f of this.falls) { f.tex.offset.y -= dt * 1.1; f.mist.material.opacity = 0.35 + 0.15 * Math.sin(this.t * 2 + f.x); }
  }
}
