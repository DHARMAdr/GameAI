# Crystal Realms - COMPLETE GAME GUIDE
Generated file: project history, systems, plans, mobile notes and every playable character. Hand it to Claude to continue the game.

---

## PART 1 - PROJECT HISTORY AND ARCHITECTURE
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


---

## PART 2 - PLANS (ROADMAP)

The owner pasted ~60 prompts. They are of two kinds:
**A) features for THIS game** and **B) separate game/app ideas** (racing, motorcycle, hex real-estate map, timelapse...).
We merge A into the game, and reuse the *looks and ideas* of B as themed districts and mini-areas of the open world. Each B prompt is kept as a "theme pack" so towns differ from each other.

## Status legend: DONE / NEXT / LATER

### World (DONE in v0.2)
- DONE 50 km x 50 km Australia-shaped country (sharper capes), +25 km of ocean on every side (100 km world), big lakes + ~70 ponds, 11 cities / 30+ villages / 14+ ruins.
- DONE Player is a normal human height (1.78 m); doors 2.5 m; third-person camera shows the player (bug: avatar height was reset to 0 every frame, fixed).
- DONE Characters selectable in Profile: Explorer, Knight, Mage, Ranger, Dragonkin (+ hats incl. helmet/wizard/hood).
- DONE Enter buildings through the door (F): houses, shops (merchant at counter = shop), taverns, churches (stained glass, rose window, organ pipes, chandeliers, pews, marble statue), town halls, barns, warehouses, factories.

### Batch 2 - creatures, spells, FX (NEXT)
- Dragons (red/blue/green/gold/white/black) + wyverns built from code, flapping wings, long tail. F near it: ride. W faster, mouse steer, Space up, Shift down, click = fire breath, F = land.
- pixelfx integration (DHARMAdr/Game-effects-pixelfx, MIT): vendor `src/core` + chosen `src/fx` into `web/vendor/pixelfx`, render each effect into a small canvas, show as billboard sprites / ground decals in 3D (fire, explosions, lightning, frost, bolts, healing, rune circles).
- Crystal powers: each element = a spell (1-7 keys, spell bar): fire ball + explosion (grass burns black), black hole, fire tornado, frost, lightning, wind blast, growth (flowers + tree). Spells destroy trees, buildings (destructible pieces + simple physics, sleep when still, cap 150 moving).
- Sounds from code: footsteps by ground type, splash, spell sounds, hit sounds, animal calls, dragon roar.

### Batch 3 - life and fighting (NEXT)
- Combat: sword (click), block (right click), roll (Q). Trolls + skeletons chase you, health bars, loot, boss in a castle with 3 telegraphed attacks (red glow), game over + respawn.
- Animals: forest (deer, fox, rabbit, boar), outback (kangaroo, emu), deep wild (wolves, bears, big cats), sea (fish, whales). Hit/flee/attack reactions.
- Quests: villagers with names, E to talk, dialogue box, 5 quests, J = quest log, gold rewards. HUD: health + stamina bars, compass, round minimap, gold.
- Visuals: warm sunset, long shadows, valley fog, wind grass, sun rays, stars + full moon, lava-crack dungeon with torches.
- NPCs react when hit ("Ouch!", flee/fight).

### Batch 4 - themed places (LATER; each is one "theme pack")
| Prompt idea | Where in the world |
|---|---|
| Neon rainy city (racing/Miami 86) | one coastal city district with neon signs, wet roads, cars to drive |
| Gothic cathedral walkthrough | the church interior upgrade + a big cathedral monument |
| Famous buildings from real history | one monument per city/village (Colosseum-like, towers, castles, temples), proportions from sources |
| Underwater world | dive zone in the sea: kelp, rays, turtles, shipwreck, whale skeleton |
| Fantasy tower + horse world | a tall dark tower with 200 glowing windows; rideable horses |
| Chinese dragon + white dragon | special flying dragons over the cliffs |
| Italian coast / dark fantasy / car dealer | styled villages |
| Hex strategy map (real estate lenses) | in-game world-map "lens" mode (resource/biome/price) |
| Real OpenStreetMap neighbourhood | needs an .osm/.geojson upload from the owner, then imported as a real-city district |
| Endless motorcycle ride | vehicle + road type in the world |
| Timelapse video of a building | separate video tool, not part of the game |

### Mobile + stores (NEXT)
- Touch controls (joystick, drag-look, buttons) + low-quality preset, PWA (installable, offline), Android APK (Capacitor via GitHub Actions). iPhone needs a Mac build + paid Apple account; the PWA works on iPhone meanwhile.

### Business prompts (Steam page, 60-day marketing plan) - not code; can be written as docs on request.

## Added in v0.4.0
Done: 3D-PACK heroes/NPCs/wildlife, reaction AI, combat, quests, Ruin Warden boss, golden-hour lighting.
Next: touch buttons (block/roll/talk), server-side combat, boss enrage + sound, famous buildings and themed towns, flying-character form, character option in Settings, Blender realism pass, license check for 3D-PACK.

## Added in v0.5.0
Done: Blender realism pass, server-side combat, themed towns, 10 landmarks, touch combat buttons, boss enrage.
Next: underwater + hex-map themes, OSM import (needs your upload), Settings character option, flying form, themed NPC clothes/shops, lava dungeon + sun rays, reflection map so metal trims shine, apply the unslop skill to the menus, real-GPU performance tuning, license check for 3D-PACK.

## Added in v0.6.0
Radial spell wheel (middle mouse / G), crystal charges instead of mana, hero abilities from catalog (fly/glide/swim/speed/jump + X power), real CC0 sounds + battle music, fractal trees and 11 landscape techniques (docs/GRAPHICS.md), photo terrain textures, legal window + documents, server/Electron hardening.

## Room to improve the server game (not done yet)
1. Server-side movement validation (speed, flight, teleport) and damage/charge accounting - the biggest anti-cheat gap (see SECURITY.md).
2. Send hero id + ability state so other players see flight and powers; sync spell effects.
3. Interest management (send only nearby players) and delta snapshots for 100+ players.
4. Accounts or tokens, bans, admin commands, persistent per-player inventories.
5. Run the server behind HTTPS/WSS (Caddy/nginx), add rate limits per message type.
6. Biome music, 3D positional sound, more sound variants.
7. Real character animation (the pack is animated procedurally): import skeletal clips, ground-adaptive feet.
8. Film/trailer: the 40 s code-made trailer idea is NOT built yet.


---

## PART 3 - MOBILE AND BUILDS

Three ways, from easiest to hardest. All use the SAME game code (`web/`), so every update reaches all of them.

## 1. Web app (PWA) - works on iPhone AND Android, no store, no cost
1. One time: GitHub -> repo **Settings -> Pages -> Source = GitHub Actions**. Then run **Actions -> "Deploy web version (PWA)"**.
2. Open `https://dharmadr.github.io/GameAI/` on the phone.
3. Android (Chrome): menu -> **Install app**. iPhone (Safari): Share -> **Add to Home Screen**.
4. It opens full screen and works with **no internet** (the service worker `web/sw.js` keeps every file).

## 2. Android APK (a real app file)
Actions -> **Build Android APK** -> Run workflow -> when green, download the artifact `Crystal-Realms-Android-APK`,
unzip, copy `Crystal-Realms-android-debug.apk` to the phone, open it (allow "install unknown apps" once).
It is debug-signed: fine for you and friends. For Google Play you need a release key and `./gradlew bundleRelease`.

## 3. iPhone app (needs an Apple Developer account, 99 USD / year)
Apple does not allow installing unsigned apps on a real iPhone. The workflow **Build iOS app** proves the app compiles
(simulator build). For a real IPA you need an Apple Developer account, a signing certificate and provisioning profile
stored as GitHub secrets, then an archive + export step instead of `CODE_SIGNING_ALLOWED=NO`. Until then use option 1 on iPhone.

## Controls on touch screens (`web/js/touch.js`)
Left thumb: joystick (touch the left third of the screen). Right thumb: drag to look. Buttons: jump/up, down (dragons),
use (F), attack/fire, run, menu, map, bag, and the 7 spell buttons across the top. First start on a phone selects the
Low graphics preset and a 30 FPS cap (Settings -> Quality to change).

## Multiplayer from a phone
Add the server address in Multiplayer (for example `192.168.1.20:8787`). Phone and PC must be on the same Wi-Fi,
or the host must forward the port.


---

## PART 4 - CHARACTER CATALOG (3D-PACK, 1200 models)
Any HUM_ / MON_ / ANI_ id can be chosen as your hero. All others act as villagers (humans), wildlife (animals) or monsters. Columns: id, name, role, height (m), movement, temperament, size.

### HUMAN (600)

**Caveman**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0001 | Novice Mammoth Hunter | Mammoth Hunter | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0002 | Elite Flint Scout | Flint Scout | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0003 | Elder Cave Shaman | Cave Shaman | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0004 | Royal Tribe Chieftain | Tribe Chieftain | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0005 | Frost Stone-Axe Warrior | Stone-Axe Warrior | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0006 | Dawn Berry Gatherer | Berry Gatherer | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0007 | Star Bone Crafter | Bone Crafter | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0008 | Moss Fire Keeper | Fire Keeper | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0009 | Novice Spear Stalker | Spear Stalker | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0010 | Elite Pelt Nomad | Pelt Nomad | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0011 | Elder Ridge Climber | Ridge Climber | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0012 | Royal Totem Elder | Totem Elder | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0013 | Frost Hide Tanner | Hide Tanner | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0014 | Dawn Fang Tracker | Fang Tracker | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0015 | Star River Fisher | River Fisher | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0016 | Moss Hearth Healer | Hearth Healer | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0017 | Novice Sling Thrower | Sling Thrower | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0018 | Elite Cave Painter | Cave Painter | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0019 | Elder Mammoth Rider | Mammoth Rider | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0020 | Royal Obsidian Smith | Obsidian Smith | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0021 | Ember Mammoth Hunter | Mammoth Hunter | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0022 | Dusk Flint Scout | Flint Scout | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0023 | Iron Cave Shaman | Cave Shaman | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0024 | Azure Tribe Chieftain | Tribe Chieftain | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0025 | Veteran Stone-Axe Warrior | Stone-Axe Warrior | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0026 | Master Berry Gatherer | Berry Gatherer | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0027 | Nomad Bone Crafter | Bone Crafter | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0028 | Wandering Fire Keeper | Fire Keeper | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0029 | Ember Spear Stalker | Spear Stalker | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0030 | Dusk Pelt Nomad | Pelt Nomad | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0031 | Iron Ridge Climber | Ridge Climber | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0032 | Azure Totem Elder | Totem Elder | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0033 | Veteran Hide Tanner | Hide Tanner | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0034 | Master Fang Tracker | Fang Tracker | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0035 | Nomad River Fisher | River Fisher | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0036 | Wandering Hearth Healer | Hearth Healer | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0037 | Ember Sling Thrower | Sling Thrower | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0038 | Dusk Cave Painter | Cave Painter | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0039 | Iron Mammoth Rider | Mammoth Rider | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0040 | Azure Obsidian Smith | Obsidian Smith | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0041 | Elite Mammoth Hunter | Mammoth Hunter | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0042 | Elder Flint Scout | Flint Scout | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0043 | Royal Cave Shaman | Cave Shaman | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0044 | Frost Tribe Chieftain | Tribe Chieftain | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0045 | Dawn Stone-Axe Warrior | Stone-Axe Warrior | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0046 | Star Berry Gatherer | Berry Gatherer | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0047 | Moss Bone Crafter | Bone Crafter | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0048 | Novice Fire Keeper | Fire Keeper | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0049 | Elite Spear Stalker | Spear Stalker | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0050 | Elder Pelt Nomad | Pelt Nomad | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0051 | Royal Ridge Climber | Ridge Climber | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0052 | Frost Totem Elder | Totem Elder | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0053 | Dawn Hide Tanner | Hide Tanner | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0054 | Star Fang Tracker | Fang Tracker | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0055 | Moss River Fisher | River Fisher | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0056 | Novice Hearth Healer | Hearth Healer | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0057 | Elite Sling Thrower | Sling Thrower | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0058 | Elder Cave Painter | Cave Painter | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0059 | Royal Mammoth Rider | Mammoth Rider | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0060 | Frost Obsidian Smith | Obsidian Smith | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0061 | Dusk Mammoth Hunter | Mammoth Hunter | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0062 | Iron Flint Scout | Flint Scout | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0063 | Azure Cave Shaman | Cave Shaman | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0064 | Veteran Tribe Chieftain | Tribe Chieftain | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0065 | Master Stone-Axe Warrior | Stone-Axe Warrior | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0066 | Nomad Berry Gatherer | Berry Gatherer | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0067 | Wandering Bone Crafter | Bone Crafter | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0068 | Ember Fire Keeper | Fire Keeper | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0069 | Dusk Spear Stalker | Spear Stalker | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0070 | Iron Pelt Nomad | Pelt Nomad | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0071 | Azure Ridge Climber | Ridge Climber | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0072 | Veteran Totem Elder | Totem Elder | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0073 | Master Hide Tanner | Hide Tanner | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0074 | Nomad Fang Tracker | Fang Tracker | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0075 | Wandering River Fisher | River Fisher | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0076 | Ember Hearth Healer | Hearth Healer | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0077 | Dusk Sling Thrower | Sling Thrower | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0078 | Iron Cave Painter | Cave Painter | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0079 | Azure Mammoth Rider | Mammoth Rider | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0080 | Veteran Obsidian Smith | Obsidian Smith | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0081 | Elder Mammoth Hunter | Mammoth Hunter | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0082 | Royal Flint Scout | Flint Scout | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0083 | Frost Cave Shaman | Cave Shaman | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0084 | Dawn Tribe Chieftain | Tribe Chieftain | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0085 | Star Stone-Axe Warrior | Stone-Axe Warrior | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0086 | Moss Berry Gatherer | Berry Gatherer | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0087 | Novice Bone Crafter | Bone Crafter | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0088 | Elite Fire Keeper | Fire Keeper | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0089 | Elder Spear Stalker | Spear Stalker | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0090 | Royal Pelt Nomad | Pelt Nomad | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0091 | Frost Ridge Climber | Ridge Climber | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0092 | Dawn Totem Elder | Totem Elder | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0093 | Star Hide Tanner | Hide Tanner | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0094 | Moss Fang Tracker | Fang Tracker | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0095 | Novice River Fisher | River Fisher | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0096 | Elite Hearth Healer | Hearth Healer | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0097 | Elder Sling Thrower | Sling Thrower | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0098 | Royal Cave Painter | Cave Painter | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0099 | Frost Mammoth Rider | Mammoth Rider | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0100 | Dawn Obsidian Smith | Obsidian Smith | 1.79 | Walk/Run | Playable / NPC | Medium |

