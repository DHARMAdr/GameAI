/*
 * web/js/player.js - keyboard/mouse input, the player's body, movement and the camera
 * -------------------------------------------------------------------------------------
 * WHY: this is the "feel" of the game: how WASD, arrow keys and the mouse move you, how
 *      you walk up hills, swim, get blown up by wind crystals, and never get stuck.
 * HOW:
 *   Input        - collects keys and mouse movement (pointer lock = unlimited 360 degree look).
 *   Avatar       - a low-poly person built from boxes (also used for other players online).
 *   Player       - position, speed, gravity, jumping, swimming, building collision, and
 *                  safety nets: a stuck detector, void rescue and NaN rescue.
 *   Camera       - orbits around the player so you can look all around (front and back);
 *                  it is pushed closer when a hill or wall is in the way. V = first person.
 * Direction convention: yaw 0 looks toward -Z (north on the map). Moving the mouse right
 *   turns the view right. A model's rotation.y = atan2(dx, dz) makes it face the direction.
 * IMPROVE: gamepad support (see skill input-systems), proper capsule physics, climbing,
 *   ledge grabbing, footstep sounds that depend on the ground type, stamina.
 */
import * as THREE from 'three';
import { clamp, lerp } from '../shared/util.js';
import { CAVE_Y } from '../shared/constants.js';
import { CAVE_R } from './cave.js';

/* ============================== INPUT ============================== */
export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    this.keys = new Set(); this.pressed = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0; this.locked = false; this.enabled = false; this.drag = false;
    this.binds = settings.keys;
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.drag) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; }
    });
    canvas.addEventListener('mousedown', (e) => { if (!this.enabled) return; if (e.button === 0) this.pressed.add('Mouse0'); if (!this.locked && e.button === 2) this.drag = true; });
    addEventListener('mouseup', () => { this.drag = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; if (!this.locked && this.enabled && this.onUnlock) this.onUnlock(); });
  }
  lock() { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore: drag-to-look fallback */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  /* movement axes from W/A/S/D or arrow keys: forward, right in -1..1 */
  axes() {
    const b = this.binds;
    const f = (this.down(b.forward) || this.down('ArrowUp') ? 1 : 0) - (this.down(b.back) || this.down('ArrowDown') ? 1 : 0);
    const r = (this.down(b.right) || this.down('ArrowRight') ? 1 : 0) - (this.down(b.left) || this.down('ArrowLeft') ? 1 : 0);
    return [f, r];
  }
  endFrame() { this.pressed.clear(); this.dx = this.dy = 0; this.wheel = 0; }
}

/* ============================== AVATAR ============================== */
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
export function makeNameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d');
  g.font = 'bold 26px Segoe UI, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 4, 256, 40); g.fillStyle = '#fff'; g.fillText(text, 128, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(2.6, 0.5, 1); s.renderOrder = 20; return s;
}

