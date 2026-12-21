# PROJECT.md - Crystal Realms (complete history, start to latest change v0.4.0)
Hand this file to Claude to continue the project. Every code file has beginner comments (why it exists / how it works / how to improve it).
Repo: https://github.com/DHARMAdr/GameAI (working branch `crystal-realms-v0.1`).

## 1. What the owner (DHARMAdr) asked for (all requests, in order)
1. Open-world crystal-collecting game, playable online or offline; multiplayer server with manual "add server" and in-app hosting steps; borderless desktop app.
2. Australia-shaped world: caves, mountains, desert, snow, rainforest, lakes, waterfalls, volcano. Crystals by biome (nature, water, fire, ice, wind, earth). Merge 5 crystals -> shapes (trees, water, fire, ice, wind, raise hill/mountain, carve cave door...).
3. 3D player, settings, profile, local save/load, W/arrows + mouse 360 look, about 30 FPS, 1800s villages/cities/ruins with shops (crystals -> coins), autonomous NPCs with no outside AI service.
4. Standalone Windows installer built by GitHub (no npm/terminal). Online if a server answers, else offline with NPCs.
5. Mobile: Android APK, iPhone, PWA.
6. Bigger world: 50 km land + 25 km sea each side, big lakes; pixelfx effects repo; dragons; quests/HUD; combat/monsters/boss; sunset look; spells; destructible buildings; code-made sounds; animals; NPCs that speak when hit; enterable buildings; themed towns; famous buildings.
7. (Dec 21) Use the 3D-PACK repo (DR-Vibess/3d-PACK): any character playable, the rest are NPCs/animals/monsters; one character per player on a server; offline any; everything linked (quests, wallet, attacks, spells, effects); villagers and animals must react like real NPCs.

## 2. Architecture
- `web/shared/*` deterministic code used by BOTH Node server and browser: util, constants, worldgen, layout, state, sim (NPC utility-AI + reactions).
- `web/js/*` browser client. Main loop `main.js`. Modules: terrain, env (sky/day-night/sunset), water, settle3d, npc3d, vegetation, crystals3d, craft3d, cave, interior, player, audio (code-made sounds), net, ui, touch, save, textures.
- v0.3 effects: `pixelfx3d.js` (+ vendored `web/vendor/pixelfx`, MIT, DHARMAdr/Game-effects-pixelfx) draws small effects as billboards; `spells.js` 7 spells (keys 1-7), mana, burned ground, building collapse with debris physics.
- v0.3.1: `dragons.js` (9 dragon kinds, ride/fly/breathe fire), `touch.js`, PWA (`sw.js`, `manifest.webmanifest`, `precache.json`), Capacitor Android/iOS.
- v0.4 (this version): `creatures.js` (3D-PACK loader + part-name animation), `life.js` (pack villagers, wildlife spawner/AI, loot), `combat.js` (health/stamina, sword, block, roll, compass, death/respawn), `quests.js` (5 quests, dialogue, log), `boss.js` (Ruin Warden), sim reaction system in `shared/sim.js`.
- `server/server.js` HTTP + WebSocket server (10 Hz); one hero per player.
- `desktop/` Electron frameless wrapper. `tools/` tests, `copy-vendor.js`, `import-pack.js` (3D-PACK -> `web/assets/pack`), `make-precache.js`.
- World = seed (1337) -> everything regenerated; only edits, collected crystals, placed objects and built buildings are saved.

## 3. Key decisions
- Procedural textures (no copyrighted images). Caves/interiors are separate rooms (no stuck bugs).
- Online: server runs sim + crystal arbitration. Offline: client runs sim.
- Camera yaw 0 looks toward -Z. Model front = local +Z.
- 3D-PACK models are used as-is (tiny GLBs, procedural animation by part names: Leg_*, Arm_*, Wing_*, Tail_*, Tentacle_*).
- Crystal prices nature 6, water 6, fire 9, ice 9, wind 12, earth 5; craft cost 5; start coins 25.

## 4. Version history
- v0.1: world generator, settlements, NPC sim, server, client, tests.
- v0.1.x: Electron app + GitHub Actions Windows installer (NSIS).
- v0.2: 100 km world, lakes, enterable buildings, characters, avatar fixes.
- v0.3: pixelfx effects, 7 spells, burned ground, collapsing buildings, sounds.
- v0.3.1: dragons, touch controls, PWA, Android/iOS/Pages workflows, docs/MOBILE.md.
- v0.4.0: 3D-PACK integration (1,200 models: 600 humans, 400 monsters, 200 animals) + hero picker; villagers as real models with speech bubbles; reaction AI (flee, guards fight, neighbours react, revive); wildlife by biome; combat; quests; boss; golden-hour/sunset lighting; one-hero-per-player server rule.

## 5. How the systems link (v0.4)
- Spell/explosion/fire -> `spells.hurt()` -> buildings (collapse) + `life.blast()` (wild creatures, villagers via `sim.hurtNpc`) + `sim.scareNpc` + boss hit.
- Sword (left click) -> `life.strike()` -> wild, villagers, boss. Block = right mouse, roll = Q (i-frames). Monsters/boss -> `combat.hurtPlayer()`.
- Kills -> loot coins (+ chance of crystal) -> wallet -> shops; `quests.event('kill'|'collect'|'craft'|'ride')`; quest turn-in pays coins/crystals.
- Hero choice: profile `character` (HUM_/MON_/ANI_ id or old style); on a server a duplicate is swapped for the next free id.

## 6. Verified vs NOT verified (honest)
Verified (headless Chromium with software GL, `npm test`): world/sim/server tests pass (49 checks); all 7 spells; building collapse + debris sleeping; dragon ride; PWA offline reload; pack models load/animate as player; pack villagers appear with bubbles; blast scares/hurts villagers; wildlife spawns by biome; sword damages monsters; quest accept -> progress -> ready; boss wakes, attacks, dies, pays out; no console errors. Android APK workflow green.
NOT verified: real-GPU FPS (headless is ~10 FPS, not representative); Electron window; two-browser multiplayer with the new hero rule (no automated test); iOS workflow never run; touch buttons for block/roll/talk not added; online villager damage (server sim is not told); visual review of the boss warning marks on a real screen.
Not done: Blender/Rust "realism" pass (Blender not available here - models used as-is); 3D-PACK has NO landscapes (characters only) and no license file (confirm with the author); famous buildings, themed towns, neon/underwater/hex/OSM; flying-character form; settings-screen character option.

## 7. Known issues / next steps
See docs/ROADMAP.md. Top items: touch buttons for new actions; server-side combat; real FPS check on the 5060 Ti; enrage phase for boss; sound for boss; famous-building pack; Blender pass on a machine that has Blender.

## 8. Commands
`npm install`, `npm run server`, `npm run desktop`, `npm test`, `node tools/copy-vendor.js`, `node tools/import-pack.js <3d-pack folder>`, `node tools/make-precache.js`.
Controls: WASD/arrows move, mouse look, Space jump, 1-7 spells, left click sword, right click block, Q roll, E talk, J quests, F ride/land/use, C craft, I inventory, M map, Esc menu.

## 9. Installer / mobile / Pages
- Windows: Actions "Build Windows app" -> artifact `Crystal-Realms-Setup-x.y.z.exe` (unsigned; SmartScreen "Run anyway").
- Android: Actions "Build Android APK" -> artifact `Crystal-Realms-Android-APK` (debug-signed). iPhone: needs a paid Apple developer account; workflow builds a simulator app only.
- PWA: "Deploy web version" workflow to GitHub Pages (needs Pages source = Actions and the branch allowed by the github-pages environment).
