/*
 * web/js/ui.js - every menu, window and HUD element (all normal HTML, no 3D)
 * --------------------------------------------------------------------------
 * WHY: a game needs a title menu, settings, profile, save/load, a server browser, a shop and
 *      a heads-up display. Keeping them in one file keeps main.js focused on the game loop.
 * HOW: index.html already contains the empty screens. This class fills them with content,
 *      shows/hides them, and talks to the game through the `cb` object of callbacks that
 *      main.js passes in (cb.startNew, cb.joinServer, cb.sell ...). The UI never touches the
 *      3D world directly, which keeps bugs easy to find.
 *      screen() shows exactly one overlay at a time and remembers where "Back" goes.
 * IMPROVE: use a UI framework (Preact/Svelte) when screens get more complex, add gamepad
 *      navigation, translations, and keyboard focus trapping for accessibility.
 */
import { ELEMENTS, ELEMENT_IDS, CRAFT_COST, VERSION, DEFAULT_PORT } from '../shared/constants.js';
import * as Save from './save.js';
import { pingServer } from './net.js';
import { CHARACTERS } from './player.js';
import { Catalog, loadCatalog } from './creatures.js';

const $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const fmtTime = (s) => { s = Math.floor(s); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60); return hh ? `${hh}h ${mm}m` : `${mm}m`; };
const keyName = (c) => ({ Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift R', ControlLeft: 'Ctrl', ControlRight: 'Ctrl R', AltLeft: 'Alt', Enter: 'Enter', Tab: 'Tab' }[c] || c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'Arrow '));

export class UI {
  constructor(cb, settings, profile) {
    this.cb = cb; this.settings = settings; this.profile = profile;
    this.current = 'title'; this.stack = []; this.toastN = 0; this.servers = Save.loadServers(); this.rebinding = null;
    $('version').textContent = 'v' + VERSION + ' - build 1';
    const on = (id, f) => $(id).addEventListener('click', () => { cb.sfx && cb.sfx('click'); f(); });
    on('btn-quick', () => cb.quickPlay());
    on('btn-continue', () => cb.continueGame());
    on('btn-new', () => this.go('newgame'));
    on('btn-multi', () => { this.go('multi'); this.renderServers(); });
    on('btn-load', () => { this.renderSlots(); this.go('loadgame'); });
    on('btn-profile', () => { this.fillProfile(); this.go('profile'); });
    on('btn-settings', () => { this.buildSettings(); this.go('settings'); });
    on('btn-controls', () => this.go('controls'));
    on('btn-quit', () => window.desktop && window.desktop.quit());
    on('ng-start', () => cb.startNew(+$('ng-seed').value || 1337, +$('ng-slot').value));
    on('srv-add', () => this.addServer());
    on('srv-refresh', () => this.renderServers());
    on('srv-host', () => { this.buildHostGuide(); this.go('hostguide'); });
    on('host-start', () => this.hostHere());
    on('set-save', () => { Save.saveSettings(this.settings); cb.settingsChanged(); this.toast('Settings saved'); this.back(); });
    on('pf-save', () => { this.profile.name = ($('pf-name').value || 'Explorer').slice(0, 16); this.profile.color = $('pf-color').value; this.profile.hat = +$('pf-hat').value; this.profile.character = this.pickChar || $('pf-char').value; Save.saveProfile(this.profile); cb.profileChanged(); this.toast('Profile saved'); this.back(); });
    on('p-resume', () => cb.resume());
    on('p-save', () => cb.saveNow());
    on('p-unstuck', () => { cb.unstuck(); cb.resume(); });
    on('p-settings', () => { this.buildSettings(); this.go('settings'); });
    on('p-controls', () => this.go('controls'));
    on('p-quit', () => cb.quitToTitle());
    document.querySelectorAll('.back').forEach((b) => b.addEventListener('click', () => { cb.sfx && cb.sfx('click'); this.back(); }));
    document.querySelectorAll('.close').forEach((b) => b.addEventListener('click', () => cb.closePanel()));
    $('srv-addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.addServer(); });
    /* custom title bar buttons exist only in the desktop (borderless) app */
    if (window.desktop) {
      $('titlebar').classList.remove('hidden'); $('btn-quit').classList.remove('hidden'); $('host-start').classList.remove('hidden');
      $('tb-min').onclick = () => window.desktop.minimize(); $('tb-max').onclick = () => window.desktop.maximize(); $('tb-close').onclick = () => window.desktop.quit();
    }
    this.refreshTitle();
    /* a key press while rebinding assigns it */
    addEventListener('keydown', (e) => { if (!this.rebinding) return; e.preventDefault(); e.stopPropagation(); if (e.code !== 'Escape') { this.settings.keys[this.rebinding.action] = e.code; } this.rebinding.btn.textContent = keyName(this.settings.keys[this.rebinding.action]); this.rebinding.btn.classList.remove('sel'); this.rebinding = null; }, true);
  }

  /* ---------- screens ---------- */
  refreshTitle() { $('btn-continue').disabled = !Save.anySave() && !this.cb.hasSession(); $('btn-continue').textContent = this.cb.hasSession() ? 'Resume' : 'Continue'; }
  show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden')); if (id) $(id).classList.remove('hidden'); this.current = id; }
  go(id) { if (this.current) this.stack.push(this.current); this.show(id); }
  back() { const prev = this.stack.pop() || 'title'; this.show(prev); if (prev === 'title') this.refreshTitle(); if (prev === 'pause') { /* stay paused */ } }
  reset(id) { this.stack = []; this.show(id); }
  hudVisible(v) { $('hud').classList.toggle('hidden', !v); }
  isOverlayOpen() { return !!document.querySelector('.screen:not(.hidden)'); }

  /* ---------- loading ---------- */
  loading(p, text, title) { if (title) $('load-title').textContent = title; $('load-bar').style.width = Math.round(p * 100) + '%'; $('load-text').textContent = text || ''; }
  showLoading() { this.show('loading'); }

  /* ---------- save slots ---------- */
  renderSlots() {
    const box = $('slots'); box.innerHTML = '';
    for (const n of [1, 2, 3]) {
      const m = Save.slotMeta(n);
      const row = h('div', { class: 'card' },
        h('div', { class: 'grow', html: m ? `<b>Slot ${n}</b> - ${m.name || 'Explorer'}<br><span class="dim small">Day ${m.day} · ${fmtTime(m.playtime)} played · ◎ ${m.coins} · seed ${m.seed} · ${new Date(m.time).toLocaleString()}</span>` : `<b>Slot ${n}</b> <span class="dim">- empty</span>` }),
        m ? h('button', { onclick: () => this.cb.loadSlot(n) }, 'Load') : null,
        m ? h('button', { onclick: () => Save.exportSlot(n) }, 'Export') : null,
        h('button', { onclick: () => this.importDialog(n) }, 'Import'),
        m ? h('button', { onclick: () => { if (confirm('Delete slot ' + n + '?')) { Save.deleteSlot(n); this.renderSlots(); } } }, 'Delete') : null);
      box.append(row);
    }
  }
  importDialog(n) {
    const inp = h('input', { type: 'file', accept: '.json' });
    inp.onchange = async () => { try { Save.importSlot(n, await inp.files[0].text()); this.toast('Imported into slot ' + n); this.renderSlots(); } catch (e) { this.toast('Import failed: ' + e.message); } };
    inp.click();
  }

  /* ---------- multiplayer server list ---------- */
  addServer() {
    const addr = $('srv-addr').value.trim(); if (!addr) return;
    const p = Save.parseAddress(addr, location.protocol === 'https:');
    if (!p) return this.toast('Enter an address like 192.168.1.20:8787');
    if (this.servers.some((s) => s.host === p.host)) return this.toast('That server is already in the list');
    this.servers.push({ name: $('srv-name').value.trim() || p.host, host: p.host });
    Save.saveServers(this.servers); $('srv-addr').value = ''; $('srv-name').value = ''; this.renderServers();
  }
  renderServers() {
    const box = $('server-list'); box.innerHTML = '';
    const list = [...this.servers];
    if (!list.some((s) => s.host.startsWith('localhost'))) list.unshift({ name: 'This computer (local server)', host: 'localhost:' + DEFAULT_PORT, builtin: true });
    if (location.protocol.startsWith('http') && location.host && !list.some((s) => s.host === location.host)) list.unshift({ name: 'The server you opened this page from', host: location.host, builtin: true });
    for (const s of list) {
      const dot = h('span', { class: 'dot', style: 'background:#888' }), info = h('span', { class: 'dim small' }, 'checking...');
      const join = h('button', { disabled: 'true' }, 'Join');
      const row = h('div', { class: 'card' }, dot, h('div', { class: 'grow' }, h('b', {}, s.name), h('br'), h('span', { class: 'dim small' }, s.host + '  '), info), join,
        s.builtin ? null : h('button', { onclick: () => { this.servers = this.servers.filter((x) => x.host !== s.host); Save.saveServers(this.servers); this.renderServers(); } }, 'Remove'));
      box.append(row);
      const p = Save.parseAddress(s.host, location.protocol === 'https:');
      join.onclick = () => this.cb.joinServer(p.ws, s.name);
      pingServer(p.http).then((r) => {
        if (!r) { dot.style.background = '#e55'; info.textContent = 'offline or unreachable'; join.disabled = false; join.textContent = 'Try anyway'; return; }
        const ok = r.version === VERSION;
        dot.style.background = ok ? (r.players >= r.max ? '#fb4' : '#4e6') : '#fb4';
        info.textContent = `${r.name} · ${r.players}/${r.max} players · ${r.ms} ms · day ${r.day}${ok ? '' : ' · VERSION MISMATCH (server ' + r.version + ')'}`;
        join.disabled = !ok || r.players >= r.max;
      });
    }
  }

  /* ---------- how to host a server ---------- */
  buildHostGuide() {
    const box = $('host-steps'); box.innerHTML = '';
    const step = (t, ...rest) => box.append(h('div', { class: 'step' }, h('b', {}, t), ...rest));
    box.append(h('p', { class: 'dim' }, 'A server is one small program that keeps the world running and lets many people join at the same time. It also keeps the villagers working and the villages growing while players are online.'));
    step('1. Install Node.js (once)', h('br'), 'Download the LTS version from nodejs.org (version 20 or newer). Check it with: ', h('code', {}, 'node -v'));
    step('2. Get the game folder', h('br'), 'Download or clone the GitHub project onto the computer that will host (it can be your own PC, a spare PC, or a rented cloud server).');
    step('3. Install the server packages (once)', h('pre', {}, 'cd crystal-realms\nnpm install'));
    step('4. Start the server', h('pre', {}, 'node server/server.js --name "My Realm" --port 8787 --max 16'),
      'Optional settings: ', h('code', {}, '--seed 1337'), ' ', h('code', {}, '--motd "Welcome!"'), ' ', h('code', {}, '--save saves/mine.json'), '. The world is saved every minute and when you press Ctrl+C.');
    step('5. Friends on the SAME Wi-Fi / network', h('br'), 'Find your local IP (Windows: ', h('code', {}, 'ipconfig'), ' - Mac/Linux: ', h('code', {}, 'ifconfig'), ' or ', h('code', {}, 'ip a'), '), e.g. 192.168.1.20. Allow port 8787 in the firewall. Friends choose Multiplayer → type 192.168.1.20:8787 → Add Server → Join.');
    step('6. Friends over the INTERNET (pick one)', h('br'),
      '• Easiest and safest: a tunnel such as Tailscale, Cloudflare Tunnel or ngrok - no router changes. Give friends the address the tool shows.', h('br'),
      '• Port forwarding: on your router forward TCP port 8787 to your PC, then friends use your public IP (search "what is my ip") plus :8787.', h('br'),
      '• Rented server (VPS): run the same commands there; keep it alive with pm2 (', h('code', {}, 'npx pm2 start server/server.js'), ').');
    step('7. Using https / a domain', h('br'), 'If the game page is opened over https:// the browser needs a secure socket (wss://). Put the server behind Caddy or nginx with a certificate. The desktop app and plain http addresses need nothing special.');
    step('8. Add it in the game', h('br'), 'Multiplayer → fill Name and Address → Add Server. A green dot means the server is online and has the same game version as you.');
    box.append(h('p', { class: 'dim small' }, 'Tip: the server needs about 150 MB of memory and one CPU core for ~16 players. Your inventory and coins stay on your own device. Public servers should add accounts and anti-cheat (see PROJECT.md "Next steps").'));
  }
  async hostHere() {
    try { const r = await window.desktop.startServer({ port: DEFAULT_PORT, name: this.profile.name + "'s Realm", max: 16 }); this.toast(r.ok ? 'Server started! Add localhost:' + DEFAULT_PORT + (r.ips && r.ips[0] ? ' or ' + r.ips[0] + ':' + DEFAULT_PORT : '') : 'Could not start: ' + r.error); } catch (e) { this.toast('Could not start the server: ' + e.message); }
  }

  /* ---------- settings ---------- */
  buildSettings() {
    const S = this.settings, box = $('settings-body'); box.innerHTML = '';
    const sec = (t) => box.append(h('h3', {}, t));
    const slider = (label, key, min, max, step, fmt = (v) => v) => { const val = h('span', { class: 'dim' }, fmt(S[key])); const i = h('input', { type: 'range', min, max, step, value: S[key] }); i.oninput = () => { S[key] = +i.value; val.textContent = fmt(S[key]); this.cb.settingsChanged(true); }; box.append(h('label', {}, label, h('span', {}, i, ' ', val))); };
    const toggle = (label, key) => { const i = h('input', { type: 'checkbox' }); i.checked = !!S[key]; i.onchange = () => { S[key] = i.checked; this.cb.settingsChanged(true); }; box.append(h('label', {}, label, i)); };
    const select = (label, key, opts, onSet) => { const i = h('select', {}, ...opts.map(([v, t]) => h('option', { value: v }, t))); i.value = String(S[key]); i.onchange = () => { S[key] = isNaN(+i.value) ? i.value : +i.value; if (onSet) onSet(S[key]); this.cb.settingsChanged(true); }; box.append(h('label', {}, label, i)); };
    sec('Graphics');
    select('Quality preset', 'quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], (q) => { Object.assign(S, Save.QUALITY[q]); this.buildSettings(); });
    select('Visual effects (bloom, light shafts, AO, reflections)', 'gfxTier', [['auto', 'Auto (adapts to your PC)'], [0, '0 - Off (weakest PCs)'], [1, '1 - Glow'], [2, '2 - Glow + light shafts'], [3, '3 - Everything (RTX)']]);
    slider('Detail distance (fractal trees)', 'detailDist', 40, 300, 10, (v) => v + ' m');
    select('Frame rate limit', 'fpsCap', [[30, '30 FPS (smooth & cool)'], [60, '60 FPS'], [0, 'Unlimited']]);
    slider('Field of view', 'fov', 50, 100, 1, (v) => v + '°');
    slider('Resolution scale', 'pixelRatio', 0.5, 2, 0.05, (v) => Math.round(v * 100) + '%');
    slider('Plant density', 'vegDensity', 0.2, 1.5, 0.1, (v) => Math.round(v * 100) + '%');
    toggle('Shadows', 'shadows'); toggle('Show FPS', 'showFps');
    sec('Audio'); slider('Master volume', 'master', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'); slider('Effects volume', 'sfx', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'); slider('Music volume', 'music', 0, 1, 0.05, (v) => Math.round(v * 100) + '%');
    sec('Controls'); slider('Mouse sensitivity', 'sensitivity', 0.2, 3, 0.1, (v) => v.toFixed(1)); toggle('Invert mouse Y', 'invertY');
    const names = { forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', jump: 'Jump / swim up', run: 'Run', dive: 'Dive', use: 'Use / interact', craft: 'Craft menu', sense: 'Crystal sense', power: 'Hero power', fly: 'Fly on/off (winged heroes)', time: 'Change time of day', weather: 'Change weather', inventory: 'Inventory', map: 'World map', chat: 'Chat', unstuck: 'Unstuck', view: 'First/third person' };
    const grid = h('div', { class: 'stats' });
    for (const [a, label] of Object.entries(names)) { const b = h('button', {}, keyName(S.keys[a])); b.onclick = () => { if (this.rebinding) this.rebinding.btn.classList.remove('sel'); this.rebinding = { action: a, btn: b }; b.textContent = 'press a key…'; b.classList.add('sel'); }; grid.append(h('div', {}, label), b); }
    box.append(grid, h('p', { class: 'dim small' }, 'Arrow keys always move too. Press Esc while rebinding to keep the old key.'));
    sec('Game'); toggle('Auto-save every 2 minutes', 'autosave');
    box.append(h('button', { onclick: () => { Object.assign(S, JSON.parse(JSON.stringify(Save.DEFAULT_SETTINGS))); this.buildSettings(); this.cb.settingsChanged(true); } }, 'Reset to defaults'));
  }

  /* ---------- profile ---------- */
  fillProfile() {
    const p = this.profile; $('pf-name').value = p.name; $('pf-color').value = p.color; $('pf-hat').value = p.hat; { const sel = $('pf-char'); if (!sel.options.length) for (const c of CHARACTERS) sel.add(new Option(c.name, c.id)); sel.value = p.character || 'explorer'; }
    this.pickChar = p.character || 'explorer'; this.fillPack();
    const s = p.stats;
    $('pf-stats').innerHTML = `<div>Play time</div><div>${fmtTime(s.playtime)}</div><div>Crystals collected</div><div>${s.crystals}</div><div>Things crafted</div><div>${s.crafted}</div><div>Coins earned</div><div>${s.coinsEarned}</div><div>Distance walked</div><div>${(s.distance / 1000).toFixed(1)} km</div><div>Games saved</div><div>${s.saves}</div>`;
  }

  /* The 3D-PACK hero list: filter by group or text, click one to choose it (it previews on your player at once). */
  async fillPack() {
    await loadCatalog(); const list = $('pf-plist'), g = $('pf-pgroup').value, q = $('pf-psearch').value.toLowerCase();
    if (!this.packWired) {
      this.packWired = true;
      $('pf-pgroup').onchange = $('pf-psearch').oninput = () => this.fillPack();
      $('pf-char').onchange = () => { this.pickChar = $('pf-char').value; list.selectedIndex = -1; this.cb.previewChar && this.cb.previewChar(this.pickChar); };
      list.onchange = () => { this.pickChar = list.value; const c = Catalog.byId.get(list.value); $('pf-pinfo').innerHTML = c ? `<div>${c.n}</div><div>${c.sub} - ${c.h} m - ${c.t}</div>` : ''; this.cb.previewChar && this.cb.previewChar(list.value); };
    }
    list.innerHTML = '';
    for (const c of Catalog.list) { if (g && c.g !== g && c.sub !== g && c.arch !== g.toLowerCase()) continue; if (q && !(c.n + ' ' + c.arch).toLowerCase().includes(q)) continue; list.add(new Option(`${c.n}  (${c.sub})`, c.id)); if (list.options.length >= 300) break; }
    if (Catalog.byId.has(this.pickChar)) { list.value = this.pickChar; const c = Catalog.byId.get(this.pickChar); $('pf-pinfo').innerHTML = `<div>${c.n}</div><div>${c.sub} - ${c.h} m - ${c.t}</div>`; }
  }

  /* ---------- HUD ---------- */
  toast(msg) { const t = h('div', { class: 'toast' }, msg); const box = $('toasts'); box.append(t); setTimeout(() => t.remove(), 4000); while (box.children.length > 4) box.firstChild.remove(); }
  prompt(text) { const p = $('prompt'); if (text) { if (p.textContent !== text) p.textContent = text; p.classList.remove('hidden'); } else p.classList.add('hidden'); }
  setCoins(n) { $('coin-n').textContent = n; }
  setLocation(t) { if ($('loc').textContent !== t) $('loc').textContent = t; }
  setClock(t) { $('clock').textContent = t; }
  setFps(t) { $('fps').textContent = t; }
  npcTip(t) { const e = $('npc-tip'); if (t) { e.textContent = t; e.classList.remove('hidden'); } else e.classList.add('hidden'); }
  breath(v) { const b = $('breath'); if (v < 0.999) { b.classList.remove('hidden'); b.firstChild.style.width = Math.round(v * 100) + '%'; } else b.classList.add('hidden'); }
  underwater(on) { $('underwater').classList.toggle('hidden', !on); }
  placeHint(t) { const e = $('place-hint'); if (t) { e.textContent = t; e.classList.remove('hidden'); } else e.classList.add('hidden'); }
  fade(on) { $('fade').classList.toggle('on', on); }
  showFps(on) { $('fps').style.display = on ? '' : 'none'; }
  chat(from, text) { const l = $('chatlog'); const d = h('div', {}, h('b', { style: 'color:#8cf' }, from + ': '), text); l.append(d); while (l.children.length > 7) l.firstChild.remove(); setTimeout(() => d.remove(), 15000); }
  chatOpen(on) { const i = $('chatinput'); i.classList.toggle('hidden', !on); if (on) { i.value = ''; i.focus(); } else i.blur(); return i; }
  elements(inv, sel) {
    const box = $('elements'); box.innerHTML = '';
    for (const id of ELEMENT_IDS) { const E = ELEMENTS[id]; const c = h('div', { class: 'el' + (sel === id ? ' sel' : ''), style: `border-color:${E.css};color:${E.css}` }, h('b', {}, inv.crystals[id] || 0), E.name); box.append(c); }
  }

  /* ---------- shop ---------- */
  openShop(ctx) {
    this.show('shop'); this.shopCtx = ctx; this.renderShop();
  }
  renderShop() {
    const { cb } = this, ctx = this.shopCtx, inv = cb.inventory(), box = $('shop-body'); box.innerHTML = '';
    $('shop-title').textContent = ctx.title;
    box.append(h('p', {}, h('b', {}, '◎ ' + inv.coins + ' coins'), h('span', { class: 'dim' }, ctx.note ? '   ' + ctx.note : '')));
    box.append(h('h3', {}, 'Sell crystals'));
    for (const id of ELEMENT_IDS) {
      const n = inv.crystals[id] || 0, E = ELEMENTS[id], price = Math.round(E.price * ctx.sellMult);
      box.append(h('div', { class: 'card' }, h('span', { class: 'dot', style: 'background:' + E.css }), h('div', { class: 'grow' }, h('b', {}, E.name + ' crystal'), h('span', { class: 'dim' }, `  ×${n}   ◎ ${price} each`)),
        h('button', { disabled: n ? null : 'true', onclick: () => { cb.sell(id, 1, price); this.renderShop(); } }, 'Sell 1'),
        h('button', { disabled: n ? null : 'true', onclick: () => { cb.sell(id, n, price); this.renderShop(); } }, 'Sell all (' + n * price + ')')));
    }
    box.append(h('h3', {}, 'Buy crystals'));
    for (const id of ELEMENT_IDS) {
      const E = ELEMENTS[id], price = Math.round(E.price * ctx.buyMult);
      box.append(h('div', { class: 'card' }, h('span', { class: 'dot', style: 'background:' + E.css }), h('div', { class: 'grow' }, h('b', {}, E.name + ' crystal'), h('span', { class: 'dim' }, `   ◎ ${price}`)),
        h('button', { disabled: inv.coins >= price ? null : 'true', onclick: () => { cb.buy(id, 1, price); this.renderShop(); } }, 'Buy 1'),
        h('button', { disabled: inv.coins >= price * 5 ? null : 'true', onclick: () => { cb.buy(id, 5, price); this.renderShop(); } }, 'Buy 5')));
    }
    if (ctx.village) box.append(h('p', { class: 'dim small' }, `${ctx.village.name}: level ${ctx.village.level}, ${ctx.village.pop} villagers, wood ${Math.round(ctx.village.stock.wood)}, stone ${Math.round(ctx.village.stock.stone)}, food ${Math.round(ctx.village.stock.food)}`));
  }

  /* ---------- craft ---------- */
  openCraft() { this.show('craft'); this.renderCraft(); }
  renderCraft() {
    const inv = this.cb.inventory(), box = $('craft-body'); box.innerHTML = '';
    for (const id of ELEMENT_IDS) {
      const E = ELEMENTS[id], n = inv.crystals[id] || 0;
      const row = h('div', { class: 'card', style: 'flex-direction:column;align-items:stretch' },
        h('div', { style: `color:${E.css}` }, h('b', {}, E.name), `  ${n} / ${CRAFT_COST} needed per item`), h('div', { class: 'meter', style: 'width:100%' }, h('div', { style: `width:${Math.min(100, (n / CRAFT_COST) * 100)}%;background:${E.css}` })),
        h('div', { class: 'row' }, ...E.shapes.map((s) => h('button', { disabled: n >= CRAFT_COST ? null : 'true', onclick: () => this.cb.selectCraft(id, s) }, s))));
      box.append(row);
    }
  }

  /* ---------- inventory ---------- */
  openInventory() {
    const inv = this.cb.inventory(), box = $('inv-body'); box.innerHTML = '';
    box.append(h('p', {}, h('b', {}, '◎ ' + inv.coins + ' coins')));
    for (const id of ELEMENT_IDS) { const E = ELEMENTS[id]; box.append(h('div', { class: 'card' }, h('span', { class: 'dot', style: 'background:' + E.css }), h('div', { class: 'grow' }, E.name + ' crystals'), h('b', {}, inv.crystals[id] || 0))); }
    box.append(h('p', { class: 'dim small' }, 'Merge 5 crystals of one element with R. Sell crystals in any shop (F near a shop door).'));
    this.show('inventory');
  }
  openMap() { this.show('worldmap'); this.cb.drawBigMap($('bigmap')); }
}
