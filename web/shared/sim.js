/*
 * shared/sim.js - the NPC "brain" and the village economy
 * --------------------------------------------------------
 * WHY this file exists:
 *   You asked for NPCs that think on their own: go to work like 1800s villagers,
 *   gather crystals, chop wood, mine stone, farm, build and improve their town.
 *   This file is that brain. It runs on the SERVER in multiplayer, or inside the
 *   game itself when you play offline. No internet AI service is needed.
 *
 * HOW it works (Utility AI, from the repo's ai-behavior-trees-utility-ai skill):
 *   Every NPC re-thinks a few times per second. For each possible action it computes
 *   a score between 0 and 1 from simple facts (time of day, tiredness, hunger,
 *   what the village is short of) and picks the best score. A small "inertia" bonus
 *   keeps it from flip-flopping. Then the chosen action runs as small steps:
 *   walk -> work -> carry -> deposit.
 *
 *   Performance trick: only villages near a player are simulated one NPC at a time.
 *   Far away villages use a cheap "abstract" tick that just adds resources and lets
 *   builders finish projects, so the whole world keeps growing.
 *
 *   Builders pick a project (house, well, shop, church ...) when the village has the
 *   resources, reserve a free spot, then walk there and raise the building. The
 *   buildings list changes, an event is emitted and the renderer shows it growing.
 *
 * HOW TO IMPROVE:
 *   - Replace chooseProject() with a learned planner or an LLM call for richer "thinking".
 *   - Add real pathfinding (A* on a coarse grid) so NPCs walk around lakes and cliffs.
 *   - Add trading between villages and caravans on roads.
 */

import { makeRng } from './util.js';
import { DAY_LENGTH_SEC, ELEMENTS } from './constants.js';
import { proposeBuilding, pointInBuilding, obbOverlap } from './layout.js';

const WALK = 1.45;                 // metres per second (a brisk 1800s walk)
export const NPC_STATE = { idle: 0, walk: 1, work: 2, sleep: 3, eat: 4, talk: 5, build: 6 };

/* What does each project cost and how long does it take to build (seconds)? */
const COSTS = {
  house:     { cost: { wood: 25, stone: 10 }, time: 70 },
  rowhouse:  { cost: { wood: 35, stone: 30 }, time: 110 },
  well:      { cost: { wood: 10, stone: 25 }, time: 40 },
  shop:      { cost: { wood: 35, stone: 20 }, time: 90 },
  tavern:    { cost: { wood: 45, stone: 25 }, time: 110 },
  church:    { cost: { wood: 60, stone: 80 }, time: 200 },
  windmill:  { cost: { wood: 60, stone: 20 }, time: 140 },
  warehouse: { cost: { wood: 50, stone: 30 }, time: 120 },
  barn:      { cost: { wood: 30, stone: 0 },  time: 60 },
  farmhouse: { cost: { wood: 30, stone: 10 }, time: 80 },
  factory:   { cost: { wood: 60, stone: 60 }, time: 180 },
};
const HOUSING = { house: 3, rowhouse: 5, farmhouse: 4 };

export class Sim {
  constructor(state, emit = () => {}) {
    this.s = state;
    this.emit = emit;
    this.reserved = new Map();        // crystalId -> npcId (so two NPCs do not chase the same crystal)
    this.cleanT = 0;
  }

  /* focus = array of {x,z} positions of players. Villages within 2600 m run the detailed sim. */
  step(dt, focus) {
    const s = this.s;
    s.clock += dt;
    this.cleanT += dt;
    if (this.cleanT > 60) { this.cleanT = 0; for (const [k, t] of s.collected) if (t <= s.clock) s.collected.delete(k); }
    for (const v of s.villages) {
      if (v.kind === 'ruin') continue;
      let active = false;
      for (const f of focus) if (Math.hypot(f.x - v.x, f.z - v.z) < 2600) { active = true; break; }
      v.active = active;
      this.growth(v, dt);
      if (active) {
        for (const id of v.npcIds) { const n = s.npcs.get(id); if (n) this.updateNpc(n, v, dt); }
      } else {
        v.abstractT += dt;
        if (v.abstractT >= 5) { this.abstractTick(v, v.abstractT); v.abstractT = 0; }
        for (const id of v.npcIds) { const n = s.npcs.get(id); if (n) n.hidden = true; }
      }
    }
  }

