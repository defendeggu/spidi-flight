/**
 * Erzeugt die Beschriftung des Geografie-Modus aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL 1.0).
 *
 *   node scripts/import-names.mjs [region]   (nach import-landuse.mjs, das den Auszug lädt)
 *
 * Mit Region entsteht data-src/maps/<region>/names.json mit dem, was die Grundkarte noch nicht anschreibt.
 *
 * client/public/names.json, alle Lagen in lokalen Metern (x = Ost, z = Süd), Höhen in m ü. M.:
 *   towns   [Name, x, z, Boden, Einwohner]            Gemeinden, am Ort des Dorfkerns
 *   peaks   [Name, x, z, Boden, Höhe, Schartenhöhe]   nur, was sich von der Umgebung abhebt
 *   waters  [Name, Art (0 See, 1 Fluss), Schrifthöhe, [x, z, Boden links, Boden rechts, …]]   Grundlinien durch Seen und entlang der Flüsse
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readOsm } from './osm-pbf.mjs';
import { regionFromArgs } from './regions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGION = regionFromArgs(), BASIC = join(ROOT, 'client/public'), OUT = REGION ? join(ROOT, 'data-src/maps', REGION.id) : BASIC;
/** Gelände: die Grundkarte, darunter das der Region. Wie im Spiel gilt zuerst die Grundkarte */
const MAPS = [...new Set([BASIC, OUT])].map((dir) => ({ dir: join(dir, 'terrain'), ...JSON.parse(readFileSync(join(dir, 'terrain/index.json'), 'utf8')) }));
const { origin: ORIGIN, raster: RASTER, cells: CELLS, levels: LEVELS } = MAPS[0];
const N = CELLS + 3;
const EXTRACT = join(ROOT, 'data-src/osm/switzerland-261226.osm.pbf');
/** gefilterter Auszug: das Lesen des ganzen dauert über eine Minute. Nach Änderungen am Filter löschen */
const CACHE = join(ROOT, `data-src/osm/names-${REGION ? `${REGION.id}-` : ''}261226.json`);
/** alles, worüber man fliegen kann (Süd, West, Nord, Ost) */
const BOX = REGION?.box ?? [46.36, 7.7, 47.5, 9.35];
/** kleinste Schartenhöhe eines Berges (m); mit eigenem Wikipedia-Artikel genügt weniger */
const PROMINENCE = 90, KNOWN = 25;
/** kleinster See (m²), kürzester Bach (m) */
const LAKE = 30000, STREAM = 4500;
/** höchster Punkt des Pilatus; in OpenStreetMap trägt kein Gipfel den Namen, den alle kennen */
const ALIAS = { Tomlishorn: 'Pilatus' };

if (!existsSync(CACHE)) {
  if (!existsSync(EXTRACT)) throw new Error('Zuerst import-landuse.mjs laufen lassen, es lädt den Auszug der Schweiz');
  const raw = readOsm(EXTRACT, BOX, ['admin', 'place', 'peak', 'water', 'river'],
    (t, type) => (!t.name ? null : type === 'relation' && t.boundary === 'administrative' && t.admin_level === '8' ? 'admin' : t.natural === 'water' ? 'water' : type === 'way' && ['river', 'stream'].includes(t.waterway) ? 'river' : null),
    (t) => (!t.name ? null : t.natural === 'peak' ? 'peak' : ['city', 'town', 'village', 'hamlet', 'suburb'].includes(t.place) ? 'place' : null));
  writeFileSync(CACHE, JSON.stringify(raw));
}
const osm = JSON.parse(readFileSync(CACHE, 'utf8'));

/** WGS84 → LV95 (Näherung von swisstopo, besser als 1 m) → lokal [x, z] */
function local({ lat, lon }) {
  const f = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3;
  return [e - ORIGIN.e, ORIGIN.n - n];
}
const far = LEVELS.at(-1), EDGE = 20000, SIZE = far.cell * CELLS;
const bounds = { x0: RASTER.x + far.x0 * SIZE + EDGE, z0: RASTER.z + far.y0 * SIZE + EDGE, x1: RASTER.x + (far.x0 + far.nx) * SIZE - EDGE, z1: RASTER.z + (far.y0 + far.ny) * SIZE - EDGE };
const within = (b) => ([x, z]) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
const known = within(bounds), area = REGION && within({ x0: REGION.area[0] - ORIGIN.e, x1: REGION.area[1] - ORIGIN.e, z0: ORIGIN.n - REGION.area[3], z1: ORIGIN.n - REGION.area[2] });
/** was angeschrieben wird: das Fluggebiet; bei einer Region ohne das der Grundkarte */
const inside = area ? (p) => area(p) && !known(p) : known;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Feste Reihenfolge, unabhängig von der Sprache des Rechners */
const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);

