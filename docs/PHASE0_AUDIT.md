# Phase 0 - Audit and baseline (Realistic 3D Upgrade Blueprint)
Date: 2026-12-22. Project: Crystal Realms v0.5.0. Nothing was changed for this phase except this report and a baseline screenshot.

## 1. Confirmed engine and stack (verified in the files)
- Three.js **0.187.0** (vendored in `web/vendor/three`, ES modules, importmap), plain JavaScript, no bundler.
- Node 22 + `ws` multiplayer server (`server/server.js`), Electron 33 wrapper (`desktop/`), Capacitor 6 (Android/iOS), PWA service worker. 6,847 lines of code in `web/js`, `web/shared`, `server`.
- Physics/collision: own code (`player.js` ground height + `pushOut` against building footprints and trees); no physics engine.
- Audio: Web Audio API, **every sound is synthesized in code** (`audio.js`); there are no audio files.
- Assets: 1,200 GLB creatures from 3D-PACK (Blender-processed in v0.5.0). Textures are **painted by code** (`textures.js`). No HDRI, no image textures, no building/terrain/foliage models.

## 2. Current rendering (verified)
- Renderer: `WebGLRenderer({antialias:true})`, ACES Filmic tone mapping, exposure 1.0, output sRGB, PCF-soft shadows, sun shadow map 2048 (bias -0.0004, normalBias 0.6), device pixel ratio capped at 2 x quality x adaptive scale.
- Lights: one DirectionalLight (sun, follows the player) + HemisphereLight. **No environment map / PMREM** (`scene.environment` is empty), so metallic materials have nothing to reflect.
- Sky: custom sky shader dome, stars, moon, cloud plane, linear fog; day/night + golden hour/sunset colour keys (`env.js`).
- Quality presets exist (`settings.quality`, shadows, view distance, pixel ratio, 30 FPS cap on touch).

## 3. Baseline run (start city, headless Chromium with SOFTWARE GL, 1280x720)
- Console errors: **0**. `npm test`: **53 checks pass** (world, sim, server).
- Render stats: 372 draw calls, 546k triangles, 317 geometries, 18 textures. Frame rate **13 FPS - NOT representative** (software rendering, no GPU). Real-GPU FPS has never been measured.
- HUD present in screenshot (`docs/phase0-baseline.png`): minimap, location/clock/FPS, coins, six element counters, health/stamina, compass, spell bar. (DOM check reported vitals/compass/spell bar as "hidden" only because they are position:fixed; the screenshot shows them.)
- Not run: Electron window, real multiplayer between two browsers, touch on a real phone, packaged installer/APK.

## 4. Preservation checklist (what exists today and must not break)
Movement (WASD/arrows, mouse look, jump, third person camera), collision, minimap + markers, player name tag (shows the profile name), health + stamina bars, six element counters, 7-spell bar (1-7), combat (sword/block/roll), quests/dialogue (E, J), menus/settings/profile/save slots, multiplayer, dragons, touch controls, PWA.

## 5. Mismatches between the blueprint and this project - NEED YOUR DECISION
1. **"LazyDanger" name tag does not exist.** The tag shows the profile name; the default is "Explorer". Do you want the default changed to LazyDanger, or is the blueprint from another game?
2. **"Elemental hotbar".** Here Nature/Water/Fire/Ice/Wind/Earth are *crystal counters* (inventory), not abilities. The abilities are a separate 7-spell bar (Fireball, Black Hole, Fire Tornado, Frost Nova, Lightning, Wind Blast, Growth). Which one is the "hotbar" for the cast sounds in Phase 4?
3. **Final-art rule (blueprint 3.1).** Town buildings, the 10 landmarks, trees and terrain textures are assembled from boxes/cylinders/cones and painted textures. Under your blueprint that is NOT acceptable final art. Phase 2 would need real licensed building/foliage/rock/terrain assets that you provide or approve (I cannot silently download them).
4. **Licenses.** 3D-PACK has no license file; its terms must be confirmed before it counts as production art. The pixelfx library is MIT.
5. **Wings and humanoid animation.** The 3D-PACK models have only a tiny idle clip and procedural part animation; they have no real walk/run/jump/cast clips. A proper rigged player with animations and wings needs a licensed rig + animation set.
6. **Audio.** There are no audio files. Phase 4 needs real music/ambience/footstep/cast files (I would list exact filenames) or we keep the synthesized sounds as the fallback.

## 6. Risks
- Adding an environment map changes how every material looks (metal trims, water). Needs exposure re-tuning.
- Replacing code-built buildings with GLB kits touches layout/collision/interiors (`layout.js`, `settle3d.js`, `interior.js`) and saved worlds.
- 1,200 models + new assets enlarge the web build and Pages deploy; mobile memory budget is unknown.
- All performance conclusions so far are from software rendering.

## 7. Proposed Phase 1 plan (files: `web/js/env.js`, `web/js/main.js`, settings only; no gameplay files)
1. Generate a prefiltered environment (PMREM) from the existing procedural sky, updated slowly with the time of day, with a no-env fallback on low quality.
2. Re-balance sun/hemisphere/environment intensity and tone-mapping exposure; keep exposure as a setting.
3. Verify shadow bias/normalBias at feet and building bases; keep cascade/resolution per quality preset.
4. Add aerial-haze fog tinted by the sky, scaled to view distance (not hiding geometry).
5. Confirm AA/pixel-ratio behaviour on resize/high-DPI.
Acceptance: HUD/minimap/controls unchanged, 0 console errors, tests pass, before/after screenshots, frame time measured on YOUR GPU.

## 8. Missing information I need
Target hardware (you mentioned an RTX 5060 Ti PC; is mobile also a target for the upgraded look?), your answers to section 5, and the source of any real building/terrain/foliage/rock/character/audio assets you want used (files or links with licenses).

STOP: waiting for your approval of Phase 1.
