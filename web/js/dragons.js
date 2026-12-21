/*
 * web/js/dragons.js - dragons and wyverns made from code, and the "ride a dragon" mode
 * ----------------------------------------------------------------------------------------
 * WHY: flying a dragon over a 50 km world is the big fantasy of the game.
 * HOW:
 *   makeDragon(kind) builds a creature out of simple shapes (no model files):
 *     body, long neck and head with horns, a tail made of linked segments that swishes, two wings
 *     (arm bones + a membrane triangle fan) that flap by rotating at the shoulder, and legs.
 *     Kinds: red, blue, green, gold, white, black, silver, wyvern (2 legs, big wings), chinese (a long
 *     wingless serpent that swims through the air).
 *   Dragons class: places dragons in the world (3 near the start, the rest on mountains and at lakes),
 *     lets idle ones breathe, flap and sway, and lets circling ones patrol the sky.
 *   RIDING (press F within 9 m):  mouse steers, W faster / S slower, Space up, Shift down,
 *     left mouse button breathes fire (the pixelfx "fire-breath" effect + burning ground), F lands.
 *   The camera follows behind the dragon. The player's avatar sits on the back.
 * Direction conventions: yaw 0 faces -Z (like the camera). Model front is local +Z, so the model is
 *   rotated by yaw + PI. "pit" is the nose angle (positive = nose up).
 * IMPROVE: real skeleton animation from a Blender model, dragon eggs and taming, other creatures
 *   attacking dragons, passengers in multiplayer (send mount state to the server).
 */
import * as THREE from 'three';
import { clamp, hash2 } from '../shared/util.js';
import { WORLD_SIZE } from '../shared/constants.js';

const PALETTES = {
  red:    { body: 0xb02a20, belly: 0xe2a24e, wing: 0x7e1510, horn: 0xeadfc0, eye: 0xffd24a, name: 'Red Dragon' },
  blue:   { body: 0x2f62b8, belly: 0xb8d4f0, wing: 0x1f3f80, horn: 0xe8e8ee, eye: 0xa0f0ff, name: 'Blue Dragon' },
  green:  { body: 0x2f8a3a, belly: 0xd8d27a, wing: 0x1c5c26, horn: 0xe8e0b8, eye: 0xffee55, name: 'Green Dragon' },
  gold:   { body: 0xd8a820, belly: 0xfff0b0, wing: 0xa87a10, horn: 0xffffff, eye: 0xff6a20, name: 'Golden Dragon' },
  white:  { body: 0xf0f2f6, belly: 0xffffff, wing: 0xc8d4e4, horn: 0xbfd8ff, eye: 0x66c8ff, name: 'White Dragon' },
  black:  { body: 0x25252c, belly: 0x55444a, wing: 0x15151a, horn: 0x9a8f88, eye: 0xff2a2a, name: 'Black Dragon' },
  silver: { body: 0xaab4c4, belly: 0xe8eef8, wing: 0x7f8aa0, horn: 0xffffff, eye: 0x7ad8ff, name: 'Silver Dragon' },
  wyvern: { body: 0x6a4a30, belly: 0xc8b080, wing: 0x4a3020, horn: 0xd8cfae, eye: 0xff9a2a, name: 'Wyvern' },
  chinese: { body: 0xd8301f, belly: 0xffc83a, wing: 0xffc83a, horn: 0xfff2c8, eye: 0xffffff, name: 'Chinese Dragon' },
};
export const DRAGON_KINDS = Object.keys(PALETTES);

const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true, ...o });

/* a tapered cone lying along +Z, length L, radius r0 at the start and r1 at the end */
function seg(L, r0, r1, mat) {
  const g = new THREE.CylinderGeometry(r1, r0, L, 8, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, L / 2);
  return new THREE.Mesh(g, mat);
}

/* one wing: an arm, a finger bone and a membrane of triangles */
function makeWing(P, span, side) {
  const root = new THREE.Group(), bone = std(P.body), skin = std(P.wing, { side: THREE.DoubleSide, roughness: 0.9 });
  const arm = seg(span * 0.5, 0.35, 0.22, bone); arm.rotation.y = side * Math.PI / 2; root.add(arm);
  const elbow = new THREE.Group(); elbow.position.set(side * span * 0.5, 0, 0); root.add(elbow);
  const fore = seg(span * 0.5, 0.22, 0.08, bone); fore.rotation.y = side * Math.PI / 2; fore.rotation.z = 0; elbow.add(fore);
  /* membrane: fan from the body to the finger tips (flat triangles, double sided) */
  const v = [], s = side;
  const pts = [[0, 0, 1.2], [s * span * 0.5, 0, 0.2], [s * span, 0, -0.6], [s * span * 0.78, 0, -span * 0.32], [s * span * 0.5, 0, -span * 0.4], [s * span * 0.2, 0, -span * 0.3], [0, 0, -span * 0.45]];
  for (let i = 1; i < pts.length - 1; i++) v.push(...pts[0], ...pts[i], ...pts[i + 1]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, skin); m.castShadow = false; root.add(m);
  root.userData.elbow = elbow;
  return root;
}

