/** Land use and roads from OpenStreetMap, houses from swissBUILDINGS3D, as written by scripts/import-landuse.mjs. */
export const LAND = { unknown: 0, meadow: 1, forest: 2, farmland: 3, built: 4, paved: 5, orchard: 6 } as const;
export const HOUSE = { house: 0, flat: 1, barn: 2, church: 3, hangar: 4, block: 5, /** steeple of a church, a pyramid on top */ tower: 6 } as const;
/** `cross`: ridge across the length; sheds fall towards length +, length −, width +, width − */
export const ROOF = { flat: 0, saddle: 1, cross: 2, hip: 3, shedA: 4, shedB: 5, shedC: 6, shedD: 7 } as const;

export interface LanduseIndex {
  source: string;
  /** same levels and tiles as the terrain; no files where nothing is known */
  levels: { cell: number; files: string[] }[];
  /** tile of the finest level → file with real models of its houses */
  real?: Record<number, string>;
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
  /** ROOF */
  roof: number;
  /** ridge above the eaves */
  rise: number;
  /** a model of its own is drawn when it is near */
  real: boolean;
}

export interface Landuse {
  /** class per height point (LAND) */
  cover: Uint8Array;
  /** two points per cell: road in the upper, railway in the lower half byte; empty if unknown */
  roads: Uint8Array;
  houses: House[];
}

const BYTES = 10;

/** `x`, `z`: corner of the tile (local m) */
export function decodeLanduse(data: ArrayBuffer, cells: number, x: number, z: number): Landuse {
  const n = (cells + 3) ** 2, b = new Uint8Array(data), roads = b.length >= 5 * n ? b.slice(n, 5 * n) : new Uint8Array(0), at = n + roads.length;
  if (b.length < n || (b.length - at) % BYTES) throw new Error(`Landnutzung hat ${b.length} Bytes`);
  const view = new DataView(data), houses: House[] = [];
  for (let i = at; i < b.length; i += BYTES)
    houses.push({ x: x + view.getUint16(i, true) / 16, z: z + view.getUint16(i + 2, true) / 16, long: b[i + 4] / 4, wide: b[i + 5] / 4, height: b[i + 6] / 4, angle: (b[i + 7] / 256) * Math.PI, kind: b[i + 8] & 7, roof: (b[i + 8] >> 3) & 7, real: b[i + 8] > 127, rise: b[i + 9] / 4 });
  return { cover: b.slice(0, n), roads, houses };
}

/** Height of the house over a place inside its walls: `a` along the length, `b` across. */
export function houseHeight(h: House, a: number, b: number) {
  const u = a / h.long, v = b / h.wide;
  let share = 0;
  if (h.kind === HOUSE.tower) share = 1 - Math.max(Math.abs(u), Math.abs(v));
  else if (h.roof === ROOF.saddle) share = 1 - Math.abs(v);
  else if (h.roof === ROOF.cross) share = 1 - Math.abs(u);
  else if (h.roof === ROOF.hip) share = Math.min(1, (h.long - Math.abs(a)) / h.wide, 1 - Math.abs(v));
  else if (h.roof === ROOF.shedA) share = (1 - u) / 2;
  else if (h.roof === ROOF.shedB) share = (1 + u) / 2;
  else if (h.roof === ROOF.shedC) share = (1 - v) / 2;
  else if (h.roof === ROOF.shedD) share = (1 + v) / 2;
  return h.height + h.rise * share;
}

const CELL = 64;
/** Finds the houses at a place; a house is listed in every square its surroundings touch. */
export class HouseGrid {
  private squares: Map<number, House[]> | null = null;

  constructor(readonly houses: House[], private x: number, private z: number) {}

  /** Only sorted when somebody asks. */
  private sort() {
    const { x, z } = this, squares = (this.squares = new Map<number, House[]>());
    for (const h of this.houses) {
      const r = Math.hypot(h.long, h.wide), i1 = Math.floor((h.x + r - x) / CELL), j1 = Math.floor((h.z + r - z) / CELL);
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
      const dx = x - h.x, dz = z - h.z, c = Math.cos(h.angle), s = Math.sin(h.angle), a = dx * c + dz * s, b = -dx * s + dz * c;
      if (Math.abs(a) <= h.long && Math.abs(b) <= h.wide) top = Math.max(top, houseHeight(h, a, b));
    }
    return top;
  }
}

/** The disused transmitter Blosenbergturm of the Landessender Beromünster (OpenStreetMap way 1091963753): 217 m high. */
export const TOWER = { name: 'Landessender Beromünster', x: -6156.5, z: -6276.9, height: 217, /** half width at the foot and at the top */ foot: 10.5, top: 0.8 };
export const towerHalf = (h: number) => (h < 0 || h > TOWER.height ? 0 : TOWER.top + (TOWER.foot - TOWER.top) * (1 - h / TOWER.height) ** 2.6);

/** Trees of a wood reach about this high (m); lower than this the aircraft touches them. */
export const CANOPY = 11;
