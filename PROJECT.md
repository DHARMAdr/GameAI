# PROJECT.md - Crystal Realms (full history to latest change)
Hand this file to Claude when you want to continue. Every code file has beginner comments (why / how / how to improve).

## 1. What the owner (DHARMAdr) asked for
- Open-world crystal game, online or offline; multiplayer server with manual "add server" and in-app hosting steps.
- Borderless desktop app. Map 25x25 km shaped like Australia: caves, mountains, deserts, snow mountains, rainforest, lakes, waterfalls, volcano.
- Crystals by biome (nature/water/fire/ice/wind/earth). Merge 5 -> create trees/plants, water, fire/ice/snow/wind, or raise land/mountain/cave. Several shapes per element.
- 3D low-poly player (to be redone later with Rust/Blender for realism). Settings, profile, save/load (local storage), W/arrows + mouse 360 look. No stuck bugs. ~30 FPS target.
- 1800s villages, cities, tall buildings, ruins; shops everywhere (crystals -> coins; coins have future plans).
- Autonomous NPCs who work, gather, and improve towns without any outside AI service.
- Push finished project to https://github.com/DHARMAdr/GameAI (so it can be turned into an application).

## 2. Architecture
- `web/shared/*` deterministic code used by BOTH server (Node) and browser: util, constants, worldgen (World), layout (settlements), state (GameState), sim (NPC utility-AI).
- `web/js/*` browser client: main.js (Game loop), terrain (quadtree LOD), env (sky/day), water, settle3d, npc3d, vegetation, crystals3d, craft3d, cave, player, save, audio, net, ui, textures.
- `server/server.js` HTTP static + WebSocket game server (10 Hz, interest management, atomic saves).
- `desktop/` Electron frameless wrapper (app:// protocol, IPC to start/stop the server).
- `tools/` test-world, test-sim, test-server, copy-vendor (three.js copied to web/vendor so it works offline).
- World = seed (default 1337) -> everything regenerated; only player edits, collected crystals, placed objects and NPC-built buildings are saved.

## 3. Key design decisions
- Procedural canvas textures instead of Pinterest/Reddit images (not freely licensed). For real textures use CC0: ambientCG, Poly Haven.
- Caves are separate underground rooms (y=-600) entered by fade-teleport -> avoids stuck bugs.
- Online: server runs the sim and crystal arbitration; clients render snapshots. Offline: client runs the sim.
- Crystal prices nature 6, water 6, fire 9, ice 9, wind 12, earth 5; craft cost 5; start coins 25; respawn 900 s (tier-1 landmark crystals 1800 s, give 3).
- Camera yaw 0 looks toward -Z; models face local +Z.

## 4. Build history
1. Read skills repo (three.js, procedural-gen, utility-AI, save systems, performance). 2. World generator + tests. 3. Settlement layout + NPC sim + tests (growth, save round-trip). 4. Server + tests (single crystal winner, version check, full, leave). 5. Client renderers and UI. 6. main.js game loop; headless Chromium run: no console errors, screenshots of city/volcano/snow mountains OK. 7. Electron wrapper, README, HOSTING, this file. 8. Fixes: NPC leg instancing, save size (177 KB), server test used stale id, NaN guards (teleport, ambient audio), safer spawn in city plaza.

## 5. Verified / not verified
Verified: npm test (world, sim, server) passes; game boots in headless Chromium (software GL ~10-17 FPS, not representative), no errors on walking, teleporting, HUD, minimap.
NOT verified: real-GPU FPS (target 30+), Electron window (not run in the sandbox), multiplayer in two real browsers, long play sessions, crafting/shop/cave flows by hand (code written, only boot-tested), vegetation chunk cost profile.

## 6. Known issues / next steps
- Building windows render pure black by day; ground tint dark at dawn/dusk - tune env lighting.
- Player avatar not visible in the first screenshot (check third-person camera distance/avatar visibility).
- Profile vegetation chunk generation; move terrain/vegetation to Web Workers.
- Add auth + rate limits for public servers; WSS/TLS guide.
- Realistic art pass (Rust/Blender models, CC0 textures), more crystals/shapes, coin economy, quests.
- Electron packaging (electron-builder), icons, auto-update.

## 6b. Installer (added 2026-12-20)
- Owner does NOT want npm/terminal: ship a standalone Windows installer built on GitHub, like ShortsForge ("Build Windows app" workflow).
- `.github/workflows/build-windows.yml` (manual "Run workflow" or tag v*) runs tests, then electron-builder NSIS -> `Crystal-Realms-Setup-x.y.z.exe` (artifact; release on tags). Config is in package.json `build`; icon build/icon.png (tools/make-icon.cjs).
- Installed app includes the server; "Start server here" hosts from the app (world saved in the user's app-data folder).
- Quick Play button: pings saved servers (last used first); if one answers, joins it (other real players visible), else plays offline with NPC villagers. Offline needs no internet; online uses the internet/LAN.
- Installer not code-signed: Windows SmartScreen may warn ("More info" -> "Run anyway").

## 7. Commands
`npm install`, `npm run server`, `npm run desktop`, `npm test`, `node tools/copy-vendor.js`.