// ------------------------------------------------------------ Gelände

const tiles = new Map();
/** Höhen der Kachel (x, y im Raster der Stufe) oder null */
function tile(k, x, y) {
  const key = `${k}:${x}:${y}`;
  if (tiles.has(key)) return tiles.get(key);
  let h = null;
  for (const { dir, levels } of MAPS) {
    const l = levels[k], tx = x - l.x0, ty = y - l.y0, file = tx >= 0 && ty >= 0 && tx < l.nx && ty < l.ny && l.files[ty * l.nx + tx];
    if (!file) continue;
    const b = gunzipSync(readFileSync(join(dir, file)));
    h = new Uint16Array(N * N);
    for (let r = 0, j = 0; r < N; r++) for (let c = 0, left = 0; c < N; c++, j++) h[j] = left = (left + b.readUInt16LE(j * 2)) & 0xffff;
    break;
  }
  tiles.set(key, h);
  return h;
}
/** Boden aus der feinsten Kachel, wie HeightField.groundAt */
function ground(x, z) {
  for (let k = 0; k < LEVELS.length; k++) {
    const s = LEVELS[k].cell * CELLS, fx = (x - RASTER.x) / s, fz = (z - RASTER.z) / s, tx = Math.floor(fx), tz = Math.floor(fz), a = tile(k, tx, tz);
    if (!a) continue;
    const u0 = (fx - tx) * CELLS + 1, v0 = (fz - tz) * CELLS + 1, c = Math.floor(u0), r = Math.floor(v0), u = u0 - c, v = v0 - r, i = r * N + c;
    return ((a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + N] * (1 - u) + a[i + N + 1] * u) * v) / 10;
  }
  return 400;
}

// ------------------------------------------------------------ Gemeinden

const contains = (lines, [x, z]) => {
  let odd = false;
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [xa, za] = l[i - 1], [xb, zb] = l[i];
    if (za > z !== zb > z && x < xa + ((z - za) / (zb - za)) * (xb - xa)) odd = !odd;
  }
  return odd;
};
/** «Aesch (ZH)» → «Aesch», «Vitznauerstock / Gersauerstock» → «Vitznauerstock» */
const plain = (name) => name.replace(/\s*\(.*\)$/, '').split(' / ')[0].trim();
const RANK = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4 };
const people = (t) => Number.parseInt(t.population ?? '', 10) || 0;
const places = osm.place.map((p) => ({ id: p.id, name: plain(p.tags.name), rank: RANK[p.tags.place], pop: people(p.tags), at: local(p) }));
const towns = [];
for (const a of osm.admin) {
  const lines = a.members.filter((m) => m.geometry && m.role !== 'subarea').map((m) => m.geometry.filter(Boolean).map(local)), name = plain(a.tags['name:de'] ?? a.tags.name);
  const centre = a.nodes.find((n) => n.role === 'admin_centre' || n.role === 'label')?.ref, words = name.split(/[\s/-]+/);
  const xs = lines.flat().map((p) => p[0]), zs = lines.flat().map((p) => p[1]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const here = places.filter(({ at: [x, z] }) => x > x0 && x < x1 && z > z0 && z < z1).filter((p) => contains(lines, p.at));
  // Dorfkern: gleicher Name, dann der vermerkte Hauptort, dann ein Teil des Namens, dann der grösste Ort
  const score = (p) => (p.name === name ? 0 : p.id === centre ? 10 : words.includes(p.name) ? 20 : 30) + p.rank - Math.min(0.9, p.pop / 1e6);
  const best = here.sort((p, q) => score(p) - score(q) || p.id - q.id)[0];
  if (!best || !inside(best.at)) continue;
  towns.push([name, Math.round(best.at[0]), Math.round(best.at[1]), Math.round(ground(...best.at)), people(a.tags) || best.pop]);
}
towns.sort(byName);

// ------------------------------------------------------------ Berge

/** Schartenhöhe: das Gelände vom höchsten Punkt an fluten; wo zwei Inseln sich berühren, endet die niedrigere. */
const L = LEVELS.findIndex((l) => l.cell === 80), parts = MAPS.map((m) => m.levels[L]), X0 = Math.min(...parts.map((l) => l.x0)), Y0 = Math.min(...parts.map((l) => l.y0));
const M = { cell: 80, x0: X0, y0: Y0, nx: Math.max(...parts.map((l) => l.x0 + l.nx)) - X0, ny: Math.max(...parts.map((l) => l.y0 + l.ny)) - Y0 }, W = M.nx * CELLS, H = M.ny * CELLS, relief = new Uint16Array(W * H);
for (let i = 0; i < M.nx * M.ny; i++) {
  const tx = i % M.nx, tz = Math.floor(i / M.nx), a = tile(L, tx + M.x0, tz + M.y0);
  if (a) for (let r = 0; r < CELLS; r++) for (let c = 0; c < CELLS; c++) relief[(tz * CELLS + r) * W + tx * CELLS + c] = a[(r + 1) * N + c + 1];
}
const count = new Uint32Array(65537);
for (const h of relief) count[65535 - h + 1]++;
for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
const order = new Uint32Array(W * H);
relief.forEach((h, i) => (order[count[65535 - h]++] = i));
const root = new Int32Array(W * H).fill(-1), prominence = new Map();
const find = (i) => {
  while (root[i] !== i) i = root[i] = root[root[i]];
  return i;
};
// die Wurzel einer Insel ist ihr höchster Punkt
for (const i of order) {
  root[i] = i;
  const x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const j = i + dy * W + dx;
    if ((!dx && !dy) || x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H || root[j] < 0) continue;
    const a = find(i), b = find(j);
    if (a === b) continue;
    const [top, low] = relief[a] > relief[b] || (relief[a] === relief[b] && a < b) ? [a, b] : [b, a];
    if (low !== i) prominence.set(low, (relief[low] - relief[i]) / 10);
    root[low] = top;
  }
}
prominence.set(order[0], relief[order[0]] / 10);

