/*
 * web/js/life.js - living creatures: villagers as 3D-PACK models, wild animals and hostile monsters
 * ----------------------------------------------------------------------------------------
 * WHY: the world should feel alive: people who talk and run from danger, animals that wander and flee,
 *      predators that hunt you, monsters at night - all reacting to your sword, spells and dragons.
 * HOW:
 *   VILLAGERS: the sim (shared/sim.js) owns each villager's brain. Here, villagers within 55 m of you are
 *     "upgraded" from the cheap instanced boxes to a real 3D-PACK person (max 28 at once). Their position,
 *     facing, walking and speech come from the sim. When hurt, the sim makes them flee (guards fight).
 *   WILDLIFE: a spawner keeps a handful of creatures in a ring 40-150 m around you, chosen from the
 *     3D-PACK catalog by BIOME (desert animals in the desert, frost monsters on snow...):
 *       peaceful animals: wander, graze, run away when hurt or when a blast goes off nearby
 *       monsters (hostile/territorial): see you at 12-28 m -> chase -> bite. More at night. They never
 *                enter a village's safe zone, and guards fight them.
 *   Each wild creature has health, a health bar when hurt, a death animation, and loot (coins, sometimes a crystal).
 *   strike() = sword hit in a cone, blast() = area damage (spells, fire breath, explosions).
 * RULES OF THUMB: everything here is client-side and for the local player (offline or online); the villagers' state
 *   is the shared sim, so online servers keep their own villagers unharmed (see ROADMAP).
 * IMPROVE: flocks and herds, predators hunting prey, flying and swimming wildlife, monster nests/dens,
 *   boss fights (castle boss), taming and riding horses.
 */
import * as THREE from 'three';
import { clamp, hash2 } from '../shared/util.js';
import { BIOME_NAMES, ELEMENT_IDS } from '../shared/constants.js';
import { loadCatalog, Catalog, loadCreature, villagerFor, wildFor } from './creatures.js';

const MAX_NPC_ACTORS = 28, NPC_RANGE = 55, WILD_MIN = 40, WILD_MAX = 150, WILD_DESPAWN = 190;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LINES = { guard: ['Move along, citizen.', 'Keep the peace.', 'All quiet tonight.'], farmer: ['Fine crops this year.', 'Rain would be nice.'], woodcutter: ['Timber!', 'More wood for the houses.'], miner: ['Found some stone.', 'Dusty work.'], builder: ['We are expanding!', 'Another house soon.'], merchant: ['Crystals for coins!', 'Best prices in town.'], gatherer: ['Crystals everywhere.', 'Nice day for a walk.'] };

/* ---- little helper textures: speech bubble and health bar ---- */
const bubbleCache = new Map();
function bubble(text) {
  if (bubbleCache.has(text)) return bubbleCache.get(text);
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,.93)'; x.strokeStyle = '#333'; x.lineWidth = 3; x.beginPath(); x.roundRect(4, 4, 248, 48, 12); x.fill(); x.stroke();
  x.fillStyle = '#222'; x.font = 'bold 22px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 28, 236);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; bubbleCache.set(text, t); return t;
}
function makeSprite(tex, w, h) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false })); s.scale.set(w, h, 1); s.renderOrder = 20; return s; }
function makeBar() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8; const t = new THREE.CanvasTexture(c); const s = makeSprite(t, 1.4, 0.18); s.userData.c = c; s.userData.t = t; s.visible = false; return s;
}
function drawBar(s, k, col) { const c = s.userData.c, x = c.getContext('2d'); x.clearRect(0, 0, 64, 8); x.fillStyle = '#000a'; x.fillRect(0, 0, 64, 8); x.fillStyle = col; x.fillRect(1, 1, 62 * clamp(k, 0, 1), 6); s.userData.t.needsUpdate = true; s.visible = k < 1 && k > 0; }

export class Life {
  constructor(game) { this.g = game; this.actors = new Map(); this.wild = []; this.spawnT = 2; this.pending = new Set(); }

  attach(W) {
    this.W = W; this.actors.clear(); this.wild.length = 0; this.group = new THREE.Group(); W.scene.add(this.group); loadCatalog();
  }
  detach() { for (const a of this.actors.values()) this.dropActor(a); for (const w of [...this.wild]) this.removeWild(w); if (this.group) this.W.scene.remove(this.group); this.group = null; }

