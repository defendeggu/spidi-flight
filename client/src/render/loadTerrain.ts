import { HeightField, type LanduseIndex, type Runway, type TerrainIndex } from '@spidi-flight/shared';
import { RealHouses } from './realHouses';
import { TileCache } from './tileCache';

/** Physics needs the finest tiles this far around the aircraft (m): more than the longest look ahead of «Einfach». */
export const PHYSICS_REACH = 1500;

export interface Terrain {
  field: HeightField;
  cache: TileCache;
  real: RealHouses;
  runways: Runway[];
}

export async function loadTerrain(): Promise<Terrain> {
  const get = async (name: string): Promise<unknown> => {
    const res = await fetch(`/${name}/index.json`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [terrain, land] = await Promise.all([get('terrain'), get('landuse')]), field = new HeightField(terrain as TerrainIndex);
  return { field, cache: new TileCache(field, land as LanduseIndex), real: new RealHouses((land as LanduseIndex).real ?? {}), runways: field.runways };
}

/** Orders the finest tiles around some places and the two coarsest levels and waits for them. The coarsest one stays. */
export async function loadAround({ field, cache }: Terrain, places: { x: number; z: number }[], progress: (share: number) => void) {
  const need = places.flatMap((p) => field.finest(p.x, p.z, PHYSICS_REACH)), { levels } = field.index;
  for (const k of [levels.length - 1, levels.length - 2]) levels[k].files.forEach((_, i) => need.push([k, i]));
  levels[levels.length - 1].files.forEach((_, i) => cache.keep(levels.length - 1, i));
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
