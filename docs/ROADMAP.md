# Crystal Realms - master plan (from the owner's prompt collection, 2026-12-20)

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