export function makeDragon(kind = 'red') {
  const P = PALETTES[kind] || PALETTES.red, g = new THREE.Group(), body = std(P.body), belly = std(P.belly), horn = std(P.horn);
  const D = { group: g, kind, name: P.name, wings: [], tail: [], neck: [], legs: [], chinese: kind === 'chinese' };
  const eyeM = new THREE.MeshBasicMaterial({ color: P.eye });
  const makeHead = (scale = 1) => {
    const h = new THREE.Group();
    const skull = seg(1.4 * scale, 0.55 * scale, 0.35 * scale, body); h.add(skull);
    const jaw = seg(1.2 * scale, 0.3 * scale, 0.18 * scale, belly); jaw.position.set(0, -0.28 * scale, 0.15); h.add(jaw); D.jaw = jaw;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 6, 5), eyeM); eye.position.set(sx * 0.3 * scale, 0.2 * scale, 0.55 * scale); h.add(eye);
      const hr = seg(0.95 * scale, 0.14 * scale, 0.02, horn); hr.position.set(sx * 0.25 * scale, 0.3 * scale, 0.1 * scale); hr.rotation.set(-0.7, sx * 0.3, 0); h.add(hr);
      if (kind === 'chinese') { const wh = seg(2.2 * scale, 0.03, 0.01, std(0xffe08a)); wh.position.set(sx * 0.2 * scale, -0.1 * scale, 1.3 * scale); wh.rotation.set(0.3, sx * 0.9, 0); h.add(wh); }
    }
    const mouth = new THREE.Object3D(); mouth.position.set(0, -0.05 * scale, 1.4 * scale); h.add(mouth); D.mouth = mouth;
    return h;
  };

  if (kind === 'chinese') {
    /* a long serpent: 30 linked segments that undulate */
    let parent = g; const N = 30;
    for (let i = 0; i < N; i++) {
      const r = 0.95 * (1 - i / N * 0.8) + 0.1, L = 1.8;
      const s = seg(L, r, r * 0.93, i % 2 ? body : std(0xe84a2a)); s.position.z = i ? L : 0;
      const pivot = new THREE.Group(); pivot.position.z = i ? L : 0; pivot.add(new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), body)); s.position.z = 0; pivot.add(s);
      if (i % 3 === 0 && i < N - 3) { const mane = seg(r * 1.6, 0.16, 0.03, std(0xffc83a)); mane.position.set(0, r * 0.85, 0.2); mane.rotation.x = -1.1; pivot.add(mane); }
      parent.add(pivot); D.tail.push(pivot); parent = pivot;
    }
    /* head at the FRONT: the chain runs backwards (-Z), so build the chain mirrored */
    g.children[0].rotation.y = Math.PI;                       // chain points to -Z (behind)
    const head = makeHead(1.6); head.position.set(0, 0.1, 0.4); g.add(head); D.head = head;
    D.saddle = new THREE.Object3D(); D.saddle.position.set(0, 1.35, -1); g.add(D.saddle); D.size = 3.2; D.speed = 34;
    return D;
  }

  const wyv = kind === 'wyvern', S = wyv ? 0.85 : 1;
  /* trunk */
  const trunk = seg(5.2 * S, 1.3 * S, 1.0 * S, body); trunk.position.z = -2.4; g.add(trunk);
  const bel = seg(4.6 * S, 1.0 * S, 0.8 * S, belly); bel.position.set(0, -0.5 * S, -2.2); g.add(bel);
  for (let i = 0; i < 6; i++) { const sp = seg(0.7, 0.14, 0.01, horn); sp.position.set(0, 1.15 * S, 1.6 - i * 0.85); sp.rotation.x = -1.2; g.add(sp); }
  /* neck + head */
  let parent = g;
  let z = 2.7 * S;
  for (let i = 0; i < 3; i++) { const p = new THREE.Group(); p.position.set(0, 0.2, i ? 1.1 : z); p.add(seg(1.15, 0.7 - i * 0.1, 0.6 - i * 0.1, body)); parent.add(p); D.neck.push(p); parent = p; }
  const head = makeHead(wyv ? 0.9 : 1); head.position.z = 1.1; parent.add(head); D.head = head;
  /* tail */
  parent = g; z = -5.2 * S;
  for (let i = 0; i < 9; i++) { const r = 0.95 * S * (1 - i * 0.1) + 0.05; const p = new THREE.Group(); p.position.set(0, 0, i ? 1.9 * -1 : z); { const s2 = seg(1.9, r, r * 0.88, body); s2.rotation.y = Math.PI; p.add(s2); } parent.add(p); D.tail.push(p); parent = p; }
  const tip = seg(1.4, 0.4, 0.02, horn); tip.rotation.y = Math.PI; tip.position.z = -1.9; parent.add(tip);
  /* wings */
  const span = wyv ? 11 : 9;
  for (const side of [-1, 1]) { const w = makeWing(P, span, side); w.position.set(side * 0.9, 0.9, 0.9); g.add(w); D.wings.push(w); }
  /* legs */
  const legPos = wyv ? [[-0.9, -1.8]] : [[-0.9, 1.3], [-0.9, -2.6]];
  for (const [lx, lz] of legPos) for (const sx of [-1, 1]) { const leg = seg(2.0 * S, 0.45, 0.3, body); leg.position.set(sx * 0.9, -0.7, lz); leg.rotation.x = 1.9; g.add(leg); D.legs.push(leg); }
  D.saddle = new THREE.Object3D(); D.saddle.position.set(0, 1.45 * S, 1.3 * S); g.add(D.saddle);
  D.size = 5; D.speed = wyv ? 30 : 26;
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return D;
}

