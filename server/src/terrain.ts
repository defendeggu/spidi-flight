import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createTasks, decodeLanduse, decodeTile, HeightField, HouseGrid, type LanduseIndex, type Task, type TerrainIndex } from '@spidi-flight/shared';

/** The physics looks this far ahead (m), the same as in the browser (client/src/render/loadTerrain.ts). */
const REACH = 1500;
/** tiles kept in memory; a flight needs about twenty */
const KEEP = 90;

/** The terrain the browsers get, for flying their flights again. Tiles are read when a flight comes near. */
export class ServerTerrain {
  readonly field: HeightField;
  readonly tasks: Task[];
  private loaded = new Map<string, [number, number]>();

  private constructor(private readonly dir: string, private readonly index: TerrainIndex, private readonly land: LanduseIndex) {
    this.field = new HeightField(index);
    this.tasks = createTasks(this.field.runways);
  }

  /** Null without a built client. */
  static open(staticDir: string): ServerTerrain | null {
    const read = (name: string): unknown => JSON.parse(readFileSync(join(staticDir, name, 'index.json'), 'utf8'));
    if (!existsSync(join(staticDir, 'terrain/index.json')) || !existsSync(join(staticDir, 'landuse/index.json'))) return null;
    return new ServerTerrain(staticDir, read('terrain') as TerrainIndex, read('landuse') as LanduseIndex);
  }

  private file(folder: string, name: string) {
    const b = gunzipSync(readFileSync(join(this.dir, folder, name)));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }

  private load(k: number, i: number) {
    const { index, land } = this, l = index.levels[k], size = l.cell * index.cells, name = land.levels[k]?.files[i];
    const x = index.raster.x + (l.x0 + (i % l.nx)) * size, z = index.raster.z + (l.y0 + Math.floor(i / l.nx)) * size;
    const tile = decodeTile(this.file('terrain', l.files[i]), index.cells);
    if (name) {
      const u = decodeLanduse(this.file('landuse', name), index.cells, x, z);
      Object.assign(tile, { cover: u.cover, houses: new HouseGrid(u.houses, x, z) });
    }
    this.field.setTile(k, i, tile);
  }

  /** Loads the finest tiles around a place. */
  need = (x: number, z: number) => {
    for (const [k, i] of this.field.finest(x, z, REACH)) {
      const key = `${k}:${i}`;
      if (!this.loaded.has(key)) this.load(k, i);
      // the ones used last at the end
      this.loaded.delete(key);
      this.loaded.set(key, [k, i]);
    }
    for (const [key, [k, i]] of this.loaded) {
      if (this.loaded.size <= KEEP) break;
      this.loaded.delete(key);
      this.field.setTile(k, i, null);
    }
  };
}
