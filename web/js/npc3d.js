/*
 * web/js/npc3d.js - draws the villagers (NPCs) as small 1800s-style people
 * -------------------------------------------------------------------------
 * WHY: there can be hundreds of NPCs. Making each one its own 3D object would be slow, so
 *      we use "instancing": one shared mesh for legs, one for bodies, one for heads, one
 *      for hats and one for the carried bundle. Each is drawn once for ALL people.
 * HOW: every frame we receive a list of visible NPCs ({x,z,rot,state,role,look,carry}).
 *      For each we write a small transform matrix per body part. Walking swings the legs
 *      and bobs the body; working (chopping, mining, building) swings the whole body in a
 *      hammering motion. Colours depend on the villager's job so you can tell a guard
 *      from a farmer at a glance.
 *      pick() finds the NPC you are looking at so the HUD can show its name and job.
 * IMPROVE: use a skinned GLB character with real walk/work animations, add tools in hands
 *      (axe, pickaxe, hammer), speech bubbles, and sleeping/eating animations in buildings.
 */
import * as THREE from 'three';
import { clamp } from '../shared/util.js';

const MAX = 600;
const ROLE_COL = { gatherer: 0x4f8a4a, woodcutter: 0x8a5a2e, miner: 0x666a72, farmer: 0xb59a5a, builder: 0x4a6a8a, merchant: 0x7a2a3a, guard: 0x2a3a6a };
const SKIN = [0xf1c9a0, 0xd9a87a, 0xb07c54, 0x7a4f34, 0xe8b894, 0x9a6a46];
const HATC = [0x2a2a2a, 0x5a4326, 0x7a6a50, 0x3a3a4a, 0x6a2a2a, 0x2f4a3a];

export class NpcRenderer {
  constructor(scene, world) {
    this.world = world; this.scene = scene;
    const mk = (geo, mat, mult = 1) => { const m = new THREE.InstancedMesh(geo, mat, MAX * mult); m.count = 0; m.castShadow = true; m.frustumCulled = false; scene.add(m); return m; };
    const legG = new THREE.BoxGeometry(0.22, 0.8, 0.26); legG.translate(0, -0.4, 0);
    const bodyG = new THREE.BoxGeometry(0.58, 0.8, 0.34); bodyG.translate(0, 0.4, 0);
    const headG = new THREE.SphereGeometry(0.2, 8, 6);
    const hatG = new THREE.CylinderGeometry(0.17, 0.26, 0.2, 8); hatG.translate(0, 0.05, 0);
    const packG = new THREE.BoxGeometry(0.4, 0.4, 0.28);
    const lit = () => new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.legs = mk(legG, lit(), 2);   // two legs per person: indices 2i and 2i+1
     this.body = mk(bodyG, lit()); this.head = mk(headG, lit()); this.hat = mk(hatG, lit()); this.pack = mk(packG, lit());
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    this.col = new THREE.Color(); this.list = []; this.t = 0;
  }

  /* list: [{id,x,z,rot,st,carry,role,look,name}] */
  update(list, dt, cam) {
    this.t += dt; this.list = list;
    const n = Math.min(MAX, list.length);
    const w = this.world;
    for (let i = 0; i < n; i++) {
      const o = list[i];
      const y = w.height(o.x, o.z);
      const st = o.st, walking = st === 1, working = st === 2;
      const ph = this.t * (walking ? 7 : 4) + o.id * 1.7;
      const bob = walking ? Math.abs(Math.sin(ph)) * 0.06 : working ? Math.abs(Math.sin(ph)) * 0.05 : 0;
      const lean = working ? Math.sin(ph) * 0.45 : 0;
      const swing = walking ? Math.sin(ph) * 0.6 : 0;
      const hip = y + 0.82 + bob;
      this.place(this.legs, 2 * i, o.x, hip, o.z, o.rot, swing, 0, -0.14);
      this.place(this.legs, 2 * i + 1, o.x, hip, o.z, o.rot, -swing, 0, 0.14);
      this.place(this.body, i, o.x, hip, o.z, o.rot, lean, 0, 0);
      this.place(this.head, i, o.x, hip + 1.02, o.z, o.rot, lean * 0.6, 0, 0, 0);
      this.place(this.hat, i, o.x, hip + 1.2, o.z, o.rot, lean * 0.6, 0, 0);
      if (o.carry) this.place(this.pack, i, o.x, hip + 0.55, o.z, o.rot, lean, 0, 0, -0.3); else this.place(this.pack, i, o.x, -9999, o.z, o.rot, 0, 0, 0);
      this.legs.setColorAt(2 * i, this.col.set(0x3a3228)); this.legs.setColorAt(2 * i + 1, this.col); this.body.setColorAt(i, this.col.set(ROLE_COL[o.role] || 0x888888));
      this.head.setColorAt(i, this.col.set(SKIN[o.look % SKIN.length])); this.hat.setColorAt(i, this.col.set(HATC[(o.look + 2) % HATC.length]));
      this.pack.setColorAt(i, this.col.set(0x8a6a3a));
    }
    for (const m of [this.legs, this.body, this.head, this.hat, this.pack]) { m.count = m === this.legs ? n * 2 : n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  /* Place one part: yaw rot, pitch tilt, sideways offset ox and forward offset oz in the NPC's own frame. */
  place(mesh, i, x, y, z, rot, tilt, _unused, ox = 0, oz = 0) {
    const c = Math.cos(rot), s = Math.sin(rot);
    this.p.set(x + ox * c + oz * s, y, z - ox * s + oz * c);
    this.e.set(tilt, rot, 0, 'YXZ'); this.q.setFromEuler(this.e);
    this.m.compose(this.p, this.q, this.s); mesh.setMatrixAt(i, this.m);
  }

  /* The NPC under the crosshair (within 9 m and roughly in view direction), or null. */
  pick(camPos, dir) {
    let best = null, bd = 1e9;
    for (const o of this.list) {
      const dx = o.x - camPos.x, dz = o.z - camPos.z, dy = this.world.height(o.x, o.z) + 1.2 - camPos.y;
      const d = Math.hypot(dx, dy, dz);
      if (d > 14) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
      if (dot > 0.985 && d < bd) { bd = d; best = o; }
    }
    return best;
  }
}
