/*
 * shared/themes.js - town THEMES and famous LANDMARKS (data only, no graphics)
 * ----------------------------------------------------------------------------
 * WHY: every town should have its own character and a "famous building" to find, like real places do.
 * HOW:
 *   - themeFor(world, village) picks a theme from the local biome (desert towns look sandstone, snowy towns
 *     dark timber...) plus a stable random choice from the village id. The start city always stays "victorian".
 *   - THEMES says how walls/roofs are tinted and which landmarks fit. LANDMARKS lists each landmark's name,
 *     footprint size (used for collision and for placing it in the town) and a short description.
 *   - Runs on server and client, so everybody sees the same towns. The 3D shapes are built in js/landmarks.js.
 * NOTE: landmarks are original low-poly "inspired by" shapes with generic names (no trademarked designs).
 * IMPROVE: more themes (underwater, hex-grid, steampunk), real OSM street plans, themed NPC clothes and shop goods.
 */
import { hashString } from './util.js';
import { BIOME_NAMES } from './constants.js';

export const THEMES = {
  victorian:     { label: 'Victorian',     wall: [1, 1, 1],          roof: [1, 1, 1],          landmarks: ['clockTower', 'cathedral', 'ironTower', 'castle'] },
  desert:        { label: 'Desert bazaar', wall: [1.3, 1.08, 0.78],  roof: [1.15, 0.95, 0.72], landmarks: ['pyramid', 'mausoleum', 'obelisk'] },
  nordic:        { label: 'Nordic',        wall: [0.72, 0.64, 0.56], roof: [0.55, 0.62, 0.74], landmarks: ['castle', 'clockTower'] },
  asian:         { label: 'Eastern',       wall: [1.15, 0.95, 0.85], roof: [0.5, 0.85, 0.7],   landmarks: ['pagoda'] },
  mediterranean: { label: 'Mediterranean', wall: [1.45, 1.45, 1.4],  roof: [1.25, 0.8, 0.6],   landmarks: ['arena', 'cathedral'] },
  neon:          { label: 'Neon city',     wall: [0.35, 0.36, 0.5],  roof: [0.3, 0.3, 0.45],   landmarks: ['neonTower'] },
};

/* footprint = square side in metres (the landmark is also a solid "building" for collision) */
export const LANDMARKS = {
  clockTower: { name: 'The Great Clock Tower', foot: 12, info: 'A brick clock tower with four glowing faces.' },
  cathedral:  { name: 'Twin-Spire Cathedral',  foot: 26, info: 'A stone cathedral with two tall spires and a rose window.' },
  ironTower:  { name: 'The Iron Spire',        foot: 26, info: 'A lattice iron tower, inspired by 1800s world-fair towers.' },
  castle:     { name: 'The Highland Keep',     foot: 40, info: 'A walled keep with four round corner towers.' },
  pyramid:    { name: 'The Stepped Pyramid',   foot: 44, info: 'A great stepped pyramid of sandstone.' },
  mausoleum:  { name: 'The Pearl Mausoleum',   foot: 34, info: 'A white domed mausoleum with four minarets.' },
  obelisk:    { name: 'The Sun Obelisk',       foot: 10, info: 'A tall tapering obelisk with a golden tip.' },
  pagoda:     { name: 'The Five-Tier Pagoda',  foot: 20, info: 'A five-tier pagoda with sweeping roofs.' },
  arena:      { name: 'The Grand Arena',       foot: 48, info: 'A round stone arena with rows of arches.' },
  neonTower:  { name: 'The Neon Spire',        foot: 16, info: 'A glowing tower of light, the heart of a neon city.' },
};

/* Which theme does this village use? Deterministic, same for everyone. */
export function themeFor(world, s) {
  if (Math.hypot(s.x - world.start.x, s.z - world.start.z) < 700) return 'victorian';       // the home city stays classic
  const h = hashString('theme' + s.id), r = (h % 1000) / 1000;
  const biome = BIOME_NAMES[world.biomeAt(s.x, s.z, world.height(s.x, s.z))];
  if (biome === 'desert' || biome === 'savanna' || biome === 'volcanic' || biome === 'saltlake') return r < 0.85 ? 'desert' : 'mediterranean';
  if (biome === 'snow' || biome === 'rock') return r < 0.85 ? 'nordic' : 'victorian';
  if (biome === 'rainforest' || biome === 'forest') return r < 0.6 ? 'asian' : r < 0.85 ? 'victorian' : 'nordic';
  if (biome === 'beach') return r < 0.6 ? 'mediterranean' : 'victorian';
  return r < 0.28 ? 'victorian' : r < 0.5 ? 'mediterranean' : r < 0.68 ? 'asian' : r < 0.82 ? 'nordic' : r < 0.92 ? 'desert' : 'neon';
}
/* Which landmark stands in this town? Cities always have one, villages 60% of the time. */
export function landmarkFor(world, s) {
  const h = hashString('landmark' + s.id);
  if (s.kind === 'village' && h % 10 >= 6) return null;
  const list = THEMES[themeFor(world, s)].landmarks;
  return list[Math.floor(h / 10) % list.length];
}
