/**
 * Erzeugt Landnutzung, Strassen und Häuser aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL 1.0).
 *
 *   node scripts/import-landuse.mjs      (nach import-terrain.mjs)
 *
 * Die Rohdaten kommen einmalig als Auszug von Geofabrik und bleiben in data-src/osm/ liegen. Gleiche Eingabe ergibt
 * gleiche Dateien. Pro Geländekachel der Stufen 10, 20 und 40 m eine Datei (gzip):
 *   259 × 259 Bytes Klasse pro Höhenpunkt (siehe CLASS), dann in den Stufen 10 und 20 m
 *   518 × 518 Bytes Strassen: oberes Halbbyte Strasse, unteres Bahn (Abdeckung 0..15), dann in der Stufe 10 m
 *   Häuser zu 9 Bytes: x, z (Uint16, 1/16 m ab der Kachelecke), halbe Länge, halbe Breite, Höhe (je 1/4 m), Winkel (π/256), Art
 */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { gzipSync } from 'node:zlib';
import { readOsm } from './osm-pbf.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'data-src/osm');
const OUT = join(ROOT, 'client/public/landuse');
const terrain = JSON.parse(readFileSync(join(ROOT, 'client/public/terrain/index.json'), 'utf8'));
const { origin: ORIGIN, raster: RASTER, cells: CELLS } = terrain;
const N = CELLS + 3;

/** wie LAND in shared/src/terrain/landuse.ts */
const CLASS = { meadow: 1, forest: 2, farmland: 3, built: 4, paved: 5, orchard: 6 };
const KIND = { house: 0, flat: 1, barn: 2, church: 3, hangar: 4, block: 5 };
/** gezeichnete Breite (m), etwas breiter als in Wirklichkeit */
const ROADS = { motorway: 13, trunk: 12, primary: 10, secondary: 9, tertiary: 8, motorway_link: 7, trunk_link: 7, primary_link: 7, unclassified: 5.5, residential: 5.5 };
/** Auszug der Schweiz von Geofabrik; ein anderer Stand ergibt andere Dateien */
const EXTRACT = 'switzerland-261226.osm.pbf';
/** Gebiet der Stufe 40 m (Süd, West, Nord, Ost) */
const BOX = [46.45, 7.8, 47.42, 9.09];
const COVER = new Set(['forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'orchard', 'vineyard', 'railway', 'quarry']);

if (!existsSync(join(CACHE, EXTRACT))) {
  mkdirSync(CACHE, { recursive: true });
  console.log('Lade den Auszug der Schweiz (550 MB) …');
  const res = await fetch(`https://download.geofabrik.de/europe/switzerland/${EXTRACT}`, { headers: { 'user-agent': 'terrain-import' } });
  if (!res.ok) throw new Error(`Geofabrik: HTTP ${res.status}`);
  await pipeline(res.body, createWriteStream(join(CACHE, `${EXTRACT}.part`)));
  renameSync(join(CACHE, `${EXTRACT}.part`), join(CACHE, EXTRACT));
}
const osm = readOsm(join(CACHE, EXTRACT), BOX, ['buildings', 'roads', 'cover'], (t, type) => (COVER.has(t.landuse) || t.natural === 'wood' ? 'cover' : type === 'relation' ? null : t.building ? 'buildings' : (t.highway && t.highway in ROADS) || t.railway === 'rail' ? 'roads' : null));

/** WGS84 → LV95 (Näherung von swisstopo, besser als 1 m) → lokal [x, z] */
function local({ lat, lon }) {
  const f = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3;
  return [e - ORIGIN.e, ORIGIN.n - n];
}
/** Kapellbrücke, Wasserturm und Türme der Museggmauer haben eigene Modelle (client/src/render/lucerne.ts) */
const OWN = new Set([35862663, 87220690, 87220720, 87220808, 87220893, 87221036, 87221074, 87221083, 87221127, 87221175, 396669328]);

// ------------------------------------------------------------ Klassen

const classOf = (t) => (t.natural === 'wood' || t.landuse === 'forest' ? CLASS.forest : t.landuse === 'residential' ? CLASS.built : t.landuse === 'farmland' ? CLASS.farmland : ['orchard', 'vineyard'].includes(t.landuse) ? CLASS.orchard : CLASS.paved);
/** alle Kanten einer Fläche; für die Regel «ungerade = innen» müssen die Ringe nicht zusammengesetzt werden */
const areas = osm.cover.map((el) => {
  const lines = el.type === 'way' ? [el.geometry] : el.members.filter((m) => m.type === 'way' && m.geometry && ['outer', 'inner', ''].includes(m.role)).map((m) => m.geometry);
  return { cls: classOf(el.tags), lines: lines.map((g) => g.filter(Boolean).map(local)) };
});
// später Gezeichnetes gewinnt: Acker, Obst, Siedlung, Gewerbe, Wald
const ORDER = [CLASS.farmland, CLASS.orchard, CLASS.built, CLASS.paved, CLASS.forest];
areas.sort((a, b) => ORDER.indexOf(a.cls) - ORDER.indexOf(b.cls));

function paint(l) {
  const w = l.nx * CELLS + 3, h = l.ny * CELLS + 3, x0 = RASTER.x + (l.x0 * CELLS - 1) * l.cell, z0 = RASTER.z + (l.y0 * CELLS - 1) * l.cell, a = new Uint8Array(w * h).fill(CLASS.meadow);
  for (const { cls, lines } of areas) {
    const rows = new Map();
    for (const line of lines)
      for (let i = 1; i < line.length; i++) {
        const [xa, za] = line[i - 1], [xb, zb] = line[i];
        if (za === zb) continue;
        const [lo, hi] = za < zb ? [za, zb] : [zb, za];
        for (let r = Math.max(0, Math.ceil((lo - z0) / l.cell)); r < h && z0 + r * l.cell < hi; r++) {
          const x = xa + ((z0 + r * l.cell - za) / (zb - za)) * (xb - xa);
          if (!rows.has(r)) rows.set(r, []);
          rows.get(r).push((x - x0) / l.cell);
        }
      }
    for (const [r, xs] of rows) {
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(xs[k])); c < w && c < xs[k + 1]; c++) a[r * w + c] = cls;
    }
  }
  return { a, w };
}

