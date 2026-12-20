/*
 * shared/state.js - everything that can CHANGE in the world (and must be saved/synced)
 * ------------------------------------------------------------------------------------
 * WHY this file exists:
 *   world.js answers "what does the land look like?" (never changes for a seed).
 *   This file holds what DOES change: which crystals were picked up, what players
 *   crafted, how the villages grew, where the NPCs are, and what time it is.
 *   The server owns one GameState for everybody; offline play owns one locally.
 *
 * HOW it works:
 *   - collected: a Map crystalId -> time when it grows back.
 *   - placed:    crafted objects (trees, ponds, fire...) players created.
 *   - villages:  each settlement's buildings, stock (wood/stone/food/crystals), level.
 *   - npcs:      a Map of villagers. Their brains live in sim.js.
 *   - toJSON()/fromJSON(): used by the save system (local storage) and the server file.
 *
 * HOW TO IMPROVE:
 *   - Compress saves (only store the difference from the generated layout).
 *   - Give each player their own inventory on the server (right now it is client-side).
 */

import { World } from './worldgen.js';
import { layoutSettlement } from './layout.js';
import { makeRng, hashString } from './util.js';
import { DAY_LENGTH_SEC } from './constants.js';

export const CRYSTAL_RESPAWN = 900;     // seconds until a picked crystal grows back
const FIRST = ['Tom', 'Will', 'Edmund', 'Silas', 'Alfred', 'Jasper', 'Hugh', 'Walter', 'Ned', 'Oswin', 'Mary', 'Annie', 'Edith', 'Clara', 'Ruth', 'Nell', 'Agnes', 'Lottie', 'Hettie', 'Ivy'];
const LAST = ['Carter', 'Miller', 'Thatcher', 'Cooper', 'Fletcher', 'Hobbs', 'Marsh', 'Baxter', 'Wright', 'Ashby', 'Penn', 'Holloway', 'Garrick', 'Dunn', 'Pike', 'Rowe'];

export class GameState {
  constructor(seed = 1337) {
    this.seed = seed;
    this.world = new World(seed);
    this.clock = DAY_LENGTH_SEC * 0.3;           // game seconds since start (starts in the morning)
    this.collected = new Map();
    this.placed = [];
    this.villages = [];
    this.villageById = new Map();
    this.npcs = new Map();
    this.nextNpcId = 1;
    this.nextPlacedId = 1;
    this._initVillages();
  }

  hour() { return ((this.clock / DAY_LENGTH_SEC) * 24) % 24; }

  /* ---------- villages ---------- */
  _initVillages() {
    for (const s of this.world.settlements) {
      const lay = layoutSettlement(this.world, s);
      const v = {
        ...s,
        level: 1,
        buildings: lay.buildings,
        roads: lay.roads,
        props: lay.props,
        stock: { wood: s.kind === 'ruin' ? 0 : 90, stone: s.kind === 'ruin' ? 0 : 60, food: s.kind === 'ruin' ? 0 : 70, coins: 40, crystal: {} },
        ver: 1, nextB: 1000, project: null, npcIds: [], crystalCache: null, cacheAt: -1e9, abstractT: 0, growT: 0,
      };
      this.villages.push(v);
      this.villageById.set(v.id, v);
      this._populate(v);
      this.recomputeLevel(v);
    }
  }

  _populate(v) {
    const rng = makeRng(v.seed ^ 0x9e37);
    const n = v.kind === 'city' ? 22 : v.kind === 'village' ? 8 : 1;
    const homes = v.buildings.filter((b) => ['house', 'rowhouse', 'farmhouse'].includes(b.type));
    const plan = v.kind === 'ruin' ? ['merchant'] : v.kind === 'city'
      ? ['gatherer', 'gatherer', 'gatherer', 'woodcutter', 'woodcutter', 'miner', 'miner', 'farmer', 'farmer', 'farmer', 'builder', 'builder', 'builder', 'merchant', 'merchant', 'merchant', 'guard', 'guard', 'guard', 'gatherer', 'woodcutter', 'farmer']
      : ['gatherer', 'woodcutter', 'miner', 'farmer', 'farmer', 'builder', 'merchant', 'guard'];
    for (let i = 0; i < n; i++) this.addNpc(v, plan[i % plan.length], homes[i % Math.max(1, homes.length)], rng);
  }

