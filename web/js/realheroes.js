/*
 * web/js/realheroes.js - a few "realistic" skeleton-animated heroes next to the 3D-PACK models
 * ------------------------------------------------------------------------------------------
 * WHY: the 3D-PACK models are stylized low-poly figures animated by moving named parts. You asked for a more
 *      realistic look, so these three free models have real skinned meshes and real animation clips
 *      (idle / walk / run / punch / death) played through three.js AnimationMixer.
 * HOW: RealCreature has the SAME small interface as Creature in creatures.js (obj, height, parts, animate,
 *      attack, hit, setEmissive, dispose), so the player, the hero picker and the abilities code work unchanged.
 *      Ids look like REAL_robot. REAL_ entries are added to the catalog in addRealEntries().
 *      Clips are found by NAME (Idle/Walk/Run/Punch/Death) so a new model only needs a row in REAL.
 * LICENCES: Robot = CC0; Cesium Man and Fox = CC-BY 4.0 (credit in web/assets/real/CREDITS.txt and the in-app Credits tab).
 * IMPROVE: add more models, blend clips smoothly by speed, add a jump/swim/fly clip, retarget one animation set to all.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

/* h = height in metres (the model is scaled to this), turn = extra rotation so the model faces +Z (the game's "front") */
export const REAL = {
  REAL_robot: { n: 'Expressive Robot (real animation)', g: 'human', sub: 'Robot', file: 'RobotExpressive.glb', h: 1.9, mv: 'Walk/Hover', turn: 0 },
  REAL_man: { n: 'Cesium Man (real animation)', g: 'human', sub: 'Realistic', file: 'CesiumMan.glb', h: 1.8, mv: 'Walk', turn: 0 },
  REAL_fox: { n: 'Red Fox (real animation)', g: 'animal', sub: 'Terrestrial', file: 'Fox.glb', h: 0.9, mv: 'Run', turn: 0 },
};
export const isRealId = (id) => typeof id === 'string' && id.startsWith('REAL_') && !!REAL[id];

/* put the REAL_ heroes into the shared catalog so pickers, abilities and the HUD can see them */
export function addRealEntries(Catalog) {
  for (const [id, r] of Object.entries(REAL)) {
    if (Catalog.byId.has(id)) continue;
    const e = { id, n: r.n, g: r.g, sub: r.sub, plan: 'biped', rig: 'skinned', h: r.h, mv: r.mv, t: 'Friendly', role: 'Hero', size: 'medium', b: [], col: '#cccccc', p: '', arch: 'realistic', tri: 0 };
    Catalog.list.push(e); Catalog.byId.set(id, e);
  }
}

const loader = new GLTFLoader(), cache = new Map();
function loadReal(id) {
  if (!cache.has(id)) cache.set(id, loader.loadAsync('assets/real/' + REAL[id].file).then((g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });     // skinned meshes can be culled wrongly
    return g;
  }));
  return cache.get(id);
}

export class RealCreature {
  constructor(entry, gltf) {
    this.entry = entry; this.parts = []; this.attackT = 0; this.flash = 0; this.dead = 0; this.t = 0; this.plan = 'biped';
    const scene = skClone(gltf.scene); this.root = new THREE.Group(); this.root.add(scene); this.obj = new THREE.Group(); this.obj.add(this.root);
    /* scale to the wanted height and stand the feet on y = 0 */
    scene.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(scene, true), k = entry.h / Math.max(0.01, box.max.y - box.min.y);
    scene.scale.setScalar(k); scene.position.y = -box.min.y * k; scene.rotation.y = REAL[entry.id].turn; this.height = entry.h;
    this.mixer = new THREE.AnimationMixer(scene); this.act = {};
    const find = (re) => gltf.animations.find((a) => re.test(a.name));
    const map = { idle: find(/^idle$/i) || find(/idle|survey/i), walk: find(/^walking$/i) || find(/walk/i), run: find(/^running$/i) || find(/run/i), punch: find(/punch/i), death: find(/death/i) };
    for (const [k, clip] of Object.entries(map)) if (clip) this.act[k] = this.mixer.clipAction(clip);
    if (!this.act.walk) this.act.walk = this.mixer.clipAction(gltf.animations[0]);      // models with a single clip: use it for movement
    for (const a of Object.values(this.act)) { a.enabled = true; a.setEffectiveWeight(0); a.play(); }
    if (this.act.punch) { this.act.punch.setLoop(THREE.LoopOnce, 1); this.act.punch.clampWhenFinished = false; }
    if (this.act.death) { this.act.death.setLoop(THREE.LoopOnce, 1); this.act.death.clampWhenFinished = true; }
    this.cur = null;
  }
  /* crossfade by setting weights: idle when still, walk when slow, run when fast */
  animate(dt, speed01 = 0, mode = 'move') {
    this.t += dt; if (this.attackT > 0) this.attackT = Math.max(0, this.attackT - dt * 2.2);
    if (mode === 'dead') this.dead = Math.min(1, this.dead + dt * 2.5); else this.dead = Math.max(0, this.dead - dt * 4);
    const s = Math.min(1, speed01), A = this.act;
    const want = { idle: 0, walk: 0, run: 0, punch: 0, death: 0 };
    if (mode === 'dead' && A.death) want.death = 1;
    else if (this.attackT > 0 && A.punch) { want.punch = 1; if (!A.punch.isRunning() || A.punch.time === 0) { A.punch.reset().play(); } }
    else if (s < 0.08) { if (A.idle) want.idle = 1; else want.walk = 1; }
    else if (s < 0.55 || !A.run) want.walk = 1; else want.run = 1;
    for (const k of Object.keys(A)) { const w = A[k].getEffectiveWeight(); A[k].setEffectiveWeight(w + (want[k] - w) * Math.min(1, dt * 10)); }
    /* a single-clip model standing still: freeze it; moving: play faster the faster you go */
    if (A.walk) A.walk.timeScale = !A.idle && s < 0.08 ? 0 : 0.6 + s * 1.2;
    if (A.run) A.run.timeScale = 0.8 + s * 0.6;
    this.mixer.update(dt);
    if (!A.death) { this.root.rotation.z = this.dead * (Math.PI / 2); }
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 4); this.setEmissive(this.flash); }
  }
  attack() { this.attackT = 1; if (this.act.punch) this.act.punch.reset().play(); }
  hit() { this.flash = 1; this.setEmissive(1); }
  setEmissive(k) {
    if (!this.owned) { this.owned = true; this.root.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); }); }
    this.root.traverse((o) => { if (o.isMesh && o.material.emissive) { if (!o.material.userData.e0) o.material.userData.e0 = o.material.emissive.clone(); o.material.emissive.copy(o.material.userData.e0).lerp(new THREE.Color(1, 0.15, 0.1), k); } });
  }
  dispose() { this.mixer.stopAllAction(); if (this.owned) this.root.traverse((o) => { if (o.isMesh) o.material.dispose(); }); }
}
export async function loadRealCreature(id) { const g = await loadReal(id); return new RealCreature({ id, ...REAL[id], h: REAL[id].h }, g); }