**Medieval**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0101 | Novice Iron Knight | Iron Knight | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0102 | Elite Sun Paladin | Sun Paladin | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0103 | Elder Royal Guard | Royal Guard | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0104 | Royal Forest Ranger | Forest Ranger | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0105 | Frost Longbow Archer | Longbow Archer | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0106 | Dawn Arcane Mage | Arcane Mage | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0107 | Star Village Cleric | Village Cleric | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0108 | Moss Master Blacksmith | Master Blacksmith | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0109 | Novice Guild Merchant | Guild Merchant | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0110 | Elite Tavern Keeper | Tavern Keeper | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0111 | Elder Alchemist | Alchemist | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0112 | Royal Plague Doctor | Plague Doctor | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0113 | Frost Noble Lord | Noble Lord | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0114 | Dawn Queen Consort | Queen Consort | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0115 | Star Squire | Squire | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0116 | Moss Road Bandit | Road Bandit | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0117 | Novice Halberdier | Halberdier | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0118 | Elite Battle Bard | Battle Bard | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0119 | Elder Field Peasant | Field Peasant | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0120 | Royal Siege Engineer | Siege Engineer | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0121 | Ember Iron Knight | Iron Knight | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0122 | Dusk Sun Paladin | Sun Paladin | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0123 | Iron Royal Guard | Royal Guard | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0124 | Azure Forest Ranger | Forest Ranger | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0125 | Veteran Longbow Archer | Longbow Archer | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0126 | Master Arcane Mage | Arcane Mage | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0127 | Nomad Village Cleric | Village Cleric | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0128 | Wandering Master Blacksmith | Master Blacksmith | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0129 | Ember Guild Merchant | Guild Merchant | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0130 | Dusk Tavern Keeper | Tavern Keeper | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0131 | Iron Alchemist | Alchemist | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0132 | Azure Plague Doctor | Plague Doctor | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0133 | Veteran Noble Lord | Noble Lord | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0134 | Master Queen Consort | Queen Consort | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0135 | Nomad Squire | Squire | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0136 | Wandering Road Bandit | Road Bandit | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0137 | Ember Halberdier | Halberdier | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0138 | Dusk Battle Bard | Battle Bard | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0139 | Iron Field Peasant | Field Peasant | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0140 | Azure Siege Engineer | Siege Engineer | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0141 | Elite Iron Knight | Iron Knight | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0142 | Elder Sun Paladin | Sun Paladin | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0143 | Royal Royal Guard | Royal Guard | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0144 | Frost Forest Ranger | Forest Ranger | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0145 | Dawn Longbow Archer | Longbow Archer | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0146 | Star Arcane Mage | Arcane Mage | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0147 | Moss Village Cleric | Village Cleric | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0148 | Novice Master Blacksmith | Master Blacksmith | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0149 | Elite Guild Merchant | Guild Merchant | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0150 | Elder Tavern Keeper | Tavern Keeper | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0151 | Royal Alchemist | Alchemist | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0152 | Frost Plague Doctor | Plague Doctor | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0153 | Dawn Noble Lord | Noble Lord | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0154 | Star Queen Consort | Queen Consort | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0155 | Moss Squire | Squire | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0156 | Novice Road Bandit | Road Bandit | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0157 | Elite Halberdier | Halberdier | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0158 | Elder Battle Bard | Battle Bard | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0159 | Royal Field Peasant | Field Peasant | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0160 | Frost Siege Engineer | Siege Engineer | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0161 | Dusk Iron Knight | Iron Knight | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0162 | Iron Sun Paladin | Sun Paladin | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0163 | Azure Royal Guard | Royal Guard | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0164 | Veteran Forest Ranger | Forest Ranger | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0165 | Master Longbow Archer | Longbow Archer | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0166 | Nomad Arcane Mage | Arcane Mage | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0167 | Wandering Village Cleric | Village Cleric | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0168 | Ember Master Blacksmith | Master Blacksmith | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0169 | Dusk Guild Merchant | Guild Merchant | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0170 | Iron Tavern Keeper | Tavern Keeper | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0171 | Azure Alchemist | Alchemist | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0172 | Veteran Plague Doctor | Plague Doctor | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0173 | Master Noble Lord | Noble Lord | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0174 | Nomad Queen Consort | Queen Consort | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0175 | Wandering Squire | Squire | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0176 | Ember Road Bandit | Road Bandit | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0177 | Dusk Halberdier | Halberdier | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0178 | Iron Battle Bard | Battle Bard | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0179 | Azure Field Peasant | Field Peasant | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0180 | Veteran Siege Engineer | Siege Engineer | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0181 | Elder Iron Knight | Iron Knight | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0182 | Royal Sun Paladin | Sun Paladin | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0183 | Frost Royal Guard | Royal Guard | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0184 | Dawn Forest Ranger | Forest Ranger | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0185 | Star Longbow Archer | Longbow Archer | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0186 | Moss Arcane Mage | Arcane Mage | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0187 | Novice Village Cleric | Village Cleric | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0188 | Elite Master Blacksmith | Master Blacksmith | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0189 | Elder Guild Merchant | Guild Merchant | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0190 | Royal Tavern Keeper | Tavern Keeper | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0191 | Frost Alchemist | Alchemist | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0192 | Dawn Plague Doctor | Plague Doctor | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0193 | Star Noble Lord | Noble Lord | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0194 | Moss Queen Consort | Queen Consort | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0195 | Novice Squire | Squire | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0196 | Elite Road Bandit | Road Bandit | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0197 | Elder Halberdier | Halberdier | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0198 | Royal Battle Bard | Battle Bard | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0199 | Frost Field Peasant | Field Peasant | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0200 | Dawn Siege Engineer | Siege Engineer | 1.76 | Walk/Run | Playable / NPC | Medium |

**Robot**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0201 | Novice Combat Automaton | Combat Automaton | 1.75 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0202 | Elite Scout Strider | Scout Strider | 1.69 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0203 | Elder Heavy Loader Bot | Heavy Loader Bot | 2.41 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0204 | Royal Medical Unit | Medical Unit | 1.79 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0205 | Frost Mining Rig | Mining Rig | 2.1 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0206 | Dawn Sentinel Guard | Sentinel Guard | 1.91 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0207 | Star Repair Drone | Repair Drone | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0208 | Moss Stealth Chassis | Stealth Chassis | 1.66 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0209 | Novice Artillery Mech | Artillery Mech | 2.47 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0210 | Elite Courier Bot | Courier Bot | 1.75 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0211 | Elder Solar Harvester | Solar Harvester | 1.83 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0212 | Royal Deep-Sea Diver Bot | Deep-Sea Diver Bot | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0213 | Frost Reactor Tech | Reactor Tech | 1.68 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0214 | Dawn Retro Tin Bot | Retro Tin Bot | 1.84 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0215 | Star Forge Mech | Forge Mech | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0216 | Moss Beacon Warden | Beacon Warden | 1.77 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0217 | Novice Plasma Trooper | Plasma Trooper | 1.69 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0218 | Elite Cargo Mule Bot | Cargo Mule Bot | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0219 | Elder Archivist Unit | Archivist Unit | 1.7 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0220 | Royal Shield Bearer Bot | Shield Bearer Bot | 1.85 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0221 | Ember Combat Automaton | Combat Automaton | 1.8 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0222 | Dusk Scout Strider | Scout Strider | 1.8 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0223 | Iron Heavy Loader Bot | Heavy Loader Bot | 2.48 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0224 | Azure Medical Unit | Medical Unit | 1.89 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0225 | Veteran Mining Rig | Mining Rig | 2.1 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0226 | Master Sentinel Guard | Sentinel Guard | 1.79 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0227 | Nomad Repair Drone | Repair Drone | 1.78 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0228 | Wandering Stealth Chassis | Stealth Chassis | 1.68 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0229 | Ember Artillery Mech | Artillery Mech | 2.11 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0230 | Dusk Courier Bot | Courier Bot | 1.89 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0231 | Iron Solar Harvester | Solar Harvester | 1.64 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0232 | Azure Deep-Sea Diver Bot | Deep-Sea Diver Bot | 1.88 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0233 | Veteran Reactor Tech | Reactor Tech | 1.89 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0234 | Master Retro Tin Bot | Retro Tin Bot | 1.72 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0235 | Nomad Forge Mech | Forge Mech | 1.7 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0236 | Wandering Beacon Warden | Beacon Warden | 1.74 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0237 | Ember Plasma Trooper | Plasma Trooper | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0238 | Dusk Cargo Mule Bot | Cargo Mule Bot | 1.94 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0239 | Iron Archivist Unit | Archivist Unit | 1.63 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0240 | Azure Shield Bearer Bot | Shield Bearer Bot | 1.66 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0241 | Elite Combat Automaton | Combat Automaton | 1.78 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0242 | Elder Scout Strider | Scout Strider | 1.74 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0243 | Royal Heavy Loader Bot | Heavy Loader Bot | 2.14 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0244 | Frost Medical Unit | Medical Unit | 1.63 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0245 | Dawn Mining Rig | Mining Rig | 2.05 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0246 | Star Sentinel Guard | Sentinel Guard | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0247 | Moss Repair Drone | Repair Drone | 1.79 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0248 | Novice Stealth Chassis | Stealth Chassis | 1.76 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0249 | Elite Artillery Mech | Artillery Mech | 2.12 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0250 | Elder Courier Bot | Courier Bot | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0251 | Royal Solar Harvester | Solar Harvester | 1.74 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0252 | Frost Deep-Sea Diver Bot | Deep-Sea Diver Bot | 1.91 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0253 | Dawn Reactor Tech | Reactor Tech | 1.9 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0254 | Star Retro Tin Bot | Retro Tin Bot | 1.9 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0255 | Moss Forge Mech | Forge Mech | 1.68 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0256 | Novice Beacon Warden | Beacon Warden | 1.68 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0257 | Elite Plasma Trooper | Plasma Trooper | 1.83 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0258 | Elder Cargo Mule Bot | Cargo Mule Bot | 1.91 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0259 | Royal Archivist Unit | Archivist Unit | 1.71 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0260 | Frost Shield Bearer Bot | Shield Bearer Bot | 1.83 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0261 | Dusk Combat Automaton | Combat Automaton | 1.91 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0262 | Iron Scout Strider | Scout Strider | 1.85 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0263 | Azure Heavy Loader Bot | Heavy Loader Bot | 2.15 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0264 | Veteran Medical Unit | Medical Unit | 1.72 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0265 | Master Mining Rig | Mining Rig | 2.26 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0266 | Nomad Sentinel Guard | Sentinel Guard | 1.8 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0267 | Wandering Repair Drone | Repair Drone | 1.68 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0268 | Ember Stealth Chassis | Stealth Chassis | 1.71 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0269 | Dusk Artillery Mech | Artillery Mech | 2.19 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0270 | Iron Courier Bot | Courier Bot | 1.86 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0271 | Azure Solar Harvester | Solar Harvester | 1.85 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0272 | Veteran Deep-Sea Diver Bot | Deep-Sea Diver Bot | 1.77 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0273 | Master Reactor Tech | Reactor Tech | 1.74 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0274 | Nomad Retro Tin Bot | Retro Tin Bot | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0275 | Wandering Forge Mech | Forge Mech | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0276 | Ember Beacon Warden | Beacon Warden | 1.88 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0277 | Dusk Plasma Trooper | Plasma Trooper | 1.8 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0278 | Iron Cargo Mule Bot | Cargo Mule Bot | 1.86 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0279 | Azure Archivist Unit | Archivist Unit | 1.69 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0280 | Veteran Shield Bearer Bot | Shield Bearer Bot | 1.86 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0281 | Elder Combat Automaton | Combat Automaton | 1.65 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0282 | Royal Scout Strider | Scout Strider | 1.81 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0283 | Frost Heavy Loader Bot | Heavy Loader Bot | 2.31 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0284 | Dawn Medical Unit | Medical Unit | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0285 | Star Mining Rig | Mining Rig | 2.29 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0286 | Moss Sentinel Guard | Sentinel Guard | 1.69 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0287 | Novice Repair Drone | Repair Drone | 1.63 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0288 | Elite Stealth Chassis | Stealth Chassis | 1.71 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0289 | Elder Artillery Mech | Artillery Mech | 2.33 | Walk/Boost | NPC / Ally / Hostile | Large |
| HUM_0290 | Royal Courier Bot | Courier Bot | 1.83 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0291 | Frost Solar Harvester | Solar Harvester | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0292 | Dawn Deep-Sea Diver Bot | Deep-Sea Diver Bot | 1.74 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0293 | Star Reactor Tech | Reactor Tech | 1.67 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0294 | Moss Retro Tin Bot | Retro Tin Bot | 1.77 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0295 | Novice Forge Mech | Forge Mech | 1.93 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0296 | Elite Beacon Warden | Beacon Warden | 1.87 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0297 | Elder Plasma Trooper | Plasma Trooper | 1.75 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0298 | Royal Cargo Mule Bot | Cargo Mule Bot | 1.83 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0299 | Frost Archivist Unit | Archivist Unit | 1.9 | Walk/Boost | NPC / Ally / Hostile | Medium |
| HUM_0300 | Dawn Shield Bearer Bot | Shield Bearer Bot | 1.79 | Walk/Boost | NPC / Ally / Hostile | Medium |

**Android**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0301 | Novice Synth Runner | Synth Runner | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0302 | Elite Cyber Samurai | Cyber Samurai | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0303 | Elder Neon Courier | Neon Courier | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0304 | Royal AI Diplomat | AI Diplomat | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0305 | Frost Bionic Medic | Bionic Medic | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0306 | Dawn Tactical Android | Tactical Android | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0307 | Star Holo Engineer | Holo Engineer | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0308 | Moss Orbital Colonist | Orbital Colonist | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0309 | Novice Chrono Hacker | Chrono Hacker | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0310 | Elite Valkyrie Synth | Valkyrie Synth | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0311 | Elder Zero-G Pilot | Zero-G Pilot | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0312 | Royal Chrome Duelist | Chrome Duelist | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0313 | Frost Neural Scribe | Neural Scribe | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0314 | Dawn Exo Ranger | Exo Ranger | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0315 | Star Data Broker | Data Broker | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0316 | Moss Pulse Guardian | Pulse Guardian | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0317 | Novice Aegis Operative | Aegis Operative | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0318 | Elite Cyber Idol | Cyber Idol | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0319 | Elder Quantum Scout | Quantum Scout | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0320 | Royal Bio-Link Monk | Bio-Link Monk | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0321 | Ember Synth Runner | Synth Runner | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0322 | Dusk Cyber Samurai | Cyber Samurai | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0323 | Iron Neon Courier | Neon Courier | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0324 | Azure AI Diplomat | AI Diplomat | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0325 | Veteran Bionic Medic | Bionic Medic | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0326 | Master Tactical Android | Tactical Android | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0327 | Nomad Holo Engineer | Holo Engineer | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0328 | Wandering Orbital Colonist | Orbital Colonist | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0329 | Ember Chrono Hacker | Chrono Hacker | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0330 | Dusk Valkyrie Synth | Valkyrie Synth | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0331 | Iron Zero-G Pilot | Zero-G Pilot | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0332 | Azure Chrome Duelist | Chrome Duelist | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0333 | Veteran Neural Scribe | Neural Scribe | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0334 | Master Exo Ranger | Exo Ranger | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0335 | Nomad Data Broker | Data Broker | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0336 | Wandering Pulse Guardian | Pulse Guardian | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0337 | Ember Aegis Operative | Aegis Operative | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0338 | Dusk Cyber Idol | Cyber Idol | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0339 | Iron Quantum Scout | Quantum Scout | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0340 | Azure Bio-Link Monk | Bio-Link Monk | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0341 | Elite Synth Runner | Synth Runner | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0342 | Elder Cyber Samurai | Cyber Samurai | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0343 | Royal Neon Courier | Neon Courier | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0344 | Frost AI Diplomat | AI Diplomat | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0345 | Dawn Bionic Medic | Bionic Medic | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0346 | Star Tactical Android | Tactical Android | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0347 | Moss Holo Engineer | Holo Engineer | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0348 | Novice Orbital Colonist | Orbital Colonist | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0349 | Elite Chrono Hacker | Chrono Hacker | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0350 | Elder Valkyrie Synth | Valkyrie Synth | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0351 | Royal Zero-G Pilot | Zero-G Pilot | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0352 | Frost Chrome Duelist | Chrome Duelist | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0353 | Dawn Neural Scribe | Neural Scribe | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0354 | Star Exo Ranger | Exo Ranger | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0355 | Moss Data Broker | Data Broker | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0356 | Novice Pulse Guardian | Pulse Guardian | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0357 | Elite Aegis Operative | Aegis Operative | 1.94 | Walk/Run | Playable / NPC | Medium |
| HUM_0358 | Elder Cyber Idol | Cyber Idol | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0359 | Royal Quantum Scout | Quantum Scout | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0360 | Frost Bio-Link Monk | Bio-Link Monk | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0361 | Dusk Synth Runner | Synth Runner | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0362 | Iron Cyber Samurai | Cyber Samurai | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0363 | Azure Neon Courier | Neon Courier | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0364 | Veteran AI Diplomat | AI Diplomat | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0365 | Master Bionic Medic | Bionic Medic | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0366 | Nomad Tactical Android | Tactical Android | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0367 | Wandering Holo Engineer | Holo Engineer | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0368 | Ember Orbital Colonist | Orbital Colonist | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0369 | Dusk Chrono Hacker | Chrono Hacker | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0370 | Iron Valkyrie Synth | Valkyrie Synth | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0371 | Azure Zero-G Pilot | Zero-G Pilot | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0372 | Veteran Chrome Duelist | Chrome Duelist | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0373 | Master Neural Scribe | Neural Scribe | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0374 | Nomad Exo Ranger | Exo Ranger | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0375 | Wandering Data Broker | Data Broker | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0376 | Ember Pulse Guardian | Pulse Guardian | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0377 | Dusk Aegis Operative | Aegis Operative | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0378 | Iron Cyber Idol | Cyber Idol | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0379 | Azure Quantum Scout | Quantum Scout | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0380 | Veteran Bio-Link Monk | Bio-Link Monk | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0381 | Elder Synth Runner | Synth Runner | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0382 | Royal Cyber Samurai | Cyber Samurai | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0383 | Frost Neon Courier | Neon Courier | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0384 | Dawn AI Diplomat | AI Diplomat | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0385 | Star Bionic Medic | Bionic Medic | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0386 | Moss Tactical Android | Tactical Android | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0387 | Novice Holo Engineer | Holo Engineer | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0388 | Elite Orbital Colonist | Orbital Colonist | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0389 | Elder Chrono Hacker | Chrono Hacker | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0390 | Royal Valkyrie Synth | Valkyrie Synth | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0391 | Frost Zero-G Pilot | Zero-G Pilot | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0392 | Dawn Chrome Duelist | Chrome Duelist | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0393 | Star Neural Scribe | Neural Scribe | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0394 | Moss Exo Ranger | Exo Ranger | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0395 | Novice Data Broker | Data Broker | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0396 | Elite Pulse Guardian | Pulse Guardian | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0397 | Elder Aegis Operative | Aegis Operative | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0398 | Royal Cyber Idol | Cyber Idol | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0399 | Frost Quantum Scout | Quantum Scout | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0400 | Dawn Bio-Link Monk | Bio-Link Monk | 1.88 | Walk/Run | Playable / NPC | Medium |

