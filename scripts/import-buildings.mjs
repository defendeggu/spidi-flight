/**
 * Liest die Gebäude aus swissBUILDINGS3D 3.0 (© swisstopo) und legt sie vereinfacht in data-src/ ab.
 *
 *   node scripts/import-buildings.mjs            (vor import-landuse.mjs, das die Häuser daraus baut)
 *   node scripts/import-buildings.mjs <region>   für ein Kartenmodul, nach import-terrain.mjs <region>
 *
 * Kacheln und Jahrgänge stehen in buildings-tiles.json (Regionen: buildings-tiles-<region>.json, beim ersten Mal
 * bei swisstopo erfragt). Die Rohdaten (3,3 GB als CityGML) bleiben in
 * data-src/swissbuildings3d/ liegen. Ergebnis in data-src/swissbuildings3d/shapes/, pro Kachel eine Datei:
 *   { houses: [[x, z, halbe Länge, halbe Breite, Winkel, Dachform, Traufe, First, Fläche, Art, Turm?]], real: [...] }
 * Längen in m, Höhen in m ü. M.; `real` enthält die Dreiecke der Gebäude in den Gebieten mit echten Modellen.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { ShapeUtils, Vector2 } from 'three';
import { shapeOf, towerOf } from './building-shape.mjs';
import { findTiles, tileList } from './building-tiles.mjs';
import { regionFromArgs } from './regions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), CACHE = join(ROOT, 'data-src/swissbuildings3d'), OUT = join(CACHE, 'shapes');
const { origin: ORIGIN } = JSON.parse(readFileSync(join(ROOT, 'client/public/terrain/index.json'), 'utf8'));

/** Gebiete mit echten Modellen in LV95: Ost von, Ost bis, Nord von, Nord bis */
const REAL = { luzern: [2665300, 2667200, 1210900, 1212400], emmen: [2662300, 2666600, 1212900, 1216200], hochdorf: [2663400, 2665800, 1223200, 1225800] };
/** im Spiel nicht zu sehen oder kein Haus */
const SKIP = new Set(['Unterirdisches Gebaeude', 'Gebaeude unsichtbar', 'Mauer gross', 'Mauer gross gedeckt', 'Bruecke gedeckt', 'Im Bau']);
const SACRED = new Set(['Sakrales Gebaeude', 'Kapelle', 'Sakraler Turm']);

/** ein Ring als lokale Punkte [x, y, z], ohne den wiederholten Schlusspunkt */
function ring(text) {
  const v = text.trim().split(/\s+/).map(Number), out = [];
  if (v.length % 3 || !v.every(Number.isFinite)) throw new Error(`Unlesbare Fläche: ${text.slice(0, 80)}`);
  for (let i = 0; i + 3 < v.length; i += 3) out.push([v[i] - ORIGIN.e, v[i + 2], ORIGIN.n - v[i + 1]]);
  return out;
}

/** Vieleck mit Löchern → Dreiecke, zerlegt in der Ebene, in der es am grössten ist */
function split(rings) {
  const n = [0, 0, 0], r = rings[0];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    for (let k = 0; k < 3; k++) n[k] += (a[(k + 1) % 3] - b[(k + 1) % 3]) * (a[(k + 2) % 3] + b[(k + 2) % 3]);
  });
  const drop = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs))), [u, v] = [0, 1, 2].filter((k) => k !== drop), flat = rings.map((q) => q.map((p) => new Vector2(p[u], p[v]))), all = rings.flat();
  return ShapeUtils.triangulateShape(flat[0], flat.slice(1)).map((t) => t.flatMap((i) => all[i]));
}

/** alle Dreiecke einer Flächenart, lokal; je nach Jahrgang stehen Dreiecke oder ganze Vielecke in den Daten */
function triangles(text, name) {
  const out = [], open = `<bldg:${name} `, close = `</bldg:${name}>`;
  for (let i = text.indexOf(open); i >= 0; ) {
    const end = text.indexOf(close, i);
    for (const [polygon] of text.slice(i, end).matchAll(/<gml:Polygon[ >][\s\S]*?<\/gml:Polygon>/g)) {
      const rings = [...polygon.matchAll(/<gml:posList[^>]*>([^<]*)/g)].map((m) => ring(m[1])).filter((r) => r.length > 2);
      if (rings.length === 1 && rings[0].length === 3) out.push(rings[0].flat());
      else if (rings.length) out.push(...split(rings));
    }
    i = text.indexOf(open, end);
  }
  return out;
}

const cm = (v) => Math.round(v * 100) / 100;

