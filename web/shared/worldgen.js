/*
 * shared/worldgen.js - builds the whole 100 x 100 km world (50 km country + 25 km sea each side) from ONE number (the seed)
 * ---------------------------------------------------------------------------------
 * WHY this file exists:
 *   The server, every player and the offline game must see the same mountains,
 *   lakes, villages and crystals. Instead of saving a giant map, we write
 *   *formulas*. Give the formulas an x,z position and they answer "how high is
 *   the ground here?", "which biome is this?", "which crystals grow here?".
 *
 * HOW it works (big picture):
 *   1. An Australia-shaped outline (lat/lon points) is turned into a land mask,
 *      then into a "distance to coast" grid (the SDF). Positive = inland.
 *   2. height(x,z) = coast shape + hills + mountain ranges + volcano + lakes
 *      + flat plateaus under towns + player terrain edits.
 *   3. biomeAt() reads height + a simple climate (temperature, moisture).
 *   4. Settlements (cities, villages, ruins), caves, waterfalls and crystal
 *      fields are placed with the seeded random generator, so they never move.
 *
 * HOW TO IMPROVE:
 *   - Add real rivers (flow accumulation) instead of only lakes + waterfalls.
 *   - Replace the hand-drawn outline with a real Australia heightmap image.
 *   - Cache height() in tiles (typed arrays) if the CPU becomes the bottleneck.
 */

import { clamp, lerp, smoothstep, makeNoise, fbm, makeRng, hash2 } from './util.js';
import { WORLD_SIZE, LAND_SIZE, SEA_MARGIN, SEA_LEVEL, BIOMES, ELEMENT_IDS } from './constants.js';

/* ---------- Australia outline (lon, lat) - simplified, clockwise from Cape York ---------- */
const MAINLAND = [
  [142.5, -10.7], [143.6, -13.8], [144.5, -14.6], [145.4, -15.0], [145.9, -17.0], [146.4, -18.9],
  [148.3, -20.2], [149.6, -21.8], [150.8, -23.2], [152.0, -24.8], [153.1, -25.9], [153.6, -28.2],
  [153.0, -30.6], [152.3, -32.4], [151.3, -33.8], [150.5, -35.4], [150.0, -37.0], [148.0, -37.9],
  [146.4, -39.1], [145.0, -38.5], [144.1, -38.3], [142.0, -38.3], [140.4, -37.6], [139.6, -36.2],
  [138.5, -35.5], [138.2, -34.0], [137.6, -33.3], [137.4, -34.6], [136.0, -34.9], [135.5, -34.5],
  [134.2, -32.9], [131.2, -31.6], [129.0, -31.7], [126.0, -32.3], [123.7, -33.8], [121.9, -33.9],
  [119.5, -34.9], [117.9, -35.0], [115.7, -34.3], [115.0, -33.3], [115.7, -31.8], [114.9, -29.6],
  [113.5, -26.5], [113.7, -24.0], [114.3, -22.1], [116.5, -20.7], [119.0, -20.0], [121.5, -19.0],
  [122.2, -17.5], [123.6, -16.5], [125.5, -14.6], [127.5, -14.0], [129.4, -14.9], [130.4, -12.6],
  [132.5, -11.5], [135.0, -12.2], [136.8, -12.2], [136.0, -13.9], [135.6, -15.3], [137.5, -16.1],
  [139.5, -17.5], [140.8, -17.4], [141.5, -15.0], [141.7, -13.0],
];
const TASMANIA = [[144.7, -40.7], [146.5, -41.0], [148.3, -40.9], [148.2, -42.3], [147.0, -43.6], [145.8, -43.3], [145.2, -42.2]];

const S = 1150;                                  // metres per degree on our map (country is ~48 km wide)
const toX = (lon) => (lon - 112) * S + SEA_MARGIN + 1200;      // the country sits in the middle of the sea
const toZ = (lat) => (-9.5 - lat) * S + SEA_MARGIN + 3500;
const K = S / 560;                               // how much bigger everything is than the first 25 km map
/* Convert a (lon,lat) pair into map metres. Exported so features can be placed geographically. */
export const geo = (lon, lat) => ({ x: toX(lon), z: toZ(lat) });