  addNpc(v, role, home, rng = Math.random) {
    const id = this.nextNpcId++;
    const a = rng() * Math.PI * 2, r = 4 + rng() * 12;
    const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
    const npc = {
      id, v: v.id, name: FIRST[Math.floor(rng() * FIRST.length)] + ' ' + LAST[Math.floor(rng() * LAST.length)],
      role, home: home ? home.id : null, x, z, y: this.world.height(x, z), rot: rng() * 6.28,
      energy: 0.6 + rng() * 0.4, hunger: rng() * 0.4, act: null, carry: null, hidden: false, think: rng() * 2, look: Math.floor(rng() * 6),
    };
    this.npcs.set(id, npc);
    v.npcIds.push(id);
    return npc;
  }

  recomputeLevel(v) {
    const done = v.buildings.filter((b) => b.progress >= 1 && b.type !== 'column' && b.type !== 'ruinwall').length;
    const lvl = Math.max(1, Math.floor(done / (v.kind === 'city' ? 18 : 8)) + 1);
    const changed = lvl !== v.level;
    v.level = lvl;
    return changed;
  }

  /* ---------- crystals ---------- */
  isCollected(id) {
    const t = this.collected.get(id);
    if (t === undefined) return false;
    if (t <= this.clock) { this.collected.delete(id); return false; }
    return true;
  }
  collectCrystal(id, tier = 0) {
    if (this.isCollected(id)) return false;
    this.collected.set(id, this.clock + CRYSTAL_RESPAWN * (tier ? 2 : 1));
    return true;
  }
  /* All crystals in a rectangle of cells that are still on the ground. */
  crystalsNear(x, z, radius) {
    const CELL = 100, out = [];
    const c0x = Math.floor((x - radius) / CELL), c1x = Math.floor((x + radius) / CELL);
    const c0z = Math.floor((z - radius) / CELL), c1z = Math.floor((z + radius) / CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      for (const c of this.world.crystalsInCell(cx, cz)) if (!this.isCollected(c.id)) out.push(c);
    }
    return out;
  }

  /* ---------- caves: the natural ones plus any a player carved with an earth crystal ---------- */
  allCaves() {
    const list = this.world.caves.slice();
    for (const o of this.placed) if (o.shape === 'Carve Cave Door') list.push({ id: 'pc_' + o.id, name: 'Carved Cave', x: o.x, z: o.z, y: o.y, dir: Math.PI / 2 - o.rot, seed: hashString(o.id) >>> 0, range: 'carved' });
    return list;
  }

  /* ---------- crafted objects ---------- */
  addPlaced(o) {
    o.id = o.id || 'p' + this.nextPlacedId++;
    this.placed.push(o);
    if (this.placed.length > 1200) this.placed.shift();
    return o;
  }

  /* ---------- save / load ---------- */
  toJSON() {
    const now = this.clock;
    return {
      v: 1, seed: this.seed, clock: this.clock, nextNpcId: this.nextNpcId, nextPlacedId: this.nextPlacedId,
      collected: [...this.collected.entries()].filter(([, t]) => t > now),
      placed: this.placed, edits: this.world.edits,
      /* only buildings the NPCs added are saved ('_n' in the id); the starting layout is rebuilt from the seed */
      villages: this.villages.map((v) => ({ id: v.id, level: v.level, stock: v.stock, buildings: v.buildings.filter((b) => b.id.includes('_n')), project: v.project, nextB: v.nextB, ver: v.ver, npcIds: v.npcIds })),
      npcs: [...this.npcs.values()].map((n) => ({ ...n, act: null, x: +n.x.toFixed(1), z: +n.z.toFixed(1), y: +n.y.toFixed(1), rot: +n.rot.toFixed(2), energy: +n.energy.toFixed(2), hunger: +n.hunger.toFixed(2) })),
    };
  }
  loadJSON(d) {
    this.clock = d.clock; this.nextNpcId = d.nextNpcId; this.nextPlacedId = d.nextPlacedId;
    this.collected = new Map(d.collected);
    this.placed = d.placed || [];
    this.world.edits.length = 0;
    for (const e of d.edits || []) this.world.addEdit(e);
    for (const sv of d.villages) {
      const v = this.villageById.get(sv.id);
      if (!v) continue;
      Object.assign(v, { level: sv.level, stock: sv.stock, buildings: v.buildings.filter((b) => !b.id.includes('_n')).concat(sv.buildings), project: sv.project, nextB: sv.nextB, ver: sv.ver + 1, npcIds: sv.npcIds });
    }
    this.npcs = new Map(d.npcs.map((n) => [n.id, n]));
  }
}

export { hashString };