**Kemonomimi**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0401 | Novice Cat-Ear Rogue | Cat-Ear Rogue | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0402 | Elite Fox Shrine Keeper | Fox Shrine Keeper | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0403 | Elder Bunny Acrobat | Bunny Acrobat | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0404 | Royal Wolf Knight | Wolf Knight | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0405 | Frost Oni Warrior | Oni Warrior | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0406 | Dawn Deer-Antler Druid | Deer-Antler Druid | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0407 | Star Dragon-Horn Lancer | Dragon-Horn Lancer | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0408 | Moss Bear-Ear Smith | Bear-Ear Smith | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0409 | Novice Mouse-Ear Scribe | Mouse-Ear Scribe | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0410 | Elite Lynx Archer | Lynx Archer | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0411 | Elder Jackal Nomad | Jackal Nomad | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0412 | Royal Tanuki Merchant | Tanuki Merchant | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0413 | Frost Ram-Horn Mystic | Ram-Horn Mystic | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0414 | Dawn Owl-Ear Scholar | Owl-Ear Scholar | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0415 | Star Tiger Brawler | Tiger Brawler | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0416 | Moss Neko Café Hero | Neko Café Hero | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0417 | Novice Kitsune Dancer | Kitsune Dancer | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0418 | Elite Horned Paladin | Horned Paladin | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0419 | Elder Elf-Ear Ranger | Elf-Ear Ranger | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0420 | Royal Faun Musician | Faun Musician | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0421 | Ember Cat-Ear Rogue | Cat-Ear Rogue | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0422 | Dusk Fox Shrine Keeper | Fox Shrine Keeper | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0423 | Iron Bunny Acrobat | Bunny Acrobat | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0424 | Azure Wolf Knight | Wolf Knight | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0425 | Veteran Oni Warrior | Oni Warrior | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0426 | Master Deer-Antler Druid | Deer-Antler Druid | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0427 | Nomad Dragon-Horn Lancer | Dragon-Horn Lancer | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0428 | Wandering Bear-Ear Smith | Bear-Ear Smith | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0429 | Ember Mouse-Ear Scribe | Mouse-Ear Scribe | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0430 | Dusk Lynx Archer | Lynx Archer | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0431 | Iron Jackal Nomad | Jackal Nomad | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0432 | Azure Tanuki Merchant | Tanuki Merchant | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0433 | Veteran Ram-Horn Mystic | Ram-Horn Mystic | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0434 | Master Owl-Ear Scholar | Owl-Ear Scholar | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0435 | Nomad Tiger Brawler | Tiger Brawler | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0436 | Wandering Neko Café Hero | Neko Café Hero | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0437 | Ember Kitsune Dancer | Kitsune Dancer | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0438 | Dusk Horned Paladin | Horned Paladin | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0439 | Iron Elf-Ear Ranger | Elf-Ear Ranger | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0440 | Azure Faun Musician | Faun Musician | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0441 | Elite Cat-Ear Rogue | Cat-Ear Rogue | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0442 | Elder Fox Shrine Keeper | Fox Shrine Keeper | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0443 | Royal Bunny Acrobat | Bunny Acrobat | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0444 | Frost Wolf Knight | Wolf Knight | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0445 | Dawn Oni Warrior | Oni Warrior | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0446 | Star Deer-Antler Druid | Deer-Antler Druid | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0447 | Moss Dragon-Horn Lancer | Dragon-Horn Lancer | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0448 | Novice Bear-Ear Smith | Bear-Ear Smith | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0449 | Elite Mouse-Ear Scribe | Mouse-Ear Scribe | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0450 | Elder Lynx Archer | Lynx Archer | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0451 | Royal Jackal Nomad | Jackal Nomad | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0452 | Frost Tanuki Merchant | Tanuki Merchant | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0453 | Dawn Ram-Horn Mystic | Ram-Horn Mystic | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0454 | Star Owl-Ear Scholar | Owl-Ear Scholar | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0455 | Moss Tiger Brawler | Tiger Brawler | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0456 | Novice Neko Café Hero | Neko Café Hero | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0457 | Elite Kitsune Dancer | Kitsune Dancer | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0458 | Elder Horned Paladin | Horned Paladin | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0459 | Royal Elf-Ear Ranger | Elf-Ear Ranger | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0460 | Frost Faun Musician | Faun Musician | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0461 | Dusk Cat-Ear Rogue | Cat-Ear Rogue | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0462 | Iron Fox Shrine Keeper | Fox Shrine Keeper | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0463 | Azure Bunny Acrobat | Bunny Acrobat | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0464 | Veteran Wolf Knight | Wolf Knight | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0465 | Master Oni Warrior | Oni Warrior | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0466 | Nomad Deer-Antler Druid | Deer-Antler Druid | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0467 | Wandering Dragon-Horn Lancer | Dragon-Horn Lancer | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0468 | Ember Bear-Ear Smith | Bear-Ear Smith | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0469 | Dusk Mouse-Ear Scribe | Mouse-Ear Scribe | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0470 | Iron Lynx Archer | Lynx Archer | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0471 | Azure Jackal Nomad | Jackal Nomad | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0472 | Veteran Tanuki Merchant | Tanuki Merchant | 1.67 | Walk/Run | Playable / NPC | Medium |
| HUM_0473 | Master Ram-Horn Mystic | Ram-Horn Mystic | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0474 | Nomad Owl-Ear Scholar | Owl-Ear Scholar | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0475 | Wandering Tiger Brawler | Tiger Brawler | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0476 | Ember Neko Café Hero | Neko Café Hero | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0477 | Dusk Kitsune Dancer | Kitsune Dancer | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0478 | Iron Horned Paladin | Horned Paladin | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0479 | Azure Elf-Ear Ranger | Elf-Ear Ranger | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0480 | Veteran Faun Musician | Faun Musician | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0481 | Elder Cat-Ear Rogue | Cat-Ear Rogue | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0482 | Royal Fox Shrine Keeper | Fox Shrine Keeper | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0483 | Frost Bunny Acrobat | Bunny Acrobat | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0484 | Dawn Wolf Knight | Wolf Knight | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0485 | Star Oni Warrior | Oni Warrior | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0486 | Moss Deer-Antler Druid | Deer-Antler Druid | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0487 | Novice Dragon-Horn Lancer | Dragon-Horn Lancer | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0488 | Elite Bear-Ear Smith | Bear-Ear Smith | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0489 | Elder Mouse-Ear Scribe | Mouse-Ear Scribe | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0490 | Royal Lynx Archer | Lynx Archer | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0491 | Frost Jackal Nomad | Jackal Nomad | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0492 | Dawn Tanuki Merchant | Tanuki Merchant | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0493 | Star Ram-Horn Mystic | Ram-Horn Mystic | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0494 | Moss Owl-Ear Scholar | Owl-Ear Scholar | 1.68 | Walk/Run | Playable / NPC | Medium |
| HUM_0495 | Novice Tiger Brawler | Tiger Brawler | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0496 | Elite Neko Café Hero | Neko Café Hero | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0497 | Elder Kitsune Dancer | Kitsune Dancer | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0498 | Royal Horned Paladin | Horned Paladin | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0499 | Frost Elf-Ear Ranger | Elf-Ear Ranger | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0500 | Dawn Faun Musician | Faun Musician | 1.74 | Walk/Run | Playable / NPC | Medium |

**Modern**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| HUM_0501 | Novice Camera-Head Scout | Camera-Head Scout | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0502 | Elite Cinema-Head Hero | Cinema-Head Hero | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0503 | Elder Retro-TV Wanderer | Retro-TV Wanderer | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0504 | Royal Lens-Head Agent | Lens-Head Agent | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0505 | Frost VHS-Cam Chronicler | VHS-Cam Chronicler | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0506 | Dawn Broadcast Knight | Broadcast Knight | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0507 | Star Drone-Cam Operator | Drone-Cam Operator | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0508 | Moss Lens-Head Agent | Lens-Head Agent | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0509 | Novice Camera-Head Scout #2 | Camera-Head Scout | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0510 | Elite Cinema-Head Hero #2 | Cinema-Head Hero | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0511 | Elder Retro-TV Wanderer #2 | Retro-TV Wanderer | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0512 | Royal Lens-Head Agent #2 | Lens-Head Agent | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0513 | Frost Camera-Head Scout | Camera-Head Scout | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0514 | Dawn Cinema-Head Hero | Cinema-Head Hero | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0515 | Star Retro-TV Wanderer | Retro-TV Wanderer | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0516 | Moss Lens-Head Agent #2 | Lens-Head Agent | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0517 | Novice Camera-Head Scout #3 | Camera-Head Scout | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0518 | Elite Cinema-Head Hero #3 | Cinema-Head Hero | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0519 | Elder Retro-TV Wanderer #3 | Retro-TV Wanderer | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0520 | Royal Lens-Head Agent #3 | Lens-Head Agent | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0521 | Ember Camera-Head Scout | Camera-Head Scout | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0522 | Dusk Cinema-Head Hero | Cinema-Head Hero | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0523 | Iron Retro-TV Wanderer | Retro-TV Wanderer | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0524 | Azure Lens-Head Agent | Lens-Head Agent | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0525 | Veteran VHS-Cam Chronicler | VHS-Cam Chronicler | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0526 | Master Broadcast Knight | Broadcast Knight | 1.77 | Walk/Run | Playable / NPC | Medium |
| HUM_0527 | Nomad Drone-Cam Operator | Drone-Cam Operator | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0528 | Wandering Lens-Head Agent | Lens-Head Agent | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0529 | Ember Camera-Head Scout #2 | Camera-Head Scout | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0530 | Dusk Cinema-Head Hero #2 | Cinema-Head Hero | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0531 | Iron Retro-TV Wanderer #2 | Retro-TV Wanderer | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0532 | Azure Lens-Head Agent #2 | Lens-Head Agent | 1.81 | Walk/Run | Playable / NPC | Medium |
| HUM_0533 | Veteran Camera-Head Scout | Camera-Head Scout | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0534 | Master Cinema-Head Hero | Cinema-Head Hero | 1.71 | Walk/Run | Playable / NPC | Medium |
| HUM_0535 | Nomad Retro-TV Wanderer | Retro-TV Wanderer | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0536 | Wandering Urban Courier | Urban Courier | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0537 | Ember Lighthouse Keeper | Lighthouse Keeper | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0538 | Dusk Botanist | Botanist | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0539 | Iron Archeologist | Archeologist | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0540 | Azure Radio Operator | Radio Operator | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0541 | Elite Camera-Head Scout | Camera-Head Scout | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0542 | Elder Cinema-Head Hero | Cinema-Head Hero | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0543 | Royal Retro-TV Wanderer | Retro-TV Wanderer | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0544 | Frost Lens-Head Agent | Lens-Head Agent | 1.62 | Walk/Run | Playable / NPC | Medium |
| HUM_0545 | Dawn VHS-Cam Chronicler | VHS-Cam Chronicler | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0546 | Star Broadcast Knight | Broadcast Knight | 1.76 | Walk/Run | Playable / NPC | Medium |
| HUM_0547 | Moss Drone-Cam Operator | Drone-Cam Operator | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0548 | Novice Modern Explorer | Modern Explorer | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0549 | Elite Trail Hiker | Trail Hiker | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0550 | Elder Marine Biologist | Marine Biologist | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0551 | Royal Deep-Sea Diver | Deep-Sea Diver | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0552 | Frost Bush Pilot | Bush Pilot | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0553 | Dawn Street Artist | Street Artist | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0554 | Star Field Medic | Field Medic | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0555 | Moss Camp Chef | Camp Chef | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0556 | Novice Urban Courier | Urban Courier | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0557 | Elite Lighthouse Keeper | Lighthouse Keeper | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0558 | Elder Botanist | Botanist | 1.93 | Walk/Run | Playable / NPC | Medium |
| HUM_0559 | Royal Archeologist | Archeologist | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0560 | Frost Radio Operator | Radio Operator | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0561 | Dusk Camera-Head Scout | Camera-Head Scout | 1.88 | Walk/Run | Playable / NPC | Medium |
| HUM_0562 | Iron Cinema-Head Hero | Cinema-Head Hero | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0563 | Azure Retro-TV Wanderer | Retro-TV Wanderer | 1.82 | Walk/Run | Playable / NPC | Medium |
| HUM_0564 | Veteran Lens-Head Agent | Lens-Head Agent | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0565 | Master VHS-Cam Chronicler | VHS-Cam Chronicler | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0566 | Nomad Broadcast Knight | Broadcast Knight | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0567 | Wandering Drone-Cam Operator | Drone-Cam Operator | 1.92 | Walk/Run | Playable / NPC | Medium |
| HUM_0568 | Ember Modern Explorer | Modern Explorer | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0569 | Dusk Trail Hiker | Trail Hiker | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0570 | Iron Marine Biologist | Marine Biologist | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0571 | Azure Deep-Sea Diver | Deep-Sea Diver | 1.78 | Walk/Run | Playable / NPC | Medium |
| HUM_0572 | Veteran Bush Pilot | Bush Pilot | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0573 | Master Street Artist | Street Artist | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0574 | Nomad Field Medic | Field Medic | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0575 | Wandering Camp Chef | Camp Chef | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0576 | Ember Urban Courier | Urban Courier | 1.65 | Walk/Run | Playable / NPC | Medium |
| HUM_0577 | Dusk Lighthouse Keeper | Lighthouse Keeper | 1.64 | Walk/Run | Playable / NPC | Medium |
| HUM_0578 | Iron Botanist | Botanist | 1.84 | Walk/Run | Playable / NPC | Medium |
| HUM_0579 | Azure Archeologist | Archeologist | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0580 | Veteran Radio Operator | Radio Operator | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0581 | Elder Camera-Head Scout | Camera-Head Scout | 1.91 | Walk/Run | Playable / NPC | Medium |
| HUM_0582 | Royal Cinema-Head Hero | Cinema-Head Hero | 1.8 | Walk/Run | Playable / NPC | Medium |
| HUM_0583 | Frost Retro-TV Wanderer | Retro-TV Wanderer | 1.86 | Walk/Run | Playable / NPC | Medium |
| HUM_0584 | Dawn Lens-Head Agent | Lens-Head Agent | 1.66 | Walk/Run | Playable / NPC | Medium |
| HUM_0585 | Star VHS-Cam Chronicler | VHS-Cam Chronicler | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0586 | Moss Broadcast Knight | Broadcast Knight | 1.69 | Walk/Run | Playable / NPC | Medium |
| HUM_0587 | Novice Drone-Cam Operator | Drone-Cam Operator | 1.7 | Walk/Run | Playable / NPC | Medium |
| HUM_0588 | Elite Modern Explorer | Modern Explorer | 1.75 | Walk/Run | Playable / NPC | Medium |
| HUM_0589 | Elder Trail Hiker | Trail Hiker | 1.72 | Walk/Run | Playable / NPC | Medium |
| HUM_0590 | Royal Marine Biologist | Marine Biologist | 1.73 | Walk/Run | Playable / NPC | Medium |
| HUM_0591 | Frost Deep-Sea Diver | Deep-Sea Diver | 1.87 | Walk/Run | Playable / NPC | Medium |
| HUM_0592 | Dawn Bush Pilot | Bush Pilot | 1.85 | Walk/Run | Playable / NPC | Medium |
| HUM_0593 | Star Street Artist | Street Artist | 1.79 | Walk/Run | Playable / NPC | Medium |
| HUM_0594 | Moss Field Medic | Field Medic | 1.9 | Walk/Run | Playable / NPC | Medium |
| HUM_0595 | Novice Camp Chef | Camp Chef | 1.74 | Walk/Run | Playable / NPC | Medium |
| HUM_0596 | Elite Urban Courier | Urban Courier | 1.63 | Walk/Run | Playable / NPC | Medium |
| HUM_0597 | Elder Lighthouse Keeper | Lighthouse Keeper | 1.89 | Walk/Run | Playable / NPC | Medium |
| HUM_0598 | Royal Botanist | Botanist | 1.94 | Walk/Run | Playable / NPC | Medium |
| HUM_0599 | Frost Archeologist | Archeologist | 1.83 | Walk/Run | Playable / NPC | Medium |
| HUM_0600 | Dawn Radio Operator | Radio Operator | 1.65 | Walk/Run | Playable / NPC | Medium |

