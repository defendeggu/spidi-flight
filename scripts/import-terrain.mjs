/**
 * Erzeugt die Geländekacheln aus swissALTIRegio (swisstopo, 10 m Raster, LV95).
 *
 *   node scripts/import-terrain.mjs
 *
 * Die Gesamtdatei ist ein cloud-optimiertes GeoTIFF von 10 GB. Geladen werden nur die nötigen Ausschnitte (HTTP-Range),
 * sie bleiben in data-src/ liegen. Gleiche Eingabe ergibt gleiche Dateien.
 *
 * Kachel: 257 × 257 Punkte (Kanten mit den Nachbarn geteilt), Uint16 in 0,1-m-Schritten, zeilenweise als
 * Differenz zum linken Nachbarn, gzip. Ablage: client/public/terrain/<stufe>/<x>_<y>.<prüfsumme>.bin + index.json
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
const RASTER = { e: 2595565, n: 1302675 };
/** Ursprung des lokalen Systems: Mitte des Kerns (Konzept 5.1). x = E − e, z = n − N */
const ORIGIN = { e: 2662000, n: 1220500 };
const CELLS = 256;
const BASE = 10;
/** Gebiet in 10-m-Kacheln (2,56 km): E 2657,0–2672,4 / N 1225,9–1241,2, Seetal mit Buttwil */
const AREA = { x0: 24, y0: 24, nx: 6, ny: 6 };
const LEVELS = [10, 20];
/** Seen: ein Punkt im See, der Seespiegel wird aus den Höhendaten gelesen */
const LAKES = [
  { name: 'Hallwilersee', e: 2658757, n: 1237270 },
  { name: 'Baldeggersee', e: 2662290, n: 1227966 },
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

async function openTiff() {
  const head = await range(0, 65536, 'head.bin');
  if (head.toString('latin1', 0, 2) !== 'II' || head.readUInt16LE(2) !== 43) throw new Error('Kein BigTIFF (little endian)');
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8, 16: 8 };
  let o = Number(head.readBigUInt64LE(8));
  const tags = {};
  const n = Number(head.readBigUInt64LE(o));
  o += 8;
  for (let i = 0; i < n; i++, o += 20) {
    const tag = head.readUInt16LE(o), type = head.readUInt16LE(o + 2), count = Number(head.readBigUInt64LE(o + 4));
    const bytes = count * (SIZE[type] ?? 1);
    let buf = head.subarray(o + 12, o + 20);
    if (bytes > 8) {
      const at = Number(head.readBigUInt64LE(o + 12));
      buf = at + bytes <= head.length ? head.subarray(at, at + bytes) : await range(at, bytes, `tag-${tag}.bin`);
    }
    tags[tag] = { type, count, buf };
  }
  const num = (tag, i = 0) => {
    const { type, buf } = tags[tag];
    if (type === 3) return buf.readUInt16LE(i * 2);
    if (type === 4) return buf.readUInt32LE(i * 4);
    if (type === 12) return buf.readDoubleLE(i * 8);
    if (type === 16) return Number(buf.readBigUInt64LE(i * 8));
    throw new Error(`Tag ${tag}: Typ ${type}`);
  };
  if (num(259) !== 5 || num(258) !== 32 || num(322) !== 256 || (tags[317] && num(317) !== 1)) throw new Error('Unerwartetes TIFF-Format');
  if (num(33550) !== BASE) throw new Error('Raster ist nicht 10 m');
  const perRow = Math.ceil(num(256) / 256);
  // Tiepoint = Aussenecke der ersten Zelle, die Höhe gilt für die Mitte
  const e0 = num(33922, 3) + BASE / 2, n0 = num(33922, 4) - BASE / 2;
  const blocks = new Map();
  const block = (bx, by) => {
    const i = by * perRow + bx;
    if (!blocks.has(i))
      blocks.set(i, range(num(324, i), num(325, i), `block-${bx}-${by}.bin`).then((b) => {
        const raw = lzw(b, 256 * 256 * 4);
        return new Float32Array(raw.buffer, raw.byteOffset, 256 * 256);
      }));
    return blocks.get(i);
  };
  return { e0, n0, block };
}