// ------------------------------------------------------------ Strassen und Bahn

const lines = osm.roads.filter((r) => !['yes', 'building_passage'].includes(r.tags.tunnel) && r.tags.covered !== 'yes' && !(r.tags.service && r.tags.railway)).map((r) => ({ rail: !!r.tags.railway, half: (r.tags.railway ? 5 : ROADS[r.tags.highway]) / 2, line: r.geometry.map(local) }));

/** Abdeckung pro halbe Zelle; Bildpunkte wie bei einer Textur über dieselbe Fläche wie die Höhenpunkte. */
function stroke(l) {
  const px = l.cell / 2, w = l.nx * CELLS * 2 + 6, h = l.ny * CELLS * 2 + 6, x0 = RASTER.x + (l.x0 * CELLS - 1.25) * l.cell, z0 = RASTER.z + (l.y0 * CELLS - 1.25) * l.cell, a = new Uint8Array(w * h);
  for (const { rail, half, line } of lines)
    for (let i = 1; i < line.length; i++) {
      const [xa, za] = line[i - 1], [xb, zb] = line[i], dx = xb - xa, dz = zb - za, len2 = dx * dx + dz * dz || 1, m = half + px;
      const c0 = Math.max(0, Math.floor((Math.min(xa, xb) - m - x0) / px)), c1 = Math.min(w - 1, Math.ceil((Math.max(xa, xb) + m - x0) / px)), r0 = Math.max(0, Math.floor((Math.min(za, zb) - m - z0) / px)), r1 = Math.min(h - 1, Math.ceil((Math.max(za, zb) + m - z0) / px));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const x = x0 + c * px, z = z0 + r * px, t = Math.max(0, Math.min(1, ((x - xa) * dx + (z - za) * dz) / len2)), d = Math.hypot(x - xa - t * dx, z - za - t * dz);
          // Anteil des Bildpunkts, den das Band bedeckt; schmale Bänder werden blasser statt lückenhaft
          const v = Math.round(15 * Math.max(0, Math.min(1, Math.min((2 * half) / px, (half - d) / px + 0.5))));
          if (!v) continue;
          const j = r * w + c, hi = a[j] >> 4, lo = a[j] & 15;
          a[j] = rail ? (hi << 4) | Math.max(lo, v) : (Math.max(hi, v) << 4) | lo;
        }
    }
  return { a, w };
}

