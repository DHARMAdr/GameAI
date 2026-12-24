# PROJECT.md - Crystal Realms (complete history, start to latest change v0.5.0)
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

## 3b. What v0.5.0 added (latest)
- **Blender realism pass (real Blender 5.3 through the `bpy` Python module):** `tools/blender/realism.py` re-processed all 1,200 3D-PACK models: bevelled hard edges (light catches them), smooth shading by angle, physically tuned materials (glossy wet eyes, metal-ish trims, rough cloth/skin with sheen). Skeleton, part names and idle clip are preserved (checked: same node names, animation still works in game). Size grew 86 MB -> 158 MB. Original files are kept in git history (v0.4.0). Honest note: the improvement is a subtle polish, not a re-model; a subdivision test was rejected because it made speckled artefacts.
- **Server-side combat:** the server now decides damage to villagers (`hit` message, distance and rate checks); snapshots carry dead/afraid/fighting flags and speech, so every player sees the same reactions and the same deaths. Covered by `tools/test-server.js` (also tests one-hero-per-player).
- **Themed towns:** `shared/themes.js` gives every town a theme from its biome: Victorian (home city), Desert bazaar, Nordic, Eastern, Mediterranean, Neon (rare). Themes tint walls and roofs; Eastern towns get eave plates, Neon towns glowing strips.
- **Famous buildings (landmarks):** 10 original low-poly landmarks (Clock Tower, Twin-Spire Cathedral, Iron Spire, Highland Keep, Stepped Pyramid, Pearl Mausoleum, Sun Obelisk, Five-Tier Pagoda, Grand Arena, Neon Spire). Every city has one, 60% of villages. They are solid, and the first visit pays +20 coins (saved in the profile). In the default world six kinds appear (32 landmarks); the arena, cathedral, iron spire and neon spire need other seeds.
- Touch buttons (roll, talk, block, quests), boss enrage, `tools/make-guide.js`.
- NOTE: layout changed (landmarks take space), so building ids in OLD saved worlds may differ; start a new world.

### 3f. v0.6.3 - phone controls fix + anime cel-shading
- **Mobile bug (root cause):** the on-screen joystick graphic sat on top of the touch zone and swallowed the touches, so the game never saw them. Fix: `pointer-events:none` on `.stick` in `web/js/touch.js`. Verified with a phone-emulated touch drag (player moved).
- **Anime look (partial):** new `web/js/anime.js` gives pack humanoids toon (3-band) shading and ink outlines at load (switch off: localStorage `cr_anime`=0). Face/hair generator exists but is disabled (`FACE=false`) because pack heads differ (helmets etc.). True anime faces need new head meshes made in Blender.
- OpenFX (MIT, 2D pixel effects) reviewed as inspiration only; credited in THIRD_PARTY_NOTICES.md.

## 3e. v0.6.2 (latest) - realistic heroes and softer light
- `realheroes.js`: 3 skeleton-animated heroes with real idle/walk/run/punch/death clips (Expressive Robot CC0, Cesium Man CC-BY, Red Fox CC-BY/CC0). Ids REAL_robot / REAL_man / REAL_fox; pick them in Profile > filter "Realistic". Same interface as the 3D-PACK Creature, so abilities, sword code and the picker work. Credits in `web/assets/real/CREDITS.txt` and the in-app Credits tab (CC-BY needs attribution).
- Image-based light (`RoomEnvironment`, strength 0.3, off on Low quality): shadows are no longer pitch black and materials read better. Biggest visual gain of this round.
- CSP now allows `blob:` (needed for embedded textures).
- Honest: only 3 such heroes; none is photoreal. For Valorant/PUBG-level humans you need purchased or hand-made characters; free CC0 ones that are reachable from here are limited.

## 3d. v0.6.1 - fixes after the owner installed the app
- **Why the installed game looked old:** the Windows installer on GitHub was last built on Dec 22 (v0.5.0). v0.6.0 changes only reached the web/Android builds. Fix: v0.6.1 is tagged, so the installer is built and attached to a GitHub Release (no npm needed).
- **New players now start as a 3D-PACK human** (`DEFAULT_HERO = HUM_0001`), not the old boxy Explorer. Old profiles with no hero are migrated.
- **Sword bug:** `combat.attack()` passed `yaw + PI`, so hits landed BEHIND you. Fixed (test: monster in front takes damage, behind does not). Humanoid heroes now carry a visible sword in the right hand.
- **Black slab:** scorch marks were flat discs 0.35 m above the blast centre. They now hug the terrain (per-vertex height) with a soft edge.
- **Shortcuts:** N = dawn/noon/dusk/midnight (offline), B = clear/rain/storm/snow (`weather.js`), plus touch buttons. Keys appear in Settings > Controls.
- Honest: the pack models are stylized low-poly "wooden mannequin" figures; they are the owner's 3D-PACK art, not realistic humans. A realistic look needs different assets.

