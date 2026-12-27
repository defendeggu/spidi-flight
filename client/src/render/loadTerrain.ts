import { HeightField, TOWER, type LanduseIndex, type Runway, type TerrainIndex } from '@spidi-flight/shared';
import { TileCache } from './tileCache';

/** Physics needs the finest tiles this far around the aircraft (m): more than the longest look ahead of «Einfach». */
export const PHYSICS_REACH = 1500;

export interface Terrain {
  field: HeightField;
  cache: TileCache;
  runways: Runway[];
}

export async function loadTerrain(): Promise<Terrain> {
  const get = async (name: string): Promise<unknown> => {
    const res = await fetch(`/${name}/index.json`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [terrain, land] = await Promise.all([get('terrain'), get('landuse')]), field = new HeightField(terrain as TerrainIndex);
  return { field, cache: new TileCache(field, land as LanduseIndex), runways: field.runways };
}

/** Orders the finest tiles around some places and the two coarsest levels and waits for them. The coarse ones, the runways and the tower stay. */
export async function loadAround({ field, cache, runways }: Terrain, places: { x: number; z: number }[], progress: (share: number) => void) {
  const start = runways.flatMap((r) => field.finest(r.spec.x, r.spec.z, r.spec.length / 2 + 60)).concat(field.finest(TOWER.x, TOWER.z, 1)), need = [...places.flatMap((p) => field.finest(p.x, p.z, PHYSICS_REACH)), ...start], { levels } = field.index;
  for (const k of [levels.length - 1, levels.length - 2]) levels[k].files.forEach((_, i) => need.push([k, i]));
  for (const [k, i] of need) if (k >= levels.length - 2) cache.keep(k, i);
  for (const [k, i] of start) cache.keep(k, i);
  const deadline = performance.now() + 60_000;
  for (;;) {
    const left = need.filter(([k, i]) => cache.slot(k, i, levels.length - k) < 0).length;
    progress(1 - left / need.length);
    if (!left) return;
    if (performance.now() > deadline) throw new Error('Das Gelände lädt nicht');
    cache.update(true);
    await new Promise((r) => setTimeout(r, 25));
  }
}