/* ---------- big feature definitions (positions in lon/lat so they match real Australia) ---------- */
const RANGE_DEFS = [
  { id: 'alps',     name: 'Snow Mountains',   lon: 147.2, lat: -36.6, r: 2400, h: 660, kind: 'snow' },
  { id: 'tasalps',  name: 'Tarn Peaks',       lon: 146.4, lat: -41.8, r: 1500, h: 400, kind: 'snow' },
  { id: 'macdon',   name: 'Redrock Ranges',   lon: 132.5, lat: -23.8, r: 2600, h: 330, kind: 'rock' },
  { id: 'daintree', name: 'Mistveil Highlands', lon: 145.4, lat: -16.4, r: 2200, h: 420, kind: 'jungle' },
  { id: 'kimber',   name: 'Kimber Bluffs',    lon: 126.5, lat: -16.6, r: 2000, h: 300, kind: 'rock' },
  { id: 'darling',  name: 'Darling Scarp',    lon: 116.6, lat: -32.0, r: 1500, h: 260, kind: 'forest' },
  { id: 'flinders', name: 'Flinders Teeth',   lon: 138.8, lat: -31.3, r: 1700, h: 340, kind: 'rock' },
];
const VOLCANO_DEF = { lon: 143.9, lat: -22.6, r: 2000, h: 600, craterR: 170, craterDepth: 110 };

const LAKE_DEFS = [
  { id: 'eyre',     name: 'Lake Saltglass',   lon: 137.2, lat: -28.4, rx: 1500, rz: 800, depth: 6,  salt: true },
  { id: 'gairdner', name: 'Lake Whitepan',    lon: 135.7, lat: -32.3, rx: 900,  rz: 500, depth: 5,  salt: true },
  { id: 'alpine',   name: 'Lake Glacier',     lon: 147.5, lat: -36.0, rx: 480,  rz: 380, depth: 22 },
  { id: 'jungle',   name: 'Lake Emerald',     lon: 145.6, lat: -17.2, rx: 620,  rz: 460, depth: 18 },
  { id: 'topend',   name: 'Lake Billabong',   lon: 132.4, lat: -13.5, rx: 720,  rz: 420, depth: 12 },
  { id: 'swforest', name: 'Lake Karri',       lon: 116.9, lat: -33.9, rx: 520,  rz: 360, depth: 14 },
  { id: 'oasis',    name: 'Oasis of Dunes',   lon: 133.6, lat: -25.2, rx: 300,  rz: 230, depth: 9  },
  { id: 'tasmere',  name: 'Tarn Mere',        lon: 146.4, lat: -41.1, rx: 420,  rz: 300, depth: 16 },
  { id: 'coastal',  name: 'Lagoon of Gulls',  lon: 151.6, lat: -29.5, rx: 520,  rz: 340, depth: 8  },
];

/* Hints: where we ask for settlements. The finder searches nearby for flat dry land. */
const CITY_HINTS = [
  ['Port Sundown', 151.2, -33.9], ['Marlowe Bay', 144.9, -37.9], ['Westhaven', 115.9, -32.1],
  ['Brisbane Landing', 153.0, -27.5], ['Newhaven', 138.6, -35.0], ['Northgate Harbour', 130.9, -12.6],
  ['Cairnsmouth', 145.8, -16.9], ['Dustport', 118.6, -20.3], ['Crown Hollow', 149.1, -35.4], ['Silverlake Reach', 142.0, -34.0],
  ['Gold Ridge', 121.5, -30.8], ['Lantern Bay', 147.0, -19.3],
];
const VILLAGE_HINTS = [
  ['Ashford', 149.0, -35.3], ['Bramley Cross', 147.0, -36.2], ['Fennwick', 145.5, -16.8], ['Millbrook', 146.0, -19.0],
  ['Thornby', 141.5, -37.8], ['Coldwater', 146.3, -41.5], ['Dunmore', 133.8, -25.4], ['Redstone Camp', 132.2, -23.4],
  ['Kettle Creek', 139.0, -31.8], ['Oakham', 117.2, -33.6], ['Saltmarsh', 137.0, -29.4], ['Larkspur', 150.9, -29.0],
  ['Greywater', 134.0, -14.0], ['Heathfield', 127.0, -31.5], ['Pinewood', 121.0, -33.0], ['Ember Hollow', 143.7, -22.9],
  ['Cloudrest', 147.5, -36.9], ['Windmere', 125.0, -18.0],
  ['Marrow Creek', 151.5, -32.0], ['Fox Glen', 143.0, -36.5], ['Reedhaven', 140.5, -33.0], ['Stonehaven', 135.0, -33.0],
  ['Palmgrove', 142.0, -11.5], ['Thistledown', 148.5, -26.0], ['Sandgate', 126.0, -26.0], ['Willowmere', 118.0, -34.0],
  ['Ironbark', 120.0, -26.0], ['Seabreeze', 153.0, -29.5], ['Cobalt Ridge', 134.0, -20.0], ['Emu Plains', 130.0, -27.0],
  ['Brightwater', 145.0, -23.5], ['Hartley Cross', 149.5, -22.0], ['Crescent Shore', 127.5, -14.5], ['Kingfisher', 132.0, -12.5],
  ['Mossbank', 146.0, -38.5], ['Highpoint', 148.2, -41.0],
];
const RUIN_HINTS = [
  ['Old Kharn Ruins', 134.5, -24.0], ['Sunken Temple', 142.0, -14.5], ['Hollow Keep', 130.0, -19.0], ['Dune Obelisk', 128.0, -26.5],
  ['Frostgate Remains', 147.9, -36.7], ['Mistveil Shrine', 145.0, -15.8], ['Cinder Citadel', 143.5, -22.0], ['Lost Observatory', 119.5, -28.5],
  ['Tarn Chapel', 146.8, -41.6], ['Obsidian Gate', 124.0, -22.0], ['Stormwatch Tower', 139.5, -24.0], ['Pale Cathedral', 136.0, -19.5],
  ['Drowned Library', 141.0, -17.0], ['Giant Skeleton Hill', 121.0, -24.0],
];

