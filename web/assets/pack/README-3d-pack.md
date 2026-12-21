# DR-Vibess 3D-PACK — 1,200 Game-Ready Open-World 3D Characters

A complete, deterministic, game-ready **1,200-character glTF 2.0 (`.glb`) asset pack** designed for a **50×50 km main island surrounded by a 25 km ocean ring** (`100×100 km` total extent). Includes full structured **JSON + CSV catalogs**, a **reusable Python procedural generator**, **headless Blender 4.x verification scripts**, and a **self-contained real-time Three.js 3D preview website**.

---

## Downloads & Links

- **Complete Pack ZIP (all 1,200 `.glb` files + catalogs + generator + website, 21.97 MB):**
  [`3d-pack-complete-1200.zip` (Direct Download)](https://github.com/DR-Vibess/3d-PACK/raw/main/downloads/3d-pack-complete-1200.zip)
- **Live Interactive 3D Preview Studio (GitHub Pages):**
  [`https://dr-vibess.github.io/3d-PACK/`](https://dr-vibess.github.io/3d-PACK/)
- **Structured Catalogs:**
  - [`catalog/characters.json`](./catalog/characters.json) — all 1,200 entries
  - [`catalog/characters.csv`](./catalog/characters.csv) — spreadsheet-ready table
  - [`catalog/monsters.json`](./catalog/monsters.json) / [`catalog/animals.json`](./catalog/animals.json) / [`catalog/humanoids.json`](./catalog/humanoids.json)
  - [`catalog/summary.json`](./catalog/summary.json) — full pack stats

![Blender 4.0.2 Cycles Showcase Render](./docs/showcase.png)

---

## Character Breakdown (1,200 Total)

| Super-Category | Sub-Category | Count | Highlights |
|---|---|---:|---|
| **Monsters** (400) | Terrestrial | 120 | Dire wolves, rock/lava/crystal golems, forest treants, yetis, minotaurs, saber stalkers, basilisks |
| **Monsters** (400) | Insect & Arachnid | 80 | Armored beetles, mantises, scorpions, wasps, crystal spiders, fireflies, dragonflies, centipedes |
| **Monsters** (400) | Flying / Aerial | 100 | Wyverns, sky dragons, ash drakes, griffins, phoenixes, gargoyles, sky rays, harpies, frost bats |
| **Monsters** (400) | Aquatic / Sea | 100 | Sea serpents, megalodons, kraken spawn, anglers, trench crabs, jellyfish colossi, orcas, eels |
| **Animals** (200) | Mounts & Farm | 60 | Riding horses, ponies, unicorns, donkeys, camels, llamas, alpacas, sheep, goats, cows, pigs, yaks |
| **Animals** (200) | Cute Pets & Woodland | 80 | Corgis, kittens, lop bunnies, red/arctic foxes, pandas, red pandas, capybaras, fawns, otters, hedgehogs |
| **Animals** (200) | Birds & Friendly Sea | 60 | Chickens, ducks, swans, penguins, owls, peacocks, dolphins, sea turtles, seals, koi, frogs, butterflies |
| **Humanoids** (600) | Prehistoric / Cavemen | 100 | Hunters, shamans, chieftains, stone-axe warriors, fur hoods, bone crowns, skull masks, clubs/spears |
| **Humanoids** (600) | Medieval / Middle-Aged | 100 | Knights, paladins, archers, mages, clerics, blacksmiths, royals, plague doctors, capes/shields/swords |
| **Humanoids** (600) | Robotics & Mecha | 100 | Combat automatons, scout striders, loader mechs, med-units, mining rigs, visors/reactors/boosters |
| **Humanoids** (600) | Androids & Cyborgs | 100 | Synth runners, cyber samurai, diplomats, holo-engineers, glowing trim, neon katanas/visors/halos |
| **Humanoids** (600) | Animal-Eared & Horned | 100 | Cat-ear, fox-ear, bunny-ear, wolf-ear, oni-horn, dragon-horn, deer-antler & elf-ear characters + tails |
| **Humanoids** (600) | Modern & Camera-Head | 100 | Explorers, hikers, divers, pilots + iconic DSLR/Cinema/Retro-TV Camera-Head heroes with tally lights |

- **Total Geometry:** `1,755,710` triangles · `1,944,167` vertices (~1,463 avg tris/model)
- **Total `.glb` Size:** `86.39 MB` uncompressed (~72 KB avg/model)

---

## Technical Standards (Game-Engine Ready)

- **Format:** Binary glTF 2.0 (`.glb`), verified spec-compliant headers/chunks/accessors (0 errors across all 1,200 files)
- **Orientation:** Y-up (`+Y` up, `+Z` forward), metric scale (meters)
- **Foot-Origin Alignment:** Bounding-box `min.y = 0.0` for clean terrain spawning with zero underground clipping
- **Materials:** PBR Metallic-Roughness with emissive channels (eyes, cores, visors, runes, camera REC tally lights, bioluminescence)
- **Articulated Node Hierarchies:** Named nodes (`Root`, `Hips`, `Torso`, `Neck`, `Head`, `Arm_L/R`, `Leg_L/R`, `Wing_L/R`, `Tail_0`, `Tentacle_0..7`) ready for engine rigging or procedural animation
- **Embedded Animations:** Lightweight `Idle` TRS clip baked into every `.glb` (breathing, wing flap, tail sway, hover bob)
- **Verified in Blender 4.0.2:** Spot-checked across monsters, insects, mounts, and humanoids with `io_scene_gltf2` + Cycles CPU studio renders

---

## Reusable Python Generator CLI

```bash
# Install dependency
pip install numpy

# Regenerate full 1,200-character pack (deterministic seed)
python3 generator/generate_pack.py --out . --monsters 400 --animals 200 --humanoids 600 --seed 42

# Export a custom recolored / rescaled variant of any ID
python3 generator/generate_pack.py \
  --out ./custom --variant-of HUM_0501 \
  --name "Neon Cinema Hero" --height 2.05 \
  --primary "#1D3557" --accent "#FF4D6D" --emissive "#00F5D4"

# Headless Blender 4.x verification + Cycles showcase render
blender --background --python generator/blender_verify.py -- \
  --models models/monsters/flying/mon_0201_obsidian_wyvern.glb \
           models/animals/mounts_farm/ani_0004_pebble_starlight_unicorn.glb \
           models/humanoids/modern/hum_0501_novice_camera_head_scout.glb \
  --render-out /tmp/showcase.png
```

---

## Repository Structure

```text
3d-PACK/
├── index.html                  # Interactive Three.js 3D preview & showcase studio
├── styles.css                  # Studio UI theme
├── app.js                      # WebGL viewer, search/filter, biome map & snippets
├── vendor/three/               # Self-contained Three.js ES modules (offline-ready)
├── catalog/
│   ├── characters.json         # Full 1,200-character structured catalog
│   ├── characters.csv          # Spreadsheet-ready export
│   ├── monsters.json           # 400 monsters subset
│   ├── animals.json            # 200 domestic/cute animals subset
│   ├── humanoids.json          # 600 humanoids subset
│   └── summary.json            # Pack totals & biome counts
├── generator/
│   ├── generate_pack.py        # CLI pack & variant generator
│   ├── catalog_data.py         # Species, biomes, palettes & naming catalog
│   ├── rig_builders.py         # Articulated builders & Idle animation clips
│   ├── mesh_builder.py         # Low-poly geometry primitives (wings, tubes, bevels)
│   ├── gltf_writer.py          # Zero-dependency glTF 2.0 (.glb) writer
│   └── blender_verify.py       # Headless Blender 4.x verifier & Cycles renderer
└── models/
    ├── monsters/               # terrestrial/, insect/, flying/, aquatic/
    ├── animals/                # mounts_farm/, cute_pets_woodland/, birds_friendly_aquatic/
    └── humanoids/              # caveman/, medieval/, robot/, android/, kemonomimi/, modern/
```

---

## Engine Integration Quick Notes

- **Unity:** Install `glTFast` (or `UnityGLTF`), drop `.glb` files into `Assets/`, origins sit directly at feet (`Y = 0`).
- **Godot 4:** Drag `.glb` directly into `res://` — native import preserves hierarchy, PBR materials, and `Idle` `AnimationPlayer` track.
- **Unreal Engine 5:** Drag `.glb` into Content Browser (native glTF importer), enable Uniform Scale `1.0` & Import Animations.
- **Blender 4.x / `antigravity-blender-mcp`:** Works directly via `bpy.ops.import_scene.gltf(...)` or the `mezallastudio/antigravity-blender-mcp` toolchain.