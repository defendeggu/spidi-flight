import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HeightField } from './heightField';
import { BUTTWIL, Runway } from './runway';
import type { TerrainIndex } from './tiles';

/** The real terrain for tests in Node. */
export function loadTestField() {
  const dir = new URL('../../../client/public/terrain/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as TerrainIndex;
  const read = (cell: number) => new Map(Object.entries(index.levels.find((l) => l.cell === cell)!.tiles).map(([k, f]) => {
    const b = gunzipSync(readFileSync(new URL(f, dir)));
    return [k, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer];
  }));
  const field = new HeightField(index, read(index.area.cell));
  const runway = new Runway(BUTTWIL, (x, z) => field.groundAt(x, z));
  field.addRunway(runway);
  return { index, field, runway, read };
}