export class World {
  constructor(seed = 1337) {
    this.seed = seed | 0;
    this.noise = makeNoise(this.seed);
    this.noiseB = makeNoise(this.seed ^ 0x5bd1e995);
    this.noiseC = makeNoise(this.seed ^ 0x27d4eb2d);
    this.edits = [];            // terrain changes made by players (earth crystal)
    this.editListeners = [];
    this._buildLandMask();
    this.ranges = RANGE_DEFS.map((d) => ({ ...d, r: d.r * K, h: d.h * 1.35, ...geo(d.lon, d.lat) }));
    const v = VOLCANO_DEF;
    this.volcano = { ...v, r: v.r * K, h: v.h * 1.4, craterR: v.craterR * K, craterDepth: v.craterDepth * 1.3, ...geo(v.lon, v.lat) };
    this.lakes = LAKE_DEFS.map((d, i) => ({ ...d, rx: d.rx * K, rz: d.rz * K, ...geo(d.lon, d.lat), rot: 0.4 + i * 0.37, pool: false }));
    this._scatterPonds();
    this._levelLakes();
    this.settlements = [];
    this._placeSettlements();
    this.peaks = [];
    this._findPeaks();
    this.waterfalls = [];
    this.caves = [];
    this._placeWaterfalls();
    this._placeCaves();
  }