export class Avatar {
  constructor(color = 0xc0392b, hat = 1) {
    this.group = new THREE.Group();
    const skin = mat(0xe3b58c), coat = mat(color), pants = mat(0x2d2a36), boots = mat(0x2a1f18);
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
    this.torso = box(0.62, 0.8, 0.36, coat, 0, 1.28, 0); this.coat = coat;
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skin); this.head.position.set(0, 1.95, 0); this.head.castShadow = true;
    this.legL = new THREE.Group(); this.legR = new THREE.Group();
    for (const [g, x] of [[this.legL, -0.16], [this.legR, 0.16]]) { g.position.set(x, 0.9, 0); const l = box(0.24, 0.9, 0.26, pants, 0, -0.45, 0); const b = box(0.26, 0.18, 0.36, boots, 0, -0.84, 0.04); g.add(l, b); }
    this.armL = new THREE.Group(); this.armR = new THREE.Group();
    for (const [g, x] of [[this.armL, -0.4], [this.armR, 0.4]]) { g.position.set(x, 1.6, 0); const a = box(0.2, 0.72, 0.22, coat, 0, -0.34, 0); const h = box(0.18, 0.16, 0.18, skin, 0, -0.76, 0); g.add(a, h); }
    this.pack = box(0.42, 0.5, 0.22, mat(0x6b4a2a), 0, 1.3, -0.3);
    this.hat = new THREE.Group(); this.hat.position.set(0, 2.12, 0); this.setHat(hat);
    this.group.add(this.torso, this.head, this.legL, this.legR, this.armL, this.armR, this.pack, this.hat);
    this.phase = 0; this.tag = null;
  }
  setColor(c) { this.coat.color.set(c); }
  setHat(h) {
    this.hat.clear();
    const dark = mat(0x222222), brown = mat(0x6b4b2a), tan = mat(0xb89a64);
    const add = (g, m, y = 0) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = true; this.hat.add(o); };
    if (h === 1) { add(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 12), dark, 0.16); add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 12), dark, 0); }
    else if (h === 2) { add(new THREE.CylinderGeometry(0.24, 0.26, 0.12, 12), brown, 0.05); add(new THREE.BoxGeometry(0.34, 0.03, 0.2), brown, 0.01).position.z = 0.2; }
    else if (h === 3) { add(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 12), tan, 0.1); add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 14), tan, 0.0); }
  }
  setTag(name) { if (this.tag) { this.group.remove(this.tag); this.tag.material.map.dispose(); } this.tag = makeNameTag(name); this.tag.position.y = 2.65; this.group.add(this.tag); }
  /* anim: speed in m/s, mode 'walk' | 'swim' | 'air' */
  animate(dt, speed, mode) {
    this.phase += dt * (3 + speed * 1.1);
    const s = Math.sin(this.phase), k = clamp(speed / 6, 0, 1.4);
    if (mode === 'swim') { this.armL.rotation.x = -2.2 + Math.sin(this.phase * 0.8) * 0.9; this.armR.rotation.x = -2.2 - Math.sin(this.phase * 0.8) * 0.9; this.legL.rotation.x = s * 0.5; this.legR.rotation.x = -s * 0.5; this.group.rotation.x = 0.9; this.group.position.y = -0.4; }
    else {
      this.group.rotation.x = 0; this.group.position.y = 0;
      if (mode === 'air') { this.legL.rotation.x = -0.6; this.legR.rotation.x = 0.4; this.armL.rotation.x = -2.4; this.armR.rotation.x = -2.4; }
      else { this.legL.rotation.x = s * 0.9 * k; this.legR.rotation.x = -s * 0.9 * k; this.armL.rotation.x = -s * 0.8 * k; this.armR.rotation.x = s * 0.8 * k; this.torso.position.y = 1.28 + Math.abs(s) * 0.03 * k; }
    }
  }
}

/* ============================== PLAYER ============================== */
export class Player {
  constructor(scene, input, settings, profile) {
    this.input = input; this.settings = settings;
    this.avatar = new Avatar(parseInt((profile.color || '#c0392b').slice(1), 16), profile.hat | 0);
    scene.add(this.avatar.group);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.vy = 0;
    this.heading = 0; this.yaw = 0; this.pitch = 0.35; this.dist = 6.5; this.first = false;
    this.onGround = false; this.swimming = false; this.breath = 1; this.underwater = false; this.speed = 0;
    this.stuck = 0; this.sinceStuck = 99; this.camPos = new THREE.Vector3(); this.jumpCd = 0; this.coyote = 0; this.wasWet = false; this.lastSafe = new THREE.Vector3();
    this.events = [];
  }

  teleport(x, y, z) { if (!isFinite(x + y + z)) return; this.pos.set(x, y, z); this.vy = 0; this.vel.set(0, 0, 0); this.lastSafe.set(x, y, z); this.stuck = 0; }