const summits = [];
for (const p of osm.peak) {
  const at = local(p);
  if (!inside(at)) continue;
  const c = Math.round((at[0] - RASTER.x) / M.cell - M.x0 * CELLS), r = Math.round((at[1] - RASTER.z) / M.cell - M.y0 * CELLS);
  let best = null;
  for (let j = Math.max(0, r - 3); j <= Math.min(H - 1, r + 3); j++) for (let i = Math.max(0, c - 3); i <= Math.min(W - 1, c + 3); i++) {
    const v = prominence.get(j * W + i);
    if (v !== undefined && (!best || v > best.v)) best = { v, cell: j * W + i, d: Math.hypot(i - c, j - r) };
  }
  if (!best) continue;
  const y = ground(...at), high = Number.parseFloat(p.tags.ele) || 0;
  // offensichtliche Fehler in den Daten nicht anschreiben
  summits.push({ name: plain(p.tags['name:de'] ?? p.tags.name), at, y, high: Math.abs(high - y) < 80 ? high : y, known: !!p.tags.wikipedia, ...best });
}
// mehrere Namen am selben Gipfel: der höchste gewinnt
const peaks = [], taken = new Set();
for (const s of summits.sort((a, b) => b.high - a.high || a.d - b.d || (a.name < b.name ? -1 : 1))) {
  if (taken.has(s.cell) || s.v < (s.known ? KNOWN : PROMINENCE)) continue;
  taken.add(s.cell);
  peaks.push([ALIAS[s.name] ?? s.name, Math.round(s.at[0]), Math.round(s.at[1]), Math.round(Math.max(s.y, relief[s.cell] / 10)), Math.round(s.high), Math.round(s.v)]);
}
peaks.sort(byName);

// ------------------------------------------------------------ Linien