  /* ---------------- population growth ---------------- */
  growth(v, dt) {
    v.growT += dt;
    if (v.growT < 300) return;
    v.growT = 0;
    const cap = this.housingCap(v);
    const pop = v.npcIds.length;
    if (pop < cap && v.stock.food > pop * 4 && pop < (v.kind === 'city' ? 60 : 24)) {
      const counts = {};
      for (const id of v.npcIds) { const n = this.s.npcs.get(id); counts[n.role] = (counts[n.role] || 0) + 1; }
      const want = ['farmer', 'woodcutter', 'miner', 'builder', 'gatherer', 'merchant', 'guard'].sort((a, b) => (counts[a] || 0) - (counts[b] || 0))[0];
      const homes = v.buildings.filter((b) => HOUSING[b.type] && b.progress >= 1);
      const npc = this.s.addNpc(v, want, homes[pop % Math.max(1, homes.length)]);
      this.emit('npc', { id: npc.id, v: v.id });
    }
  }
  housingCap(v) { let c = 0; for (const b of v.buildings) if (b.progress >= 1 && HOUSING[b.type]) c += HOUSING[b.type]; return c; }

  /* ---------------- far-away villages: cheap economy ---------------- */
  abstractTick(v, dt) {
    const s = this.s, st = v.stock;
    const hour = s.hour();
    const dayF = hour > 6 && hour < 19 ? 1 : 0.15;
    const counts = {};
    for (const id of v.npcIds) { const n = s.npcs.get(id); if (n) counts[n.role] = (counts[n.role] || 0) + 1; }
    st.wood += (counts.woodcutter || 0) * 0.04 * dt * dayF;
    st.stone += (counts.miner || 0) * 0.035 * dt * dayF;
    st.food += (counts.farmer || 0) * 0.06 * dt * dayF;
    st.food = Math.max(0, st.food - v.npcIds.length * 0.003 * dt);
    const g = (counts.gatherer || 0) * 0.008 * dt * dayF;
    if (g > 0) { const el = this.regionElement(v); st.crystal[el] = (st.crystal[el] || 0) + g; st.coins += g * ELEMENTS[el].price * 0.5; }
    /* builders advance the current project, or start one */
    if (!v.project) this.startProject(v);
    const p = v.project && v.buildings.find((b) => b.id === v.project);
    if (p && (counts.builder || 0) > 0) {
      p.progress = Math.min(1, p.progress + (dt * (counts.builder || 1)) / COSTS[p.type].time);
      if (p.progress >= 1) this.finishProject(v, p);
    }
  }
  regionElement(v) {
    const b = this.s.world.biomeAt(v.x, v.z);
    return ['nature', 'earth', 'wind'][(b + v.seed) % 3];
  }

