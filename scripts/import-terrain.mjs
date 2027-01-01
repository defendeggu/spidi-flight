/**
 * Erzeugt die Geländekacheln aus swissALTIRegio (swisstopo, 10 m Raster, LV95).
 *
 *   node scripts/import-terrain.mjs            Grundkarte
 *   node scripts/import-terrain.mjs <region>   Kartenmodul (regions.mjs), nach data-src/maps/<region>/terrain/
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
import { gunzipSync, gzipSync } from 'node:zlib';
import { regionFromArgs } from './regions.mjs';
import { swissOsm } from './swiss-osm.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'data-src/swissaltiregio');
const BASIC = join(ROOT, 'client/public/terrain');
const REGION = regionFromArgs();
const OUT = REGION ? join(ROOT, 'data-src/maps', REGION.id, 'terrain') : BASIC;
const SRC = 'https://data.geo.admin.ch/ch.swisstopo.swissaltiregio/swissaltiregio/swissaltiregio_2056_5728.tif';

/** Gemeinsamer Rasterursprung aller Stufen (LV95, Nordwestecke, Mitte einer Zelle). */
const RASTER = { e: 2600685, n: 1279635 };
/** Ursprung des lokalen Systems: Mitte des Kerns (Konzept 5.1). x = E − e, z = n − N */
const ORIGIN = { e: 2662000, n: 1220500 };
const CELLS = 256;
const BASE = 10;
/**
 * Gebiete in Kacheln der jeweiligen Stufe. In den Stufen 10 und 20 m fehlen Kacheln, die niemand braucht: 20 m gibt es
 * in den sechs Kantonen der Innerschweiz, 10 m in ihren Tälern, um die Flugplätze und im ersten Kern (CORE).
 */
const LEVELS = REGION ? [10, 20, 40, 80, 160].map((cell) => {
  // die gröbste Stufe reicht 20 km über das Fluggebiet hinaus
  const more = cell === 160 ? 20000 : 0, [e0, e1, n0, n1] = REGION.area, two = cell === 10 ? 2 : 1, s = cell * CELLS * two, x0 = Math.floor((e0 - more - RASTER.e) / s), y0 = Math.floor((RASTER.n - n1 - more) / s);
  // die Stufe 10 m deckt genau die Stufe 20 m
  return { cell, x0: x0 * two, y0: y0 * two, nx: (Math.ceil((e1 + more - RASTER.e) / s) - x0) * two, ny: (Math.ceil((RASTER.n - n0 + more) / s) - y0) * two };
}) : [
  { cell: 10, x0: 12, y0: 14, nx: 36, ny: 36 },
  { cell: 20, x0: 6, y0: 7, nx: 18, ny: 18 },
  { cell: 40, x0: 3, y0: 3, nx: 9, ny: 10 },
  { cell: 80, x0: 1, y0: 1, nx: 6, ny: 6 },
  { cell: 160, x0: 0, y0: 0, nx: 4, ny: 4 },
];
/** Seetal, Luzern und Pilatus: lückenlos fein (Kacheln zu 10 m) */
const CORE = { x0: 20, y0: 14, x1: 28, y1: 32 };
/** Orte in den Bergen, die auch fein sein sollen (LV95): Andermatt, Engelberg, Göschenen, Einsiedeln, Muotathal, Oberiberg */
const PLACES = REGION?.places ?? [[2688500, 1165500], [2674000, 1185800], [2688200, 1169300], [2699500, 1220500], [2700000, 1203500], [2702600, 1210600]];
/** Höher oben ist ein Tal kein Talboden mehr (m ü. M.). */
const VALLEY = 900;
/** So weit vor dem Rand gleitet eine Stufe in die nächste gröbere über (Zellen). */
const FADE = 24;
/** Namen für die automatisch gefundenen Seen: ein Punkt darin */
const LAKE_NAMES = REGION?.lakes ?? { Hallwilersee: [2658757, 1237270], Baldeggersee: [2662290, 1227966], Sempachersee: [2654500, 1221500], Zugersee: [2679000, 1218000], Vierwaldstättersee: [2671000, 1208500], Ägerisee: [2690500, 1218500], Zürichsee: [2688000, 1236000], Sarnersee: [2658500, 1191500], Lauerzersee: [2688000, 1210000], Sihlsee: [2702500, 1221000], Lungerersee: [2654900, 1184300], Göscheneralpsee: [2681400, 1166700] };
/**
 * Enden der Pisten aus OpenStreetMap (WGS84), Länge wie publiziert. In welcher Richtung geflogen wird, bestimmt das
 * Gelände: dort, wo der Anflug freier ist, ausser bei `fixed`. `pad`: Heliport, Mitte des Landeplatzes.
 */
