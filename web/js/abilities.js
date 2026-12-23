/*
 * web/js/abilities.js - what a chosen hero can DO, worked out from its nature
 * ---------------------------------------------------------------------------
 * WHY: the user wants a Dragon King to be able to fly, a shark to swim fast, a rabbit to jump
 *      high and a robot to shoot lasers. Writing this by hand for 1,200 heroes is impossible,
 *      so we use a small rule set (an "algorithm") that reads each hero's catalog entry.
 * HOW: deriveAbilities(entry) looks at four hints in the catalog entry:
 *        mv  = how it moves ("Fly", "Gallop", "Swim", "Heavy Walk" ...)
 *        sub = body family ("Flying", "Aquatic", "Robot" ...)
 *        n   = its name ("Ember Sky Dragon", "Venom Dragonfly" ...)
 *        t / size = temperament and size
 *      and returns a plain object: speed / jump / swim multipliers, true/false flags
 *      (fly, glide, swim, climb) and ONE special power for the X key.
 *      The result is cached, so it costs nothing at run time.
 * IMPROVE: add more keywords, give powers their own cooldown art, let powers level up,
 *          send the power to the server so other players see it (today only effects are shown).
 */

/* Keyword -> element/power. First match wins, so put the most specific words first. */
const POWER_WORDS = [
  [/ember|fire|flame|magma|lava|inferno|dragon|phoenix|volcan/i, 'fire'],
  [/frost|ice|snow|glacier|blizzard|yeti|polar/i, 'ice'],
  [/storm|thunder|lightning|spark|volt|electric/i, 'lightning'],
  [/venom|poison|toxic|spore|acid|viper|toad/i, 'poison'],
  [/shadow|void|dark|night|ghost|wraith|vampire|bat/i, 'dark'],
  [/tide|water|aqua|sea|ocean|shark|kraken|whale|squid/i, 'water'],
  [/wind|sky|gale|cloud|eagle|hawk|falcon|owl/i, 'wind'],
  [/crystal|gem|arcane|mage|wizard|witch|fairy|angel|holy/i, 'arcane'],
  [/stone|rock|golem|earth|mountain|titan|giant/i, 'earth'],
  [/leaf|forest|tree|vine|moss|druid|elf/i, 'nature'],
];
const WING_WORDS = /dragon|wyvern|drake|bat|bird|eagle|hawk|falcon|owl|griffin|gryphon|phoenix|angel|fairy|dragonfly|bee|wasp|moth|butterfly|parrot|crow|raven|gull|sky/i;

/* what each element power is called and does (the game turns it into a spell effect) */
export const POWERS = {
  fire: { label: 'Fire Burst', spell: 0, cd: 6 },
  ice: { label: 'Frost Nova', spell: 3, cd: 7 },
  lightning: { label: 'Lightning Strike', spell: 4, cd: 6 },
  poison: { label: 'Toxic Cloud', spell: 6, cd: 8 },
  dark: { label: 'Black Hole', spell: 1, cd: 7 },
  water: { label: 'Tidal Burst', spell: 7, cd: 7 },
  wind: { label: 'Gale Dash', spell: 5, cd: 6 },
  arcane: { label: 'Arcane Blast', spell: 4, cd: 7 },
  earth: { label: 'Earth Slam', spell: 5, cd: 8 },
  nature: { label: 'Leaf Storm', spell: 6, cd: 7 },
  roar: { label: 'Mighty Roar', spell: -1, cd: 10 },     // no spell: scare + shake + shove
  laser: { label: 'Laser Shot', spell: 4, cd: 5 },
  sting: { label: 'Quick Sting', spell: -1, cd: 4 },
  dash: { label: 'Sprint Dash', spell: -1, cd: 5 },
};

const cache = new Map();
export const DEFAULT_ABILITIES = Object.freeze({ speed: 1, jump: 1, swim: 1, fly: false, glide: false, canSwim: false, climb: false, power: 'dash', melee: 1, list: ['Sprint Dash (X)'] });

