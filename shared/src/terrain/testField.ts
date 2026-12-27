import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeightField } from './heightField';
import { decodeTile, type TerrainIndex } from './tiles';

/** The real terrain for tests in Node, completely loaded; `levels`: how many of the finest levels. */
export function loadTestField(levels = 5) {
  const dir = new URL('../../../client/public/terrain/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as TerrainIndex;
  const read = (k: number, i: number) => {
    const b = gunzipSync(readFileSync(new URL(index.levels[k].files[i], dir)));
    return decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, index.cells);
  };
  const field = new HeightField(index);
  index.levels.slice(0, levels).forEach((l, k) => l.files.forEach((_, i) => field.setTile(k, i, read(k, i))));
  return { index, field, runway: field.runways[0], read };
}
