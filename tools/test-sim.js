/*
 * tools/test-sim.js - runs the NPC brain without any graphics
 * WHY: NPC bugs (NaN positions, walking into lakes, nobody working) are easy to catch headless.
 * HOW: `node tools/test-sim.js`. Simulates a few game hours and prints what the villagers did.
 * IMPROVE: assert more (e.g. no NPC inside a building footprint for more than N seconds).
 */
import { GameState } from '../web/shared/state.js';
import { Sim } from '../web/shared/sim.js';
import { DAY_LENGTH_SEC } from '../web/shared/constants.js';

let fail = 0;
const check = (n, ok, i = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!ok) fail++; };

let t0 = performance.now();
const st = new GameState(1337);
console.log('state built', Math.round(performance.now() - t0), 'ms; villages', st.villages.length, 'npcs', st.npcs.size);
const events = { crystal: 0, build: 0, done: 0, npc: 0 };
const sim = new Sim(st, (t, d) => { if (t === 'crystal') events.crystal++; if (t === 'build') { events.build++; if (d.done) events.done++; } if (t === 'npc') events.npc++; });
const start = st.world.start;
const focus = [{ x: start.x, z: start.z }];
const city = st.villageById.get(start.id);
const before = { buildings: city.buildings.length, stock: JSON.stringify(city.stock) };

/* detailed sim: 40 game-minutes at 10 steps per second */
t0 = performance.now();
let steps = 0;
const dt = 0.1;
for (let t = 0; t < 2400; t += dt) { sim.step(dt, focus); steps++; }
const ms = performance.now() - t0;
console.log('detailed sim: ' + steps + ' steps in ' + Math.round(ms) + ' ms  =>  ' + (ms / steps).toFixed(2) + ' ms/step');
let bad = 0, moving = 0, hidden = 0;
for (const n of st.npcs.values()) {
  if (![n.x, n.z, n.y].every(Number.isFinite)) bad++;
  if (n.act && n.act.phase === 'go') moving++;
  if (n.hidden) hidden++;
  const w = st.world;
  if (!n.hidden && Number.isFinite(n.x) && w.height(n.x, n.z) < 0.2 && st.villageById.get(n.v).active) bad++;
}
check('no NaN / in-water NPCs', bad === 0, 'bad=' + bad);
check('npcs moving or working', moving > 0 || hidden > 0, `moving=${moving} hidden=${hidden}`);
check('step cost < 6ms', ms / steps < 6, (ms / steps).toFixed(2) + 'ms');
console.log('events', events, 'city stock', JSON.stringify(city.stock), 'bldgs', before.buildings, '->', city.buildings.length);
check('crystals gathered by NPCs', events.crystal > 0 || Object.keys(city.stock.crystal).length > 0);

/* run on to the morning so builders get a go, then fast forward abstract world 2 game days */
for (let t = 0; t < 1800; t += dt) sim.step(dt, focus);
check('someone built something in the city', events.build > 0, JSON.stringify(events));
const far = [{ x: -99999, z: -99999 }];
const tot0 = st.villages.reduce((a, v) => a + v.buildings.length, 0);
for (let t = 0; t < DAY_LENGTH_SEC * 2; t += 1) sim.step(1, far);
const tot1 = st.villages.reduce((a, v) => a + v.buildings.length, 0);
console.log('buildings across world', tot0, '->', tot1, ' npcs', st.npcs.size);
check('villages grow while player is far away', tot1 > tot0);

/* save / load round trip */
const json = JSON.parse(JSON.stringify(st.toJSON()));
const st2 = new GameState(1337); st2.loadJSON(json);
check('save round-trip keeps buildings', st2.villages.reduce((a, v) => a + v.buildings.length, 0) === tot1);
check('save round-trip keeps npcs', st2.npcs.size === st.npcs.size);
console.log('save size KB', Math.round(JSON.stringify(json).length / 1024));
console.log(fail ? 'FAILED ' + fail : 'ALL SIM TESTS PASSED');
process.exit(fail ? 1 : 0);
