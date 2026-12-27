import { HeightField, type Runway, type TerrainIndex } from '@spidi-flight/shared';
import { TileCache } from './tileCache';

/** Physics needs the finest tiles this far around the aircraft (m): more than the longest look ahead of «Einfach». */
export const PHYSICS_REACH = 1500;

export interface Terrain {
  field: HeightField;
  cache: TileCache;
  runway: Runway;
}

export async function loadTerrain(): Promise<Terrain> {
  const res = await fetch('/terrain/index.json');
  if (!res.ok) throw new Error(`Gelände: HTTP ${res.status}`);
  const field = new HeightField((await res.json()) as TerrainIndex);
  return { field, cache: new TileCache(field), runway: field.runways[0] };
}

/** Orders the finest tiles around some places and the two coarsest levels, waits for them and keeps them. */
export async function loadAround({ field, cache }: Terrain, places: { x: number; z: number }[], progress: (share: number) => void) {
  const need = places.flatMap((p) => field.finest(p.x, p.z, PHYSICS_REACH)), { levels } = field.index;
  for (const k of [levels.length - 1, levels.length - 2]) levels[k].files.forEach((_, i) => need.push([k, i]));
  for (const [k, i] of need) cache.keep(k, i);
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
