/*
 * web/js/pixelfx3d.js - shows the "pixelfx" pixel-art effects (fire, explosions, lightning...) inside the 3D world
 * ----------------------------------------------------------------------------------------
 * WHY: the DHARMAdr/Game-effects-pixelfx library has 244 hand-made effects (fireball, big explosion,
 *      frost nova, lightning strike...). They draw into a small 2D pixel picture, one picture per
 *      animation frame. Our game is 3D, so we turn each picture into a texture on a flat card (a
 *      "billboard") that always faces the camera - or lies flat on the ground for circles and rings.
 * HOW:
 *   1. play('fire/fireball', {...}) loads the effect file the first time (dynamic import) and caches it.
 *   2. createFx() from pixelfx makes a running effect; every 1/20 s we call update() + draw() into a
 *      frame (two layers: colour + glow), composite() converts that into RGBA bytes, and we copy the
 *      bytes into a canvas that is the card's texture. NearestFilter keeps the crisp pixel look.
 *   3. Looping effects (flames, tornados) run until you call handle.stop(); one-shots end by themselves.
 *   4. A per-frame time budget (BUDGET_MS) and a cap on live effects (MAX_LIVE) keep the game near 30 FPS:
 *      if drawing is too slow, some effects simply refresh a little less often.
 * IMPROVE: render big effects at half resolution on weak phones, share one atlas texture between
 *      effects, and add an option to tint effects with the biome's light colour.
 */
import * as THREE from 'three';
import { createFrame, clearFrame, createFx, composite } from '../vendor/pixelfx/core/index.js';

const FPS = 20, BUDGET_MS = 5, MAX_LIVE = 24;
const modCache = new Map();                           // id -> module promise (each effect file is loaded once)
const loadMod = (id) => { if (!modCache.has(id)) modCache.set(id, import(`../vendor/pixelfx/fx/${id}.js`)); return modCache.get(id); };

export class Fx3D {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera; this.live = [];
    this.q = new THREE.Quaternion(); this.qz = new THREE.Quaternion(); this.z = new THREE.Vector3(0, 0, 1);
    this.flip = new THREE.Vector3(); this.right = new THREE.Vector3(); this.up = new THREE.Vector3();
  }

  /* Start an effect.
     id        'category/name' (see web/vendor/pixelfx/fx)
     pos       THREE.Vector3 where the effect's origin pixel sits (feet of a flame, centre of an explosion)
     mpp       metres per pixel: how big the effect looks in the world (0.05 = a 136 px fireball is 6.8 m wide)
     mode      'billboard' (faces the camera) or 'ground' (lies flat, for circles)
     dir       billboard only: a world direction (THREE.Vector3). Effects that shoot to the right (fire breath) are
               turned on screen so they point along it.
     opts      options passed to the effect itself (palette, radius, seed...)
     life      seconds before a looping effect is stopped automatically (default: never)
     Returns a handle: { pos, dir, stop(), alive } - move pos each frame to make the effect travel. */
  play(id, o = {}) {
    const h = { id, pos: (o.pos || new THREE.Vector3()).clone(), dir: o.dir ? o.dir.clone() : null, alive: true, ready: false, fx: null, stop() { h.stopReq = true; if (h.fx) h.fx.stop(); } };
    h.o = o; h.age = 0; h.acc = 1;
    loadMod(id).then((mod) => this.start(h, mod)).catch((e) => { h.alive = false; console.warn('fx failed', id, e); });
    return h;
  }

  start(h, mod) {
    if (!h.alive) return;
    const m = mod.meta, o = h.o, [w, hh] = m.size, [ox, oy] = m.origin;
    h.frame = createFrame(w, hh, 0, 0);
    h.fx = createFx(mod, { x: ox, y: oy, ...(o.opts || {}) });
    h.canvas = document.createElement('canvas'); h.canvas.width = w; h.canvas.height = hh;
    h.ctx = h.canvas.getContext('2d'); h.img = h.ctx.createImageData(w, hh);
    h.tex = new THREE.CanvasTexture(h.canvas); h.tex.magFilter = h.tex.minFilter = THREE.NearestFilter; h.tex.generateMipmaps = false; h.tex.colorSpace = THREE.SRGBColorSpace;
    const mpp = o.mpp || 0.05;
    /* the card is w x h pixels; its geometry is shifted so the ORIGIN pixel is at the mesh position */
    const geo = new THREE.PlaneGeometry(w * mpp, hh * mpp);
    const ground = o.mode === 'ground';
    if (ground) { geo.rotateX(-Math.PI / 2); geo.translate((w / 2 - ox) * mpp, 0.08, (hh / 2 - oy) * mpp); }
    else geo.translate((w / 2 - ox) * mpp, (oy - hh / 2) * mpp, 0);
    h.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: h.tex, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, opacity: o.opacity ?? 1 }));
    h.mesh.renderOrder = 15; h.mesh.frustumCulled = false; h.ground = ground; h.mesh.position.copy(h.pos);
    this.scene.add(h.mesh); h.ready = true;
    this.live.push(h);
    if (h.stopReq) h.fx.stop();
    if (this.live.length > MAX_LIVE) this.kill(this.live[0]);               // too many: drop the oldest
    this.redraw(h, 0.0001);
  }

  redraw(h, dt) {
    h.fx.update(dt); clearFrame(h.frame); h.fx.draw(h.frame);
    composite(h.frame, h.img.data, null, 1);
    h.ctx.putImageData(h.img, 0, 0); h.tex.needsUpdate = true;
  }

  kill(h) {
    h.alive = false; if (!h.mesh) return;
    this.scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose(); h.tex.dispose(); h.mesh = null;
    const i = this.live.indexOf(h); if (i >= 0) this.live.splice(i, 1);
  }

  /* every game frame: face the camera, move with the handle, and refresh pictures within the time budget */
  update(dt) {
    const t0 = performance.now(), cam = this.camera;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const h = this.live[i]; if (!h.mesh) continue;
      h.age += dt; h.acc += dt; h.mesh.position.copy(h.pos);
      if (!h.ground) {
        this.q.copy(cam.quaternion);
        if (h.dir) {                                                // turn the picture so "right" points along the world direction
          this.right.set(1, 0, 0).applyQuaternion(cam.quaternion); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
          const ang = Math.atan2(h.dir.dot(this.up), h.dir.dot(this.right));
          this.qz.setFromAxisAngle(this.z, ang); this.q.multiply(this.qz);
        }
        h.mesh.quaternion.copy(this.q);
      }
      if (h.o.life && h.age > h.o.life && !h.stopReq) h.stop();
      if (h.acc >= 1 / FPS && (performance.now() - t0 < BUDGET_MS || h.acc > 0.25)) { this.redraw(h, Math.min(h.acc, 0.1)); h.acc = 0; }
      if (h.fx.done()) this.kill(h);
    }
  }

  clear() { for (const h of [...this.live]) this.kill(h); for (const h of this.live) h.alive = false; this.live.length = 0; }
}