async function convert(zip, out) {
  const houses = [], real = [], arts = {};
  const one = (text) => {
    const at = text.indexOf('<bldg:Building ');
    if (at < 0) return;
    const art = /OBJEKTART">\s*<gen:value>([^<]*)/.exec(text)?.[1] ?? '';
    arts[art] = (arts[art] ?? 0) + 1;
    if (SKIP.has(art)) return;
    const roof = triangles(text, 'RoofSurface'), tower = SACRED.has(art) ? towerOf(roof) : null;
    const h = shapeOf(tower && tower.rest.length ? tower.rest : roof, triangles(text, 'GroundSurface'));
    if (!h) return;
    const row = [h.x, h.z, h.long, h.wide, Math.round(h.angle * 1e4) / 1e4, h.roof, h.eaves, h.ridge, h.area].map((v, i) => (i === 4 || i === 5 ? v : cm(v)));
    row.push(art);
    if (tower) row.push([tower.x, tower.z, tower.half, tower.eaves, tower.top].map(cm));
    houses.push(row);
    const e = h.x + ORIGIN.e, n = ORIGIN.n - h.z, zone = Object.keys(REAL).find((k) => e >= REAL[k][0] && e < REAL[k][1] && n >= REAL[k][2] && n < REAL[k][3]);
    if (zone) real.push({ zone, house: houses.length - 1, roof: roof.flat().map(cm), wall: triangles(text, 'WallSurface').flat().map(cm) });
  };
  const unzip = spawn('unzip', ['-p', zip], { stdio: ['ignore', 'pipe', 'inherit'] }), done = new Promise((r) => unzip.on('close', r));
  let rest = '';
  unzip.stdout.setEncoding('latin1');
  for await (const chunk of unzip.stdout) {
    let search = Math.max(0, rest.length - 16), from = 0;
    rest += chunk;
    for (let i; (i = rest.indexOf('</bldg:Building>', search)) >= 0; from = search = i + 16) one(rest.slice(from, i));
    if (from) rest = rest.slice(from);
    // vor dem ersten und nach dem letzten Gebäude steht viel anderes
    if (!rest.includes('<bldg:Building ')) rest = rest.slice(-16);
  }
  if (await done) throw new Error(`${zip} ist nicht lesbar`);
  writeFileSync(`${out}.part`, gzipSync(JSON.stringify({ houses, real })));
  renameSync(`${out}.part`, out);
  return { houses: houses.length, real: real.length, arts };
}

if (!isMainThread) parentPort.on('message', async ({ zip, out }) => parentPort.postMessage(await convert(zip, out)));
else {
  const region = regionFromArgs();
  if (region && !existsSync(tileList(region))) await findTiles(region);
  const tiles = JSON.parse(readFileSync(tileList(region), 'utf8')), jobs = [], code = Math.max(...['import-buildings.mjs', 'building-shape.mjs'].map((f) => statSync(join(ROOT, 'scripts', f)).mtimeMs));
  mkdirSync(OUT, { recursive: true });
  const load = async ([tile, year]) => {
    const name = `swissbuildings3d_3_0_${year}_${tile}`, file = `${name}_2056_5728.citygml.zip`, zip = join(CACHE, file), out = join(OUT, `${tile}.json.gz`);
    // schon gelesen, und seither hat sich das Verfahren nicht geändert
    if (existsSync(out) && statSync(out).mtimeMs >= code) return;
    if (!existsSync(zip)) {
      const res = await fetch(`https://data.geo.admin.ch/ch.swisstopo.swissbuildings3d_3_0/${name}/${file}`, { headers: { 'user-agent': 'terrain-import' } });
      if (!res.ok) throw new Error(`swisstopo: HTTP ${res.status} für ${file}`);
      await pipeline(res.body, createWriteStream(`${zip}.part`));
      renameSync(`${zip}.part`, zip);
      if (++loaded % 25 === 0) console.log(`${loaded} Kacheln geladen`);
    }
    jobs.push({ zip, out, size: statSync(zip).size });
  };
  const queue = Object.entries(tiles);
  let loaded = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let t; (t = queue.shift()); ) await load(t);
  }));
  jobs.sort((a, b) => b.size - a.size);
  const total = { houses: 0, real: 0, arts: {} }, all = jobs.length;
  let ready = 0;
  await Promise.all(Array.from({ length: Math.min(all, Math.max(1, availableParallelism() - 1)) }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url)), next = () => (jobs.length ? w.postMessage(jobs.shift()) : resolve(w.terminate()));
    w.on('error', reject);
    w.on('message', (r) => {
      total.houses += r.houses;
      total.real += r.real;
      for (const [k, n] of Object.entries(r.arts)) total.arts[k] = (total.arts[k] ?? 0) + n;
      if (++ready % 25 === 0) console.log(`${ready} von ${all} Kacheln`);
      next();
    });
    next();
  })));
  console.log(`${all} Kacheln gelesen, ${total.houses} Gebäude, davon ${total.real} mit echtem Modell`, total.arts);
}
