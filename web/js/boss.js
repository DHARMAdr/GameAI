/*
 * web/js/boss.js - the Ruin Warden: a big boss fight with three attacks you can see coming
 * ----------------------------------------------------------------------------------------
 * WHY: gives the world a real challenge and a reward, and shows how the sword, dodge-roll, block,
 *      spells, health, quests and coins all work together.
 * HOW:
 *   - The boss sleeps in the nearest RUIN (an old castle) next to the start. It is a huge "Boss" or "Apex Boss"
 *     creature picked from the 3D-PACK catalog (the pick is the same every time for the same world).
 *   - When you come within 70 m it wakes up and a boss health bar appears at the top of the screen.
 *   - It uses three attacks. EVERY attack shows a RED WARNING first, so you can dodge with Q (roll):
 *        SLAM   - a red circle grows on the ground around it, then it smashes (big damage in the circle)
 *        CHARGE - a red lane points at you, then it dashes along it
 *        FIREBALL RAIN - red circles appear where you stand, then fire explodes there a moment later
 *   - Your sword (left click) and spells (1-7) hurt it. Block (right mouse) cuts damage a lot.
 *   - When it falls you get coins, crystals, and the fight is saved as "won" in your profile.
 * IMPROVE: more phases (enrage below 30% health), minions, a real castle arena with gates, drops that are
 *   unique spells or armour, a boss per region, and boss fights shared between players online.
 */
import * as THREE from 'three';
import { Catalog, loadCreature } from './creatures.js';
import { ELEMENT_IDS } from '../shared/constants.js';

const WAKE = 70, SLEEP = 260, MAX_HP = 600, BOSS_H = 5.2;
const redMat = () => new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });

export class Boss {
  constructor(game) {
    this.g = game; this.c = null; this.ent = null; this.marks = []; this.bar = null; this.loading = false;
    if (!document.getElementById('boss-css')) {
      const s = document.createElement('style'); s.id = 'boss-css';
      s.textContent = '#bossbar{position:fixed;left:50%;top:62px;transform:translateX(-50%);width:min(520px,80vw);z-index:12;display:none;text-align:center;color:#ffd8cf;font:600 15px Georgia,serif;text-shadow:0 1px 4px #000}#bossbar div{height:14px;margin-top:4px;border:2px solid #7a1c14;border-radius:8px;background:#2a0d0a;overflow:hidden}#bossbar i{display:block;height:100%;width:100%;background:linear-gradient(#ff6a4a,#b01e12);transition:width .15s}';
      document.head.appendChild(s);
    }
    this.bar = document.createElement('div'); this.bar.id = 'bossbar'; this.bar.innerHTML = '<span></span><div><i></i></div>'; document.body.appendChild(this.bar);
  }
  attach(W) {
    this.W = W; this.group = new THREE.Group(); W.scene.add(this.group);
    const ruins = W.state.villages.filter((v) => v.kind === 'ruin'), s = W.world.start;
    ruins.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
    this.lair = ruins[0] || null; this.ent = null; this.won = !!(this.g.profile.boss && this.g.profile.boss.won);
  }
  detach() { this.clear(); if (this.group && this.group.parent) this.group.parent.remove(this.group); this.group = null; this.lair = null; this.bar.style.display = 'none'; }
  clear() {
    if (this.c) { if (this.c.obj.parent) this.c.obj.parent.remove(this.c.obj); this.c.dispose(); this.c = null; }
    for (const m of this.marks) { this.group && this.group.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.material.dispose(); } this.marks = []; this.ent = null; this.loading = false;
  }
  pickCreature() {
    const L = Catalog.list.filter((c) => c.g === 'monster' && (c.role === 'Apex Boss' || c.role === 'Boss'));
    if (!L.length) return null; const k = Math.abs(Math.floor(this.W.world.seed || 1337)) % L.length; return L[k];
  }
  spawn() {
    const e = this.pickCreature(); if (!e || this.loading) return; this.loading = true;
    const v = this.lair, w = this.W.world;
    this.ent = { x: v.x, z: v.z, y: w.height(v.x, v.z), yaw: 0, hp: MAX_HP, state: 'wake', t: 1.5, atk: null, cd: 2.5, vx: 0, vz: 0, name: 'Ruin Warden', e };
    loadCreature(e.id).then((c) => { if (!this.group || !this.ent) { c.dispose(); return; } this.c = c; const k = BOSS_H / Math.max(0.5, c.height); c.obj.scale.setScalar(k); this.group.add(c.obj); this.loading = false; });
  }
  /* a red warning shape on the ground: kind 'circle' (r) or 'lane' (length, width, yaw) */
  mark(kind, x, z, size, yaw = 0, life = 1.3, then = null) {
    let geo;
    if (kind === 'circle') geo = new THREE.CircleGeometry(size, 40); else geo = new THREE.PlaneGeometry(size.w, size.l);
    const mesh = new THREE.Mesh(geo, redMat()); mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, this.W.world.height(x, z) + 0.15, z);
    if (kind === 'lane') { mesh.rotation.set(-Math.PI / 2, 0, 0); mesh.rotation.z = yaw; }
    this.group.add(mesh); this.marks.push({ mesh, t: life, life, then });
  }
  /* called by sword/spell code: returns true if the boss was hit */
  hit(x, z, r, dmg) {
    const b = this.ent; if (!b || b.hp <= 0 || !this.c) return false;
    if (Math.hypot(b.x - x, b.z - z) > r + 2.4) return false;
    b.hp -= dmg; this.c.hit(); if (b.hp <= 0) this.die(); return true;
  }
  die() {
    const g = this.g, b = this.ent; b.state = 'dead'; b.t = 5; g.audio.play('roar'); g.spells.shake(0.8);
    const coins = 300; g.inv.coins += coins; g.profile.stats.coinsEarned += coins; g.ui.setCoins(g.inv.coins);
    for (let i = 0; i < 3; i++) g.inv.crystals[ELEMENT_IDS[Math.floor(Math.random() * ELEMENT_IDS.length)]] += 2;
    g.ui.elements(g.inv, null); g.ui.toast(`The ${b.name} is defeated!  +${coins} coins and crystals`);
    g.profile.boss = { won: true }; this.won = true; if (g.quests) g.quests.event('kill'); g.saveInv && g.saveInv();
  }
  update(dt) {
    const g = this.g, p = g.player.pos; if (!this.group || !this.lair || g.cave) { this.bar.style.display = 'none'; return; }
    const dl = Math.hypot(this.lair.x - p.x, this.lair.z - p.z);
    if (!this.ent && !this.won && dl < WAKE + 40 && Catalog.list.length) this.spawn();
    if (this.ent && dl > SLEEP && this.ent.state !== 'dead') this.clear();
    /* warning marks fade and fire their effect when time is up */
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]; m.t -= dt; m.mesh.material.opacity = 0.2 + 0.45 * (1 - Math.max(0, m.t) / m.life);
      if (m.t <= 0) { if (m.then) m.then(); this.group.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.material.dispose(); this.marks.splice(i, 1); }
    }
    const b = this.ent; if (!b || !this.c) return;
    if (b.state === 'dead') { b.t -= dt; this.c.animate(dt, 0, 'dead'); this.bar.style.display = 'none'; if (b.t <= 0) this.clear(); return; }
    const w = this.W.world, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
    let moving = 0;
    if (b.state === 'wake') { b.t -= dt; if (d < WAKE) { b.state = 'fight'; g.audio.play('roar'); g.spells.shake(0.4); } }
    else {
      const want = Math.atan2(dx, dz); let da = want - b.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); if (!b.atk || b.atk.turn) b.yaw += da * Math.min(1, dt * 3);
      b.cd -= dt * (b.hp < MAX_HP * 0.3 ? 1.6 : 1);   // enraged below 30% health: attacks come faster
      if (b.atk) {
        b.atk.t -= dt;
        if (b.atk.kind === 'charge' && b.atk.go) { b.x += Math.sin(b.yaw) * 18 * dt; b.z += Math.cos(b.yaw) * 18 * dt; moving = 1; if (d < 3.4 && !b.atk.hitDone) { b.atk.hitDone = true; this.hurtP(26, b); } }
        if (b.atk.t <= 0) { b.atk = null; b.cd = 1.6 + Math.random() * 1.6; }
      } else if (d > 9) { b.x += Math.sin(b.yaw) * 4.2 * dt; b.z += Math.cos(b.yaw) * 4.2 * dt; moving = 0.5; }
      if (!b.atk && b.cd <= 0 && d < 60) this.startAttack(b, d);
    }
    const h = w.height(b.x, b.z); b.y += (h - b.y) * Math.min(1, dt * 8);
    this.c.obj.position.set(b.x, b.y, b.z); this.c.obj.rotation.y = b.yaw; this.c.animate(dt, moving, 'move');
    /* HUD bar */
    this.bar.style.display = b.state === 'fight' ? 'block' : 'none';
    if (b.state === 'fight') { this.bar.firstChild.textContent = b.name + (b.hp < MAX_HP * 0.3 ? '  (ENRAGED)' : ''); this.bar.querySelector('i').style.width = Math.max(0, b.hp / MAX_HP * 100) + '%'; }
  }
  hurtP(dmg, b) { this.g.combat.hurtPlayer(dmg, b.x, b.z); }
  startAttack(b, d) {
    const g = this.g, p = g.player.pos, k = ['slam', 'charge', 'rain'][Math.floor(Math.random() * 3)];
    if (k === 'slam') {
      b.atk = { kind: 'slam', t: 1.9, turn: false }; this.c.attack();
      this.mark('circle', b.x, b.z, 8, 0, 1.4, () => { g.spells.shake(0.7); g.w.fx.play('explosions/big-explosion', { pos: new THREE.Vector3(b.x, b.y + 0.5, b.z), mpp: 0.1 }); g.audio.play('boom'); if (Math.hypot(g.player.pos.x - b.x, g.player.pos.z - b.z) < 8) this.hurtP(32, b); });
    } else if (k === 'charge') {
      const yaw = b.yaw; b.atk = { kind: 'charge', t: 2.1, turn: false, go: false };
      const len = 30; this.mark('lane', b.x + Math.sin(yaw) * len / 2, b.z + Math.cos(yaw) * len / 2, { w: 4, l: len }, -yaw, 1.2, () => { if (b.atk) b.atk.go = true; g.audio.play('roar'); });
      setTimeout(() => { if (b.atk && b.atk.kind === 'charge') b.atk.go = false; }, 1900);
    } else {
      b.atk = { kind: 'rain', t: 2.6, turn: true };
      for (let i = 0; i < 4; i++) {
        const ox = (i === 0 ? 0 : (Math.random() - 0.5) * 14), oz = (i === 0 ? 0 : (Math.random() - 0.5) * 14), x = p.x + ox + g.player.vel.x * 0.4, z = p.z + oz + g.player.vel.z * 0.4;
        setTimeout(() => { if (!this.group) return; this.mark('circle', x, z, 3.6, 0, 1.2, () => { g.w.fx.play('explosions/big-explosion', { pos: new THREE.Vector3(x, g.w.world.height(x, z) + 0.5, z), mpp: 0.07 }); g.audio.play('boom'); g.spells.shake(0.25); if (Math.hypot(g.player.pos.x - x, g.player.pos.z - z) < 3.6) this.hurtP(20, b); }); }, i * 350);
      }
    }
  }
}