  /* ---------------- projects (what should the village build next?) ---------------- */
  chooseProject(v) {
    const c = {};
    for (const b of v.buildings) c[b.type] = (c[b.type] || 0) + 1;
    const city = v.kind === 'city';
    const pop = v.npcIds.length, cap = this.housingCap(v);
    if (!c.well) return 'well';
    if (pop >= cap - 1) return city && Math.random() < 0.5 ? 'rowhouse' : 'house';
    if ((c.shop || 0) < (city ? 3 : 1) + Math.floor(v.level / 3)) return 'shop';
    if (!c.tavern) return 'tavern';
    if (!c.church && v.level >= 2) return 'church';
    if (!c.windmill && v.level >= 2) return 'windmill';
    if (city && (c.warehouse || 0) < 2) return 'warehouse';
    if (city && (c.factory || 0) < 2 && v.level >= 3) return 'factory';
    /* rich towns keep expanding (up to a size limit) */
    const total = v.buildings.length;
    if (total < (city ? 380 : 90) && v.stock.wood > 120 && v.stock.stone > 70) {
      const p = Math.random();
      return city ? (p < 0.5 ? 'rowhouse' : p < 0.8 ? 'house' : 'shop') : (p < 0.7 ? 'house' : p < 0.85 ? 'barn' : 'farmhouse');
    }
    return null;
  }
  startProject(v) {
    if (v.project) return false;
    const type = this.chooseProject(v);
    if (!type) return false;
    const def = COSTS[type];
    if (v.stock.wood < def.cost.wood || v.stock.stone < def.cost.stone) return false;
    const rng = makeRng(v.seed ^ (v.nextB * 7919));
    const spot = proposeBuilding(this.s.world, v, v.buildings, type, rng);
    if (!spot) return false;
    v.stock.wood -= def.cost.wood; v.stock.stone -= def.cost.stone;
    spot.id = `${v.id}_n${v.nextB++}`;
    spot.progress = 0.02;
    v.buildings.push(spot);
    v.project = spot.id;
    v.ver++;
    this.emit('build', { v: v.id, b: spot, started: true });
    return true;
  }
  finishProject(v, b) {
    b.progress = 1;
    v.project = null;
    v.ver++;
    const lvlUp = this.s.recomputeLevel(v);
    this.emit('build', { v: v.id, b, done: true, levelUp: lvlUp });
  }

  /* ---------------- single NPC thinking ---------------- */
  /* ---------------- reactions: what villagers do when something bad happens ----------------
     hurtNpc(): a spell, sword or fire hits a villager -> they shout, lose health, and either RUN AWAY (most people)
                or FIGHT BACK / call for help (guards). If health reaches 0 they fall; they return after 2 minutes.
     scareNpc(): a blast or monster nearby -> villagers run away from that spot for a few seconds.
     updateReaction(): runs inside updateNpc and overrides the normal job while someone is afraid. */
  hurtNpc(n, dmg, fx, fz) {
    if (n.dead) return false;
    n.hp = (n.hp ?? 40) - dmg; this.say(n, n.role === 'guard' ? ['Take that!', 'You will pay for this!', 'To arms!'] : ['Ouch!', 'Stop that!', 'Why?!', 'Help! Guards!', 'Aaah!']);
    n.threat = { x: fx, z: fz }; n.fear = n.role === 'guard' ? 0 : 9; n.fight = n.role === 'guard' ? 12 : 0; n.act = null; this.releaseReservation(n);
    if (n.hp <= 0) { n.dead = true; n.deadT = 120; n.fear = 0; n.fight = 0; return true; }
    /* neighbours see it: nearby villagers get scared too, guards rush in */
    const v = this.s.villageById.get(n.v);
    if (v) for (const id of v.npcIds) { const o = this.s.npcs.get(id); if (!o || o === n || o.dead) continue; if (Math.hypot(o.x - n.x, o.z - n.z) < 40) { if (o.role === 'guard') { o.fight = 14; o.threat = { x: fx, z: fz }; o.act = null; this.say(o, ['Halt!', 'Protect the village!']); } else { o.fear = Math.max(o.fear || 0, 6); o.threat = { x: fx, z: fz }; o.act = null; this.say(o, ['Run!', 'Something is attacking!', 'Save yourselves!']); } } }
    return false;
  }
  scareNpc(n, fx, fz, secs = 6) { if (n.dead) return; if (n.role === 'guard') { n.fight = secs; n.threat = { x: fx, z: fz }; return; } n.fear = Math.max(n.fear || 0, secs); n.threat = { x: fx, z: fz }; if (n.act) { n.act = null; this.releaseReservation(n); } if (!(n.sayT > 0)) this.say(n, ['Aaah!', 'What was that?!', 'Run!', 'Not my house!', 'Help!']); }
  say(n, lines) { n.say = lines[Math.floor(Math.random() * lines.length)]; n.sayT = 3.2; }
  updateReaction(n, dt) {
    if (n.sayT > 0) n.sayT -= dt;
    if (n.dead) { n.deadT -= dt; if (n.deadT <= 0) { n.dead = false; n.hp = 40; n.energy = 0.6; } return true; }
    if (n.fear > 0 || n.fight > 0) {
      const t = n.threat || { x: n.x, z: n.z }, dx = n.x - t.x, dz = n.z - t.z, d = Math.hypot(dx, dz) || 1, w = this.s.world;
      const flee = n.fear > 0, sp = flee ? 5.4 : 4.6, sgn = flee ? 1 : -1;
      if (flee || d > 3) { const nx = n.x + (dx / d) * sgn * sp * dt, nz = n.z + (dz / d) * sgn * sp * dt; if (this.walkable(nx, nz)) { n.x = nx; n.z = nz; n.y = w.height(nx, nz); } }
      n.rot = Math.atan2(dx * sgn, dz * sgn); n.react = flee ? 'flee' : 'fight';
      if (flee) n.fear -= dt; else n.fight -= dt;
      return true;
    }
    n.react = null; return false;
  }
  updateNpc(n, v, dt) {
    const s = this.s;
    if (this.updateReaction(n, dt)) return;
    n.energy = Math.max(0, n.energy - dt / (DAY_LENGTH_SEC * 0.8));
    n.hunger = Math.min(1, n.hunger + dt / (DAY_LENGTH_SEC * 0.45));
    n.think -= dt;
    if (!n.act || n.act.done) {
      if (n.think <= 0) { this.decide(n, v); n.think = 0.8 + Math.random() * 0.8; }
      else return;
    } else if (n.think <= 0) {
      /* occasionally re-evaluate to allow pre-emption (night falls, starving...) */
      n.think = 3;
      const prev = n.act.type;
      const best = this.bestAction(n, v);
      if (best !== prev && (best === 'sleep' || best === 'eat') && prev !== 'sleep' && prev !== 'eat') { this.releaseReservation(n); this.startAct(n, v, best); }
    }
    if (n.act) this.runAct(n, v, dt);
  }

