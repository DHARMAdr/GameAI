/*
 * tools/copy-vendor.js - copies three.js into web/vendor so the game works with NO internet
 * WHY: loading three.js from a CDN would break offline play and the desktop app.
 * HOW: `npm run vendor` (runs automatically after `npm install` through postinstall).
 * IMPROVE: use a bundler (Vite) later to shrink and tree-shake the code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'node_modules/three');
const to = path.join(root, 'web/vendor/three');
fs.mkdirSync(to, { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(from, 'build', f), path.join(to, f));
fs.mkdirSync(path.join(to, 'addons/utils'), { recursive: true });
fs.copyFileSync(path.join(from, 'examples/jsm/utils/BufferGeometryUtils.js'), path.join(to, 'addons/utils/BufferGeometryUtils.js'));
fs.mkdirSync(path.join(to, 'addons/loaders'), { recursive: true });   // GLB model loader + clone helper for the 3D-PACK creatures
fs.copyFileSync(path.join(from, 'examples/jsm/loaders/GLTFLoader.js'), path.join(to, 'addons/loaders/GLTFLoader.js'));
fs.copyFileSync(path.join(from, 'examples/jsm/utils/SkeletonUtils.js'), path.join(to, 'addons/utils/SkeletonUtils.js'));
console.log('three.js copied to web/vendor/three');
