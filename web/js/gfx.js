/*
 * web/js/gfx.js - the post-processing stack: bloom, ambient occlusion, light shafts + automatic tiers
 * ----------------------------------------------------------------------------------------
 * WHY: lanterns, neon, lava and crystals should GLOW, corners should be darker where things meet,
 *      and sunlight should be visible in the air. Those are screen effects ("post processing"): the
 *      scene is first drawn into an off-screen picture (in HDR = brighter-than-white allowed), the
 *      effects are applied on that picture, then the result is tone-mapped and shown.
 * HOW - a TIER ladder so every PC/phone gets the best it can run at a smooth speed:
 *      tier 0  plain rendering, no extra passes (old phones, 1050-class when struggling)
 *      tier 1  + BLOOM (bright things glow)                       cheap
 *      tier 2  + LIGHT SHAFTS ("volumetric lighting") + 4x MSAA   medium
 *      tier 3  + AMBIENT OCCLUSION (GTAO) + planar lake reflection (lakes.js)   heavy, RTX-class
 *      Start tier comes from the GPU name (see guessTier()). Then main.js calls autoTune() once a second:
 *      if FPS is below target for a few seconds it first lowers resolution, then lowers the tier;
 *      if FPS stays at target it climbs back up. So a GTX 1050 settles on tier 0-1 at ~60 FPS and an
 *      RTX 5060 Ti stays on tier 3, with no interruptions or settings to touch.
 * Light shafts are a screen-space radial blur toward the sun: bright pixels (sky/sun seen through gaps
 *      in leaves) are smeared toward the sun position, so beams appear where trees block the sun.
 * IMPROVE: half-resolution shafts, depth-based shafts that respect real occlusion, SSR on the sea,
 *      colour grading LUT, temporal anti-aliasing, and a per-effect toggle in the settings screen.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SHAFTS = {
  uniforms: { tDiffuse: { value: null }, sun: { value: new THREE.Vector2(0.5, 0.5) }, amount: { value: 0.0 }, tint: { value: new THREE.Color(1, 0.85, 0.6) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 sun; uniform float amount; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (amount < 0.001) { gl_FragColor = base; return; }
      vec2 dir = (sun - vUv) * (1.0 / 28.0) * 0.9;
      vec2 uv = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < 28; i++) {
        uv += dir; vec3 c = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        acc += c * smoothstep(0.85, 1.6, l) * decay; decay *= 0.94;
      }
      float near = 1.0 - smoothstep(0.0, 1.1, distance(vUv, sun));                 // stronger close to the sun
      gl_FragColor = vec4(base.rgb + acc / 28.0 * tint * amount * (0.35 + near), base.a);
    }`,
};

export function guessTier(renderer, touch) {
  if (touch) return 0;
  let name = '';
  try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); name = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; } catch { /* ignore */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 0;
  if (/RTX\s*(20|30|40|50)\d\d|RX\s*(6|7|9)\d{3}|Apple M\d|Arc\s*A[57]\d\d|Radeon\s*(780|890)M/i.test(name)) return 3;
  if (/GTX\s*(1660|1650|1070|1080|16\d\d)|RX\s*(5\d\d|5[5-7]00)|Iris Xe/i.test(name)) return 2;
  if (/GTX\s*10(50|60)|GTX\s*9\d\d|RX\s*5[78]0|Vega|Intel|UHD|HD Graphics/i.test(name)) return 1;
  return 2;
}

export class Gfx {
  constructor(renderer, scene, camera, tier) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.tier = -1; this.maxTier = 3; this.composer = null;
    this.good = 0; this.bad = 0; this.lock = 0; this.sunV = new THREE.Vector3(); this.tmp = new THREE.Vector3();
    this.setTier(tier);
  }
  /* (re)build the pass list for a tier */
  setTier(t) {
    t = Math.max(0, Math.min(this.maxTier, t)); if (t === this.tier) return; this.tier = t;
    if (this.composer) { this.composer.dispose(); this.composer = null; }
    this.setSkyGamma(t === 0 ? 1 : 2.2);
    if (t === 0) { this.r.toneMapping = THREE.ACESFilmicToneMapping; return; }
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: t >= 2 ? 4 : 0 });
    const c = new EffectComposer(this.r, rt); this.composer = c;
    c.addPass(new RenderPass(this.scene, this.camera));
    this.ao = null; this.bloom = null; this.shafts = null;
    if (t >= 3) {
      this.ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 2, scale: 1.1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      this.ao.blendIntensity = 0.85; c.addPass(this.ao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.7, 1.0);    // strength, radius, threshold (HDR units)
    c.addPass(this.bloom);
    if (t >= 2) { this.shafts = new ShaderPass(SHAFTS); c.addPass(this.shafts); }
    c.addPass(new OutputPass());                                                                    // tone mapping + sRGB
    c.setPixelRatio(this.r.getPixelRatio()); c.setSize(size.x / this.r.getPixelRatio(), size.y / this.r.getPixelRatio());
  }
  /* the sky shader writes display-ready colours; when the output pass tone-maps them we pre-compensate */
  setSkyGamma(g) { this.scene.traverse((o) => { const u = o.material && o.material.uniforms; if (u && u.skyG) u.skyG.value = g; }); }
  setSize(w, h) { if (this.composer) { this.composer.setPixelRatio(this.r.getPixelRatio()); this.composer.setSize(w, h); } }

  /* draw one frame. sunDir = direction TO the sun in world space, k = how much sun there is (0 at night) */
  render(sunDir, k) {
    if (!this.composer) { this.r.render(this.scene, this.camera); return; }
    if (this.shafts) {
      const u = this.shafts.uniforms;
      this.tmp.copy(this.camera.position).addScaledVector(sunDir, 1000).project(this.camera);
      const front = this.tmp.z < 1 && sunDir.dot(this.camera.getWorldDirection(this.sunV)) > 0.05;
      u.sun.value.set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
      u.amount.value = front ? 0.55 * Math.max(0, Math.min(1, k)) : 0;
    }
    this.composer.render();
  }

  /* called once per second with the measured FPS and the wanted FPS. Returns true when the tier changed. */
  autoTune(fps, cap, adapt) {
    if (this.lock > 0) this.lock--;
    if (fps < cap * 0.82) { this.bad++; this.good = 0; } else if (fps > cap * 0.96) { this.good++; this.bad = 0; } else { this.bad = 0; this.good = 0; }
    if (this.bad >= 4 && adapt <= 0.75 && this.tier > 0) { this.setTier(this.tier - 1); this.bad = 0; this.lock = 45; return true; }   // resolution is already low: remove an effect
    if (this.good >= 10 && adapt >= 1 && this.tier < this.maxTier && this.lock === 0) { this.setTier(this.tier + 1); this.good = 0; this.lock = 20; return true; }
    return false;
  }
}
