/*
 * web/js/creatures.js - loads the 1,200 open-source 3D-PACK models (players, villagers, animals, monsters)
 * ----------------------------------------------------------------------------------------
 * WHY: one loader and one animation system for EVERY creature means the player, villagers, wildlife and
 *      monsters all work the same way, and any model can be a player or an NPC.
 * HOW:
 *   - Catalog: web/assets/pack/catalog.json is a small list (id, name, group human/animal/monster, body plan,
 *     height, temperament, biomes...). loadCatalog() reads it once.
 *   - Model: each .glb is a tree of named parts (Root > Hips > Torso > Head, Arm_L, Leg_R, Wing_L, Tail_0...).
 *     loadCreature(id) downloads the file the first time, keeps one copy, and returns a cheap clone each call.
 *   - Animation: the files only contain a tiny "Idle" clip, so we animate the NAMED PARTS ourselves:
 *       legs/arms swing while walking, wings flap, tails sway, tentacles wave, fish wiggle, bodies bob.
 *     The same code works for all body plans because it looks at part names (Leg_*, Arm_*, Wing_*, Tail_*, Tentacle_*).
 *   - Looks: materials get a little extra shine and every mesh casts shadows, so they sit well in the game's light.
 *   - Actor: a creature standing in the world with hit-flash, knock-back, death fall and health.
 * IMPROVE: bake real skeleton animations in Blender, add LOD models, and swap flat colours for painted textures.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { animeify } from './anime.js';
import { addRealEntries, isRealId, loadRealCreature } from './realheroes.js';

const BASE = 'assets/pack/';
export const Catalog = { list: [], byId: new Map(), ready: null };
export function loadCatalog() {
  if (!Catalog.ready) Catalog.ready = fetch(BASE + 'catalog.json').then((r) => r.json()).then((l) => { Catalog.list = l; Catalog.byId = new Map(l.map((c) => [c.id, c])); addRealEntries(Catalog); return Catalog; }).catch(() => Catalog);
  return Catalog.ready;
}
export const isPackId = (id) => typeof id === 'string' && (/^(HUM|MON|ANI)_\d{4}$/.test(id) || isRealId(id));

const loader = new GLTFLoader(), cache = new Map();
function loadScene(entry) {
  if (!cache.has(entry.id)) cache.set(entry.id, loader.loadAsync(BASE + entry.p + '.glb').then((g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; const m = o.material; if (m) { m.envMapIntensity = 0.6; if (m.roughness !== undefined) m.roughness = Math.min(0.9, Math.max(0.35, m.roughness)); } } });
    return g.scene;
  }));
  return cache.get(entry.id);
}

const ph = (name) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0; return (h & 255) / 255 * 6.28; };

/* One loaded creature: the 3D object plus its named parts and an animation function */
export class Creature {
  constructor(entry, root) {
    this.entry = entry; this.obj = new THREE.Group(); this.obj.add(root); this.root = root; this.parts = [];
    this.t = Math.random() * 10; this.plan = entry.plan; this.height = entry.h; this.attackT = 0; this.flash = 0; this.dead = 0;
    root.traverse((o) => {
      if (!o.name) return; const n = o.name;
      const kind = /^Leg/.test(n) ? 'leg' : /^Arm/.test(n) ? 'arm' : /^Wing/.test(n) ? 'wing' : /^Tail/.test(n) ? 'tail' : /^Tentacle/.test(n) ? 'tent' : /^(Head|Neck)$/.test(n) ? 'head' : /^(Hips|Body|Torso)$/.test(n) ? 'body' : /^Fin/.test(n) ? 'tail' : null;
      if (!kind) return;
      const left = /_?(L|FL|BL)\d*$/.test(n), back = /_B[LR]\d*$/.test(n), idx = +(n.match(/(\d+)$/) || [0, 0])[1];
      /* sign decides which legs move together: opposite sides and front/back move opposite (a natural gait) */
      let sign = left ? 1 : -1; if (back) sign = -sign; if (!/[LR]\d*$/.test(n)) sign = idx % 2 ? 1 : -1;
      this.parts.push({ o, kind, sign, ph: ph(n), px: o.position.y, rx: o.rotation.x, rz: o.rotation.z, ry: o.rotation.y });
    });
  }
  /* speed01: 0 standing .. 1 running.  mode: 'move' | 'attack' | 'swim' | 'fly' | 'dead' */
  animate(dt, speed01 = 0, mode = 'move') {
    this.t += dt; const t = this.t, s = Math.min(1, speed01), w = t * (2.5 + s * 8), flying = this.plan === 'flying' || mode === 'fly', aq = this.plan === 'aquatic';
    if (this.attackT > 0) this.attackT = Math.max(0, this.attackT - dt * 2.2);
    if (mode === 'dead') this.dead = Math.min(1, this.dead + dt * 2.5); else this.dead = Math.max(0, this.dead - dt * 4);
    const atk = Math.sin(this.attackT * Math.PI);                         // 0 -> 1 -> 0 swing during an attack
    for (const p of this.parts) {
      const o = p.o;
      switch (p.kind) {
        case 'leg': o.rotation.x = p.rx + (flying && s < 0.2 ? -0.5 : Math.sin(w) * 0.75 * s * p.sign) + (this.plan === 'insect' ? Math.sin(w * 1.4 + p.ph) * 0.4 * s : 0); break;
        case 'arm': o.rotation.x = p.rx + (-Math.sin(w) * 0.6 * s * p.sign) + (p.sign < 0 ? -atk * 2.0 : 0) + Math.sin(t * 1.5 + p.ph) * 0.04; break;
        case 'wing': { const f = flying ? Math.sin(t * (7 + s * 4) + 0) : Math.sin(t * 1.2) * 0.12; o.rotation.z = p.rz + (p.sign > 0 ? 1 : -1) * f * 0.8; break; }
        case 'tail': o.rotation.y = p.ry + Math.sin(t * (aq ? 5 + s * 5 : 2) + p.ph) * (aq ? 0.5 : 0.25); break;
        case 'tent': o.rotation.z = p.rz + Math.sin(t * 2.2 + p.ph) * 0.35; o.rotation.x = p.rx + Math.cos(t * 1.7 + p.ph) * 0.25; break;
        case 'head': o.rotation.x = p.rx + Math.sin(t * 1.1 + p.ph) * 0.04 + atk * 0.4; break;
        case 'body': o.position.y = p.px + (flying ? Math.sin(t * 2.2) * 0.12 : Math.abs(Math.sin(w)) * 0.05 * s + Math.sin(t * 1.8) * 0.006); if (aq) o.rotation.y = Math.sin(t * 5 + p.ph) * 0.15 * (0.3 + s); o.rotation.x = p.rx + atk * -0.25; break;
      }
    }
    /* hit flash, death fall */
    this.root.rotation.z = this.dead * (Math.PI / 2) * (this.deadSide || 1); this.root.position.y = this.dead * (this.entry.h * 0.12);
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 4); this.setEmissive(this.flash); }
  }
  attack() { this.attackT = 1; }
  hit() { this.flash = 1; this.setEmissive(1); }
  /* tint every material red for a moment (materials are cloned the first time so other copies are not affected) */
  setEmissive(k) {
    if (!this.owned) { this.owned = true; this.root.traverse((o) => { if (o.isMesh && !o.userData.anime) o.material = o.material.clone(); }); }
    this.root.traverse((o) => { if (o.isMesh && o.material.emissive) { if (!o.material.userData.e0) o.material.userData.e0 = o.material.emissive.clone(); o.material.emissive.copy(o.material.userData.e0).lerp(new THREE.Color(0xff2a2a), k); } });
  }
  dispose() { /* geometry and materials are shared with the cache; nothing to free per clone except cloned materials */ if (this.owned) this.root.traverse((o) => { if (o.isMesh) o.material.dispose(); }); }
}

