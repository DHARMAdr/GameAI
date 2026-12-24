/*
 * web/js/spells.js - the 8-spell bar (keys 1-8 or the radial wheel), crystal charges, burned ground, debris, shake
 * ----------------------------------------------------------------------------------------
 * WHY: crystals are the heart of the game, so their power should be felt: fire that burns the grass
 *      black, lightning that shakes the screen, a black hole that tears a house down.
 * HOW:
 *   - Each spell is a small entry in SPELLS: key, name, mana cost, cooldown and a cast(ctx) function.
 *   - Spells only play pictures (Fx3D from pixelfx3d.js) and call a few "world" helpers here:
 *       hurt(x,z,r,power)   damages buildings (offline play), spawns debris, kicks NPCs
 *       burn(x,z,r)         scorch mark on the ground + removes trees/grass in that circle
 *       shake(a), flash()   camera shake and a white screen flash
 *   - Debris: up to MAX_DEBRIS stone/wood boxes in two InstancedMeshes. Each piece has simple physics
 *     (gravity, bounce, friction) and FALLS ASLEEP when it stops, so only moving pieces cost time.
 *   - CHARGES, not mana: every crystal you collect gives 10 casts of ITS element (fire crystal = 10 fire
 *     spells). Charges are stored in inv.charges[element] and saved with your inventory. Crystals you
 *     keep for crafting/selling are separate - collecting adds to BOTH.
 *   - Sounds come from audio.js (real CC0 files when loaded, synthesized tones as a fallback).
 * IMPROVE: let big crystals (tier 2) add more charges, upgrade spells with levels, send damage to the
 *      server for online play, and let villagers rebuild burnt houses with the wood they gather.
 */
import * as THREE from 'three';
import { ELEMENTS } from '../shared/constants.js';

