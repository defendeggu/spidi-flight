/**
 * Kantone, Flussflächen und Pisten der ganzen Schweiz aus dem Auszug von Geofabrik, für import-terrain.mjs mit
 * einer Region. Gelesen wird einmal (gut eine Minute), danach aus data-src/osm/swiss-261226.json.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOsm } from './osm-pbf.mjs';

const OSM = join(dirname(fileURLToPath(import.meta.url)), '../data-src/osm');
const EXTRACT = join(OSM, 'switzerland-261226.osm.pbf'), CACHE = join(OSM, 'swiss-261226.json');

/** { cantons, rivers, runways } wie von readOsm */
export function swissOsm() {
  if (!existsSync(CACHE)) {
    if (!existsSync(EXTRACT)) throw new Error('Zuerst import-landuse.mjs laufen lassen, es lädt den Auszug der Schweiz');
    writeFileSync(CACHE, JSON.stringify(readOsm(EXTRACT, [45.7, 5.8, 47.9, 10.6], ['cantons', 'rivers', 'runways'],
      (t, type) => (type === 'relation' && t.boundary === 'administrative' && t.admin_level === '4' && /^CH-/.test(t['ISO3166-2'] ?? '') ? 'cantons'
        : (t.natural === 'water' && /^(river|canal)$/.test(t.water ?? '')) || t.waterway === 'riverbank' ? 'rivers'
        : t.aeroway === 'runway' ? 'runways' : null))));
  }
  return JSON.parse(readFileSync(CACHE, 'utf8'));
}
