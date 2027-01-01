import { clamp } from '../math';
import { CANOPY, LAND, TOWER, towerHalf } from './landuse';
import { Runway } from './runway';
import type { Lake, LevelIndex, TerrainIndex, Tile } from './tiles';

export interface Bounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** What stands in the way, besides the ground. */
export type Obstacle = 'trees' | 'house' | 'tower';

/** The world is this much larger than the part one may fly in, so that its end stays in the haze (m). */
export const MARGIN = 20000;
/** No trees this close to a runway (m). */
export const CLEAR = 25;

interface Level extends LevelIndex {
  /** local position of the first tile and size of a tile (m) */
  x: number;
  z: number;
  size: number;
  tiles: (Tile | null)[];
}

const depth = (b: Bounds, x: number, z: number) => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);

/**
 * Heights for the physics: always the finest level there is, never the mesh on the screen (concept 7.3).
 * Tiles come and go; the game waits until `ready` says yes instead of assuming a height.
 */
export class HeightField {
  /** box around everything one may fly in, with all map modules */
  readonly bounds: Bounds;
  readonly lakes: Lake[];
  /** the basic map first, then the modules */
  private areas: Bounds[];
  private all: Runway[];
  private own: Runway[];
  private only = false;
  private levels: Level[];
  private n: number;

  constructor(readonly index: TerrainIndex) {
    const { cells, raster } = index;
    this.n = cells + 3;
    this.lakes = index.lakes;
    this.all = index.runways.map((r) => new Runway(r));
    this.own = this.all.filter((r) => !r.spec.map);
    this.levels = index.levels.map((l) => ({ ...l, size: l.cell * cells, x: raster.x + l.x0 * l.cell * cells, z: raster.z + l.y0 * l.cell * cells, tiles: l.files.map(() => null) }));
    // size of the basic map: the coarsest tiles that are not from a module
    const far = this.levels[this.levels.length - 1], base: Bounds = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    far.files.forEach((f, i) => {
      if (!f || far.extra?.[i]) return;
      const x = far.x + (i % far.nx) * far.size, z = far.z + Math.floor(i / far.nx) * far.size;
      base.x0 = Math.min(base.x0, x + MARGIN);
      base.z0 = Math.min(base.z0, z + MARGIN);
      base.x1 = Math.max(base.x1, x + far.size - MARGIN);
      base.z1 = Math.max(base.z1, z + far.size - MARGIN);
    });
    this.areas = [base, ...(index.areas ?? [])];
    this.bounds = { x0: Math.min(...this.areas.map((a) => a.x0)), z0: Math.min(...this.areas.map((a) => a.z0)), x1: Math.max(...this.areas.map((a) => a.x1)), z1: Math.max(...this.areas.map((a) => a.z1)) };
  }

  /**
   * Only the basic map, as if there were no modules: for tasks, rankings and network games, where everybody
   * (and the server) has to fly over the same ground.
   */
  set basic(on: boolean) {
    this.only = on;
  }
  get basic() {
    return this.only;
  }

  get runways() {
    return this.only ? this.own : this.all;
  }

  setTile(level: number, i: number, tile: Tile | null) {
    this.levels[level].tiles[i] = tile;
  }

  /** Number of the tile of a level at a place, −1 where it has none. */
  tileAt(level: number, x: number, z: number) {
    const l = this.levels[level], tx = Math.floor((x - l.x) / l.size), tz = Math.floor((z - l.z) / l.size);
    const i = tz * l.nx + tx;
    return tx >= 0 && tz >= 0 && tx < l.nx && tz < l.ny && l.files[i] && !(this.only && l.extra?.[i]) ? i : -1;
  }

  /** All tiles of the finest level around a place, as [level, tile]. */
  finest(x: number, z: number, r: number): [number, number][] {
    const out = new Map<string, [number, number]>(), step = Math.min(r, this.levels[0].size / 2);
    for (let dz = -r; dz <= r; dz += step)
      for (let dx = -r; dx <= r; dx += step)
        for (let k = 0; k < this.levels.length; k++) {
          const i = this.tileAt(k, x + dx, z + dz);
          if (i < 0) continue;
          out.set(`${k}:${i}`, [k, i]);
          break;
        }
    return [...out.values()];
  }

  /** Is the finest level loaded everywhere within r metres? */
  ready(x: number, z: number, r: number) {
    return this.finest(x, z, r).every(([k, i]) => this.levels[k].tiles[i]);
  }