// ------------------------------------------------------------ Häuser

const core = terrain.levels[0], size = core.cell * CELLS, tileX = RASTER.x + core.x0 * size, tileZ = RASTER.z + core.y0 * size;
const FLAT = new Set(['industrial', 'warehouse', 'commercial', 'retail', 'supermarket', 'office', 'parking', 'garages', 'garage', 'carport', 'roof', 'greenhouse', 'hospital', 'sports_hall', 'train_station']);
const BARN = new Set(['barn', 'farm_auxiliary', 'cowshed', 'stable', 'shed', 'sty', 'hut', 'cabin', 'service']);
const houses = Array.from({ length: core.files.length }, () => []);

/** kleinstes Rechteck um den Grundriss, flächentreu verkleinert */
function box(pts) {
  let best = null, area = 0, cx = 0, cz = 0;
  for (let i = 1; i < pts.length; i++) {
    const [xa, za] = pts[i - 1], [xb, zb] = pts[i], k = (xa - pts[0][0]) * (zb - pts[0][1]) - (xb - pts[0][0]) * (za - pts[0][1]);
    area += k / 2;
    const l = Math.hypot(xb - xa, zb - za);
    if (l < 1) continue;
    const ux = (xb - xa) / l, uz = (zb - za) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of pts) {
      const a = x * ux + z * uz, b = -x * uz + z * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const f = (a1 - a0) * (b1 - b0);
    if (!best || f < best.f - 0.01) best = { f, ux, uz, a0, a1, b0, b1 };
  }
  area = Math.abs(area);
  if (!best || area < 28) return null;
  const { ux, uz, a0, a1, b0, b1, f } = best, a = (a0 + a1) / 2, b = (b0 + b1) / 2, k = Math.sqrt(Math.min(1, area / f));
  cx = a * ux - b * uz;
  cz = a * uz + b * ux;
  let long = ((a1 - a0) / 2) * k, wide = ((b1 - b0) / 2) * k, angle = Math.atan2(uz, ux);
  if (wide > long) [long, wide, angle] = [wide, long, angle + Math.PI / 2];
  return { x: cx, z: cz, long, wide, angle: ((angle % Math.PI) + Math.PI) % Math.PI, area };
}

function describe(t, area, cls) {
  const type = t.building, levels = Number.parseFloat(t['building:levels']), high = Number.parseFloat(t.height);
  const kind = ['church', 'chapel', 'cathedral'].includes(type) || t.amenity === 'place_of_worship' ? KIND.church
    : type === 'hangar' || t.aeroway === 'hangar' ? KIND.hangar
    : FLAT.has(type) || (cls === CLASS.paved && area > 250) || area > 1100 ? KIND.flat
    : BARN.has(type) || (type === 'yes' && cls !== CLASS.built && cls !== CLASS.paved && area > 170) ? KIND.barn
    : type === 'apartments' || (cls === CLASS.built && area > 330) ? KIND.block : KIND.house;
  // Traufhöhe
  const guess = { [KIND.church]: 10, [KIND.hangar]: 6, [KIND.flat]: area < 80 ? 2.8 : area > 1500 ? 9 : 7, [KIND.barn]: area < 80 ? 3 : 5, [KIND.block]: 10.5, [KIND.house]: area < 60 ? 2.8 : 5.5 }[kind];
  return { kind, height: Math.min(60, high > 2 ? high : levels > 0 ? levels * 2.9 + 0.4 : guess) };
}