### ANIMAL (200)

**Mounts & Farm**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| ANI_0001 | Snowy Riding Horse | Mount | 2 | Gallop | Friendly | Large |
| ANI_0002 | Golden Swift Steed | Mount | 2.04 | Gallop | Friendly | Large |
| ANI_0003 | Coastal Village Pony | Cute Mount | 1.61 | Trot | Friendly | Medium |
| ANI_0004 | Pebble Starlight Unicorn | Mythic Mount | 2.33 | Gallop | Friendly | Large |
| ANI_0005 | Sunbeam Draft Mule | Pack Mount | 1.79 | Walk/Trot | Peaceful | Large |
| ANI_0006 | Snowy Pack Donkey | Pack Mount | 1.75 | Walk | Peaceful | Medium |
| ANI_0007 | Golden Fluffy Sheep | Livestock | 0.97 | Walk | Peaceful | Small |
| ANI_0008 | Coastal Mountain Goat | Livestock | 1.13 | Climb/Walk | Peaceful | Small |
| ANI_0009 | Pebble Dairy Cow | Livestock | 1.97 | Walk | Peaceful | Large |
| ANI_0010 | Sunbeam Chubby Pig | Livestock | 0.97 | Trot | Peaceful | Small |
| ANI_0011 | Snowy Desert Camel | Mount | 2.39 | Walk | Friendly | Large |
| ANI_0012 | Golden Cozy Alpaca | Companion | 1.88 | Walk | Friendly | Medium |
| ANI_0013 | Coastal Woolly Yak | Pack Mount | 2.04 | Walk | Peaceful | Large |
| ANI_0014 | Pebble Gentle Ox | Livestock | 2.1 | Walk | Peaceful | Large |
| ANI_0015 | Sunbeam Meadow Llama | Companion | 1.67 | Walk | Friendly | Medium |
| ANI_0016 | Snowy Riding Horse 2 | Mount | 1.96 | Gallop | Friendly | Large |
| ANI_0017 | Golden Swift Steed 2 | Mount | 2.23 | Gallop | Friendly | Large |
| ANI_0018 | Coastal Village Pony 2 | Cute Mount | 1.67 | Trot | Friendly | Medium |
| ANI_0019 | Pebble Starlight Unicorn 2 | Mythic Mount | 2 | Gallop | Friendly | Large |
| ANI_0020 | Sunbeam Draft Mule 2 | Pack Mount | 2.15 | Walk/Trot | Peaceful | Large |
| ANI_0021 | Snowy Pack Donkey 2 | Pack Mount | 1.54 | Walk | Peaceful | Medium |
| ANI_0022 | Golden Fluffy Sheep 2 | Livestock | 1.19 | Walk | Peaceful | Small |
| ANI_0023 | Coastal Mountain Goat 2 | Livestock | 1.25 | Climb/Walk | Peaceful | Small |
| ANI_0024 | Pebble Dairy Cow 2 | Livestock | 1.99 | Walk | Peaceful | Large |
| ANI_0025 | Sunbeam Chubby Pig 2 | Livestock | 0.93 | Trot | Peaceful | Small |
| ANI_0026 | Snowy Desert Camel 2 | Mount | 2.46 | Walk | Friendly | Large |
| ANI_0027 | Golden Cozy Alpaca 2 | Companion | 1.72 | Walk | Friendly | Medium |
| ANI_0028 | Coastal Woolly Yak 2 | Pack Mount | 2.16 | Walk | Peaceful | Large |
| ANI_0029 | Pebble Gentle Ox 2 | Livestock | 2.06 | Walk | Peaceful | Large |
| ANI_0030 | Sunbeam Meadow Llama 2 | Companion | 1.85 | Walk | Friendly | Medium |
| ANI_0031 | Snowy Riding Horse 3 | Mount | 2.13 | Gallop | Friendly | Large |
| ANI_0032 | Golden Swift Steed 3 | Mount | 2.09 | Gallop | Friendly | Large |
| ANI_0033 | Coastal Village Pony 3 | Cute Mount | 1.6 | Trot | Friendly | Medium |
| ANI_0034 | Pebble Starlight Unicorn 3 | Mythic Mount | 2.41 | Gallop | Friendly | Large |
| ANI_0035 | Sunbeam Draft Mule 3 | Pack Mount | 1.92 | Walk/Trot | Peaceful | Large |
| ANI_0036 | Snowy Pack Donkey 3 | Pack Mount | 1.77 | Walk | Peaceful | Medium |
| ANI_0037 | Golden Fluffy Sheep 3 | Livestock | 1.01 | Walk | Peaceful | Small |
| ANI_0038 | Coastal Mountain Goat 3 | Livestock | 1.04 | Climb/Walk | Peaceful | Small |
| ANI_0039 | Pebble Dairy Cow 3 | Livestock | 1.81 | Walk | Peaceful | Large |
| ANI_0040 | Sunbeam Chubby Pig 3 | Livestock | 0.87 | Trot | Peaceful | Small |
| ANI_0041 | Snowy Desert Camel 3 | Mount | 2.39 | Walk | Friendly | Large |
| ANI_0042 | Golden Cozy Alpaca 3 | Companion | 1.66 | Walk | Friendly | Medium |
| ANI_0043 | Coastal Woolly Yak 3 | Pack Mount | 2.03 | Walk | Peaceful | Large |
| ANI_0044 | Pebble Gentle Ox 3 | Livestock | 1.87 | Walk | Peaceful | Large |
| ANI_0045 | Sunbeam Meadow Llama 3 | Companion | 1.84 | Walk | Friendly | Medium |
| ANI_0046 | Snowy Riding Horse 4 | Mount | 2.21 | Gallop | Friendly | Large |
| ANI_0047 | Golden Swift Steed 4 | Mount | 2.22 | Gallop | Friendly | Large |
| ANI_0048 | Coastal Village Pony 4 | Cute Mount | 1.55 | Trot | Friendly | Medium |
| ANI_0049 | Pebble Starlight Unicorn 4 | Mythic Mount | 2.09 | Gallop | Friendly | Large |
| ANI_0050 | Sunbeam Draft Mule 4 | Pack Mount | 2.04 | Walk/Trot | Peaceful | Large |
| ANI_0051 | Snowy Pack Donkey 4 | Pack Mount | 1.74 | Walk | Peaceful | Medium |
| ANI_0052 | Golden Fluffy Sheep 4 | Livestock | 1.18 | Walk | Peaceful | Small |
| ANI_0053 | Coastal Mountain Goat 4 | Livestock | 1.27 | Climb/Walk | Peaceful | Small |
| ANI_0054 | Pebble Dairy Cow 4 | Livestock | 1.94 | Walk | Peaceful | Large |
| ANI_0055 | Sunbeam Chubby Pig 4 | Livestock | 0.98 | Trot | Peaceful | Small |
| ANI_0056 | Snowy Desert Camel 4 | Mount | 2.29 | Walk | Friendly | Large |
| ANI_0057 | Golden Cozy Alpaca 4 | Companion | 1.9 | Walk | Friendly | Medium |
| ANI_0058 | Coastal Woolly Yak 4 | Pack Mount | 1.85 | Walk | Peaceful | Large |
| ANI_0059 | Pebble Gentle Ox 4 | Livestock | 2.25 | Walk | Peaceful | Large |
| ANI_0060 | Sunbeam Meadow Llama 4 | Companion | 1.7 | Walk | Friendly | Medium |