// ------------------------------------------------------------ Kacheln

mkdirSync(CACHE, { recursive: true });
const tiff = await openTiff();
const col0 = (RASTER.e - tiff.e0) / BASE + AREA.x0 * CELLS;
const row0 = (tiff.n0 - RASTER.n) / BASE + AREA.y0 * CELLS;
if (!Number.isInteger(col0) || !Number.isInteger(row0)) throw new Error('Raster passt nicht zu den Quelldaten');
const W = AREA.nx * CELLS + 1, H = AREA.ny * CELLS + 1;
const grid = new Float32Array(W * H);
const jobs = [];
for (let by = row0 >> 8; by <= (row0 + H - 1) >> 8; by++) for (let bx = col0 >> 8; bx <= (col0 + W - 1) >> 8; bx++) jobs.push([bx, by]);
console.log(`${jobs.length} Ausschnitte aus swissALTIRegio …`);
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job; (job = jobs.pop()); ) {
      const [bx, by] = job;
      const data = await tiff.block(bx, by);
      for (let r = Math.max(row0, by * 256); r < Math.min(row0 + H, by * 256 + 256); r++)
        for (let c = Math.max(col0, bx * 256); c < Math.min(col0 + W, bx * 256 + 256); c++) {
          const h = data[(r & 255) * 256 + (c & 255)];
          if (!(h > 0 && h < 5000)) throw new Error(`Ungültige Höhe ${h} bei ${c}/${r}`);
          grid[(r - row0) * W + c - col0] = h;
        }
    }
  }),
);

rmSync(OUT, { recursive: true, force: true });
const levels = [];
let total = 0;
for (const cell of LEVELS) {
  const f = cell / BASE;
  if (AREA.x0 % f || AREA.y0 % f || AREA.nx % f || AREA.ny % f) throw new Error(`Gebiet passt nicht zur Stufe ${cell} m`);
  const tiles = {};
  mkdirSync(join(OUT, String(cell)), { recursive: true });
  for (let ty = 0; ty < AREA.ny / f; ty++)
    for (let tx = 0; tx < AREA.nx / f; tx++) {
      const q = new Uint16Array((CELLS + 1) ** 2);
      for (let r = 0, i = 0; r <= CELLS; r++) {
        let left = 0;
        for (let c = 0; c <= CELLS; c++, i++) {
          const v = Math.round(grid[(ty * CELLS + r) * f * W + (tx * CELLS + c) * f] * 10);
          q[i] = v - left; // Überlauf erwünscht (mod 65536)
          left = v;
        }
      }
      const z = gzipSync(Buffer.from(q.buffer), { level: 9 });
      z[9] = 255; // Betriebssystem im Kopf: überall gleich
      const key = `${AREA.x0 / f + tx}_${AREA.y0 / f + ty}`;
      const file = `${cell}/${key}.${createHash('sha256').update(z).digest('hex').slice(0, 8)}.bin`;
      writeFileSync(join(OUT, file), z);
      tiles[key] = file;
      total += z.length;
    }
  levels.push({ cell, tiles });
}
const lakes = LAKES.map(({ name, e, n }) => {
  const i = Math.round((RASTER.n - n) / BASE - AREA.y0 * CELLS) * W + Math.round((e - RASTER.e) / BASE - AREA.x0 * CELLS);
  return { name, x: e - ORIGIN.e, z: ORIGIN.n - n, level: Math.round(grid[i] * 10) / 10 };
});
const index = {
  source: 'swissALTIRegio © swisstopo',
  origin: ORIGIN,
  raster: { x: RASTER.e - ORIGIN.e, z: ORIGIN.n - RASTER.n },
  cells: CELLS,
  area: { cell: BASE, ...AREA },
  lakes,
  levels,
};
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`${levels.map((l) => `${Object.keys(l.tiles).length} × ${l.cell} m`).join(', ')}: ${(total / 1e6).toFixed(2)} MB`, lakes);