  /* ---------------- villagers ---------------- */
  /* list = the visible NPC data from main.js. Returns the same list WITHOUT the ones drawn as real models. */
  updateNpcs(list, dt, camPos) {
    const g = this.g, st = g.w.state, w = g.w.world, taken = new Set([g.player.avatar.packId]); for (const r of g.remote.values()) taken.add(r.av && r.av.packId);
    const near = [];
    for (const o of list) { const d = Math.hypot(o.x - camPos.x, o.z - camPos.z); if (d < NPC_RANGE) near.push([d, o]); }
    near.sort((a, b) => a[0] - b[0]);
    const keep = new Set(), rest = [];
    for (let i = 0; i < near.length; i++) {
      const o = near[i][1], n = st.npcs.get(o.id); if (!n || i >= MAX_NPC_ACTORS) continue; keep.add(o.id);
      let a = this.actors.get(o.id);
      if (!a && !this.pending.has(o.id) && Catalog.list.length) {
        const e = villagerFor(n, st.villageById.get(n.v)); if (e && !taken.has(e.id)) {
          this.pending.add(o.id);
          loadCreature(e.id).then((c) => { this.pending.delete(o.id); if (!this.group) return; const a2 = { id: o.id, c, speech: null, said: null, y: w.height(o.x, o.z) }; c.obj.position.set(o.x, a2.y, o.z); this.group.add(c.obj); this.actors.set(o.id, a2); }).catch(() => this.pending.delete(o.id));
        }
      }
      if (a) this.stepNpcActor(a, o, n, dt, near[i][0]);
    }
    for (const [id, a] of [...this.actors]) if (!keep.has(id)) { this.dropActor(a); this.actors.delete(id); }
    return list.filter((o) => !this.actors.has(o.id));
  }
  stepNpcActor(a, o, n, dt, dist) {
    const w = this.g.w.world, c = a.c, ground = w.height(o.x, o.z);
    a.y += (ground - a.y) * Math.min(1, dt * 12); c.obj.position.set(o.x, a.y, o.z); c.obj.rotation.y = o.rot;
    c.deadSide = 1;
    const sp = n.react === 'flee' ? 1 : n.react === 'fight' ? 0.7 : o.st === 1 ? 0.4 : 0;
    c.animate(dt, sp, n.dead ? 'dead' : 'move');
    /* working: lean and swing arm like hammering */
    if (!n.dead && o.st === 2 && c.attackT <= 0 && Math.random() < dt * 0.8) c.attack();
    /* chatter and speech bubbles */
    if (!n.say && !n.dead && dist < 9 && Math.random() < dt * 0.04) { const L = LINES[n.role] || LINES.gatherer; this.g.w.sim.say(n, L); }
    const text = n.sayT > 0 && dist > 2.5 ? n.say : null;          // no bubble right in the camera's face
    if (text !== a.said) {
      a.said = text; if (a.speech) { c.obj.remove(a.speech); a.speech.material.dispose(); a.speech = null; }
      if (text) { a.speech = makeSprite(bubble(text), 2.4, 0.6); a.speech.position.y = c.height + 0.7; c.obj.add(a.speech); }
    }
  }
  dropActor(a) { if (a.c && a.c.obj.parent) a.c.obj.parent.remove(a.c.obj); if (a.c) a.c.dispose(); }

  /* ---------------- wildlife ---------------- */
  spawnOne() {
    const g = this.g, w = g.w.world, p = g.player.pos, st = g.w.state;
    const ang = Math.random() * 6.283, r = WILD_MIN + Math.random() * (WILD_MAX - WILD_MIN), x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
    const h = w.height(x, z); if (h < 0.6 || w.lakeAt(x, z)) return;
    const biome = BIOME_NAMES[w.biomeAt(x, z, h)]; if (biome === 'sea' || biome === 'lake' || biome === 'saltlake') return;
    for (const v of st.villages) if (Math.hypot(v.x - x, v.z - z) < v.radius + 90) return;          // keep villages calm and safe
    const hour = ((st.clock / 960) % 1) * 24, night = hour < 5.5 || hour > 19.5;
    const nm = this.wild.filter((e) => e.kind === 'monster').length, na = this.wild.length - nm;
    const wantMonster = nm < (night ? 9 : 3) && Math.random() < (night ? 0.55 : 0.25);
    if (!wantMonster && na >= 16) return; if (wantMonster && nm >= (night ? 9 : 3)) return;
    const kind = wantMonster ? 'monster' : 'animal', e = wildFor(biome, kind, Math.floor(Math.random() * 99999)); if (!e) return;
    const ent = { kind, e, x, z, y: h, yaw: Math.random() * 6.28, hp: 0, maxHp: 0, state: 'idle', timer: Math.random() * 3, tx: x, tz: z, speed: 0, cd: 0, c: null, loading: true, dead: 0, fear: 0, bar: null };
    const big = { Tiny: 0.4, Small: 0.7, Medium: 1, Large: 1.7, Giant: 3 }[e.size] || 1;
    ent.maxHp = ent.hp = Math.round((kind === 'monster' ? 40 : 22) * big); ent.dmg = kind === 'monster' ? Math.round(5 + 5 * big) : 0; ent.reach = 1.2 + e.h * 0.55; ent.run = kind === 'monster' ? 4.6 + Math.random() * 1.8 : 5.5; ent.walk = 1.3; ent.aggro = kind === 'monster' ? 14 + 5 * big : 0; ent.loot = Math.round((kind === 'monster' ? 8 : 3) * big + 2);
    this.wild.push(ent);
    loadCreature(e.id).then((c) => { ent.loading = false; if (!this.group || !this.wild.includes(ent)) return; ent.c = c; c.obj.position.set(ent.x, ent.y, ent.z); this.group.add(c.obj); ent.bar = makeBar(); ent.bar.position.y = e.h + 0.5; c.obj.add(ent.bar); }).catch(() => { this.removeWild(ent); });
  }
  removeWild(e) { const i = this.wild.indexOf(e); if (i >= 0) this.wild.splice(i, 1); if (e.c) { if (e.c.obj.parent) e.c.obj.parent.remove(e.c.obj); e.c.dispose(); } }

