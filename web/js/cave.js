/*
 * web/js/cave.js - builds the inside of a cave when you walk through a cave door
 * ------------------------------------------------------------------------------
 * WHY: you asked for caves ("small big caves"). Real tunnels inside a heightmap mountain are
 *      hard, so a cave is a separate underground room far below the world (y = -600). You
 *      walk into the door, the screen fades, and you appear inside. Leaving puts you back
 *      outside the same door. This avoids all "stuck in the mountain" bugs.
 * HOW: from the cave's seed we make:
 *   - a floor height function (noise, rising into walls at the edge of the room),
 *   - a ceiling surface with stalactites hanging from it, stalagmites on the floor,
 *   - underground pools where the floor is low,
 *   - glowing crystals placed by shared/worldgen.js caveCrystals() with matching coloured lights,
 *   - a glowing exit portal at the south end of the room.
 *   Style depends on where the cave is: ice caves under snow mountains, lava caves in the
 *   volcano, rocky caves elsewhere.
 * IMPROVE: branching tunnels, bigger chambers with bridges, underground rivers, bats and
 *      echo sound, cave-only rare crystals and a boss or treasure room.
 */
import * as THREE from 'three';
import { makeNoise, fbm, smoothstep, clamp, makeRng } from '../shared/util.js';
import { CAVE_Y, ELEMENTS } from '../shared/constants.js';

export const CAVE_R = 58;               // playable radius
export const CAVE_EXIT = { x: 0, z: -50 };
export const CAVE_ENTRY = { x: 0, z: -43 };

const STYLE = {
  volcano: { floor: [0.16, 0.1, 0.1], ceil: [0.2, 0.12, 0.1], tint: 0x1a0c08, lava: true, light: 0xff6a2a },
  alps: { floor: [0.72, 0.82, 0.9], ceil: [0.55, 0.68, 0.8], tint: 0x07101c, ice: true, light: 0x7ad0ff },
  tasalps: { floor: [0.72, 0.82, 0.9], ceil: [0.55, 0.68, 0.8], tint: 0x07101c, ice: true, light: 0x7ad0ff },
  default: { floor: [0.36, 0.32, 0.29], ceil: [0.28, 0.25, 0.23], tint: 0x06080e, light: 0x8a7aff },
};

export class CaveRoom {
  constructor(scene, world, cave) {
    this.scene = scene; this.cave = cave; this.world = world;
    this.noise = makeNoise(cave.seed | 0); this.style = STYLE[cave.range] || STYLE.default;
    this.group = new THREE.Group(); this.group.position.y = CAVE_Y; scene.add(this.group);
    this.crystals = world.caveCrystals(cave).map((c) => ({ ...c, y: this.floorY(c.x, c.z) + CAVE_Y + 0.4 }));
    /* keep crystals out of the water */
    this.crystals = this.crystals.filter((c) => this.floorY(c.x, c.z) > -0.6);
    this.build();
  }

  floorY(x, z) {
    const r = Math.hypot(x, z);
    const open = 1 - smoothstep(30, 50, Math.hypot(x - CAVE_EXIT.x, z - CAVE_EXIT.z)) * 0;       // (kept for future tuning)
    let h = fbm(this.noise, x / 22, z / 22, 3) * 4.2 + this.noise(x / 6, z / 6) * 0.5;
    /* flat landing zone near the exit */
    const dEx = Math.hypot(x - CAVE_ENTRY.x, z - CAVE_ENTRY.z);
    h = h * smoothstep(3, 14, dEx);
    h += smoothstep(CAVE_R - 4, CAVE_R + 8, r) * 40;
    return h;
  }
  ceilY(x, z) { return 15 + this.noise(x / 17 + 40, z / 17) * 4 + this.noise(x / 5, z / 5) * 0.8 - smoothstep(30, 62, Math.hypot(x, z)) * 6; }

