/**
 * Erzeugt die Geländekacheln aus swissALTIRegio (swisstopo, 10 m Raster, LV95).
 *
 *   node scripts/import-terrain.mjs
 *
 * Die Gesamtdatei ist ein cloud-optimiertes GeoTIFF von 10 GB mit verkleinerten Fassungen. Geladen werden nur die
 * nötigen Ausschnitte (HTTP-Range), sie bleiben in data-src/ liegen. Gleiche Eingabe ergibt gleiche Dateien.
 *
 * Kachel: 259 × 259 Punkte: 256 Zellen, Kanten mit den Nachbarn geteilt, dazu ringsum ein Punkt Rand für die Normalen.
 * Inhalt (gzip): Höhen als Uint16 in 0,1-m-Schritten, zeilenweise als Differenz zum linken Nachbarn, danach ein Bit
 * pro Punkt für Wasser. Ablage: client/public/terrain/<stufe>/<x>_<y>.<prüfsumme>.bin + index.json
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'data-src/swissaltiregio');
const OUT = join(ROOT, 'client/public/terrain');
const SRC = 'https://data.geo.admin.ch/ch.swisstopo.swissaltiregio/swissaltiregio/swissaltiregio_2056_5728.tif';

/** Gemeinsamer Rasterursprung aller Stufen (LV95, Nordwestecke, Mitte einer Zelle). */
const RASTER = { e: 2600685, n: 1279635 };
/** Ursprung des lokalen Systems: Mitte des Kerns (Konzept 5.1). x = E − e, z = n − N */
const ORIGIN = { e: 2662000, n: 1220500 };
const CELLS = 256;
const BASE = 10;
/** Gebiete in Kacheln der jeweiligen Stufe: Kern (10, 20 m), Ring (40, 80 m), Ferne (160 m) */
const LEVELS = [
  { cell: 10, x0: 20, y0: 14, nx: 8, ny: 18 },
  { cell: 20, x0: 10, y0: 7, nx: 4, ny: 9 },
  { cell: 40, x0: 3, y0: 3, nx: 6, ny: 6 },
  { cell: 80, x0: 1, y0: 1, nx: 4, ny: 4 },
  { cell: 160, x0: 0, y0: 0, nx: 3, ny: 3 },
];
/** So weit vor dem Rand gleitet eine Stufe in die nächste gröbere über (Zellen). */
const FADE = 24;
/** Namen für die automatisch gefundenen Seen: ein Punkt darin */
const LAKE_NAMES = { Hallwilersee: [2658757, 1237270], Baldeggersee: [2662290, 1227966], Sempachersee: [2654500, 1221500], Zugersee: [2679000, 1218000], Vierwaldstättersee: [2671000, 1208500], Ägerisee: [2690500, 1218500], Zürichsee: [2688000, 1236000], Sarnersee: [2658500, 1191500], Lauerzersee: [2688000, 1210000] };
/** Enden der Graspisten aus OpenStreetMap (WGS84), Länge wie publiziert */
const RUNWAYS = [
  { id: 'buttwil', name: 'Flugplatz Buttwil', a: [47.2679333, 8.3008729], b: [47.2617204, 8.304146], length: 675, width: 40 },
  { id: 'beromuenster', name: 'Flugplatz Beromünster', a: [47.1921996, 8.2034129], b: [47.1877931, 8.2060656], length: 510, width: 30 },
];

// ------------------------------------------------------------ GeoTIFF

async function range(from, length, name) {
  const file = join(CACHE, name);
  if (existsSync(file)) return readFileSync(file);
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(SRC, { headers: { range: `bytes=${from}-${from + length - 1}` } });
      if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== length) throw new Error(`${buf.length} statt ${length} Bytes`);
      writeFileSync(file, buf);
      return buf;
    } catch (e) {
      if (attempt === 4) throw e;
    }
  }
}