/* ---------------------------------------------------------------------------------------- */
export class Dragons {
  constructor(game) { this.g = game; this.list = []; this.mount = null; this.breath = null; this.ignite = 0; }

  attach(W) {
    this.W = W; this.list = []; this.mount = null; this.group = new THREE.Group(); W.scene.add(this.group);
    const w = W.world, seed = w.seed, kinds = DRAGON_KINDS;
    const add = (x, z, kind, state, yOff = 0) => {
      const d = makeDragon(kind); d.x = x; d.z = z; d.y = w.height(x, z) + 2.6 + yOff; d.yaw = hash2(x | 0, z | 0, 9) * 6.28; d.pit = 0; d.bank = 0; d.state = state; d.t = hash2(z | 0, x | 0, 3) * 20; d.v = 0; d.home = { x, z };
      d.group.scale.setScalar(kind === 'chinese' ? 1.2 : 1); this.group.add(d.group); this.list.push(d); this.place(d); return d;
    };
    /* three near the start city so the player finds one quickly */
    const st = w.start;
    add(st.x + 160, st.z - 120, 'red', 'perch'); add(st.x - 200, st.z + 220, 'gold', 'perch'); add(st.x + 40, st.z - 330, 'chinese', 'perch');
    this.patrolStart = add(st.x, st.z, 'wyvern', 'circle', 140); this.patrolStart.home = { x: st.x, z: st.z };
    /* the rest sit on high ground all over the country */
    let tries = 0, n = 0;
    while (n < 10 && tries++ < 3000) {
      const x = 25000 + hash2(tries, 1, seed) * 50000, z = 25000 + hash2(tries, 2, seed) * 50000;
      const h = w.height(x, z); if (h < 220 || w.lakeAt(x, z)) continue;
      add(x, z, kinds[n % kinds.length], n % 3 === 0 ? 'circle' : 'perch', n % 3 === 0 ? 120 : 0); n++;
    }
  }
  detach() { this.mount = null; this.list = []; this.group = null; }

  place(d) {
    const g = d.group; g.position.set(d.x, d.y, d.z); g.rotation.order = 'YXZ'; g.rotation.set(-d.pit, d.yaw + Math.PI, d.bank);
  }
  /* animate wings, tail and neck. flap = 0..1 how hard to flap */
  pose(d, dt, flap) {
    d.t += dt; const t = d.t;
    for (let i = 0; i < d.wings.length; i++) {
      const w = d.wings[i], side = i ? 1 : -1, a = Math.sin(t * (2.5 + flap * 4)) * (0.25 + flap * 0.65);
      w.rotation.z = side * -a - (flap > 0 ? 0 : -0.5 * side) * -1 * 0.0 + (flap > 0 ? 0 : side * 0.9);   // folded when not flapping
      w.userData.elbow.rotation.z = side * -a * 0.5;
    }
    for (let i = 0; i < d.tail.length; i++) d.tail[i].rotation.y = Math.sin(t * (d.chinese ? 3 : 1.4) - i * (d.chinese ? 0.45 : 0.35)) * (d.chinese ? 0.28 : 0.12);
    for (let i = 0; i < d.neck.length; i++) { d.neck[i].rotation.x = -0.28 + Math.sin(t * 0.9 + i) * 0.05; d.neck[i].rotation.y = Math.sin(t * 0.5 + i) * 0.08; }
    if (d.jaw) d.jaw.rotation.x = this.mount === d && this.breath ? 0.5 : 0.04 + Math.sin(t * 1.6) * 0.03;
    for (let i = 0; i < d.legs.length; i++) d.legs[i].rotation.x = flap > 0 ? 2.5 : 1.9;
  }

