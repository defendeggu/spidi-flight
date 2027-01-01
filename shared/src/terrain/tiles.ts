import type { HouseGrid } from './landuse';
import type { RunwaySpec } from './runway';

/** One level of detail; tiles cover x0..x0+nx, y0..y0+ny, counted from the raster origin. */
export interface LevelIndex {
  /** cell size (m) */
  cell: number;
  x0: number;
  y0: number;
  nx: number;
  ny: number;
  /** files row by row, empty where this level has no tile: a coarser one takes over */
  files: string[];
  /** tiles that come from a map module (joinMaps) */
  extra?: boolean[];
}

/** Terrain as written by scripts/import-terrain.mjs (concept 5.3). */
export interface TerrainIndex {
  source: string;
  /** LV95 of the local origin: x = E − e, z = n − N */
  origin: { e: number; n: number };
  /** local position of the raster origin shared by all levels (north-west) */
  raster: { x: number; z: number };
  /** cells per tile side; a tile has cells + 3 points: shared edges and one point of margin all round */
  cells: number;
  lakes: Lake[];
  runways: RunwaySpec[];
  /** where map modules allow to fly, besides the basic map */
  areas?: { x0: number; z0: number; x1: number; z1: number }[];
  /** finest level first */
  levels: LevelIndex[];
}

export interface Lake {
  name: string;
  /** a point in the lake */
  x: number;
  z: number;
  /** water level (m a.s.l.) */
  level: number;
  /** km² */
  area: number;
}

export interface Tile {
  /** heights in steps of 0.1 m, with margin */
  heights: Uint16Array;
  /** one bit per point */
  water: Uint8Array;
  /** land use class per point (LAND), if known */
  cover?: Uint8Array;
  roads?: Uint8Array;
  houses?: HouseGrid;
}

/** Undoes the row-wise delta coding of an unpacked tile. */
export function decodeTile(data: ArrayBuffer, cells: number): Tile {
  const n = cells + 3, bytes = n * n * 2;
  if (data.byteLength !== bytes + Math.ceil((n * n) / 8)) throw new Error(`Geländekachel hat ${data.byteLength} Bytes`);
  const view = new DataView(data), heights = new Uint16Array(n * n);
  for (let r = 0, i = 0; r < n; r++) {
    let left = 0;
    for (let c = 0; c < n; c++, i++) heights[i] = left = (left + view.getUint16(i * 2, true)) & 0xffff;
  }
  return { heights, water: new Uint8Array(data.slice(bytes)) };
}