/** TIFF-LZW: Codes ab dem höchsten Bit, Breite wechselt einen Code früher als bei GIF. */
function lzw(src, size) {
  const out = Buffer.alloc(size);
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), len = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) [suffix[i], len[i]] = [i, 1];
  let next = 258, width = 9, prev = -1, pos = 0, acc = 0, bits = 0;
  const first = (c) => {
    while (len[c] > 1) c = prefix[c];
    return suffix[c];
  };
  const write = (c) => {
    const n = len[c];
    for (let i = pos + n - 1, k = c; i >= pos; i--, k = prefix[k]) if (i < size) out[i] = suffix[k];
    pos += n;
  };
  for (let i = 0; pos < size; ) {
    while (bits < width) {
      if (i >= src.length) return out;
      acc = ((acc << 8) | src[i++]) >>> 0;
      bits += 8;
    }
    const code = (acc >>> (bits - width)) & ((1 << width) - 1);
    bits -= width;
    acc &= (1 << bits) - 1;
    if (code === 257) break;
    if (code === 256) {
      [next, width, prev] = [258, 9, -1];
      continue;
    }
    if (prev >= 0 && next < 4096) {
      prefix[next] = prev;
      suffix[next] = first(code < next ? code : prev);
      len[next] = len[prev] + 1;
      next++;
    }
    write(code);
    prev = code;
    width = next >= 2047 ? 12 : next >= 1023 ? 11 : next >= 511 ? 10 : 9;
  }
  return out;
}

/** Hauptbild und verkleinerte Fassungen; `level(f)` liest die Fassung mit f-facher Zellgrösse. */
async function openTiff() {
  const head = await range(0, 65536, 'head.bin');
  if (head.toString('latin1', 0, 2) !== 'II' || head.readUInt16LE(2) !== 43) throw new Error('Kein BigTIFF (little endian)');
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8, 16: 8 };
  const images = [];
  for (let at = Number(head.readBigUInt64LE(8)), nr = 0; at; nr++) {
    // ein Verzeichnis hat höchstens ein paar Dutzend Einträge zu 20 Bytes
    const dir = at + 1024 <= head.length ? head.subarray(at, at + 1024) : await range(at, 1024, `dir-${nr}.bin`);
    const n = Number(dir.readBigUInt64LE(0)), tags = {};
    for (let i = 0, o = 8; i < n; i++, o += 20) {
      const tag = dir.readUInt16LE(o), type = dir.readUInt16LE(o + 2), count = Number(dir.readBigUInt64LE(o + 4)), bytes = count * (SIZE[type] ?? 1);
      tags[tag] = { type, bytes, buf: dir.subarray(o + 12, o + 20), at: bytes > 8 ? Number(dir.readBigUInt64LE(o + 12)) : 0 };
    }
    images.push({ nr, tags });
    at = Number(dir.readBigUInt64LE(8 + n * 20));
  }
  const load = async (img, tag) => {
    const t = img.tags[tag];
    if (t.at && !t.loaded) {
      t.buf = t.at + t.bytes <= head.length ? head.subarray(t.at, t.at + t.bytes) : await range(t.at, t.bytes, `tag-${img.nr}-${tag}.bin`);
      t.loaded = true;
    }
  };
  const num = (img, tag, i = 0) => {
    const { type, buf } = img.tags[tag];
    return type === 3 ? buf.readUInt16LE(i * 2) : type === 4 ? buf.readUInt32LE(i * 4) : type === 12 ? buf.readDoubleLE(i * 8) : Number(buf.readBigUInt64LE(i * 8));
  };
  const main = images[0];
  await load(main, 33550);
  await load(main, 33922);
  if (num(main, 33550) !== BASE) throw new Error('Raster ist nicht 10 m');
  // Aussenecke der ersten Zelle
  const corner = { e: num(main, 33922, 3), n: num(main, 33922, 4) }, width = num(main, 256);
  const cache = new Map();
  /** Liest ein Rechteck in Zellen der Fassung. */
  async function read(f, c0, r0, w, h) {
    const img = images.find((x) => Math.round(width / num(x, 256)) === f);
    if (!img) throw new Error(`Keine Fassung 1:${f}`);
    if (num(img, 259) !== 5 || num(img, 322) !== 256 || (img.tags[317] && num(img, 317) !== 1)) throw new Error('Unerwartetes TIFF-Format');
    await load(img, 324);
    await load(img, 325);
    const perRow = Math.ceil(num(img, 256) / 256), out = new Float32Array(w * h), jobs = [];
    for (let by = r0 >> 8; by <= (r0 + h - 1) >> 8; by++) for (let bx = c0 >> 8; bx <= (c0 + w - 1) >> 8; bx++) jobs.push([bx, by]);
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let job; (job = jobs.pop()); ) {
        const [bx, by] = job, i = by * perRow + bx, key = `${f}:${i}`;
        if (!cache.has(key)) {
          const raw = lzw(await range(num(img, 324, i), num(img, 325, i), f === 1 ? `block-${bx}-${by}.bin` : `block-${f}-${bx}-${by}.bin`), 256 * 256 * 4);
          cache.set(key, new Float32Array(raw.buffer, raw.byteOffset, 256 * 256));
        }
        const data = cache.get(key);
        for (let r = Math.max(r0, by * 256); r < Math.min(r0 + h, by * 256 + 256); r++)
          for (let c = Math.max(c0, bx * 256); c < Math.min(c0 + w, bx * 256 + 256); c++) {
            const v = data[(r & 255) * 256 + (c & 255)];
            if (!(v > 0 && v < 5000)) throw new Error(`Ungültige Höhe ${v}`);
            out[(r - r0) * w + c - c0] = v;
          }
      }
    }));
    return out;
  }
  /** Höhen auf einem Raster mit `cell` m, erster Punkt bei e/n. */
  return async function sample(e, n, cell, w, h) {
    if (cell === 2 * BASE) {
      // keine Fassung 1:2 in der Datei: gewichtetes Mittel aus 3 × 3 Punkten
      const W = 2 * w + 1, fine = await sample(e - BASE, n + BASE, BASE, W, 2 * h + 1), out = new Float32Array(w * h);
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          let sum = 0;
          for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += fine[(2 * r + j) * W + 2 * c + i] * (j === 1 ? 2 : 1) * (i === 1 ? 2 : 1);
          out[r * w + c] = sum / 16;
        }
      return out;
    }
    const f = cell / BASE, size = BASE * f, fc = (e - corner.e) / size - 0.5, fr = (corner.n - n) / size - 0.5, c0 = Math.floor(fc), r0 = Math.floor(fr), u = fc - c0, v = fr - r0;
    const src = await read(f, c0, r0, w + 1, h + 1), out = new Float32Array(w * h), s = w + 1;
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        const i = r * s + c;
        out[r * w + c] = (src[i] * (1 - u) + src[i + 1] * u) * (1 - v) + (src[i + s] * (1 - u) + src[i + s + 1] * u) * v;
      }
    return out;
  };
}