  /* idle dragons: perched ones sway and sleep, circling ones patrol */
  update(dt) {
    if (!this.group) return;
    const w = this.W.world, cam = this.g.camera.position;
    for (const d of this.list) {
      if (d === this.mount) continue;
      const near = Math.hypot(d.x - cam.x, d.z - cam.z) < 1500;
      if (!near) { d.group.visible = false; continue; } d.group.visible = true;
      if (d.state === 'circle') {
        const R = 260, a = d.t * 0.12 * (d.home.x % 2 ? 1 : -1);
        const nx = d.home.x + Math.cos(a) * R, nz = d.home.z + Math.sin(a) * R; const dx = nx - d.x, dz = nz - d.z;
        d.yaw = Math.atan2(-dx, -dz); d.x = nx; d.z = nz; d.y += (w.height(nx, nz) + 110 - d.y) * Math.min(1, dt); d.bank = (d.home.x % 2 ? -1 : 1) * 0.35 * -1; d.pit = 0.05;
        this.pose(d, dt, 0.55);
      } else {
        d.y = w.height(d.x, d.z) + 2.6; d.pit = 0; d.bank = 0; this.pose(d, dt * 0.4, 0);
      }
      this.place(d);
    }
  }

  nearest(p, r = 9) { let best = null, bd = r * r; for (const d of this.list) { if (d.state === 'circle' && d !== this.mount) continue; const dd = (d.x - p.x) ** 2 + (d.z - p.z) ** 2; if (dd < bd && Math.abs(d.y - p.y) < 9) { bd = dd; best = d; } } return best; }

