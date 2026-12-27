import { clamp } from '../math';
import type { Runway } from './runway';
import { decodeTile, type Lake, type TerrainIndex } from './tiles';

export interface Bounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * Heights for the physics: always the finest level, never the mesh on the screen (concept 7.3).
 * Runways are smoothed and blended into the terrain here, so that wheels and picture agree.
 */
export class HeightField {
  readonly cell: number;
  readonly bounds: Bounds;
  readonly lakes: Lake[];
  private heights: Uint16Array;
  private w: number;
  private h: number;
  private runways: Runway[] = [];

  /** `tiles`: unpacked tiles of the finest level by key "x_y"; every tile of the area must be there */
  constructor(index: TerrainIndex, tiles: Map<string, ArrayBuffer>) {
    const { cells, area, raster } = index;
    this.cell = area.cell;
    this.lakes = index.lakes;
    this.w = area.nx * cells + 1;
    this.h = area.ny * cells + 1;
    const x0 = raster.x + area.x0 * cells * area.cell, z0 = raster.z + area.y0 * cells * area.cell;
    this.bounds = { x0, z0, x1: x0 + (this.w - 1) * area.cell, z1: z0 + (this.h - 1) * area.cell };
    this.heights = new Uint16Array(this.w * this.h);
    for (let ty = 0; ty < area.ny; ty++)
      for (let tx = 0; tx < area.nx; tx++) {
        const key = `${area.x0 + tx}_${area.y0 + ty}`, data = tiles.get(key);
        if (!data) throw new Error(`Geländekachel ${key} fehlt`);
        const t = decodeTile(data, cells);
        for (let r = 0; r <= cells; r++)
          this.heights.set(t.subarray(r * (cells + 1), (r + 1) * (cells + 1)), (ty * cells + r) * this.w + tx * cells);
      }
  }

  addRunway(r: Runway) {
    this.runways.push(r);
  }

  /** Natural ground without runways (bilinear); outside the area the height of the edge. */
  groundAt(x: number, z: number) {
    const fx = clamp((x - this.bounds.x0) / this.cell, 0, this.w - 1.001), fz = clamp((z - this.bounds.z0) / this.cell, 0, this.h - 1.001);
    const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, v = fz - r, i = r * this.w + c, a = this.heights;
    return ((a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + this.w] * (1 - u) + a[i + this.w + 1] * u) * v) / 10;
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

  /** Is this point on a lake? The elevation data is flat there, exactly at the water level. */
  isWater(x: number, z: number) {
    const h = this.groundAt(x, z);
    for (const l of this.lakes)
      if (Math.abs(h - l.level) < 0.06 && Math.hypot(x - l.x, z - l.z) < 6000)
        return [[-15, 0], [15, 0], [0, -15], [0, 15]].filter(([dx, dz]) => Math.abs(this.groundAt(x + dx, z + dz) - l.level) < 0.06).length >= 2;
    return false;
  }

  /** Distance to the edge of the area (m), negative outside. */
  edge(x: number, z: number) {
    const b = this.bounds;
    return Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
  }
}
