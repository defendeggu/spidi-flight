import * as THREE from 'three';
import type { HeightField } from '@spidi-flight/shared';
import { graphics, lowGraphics } from '../renderer';
import { BLOCKS } from './terrain.worker';
import type { TileCache } from './tileCache';

/** squares per side of a piece of ground */
const QUADS = 16;
/** size of the smallest piece (m); each step doubles it: 160, 320, … 5120 */
const SMALL = 160;
const DEPTH = 6;
/**
 * How far the finest pieces reach; each step doubles it. A piece is split as a whole, so its far corner may lie
 * beyond the reach of its parts. There the parts have to be fully in the coarser grid, and the coarser neighbours
 * must not have started their own morph: 2 · MORPH · REACH > REACH + diagonal of a piece of 320 m.
 */
const REACH = graphics === 'high' ? 1400 : lowGraphics ? 760 : 800;
export const MORPH = 0.8;
const MAX = 2000;

/** Where the heights of a piece lie: slot, first point (u, v), points per square. */
type Source = [number, number, number, number];
interface Above {
  src: Source;
  x: number;
  z: number;
}

/** Distance up to which pieces of a size are used; the silhouettes of the mountains get an extra ring. */
const reach = (d: number) => (d === DEPTH - 1 ? Infinity : d === DEPTH - 2 ? 32000 : REACH * 2 ** d);

/**
 * Chooses the pieces of ground for one camera (continuous distance-dependent level of detail): a quadtree refined
 * by distance, all pieces drawn with one call. The shader slides the vertices into the coarser grid before a piece
 * changes, so there are neither cracks nor jumps.
 */
export class Quadtree {
  readonly geometry = new THREE.InstancedBufferGeometry();
  /** the instances are relative to this point near the camera, so that nothing trembles */
  readonly origin = new THREE.Vector3();
  count = 0;
  private node = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private own = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private parent = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private frustum = new THREE.Frustum();
  private box = new THREE.Box3();
  private camera = new THREE.Vector3();
  /** pieces to draw, near ones first: what they hide costs nothing */
  private list: { x: number; z: number; d: number; src: Source; above: Above | null; dist: number }[] = [];
  /** first tile level for a piece: its spacing may be twice the cell */
  private dataLevel: number[];

  constructor(private field: HeightField, private cache: TileCache) {
    const { levels } = field.index;
    // spacing 10, 20, 40, … → cells 10, 10, 20, 40, 80, 160
    this.dataLevel = Array.from({ length: DEPTH }, (_, d) => Math.max(0, levels.findIndex((l) => l.cell === Math.max(10, ((SMALL / QUADS) * 2 ** d) / 2))));
    const pos: number[] = [], idx: number[] = [], n = QUADS + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(i, 0, j);
    for (let j = 0; j < QUADS; j++) for (let i = 0; i < QUADS; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      // alternating diagonals halve cleanly into the coarser grid
      if ((i + j) % 2) idx.push(a, c, b, b, c, d);
      else idx.push(a, c, d, a, d, b);
    }
    // skirt: hides the seam while a neighbour is still loading, and at the border of the zones
    const ring: [number, number][] = [];
    for (let i = 0; i < QUADS; i++) ring.push([i, 0]);
    for (let i = 0; i < QUADS; i++) ring.push([QUADS, i]);
    for (let i = QUADS; i > 0; i--) ring.push([i, QUADS]);
    for (let i = QUADS; i > 0; i--) ring.push([0, i]);
    const base = n * n;
    ring.forEach(([x, z], k) => {
      pos.push(x, 1, z);
      const a = z * n + x, [x2, z2] = ring[(k + 1) % ring.length], b = z2 * n + x2, c = base + k, d = base + ((k + 1) % ring.length);
      idx.push(a, b, c, b, d, c);
    });
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    this.geometry.setIndex(idx);
    for (const [name, a] of [['aNode', this.node], ['aOwn', this.own], ['aParent', this.parent]] as const) {
      a.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
    }
    this.geometry.instanceCount = 0;
  }

  get triangles() {
    return (this.count * this.geometry.index!.count) / 3;
  }