**Cute Pets & Woodland**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| ANI_0061 | Snowy Corgi Pup | Pet | 0.68 | Trot/Hop | Friendly | Tiny |
| ANI_0062 | Golden Loyal Hound | Companion | 1.03 | Run | Friendly | Small |
| ANI_0063 | Coastal Shiba Companion | Pet | 0.78 | Trot | Friendly | Small |
| ANI_0064 | Pebble Fluffy Kitten | Pet | 0.5 | Pounce/Walk | Friendly | Tiny |
| ANI_0065 | Sunbeam Calico Cat | Pet | 0.54 | Walk | Friendly | Tiny |
| ANI_0066 | Snowy Lop Bunny | Cute Critter | 0.55 | Hop | Peaceful | Tiny |
| ANI_0067 | Golden Meadow Rabbit | Cute Critter | 0.66 | Hop | Peaceful | Tiny |
| ANI_0068 | Coastal Red Fox | Woodland | 0.81 | Trot | Peaceful | Small |
| ANI_0069 | Pebble Arctic Fox | Woodland | 0.86 | Trot | Peaceful | Small |
| ANI_0070 | Sunbeam Bamboo Panda | Cute Wildlife | 1.42 | Waddle/Walk | Peaceful | Medium |
| ANI_0071 | Snowy Red Panda | Cute Pet | 0.65 | Scurry | Peaceful | Tiny |
| ANI_0072 | Golden Cozy Capybara | Communal | 0.82 | Walk/Swim | Friendly | Small |
| ANI_0073 | Coastal Forest Fawn | Wildlife | 1.41 | Prance | Peaceful | Medium |
| ANI_0074 | Pebble Noble Stag | Wildlife | 1.85 | Gallop | Peaceful | Large |
| ANI_0075 | Sunbeam River Otter | Cute Wildlife | 0.67 | Scurry/Swim | Peaceful | Tiny |
| ANI_0076 | Snowy Bandit Raccoon | Woodland | 0.64 | Scurry | Peaceful | Tiny |
| ANI_0077 | Golden Bushy Squirrel | Woodland | 0.49 | Scamper | Peaceful | Tiny |
| ANI_0078 | Coastal Prickly Hedgehog | Cute Critter | 0.47 | Waddle | Peaceful | Tiny |
| ANI_0079 | Pebble Sleepy Koala | Cute Wildlife | 0.67 | Climb/Walk | Peaceful | Small |
| ANI_0080 | Sunbeam Teddy Cub | Cute Wildlife | 0.96 | Waddle | Peaceful | Small |
| ANI_0081 | Snowy Corgi Pup 2 | Pet | 0.61 | Trot/Hop | Friendly | Tiny |
| ANI_0082 | Golden Loyal Hound 2 | Companion | 0.9 | Run | Friendly | Small |
| ANI_0083 | Coastal Shiba Companion 2 | Pet | 0.71 | Trot | Friendly | Small |
| ANI_0084 | Pebble Fluffy Kitten 2 | Pet | 0.54 | Pounce/Walk | Friendly | Tiny |
| ANI_0085 | Sunbeam Calico Cat 2 | Pet | 0.64 | Walk | Friendly | Tiny |
| ANI_0086 | Snowy Lop Bunny 2 | Cute Critter | 0.48 | Hop | Peaceful | Tiny |
| ANI_0087 | Golden Meadow Rabbit 2 | Cute Critter | 0.61 | Hop | Peaceful | Tiny |
| ANI_0088 | Coastal Red Fox 2 | Woodland | 0.91 | Trot | Peaceful | Small |
| ANI_0089 | Pebble Arctic Fox 2 | Woodland | 0.89 | Trot | Peaceful | Small |
| ANI_0090 | Sunbeam Bamboo Panda 2 | Cute Wildlife | 1.37 | Waddle/Walk | Peaceful | Medium |
| ANI_0091 | Snowy Red Panda 2 | Cute Pet | 0.74 | Scurry | Peaceful | Tiny |
| ANI_0092 | Golden Cozy Capybara 2 | Communal | 0.78 | Walk/Swim | Friendly | Small |
| ANI_0093 | Coastal Forest Fawn 2 | Wildlife | 1.25 | Prance | Peaceful | Medium |
| ANI_0094 | Pebble Noble Stag 2 | Wildlife | 1.86 | Gallop | Peaceful | Large |
| ANI_0095 | Sunbeam River Otter 2 | Cute Wildlife | 0.57 | Scurry/Swim | Peaceful | Tiny |
| ANI_0096 | Snowy Bandit Raccoon 2 | Woodland | 0.66 | Scurry | Peaceful | Tiny |
| ANI_0097 | Golden Bushy Squirrel 2 | Woodland | 0.45 | Scamper | Peaceful | Tiny |
| ANI_0098 | Coastal Prickly Hedgehog 2 | Cute Critter | 0.45 | Waddle | Peaceful | Tiny |
| ANI_0099 | Pebble Sleepy Koala 2 | Cute Wildlife | 0.79 | Climb/Walk | Peaceful | Small |
| ANI_0100 | Sunbeam Teddy Cub 2 | Cute Wildlife | 0.96 | Waddle | Peaceful | Small |
| ANI_0101 | Snowy Corgi Pup 3 | Pet | 0.6 | Trot/Hop | Friendly | Tiny |
| ANI_0102 | Golden Loyal Hound 3 | Companion | 0.87 | Run | Friendly | Small |
| ANI_0103 | Coastal Shiba Companion 3 | Pet | 0.81 | Trot | Friendly | Small |
| ANI_0104 | Pebble Fluffy Kitten 3 | Pet | 0.59 | Pounce/Walk | Friendly | Tiny |
| ANI_0105 | Sunbeam Calico Cat 3 | Pet | 0.61 | Walk | Friendly | Tiny |
| ANI_0106 | Snowy Lop Bunny 3 | Cute Critter | 0.55 | Hop | Peaceful | Tiny |
| ANI_0107 | Golden Meadow Rabbit 3 | Cute Critter | 0.66 | Hop | Peaceful | Tiny |
| ANI_0108 | Coastal Red Fox 3 | Woodland | 0.8 | Trot | Peaceful | Small |
| ANI_0109 | Pebble Arctic Fox 3 | Woodland | 0.77 | Trot | Peaceful | Small |
| ANI_0110 | Sunbeam Bamboo Panda 3 | Cute Wildlife | 1.57 | Waddle/Walk | Peaceful | Medium |
| ANI_0111 | Snowy Red Panda 3 | Cute Pet | 0.64 | Scurry | Peaceful | Tiny |
| ANI_0112 | Golden Cozy Capybara 3 | Communal | 0.79 | Walk/Swim | Friendly | Small |
| ANI_0113 | Coastal Forest Fawn 3 | Wildlife | 1.29 | Prance | Peaceful | Medium |
| ANI_0114 | Pebble Noble Stag 3 | Wildlife | 2.21 | Gallop | Peaceful | Large |
| ANI_0115 | Sunbeam River Otter 3 | Cute Wildlife | 0.58 | Scurry/Swim | Peaceful | Tiny |
| ANI_0116 | Snowy Bandit Raccoon 3 | Woodland | 0.68 | Scurry | Peaceful | Tiny |
| ANI_0117 | Golden Bushy Squirrel 3 | Woodland | 0.54 | Scamper | Peaceful | Tiny |
| ANI_0118 | Coastal Prickly Hedgehog 3 | Cute Critter | 0.45 | Waddle | Peaceful | Tiny |
| ANI_0119 | Pebble Sleepy Koala 3 | Cute Wildlife | 0.78 | Climb/Walk | Peaceful | Small |
| ANI_0120 | Sunbeam Teddy Cub 3 | Cute Wildlife | 0.9 | Waddle | Peaceful | Small |
| ANI_0121 | Snowy Corgi Pup 4 | Pet | 0.61 | Trot/Hop | Friendly | Tiny |
| ANI_0122 | Golden Loyal Hound 4 | Companion | 0.95 | Run | Friendly | Small |
| ANI_0123 | Coastal Shiba Companion 4 | Pet | 0.73 | Trot | Friendly | Small |
| ANI_0124 | Pebble Fluffy Kitten 4 | Pet | 0.59 | Pounce/Walk | Friendly | Tiny |
| ANI_0125 | Sunbeam Calico Cat 4 | Pet | 0.62 | Walk | Friendly | Tiny |
| ANI_0126 | Snowy Lop Bunny 4 | Cute Critter | 0.48 | Hop | Peaceful | Tiny |
| ANI_0127 | Golden Meadow Rabbit 4 | Cute Critter | 0.64 | Hop | Peaceful | Tiny |
| ANI_0128 | Coastal Red Fox 4 | Woodland | 0.8 | Trot | Peaceful | Small |
| ANI_0129 | Pebble Arctic Fox 4 | Woodland | 0.78 | Trot | Peaceful | Small |
| ANI_0130 | Sunbeam Bamboo Panda 4 | Cute Wildlife | 1.48 | Waddle/Walk | Peaceful | Medium |
| ANI_0131 | Snowy Red Panda 4 | Cute Pet | 0.63 | Scurry | Peaceful | Tiny |
| ANI_0132 | Golden Cozy Capybara 4 | Communal | 0.91 | Walk/Swim | Friendly | Small |
| ANI_0133 | Coastal Forest Fawn 4 | Wildlife | 1.3 | Prance | Peaceful | Medium |
| ANI_0134 | Pebble Noble Stag 4 | Wildlife | 2.23 | Gallop | Peaceful | Large |
| ANI_0135 | Sunbeam River Otter 4 | Cute Wildlife | 0.68 | Scurry/Swim | Peaceful | Tiny |
| ANI_0136 | Snowy Bandit Raccoon 4 | Woodland | 0.67 | Scurry | Peaceful | Tiny |
| ANI_0137 | Golden Bushy Squirrel 4 | Woodland | 0.44 | Scamper | Peaceful | Tiny |
| ANI_0138 | Coastal Prickly Hedgehog 4 | Cute Critter | 0.46 | Waddle | Peaceful | Tiny |
| ANI_0139 | Pebble Sleepy Koala 4 | Cute Wildlife | 0.71 | Climb/Walk | Peaceful | Small |
| ANI_0140 | Sunbeam Teddy Cub 4 | Cute Wildlife | 0.93 | Waddle | Peaceful | Small |

**Birds & Friendly Aquatic**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| ANI_0141 | Snowy Farm Rooster | Livestock | 0.73 | Walk/Flutter | Peaceful | Tiny |
| ANI_0142 | Golden Clucking Hen | Livestock | 0.6 | Walk | Peaceful | Tiny |
| ANI_0143 | Coastal Pond Duck | Waterfowl | 0.64 | Waddle/Swim | Peaceful | Tiny |
| ANI_0144 | Pebble Graceful Swan | Waterfowl | 1.14 | Glide/Swim | Peaceful | Small |
| ANI_0145 | Sunbeam Waddle Penguin | Cute Critter | 0.84 | Waddle/Swim | Peaceful | Small |
| ANI_0146 | Snowy Snow Owl | Pet Bird | 0.89 | Fly | Peaceful | Small |
| ANI_0147 | Golden Songbird Finch | Ambient | 0.45 | Fly | Peaceful | Tiny |
| ANI_0148 | Coastal Royal Peacock | Communal | 1.15 | Strut | Friendly | Small |
| ANI_0149 | Pebble Playful Dolphin | Friendly Sea | 1.68 | Swim/Leap | Peaceful | Large |
| ANI_0150 | Sunbeam Green Sea Turtle | Friendly Sea | 1.24 | Swim | Peaceful | Medium |
| ANI_0151 | Snowy Harbor Seal | Cute Sea | 1.09 | Swim/Slide | Peaceful | Medium |
| ANI_0152 | Golden Garden Koi | Ambient | 0.65 | Swim | Peaceful | Tiny |
| ANI_0153 | Coastal Clownfish | Coral Critter | 0.49 | Swim | Peaceful | Tiny |
| ANI_0154 | Pebble Happy Frog | Cute Critter | 0.44 | Hop/Swim | Peaceful | Tiny |
| ANI_0155 | Sunbeam Sunny Butterfly | Ambient | 0.49 | Flutter | Peaceful | Tiny |
| ANI_0156 | Snowy Farm Rooster 2 | Livestock | 0.61 | Walk/Flutter | Peaceful | Tiny |
| ANI_0157 | Golden Clucking Hen 2 | Livestock | 0.6 | Walk | Peaceful | Tiny |
| ANI_0158 | Coastal Pond Duck 2 | Waterfowl | 0.56 | Waddle/Swim | Peaceful | Tiny |
| ANI_0159 | Pebble Graceful Swan 2 | Waterfowl | 1.02 | Glide/Swim | Peaceful | Small |
| ANI_0160 | Sunbeam Waddle Penguin 2 | Cute Critter | 0.81 | Waddle/Swim | Peaceful | Small |
| ANI_0161 | Snowy Snow Owl 2 | Pet Bird | 0.74 | Fly | Peaceful | Small |
| ANI_0162 | Golden Songbird Finch 2 | Ambient | 0.45 | Fly | Peaceful | Tiny |
| ANI_0163 | Coastal Royal Peacock 2 | Communal | 1.08 | Strut | Friendly | Small |
| ANI_0164 | Pebble Playful Dolphin 2 | Friendly Sea | 1.63 | Swim/Leap | Peaceful | Large |
| ANI_0165 | Sunbeam Green Sea Turtle 2 | Friendly Sea | 1.18 | Swim | Peaceful | Medium |
| ANI_0166 | Snowy Harbor Seal 2 | Cute Sea | 1.01 | Swim/Slide | Peaceful | Medium |
| ANI_0167 | Golden Garden Koi 2 | Ambient | 0.63 | Swim | Peaceful | Tiny |
| ANI_0168 | Coastal Clownfish 2 | Coral Critter | 0.52 | Swim | Peaceful | Tiny |
| ANI_0169 | Pebble Happy Frog 2 | Cute Critter | 0.48 | Hop/Swim | Peaceful | Tiny |
| ANI_0170 | Sunbeam Sunny Butterfly 2 | Ambient | 0.57 | Flutter | Peaceful | Tiny |
| ANI_0171 | Snowy Farm Rooster 3 | Livestock | 0.66 | Walk/Flutter | Peaceful | Tiny |
| ANI_0172 | Golden Clucking Hen 3 | Livestock | 0.54 | Walk | Peaceful | Tiny |
| ANI_0173 | Coastal Pond Duck 3 | Waterfowl | 0.65 | Waddle/Swim | Peaceful | Tiny |
| ANI_0174 | Pebble Graceful Swan 3 | Waterfowl | 0.97 | Glide/Swim | Peaceful | Small |
| ANI_0175 | Sunbeam Waddle Penguin 3 | Cute Critter | 0.87 | Waddle/Swim | Peaceful | Small |
| ANI_0176 | Snowy Snow Owl 3 | Pet Bird | 0.77 | Fly | Peaceful | Small |
| ANI_0177 | Golden Songbird Finch 3 | Ambient | 0.5 | Fly | Peaceful | Tiny |
| ANI_0178 | Coastal Royal Peacock 3 | Communal | 1.27 | Strut | Friendly | Small |
| ANI_0179 | Pebble Playful Dolphin 3 | Friendly Sea | 1.61 | Swim/Leap | Peaceful | Large |
| ANI_0180 | Sunbeam Green Sea Turtle 3 | Friendly Sea | 1.1 | Swim | Peaceful | Medium |
| ANI_0181 | Snowy Harbor Seal 3 | Cute Sea | 1.08 | Swim/Slide | Peaceful | Medium |
| ANI_0182 | Golden Garden Koi 3 | Ambient | 0.71 | Swim | Peaceful | Tiny |
| ANI_0183 | Coastal Clownfish 3 | Coral Critter | 0.45 | Swim | Peaceful | Tiny |
| ANI_0184 | Pebble Happy Frog 3 | Cute Critter | 0.48 | Hop/Swim | Peaceful | Tiny |
| ANI_0185 | Sunbeam Sunny Butterfly 3 | Ambient | 0.53 | Flutter | Peaceful | Tiny |
| ANI_0186 | Snowy Farm Rooster 4 | Livestock | 0.74 | Walk/Flutter | Peaceful | Tiny |
| ANI_0187 | Golden Clucking Hen 4 | Livestock | 0.62 | Walk | Peaceful | Tiny |
| ANI_0188 | Coastal Pond Duck 4 | Waterfowl | 0.56 | Waddle/Swim | Peaceful | Tiny |
| ANI_0189 | Pebble Graceful Swan 4 | Waterfowl | 1.09 | Glide/Swim | Peaceful | Small |
| ANI_0190 | Sunbeam Waddle Penguin 4 | Cute Critter | 0.89 | Waddle/Swim | Peaceful | Small |
| ANI_0191 | Snowy Snow Owl 4 | Pet Bird | 0.76 | Fly | Peaceful | Small |
| ANI_0192 | Golden Songbird Finch 4 | Ambient | 0.49 | Fly | Peaceful | Tiny |
| ANI_0193 | Coastal Royal Peacock 4 | Communal | 1.27 | Strut | Friendly | Small |
| ANI_0194 | Pebble Playful Dolphin 4 | Friendly Sea | 1.49 | Swim/Leap | Peaceful | Large |
| ANI_0195 | Sunbeam Green Sea Turtle 4 | Friendly Sea | 1.23 | Swim | Peaceful | Medium |
| ANI_0196 | Snowy Harbor Seal 4 | Cute Sea | 1 | Swim/Slide | Peaceful | Medium |
| ANI_0197 | Golden Garden Koi 4 | Ambient | 0.73 | Swim | Peaceful | Tiny |
| ANI_0198 | Coastal Clownfish 4 | Coral Critter | 0.47 | Swim | Peaceful | Tiny |
| ANI_0199 | Pebble Happy Frog 4 | Cute Critter | 0.47 | Hop/Swim | Peaceful | Tiny |
| ANI_0200 | Sunbeam Sunny Butterfly 4 | Ambient | 0.48 | Flutter | Peaceful | Tiny |

### MONSTER (400)