  update(dt) {
    if (!this.group) return;
    const g = this.g, w = g.w.world, p = g.player.pos; if (g.cave) return;
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 1.2; if (Catalog.list.length) this.spawnOne(); }
    const inSafe = this.inSafeZone(p.x, p.z);
    for (let i = this.wild.length - 1; i >= 0; i--) {
      const e = this.wild[i], d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > WILD_DESPAWN) { this.removeWild(e); continue; }
      if (!e.c) continue;
      if (e.hp <= 0) { e.dead += dt; e.c.animate(dt, 0, 'dead'); if (e.dead > 4) this.removeWild(e); continue; }
      e.cd -= dt; e.timer -= dt; e.fear -= dt;
      let moving = 0, sp = 0;
      const mon = e.kind === 'monster';
      if (mon && !inSafe && d < e.aggro && !this.inSafeZone(e.x, e.z) && e.fear <= 0) e.state = 'chase';
      else if (e.state === 'chase' && (d > e.aggro * 1.8 || inSafe)) { e.state = 'idle'; e.timer = 1; }
      if (e.fear > 0) {                                   // running away from a threat
        e.state = 'flee'; sp = e.run; e.tx = e.x + (e.x - e.fx) * 3; e.tz = e.z + (e.z - e.fz) * 3;
      } else if (e.state === 'chase') {
        sp = e.run; e.tx = p.x; e.tz = p.z;
        if (d < e.reach + 0.4) { sp = 0; if (e.cd <= 0) { e.cd = 1.5; e.c.attack(); g.audio.play('hit'); g.combat.hurtPlayer(e.dmg, e.x, e.z); } }
      } else {
        if (e.timer <= 0) {                               // idle <-> wander
          if (e.state === 'idle') { e.state = 'walk'; const a = Math.random() * 6.28, r = 4 + Math.random() * 14; e.tx = e.x + Math.cos(a) * r; e.tz = e.z + Math.sin(a) * r; e.timer = 4 + Math.random() * 6; }
          else { e.state = 'idle'; e.timer = 2 + Math.random() * 5; }
        }
        if (e.state === 'walk') sp = e.walk;
        /* peaceful skittish animals bolt when you rush at them */
        if (!mon && d < 4.5 && g.player.speed > 6) { e.fear = 3; e.fx = p.x; e.fz = p.z; }
      }
      if (sp > 0) {
        const dx = e.tx - e.x, dz = e.tz - e.z, dd = Math.hypot(dx, dz);
        if (dd > 0.5) {
          const nx = e.x + dx / dd * sp * dt, nz = e.z + dz / dd * sp * dt, h = w.height(nx, nz);
          if (h > 0.3 && !w.lakeAt(nx, nz) && Math.abs(h - e.y) < 1.4 && !(mon && this.inSafeZone(nx, nz))) { e.x = nx; e.z = nz; moving = sp / e.run; } else { e.tx = e.x - dz * 3; e.tz = e.z + dx * 3; }
          let da = Math.atan2(dx, dz) - e.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); e.yaw += da * Math.min(1, dt * 8);
        }
      }
      e.y += (w.height(e.x, e.z) - e.y) * Math.min(1, dt * 12);
      e.c.obj.position.set(e.x, e.y, e.z); e.c.obj.rotation.y = e.yaw;
      e.c.animate(dt, moving * (e.state === 'walk' ? 0.35 : 1), 'move');
      if (e.bar) { const k = e.hp / e.maxHp; if (k !== e.barK) { e.barK = k; drawBar(e.bar, k, mon ? '#ff4b3a' : '#6adf5a'); } }
    }
  }
  inSafeZone(x, z) { for (const v of this.g.w.state.villages) if (Math.hypot(v.x - x, v.z - z) < v.radius + 12) return true; return false; }

  /* ---------------- damage ---------------- */
  damageWild(e, dmg, fx, fz) {
    if (e.hp <= 0) return false; e.hp -= dmg; e.c && e.c.hit(); this.g.audio.play('hit');
    e.fx = fx; e.fz = fz; if (e.kind === 'animal') e.fear = 7; else { e.state = 'chase'; e.fear = 0; }
    this.g.w.fx.play('impacts/hit-spark', { pos: V(e.x, e.y + e.e.h * 0.6, e.z), mpp: 0.03 });
    if (e.hp <= 0) { this.die(e); return true; } return false;
  }
  die(e) {
    const g = this.g; if (e.c) e.c.deadSide = Math.random() < 0.5 ? 1 : -1;
    g.inv.coins += e.loot; g.profile.stats.coinsEarned += e.loot; g.profile.stats.kills = (g.profile.stats.kills || 0) + 1;
    let msg = `${e.e.n}: +${e.loot} coins`;
    if (Math.random() < (e.kind === 'monster' ? 0.35 : 0.1)) { const el = ELEMENT_IDS[Math.floor(Math.random() * ELEMENT_IDS.length)]; g.inv.crystals[el] = (g.inv.crystals[el] || 0) + 1; msg += ` and a ${el} crystal`; }
    g.ui.toast(msg); g.refreshHud(true); g.audio.play('coin'); g.quests && g.quests.event('kill', e);
  }
  /* sword: everything in front of the player within reach (cone of +-arc radians) */
  strike(x, z, yaw, reach, arc, dmg) {
    let hits = 0; const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (this.g.boss && this.g.boss.hit(x + fx * reach * 0.6, z + fz * reach * 0.6, reach * 0.6, dmg)) { this.g.audio.play('hit'); hits++; }
    const inCone = (ex, ez, r) => { const dx = ex - x, dz = ez - z, d = Math.hypot(dx, dz); if (d > reach + r) return false; return d < 1.2 || (dx * fx + dz * fz) / d > Math.cos(arc); };
    for (const e of this.wild) if (e.hp > 0 && e.c && inCone(e.x, e.z, e.e.h * 0.3)) { this.damageWild(e, dmg, x, z); hits++; }
    for (const a of this.actors.values()) {                                              // villagers: offline we hurt them directly; online the SERVER does
      const n = this.g.w.state.npcs.get(a.id), o = this.g.online ? this.g.npcNet.get(a.id) : n; if (!n || !o || n.dead || !inCone(o.x, o.z, 0.4)) continue;
      if (this.g.online) this.g.net.send({ t: 'hit', id: a.id, dmg }); else this.g.w.sim.hurtNpc(n, dmg, x, z);
      a.c.hit(); this.g.audio.play('hit'); hits++;
    }
    return hits;
  }
  /* area damage (spells, fire breath, explosions) */
  blast(x, z, r, dmg) {
    if (this.g.boss) this.g.boss.hit(x, z, r, dmg);
    for (const e of this.wild) if (e.hp > 0 && e.c && Math.hypot(e.x - x, e.z - z) < r + e.e.h * 0.4) this.damageWild(e, dmg, x, z);
    if (this.g.online) {                                                                  // ask the server to hurt villagers inside the blast (max 12 per blast)
      let sent = 0; for (const o of this.g.npcNet.values()) { if (sent >= 12) break; const n = this.g.w.state.npcs.get(o.id); if (n && !n.dead && Math.hypot(o.x - x, o.z - z) < r) { this.g.net.send({ t: 'hit', id: o.id, dmg }); sent++; } }
      for (const e of this.wild) if (e.kind === 'animal' && e.hp > 0 && Math.hypot(e.x - x, e.z - z) < r * 3) { e.fear = 5; e.fx = x; e.fz = z; }
      return;
    }
    const sim = this.g.w.sim, st = this.g.w.state;
    for (const v of st.villages) { if (Math.hypot(v.x - x, v.z - z) > v.radius + r + 30) continue; for (const id of v.npcIds) { const n = st.npcs.get(id); if (!n || n.dead) continue; const d = Math.hypot(n.x - x, n.z - z); if (d < r) { sim.hurtNpc(n, dmg, x, z); const a = this.actors.get(id); if (a) a.c.hit(); } else if (d < r * 3) sim.scareNpc(n, x, z); } }
    for (const e of this.wild) if (e.kind === 'animal' && e.hp > 0 && Math.hypot(e.x - x, e.z - z) < r * 3) { e.fear = 5; e.fx = x; e.fz = z; }
  }
  /* nearest hostile within range (used for the HUD target and boss logic) */
  nearestHostile(p, r) { let b = null, bd = r; for (const e of this.wild) if (e.kind === 'monster' && e.hp > 0) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; b = e; } } return b; }
}
