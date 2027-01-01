/**
 * Packt ein Kartenmodul in eine Datei und trägt es in client/public/maps.json ein.
 *
 *   node scripts/pack-region.mjs <region>   (nach import-terrain, import-buildings, import-landuse und import-names für die Region)
 *
 * Ablage: data-src/maps/spidi-flight-<region>-<prüfsumme>.spidimap, kommt als Datei zum Release «karten» auf GitHub.
 * Aufbau: siehe spidimap.mjs.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { regionFromArgs } from './regions.mjs';
import { packMap } from './spidimap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), region = regionFromArgs();
if (!region) throw new Error('Welche Region?');
const MAPS = join(ROOT, 'data-src/maps'), DIR = join(MAPS, region.id), LIST = join(ROOT, 'client/public/maps.json');
const json = (name) => JSON.parse(readFileSync(join(DIR, name), 'utf8')), terrain = json('terrain/index.json'), land = json('landuse/index.json');
const [e0, e1, n0, n1] = region.area, { e, n } = terrain.origin;

const files = [['module.json', Buffer.from(JSON.stringify({ id: region.id, name: region.name, area: { x0: e0 - e, z0: n - n1, x1: e1 - e, z1: n - n0 }, terrain, land }))]];
if (existsSync(join(DIR, 'names.json'))) files.push(['names.json', readFileSync(join(DIR, 'names.json'))]);
for (const [folder, index] of [['terrain', terrain], ['landuse', land]])
  for (const f of [...index.levels.flatMap((l) => l.files), ...Object.values(index.real ?? {})]) if (f) files.push([`${folder}/${f}`, readFileSync(join(DIR, folder, f))]);
const { pack, sha256 } = packMap(files);
const name = `spidi-flight-${region.id}-${sha256.slice(0, 8)}.spidimap`;
writeFileSync(join(MAPS, name), pack);
const all = (existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : []).filter((m) => m.id !== region.id);
all.push({ id: region.id, name: region.name, url: `https://github.com/defendeggu/spidi-flight/releases/download/karten/${name}`, size: pack.length, sha256 });
writeFileSync(LIST, JSON.stringify(all.sort((a, b) => (a.name < b.name ? -1 : 1)), null, 1) + '\n');
console.log(`${name}: ${files.length} Dateien, ${(pack.length / 1e6).toFixed(1)} MB`);
