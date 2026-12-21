/*
 * web/js/quests.js - five quests from named villagers, a dialogue box (E to talk) and the quest log (J)
 * ----------------------------------------------------------------------------------------
 * WHY: gives the open world goals, ties together combat, crystals, crafting, dragons and exploring, and pays coins.
 * HOW:
 *   - Five villagers in the start city and the nearest villages are chosen (always the same ones for the same
 *     world) as QUEST GIVERS. They show a yellow "!" above the head while their quest is available.
 *   - Walk up and press E: a dialogue box opens. Accept -> quest becomes active -> the compass diamond points to the goal.
 *   - Game events (kill, collect, craft, ride, visit) call quests.event(); progress is counted; when done the giver shows "?".
 *     Talk to them again to turn in and get coins (and sometimes a crystal).
 *   - J opens the quest log. Progress is saved in your profile (profile.quests), so it survives save/load.
 * IMPROVE: more quests per giver (chains), timed quests, shared village quests in multiplayer, quests that react to
 *   what villagers need (stock shortages from the sim), reputation with each village.
 */
import { clamp } from '../shared/util.js';

/* type: kill = defeat monsters, collect = pick up crystals, craft = place a crafted shape, ride = mount a dragon, visit = reach a village */
export const QUESTS = [
  { id: 'q1', title: 'Beasts at the Gate', type: 'kill', need: 3, coins: 60, text: 'Wild monsters roam the hills at night. Please slay three of them with your sword (left click) or spells (1-7). Stay away from villages when fighting - guards will help you.', done: 'Brave work! The roads feel safer already.' },
  { id: 'q2', title: 'Crystal Seeker', type: 'collect', need: 5, coins: 40, crystal: 1, text: 'Crystals glow all over the land. Collect five of them and I will teach you how they are worth coins and power.', done: 'Wonderful! Sell extras at any shop, or merge five into a shape.' },
  { id: 'q3', title: 'Master Crafter', type: 'craft', need: 1, coins: 80, text: 'Merge five crystals of one kind at the crafting table (C) and place the shape in the world. Make a tree, a flame or a mountain!', done: 'Magnificent! You shape the world itself.' },
  { id: 'q4', title: 'The Dragon\'s Perch', type: 'visit', need: 1, coins: 100, text: 'They say dragons sleep on the high peaks. Find one, press F next to it and take to the sky - a flight of any length will do.', done: 'You rode a dragon! Songs will be sung about this.', ride: true },
  { id: 'q5', title: 'Pilgrim\'s Road', type: 'visit', need: 1, coins: 70, text: 'Carry my greetings to the people of a faraway village. Walk or fly there - I will mark it on your compass.', done: 'My greetings delivered. Thank you, traveller.' },
];

export class Quests {
  constructor(game) {
    this.g = game; this.givers = []; this.open = false; this.cur = null; this.visitT = 0;
    if (!document.getElementById('quest-css')) {
      const s = document.createElement('style'); s.id = 'quest-css';
      s.textContent = `#dialog{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);width:min(560px,92vw);z-index:25;display:none;background:rgba(18,16,28,.93);border:2px solid #b89b52;border-radius:12px;padding:14px 18px;color:#f2ead8;font:16px Georgia,serif;box-shadow:0 8px 40px #000a}
      #dialog h3{margin:0 0 6px;color:#ffd770;font-size:18px} #dialog p{margin:6px 0 12px;line-height:1.4} #dialog button{margin-right:8px;padding:7px 14px;border-radius:7px;border:1px solid #b89b52;background:#35304a;color:#fff;font:600 14px system-ui;cursor:pointer}
      #qlog{position:fixed;right:18px;top:60px;width:min(380px,90vw);max-height:70vh;overflow:auto;z-index:24;display:none;background:rgba(14,14,24,.94);border:1px solid #667;border-radius:10px;padding:12px 16px;color:#eee;font:14px system-ui}
      #qlog h3{margin:0 0 8px;color:#ffd770} #qlog .q{margin:8px 0;padding:8px;border-radius:8px;background:#ffffff10} #qlog .d{opacity:.55} #qlog b{color:#8fd3ff}`;
      document.head.appendChild(s);
    }
    this.dlg = document.createElement('div'); this.dlg.id = 'dialog'; document.body.appendChild(this.dlg);
    this.logEl = document.createElement('div'); this.logEl.id = 'qlog'; document.body.appendChild(this.logEl);
  }

