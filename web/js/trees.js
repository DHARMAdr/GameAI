/*
 * web/js/trees.js - FRACTAL trees: branches that split into smaller branches, with alpha-cut leaf cards
 * ----------------------------------------------------------------------------------------
 * WHY: the old trees were a stick plus a green ball - the "Minecraft look". Real trees are fractals:
 *      a trunk splits into limbs, limbs into branches, branches into twigs, and every twig carries leaves.
 * HOW:
 *   - grow() is RECURSIVE. Each call draws one tapered branch (a 6-sided tube), then calls itself for
 *     2-3 children that are shorter, thinner and bent away from the parent. "depth" counts down; at
 *     depth 0 the branch ends in a leaf cluster. A seeded random generator makes each species unique
 *     but identical on every machine (same seed = same tree for every player).
 *   - A species is just a settings object (SPECIES): trunk size, how many children, how wide they
 *     spread, how much they reach upward (phototropism), droop, crown shape, leaf size, vines...
 *   - The result is ONE BufferGeometry with TWO material groups:
 *       group 0 = bark   (tubes, textured with the procedural bark map + bump)
 *       group 1 = leaves (crossed flat cards that show a cut-out picture from the leaf atlas)
 *     so a whole tree is 2 draw calls per kind, drawn thousands of times with InstancedMesh.
 *   - Leaf card normals point away from the crown centre, so a crown shades like a soft ball instead of
 *     a pile of flat cards. Vines are long thin cards hanging down from low branches.
 *   - makeTreeMaterials() builds the matching bark (MeshStandard + bumpMap) and leaf materials
 *     (alphaTest + alphaToCoverage = smooth cut-out edges, double sided).
 *   - lod 0 = full detail (near the player), lod 1 = fewer levels and cards (far away).
 * IMPROVE: leaves that sway in a vertex shader (wind), seasonal colours, trees that grow slowly over game
 *      days, falling leaves/fruit, billboard impostors for trees beyond 300 m, and branch collision.
 */
import * as THREE from 'three';
import { makeBark, makeLeafAtlas, LEAF_CELL } from './proctex.js';