/* Download (once) and clone a creature by catalog id. Resolves to a Creature. */
export async function loadCreature(id) {
  await loadCatalog(); if (isRealId(id)) return loadRealCreature(id); const e = Catalog.byId.get(id); if (!e) throw new Error('unknown creature ' + id);
  const scene = await loadScene(e); const c = new Creature(e, skClone(scene));
  /* humanoids get the anime cel-shaded look unless the player switched it off (localStorage cr_anime = 0) */
  let off = false; try { off = localStorage.getItem('cr_anime') === '0'; } catch (_) { /* ignore */ }
  return e.g === 'human' && !off ? animeify(c, id) : c;
}

/* ---- picking creatures for the world ---- */
export const HUMANS = () => Catalog.list.filter((c) => c.g === 'human');
const seedPick = (arr, k) => arr[Math.abs(k) % arr.length];

/* Which human models suit a village? Era by village style: normal towns use Medieval + Caveman (ruins) + Modern for big cities. */
export function villagerFor(npc, village) {
  const subs = village && village.kind === 'ruin' ? ['Caveman'] : village && village.kind === 'city' ? ['Medieval', 'Medieval', 'Modern'] : ['Medieval', 'Caveman', 'Medieval'];
  const pool = Catalog.list.filter((c) => c.g === 'human' && subs.includes(c.sub) && c.h < 2.1);
  return pool.length ? seedPick(pool, npc.id * 7919 + npc.look) : null;
}

/* Wild creatures for a biome. kind: 'animal' (peaceful) or 'monster' (hostile/territorial) */
const BIOME_MAP = { desert: ['Sunlit Desert'], savanna: ['Golden Plains'], grass: ['Golden Plains', 'Village & Farmlands'], forest: ['Ancient Forest'], rainforest: ['Ancient Forest', 'Emerald Swamp'], rock: ['Crystal Caverns', 'Sky Isles', 'Ruined Citadel'], snow: ['Frost Tundra', 'Frozen Fjord'], volcanic: ['Volcanic Peaks'], beach: ['Coastal Shallows', 'Golden Plains'] };
export function wildFor(biome, kind, k) {
  const names = BIOME_MAP[biome] || ['Golden Plains'];
  const pool = Catalog.list.filter((c) => (kind === 'animal' ? c.g === 'animal' : c.g === 'monster') && c.plan !== 'aquatic' && c.plan !== 'flying' && c.b.some((b) => names.includes(b)) && c.h < 3.6);
  return pool.length ? seedPick(pool, k) : null;
}
