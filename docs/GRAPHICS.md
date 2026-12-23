# Graphics and realism (v0.6.0) - what each technique is, where it lives, and the honest limits
All of it is code-made (three.js). Nothing here has been timed on a real GPU; screenshots were taken with a software renderer (SwiftShader), so FPS numbers from my tests mean nothing for your RTX 5060 Ti.

| # | Technique (your list) | File | What it really does | Honest note |
|---|---|---|---|---|
| 1 | Displacement mapping (cliff cracks) | `terrainfx.js` | Voronoi crack function pushes terrain vertices up to ~0.45 m on steep slopes near the camera, plus shader darkening, moss and bump lighting | Procedural vertex displacement, not a texture heightmap. Needs a dense mesh to look sharp |
| 2 | Fractal trees | `trees.js` | Recursive branches (depth 3-4) with leaf clusters; oak, jungle, acacia, dead, bush | Pines, snow pines, palms and rocks still use the older simple shapes |
| 3 | Alpha-masked leaves/ferns/vines | `proctex.js`, `trees.js` | Leaf atlas painted in code, cut out with alpha test + alpha-to-coverage | Ground ferns exist as a kind; density not tuned |
| 4 | Procedural textures | `proctex.js` | Bark (with moss), wood grain, moss, leaf atlas, all from noise | Wood grain is built but not yet on buildings |
| 5 | Soft shadows | `terrainfx.js` | 12-tap wide soft PCF | NOT true PCSS (three r187 shadow samplers cannot do the blocker search). Called "soft PCF" everywhere |
| 6 | Ambient occlusion | `gfx.js` | GTAO pass, tier 3 only | Heavy; auto-disabled on weak PCs |
| 7 | Planar reflection | `water.js`, `lakes.js` | Mirror of the sky/cliffs on the nearest lake within 420 m, tier 3 only | Only one lake at a time |
| 8 | Flow map | `lakes.js` | Two-phase flowing ripples, foam on shores | Flow field is procedural swirl, not painted per river |
| 9 | Particle mist/spray | `lakes.js`, `water.js` | GPU points under waterfalls | Checked for errors only; I never saw it clearly in a screenshot |
| 10 | Volumetric light | `gfx.js` | Screen-space light shafts toward the sun, tier 2+ | Not seen in-game by me |
| 11 | Bloom | `gfx.js` | HDR bloom; crystals, sun glints and lava glow | Lantern objects themselves are not modelled yet |
| + | Photo detail textures | `terrainfx.js`, `assets/tex/` | CC0 ground/rock photos (from the Terrain3D demo) multiplied into terrain colour, rock projected from 3 sides | Biome colours kept; tiling hidden by 2 scales |
| + | Auto quality | `gfx.js` | Tier 0-3 chosen from GPU name, lowered/raised by measured FPS; Settings has a manual override (applies on next world entry) | Heuristic, untested on real 1050/1060 |

Bug fixed on the way: vegetation chunks existed only for x < 25 km (a wrong bound), a main reason the landscape looked empty.

## Why it may still look "Minecraft-like"
The ground mesh is a coarse grid with big flat-shaded triangles, trees are low-poly, the HUD uses simple boxes, and there are no real PBR terrain materials or skybox clouds from photos. Next real steps: higher-resolution terrain near the camera (clipmaps), PBR terrain splat with the Terrain3D rock/ground normal maps, HDRI image-based lighting (`@pmndrs/assets` has CC0 HDRIs), real tree/rock meshes from CC0 packs, and a proper filmic colour grade.
