/*
 * web/js/main.js - the game itself: starts the world, runs the loop, connects everything
 * ----------------------------------------------------------------------------------------
 * WHY: this is the conductor. The other files each do one job (terrain, water, NPCs, UI...);
 *      this file creates them in the right order and calls them every frame.
 * HOW (big picture):
 *   1. Menus (ui.js) call Game.startNew / loadSlot / joinServer.
 *   2. enterWorld() builds a GameState (shared with the server code), creates all 3D parts,
 *      "primes" the terrain so you never see holes, then hands control to the player.
 *   3. frame() runs every display frame:
 *        input -> NPC simulation (offline) or network snapshots (online) -> player physics ->
 *        camera -> update every visual system -> interactions (crystals, shops, caves,
 *        crafting) -> HUD -> render.
 *   4. Offline play simulates the NPCs locally. Online play only DISPLAYS what the server sends.
 *   Frame-rate: a cap (30/60/unlimited) and an adaptive resolution scale keep the game smooth.
 * Debugging: in the browser console, `__game` gives access to everything (state, player...).
 * IMPROVE: split Game into smaller classes (Session, Interaction, Hud) as features grow, move
 *      terrain generation to a Web Worker, and add a proper title-screen fly-over.
 */
import * as THREE from 'three';
import { GameState } from '../shared/state.js';
import { Sim } from '../shared/sim.js';
import { ELEMENTS, ELEMENT_IDS, CRAFT_COST, START_COINS, DAY_LENGTH_SEC, BIOME_NAMES, WORLD_SIZE, SEA_MARGIN, VERSION, CAVE_Y } from '../shared/constants.js';

/* the overview map covers the country plus a little sea: a 60 km square starting at OV0 */
const OV0 = SEA_MARGIN - 5000, OVS = 60000;
import { clamp, hashString } from '../shared/util.js';
import * as Save from './save.js';
import { makeTextures } from './textures.js';
import { Environment } from './env.js';
import { Terrain, biomeRGB } from './terrain.js';
import { Water } from './water.js';
import { SettlementRenderer } from './settle3d.js';
import { NpcRenderer } from './npc3d.js';
import { Vegetation } from './vegetation.js';
import { CrystalRenderer, Effects } from './crystals3d.js';
import { PlacedRenderer, SHAPES } from './craft3d.js';
import { CaveRoom, CAVE_ENTRY, CAVE_EXIT } from './cave.js';
import { Interior, ENTERABLE, TYPE_NAMES, INT_Y } from './interior.js';
import { Input, Player, Avatar } from './player.js';
import { Audio3 } from './audio.js';
import { Fx3D } from './pixelfx3d.js';
import { Spells, CHARGES_PER_CRYSTAL } from './spells.js';
import { Weather } from './weather.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { initLegal } from './legal.js';
import { usePower, updateBadge } from './abilities.js';
import { Radial } from './radial.js';
import { Gfx, guessTier } from './gfx.js';
import { softShadows } from './terrainfx.js';
import { Dragons } from './dragons.js';
import { Life } from './life.js';
import { Combat } from './combat.js';
import { Quests } from './quests.js';
import { Boss } from './boss.js';
import { LANDMARKS } from '../shared/themes.js';
import { TouchControls, isTouch } from './touch.js';
import { Net, pingServer } from './net.js';
import { UI } from './ui.js';

const $ = (id) => document.getElementById(id);
const nap = (ms = 0) => new Promise((r) => setTimeout(r, ms));

class Game {
  constructor() {
    this.settings = Save.loadSettings(); this.profile = Save.loadProfile();
    /* first start on a phone/tablet: use the light graphics preset and 30 FPS so it runs smoothly */
    if (isTouch() && !localStorage.getItem('cr_settings')) { Object.assign(this.settings, Save.QUALITY.low, { quality: 'low', fpsCap: 30, showFps: false }); Save.saveSettings(this.settings); }
    this.canvas = $('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = this.settings.shadows; this.renderer.shadowMap.type = THREE.PCFShadowMap; if (this.settings.quality !== 'low') softShadows(12, 2.4);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0;
    this.adapt = 1; this.mode = 'title'; this.w = null; this.net = new Net(); this.online = false;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.2, 40000);
    this.tex = makeTextures(this.settings.quality === 'low' ? 0 : 1);
    this.input = new Input(this.canvas, this.settings);
    this.input.onUnlock = () => { if (this.mode === 'playing' && !this.ui.isOverlayOpen()) this.pause(); };
    this.audio = new Audio3(this.settings);
    this.inv = { coins: START_COINS, crystals: Object.fromEntries(ELEMENT_IDS.map((e) => [e, 0])), charges: Object.fromEntries(ELEMENT_IDS.map((e) => [e, 0])) };
    this.playtime = 0; this.slot = 1; this.autoT = 0; this.statT = 0;
    this.clock = new THREE.Clock(); this.fpsAcc = 0; this.fpsN = 0; this.fps = 0; this.lastRender = 0; this.hudT = 0; this.mapT = 0; this.mapPulse = 0;
    this.pending = new Map(); this.remote = new Map(); this.npcNet = new Map(); this.npcMeta = new Map();
    this.craft = null; this.ghost = null; this.sense = null; this.cave = null; this.nearCave = null; this.nearShop = null; this.walked = 0;

    this.ui = new UI(this.callbacks(), this.settings, this.profile);
    if (isTouch()) this.touch = new TouchControls(this);
    this.ui.showFps(this.settings.showFps);
    addEventListener('resize', () => this.resize()); this.resize();
    addEventListener('keydown', (e) => this.onKey(e));
    this.canvas.addEventListener('mousedown', () => { if (this.mode === 'playing' && !this.input.locked) { this.audio.init(); this.input.lock(); } });
    addEventListener('beforeunload', () => { if (this.online) this.net.close(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'playing' && !this.online) this.pause(); });
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /* ============================== callbacks for the UI ============================== */
  callbacks() {
    return {
      quickPlay: () => this.quickPlay(),
      hasSession: () => !!this.w, sfx: (n) => { this.audio.init(); this.audio.play(n); },
      continueGame: () => { if (this.w) this.resume(); else { const n = Save.lastSlot() || [1, 2, 3].find((i) => Save.slotMeta(i)); if (n) this.loadSlot(n); } },
      startNew: (seed, slot) => { this.slot = slot; this.enterWorld({ seed, online: false }); },
      loadSlot: (n) => this.loadSlot(n),
      joinServer: (url, name) => this.joinServer(url, name),
      settingsChanged: (live) => this.applySettings(),
      previewChar: (id) => { if (this.player) this.player.avatar.setCharacter(id); },
      profileChanged: () => { if (this.player) { this.player.avatar.setColor(this.profile.color); this.player.avatar.setHat(this.profile.hat | 0); this.player.avatar.setCharacter(this.profile.character || 'explorer'); } },
      resume: () => this.resume(), saveNow: () => this.saveGame(true), unstuck: () => this.unstuck(), quitToTitle: () => this.quitToTitle(),
      closePanel: () => this.closePanel(),
      inventory: () => this.inv,
      sell: (id, n, price) => { n = Math.min(n, this.inv.crystals[id] || 0); if (!n) return; this.inv.crystals[id] -= n; this.inv.coins += n * price; this.profile.stats.coinsEarned += n * price; this.audio.play('coin'); this.refreshHud(true); this.saveInv(); },
      buy: (id, n, price) => { if (this.inv.coins < n * price) return this.audio.play('error'); this.inv.coins -= n * price; this.inv.crystals[id] += n; this.audio.play('coin'); this.refreshHud(true); this.saveInv(); },
      selectCraft: (el, shape) => this.beginPlacing(el, shape),
      drawBigMap: (c) => this.drawBigMap(c),
    };
  }

  applySettings() {
    const S = this.settings;
    this.camera.fov = S.fov; this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = S.shadows; if (this.w) { this.w.env.sun.castShadow = S.shadows && !this.cave; this.w.veg.settings = S; this.dropVeg(); }
    this.ui.showFps(S.showFps); this.audio.apply(); this.resize();
  }
  dropVeg() { if (!this.w) return; for (const k of [...this.w.veg.chunks.keys()]) this.w.veg.drop(k); this.w.veg.last.set(1e9, 1e9); }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.settings.pixelRatio * this.adapt;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(innerWidth, innerHeight, false); if (this.gfx) this.gfx.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
  }