**Terrestrial**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| MON_0001 | Obsidian Dire Wolf | Pack Hunter | 1.48 | Run | Hostile | Medium |
| MON_0002 | Blight Rock Golem | Tank | 3.15 | Heavy Walk | Hostile | Large |
| MON_0003 | Mossback Forest Treant | Bruiser | 4.99 | Heavy Walk | Hostile | Giant |
| MON_0004 | Dune Cavern Troll | Bruiser | 2.83 | Walk | Hostile | Large |
| MON_0005 | Shadow Crystal Beast | Charger | 1.96 | Run | Hostile | Large |
| MON_0006 | Basalt Lava Brute | Juggernaut | 3.61 | Heavy Walk | Hostile | Large |
| MON_0007 | Cinder Sandstalker Hound | Skirmisher | 1.44 | Sprint | Hostile | Medium |
| MON_0008 | Ember Glacier Yeti | Bruiser | 2.88 | Heavy Walk | Hostile | Large |
| MON_0009 | Elderwood Obsidian Boar | Charger | 1.35 | Charge | Hostile | Medium |
| MON_0010 | Ironclad Ruin Sentinel | Guardian | 3.33 | March | Hostile | Large |
| MON_0011 | Timber Alpha Bear | Tank | 2.06 | Walk/Charge | Hostile | Large |
| MON_0012 | Crystal Spined Drakehound | Striker | 1.36 | Sprint | Hostile | Medium |
| MON_0013 | Rift Bone Ravager | Assassin | 1.32 | Sprint | Hostile | Medium |
| MON_0014 | Frostbite Swamp Behemoth | Tank | 4.03 | Heavy Walk | Hostile | Giant |
| MON_0015 | Gilded Iron Colossus | Boss | 5.47 | Stomp | Hostile | Giant |
| MON_0016 | Sunflare Saber Stalker | Assassin | 1.37 | Pounce | Hostile | Medium |
| MON_0017 | Mire Horned Minotaur | Bruiser | 2.54 | Charge | Hostile | Large |
| MON_0018 | Sandstorm Dune Basilisk | Ambush | 1.77 | Slither/Run | Hostile | Large |
| MON_0019 | Obsidian Feral Gargantuan | Boss | 4.69 | Stomp | Hostile | Giant |
| MON_0020 | Blight Thunder Stag | Elemental | 2.57 | Gallop | Hostile | Large |
| MON_0021 | Mossback Ash Hyena | Pack Hunter | 1.17 | Sprint | Hostile | Small |
| MON_0022 | Dune Magma Hound | Striker | 1.42 | Run | Hostile | Medium |
| MON_0023 | Shadow Shard Lynx | Skirmisher | 1.33 | Pounce | Hostile | Medium |
| MON_0024 | Basalt Quartz Rhino | Tank | 2.15 | Charge | Hostile | Large |
| MON_0025 | Blight Dire Wolf | Pack Hunter | 1.51 | Run | Hostile | Medium |
| MON_0026 | Mossback Rock Golem | Tank | 3.53 | Heavy Walk | Hostile | Large |
| MON_0027 | Dune Forest Treant | Bruiser | 4.91 | Heavy Walk | Hostile | Giant |
| MON_0028 | Shadow Cavern Troll | Bruiser | 2.63 | Walk | Hostile | Large |
| MON_0029 | Basalt Crystal Beast | Charger | 2.26 | Run | Hostile | Large |
| MON_0030 | Cinder Lava Brute | Juggernaut | 3.23 | Heavy Walk | Hostile | Large |
| MON_0031 | Ember Sandstalker Hound | Skirmisher | 1.12 | Sprint | Hostile | Medium |
| MON_0032 | Elderwood Glacier Yeti | Bruiser | 3.56 | Heavy Walk | Hostile | Large |
| MON_0033 | Ironclad Obsidian Boar | Charger | 1.43 | Charge | Hostile | Medium |
| MON_0034 | Timber Ruin Sentinel | Guardian | 2.81 | March | Hostile | Large |
| MON_0035 | Crystal Alpha Bear | Tank | 2.2 | Walk/Charge | Hostile | Large |
| MON_0036 | Rift Spined Drakehound | Striker | 1.66 | Sprint | Hostile | Medium |
| MON_0037 | Frostbite Bone Ravager | Assassin | 1.67 | Sprint | Hostile | Medium |
| MON_0038 | Gilded Swamp Behemoth | Tank | 3.71 | Heavy Walk | Hostile | Giant |
| MON_0039 | Sunflare Iron Colossus | Boss | 4.54 | Stomp | Hostile | Giant |
| MON_0040 | Mire Saber Stalker | Assassin | 1.32 | Pounce | Hostile | Medium |
| MON_0041 | Sandstorm Horned Minotaur | Bruiser | 2.86 | Charge | Hostile | Large |
| MON_0042 | Obsidian Dune Basilisk | Ambush | 1.51 | Slither/Run | Hostile | Large |
| MON_0043 | Blight Feral Gargantuan | Boss | 4.03 | Stomp | Hostile | Giant |
| MON_0044 | Mossback Thunder Stag | Elemental | 2.33 | Gallop | Hostile | Large |
| MON_0045 | Dune Ash Hyena | Pack Hunter | 1.27 | Sprint | Hostile | Small |
| MON_0046 | Shadow Magma Hound | Striker | 1.52 | Run | Hostile | Medium |
| MON_0047 | Basalt Shard Lynx | Skirmisher | 1.32 | Pounce | Hostile | Medium |
| MON_0048 | Cinder Quartz Rhino | Tank | 1.83 | Charge | Hostile | Large |
| MON_0049 | Mossback Dire Wolf Alpha | Pack Hunter | 1.77 | Run | Hostile | Medium |
| MON_0050 | Dune Rock Golem Alpha | Tank | 3.35 | Heavy Walk | Hostile | Large |
| MON_0051 | Shadow Forest Treant Alpha | Bruiser | 5.57 | Heavy Walk | Hostile | Giant |
| MON_0052 | Basalt Cavern Troll Alpha | Bruiser | 3.49 | Walk | Hostile | Large |
| MON_0053 | Cinder Crystal Beast Alpha | Charger | 2.73 | Run | Hostile | Large |
| MON_0054 | Ember Lava Brute Alpha | Juggernaut | 3.77 | Heavy Walk | Hostile | Large |
| MON_0055 | Elderwood Sandstalker Hound Alpha | Skirmisher | 1.52 | Sprint | Hostile | Medium |
| MON_0056 | Ironclad Glacier Yeti Alpha | Bruiser | 4.17 | Heavy Walk | Hostile | Large |
| MON_0057 | Timber Obsidian Boar Alpha | Charger | 1.28 | Charge | Hostile | Medium |
| MON_0058 | Crystal Ruin Sentinel Alpha | Guardian | 3.71 | March | Hostile | Large |
| MON_0059 | Rift Alpha Bear Alpha | Tank | 2.27 | Walk/Charge | Hostile | Large |
| MON_0060 | Frostbite Spined Drakehound Alpha | Striker | 1.81 | Sprint | Hostile | Medium |
| MON_0061 | Gilded Bone Ravager Alpha | Assassin | 1.98 | Sprint | Hostile | Medium |
| MON_0062 | Sunflare Swamp Behemoth Alpha | Tank | 5.07 | Heavy Walk | Hostile | Giant |
| MON_0063 | Mire Iron Colossus Alpha | Boss | 4.51 | Stomp | Hostile | Giant |
| MON_0064 | Sandstorm Saber Stalker Alpha | Assassin | 1.58 | Pounce | Hostile | Medium |
| MON_0065 | Obsidian Horned Minotaur Alpha | Bruiser | 2.54 | Charge | Hostile | Large |
| MON_0066 | Blight Dune Basilisk Alpha | Ambush | 1.77 | Slither/Run | Hostile | Large |
| MON_0067 | Mossback Feral Gargantuan Alpha | Boss | 4.94 | Stomp | Hostile | Giant |
| MON_0068 | Dune Thunder Stag Alpha | Elemental | 2.28 | Gallop | Hostile | Large |
| MON_0069 | Shadow Ash Hyena Alpha | Pack Hunter | 1.07 | Sprint | Hostile | Small |
| MON_0070 | Basalt Magma Hound Alpha | Striker | 1.68 | Run | Hostile | Medium |
| MON_0071 | Cinder Shard Lynx Alpha | Skirmisher | 1.19 | Pounce | Hostile | Medium |
| MON_0072 | Ember Quartz Rhino Alpha | Tank | 1.91 | Charge | Hostile | Large |
| MON_0073 | Dune Dire Wolf Alpha | Pack Hunter | 1.59 | Run | Hostile | Medium |
| MON_0074 | Shadow Rock Golem Alpha | Tank | 3.66 | Heavy Walk | Hostile | Large |
| MON_0075 | Basalt Forest Treant Alpha | Bruiser | 4.38 | Heavy Walk | Hostile | Giant |
| MON_0076 | Cinder Cavern Troll Alpha | Bruiser | 3.25 | Walk | Hostile | Large |
| MON_0077 | Ember Crystal Beast Alpha | Charger | 2.31 | Run | Hostile | Large |
| MON_0078 | Elderwood Lava Brute Alpha | Juggernaut | 3.45 | Heavy Walk | Hostile | Large |
| MON_0079 | Ironclad Sandstalker Hound Alpha | Skirmisher | 1.31 | Sprint | Hostile | Medium |
| MON_0080 | Timber Glacier Yeti Alpha | Bruiser | 3.67 | Heavy Walk | Hostile | Large |
| MON_0081 | Crystal Obsidian Boar Alpha | Charger | 1.57 | Charge | Hostile | Medium |
| MON_0082 | Rift Ruin Sentinel Alpha | Guardian | 3.24 | March | Hostile | Large |
| MON_0083 | Frostbite Alpha Bear Alpha | Tank | 2.58 | Walk/Charge | Hostile | Large |
| MON_0084 | Gilded Spined Drakehound Alpha | Striker | 1.56 | Sprint | Hostile | Medium |
| MON_0085 | Sunflare Bone Ravager Alpha | Assassin | 1.96 | Sprint | Hostile | Medium |
| MON_0086 | Mire Swamp Behemoth Alpha | Tank | 3.68 | Heavy Walk | Hostile | Giant |
| MON_0087 | Sandstorm Iron Colossus Alpha | Boss | 5.44 | Stomp | Hostile | Giant |
| MON_0088 | Obsidian Saber Stalker Alpha | Assassin | 1.46 | Pounce | Hostile | Medium |
| MON_0089 | Blight Horned Minotaur Alpha | Bruiser | 2.67 | Charge | Hostile | Large |
| MON_0090 | Mossback Dune Basilisk Alpha | Ambush | 2.02 | Slither/Run | Hostile | Large |
| MON_0091 | Dune Feral Gargantuan Alpha | Boss | 4.19 | Stomp | Hostile | Giant |
| MON_0092 | Shadow Thunder Stag Alpha | Elemental | 2.66 | Gallop | Hostile | Large |
| MON_0093 | Basalt Ash Hyena Alpha | Pack Hunter | 1.28 | Sprint | Hostile | Small |
| MON_0094 | Cinder Magma Hound Alpha | Striker | 1.37 | Run | Hostile | Medium |
| MON_0095 | Ember Shard Lynx Alpha | Skirmisher | 1.4 | Pounce | Hostile | Medium |
| MON_0096 | Elderwood Quartz Rhino Alpha | Tank | 2.53 | Charge | Hostile | Large |
| MON_0097 | Shadow Dire Wolf Elder | Pack Hunter | 1.45 | Run | Hostile | Medium |
| MON_0098 | Basalt Rock Golem Elder | Tank | 3.49 | Heavy Walk | Hostile | Large |
| MON_0099 | Cinder Forest Treant Elder | Bruiser | 5.63 | Heavy Walk | Hostile | Giant |
| MON_0100 | Ember Cavern Troll Elder | Bruiser | 3.52 | Walk | Hostile | Large |
| MON_0101 | Elderwood Crystal Beast Elder | Charger | 2.36 | Run | Hostile | Large |
| MON_0102 | Ironclad Lava Brute Elder | Juggernaut | 4.05 | Heavy Walk | Hostile | Large |
| MON_0103 | Timber Sandstalker Hound Elder | Skirmisher | 1.35 | Sprint | Hostile | Medium |
| MON_0104 | Crystal Glacier Yeti Elder | Bruiser | 3.44 | Heavy Walk | Hostile | Large |
| MON_0105 | Rift Obsidian Boar Elder | Charger | 1.61 | Charge | Hostile | Medium |
| MON_0106 | Frostbite Ruin Sentinel Elder | Guardian | 3.25 | March | Hostile | Large |
| MON_0107 | Gilded Alpha Bear Elder | Tank | 2.06 | Walk/Charge | Hostile | Large |
| MON_0108 | Sunflare Spined Drakehound Elder | Striker | 1.7 | Sprint | Hostile | Medium |
| MON_0109 | Mire Bone Ravager Elder | Assassin | 1.75 | Sprint | Hostile | Medium |
| MON_0110 | Sandstorm Swamp Behemoth Elder | Tank | 4.22 | Heavy Walk | Hostile | Giant |
| MON_0111 | Obsidian Iron Colossus Elder | Boss | 5.87 | Stomp | Hostile | Giant |
| MON_0112 | Blight Saber Stalker Elder | Assassin | 1.94 | Pounce | Hostile | Medium |
| MON_0113 | Mossback Horned Minotaur Elder | Bruiser | 3.16 | Charge | Hostile | Large |
| MON_0114 | Dune Dune Basilisk Elder | Ambush | 1.69 | Slither/Run | Hostile | Large |
| MON_0115 | Shadow Feral Gargantuan Elder | Boss | 4.41 | Stomp | Hostile | Giant |
| MON_0116 | Basalt Thunder Stag Elder | Elemental | 2.69 | Gallop | Hostile | Large |
| MON_0117 | Cinder Ash Hyena Elder | Pack Hunter | 1.22 | Sprint | Hostile | Small |
| MON_0118 | Ember Magma Hound Elder | Striker | 1.69 | Run | Hostile | Medium |
| MON_0119 | Elderwood Shard Lynx Elder | Skirmisher | 1.43 | Pounce | Hostile | Medium |
| MON_0120 | Ironclad Quartz Rhino Elder | Tank | 2.67 | Charge | Hostile | Large |