  /** Natural ground without runways (bilinear), from the finest level that is loaded. */
  groundAt(x: number, z: number) {
    for (const l of this.levels) {
      const fx = (x - l.x) / l.size, fz = (z - l.z) / l.size, tx = Math.floor(fx), tz = Math.floor(fz);
      if (tx < 0 || tz < 0 || tx >= l.nx || tz >= l.ny) continue;
      const t = l.tiles[tz * l.nx + tx];
      if (!t || (this.only && l.extra?.[tz * l.nx + tx])) continue;
      const u0 = (fx - tx) * this.index.cells + 1, v0 = (fz - tz) * this.index.cells + 1, c = Math.floor(u0), r = Math.floor(v0), u = u0 - c, v = v0 - r, i = r * this.n + c, a = t.heights;
      return ((a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + this.n] * (1 - u) + a[i + this.n + 1] * u) * v) / 10;
    }
    return 400;
  }

  heightAt(x: number, z: number) {
    let h = this.groundAt(x, z);
    for (const r of this.runways) h = r.blend(x, z, h);
    return h;
  }

  /** Upward unit normal of the ground. */
  normalAt(x: number, z: number, d = 5) {
    const nx = (this.heightAt(x - d, z) - this.heightAt(x + d, z)) / (2 * d);
    const nz = (this.heightAt(x, z - d) - this.heightAt(x, z + d)) / (2 * d);
    const l = Math.hypot(nx, 1, nz);
    return { x: nx / l, y: 1 / l, z: nz / l };
  }

  /** Is this point on a lake? */
  isWater(x: number, z: number) {
    const p = this.point(x, z);
    return !!p && (p.tile.water[p.i >> 3] & (1 << (p.i & 7))) !== 0;
  }

  /** Land use class (LAND) at a place. */
  landAt(x: number, z: number): number {
    const p = this.point(x, z);
    return p?.tile.cover?.[p.i] ?? LAND.unknown;
  }

  /** Houses of a tile of the finest level, null while it is loading. */
  housesIn(tile: number) {
    return this.levels[0].tiles[tile]?.houses?.houses ?? null;
  }

  /** Share of road at a place (0..1). */
  roadAt(x: number, z: number) {
    const i = this.tileAt(0, x, z), t = i < 0 ? null : this.levels[0].tiles[i], l = this.levels[0];
    if (!t?.roads?.length) return 0;
    const w = this.n * 2, fx = (x - l.x) / l.size, fz = (z - l.z) / l.size;
    const c = Math.round(((fx - Math.floor(fx)) * this.index.cells + 1.25) * 2), r = Math.round(((fz - Math.floor(fz)) * this.index.cells + 1.25) * 2), v = t.roads[r * w + c];
    return Math.max(v >> 4, v & 15) / 15;
  }

  inWood(x: number, z: number) {
    return this.landAt(x, z) === LAND.forest && !this.isWater(x, z) && !this.runways.some((r) => r.contains(x, z, CLEAR));
  }

  /** Highest roof here above the ground, 0 without a house. */
  houseTop(x: number, z: number) {
    const i = this.tileAt(0, x, z);
    return (i >= 0 && this.levels[0].tiles[i]?.houses?.top(x, z)) || 0;
  }

  /** Does something stand at this point? */
  obstacleAt(x: number, y: number, z: number): Obstacle | null {
    const dx = Math.abs(x - TOWER.x), dz = Math.abs(z - TOWER.z);
    if (dx < TOWER.foot && dz < TOWER.foot && Math.max(dx, dz) < towerHalf(y - this.heightAt(TOWER.x, TOWER.z))) return 'tower';
    const h = y - this.heightAt(x, z);
    if (h > 60) return null;
    return h < this.houseTop(x, z) ? 'house' : h < CANOPY && this.inWood(x, z) ? 'trees' : null;
  }

  /** Height a careful pilot keeps clear of: ground, tree tops and roofs. */
  topAt(x: number, z: number) {
    return this.heightAt(x, z) + Math.max(this.houseTop(x, z), this.inWood(x, z) ? CANOPY + 4 : 0);
  }

  /** Nearest point of the finest loaded tile. */
  private point(x: number, z: number) {
    for (const l of this.levels) {
      const fx = (x - l.x) / l.size, fz = (z - l.z) / l.size, tx = Math.floor(fx), tz = Math.floor(fz);
      if (tx < 0 || tz < 0 || tx >= l.nx || tz >= l.ny) continue;
      const t = l.tiles[tz * l.nx + tx];
      if (!t || (this.only && l.extra?.[tz * l.nx + tx])) continue;
      return { tile: t, i: Math.round((fz - tz) * this.index.cells + 1) * this.n + Math.round((fx - tx) * this.index.cells + 1) };
    }
    return null;
  }

  /** Distance to the edge of the world (m), negative outside. */
  edge(x: number, z: number) {
    let most = -Infinity;
    for (const a of this.areas) {
      most = Math.max(most, depth(a, x, z));
      if (this.only) break;
    }
    return most;
  }

  clampInside(x: number, z: number) {
    let best = { x, z }, near = Infinity;
    for (const a of this.areas) {
      const p = { x: clamp(x, a.x0, a.x1), z: clamp(z, a.z0, a.z1) }, d = Math.hypot(p.x - x, p.z - z);
      if (d < near) [best, near] = [p, d];
      if (this.only) break;
    }
    return best;
  }
}
