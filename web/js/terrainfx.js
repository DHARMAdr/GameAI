/*
 * web/js/terrainfx.js - shader upgrades for the ground: carved cliff cracks, moss, and softer shadows
 * ----------------------------------------------------------------------------------------
 * WHY: steep mountain sides used to be smooth, flat-coloured slopes. Real cliffs are cracked and layered.
 *      Shadows had hard, jagged edges. This file adds both WITHOUT changing the terrain mesh code.
 * HOW (cliffs): we patch the terrain material with onBeforeCompile (three.js lets us insert our own GLSL
 *      into its built-in shader). Two things happen on STEEP ground only (slope > ~25 degrees) and only
 *      NEAR the camera, so far mountains stay cheap:
 *        1. VERTEX displacement: every vertex is pushed in/out along its normal by a "crack height"
 *           (up to ~0.45 m). This is real geometry movement, so silhouettes of cliffs change.
 *        2. FRAGMENT detail: the same crack function darkens the cracks, bends the surface normal so cracks
 *           catch the light (bump mapping from screen-space derivatives) and grows MOSS in the cracks of
 *           green biomes. The crack function is "cellular noise" (Voronoi): the distance between the two
 *           nearest random points is ~0 on cell borders, which look like cracks, plus a layered-rock sine.
 *      Because the function uses WORLD position, neighbouring terrain tiles always agree (no seams).
 * HOW (shadows): three.js r187 filters sun shadows with only 5 samples. softShadows() swaps that for a
 *      wider 12-sample disk, giving soft edges. NOTE: this is "soft PCF", not full PCSS - true PCSS
 *      (blocker search so shadows sharpen near the caster) needs a readable depth texture, which the
 *      modern comparison-sampler shadow maps do not offer. Honest limit, see docs/GRAPHICS.md.
 * IMPROVE: triplanar rock textures, snow that settles on flat ledges, tessellation near the player,
 *      and a real PCSS with a second depth-only shadow map.
 */
import * as THREE from 'three';

const GLSL_COMMON = /* glsl */`
varying vec3 vWPos;
varying float vSlope;
uniform sampler2D tdGround, tdRock;     // CC0 detail photos (ground037, rock023 from ambientCG, via Terrain3D demo)
uniform float tdAmt;
vec2 crHash(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float crCell(vec2 p){                       // distance to the nearest cell border (0 on a crack)
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 r = g + crHash(i + g) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}
float cliffH(vec3 wp){                      // 0 = deep crack, 1 = ridge top
  vec2 uv = vec2((wp.x + wp.z) * 0.35, wp.y * 0.9);
  uv += 0.45 * vec2(sin(uv.y * 1.9 + wp.x * 0.13), sin(uv.x * 1.4 + wp.z * 0.11));      // bend the cracks so they do not look tiled
  float big = smoothstep(0.0, 0.22, crCell(uv * 0.9));
  float small = smoothstep(0.0, 0.18, crCell(uv * 2.9 + 3.1));
  float strata = sin(wp.y * 2.3 + sin(wp.x * 0.31 + wp.z * 0.27) * 1.6) * 0.5 + 0.5;
  return big * 0.6 + small * 0.25 + strata * 0.15;
}`;

/* Load the two detail textures once (they repeat, so a 512 px photo covers the whole world). */
let DETAIL = null;
function detailTextures() {
  if (DETAIL) return DETAIL;
  const L = new THREE.TextureLoader(), mk = (u) => { const t = L.load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return (DETAIL = { ground: mk('assets/tex/ground_alb.jpg'), rock: mk('assets/tex/rock_alb.jpg') });
}

export function patchTerrain(material, opts = {}) {
  const amp = opts.amp ?? 0.9;
  const D = detailTextures();
  material.onBeforeCompile = (sh) => {
    sh.uniforms.tdGround = { value: D.ground }; sh.uniforms.tdRock = { value: D.rock }; sh.uniforms.tdAmt = { value: opts.detail ?? 1 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 wpT = (modelMatrix * vec4(transformed, 1.0)).xyz; vWPos = wpT;
        vSlope = 1.0 - clamp(objectNormal.y, 0.0, 1.0);
        float cliffNear = smoothstep(0.22, 0.5, vSlope) * (1.0 - smoothstep(70.0, 230.0, distance(wpT, cameraPosition)));
        transformed += objectNormal * (cliffH(wpT) - 0.5) * ${amp.toFixed(2)} * cliffNear;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cfD = distance(vWPos, cameraPosition);
        {
          /* photo detail: keeps the biome colour, adds real grain. Two scales hide the tiling; rock is projected from 3 sides so cliffs do not stretch. */
          float fade = 1.0 - smoothstep(120.0, 600.0, cfD);
          vec3 g1 = texture2D(tdGround, vWPos.xz * 0.21).rgb, g2 = texture2D(tdGround, vWPos.xz * 0.037).rgb;
          float gl = dot(mix(g1, g2, 0.45), vec3(0.333));
          vec3 wn = abs(normalize(cross(dFdx(vWPos), dFdy(vWPos)))); wn = pow(wn, vec3(4.0)); wn /= (wn.x + wn.y + wn.z);
          vec3 rk = texture2D(tdRock, vWPos.zy * 0.12).rgb * wn.x + texture2D(tdRock, vWPos.xz * 0.12).rgb * wn.y + texture2D(tdRock, vWPos.xy * 0.12).rgb * wn.z;
          float rl = dot(rk, vec3(0.333));
          float rockMix = smoothstep(0.2, 0.45, vSlope);
          float lum = mix(gl, rl, rockMix);
          diffuseColor.rgb *= mix(1.0, clamp(lum * 1.9, 0.45, 1.5), fade * tdAmt);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (rk * 1.6 + 0.2), rockMix * 0.35 * fade * tdAmt);   // some of the rock's own colour
        }
        float cfH = cliffH(vWPos);
        float cfM = smoothstep(0.22, 0.5, vSlope) * (1.0 - smoothstep(150.0, 500.0, cfD));
        diffuseColor.rgb *= mix(1.0, 0.5 + 0.5 * cfH, cfM);
        float cfG = diffuseColor.g - max(diffuseColor.r, diffuseColor.b);                    // greenish biome?
        float cfMoss = smoothstep(0.0, 0.05, cfG) * smoothstep(0.1, 0.3, vSlope) * (1.0 - smoothstep(0.35, 0.6, cfH)) * (1.0 - smoothstep(120.0, 400.0, cfD));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.34, 0.10) * (0.7 + 0.5 * cfH), cfMoss * 0.85);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float hh = cfH * cfM * 0.9;                                                         // bump from derivatives
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          float hx = dFdx(hh), hy = dFdy(hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          normal = normalize(abs(det) * normal - grad * 1.6);
        }`);
  };
  material.customProgramCacheKey = () => 'terrainfx2';
  material.needsUpdate = true;
}

/* wider, softer sun-shadow filter (call BEFORE the first material compiles) */
export function softShadows(taps = 12, spread = 2.4) {
  const key = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[key];
  const re = /shadow = \(\s*(?:texture\([^;]*?\)\s*\+\s*){4}texture\([^;]*?\)\s*\)\s*\*\s*0\.2;/;
  if (!re.test(src)) { console.warn('softShadows: shadow filter not found, keeping default'); return false; }
  THREE.ShaderChunk[key] = src.replace(re, `float acc = 0.0;
				for ( int i = 0; i < ${taps}; i ++ ) acc += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${taps}, phi ) * radius * ${spread.toFixed(1)}, shadowCoord.z ) );
				shadow = acc / ${taps}.0;`);
  return true;
}
