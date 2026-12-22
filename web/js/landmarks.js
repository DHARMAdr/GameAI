/*
 * web/js/landmarks.js - builds the 3D shapes of the famous landmark buildings
 * ---------------------------------------------------------------------------
 * WHY: every town gets one famous building you can see from far away and walk around (they are solid).
 * HOW: buildLandmark(part, b, G) receives
 *        part(materialKey, geometry, x, y, z, tint, rotY, rotX)  - adds a piece in the building's local space
 *        G = { box, cyl, cone, sphere }  - small geometry helpers from settle3d.js (all stand on y = 0)
 *      and stacks simple boxes, cylinders and cones into a recognisable silhouette. Pieces are merged by
 *      material, so a whole landmark costs only a few draw calls.
 *      Which landmark a town has comes from shared/themes.js (b.lm is the key).
 * Materials: wall0 brick, wall1 stone, wall2 plaster, wall3 timber, roofRed, roofSlate, wood, stone, gold, copper,
 *      window (glows at night), lamp (clock faces), neon (always bright).
 * IMPROVE: real modelled GLB landmarks, doors you can enter, lifts up the tower, bells and clock sounds.
 */
const PI = Math.PI;
const WHITE = [1.25, 1.25, 1.22], SAND = [1.2, 1, 0.72], DARK = [0.6, 0.6, 0.65];