**Insect**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| MON_0121 | Elderwood Armored Beetle | Tank | 0.86 | Crawl | Hostile | Small |
| MON_0122 | Rift Razor Mantis | Assassin | 1.85 | Skitter/Leap | Hostile | Medium |
| MON_0123 | Crystal Dread Scorpion | Ambush | 1.47 | Skitter | Hostile | Medium |
| MON_0124 | Timber Giant Wasp | Skirmisher | 0.97 | Buzz/Fly | Hostile | Small |
| MON_0125 | Sandstorm Crystal Spider | Ambush | 1.37 | Skitter | Hostile | Medium |
| MON_0126 | Mire Titan Stag Beetle | Bruiser | 1.83 | Heavy Crawl | Hostile | Large |
| MON_0127 | Sunflare Glow Moth | Support | 1.51 | Flutter | Territorial | Medium |
| MON_0128 | Shadow Venom Dragonfly | Striker | 1.27 | Dart/Fly | Hostile | Medium |
| MON_0129 | Dune Locust Raider | Swarm | 0.86 | Hop/Fly | Hostile | Small |
| MON_0130 | Mossback Abyssal Centipede | Striker | 1.16 | Slither/Crawl | Hostile | Large |
| MON_0131 | Blight Hive Queen | Boss | 2.23 | Hover/Fly | Hostile | Large |
| MON_0132 | Elderwood Lantern Firefly | Scout | 0.79 | Hover/Fly | Territorial | Tiny |
| MON_0133 | Rift Carapace Ant | Swarm | 0.93 | Crawl | Hostile | Small |
| MON_0134 | Crystal Silk Weaver | Controller | 1.66 | Skitter | Hostile | Large |
| MON_0135 | Timber Amber Cicada | Scout | 0.87 | Fly/Glide | Territorial | Small |
| MON_0136 | Sandstorm Iron Scarab | Tank | 1.11 | Crawl/Fly | Hostile | Medium |
| MON_0137 | Crystal Armored Beetle | Tank | 0.95 | Crawl | Hostile | Small |
| MON_0138 | Timber Razor Mantis | Assassin | 1.68 | Skitter/Leap | Hostile | Medium |
| MON_0139 | Sandstorm Dread Scorpion | Ambush | 1.28 | Skitter | Hostile | Medium |
| MON_0140 | Mire Giant Wasp | Skirmisher | 1.17 | Buzz/Fly | Hostile | Small |
| MON_0141 | Sunflare Crystal Spider | Ambush | 1.34 | Skitter | Hostile | Medium |
| MON_0142 | Shadow Titan Stag Beetle | Bruiser | 2.13 | Heavy Crawl | Hostile | Large |
| MON_0143 | Dune Glow Moth | Support | 1.41 | Flutter | Territorial | Medium |
| MON_0144 | Mossback Venom Dragonfly | Striker | 1.5 | Dart/Fly | Hostile | Medium |
| MON_0145 | Blight Locust Raider | Swarm | 0.93 | Hop/Fly | Hostile | Small |
| MON_0146 | Elderwood Abyssal Centipede | Striker | 1.31 | Slither/Crawl | Hostile | Large |
| MON_0147 | Rift Hive Queen | Boss | 2.49 | Hover/Fly | Hostile | Large |
| MON_0148 | Crystal Lantern Firefly | Scout | 0.83 | Hover/Fly | Territorial | Tiny |
| MON_0149 | Timber Carapace Ant | Swarm | 0.79 | Crawl | Hostile | Small |
| MON_0150 | Sandstorm Silk Weaver | Controller | 1.89 | Skitter | Hostile | Large |
| MON_0151 | Mire Amber Cicada | Scout | 1.11 | Fly/Glide | Territorial | Small |
| MON_0152 | Sunflare Iron Scarab | Tank | 1.07 | Crawl/Fly | Hostile | Medium |
| MON_0153 | Sandstorm Armored Beetle Alpha | Tank | 1.19 | Crawl | Hostile | Small |
| MON_0154 | Mire Razor Mantis Alpha | Assassin | 1.99 | Skitter/Leap | Hostile | Medium |
| MON_0155 | Sunflare Dread Scorpion Alpha | Ambush | 1.32 | Skitter | Hostile | Medium |
| MON_0156 | Shadow Giant Wasp Alpha | Skirmisher | 1.14 | Buzz/Fly | Hostile | Small |
| MON_0157 | Dune Crystal Spider Alpha | Ambush | 1.23 | Skitter | Hostile | Medium |
| MON_0158 | Mossback Titan Stag Beetle Alpha | Bruiser | 2.4 | Heavy Crawl | Hostile | Large |
| MON_0159 | Blight Glow Moth Alpha | Support | 1.43 | Flutter | Territorial | Medium |
| MON_0160 | Elderwood Venom Dragonfly Alpha | Striker | 1.47 | Dart/Fly | Hostile | Medium |
| MON_0161 | Rift Locust Raider Alpha | Swarm | 1.04 | Hop/Fly | Hostile | Small |
| MON_0162 | Crystal Abyssal Centipede Alpha | Striker | 1.25 | Slither/Crawl | Hostile | Large |
| MON_0163 | Timber Hive Queen Alpha | Boss | 2.2 | Hover/Fly | Hostile | Large |
| MON_0164 | Sandstorm Lantern Firefly Alpha | Scout | 0.77 | Hover/Fly | Territorial | Tiny |
| MON_0165 | Mire Carapace Ant Alpha | Swarm | 0.93 | Crawl | Hostile | Small |
| MON_0166 | Sunflare Silk Weaver Alpha | Controller | 1.61 | Skitter | Hostile | Large |
| MON_0167 | Shadow Amber Cicada Alpha | Scout | 1.17 | Fly/Glide | Territorial | Small |
| MON_0168 | Dune Iron Scarab Alpha | Tank | 1.26 | Crawl/Fly | Hostile | Medium |
| MON_0169 | Sunflare Armored Beetle Alpha | Tank | 1.01 | Crawl | Hostile | Small |
| MON_0170 | Shadow Razor Mantis Alpha | Assassin | 1.69 | Skitter/Leap | Hostile | Medium |
| MON_0171 | Dune Dread Scorpion Alpha | Ambush | 1.34 | Skitter | Hostile | Medium |
| MON_0172 | Mossback Giant Wasp Alpha | Skirmisher | 1.13 | Buzz/Fly | Hostile | Small |
| MON_0173 | Blight Crystal Spider Alpha | Ambush | 1.45 | Skitter | Hostile | Medium |
| MON_0174 | Elderwood Titan Stag Beetle Alpha | Bruiser | 2.41 | Heavy Crawl | Hostile | Large |
| MON_0175 | Rift Glow Moth Alpha | Support | 1.44 | Flutter | Territorial | Medium |
| MON_0176 | Crystal Venom Dragonfly Alpha | Striker | 1.75 | Dart/Fly | Hostile | Medium |
| MON_0177 | Timber Locust Raider Alpha | Swarm | 0.89 | Hop/Fly | Hostile | Small |
| MON_0178 | Sandstorm Abyssal Centipede Alpha | Striker | 1.39 | Slither/Crawl | Hostile | Large |
| MON_0179 | Mire Hive Queen Alpha | Boss | 2.59 | Hover/Fly | Hostile | Large |
| MON_0180 | Sunflare Lantern Firefly Alpha | Scout | 0.71 | Hover/Fly | Territorial | Tiny |
| MON_0181 | Shadow Carapace Ant Alpha | Swarm | 1.02 | Crawl | Hostile | Small |
| MON_0182 | Dune Silk Weaver Alpha | Controller | 2.14 | Skitter | Hostile | Large |
| MON_0183 | Mossback Amber Cicada Alpha | Scout | 0.93 | Fly/Glide | Territorial | Small |
| MON_0184 | Blight Iron Scarab Alpha | Tank | 1.46 | Crawl/Fly | Hostile | Medium |
| MON_0185 | Dune Armored Beetle Elder | Tank | 1.23 | Crawl | Hostile | Small |
| MON_0186 | Mossback Razor Mantis Elder | Assassin | 2.19 | Skitter/Leap | Hostile | Medium |
| MON_0187 | Blight Dread Scorpion Elder | Ambush | 1.74 | Skitter | Hostile | Medium |
| MON_0188 | Elderwood Giant Wasp Elder | Skirmisher | 1.26 | Buzz/Fly | Hostile | Small |
| MON_0189 | Rift Crystal Spider Elder | Ambush | 1.61 | Skitter | Hostile | Medium |
| MON_0190 | Crystal Titan Stag Beetle Elder | Bruiser | 2.5 | Heavy Crawl | Hostile | Large |
| MON_0191 | Timber Glow Moth Elder | Support | 1.46 | Flutter | Territorial | Medium |
| MON_0192 | Sandstorm Venom Dragonfly Elder | Striker | 1.79 | Dart/Fly | Hostile | Medium |
| MON_0193 | Mire Locust Raider Elder | Swarm | 0.93 | Hop/Fly | Hostile | Small |
| MON_0194 | Sunflare Abyssal Centipede Elder | Striker | 1.41 | Slither/Crawl | Hostile | Large |
| MON_0195 | Shadow Hive Queen Elder | Boss | 2.87 | Hover/Fly | Hostile | Large |
| MON_0196 | Dune Lantern Firefly Elder | Scout | 0.85 | Hover/Fly | Territorial | Tiny |
| MON_0197 | Mossback Carapace Ant Elder | Swarm | 1.1 | Crawl | Hostile | Small |
| MON_0198 | Blight Silk Weaver Elder | Controller | 2.19 | Skitter | Hostile | Large |
| MON_0199 | Elderwood Amber Cicada Elder | Scout | 1.23 | Fly/Glide | Territorial | Small |
| MON_0200 | Rift Iron Scarab Elder | Tank | 1.35 | Crawl/Fly | Hostile | Medium |

**Flying**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| MON_0201 | Obsidian Wyvern | Boss | 3.99 | Fly | Hostile | Giant |
| MON_0202 | Ember Sky Dragon | Apex Boss | 5.4 | Fly | Hostile | Giant |
| MON_0203 | Gilded Ash Drake | Striker | 2.85 | Fly | Hostile | Large |
| MON_0204 | Cinder Storm Griffin | Bruiser | 2.22 | Fly/Walk | Hostile | Large |
| MON_0205 | Frostbite Frost Bat | Swarm | 1.24 | Fly | Hostile | Small |
| MON_0206 | Basalt Phoenix | Elemental | 2.87 | Fly | Hostile | Large |
| MON_0207 | Ironclad Stone Gargoyle | Guardian | 2.37 | Fly/Perch | Hostile | Medium |
| MON_0208 | Storm Tempest Hawk | Scout | 1.98 | Soar | Territorial | Medium |
| MON_0209 | Aether Harpy Stalker | Skirmisher | 2.13 | Fly | Hostile | Medium |
| MON_0210 | Obsidian Manta Skyray | Support | 2.8 | Glide | Territorial | Large |
| MON_0211 | Ember Blood Raven | Pack Hunter | 0.92 | Fly | Hostile | Small |
| MON_0212 | Gilded Thunder Roc | Boss | 4.61 | Soar | Hostile | Giant |
| MON_0213 | Cinder Nightwing Terror | Assassin | 2.48 | Fly | Hostile | Large |
| MON_0214 | Frostbite Cinder Valkyrie | Striker | 2.16 | Hover/Fly | Hostile | Medium |
| MON_0215 | Basalt Cloud Serpent | Elemental | 3.11 | Undulate/Fly | Hostile | Giant |
| MON_0216 | Ironclad Aether Owl | Controller | 1.52 | Glide | Hostile | Medium |
| MON_0217 | Storm Iron Condor | Striker | 2.59 | Soar | Hostile | Large |
| MON_0218 | Aether Siren Gull | Support | 1.72 | Fly | Territorial | Small |
| MON_0219 | Obsidian Dread Mothra | Boss | 3.18 | Flutter | Hostile | Large |
| MON_0220 | Ember Spire Demon | Juggernaut | 3.04 | Fly | Hostile | Large |
| MON_0221 | Ironclad Wyvern | Boss | 3.71 | Fly | Hostile | Giant |
| MON_0222 | Storm Sky Dragon | Apex Boss | 5.04 | Fly | Hostile | Giant |
| MON_0223 | Aether Ash Drake | Striker | 3.07 | Fly | Hostile | Large |
| MON_0224 | Obsidian Storm Griffin | Bruiser | 2.8 | Fly/Walk | Hostile | Large |
| MON_0225 | Ember Frost Bat | Swarm | 1.07 | Fly | Hostile | Small |
| MON_0226 | Gilded Phoenix | Elemental | 2.99 | Fly | Hostile | Large |
| MON_0227 | Cinder Stone Gargoyle | Guardian | 2.45 | Fly/Perch | Hostile | Medium |
| MON_0228 | Frostbite Tempest Hawk | Scout | 1.61 | Soar | Territorial | Medium |
| MON_0229 | Basalt Harpy Stalker | Skirmisher | 1.88 | Fly | Hostile | Medium |
| MON_0230 | Ironclad Manta Skyray | Support | 2.27 | Glide | Territorial | Large |
| MON_0231 | Storm Blood Raven | Pack Hunter | 1.12 | Fly | Hostile | Small |
| MON_0232 | Aether Thunder Roc | Boss | 3.87 | Soar | Hostile | Giant |
| MON_0233 | Obsidian Nightwing Terror | Assassin | 2.74 | Fly | Hostile | Large |
| MON_0234 | Ember Cinder Valkyrie | Striker | 2.02 | Hover/Fly | Hostile | Medium |
| MON_0235 | Gilded Cloud Serpent | Elemental | 3.21 | Undulate/Fly | Hostile | Giant |
| MON_0236 | Cinder Aether Owl | Controller | 2 | Glide | Hostile | Medium |
| MON_0237 | Frostbite Iron Condor | Striker | 2.82 | Soar | Hostile | Large |
| MON_0238 | Basalt Siren Gull | Support | 1.41 | Fly | Territorial | Small |
| MON_0239 | Ironclad Dread Mothra | Boss | 2.6 | Flutter | Hostile | Large |
| MON_0240 | Storm Spire Demon | Juggernaut | 3.18 | Fly | Hostile | Large |
| MON_0241 | Cinder Wyvern Alpha | Boss | 4.38 | Fly | Hostile | Giant |
| MON_0242 | Frostbite Sky Dragon Alpha | Apex Boss | 4.57 | Fly | Hostile | Giant |
| MON_0243 | Basalt Ash Drake Alpha | Striker | 3.29 | Fly | Hostile | Large |
| MON_0244 | Ironclad Storm Griffin Alpha | Bruiser | 3.11 | Fly/Walk | Hostile | Large |
| MON_0245 | Storm Frost Bat Alpha | Swarm | 1.26 | Fly | Hostile | Small |
| MON_0246 | Aether Phoenix Alpha | Elemental | 3.33 | Fly | Hostile | Large |
| MON_0247 | Obsidian Stone Gargoyle Alpha | Guardian | 2.19 | Fly/Perch | Hostile | Medium |
| MON_0248 | Ember Tempest Hawk Alpha | Scout | 1.66 | Soar | Territorial | Medium |
| MON_0249 | Gilded Harpy Stalker Alpha | Skirmisher | 2.45 | Fly | Hostile | Medium |
| MON_0250 | Cinder Manta Skyray Alpha | Support | 3.03 | Glide | Territorial | Large |
| MON_0251 | Frostbite Blood Raven Alpha | Pack Hunter | 1.02 | Fly | Hostile | Small |
| MON_0252 | Basalt Thunder Roc Alpha | Boss | 4.64 | Soar | Hostile | Giant |
| MON_0253 | Ironclad Nightwing Terror Alpha | Assassin | 3.03 | Fly | Hostile | Large |
| MON_0254 | Storm Cinder Valkyrie Alpha | Striker | 2.5 | Hover/Fly | Hostile | Medium |
| MON_0255 | Aether Cloud Serpent Alpha | Elemental | 3.6 | Undulate/Fly | Hostile | Giant |
| MON_0256 | Obsidian Aether Owl Alpha | Controller | 1.65 | Glide | Hostile | Medium |
| MON_0257 | Ember Iron Condor Alpha | Striker | 2.62 | Soar | Hostile | Large |
| MON_0258 | Gilded Siren Gull Alpha | Support | 1.66 | Fly | Territorial | Small |
| MON_0259 | Cinder Dread Mothra Alpha | Boss | 2.96 | Flutter | Hostile | Large |
| MON_0260 | Frostbite Spire Demon Alpha | Juggernaut | 2.63 | Fly | Hostile | Large |
| MON_0261 | Obsidian Wyvern Alpha | Boss | 3.61 | Fly | Hostile | Giant |
| MON_0262 | Ember Sky Dragon Alpha | Apex Boss | 5.1 | Fly | Hostile | Giant |
| MON_0263 | Gilded Ash Drake Alpha | Striker | 3.69 | Fly | Hostile | Large |
| MON_0264 | Cinder Storm Griffin Alpha | Bruiser | 2.59 | Fly/Walk | Hostile | Large |
| MON_0265 | Frostbite Frost Bat Alpha | Swarm | 1.35 | Fly | Hostile | Small |
| MON_0266 | Basalt Phoenix Alpha | Elemental | 2.72 | Fly | Hostile | Large |
| MON_0267 | Ironclad Stone Gargoyle Alpha | Guardian | 2.44 | Fly/Perch | Hostile | Medium |
| MON_0268 | Storm Tempest Hawk Alpha | Scout | 1.76 | Soar | Territorial | Medium |
| MON_0269 | Aether Harpy Stalker Alpha | Skirmisher | 1.82 | Fly | Hostile | Medium |
| MON_0270 | Obsidian Manta Skyray Alpha | Support | 2.34 | Glide | Territorial | Large |
| MON_0271 | Ember Blood Raven Alpha | Pack Hunter | 1.23 | Fly | Hostile | Small |
| MON_0272 | Gilded Thunder Roc Alpha | Boss | 3.71 | Soar | Hostile | Giant |
| MON_0273 | Cinder Nightwing Terror Alpha | Assassin | 2.27 | Fly | Hostile | Large |
| MON_0274 | Frostbite Cinder Valkyrie Alpha | Striker | 2.18 | Hover/Fly | Hostile | Medium |
| MON_0275 | Basalt Cloud Serpent Alpha | Elemental | 4.48 | Undulate/Fly | Hostile | Giant |
| MON_0276 | Ironclad Aether Owl Alpha | Controller | 1.92 | Glide | Hostile | Medium |
| MON_0277 | Storm Iron Condor Alpha | Striker | 2.7 | Soar | Hostile | Large |
| MON_0278 | Aether Siren Gull Alpha | Support | 1.38 | Fly | Territorial | Small |
| MON_0279 | Obsidian Dread Mothra Alpha | Boss | 2.85 | Flutter | Hostile | Large |
| MON_0280 | Ember Spire Demon Alpha | Juggernaut | 3.12 | Fly | Hostile | Large |
| MON_0281 | Ironclad Wyvern Elder | Boss | 3.87 | Fly | Hostile | Giant |
| MON_0282 | Storm Sky Dragon Elder | Apex Boss | 5.52 | Fly | Hostile | Giant |
| MON_0283 | Aether Ash Drake Elder | Striker | 3.76 | Fly | Hostile | Large |
| MON_0284 | Obsidian Storm Griffin Elder | Bruiser | 2.57 | Fly/Walk | Hostile | Large |
| MON_0285 | Ember Frost Bat Elder | Swarm | 1.2 | Fly | Hostile | Small |
| MON_0286 | Gilded Phoenix Elder | Elemental | 3.33 | Fly | Hostile | Large |
| MON_0287 | Cinder Stone Gargoyle Elder | Guardian | 2.16 | Fly/Perch | Hostile | Medium |
| MON_0288 | Frostbite Tempest Hawk Elder | Scout | 1.69 | Soar | Territorial | Medium |
| MON_0289 | Basalt Harpy Stalker Elder | Skirmisher | 2.28 | Fly | Hostile | Medium |
| MON_0290 | Ironclad Manta Skyray Elder | Support | 3.23 | Glide | Territorial | Large |
| MON_0291 | Storm Blood Raven Elder | Pack Hunter | 1.1 | Fly | Hostile | Small |
| MON_0292 | Aether Thunder Roc Elder | Boss | 4.27 | Soar | Hostile | Giant |
| MON_0293 | Obsidian Nightwing Terror Elder | Assassin | 3.19 | Fly | Hostile | Large |
| MON_0294 | Ember Cinder Valkyrie Elder | Striker | 2.75 | Hover/Fly | Hostile | Medium |
| MON_0295 | Gilded Cloud Serpent Elder | Elemental | 4.72 | Undulate/Fly | Hostile | Giant |
| MON_0296 | Cinder Aether Owl Elder | Controller | 2.21 | Glide | Hostile | Medium |
| MON_0297 | Frostbite Iron Condor Elder | Striker | 3.07 | Soar | Hostile | Large |
| MON_0298 | Basalt Siren Gull Elder | Support | 1.94 | Fly | Territorial | Small |
| MON_0299 | Ironclad Dread Mothra Elder | Boss | 4.02 | Flutter | Hostile | Large |
| MON_0300 | Storm Spire Demon Elder | Juggernaut | 2.91 | Fly | Hostile | Large |