// ------------------------------------------------------------ Kacheln

rmSync(OUT, { recursive: true, force: true });
const levels = [];
let total = 0, count = 0;
for (const l of terrain.levels) {
  if (l.cell > 40) {
    levels.push({ cell: l.cell, files: [] });
    continue;
  }
  const c = paint(l), s = l.cell <= 20 ? stroke(l) : null, files = [];
  if (l === core)
    for (const { id, tags, geometry } of osm.buildings) {
      if (tags.building === 'no' || OWN.has(id)) continue;
      const h = box(geometry.map(local));
      if (!h) continue;
      const tx = Math.floor((h.x - tileX) / size), tz = Math.floor((h.z - tileZ) / size);
      if (tx < 0 || tz < 0 || tx >= core.nx || tz >= core.ny || !core.files[tz * core.nx + tx]) continue;
      const cls = c.a[(Math.round((h.z - tileZ) / core.cell) + 1) * c.w + Math.round((h.x - tileX) / core.cell) + 1];
      houses[tz * core.nx + tx].push({ ...h, ...describe(tags, h.area, cls), x: h.x - tileX - tx * size, z: h.z - tileZ - tz * size });
      count++;
    }
  mkdirSync(join(OUT, String(l.cell)), { recursive: true });
  for (let ty = 0; ty < l.ny; ty++)
    for (let tx = 0; tx < l.nx; tx++) {
      if (!l.files[ty * l.nx + tx]) {
        files.push('');
        continue;
      }
      const parts = [Buffer.alloc(N * N)];
      for (let r = 0; r < N; r++) Buffer.from(c.a.buffer, (ty * CELLS + r) * c.w + tx * CELLS, N).copy(parts[0], r * N);
      if (s) {
        const b = Buffer.alloc(4 * N * N);
        for (let r = 0; r < 2 * N; r++) Buffer.from(s.a.buffer, (ty * CELLS * 2 + r) * s.w + tx * CELLS * 2, 2 * N).copy(b, r * 2 * N);
        parts.push(b);
      }
      if (l === core) {
        const list = houses[ty * l.nx + tx].sort((a, b) => a.z - b.z || a.x - b.x), b = Buffer.alloc(list.length * 9), q = (v) => Math.max(1, Math.min(255, Math.round(v * 4)));
        list.forEach((h, i) => {
          b.writeUInt16LE(Math.round(h.x * 16), i * 9);
          b.writeUInt16LE(Math.round(h.z * 16), i * 9 + 2);
          b.set([q(h.long), q(h.wide), q(h.height), Math.round((h.angle / Math.PI) * 256) & 255, h.kind], i * 9 + 4);
        });
        parts.push(b);
      }
      const z = gzipSync(Buffer.concat(parts), { level: 9 });
      z[9] = 255; // Betriebssystem im Kopf: überall gleich
      const file = `${l.cell}/${l.x0 + tx}_${l.y0 + ty}.${createHash('sha256').update(z).digest('hex').slice(0, 8)}.bin`;
      writeFileSync(join(OUT, file), z);
      files.push(file);
      total += z.length;
    }
  levels.push({ cell: l.cell, files });
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ source: '© OpenStreetMap-Mitwirkende, ODbL 1.0', levels }, null, 1) + '\n');
console.log(`${(total / 1e6).toFixed(2)} MB, ${count} Häuser, ${lines.length} Strassen und Gleise, ${areas.length} Flächen`);
