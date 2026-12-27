/** Terrain tiles as written by scripts/import-terrain.mjs (concept 5.3). */
export interface TerrainIndex {
  source: string;
  /** LV95 of the local origin: x = E − e, z = n − N */
  origin: { e: number; n: number };
  /** local position of the raster origin shared by all levels (north-west) */
  raster: { x: number; z: number };
  /** cells per tile side; a tile has cells + 1 points */
  cells: number;
  /** covered area in tiles of the finest level */
  area: { cell: number; x0: number; y0: number; nx: number; ny: number };
  lakes: Lake[];
  levels: { cell: number; tiles: Record<string, string> }[];
}

export interface Lake {
  name: string;
  /** a point in the lake */
  x: number;
  z: number;
  /** water level (m a.s.l.) */
  level: number;
}

/** Undoes the row-wise delta coding of an unpacked tile; heights in steps of 0.1 m. */
export function decodeTile(data: ArrayBuffer, cells: number): Uint16Array {
  const n = cells + 1;
  if (data.byteLength !== n * n * 2) throw new Error(`Geländekachel hat ${data.byteLength} Bytes`);
  const view = new DataView(data), out = new Uint16Array(n * n);
  for (let r = 0, i = 0; r < n; r++) {
    let left = 0;
    for (let c = 0; c < n; c++, i++) out[i] = left = (left + view.getUint16(i * 2, true)) & 0xffff;
  }
  return out;
}
