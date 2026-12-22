/*
 * shared/layout.js - decides where every building, street and lamp post of a town goes
 * -------------------------------------------------------------------------------------
 * WHY this file exists:
 *   Towns must be the same for every player AND must be able to grow while the NPCs
 *   build new houses. So layout is plain data (a list of buildings) produced from the
 *   town's seed. The renderer only turns that data into 3D shapes.
 *
 * HOW it works:
 *   - A town has a central plaza. Streets run outwards like spokes of a wheel and one
 *     ring road circles the plaza (this looks like many real 1800s towns).
 *   - Buildings are placed along both sides of each street, facing the street.
 *   - Cities get tall brick row-houses (3-5 floors), a town hall with a clock tower,
 *     a factory with a chimney, warehouses and a church. Villages get cottages, a
 *     church, an inn, a well, windmill and farms. Ruins get broken walls and columns.
 *   - proposeBuilding() is used later by NPC builders to find a free spot.
 *
 * Building record:
 *   { id, type, x, z, rot, w, d, floors, mat, roof, shop, progress }
 *   rot is the yaw (turn around the up axis). The "front" of a building points to
 *   world direction (sin(rot), cos(rot)).
 *
 * HOW TO IMPROVE:
 *   - Add curved streets, canals and bridges.
 *   - Use real 1800s street plans (grid for colonial towns, organic for old ones).
 */

import { makeRng, clamp } from './util.js';
import { landmarkFor, LANDMARKS } from './themes.js';

export const FLOOR_H = 3.3;

/* Basic sizes per type: [width, depth, minFloors, maxFloors] */
const SIZES = {
  house:     [7, 7, 1, 2],
  rowhouse:  [6.5, 9, 3, 5],
  shop:      [8, 8, 2, 2],
  tavern:    [12, 9, 2, 2],
  church:    [9, 20, 1, 1],
  townhall:  [24, 14, 3, 3],
  factory:   [20, 14, 2, 3],
  warehouse: [16, 12, 1, 2],
  farmhouse: [9, 7, 1, 2],
  barn:      [14, 10, 1, 1],
  windmill:  [8, 8, 1, 1],
  well:      [3, 3, 1, 1],
  lighthouse:[7, 7, 1, 1],
  tent:      [7, 6, 1, 1],
  ruinwall:  [10, 2, 1, 2],
  column:    [1.6, 1.6, 1, 2],
  landmark:  [10, 10, 1, 1],      // famous building; real size comes from LANDMARKS[opts.lm].foot
};

/* 2D oriented-box overlap test (SAT). 'pad' adds a safety gap in metres. */
export function obbOverlap(a, b, pad = 1.5) {
  const axes = [];
  for (const o of [a, b]) {
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    axes.push([c, -s], [s, c]);               // local x axis and local z axis in world space
  }
  const corners = (o) => {
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    const hw = o.w / 2 + pad / 2, hd = o.d / 2 + pad / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [o.x + lx * c + lz * s, o.z - lx * s + lz * c]);
  };
  const ca = corners(a), cb = corners(b);
  for (const [ax, az] of axes) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [x, z] of ca) { const p = x * ax + z * az; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const [x, z] of cb) { const p = x * ax + z * az; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

/* Is the point (px,pz) inside the building's footprint (plus margin)? Used for player collision. */
export function pointInBuilding(b, px, pz, margin = 0) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const dx = px - b.x, dz = pz - b.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;      // into local space
  return Math.abs(lx) < b.w / 2 + margin && Math.abs(lz) < b.d / 2 + margin;
}

export function makeBuilding(id, type, x, z, rot, rng, opts = {}) {
  const [w0, d0, f0, f1] = SIZES[type];
  const jitter = type === 'well' || type === 'column' ? 1 : 0.9 + rng() * 0.25;
  return {
    id, type, x, z, rot,
    w: opts.w || w0 * jitter, d: opts.d || d0 * jitter,
    floors: opts.floors || f0 + Math.floor(rng() * (f1 - f0 + 1)),
    mat: opts.mat != null ? opts.mat : Math.floor(rng() * 4),       // brick / stone / plaster / timber palette
    roof: opts.roof || (rng() < 0.2 ? 'hip' : 'gable'),
    shop: !!opts.shop,
    progress: opts.progress != null ? opts.progress : 1,
    lm: opts.lm || null,
  };
}