/** Punkte in gleichen Abständen */
function resample(line, step) {
  const out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1];
    const b = line[i];
    for (let d = dist(a, b); d >= left; d = dist(a, b)) {
      a = [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d];
      out.push(a);
      left = step;
    }
    left -= dist(a, b);
  }
  return out;
}
/** gleitendes Mittel, dreimal hintereinander; am Ende spiegelt sich die Linie, damit sie gleich lang bleibt */
function smooth(line, reach) {
  const n = line.length, r = Math.max(1, Math.min(Math.round(reach), n - 1));
  const at = (l, i) => (i < 0 ? [2 * l[0][0] - l[-i][0], 2 * l[0][1] - l[-i][1]] : i >= n ? [2 * l[n - 1][0] - l[2 * n - 2 - i][0], 2 * l[n - 1][1] - l[2 * n - 2 - i][1]] : l[i]);
  for (let k = 0; k < 3; k++) {
    const l = line;
    line = l.map((_, i) => {
      let x = 0, z = 0;
      for (let j = i - r; j <= i + r; j++) {
        const p = at(l, j);
        x += p[0];
        z += p[1];
      }
      return [x / (2 * r + 1), z / (2 * r + 1)];
    });
  }
  return line;
}
/** grösste Richtungsänderung im Abstand `k` */
const bend = (l, k = 1) => {
  let most = 0;
  for (let i = k; i + k < l.length; i++) {
    const a = Math.atan2(l[i][1] - l[i - k][1], l[i][0] - l[i - k][0]), b = Math.atan2(l[i + k][1] - l[i][1], l[i + k][0] - l[i][0]);
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
  }
  return most;
};
const waters = [];
/** Länge der Schrift in Schrifthöhen ohne Sperrung, grob: die genaue Breite kennt erst der Browser */
const wide = (name) => name.length * 0.56;
function write(name, kind, size, line) {
  const pts = resample(line, Math.max(size * 0.8, dist(line[0], line.at(-1)) / 24)).flatMap((p, i, l) => {
    const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = dist(a, b) || 1, nx = (-(b[1] - a[1]) / d) * size * 0.5, nz = ((b[0] - a[0]) / d) * size * 0.5;
    return [p[0], p[1], ground(p[0] - nx, p[1] - nz), ground(p[0] + nx, p[1] + nz)].map(Math.round);
  });
  if (pts.length >= 8) waters.push([name, kind, Math.round(size), pts]);
}

// ------------------------------------------------------------ Seen

const lakes = [];
for (const w of osm.water) {
  if (['river', 'canal', 'stream', 'basin', 'wastewater', 'harbour', 'fishpond', 'moat'].includes(w.tags.water)) continue;
  const lines = (w.type === 'way' ? [w.geometry] : w.members.filter((m) => m.geometry && ['outer', 'inner', ''].includes(m.role)).map((m) => m.geometry)).map((g) => g.filter(Boolean).map(local));
  const xs = lines.flat().map((p) => p[0]), zs = lines.flat().map((p) => p[1]);
  if (!xs.length) continue;
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], long = Math.max(x1 - x0, z1 - z0), step = Math.max(4, long / (long > 6000 ? 240 : 110)), w0 = Math.ceil((x1 - x0) / step) + 3, h0 = Math.ceil((z1 - z0) / step) + 3;
  const wet = new Uint8Array(w0 * h0), at = (i) => [x0 + ((i % w0) - 1) * step, z0 + (Math.floor(i / w0) - 1) * step];
  for (let r = 0; r < h0; r++) {
    const z = z0 + (r - 1) * step + 1e-3, cut = [];
    for (const l of lines) for (let i = 1; i < l.length; i++) if (l[i - 1][1] > z !== l[i][1] > z) cut.push(l[i - 1][0] + ((z - l[i - 1][1]) / (l[i][1] - l[i - 1][1])) * (l[i][0] - l[i - 1][0]));
    cut.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cut.length; k += 2) for (let c = Math.ceil((cut[k] - x0) / step) + 1; c <= (cut[k + 1] - x0) / step + 1; c++) wet[r * w0 + c] = 1;
  }
  const area = wet.reduce((a, b) => a + b, 0) * step * step;
  if (area < LAKE) continue;
  lakes.push({ name: plain(w.tags['name:de'] ?? w.tags.name), wet, w0, h0, step, x0, z0, x1, z1, at, area });
}
const inLake = ([x, z]) => lakes.some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1 && l.wet[(Math.round((z - l.z0) / l.step) + 1) * l.w0 + Math.round((x - l.x0) / l.step) + 1]);

