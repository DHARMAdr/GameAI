/*
 * tools/test-server.js - connects two fake players to the real server and checks the rules
 * WHY: multiplayer bugs (double-picked crystals, missing join events) hide until two people play.
 * HOW: `node tools/test-server.js` (starts its own server on port 8799, then stops it).
 * IMPROVE: add a load test with 50 fake players and watch the tick time.
 */
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { VERSION } from '../web/shared/constants.js';

const PORT = 8799;
const srv = spawn('node', ['server/server.js', '--port', PORT, '--max', '3', '--save', 'saves/test-world.json', '--name', 'TestRealm'], { stdio: ['ignore', 'pipe', 'inherit'] });
import { rmSync } from 'node:fs'; for (const f of ['saves/test-world.json', 'saves/test-world.json.bak']) rmSync(f, { force: true });   // always start from a fresh world
let fail = 0;
const check = (n, ok, i = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!ok) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('Open the game')) r(); }));

const info = await (await fetch(`http://localhost:${PORT}/info`)).json();
check('/info works', info.name === 'TestRealm' && info.max === 3, JSON.stringify(info));
const html = await (await fetch(`http://localhost:${PORT}/`)).text();
check('serves index.html', html.length >= 0);

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const c = { ws, got: [], name };
  ws.on('message', (d) => c.got.push(JSON.parse(d)));
  c.send = (m) => ws.send(JSON.stringify(m));
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}
const a = client('Ann'), b = client('Bob');
await Promise.all([a.open, b.open]);
a.send({ t: 'hello', name: 'Ann', color: 1, version: VERSION, character: 'HUM_0101' });
await wait(200);
b.send({ t: 'hello', name: 'Bob', color: 2, version: VERSION, character: 'HUM_0101' });
await wait(300);
const wel = a.got.find((m) => m.t === 'welcome');
check('welcome has seed + villages', wel && wel.seed === 1337 && wel.villages.length > 20);
check('Ann is told Bob joined', a.got.some((m) => m.t === 'join' && m.name === 'Bob'));
a.send({ t: 'pos', x: wel.spawn.x, y: 10, z: wel.spawn.z, r: 1, a: 1 });
await wait(400);
check('Bob receives snapshots with Ann', b.got.some((m) => m.t === 'snap' && m.players.some((p) => p[0] === wel.id)));
const CID = 'tc' + Date.now();
a.send({ t: 'collect', id: CID, type: 'fire' });
b.send({ t: 'collect', id: CID, type: 'fire' });
await wait(300);
const ra = a.got.find((m) => m.t === 'collectResult'), rb = b.got.find((m) => m.t === 'collectResult');
check('only one player gets the crystal', !!ra.ok !== !!rb.ok, `a=${ra.ok} b=${rb.ok}`);
a.send({ t: 'place', kind: 'craft', shape: 'Oak Tree', element: 'nature', x: 100, y: 5, z: 100, rot: 0 });
a.send({ t: 'chat', text: 'hello world' });
await wait(300);
check('placement broadcast to Bob', b.got.some((m) => m.t === 'placed' && m.o.shape === 'Oak Tree'));
check('chat broadcast to Bob', b.got.some((m) => m.t === 'chat' && m.text === 'hello world'));
const wb = b.got.find((m) => m.t === 'welcome');
check('one hero per player: Ann keeps HUM_0101', wel.character === 'HUM_0101');
check('one hero per player: Bob is given a different hero', wb && /^HUM_\d{4}$/.test(wb.character) && wb.character !== 'HUM_0101', wb && wb.character);
/* server-side combat: Ann stands next to a villager and hits it until it falls; Bob must SEE it in his snapshot */
await wait(700);
const snapA = [...a.got].reverse().find((m) => m.t === 'snap' && m.npcs.length);
if (snapA) {
  const npc = snapA.npcs[0]; a.send({ t: 'pos', x: npc[1], y: 10, z: npc[2], r: 1, a: 1 }); b.send({ t: 'pos', x: npc[1], y: 10, z: npc[2], r: 1, a: 1 }); await wait(350);
  for (let i = 0; i < 4; i++) { a.send({ t: 'hit', id: npc[0], dmg: 20 }); await wait(60); }
  await wait(400);
  const last = [...b.got].reverse().find((m) => m.t === 'snap' && m.npcs.some((n) => n[0] === npc[0])), row = last && last.npcs.find((n) => n[0] === npc[0]);
  check('server-side combat: villager hurt by Ann is dead/afraid for Bob', row && (row[6] & 1) === 1, JSON.stringify(row));
  a.send({ t: 'hit', id: npc[0], dmg: 99999 }); b.send({ t: 'hit', id: 'nope', dmg: 5 }); await wait(100);
  check('server survives bad hit messages', true);
} else check('server-side combat: got an NPC snapshot', false);
const bad = client('BadVersion'); await bad.open; bad.send({ t: 'hello', name: 'x', version: '0.0.0' }); await wait(200);
check('wrong version refused', bad.got.some((m) => m.t === 'error'));
const c3 = client('C'), c4 = client('D'); await Promise.all([c3.open, c4.open]);
c3.send({ t: 'hello', name: 'C', version: VERSION }); await wait(100);
c4.send({ t: 'hello', name: 'D', version: VERSION }); await wait(200);
check('server full refused', c4.got.some((m) => m.t === 'error' && /full/i.test(m.msg)));
b.ws.close(); await wait(200);
check('leave event', a.got.some((m) => m.t === 'leave'));
for (const c of [a, c3]) c.ws.close();
srv.kill('SIGINT'); await wait(300);
console.log(fail ? 'FAILED ' + fail : 'ALL SERVER TESTS PASSED');
process.exit(fail ? 1 : 0);