## 3c. What v0.6.0 added
- **Spells**: mana removed. Every crystal gives 10 charges of its element (`spells.js`, stored in `inv.charges`). Radial wheel (`radial.js`): hold middle mouse or press G; number keys 1-8 still work. New 8th spell Tidal Burst.
- **Hero abilities** (`abilities.js`, `player.js`): derived from each hero's catalog entry (movement string, family, name keywords). Winged heroes (dragons etc.) fly: Z or double-tap Space, Space up, C down. Gliders hold Space. Swimmers x1.8 in water. Speed/jump multipliers. **X = hero power** with cooldown (element spell, roar, laser, sting or dash). HUD badge bottom-left.
- **Landscape**: fractal trees, alpha leaf cards, procedural bark/moss, cliff cracks, soft PCF shadows, bloom/light shafts/GTAO tiers, flowing lakes with foam and reflection, GPU mist, CC0 photo detail textures. See docs/GRAPHICS.md (with honest limits).
- **Audio**: 21 real CC0 sounds + battle music in `web/assets/audio` (built by `tools/make-audio.js`), synthesized sounds remain as fallback. Music slider in Settings.
- **Legal/security**: LICENSE, TERMS, PRIVACY, SECURITY, THIRD_PARTY_NOTICES (also in `web/legal`, shown in the in-app Legal window + first-run banner). Server: CSP/headers, per-IP limit, optional password, name cleaning, hello timeout, safe paths. Electron: sandbox, navigation lock. Client JS can NOT be made un-hackable.
- **Your 3 repos**: Jolt Physics (C++ physics engine), Terrain3D (Godot terrain plugin), Effekseer (particle editor). None contains characters, animations or quests. Only Terrain3D's CC0 ground/rock textures were usable and are merged. Jolt/Effekseer were reviewed, not merged.
- New keys: G wheel, X power, Z fly; crystal sense moved to H.

## 4. Version history
- v0.1: world generator, settlements, NPC sim, server, client, tests.
- v0.1.x: Electron app + GitHub Actions Windows installer (NSIS).
- v0.2: 100 km world, lakes, enterable buildings, characters, avatar fixes.
- v0.3: pixelfx effects, 7 spells, burned ground, collapsing buildings, sounds.
- v0.3.1: dragons, touch controls, PWA, Android/iOS/Pages workflows, docs/MOBILE.md.
- v0.5.0: Blender realism pass, server-side combat, themed towns, 10 landmarks, touch combat buttons, boss enrage.
- v0.4.0: 3D-PACK integration (1,200 models: 600 humans, 400 monsters, 200 animals) + hero picker; villagers as real models with speech bubbles; reaction AI (flee, guards fight, neighbours react, revive); wildlife by biome; combat; quests; boss; golden-hour/sunset lighting; one-hero-per-player server rule.

## 5. How the systems link (v0.4)
- Spell/explosion/fire -> `spells.hurt()` -> buildings (collapse) + `life.blast()` (wild creatures, villagers via `sim.hurtNpc`) + `sim.scareNpc` + boss hit.
- Sword (left click) -> `life.strike()` -> wild, villagers, boss. Block = right mouse, roll = Q (i-frames). Monsters/boss -> `combat.hurtPlayer()`.
- Kills -> loot coins (+ chance of crystal) -> wallet -> shops; `quests.event('kill'|'collect'|'craft'|'ride')`; quest turn-in pays coins/crystals.
- Hero choice: profile `character` (HUM_/MON_/ANI_ id or old style); on a server a duplicate is swapped for the next free id.

## 6. Verified vs NOT verified (honest)
Verified (headless Chromium with software GL, `npm test`): world/sim/server tests pass (49 checks); all 7 spells; building collapse + debris sleeping; dragon ride; PWA offline reload; pack models load/animate as player; pack villagers appear with bubbles; blast scares/hurts villagers; wildlife spawns by biome; sword damages monsters; quest accept -> progress -> ready; boss wakes, attacks, dies, pays out; no console errors. Android APK workflow green.
Also verified in v0.5: Blender-processed models load and animate in game; all 1,200 processed with 0 failures; server combat test (Bob sees the villager Ann killed); landmarks render (screenshot sheet checked) and discovery pays out.
NOT verified: real-GPU FPS (headless is ~10 FPS, not representative); Electron window; two-browser multiplayer with the new hero rule (no automated test); iOS workflow never run; touch buttons for block/roll/talk not added; online villager damage (server sim is not told); visual review of the boss warning marks on a real screen.
Not done: re-modelling or textures beyond the polish above; 3D-PACK has NO landscapes (characters only) and no license file (confirm with the author); underwater and hex-map themes, OSM real maps (needs your upload); flying-character form; settings-screen character option.

