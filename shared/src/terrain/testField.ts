import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeightField } from './heightField';
import { decodeLanduse, HouseGrid, type LanduseIndex } from './landuse';
import { joinMaps, type MapModule } from './maps';
import { decodeTile, type TerrainIndex, type Tile } from './tiles';

/** Folder of a map module made on this computer (scripts/import-*.mjs <region>). */
export const regionDir = (id: string) => new URL(`../../../data-src/maps/${id}/`, import.meta.url);

function loadRegion(id: string): MapModule {
  const json = (file: string): unknown => JSON.parse(readFileSync(new URL(file, regionDir(id)), 'utf8')), all = { x0: -1e6, z0: -1e6, x1: 1e6, z1: 1e6 };
  return { id, name: id, area: all, terrain: json('terrain/index.json') as TerrainIndex, land: json('landuse/index.json') as LanduseIndex };
}

/** The real terrain for tests in Node; tiles are read when somebody asks for them. `levels`: how many of the finest levels. `region`: with this map module. */
export function loadTestField(levels = 5, region = '') {
  const dir = new URL('../../../client/public/terrain/', import.meta.url);
  const landDir = new URL('../landuse/', dir), json = (url: URL): unknown => JSON.parse(readFileSync(url, 'utf8'));
  // the files of a module are whole addresses, those of the basic map start at its folder
  const { terrain: index, land } = joinMaps(json(new URL('index.json', dir)) as TerrainIndex, json(new URL('index.json', landDir)) as LanduseIndex, region ? [loadRegion(region)] : [], ({ id }) => regionDir(id).href.replace(/\/$/, ''));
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
