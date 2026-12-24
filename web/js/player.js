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
import { loadCreature, isPackId, Catalog } from './creatures.js';
import { deriveAbilities, DEFAULT_ABILITIES } from './abilities.js';
import { clamp, lerp } from '../shared/util.js';
import { CAVE_Y, WORLD_SIZE } from '../shared/constants.js';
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
    canvas.addEventListener('mousedown', (e) => { if (!this.enabled) return; if (e.button === 0) { this.pressed.add('Mouse0'); this.mouseDown = true; } if (e.button === 2) { this.rightDown = true; if (!this.locked) this.drag = true; } });
    addEventListener('mouseup', () => { this.drag = false; this.mouseDown = false; this.rightDown = false; });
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

/* Characters the player can pick in Profile. Each one adds its own gear to the same simple body. */
export const CHARACTERS = [
  { id: 'explorer', name: 'Explorer (traveller with a pack)' },
  { id: 'knight', name: 'Knight (armour, sword and shield)' },
  { id: 'mage', name: 'Mage (long robe and staff)' },
  { id: 'ranger', name: 'Ranger (cloak and bow)' },
  { id: 'dragonkin', name: 'Dragonkin (wings and a tail)' },
];
const INT_TOP = -1200 + 2.9;           // camera must stay below the interior ceiling (lowest ceiling is 3 m)
export const HEIGHT = 1.78;            // metres: a normal adult. Doors are 2.4 m high, so you fit through every door.