## 7. Known issues / next steps
See docs/ROADMAP.md. Top items: touch buttons for new actions; server-side combat; real FPS check on the 5060 Ti; enrage phase for boss; sound for boss; famous-building pack; Blender pass on a machine that has Blender.

## 8. Commands
`npm install`, `npm run server`, `npm run desktop`, `npm test`, `node tools/copy-vendor.js`, `node tools/import-pack.js <3d-pack folder>`, `node tools/make-precache.js`.
Controls: WASD/arrows move, mouse look, Space jump, 1-7 spells, left click sword, right click block, Q roll, E talk, J quests, F ride/land/use, C craft, I inventory, M map, Esc menu.

## 9. Installer / mobile / Pages
- Windows: Actions "Build Windows app" -> artifact `Crystal-Realms-Setup-x.y.z.exe` (unsigned; SmartScreen "Run anyway").
- Android: Actions "Build Android APK" -> artifact `Crystal-Realms-Android-APK` (debug-signed). iPhone: needs a paid Apple developer account; workflow builds a simulator app only.
- PWA: "Deploy web version" workflow to GitHub Pages (needs Pages source = Actions and the branch allowed by the github-pages environment).

## 10. Checklist of EVERY request in this chat (honest status)
| # | Request | Status |
|---|---|---|
| 1 | Online + offline play, add-server, in-app hosting steps | Done (tested server) |
| 2 | Borderless desktop app / Windows installer from GitHub | Built green by Actions; never run by me |
| 3 | Android APK, iPhone, PWA | APK built green; iPhone needs paid Apple account (simulator build only, never run); PWA deploy blocked by the Pages environment branch rule (your setting) |
| 4 | Australia-shaped world, biomes, caves, volcano, lakes, waterfalls | Done (50 km land + 25 km sea each side) |
| 5 | Crystals by biome, merge 5 into shapes, shops, coins | Done |
| 6 | 3D player, settings, profile, save, WASD+mouse, ~30 FPS | Done; real-GPU FPS untested |
| 7 | Autonomous NPCs, no outside AI | Done (utility AI) |
| 8 | pixelfx effects, spells, destructible buildings, sounds | Done |
| 9 | Dragons | Done |
| 10 | Quests + HUD, combat, monsters, boss | Done (boss: 1) |
| 11 | Sunset / modern fantasy look | Done (golden hour, sunset, long shadows); no lava dungeon or sun rays yet |
| 12 | Animals, NPCs that react and speak when hit | Done (offline + server-side) |
| 13 | Enterable buildings | Done |
| 14 | 3D-PACK characters as hero / NPCs / wildlife, one per player | Done |
| 15 | Render/improve models with Blender | Done as a polish pass (see 3b) |
| 16 | Landscapes from 3D-PACK | Not possible: the pack has no landscapes; terrain stays procedural |
| 17 | Server-side combat | Done |
| 18 | Famous buildings + themed towns | Done (10 landmarks, 6 themes) |
| 19 | Neon / underwater / hex-map themes | Neon done (rare); underwater and hex-map NOT done |
| 20 | OSM real-map towns | NOT done (needs your OSM upload) |
| 21 | Hero abilities by nature (Dragon King flies, etc.) | Done v0.6 (tested with an Ember Sky Dragon: flight toggles, power fires); other heroes derived by rules, not individually tested |
| 21b | Radial wheel, crystal-only spells, name tag Explorer | Done v0.6 |
| 21c | Real sounds/music | Done v0.6 (21 CC0 sounds, 1 music track; no per-biome music yet) |
| 21d | Legal documents + in-app window, security hardening | Done v0.6 (generic text, not legal advice; client cannot be made un-hackable) |
| 21e | 11 landscape techniques | Done v0.6 with the caveats in docs/GRAPHICS.md |
| 21f | Jolt / Terrain3D / Effekseer analysis | Done: only textures usable (see 3c) |
| 21g | 40 s code-made game film | NOT built yet |
| 22 | unslop plugin / UI polish | NOT applied to the game UI |
| 23 | Files here + GitHub + one complete MD | Done each release |