  /* ============================== quick play ============================== */
  /* One button for everyone: look for a known multiplayer server (last used first). If one answers,
     join it and meet real players. If none answers (no internet, server off) play offline, where
     the villagers (NPCs) are your only company. Offline play never needs internet. */
  async quickPlay() {
    const ui = this.ui; ui.toast('Looking for a server…');
    const list = (ui.servers || []).slice();
    const last = Save.getKV('lastServer', null);
    list.sort((a, b) => (b.host === last) - (a.host === last));
    const tests = await Promise.all(list.slice(0, 6).map(async (s) => { const p = Save.parseAddress(s.host, location.protocol === 'https:'); if (!p) return null; const r = await pingServer(p.http, 3000); return r ? { s, p, r } : null; }));
    const hit = tests.find((t) => t);
    if (hit) { Save.setKV('lastServer', hit.s.host); ui.toast('Joining ' + (hit.r.name || hit.s.name) + '…'); return this.joinServer(hit.p.ws, hit.s.name); }
    ui.toast('No server found - playing offline. Villagers (NPCs) will keep you company.');
    const n = Save.lastSlot() || [1, 2, 3].find((i) => Save.slotMeta(i));
    if (n) return this.loadSlot(n);
    this.slot = 1; return this.enterWorld({ seed: 1337, online: false });
  }

  /* ============================== entering a world ============================== */
  async loadSlot(n) {
    const s = Save.loadSlot(n);
    if (!s) return this.ui.toast('Save slot ' + n + ' is empty or damaged');
    this.slot = n;
    if (s.fromBackup) this.ui.toast('Main save was damaged - loaded the backup');
    await this.enterWorld({ seed: s.meta.seed, online: false, data: s.data, meta: s.meta });
  }

