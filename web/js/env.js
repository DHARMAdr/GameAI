/*
 * web/js/env.js - sky, sun, moon, stars, clouds, fog and the day/night cycle
 * ---------------------------------------------------------------------------
 * WHY: lighting is what makes a landscape look "real". One full day lasts 16 real
 *      minutes (DAY_LENGTH_SEC) and the light colour, fog and sky change smoothly.
 * HOW: we keep a small table of colours for key hours (night, dawn, noon, dusk) and
 *      blend between them. The sun is a DirectionalLight that follows the player so
 *      the shadow camera only has to cover the area around you (sharp shadows,
 *      cheap). The sky is a big inside-out sphere drawn with a gradient shader.
 * IMPROVE: add a proper atmospheric-scattering sky, moon phases, weather (rain,
 *      snow, storms) driven by the biome, and volumetric clouds.
 */
import * as THREE from 'three';
import { clamp, lerp } from '../shared/util.js';

/* hour -> [sky top, sky horizon, fog, sun colour, sun intensity, ambient intensity] */
const KEYS = [
  [0,   '#04061a', '#0b1230', '#0a1024', '#6f86ff', 0.0, 0.18],
  [5,   '#0c1431', '#3a2f4f', '#2c2a40', '#ff9a66', 0.0, 0.22],
  [6.5, '#35527f', '#ffa66b', '#c79a80', '#ffb070', 1.1, 0.45],
  [9,   '#3d78c8', '#a9cdf0', '#b4cfe6', '#fff3dd', 2.6, 0.7],
  [13,  '#2f6fd0', '#9cc6ee', '#a9c9e8', '#ffffff', 3.1, 0.78],
  [16,  '#3d72b6', '#f2c895', '#d9bf9c', '#ffd08a', 2.5, 0.66],   /* golden hour: warm light, long shadows */
  [18,  '#4a3f7a', '#ff9a5c', '#d08c6c', '#ff9650', 1.6, 0.5],    /* sunset: violet sky, orange horizon */
  [19,  '#3a3f78', '#ff8a5a', '#b57a6a', '#ff8450', 1.0, 0.42],
  [20.5,'#10183a', '#3a2a50', '#1e2038', '#8a7cff', 0.0, 0.22],
  [24,  '#04061a', '#0b1230', '#0a1024', '#6f86ff', 0.0, 0.18],
];
const col = KEYS.map((k) => ({ h: k[0], top: new THREE.Color(k[1]), hor: new THREE.Color(k[2]), fog: new THREE.Color(k[3]), sun: new THREE.Color(k[4]), si: k[5], ai: k[6] }));