  build() {
    const S = this.style, N = 110, SIZE = 150, step = SIZE / N, half = SIZE / 2;
    const mk = (fn, colBase, sideFlip) => {
      const pos = new Float32Array((N + 1) * (N + 1) * 3), col = new Float32Array((N + 1) * (N + 1) * 3), idx = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = -half + i * step, z = -half + j * step, y = fn(x, z), k = (j * (N + 1) + i) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        let f = 0.85 + this.noise(x / 3, z / 3 + 9) * 0.15;
        let r = colBase[0] * f, g = colBase[1] * f, b = colBase[2] * f;
        if (S.lava && sideFlip === 0) { const v = 1 - Math.abs(this.noise(x / 11 + 3, z / 11)); const veins = smoothstep(0.9, 0.97, v); r = r + veins * 1.0; g = g + veins * 0.35; b += veins * 0.02; }
        col[k] = r; col[k + 1] = g; col[k + 2] = b;
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if (sideFlip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const mat = (rough) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, flatShading: false, side: THREE.DoubleSide, emissive: S.lava ? 0x2a0a00 : 0x000000, emissiveIntensity: S.lava ? 0.6 : 0 });
    const floor = new THREE.Mesh(mk((x, z) => this.floorY(x, z), S.floor, 0), mat(S.ice ? 0.25 : 0.95)); floor.receiveShadow = false;
    const ceil = new THREE.Mesh(mk((x, z) => this.ceilY(x, z), S.ceil, 1), mat(S.ice ? 0.3 : 0.95));
    this.group.add(floor, ceil);

    /* stalactites + stalagmites (instanced cones) */
    const rng = makeRng(this.cave.seed ^ 77);
    const coneG = new THREE.ConeGeometry(0.6, 1, 6); coneG.translate(0, 0.5, 0);
    const mites = new THREE.InstancedMesh(coneG, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...S.floor).multiplyScalar(1.15), roughness: 0.9, flatShading: true }), 70);
    const tites = new THREE.InstancedMesh(coneG, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...S.ceil).multiplyScalar(1.2), roughness: 0.9, flatShading: true }), 110);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    let a = 0, b = 0;
    for (let k = 0; k < 400 && (a < 70 || b < 110); k++) {
      const ang = rng() * 6.283, rad = Math.sqrt(rng()) * (CAVE_R - 3), x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (Math.hypot(x - CAVE_ENTRY.x, z - CAVE_ENTRY.z) < 8) continue;
      const s = 0.8 + rng() * 1.6;
      if (k % 3 === 0 && a < 70) { const y = this.floorY(x, z); if (y < -0.5) continue; m.compose(new THREE.Vector3(x, y - 0.2, z), q.identity(), new THREE.Vector3(s, s * (1.5 + rng() * 2.5), s)); mites.setMatrixAt(a++, m); }
      else if (b < 110) { const y = this.ceilY(x, z); m.compose(new THREE.Vector3(x, y + 0.3, z), flip, new THREE.Vector3(s, s * (2 + rng() * 3.5), s)); tites.setMatrixAt(b++, m); }
    }
    mites.count = a; tites.count = b; this.group.add(mites, tites);

    /* pools */
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshStandardMaterial({ color: S.lava ? 0xff5a10 : 0x2a7a9a, emissive: S.lava ? 0xff3a00 : 0x0a2a3a, emissiveIntensity: S.lava ? 1.3 : 0.4, roughness: 0.1, metalness: 0.1, transparent: true, opacity: S.lava ? 0.95 : 0.7 }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = -1.0; this.group.add(pool); this.pool = pool;

    /* lights: a few coloured ones near crystals, plus a soft one near the entry */
    this.lights = [];
    const seen = new Set();
    const addLight = (x, y, z, color, intensity, dist) => { const l = new THREE.PointLight(color, intensity, dist, 1.6); l.position.set(x, y, z); this.group.add(l); this.lights.push(l); };
    addLight(CAVE_ENTRY.x, 6, CAVE_ENTRY.z + 4, S.light, 90, 60);
    for (const c of this.crystals) { if (this.lights.length >= 7) break; if (seen.has(c.type)) continue; seen.add(c.type); addLight(c.x, this.floorY(c.x, c.z) + 3, c.z, ELEMENTS[c.type].color, 120, 55); }
    addLight(0, 10, 12, S.light, 50, 80);

    /* exit portal: arch + glow */
    const frame = new THREE.Group(); const stone = new THREE.MeshStandardMaterial({ color: 0x6e6a64, roughness: 0.9, flatShading: true });
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6, 1.6), stone); p.position.set(sx * 2.5, 3, 0); frame.add(p); }
    const lin = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.2, 1.6), stone); lin.position.y = 6.2; frame.add(lin);
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.6), new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.9, side: THREE.DoubleSide })); portal.position.y = 2.9; frame.add(portal);
    frame.position.set(CAVE_EXIT.x, this.floorY(CAVE_EXIT.x, CAVE_EXIT.z) - 0.2, CAVE_EXIT.z - 1.2); this.group.add(frame);
    this.exitLight = new THREE.PointLight(0xfff2c8, 70, 40, 1.4); this.exitLight.position.set(CAVE_EXIT.x, 3.5, CAVE_EXIT.z + 1); this.group.add(this.exitLight);
  }

  /* Cave surface height in WORLD coordinates (for the player's feet). */
  groundY(x, z) { return this.floorY(x, z) + CAVE_Y; }
  inWater(x, z) { return this.floorY(x, z) < -1.0; }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
}
