/*
 * shared/constants.js - numbers and tables every part of the game agrees on
 * --------------------------------------------------------------------------
 * WHY: if the server says a green crystal is worth 8 coins and the client
 *      thinks 5, players get confused. One shared file = one truth.
 * HOW: plain exported objects. Both Node (server) and the browser import them.
 * IMPROVE: move prices/recipes into JSON so you can balance without code edits.
 */

export const VERSION = '0.1.0';
export const WORLD_SIZE = 25000;      // metres: the map is 25 km x 25 km
export const SEA_LEVEL = 0;           // water surface height
export const DEFAULT_SEED = 1337;
export const DEFAULT_PORT = 8787;
export const CAVE_Y = -600;           // caves are built far below the map and entered by a doorway

/* The six element crystals. 'shapes' are the things 5 crystals of that type can create. */
export const ELEMENTS = {
  nature: { name: 'Nature', color: 0x3fe36b, css: '#3fe36b', price: 6,
            shapes: ['Oak Tree', 'Pine Tree', 'Palm Tree', 'Flower Patch'] },
  water:  { name: 'Water',  color: 0x3aa8ff, css: '#3aa8ff', price: 6,
            shapes: ['Pond', 'Fountain', 'Rain Cloud'] },
  fire:   { name: 'Fire',   color: 0xff5a2a, css: '#ff5a2a', price: 9,
            shapes: ['Campfire', 'Torch Pillar', 'Fire Ring'] },
  ice:    { name: 'Ice',    color: 0xb8f2ff, css: '#b8f2ff', price: 9,
            shapes: ['Ice Spikes', 'Snow Patch', 'Ice Block'] },
  wind:   { name: 'Wind',   color: 0xe4e0ff, css: '#e4e0ff', price: 12,
            shapes: ['Wind Gust (boost)', 'Whirlwind', 'Wind Chimes'] },
  earth:  { name: 'Earth',  color: 0xd49a3a, css: '#d49a3a', price: 5,
            shapes: ['Raise Hill', 'Raise Mountain', 'Carve Cave Door', 'Stone Pillar'] },
};
export const ELEMENT_IDS = Object.keys(ELEMENTS);
export const CRAFT_COST = 5;          // "merge 5 crystals" to make one thing
export const START_COINS = 25;

export const BIOMES = {
  sea: 0, beach: 1, desert: 2, savanna: 3, grass: 4, forest: 5,
  rainforest: 6, rock: 7, snow: 8, volcanic: 9, lake: 10, saltlake: 11,
};
export const BIOME_NAMES = Object.keys(BIOMES);

export const DAY_LENGTH_SEC = 960;    // one full day = 16 real minutes

/* How a village's NPC roles are named (1800s flavour). */
export const ROLES = ['gatherer', 'woodcutter', 'miner', 'farmer', 'builder', 'merchant', 'guard'];
