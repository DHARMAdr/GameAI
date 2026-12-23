/*
 * tools/make-audio.js - builds web/assets/audio from the free (CC0) sound packs
 * WHY: real recorded sounds feel far better than synthesized beeps, but the files must be small
 *      and legal. All sources below are CC0 (public domain). Run once:  node tools/make-audio.js <packs-dir>
 * HOW: for each game sound name we list one or more source files; ffmpeg turns them into small
 *      mono .ogg files, and a manifest.json tells audio.js which files belong to which sound.
 *      audio.js picks one at random (+ tiny pitch change) so repeats do not sound identical.
 * IMPROVE: add more variants per sound, add stereo ambience loops, and per-biome music.
 */
import fs from 'fs'; import path from 'path'; import cp from 'child_process'; import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packs = process.argv[2] || '/tmp/claude-0/npmdl';
const FM = packs + '/_fastmotion_sfx/package/sounds/', NF = packs + '/_netforge_asset-library-files/package/library/audio/';
const OUT = path.join(__dirname, '../web/assets/audio/');
fs.mkdirSync(OUT, { recursive: true });
/* game sound name -> [source files] (gain = loudness trim) */
const MAP = {
  coin: { src: [NF + 'sfx/coin.ogg'], gain: 0.8 },
  crystal: { src: [NF + 'sfx/gem.ogg', FM + 'shimmers/shimmer-short-sparkle.flac'], gain: 0.9 },
  craft: { src: [NF + 'sfx/confirm.ogg'], gain: 0.8 },
  place: { src: [FM + 'impacts/impact-medium-soft.flac'], gain: 0.8 },
  land: { src: [NF + 'sfx/land.ogg'], gain: 0.8 },
  click: { src: [NF + 'sfx/ui.ogg'], gain: 0.7 },
  hit: { src: [NF + 'sfx/hit.ogg', FM + 'impacts/impact-light-hard.flac'], gain: 0.9 },
  hurt: { src: [NF + 'sfx/hurt.ogg'], gain: 0.9 },
  step: { src: [NF + 'sfx/step.ogg'], gain: 0.6 },
  boom: { src: [FM + 'booms-and-bass/boom-hit-medium.flac', FM + 'booms-and-bass/boom-drop-medium.flac'], gain: 1 },
  thunder: { src: [FM + 'cinematic-hits/cinematic-thunder-big.flac'], gain: 1 },
  whoosh: { src: [FM + 'whooshes/whoosh-fast-medium.flac', FM + 'whooshes/whoosh-fast-hard.flac'], gain: 0.8 },
  frost: { src: [FM + 'shimmers/shimmer-medium-bright.flac'], gain: 0.9 },
  grow: { src: [FM + 'shimmers/shimmer-medium-soft.flac'], gain: 0.9 },
  blackhole: { src: [FM + 'booms-and-bass/bass-sub-drop-long.flac'], gain: 1 },
  crumble: { src: [FM + 'impacts/impact-heavy-soft.flac', FM + 'booms-and-bass/bass-rumble-medium.flac'], gain: 0.9 },
  fall: { src: [FM + 'impacts/impact-deep-soft.flac'], gain: 0.8 },
  roar: { src: [FM + 'booms-and-bass/bass-rumble-long.flac', FM + 'cinematic-hits/cinematic-drum-big.flac'], gain: 1 },
  boss: { src: [NF + 'sfx/boss.ogg'], gain: 0.9 },
  levelup: { src: [NF + 'sfx/level_up.ogg'], gain: 0.9 },
  dash: { src: [NF + 'sfx/dash.ogg'], gain: 0.8 },
};
const manifest = { sounds: {}, music: { battle: 'battle.mp3' } };
for (const [name, def] of Object.entries(MAP)) {
  manifest.sounds[name] = { files: [], gain: def.gain };
  def.src.forEach((s, i) => {
    if (!fs.existsSync(s)) { console.log('missing', s); return; }
    const f = `${name}${i}.ogg`;
    cp.execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', s, '-t', '4', '-ac', '1', '-ar', '32000', '-c:a', 'libvorbis', '-q:a', '3', OUT + f]);
    manifest.sounds[name].files.push(f);
  });
}
fs.copyFileSync(NF + 'music/battle_theme_a.mp3', OUT + 'battle.mp3');
fs.writeFileSync(OUT + 'manifest.json', JSON.stringify(manifest, null, 1));
fs.writeFileSync(OUT + 'CREDITS.txt', 'All audio here is CC0 1.0 (public domain).\nSources: npm packages @fastmotion/sfx (CC0 SFX) and @netforge/asset-library-files (CC0 sfx + battle theme).\nThe full CC0 text: https://creativecommons.org/publicdomain/zero/1.0/\n');
console.log('done', Object.keys(manifest.sounds).length, 'sounds');