const RUNWAYS = REGION?.runways ?? [
  { id: 'buttwil', name: 'Flugplatz Buttwil', a: [47.2679333, 8.3008729], b: [47.2617204, 8.304146], length: 675, width: 40, surface: 'grass', fixed: true },
  { id: 'beromuenster', name: 'Flugplatz Beromünster', a: [47.1921996, 8.2034129], b: [47.1877931, 8.2060656], length: 510, width: 30, surface: 'grass', fixed: true },
  { id: 'triengen', name: 'Flugplatz Triengen', a: [47.2278294, 8.0768804], b: [47.2245668, 8.0797739], width: 15, surface: 'asphalt' },
  { id: 'emmen', name: 'Flugplatz Emmen', a: [47.100065, 8.3137977], b: [47.0843062, 8.2959582], width: 40, surface: 'asphalt' },
  { id: 'buochs', name: 'Flugplatz Buochs', a: [46.9707293, 8.3857998], b: [46.9780326, 8.4080514], width: 40, surface: 'asphalt' },
  { id: 'alpnach', name: 'Flugplatz Alpnach', a: [46.9362254, 8.2818291], b: [46.9494133, 8.2858486], width: 40, surface: 'asphalt' },
  { id: 'kaegiswil', name: 'Flugplatz Kägiswil', a: [46.9040482, 8.2507349], b: [46.9109355, 8.2557484], width: 20, surface: 'asphalt' },
  { id: 'wangen', name: 'Flugplatz Wangen-Lachen', a: [47.205285, 8.8705832], b: [47.2044024, 8.8641413], width: 18, surface: 'asphalt', fixed: true },
  { id: 'pfaffnau', name: 'Heliport Pfaffnau', pad: [47.2352, 7.90997] },
  { id: 'schindellegi', name: 'Heliport Schindellegi', pad: [47.1704571, 8.7136814] },
  { id: 'erstfeld', name: 'Heliport Erstfeld', pad: [46.8341946, 8.6391918] },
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
  sample.forget = () => cache.clear();
  return sample;
  /** Höhen auf einem Raster mit `cell` m, erster Punkt bei e/n. */
  async function sample(e, n, cell, w, h) {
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
  }
}

/** WGS84 → LV95 (Näherung von swisstopo, besser als 1 m) → lokal */
function local([lat, lon]) {
  const f = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3;
  return { x: e - ORIGIN.e, z: ORIGIN.n - n };
}

// ------------------------------------------------------------ OpenStreetMap

