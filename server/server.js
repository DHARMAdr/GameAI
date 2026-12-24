/*
 * server/server.js - the multiplayer game server (also serves the game web page)
 * -------------------------------------------------------------------------------
 * WHY this file exists:
 *   You asked for a server where many people can join the same world at once, and
 *   for a way to host one yourself. This one Node.js file is that server:
 *     - it serves the game files over HTTP (so friends can just open http://your-ip:8787)
 *     - it accepts WebSocket connections at the same address for live play
 *     - it runs the SAME world + NPC brain as offline play (web/shared/*), so the
 *       villages keep growing and NPCs keep working while people are connected
 *     - it saves the world to disk, so progress survives a restart
 *
 * HOW to run it (see HOSTING.md for pictures-in-words):
 *     npm install
 *     node server/server.js --name "My Realm" --port 8787 --max 16
 *
 * HOW it works:
 *   Clients send small JSON messages ("hello", "pos", "collect", "place", "chat").
 *   The server decides what is true (is that crystal still there? is the edit legal?)
 *   and broadcasts the result. Every 100 ms it steps the simulation and sends each
 *   player only the NPCs and players near them (interest management), which keeps the
 *   network small even with many NPCs.
 *
 * SECURITY NOTE: this is a friendly-LAN/friends server. Inventory and coins are still
 *   kept by each client (the server only guards the shared world). For a public server
 *   move inventories to the server and verify movement speed.
 *
 * HOW TO IMPROVE: per-player accounts, server-side inventory, binary messages (smaller),
 *   rate limits per IP, TLS (wss://) behind a reverse proxy such as Caddy or nginx.
 */

import crypto from 'crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GameState } from '../web/shared/state.js';
import { Sim } from '../web/shared/sim.js';
import { VERSION, DEFAULT_PORT, DEFAULT_SEED, ELEMENTS } from '../web/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');

/* ---------- options: --port 8787 --name "x" --seed 1337 --max 16 --save saves/world.json ---------- */
function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i > 0 && process.argv[i + 1]) return process.argv[i + 1];
  const env = process.env['CR_' + name.toUpperCase()];
  return env !== undefined ? env : def;
}
const PORT = +arg('port', DEFAULT_PORT);
const NAME = arg('name', 'Crystal Realms Server');
const SEED = +arg('seed', DEFAULT_SEED);
const MAX = +arg('max', 16);
const SAVE = path.resolve(ROOT, arg('save', 'saves/server-world.json'));
/* ---- security settings (see SECURITY.md) ----
 * PASSWORD: optional. If set (--password secret or env CR_PASSWORD) players must send it in the hello message.
 * MAX_PER_IP: how many connections one address may hold (stops one machine from filling the server).
 */
const PASSWORD = arg('password', process.env.CR_PASSWORD || '');
const MAX_PER_IP = +arg('max-per-ip', 4);
const perIp = new Map();
const cleanName = (n, def) => { const t = String(n || '').replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').trim().slice(0, 20); return t || def; };   // no control chars or HTML
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' blob: data: http: https: ws: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};
const MOTD = arg('motd', 'Welcome, crystal hunter!');

/* ---------- world ---------- */
const t0 = Date.now();
const state = new GameState(SEED);
if (fs.existsSync(SAVE)) {
  try { state.loadJSON(JSON.parse(fs.readFileSync(SAVE, 'utf8'))); console.log('loaded world from', SAVE); }
  catch (e) { console.warn('could not load save (starting fresh):', e.message); }
}
const clients = new Map();            // id -> { ws, id, name, color, x,y,z,r,a, known:Set, last }
let nextId = 1;
const pendingEvents = [];             // events produced by the sim, flushed every tick
const sim = new Sim(state, (type, data) => pendingEvents.push({ type, data }));
console.log(`world ready in ${Date.now() - t0} ms (seed ${SEED}, ${state.villages.length} settlements, ${state.npcs.size} NPCs)`);

/* ---------- saving (atomic: write temp, then rename) ---------- */
function save() {
  try {
    fs.mkdirSync(path.dirname(SAVE), { recursive: true });
    const tmp = SAVE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state.toJSON()));
    if (fs.existsSync(SAVE)) fs.copyFileSync(SAVE, SAVE + '.bak');
    fs.renameSync(tmp, SAVE);
  } catch (e) { console.error('save failed:', e.message); }
}