// ------------------------------------------------------------ Raster aller Stufen

mkdirSync(CACHE, { recursive: true });
const sample = await openTiff();
/** ganze Fläche einer Stufe mit einem Punkt Rand */
const grids = [];
for (const l of LEVELS) {
  const w = l.nx * CELLS + 3, h = l.ny * CELLS + 3;
  const e = RASTER.e + (l.x0 * CELLS - 1) * l.cell, n = RASTER.n - (l.y0 * CELLS - 1) * l.cell;
  grids.push({ ...l, w, h, e, n, a: await sample(e, n, l.cell, w, h) });
}
const bilinear = (g, e, n) => {
  const fc = Math.min(g.w - 1.001, Math.max(0, (e - g.e) / g.cell)), fr = Math.min(g.h - 1.001, Math.max(0, (g.n - n) / g.cell)), c = Math.floor(fc), r = Math.floor(fr), u = fc - c, v = fr - r, i = r * g.w + c;
  return (g.a[i] * (1 - u) + g.a[i + 1] * u) * (1 - v) + (g.a[i + g.w] * (1 - u) + g.a[i + g.w + 1] * u) * v;
};
// Am Rand ihres Gebiets gleitet jede Stufe in die nächste mit grösserem Gebiet über, sonst gäbe es dort eine Kante.
for (let k = LEVELS.length - 2; k >= 0; k--) {
  const g = grids[k], next = grids.slice(k + 1).find((o) => o.nx * o.cell > g.nx * g.cell);
  for (let r = 0; r < g.h; r++)
    for (let c = 0; c < g.w; c++) {
      const d = Math.min(c - 1, r - 1, g.w - 2 - c, g.h - 2 - r);
      if (d >= FADE) continue;
      const t = Math.max(0, d / FADE), s = t * t * (3 - 2 * t), i = r * g.w + c;
      g.a[i] = bilinear(next, g.e + c * g.cell, g.n - r * g.cell) * (1 - s) + g.a[i] * s;
    }
}

// ------------------------------------------------------------ Seen: grosse, völlig ebene Flächen

