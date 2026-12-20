/*
 * tools/test-world.js - checks the world generator before we trust it
 * WHY: a broken world (no spawn, no crystals, slow height lookups) ruins the game.
 * HOW: run `node tools/test-world.js`. It prints numbers and exits with code 1 on failure.
 * IMPROVE: add more seeds to the loop and assert on biome percentages.
 */
import { World } from '../web/shared/worldgen.js';
import { BIOME_NAMES, ELEMENT_IDS, WORLD_SIZE } from '../web/shared/constants.js';

let fail = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fail++; };

let t0 = performance.now();
const w = new World(1337);
console.log('world built in', Math.round(performance.now() - t0), 'ms');
const w2 = new World(1337);
check('deterministic height', w.height(12000, 9000) === w2.height(12000, 9000));
check('deterministic crystals', JSON.stringify(w.crystalsInCell(50, 60)) === JSON.stringify(w2.crystalsInCell(50, 60)));

/* biome histogram over a coarse grid */
const hist = {}; let landCount = 0, maxH = -1e9, minH = 1e9; let n = 0;
t0 = performance.now();
for (let z = 100; z < WORLD_SIZE; z += 200) for (let x = 100; x < WORLD_SIZE; x += 200) {
  const h = w.height(x, z); const b = w.biomeAt(x, z, h);
  hist[BIOME_NAMES[b]] = (hist[BIOME_NAMES[b]] || 0) + 1; n++;
  maxH = Math.max(maxH, h); minH = Math.min(minH, h);
}
const dt = performance.now() - t0;
console.log('samples', n, 'in', Math.round(dt), 'ms  (', (dt / n * 1000).toFixed(1), 'us each )');
console.log('height range', minH.toFixed(1), maxH.toFixed(1));
console.log('biome share %', Object.fromEntries(Object.entries(hist).map(([k, v]) => [k, +(v / n * 100).toFixed(1)])));
for (const b of ['sea', 'desert', 'rainforest', 'forest', 'snow', 'volcanic', 'lake', 'grass', 'savanna', 'beach', 'rock']) check('has biome ' + b, (hist[b] || 0) > 0);

const kinds = w.settlements.reduce((a, s) => ((a[s.kind] = (a[s.kind] || 0) + 1), a), {});
console.log('settlements', kinds, 'caves', w.caves.length, 'waterfalls', w.waterfalls.length, 'lakes', w.lakes.length, 'peaks', w.peaks.length);
check('>=5 cities', (kinds.city || 0) >= 5);
check('>=12 villages', (kinds.village || 0) >= 12);
check('>=6 ruins', (kinds.ruin || 0) >= 6);
check('>=6 caves', w.caves.length >= 6);
check('>=5 waterfalls', w.waterfalls.length >= 5);
check('start city exists', !!w.start, w.start && w.start.name);
const sp = w.nearestSafe(w.start.x, w.start.z);
check('spawn safe', w.isSafe(sp.x, sp.z), JSON.stringify(sp));
check('start height >0', w.height(w.start.x, w.start.z) > 1);

/* crystals: count by type in a big sample */
const cnt = Object.fromEntries(ELEMENT_IDS.map((e) => [e, 0]));
t0 = performance.now();
for (let cz = 0; cz < 250; cz += 2) for (let cx = 0; cx < 250; cx += 2) for (const c of w.crystalsInCell(cx, cz)) cnt[c.type]++;
console.log('crystal counts (1/4 of map)', cnt, Math.round(performance.now() - t0), 'ms');
for (const e of ELEMENT_IDS) check('crystals of type ' + e, cnt[e] > 20);
check('landmark crystals', w.landmarkCrystals().length >= 20);

/* Lake water surface must be at or above lake bottom, settlements on land */
for (const s of w.settlements) if (!(w.height(s.x, s.z) > 2)) { check('settlement dry ' + s.name, false); }
console.log(fail ? 'FAILED ' + fail : 'ALL WORLD TESTS PASSED');
process.exit(fail ? 1 : 0);
