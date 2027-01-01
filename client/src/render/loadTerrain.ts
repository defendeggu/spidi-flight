import { HeightField, joinMaps, type LanduseIndex, type Runway, type TerrainIndex } from '@spidi-flight/shared';
import { loadModules } from '../maps';
import { RealHouses } from './realHouses';
import { TileCache } from './tileCache';

/** Physics needs the finest tiles this far around the aircraft (m): more than the longest look ahead of «Einfach». */
export const PHYSICS_REACH = 1500;

export interface Terrain {
  field: HeightField;
  cache: TileCache;
  real: RealHouses;
  /** those of the basic map come first; only them while `field.basic` is set */
  readonly runways: Runway[];
  /** map modules in use, with the folder of their files */
  modules: { id: string; name: string; folder: string }[];
}

export async function loadTerrain(): Promise<Terrain> {
  const get = async (name: string): Promise<unknown> => {
    const res = await fetch(`/${name}/index.json`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [basic, basicLand, found] = await Promise.all([get('terrain'), get('landuse'), loadModules()]);
  const { terrain, land } = joinMaps(basic as TerrainIndex, basicLand as LanduseIndex, found.map((f) => f.module), (m) => found.find((f) => f.module === m)!.folder), field = new HeightField(terrain);
  return {
    field, cache: new TileCache(field, land), real: new RealHouses(land.real ?? {}),
    get runways() {
      return field.runways;
    },
    modules: found.map(({ module: { id, name }, folder }) => ({ id, name, folder })),
  };
}

/** Coarsest tiles that always stay around the aircraft, so there is something to draw in every direction; the basic map has 16. */
const AROUND = 30;
/** Tiles of a level, the nearest first. */
function nearest({ field: { index } }: Terrain, level: number, places: { x: number; z: number }[]): [number, number][] {
  const l = index.levels[level], size = l.cell * index.cells, far = (i: number) => {
    const x = index.raster.x + (l.x0 + (i % l.nx) + 0.5) * size, z = index.raster.z + (l.y0 + Math.floor(i / l.nx) + 0.5) * size;
    return Math.min(...places.map((p) => Math.hypot(p.x - x, p.z - z)));
  };
  return l.files.flatMap((f, i) => (f ? [{ i, d: far(i) }] : [])).sort((a, b) => a.d - b.d).map(({ i }) => [level, i]);
}

/** Once per picture: the coarsest tiles around stay loaded. */
export function keepAround(terrain: Terrain, places: { x: number; z: number }[]) {
  const { levels } = terrain.field.index;
  for (const [k, i] of nearest(terrain, levels.length - 1, places).slice(0, AROUND)) terrain.cache.want(k, i, -0.5);
}

/** Orders the finest tiles around some places and of the two coarsest levels and waits for them. */
export async function loadAround(terrain: Terrain, places: { x: number; z: number }[], progress: (share: number) => void) {
  const { field, cache } = terrain, { levels } = field.index;
  // not more than fits on the graphics card beside the finest ones
  const far = [...nearest(terrain, levels.length - 1, places).slice(0, AROUND), ...nearest(terrain, levels.length - 2, places)].slice(0, 52), need = [...places.flatMap((p) => field.finest(p.x, p.z, PHYSICS_REACH)), ...far];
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
