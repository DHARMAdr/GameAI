/*
 * web/js/lakes.js - water surface shader (flow map + foam + reflection + sun glints) and waterfall mist
 * ----------------------------------------------------------------------------------------
 * WHY: the old water was a flat tinted plane with a scrolling bump texture. Real water moves WITH the
 *      current, has foam along the shore, mirrors the cliffs and trees, and glitters in the sun.
 * HOW:
 *   1. FLOW MAP: a flow field says which way the water travels at each point (here a smooth swirl made
 *      from sin waves; a lake drifts slowly in circles, the sea rolls toward the shore). We scroll the
 *      ripple normal-map along that direction. A texture scrolled forever would smear, so we use the
 *      classic TWO-PHASE trick: two copies run half a cycle apart and we cross-fade between them, each
 *      one resetting while it is invisible. Result: ripples that continuously follow the current.
 *   2. FOAM: the lake mesh has an "edge" value (0 in the middle, 1 at the rim). Near the shore we paint
 *      white foam, broken up by the same moving ripple pattern, so foam streaks drift with the current.
 *   3. REFLECTION: the lake nearest to the player (tier 3 only) is made with three.js Reflector, which
 *      draws the world a second time upside-down from below the water into a texture. We sample that
 *      texture, wobbled by the ripples, so cliffs, trees and the sky are mirrored in the pool. Other
 *      water just reflects the sky colour (cheap).
 *   4. FRESNEL: looking along the water it turns mirror-like, looking straight down you see through to
 *      the deep colour. The sun adds a bright glint (HDR value > 1, so bloom makes it sparkle).
 *   5. MIST: GPU particles (all motion computed in the vertex shader from the clock, zero CPU cost) rise
 *      from the foot of every waterfall: fast small SPRAY droplets and slow big soft MIST puffs.
 * IMPROVE: depth-based shore colour (needs a depth texture), refraction of the lake bed, caustics on the
 *      bottom, wake rings where the player swims, rain ripples, and splash particles when objects land.
 */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  uniform mat4 textureMatrix;
  varying vec3 vW; varying vec4 vRefl; varying float vEdge;
  #ifdef USE_EDGE
    attribute float edge;
  #endif
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
    vRefl = textureMatrix * vec4(position, 1.0);
    #ifdef USE_EDGE
      vEdge = edge;
    #else
      vEdge = 0.0;
    #endif
    vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAG = /* glsl */`
  uniform float time, flowScale, flowSpeed, reflOn, foamAmt, opacity;
  uniform sampler2D tNormal, tDiffuse;
  uniform vec3 deep, shallow, skyTop, skyHor, sunDir, sunCol; uniform vec3 color;
  varying vec3 vW; varying vec4 vRefl; varying float vEdge;
  #include <common>
  #include <fog_pars_fragment>
  vec2 flowAt(vec2 p){                       // direction + strength of the current at a world point
    vec2 f = vec2(sin(p.y * 0.0123 + time * 0.03) + 0.6 * sin(p.y * 0.031 - p.x * 0.017), cos(p.x * 0.0107 - time * 0.025) + 0.6 * cos(p.x * 0.029 + p.y * 0.019));
    return f * 0.5;
  }
  void main(){
    vec2 p = vW.xz, uvb = p / flowScale, fl = flowAt(p);
    float ph0 = fract(time * flowSpeed), ph1 = fract(time * flowSpeed + 0.5), w = 1.0 - abs(2.0 * ph0 - 1.0);   // two phases, half a cycle apart
    vec3 n0 = texture2D(tNormal, uvb - fl * ph0 * 0.6).xyz * 2.0 - 1.0;
    vec3 n1 = texture2D(tNormal, uvb * 1.37 + 0.37 - fl * ph1 * 0.6).xyz * 2.0 - 1.0;
    vec3 n = mix(n1, n0, w); vec3 N = normalize(vec3(n.x * 0.55, 1.0, n.y * 0.55));          // surface normal, y is up
    vec3 V = normalize(cameraPosition - vW);
    float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    vec3 R = reflect(-V, N);
    vec3 sky = mix(skyHor, skyTop, clamp(R.y * 1.4, 0.0, 1.0));
    vec3 refl = sky;
    if (reflOn > 0.5) {                                                                   // planar mirror (nearest lake only)
      vec2 q = vRefl.xy / vRefl.w + n.xy * 0.03; vec4 m = texture2D(tDiffuse, q); refl = mix(sky, m.rgb, 0.92 * step(0.5, m.a));   // empty pixels (alpha 0) fall back to the plain sky colour
    }
    float depthMix = clamp(length(vW.xz - cameraPosition.xz) / 260.0, 0.0, 1.0);
    vec3 body = mix(shallow, deep, 0.45 + 0.4 * depthMix);
    vec3 col = mix(body, refl, clamp(fres + 0.12, 0.0, 1.0));
    float spec = pow(max(dot(R, sunDir), 0.0), 260.0) + 0.25 * pow(max(dot(R, sunDir), 0.0), 24.0);
    col += sunCol * spec * 2.2;                                                           // HDR glint
    float stream = abs(n0.x) + abs(n1.y);                                                 // moving pattern that breaks up foam
    float foam = smoothstep(0.86, 0.985, vEdge) * smoothstep(0.25, 0.9, stream + 0.35) * foamAmt;
    foam += smoothstep(0.55, 1.0, stream) * 0.07 * foamAmt;                               // whitecaps in fast water
    col = mix(col, vec3(0.92, 0.97, 1.0), clamp(foam, 0.0, 0.9));
    gl_FragColor = vec4(col, clamp(opacity + fres * 0.15 + foam * 0.3, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/* uniforms shared by every water surface (one object, updated once a frame) */
export function makeWaterUniforms(normalTex) {
  return {
    time: { value: 0 }, flowScale: { value: 14 }, flowSpeed: { value: 0.12 }, reflOn: { value: 0 }, foamAmt: { value: 1 }, opacity: { value: 0.8 },
    tNormal: { value: normalTex }, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() }, color: { value: new THREE.Color(0xffffff) },
    deep: { value: new THREE.Color(0x0e4a68) }, shallow: { value: new THREE.Color(0x2a9bb4) },
    skyTop: { value: new THREE.Color(0x4a86c8) }, skyHor: { value: new THREE.Color(0xa9c8e8) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 0.9, 0.7) },
  };
}
export function makeWaterMaterial(normalTex, opts = {}) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, makeWaterUniforms(normalTex)]);
  Object.assign(u.flowScale, { value: opts.flowScale ?? 14 }); Object.assign(u.opacity, { value: opts.opacity ?? 0.8 });
  if (opts.deep) u.deep.value.set(opts.deep); if (opts.shallow) u.shallow.value.set(opts.shallow); if (opts.foam !== undefined) u.foamAmt.value = opts.foam;
  return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, fog: true, depthWrite: false, defines: opts.edge ? { USE_EDGE: '' } : {} });
}
/* the Reflector class wants a plain shader description, not a material */
export function waterShaderDef(normalTex, opts = {}) {
  return { name: 'WaterReflector', uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, makeWaterUniforms(normalTex)]), vertexShader: VERT, fragmentShader: FRAG };
}

/* ---------- GPU waterfall mist ---------- */
const MIST_VERT = /* glsl */`
  attribute vec4 seed;                       // x,y,z random numbers, w = size class
  uniform float time, scale; uniform vec3 origin; uniform float kind;     // kind 0 = spray (fast), 1 = mist (slow)
  varying float vA;
  void main(){
    float spd = mix(0.9, 0.22, kind), life = fract(time * spd + seed.x);
    float ang = seed.y * 6.2832, rad = mix(0.4, 3.2, seed.z) * scale * mix(1.0, 2.4, kind);
    vec3 vel = vec3(cos(ang) * rad, mix(6.0, 2.4, kind) * (0.5 + seed.z), sin(ang) * rad) ;
    vec3 pos = origin + vel * life * mix(1.0, 2.5, kind) * 0.5; pos.y -= mix(9.0, 0.3, kind) * life * life * 0.5 * scale;   // gravity pulls spray back down
    pos.x += sin(time * 0.7 + seed.x * 40.0) * 0.6 * kind;
    vA = (1.0 - life) * smoothstep(0.0, 0.12, life) * mix(0.9, 0.34, kind);
    vec4 mv = viewMatrix * vec4(pos, 1.0); gl_Position = projectionMatrix * mv;
    gl_PointSize = (mix(3.0, 46.0, kind) * (0.6 + seed.w) * (0.6 + life * 1.6)) * scale * (260.0 / max(-mv.z, 1.0));
  }`;
const MIST_FRAG = /* glsl */`
  uniform sampler2D tex; uniform vec3 tint; varying float vA;
  void main(){ vec4 t = texture2D(tex, gl_PointCoord); gl_FragColor = vec4(tint, t.a * vA); }`;

export function makeMist(glowTex, origin, scale = 1) {
  const group = new THREE.Group(), out = [];
  for (const kind of [0, 1]) {
    const n = kind ? 70 : 140, seed = new Float32Array(n * 4), pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 4; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    g.boundingSphere = new THREE.Sphere(origin.clone(), 120);
    const mat = new THREE.ShaderMaterial({ uniforms: { time: { value: 0 }, scale: { value: scale }, origin: { value: origin.clone() }, kind: { value: kind }, tex: { value: glowTex }, tint: { value: new THREE.Color(kind ? 0.86 : 0.95, kind ? 0.93 : 0.98, 1) } }, vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = true; pts.renderOrder = 4; group.add(pts); out.push(mat);
  }
  return { group, mats: out };
}
export { Reflector };