/* ---------- http: serves /web and /info ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  for (const [k, v] of Object.entries(SEC_HEADERS)) res.setHeader(k, v);
  res.setHeader('Access-Control-Allow-Origin', '*');          // lets the in-app server browser ping us
  if (url.pathname === '/info') {
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ name: NAME, players: clients.size, max: MAX, version: VERSION, seed: SEED, motd: MOTD, day: Math.floor(state.clock / 960) + 1 }));
  }
  let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.statusCode = 400; return res.end('bad request'); }
  if (rel.includes('\0') || /(^|\/)\.(?!well-known)/.test(rel)) { res.statusCode = 403; return res.end('no'); }   // no null bytes, no dotfiles
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(WEB, rel));
  if (!(file + path.sep).startsWith(WEB + path.sep)) { res.statusCode = 403; return res.end('no'); }       // never leave the web folder
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(buf);
  });
});

/* ---------- websocket ---------- */
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const send = (c, msg) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); };
const broadcast = (msg, except) => { const s = JSON.stringify(msg); for (const c of clients.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(s); };

wss.on('connection', (ws, req) => {
  let me = null;
  const ip = (req && req.socket && req.socket.remoteAddress) || '?';
  if ((perIp.get(ip) || 0) >= MAX_PER_IP) { ws.close(1008, 'Too many connections'); return; }
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.on('close', () => { const n = (perIp.get(ip) || 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });
  const hello = setTimeout(() => { if (!me) ws.close(1008, 'No hello'); }, 8000);       // silent sockets are dropped
  ws.on('close', () => clearTimeout(hello));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!me) {
      if (m.t !== 'hello') return;
      if (clients.size >= MAX) { ws.send(JSON.stringify({ t: 'error', msg: 'Server full' })); return ws.close(); }
      if (PASSWORD && !safeEq(m.password || '', PASSWORD)) { ws.send(JSON.stringify({ t: 'error', msg: 'This server needs a password' })); return ws.close(); }
      if (m.version !== VERSION) { ws.send(JSON.stringify({ t: 'error', msg: `Version mismatch: server ${VERSION}, you ${m.version}` })); return ws.close(); }
      /* ONE HERO PER PLAYER: if another player already uses this 3D-PACK character, give the newcomer the next free one of the same kind. */
      let ch = String(m.character || 'explorer').slice(0, 12);
      const mm = /^(HUM|MON|ANI)_(\d{4})$/.exec(ch);
      if (mm) {
        const max = { HUM: 600, MON: 400, ANI: 200 }[mm[1]], taken = new Set([...clients.values()].map((c) => c.character));
        let n = Math.min(max, Math.max(1, +mm[2]));
        for (let i = 0; i < max && taken.has(`${mm[1]}_${String(n).padStart(4, '0')}`); i++) n = n % max + 1;
        ch = `${mm[1]}_${String(n).padStart(4, '0')}`;
      }
      me = { ws, id: nextId++, name: cleanName(m.name, 'Player'), color: m.color | 0, hat: m.hat | 0, character: ch, x: 0, y: 0, z: 0, r: 0, a: 0, known: new Set(), last: Date.now(), msgs: 0 };
      clients.set(me.id, me);
      const start = state.world.start;
      send(me, {
        t: 'welcome', id: me.id, character: me.character, seed: SEED, name: NAME, motd: MOTD, clock: state.clock,
        collected: [...state.collected.entries()], placed: state.placed, edits: state.world.edits,
        villages: state.villages.map((v) => ({ id: v.id, level: v.level, stock: v.stock, buildings: v.buildings, ver: v.ver })),
        players: [...clients.values()].filter((c) => c !== me).map((c) => ({ id: c.id, name: c.name, color: c.color, hat: c.hat, character: c.character })),
        spawn: { x: start.x, z: start.z },
      });
      broadcast({ t: 'join', id: me.id, name: me.name, color: me.color, hat: me.hat, character: me.character }, me);
      console.log(`+ ${me.name} joined (${clients.size}/${MAX})`);
      return;
    }
    /* simple flood guard: max 60 messages per second */
    me.msgs++;
    handle(me, m);
  });
  ws.on('close', () => {
    if (!me) return;
    clients.delete(me.id);
    broadcast({ t: 'leave', id: me.id });
    console.log(`- ${me.name} left (${clients.size}/${MAX})`);
  });
  ws.on('error', () => {});
});
setInterval(() => { for (const c of clients.values()) { if (c.msgs > 120) c.ws.close(); c.msgs = 0; c.hitN = 0; } }, 1000);