  hours() { return this.s.hour(); }

  /* Utility scores: each action gets 0..1 from simple facts. */
  bestAction(n, v) {
    const h = this.hours();
    const night = h >= 21.5 || h < 5.5;
    const day = h >= 6 && h < 18.5;
    const evening = h >= 18.5 && h < 21.5;
    const sc = { sleep: 0, eat: 0, work: 0, talk: 0, wander: 0.08 };
    sc.sleep = night ? 0.95 : (1 - n.energy) * 0.55;
    sc.eat = n.hunger > 0.65 ? 0.6 + n.hunger * 0.35 : 0;
    const need = this.roleNeed(n, v);
    sc.work = (day ? 0.72 : evening ? 0.3 : 0) * (0.65 + 0.35 * need);
    sc.talk = evening ? 0.62 : day ? 0.12 : 0;
    if (n.role === 'guard') sc.work = day || night ? 0.7 : 0.4;       // guards patrol day and night
    if (n.role === 'guard' && night) sc.sleep = 0.4;
    if (n.act && !n.act.done) sc[n.act.type === 'work' ? 'work' : n.act.type] = (sc[n.act.type === 'work' ? 'work' : n.act.type] || 0) + 0.08; // inertia
    let best = 'wander', bs = -1;
    for (const k in sc) if (sc[k] > bs) { bs = sc[k]; best = k; }
    return best;
  }
  /* How much does the village need what this role produces? (0..1) */
  roleNeed(n, v) {
    const st = v.stock;
    switch (n.role) {
      case 'woodcutter': return 1 - Math.min(1, st.wood / 250);
      case 'miner': return 1 - Math.min(1, st.stone / 200);
      case 'farmer': return 1 - Math.min(1, st.food / (v.npcIds.length * 8 + 20));
      case 'gatherer': return 0.6;
      case 'builder': return v.project ? 1 : 0.5;
      default: return 0.5;
    }
  }
  decide(n, v) {
    const best = this.bestAction(n, v);
    if (n.act && !n.act.done && n.act.type === best) return;
    this.releaseReservation(n);
    this.startAct(n, v, best);
  }

