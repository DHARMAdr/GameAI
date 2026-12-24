/*
 * web/js/save.js - settings, profile, save slots and the saved server list (all in localStorage)
 * -----------------------------------------------------------------------------------------------
 * WHY: you asked for working settings, a profile, and save/load that stays on the device.
 * HOW:
 *   - Everything is JSON in the browser's localStorage (also works in the desktop app).
 *   - Save slots 1..3. A save is written to a temporary key first and only then moved over
 *     the real slot, and the previous save is kept as a backup (".bak"). If the computer
 *     crashes in the middle of saving you never lose the old save.
 *   - Only what CHANGED is stored (the world itself is rebuilt from the seed), so a save is
 *     a few hundred KB. Loading validates the data; a damaged slot falls back to its backup.
 *   - exportSlot()/importSlot() let you copy a save to a file (and back) as extra safety.
 * IMPROVE: cloud sync, compress with CompressionStream, versioned migrations when the
 *      save format changes, and an auto-save timer with its own rotating slot.
 */

const P = 'cr_';
const read = (k, d) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch (e) { console.warn('storage write failed', k, e); return false; } };

export const DEFAULT_SETTINGS = {
  master: 0.8, music: 0.5, sfx: 0.8, sensitivity: 1, invertY: false, fov: 70,
  quality: 'high', gfxTier: 'auto', detailDist: 150, viewDist: 7000, lodScale: 2.4, vegDist: 460, vegDensity: 1, townDist: 3200, shadows: true, pixelRatio: 1, fpsCap: 60, showFps: true, bobbing: true, autosave: true,
  keys: { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', run: 'ShiftLeft', dive: 'ControlLeft', use: 'KeyF', craft: 'KeyR', sense: 'KeyH', power: 'KeyX', fly: 'KeyZ', time: 'KeyN', weather: 'KeyB', inventory: 'KeyI', map: 'KeyM', chat: 'KeyT', unstuck: 'KeyU', view: 'KeyV' },
};
export const QUALITY = {
  low:    { detailDist: 60, viewDist: 3500, lodScale: 1.6, vegDist: 260, vegDensity: 0.5, townDist: 1800, shadows: false, pixelRatio: 0.75 },
  medium: { detailDist: 100, viewDist: 5000, lodScale: 2.0, vegDist: 360, vegDensity: 0.8, townDist: 2400, shadows: true, pixelRatio: 1 },
  high:   { viewDist: 7000, lodScale: 2.4, vegDist: 460, vegDensity: 1, townDist: 3200, shadows: true, pixelRatio: 1 },
  ultra:  { viewDist: 11000, lodScale: 3.2, vegDist: 640, vegDensity: 1.3, townDist: 4200, shadows: true, pixelRatio: 1.5 },
};

export function loadSettings() { const s = read('settings', {}); if (s.keys && s.keys.sense === 'KeyG') s.keys.sense = 'KeyH'; /* G now opens the spell wheel */ return { ...DEFAULT_SETTINGS, ...s, keys: { ...DEFAULT_SETTINGS.keys, ...(s.keys || {}) } }; }
export function saveSettings(s) { return write('settings', s); }
export const DEFAULT_HERO = 'HUM_0001';   // new players start as a real 3D-PACK human, not the old boxy built-in hero
export function loadProfile() { const p = loadProfile0(); if (!p.character || p.character === 'explorer') p.character = DEFAULT_HERO; return p; }
function loadProfile0() { return { name: 'Explorer', color: '#c0392b', hat: 1, stats: { playtime: 0, crystals: 0, crafted: 0, coinsEarned: 0, distance: 0, saves: 0 }, ...read('profile', {}) }; }
export function saveProfile(p) { return write('profile', p); }

/* ---------- save slots ---------- */
export function slotMeta(n) { const s = read('save' + n, null); return s ? s.meta : null; }
export function anySave() { return [1, 2, 3].some((n) => slotMeta(n)); }
export function lastSlot() { return read('lastslot', 0); }
export function saveSlot(n, meta, data) {
  const json = JSON.stringify({ meta, data });
  try {
    localStorage.setItem(P + 'save' + n + '_tmp', json);                 // 1. write the new save under a temporary name
    const old = localStorage.getItem(P + 'save' + n);
    if (old) localStorage.setItem(P + 'save' + n + '_bak', old);          // 2. keep the previous one as backup
    localStorage.setItem(P + 'save' + n, json);                           // 3. replace the real slot
    localStorage.removeItem(P + 'save' + n + '_tmp');
    write('lastslot', n);
    return { ok: true, kb: Math.round(json.length / 1024) };
  } catch (e) { return { ok: false, error: String(e) }; }
}
export function loadSlot(n) {
  for (const key of ['save' + n, 'save' + n + '_bak']) {
    const s = read(key, null);
    if (s && s.data && s.data.state && s.meta && Number.isFinite(s.meta.seed)) return { ...s, fromBackup: key.endsWith('_bak') };
  }
  return null;
}
export function deleteSlot(n) { for (const k of ['save' + n, 'save' + n + '_bak', 'save' + n + '_tmp']) localStorage.removeItem(P + k); }
export function exportSlot(n) { const s = localStorage.getItem(P + 'save' + n); if (!s) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'application/json' })); a.download = `crystal-realms-slot${n}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
export function importSlot(n, text) { const s = JSON.parse(text); if (!s.meta || !s.data || !s.data.state) throw new Error('Not a Crystal Realms save'); localStorage.setItem(P + 'save' + n, JSON.stringify(s)); }

/* ---------- servers ---------- */
export function loadServers() { return read('servers', []); }
export function saveServers(l) { return write('servers', l); }
/* "192.168.1.5", "host:8787", "ws://host:8787", "https://host" -> { ws, http, label } */
export function parseAddress(input, securePage = false) {
  let s = String(input || '').trim(); if (!s) return null;
  s = s.replace(/^wss?:\/\//, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!s) return null;
  const hasPort = /:\d+$/.test(s);
  const host = hasPort ? s : s + ':8787';
  const tls = securePage;                                                // page on https => must use wss
  return { host, ws: (tls ? 'wss://' : 'ws://') + host, http: (tls ? 'https://' : 'http://') + host, label: host };
}

/* small generic key/value helpers (used for per-server inventories) */
export const getKV = (k, d) => read('kv_' + k, d);
export const setKV = (k, v) => write('kv_' + k, v);