  update(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    this.camera.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse));
    this.origin.set(Math.round(this.camera.x), 0, Math.round(this.camera.z));
    this.list.length = 0;
    const { index } = this.field, far = index.levels[index.levels.length - 1], size = SMALL * 2 ** (DEPTH - 1), tile = far.cell * index.cells, per = tile / size;
    const x0 = index.raster.x + far.x0 * tile, z0 = index.raster.z + far.y0 * tile;
    for (let j = 0; j < far.ny * per; j++) for (let i = 0; i < far.nx * per; i++) this.visit(x0 + i * size, z0 + j * size, DEPTH - 1, null, true);
    this.list.sort((a, b) => a.dist - b.dist);
    this.count = 0;
    for (const p of this.list) if (this.count < MAX) this.add(p.x, p.z, p.d, p.src, p.above);
    this.geometry.instanceCount = this.count;
    for (const a of [this.node, this.own, this.parent]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }

  /** Null while the tile is missing. */
  private source(x: number, z: number, d: number, urgency: number): Source | null {
    const { index } = this.field, size = SMALL * 2 ** d;
    for (let k = this.dataLevel[d]; k < index.levels.length; k++) {
      const l = index.levels[k], tile = this.field.tileAt(k, x + size / 2, z + size / 2);
      if (tile < 0) continue;
      const slot = this.cache.slot(k, tile, urgency);
      if (slot < 0) return null;
      const t = l.cell * index.cells, tx = index.raster.x + (l.x0 + (tile % l.nx)) * t, tz = index.raster.z + (l.y0 + Math.floor(tile / l.nx)) * t;
      return [slot, (x - tx) / l.cell, (z - tz) / l.cell, size / QUADS / l.cell];
    }
    return null;
  }

  /** May a piece be split? Only where the finer grid has something new to show. */
  private finer(x: number, z: number, d: number) {
    const size = SMALL * 2 ** d, spacing = size / QUADS, { levels } = this.field.index;
    const k = levels.findIndex((_, i) => this.field.tileAt(i, x + size / 2, z + size / 2) >= 0);
    return k >= 0 && levels[k].cell < spacing;
  }

  private visit(x: number, z: number, d: number, above: Above | null, inside: boolean) {
    const size = SMALL * 2 ** d, c = this.camera;
    const dx = Math.max(x - c.x, 0, c.x - x - size), dz = Math.max(z - c.z, 0, c.z - z - size), flat = Math.hypot(dx, dz);
    const src = this.source(x, z, d, flat / size + (DEPTH - d) * 0.1);
    if (!src) return false;
    const [lo, hi] = this.heights(src), dist = Math.hypot(flat, Math.max(lo - c.y, 0, c.y - hi));
    // invisible pieces are still visited, so that turning round does not show holes
    this.box.min.set(x, lo - 60 * 2 ** d, z);
    this.box.max.set(x + size, hi, z + size);
    const seen = inside && this.frustum.intersectsBox(this.box);
    if (d > 0 && dist < reach(d - 1) && this.finer(x, z, d)) {
      const h = size / 2, kids: [number, number][] = [[x, z], [x + h, z], [x, z + h], [x + h, z + h]];
      // all four or none: order the missing ones and show the coarse piece meanwhile
      let ok = true;
      for (const [kx, kz] of kids) if (!this.source(kx, kz, d - 1, flat / size + (DEPTH - d) * 0.1)) ok = false;
      if (ok) {
        for (const [kx, kz] of kids) this.visit(kx, kz, d - 1, { src, x, z }, seen);
        return true;
      }
    }
    if (seen) this.list.push({ x, z, d, src, above, dist });
    return true;
  }

  private heights([slot, u, v, step]: Source) {
    const r = this.cache.range(slot), b = this.field.index.cells / BLOCKS, w = Math.max(1, Math.round((step * QUADS) / b)), i0 = Math.floor(u / b + 1e-6), j0 = Math.floor(v / b + 1e-6);
    let lo = Infinity, hi = -Infinity;
    for (let j = j0; j < Math.min(BLOCKS, j0 + w); j++) for (let i = i0; i < Math.min(BLOCKS, i0 + w); i++) {
      lo = Math.min(lo, r[(j * BLOCKS + i) * 2]);
      hi = Math.max(hi, r[(j * BLOCKS + i) * 2 + 1]);
    }
    return [lo, hi];
  }

  private add(x: number, z: number, d: number, src: Source, above: Above | null) {
    const i = this.count++, size = SMALL * 2 ** d, end = reach(d);
    this.node.setXYZW(i, x - this.origin.x, z - this.origin.z, size / QUADS, Number.isFinite(end) ? end : 1e9);
    this.own.setXYZW(i, ...src);
    if (!above) this.parent.setXYZW(i, ...src);
    else {
      // the same corner in the tile of the piece above
      const [slot, u, v, step] = above.src, cell = (size * 2) / QUADS / step;
      this.parent.setXYZW(i, slot, u + (x - above.x) / cell, v + (z - above.z) / cell, step / 2);
    }
  }
}