async function overpass(name, query) {
  const file = join(ROOT, 'data-src/osm', name);
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'user-agent': 'terrain-import' }, body: new URLSearchParams({ data: query }) });
    if (!res.ok) throw new Error(`Overpass: HTTP ${res.status}`);
    const text = await res.text(), got = JSON.parse(text);
    if (got.remark || !got.elements.length) throw new Error(`Overpass: ${got.remark ?? 'keine Daten'}`);
    writeFileSync(file, text);
  }
  return outlines(JSON.parse(readFileSync(file, 'utf8')).elements);
}
/** pro Fläche ihre Linien in lokalen Metern; für «ungerade = innen» müssen die Ringe nicht zusammengesetzt werden */
function outlines(elements) {
  return elements.map((el) => (el.type === 'way' ? [el.geometry] : el.members.filter((m) => m.type === 'way' && m.geometry).map((m) => m.geometry)).map((g) => g.filter(Boolean).map(({ lat, lon }) => local([lat, lon]))));
}
/** Rasterpunkte in mindestens einer der Flächen, Zeile für Zeile; g: { e, n, cell, w, h } */
function maskOf(areas, g) {
  const mask = new Uint8Array(g.w * g.h), x0 = g.e - ORIGIN.e, z0 = ORIGIN.n - g.n;
  for (const lines of areas) {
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
const swiss = REGION && swissOsm();
const cantons = swiss ? outlines(swiss.cantons.filter((c) => REGION.cantons.includes(c.tags['ISO3166-2']))) : await overpass('cantons.json', '[out:json][timeout:90];rel[boundary=administrative][admin_level=4]["ISO3166-2"~"^CH-(LU|SZ|UR|NW|OW|ZG)$"];out geom;');
const rivers = swiss ? outlines(swiss.rivers) : await overpass('rivers.json', '[out:json][timeout:150][bbox:46.55,7.8,47.43,9.05];(wr[natural=water][water~"^(river|canal)$"];wr[waterway=riverbank];);out geom qt;');

// ------------------------------------------------------------ Raster aller Stufen

/** Kacheln der Grundkarte: in einer Region gehören sie nicht zum Modul, und das Modul schliesst an ihre Höhen an */
const basic = REGION && JSON.parse(readFileSync(join(BASIC, 'index.json'), 'utf8')).levels;
const isBasic = (k, x, y) => {
  const l = basic?.[k];
  return !!l && x >= l.x0 && y >= l.y0 && x < l.x0 + l.nx && y < l.y0 + l.ny && !!l.files[(y - l.y0) * l.nx + x - l.x0];
};
/** setzt die Höhen der Grundkarte in das Raster einer Stufe ein */
function takeBasic(k, g) {
  for (let ty = 0; ty < g.ny; ty++) for (let tx = 0; tx < g.nx; tx++) {
    if (!isBasic(k, tx + g.x0, ty + g.y0)) continue;
    const l = basic[k], b = gunzipSync(readFileSync(join(BASIC, l.files[(ty + g.y0 - l.y0) * l.nx + tx + g.x0 - l.x0])));
    for (let r = 0, i = 0; r < CELLS + 3; r++) for (let c = 0, left = 0; c < CELLS + 3; c++, i++) {
      left = (left + b.readUInt16LE(i * 2)) & 0xffff;
      if (r && c && r < CELLS + 2 && c < CELLS + 2) g.a[(ty * CELLS + r) * g.w + tx * CELLS + c] = left / 10;
    }
  }
}

mkdirSync(CACHE, { recursive: true });
const sample = await openTiff();
/** ganze Fläche einer Stufe mit einem Punkt Rand */
const grids = [];
for (const l of LEVELS) {
  const w = l.nx * CELLS + 3, h = l.ny * CELLS + 3;
  const e = RASTER.e + (l.x0 * CELLS - 1) * l.cell, n = RASTER.n - (l.y0 * CELLS - 1) * l.cell;
  grids.push({ ...l, w, h, e, n, a: await sample(e, n, l.cell, w, h) });
  sample.forget();
}

// ------------------------------------------------------------ Welche feinen Kacheln es gibt

{
  const [fine, mid] = grids, inside = maskOf(cantons, { ...mid, cell: 160, w: mid.nx * 32 + 1, h: mid.ny * 32 + 1, e: mid.e + 20, n: mid.n - 20 });
  const near = [...PLACES, ...RUNWAYS.map(({ a, b, pad }) => { const p = local(pad ?? a), q = local(pad ?? b); return [ORIGIN.e + (p.x + q.x) / 2, ORIGIN.n - (p.z + q.z) / 2]; })];
  fine.has = Array.from({ length: fine.nx * fine.ny }, (_, i) => {
    const tx = i % fine.nx, ty = Math.floor(i / fine.nx), x = tx + fine.x0, y = ty + fine.y0;
    if (isBasic(0, x, y)) return false;
    if (!REGION && x >= CORE.x0 && x < CORE.x1 && y >= CORE.y0 && y < CORE.y1) return true;
    // höchstens 3 km neben einem Platz
    const e0 = RASTER.e + x * 2560, n0 = RASTER.n - y * 2560;
    if (near.some(([e, n]) => Math.hypot(Math.max(e0 - e, 0, e - e0 - 2560), Math.max(n - n0, 0, n0 - 2560 - n)) < 1800)) return true;
    // Talboden: tief gelegen und nicht steil
    let low = 0, all = 0;
    for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) {
      if (!inside[(ty * 16 + r) * (mid.nx * 32 + 1) + tx * 16 + c]) continue;
      const j = (ty * CELLS + r * 16 + 9) * fine.w + tx * CELLS + c * 16 + 9, h = fine.a[j], slope = Math.hypot(fine.a[j + 4] - fine.a[j - 4], fine.a[j + 4 * fine.w] - fine.a[j - 4 * fine.w]) / 80;
      all++;
      if (h < VALLEY && slope < 0.14) low++;
    }
    return all > 40 && low > 64;
  });
  mid.has = Array.from({ length: mid.nx * mid.ny }, (_, i) => {
    const tx = i % mid.nx, ty = Math.floor(i / mid.nx);
    if (isBasic(1, tx + mid.x0, ty + mid.y0)) return false;
    for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) if (fine.has[(ty * 2 + j) * fine.nx + tx * 2 + k]) return true;
    let all = 0;
    for (let r = 0; r <= 32; r++) for (let c = 0; c <= 32; c++) all += inside[(ty * 32 + r) * (mid.nx * 32 + 1) + tx * 32 + c];
    return all > 60;
  });
  if (REGION) grids.slice(2).forEach((g, k) => {
    // 40 m nur, wo die Kantone sind; die groben Stufen überall
    const own = g.cell === 40 ? maskOf(cantons, { cell: 320, w: g.nx * 32 + 1, h: g.ny * 32 + 1, e: g.e + 40, n: g.n - 40 }) : null;
    g.has = Array.from({ length: g.nx * g.ny }, (_, i) => {
      const tx = i % g.nx, ty = Math.floor(i / g.nx);
      if (isBasic(k + 2, tx + g.x0, ty + g.y0)) return false;
      if (!own) return true;
      for (let r = 0; r <= 32; r++) for (let c = 0; c <= 32; c++) if (own[(ty * 32 + r) * (g.nx * 32 + 1) + tx * 32 + c]) return true;
      return false;
    });
  });
  for (const g of REGION ? grids : [fine, mid]) {
    console.log(`${g.cell} m: ${g.has.filter(Boolean).length} Kacheln`);
    for (let y = 0; y < g.ny; y++) console.log(g.has.slice(y * g.nx, y * g.nx + g.nx).map((v) => (v ? '#' : '·')).join(''));
  }
  if (process.argv.includes('--plan')) process.exit(0);
}
const bilinear = (g, e, n) => {
  const fc = Math.min(g.w - 1.001, Math.max(0, (e - g.e) / g.cell)), fr = Math.min(g.h - 1.001, Math.max(0, (g.n - n) / g.cell)), c = Math.floor(fc), r = Math.floor(fr), u = fc - c, v = fr - r, i = r * g.w + c;
  return (g.a[i] * (1 - u) + g.a[i + 1] * u) * (1 - v) + (g.a[i + g.w] * (1 - u) + g.a[i + g.w + 1] * u) * v;
};
// Am Rand ihres Gebiets und vor jeder Lücke gleitet eine Stufe in die nächste über, sonst gäbe es dort eine Kante.
if (REGION) takeBasic(LEVELS.length - 1, grids.at(-1));
for (let k = LEVELS.length - 2; k >= 0; k--) {
  const g = grids[k], next = grids[k + 1], there = (x, y) => x >= 0 && y >= 0 && x < g.nx && y < g.ny && (!g.has || g.has[y * g.nx + x]);
  for (let ty = -1; ty <= g.ny; ty++)
    for (let tx = -1; tx <= g.nx; tx++) {
      if (there(tx, ty)) continue;
      // Lücke mit einem Saum von FADE Zellen: der kleinste Abstand zu einer Lücke zählt
      for (let r = Math.max(0, ty * CELLS + 1 - FADE); r < Math.min(g.h, (ty + 1) * CELLS + 2 + FADE); r++)
        for (let c = Math.max(0, tx * CELLS + 1 - FADE); c < Math.min(g.w, (tx + 1) * CELLS + 2 + FADE); c++) {
          const d = Math.max(tx * CELLS + 1 - c, c - (tx + 1) * CELLS - 1, ty * CELLS + 1 - r, r - (ty + 1) * CELLS - 1, 0), i = r * g.w + c;
          g.gap ??= new Uint8Array(g.w * g.h).fill(FADE);
          if (d < g.gap[i]) g.gap[i] = d;
        }
    }
  for (let i = 0; i < g.gap.length; i++) {
    if (g.gap[i] >= FADE) continue;
    const t = g.gap[i] / FADE, f = t * t * (3 - 2 * t), r = Math.floor(i / g.w), c = i % g.w;
    g.a[i] = bilinear(next, g.e + c * g.cell, g.n - r * g.cell) * (1 - f) + g.a[i] * f;
  }
  delete g.gap;
  if (REGION) takeBasic(k, g);
}

