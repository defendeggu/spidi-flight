import * as THREE from 'three';
import { HouseGrid, type HeightField, type LanduseIndex } from '@spidi-flight/shared';
import { lowGraphics } from '../renderer';
import type { TileJob, TileResult } from './terrain.worker';

/** points per cell of the road picture */
const ROADS = lowGraphics ? 1 : 2;
/** Places for tiles on the graphics card: 259² × (4 + 4 + 4 + 8) bytes each, 1.3 MB («Niedrig»: 0.9 MB). */
export const SLOTS = lowGraphics ? 64 : 88;
/** more than the tiles of a level, also with all map modules */
const LEVEL = 1e6;
/** files of the basic map are relative, those of a module start with its folder */
export const fileUrl = (folder: string, file: string) => new URL(file.startsWith('/') ? file : `/${folder}/${file}`, location.href).href;
const UPLOADS = 1;
const PARALLEL = 6;

export interface Slot {
  level: number;
  tile: number;
  range: Float32Array;
  /** picture in which it was last needed */
  used: number;
}

/**
 * Tiles in memory and on the graphics card. The least recently used ones make room; those of `keep` stay: the
 * coarsest level, so there is always something to draw. The heights of loaded tiles go to the height field of the physics.
 */
export class TileCache {
  readonly heights: THREE.DataArrayTexture;
  readonly surface: THREE.DataArrayTexture;
  readonly cover: THREE.DataArrayTexture;
  readonly lines: THREE.DataArrayTexture;
  readonly n: number;
  frame = 0;
  /** counts every new or dropped tile */
  changes = 0;
  private kept = new Set<number>();
  private slots: (Slot | null)[] = Array.from({ length: SLOTS }, () => null);
  private at = new Map<number, number>();
  private wanted = new Map<number, number>();
  private pending = new Map<number, true>();
  private retry = new Map<number, number>();
  private done: TileResult[] = [];
  private workers: Worker[];
  private next = 0;

