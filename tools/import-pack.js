/*
 * tools/import-pack.js - imports the DR-Vibess 3D-PACK (1,200 open-source GLB creatures) into the game
 * ----------------------------------------------------------------------------------------
 * WHY: the game uses these models for the player, villagers, animals and monsters.
 * HOW: node tools/import-pack.js /path/to/3d-pack
 *      - copies every .glb into web/assets/pack/models/...
 *      - writes web/assets/pack/catalog.json: a SMALL list of the fields the game needs
 *        (id, name, group, body plan, height, temperament, biomes, role, model path)
 * The models are loaded one at a time when needed (never all at once), and are NOT in the PWA's
 * pre-download list (they are cached the first time they are used).
 * IMPROVE: run the pack's Blender script to bake higher-quality materials, or add LOD files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const src = path.resolve(process.argv[2] || '.');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/assets/pack');
const cat = JSON.parse(fs.readFileSync(path.join(src, 'catalog/characters.json'), 'utf8'));
const GROUP = { 'Terrestrial Monster': 'monster', 'Flying Monster': 'monster', 'Aquatic Monster': 'monster', 'Insect Monster': 'monster', 'Domestic & Cute Animal': 'animal' };
const slim = cat.map((c) => ({
  id: c.id, n: c.name, g: GROUP[c.category] || 'human', sub: c.sub_category, plan: c.body_plan, rig: c.rig_type, h: c.height_m, mv: c.movement_type,
  t: c.temperament, role: c.combat_role, size: c.size_class, b: c.biomes, col: c.colors.primary, p: c.model_path.replace(/\.glb$/, ''),
  arch: c.archetype, tri: c.triangles,
}));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'catalog.json'), JSON.stringify(slim));
let n = 0;
for (const c of cat) { const to = path.join(out, c.model_path); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(src, c.model_path), to); n++; }
fs.copyFileSync(path.join(src, 'README.md'), path.join(out, 'README-3d-pack.md'));
console.log('imported', n, 'models');