// ------------------------------------------------------------ Seen: grosse, völlig ebene Flächen

const far = grids.at(-1), LC = 40, lw = far.nx * CELLS * 4 + 3, lh = far.ny * CELLS * 4 + 3, le = RASTER.e + far.x0 * CELLS * far.cell - LC, ln = RASTER.n - far.y0 * CELLS * far.cell + LC;
const lakeGrid = await sample(le, ln, LC, lw, lh), lakeId = new Uint16Array(lw * lh), lakes = [];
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
  if (lakes.length > 1000) throw new Error('Zu viele Seen');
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


// ------------------------------------------------------------ Kacheln

rmSync(OUT, { recursive: true, force: true });
const N = CELLS + 3, levels = [];
let total = 0;
for (const g of grids) {
  const files = [], river = g.cell < 40 ? maskOf(rivers, g) : null;
  mkdirSync(join(OUT, String(g.cell)), { recursive: true });
  for (let ty = 0; ty < g.ny; ty++)
    for (let tx = 0; tx < g.nx; tx++) {
      if (g.has && !g.has[ty * g.nx + tx]) {
        files.push('');
        continue;
      }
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

const ground = (x, z) => bilinear(grids[0], ORIGIN.e + x, ORIGIN.n - z), round = (v) => Math.round(v * 1000) / 1000;
/** Wie weit der Gleitweg (3°) über dem Gelände bleibt, bis 6 km vor der Piste (m); darunter hilft auch das Gelände danach. */
function clearance(x, z, heading, length) {
  let least = Infinity;
  const h = ground(x - Math.sin(heading) * (length / 2), z + Math.cos(heading) * (length / 2));
  for (let d = 300; d < 6000; d += 50) for (const side of [-0.06, 0, 0.06]) {
    const a = length / 2 + d, px = x - Math.sin(heading + side) * a, pz = z + Math.cos(heading + side) * a;
    least = Math.min(least, h + d * 0.0524 - ground(px, pz));
  }
  return least;
}
const runways = RUNWAYS.map(({ id, name, a, b, pad, width = 30, surface = 'pad', fixed, ...o }) => {
  if (pad) {
    const { x, z } = local(pad);
    return { id, name, x: round(x), z: round(z), heading: 0, length: 30, width: 30, surface, profile: [round(ground(x, z)), 0, 0] };
  }
  const p = local(a), q = local(b), x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, length = o.length ?? Math.round(Math.hypot(q.x - p.x, q.z - p.z) / 10) * 10, m = 61;
  let heading = Math.atan2(q.x - p.x, p.z - q.z);
  if (!fixed) {
    const there = clearance(x, z, heading, length), back = clearance(x, z, heading + Math.PI, length);
    console.log(`${name}: ${length} m, Anflug ${Math.round(((heading * 180) / Math.PI + 360) % 360)}° ${there.toFixed(0)} m frei, Gegenrichtung ${back.toFixed(0)} m`);
    if (back > there) heading += heading > 0 ? -Math.PI : Math.PI;
  }
  let s2 = 0, s4 = 0, h0 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < m; i++) {
    const t = (2 * i) / (m - 1) - 1, d = (t * length) / 2, h = ground(x + Math.sin(heading) * d, z - Math.cos(heading) * d);
    s2 += t * t;
    s4 += t ** 4;
    h0 += h;
    h1 += h * t;
    h2 += h * t * t;
  }
  const c = (h2 - (h0 * s2) / m) / (s4 - (s2 * s2) / m);
  return { id, name, x: round(x), z: round(z), heading: Math.round(heading * 1e6) / 1e6, length, width, surface, profile: [(h0 - c * s2) / m, h1 / s2, c].map(round) };
});

const index = { source: 'swissALTIRegio © swisstopo', origin: ORIGIN, raster: { x: RASTER.e - ORIGIN.e, z: ORIGIN.n - RASTER.n }, cells: CELLS, lakes: lakes.filter((l) => l.name), runways, levels };
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`${levels.map((l) => `${l.files.filter(Boolean).length} × ${l.cell} m`).join(', ')}: ${(total / 1e6).toFixed(2)} MB, ${lakes.length} Seen`);
console.table(lakes.sort((a, b) => b.area - a.area).slice(0, 24));