  /* ================= land mask + coast distance ================= */
  _buildLandMask() {
    const N = (this.N = 800), cell = (this.cell = WORLD_SIZE / N);
    const poly = (pts) => pts.map(([lo, la]) => [toX(lo), toZ(la)]);
    const polys = [poly(MAINLAND), poly(TASMANIA)];
    const inside = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * cell, z = (j + 0.5) * cell;
        let hit = 0;
        for (const p of polys) {
          let c = false;
          for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
            const [xa, za] = p[a], [xb, zb] = p[b];
            if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
          }
          if (c) { hit = 1; break; }
        }
        inside[j * N + i] = hit;
      }
    }
    /* chamfer distance transform, once for land->sea and once for sea->land */
    const dist = (target) => {
      const d = new Float32Array(N * N).fill(1e9);
      for (let k = 0; k < N * N; k++) if (inside[k] === target) d[k] = 0;
      const w1 = 1, w2 = 1.4142;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * N + i; let v = d[k];
        if (i > 0) v = Math.min(v, d[k - 1] + w1);
        if (j > 0) { v = Math.min(v, d[k - N] + w1); if (i > 0) v = Math.min(v, d[k - N - 1] + w2); if (i < N - 1) v = Math.min(v, d[k - N + 1] + w2); }
        d[k] = v;
      }
      for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
        const k = j * N + i; let v = d[k];
        if (i < N - 1) v = Math.min(v, d[k + 1] + w1);
        if (j < N - 1) { v = Math.min(v, d[k + N] + w1); if (i < N - 1) v = Math.min(v, d[k + N + 1] + w2); if (i > 0) v = Math.min(v, d[k + N - 1] + w2); }
        d[k] = v;
      }
      return d;
    };
    const toSea = dist(0), toLand = dist(1);
    const sdf = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) sdf[k] = inside[k] ? toSea[k] * cell : -toLand[k] * cell;
    /* a few blur passes so the coast is smooth, not stair-stepped */
    let a = sdf, b = new Float32Array(N * N);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii < N && jj < N) { s += a[jj * N + ii]; c++; }
        }
        b[j * N + i] = s / c;
      }
      [a, b] = [b, a];
    }
    this.sdf = a;
  }

  /* signed distance to the coast in metres (positive = land), with jagged coastline noise */
  coastDist(x, z) {
    /* wobble the coast; the "ridged" term (1-|n|)^3 makes sharp capes, spits and inlets */
    const sharp = Math.pow(1 - Math.abs(this.noiseC(x / 2900 + 9, z / 2900)), 3) * 900;
    const wx = x + this.noiseB(x / 3400, z / 3400) * 800 + this.noiseB(x / 700, z / 700) * 140 + sharp * Math.sign(this.noiseB(x / 1900, z / 1900));
    const wz = z + this.noiseC(x / 3400, z / 3400) * 800 + this.noiseC(x / 700, z / 700) * 140 + sharp * Math.sign(this.noiseC(x / 1900 + 3, z / 1900));
    const N = this.N, cell = this.cell;
    const fx = clamp(wx / cell - 0.5, 0, N - 1.001), fz = clamp(wz / cell - 0.5, 0, N - 1.001);
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    const s = this.sdf, k = j * N + i;
    return lerp(lerp(s[k], s[k + 1], tx), lerp(s[k + N], s[k + N + 1], tx), tz);
  }

  /* ================= climate ================= */
  temperature(x, z, h) {
    const lat = clamp((z - SEA_MARGIN - 2500) / (LAND_SIZE * 0.8), 0, 1);   // 0 = north (hot), 1 = south (cool)
    return 1.05 - lat * 0.72 + this.noiseC(x / 13000, z / 13000) * 0.1 - Math.max(0, h) * 0.00055;
  }
  moisture(x, z, d) {
    const coastal = Math.exp(-Math.max(d, 0) / 4800);
    let m = 0.14 + 0.5 * coastal + this.noiseB(x / 10400, z / 10400) * 0.14;
    const g = (lon, lat, r, a) => { const p = geo(lon, lat); const dd = Math.hypot(x - p.x, z - p.z); r *= K; return a * Math.exp(-(dd * dd) / (r * r)); };
    m += g(145.5, -16.5, 3600, 0.55) + g(131.5, -13.0, 3200, 0.35) + g(149.5, -37.0, 2600, 0.25) + g(116.0, -34.0, 2200, 0.3) + g(146.4, -42.0, 2000, 0.3);
    m -= g(133.0, -25.0, 5200, 0.18);                  // dry heart of the continent
    return m;
  }

  /* ================= terrain height ================= */
  /* Height WITHOUT lakes, settlements or edits. Used as the "natural" ground. */
  heightBase(x, z) {
    const d = this.coastDist(x, z);
    let h;
    if (d < 0) {
      /* sea: a shelf near the coast, deeper far away */
      h = -(1 - Math.exp(d / 140)) * 7 + d * 0.035 - 1;
      h = Math.max(h, -140);
      h += this.noise(x / 500, z / 500) * 1.5;
      return h;
    }
    const beach = smoothstep(0, 70, d);
    h = beach * beach * 3.2;
    const inland = smoothstep(40, 700, d);
    h += smoothstep(60, 4400, d) * 26;
    h += fbm(this.noise, x / 4200, z / 4200, 4) * 40 * inland;
    h += fbm(this.noiseB, x / 330, z / 330, 4) * 8 * inland;
    h += this.noiseC(x / 55, z / 55) * 0.9 * inland;
    /* desert dunes: only where it is dry */
    const m = this.moisture(x, z, d);
    const dry = smoothstep(0.32, 0.12, m);
    if (dry > 0) {
      const n = this.noiseB(x / 140 + this.noiseC(x / 400, z / 400) * 2, z / 230);
      h += (1 - Math.abs(n)) * (1 - Math.abs(n)) * 7 * dry * inland;
    }
    /* mountain ranges */
    for (const r of this.ranges) {
      const dx = x - r.x, dz = z - r.z;
      const dd = Math.sqrt(dx * dx + dz * dz);
      if (dd > r.r * 1.5) continue;
      const t = 1 - dd / (r.r * 1.5);
      const fall = Math.pow(clamp(t, 0, 1), 1.55);
      const ridged = 1 - Math.abs(fbm(this.noiseB, x / 1500, z / 1500, 4));
      const shape = 0.5 + 0.5 * ridged * ridged;
      h += r.h * fall * shape * smoothstep(-100, 220, d);
    }
    /* the volcano: a cone with a crater */
    const v = this.volcano;
    const vr = Math.hypot(x - v.x, z - v.z);
    if (vr < v.r * 1.4) {
      const cone = Math.pow(clamp(1 - vr / (v.r * 1.4), 0, 1), 1.35);
      h += v.h * cone;
      if (vr < v.craterR * 1.5) {
        const c = 1 - vr / (v.craterR * 1.5);
        h -= v.craterDepth * c * c;
      }
      h += this.noiseC(x / 70, z / 70) * 5 * cone;
    }
    return h;
  }


  /* Lots of small ponds and mid-size lakes scattered over wet or grassy land (seeded, so identical for everyone). */
  _scatterPonds() {
    const rng = makeRng(this.seed ^ 0x90ad);
    /* a few really BIG lakes inland */
    const big = [['Great Mirror Lake', 133.0, -29.5, 6200, 3000], ['Lake Dawnglass', 141.5, -31.0, 4800, 2400], ['Lake Heron', 149.5, -29.0, 3000, 1800], ['Lake Moonwater', 122.0, -29.0, 4000, 2200], ['Long Lake Deepwater', 136.5, -16.5, 3400, 1700]];
    for (const [name, lon, lat, rx, rz] of big) this.lakes.push({ id: 'biglake' + this.lakes.length, name, ...geo(lon, lat), rx, rz, depth: 28, rot: rng() * 3, pool: false, salt: false });
    /* ponds: small round pools. We try random spots and keep the ones on land with no mountains. */
    let n = 0;
    for (let k = 0; k < 4000 && n < 70; k++) {
      const x = SEA_MARGIN + 2000 + rng() * (LAND_SIZE - 4000), z = SEA_MARGIN + 2000 + rng() * (LAND_SIZE - 4000);
      const d = this.coastDist(x, z);
      if (d < 600) continue;
      const m = this.moisture(x, z, d);
      if (m < 0.34) continue;
      const h = this.heightBase(x, z);
      if (h < 4 || h > 90) continue;
      if (this.ranges.some((r) => Math.hypot(r.x - x, r.z - z) < r.r * 1.5)) continue;
      if (this.lakes.some((L) => Math.hypot(L.x - x, L.z - z) < Math.max(L.rx, L.rz) * 2 + 400)) continue;
      const rx = 90 + rng() * 260;
      this.lakes.push({ id: 'pond' + n, name: rng() < 0.5 ? 'Still Pond' : 'Reed Pond', x, z, rx, rz: rx * (0.55 + rng() * 0.4), depth: 4 + rng() * 5, rot: rng() * 3, pool: false, salt: false });
      n++;
    }
  }

  /* Remember each lake's water level = natural ground height at its centre. */
  _levelLakes() {
    for (const L of this.lakes) {
      const ground = this.heightBase(L.x, L.z);
      L.level = Math.max(ground, 2) + (L.id === 'alpine' ? -2 : 0);
    }
  }

  /* How "inside" a lake the point is: <1 water, 1 shore, bigger = away. */
  lakeR(L, x, z) {
    const c = Math.cos(L.rot), s = Math.sin(L.rot);
    const dx = x - L.x, dz = z - L.z;
    const u = (dx * c + dz * s) / L.rx, w = (-dx * s + dz * c) / L.rz;
    /* wobble the shore so lakes are not perfect ovals */
    const ang = Math.atan2(w, u);
    const wob = 1 + 0.16 * Math.sin(ang * 3 + L.x * 0.01) + 0.08 * Math.sin(ang * 5 + L.z * 0.02);
    return Math.sqrt(u * u + w * w) / wob;
  }

  /* Full height: base + lakes + settlement plateaus + player edits. */
  height(x, z) {
    let h = this.heightBase(x, z);
    for (const L of this.lakes) {
      const reach = Math.max(L.rx, L.rz) * 1.9;
      if (Math.abs(x - L.x) > reach || Math.abs(z - L.z) > reach) continue;
      const r = this.lakeR(L, x, z);
      if (r > 1.7) continue;
      const w = 1 - smoothstep(1.08, 1.7, r);
      const target = r < 1 ? L.level - L.depth * (1 - r * r) - 0.3 : L.level + (r - 1) * 16;
      h = lerp(h, target, w);
    }
    for (const s of this.settlements) {
      const dx = x - s.x, dz = z - s.z;
      if (Math.abs(dx) > s.radius * 2 || Math.abs(dz) > s.radius * 2) continue;
      const dd = Math.sqrt(dx * dx + dz * dz);
      const w = 1 - smoothstep(s.radius * 1.05, s.radius * 1.9, dd);
      if (w > 0) h = lerp(h, s.groundY, w);
    }
    if (this.edits.length) {
      for (const e of this.edits) {
        const dx = x - e.x, dz = z - e.z;
        const dd = dx * dx + dz * dz;
        if (dd < e.r * e.r) { const t = 1 - Math.sqrt(dd) / e.r; h += e.dh * t * t * (3 - 2 * t); }
      }
    }
    return h;
  }

  /* Add a terrain edit (earth crystal). Returns the edit so it can be sent over the network. */
  addEdit(e) {
    this.edits.push(e);
    if (this.edits.length > 400) this.edits.shift();
    for (const f of this.editListeners) f(e);
    return e;
  }

  slope(x, z, e = 3) {
    const a = this.height(x + e, z) - this.height(x - e, z);
    const b = this.height(x, z + e) - this.height(x, z - e);
    return Math.sqrt(a * a + b * b) / (2 * e);
  }

  /* Which lake (if any) contains this point? Returns the lake or null. */
  lakeAt(x, z) {
    for (const L of this.lakes) {
      const reach = Math.max(L.rx, L.rz) * 1.3;
      if (Math.abs(x - L.x) > reach || Math.abs(z - L.z) > reach) continue;
      if (this.lakeR(L, x, z) < 1) return L;
    }
    return null;
  }

  /* Water surface height at (x,z) or null if dry land: sea, lake or pool. */
  waterLevelAt(x, z, h) {
    const L = this.lakeAt(x, z);
    if (L && h < L.level) return L.level;
    if (this.coastDist(x, z) < 0 && h < SEA_LEVEL) return SEA_LEVEL;
    return null;
  }

  /* ================= biomes ================= */
  biomeAt(x, z, h = this.height(x, z)) {
    const d = this.coastDist(x, z);
    const lk = this.lakeAt(x, z);
    if (lk && h < lk.level + 0.2) return lk.salt ? BIOMES.saltlake : BIOMES.lake;
    if (d < 0 || h < -0.4) return BIOMES.sea;
    const v = this.volcano;
    if (Math.hypot(x - v.x, z - v.z) < v.r * 0.95 && h > 25) return BIOMES.volcanic;
    const t = this.temperature(x, z, h), m = this.moisture(x, z, d);
    if (h < 3.2 && d < 90) return BIOMES.beach;
    const snowLine = 300 + (t - 0.5) * 700;
    if (h > snowLine) return BIOMES.snow;
    if (h > 230 + (t - 0.5) * 300) return BIOMES.rock;
    if (m < 0.3 && t > 0.5) return BIOMES.desert;
    if (m < 0.46) return BIOMES.savanna;
    if (m > 0.72 && t > 0.62) return BIOMES.rainforest;
    if (m > 0.5) return BIOMES.forest;
    return BIOMES.grass;
  }

  /* ================= mountains' summits ================= */
  _findPeaks() {
    for (const r of this.ranges) {
      let best = { x: r.x, z: r.z, h: this.heightBase(r.x, r.z) };
      for (let k = 0; k < 500; k++) {
        const a = (k * 2.399963) % (Math.PI * 2), rad = Math.sqrt(k / 500) * r.r * 0.8;
        const x = r.x + Math.cos(a) * rad, z = r.z + Math.sin(a) * rad;
        const h = this.heightBase(x, z);
        if (h > best.h) best = { x, z, h };
      }
      this.peaks.push({ ...best, name: r.name + ' Summit', range: r.id });
    }
    const v = this.volcano;
    this.peaks.push({ x: v.x, z: v.z, h: this.heightBase(v.x, v.z), name: 'Mount Ember', range: 'volcano' });
  }

  /* ================= waterfalls ================= */
  _placeWaterfalls() {
    const rng = makeRng(this.seed ^ 0xA11F);
    for (const r of this.ranges) {
      let found = 0;
      for (let k = 0; k < 900 && found < 2; k++) {
        const a = rng() * Math.PI * 2, rad = Math.sqrt(rng()) * r.r * 0.9;
        const x = r.x + Math.cos(a) * rad, z = r.z + Math.sin(a) * rad;
        const h = this.heightBase(x, z);
        if (h < 60 || h > 380) continue;
        const gx = (this.heightBase(x + 4, z) - this.heightBase(x - 4, z)) / 8;
        const gz = (this.heightBase(x, z + 4) - this.heightBase(x, z - 4)) / 8;
        const sl = Math.hypot(gx, gz);
        if (sl < 0.9 || sl > 2.2) continue;
        if (this.waterfalls.some((f) => Math.hypot(f.x - x, f.z - z) < 500)) continue;
        /* follow the steepest way down to draw the falls */
        const pts = [];
        let px = x, pz = z;
        for (let s = 0; s < 14; s++) {
          const ax = (this.heightBase(px + 3, pz) - this.heightBase(px - 3, pz)) / 6;
          const az = (this.heightBase(px, pz + 3) - this.heightBase(px, pz - 3)) / 6;
          const m = Math.hypot(ax, az) || 1;
          pts.push({ x: px, z: pz, y: this.heightBase(px, pz) });
          if (m < 0.35 && s > 3) break;
          px -= (ax / m) * 6; pz -= (az / m) * 6;
        }
        if (pts.length < 6) continue;
        const end = pts[pts.length - 1];
        this.waterfalls.push({ id: 'wf' + this.waterfalls.length, name: r.name + ' Falls', x, z, pts });
        this.lakes.push({ id: 'pool' + this.waterfalls.length, name: 'Plunge Pool', x: end.x, z: end.z, rx: 15, rz: 13, rot: rng() * 3, depth: 4, level: end.y - 0.2, pool: true, salt: false });
        found++;
      }
    }
  }

  /* ================= caves (the doorway; the inside is built in client/cave.js) ================= */
  _placeCaves() {
    const rng = makeRng(this.seed ^ 0xCA7E);
    const sources = [...this.ranges, { ...this.volcano, id: 'volcano', r: this.volcano.r * 0.9 }];
    for (const r of sources) {
      let found = 0;
      for (let k = 0; k < 700 && found < 2; k++) {
        const a = rng() * Math.PI * 2, rad = Math.sqrt(rng()) * r.r * 0.8;
        const x = r.x + Math.cos(a) * rad, z = r.z + Math.sin(a) * rad;
        const h = this.height(x, z);
        if (h < 25 || this.lakeAt(x, z)) continue;
        const gx = (this.height(x + 3, z) - this.height(x - 3, z)) / 6;
        const gz = (this.height(x, z + 3) - this.height(x, z - 3)) / 6;
        const sl = Math.hypot(gx, gz);
        if (sl < 0.5 || sl > 1.4) continue;
        if (this.caves.some((c) => Math.hypot(c.x - x, c.z - z) < 400)) continue;
        if (this.settlements.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius * 2.2)) continue;
        const dir = Math.atan2(-gz, -gx);            // faces downhill
        this.caves.push({ id: 'cave' + this.caves.length, name: r.name + ' Cave', x, z, y: h, dir, seed: Math.floor(rng() * 1e9), range: r.id });
        found++;
      }
    }
  }

  /* ================= settlements ================= */
  _placeSettlements() {
    const rng = makeRng(this.seed ^ 0x7011);
    const place = (kind, name, lon, lat, radius) => {
      const g = geo(lon, lat);
      /* spiral search for a flat, dry spot near the hint */
      for (let k = 0; k < 2200; k++) {
        const a = k * 2.399963, rad = Math.sqrt(k) * 110;
        const x = g.x + Math.cos(a) * rad, z = g.z + Math.sin(a) * rad;
        if (x < SEA_MARGIN || z < SEA_MARGIN || x > WORLD_SIZE - SEA_MARGIN || z > WORLD_SIZE - SEA_MARGIN) continue;   // never in the ocean ring
        const d = this.coastDist(x, z);
        if (d < (kind === 'city' ? 160 : 100)) continue;
        if (kind === 'city' && d > 5000 && lat > -20) { /* northern ports must be coastal */ }
        const h = this.heightBase(x, z);
        if (h < 4 || h > (kind === 'city' ? 110 : 230)) continue;
        const b = this.biomeAt(x, z, h);
        if (b === BIOMES.snow || b === BIOMES.volcanic || b === BIOMES.lake || b === BIOMES.saltlake || b === BIOMES.sea) continue;
        let lo = 1e9, hi = -1e9;
        for (let q = 0; q < 8; q++) {
          const ax = x + Math.cos(q * 0.785) * radius * 0.75, az = z + Math.sin(q * 0.785) * radius * 0.75;
          const hh = this.heightBase(ax, az); lo = Math.min(lo, hh); hi = Math.max(hi, hh);
        }
        if (hi - lo > (kind === 'city' ? 50 : 42) || lo < -1) continue;
        if (this.lakes.some((L) => Math.hypot(L.x - x, L.z - z) < Math.max(L.rx, L.rz) * 2.1 + radius && this.lakeR(L, x, z) < 1.6 + radius / Math.min(L.rx, L.rz))) continue;
        if (this.settlements.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + radius + 1400)) continue;
        const v = this.volcano;
        if (Math.hypot(v.x - x, v.z - z) < v.r * 0.9) continue;
        this.settlements.push({
          id: kind[0] + this.settlements.length, kind, name, x, z, radius,
          groundY: Math.max(h, 4.2), seed: Math.floor(rng() * 1e9),
        });
        return true;
      }
      return false;
    };
    for (const [n, lo, la] of CITY_HINTS) place('city', n, lo, la, 300);
    for (const [n, lo, la] of VILLAGE_HINTS) place('village', n, lo, la, 130);
    for (const [n, lo, la] of RUIN_HINTS) place('ruin', n, lo, la, 55);
    /* first living city is the start point */
    this.start = this.settlements.find((s) => s.kind === 'city') || this.settlements[0];
  }

  /* ================= crystals ================= */
  /*
   * Crystals live on a grid of 100 m cells. For each cell we roll dice (seeded by the
   * cell coordinates) to decide if a crystal cluster grows there and which element.
   * Same cell -> same crystals, for every player and for the server.
   */
  crystalsInCell(cx, cz) {
    const out = [];
    const CELL = 100;
    const seed = this.seed;
    const roll = hash2(cx, cz, seed + 17);
    if (roll > 0.62) return out;
    const x0 = cx * CELL + hash2(cx, cz, seed + 1) * CELL, z0 = cz * CELL + hash2(cx, cz, seed + 2) * CELL;
    if (x0 < 0 || z0 < 0 || x0 > WORLD_SIZE || z0 > WORLD_SIZE) return out;
    const h0 = this.height(x0, z0);
    const biome = this.biomeAt(x0, z0, h0);
    const dens = (biome === BIOMES.snow || biome === BIOMES.volcanic || biome === BIOMES.rock) ? 0.62 : 0.3;
    if (roll > dens) return out;
    const type = this._elementFor(biome, h0, hash2(cx, cz, seed + 3), x0, z0);
    if (!type) return out;
    const count = 1 + Math.floor(hash2(cx, cz, seed + 4) * 3);
    for (let i = 0; i < count; i++) {
      const x = x0 + (hash2(cx, cz, seed + 10 + i) - 0.5) * 14, z = z0 + (hash2(cx, cz, seed + 30 + i) - 0.5) * 14;
      const y = this.height(x, z);
      /* never grow inside a town */
      if (this.settlements.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius * 0.9)) continue;
      out.push({ id: `c${cx}_${cz}_${i}`, type, x, z, y: y + 0.4, tier: hash2(cx, cz, seed + 50 + i) < 0.08 ? 1 : 0 });
    }
    return out;
  }

  _elementFor(biome, h, r, x, z) {
    const pick = (table) => { let s = 0; for (const [k, w] of table) { s += w; if (r * 1 < s) return k; } return table[table.length - 1][0]; };
    switch (biome) {
      case BIOMES.rainforest: return pick([['nature', 0.7], ['water', 0.2], ['earth', 0.1]]);
      case BIOMES.forest:     return pick([['nature', 0.6], ['earth', 0.2], ['wind', 0.1], ['water', 0.1]]);
      case BIOMES.grass:
      case BIOMES.savanna:    return pick([['earth', 0.45], ['nature', 0.3], ['wind', 0.15], ['water', 0.1]]);
      case BIOMES.desert:     return pick([['earth', 0.55], ['fire', 0.3], ['wind', 0.15]]);
      case BIOMES.snow:       return h > 420 ? pick([['wind', 0.5], ['ice', 0.5]]) : pick([['ice', 0.8], ['wind', 0.2]]);
      case BIOMES.rock:       return h > 330 ? pick([['wind', 0.7], ['earth', 0.3]]) : pick([['earth', 0.45], ['wind', 0.35], ['ice', 0.2]]);
      case BIOMES.volcanic:   return pick([['fire', 0.85], ['earth', 0.15]]);
      case BIOMES.beach:      return pick([['water', 0.6], ['earth', 0.2], ['wind', 0.2]]);
      case BIOMES.lake:
      case BIOMES.saltlake:   return 'water';
      case BIOMES.sea:        return h > -60 && this.coastDist(x, z) > -2200 && r > 0.55 ? 'water' : null;
      default: return null;
    }
  }

  /* Special guaranteed crystals: summit wind crystals + volcano rim fire crystals. */
  landmarkCrystals() {
    const out = [];
    for (const p of this.peaks) {
      const type = p.range === 'volcano' ? 'fire' : 'wind';
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57, x = p.x + Math.cos(a) * 7, z = p.z + Math.sin(a) * 7;
        out.push({ id: `peak_${p.range}_${i}`, type, x, z, y: this.height(x, z) + 0.5, tier: 1 });
      }
    }
    return out;
  }

  /* Crystals inside a cave: made from the cave's own seed. Positions are cave-local. */
  caveCrystals(cave) {
    const rng = makeRng(cave.seed);
    const kinds = cave.range === 'volcano' ? ['fire', 'fire', 'earth'] : cave.range === 'alps' || cave.range === 'tasalps' ? ['ice', 'ice', 'water', 'earth'] : ['earth', 'earth', 'water', 'wind'];
    const out = [];
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2, r = 6 + rng() * 26;
      out.push({ id: `${cave.id}_k${i}`, type: kinds[Math.floor(rng() * kinds.length)], x: Math.cos(a) * r, z: Math.sin(a) * r, tier: 1, cave: cave.id });
    }
    return out;
  }

  /* Is a spot safe to stand on? (not deep water, not too steep). Used for spawn + unstuck. */
  isSafe(x, z) {
    const h = this.height(x, z);
    return h > 0.6 && this.slope(x, z) < 0.9 && !this.lakeAt(x, z);
  }
  /* Spiral outwards to the nearest safe spot. */
  nearestSafe(x, z) {
    for (let k = 0; k < 400; k++) {
      const a = k * 2.399963, r = Math.sqrt(k) * 6;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (this.isSafe(px, pz)) return { x: px, z: pz };
    }
    return { x, z };
  }
}

export { ELEMENT_IDS };