export function buildLandmark(part, b, G) {
  const f = b.w, k = b.lm;
  part('stone', G.box(f, 3, f), 0, -2.6, 0, [0.8, 0.8, 0.78]);                   // plinth hides slopes under the building
  const ring = (n, r, fn) => { for (let i = 0; i < n; i++) { const a = i / n * PI * 2; fn(Math.cos(a) * r, Math.sin(a) * r, a, i); } };

  if (k === 'clockTower') {
    part('wall0', G.box(8, 40, 8), 0, 0, 0); part('wall1', G.box(9, 2, 9), 0, 34, 0);
    part('wall1', G.box(9.4, 1.2, 9.4), 0, 40, 0);
    part('wall0', G.box(7, 9, 7), 0, 41.2, 0);                                      // clock stage
    for (let s = 0; s < 4; s++) { const a = s * PI / 2; part('lamp', G.cyl(2.5, 2.5, 0.4, 20), Math.sin(a) * 3.6, 44.8, Math.cos(a) * 3.6, [1.2, 1.1, 0.8], 0, 0); }
    part('roofSlate', G.cone(6, 13, 4), 0, 50.2, 0, DARK, PI / 4); part('gold', G.cone(0.4, 4, 6), 0, 63, 0);
    for (let y = 6; y < 34; y += 7) for (const s of [-1, 1]) part('window', G.box(0.9, 2.2, 0.2), 0, y, s * 4.05);
  } else if (k === 'cathedral') {
    part('wall1', G.box(f * 0.6, 18, f * 0.92), 0, 0, 0); part('roofSlate', G.box(f * 0.64, 1, f * 0.96), 0, 18, 0, DARK);
    part('roofSlate', G.cone(f * 0.5, 9, 4), 0, 19, 0, DARK, PI / 4);
    for (const s of [-1, 1]) { part('wall1', G.box(6, 34, 6), s * f * 0.32, 0, f * 0.36); part('roofSlate', G.cone(5, 22, 4), s * f * 0.32, 34, f * 0.36, DARK, PI / 4); part('gold', G.cone(0.3, 3, 5), s * f * 0.32, 56, f * 0.36); }
    part('lamp', G.cyl(3, 3, 0.4, 24), 0, 12, f * 0.465, [1, 0.8, 0.6], 0, PI / 2); part('window', G.box(1.4, 6, 0.3), 0, 1.5, f * 0.465);
    for (let y = 4; y < 16; y += 6) for (const s of [-1, 1]) { part('window', G.box(0.3, 3.2, 1.2), s * f * 0.3, y, -f * 0.1); part('window', G.box(0.3, 3.2, 1.2), s * f * 0.3, y, f * 0.1); }
  } else if (k === 'ironTower') {
    const tiers = [[24, 0, 16], [16, 16, 12], [10, 28, 9], [6, 37, 7], [3.2, 44, 8]];   // [half width at bottom, y, height]
    tiers.forEach(([hw, y, h], i) => {
      const top = i + 1 < tiers.length ? tiers[i + 1][0] : 1.4, mid = (hw + top) / 2;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) part('wall3', G.box(1.1, h + 0.5, 1.1), sx * mid * 0.5 * (f / 26 * 1.04), y, sz * mid * 0.5 * (f / 26 * 1.04), [0.35, 0.35, 0.38]);
      for (const s of [-1, 1]) { part('wall3', G.box(mid * f / 26 * 1.04, 0.6, 0.6), 0, y + h * 0.5, s * mid * 0.5 * (f / 26 * 1.04), [0.35, 0.35, 0.38]); part('wall3', G.box(0.6, 0.6, mid * f / 26 * 1.04), s * mid * 0.5 * (f / 26 * 1.04), y + h * 0.5, 0, [0.35, 0.35, 0.38]); }
      part('wall3', G.box(mid * f / 26 * 1.1, 0.8, mid * f / 26 * 1.1), 0, y + h, 0, [0.3, 0.3, 0.33]);
    });
    part('wall3', G.cone(1.2, 12, 6), 0, 52, 0, [0.3, 0.3, 0.33]); part('lamp', G.cone(0.5, 1.5, 6), 0, 64, 0);
  } else if (k === 'castle') {
    part('wall1', G.box(f * 0.46, 26, f * 0.46), 0, 0, 0, [0.9, 0.9, 0.92]); part('roofSlate', G.box(f * 0.5, 1.5, f * 0.5), 0, 26, 0, DARK);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      part('wall1', G.cyl(4.2, 4.6, 30, 12), sx * f * 0.42, 0, sz * f * 0.42); part('roofSlate', G.cone(5.6, 9, 10), sx * f * 0.42, 30, sz * f * 0.42, DARK);
    }
    for (const s of [-1, 1]) { part('wall1', G.box(f * 0.84, 12, 2.4), 0, 0, s * f * 0.42); part('wall1', G.box(2.4, 12, f * 0.84), s * f * 0.42, 0, 0); }
    for (let i = -8; i <= 8; i += 2) for (const s of [-1, 1]) { part('wall1', G.box(1.2, 1.6, 1.6), i * f * 0.048, 12, s * f * 0.42); part('wall1', G.box(1.6, 1.6, 1.2), s * f * 0.42, 12, i * f * 0.048); }
    part('wall3', G.box(0.4, 9, 0.4), 0, 27.5, 0, DARK); part('cloth', G.box(4.5, 2.6, 0.12), 2.3, 33, 0, [0.9, 0.15, 0.15]);
    part('window', G.box(0.3, 4, 1.4), f * 0.231, 12, 0);
  } else if (k === 'pyramid') {
    const steps = 9; for (let i = 0; i < steps; i++) { const w = f * (1 - i / steps * 0.93); part('stone', G.box(w, 4, w), 0, i * 4, 0, SAND); }
    part('gold', G.cone(1.6, 4, 4), 0, steps * 4, 0, [1.3, 1.1, 0.5], PI / 4); part('wall3', G.box(3.2, 4.2, 0.6), 0, 0, f * 0.5 - 0.1, [0.15, 0.13, 0.12]);
  } else if (k === 'mausoleum') {
    part('wall2', G.box(f, 3, f), 0, 0, 0, WHITE); part('wall2', G.box(f * 0.5, 16, f * 0.5), 0, 3, 0, WHITE);
    part('wall2', G.sphere(f * 0.26, 18, 10), 0, 18, 0, WHITE); part('gold', G.cone(0.5, 5, 6), 0, 18 + f * 0.26 * 0.9, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      part('wall2', G.cyl(1.3, 1.5, 26, 10), sx * f * 0.45, 3, sz * f * 0.45, WHITE); part('wall2', G.sphere(1.8, 10, 6), sx * f * 0.45, 29, sz * f * 0.45, WHITE);
      part('wall2', G.sphere(2.6, 10, 6), sx * f * 0.24, 19, sz * f * 0.24, WHITE);
    }
    part('window', G.box(2.4, 7, 0.4), 0, 3, f * 0.255);
  } else if (k === 'obelisk') {
    part('stone', G.box(f * 0.9, 2, f * 0.9), 0, 0, 0, SAND); part('stone', G.cyl(1.3, 2.8, 38, 4), 0, 2, 0, SAND, PI / 4);
    part('gold', G.cone(1.5, 5, 4), 0, 40, 0, [1.3, 1.1, 0.5], PI / 4);
  } else if (k === 'pagoda') {
    part('stone', G.box(f, 2, f), 0, 0, 0); let y = 2;
    for (let i = 0; i < 5; i++) { const w = f * (0.78 - i * 0.12);
      part('wall2', G.box(w, 6, w), 0, y, 0, [1.2, 0.95, 0.8]); part('wood', G.box(w + 1, 0.5, w + 1), 0, y + 3, 0, [0.6, 0.15, 0.12]);
      part('roofRed', G.cone(w * 0.95 + 2.5, 3.2, 4), 0, y + 6, 0, [0.5, 0.85, 0.7], PI / 4);
      for (const s of [-1, 1]) part('window', G.box(1.2, 2.4, 0.2), 0, y + 1.6, s * (w / 2 + 0.05)); y += 6.6; }
    part('gold', G.cone(0.4, 9, 6), 0, y + 0.5, 0);
  } else if (k === 'arena') {
    const R = f * 0.5, n = 36;
    for (let tier = 0; tier < 3; tier++) ring(n, R - tier * 0.9, (x, z, a, i) => {
      if (tier > 0 && i % 2) { part('stone', G.box(3.2, 1.2, 2.6), x, tier * 6 + 4.2, z, SAND, -a + PI / 2); return; }
      part('stone', G.box(3.6, 6, 2.8), x, tier * 6, z, SAND, -a + PI / 2);
      if (!(i % 2)) part('window', G.box(1.8, 3.4, 0.3), Math.cos(a) * (R - tier * 0.9 + 1.45), tier * 6 + 0.4, Math.sin(a) * (R - tier * 0.9 + 1.45), [0.4, 0.4, 0.45], -a + PI / 2);
    });
    part('stone', G.cyl(R - 3, R - 3, 1, 36), 0, 0, 0, [1.1, 0.95, 0.7]);
  } else if (k === 'neonTower') {
    const cols = [[0.1, 1.6, 2], [2, 0.2, 1.6], [0.2, 2, 0.8]]; let y = 0;
    for (let i = 0; i < 6; i++) { const w = f * (0.9 - i * 0.12), c = cols[i % 3];
      part('wall0', G.box(w, 8, w), 0, y, 0, [0.12, 0.12, 0.2]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) part('neon', G.box(0.5, 8, 0.5), sx * w / 2, y, sz * w / 2, c);
      part('neon', G.box(w + 0.4, 0.4, w + 0.4), 0, y + 8, 0, c); y += 8.2; }
    part('neon', G.cone(0.5, 16, 6), 0, y, 0, [2, 0.3, 1.5]);
  }
}