/* Town centre helper: is (x,z) usable ground for a building of this size? */
function groundOk(world, x, z, margin = 6) {
  const h = world.height(x, z);
  if (h < 2.2) return false;
  if (world.lakeAt(x, z)) return false;
  return world.slope(x, z, 4) < 0.28 || margin < 0;
}

/* ========== main layout ========== */
export function layoutSettlement(world, s) {
  const rng = makeRng(s.seed);
  const B = [], roads = [], props = [];
  let n = 0;
  const id = () => `${s.id}_b${n++}`;
  const add = (type, x, z, rot, opts = {}) => {
    const b = makeBuilding(id(), type, x, z, rot, rng, opts);
    if (!groundOk(world, x, z)) { n--; return null; }
    if (B.some((o) => obbOverlap(b, o, 2))) { n--; return null; }
    if (Math.hypot(x - s.x, z - s.z) > s.radius * 1.35) { n--; return null; }
    B.push(b);
    return b;
  };
  const faceTo = (fx, fz) => Math.atan2(fx, fz);

  if (s.kind === 'ruin') return layoutRuin(world, s, rng, B, props, add);

  const city = s.kind === 'city';
  const R = s.radius;
  /* --- plaza + centrepieces --- */
  props.push({ type: 'plaza', x: s.x, z: s.z, r: city ? 26 : 16 });
  props.push({ type: 'well', x: s.x, z: s.z });
  if (city) {
    add('townhall', s.x, s.z - 36, faceTo(0, 1), { floors: 3, mat: 1, roof: 'hip' });
    add('church', s.x + 48, s.z + 6, faceTo(-1, 0), { mat: 1 });
  } else {
    add('church', s.x, s.z - 28, faceTo(0, 1), { mat: 1 });
  }
  add('tavern', s.x - (city ? 40 : 26), s.z + (city ? 8 : 4), faceTo(1, 0), { mat: 3 });
  add('shop', s.x + (city ? 38 : 24), s.z + (city ? -14 : 8), faceTo(-1, 0), { shop: true, mat: 0 });
  if (city) {
    add('shop', s.x - 18, s.z + 42, faceTo(0, -1), { shop: true, mat: 2 });
    add('shop', s.x + 20, s.z + 42, faceTo(0, -1), { shop: true, mat: 0 });
  }

  /* --- streets (spokes) --- */
  const spokes = city ? 7 : 4;
  const baseA = rng() * Math.PI * 2;
  const startR = city ? 34 : 20;
  /* --- famous landmark: stands in the gap between two streets, just outside the plaza --- */
  const lmKey = landmarkFor(world, s);
  if (lmKey) {
    const foot = LANDMARKS[lmKey].foot, gapA = baseA + Math.PI / spokes;
    for (const extra of [0, 14, 30]) {
      const rr = startR + foot * 0.72 + 8 + extra;
      if (add('landmark', s.x + Math.cos(gapA) * rr, s.z + Math.sin(gapA) * rr, faceTo(-Math.cos(gapA), -Math.sin(gapA)), { w: foot, d: foot, lm: lmKey, floors: 1 })) break;
    }
  }
  for (let k = 0; k < spokes; k++) {
    const a = baseA + (k / spokes) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const ux = Math.cos(a), uz = Math.sin(a), nx = -uz, nz = ux;
    const w = city ? 8 : 6;
    roads.push({ w, pts: [[s.x + ux * (startR - 8), s.z + uz * (startR - 8)], [s.x + ux * R * 1.05, s.z + uz * R * 1.05]] });
    for (const side of [-1, 1]) {
      let r = startR + 4 + rng() * 6;
      while (r < R * 1.1) {
        let type;
        const t = r / R;
        if (city) {
          const p = rng();
          type = t < 0.45 ? (p < 0.75 ? 'rowhouse' : p < 0.9 ? 'shop' : 'tavern')
               : t < 0.8 ? (p < 0.45 ? 'rowhouse' : p < 0.7 ? 'house' : p < 0.85 ? 'warehouse' : 'factory')
               : (p < 0.5 ? 'house' : p < 0.75 ? 'warehouse' : p < 0.9 ? 'factory' : 'farmhouse');
        } else {
          const p = rng();
          type = t < 0.6 ? (p < 0.85 ? 'house' : 'shop') : (p < 0.6 ? 'house' : p < 0.8 ? 'farmhouse' : 'barn');
        }
        const proto = makeBuilding('tmp', type, 0, 0, 0, rng);
        const off = w / 2 + proto.d / 2 + 1.5;
        const bx = s.x + ux * r + nx * side * off, bz = s.z + uz * r + nz * side * off;
        const rot = faceTo(-nx * side, -nz * side);
        add(type, bx, bz, rot, { shop: type === 'shop' && rng() < 0.4, floors: type === proto.type ? proto.floors : undefined });
        r += proto.w + 2.5 + rng() * 3;
      }
    }
    /* lamp posts every ~24 m along the street */
    for (let r = startR; r < R; r += 24) props.push({ type: 'lamp', x: s.x + ux * r + nx * (w / 2 + 0.6), z: s.z + uz * r + nz * (w / 2 + 0.6) });
  }

  /* --- ring road --- */
  const ringR = R * 0.6;
  const ringPts = [];
  for (let k = 0; k <= 40; k++) { const a = (k / 40) * Math.PI * 2; ringPts.push([s.x + Math.cos(a) * ringR, s.z + Math.sin(a) * ringR]); }
  roads.push({ w: city ? 7 : 5, pts: ringPts });
  const ringSteps = city ? 26 : 12;
  for (let k = 0; k < ringSteps; k++) {
    const a = (k / ringSteps) * Math.PI * 2 + 0.07;
    for (const side of [-1, 1]) {
      const rr = ringR + side * (city ? 12 : 10);
      const type = city ? (rng() < 0.6 ? 'rowhouse' : 'house') : 'house';
      add(type, s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, faceTo(-Math.cos(a) * side, -Math.sin(a) * side));
    }
  }

  /* --- extras --- */
  if (city) {
    add('factory', s.x - R * 0.78, s.z - R * 0.2, faceTo(1, 0.2), { floors: 3, mat: 0 });
    if (world.coastDist(s.x, s.z) < 900) add('lighthouse', s.x + R * 0.9, s.z + R * 0.4, 0);
  }
  add('windmill', s.x + R * 0.95, s.z - R * 0.5, rng() * 6);
  /* a few farms outside the walls for villages */
  for (let k = 0; k < (city ? 2 : 3); k++) {
    const a = rng() * Math.PI * 2, rr = R * (1.0 + rng() * 0.2);
    add('farmhouse', s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, faceTo(-Math.cos(a), -Math.sin(a)));
    add('barn', s.x + Math.cos(a + 0.18) * (rr + 6), s.z + Math.sin(a + 0.18) * (rr + 6), faceTo(-Math.cos(a), -Math.sin(a)));
  }

  /* guarantee shops */
  const need = city ? 3 : 1;
  let have = B.filter((b) => b.shop).length;
  for (const b of B) {
    if (have >= need) break;
    if (!b.shop && (b.type === 'house' || b.type === 'rowhouse')) { b.type = 'shop'; b.shop = true; b.floors = 2; b.w = 8; have++; }
  }
  return { buildings: B, roads, props };
}