  startAct(n, v, kind) {
    const s = this.s;
    n.hidden = false;
    if (kind === 'sleep') {
      const h = s.villageById && v.buildings.find((b) => b.id === n.home) || v.buildings[0];
      n.act = { type: 'sleep', phase: 'go', t: 0, tx: this.doorX(h), tz: this.doorZ(h) };
    } else if (kind === 'eat') {
      const tav = v.buildings.find((b) => b.type === 'tavern' && b.progress >= 1) || v.buildings.find((b) => b.id === n.home) || v.buildings[0];
      n.act = { type: 'eat', phase: 'go', t: 0, tx: this.doorX(tav), tz: this.doorZ(tav) };
    } else if (kind === 'talk') {
      const a = Math.random() * 6.28;
      n.act = { type: 'talk', phase: 'go', t: 0, dur: 20 + Math.random() * 40, tx: v.x + Math.cos(a) * 9, tz: v.z + Math.sin(a) * 9 };
    } else if (kind === 'work') {
      this.startWork(n, v);
    } else {
      const a = Math.random() * 6.28, r = 10 + Math.random() * v.radius * 0.8;
      n.act = { type: 'wander', phase: 'go', t: 0, tx: v.x + Math.cos(a) * r, tz: v.z + Math.sin(a) * r };
    }
  }

  startWork(n, v) {
    const world = this.s.world;
    const role = n.role;
    const ring = (rMin, rMax) => { const a = Math.random() * 6.28, r = rMin + Math.random() * (rMax - rMin); return [v.x + Math.cos(a) * r, v.z + Math.sin(a) * r]; };
    if (role === 'gatherer') {
      const c = this.pickCrystal(n, v);
      if (!c) { n.act = { type: 'wander', phase: 'go', t: 0, tx: v.x, tz: v.z }; return; }
      this.reserved.set(c.id, n.id);
      n.act = { type: 'work', job: 'crystal', phase: 'go', t: 0, tx: c.x, tz: c.z, crystal: c, dur: 2.5 };
    } else if (role === 'woodcutter' || (role === 'builder' && !v.project && v.stock.wood < 40)) {
      for (let k = 0; k < 8; k++) {
        const [x, z] = ring(v.radius * 1.3, v.radius * 3.2);
        if (this.walkable(x, z) && this.lineOk(v.x, v.z, x, z)) { n.act = { type: 'work', job: 'wood', phase: 'go', t: 0, tx: x, tz: z, dur: 5 }; return; }
      }
      n.act = { type: 'wander', phase: 'go', t: 0, tx: v.x, tz: v.z };
    } else if (role === 'miner') {
      for (let k = 0; k < 12; k++) {
        const [x, z] = ring(v.radius * 1.5, v.radius * 5);
        if (this.walkable(x, z) && this.lineOk(v.x, v.z, x, z) && world.slope(x, z) > 0.18) { n.act = { type: 'work', job: 'stone', phase: 'go', t: 0, tx: x, tz: z, dur: 6 }; return; }
      }
      const [x, z] = ring(v.radius * 1.4, v.radius * 2.5);
      n.act = { type: 'work', job: 'stone', phase: 'go', t: 0, tx: x, tz: z, dur: 6 };
    } else if (role === 'farmer') {
      const farm = v.buildings.find((b) => b.type === 'farmhouse' || b.type === 'barn') || v.buildings[0];
      const a = Math.random() * 6.28, r = 12 + Math.random() * 25;
      n.act = { type: 'work', job: 'farm', phase: 'go', t: 0, tx: farm.x + Math.cos(a) * r, tz: farm.z + Math.sin(a) * r, dur: 7 };
    } else if (role === 'builder') {
      if (!v.project) this.startProject(v);
      const p = v.project && v.buildings.find((b) => b.id === v.project);
      if (p) n.act = { type: 'work', job: 'build', phase: 'go', t: 0, tx: p.x + Math.sin(p.rot) * (p.d / 2 + 2), tz: p.z + Math.cos(p.rot) * (p.d / 2 + 2), bid: p.id };
      else { const [x, z] = ring(8, v.radius * 0.6); n.act = { type: 'wander', phase: 'go', t: 0, tx: x, tz: z }; }
    } else if (role === 'merchant') {
      const shop = v.buildings.find((b) => b.shop) || v.buildings[0];
      n.act = { type: 'work', job: 'shop', phase: 'go', t: 0, tx: this.doorX(shop), tz: this.doorZ(shop), dur: 40 + Math.random() * 30 };
    } else { /* guard patrols the ring */
      const a = Math.random() * 6.28, r = v.radius * 0.6;
      n.act = { type: 'work', job: 'patrol', phase: 'go', t: 0, tx: v.x + Math.cos(a) * r, tz: v.z + Math.sin(a) * r, dur: 1 };
    }
  }

