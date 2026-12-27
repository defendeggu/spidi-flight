import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeightField } from './heightField';
import { decodeLanduse, HouseGrid, type LanduseIndex } from './landuse';
import { decodeTile, type TerrainIndex, type Tile } from './tiles';

/** The real terrain for tests in Node; tiles are read when somebody asks for them. `levels`: how many of the finest levels. */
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
  const load = (k: number, i: number): Tile => {
    const l = index.levels[k], u = readLand(k, i), size = l.cell * index.cells;
    return { ...read(k, i), ...(u && { cover: u.cover, houses: new HouseGrid(u.houses, index.raster.x + (l.x0 + (i % l.nx)) * size, index.raster.z + (l.y0 + Math.floor(i / l.nx)) * size) }) };
  };
  const own = (field as unknown as { levels: { files: string[]; tiles: (Tile | null)[] }[] }).levels;
  own.slice(0, levels).forEach(({ files, tiles }, k) => files.forEach((file, i) => {
    if (!file) return;
    const keep = (value: Tile | null) => Object.defineProperty(tiles, i, { value, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(tiles, i, { configurable: true, enumerable: true, set: keep, get: () => {
      const t = load(k, i);
      keep(t);
      return t;
    } });
  }));
  return { index, field, runway: field.runways[0], read, readLand };
}
