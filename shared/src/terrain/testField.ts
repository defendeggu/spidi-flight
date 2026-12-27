import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeightField } from './heightField';
import { decodeLanduse, HouseGrid, type LanduseIndex } from './landuse';
import { decodeTile, type TerrainIndex } from './tiles';

/** The real terrain for tests in Node, completely loaded; `levels`: how many of the finest levels. */
export function loadTestField(levels = 5) {
  const dir = new URL('../../../client/public/terrain/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as TerrainIndex;
  const landDir = new URL('../landuse/', dir), land = JSON.parse(readFileSync(new URL('index.json', landDir), 'utf8')) as LanduseIndex;
  const readLand = (k: number, i: number) => {
    const file = land.levels[k].files[i], l = index.levels[k], size = l.cell * index.cells;
    if (!file) return null;
    const b = gunzipSync(readFileSync(new URL(file, landDir)));
    return decodeLanduse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, index.cells, index.raster.x + (l.x0 + (i % l.nx)) * size, index.raster.z + (l.y0 + Math.floor(i / l.nx)) * size);
  };
  const read = (k: number, i: number) => {
    const b = gunzipSync(readFileSync(new URL(index.levels[k].files[i], dir)));
    return decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, index.cells);
  };
  const field = new HeightField(index);
  index.levels.slice(0, levels).forEach((l, k) => l.files.forEach((_, i) => {
    const u = readLand(k, i), size = l.cell * index.cells;
    field.setTile(k, i, { ...read(k, i), ...(u && { cover: u.cover, houses: new HouseGrid(u.houses, index.raster.x + (l.x0 + (i % l.nx)) * size, index.raster.z + (l.y0 + Math.floor(i / l.nx)) * size) }) });
  }));
  return { index, field, runway: field.runways[0], read, readLand };
}