  /* ---------------- riding ---------------- */
  start(d) {
    const g = this.g, pl = g.player; this.mount = d; d.state = 'ride'; d.v = 14; d.yaw = pl.yaw + Math.PI; d.pit = 0.15; d.bank = 0; d.t = 0;
    if (g.quests) g.quests.event('ride');
    pl.avatar.group.visible = true; g.audio.play('roar'); g.spells.shake(0.3);
    g.ui.toast(`${d.name}:  mouse = steer · W/S = speed · Space up · Shift down · click = fire · F = land`);
  }
  /* called every frame while riding. Returns false when the ride ended. */
  step(dt) {
    const g = this.g, d = this.mount, I = g.input, S = g.settings, w = this.W.world, pl = g.player;
    const sens = 0.0022 * S.sensitivity;
    d.yaw -= I.dx * sens; d.pit = clamp(d.pit - I.dy * sens * (S.invertY ? -1 : 1) * 0.7, -0.9, 0.9);
    const fwd = (I.down('KeyW') || I.down('ArrowUp') ? 1 : 0) - (I.down('KeyS') || I.down('ArrowDown') ? 1 : 0);
    const target = d.speed * (fwd > 0 ? 1.8 : fwd < 0 ? 0.35 : 1); d.v += (target - d.v) * Math.min(1, dt * 1.2);
    const up = (I.down('Space') ? 1 : 0) - (I.down('ShiftLeft') || I.down('ShiftRight') ? 1 : 0);
    const turn = -I.dx * sens;
    d.bank += ((-clamp(turn * 25, -0.6, 0.6)) - d.bank) * Math.min(1, dt * 4);
    const cp = Math.cos(d.pit);
    d.x += -Math.sin(d.yaw) * cp * d.v * dt; d.z += -Math.cos(d.yaw) * cp * d.v * dt; d.y += (Math.sin(d.pit) * d.v + up * 16) * dt;
    const E = 1200; d.x = clamp(d.x, E, WORLD_SIZE - E); d.z = clamp(d.z, E, WORLD_SIZE - E);
    const gy = w.height(d.x, d.z); const water = Math.max(gy, 0);
    if (d.y < water + 3.2) { d.y = water + 3.2; if (d.pit < 0) d.pit *= 0.5; }
    d.y = Math.min(d.y, 1800);
    this.pose(d, dt, d.v > 6 ? clamp(0.45 + (d.y - gy < 6 ? 0.2 : 0) + fwd * 0.25 + up * 0.15, 0, 1) : 0.2);
    this.place(d);
    /* player rides on the saddle */
    d.group.updateMatrixWorld(true); const sp = new THREE.Vector3(); d.saddle.getWorldPosition(sp);
    pl.pos.set(sp.x, sp.y - 0.4, sp.z); pl.yaw = d.yaw; pl.vel && pl.vel.set(0, 0, 0);
    pl.avatar.group.position.set(sp.x, sp.y, sp.z); pl.avatar.group.rotation.set(0, d.yaw + Math.PI, 0); pl.avatar.yOff = 0; pl.avatar.animate(dt, 0, 'sit');
    pl.camPos.copy(g.camera.position);
    /* camera behind and above, looking along the flight direction */
    const back = new THREE.Vector3(Math.sin(d.yaw) * cp, -Math.sin(d.pit) * 0.6, Math.cos(d.yaw) * cp);
    const want = new THREE.Vector3(d.x, d.y + 3.5, d.z).addScaledVector(back, d.chinese ? 22 : 17); want.y += 5;
    const gc = w.height(want.x, want.z) + 2; if (want.y < gc) want.y = gc;
    g.camera.position.lerp(want, 1 - Math.exp(-6 * dt)); if (g.camera.position.distanceTo(want) > 60) g.camera.position.copy(want);
    g.camera.lookAt(d.x - Math.sin(d.yaw) * 20, d.y + 2 + Math.sin(d.pit) * 20, d.z - Math.cos(d.yaw) * 20);
    /* fire breath while the mouse button is held */
    const wantBreath = I.mouseDown && g.spells.mana >= 0;
    this.fireStep(d, dt, wantBreath);
    g.audio.ambient(clamp(d.y / 300, 0, 1), d.v * 0.8);
    return true;
  }
  /* Fire breath = a stream of small flame blobs (pixelfx "fireball" effect) shot from the mouth.
     Each blob flies forward for a moment and fades; together they look like a jet of fire from any camera angle. */
  fireStep(d, dt, on) {
    const g = this.g; this.streams = this.streams || [];
    const m = new THREE.Vector3(); d.mouth.getWorldPosition(m);
    const f = new THREE.Vector3(-Math.sin(d.yaw) * Math.cos(d.pit), Math.sin(d.pit), -Math.cos(d.yaw) * Math.cos(d.pit));
    if (on) {
      this.breath = true; this.puffT = (this.puffT || 0) - dt; this.ignite -= dt;
      if (this.puffT <= 0) {
        this.puffT = 0.07;
        const fx = g.w.fx.play('fire/fireball', { pos: m.clone(), mpp: 0.09 + Math.random() * 0.05, life: 0.55, opts: { radius: 1 } });
        this.streams.push({ fx, pos: m.clone(), v: f.clone().multiplyScalar(d.v + 55 + Math.random() * 15), age: 0 });
      }
      if (this.ignite <= 0) {
        this.ignite = 0.28; g.audio.play('fire');
        const w = this.W.world;                                   // where does the flame meet the ground (up to 100 m ahead)?
        for (let t = 10; t <= 100; t += 5) { const x = m.x + f.x * t, y = m.y + f.y * t, z = m.z + f.z * t; if (y < w.height(x, z) + 1) { g.spells.burn(x, z, 7); g.spells.hurt(x, z, 8, 25); break; } }
      }
    } else this.breath = null;
    for (let i = this.streams.length - 1; i >= 0; i--) {
      const s = this.streams[i]; s.age += dt; s.pos.addScaledVector(s.v, dt); s.fx.pos.copy(s.pos);
      if (s.age > 0.6) this.streams.splice(i, 1);
    }
  }
  /* F while riding: land if close to the ground */
  land() {
    const g = this.g, d = this.mount, w = this.W.world, pl = g.player;
    const alt = d.y - w.height(d.x, d.z);
    if (alt > 14) return g.ui.toast('Fly lower to land (hold Shift)');
    this.breath = null;
    const gy = w.height(d.x, d.z); d.y = gy + 2.6; d.pit = 0; d.bank = 0; d.state = 'perch'; this.mount = null; this.place(d);
    const px = d.x + Math.cos(d.yaw) * 6, pz = d.z - Math.sin(d.yaw) * 6, q = w.isSafe(px, pz) ? { x: px, z: pz } : w.nearestSafe(px, pz);
    pl.avatar.group.rotation.set(0, 0, 0);
    pl.teleport(q.x, w.height(q.x, q.z) + 0.4, q.z); pl.yaw = d.yaw; pl.pitch = 0.3;
    g.audio.play('land'); g.ui.toast('Landed. Press F next to the dragon to ride again');
  }
}