export class Environment {
  constructor(scene, renderer, tex, settings) {
    this.scene = scene; this.renderer = renderer; this.settings = settings;
    this.top = new THREE.Color(); this.hor = new THREE.Color(); this.fogC = new THREE.Color(); this.sunC = new THREE.Color();
    scene.fog = new THREE.Fog(0x9cc6ee, 200, 9000);

    /* --- sky dome --- */
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: this.top }, hor: { value: this.hor }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: this.sunC }, sunAmt: { value: 1 }, skyG: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top, hor, sunDir, sunC; uniform float sunAmt, skyG;
        void main(){ float h = clamp(vP.y, -0.1, 1.0); vec3 c = pow(mix(hor, top, pow(max(h,0.0), 0.55)), vec3(skyG));   /* skyG = 2.2 when the post-processing output pass will tone-map the sky */
          float s = max(dot(normalize(vP), normalize(sunDir)), 0.0);
          c += sunC * (pow(s, 600.0) * 2.5 + pow(s, 8.0) * 0.28 + pow(s, 3.0) * 0.10) * sunAmt;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skyMat);
    this.sky.scale.setScalar(30000); this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    scene.add(this.sky);

    /* --- stars --- */
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u); sp[i * 3] = r * Math.cos(a) * 25000; sp[i * 3 + 1] = Math.abs(u) * 25000 + 400; sp[i * 3 + 2] = r * Math.sin(a) * 25000; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; scene.add(this.stars);

    /* --- moon --- */
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(900, 24), new THREE.MeshBasicMaterial({ color: 0xdfe6ff, fog: false, transparent: true, depthWrite: false }));
    scene.add(this.moon);

    /* --- lights --- */
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = settings.shadows;
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -90; sc.right = sc.top = 90; sc.near = 1; sc.far = 700;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd6ff, 0x594a3a, 0.7); scene.add(this.hemi);

    /* --- clouds: one big scrolling plane that follows the camera --- */
    tex.cloud.repeat.set(6, 6);
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshBasicMaterial({ map: tex.cloud, transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.clouds.rotation.x = -Math.PI / 2; this.clouds.renderOrder = -5; scene.add(this.clouds);
    this.tex = tex;
    this.cave = false; this.hour = 12; this.lightY = 0;
  }

  /* Enter or leave the underground: no sun, dark ambient, close fog. */
  setCave(on, tint = 0x0a0e18) {
    this.cave = on;
    this.sky.visible = !on; this.stars.visible = !on; this.moon.visible = !on; this.clouds.visible = !on;
    this.sun.visible = !on;
    if (on) { this.scene.background = new THREE.Color(tint); this.scene.fog.color.set(tint); this.scene.fog.near = 5; this.scene.fog.far = 90; this.hemi.intensity = 0.55; this.hemi.color.set(0x8aa0c8); this.hemi.groundColor.set(0x1a1a22); }
    else { this.scene.background = null; this.hemi.color.set(0xbcd6ff); this.hemi.groundColor.set(0x594a3a); }
  }

  update(cam, hour, dt) {
    if (this.cave) return;
    this.hour = hour;
    /* blend between the two surrounding keys */
    let i = 0; while (i < col.length - 2 && hour >= col[i + 1].h) i++;
    const a = col[i], b = col[i + 1], t = clamp((hour - a.h) / (b.h - a.h), 0, 1);
    this.top.copy(a.top).lerp(b.top, t); this.hor.copy(a.hor).lerp(b.hor, t); this.fogC.copy(a.fog).lerp(b.fog, t); this.sunC.copy(a.sun).lerp(b.sun, t);
    const si = lerp(a.si, b.si, t), ai = lerp(a.ai, b.ai, t);
    /* sun position: rises at 6, sets at 19 (angle in the sky) */
    const ang = ((hour - 6) / 13) * Math.PI;                       // 0..PI between 6h and 19h
    const sx = Math.cos(ang), sy = Math.sin(ang) * 0.82;        // a lower sun = longer, moodier shadows
    const night = hour < 6 || hour > 19.5;
    const dir = night ? new THREE.Vector3(-Math.cos(((hour + 24 - 19.5) % 24 / 10.5) * Math.PI), Math.sin(((hour + 24 - 19.5) % 24 / 10.5) * Math.PI), -0.3) : new THREE.Vector3(sx * 0.9, Math.max(sy, 0.02), -0.35);
    dir.normalize();
    this.sky.material.uniforms.sunDir.value.copy(night ? new THREE.Vector3(0, -1, 0) : dir);
    this.sky.material.uniforms.sunAmt.value = night ? 0 : 1;
    this.sky.position.copy(cam);
    this.scene.background = null;
    this.scene.fog.color.copy(this.fogC);
    this.scene.fog.far = this.settings.viewDist;
    this.scene.fog.near = this.settings.viewDist * 0.12;
    /* the sun light: when it is night we use a faint moon-blue light from the moon's direction */
    this.sun.position.copy(cam).addScaledVector(dir, 350);
    this.sun.target.position.copy(cam);
    this.sun.color.copy(night ? new THREE.Color(0x7d8fff) : this.sunC);
    this.sun.intensity = night ? 0.35 : Math.max(0.15, si);
    this.hemi.intensity = ai;
    /* texel snapping stops shadow shimmering while moving */
    const q = 90 * 2 / 2048; this.sun.position.x = Math.round(this.sun.position.x / q) * q; this.sun.position.z = Math.round(this.sun.position.z / q) * q;
    this.sun.target.position.x = Math.round(this.sun.target.position.x / q) * q; this.sun.target.position.z = Math.round(this.sun.target.position.z / q) * q;
    /* stars & moon only at night */
    const nightAmt = clamp(1 - si / 0.8, 0, 1) * (hour > 19 || hour < 6.5 ? 1 : 0);
    this.stars.material.opacity = nightAmt; this.stars.position.copy(cam);
    const md = new THREE.Vector3(-dir.x, Math.max(0.25, dir.y), -dir.z).normalize().multiplyScalar(20000);
    if (night) { this.moon.visible = true; this.moon.position.copy(cam).add(new THREE.Vector3(dir.x, dir.y, dir.z).multiplyScalar(20000)); this.moon.lookAt(cam); this.moon.material.opacity = nightAmt; } else this.moon.visible = false;
    /* clouds drift and tint with the light */
    this.clouds.position.set(cam.x, 1700, cam.z);
    this.tex.cloud.offset.x += dt * 0.0006; this.tex.cloud.offset.y += dt * 0.0002;
    this.clouds.material.color.copy(this.hor).lerp(new THREE.Color(0xffffff), 0.55 * (si / 3));
    this.clouds.material.opacity = 0.55 + 0.35 * clamp(si / 2, 0, 1);
    this.lastDir = dir;
  }
}