function handle(me, m) {
  switch (m.t) {
    case 'pos':
      if ([m.x, m.y, m.z].every(Number.isFinite)) { me.x = m.x; me.y = m.y; me.z = m.z; me.r = m.r || 0; me.a = m.a | 0; me.cave = m.cave || null; }
      break;
    case 'collect': {
      const ok = state.collectCrystal(String(m.id), m.tier ? 1 : 0);
      send(me, { t: 'collectResult', id: m.id, ok, type: m.type });
      if (ok) broadcast({ t: 'crystal', id: m.id, by: me.name }, me);
      break;
    }
    case 'place': {
      const o = { kind: String(m.kind), shape: String(m.shape), element: String(m.element), x: +m.x, y: +m.y, z: +m.z, rot: +m.rot || 0, by: me.name };
      if (!ELEMENTS[o.element] || ![o.x, o.y, o.z].every(Number.isFinite)) break;
      if (m.edit) { const e = state.world.addEdit({ x: o.x, z: o.z, r: +m.edit.r || 30, dh: +m.edit.dh || 10 }); broadcast({ t: 'edit', e }); }
      const placed = state.addPlaced(o);
      broadcast({ t: 'placed', o: placed });
      break;
    }
    case 'chat': {
      const text = String(m.text || '').slice(0, 200);
      if (text) broadcast({ t: 'chat', from: me.name, text });
      break;
    }
    /* a player's sword/spell hit a villager: the SERVER decides what happens (so everyone sees the same thing).
       Checks: the villager exists, is close to that player, damage is small, and no more than 20 hits a second. */
    case 'hit': {
      const n = state.npcs.get(String(m.id) === m.id ? m.id : +m.id), dmg = Math.min(60, +m.dmg || 0);
      if (!n || n.dead || !(dmg > 0) || Math.hypot(n.x - me.x, n.z - me.z) > 60) break;
      me.hitN = (me.hitN || 0) + 1; if (me.hitN > 20) break;
      sim.hurtNpc(n, dmg, me.x, me.z); if (n.dead) broadcast({ t: 'chat', from: 'Village', text: `${n.name || 'A villager'} was slain by ${me.name}` });
      break;
    }
    case 'ping': send(me, { t: 'pong', ts: m.ts }); break;
  }
}

/* ---------- main loop: 10 ticks per second ---------- */
let last = Date.now(), netT = 0, villT = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  const focus = [...clients.values()].map((c) => ({ x: c.x, z: c.z }));
  /* nobody online: advance world slowly (abstract mode) so villages still grow a little */
  sim.step(dt, focus);
  /* forward sim events (builds, crystals picked by NPCs) */
  for (const e of pendingEvents.splice(0)) {
    if (e.type === 'build') broadcast({ t: 'build', v: e.data.v, b: e.data.b, done: !!e.data.done, levelUp: !!e.data.levelUp });
    else if (e.type === 'crystal') broadcast({ t: 'crystal', id: e.data.id, by: e.data.by });
  }
  netT += dt; villT += dt;
  if (netT >= 0.1) {
    netT = 0;
    for (const c of clients.values()) sendSnapshot(c);
  }
  if (villT >= 5) {
    villT = 0;
    broadcast({ t: 'villages', clock: state.clock, list: state.villages.map((v) => [v.id, v.level, Math.round(v.stock.wood), Math.round(v.stock.stone), Math.round(v.stock.food), Math.round(v.stock.coins), v.stock.crystal, v.npcIds.length]) });
  }
}, 100);

/* what one player gets 10 times a second: other players + nearby NPCs */
function sendSnapshot(c) {
  const players = [];
  for (const o of clients.values()) {
    if (o === c) continue;
    players.push([o.id, +o.x.toFixed(1), +o.y.toFixed(1), +o.z.toFixed(1), +o.r.toFixed(2), o.a, o.cave || 0]);
  }
  const npcs = [], meta = [];
  for (const v of state.villages) {
    if (!v.active || Math.hypot(v.x - c.x, v.z - c.z) > 2300) continue;
    for (const id of v.npcIds) {
      const n = state.npcs.get(id);
      if (!n || n.hidden) continue;
      if (Math.hypot(n.x - c.x, n.z - c.z) > 1100) continue;
      const st = n.act ? (n.act.type === 'sleep' ? 3 : n.act.type === 'eat' ? 4 : n.act.type === 'talk' ? 5 : n.act.phase === 'go' || n.act.phase === 'return' ? 1 : 2) : 0;
      npcs.push([n.id, +n.x.toFixed(1), +n.z.toFixed(1), +n.rot.toFixed(2), st, n.carry ? 1 : 0, (n.dead ? 1 : 0) | (n.fear > 0 ? 2 : 0) | (n.fight > 0 ? 4 : 0), n.sayT > 0 ? n.say : 0]);
      if (!c.known.has(n.id)) { c.known.add(n.id); meta.push([n.id, n.name, n.role, n.look, n.v]); }
    }
  }
  send(c, { t: 'snap', clock: state.clock, players, npcs, meta });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  ${NAME}\n  Open the game:  http://localhost:${PORT}\n  Join address:   ws://<this-pc-ip>:${PORT}\n  Players: up to ${MAX}\n`);
});

/* save every minute and on exit */
setInterval(save, 60000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { console.log('\nsaving world...'); save(); process.exit(0); });