  runAct(n, v, dt) {
    const a = n.act;
    if (a.done) return;
    a.t += dt;
    if (a.phase === 'go') {
      const r = this.walk(n, v, a.tx, a.tz, dt);
      if (r === 'blocked') { this.finishAct(n, true); return; }
      if (r === 'arrived') { a.phase = 'do'; a.t = 0; this.onArrive(n, v, a); }
    } else if (a.phase === 'do') {
      this.doWork(n, v, a, dt);
    } else if (a.phase === 'return') {
      const r = this.walk(n, v, v.x + (n.id % 7 - 3) * 2, v.z + (n.id % 5 - 2) * 2, dt);
      if (r !== 'moving') { this.deposit(n, v); this.finishAct(n, false); }
    }
  }
  onArrive(n, v, a) {
    if (a.type === 'sleep' || a.type === 'eat') n.hidden = true;
  }
  doWork(n, v, a, dt) {
    const world = this.s.world;
    switch (a.type) {
      case 'sleep': {
        const h = this.hours();
        n.energy = Math.min(1, n.energy + dt / (DAY_LENGTH_SEC * 0.25));
        if ((h > 5.5 && h < 21) || n.energy >= 1) { n.hidden = false; this.finishAct(n, false); }
        break;
      }
      case 'eat':
        if (a.t > 6) { n.hunger = Math.max(0, n.hunger - 0.8); if (v.stock.food > 0) v.stock.food -= 1; n.hidden = false; this.finishAct(n, false); }
        break;
      case 'talk': case 'wander':
        if (a.t > (a.dur || 4)) this.finishAct(n, false);
        break;
      case 'work':
        if (a.job === 'build') {
          const p = v.buildings.find((b) => b.id === a.bid);
          if (!p || p.progress >= 1) { this.finishAct(n, false); break; }
          p.progress = Math.min(1, p.progress + dt / COSTS[p.type].time);
          if (p.progress >= 1) this.finishProject(v, p);
          if (a.t > 30) this.finishAct(n, false);
        } else if (a.job === 'shop' || a.job === 'patrol') {
          if (a.t > (a.dur || 20)) this.finishAct(n, false);
        } else if (a.t >= a.dur) {
          /* the work is done: pick up the goods and walk home */
          if (a.job === 'crystal') {
            const c = a.crystal;
            if (this.s.collectCrystal(c.id, c.tier)) { this.emit('crystal', { id: c.id, by: n.name }); n.carry = { crystal: c.type }; }
            this.reserved.delete(c.id);
          } else if (a.job === 'wood') n.carry = { wood: 6 };
          else if (a.job === 'stone') n.carry = { stone: 5 };
          else if (a.job === 'farm') n.carry = { food: 8 };
          a.phase = 'return'; a.t = 0;
        }
        break;
    }
  }
  deposit(n, v) {
    const c = n.carry; if (!c) return;
    if (c.crystal) { v.stock.crystal[c.crystal] = (v.stock.crystal[c.crystal] || 0) + 1; v.stock.coins += ELEMENTS[c.crystal].price; }
    if (c.wood) v.stock.wood += c.wood;
    if (c.stone) v.stock.stone += c.stone;
    if (c.food) v.stock.food += c.food;
    n.carry = null;
  }
  finishAct(n, blocked) {
    if (n.act) this.releaseReservation(n);
    if (blocked) n.carry = null;
    if (n.act) n.act.done = true;
    n.think = blocked ? 2.5 : 0.3;
  }
  releaseReservation(n) {
    if (n.act && n.act.crystal) this.reserved.delete(n.act.crystal.id);
  }