const far = grids.at(-1), LC = 40, lw = far.nx * CELLS * 4 + 3, lh = far.ny * CELLS * 4 + 3, le = RASTER.e - LC, ln = RASTER.n + LC;
const lakeGrid = await sample(le, ln, LC, lw, lh), lakeId = new Uint8Array(lw * lh), lakes = [];
const flat = (i) => Math.abs(lakeGrid[i] - lakeGrid[i + 1]) < 0.02 && Math.abs(lakeGrid[i] - lakeGrid[i + lw]) < 0.02;
const seen = new Uint8Array(lw * lh);
for (let s = 0; s < lw * (lh - 1) - 1; s++) {
  if (seen[s] || !flat(s)) continue;
  const list = [s], h0 = lakeGrid[s];
  seen[s] = 1;
  for (let k = 0; k < list.length; k++)
    for (const d of [1, -1, lw, -lw]) {
      const j = list[k] + d;
      if (j >= 0 && j < seen.length && !seen[j] && Math.abs(lakeGrid[j] - h0) < 0.05) {
        seen[j] = 1;
        list.push(j);
      }
    }
  if (list.length * LC * LC < 250_000) continue;
  lakes.push({ level: Math.round(h0 * 100) / 100, area: Math.round((list.length * LC * LC) / 1e4) / 100 });
  if (lakes.length > 250) throw new Error('Zu viele Seen');
  for (const j of list) lakeId[j] = lakes.length;
}
const lakeAt = (e, n, reach) => {
  const c = Math.round((e - le) / LC), r = Math.round((ln - n) / LC);
  for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
    const cc = c + i, rr = r + j;
    if (cc >= 0 && rr >= 0 && cc < lw && rr < lh && lakeId[rr * lw + cc]) return lakeId[rr * lw + cc];
  }
  return 0;
};
for (const [name, [e, n]] of Object.entries(LAKE_NAMES)) {
  // nächster Punkt, der ringsum Wasser hat
  const c0 = Math.round((e - le) / LC), r0 = Math.round((ln - n) / LC);
  let best = null;
  for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) {
    const c = c0 + i, r = r0 + j, id = lakeId[r * lw + c], d = Math.hypot(i, j);
    if (id && (!best || d < best.d) && [-4, 4].every((k) => lakeId[r * lw + c + k] === id && lakeId[(r + k) * lw + c] === id)) best = { d, id, c, r };
  }
  if (best) Object.assign(lakes[best.id - 1], { name, x: le + best.c * LC - ORIGIN.e, z: ORIGIN.n - ln + best.r * LC });
  else console.warn(`${name}: kein See gefunden`);
}

/** WGS84 → LV95 (Näherung von swisstopo, besser als 1 m) → lokal */
function local([lat, lon]) {
  const f = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3;
  return { x: e - ORIGIN.e, z: ORIGIN.n - n };
}

// ------------------------------------------------------------ Flüsse: Flächen aus OpenStreetMap, nur in den feinen Stufen

const RIVERS = join(ROOT, 'data-src/osm/rivers.json');
if (!existsSync(RIVERS)) {
  mkdirSync(dirname(RIVERS), { recursive: true });
  const data = '[out:json][timeout:150][bbox:46.55,7.8,47.43,9.05];(wr[natural=water][water~"^(river|canal)$"];wr[waterway=riverbank];);out geom qt;';
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'user-agent': 'terrain-import' }, body: new URLSearchParams({ data }) });
  if (!res.ok) throw new Error(`Overpass: HTTP ${res.status}`);
  const text = await res.text(), got = JSON.parse(text);
  if (got.remark || !got.elements.length) throw new Error(`Overpass: ${got.remark ?? 'keine Daten'}`);
  writeFileSync(RIVERS, text);
}
const rivers = JSON.parse(readFileSync(RIVERS, 'utf8')).elements.map((el) => (el.type === 'way' ? [el.geometry] : el.members.filter((m) => m.type === 'way' && m.geometry).map((m) => m.geometry)).map((g) => g.filter(Boolean).map(({ lat, lon }) => local([lat, lon]))));
/** Rasterpunkte in einer Flussfläche (Regel «ungerade = innen», Zeile für Zeile) */
function riverMask(g) {
  const mask = new Uint8Array(g.w * g.h), x0 = g.e - ORIGIN.e, z0 = ORIGIN.n - g.n;
  for (const lines of rivers) {
    const rows = new Map();
    for (const line of lines)
      for (let i = 1; i < line.length; i++) {
        const [a, b] = line[i - 1].z < line[i].z ? [line[i - 1], line[i]] : [line[i], line[i - 1]];
        for (let r = Math.max(0, Math.ceil((a.z - z0) / g.cell)); r < g.h && z0 + r * g.cell < b.z; r++) {
          if (!rows.has(r)) rows.set(r, []);
          rows.get(r).push((a.x + ((z0 + r * g.cell - a.z) / (b.z - a.z)) * (b.x - a.x) - x0) / g.cell);
        }
      }
    for (const [r, xs] of rows) {
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(xs[k])); c < g.w && c < xs[k + 1]; c++) mask[r * g.w + c] = 1;
    }
  }
  return mask;
}