  async enterWorld({ seed, online, data, welcome, meta }) {
    this.leaveWorld();
    const ui = this.ui; ui.reset('loading'); ui.hudVisible(false);
    ui.loading(0.02, 'Shaping the continent…', online ? 'Joining server…' : 'Generating world…'); await nap(40);
    const state = new GameState(seed);
    ui.loading(0.25, 'Placing villages and cities…'); await nap(20);
    const scene = new THREE.Scene();
    /* soft image-based light: gives metals, skin and wet surfaces something to reflect and lifts flat shadows. Low strength so the sunset mood stays. */
    if (this.settings.quality !== 'low') { const pm = new THREE.PMREMGenerator(this.renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.3; pm.dispose(); }
    const sim = online ? null : new Sim(state, (t, d) => this.onSimEvent(t, d));
    if (data && !online) { state.loadJSON(data.state); }
    if (welcome) this.applyWelcome(state, welcome);
    this.online = !!online;
    const S = this.settings;
    const env = new Environment(scene, this.renderer, this.tex, S);
    const terrain = new Terrain(state.world, scene, this.tex, S);
    const water = new Water(scene, state.world, this.tex);
    const settle = new SettlementRenderer(scene, state, this.tex, S);
    const npcs = new NpcRenderer(scene, state.world);
    const veg = new Vegetation(scene, state, S);
    const crystals = new CrystalRenderer(scene, state, this.tex); crystals.setLandmarks(state.world.landmarkCrystals());
    const placed = new PlacedRenderer(scene, state, this.tex); placed.sync();
    const effects = new Effects(scene, this.tex);
    const fx = new Fx3D(scene, this.camera);
    this.w = { state, sim, scene, env, terrain, water, settle, npcs, veg, crystals, placed, effects, fx, world: state.world };
    if (!this.spells) this.spells = new Spells(this);
    if (!this.radial) this.radial = new Radial(this);
    if (!this.weather) this.weather = new Weather(this); this.weather.attach(scene);
    this.spells.attach(this.w);
    if (!this.dragons) this.dragons = new Dragons(this);
    this.dragons.attach(this.w);
    if (!this.life) this.life = new Life(this);
    if (!this.combat) this.combat = new Combat(this);
    if (!this.quests) this.quests = new Quests(this);
    if (!this.boss) this.boss = new Boss(this);
    this.player = new Player(scene, this.input, S, this.profile); this.player.avatar.setTag(this.profile.name);
    if (this.sessionChar) this.player.avatar.setCharacter(this.sessionChar);
    scene.add(this.camera);

    /* where do we start? saved position, server spawn, or the first city */
    let sp = data && data.player ? data.player : null;
    if (!sp) { const st = welcome ? welcome.spawn : state.world.start; const q = state.world.nearestSafe(st.x + 4, st.z + 14); sp = { x: q.x, z: q.z, yaw: Math.PI, pitch: 0.3 }; }
    this.player.yaw = sp.yaw || 0; this.player.pitch = sp.pitch || 0.3;
    this.player.teleport(sp.x, state.world.height(sp.x, sp.z) + 0.5, sp.z);
    const pp = this.player.pushOut(sp.x, sp.z, state.villages); this.player.pos.x = pp[0]; this.player.pos.z = pp[1];
    this.inv = data && data.inv ? data.inv : (online ? Save.getKV('inv_' + welcome.name, null) : null) || { coins: START_COINS, crystals: Object.fromEntries(ELEMENT_IDS.map((e) => [e, 0])) };
    for (const id of ELEMENT_IDS) this.inv.crystals[id] = this.inv.crystals[id] || 0;
    if (!this.inv.charges) this.inv.charges = {}; for (const id of ELEMENT_IDS) this.inv.charges[id] = this.inv.charges[id] || 0;
    this.playtime = meta ? meta.playtime : 0; this.serverName = welcome ? welcome.name : null;

    /* prime: build the ground, plants and towns around the start so nothing pops in */
    ui.loading(0.4, 'Building terrain…'); await nap(10);
    const cam = this.player.pos;
    terrain.loading = true; veg.loading = true;
    this.buildOverview();
    ui.loading(0.55, 'Growing forests…'); await nap(10);
    terrain.update(cam, 1);
    const total = terrain.queue.length; let guard = 0;
    while ((terrain.queue.length || veg.queue.length || guard < 4) && guard < 400) {
      terrain.update(cam, 1); veg.update(cam, 1); settle.update(cam, 0.016, 12); crystals.update(cam, 0.4); placed.sync();
      guard++; if (guard % 6 === 0) { ui.loading(0.55 + 0.4 * (1 - terrain.queue.length / Math.max(1, total)), 'Building terrain…'); await nap(0); }
    }
    terrain.loading = false; veg.loading = false; terrain.updateVisibility();
    for (let i = 0; i < 8; i++) settle.update(cam, 0.016, 12);
    ui.loading(1, 'Ready'); await nap(150);
    ui.show(null); ui.hudVisible(true); this.spells.show(true); this.mode = 'playing'; this.input.enabled = true;
    this.life.attach(this.w); this.combat.attach(this.w); this.quests.attach(this.w); this.boss.attach(this.w); this.combat.show(true);
    this.clock.getDelta();
    ui.elements(this.inv, null); ui.setCoins(this.inv.coins); this.applySettings();
    ui.toast(online ? 'Connected to ' + welcome.name + ' - ' + welcome.motd : 'Click the screen to look around. Press Esc for the menu.');
    this.audio.init();
  }

  leaveWorld() {
    if (this.online) this.net.close();
    if (this.w) { this.w.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    if (this.cave) { this.cave = null; }
    if (this.spells) { this.spells.detach(); this.spells.show(false); }
    if (this.dragons) this.dragons.detach();
    if (this.life) this.life.detach();
    if (this.quests) this.quests.detach();
    if (this.boss) this.boss.detach();
    if (this.combat) { this.combat.detach(); this.combat.show(false); }
    this.w = null; this.player = null; this.remote.clear(); this.npcNet.clear(); this.npcMeta.clear(); this.pending.clear(); this.ghost = null; this.craft = null; this.sense = null; this.online = false;
  }

  /* ============================== multiplayer ============================== */
  async joinServer(url, name) {
    const ui = this.ui; ui.reset('loading'); ui.loading(0.05, 'Connecting to ' + url + '…', 'Joining server…');
    this.leaveWorld();
    try {
      const welcome = await this.net.connect(url, { name: this.profile.name, color: parseInt(this.profile.color.slice(1), 16), hat: this.profile.hat | 0, character: this.profile.character || 'explorer' }, this.netHandlers());
      if (welcome.character && welcome.character !== this.profile.character && /^(HUM|MON|ANI)_/.test(this.profile.character || '')) { this.ui.toast('That hero is taken on this server. You are ' + welcome.character); this.sessionChar = welcome.character; } else this.sessionChar = null;
      welcome.name = welcome.name || name; welcome.addr = url; try { Save.setKV('lastServer', new URL(url).host); } catch {}
      for (const p of welcome.players) this.addRemote(p);
      await this.enterWorld({ seed: welcome.seed, online: true, welcome });
    } catch (e) { this.net.close(); ui.reset('multi'); ui.renderServers(); ui.toast('Could not join: ' + e.message); }
  }
  applyWelcome(state, m) {
    state.clock = m.clock; state.collected = new Map(m.collected); state.placed = m.placed || [];
    for (const e of m.edits || []) state.world.addEdit(e);
    for (const sv of m.villages) { const v = state.villageById.get(sv.id); if (!v) continue; v.level = sv.level; v.stock = sv.stock; v.buildings = sv.buildings; v.ver = sv.ver + 1; }
  }
  netHandlers() {
    const g = () => this.w;
    return {
      snap: (m) => { if (!g()) return; this.w.state.clock = m.clock; for (const p of m.players) { const r = this.remote.get(p[0]); if (r) { r.tx = p[1]; r.ty = p[2]; r.tz = p[3]; r.tr = p[4]; r.cave = p[6]; } } for (const mt of m.meta) this.npcMeta.set(mt[0], { name: mt[1], role: mt[2], look: mt[3], v: mt[4] }); const seen = new Set(); for (const n of m.npcs) { seen.add(n[0]); let o = this.npcNet.get(n[0]); if (!o) { o = { id: n[0], x: n[1], z: n[2], rot: n[3] }; this.npcNet.set(n[0], o); } o.tx = n[1]; o.tz = n[2]; o.trot = n[3]; o.st = n[4]; o.carry = n[5]; const sn = this.w.state.npcs.get(n[0]); if (sn) { sn.dead = !!(n[6] & 1); sn.fear = n[6] & 2 ? 1 : 0; sn.fight = n[6] & 4 ? 1 : 0; sn.react = sn.fear ? 'flee' : sn.fight ? 'fight' : null; sn.say = n[7] || null; sn.sayT = n[7] ? 1 : 0; } } for (const id of [...this.npcNet.keys()]) if (!seen.has(id)) this.npcNet.delete(id); },
      join: (m) => { this.addRemote(m); this.ui.toast(m.name + ' joined'); },
      leave: (m) => { const r = this.remote.get(m.id); if (r) { this.w.scene.remove(r.av.group); this.remote.delete(m.id); this.ui.toast(r.name + ' left'); } },
      crystal: (m) => { if (!g()) return; this.w.state.collectCrystal(m.id); this.w.crystals.remove(m.id); },
      collectResult: (m) => { const c = this.pending.get(m.id); this.pending.delete(m.id); if (!c) return; if (m.ok) this.gotCrystal(c); else { this.w.crystals.remove(m.id); this.ui.toast('Someone else took it first'); } },
      placed: (m) => { if (!g()) return; if (!this.w.state.placed.some((o) => o.id === m.o.id)) this.w.state.placed.push(m.o); this.w.placed.sync(); },
      edit: (m) => { if (g()) this.w.world.addEdit(m.e); },
      build: (m) => { if (!g()) return; const v = this.w.state.villageById.get(m.v); if (!v) return; const i = v.buildings.findIndex((b) => b.id === m.b.id); if (i >= 0) v.buildings[i] = m.b; else v.buildings.push(m.b); v.ver++; if (m.done) this.ui.toast(`${v.name}: a ${m.b.type} was finished${m.levelUp ? ' - the town grew!' : ''}`); },
      villages: (m) => { if (!g()) return; for (const r of m.list) { const v = this.w.state.villageById.get(r[0]); if (v) { v.level = r[1]; v.stock.wood = r[2]; v.stock.stone = r[3]; v.stock.food = r[4]; v.stock.coins = r[5]; v.stock.crystal = r[6]; v.pop = r[7]; } } },
      chat: (m) => this.ui.chat(m.from, m.text),
      close: () => { if (this.online && this.w) { this.ui.toast('Disconnected from the server'); this.quitToTitle(true); } },
    };
  }
  addRemote(p) {
    const av = new Avatar(p.color || 0x3498db, p.hat | 0, p.character || 'explorer'); av.setTag(p.name); this.remotePending = this.remotePending || [];
    this.remote.set(p.id, { id: p.id, name: p.name, av, tx: 0, ty: 0, tz: 0, tr: 0, init: false, cave: 0 });
    if (this.w) this.w.scene.add(av.group); else this.remotePending.push(av);
  }

  /* ============================== simulation events (offline) ============================== */
  onSimEvent(t, d) {
    if (!this.w) return;
    if (t === 'crystal') this.w.crystals.remove(d.id);
    if (t === 'build') {
      const v = this.w.state.villageById.get(d.v);
      if (d.done && v && this.player && Math.hypot(v.x - this.player.pos.x, v.z - this.player.pos.z) < 700) { this.ui.toast(`${v.name}: villagers finished a ${d.b.type}${d.levelUp ? ' - the town grew!' : ''}`); this.audio.play('build'); }
    }
  }

  /* ============================== keys ============================== */
  onKey(e) {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
      if (e.target.id === 'chatinput') { if (e.key === 'Enter') { const t = e.target.value.trim(); if (t) { this.net.send({ t: 'chat', text: t }); this.ui.chat(this.profile.name, t); } this.closeChat(); } else if (e.key === 'Escape') this.closeChat(); }
      return;
    }
    const K = this.settings.keys;
    if (e.code === 'Escape') {
      if (this.mode === 'playing' && this.craft) { this.cancelPlacing(); return; }
      if (this.mode === 'panel') { this.closePanel(); return; }
      if (this.mode === 'paused') { this.resume(); return; }
      if (this.mode === 'playing' && !this.input.locked && !this.ui.isOverlayOpen()) this.pause();
      return;
    }
    if (this.mode !== 'playing') return;
    if (e.code === 'F5') { e.preventDefault(); this.saveGame(true); return; }
    if (e.code === 'KeyJ') { this.quests.toggleLog(); return; }
    if (e.code === 'KeyE' && !this.craft && !this.dragons.mount && this.quests.talk()) return;
    if (e.code === K.use) this.interact();
    else if (e.code === K.craft) this.openPanel('craft');
    else if (e.code === K.inventory) this.openPanel('inventory');
    else if (e.code === K.map) this.openPanel('map');
    else if (e.code === K.sense) this.doSense();
    else if (e.code === 'KeyG') this.radial.toggleKey();
    else if (e.code === (K.power || 'KeyX')) usePower(this);
    else if (e.code === (K.time || 'KeyN') && this.weather) this.weather.nextTime();
    else if (e.code === (K.weather || 'KeyB') && this.weather) this.weather.next();
    else if (e.code === K.unstuck) this.unstuck();
    else if (e.code === K.chat || e.code === 'Enter') { if (this.online) { e.preventDefault(); this.input.unlock(); this.ui.chatOpen(true); this.input.enabled = false; } }
    else if (this.craft && (e.code === 'KeyQ' || e.code === 'KeyE')) this.cycleShape(e.code === 'KeyE' ? 1 : -1);
  }
  closeChat() { this.ui.chatOpen(false); this.input.enabled = true; if (this.mode === 'playing') this.input.lock(); }

  /* ============================== panels / pause ============================== */
  openPanel(name) {
    if (this.mode !== 'playing') return;
    if (this.craft) this.cancelPlacing();
    this.mode = 'panel'; this.input.enabled = false; this.input.unlock(); this.audio.play('click');
    if (name === 'craft') this.ui.openCraft(); else if (name === 'inventory') this.ui.openInventory(); else if (name === 'map') this.ui.openMap();
  }
  closePanel() { this.ui.show(null); this.mode = 'playing'; this.input.enabled = true; this.input.lock(); this.refreshHud(true); }
  pause() { if (this.mode !== 'playing') return; this.mode = 'paused'; this.input.enabled = false; this.input.unlock(); this.ui.reset('pause'); if (!this.online && this.settings.autosave) this.saveGame(false); }
  resume() { if (!this.w) return; this.ui.show(null); this.mode = 'playing'; this.input.enabled = true; this.input.lock(); this.clock.getDelta(); this.ui.refreshTitle && this.ui.refreshTitle(); }
  quitToTitle(silent) {
    if (!this.online && this.w && !silent) this.saveGame(false);
    this.leaveWorld(); this.mode = 'title'; this.input.enabled = false; this.input.unlock(); this.ui.hudVisible(false); this.ui.reset('title'); this.ui.refreshTitle();
  }

  /* ============================== save / inventory ============================== */
  saveInv() { if (this.online && this.serverName) Save.setKV('inv_' + this.serverName, this.inv); }
  saveGame(toast) {
    if (!this.w) return;
    if (this.online) { this.saveInv(); if (toast) this.ui.toast('Inventory saved on this device (the server saves the world)'); return; }
    const p = this.player, s = this.w.state;
    const meta = { name: this.profile.name, seed: s.seed, time: Date.now(), playtime: this.playtime, day: Math.floor(s.clock / DAY_LENGTH_SEC) + 1, coins: this.inv.coins, version: VERSION };
    const r = Save.saveSlot(this.slot, meta, { state: s.toJSON(), player: { x: p.pos.x, z: p.pos.z, yaw: p.yaw, pitch: p.pitch }, inv: this.inv });
    this.profile.stats.saves++; Save.saveProfile(this.profile);
    if (toast || !r.ok) this.ui.toast(r.ok ? `Game saved (slot ${this.slot}, ${r.kb} KB)` : 'Save failed: ' + r.error + ' - use Export in Load Game');
    if (r.ok) this.audio.play('save');
  }

  /* ============================== interaction ============================== */
  /* Famous landmarks: when you walk within 70 m of one for the first time you "discover" it: a banner and +20 coins.
     Discovered landmarks are saved in the profile (profile.landmarks). IMPROVE: show them on the map, add a collection screen. */
  landmarkTick(dt) {
    this.lmT = (this.lmT || 0) - dt; if (this.lmT > 0 || this.cave) return; this.lmT = 1;
    const p = this.player.pos, found = (this.profile.landmarks = this.profile.landmarks || []);
    for (const v of this.w.state.villages) {
      if (Math.hypot(v.x - p.x, v.z - p.z) > v.radius + 120) continue;
      for (const b of v.buildings) if (b.type === 'landmark' && Math.hypot(b.x - p.x, b.z - p.z) < 70 && !found.includes(b.id)) {
        found.push(b.id); const L = LANDMARKS[b.lm]; this.inv.coins += 20; this.ui.setCoins(this.inv.coins);
        this.ui.toast(`Landmark discovered: ${L.name} (${v.name})  +20 coins`); this.audio.play('grow');
      }
    }
  }
  interact() {
    if (this.dragons.mount) return this.dragons.land();
    if (this.nearDragon) return this.dragons.start(this.nearDragon);
    if (this.cave) { if (this.nearExit) this.leaveCave(); else if (this.nearShop) this.openShop(this.nearShop); return; }
    if (this.nearCave) this.enterCave(this.nearCave);
    else if (this.nearDoor) this.enterBuilding(this.nearDoor.b, this.nearDoor.v);
    else if (this.nearShop) this.openShop(this.nearShop);
  }
  openShop(s) {
    this.mode = 'panel'; this.input.enabled = false; this.input.unlock(); this.audio.play('door');
    this.ui.openShop(s);
  }
  /* hide or show everything that belongs to the outside world (used when going into a cave or a building) */
  setOutside(on) {
    const w = this.w;
    for (const o of [w.terrain.group, w.water.group, w.veg.group, w.settle.group, w.placed.group]) o.visible = on;
    w.npcs.legs.visible = w.npcs.body.visible = w.npcs.head.visible = w.npcs.hat.visible = w.npcs.pack.visible = on;
    w.env.setCave(!on, this.cave && this.cave.room.style.tint); w.env.sun.castShadow = on && this.settings.shadows;
  }
  async enterCave(def) {
    this.ui.fade(true); this.audio.play('door'); this.input.enabled = false; await nap(380);
    const w = this.w, room = new CaveRoom(w.scene, w.world, def);
    this.cave = { room, def }; this.setOutside(false);
    w.crystals.cave = room.crystals; w.crystals.clear();
    this.player.teleport(CAVE_ENTRY.x, room.groundY(CAVE_ENTRY.x, CAVE_ENTRY.z) + 0.2, CAVE_ENTRY.z); this.player.yaw = Math.PI; this.player.pitch = 0.2;
    await nap(120); this.ui.fade(false); this.input.enabled = true; this.ui.toast(def.name + ' - find the glowing crystals!');
  }
  /* Walk into a building through its door: build the room, move the player inside. */
  async enterBuilding(b, v) {
    this.ui.fade(true); this.audio.play('door'); this.input.enabled = false; await nap(320);
    const w = this.w, room = new Interior(w.scene, b, v, this.tex);
    const hash = [...String(b.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 90000, 7) + 10000;
    this.cave = { room, def: { id: hash, name: `${TYPE_NAMES[b.type] || 'Building'} - ${v.name}` }, interior: true, b, v };
    this.setOutside(false); w.env.hemi.intensity = 0.9; w.crystals.cave = []; w.crystals.clear();
    this.player.teleport(room.entry.x, INT_Y + 0.2, room.entry.z); this.player.yaw = 0; this.player.pitch = 0.2; this.player.dist = Math.min(this.player.dist, 3.6);
    if (room.counter) this.shopFor = this.shopInfo(v);
    await nap(120); this.ui.fade(false); this.input.enabled = true;
    this.ui.toast(this.cave.def.name + (room.counter ? ' - talk to the merchant (F) at the counter' : '  -  F at the door to leave'));
  }
  async leaveCave() {
    this.ui.fade(true); this.audio.play('door'); this.input.enabled = false; await nap(380);
    const w = this.w, c = this.cave, def = c.def;
    c.room.dispose(); this.cave = null; w.crystals.cave = null; w.crystals.clear(); this.setOutside(true); w.env.hemi.intensity = 1;
    if (c.interior) {                                           // step out of the front door, facing away from the building
      const b = c.b, fx = Math.sin(b.rot), fz = Math.cos(b.rot), dd = b.d / 2 + 2.4, x = b.x + fx * dd, z = b.z + fz * dd;
      this.player.teleport(x, w.world.height(x, z) + 0.3, z); this.player.yaw = b.rot + Math.PI; this.player.pitch = 0.25;
    } else {
      const ox = def.x + Math.cos(def.dir) * 9, oz = def.z + Math.sin(def.dir) * 9; const q = w.world.isSafe(ox, oz) ? { x: ox, z: oz } : w.world.nearestSafe(ox, oz);
      this.player.teleport(q.x, w.world.height(q.x, q.z) + 0.3, q.z); this.player.yaw = Math.atan2(-Math.cos(def.dir), -Math.sin(def.dir)); this.player.pitch = 0.3;
    }
    w.terrain.dirty = true; w.terrain.timer = 0; this.dropVeg();
    await nap(120); this.ui.fade(false); this.input.enabled = true;
  }
  shopInfo(v) { const ruin = v.kind === 'ruin'; return { title: ruin ? `${v.name} - Wandering Merchant` : `${v.name} Trading Post`, note: ruin ? 'Pays extra for crystals!' : '', sellMult: ruin ? 1.5 : v.kind === 'city' ? 1.0 : 0.9, buyMult: ruin ? 3.5 : 2.5, village: { name: v.name, level: v.level, pop: v.npcIds.length, stock: v.stock } }; }
  unstuck() {
    if (!this.w || !this.player) return;
    const p = this.player.pos;
    if (this.cave) { const e = this.cave.room.entry || CAVE_ENTRY; this.player.teleport(e.x, this.cave.room.groundY(e.x, e.z) + 0.3, e.z); this.ui.toast('Moved to the entrance'); return; }
    const q = this.w.world.nearestSafe(p.x, p.z); const c = this.player.pushOut(q.x, q.z, this.w.state.villages);
    this.player.teleport(c[0], this.w.world.height(c[0], c[1]) + 0.6, c[1]); this.ui.toast('Moved to a safe spot'); this.audio.play('click');
  }
  doSense() {
    const p = this.player.pos, st = this.w.state;
    const list = this.cave ? this.cave.room.crystals.filter((c) => !st.isCollected(c.id)) : st.crystalsNear(p.x, p.z, 900).concat(this.w.crystals.landmarks.filter((c) => !st.isCollected(c.id) && Math.hypot(c.x - p.x, c.z - p.z) < 1200));
    let best = null, bd = 1e12; for (const c of list) { const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2; if (d < bd) { bd = d; best = c; } }
    if (!best) return this.ui.toast('No crystals sensed nearby - explore further');
    this.sense = { c: best, until: performance.now() + 8000 }; this.audio.play('click');
  }

  /* ---------- crystals ---------- */
  gotCrystal(c) {
    const n = c.tier ? 3 : 1; this.inv.crystals[c.type] += n; this.spells.addCharges(c.type, n); this.profile.stats.crystals += n; this.quests.event('collect');
    this.ui.toast(`+${n} ${ELEMENTS[c.type].name} crystal${n > 1 ? 's' : ''}  ·  +${n * CHARGES_PER_CRYSTAL} ${ELEMENTS[c.type].name} spells`); this.audio.play('crystal'); this.w.effects.burst(c.x, c.y + 1, c.z, ELEMENTS[c.type].color); this.w.crystals.remove(c.id);
    this.ui.elements(this.inv, this.craft && this.craft.el); this.saveInv();
  }
  tryCollect() {
    const p = this.player.pos, c = this.w.crystals.nearest(p.x, p.z, 2.3);
    if (!c || Math.abs((c.y) - p.y) > 4 || this.pending.has(c.id)) return;
    if (this.online && !this.cave) { this.pending.set(c.id, c); this.net.send({ t: 'collect', id: c.id, type: c.type, tier: c.tier }); return; }
    if (this.cave) { this.w.state.collectCrystal(c.id, c.tier); this.gotCrystal(c); return; }
    if (this.w.state.collectCrystal(c.id, c.tier)) this.gotCrystal(c);
  }

  /* ---------- crafting & placing ---------- */
  beginPlacing(el, shape) {
    this.ui.show(null); this.mode = 'playing'; this.input.enabled = true; this.input.lock();
    this.craft = { el, shape }; this.makeGhost(); this.ui.elements(this.inv, el);
  }
  makeGhost() {
    if (this.ghost) { this.w.scene.remove(this.ghost); this.ghost = null; }
    const b = SHAPES[this.craft.shape]; if (!b) return;
    const g = b(); g.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = Math.min(o.material.opacity ?? 1, 0.5); o.material.depthWrite = false; } });
    this.ghost = g; this.w.scene.add(g);
  }
  cycleShape(d) { const list = ELEMENTS[this.craft.el].shapes; let i = list.indexOf(this.craft.shape); i = (i + d + list.length) % list.length; this.craft.shape = list[i]; this.makeGhost(); }
  cancelPlacing() { if (this.ghost) this.w.scene.remove(this.ghost); this.ghost = null; this.craft = null; this.ui.placeHint(null); this.ui.elements(this.inv, null); }
  /* where the crosshair ray hits the ground (max 45 m) */
  aimPoint() {
    const p = this.player, o = this.camera.position.clone(), d = new THREE.Vector3(); this.camera.getWorldDirection(d);
    const w = this.w.world;
    for (let t = 2; t < 55; t += 0.8) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y <= w.height(x, z)) { let a = t - 0.8, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; const mx = o.x + d.x * m, my = o.y + d.y * m, mz = o.z + d.z * m; if (my <= w.height(mx, mz)) b = m; else a = m; } const px = o.x + d.x * b, pz = o.z + d.z * b; return { x: px, z: pz, y: w.height(px, pz) }; } }
    return null;
  }
  updateGhost() {
    const a = this.aimPoint(); this.aim = a;
    if (this.ghost) { this.ghost.visible = !!a; if (a) { this.ghost.position.set(a.x, a.y, a.z); this.ghost.rotation.y = this.player.yaw; } }
    const E = ELEMENTS[this.craft.el]; this.ui.placeHint(`Placing: ${this.craft.shape} (${E.name})  -  Click to place, Q/E change shape, Esc cancel`);
  }
  placeCraft() {
    const a = this.aim; if (!a || !this.craft) return;
    const { el, shape } = this.craft;
    if ((this.inv.crystals[el] || 0) < CRAFT_COST) { this.ui.toast(`Need ${CRAFT_COST} ${ELEMENTS[el].name} crystals`); this.cancelPlacing(); return; }
    if (this.cave) { this.ui.toast('Crafting only works outside caves'); return; }
    this.inv.crystals[el] -= CRAFT_COST; this.profile.stats.crafted++; this.quests.event('craft');
    const rot = shape === 'Carve Cave Door' ? this.player.yaw : Math.random() * 6.28;
    let edit = null;
    if (shape === 'Raise Hill') edit = { x: a.x, z: a.z, r: 45, dh: 16 }; else if (shape === 'Raise Mountain') edit = { x: a.x, z: a.z, r: 110, dh: 60 };
    const o = { kind: 'craft', shape, element: el, x: a.x, y: a.y, z: a.z, rot, by: this.profile.name };
    if (this.online) this.net.send({ t: 'place', ...o, edit });
    else { if (edit) this.w.world.addEdit(edit); o.id = null; this.w.state.addPlaced(o); this.w.placed.sync(); }
    if (edit) { this.player.pos.y += edit.dh * 0.5; }                          // lift the player with the land so they are not buried
    this.audio.play('craft'); this.audio.play('place'); this.w.effects.burst(a.x, a.y + 1, a.z, ELEMENTS[el].color, 40, 8, 1.2, 5);
    this.ui.toast(`Created ${shape}!`); this.saveInv();
    if (this.inv.crystals[el] < CRAFT_COST) this.cancelPlacing(); else this.ui.elements(this.inv, el);
  }

  /* ============================== the frame ============================== */
  frame() {
    const raw = this.clock.getDelta();
    /* frame cap */
    const cap = this.settings.fpsCap; this.lastRender += raw;
    if (cap && this.lastRender < 1 / cap - 0.0015) return;
    const dt = Math.min(this.lastRender, 0.1); this.lastRender = 0;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc >= 1) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; this.adaptQuality(); if (this.settings.showFps) this.ui.setFps(Math.round(this.fps) + ' FPS' + (this.online ? '  ·  ' + Math.round(this.net.pingMs) + ' ms' : '')); }
    const W = this.w; if (!W || this.mode === 'title') return;
    try {
      const running = this.mode === 'playing' || (this.online && this.mode !== 'title');
      const ctx = { world: W.world, villages: W.state.villages, cave: this.cave && this.cave.room, wind: (x, y, z) => W.placed.windAt(x, y, z) };
      if (this.radial) this.radial.update(dt);
      if (this.weather) this.weather.update(dt, this.camera);
      if (this.mode === 'playing' && this.dragons.mount) {
        this.dragons.step(dt); this.ui.prompt(this.dragons.mount && this.dragons.mount.y - this.w.world.height(this.dragons.mount.x, this.dragons.mount.z) < 14 ? 'F  Land' : null);
      } else if (this.mode === 'playing') {
        this.playerStep(dt, ctx);
      } else this.player.updateCamera(this.camera, dt, ctx);
      /* world simulation: offline only while actually playing; online the server runs it */
      if (!this.online) { if (this.mode === 'playing' || this.mode === 'panel') W.sim.step(dt, [{ x: this.player.pos.x, z: this.player.pos.z }]); }
      else W.state.clock += dt;
      this.updateVisuals(dt, ctx);
      W.fx.update(dt); this.dragons.update(dt); if (this.mode === 'playing') { this.spells.update(dt); this.combat.update(dt); this.quests.update(dt); this.boss.update(dt); this.life.update(dt); this.landmarkTick(dt); }
      this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.2; this.refreshHud(); }
      this.mapT -= dt; if (this.mapT <= 0 && this.mode === 'playing') { this.mapT = 0.2; this.drawMinimap(); }
      if (this.online) this.updateRemote(dt);
      this.input.endFrame();
    } catch (e) { console.error('frame error', e); this.errCount = (this.errCount || 0) + 1; if (this.errCount === 3) this.ui.toast('A problem happened - press U if you feel stuck'); }
    /* post-processing stack (bloom / light shafts / AO) - built lazily, rebuilt for every new world */
    if (!this.gfx || this.gfx.scene !== W.scene) {
      const want = this.settings.gfxTier;
      this.gfx = new Gfx(this.renderer, W.scene, this.camera, want === 'auto' || want == null ? guessTier(this.renderer, isTouch()) : +want);
      this.gfx.maxTier = want === 'auto' || want == null ? 3 : +want; this.gfx.auto = want === 'auto' || want == null; this.resize();
    }
    const sd = this.sunDirV || (this.sunDirV = new THREE.Vector3()), sun = W.env.sun;
    sd.copy(sun.position).sub(sun.target.position).normalize();
    this.gfx.render(sd, Math.min(1, sun.intensity / 2.5));
  }

  playerStep(dt, ctx) {
    const p = this.player, W = this.w, I = this.input;
    const x0 = p.pos.x, z0 = p.pos.z;
    p.update(dt, ctx); updateBadge(this);
      { const b = this.boss && this.boss.ent; this.audio.music(b && b.hp > 0 && b.state === 'fight' ? 'battle' : null); this.audio.tickMusic(dt); }
    if (!this.cave) { const E = 1200; p.pos.x = clamp(p.pos.x, E, WORLD_SIZE - E); p.pos.z = clamp(p.pos.z, E, WORLD_SIZE - E); }   // the edge of the ocean: you cannot leave the world
    this.walked += Math.hypot(p.pos.x - x0, p.pos.z - z0);
    for (const ev of p.events.splice(0)) {
      if (ev === 'jump') this.audio.play('jump'); else if (ev === 'land') this.audio.play('land'); else if (ev === 'splash') this.audio.play('splash');
      else if (ev === 'unstuck' || ev === 'rescue') this.unstuck();
    }
    p.updateCamera(this.camera, dt, ctx);
    this.playtime += dt; this.profile.stats.playtime += dt; this.profile.stats.distance += Math.hypot(p.pos.x - x0, p.pos.z - z0);
    if (I.hit('Mouse0') && this.craft) this.placeCraft();
    if (this.craft) this.updateGhost();
    /* crystals */
    this.tryCollect();
    /* interaction prompts */
    this.updatePrompts();
    /* ambient wind: stronger up high */
    this.audio.ambient(clamp(p.pos.y / 500, 0, 1), p.speed);
    this.ui.breath(p.breath); this.ui.underwater(p.underwater || (this.camera.position.y < (this.cave ? -9999 : (W.world.waterLevelAt(this.camera.position.x, this.camera.position.z, W.world.height(this.camera.position.x, this.camera.position.z)) ?? -9999))));
    /* periodic housekeeping */
    this.autoT += dt; if (this.autoT > 120 && !this.online && this.settings.autosave) { this.autoT = 0; this.saveGame(false); }
    this.statT += dt; if (this.statT > 30) { this.statT = 0; Save.saveProfile(this.profile); }
    if (this.online) this.net.sendPos(dt, p.pos, p.heading, p.swimming ? 2 : p.onGround ? (p.speed > 0.5 ? 1 : 0) : 3, this.cave ? this.cave.def.id : 0);
    const n = W.npcs.pick(this.camera.position, this.camera.getWorldDirection(new THREE.Vector3()));
    this.ui.npcTip(n ? `${n.name} (${n.role})` : null);
  }

  updatePrompts() {
    const p = this.player.pos, W = this.w; let text = null;
    this.nearShop = null; this.nearCave = null; this.nearExit = false; this.nearDoor = null; this.nearDragon = null;
    if (this.cave) {
      const room = this.cave.room, ex = room.exitPos || CAVE_EXIT;
      if (Math.hypot(p.x - ex.x, p.z - ex.z) < (ex.r || 7)) { this.nearExit = true; text = this.cave.interior ? 'F  Leave the building' : 'F  Leave the cave'; }
      else if (room.counter && Math.hypot(p.x - room.counter.x, p.z - room.counter.z) < room.counter.r) { this.nearShop = this.shopFor; text = 'F  Talk to the merchant (shop)'; }
    } else {
      const dr = this.dragons.nearest(p); if (dr) { this.nearDragon = dr; text = 'F  Ride the ' + dr.name; }
      if (!text) for (const c of W.state.allCaves()) if (Math.hypot(c.x - p.x, c.z - p.z) < 7) { this.nearCave = c; text = 'F  Enter ' + c.name; break; }
      if (!text) for (const v of W.state.villages) {
        if (Math.hypot(v.x - p.x, v.z - p.z) > v.radius * 1.8) continue;
        for (const b of v.buildings) {
          if (b.progress < 1 || Math.abs(b.x - p.x) > 40 || Math.abs(b.z - p.z) > 40) continue;
          const dx = b.x + Math.sin(b.rot) * (b.d / 2 + 1.6), dz = b.z + Math.cos(b.rot) * (b.d / 2 + 1.6);
          if (Math.hypot(dx - p.x, dz - p.z) > 3.4) continue;
          if (ENTERABLE.has(b.type)) { this.nearDoor = { b, v }; text = `F  Enter ${TYPE_NAMES[b.type]}`; break; }
          if (b.shop || b.type === 'tent') { this.nearShop = this.shopInfo(v); text = 'F  Open shop'; break; }   // ruin merchant tents have no room inside
        }
        if (text) break;
      }
    }
    if (!text && this.sense && performance.now() < this.sense.until) {
      const c = this.sense.c, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, -dz) + this.player.yaw; const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']; const a = arrows[((Math.round(((ang % 6.2832) + 6.2832) % 6.2832 / (Math.PI / 4)) % 8) + 8) % 8];
      text = `${ELEMENTS[c.type].name} crystal ${Math.round(d)} m ${a}`;
    }
    this.ui.prompt(this.craft ? null : text);
  }

  /* all the visual systems */
  updateVisuals(dt, ctx) {
    const W = this.w, cam = this.camera.position, st = W.state;
    const hour = st.hour();
    W.env.update(cam, hour, dt);
    if (!this.cave) {
      W.water.update(cam, dt, W.env, this.gfx ? this.gfx.tier : 0); W.terrain.update(cam, dt); W.settle.update(cam, dt, hour); W.veg.update(cam, dt);
      if (this.frameN++ % 30 === 0) W.placed.sync();
    }
    W.crystals.update(this.player.pos, dt);
    W.placed.update(dt); W.effects.update(dt);
    if (this.cave && this.cave.room.update) this.cave.room.update(dt);
    if (this.cave && this.cave.room.pool) { const m = this.cave.room.pool.material; m.emissiveIntensity = (this.cave.room.style.lava ? 1.1 : 0.4) + Math.sin(performance.now() / 600) * 0.15; }
    /* NPC list */
    const list = [];
    if (this.online) {
      for (const o of this.npcNet.values()) { const k = 1 - Math.exp(-12 * dt); o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; let d = o.trot - o.rot; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rot += d * k; const m = this.npcMeta.get(o.id) || { name: 'Villager', role: 'farmer', look: 0 }; list.push({ id: o.id, x: o.x, z: o.z, rot: o.rot, st: o.st, carry: o.carry, role: m.role, look: m.look, name: m.name }); }
    } else if (!this.cave) {
      const p = this.player.pos;
      for (const v of st.villages) {
        if (!v.active || Math.hypot(v.x - p.x, v.z - p.z) > 1500) continue;
        for (const id of v.npcIds) { const n = st.npcs.get(id); if (!n || n.hidden || Math.hypot(n.x - p.x, n.z - p.z) > 800) continue; list.push({ id: n.id, x: n.x, z: n.z, rot: n.rot, st: n.act ? (n.act.type === 'sleep' ? 3 : n.act.type === 'eat' ? 4 : n.act.type === 'talk' ? 5 : n.act.phase === 'go' || n.act.phase === 'return' ? 1 : 2) : 0, carry: !!n.carry, role: n.role, look: n.look, name: n.name }); }
      }
    }
    W.npcs.update(this.cave ? [] : this.life.updateNpcs(list, dt, cam), dt, cam);
  }
  get frameN() { return this._fn || 0; } set frameN(v) { this._fn = v; }

  updateRemote(dt) {
    for (const r of this.remote.values()) {
      if (!r.av.group.parent && this.w) this.w.scene.add(r.av.group);
      const k = 1 - Math.exp(-14 * dt); if (!r.init) { r.av.group.position.set(r.tx, r.ty, r.tz); r.init = true; }
      const g = r.av.group, px = g.position.x, pz = g.position.z;
      g.position.x += (r.tx - g.position.x) * k; g.position.y += (r.ty - g.position.y) * k; g.position.z += (r.tz - g.position.z) * k;
      let d = r.tr - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * k;
      g.visible = (r.cave || 0) === (this.cave ? this.cave.def.id : 0);
      r.av.animate(dt, Math.hypot(g.position.x - px, g.position.z - pz) / Math.max(dt, 1e-3), 'walk'); g.position.y += r.av.yOff;
    }
  }

  adaptQuality() {
    const cap = this.settings.fpsCap || 60; if (this.mode !== 'playing') return;
    let a = this.adapt;
    if (this.fps < cap * 0.88 && a > 0.55) a -= 0.1; else if (this.fps > cap * 0.97 && a < 1) a = Math.min(1, a + 0.05);
    if (a !== this.adapt) { this.adapt = a; this.resize(); }
    /* then, if resolution alone is not enough, drop (or later restore) the fancy effects */
    if (this.gfx && this.gfx.auto && this.gfx.autoTune(this.fps, cap, this.adapt)) this.ui.toast && void 0;
  }

  /* ============================== HUD ============================== */
  refreshHud(force) {
    const W = this.w; if (!W || !this.player) return;
    const ui = this.ui, p = this.player.pos, s = W.state;
    ui.setCoins(this.inv.coins); if (force) ui.elements(this.inv, this.craft && this.craft.el);
    const hr = s.hour(), hh = Math.floor(hr), mm = Math.floor((hr - hh) * 60);
    ui.setClock(`Day ${Math.floor(s.clock / DAY_LENGTH_SEC) + 1}  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` + (this.online ? `   ·   ${this.remote.size + 1} online` : ''));
    ui.setLocation(this.cave ? this.cave.def.name : this.locationName(p.x, p.z));
  }
  locationName(x, z) {
    const w = this.w.world;
    for (const v of this.w.state.villages) if (Math.hypot(v.x - x, v.z - z) < v.radius * 1.5) return `${v.name}  (${v.kind === 'city' ? 'City' : v.kind === 'village' ? 'Village' : 'Ruins'})`;
    const lk = w.lakeAt(x, z); if (lk && !lk.pool) return lk.name;
    for (const pk of w.peaks) if (Math.hypot(pk.x - x, pk.z - z) < 450) return pk.name.replace(' Summit', '') + ' area';
    for (const f of w.waterfalls) if (Math.hypot(f.x - x, f.z - z) < 160) return f.name;
    const b = w.biomeAt(x, z); const n = BIOME_NAMES[b];
    return ({ sea: 'Open Sea', beach: 'Coast', desert: 'Desert', savanna: 'Savanna', grass: 'Grassland', forest: 'Forest', rainforest: 'Rainforest', rock: 'Mountains', snow: 'Snow Mountains', volcanic: 'Volcano', lake: 'Lake', saltlake: 'Salt Lake' })[n] || n;
  }

  /* ---------- minimap and world map ---------- */
  buildOverview() {
    const w = this.w.world, N = 300, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), CS = OVS / N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = OV0 + (i + 0.5) * CS, z = OV0 + (j + 0.5) * CS, h = w.height(x, z), b = w.biomeAt(x, z, h), col = biomeRGB(b), k = (j * N + i) * 4;
      let sh = 1; if (h > 0) { const hx = w.height(x + CS, z) - w.height(x - CS, z); sh = clamp(1 - hx * 0.0008, 0.7, 1.25); }
      let r = col[0], gg = col[1], bl = col[2];
      if (b === 0) { const d = clamp(-h / 60, 0, 1); r = 0.1 - d * 0.05; gg = 0.32 - d * 0.14; bl = 0.55 - d * 0.2; }
      img.data[k] = clamp(r * sh, 0, 1) * 255; img.data[k + 1] = clamp(gg * sh, 0, 1) * 255; img.data[k + 2] = clamp(bl * sh, 0, 1) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0); this.overview = c;
  }
  drawMinimap() {
    const cv = $('minimap'), g = cv.getContext('2d'), W = this.w, p = this.player.pos, S = 180, R = 90, m = 0.06;       // 0.06 px per metre => 3 km across
    g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.clip(); g.fillStyle = '#0d2a40'; g.fillRect(0, 0, S, S);
    if (this.cave) { g.fillStyle = '#222'; g.fillRect(0, 0, S, S); g.translate(R, R); g.rotate(this.player.yaw); g.fillStyle = '#ffd'; g.beginPath(); g.arc(CAVE_EXIT.x * 0.9, CAVE_EXIT.z * -0.9 * -1, 4, 0, 7); g.fill(); g.restore(); this.drawArrow(g, R, R); return; }
    g.translate(R, R); g.rotate(this.player.yaw); g.translate(-p.x * m, -p.z * m);
    g.imageSmoothingEnabled = true; g.drawImage(this.overview, OV0 * m, OV0 * m, OVS * m, OVS * m);
    for (const v of W.state.villages) { g.fillStyle = v.kind === 'city' ? '#ffd24a' : v.kind === 'village' ? '#fff' : '#bbb'; g.beginPath(); g.arc(v.x * m, v.z * m, v.kind === 'city' ? 4 : 2.6, 0, 7); g.fill(); }
    for (const c of W.crystals.live.values()) { const cc = c.userData.c; g.fillStyle = ELEMENTS[cc.type].css; g.fillRect(cc.x * m - 1.5, cc.z * m - 1.5, 3, 3); }
    for (const c of W.world.caves) { g.fillStyle = '#c8f'; g.fillRect(c.x * m - 2, c.z * m - 2, 4, 4); }
    if (this.sense && performance.now() < this.sense.until && Math.floor(performance.now() / 300) % 2) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(this.sense.c.x * m, this.sense.c.z * m, 7, 0, 7); g.stroke(); }
    for (const r of this.remote.values()) { g.fillStyle = '#4af'; g.beginPath(); g.arc(r.tx * m, r.tz * m, 3, 0, 7); g.fill(); }
    g.restore(); this.drawArrow(g, R, R);
  }
  drawArrow(g, x, y) { g.save(); g.translate(x, y); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  drawBigMap(cv) {
    const g = cv.getContext('2d'), W = this.w, S = cv.width, k0 = S / OVS;
    /* world metres -> canvas pixels for the big map (60 km square) */
    const k = k0, O = OV0, X = (x) => (x - O) * k0, Z = (z) => (z - O) * k0;
    g.imageSmoothingEnabled = true; g.drawImage(this.overview, 0, 0, S, S);
    g.font = 'bold 13px Segoe UI'; g.textAlign = 'center'; g.shadowColor = '#000'; g.shadowBlur = 4;
    for (const v of W.state.villages) { g.fillStyle = v.kind === 'city' ? '#ffd24a' : v.kind === 'village' ? '#fff' : '#bbb'; g.beginPath(); g.arc(X(v.x), Z(v.z), v.kind === 'city' ? 5 : 3, 0, 7); g.fill(); if (v.kind !== 'village') g.fillText(v.name, X(v.x), Z(v.z) - 8); }
    g.font = '11px Segoe UI';
    for (const pk of W.world.peaks) { g.fillStyle = '#fff'; g.fillText('▲ ' + pk.name.replace(' Summit', ''), X(pk.x), Z(pk.z) - 5); }
    for (const l of W.world.lakes) if (!l.pool) { g.fillStyle = '#9df'; g.fillText(l.name, X(l.x), Z(l.z)); }
    for (const c of W.world.caves) { g.fillStyle = '#c8f'; g.fillRect(X(c.x) - 2, Z(c.z) - 2, 4, 4); }
    for (const r of this.remote.values()) { g.fillStyle = '#4af'; g.beginPath(); g.arc(X(r.tx), Z(r.tz), 4, 0, 7); g.fill(); g.fillText(r.name, X(r.tx), Z(r.tz) - 7); }
    const p = this.player.pos; g.save(); g.translate(X(p.x), Z(p.z)); g.rotate(-this.player.yaw + Math.PI); g.fillStyle = '#f33'; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, 8); g.lineTo(6, -6); g.lineTo(0, -2); g.lineTo(-6, -6); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
}

const game = new Game();
window.__game = game;           // handy for debugging and for the automated browser test
initLegal();
