/*
 * tools/make-precache.js - lists every game file for the service worker (web/precache.json)
 * WHY: so the installed PWA can work offline even for files the player has not opened yet.
 * HOW: `node tools/make-precache.js` walks web/ and writes the list. Run by the Pages workflow and `npm run build:web`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web');
const out = [];
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else out.push(path.relative(web, p).split(path.sep).join('/')); } };
walk(web);
const skip = new Set(['precache.json', 'sw.js']);
fs.writeFileSync(path.join(web, 'precache.json'), JSON.stringify(out.filter((f) => !skip.has(f) && !f.startsWith('assets/pack/models/') && !f.endsWith('.md') && !f.endsWith('LICENSE')).sort()));
console.log('precache list:', out.length, 'files');
