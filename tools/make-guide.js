/* tools/make-guide.js - builds docs/COMPLETE_GAME_GUIDE.md from PROJECT.md, ROADMAP, MOBILE and the 3D-PACK catalog.
 * WHY: one file with everything (history, plans, systems, every character) that can be handed to Claude.
 * HOW: reads the markdown files and web/assets/pack/catalog.json, writes tables grouped by type and sub-category.
 * IMPROVE: add screenshots, per-character quest roles, and auto-run it in the build workflow. */
import fs from 'fs'; import path from 'path'; import { execSync } from 'child_process'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cat = JSON.parse(rd('web/assets/pack/catalog.json')), L = cat.list || cat;
let out = '# Crystal Realms - COMPLETE GAME GUIDE\nGenerated file: project history, systems, plans, mobile notes and every playable character. Hand it to Claude to continue the game.\n\n';
out += '---\n\n' + rd('PROJECT.md').replace(/^# .*\n/, '## PART 1 - PROJECT HISTORY AND ARCHITECTURE\n') + '\n\n---\n\n## PART 2 - PLANS (ROADMAP)\n' + rd('docs/ROADMAP.md').replace(/^# .*\n/, '') + '\n\n---\n\n## PART 3 - MOBILE AND BUILDS\n' + rd('docs/MOBILE.md').replace(/^# .*\n/, '') + '\n\n---\n\n## PART 4 - CHARACTER CATALOG (3D-PACK, ' + L.length + ' models)\n';
out += 'Any HUM_ / MON_ / ANI_ id can be chosen as your hero. All others act as villagers (humans), wildlife (animals) or monsters. Columns: id, name, role, height (m), movement, temperament, size.\n';
for (const g of ['human', 'animal', 'monster']) {
  const G = L.filter((c) => c.g === g); out += `\n### ${g.toUpperCase()} (${G.length})\n`;
  const subs = [...new Set(G.map((c) => c.sub))];
  for (const s of subs) {
    out += `\n**${s}**\n\n| id | name | role | h | move | temper | size |\n|---|---|---|---|---|---|---|\n`;
    for (const c of G.filter((x) => x.sub === s)) out += `| ${c.id} | ${c.n} | ${c.role || ''} | ${c.h} | ${c.mv || ''} | ${c.t || ''} | ${c.size || ''} |\n`;
  }
}
out += '\n---\n\n## PART 5 - FILE MAP\n```\n' + execSync('cd ' + root + ' && find web/js web/shared server desktop tools docs .github -type f | sort').toString() + '```\n';
fs.writeFileSync(path.join(root, 'docs/COMPLETE_GAME_GUIDE.md'), out); console.log('guide lines', out.split('\n').length);
