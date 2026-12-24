/*
 * web/js/combat.js - your health, stamina, sword, block, roll, death - plus the compass HUD
 * ----------------------------------------------------------------------------------------
 * WHY: monsters and wild animals need a fair fight, and the HUD must show your state at a glance.
 * HOW:
 *   Health 100 (green bar) and Stamina 100 (yellow bar). Stamina refills when you do not use it.
 *   LEFT CLICK  swing the sword: a short cone in front of you, 14 damage, costs 8 stamina, 0.5 s cooldown.
 *   RIGHT CLICK (hold) block: damage taken x0.25, drains stamina; with 0 stamina the block breaks.
 *   Q           roll: a quick dash with 0.4 s of invulnerability (i-frames), costs 22 stamina.
 *   Health regenerates slowly when not hit for 8 s. At 0 health: "You fell" screen, then you wake at the nearest
 *   safe spot with 10% fewer coins (never below 0).
 *   The compass (top centre) shows N/E/S/W and degrees, and the direction of the active quest.
 * Not active while riding a dragon (fire breath is the attack there), inside shops/caves (safe), or in crafting mode.
 * IMPROVE: weapon types and upgrades bought with coins, combos, parry timing, shields, armour from the shop.
 */
import * as THREE from 'three';
import { clamp } from '../shared/util.js';

const CSS = `
#vitals{position:fixed;left:16px;bottom:16px;width:230px;z-index:11;pointer-events:none}
#vitals .bar{height:12px;margin-top:5px;background:rgba(0,0,0,.55);border:1px solid #556;border-radius:7px;overflow:hidden}
#vitals .bar div{height:100%;width:100%}
#vitals .hp div{background:linear-gradient(90deg,#c0392b,#5fdc6a)} #vitals .st div{background:linear-gradient(90deg,#c9a227,#ffe27a)}
#vitals small{color:#fff;font:600 12px system-ui,sans-serif;text-shadow:0 1px 3px #000}
#compass{position:fixed;top:10px;left:50%;transform:translateX(-50%);width:340px;height:30px;z-index:11;pointer-events:none;overflow:hidden;background:rgba(10,12,22,.55);border:1px solid #556;border-radius:15px;color:#fff;font:700 13px system-ui,sans-serif}
#compass span{position:absolute;top:6px;transform:translateX(-50%)} #compass .q{color:#ffd24a}
#compass::after{content:'';position:absolute;left:50%;top:0;bottom:0;width:2px;background:#fff8}
#youfell{position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(120,0,0,.55);color:#fff;font:700 46px Georgia,serif;text-shadow:0 3px 12px #000;pointer-events:none}
#hitflash{position:fixed;inset:0;z-index:12;pointer-events:none;box-shadow:inset 0 0 120px 30px rgba(200,0,0,.8);opacity:0}
body.touch #vitals{left:auto;right:16px;bottom:auto;top:130px;width:150px}
`;

export class Combat {
  constructor(game) {
    this.g = game; this.hp = 100; this.maxHp = 100; this.st = 100; this.maxSt = 100; this.swing = 0; this.block = false; this.roll = 0; this.iframes = 0; this.noHit = 99; this.deadT = 0; this.rollDir = new THREE.Vector3();
    if (!document.getElementById('combat-css')) { const s = document.createElement('style'); s.id = 'combat-css'; s.textContent = CSS; document.head.appendChild(s); }
    const mk = (id) => { let e = document.getElementById(id); if (!e) { e = document.createElement('div'); e.id = id; document.body.appendChild(e); } return e; };
    this.vit = mk('vitals'); this.vit.innerHTML = '<small>Health</small><div class="bar hp"><div></div></div><div class="bar st"><div></div></div>';
    this.comp = mk('compass'); this.fell = mk('youfell'); this.fell.textContent = 'You fell...'; this.flashEl = mk('hitflash');
    this.compSpans = []; this.show(false);
  }
  attach(W) { this.hp = this.maxHp; this.st = this.maxSt; this.deadT = 0; this.noHit = 99; }
  detach() { this.fell.style.opacity = 0; }
  show(on) { for (const e of [this.vit, this.comp]) e.style.display = on ? 'block' : 'none'; }

  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  /* a monster bit you, or something exploded on you */
  hurtPlayer(dmg, fx, fz) {
    if (this.deadT > 0 || this.iframes > 0 || !dmg) return;
    if (this.block && this.st > 0) { dmg *= 0.25; this.st = Math.max(0, this.st - dmg * 2.5 - 6); this.g.audio.play('hit'); if (this.st <= 0) { this.block = false; this.g.ui.toast('Guard broken!'); } }
    this.hp = Math.max(0, this.hp - dmg); this.noHit = 0; this.flashEl.style.opacity = 1; this.g.spells.shake(0.25); this.g.audio.play('hit');
    if (this.hp <= 0) this.die();
  }
  die() {
    const g = this.g; this.deadT = 3.2; this.fell.style.display = 'flex'; g.audio.play('fall'); g.player.avatar.dying = true;
    const lost = Math.floor(g.inv.coins * 0.1); g.inv.coins -= lost; g.refreshHud(true); if (lost) g.ui.toast(`You dropped ${lost} coins`);
  }
  respawn() {
    const g = this.g, w = g.w.world, st = g.w.state, start = st.villages.reduce((b, v) => (v.kind === 'city' && (!b || Math.hypot(v.x - g.player.pos.x, v.z - g.player.pos.z) < Math.hypot(b.x - g.player.pos.x, b.z - g.player.pos.z)) ? v : b), null) || w.start;
    const q = w.isSafe(start.x + 6, start.z + 6) ? { x: start.x + 6, z: start.z + 6 } : w.nearestSafe(start.x, start.z);
    g.player.avatar.dying = false; g.player.teleport(q.x, w.height(q.x, q.z) + 0.5, q.z); this.hp = this.maxHp; this.st = this.maxSt; this.fell.style.display = 'none'; this.deadT = 0; this.iframes = 2;
    g.ui.toast('You wake up in ' + (start.name || 'town'));
  }

