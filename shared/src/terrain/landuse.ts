/** Land use, roads and houses from OpenStreetMap, as written by scripts/import-landuse.mjs. */
export const LAND = { unknown: 0, meadow: 1, forest: 2, farmland: 3, built: 4, paved: 5, orchard: 6 } as const;
export const HOUSE = { house: 0, flat: 1, barn: 2, church: 3, hangar: 4, block: 5 } as const;

export interface LanduseIndex {
  source: string;
  /** same levels and tiles as the terrain; no files where nothing is known */
  levels: { cell: number; files: string[] }[];
}

export interface House {
  /** centre (local m) */
  x: number;
  z: number;
  /** half length and half width (m) */
  long: number;
  wide: number;
  /** eaves above the ground */
  height: number;
  /** direction of the length, from east towards south (rad) */
  angle: number;
  kind: number;
}

export interface Landuse {
  /** class per height point (LAND) */
  cover: Uint8Array;
  /** two points per cell: road in the upper, railway in the lower half byte; empty if unknown */
  roads: Uint8Array;
  houses: House[];
}

const BYTES = 9;

/** `x`, `z`: corner of the tile (local m) */
export function decodeLanduse(data: ArrayBuffer, cells: number, x: number, z: number): Landuse {
  const n = (cells + 3) ** 2, b = new Uint8Array(data), roads = b.length >= 5 * n ? b.slice(n, 5 * n) : new Uint8Array(0), at = n + roads.length;
  if (b.length < n || (b.length - at) % BYTES) throw new Error(`Landnutzung hat ${b.length} Bytes`);
  const view = new DataView(data), houses: House[] = [];
  for (let i = at; i < b.length; i += BYTES)
    houses.push({ x: x + view.getUint16(i, true) / 16, z: z + view.getUint16(i + 2, true) / 16, long: b[i + 4] / 4, wide: b[i + 5] / 4, height: b[i + 6] / 4, angle: (b[i + 7] / 256) * Math.PI, kind: b[i + 8] });
  return { cover: b.slice(0, n), roads, houses };
}

/** Height of the ridge above the eaves. */
export const roofHeight = (h: House) => (h.kind === HOUSE.flat ? 0 : h.kind === HOUSE.block ? Math.min(4, h.wide * 0.45) : h.kind === HOUSE.hangar ? Math.min(3, h.wide * 0.25) : Math.min(7, h.wide * 0.8));

/** The tower of a church stands at one end of the nave. */
export const churchTower = (h: House) => ({ along: h.long + 1.5, half: Math.min(4, Math.max(2.2, h.wide * 0.45)), height: h.height * 2.3 + 6 });

const CELL = 64;
/** Finds the houses at a place; a house is listed in every square its surroundings touch. */
export class HouseGrid {
  private squares: Map<number, House[]> | null = null;

  constructor(readonly houses: House[], private x: number, private z: number) {}

  /** Only sorted when somebody asks. */
  private sort() {
    const { x, z } = this, squares = (this.squares = new Map<number, House[]>());
    for (const h of this.houses) {
      const r = Math.hypot(h.long + 10, h.wide), i1 = Math.floor((h.x + r - x) / CELL), j1 = Math.floor((h.z + r - z) / CELL);
      for (let j = Math.floor((h.z - r - z) / CELL); j <= j1; j++)
        for (let i = Math.floor((h.x - r - x) / CELL); i <= i1; i++) {
          const k = j * 4096 + i, list = squares.get(k);
          if (list) list.push(h);
          else squares.set(k, [h]);
        }
    }
    return squares;
  }

  /** The highest house top at a place above its own ground, or 0. */
  top(x: number, z: number) {
    let top = 0;
    for (const h of (this.squares ?? this.sort()).get(Math.floor((z - this.z) / CELL) * 4096 + Math.floor((x - this.x) / CELL)) ?? []) {
      const dx = x - h.x, dz = z - h.z, c = Math.cos(h.angle), s = Math.sin(h.angle), a = dx * c + dz * s, b = Math.abs(-dx * s + dz * c);
      if (Math.abs(a) <= h.long && b <= h.wide) top = Math.max(top, h.height + roofHeight(h) * (1 - b / h.wide));
      if (h.kind === HOUSE.church) {
        const t = churchTower(h);
        if (Math.abs(a - t.along) <= t.half && b <= t.half) top = Math.max(top, t.height);
      }
    }
    return top;
  }
}

/** The disused transmitter Blosenbergturm of the Landessender Beromünster (OpenStreetMap way 1091963753): 217 m high. */
export const TOWER = { name: 'Landessender Beromünster', x: -6156.5, z: -6276.9, height: 217, /** half width at the foot and at the top */ foot: 10.5, top: 0.8 };
export const towerHalf = (h: number) => (h < 0 || h > TOWER.height ? 0 : TOWER.top + (TOWER.foot - TOWER.top) * (1 - h / TOWER.height) ** 2.6);

/** Trees of a wood reach about this high (m); lower than this the aircraft touches them. */
export const CANOPY = 11;