/* each species: tweak these numbers to invent a new tree */
export const SPECIES = {
  oak:    { trunkH: 3.2, trunkR: 0.34, depth: 4, kids: [2, 3], len: 0.76, rad: 0.62, spread: 0.72, up: 0.25, droop: 0.0, leaf: 2.5, cards: 3, cell: 0, crown: 1.0, tint: [0.95, 1.05, 0.88] },
  jungle: { trunkH: 9.0, trunkR: 0.62, depth: 4, kids: [2, 3], len: 0.66, rad: 0.56, spread: 0.78, up: 0.3, droop: 0.0, leaf: 3.6, cards: 3, cell: 0, crown: 1.0, vines: 8, buttress: true, tint: [0.72, 1.0, 0.72] },
  acacia: { trunkH: 4.2, trunkR: 0.24, depth: 3, kids: [2, 3], len: 0.85, rad: 0.6, spread: 1.05, up: -0.05, droop: 0.0, leaf: 3.0, cards: 3, cell: 0, crown: 0.5, flat: true, tint: [1.05, 1.0, 0.62] },
  dead:   { trunkH: 3.0, trunkR: 0.2, depth: 4, kids: [2, 3], len: 0.72, rad: 0.6, spread: 0.9, up: 0.05, droop: 0.1, leaf: 0, cards: 0, cell: 0, crown: 1, tint: [0.8, 0.78, 0.74] },
  bush:   { trunkH: 0.25, trunkR: 0.05, depth: 2, kids: [3, 4], len: 0.9, rad: 0.7, spread: 0.95, up: 0.3, droop: 0.0, leaf: 1.2, cards: 4, cell: 0, crown: 1, tint: [0.9, 1.05, 0.85] },
};

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/* Build geometry for one species. Returns a BufferGeometry with groups [bark, leaves]. */
export function buildTree(name, seed = 1, lod = 0) {
  const P = SPECIES[name], R = rng(seed * 977 + name.length * 31);
  const bark = { p: [], n: [], uv: [], i: [] }, leaf = { p: [], n: [], uv: [], i: [], c: [] };
  const SIDES = lod ? 4 : 6, depthMax = lod ? Math.max(2, P.depth - 1) : P.depth;
  const tips = [];                                         // leaf positions, used afterwards to shade the crown
  const crownCentre = new THREE.Vector3(0, P.trunkH * 1.1, 0);

  /* one tapered tube from a to b, radius r0 -> r1; u wraps around, v follows the length */
  function tube(a, b, r0, r1, vScale) {
    const dir = b.clone().sub(a), len = dir.length(); dir.normalize();
    const side = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, side).normalize(), v = new THREE.Vector3().crossVectors(dir, u).normalize();
    const base = bark.p.length / 3;
    for (let k = 0; k <= SIDES; k++) {
      const ang = (k / SIDES) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      const nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s;
      bark.p.push(a.x + nx * r0, a.y + ny * r0, a.z + nz * r0, b.x + nx * r1, b.y + ny * r1, b.z + nz * r1);
      bark.n.push(nx, ny, nz, nx, ny, nz);
      bark.uv.push(k / SIDES * 1.0, 0, k / SIDES * 1.0, len * vScale);
    }
    for (let k = 0; k < SIDES; k++) { const i = base + k * 2; bark.i.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }

  /* a leaf card: a quad centred at c, facing 'face', roughly size x size, picking atlas cell 'cell' */
  function card(c, face, size, cell, shadeNormal, tintJitter) {
    const [u0, v0, u1, v1] = LEAF_CELL[cell];
    const up = Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const rt = new THREE.Vector3().crossVectors(up, face).normalize().multiplyScalar(size * 0.5), tp = new THREE.Vector3().crossVectors(face, rt).normalize().multiplyScalar(size * 0.5);
    const base = leaf.p.length / 3;
    const corners = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]];
    for (const [sx, sy, uu, vv] of corners) {
      leaf.p.push(c.x + rt.x * sx + tp.x * sy, c.y + rt.y * sx + tp.y * sy, c.z + rt.z * sx + tp.z * sy);
      leaf.n.push(shadeNormal.x, shadeNormal.y, shadeNormal.z); leaf.uv.push(uu, vv); leaf.c.push(tintJitter, tintJitter, tintJitter);
    }
    leaf.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function leafCluster(pos, dir, size) {
    if (!P.cards) return;
    const n = pos.clone().sub(crownCentre); if (n.lengthSq() < 1e-4) n.set(0, 1, 0); n.normalize(); n.y = n.y * 0.6 + 0.4; n.normalize();   // soft ball shading
    const jit = 0.8 + R() * 0.35, ncards = lod ? 1 : P.cards;
    for (let k = 0; k < ncards; k++) {
      /* cards are spread around the branch direction so the cluster looks bushy from every side */
      const a = (k / ncards) * Math.PI + R() * 0.6, face = new THREE.Vector3(Math.cos(a), 0.15 + R() * 0.5, Math.sin(a)).normalize();
      if (P.flat) face.set(face.x * 0.3, 1, face.z * 0.3).normalize();
      card(pos.clone().addScaledVector(dir, size * 0.15), face, size * (0.9 + R() * 0.3), P.cell, n, jit);
    }
    tips.push(pos);
  }

  /* THE FRACTAL: draw this branch, then grow the children */
  function grow(a, dir, len, r, depth) {
    const b = a.clone().addScaledVector(dir, len), r1 = r * P.rad;
    tube(a, b, r, r1, 0.6);
    if (depth <= 0) { leafCluster(b, dir, P.leaf * (lod ? 1.5 : 1)); return; }
    if (depth === 1 && !lod && P.cards) leafCluster(a.clone().lerp(b, 0.7), dir, P.leaf * 0.7);   // fills the gaps between the outer twigs
    const nk = P.kids[0] + Math.floor(R() * (P.kids[1] - P.kids[0] + 1));
    const roll = R() * Math.PI * 2;
    for (let k = 0; k < nk; k++) {
      const az = roll + (k / nk) * Math.PI * 2 + (R() - 0.5) * 0.7, tilt = P.spread * (0.65 + R() * 0.7);
      /* bend away from the parent, then pull up towards the light (phototropism) and sag if drooping */
      const side = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const u = new THREE.Vector3().crossVectors(dir, side).normalize(), v = new THREE.Vector3().crossVectors(dir, u).normalize();
      const nd = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(u, Math.sin(tilt) * Math.cos(az)).addScaledVector(v, Math.sin(tilt) * Math.sin(az));
      nd.y += P.up - P.droop * (1 - depth / depthMax); nd.normalize();
      grow(b, nd, len * P.len * (0.85 + R() * 0.3), r1, depth - 1);
    }
    /* a bare continuing twig keeps the limb from looking cut off */
    if (depth === depthMax - 1 && !lod && R() < 0.6) { const nd = dir.clone(); nd.y += 0.1; nd.normalize(); grow(b, nd, len * P.len * 0.8, r1 * 0.8, depth - 1); }
  }

  /* trunk: slightly leaning, then the crown starts at its top */
  const lean = new THREE.Vector3((R() - 0.5) * 0.12, 1, (R() - 0.5) * 0.12).normalize();
  const top = new THREE.Vector3(0, 0, 0).addScaledVector(lean, P.trunkH);
  crownCentre.copy(top).add(new THREE.Vector3(0, P.trunkH * 0.35 * P.crown, 0));
  tube(new THREE.Vector3(0, -0.2, 0), top, P.trunkR * 1.0, P.trunkR * 0.78, 0.5);
  if (P.buttress && !lod) for (let k = 0; k < 4; k++) { const a = k * 1.57 + R(); const o = new THREE.Vector3(Math.cos(a) * P.trunkR * 0.9, 0, Math.sin(a) * P.trunkR * 0.9); tube(o.clone().add(new THREE.Vector3(Math.cos(a) * 0.55, -0.2, Math.sin(a) * 0.55)), o.clone().setY(2.2), P.trunkR * 0.22, P.trunkR * 0.05, 0.5); }
  grow(top, lean.clone().add(new THREE.Vector3(0, 0.15, 0)).normalize(), P.trunkH * 0.62 * P.crown, P.trunkR * 0.78, depthMax);
  /* hanging vines under the crown (jungle) */
  if (P.vines && !lod) for (let k = 0; k < P.vines; k++) {
    const t = tips[Math.floor(R() * tips.length)] || top, len = 2.5 + R() * 3.5;
    card(new THREE.Vector3(t.x, t.y - len * 0.45, t.z), new THREE.Vector3(Math.cos(k * 2.4), 0, Math.sin(k * 2.4)), len, 2, new THREE.Vector3(0, 0.6, 0.8).normalize(), 0.85 + R() * 0.2);
    card(new THREE.Vector3(t.x, t.y - len * 0.45, t.z), new THREE.Vector3(-Math.sin(k * 2.4), 0, Math.cos(k * 2.4)), len * 0.9, 2, new THREE.Vector3(0, 0.6, 0.8).normalize(), 0.85);
  }

  /* pack the two groups into one geometry */
  const g = new THREE.BufferGeometry();
  const P1 = bark.p.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute([...bark.p, ...leaf.p], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...bark.n, ...leaf.n], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...bark.uv, ...leaf.uv], 2));
  const col = new Float32Array((P1 + leaf.p.length / 3) * 3).fill(1);
  for (let i = 0; i < leaf.c.length; i++) col[P1 * 3 + i] = leaf.c[i] * P.tint[i % 3];
  for (let i = 0; i < P1 * 3; i++) col[i] = 0.9 + 0.1 * P.tint[i % 3];
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex([...bark.i, ...leaf.i.map((i) => i + P1)]);
  g.addGroup(0, bark.i.length, 0); if (leaf.i.length) g.addGroup(bark.i.length, leaf.i.length, 1);
  g.computeBoundingSphere();
  return g;
}