  update(dt) {
    const g = this.g, I = g.input, p = g.player;
    this.flashEl.style.opacity = Math.max(0, +this.flashEl.style.opacity - dt * 1.6);
    if (this.deadT > 0) { this.deadT -= dt; p.avatar.animate(dt, 0, 'move'); if (this.deadT <= 0) this.respawn(); this.hud(); return; }
    const free = g.mode === 'playing' && !g.dragons.mount && !g.craft && !g.cave;
    this.swing = Math.max(0, this.swing - dt); this.iframes = Math.max(0, this.iframes - dt); this.noHit += dt;
    this.block = free && I.rightDown && this.st > 3;
    if (free && !this.block && I.hit('Mouse0') && this.swing <= 0 && this.st >= 8 && I.locked !== false) this.attack();
    if (free && I.hit('KeyQ') && this.roll <= 0 && this.st >= 22) this.doRoll();
    /* roll motion: a quick dash forward (or the way you are moving) */
    if (this.roll > 0) {
      this.roll -= dt; const sp = 11 * clamp(this.roll / 0.35, 0.2, 1), w = g.w.world, nx = p.pos.x + this.rollDir.x * sp * dt, nz = p.pos.z + this.rollDir.z * sp * dt;
      if (w.isSafe(nx, nz) && !w.lakeAt(nx, nz)) { p.pos.x = nx; p.pos.z = nz; }
      if (p.avatar.packC) p.avatar.packC.root.rotation.x = -(1 - this.roll / 0.35) * 6.28; else p.avatar.model.rotation.x = -(1 - this.roll / 0.35) * 6.28;
      if (this.roll <= 0) { if (p.avatar.packC) p.avatar.packC.root.rotation.x = 0; else p.avatar.model.rotation.x = 0; }
    }
    /* stamina and health regeneration */
    const busy = this.block || this.swing > 0.3 || this.roll > 0;
    if (!busy) this.st = Math.min(this.maxSt, this.st + dt * (this.block ? 0 : 24)); if (this.block) this.st = Math.max(0, this.st - dt * 4);
    if (this.noHit > 8 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * 2.5);
    this.hud();
  }
  attack() {
    const g = this.g, p = g.player; this.swing = 0.5; this.st -= 8; g.audio.play('whoosh');
    if (p.avatar.packC) p.avatar.packC.attack();
    const reach = 2.4 + (p.avatar.packC ? p.avatar.packC.height * 0.35 : 0.6);
    const hits = g.life.strike(p.pos.x, p.pos.z, p.yaw, reach, 1.0, 14);   // p.yaw is the camera yaw: forward = (-sin, -cos). (Before v0.6.1 this added PI and hit BEHIND you!)
    if (hits) g.spells.shake(0.12);
  }
  doRoll() {
    const g = this.g, p = g.player, I = g.input; this.st -= 22; this.roll = 0.35; this.iframes = 0.45;
    let dx = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0), dz = (I.down('KeyS') ? 1 : 0) - (I.down('KeyW') ? 1 : 0);
    if (!dx && !dz) dz = -1;                                                 // standing still: roll forward
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);                           // camera-relative -> world
    this.rollDir.set(dx * c + dz * s, 0, -dx * s + dz * c).normalize(); g.audio.play('whoosh');
  }

  /* ---------------- HUD ---------------- */
  hud() {
    this.vit.children[1].firstChild.style.width = (this.hp / this.maxHp * 100) + '%'; this.vit.children[2].firstChild.style.width = (this.st / this.maxSt * 100) + '%';
    this.vit.firstChild.textContent = `Health ${Math.ceil(this.hp)}`;
    const yaw = this.g.player.yaw, heading = ((-yaw * 180 / Math.PI) % 360 + 360) % 360, c = this.comp;
    if (!this.compSpans.length) { for (const [t, a] of [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]]) { const sp = document.createElement('span'); sp.textContent = t; sp.dataset.a = a; if (t.length === 1) sp.style.fontWeight = 900; c.appendChild(sp); this.compSpans.push(sp); } const q = document.createElement('span'); q.className = 'q'; q.textContent = '◆'; c.appendChild(q); this.qMark = q; }
    for (const sp of this.compSpans) { let d = ((+sp.dataset.a - heading + 540) % 360) - 180; sp.style.left = (170 + d * 2.1) + 'px'; sp.style.display = Math.abs(d) < 78 ? '' : 'none'; }
    const t = this.g.quests && this.g.quests.target(); if (t) { const b = ((Math.atan2(t.x - this.g.player.pos.x, -(t.z - this.g.player.pos.z)) * 180 / Math.PI) % 360 + 360) % 360; const d = ((b - heading + 540) % 360) - 180; this.qMark.style.left = (170 + clamp(d * 2.1, -160, 160)) + 'px'; this.qMark.style.display = ''; } else this.qMark.style.display = 'none';
  }
}