  /* ctx: { world, villages, cave, wind(x,y,z) } */
  update(dt, ctx) {
    const inp = this.input, S = this.settings, p = this.pos;
    dt = Math.min(dt, 0.05);
    /* ---- look ---- */
    const sens = 0.0022 * S.sensitivity;
    this.yaw -= inp.dx * sens; this.pitch = clamp(this.pitch + inp.dy * sens * (S.invertY ? -1 : 1), -1.25, 1.45);
    if (inp.wheel) this.dist = clamp(this.dist + inp.wheel * 0.9, 2.2, 16);
    if (inp.hit(S.keys.view)) this.first = !this.first;

    const ground = (x, z) => (ctx.cave ? ctx.cave.groundY(x, z) : ctx.world.height(x, z));
    const waterAt = (x, z, h) => { if (ctx.cave) return ctx.cave.inWater(x, z) && !ctx.cave.style.lava ? CAVE_Y - 1.0 : null; return ctx.world.waterLevelAt(x, z, h); };
    const g0 = ground(p.x, p.z), wl = waterAt(p.x, p.z, g0);

    /* ---- wish direction (camera relative) ---- */
    const [f, r] = inp.axes();
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let wx = fx * f + rx * r, wz = fz * f + rz * r;
    const wl2 = Math.hypot(wx, wz); if (wl2 > 1) { wx /= wl2; wz /= wl2; }
    const run = inp.down(S.keys.run) || inp.down('ShiftRight');

    /* ---- swim state ---- */
    const depth = wl !== null ? wl - g0 : 0;
    this.swimming = wl !== null && depth > 1.25 && p.y < wl - 0.55;
    const wading = wl !== null && depth > 0.3 && !this.swimming;
    let maxSp = run ? 11.5 : 5.8;
    if (wading) maxSp *= 0.7;
    if (this.swimming) maxSp = run ? 6.2 : 3.8;

    /* ---- horizontal velocity ---- */
    const k = 1 - Math.exp(-(this.onGround ? 13 : 3.2) * dt);
    this.vel.x = lerp(this.vel.x, wx * maxSp, k); this.vel.z = lerp(this.vel.z, wz * maxSp, k);

    /* ---- vertical ---- */
    this.jumpCd -= dt; this.coyote -= dt;
    if (this.onGround) this.coyote = 0.12;
    const wantJump = inp.down(S.keys.jump);
    if (this.swimming) {
      const surface = wl - 1.05;
      let target = clamp((surface - p.y) * 2.2, -2.5, 2.5);
      if (wantJump) target = 3.6; else if (inp.down(S.keys.dive) || inp.down('KeyC')) target = -3.8;
      if (this.breath <= 0) target = 3.2;
      this.vy = lerp(this.vy, target, 1 - Math.exp(-6 * dt));
      this.onGround = false;
    } else {
      if (wantJump && this.coyote > 0 && this.jumpCd <= 0) { this.vy = 8.6; this.jumpCd = 0.25; this.coyote = 0; this.onGround = false; this.events.push('jump'); }
      this.vy -= 24 * dt;
      const wind = ctx.wind ? ctx.wind(p.x, p.y, p.z) : 0;
      if (wind > 0) { this.vy = Math.min(this.vy + (wind + 24) * dt, 13); this.onGround = false; }
    }
    this.vy = clamp(this.vy, -45, 30);

    /* ---- horizontal move with slope limit, sliding along the blocked axis ---- */
    let nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt;
    const tryMove = (tx, tz) => {
      const h2 = ground(tx, tz), d = Math.hypot(tx - p.x, tz - p.z) || 1e-4;
      if (this.swimming && h2 > p.y + 0.6) return false;                  // underwater wall
      if (!this.swimming && h2 > p.y + 0.35 && (h2 - g0) / d > 1.7) return false;   // too steep to climb
      if (ctx.cave && ctx.cave.style.lava && ctx.cave.floorY(tx, tz) < -1.0) return false;
      return true;
    };
    if (!tryMove(nx, nz)) {
      if (tryMove(nx, p.z)) nz = p.z; else if (tryMove(p.x, nz)) nx = p.x; else { nx = p.x; nz = p.z; }
    }
    /* collide with buildings (circle vs box, pushes you out) */
    if (!ctx.cave) [nx, nz] = this.pushOut(nx, nz, ctx.villages);
    else { const rr = Math.hypot(nx, nz); if (rr > CAVE_R) { nx *= CAVE_R / rr; nz *= CAVE_R / rr; } }
    nx = clamp(nx, 30, 24970); nz = clamp(nz, 30, 24970);
    if (ctx.cave) { nx = clamp(nx, -70, 70); nz = clamp(nz, -70, 70); }
    p.x = nx; p.z = nz;
    p.y += this.vy * dt;

    /* ---- ground contact ---- */
    const g = ground(p.x, p.z);
    if (p.y <= g + 0.02 && this.vy <= 0 && !this.swimming) { p.y = g; this.vy = 0; if (!this.onGround) this.events.push('land'); this.onGround = true; }
    else if (!this.swimming && this.onGround && p.y - g < 0.45 && this.vy <= 0) { p.y = g; }           // stick to slopes when walking downhill
    else if (!this.swimming) this.onGround = false;
    if (p.y < g) p.y = g;                                                    // never below the surface

    /* ---- breath + water events ---- */
    const wl3 = waterAt(p.x, p.z, g);
    this.underwater = wl3 !== null && (p.y + 1.7 < wl3);
    const wet = wl3 !== null && this.swimming;
    if (wet !== this.wasWet) { this.events.push(wet ? 'splash' : 'leave-water'); this.wasWet = wet; }
    this.breath = clamp(this.breath + (this.underwater ? -dt / 28 : dt / 2.5), 0, 1);

    /* ---- safety nets ---- */
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    const wants = Math.hypot(wx, wz) > 0.3;
    const real = Math.hypot(p.x - this.lastX || 0, p.z - this.lastZ || 0) / Math.max(dt, 1e-3);
    this.lastX = p.x; this.lastZ = p.z;
    if (wants && real < 0.6 && !this.swimming) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2.5 && this.stuck < 2.6) { this.vy = 7; this.onGround = false; }                  // first, try hopping
    if (this.stuck > 4.5) { this.stuck = 0; this.events.push('unstuck'); }
    if (!Number.isFinite(p.x + p.y + p.z)) { p.copy(this.lastSafe); this.vy = 0; this.events.push('rescue'); }
    if (ctx.world && !ctx.cave && p.y < -300) { this.events.push('rescue'); }
    if (this.onGround && !wading && g > 1.2) { this.lastSafe.copy(p); }