/** Abstand zum Ufer in Zellen (8-Nachbarn, zwei Durchgänge) */
function shore({ wet, w0, h0 }) {
  const d = Float32Array.from(wet, (v) => (v ? 1e6 : 0)), q = Math.SQRT2;
  const pull = (i, list) => { for (const [o, c] of list) if (d[i + o] + c < d[i]) d[i] = d[i + o] + c; };
  for (let r = 1; r < h0 - 1; r++) for (let c = 1; c < w0 - 1; c++) pull(r * w0 + c, [[-1, 1], [-w0, 1], [-w0 - 1, q], [-w0 + 1, q]]);
  for (let r = h0 - 2; r > 0; r--) for (let c = w0 - 2; c > 0; c--) pull(r * w0 + c, [[1, 1], [w0, 1], [w0 + 1, q], [w0 - 1, q]]);
  return d;
}
/** Wege übers Wasser von `from` aus; `cost` je Zelle. Ergebnis: Vorgänger und Aufwand */
function spread({ w0 }, d, from, cost) {
  const sum = new Float64Array(d.length).fill(Infinity), prev = new Int32Array(d.length).fill(-1), heap = [[0, from]];
  sum[from] = 0;
  const up = (i) => { for (let p; i && heap[(p = (i - 1) >> 1)][0] > heap[i][0]; i = p) [heap[p], heap[i]] = [heap[i], heap[p]]; };
  const down = () => {
    for (let i = 0; ; ) {
      let m = i;
      for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
      if (m === i) return;
      [heap[m], heap[i]] = [heap[i], heap[m]];
      i = m;
    }
  };
  while (heap.length) {
    const [s, i] = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      down();
    }
    if (s > sum[i]) continue;
    for (const [o, l] of [[1, 1], [-1, 1], [w0, 1], [-w0, 1], [w0 + 1, 1.41], [w0 - 1, 1.41], [1 - w0, 1.41], [-w0 - 1, 1.41]]) {
      const j = i + o;
      if (d[j] <= 0) continue;
      const t = s + l * cost(d[j]);
      if (t >= sum[j]) continue;
      sum[j] = t;
      prev[j] = i;
      heap.push([t, j]);
      up(heap.length - 1);
    }
  }
  return { sum, prev };
}
/** Seen, die die Grundkarte schon anschreibt: [Name, x, z] */
const written = REGION ? JSON.parse(readFileSync(join(BASIC, 'names.json'), 'utf8')).waters.filter((w) => !w[1]).map((w) => [w[0], w[3][0], w[3][1]]) : [];
for (const lake of lakes) {
  const { name, at, step } = lake, mid = [(lake.x0 + lake.x1) / 2, (lake.z0 + lake.z1) / 2];
  if (area && (!area(mid) || written.some(([n, x, z]) => n === name && dist([x, z], mid) < 20000))) continue;
  const d = shore(lake);
  let deep = 0;
  d.forEach((v, i) => v > d[deep] && (deep = i));
  // Mittellinie zwischen den zwei Enden, die übers Wasser am weitesten auseinander liegen
  const end = (from) => {
    const { sum } = spread(lake, d, from, () => 1);
    let e = from;
    sum.forEach((v, i) => v < Infinity && v > sum[e] && (e = i));
    return e;
  };
  const a = end(deep), b = end(a), { prev } = spread(lake, d, a, (v) => 1 + (12 * d[deep] / v) ** 2 / 40), cells = [];
  for (let i = b; i >= 0; i = prev[i]) cells.push(i);
  let axis = resample(cells.map(at), step);
  axis = smooth(axis, axis.length / 14);
  const room = axis.map((p) => d[(Math.round((p[1] - lake.z0) / step) + 1) * lake.w0 + Math.round((p[0] - lake.x0) / step) + 1] * step), length = axis.length * step;
  // lange Seen mehrmals, wie auf der Karte
  const times = Math.max(1, Math.round(length / 11000));
  for (let k = 0; k < times; k++) {
    const from = Math.floor((axis.length * k) / times), to = Math.floor((axis.length * (k + 1)) / times), part = to - from;
    let best = null;
    for (const share of [0.75, 0.6, 0.45]) {
      const n = Math.floor(part * share);
      if (n < 4) continue;
      for (let i = from; i + n < to; i += Math.max(1, Math.floor(part / 40))) {
        const line = axis.slice(i, i + n + 1), free = Math.min(...room.slice(i, i + n + 1)), size = Math.min(700, free * 0.85, (n * step) / wide(name) / 1.15);
        const value = size * (1 - Math.min(0.6, bend(line, Math.max(1, Math.floor(n / 6))))) * (1 - Math.abs(i + n / 2 - (from + to) / 2) / part / 4);
        if (!best || value > best.value) best = { value, line, size, n };
      }
    }
    if (!best || best.size < 9) continue;
    // gesperrt, aber nicht mehr als gut lesbar
    const need = Math.min(best.n, Math.ceil((wide(name) * best.size * 2.3) / step)), cut = Math.floor((best.n - need) / 2);
    write(name, 0, best.size, best.line.slice(cut, cut + need + 1));
  }
}