const MAX_DEBRIS = 700, MAX_AWAKE = 220;
/* el = the element whose charges the spell uses. cost = charges per cast (1 = "10 spells per crystal"). */
export const SPELLS = [
  { key: 'Digit1', name: 'Fireball',  icon: '🔥', el: 'fire',   cost: 1, cd: 0.6, color: '#ff7a2a' },
  { key: 'Digit2', name: 'Black Hole', icon: '🌀', el: 'earth',  cost: 1, cd: 6,   color: '#8a5cff' },
  { key: 'Digit3', name: 'Fire Tornado', icon: '🌪', el: 'fire', cost: 1, cd: 5,   color: '#ff4a1a' },
  { key: 'Digit4', name: 'Frost Nova', icon: '❄', el: 'ice',    cost: 1, cd: 3,   color: '#7fd8ff' },
  { key: 'Digit5', name: 'Lightning', icon: '⚡', el: 'wind',    cost: 1, cd: 2,   color: '#ffe84a' },
  { key: 'Digit6', name: 'Wind Blast', icon: '💨', el: 'wind',  cost: 1, cd: 1.5, color: '#bfe9ff' },
  { key: 'Digit7', name: 'Growth',    icon: '🌱', el: 'nature', cost: 1, cd: 3,   color: '#6adf5a' },
  { key: 'Digit8', name: 'Tidal Burst', icon: '🌊', el: 'water', cost: 1, cd: 2.5, color: '#3aa8ff' },
];
export const CHARGES_PER_CRYSTAL = 10;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Spells {
  constructor(game) {
    this.g = game; this.cds = SPELLS.map(() => 0);
    this.shakeA = 0; this.projectiles = []; this.timers = []; this.scorches = [];
    this.debris = []; this.nDebris = 0; this.hasWorld = false;
    this.buildUi();
  }

  /* ---------- HUD: spell bar and mana ---------- */
  buildUi() {
    if (!document.getElementById('spell-css')) {
      const st = document.createElement('style'); st.id = 'spell-css';
      st.textContent = `#spellbar{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);display:flex;gap:6px;z-index:11;pointer-events:none}
      #spellbar .sp{position:relative;width:46px;height:46px;border-radius:8px;background:rgba(15,15,25,.72);border:2px solid #556;display:flex;align-items:center;justify-content:center;font-size:22px;color:#fff;overflow:hidden}
      #spellbar .sp small{position:absolute;left:3px;top:1px;font-size:11px;color:#fff;opacity:.85}
      #spellbar .sp i{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.65);height:0}
      #spellbar .sp.no{opacity:.55}
      #spellbar .sp em{position:absolute;right:2px;bottom:1px;font:700 11px system-ui,sans-serif;font-style:normal;color:#fff;text-shadow:0 1px 2px #000}
      #spflash{position:fixed;inset:0;z-index:12;pointer-events:none;background:#fff;opacity:0}`;
      document.head.appendChild(st);
    }
    const mk = (tag, id) => { let e = document.getElementById(id); if (!e) { e = document.createElement(tag); e.id = id; document.body.appendChild(e); } return e; };
    this.bar = mk('div', 'spellbar'); this.flashEl = mk('div', 'spflash');
    this.bar.innerHTML = SPELLS.map((s, i) => `<div class="sp" title="${s.name} (${s.el})" style="border-color:${ELEMENTS[s.el].css}"><small>${i + 1}</small>${s.icon}<em>0</em><i></i></div>`).join('');
    this.slots = [...this.bar.children];
    this.show(false);
  }
  show(on) { this.bar.style.display = on ? 'flex' : 'none'; }

  /* ---------- charges (the "ammo" of each element) ---------- */
  store() { const inv = this.g.inv; if (!inv.charges) inv.charges = {}; return inv.charges; }
  charges(el) { return (this.g.inv && this.g.inv.charges && this.g.inv.charges[el]) || 0; }
  addCharges(el, crystals = 1) {
    const c = this.store(); c[el] = Math.min(999, (c[el] || 0) + CHARGES_PER_CRYSTAL * crystals); return c[el];
  }

  /* ---------- world hooks ---------- */
  attach(W) {
    /* called when a world is created: debris meshes live in the world's scene */
    this.W = W; this.hasWorld = true; this.debris.length = 0; this.nDebris = 0; this.scorches.length = 0; this.projectiles.length = 0; this.timers.length = 0;
    const mk = (color) => { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }), MAX_DEBRIS); im.count = 0; im.frustumCulled = false; im.castShadow = false; W.scene.add(im); return im; };
    this.meshes = { stone: mk(0x9a9690), wood: mk(0x7a5a3a) };
    this.dummy = new THREE.Object3D();
  }
  detach() { this.hasWorld = false; this.W = null; this.meshes = null; }

  shake(a) { this.shakeA = Math.max(this.shakeA, a); }
  flash(color = '#fff', a = 0.7) { this.flashEl.style.background = color; this.flashEl.style.opacity = a; this.flashT = 0.25; }
  later(t, fn) { this.timers.push({ t, fn }); }

  /* The player looks along the camera ray: where does it meet the ground (up to 170 m)? */
  aim() {
    const g = this.g, cam = g.camera, o = cam.position.clone(), d = new THREE.Vector3(); cam.getWorldDirection(d);
    const w = g.w.world;
    for (let t = 3; t < 170; t += 1.5) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= w.height(x, z)) { return { p: V(x, w.height(x, z), z), dir: d, hit: true }; }
    }
    const t = 50; const x = o.x + d.x * t, z = o.z + d.z * t; return { p: V(x, Math.max(w.height(x, z), o.y + d.y * t), z), dir: d, hit: false };
  }
  hand() { const p = this.g.player.pos; return V(p.x, p.y + 1.35, p.z); }

  /* burn: scorch decal + remove plants */
  burn(x, z, r, color = 0x120c08) {
    /* A scorch mark must HUG the ground. (Before v0.6.1 it was one flat disc 0.35 m above the middle of the blast, so on a
       slope it floated like a black slab and swallowed your legs.) Now the disc is built from rings of vertices and every
       vertex takes the real terrain height, and the edge fades out with a soft round texture. */
    const w = this.g.w.world, RINGS = 4, SEG = 24, pos = [], uv = [], idx = [];
    for (let ri = 0; ri <= RINGS; ri++) for (let si = 0; si < SEG; si++) {
      const rr = ri === 0 ? 0 : (ri / RINGS) * r, a = (si / SEG) * Math.PI * 2, vx = x + Math.cos(a) * rr, vz = z + Math.sin(a) * rr;
      pos.push(vx, w.height(vx, vz) + 0.12, vz); uv.push(0.5 + Math.cos(a) * ri / RINGS * 0.5, 0.5 + Math.sin(a) * ri / RINGS * 0.5);
    }
    for (let ri = 0; ri < RINGS; ri++) for (let si = 0; si < SEG; si++) { const n = (si + 1) % SEG, a0 = ri * SEG + si, a1 = ri * SEG + n, b0 = (ri + 1) * SEG + si, b1 = (ri + 1) * SEG + n; idx.push(a0, b0, a1, a1, b0, b1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    if (!Spells.softDisc) { const c = document.createElement('canvas'); c.width = c.height = 64; const g2 = c.getContext('2d'), gr = g2.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); Spells.softDisc = new THREE.CanvasTexture(c); }
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, alphaMap: Spells.softDisc, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.renderOrder = 3; m.frustumCulled = false; m.cx = x; m.cz = z; this.W.scene.add(m); this.scorches.push(m);
    if (this.scorches.length > 40) { const o = this.scorches.shift(); this.W.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    this.W.veg.destroy(x, z, r * 1.3);
  }

  /* hurt: damage buildings in a circle (offline: they really collapse), fling debris, scare villagers */
  hurt(x, z, r, power) {
    const g = this.g, st = g.w.state;
    for (const v of st.villages) {
      if (Math.hypot(v.x - x, v.z - z) > v.radius + r + 20) continue;
      for (let i = v.buildings.length - 1; i >= 0; i--) {
        const b = v.buildings[i]; if (b.progress < 1) continue;
        const half = Math.max(b.w, b.d) / 2;
        if (Math.hypot(b.x - x, b.z - z) > r + half) continue;
        b.hp = (b.hp ?? (60 + 40 * (b.floors || 1))) - power;
        if (b.hp <= 0 && !g.online) {
          v.buildings.splice(i, 1); v.ver++;                                       // the villagers will notice the gap and rebuild
          this.collapse(b); g.audio.play('crumble'); this.shake(0.6);
          if (this.g.ui) g.ui.toast(`${v.name}: a ${b.type} collapsed!`);
        }
      }
    }
    this.scare(x, z, r * 3);
    if (g.life) g.life.blast(x, z, r, Math.min(power, 120) * 0.6);
    this.push(x, z, r * 2.2, Math.min(power, 120) * 0.012);
  }
  scare(x, z, r) {                                                                // villagers near a blast run away from it
    for (const n of this.g.w.state.npcs.values()) {
      if (Math.hypot(n.x - x, n.z - z) > r) continue;
      if (this.g.w.sim.scareNpc) this.g.w.sim.scareNpc(n, x, z, 6);
    }
  }
  /* turn a building into 60-200 stone/wood pieces with physics */
  collapse(b) {
    const w = this.g.w.world, h = (b.floors || 1) * 3.2, n = Math.min(200, Math.floor(b.w * b.d * (b.floors || 1) * 0.35) + 30);
    const stone = b.mat !== 'wood';
    for (let i = 0; i < n; i++) {
      const lx = (Math.random() - 0.5) * b.w, lz = (Math.random() - 0.5) * b.d, c = Math.cos(b.rot), s = Math.sin(b.rot);
      const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c, y = w.height(b.x, b.z) + Math.random() * h;
      this.addDebris(x, y, z, Math.random() < (stone ? 0.8 : 0.25) ? 'stone' : 'wood', (Math.random() - 0.5) * 9, 3 + Math.random() * 8, (Math.random() - 0.5) * 9);
    }
  }
  addDebris(x, y, z, kind, vx, vy, vz) {
    if (this.debris.length >= MAX_DEBRIS) { const o = this.debris.shift(); this.slotFree = true; }
    const sz = [0.3 + Math.random() * 0.9, 0.2 + Math.random() * 0.5, 0.3 + Math.random() * 0.9];
    this.debris.push({ kind, x, y, z, vx, vy, vz, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 8, wz: (Math.random() - 0.5) * 8, sz, still: 0, asleep: false });
  }
  push(x, z, r, power) {
    let c = 0;
    for (const d of this.debris) {
      const dx = d.x - x, dz = d.z - z, dist = Math.hypot(dx, dz); if (dist > r) continue;
      const k = (1 - dist / r) * power; d.vx += dx / (dist + 1) * k * 3; d.vz += dz / (dist + 1) * k * 3; d.vy += k * 2; d.asleep = false; d.still = 0; if (++c > MAX_AWAKE) break;
    }
  }

  /* ---------- casting ---------- */
  cast(i) {
    const g = this.g, sp = SPELLS[i];
    if (!this.hasWorld || g.mode !== 'playing') return;
    if (g.cave) return g.ui.toast('Spells only work outdoors');
    if (this.cds[i] > 0) return;
    if (this.charges(sp.el) < sp.cost) { g.audio.play('error'); return g.ui.toast(`No ${ELEMENTS[sp.el].name} charges - collect a ${ELEMENTS[sp.el].name} crystal (+${CHARGES_PER_CRYSTAL})`); }
    this.store()[sp.el] -= sp.cost; this.cds[i] = sp.cd; g.saveInv && g.saveInv();
    this['cast' + i](this.aim());
    g.profile.stats.spells = (g.profile.stats.spells || 0) + 1;
  }

  /* 1 Fireball: flies from your hand to where you look, explodes, burns the ground */
  cast0(a) {
    const g = this.g, from = this.hand(), dir = a.p.clone().sub(from).normalize();
    const fx = g.w.fx.play('fire/fireball', { pos: from, mpp: 0.05, dir, opts: { radius: 1 } });
    g.audio.play('fire');
    this.projectiles.push({ fx, pos: from.clone(), dir, to: a.p.clone(), speed: 75, life: 3 });
  }
  boomAt(p, size = 0.06, power = 45, r = 8) {
    const g = this.g;
    g.w.fx.play('explosions/small-explosion', { pos: p.clone().add(V(0, 0.5, 0)), mpp: size });
    g.audio.play('boom'); this.shake(Math.min(1, 8 / (1 + g.player.pos.distanceTo(p) * 0.08))); this.flash('#ffd9a0', 0.35);
    this.burn(p.x, p.z, r * 0.8); this.hurt(p.x, p.z, r, power);
  }
  /* 2 Black hole: swirls, sucks debris in, then collapses with a bang */
  cast1(a) {
    const g = this.g, p = a.p.clone().add(V(0, 5, 0));
    g.w.fx.play('arcane/portal', { pos: p, mpp: 0.09, life: 3, opts: { width: 2, height: 2 } });
    g.w.fx.play('explosions/implosion', { pos: p, mpp: 0.1 });
    g.audio.play('blackhole'); this.shake(0.35);
    let t = 0; const pull = { t: 2.6, fn: () => { g.w.fx.play('explosions/big-explosion', { pos: a.p.clone(), mpp: 0.08 }); g.audio.play('boom'); this.shake(1); this.flash('#c9a0ff', 0.5); this.burn(a.p.x, a.p.z, 11, 0x0b0612); this.hurt(a.p.x, a.p.z, 16, 90); } };
    this.timers.push(pull);
    this.pullers = this.pullers || []; this.pullers.push({ p, t: 2.6 });
  }
  /* 3 Fire tornado: walks forward burning everything */
  cast2(a) {
    const g = this.g, from = this.hand(), dir = V(a.dir.x, 0, a.dir.z).normalize(), start = from.clone().add(dir.clone().multiplyScalar(6));
    const w = g.w.world; start.y = w.height(start.x, start.z);
    const fx = g.w.fx.play('fire/fire-tornado', { pos: start, mpp: 0.1, life: 5 });
    g.audio.play('fire'); this.tornados = this.tornados || []; this.tornados.push({ fx, pos: start.clone(), dir, t: 5, burnT: 0 });
  }
  /* 4 Frost nova: a ring of ice around you */
  cast3() {
    const g = this.g, p = g.player.pos.clone(); p.y = g.w.world.height(p.x, p.z);
    g.w.fx.play('ice/frost-nova', { pos: p, mpp: 0.1, mode: 'ground' }); g.audio.play('frost'); this.shake(0.15); this.flash('#bfeaff', 0.25);
    this.scare(p.x, p.z, 25); this.push(p.x, p.z, 14, 5);
  }
  /* 5 Lightning: strikes the spot you look at */
  cast4(a) {
    const g = this.g, p = a.p.clone();
    g.w.fx.play('lightning/lightning-strike', { pos: p, mpp: 0.09 });
    g.w.fx.play('lightning/thunderclap', { pos: p, mpp: 0.08, mode: 'ground' });
    g.audio.play('thunder'); this.shake(0.7); this.flash('#ffffff', 0.8);
    this.burn(p.x, p.z, 4, 0x15110d); this.hurt(p.x, p.z, 7, 55);
  }
  /* 6 Wind blast: a leaf-filled gust that shoves debris away */
  cast5(a) {
    const g = this.g, from = this.hand(), dir = a.dir.clone();
    const fx = g.w.fx.play('nature/leaf-storm', { pos: from.clone().add(dir.clone().multiplyScalar(3)), mpp: 0.07, life: 1.3, dir: null });
    g.audio.play('whoosh'); this.shake(0.2);
    this.gusts = this.gusts || []; this.gusts.push({ fx, pos: from.clone().add(dir.clone().multiplyScalar(3)), dir: dir.clone(), t: 1.3 });
  }
  /* 7 Growth: heals the land - burned ground turns green again and plants regrow */
  cast6(a) {
    const g = this.g, p = a.p.clone();
    g.w.fx.play('nature/healing-bloom', { pos: p, mpp: 0.07 }); g.audio.play('grow');
    const V2 = g.w.veg; V2.burned = V2.burned.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) > 30); V2.invalidate(p.x, p.z, 32);
    for (let i = this.scorches.length - 1; i >= 0; i--) { const s = this.scorches[i]; if (Math.hypot(s.cx - p.x, s.cz - p.z) < 30) { this.W.scene.remove(s); s.geometry.dispose(); s.material.dispose(); this.scorches.splice(i, 1); } }
  }

  /* 8 Tidal Burst: a geyser of water where you look. It washes fire away, shoves things and soaks the ground */
  cast7(a) {
    const g = this.g, p = a.p.clone();
    g.w.fx.play('water/geyser', { pos: p, mpp: 0.08 }); g.audio.play('splash'); this.shake(0.25); this.flash('#9fd4ff', 0.25);
    const V2 = g.w.veg; V2.burned = V2.burned.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) > 14); V2.invalidate(p.x, p.z, 16);
    for (let i = this.scorches.length - 1; i >= 0; i--) { const sc = this.scorches[i]; if (Math.hypot(sc.cx - p.x, sc.cz - p.z) < 14) { this.W.scene.remove(sc); sc.geometry.dispose(); sc.material.dispose(); this.scorches.splice(i, 1); } }
    this.scare(p.x, p.z, 16); this.push(p.x, p.z, 12, 7);
    if (g.life) g.life.blast(p.x, p.z, 6, 22);
    if (g.combat && g.combat.heal) g.combat.heal(4);
  }

  /* ---------- per-frame ---------- */
  update(dt) {
    if (!this.hasWorld) return;
    const g = this.g, w = g.w.world;
    for (let i = 0; i < this.cds.length; i++) if (this.cds[i] > 0) this.cds[i] = Math.max(0, this.cds[i] - dt);
    /* keys */
    if (g.mode === 'playing') for (let i = 0; i < SPELLS.length; i++) if (g.input.hit(SPELLS[i].key) && !g.craft && !(g.radial && g.radial.isOpen)) this.cast(i);
    /* projectiles */
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]; p.life -= dt; p.pos.addScaledVector(p.dir, p.speed * dt); p.fx.pos.copy(p.pos); p.fx.dir = p.dir;
      const hit = p.pos.distanceTo(p.to) < p.speed * dt * 1.2 || p.pos.y <= w.height(p.pos.x, p.pos.z) + 0.3 || p.life <= 0;
      if (hit) { p.fx.stop(); this.boomAt(V(p.pos.x, w.height(p.pos.x, p.pos.z), p.pos.z)); this.projectiles.splice(i, 1); }
    }
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); } }
    if (this.pullers) for (let i = this.pullers.length - 1; i >= 0; i--) {
      const h = this.pullers[i]; h.t -= dt; if (h.t <= 0) { this.pullers.splice(i, 1); continue; }
      for (const d of this.debris) { const dx = h.p.x - d.x, dy = h.p.y - d.y, dz = h.p.z - d.z, dist = Math.hypot(dx, dy, dz); if (dist < 40 && dist > 0.5) { const k = 38 * dt / (1 + dist * 0.15); d.vx += dx / dist * k; d.vy += dy / dist * k; d.vz += dz / dist * k; d.asleep = false; d.still = 0; } }
    }
    if (this.tornados) for (let i = this.tornados.length - 1; i >= 0; i--) {
      const t = this.tornados[i]; t.t -= dt; t.pos.addScaledVector(t.dir, 7 * dt); t.pos.y = w.height(t.pos.x, t.pos.z); t.fx.pos.copy(t.pos);
      t.burnT -= dt; if (t.burnT <= 0) { t.burnT = 0.35; this.burn(t.pos.x, t.pos.z, 4, 0x1a0f08); this.hurt(t.pos.x, t.pos.z, 5, 14); this.shake(0.12); }
      if (t.t <= 0) { t.fx.stop(); this.tornados.splice(i, 1); }
    }
    if (this.gusts) for (let i = this.gusts.length - 1; i >= 0; i--) {
      const t = this.gusts[i]; t.t -= dt; t.pos.addScaledVector(t.dir, 28 * dt); t.fx.pos.copy(t.pos);
      this.push(t.pos.x, t.pos.z, 9, 6 * dt * 20); this.scare(t.pos.x, t.pos.z, 10);
      if (t.t <= 0) { t.fx.stop(); this.gusts.splice(i, 1); }
    }
    this.stepDebris(dt);
    /* screen shake and flash */
    if (this.shakeA > 0.002) { const a = this.shakeA * 0.35; g.camera.position.x += (Math.random() - 0.5) * a; g.camera.position.y += (Math.random() - 0.5) * a; g.camera.position.z += (Math.random() - 0.5) * a; this.shakeA *= Math.pow(0.02, dt); }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flashEl.style.opacity = 0; else this.flashEl.style.opacity = Math.min(0.8, this.flashT * 3); }
    /* HUD */
    SPELLS.forEach((s, i) => { const sl = this.slots[i], c = this.charges(s.el); sl.lastChild.style.height = (this.cds[i] > 0 ? this.cds[i] / s.cd * 100 : 0) + '%'; sl.classList.toggle('no', c < s.cost); sl.children[2].textContent = c; });
  }

  /* simple physics for every awake piece; sleeping pieces are only drawn (cheap) */
  stepDebris(dt) {
    const w = this.g.w.world, D = this.debris, dm = this.dummy; let awake = 0, i = 0;
    const counts = { stone: 0, wood: 0 };
    for (const d of D) {
      if (!d.asleep && awake < MAX_AWAKE) {
        awake++; d.vy -= 22 * dt; d.vx *= 1 - 0.25 * dt; d.vz *= 1 - 0.25 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wx * dt; d.rz += d.wz * dt;
        const gy = w.height(d.x, d.z) + d.sz[1] * 0.5;
        if (d.y < gy) {
          d.y = gy; if (d.vy < -4) this.g.audio.play('hit'); d.vy = -d.vy * 0.28; d.vx *= 0.7; d.vz *= 0.7; d.wx *= 0.6; d.wz *= 0.6;
          if (Math.hypot(d.vx, d.vz) < 0.4 && Math.abs(d.vy) < 1) { if ((d.still += dt) > 0.5) { d.asleep = true; d.rx = Math.round(d.rx / 1.5708) * 1.5708; d.rz = Math.round(d.rz / 1.5708) * 1.5708; } }
        }
      }
      const im = this.meshes[d.kind], n = counts[d.kind]++; if (n >= MAX_DEBRIS) continue;
      dm.position.set(d.x, d.y, d.z); dm.rotation.set(d.rx, d.ry, d.rz); dm.scale.set(d.sz[0], d.sz[1], d.sz[2]); dm.updateMatrix(); im.setMatrixAt(n, dm.matrix);
    }
    for (const k of ['stone', 'wood']) { this.meshes[k].count = counts[k]; this.meshes[k].instanceMatrix.needsUpdate = true; }
  }
}