function layoutRuin(world, s, rng, B, props, add) {
  props.push({ type: 'plaza', x: s.x, z: s.z, r: 9, ruin: true });
  /* ring of broken columns and walls */
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2, r = 20 + rng() * 5;
    if (k % 2) add('column', s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, rng() * 6, { floors: 1 + Math.floor(rng() * 2) });
    else add('ruinwall', s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, a + Math.PI / 2, { floors: 1 + Math.floor(rng() * 2), w: 8 + rng() * 6 });
  }
  add('ruinwall', s.x - 8, s.z - 6, 0.3, { floors: 2, w: 14 });
  add('ruinwall', s.x + 9, s.z + 7, 1.9, { floors: 1, w: 12 });
  add('tent', s.x + 4, s.z + 2, Math.PI * 0.8, { shop: true, mat: 2 });
  props.push({ type: 'altar', x: s.x - 2, z: s.z + 1 });
  return { buildings: B, roads: [], props };
}

/* ========== used by NPC builders: find a free building spot inside / near town ========== */
export function proposeBuilding(world, s, existing, type, rng) {
  const R = s.radius;
  for (let tries = 0; tries < 90; tries++) {
    const a = rng() * Math.PI * 2;
    const r = (0.28 + rng() * 0.95) * R;
    const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
    if (!groundOk(world, x, z)) continue;
    const rot = Math.atan2(-Math.cos(a), -Math.sin(a));
    const b = makeBuilding('tmp', type, x, z, rot, rng, { progress: 0 });
    if (existing.some((o) => obbOverlap(b, o, 3))) continue;
    return b;
  }
  return null;
}

export { clamp };