**Aquatic**

| id | name | role | h | move | temper | size |
|---|---|---|---|---|---|---|
| MON_0301 | Abyssal Sea Serpent | Boss | 3.41 | Swim | Hostile | Giant |
| MON_0302 | Glacier Megalodon | Apex Predator | 3.52 | Swim | Hostile | Giant |
| MON_0303 | Trench Reef Shark | Striker | 2.59 | Swim | Hostile | Large |
| MON_0304 | Coral Kraken Spawn | Controller | 2.81 | Swim | Hostile | Large |
| MON_0305 | Tidecaller Abyssal Angler | Ambush | 1.93 | Swim | Hostile | Medium |
| MON_0306 | Abyssal Trench Crab | Tank | 1.87 | Walk/Swim | Hostile | Large |
| MON_0307 | Glacier Jellyfish Colossus | Controller | 3.87 | Drift/Swim | Hostile | Giant |
| MON_0308 | Trench Electric Eel | Striker | 1.28 | Swim | Hostile | Medium |
| MON_0309 | Coral Siren Ray | Skirmisher | 2.2 | Glide/Swim | Hostile | Large |
| MON_0310 | Tidecaller Coral Leviathan | Boss | 4.24 | Swim | Hostile | Giant |
| MON_0311 | Abyssal Spined Puffer | Tank | 1.06 | Swim | Hostile | Small |
| MON_0312 | Glacier Armored Nautilus | Support | 1.57 | Jet/Swim | Territorial | Medium |
| MON_0313 | Trench Void Squid | Assassin | 3.02 | Jet/Swim | Hostile | Large |
| MON_0314 | Coral Riptide Barracuda | Striker | 1.41 | Dart/Swim | Hostile | Medium |
| MON_0315 | Tidecaller Fjord Orca | Pack Hunter | 3.32 | Swim | Hostile | Giant |
| MON_0316 | Abyssal Depths Lobster | Bruiser | 1.67 | Walk/Swim | Hostile | Large |
| MON_0317 | Glacier Biolume Medusa | Support | 2 | Drift/Swim | Territorial | Medium |
| MON_0318 | Trench Bone Sawfish | Bruiser | 1.95 | Swim | Hostile | Large |
| MON_0319 | Coral Barnacle Turtle | Tank | 2.95 | Swim/Crawl | Hostile | Giant |
| MON_0320 | Tidecaller Kelp Horror | Ambush | 3.47 | Swim | Hostile | Giant |
| MON_0321 | Coral Sea Serpent | Boss | 3.62 | Swim | Hostile | Giant |
| MON_0322 | Tidecaller Megalodon | Apex Predator | 3.25 | Swim | Hostile | Giant |
| MON_0323 | Abyssal Reef Shark | Striker | 2.72 | Swim | Hostile | Large |
| MON_0324 | Glacier Kraken Spawn | Controller | 2.66 | Swim | Hostile | Large |
| MON_0325 | Trench Abyssal Angler | Ambush | 2.06 | Swim | Hostile | Medium |
| MON_0326 | Coral Trench Crab | Tank | 2.02 | Walk/Swim | Hostile | Large |
| MON_0327 | Tidecaller Jellyfish Colossus | Controller | 4.16 | Drift/Swim | Hostile | Giant |
| MON_0328 | Abyssal Electric Eel | Striker | 1.26 | Swim | Hostile | Medium |
| MON_0329 | Glacier Siren Ray | Skirmisher | 2 | Glide/Swim | Hostile | Large |
| MON_0330 | Trench Coral Leviathan | Boss | 4.57 | Swim | Hostile | Giant |
| MON_0331 | Coral Spined Puffer | Tank | 1.12 | Swim | Hostile | Small |
| MON_0332 | Tidecaller Armored Nautilus | Support | 1.84 | Jet/Swim | Territorial | Medium |
| MON_0333 | Abyssal Void Squid | Assassin | 2.53 | Jet/Swim | Hostile | Large |
| MON_0334 | Glacier Riptide Barracuda | Striker | 1.07 | Dart/Swim | Hostile | Medium |
| MON_0335 | Trench Fjord Orca | Pack Hunter | 2.86 | Swim | Hostile | Giant |
| MON_0336 | Coral Depths Lobster | Bruiser | 1.61 | Walk/Swim | Hostile | Large |
| MON_0337 | Tidecaller Biolume Medusa | Support | 1.79 | Drift/Swim | Territorial | Medium |
| MON_0338 | Abyssal Bone Sawfish | Bruiser | 2.32 | Swim | Hostile | Large |
| MON_0339 | Glacier Barnacle Turtle | Tank | 2.39 | Swim/Crawl | Hostile | Giant |
| MON_0340 | Trench Kelp Horror | Ambush | 3.78 | Swim | Hostile | Giant |
| MON_0341 | Glacier Sea Serpent Alpha | Boss | 3.32 | Swim | Hostile | Giant |
| MON_0342 | Trench Megalodon Alpha | Apex Predator | 3.51 | Swim | Hostile | Giant |
| MON_0343 | Coral Reef Shark Alpha | Striker | 2.28 | Swim | Hostile | Large |
| MON_0344 | Tidecaller Kraken Spawn Alpha | Controller | 2.91 | Swim | Hostile | Large |
| MON_0345 | Abyssal Abyssal Angler Alpha | Ambush | 1.67 | Swim | Hostile | Medium |
| MON_0346 | Glacier Trench Crab Alpha | Tank | 2.25 | Walk/Swim | Hostile | Large |
| MON_0347 | Trench Jellyfish Colossus Alpha | Controller | 3.91 | Drift/Swim | Hostile | Giant |
| MON_0348 | Coral Electric Eel Alpha | Striker | 1.56 | Swim | Hostile | Medium |
| MON_0349 | Tidecaller Siren Ray Alpha | Skirmisher | 2.04 | Glide/Swim | Hostile | Large |
| MON_0350 | Abyssal Coral Leviathan Alpha | Boss | 5.01 | Swim | Hostile | Giant |
| MON_0351 | Glacier Spined Puffer Alpha | Tank | 1.42 | Swim | Hostile | Small |
| MON_0352 | Trench Armored Nautilus Alpha | Support | 1.99 | Jet/Swim | Territorial | Medium |
| MON_0353 | Coral Void Squid Alpha | Assassin | 3.29 | Jet/Swim | Hostile | Large |
| MON_0354 | Tidecaller Riptide Barracuda Alpha | Striker | 1.57 | Dart/Swim | Hostile | Medium |
| MON_0355 | Abyssal Fjord Orca Alpha | Pack Hunter | 3.11 | Swim | Hostile | Giant |
| MON_0356 | Glacier Depths Lobster Alpha | Bruiser | 1.91 | Walk/Swim | Hostile | Large |
| MON_0357 | Trench Biolume Medusa Alpha | Support | 1.81 | Drift/Swim | Territorial | Medium |
| MON_0358 | Coral Bone Sawfish Alpha | Bruiser | 2.17 | Swim | Hostile | Large |
| MON_0359 | Tidecaller Barnacle Turtle Alpha | Tank | 3.03 | Swim/Crawl | Hostile | Giant |
| MON_0360 | Abyssal Kelp Horror Alpha | Ambush | 3.77 | Swim | Hostile | Giant |
| MON_0361 | Tidecaller Sea Serpent Alpha | Boss | 3.24 | Swim | Hostile | Giant |
| MON_0362 | Abyssal Megalodon Alpha | Apex Predator | 4.03 | Swim | Hostile | Giant |
| MON_0363 | Glacier Reef Shark Alpha | Striker | 2.44 | Swim | Hostile | Large |
| MON_0364 | Trench Kraken Spawn Alpha | Controller | 2.79 | Swim | Hostile | Large |
| MON_0365 | Coral Abyssal Angler Alpha | Ambush | 2.26 | Swim | Hostile | Medium |
| MON_0366 | Tidecaller Trench Crab Alpha | Tank | 1.76 | Walk/Swim | Hostile | Large |
| MON_0367 | Abyssal Jellyfish Colossus Alpha | Controller | 3.9 | Drift/Swim | Hostile | Giant |
| MON_0368 | Glacier Electric Eel Alpha | Striker | 1.33 | Swim | Hostile | Medium |
| MON_0369 | Trench Siren Ray Alpha | Skirmisher | 2.1 | Glide/Swim | Hostile | Large |
| MON_0370 | Coral Coral Leviathan Alpha | Boss | 5.32 | Swim | Hostile | Giant |
| MON_0371 | Tidecaller Spined Puffer Alpha | Tank | 1.2 | Swim | Hostile | Small |
| MON_0372 | Abyssal Armored Nautilus Alpha | Support | 1.59 | Jet/Swim | Territorial | Medium |
| MON_0373 | Glacier Void Squid Alpha | Assassin | 3.32 | Jet/Swim | Hostile | Large |
| MON_0374 | Trench Riptide Barracuda Alpha | Striker | 1.6 | Dart/Swim | Hostile | Medium |
| MON_0375 | Coral Fjord Orca Alpha | Pack Hunter | 3.81 | Swim | Hostile | Giant |
| MON_0376 | Tidecaller Depths Lobster Alpha | Bruiser | 1.59 | Walk/Swim | Hostile | Large |
| MON_0377 | Abyssal Biolume Medusa Alpha | Support | 1.98 | Drift/Swim | Territorial | Medium |
| MON_0378 | Glacier Bone Sawfish Alpha | Bruiser | 2.56 | Swim | Hostile | Large |
| MON_0379 | Trench Barnacle Turtle Alpha | Tank | 3.45 | Swim/Crawl | Hostile | Giant |
| MON_0380 | Coral Kelp Horror Alpha | Ambush | 3.68 | Swim | Hostile | Giant |
| MON_0381 | Trench Sea Serpent Elder | Boss | 4.04 | Swim | Hostile | Giant |
| MON_0382 | Coral Megalodon Elder | Apex Predator | 4.5 | Swim | Hostile | Giant |
| MON_0383 | Tidecaller Reef Shark Elder | Striker | 2.76 | Swim | Hostile | Large |
| MON_0384 | Abyssal Kraken Spawn Elder | Controller | 2.99 | Swim | Hostile | Large |
| MON_0385 | Glacier Abyssal Angler Elder | Ambush | 2.28 | Swim | Hostile | Medium |
| MON_0386 | Trench Trench Crab Elder | Tank | 2.24 | Walk/Swim | Hostile | Large |
| MON_0387 | Coral Jellyfish Colossus Elder | Controller | 4.26 | Drift/Swim | Hostile | Giant |
| MON_0388 | Tidecaller Electric Eel Elder | Striker | 1.67 | Swim | Hostile | Medium |
| MON_0389 | Abyssal Siren Ray Elder | Skirmisher | 2.29 | Glide/Swim | Hostile | Large |
| MON_0390 | Glacier Coral Leviathan Elder | Boss | 5.07 | Swim | Hostile | Giant |
| MON_0391 | Trench Spined Puffer Elder | Tank | 1.53 | Swim | Hostile | Small |
| MON_0392 | Coral Armored Nautilus Elder | Support | 1.64 | Jet/Swim | Territorial | Medium |
| MON_0393 | Tidecaller Void Squid Elder | Assassin | 3.56 | Jet/Swim | Hostile | Large |
| MON_0394 | Abyssal Riptide Barracuda Elder | Striker | 1.46 | Dart/Swim | Hostile | Medium |
| MON_0395 | Glacier Fjord Orca Elder | Pack Hunter | 3.49 | Swim | Hostile | Giant |
| MON_0396 | Trench Depths Lobster Elder | Bruiser | 2.17 | Walk/Swim | Hostile | Large |
| MON_0397 | Coral Biolume Medusa Elder | Support | 2.65 | Drift/Swim | Territorial | Medium |
| MON_0398 | Tidecaller Bone Sawfish Elder | Bruiser | 2.25 | Swim | Hostile | Large |
| MON_0399 | Abyssal Barnacle Turtle Elder | Tank | 3.47 | Swim/Crawl | Hostile | Giant |
| MON_0400 | Glacier Kelp Horror Elder | Ambush | 4.52 | Swim | Hostile | Giant |

---

## PART 5 - FILE MAP
```
.github/workflows/build-android.yml
.github/workflows/build-ios.yml
.github/workflows/build-windows.yml
.github/workflows/deploy-pages.yml
desktop/main.cjs
desktop/preload.cjs
docs/COMPLETE_GAME_GUIDE.md
docs/GRAPHICS.md
docs/MOBILE.md
docs/PHASE0_AUDIT.md
docs/ROADMAP.md
docs/phase0-baseline.png
server/server.js
tools/blender/realism.py
tools/copy-vendor.js
tools/import-pack.js
tools/make-audio.js
tools/make-guide.js
tools/make-icon.cjs
tools/make-precache.js
tools/test-server.js
tools/test-sim.js
tools/test-world.js
web/js/abilities.js
web/js/anime.js
web/js/audio.js
web/js/boss.js
web/js/cave.js
web/js/combat.js
web/js/craft3d.js
web/js/creatures.js
web/js/crystals3d.js
web/js/dragons.js
web/js/env.js
web/js/gfx.js
web/js/interior.js
web/js/lakes.js
web/js/landmarks.js
web/js/legal.js
web/js/life.js
web/js/main.js
web/js/net.js
web/js/npc3d.js
web/js/pixelfx3d.js
web/js/player.js
web/js/proctex.js
web/js/quests.js
web/js/radial.js
web/js/realheroes.js
web/js/save.js
web/js/settle3d.js
web/js/spells.js
web/js/terrain.js
web/js/terrainfx.js
web/js/textures.js
web/js/touch.js
web/js/trees.js
web/js/ui.js
web/js/vegetation.js
web/js/water.js
web/js/weather.js
web/shared/constants.js
web/shared/layout.js
web/shared/sim.js
web/shared/state.js
web/shared/themes.js
web/shared/util.js
web/shared/worldgen.js
```
