import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { loadTestField } from '../../../shared/src/terrain/testField';
import type { TileCache } from './tileCache';

vi.mock('../renderer', () => ({ graphics: 'medium', lowGraphics: false }));
vi.stubGlobal('self', {});
const { Quadtree, MORPH } = await import('./quadtree');

const BLOCKS = 8;
let field: ReturnType<typeof loadTestField>['field'], tiles: { level: number; tile: number; range: Float32Array; heights: Uint16Array }[];
let cache: TileCache;

/** Every tile in its own slot. */
beforeAll(() => {
  const t = loadTestField(), { cells } = t.index, n = cells + 3, b = cells / BLOCKS, slots = new Map<string, number>();
  field = t.field;
  tiles = [];
  t.index.levels.forEach((l, level) => l.files.forEach((file, tile) => {
    if (!file) return;
    const { heights } = t.read(level, tile), range = new Float32Array(BLOCKS * BLOCKS * 2);
    for (let j = 0; j < BLOCKS; j++) for (let k = 0; k < BLOCKS; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let r = j * b; r <= (j + 1) * b; r++) for (let c = k * b; c <= (k + 1) * b; c++) {
        const h = heights[(r + 1) * n + c + 1] / 10;
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      range.set([lo, hi], (j * BLOCKS + k) * 2);
    }
    slots.set(`${level}:${tile}`, tiles.length);
    tiles.push({ level, tile, range, heights });
  }));
  cache = { slot: (l: number, i: number) => slots.get(`${l}:${i}`)!, range: (s: number) => tiles[s].range } as unknown as TileCache;
});

/** All pieces around the camera, by looking in several directions; heights as in the vertex shader. */
function pieces(x: number, y: number, z: number) {
  const tree = new Quadtree(field, cache), camera = new THREE.PerspectiveCamera(100, 1, 1.5, 160000), out = new Map<string, { x: number; z: number; cell: number; end: number; own: number[]; parent: number[] }>();
  camera.position.set(x, y, z);
  const n = field.index.cells + 3;
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.01, -1, 0], [0.01, 1, 0]]) {
    camera.lookAt(x + dx, y + dy, z + dz);
    tree.update(camera);
    const a = tree.geometry.attributes, get = (name: string, i: number) => [0, 1, 2, 3].map((k) => a[name].getComponent(i, k));
    for (let i = 0; i < tree.count; i++) {
      const [nx, nz, cell, end] = get('aNode', i);
      out.set(`${nx}_${nz}`, { x: nx + tree.origin.x, z: nz + tree.origin.z, cell, end, own: get('aOwn', i), parent: get('aParent', i) });
    }
  }
  const height = ([slot, u, v, step]: number[], gx: number, gz: number) => {
    const px = u + gx * step + 1, pz = v + gz * step + 1, c = Math.floor(px), r = Math.floor(pz), fx = px - c, fz = pz - r, h = tiles[slot].heights, at = (i: number, j: number) => h[Math.min(n - 1, r + j) * n + Math.min(n - 1, c + i)] / 10;
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fz) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fz;
  };
  const vertex = (p: { x: number; z: number; cell: number; end: number; own: number[]; parent: number[] }, gx: number, gz: number) => {
    const far = Math.hypot(p.x + gx * p.cell - x, height(p.own, gx, gz) - y, p.z + gz * p.cell - z), m = Math.max(0, Math.min(1, (far - p.end * MORPH) / (p.end * (1 - MORPH))));
    const sx = gx - (gx % 2) * m, sz = gz - (gz % 2) * m;
    return { x: p.x + sx * p.cell, z: p.z + sz * p.cell, y: height(p.own, sx, sz) * (1 - m) + height(p.parent, sx, sz) * m, m };
  };
  return { list: [...out.values()], vertex };
}

const PLACES: [string, number, number, number][] = [['Buttwil', 3380, 760, -14740], ['Hallwilersee', -3000, 540, -15400], ['Luzern', 4600, 640, 8300], ['Pilatus', 0, 2300, 16500], ['Reuss', 20000, 900, -5000], ['Andermatt', 26600, 1900, 55000], ['Klausen', 40000, 2300, 31000], ['Titlis', 13500, 3300, 39000]];

it.each(PLACES)('ground without gaps and overlaps: %s', (_, x, y, z) => {
  const { list } = pieces(x, y, z);
  let area = 0;
  for (const p of list) area += (p.cell * 16) ** 2;
  const far = field.index.levels[field.index.levels.length - 1], size = far.cell * field.index.cells;
  expect(area / (far.nx * far.ny * size * size)).toBeCloseTo(1, 6);
});

it.each(PLACES)('ground without cracks between the levels of detail: %s', (_, x, y, z) => {
  const { list, vertex } = pieces(x, y, z), at = new Map(list.map((p) => [`${Math.round(p.x)}_${Math.round(p.z)}_${p.cell}`, p]));
  let compared = 0, worst = 0, where = '';
  for (const p of list) {
    if (p.cell >= 160) continue;
    const size = p.cell * 16, big = size * 2;
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      // the coarser neighbour on this side, if there is one
      const cx = p.x + size / 2 + dx * size, cz = p.z + size / 2 + dz * size;
      const q = list.find((o) => o.cell === p.cell * 2 && cx > o.x && cx < o.x + big && cz > o.z && cz < o.z + big);
      if (!q) continue;
      for (let i = 0; i <= 16; i += 4) {
        const gx = dx ? (dx > 0 ? 16 : 0) : i, gz = dz ? (dz > 0 ? 16 : 0) : i, a = vertex(p, gx, gz), b = vertex(q, (p.x + gx * p.cell - q.x) / q.cell, (p.z + gz * p.cell - q.z) / q.cell);
        compared++;
        const d = Math.abs(a.y - b.y);
        if (d > worst) [worst, where] = [d, `${p.cell} m bei ${Math.round(a.x)} ${Math.round(a.z)}, morph ${a.m} ${b.m}`];
      }
    }
  }
  expect(at.size).toBe(list.length);
  expect(compared).toBeGreaterThan(100);
  expect(worst, where).toBeLessThan(1);
});
