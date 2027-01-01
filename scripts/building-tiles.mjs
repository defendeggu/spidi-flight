/** Welche Kacheln von swissBUILDINGS3D 3.0 es für die Häuser braucht: eine Liste pro Karte, damit ein Import wiederholbar ist. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** { Kachel: Jahrgang }; ohne Region die der Grundkarte */
export const tileList = (region) => join(HERE, region ? `buildings-tiles-${region.id}.json` : 'buildings-tiles.json');

/** LV95 → WGS84 (Näherung von swisstopo) als [Länge, Breite] */
function wgs(e, n) {
  const y = (e - 2600000) / 1e6, x = (n - 1200000) / 1e6;
  return [(2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3) / 0.36, (16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3) / 0.36];
}

/** Fragt den Katalog von swisstopo nach dem neusten Jahrgang aller Kacheln unter den 10-m-Kacheln der Region. */
export async function findTiles(region) {
  const t = JSON.parse(readFileSync(join(HERE, '../data-src/maps', region.id, 'terrain/index.json'), 'utf8')), l = t.levels[0], size = l.cell * t.cells, boxes = [];
  l.files.forEach((f, i) => {
    if (!f) return;
    const e = t.origin.e + t.raster.x + (l.x0 + (i % l.nx)) * size, n = t.origin.n - t.raster.z - (l.y0 + Math.floor(i / l.nx)) * size;
    boxes.push([...wgs(e, n - size), ...wgs(e + size, n)]);
  });
  const best = {}, all = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...boxes.map((b) => b[k])));
  for (let url = `https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.swissbuildings3d_3_0/items?bbox=${all.map((v) => v.toFixed(4)).join(',')}&limit=100`; url; ) {
    const res = await fetch(url, { headers: { 'user-agent': 'terrain-import' } });
    if (!res.ok) throw new Error(`swisstopo: HTTP ${res.status}`);
    const page = await res.json();
    for (const { id, bbox: b, assets } of page.features) {
      const [, year, tile] = /^swissbuildings3d_3_0_(\d{4})_(\d{4}-\d{2})$/.exec(id) ?? [];
      if (!tile || !Object.values(assets).some((a) => a.href.endsWith('.citygml.zip')) || !boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      if (!(best[tile] > Number(year))) best[tile] = Number(year);
    }
    url = page.links.find((x) => x.rel === 'next')?.href;
  }
  writeFileSync(tileList(region), `{\n${Object.keys(best).sort().map((k) => ` "${k}": ${best[k]}`).join(',\n')}\n}\n`);
  console.log(`${Object.keys(best).length} Gebäudekacheln nötig`);
}