export class Avatar {
  constructor(color = 0xc0392b, hat = 1, character = 'explorer') {
    this.group = new THREE.Group();
    this.model = new THREE.Group();                // everything is inside "model" so we can scale it to a human size
    this.model.scale.setScalar(HEIGHT / 2.2);
    this.group.add(this.model);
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
    this.gear = new THREE.Group();                 // swords, staffs, wings... swapped by setCharacter
    this.model.add(this.torso, this.head, this.legL, this.legR, this.armL, this.armR, this.pack, this.hat, this.gear);
    this.phase = 0; this.tag = null; this.yOff = 0; this.character = null; this.wings = []; this.packC = null; this.packId = null; this.eyeH = 1.65; this.scaleH = 1;
    this.setCharacter(character);
  }
  setColor(c) { this.coat.color.set(c); }
  setCharacter(id) {
    if (this.character === id) return; this.character = id;
    if (isPackId(id)) { this.setPack(id); return; }
    this.setPack(null);
    this.gear.clear(); this.wings = []; this.pack.visible = id === 'explorer' || id === 'ranger';
    const g = this.gear, add = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    const steel = new THREE.MeshStandardMaterial({ color: 0xaab2bd, roughness: 0.35, metalness: 0.8 }), gold = new THREE.MeshStandardMaterial({ color: 0xd8a62a, roughness: 0.4, metalness: 0.7 });
    if (id === 'knight') {
      add(new THREE.BoxGeometry(0.7, 0.86, 0.42), steel, 0, 1.28, 0);                                   // breastplate over the torso
      add(new THREE.SphereGeometry(0.16, 8, 6), steel, -0.42, 1.62, 0); add(new THREE.SphereGeometry(0.16, 8, 6), steel, 0.42, 1.62, 0);   // shoulder plates
      const sw = new THREE.Group(); sw.position.set(0.42, 0.85, 0.1); add(new THREE.BoxGeometry(0.06, 1.0, 0.02), steel, 0, 0.45, 0.2, sw); add(new THREE.BoxGeometry(0.3, 0.05, 0.06), gold, 0, -0.02, 0.2, sw); sw.rotation.x = 1.2; g.add(sw);
      add(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 6), steel, -0.58, 1.2, 0.12).rotation.z = Math.PI / 2;   // shield
    } else if (id === 'mage') {
      const robe = new THREE.MeshStandardMaterial({ color: 0x3b2c7a, roughness: 0.9 });
      add(new THREE.CylinderGeometry(0.34, 0.62, 1.1, 10), robe, 0, 0.6, 0);
      const st = new THREE.Group(); st.position.set(0.55, 0.9, 0.18); add(new THREE.CylinderGeometry(0.04, 0.04, 2.0, 6), mat(0x6b4a2a), 0, 0.8, 0, st); add(new THREE.OctahedronGeometry(0.14), new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x33aaff, emissiveIntensity: 1.2 }), 0, 1.9, 0, st); g.add(st);
    } else if (id === 'ranger') {
      const cloak = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.95 });
      add(new THREE.BoxGeometry(0.7, 1.1, 0.06), cloak, 0, 1.15, -0.3).rotation.x = 0.08;
      const bow = add(new THREE.TorusGeometry(0.5, 0.03, 6, 14, Math.PI), mat(0x6b4a2a), 0, 1.35, -0.4); bow.rotation.z = Math.PI / 2;
    } else if (id === 'dragonkin') {
      const scale = new THREE.MeshStandardMaterial({ color: 0x8c1c1c, roughness: 0.5, metalness: 0.2 });
      for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 0.25, 1.6, -0.25); const memb = add(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshStandardMaterial({ color: 0xb02525, side: THREE.DoubleSide, roughness: 0.7 }), s * 0.75, 0.0, 0, w); add(new THREE.CylinderGeometry(0.03, 0.05, 1.5, 5), scale, s * 0.75, 0.45, 0, w).rotation.z = Math.PI / 2; w.userData.side = s; g.add(w); this.wings.push(w); }
      for (let i = 0; i < 5; i++) add(new THREE.ConeGeometry(0.11 - i * 0.016, 0.34, 6), scale, 0, 0.82 - i * 0.04, -0.3 - i * 0.28).rotation.x = -Math.PI / 2;   // tail
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.05, 0.3, 5), scale, s * 0.12, 2.22, 0);    // horns
    }
  }
  setHat(h) {
    this.hat.clear();
    const dark = mat(0x222222), brown = mat(0x6b4b2a), tan = mat(0xb89a64), steel = mat(0x9aa3ad), purple = mat(0x3b2c7a), green = mat(0x2f6b3a);
    const add = (g, m, y = 0) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = true; this.hat.add(o); return o; };
    if (h === 1) { add(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 12), dark, 0.16); add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 12), dark, 0); }
    else if (h === 2) { add(new THREE.CylinderGeometry(0.24, 0.26, 0.12, 12), brown, 0.05); add(new THREE.BoxGeometry(0.34, 0.03, 0.2), brown, 0.01).position.z = 0.2; }
    else if (h === 3) { add(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 12), tan, 0.1); add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 14), tan, 0.0); }
    else if (h === 4) { add(new THREE.SphereGeometry(0.27, 10, 8, 0, 6.283, 0, 1.7), steel, 0.0); add(new THREE.BoxGeometry(0.06, 0.2, 0.5), steel, 0.12); }         // knight helmet
    else if (h === 5) { add(new THREE.ConeGeometry(0.28, 0.7, 10), purple, 0.3); add(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 12), purple, 0.0); }                // wizard hat
    else if (h === 6) { add(new THREE.ConeGeometry(0.27, 0.4, 8), green, 0.12); }                                                                                  // hood
  }
  /* Use a 3D-PACK model (id like 'HUM_0101') instead of the built-in boxy person. Any other id restores the built-in one.
     The old model stays visible until the download finishes, so there is never an empty player. */
  async setPack(id) {
    if (this.packId === id) return; this.packId = id;
    if (!isPackId(id)) { if (this.packC) { this.group.remove(this.packC.obj); this.packC.dispose(); this.packC = null; } this.model.visible = true; this.eyeH = 1.65; this.scaleH = 1; this.tagY(HEIGHT + 0.55); return; }
    try {
      const c = await loadCreature(id); if (this.packId !== id) return;
      if (this.packC) { this.group.remove(this.packC.obj); this.packC.dispose(); }
      this.packC = c; this.group.add(c.obj); this.model.visible = false;
      this.addSword(c);
      this.eyeH = Math.max(0.5, c.height * 0.93); this.scaleH = clamp(c.height / HEIGHT, 0.45, 2.5); this.tagY(c.height + 0.55);
    } catch (e) { console.warn('pack model failed', id, e); }
  }
  /* Give humanoid heroes a visible sword in the right hand (the pack models carry no weapons).
     We find the right arm, measure where its hand is, and hang a simple blade there. The arm swing in creatures.js
     already moves it when you click to attack. IMPROVE: swap weapons (axe, staff) from the inventory. */
  addSword(c) {
    const arm = c.parts.find((q) => q.kind === 'arm' && q.sign < 0); if (!arm || c.entry.g === 'animal') return;
    c.obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(arm.o); if (box.isEmpty()) return;
    const hand = arm.o.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + (box.max.y - box.min.y) * 0.12, (box.min.z + box.max.z) / 2));
    const k = Math.max(0.5, c.height / 1.8), sw = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.3, metalness: 0.9 }), gold = new THREE.MeshStandardMaterial({ color: 0xd8a62a, roughness: 0.4, metalness: 0.7 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.95, 0.02), steel); blade.position.y = 0.55;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), gold); guard.position.y = 0.06;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), gold); grip.position.y = -0.06;
    for (const m of [blade, guard, grip]) { m.castShadow = true; sw.add(m); }
    /* arm local units differ from world units (the model may be scaled), so undo that scale */
    const ws = new THREE.Vector3(); arm.o.getWorldScale(ws); sw.scale.setScalar(k / Math.max(0.0001, ws.x));
    sw.position.copy(hand); sw.rotation.x = Math.PI / 2;
    arm.o.add(sw); this.sword = sw;
  }
  tagY(y) { if (this.tag) this.tag.position.y = y; this.tagH = y; }
  setTag(name) { if (this.tag) { this.group.remove(this.tag); this.tag.material.map.dispose(); } this.tag = makeNameTag(name); this.tag.position.y = this.tagH || HEIGHT + 0.55; this.tag.scale.set(2.2, 0.42, 1); this.group.add(this.tag); }
  /* anim: speed in m/s, mode 'walk' | 'swim' | 'air'. The caller adds avatar.yOff to the height (swimming sinks the body). */
  animate(dt, speed, mode) {
    if (this.packC) {                       // 3D-PACK model: its own named-part animation
      this.yOff = 0; this.group.rotation.x = 0; const c = this.packC;
      if (mode === 'swim') { this.yOff = -0.3; this.group.rotation.x = 0.7; }
      if (mode === 'sit') this.yOff = -0.3;
      c.animate(dt, clamp(speed / 7, 0, 1), mode === 'air' ? 'fly' : this.dying ? 'dead' : 'move'); return;
    }
    this.phase += dt * (3 + speed * 1.1);
    const s = Math.sin(this.phase), k = clamp(speed / 6, 0, 1.4);
    this.yOff = 0;
    for (const w of this.wings) w.rotation.z = w.userData.side * (0.35 + Math.sin(this.phase * (mode === 'air' ? 3 : 0.8)) * (mode === 'air' ? 0.8 : 0.12));
    if (mode === 'swim') { this.armL.rotation.x = -2.2 + Math.sin(this.phase * 0.8) * 0.9; this.armR.rotation.x = -2.2 - Math.sin(this.phase * 0.8) * 0.9; this.legL.rotation.x = s * 0.5; this.legR.rotation.x = -s * 0.5; this.group.rotation.x = 0.9; this.yOff = -0.4; }
    else {
      this.group.rotation.x = 0;
      if (mode === 'air') { this.legL.rotation.x = -0.6; this.legR.rotation.x = 0.4; this.armL.rotation.x = -2.4; this.armR.rotation.x = -2.4; }
      else if (mode === 'sit') { this.legL.rotation.x = -1.4; this.legR.rotation.x = -1.4; this.armL.rotation.x = -0.9; this.armR.rotation.x = -0.9; this.yOff = -0.45; }
      else { this.legL.rotation.x = s * 0.9 * k; this.legR.rotation.x = -s * 0.9 * k; this.armL.rotation.x = -s * 0.8 * k; this.armR.rotation.x = s * 0.8 * k; this.torso.position.y = 1.28 + Math.abs(s) * 0.03 * k; }
    }
  }
}