// ------------------------------------------------------------ Flüsse

const byRiver = new Map();
for (const w of osm.river) {
  if (w.tags.tunnel && w.tags.tunnel !== 'no') continue;
  const name = plain(w.tags['name:de'] ?? w.tags.name);
  if (!byRiver.has(name)) byRiver.set(name, []);
  byRiver.get(name).push({ line: w.geometry.map(local), river: w.tags.waterway === 'river' });
}
const GAP = 400;
for (const [name, ways] of byRiver) {
  // Stücke in Fliessrichtung aneinanderhängen; kleine Lücken (Eindolung, Weiher) zählen nicht
  const chains = [];
  const rest = ways.filter((w) => w.line.length > 1);
  while (rest.length) {
    const c = rest.shift();
    for (let more = true; more; ) {
      more = false;
      for (const [near, join] of [[(w) => dist(c.line.at(-1), w.line[0]), (w) => c.line.push(...w.line)], [(w) => dist(w.line.at(-1), c.line[0]), (w) => c.line.unshift(...w.line)]]) {
        let k = -1, d = GAP;
        rest.forEach((w, i) => near(w) < d && ([k, d] = [i, near(w)]));
        if (k < 0) continue;
        const [w] = rest.splice(k, 1);
        join(w);
        c.river ||= w.river;
        more = true;
      }
    }
    chains.push(c);
  }
  const total = chains.reduce((s, c) => s + c.line.slice(1).reduce((t, p, i) => t + dist(p, c.line[i]), 0), 0);
  for (const { line, river } of chains) {
    const step = 20, pts = resample(line, step), length = pts.length * step;
    if (length < (river ? 1500 : STREAM)) continue;
    const size = !river ? 42 : total > 60000 ? 125 : total > 25000 ? 95 : total > 10000 ? 72 : 55, half = !river ? 5 : total > 60000 ? 38 : total > 25000 ? 18 : 10;
    const n = Math.ceil((wide(name) * size * 1.9) / step), every = Math.max(n * 3, (river ? size * 45 : 4000) / step), times = Math.max(1, Math.round(pts.length / every));
    if (pts.length < n + 4) continue;
    const soft = smooth(pts, (size * 1.6) / step);
    for (let k = 0; k < times; k++) {
      const from = Math.floor((pts.length * k) / times), to = Math.min(Math.floor((pts.length * (k + 1)) / times), pts.length) - n - 1;
      let best = null;
      for (let i = from; i <= Math.max(from, to); i += 3) for (const side of [1, -1]) {
        const mid = soft.slice(i, i + n + 1);
        if (mid.length < n) continue;
        const off = mid.map((p, j) => {
          const a = mid[Math.max(0, j - 1)], b = mid[Math.min(mid.length - 1, j + 1)], d = dist(a, b) || 1, w = (half + size * 0.62) * side;
          return [p[0] - ((b[1] - a[1]) / d) * w, p[1] + ((b[0] - a[0]) / d) * w];
        });
        if (!inside(off[0]) || !inside(off.at(-1)) || [0, n >> 1, n].some((j) => off[j] && inLake(off[j]))) continue;
        // gerade und flach ist gut, quer zum Hang ist schlecht lesbar
        const h = [0, n >> 1, off.length - 1].map((j) => Math.abs(ground(...off[j]) - ground(...mid[j]))), value = bend(off, Math.max(1, Math.round(size / step))) * 2 + Math.max(...h) / size + Math.abs(i - (from + to) / 2) / pts.length;
        if (!best || value < best.value) best = { value, off, steep: Math.max(...h) / size, bent: bend(off, Math.max(1, Math.round(size / step))) };
      }
      if (best && best.steep < 0.75 && best.bent < 0.9) write(name, 1, size, best.off);
    }
  }
}
waters.sort((a, b) => byName([a[0], a[3][0]], [b[0], b[3][0]]) || a[3][1] - b[3][1]);

const rows = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(',\n')}\n]`, text = `{"source":"© OpenStreetMap-Mitwirkende, ODbL 1.0","towns":${rows(towns)},"peaks":${rows(peaks)},"waters":${rows(waters)}}\n`;
writeFileSync(join(OUT, 'names.json'), text);
console.log(`${towns.length} Gemeinden, ${peaks.length} Berge, ${lakes.length} Seen, ${waters.length} Schriftzüge am Boden, ${(text.length / 1e6).toFixed(2)} MB`);
