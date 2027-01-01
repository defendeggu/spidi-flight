import type { LanduseIndex } from './landuse';
import type { LevelIndex, TerrainIndex } from './tiles';

/** A region that can be added to the basic map (concept M12), as written by scripts/import-region.mjs. */
export interface MapModule {
  id: string;
  name: string;
  /** where one may fly with this module (local m); overlaps the neighbours by more than the turn at the edge needs */
  area: { x0: number; z0: number; x1: number; z1: number };
  terrain: TerrainIndex;
  land: LanduseIndex;
}

/**
 * The basic map with modules beside it. The basic map always wins where both have a tile, and `extra` marks what came
 * from a module: tasks and rankings are flown without it (HeightField.basic). `path`: folder of the files of a module.
 */
export function joinMaps(terrain: TerrainIndex, land: LanduseIndex, modules: MapModule[], path: (m: MapModule) => string): { terrain: TerrainIndex; land: LanduseIndex } {
  const fits = modules.filter(({ terrain: t, land: l }) => t.cells === terrain.cells && t.raster.x === terrain.raster.x && t.raster.z === terrain.raster.z
    && t.levels.length === terrain.levels.length && l.levels.length === t.levels.length && t.levels.every((v, k) => v.cell === terrain.levels[k].cell));
  if (!fits.length) return { terrain, land };
  const levels: LevelIndex[] = [], landLevels: LanduseIndex['levels'] = [], real: Record<number, string> = {};
  terrain.levels.forEach((b, k) => {
    const all = [b, ...fits.map((m) => m.terrain.levels[k])].filter((l) => l.nx && l.ny);
    const x0 = Math.min(...all.map((l) => l.x0)), y0 = Math.min(...all.map((l) => l.y0)), nx = Math.max(...all.map((l) => l.x0 + l.nx)) - x0, ny = Math.max(...all.map((l) => l.y0 + l.ny)) - y0;
    const files = new Array<string>(nx * ny).fill(''), use = [...files], extra = new Array<boolean>(nx * ny).fill(false);
    const put = (l: LevelIndex, names: string[], folder: string, more: boolean) => l.files.forEach((f, i) => {
      const at = (Math.floor(i / l.nx) + l.y0 - y0) * nx + (i % l.nx) + l.x0 - x0;
      if (!f || files[at]) return;
      files[at] = folder && `${folder}/terrain/${f}` || f;
      if (names[i]) use[at] = folder && `${folder}/landuse/${names[i]}` || names[i];
      extra[at] = more;
    });
    put(b, land.levels[k].files, '', false);
    for (const m of fits) put(m.terrain.levels[k], m.land.levels[k].files, path(m), true);
    if (!k) for (const [i, f] of Object.entries(land.real ?? {})) real[(Math.floor(+i / b.nx) + b.y0 - y0) * nx + (+i % b.nx) + b.x0 - x0] = f;
    levels.push({ cell: b.cell, x0, y0, nx, ny, files, extra });
    landLevels.push({ cell: b.cell, files: use });
  });
  return {
    terrain: {
      ...terrain, levels, areas: fits.map((m) => m.area),
      lakes: [...terrain.lakes, ...fits.flatMap((m) => m.terrain.lakes).filter((l, i, a) => a.findIndex((o) => o.name === l.name) === i && !terrain.lakes.some((o) => o.name === l.name))],
      runways: [...terrain.runways, ...fits.flatMap((m) => m.terrain.runways.map((r) => ({ ...r, map: m.id })))],
    },
    land: { source: land.source, levels: landLevels, real },
  };
}