  /* choose the quest givers for this world and make sure the profile has a progress record */
  attach(W) {
    const p = this.g.profile; p.quests = p.quests || {}; for (const q of QUESTS) p.quests[q.id] = p.quests[q.id] || { s: 'new', n: 0 };
    this.givers = []; const st = W.state, start = W.world.start;
    const vs = [...st.villages].filter((v) => v.kind !== 'ruin').sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z));
    const names = ['Elder Maren', 'Farmer Tobias', 'Smith Brigid', 'Scout Alwin', 'Captain Roswyn'];
    QUESTS.forEach((q, i) => {
      const v = vs[i < 3 ? 0 : i - 2] || vs[0]; if (!v) return; const id = v.npcIds[(i * 3) % Math.max(1, v.npcIds.length)], n = st.npcs.get(id); if (!n) return;
      n.name = names[i]; n.questId = q.id; n.role = i === 4 ? 'guard' : n.role; this.givers.push({ q, npcId: id, village: v, name: names[i] });
    });
  }
  detach() { this.givers = []; this.closeDialog(); }

  state(id) { return this.g.profile.quests[id]; }
  giverOf(id) { return this.givers.find((x) => x.q.id === id); }
  /* what to point the compass at */
  target() {
    for (const q of QUESTS) { const s = this.state(q.id); if (!s) continue; const gv = this.giverOf(q.id); if (!gv) continue;
      if (s.s === 'ready') return this.npcPos(gv); if (s.s === 'active' && q.id === 'q5') return this.farVillage(); }
    for (const q of QUESTS) { const s = this.state(q.id), gv = this.giverOf(q.id); if (s && s.s === 'new' && gv) return this.npcPos(gv); }
    return null;
  }
  npcPos(gv) { const n = this.g.w.state.npcs.get(gv.npcId); return n ? { x: n.x, z: n.z } : gv.village; }
  farVillage() { const g = this.g, gv = this.giverOf('q5'); if (!gv) return null; if (!this.far) { const o = g.w.state.villages.filter((v) => v.kind !== 'ruin' && v !== gv.village).sort((a, b) => Math.hypot(b.x - gv.village.x, b.z - gv.village.z) - Math.hypot(a.x - gv.village.x, a.z - gv.village.z)); this.far = o.find((v) => Math.hypot(v.x - gv.village.x, v.z - gv.village.z) > 1500) || o[0]; } return this.far; }
  /* marker for a giver: '!' = has a quest, '?' = ready to turn in, null = nothing */
  marker(npcId) { const gv = this.givers.find((x) => x.npcId === npcId); if (!gv) return null; const s = this.state(gv.q.id); return s.s === 'new' ? '!' : s.s === 'ready' ? '?' : null; }

  /* ---------- events from the game ---------- */
  event(type, info) {
    for (const q of QUESTS) {
      const s = this.state(q.id); if (!s || s.s !== 'active') continue;
      if (q.type === type || (q.id === 'q4' && type === 'ride')) { s.n = Math.min(q.need, s.n + 1); if (s.n >= q.need) { s.s = 'ready'; this.g.ui.toast(`Quest ready: ${q.title} - return to ${this.giverOf(q.id).name}`); this.g.audio.play('build'); } }
    }
  }
  update(dt) {
    this.visitT -= dt; if (this.visitT > 0) return; this.visitT = 1;
    const q5 = this.state('q5'), p = this.g.player.pos;
    if (q5 && q5.s === 'active') { const f = this.farVillage(); if (f && Math.hypot(f.x - p.x, f.z - p.z) < f.radius + 20) this.event('visit'); }
  }

  /* ---------- talking ---------- */
  nearestGiver(p) { let b = null, bd = 3.2; for (const gv of this.givers) { const n = this.g.w.state.npcs.get(gv.npcId); if (!n) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; b = gv; } } return b; }
  /* other villagers: just say hello */
  nearestNpc(p) { let b = null, bd = 2.8; for (const n of this.g.w.state.npcs.values()) { if (n.dead || n.hidden) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; b = n; } } return b; }
  talk() {
    const g = this.g, p = g.player.pos; if (this.open) return this.closeDialog();
    const gv = this.nearestGiver(p);
    if (gv) {
      const s = this.state(gv.q.id), q = gv.q; this.cur = gv; this.show(gv.name, '');
      if (s.s === 'new') this.set(`${q.text}<br><small>Reward: ${q.coins} coins${q.crystal ? ' + a crystal' : ''}</small>`, [['Accept', () => { s.s = 'active'; s.n = 0; if (q.id === 'q4' && g.dragons.mount) this.event('ride'); g.ui.toast('Quest accepted: ' + q.title); this.closeDialog(); }], ['Later', () => this.closeDialog()]]);
      else if (s.s === 'active') this.set(`Still working on "${q.title}"? (${s.n}/${q.need})`, [['Goodbye', () => this.closeDialog()]]);
      else if (s.s === 'ready') this.set(q.done, [[`Turn in (+${q.coins} coins)`, () => { s.s = 'done'; g.inv.coins += q.coins; g.profile.stats.coinsEarned += q.coins; if (q.crystal) { const el = ['fire', 'water', 'earth', 'ice', 'wind', 'nature'][Math.floor(Math.random() * 6)]; g.inv.crystals[el] = (g.inv.crystals[el] || 0) + 1; } g.refreshHud(true); g.audio.play('coin'); g.ui.toast('Quest complete: ' + q.title); this.closeDialog(); }]]);
      else this.set('Thank you again, friend. Safe travels!', [['Goodbye', () => this.closeDialog()]]);
      return true;
    }
    const n = this.nearestNpc(p);
    if (n) { const L = { guard: ['Keep out of trouble.', 'Monsters have been seen beyond the walls.'], farmer: ['The crystals make my crops grow faster.', 'Lovely weather.'], merchant: ['I buy crystals! Visit my shop.'], builder: ['Our town grows every day.'], miner: ['Stone, stone and more stone.'], woodcutter: ['Trees grow back, with a little crystal magic.'], gatherer: ['I found a blue crystal by the lake yesterday.'] }[n.role] || ['Hello, traveller.']; n.say = L[Math.floor(Math.random() * L.length)]; n.sayT = 4; g.w.sim.say && 0; return true; }
    return false;
  }
  show(name, html) { this.open = true; this.dlg.style.display = 'block'; this.dlg.innerHTML = `<h3>${name}</h3><p></p><div class="b"></div>`; g_unlock(this.g); }
  set(html, buttons) { this.dlg.querySelector('p').innerHTML = html; const b = this.dlg.querySelector('.b'); b.innerHTML = ''; for (const [t, fn] of buttons) { const e = document.createElement('button'); e.textContent = t; e.onclick = fn; b.appendChild(e); } }
  closeDialog() { this.open = false; this.dlg.style.display = 'none'; this.cur = null; }

  /* ---------- quest log (J) ---------- */
  toggleLog() {
    const on = this.logEl.style.display !== 'block'; if (!on) { this.logEl.style.display = 'none'; return; }
    this.logEl.style.display = 'block';
    this.logEl.innerHTML = '<h3>Quests (J to close)</h3>' + QUESTS.map((q) => { const s = this.state(q.id), gv = this.giverOf(q.id); return `<div class="q ${s.s === 'done' ? 'd' : ''}"><b>${q.title}</b> - ${s.s === 'new' ? 'not started' : s.s === 'active' ? `${s.n}/${q.need}` : s.s === 'ready' ? 'ready to turn in' : 'done'}<br>${gv ? 'Giver: ' + gv.name + ' (' + gv.village.name + ')' : ''}<br><small>Reward: ${q.coins} coins</small></div>`; }).join('');
  }
}
/* the dialogue needs the mouse: release the pointer lock so the buttons can be clicked */
function g_unlock(g) { try { document.exitPointerLock && document.exitPointerLock(); } catch {} }
