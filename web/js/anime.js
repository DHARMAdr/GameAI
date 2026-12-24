/*
 * web/js/anime.js - turns the stylized pack humanoids into "anime style" characters at load time
 * ----------------------------------------------------------------------------------------
 * WHY: the 3D-PACK people are simple mannequin shapes. We cannot swap their meshes at runtime, but we CAN
 *      change how they are drawn so they read as anime/cel-shaded characters:
 *        1. toon (cel) shading: lighting is cut into 3 flat bands instead of a smooth gradient
 *        2. ink outline: a slightly bigger black copy drawn behind each part (the "inverted hull" trick)
 *        3. a face: big glossy anime eyes, small brows and a mouth stuck on the front of the Head part
 *        4. hair: a rounded cap with a fringe and (for some looks) a ponytail, coloured per character
 *      Colours come from the character id, so every hero/villager gets a different hair and eye colour.
 * HOW: animeify(creature) walks the part tree once. Geometry is shared, only materials/meshes are added,
 *      so it is cheap (one extra draw per part). Switch it off in Settings > "Anime look".
 * IMPROVE: real Blender-made heads (UV face textures), blend-shape blinks, hair physics (bone chains),
 *      normal-map skin, eye highlights that follow the camera, and per-character outfit palettes.
 */
import * as THREE from 'three';

/* a 3-step light ramp for the toon material (dark / mid / bright) - nearest filter keeps the bands crisp */
let ramp = null;
function getRamp() {
  if (!ramp) { ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true; }
  return ramp;
}
/* outline material: pushes every vertex outwards along its normal and draws only the back faces in dark ink */
const inkMat = new THREE.MeshBasicMaterial({ color: 0x14101c, side: THREE.BackSide });
inkMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * 0.012;'); };

const HAIR = [0x2b1d16, 0x5a3a22, 0xc9a24a, 0xd8d8e8, 0x3a5ad6, 0xc2386a, 0x2f9a6a, 0x7a3fd0, 0xe0662a, 0x111118];
const EYES = [0x3aa0ff, 0x2fbf71, 0xb04bff, 0xff7a3a, 0xe8c230, 0xff4a6a, 0x4ad8d8];
const hash = (s) => { let h = 7; for (const c of s) h = (h * 33 + c.charCodeAt(0)) | 0; return Math.abs(h); };

/* swap every material for a toon one that keeps the original colour */
function toonify(root) {
  const outlines = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.anime) return; o.userData.anime = true;
    const m = o.material, c = m.color ? m.color.clone() : new THREE.Color(0xdddddd);
    o.material = new THREE.MeshToonMaterial({ color: c, map: m.map || null, gradientMap: getRamp(), emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0) });
    if (!o.isSkinnedMesh) { const ink = new THREE.Mesh(o.geometry, inkMat); ink.userData.anime = true; ink.renderOrder = -1; outlines.push([o, ink]); }
  });
  for (const [o, ink] of outlines) o.add(ink);
}

/* build the face + hair on the Head part. Sizes come from the head's own bounding box. */
function addFace(head, seed) {
  /* the pack head already has tiny eyes/brows/hair bits. Keep only the biggest mesh (the skull) and measure it. */
  const meshes = []; head.traverse((o) => { if (o.isMesh && !o.userData.anime) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox, sz = bb.getSize(new THREE.Vector3()); meshes.push({ o, bb, vol: sz.x * sz.y * sz.z }); } });
  meshes.sort((p, q) => q.vol - p.vol); const sk = meshes[0]; for (const m of meshes.slice(1)) m.o.visible = false;
  const ctr = sk ? sk.bb.getCenter(new THREE.Vector3()).add(sk.o.position) : new THREE.Vector3(0, 0, 0);
  const r = sk ? sk.bb.getSize(new THREE.Vector3()).x / 2 : 0.2;
  const front = ctr.z + r * 0.98, hairCol = HAIR[seed % HAIR.length], eyeCol = EYES[(seed >> 3) % EYES.length];
  const g = new THREE.Group(); g.userData.anime = true; g.position.copy(ctr);
  const eyeGeo = new THREE.SphereGeometry(r * 0.17, 16, 12), irisGeo = new THREE.SphereGeometry(r * 0.12, 16, 12), glintGeo = new THREE.SphereGeometry(r * 0.04, 8, 6);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff }), iris = new THREE.MeshBasicMaterial({ color: eyeCol }), dark = new THREE.MeshBasicMaterial({ color: 0x14101c });
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(s * r * 0.36, r * 0.02, front - ctr.z - r * 0.1); eye.scale.set(1, 1.35, 0.45);
    const w = new THREE.Mesh(eyeGeo, white), i = new THREE.Mesh(irisGeo, iris), p = new THREE.Mesh(glintGeo, dark), gl = new THREE.Mesh(glintGeo, white);
    i.position.z = r * 0.05; p.position.z = r * 0.11; p.scale.setScalar(1.6); gl.position.set(r * 0.04, r * 0.06, r * 0.13);
    eye.add(w, i, p, gl);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.045, r * 0.04), dark); brow.position.set(s * r * 0.36, r * 0.33, front - ctr.z - r * 0.02); brow.rotation.z = -s * 0.15;
    g.add(eye, brow);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(r * 0.14, r * 0.035, r * 0.03), dark); mouth.position.set(0, -r * 0.4, front - ctr.z - r * 0.02); g.add(mouth);
  /* hair: a cap over the top-back of the head, a fringe over the forehead, optional ponytail */
  const hairMat = new THREE.MeshToonMaterial({ color: hairCol, gradientMap: getRamp() });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat); cap.position.set(0, r * 0.05, -r * 0.05); cap.rotation.x = -0.25;
  g.add(cap);
  for (let k = -2; k <= 2; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.5, 6), hairMat); f.position.set(k * r * 0.3, r * 0.62, front - ctr.z - r * 0.18); f.rotation.x = Math.PI * 0.95; f.rotation.z = k * 0.12; g.add(f); }
  if (seed % 3 !== 0) { const tail = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.16, r * 1.1, 4, 8), hairMat); tail.position.set(0, -r * 0.3, -r * 1.05); tail.rotation.x = 0.25; g.add(tail); }
  head.add(g);
  for (const m of g.children) if (m.isMesh) { const ink = new THREE.Mesh(m.geometry, inkMat); ink.userData.anime = true; if (m.material === hairMat) m.add(ink); }
}

/* main entry: call once per freshly loaded pack humanoid (a Creature from creatures.js) */
/* Face + hair are OFF by default: the pack heads differ a lot (helmets, hats, masks) so a generic face
   landed in the wrong place in tests. Set to true to experiment; real fix = new head meshes from Blender. */
export const FACE = false;
export function animeify(creature, id = '') {
  if (!creature || creature.anime) return creature; creature.anime = true;
  try {
    toonify(creature.root);
    const head = creature.parts.find((p) => p.kind === 'head' && /^Head$/.test(p.o.name));
    if (head && FACE) addFace(head.o, hash(id || creature.entry.id));
  } catch (e) { console.warn('anime look skipped', e); }
  return creature;
}