    /* ---- facing + animation ---- */
    if (this.speed > 0.5) { const target = Math.atan2(this.vel.x, this.vel.z); let d = target - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * (1 - Math.exp(-14 * dt)); }
    const av = this.avatar;
    av.group.visible = !this.first;
    av.group.position.set(p.x, p.y, p.z); av.group.rotation.y = this.heading;
    av.animate(dt, this.speed, this.swimming ? 'swim' : this.onGround ? 'walk' : 'air');
    if (this.swimming) av.group.position.y = p.y - 0.4;
  }

  /* Push (x,z) out of any building footprint nearby. Returns the corrected position. */
  pushOut(x, z, villages) {
    const R = 0.5;
    for (const v of villages) {
      if (Math.abs(v.x - x) > v.radius * 1.7 + 30 || Math.abs(v.z - z) > v.radius * 1.7 + 30) continue;
      for (const b of v.buildings) {
        if (Math.abs(b.x - x) > 28 || Math.abs(b.z - z) > 28) continue;
        const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const hw = b.w / 2 + R, hd = b.d / 2 + R;
        if (b.type === 'column' && Math.abs(lx) < 1 && Math.abs(lz) < 1) { const m = Math.hypot(lx, lz) || 1; const push = 0.9 + R; x = b.x + (dx / m) * push; z = b.z + (dz / m) * push; continue; }
        if (Math.abs(lx) < hw && Math.abs(lz) < hd) {
          const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
          let nlx = lx, nlz = lz;
          if (px < pz) nlx = Math.sign(lx || 1) * hw; else nlz = Math.sign(lz || 1) * hd;
          x = b.x + nlx * c + nlz * s; z = b.z - nlx * s + nlz * c;
        }
      }
    }
    return [x, z];
  }

  /* Update the camera. Returns nothing; writes into camera. */
  updateCamera(camera, dt, ctx) {
    const p = this.pos, head = new THREE.Vector3(p.x, p.y + (this.swimming ? 0.9 : 1.65), p.z);
    if (this.first) {
      camera.position.copy(head).add(new THREE.Vector3(0, 0.1, 0));
      const cp = Math.cos(this.pitch * -1 + 0), look = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      camera.lookAt(camera.position.clone().add(look)); this.camPos.copy(camera.position); return;
    }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);           // from player to camera
    const ground = (x, z) => (ctx.cave ? ctx.cave.groundY(x, z) : ctx.world.height(x, z));
    let d = this.dist;
    /* shorten so the camera does not sit inside the terrain */
    for (let t = 0.6; t <= this.dist; t += 0.55) {
      const x = head.x + dir.x * t, y = head.y + dir.y * t, z = head.z + dir.z * t;
      if (y < ground(x, z) + 0.35) { d = Math.max(1.0, t - 0.7); break; }
    }
    if (ctx.cave) { const px = head.x + dir.x * d, pz = head.z + dir.z * d; const rr = Math.hypot(px, pz); if (rr > CAVE_R + 8) d = Math.max(1, d * 0.5); }
    const want = head.clone().addScaledVector(dir, d);
    const gy = ground(want.x, want.z) + 0.5; if (want.y < gy) want.y = gy;
    this.camPos.lerp(want, 1 - Math.exp(-30 * dt)); if (this.camPos.distanceTo(want) > 8) this.camPos.copy(want);
    camera.position.copy(this.camPos);
    camera.lookAt(head.x, head.y + 0.15, head.z);
  }

  /* forward direction the camera looks (unit vector) */
  lookDir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
}