  /* ---------------- movement ---------------- */
  walkable(x, z) {
    const w = this.s.world;
    const h = w.height(x, z);
    return h > 0.5 && !w.lakeAt(x, z) && w.slope(x, z) < 1.1;
  }
  lineOk(x0, z0, x1, z1) {
    const steps = Math.min(20, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 30));
    for (let i = 1; i <= steps; i++) { const t = i / steps; if (!this.walkable(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false; }
    return true;
  }
  doorX(b) { return b.x + Math.sin(b.rot) * (b.d / 2 + 1.6); }
  doorZ(b) { return b.z + Math.cos(b.rot) * (b.d / 2 + 1.6); }

  /* Walk one step towards (tx,tz). Returns 'moving' | 'arrived' | 'blocked'. */
  walk(n, v, tx, tz, dt) {
    const dx = tx - n.x, dz = tz - n.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.2) return 'arrived';
    const sp = WALK * (n.carry ? 0.85 : 1) * (n.act && n.act.type === 'wander' ? 0.7 : 1) * dt;
    let ux = dx / d, uz = dz / d;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const c = Math.cos(turn), s2 = Math.sin(turn);
      const vx = ux * c - uz * s2, vz = ux * s2 + uz * c;
      const nx = n.x + vx * sp, nz = n.z + vz * sp;
      if (this.blockedAt(v, nx, nz, n)) continue;
      n.x = nx; n.z = nz; n.rot = Math.atan2(vx, vz);
      n.y = this.s.world.height(nx, nz);
      n.act.stuck = 0;
      return 'moving';
    }
    n.act.stuck = (n.act.stuck || 0) + dt;
    return n.act.stuck > 3 ? 'blocked' : 'moving';
  }
  blockedAt(v, x, z, n) {
    const w = this.s.world;
    if (w.height(x, z) < 0.4 || w.lakeAt(x, z)) return true;
    if (Math.hypot(x - v.x, z - v.z) < v.radius * 1.6) {
      for (const b of v.buildings) {
        if (b.type === 'well') continue;
        if (Math.abs(b.x - x) > 20 || Math.abs(b.z - z) > 20) continue;
        /* a building's own door spot is never blocked so NPCs can step up to it */
        if (pointInBuilding(b, x, z, 0.4)) {
          const tx = n.act && n.act.tx, tz = n.act && n.act.tz;
          if (tx !== undefined && Math.hypot(x - tx, z - tz) < 3) continue;
          return true;
        }
      }
    }
    return false;
  }

  /* Pick the closest crystal in the village's neighbourhood that nobody else is going for. */
  pickCrystal(n, v) {
    const s = this.s;
    if (!v.crystalCache || s.clock - v.cacheAt > 300) {
      v.crystalCache = s.crystalsNear(v.x, v.z, 1100);
      v.cacheAt = s.clock;
    }
    let best = null, bd = 1e12;
    for (const c of v.crystalCache) {
      if (s.isCollected(c.id) || this.reserved.has(c.id)) continue;
      const d = (c.x - n.x) ** 2 + (c.z - n.z) ** 2;
      if (d < bd && this.walkable(c.x, c.z) && this.lineOk(v.x, v.z, c.x, c.z)) { bd = d; best = c; }
    }
    return best;
  }
}

export { COSTS, HOUSING, obbOverlap };