/* Shared materials for all fractal trees. */
export function makeTreeMaterials() {
  const bark = makeBark(256, 11, 0.38), atlas = makeLeafAtlas(512);
  bark.map.repeat.set(1, 1); bark.bump.repeat.set(1, 1);
  const barkMat = new THREE.MeshStandardMaterial({ map: bark.map, bumpMap: bark.bump, bumpScale: 1.6, roughness: 0.95, metalness: 0, vertexColors: true });
  const leafMat = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8, metalness: 0, vertexColors: true });
  /* give thin leaves some light shining THROUGH them (translucency) so crowns glow when the sun is behind */
  leafMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.06;');
  };
  return { bark: barkMat, leaf: leafMat, atlas, barkTex: bark };
}

/* Alpha-masked ground plants: crossed cards (fern frond, grass-like leaf clump) - cheap and bushy. */
export function buildCardPlant(cell, size, n = 4, seed = 1) {
  const R = rng(seed + cell * 13), p = [], nn = [], uv = [], idx = [], col = [];
  const [u0, v0, u1, v1] = LEAF_CELL[cell];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI + R() * 0.3, c = Math.cos(a), s = Math.sin(a), tilt = 0.18 + R() * 0.25, h = size * (0.8 + R() * 0.4), w = size;
    const base = p.length / 3;
    const pts = [[-1, 0, u0, v0], [1, 0, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]];
    for (const [sx, sy, uu, vv] of pts) { p.push(c * w * 0.5 * sx + s * tilt * sy * h, sy * h, s * w * 0.5 * sx - c * tilt * sy * h); nn.push(0, 1, 0); uv.push(uu, vv); col.push(1, 1, 1); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeBoundingSphere(); return g;
}