  constructor(private field: HeightField, private land: LanduseIndex) {
    const n = (this.n = field.index.cells + 3);
    this.heights = new THREE.DataArrayTexture(new Float32Array(n * n * SLOTS), n, n, SLOTS);
    this.heights.format = THREE.RedFormat;
    this.heights.type = THREE.FloatType;
    this.surface = new THREE.DataArrayTexture(new Uint8Array(n * n * 4 * SLOTS), n, n, SLOTS);
    this.cover = new THREE.DataArrayTexture(new Uint8Array(n * n * 4 * SLOTS), n, n, SLOTS);
    const w = n * ROADS;
    this.lines = new THREE.DataArrayTexture(new Uint8Array(w * w * 2 * SLOTS), w, w, SLOTS);
    this.lines.format = THREE.RGFormat;
    for (const t of [this.surface, this.cover, this.lines]) t.magFilter = t.minFilter = THREE.LinearFilter;
    for (const t of this.textures) {
      t.unpackAlignment = 1;
      t.needsUpdate = true;
    }
    this.workers = Array.from({ length: lowGraphics ? 1 : 2 }, () => {
      const w = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<TileResult>) => {
        if (!e.data.error) return void this.done.push(e.data);
        console.warn(`Geländekachel: ${e.data.error}`);
        this.pending.delete(e.data.id);
        // try again a little later
        this.retry.set(e.data.id, performance.now() + 3000);
      };
      return w;
    });
  }

  private get textures() {
    return [this.heights, this.surface, this.cover, this.lines];
  }

  private id = (level: number, tile: number) => level * LEVEL + tile;

  /** Slot of a loaded tile (and marks it as needed), or −1; missing ones are ordered. Low `urgency` comes first. */
  slot(level: number, tile: number, urgency: number) {
    const id = this.id(level, tile), s = this.at.get(id);
    if (s !== undefined) {
      this.slots[s]!.used = this.frame;
      return s;
    }
    this.want(level, tile, urgency);
    return -1;
  }

  want(level: number, tile: number, urgency: number) {
    const id = this.id(level, tile), s = this.at.get(id);
    if (s !== undefined) this.slots[s]!.used = this.frame;
    else if (!this.pending.has(id)) this.wanted.set(id, Math.min(urgency, this.wanted.get(id) ?? Infinity));
  }

  /** This tile is never dropped. */
  keep(level: number, tile: number) {
    this.kept.add(this.id(level, tile));
  }

  range(slot: number) {
    return this.slots[slot]!.range;
  }

  get loaded() {
    return this.at.size;
  }
  get bytes() {
    return this.textures.reduce((sum, t) => sum + t.image.data!.byteLength, 0);
  }
  get waiting() {
    return this.wanted.size + this.pending.size;
  }

  /** Once per picture: sends orders, takes at most one finished tile (all of them while loading). */
  update(all = false) {
    const now = performance.now();
    for (let k = 0; this.done.length && (all || k < UPLOADS); k++) this.store(this.done.shift()!);
    const order = [...this.wanted].filter(([id]) => (this.retry.get(id) ?? 0) < now).sort((a, b) => a[1] - b[1]);
    this.wanted.clear();
    for (const [id] of order) {
      if (this.pending.size >= PARALLEL * (all ? 4 : 1)) break;
      const level = Math.floor(id / LEVEL), tile = id % LEVEL, { index } = this.field, l = index.levels[level], size = l.cell * index.cells;
      this.pending.set(id, true);
      const job: TileJob = {
        id, url: fileUrl('terrain', l.files[tile]), cells: index.cells, cell: l.cell, runways: index.runways, roadScale: ROADS,
        land: this.land.levels[level].files[tile] ? fileUrl('landuse', this.land.levels[level].files[tile]) : null,
        x: index.raster.x + (l.x0 + (tile % l.nx)) * size, z: index.raster.z + (l.y0 + Math.floor(tile / l.nx)) * size,
      };
      this.workers[this.next++ % this.workers.length].postMessage(job);
    }
    this.frame++;
  }

  private free() {
    let best = -1;
    for (let i = 0; i < SLOTS; i++) {
      const s = this.slots[i];
      if (!s) return i;
      if (!this.kept.has(this.id(s.level, s.tile)) && s.used < this.frame - 2 && (best < 0 || s.used < this.slots[best]!.used)) best = i;
    }
    return best;
  }

  private store(r: TileResult) {
    this.pending.delete(r.id);
    const slot = this.free(), level = Math.floor(r.id / LEVEL), tile = r.id % LEVEL;
    // everything in use: drop it, it will be ordered again when needed
    if (slot < 0) return;
    const old = this.slots[slot];
    if (old) {
      this.at.delete(this.id(old.level, old.tile));
      this.field.setTile(old.level, old.tile, null);
    }
    const { n } = this;
    (this.heights.image.data as Float32Array).set(r.metres, slot * n * n);
    (this.surface.image.data as Uint8Array).set(r.surface, slot * n * n * 4);
    (this.cover.image.data as Uint8Array).set(r.cover, slot * n * n * 4);
    (this.lines.image.data as Uint8Array).set(r.lines, slot * r.lines.length);
    for (const t of this.textures) {
      t.addLayerUpdate(slot);
      t.needsUpdate = true;
    }
    this.slots[slot] = { level, tile, range: r.range, used: this.frame };
    this.at.set(r.id, slot);
    const { index } = this.field, l = index.levels[level], size = l.cell * index.cells;
    this.field.setTile(level, tile, {
      heights: r.heights, water: r.water,
      ...(r.land && { cover: r.land.cover, roads: r.land.roads, houses: new HouseGrid(r.land.houses, index.raster.x + (l.x0 + (tile % l.nx)) * size, index.raster.z + (l.y0 + Math.floor(tile / l.nx)) * size) }),
    });
    this.changes++;
  }
}