// ------------------------------------------------------------ Kacheln

rmSync(OUT, { recursive: true, force: true });
const N = CELLS + 3, levels = [];
let total = 0;
for (const g of grids) {
  const files = [], river = g.cell < 40 ? riverMask(g) : null;
  mkdirSync(join(OUT, String(g.cell)), { recursive: true });
  for (let ty = 0; ty < g.ny; ty++)
    for (let tx = 0; tx < g.nx; tx++) {
      const buf = Buffer.alloc(N * N * 2 + Math.ceil((N * N) / 8));
      for (let r = 0, i = 0; r < N; r++) {
        let left = 0;
        for (let c = 0; c < N; c++, i++) {
          const gc = tx * CELLS + c, gr = ty * CELLS + r, h = g.a[gr * g.w + gc], v = Math.round(h * 10), e = g.e + gc * g.cell, n = g.n - gr * g.cell;
          buf.writeUInt16LE((v - left) & 0xffff, i * 2);
          left = v;
          const id = lakeAt(e, n, g.cell < 40 ? 2 : 0);
          if (river?.[gr * g.w + gc] || (id && (g.cell >= 40 || Math.abs(h - lakes[id - 1].level) < 0.1))) buf[N * N * 2 + (i >> 3)] |= 1 << (i & 7);
        }
      }
      const z = gzipSync(buf, { level: 9 });
      z[9] = 255; // Betriebssystem im Kopf: überall gleich
      const file = `${g.cell}/${g.x0 + tx}_${g.y0 + ty}.${createHash('sha256').update(z).digest('hex').slice(0, 8)}.bin`;
      writeFileSync(join(OUT, file), z);
      files.push(file);
      total += z.length;
    }
  levels.push({ cell: g.cell, x0: g.x0, y0: g.y0, nx: g.nx, ny: g.ny, files });
}

// ------------------------------------------------------------ Pisten: Parabel durch das natürliche Gelände

const runways = RUNWAYS.map(({ id, name, a, b, length, width }) => {
  const p = local(a), q = local(b), x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, heading = Math.atan2(q.x - p.x, p.z - q.z), m = 61;
  let s2 = 0, s4 = 0, h0 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < m; i++) {
    const t = (2 * i) / (m - 1) - 1, d = (t * length) / 2, h = bilinear(grids[0], ORIGIN.e + x + Math.sin(heading) * d, ORIGIN.n - z + Math.cos(heading) * d);
    s2 += t * t;
    s4 += t ** 4;
    h0 += h;
    h1 += h * t;
    h2 += h * t * t;
  }
  const c = (h2 - (h0 * s2) / m) / (s4 - (s2 * s2) / m), r = (v) => Math.round(v * 1000) / 1000;
  return { id, name, x: r(x), z: r(z), heading: Math.round(heading * 1e6) / 1e6, length, width, profile: [(h0 - c * s2) / m, h1 / s2, c].map(r) };
});

const index = { source: 'swissALTIRegio © swisstopo', origin: ORIGIN, raster: { x: RASTER.e - ORIGIN.e, z: ORIGIN.n - RASTER.n }, cells: CELLS, lakes: lakes.filter((l) => l.name), runways, levels };
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`${levels.map((l) => `${l.files.length} × ${l.cell} m`).join(', ')}: ${(total / 1e6).toFixed(2)} MB, ${lakes.length} Seen`);
console.table(lakes.sort((a, b) => b.area - a.area).slice(0, 24));