/* Turn one catalog entry into abilities. Safe with null (plain Explorer). */
export function deriveAbilities(e) {
  if (!e) return DEFAULT_ABILITIES;
  if (cache.has(e.id)) return cache.get(e.id);
  const mv = (e.mv || '').toLowerCase(), sub = (e.sub || ''), name = e.n || '';
  const a = { speed: 1, jump: 1, swim: 1, fly: false, glide: false, canSwim: false, climb: false, melee: 1, power: 'dash', list: [] };

  /* ---- movement style ---- */
  if (/fly|soar|hover|buzz|dart|flutter|perch/.test(mv) || sub === 'Flying') a.fly = true;
  if (/glide/.test(mv)) a.glide = true;
  if (!a.fly && e.g !== 'human' && WING_WORDS.test(name) && /wing/i.test(e.plan || '')) a.fly = true;
  if (!a.fly && /dragon|wyvern|griffin|gryphon|phoenix/i.test(name)) a.fly = true;        // names that always mean wings
  if (/swim|jet|drift/.test(mv) || /Aquatic/.test(sub)) { a.canSwim = true; a.swim = 1.8; }
  if (/run|sprint|gallop|trot|charge|boost|dash|pounce/.test(mv)) a.speed = 1.25;
  if (/sprint|gallop/.test(mv)) a.speed = 1.4;
  if (/heavy|stomp|march|waddle|crawl|slither/.test(mv)) { a.speed = 0.85; a.melee = 1.5; }
  if (/hop|leap|pounce|skitter|bound/.test(mv)) a.jump = 1.5;
  if (/climb/.test(mv)) a.climb = true;
  if (/Robot|Android/.test(sub)) a.speed = Math.max(a.speed, 1.1);
  if (e.size === 'huge' || e.size === 'large') { a.melee = Math.max(a.melee, 1.4); a.jump = Math.min(a.jump, 1.1); }
  if (e.size === 'tiny' || e.size === 'small') a.jump = Math.max(a.jump, 1.25);

  /* ---- one special power: element words first, then body family, then temperament ---- */
  let power = null;
  for (const [re, el] of POWER_WORDS) if (re.test(name)) { power = el; break; }
  if (!power) {
    if (/Robot|Android/.test(sub)) power = 'laser';
    else if (/Insect/.test(sub)) power = 'sting';
    else if (e.g === 'monster' || e.t === 'Hostile') power = 'roar';
    else if (e.g === 'animal' && /Terrestrial/.test(sub) && a.melee > 1) power = 'roar';
    else power = 'dash';
  }
  a.power = power;

  /* ---- readable list for the HUD badge ---- */
  if (a.fly) a.list.push('Flight (Z)');
  else if (a.glide) a.list.push('Glide (hold Space in air)');
  if (a.canSwim) a.list.push('Fast swimmer');
  if (a.speed > 1.05) a.list.push('Fast runner');
  if (a.speed < 0.95) a.list.push('Heavy and strong');
  if (a.jump > 1.1) a.list.push('High jump');
  if (a.climb) a.list.push('Climber');
  a.list.push(POWERS[power].label + ' (X)');
  cache.set(e.id, a);
  return a;
}

/* ============================ USING THE POWER (X key) ============================
 * WHY: powers are NOT paid with crystal charges (those are for the 1-8 spells); they use a
 *      cooldown instead, so every hero always has one signature move.
 * HOW: element powers re-use the existing spell effect (spells['cast'+n]); the others are small
 *      custom moves built from helpers the game already has (shake, scare, blast, velocity).
 * Returns true if the power fired. g = the Game object.
 */
export function usePower(g) {
  const P = g.player, A = P.abil, pw = POWERS[A.power]; if (!pw) return false;
  const t = performance.now() / 1000;
  if (g._powerReady && t < g._powerReady) { g.ui.toast(pw.label + ' ready in ' + Math.ceil(g._powerReady - t) + 's'); return false; }
  g._powerReady = t + pw.cd;
  const aim = g.spells.aim();
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  if (pw.spell >= 0 && typeof g.spells['cast' + pw.spell] === 'function') g.spells['cast' + pw.spell](aim);
  else if (A.power === 'roar') {
    g.audio.play('boom'); g.spells.shake(0.6); g.spells.flash('#ffd9a0', 0.15);
    g.spells.scare(P.pos.x, P.pos.z, 40);                                   // everything nearby runs away
    if (g.life) g.life.blast(P.pos.x, P.pos.z, 7, 25 * A.melee);
    g.w.fx.play('explosions/small-explosion', { pos: P.pos.clone(), mpp: 0.08 });
  } else if (A.power === 'sting') {
    if (g.life) g.life.blast(aim.p.x, aim.p.z, 3, 22);
    g.w.fx.play('impacts/blunt-hit', { pos: aim.p.clone(), mpp: 0.06 }); g.audio.play('hit');
  } else {                                                                   // dash: a burst of speed in the look direction
    P.vel.x += fx * 20; P.vel.z += fz * 20; g.audio.play('whoosh'); g.spells.shake(0.1);
  }
  g.ui.toast(pw.label + '!');
  return true;
}

/* ============================ HUD BADGE ============================
 * A small box (bottom left) that lists what your hero can do and shows FLYING / power cooldown.
 * It only touches the page when the text changes, so it costs almost nothing.
 */
let badge = null, lastTxt = '';
export function updateBadge(g) {
  if (!badge) {
    badge = document.createElement('div'); badge.id = 'abil';
    badge.style.cssText = 'position:fixed;left:14px;bottom:96px;max-width:230px;padding:6px 10px;border-radius:8px;background:rgba(10,14,28,.55);color:#eaf2ff;font:12px/1.35 system-ui,sans-serif;pointer-events:none;z-index:5;white-space:pre-line';
    document.body.appendChild(badge);
  }
  const P = g.player, A = P.abil, left = Math.max(0, Math.ceil((g._powerReady || 0) - performance.now() / 1000));
  const txt = (P.flyOn ? 'FLYING  (Space up, C down, Z land)\n' : '') + A.list.join('\n') + (left ? '\nPower ready in ' + left + 's' : '');
  const show = g.mode === 'playing' && A.list.length > 1;      // hide for the plain Explorer
  if (txt !== lastTxt) { badge.textContent = txt; lastTxt = txt; }
  badge.style.display = show ? '' : 'none';
}
