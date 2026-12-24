/*
 * web/js/weather.js - local weather (clear / rain / storm / snow) and the time-of-day shortcut
 * ----------------------------------------------------------------------------------------
 * WHY: you asked for shortcut keys to change the daylight and the weather.
 * HOW: * Weather draws thousands of falling streaks (rain) or flakes (snow) in a box that follows the camera, so it
 *        costs one draw call. A grey overlay and thicker fog give the mood, and a storm adds lightning flashes + thunder.
 *      * setTimeOfDay(hour) moves the world clock (one game day = 960 s, see shared/sim.js) to that hour.
 *      Both are LOCAL (only you see them) because the server owns the shared clock online.
 * IMPROVE: biome-driven weather, wet ground shader, puddles, wind that bends trees, rain sound loop,
 *          and server-synced weather so everyone sees the same sky.
 */
import * as THREE from 'three';

const MODES = ['clear', 'rain', 'storm', 'snow'];
const N = 3500, BOX = 40;                         // number of drops and the size of the box around the camera

export class Weather {
  constructor(game) {
    this.g = game; this.mode = 'clear'; this.k = 0; this.flash = 0; this.nextBolt = 6; this.pts = null;
    this.veil = document.createElement('div');
    this.veil.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2;background:#27313f;opacity:0;transition:opacity 1.2s';
    document.body.appendChild(this.veil);
  }
  attach(scene) {
    this.scene = scene;
    const pos = new Float32Array(N * 6), seed = new Float32Array(N * 3);          // 2 points per streak (rain) - snow uses the first only
    for (let i = 0; i < N; i++) { seed[i * 3] = Math.random() * BOX; seed[i * 3 + 1] = Math.random() * BOX; seed[i * 3 + 2] = Math.random() * BOX; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.seed = seed; this.pos = pos;
    this.mat = new THREE.LineBasicMaterial({ color: 0xaecbe8, transparent: true, opacity: 0.55, depthWrite: false });
    this.pts = new THREE.LineSegments(geo, this.mat); this.pts.frustumCulled = false; this.pts.visible = false; scene.add(this.pts);
  }
  detach() { if (this.pts && this.scene) this.scene.remove(this.pts); this.pts = null; this.veil.style.opacity = 0; this.mode = 'clear'; this.k = 0; }
  next() { return this.set(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]); }
  set(m) {
    this.mode = m; const wet = m !== 'clear';
    if (this.pts) { this.pts.visible = wet; this.mat.color.set(m === 'snow' ? 0xffffff : 0xaecbe8); this.mat.opacity = m === 'snow' ? 0.9 : 0.55; }
    this.veil.style.opacity = m === 'clear' ? 0 : m === 'storm' ? 0.34 : m === 'snow' ? 0.12 : 0.2;
    this.g.ui.toast('Weather: ' + m); return m;
  }
  setTimeOfDay(hour) {
    const st = this.g.w && this.g.w.state; if (!st) return;
    if (this.g.online) { this.g.ui.toast('The server controls the time of day'); return; }
    const day = Math.floor(st.clock / 960); st.clock = day * 960 + (hour / 24) * 960;
  }
  /* cycle through dawn / noon / dusk / midnight */
  nextTime() {
    const st = this.g.w.state, order = [[6, 'Dawn'], [12, 'Noon'], [18, 'Dusk'], [0, 'Midnight']];
    if (this.g.online) return this.setTimeOfDay(0);
    const h = ((st.clock / 960) % 1) * 24;
    this.ti = this.ti === undefined ? order.findIndex(([o]) => o > h) : (this.ti + 1) % 4;       // first press: the next landmark hour; then keep cycling
    if (this.ti < 0) this.ti = 3;
    const [hh, name] = order[this.ti], target = Math.floor(st.clock / 960) * 960 + (hh / 24) * 960;
    st.clock = target <= st.clock - 1 ? target + 960 : target;                                      // time only moves forward
    this.g.ui.toast('Time: ' + name);
  }
  update(dt, cam) {
    if (!this.pts || this.mode === 'clear') return;
    const snow = this.mode === 'snow', fall = snow ? 3.2 : this.mode === 'storm' ? 34 : 26, drift = snow ? 1.2 : 4, len = snow ? 0.12 : 0.9;
    const t = performance.now() / 1000, p = this.pos, s = this.seed, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    for (let i = 0; i < N; i++) {
      const x = ((s[i * 3] - cx + t * drift * 0.3) % BOX + BOX) % BOX - BOX / 2, y = (((s[i * 3 + 1] - cy - t * fall) % BOX) + BOX) % BOX - BOX / 2 * 0.6, z = ((s[i * 3 + 2] - cz) % BOX + BOX) % BOX - BOX / 2;
      p[i * 6] = cx + x; p[i * 6 + 1] = cy + y; p[i * 6 + 2] = cz + z;
      p[i * 6 + 3] = cx + x - drift * 0.02 * len; p[i * 6 + 4] = cy + y + len; p[i * 6 + 5] = cz + z;
    }
    this.pts.geometry.attributes.position.needsUpdate = true;
    if (this.mode === 'storm') {                                            // lightning flash + thunder
      this.nextBolt -= dt; if (this.nextBolt <= 0) { this.nextBolt = 5 + Math.random() * 9; this.flash = 1; this.g.audio.play('thunder'); }
      if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 3); this.veil.style.transition = 'none'; this.veil.style.background = '#cfe0ff'; this.veil.style.opacity = 0.25 * this.flash + 0.34 * (1 - this.flash); if (!this.flash) { this.veil.style.background = '#27313f'; this.veil.style.transition = 'opacity 1.2s'; } }
    }
  }
}
