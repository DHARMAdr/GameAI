/*
 * web/js/net.js - the multiplayer client: talks to server/server.js over a WebSocket
 * ----------------------------------------------------------------------------------
 * WHY: lets many people be in the same world at the same time.
 * HOW: connect(address) opens ws://host:port, sends "hello" (name, colour, version) and gets
 *      back "welcome" (seed, current world changes). Afterwards:
 *        - we send our position 10 times a second ("pos");
 *        - the server sends snapshots: other players and nearby NPCs;
 *        - events (crystal taken, thing placed, building built, chat) arrive as they happen.
 *      Handlers are plain callbacks set by main.js. ping() fetches /info for the server list.
 * IMPROVE: reconnect automatically, send only changes (delta), measure ping, encrypt (wss://).
 */
import { VERSION } from '../shared/constants.js';

export class Net {
  constructor() { this.ws = null; this.open = false; this.h = {}; this.id = 0; this.sendT = 0; this.pingMs = 0; }
  connect(url, hello, handlers) {
    this.h = handlers;
    return new Promise((resolve, reject) => {
      let done = false;
      const ws = new WebSocket(url); this.ws = ws;
      const fail = (m) => { if (!done) { done = true; reject(new Error(m)); } };
      const timer = setTimeout(() => { fail('Connection timed out'); try { ws.close(); } catch {} }, 8000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', version: VERSION, password: (() => { try { return localStorage.getItem('cr_server_pw') || ''; } catch (e) { return ''; } })(), ...hello }));
      ws.onerror = () => fail('Could not connect (is the server running and the address right?)');
      ws.onclose = () => { clearTimeout(timer); this.open = false; if (!done) fail('Connection closed'); else if (this.h.close) this.h.close(); };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'welcome') { done = true; clearTimeout(timer); this.open = true; this.id = m.id; resolve(m); return; }
        if (m.t === 'error') { fail(m.msg); if (this.h.error) this.h.error(m.msg); return; }
        if (m.t === 'pong') { this.pingMs = performance.now() - m.ts; return; }
        const f = this.h[m.t]; if (f) f(m);
      };
    });
  }
  send(m) { if (this.open && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sendPos(dt, p, rot, anim, cave) { this.sendT += dt; if (this.sendT < 0.1) return; this.sendT = 0; this.send({ t: 'pos', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: +rot.toFixed(2), a: anim, cave: cave || 0 }); if (Math.random() < 0.1) this.send({ t: 'ping', ts: performance.now() }); }
  close() { try { if (this.ws) { this.ws.onclose = null; this.ws.close(); } } catch {} this.open = false; }
}

/* Ask a server about itself: name, players, version. Resolves to info or null. */
export async function pingServer(httpBase, timeout = 3500) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout); const t0 = performance.now();
  try { const r = await fetch(httpBase + '/info', { signal: ctl.signal }); const j = await r.json(); return { ...j, ms: Math.round(performance.now() - t0) }; }
  catch { return null; } finally { clearTimeout(t); }
}