/* ============================== PLAYER ============================== */
export class Player {
  constructor(scene, input, settings, profile) {
    this.input = input; this.settings = settings;
    this.abil = DEFAULT_ABILITIES; this.flyOn = false; this.lastSpaceT = -9; this._abilId = null;   // hero abilities (see abilities.js)
    this.avatar = new Avatar(parseInt((profile.color || '#c0392b').slice(1), 16), profile.hat | 0, profile.character || 'explorer');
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

    /* ---- hero abilities: re-derive only when the hero changes ---- */
    const hid = this.avatar.packId || null;
    if (hid !== this._abilId) { this._abilId = hid; this.abil = deriveAbilities(hid ? Catalog.byId.get(hid) : null); if (!this.abil.fly) this.flyOn = false; }
    const A = this.abil, now = performance.now() / 1000;
    if (A.fly && !ctx.cave) {
      /* Z toggles flight; double-tapping Space in the air does too */
      if (inp.hit(S.keys.fly || 'KeyZ')) this.flyOn = !this.flyOn;
      if (inp.hit(S.keys.jump)) { if (!this.onGround && now - this.lastSpaceT < 0.3) this.flyOn = !this.flyOn; this.lastSpaceT = now; }
      if (this.flyOn && this.onGround) { this.vy = 4; this.onGround = false; }       // take off with a little hop
    } else this.flyOn = false;

    /* ---- swim state ---- */
    const depth = wl !== null ? wl - g0 : 0;
    this.swimming = wl !== null && depth > 1.25 && p.y < wl - 0.55;
    const wading = wl !== null && depth > 0.3 && !this.swimming;
    let maxSp = run ? 11.5 : 5.8;
    if (wading) maxSp *= 0.7;
    if (this.swimming) maxSp = (run ? 6.2 : 3.8) * A.swim;
    else maxSp *= A.speed;
    if (this.flyOn) { this.swimming = false; maxSp = run ? 30 : 15; }                // wings: fast and free

    /* ---- horizontal velocity ---- */
    const k = 1 - Math.exp(-(this.onGround ? 13 : 3.2) * dt);
    this.vel.x = lerp(this.vel.x, wx * maxSp, k); this.vel.z = lerp(this.vel.z, wz * maxSp, k);

    /* ---- vertical ---- */
    this.jumpCd -= dt; this.coyote -= dt;
    if (this.onGround) this.coyote = 0.12;
    const wantJump = inp.down(S.keys.jump);
    if (this.flyOn) {
      /* flying: Space = up, C / Ctrl = down, otherwise hover. No gravity. */
      let target = 0; if (wantJump) target = run ? 16 : 10; else if (inp.down(S.keys.dive) || inp.down('KeyC')) target = run ? -16 : -10;
      this.vy = lerp(this.vy, target, 1 - Math.exp(-4 * dt)); this.onGround = false;
    } else if (this.swimming) {
      const surface = wl - 1.05;
      let target = clamp((surface - p.y) * 2.2, -2.5, 2.5);
      if (wantJump) target = 3.6; else if (inp.down(S.keys.dive) || inp.down('KeyC')) target = -3.8;
      if (this.breath <= 0) target = 3.2;
      this.vy = lerp(this.vy, target, 1 - Math.exp(-6 * dt));
      this.onGround = false;
    } else {
      if (wantJump && this.coyote > 0 && this.jumpCd <= 0) { this.vy = 8.6 * Math.sqrt(A.jump); this.jumpCd = 0.25; this.coyote = 0; this.onGround = false; this.events.push('jump'); }
      this.vy -= 24 * dt;
      const wind = ctx.wind ? ctx.wind(p.x, p.y, p.z) : 0;
      if (wind > 0) { this.vy = Math.min(this.vy + (wind + 24) * dt, 13); this.onGround = false; }
    }
    if (A.glide && !this.flyOn && !this.onGround && wantJump && this.vy < -3) this.vy = -3;   // glide: hold Space to fall slowly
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
    /* collide with buildings (circle vs box, pushes you out). Inside a cave or a building we use that room's own walls. */
    if (!ctx.cave) {
      [nx, nz] = this.pushOut(nx, nz, ctx.villages);
      const E = 1200, M = WORLD_SIZE - E; nx = clamp(nx, E, M); nz = clamp(nz, E, M);      // stay inside the 100 km world
    } else if (ctx.cave.rect) {                                                            // a rectangular room (building interior)
      const R = ctx.cave.rect; nx = clamp(nx, R.x0, R.x1); nz = clamp(nz, R.z0, R.z1);
      if (ctx.cave.blocked) { const q = ctx.cave.blocked(nx, nz, p.x, p.z); nx = q[0]; nz = q[1]; }   // furniture
    } else { const rr = Math.hypot(nx, nz); if (rr > CAVE_R) { nx *= CAVE_R / rr; nz *= CAVE_R / rr; } nx = clamp(nx, -70, 70); nz = clamp(nz, -70, 70); }
    p.x = nx; p.z = nz;
    p.y += this.vy * dt;

    /* ---- ground contact ---- */
    const g = ground(p.x, p.z);
    if (this.flyOn && p.y <= g + 0.02 && this.vy <= 0) { if (this.vy < -1) { this.flyOn = false; } else { p.y = g + 0.02; this.vy = 0; } }   // flying low: a firm descent lands you
    if (p.y <= g + 0.02 && this.vy <= 0 && !this.swimming && !this.flyOn) { p.y = g; this.vy = 0; if (!this.onGround) this.events.push('land'); this.onGround = true; }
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
    av.animate(dt, this.speed, this.swimming ? 'swim' : this.onGround ? 'walk' : 'air');
    av.group.position.set(p.x, p.y + av.yOff, p.z); av.group.rotation.y = this.heading;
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
    const p = this.pos, head = new THREE.Vector3(p.x, p.y + (this.swimming ? 0.9 * this.avatar.scaleH : this.avatar.eyeH), p.z);
    if (this.first) {
      camera.position.copy(head).add(new THREE.Vector3(0, 0.1, 0));
      const cp = Math.cos(this.pitch * -1 + 0), look = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      camera.lookAt(camera.position.clone().add(look)); this.camPos.copy(camera.position); return;
    }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);           // from player to camera
    const sc = this.avatar.scaleH, camDist = this.dist * sc;
    const ground = (x, z) => (ctx.cave ? ctx.cave.groundY(x, z) : ctx.world.height(x, z));
    let d = camDist;
    /* shorten so the camera does not sit inside the terrain */
    for (let t = 0.6; t <= camDist; t += 0.55) {
      const x = head.x + dir.x * t, y = head.y + dir.y * t, z = head.z + dir.z * t;
      if (y < ground(x, z) + 0.35) { d = Math.max(1.0, t - 0.7); break; }
    }
    if (ctx.cave && ctx.cave.rect) {                 // inside a building: pull the camera in until it is inside the walls
      const R = ctx.cave.rect;
      while (d > 0.6) { const px = head.x + dir.x * d, pz = head.z + dir.z * d, py = head.y + dir.y * d; if (px > R.x0 && px < R.x1 && pz > R.z0 && pz < R.z1 && py < INT_TOP) break; d -= 0.25; }
    } else if (ctx.cave) { const px = head.x + dir.x * d, pz = head.z + dir.z * d; const rr = Math.hypot(px, pz); if (rr > CAVE_R + 8) d = Math.max(1, d * 0.5); }
    const want = head.clone().addScaledVector(dir, d);
    const gy = ground(want.x, want.z) + 0.5; if (want.y < gy) want.y = gy;
    this.camPos.lerp(want, 1 - Math.exp(-30 * dt)); if (this.camPos.distanceTo(want) > 8) this.camPos.copy(want);
    camera.position.copy(this.camPos);
    camera.lookAt(head.x, head.y + 0.15, head.z);
  }

  /* forward direction the camera looks (unit vector) */
  lookDir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
}
