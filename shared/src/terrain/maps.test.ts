import { expect, it } from 'vitest';
import { HeightField } from './heightField';
import { joinMaps, type MapModule } from './maps';
import { loadTestField } from './testField';
import type { LanduseIndex } from './landuse';
import type { LevelIndex, Tile } from './tiles';

const { index, field } = loadTestField();
const land: LanduseIndex = { source: '', levels: index.levels.map((l) => ({ cell: l.cell, files: l.files.map((f) => f && `${f}.land`) })), real: { 5: 'real/a.bin' } };
const far = index.levels.length - 1, size = (k: number) => index.levels[k].cell * index.cells;
/** two coarse tiles west of the basic map and, in the finest level, one beside it and one it has already */
const fine = index.levels[0], taken = fine.files.findIndex(Boolean);
const level = (k: number): LevelIndex => k === far ? { cell: 160, x0: -2, y0: 0, nx: 2, ny: 1, files: ['160/a', '160/b'] }
  : k === 0 ? { cell: 10, x0: fine.x0 - 1, y0: fine.y0 + Math.floor(taken / fine.nx), nx: 2 + (taken % fine.nx), ny: 1, files: ['10/new', ...new Array<string>(taken % fine.nx).fill(''), '10/double'] }
  : { cell: index.levels[k].cell, x0: 0, y0: 0, nx: 0, ny: 0, files: [] };
const levels = index.levels.map((_, k) => level(k)), x0 = index.raster.x - size(far);
const module: MapModule = {
  id: 'west', name: 'Westen', area: { x0, z0: field.bounds.z0, x1: field.bounds.x0 + 40000, z1: field.bounds.z1 },
  terrain: { ...index, levels, lakes: [], runways: [{ ...index.runways[0], id: 'west', x: x0 + 5000, z: field.bounds.z0 + 5000 }] },
  land: { source: '', levels: levels.map((l) => ({ cell: l.cell, files: l.files.map((f) => (l.cell === 10 && f ? `${f}.land` : '')) })) },
};
const joined = joinMaps(index, land, [module], (m) => `/maps/${m.id}`), both = new HeightField(joined.terrain);

it('changes nothing without modules, or with modules of another raster', () => {
  expect(joinMaps(index, land, [], () => '')).toEqual({ terrain: index, land });
  const other = { ...module, terrain: { ...module.terrain, raster: { x: 1, z: 2 } } };
  expect(joinMaps(index, land, [other], () => '').terrain).toBe(index);
});

it('keeps every tile of the basic map at its place', () => {
  joined.terrain.levels.forEach((l, k) => {
    const b = index.levels[k];
    b.files.forEach((f, i) => {
      if (!f) return;
      const at = (Math.floor(i / b.nx) + b.y0 - l.y0) * l.nx + (i % b.nx) + b.x0 - l.x0;
      expect([l.files[at], joined.land.levels[k].files[at], l.extra![at]]).toEqual([f, `${f}.land`, false]);
    });
    expect(l.files.filter((_, i) => l.extra![i]).sort()).toEqual(k === far ? ['/maps/west/terrain/160/a', '/maps/west/terrain/160/b'] : k ? [] : ['/maps/west/terrain/10/new']);
  });
  const l = joined.terrain.levels[0], b = index.levels[0];
  expect(joined.land.real).toEqual({ [(Math.floor(5 / b.nx) + b.y0 - l.y0) * l.nx + 5 + b.x0 - l.x0]: 'real/a.bin' });
});

it('opens the edge towards the module, and closes it for tasks', () => {
  const b = field.bounds, x = b.x0, z = (b.z0 + b.z1) / 2, west = b.x0 - 25000;
  expect(field.edge(x, z)).toBe(0);
  expect(both.edge(x, z)).toBeGreaterThan(20000);
  expect(both.edge(west, z)).toBeGreaterThan(0);
  expect([both.runways.length, both.tileAt(far, west, b.z0)]).toEqual([index.runways.length + 1, 1]);
  both.basic = true;
  expect([both.edge(x, z), both.runways.length, both.tileAt(far, x0 + 100, b.z0), both.clampInside(west, z).x]).toEqual([0, index.runways.length, -1, b.x0]);
  both.basic = false;
  expect(both.clampInside(x0 - 500, z).x).toBe(x0);
});

it('takes no heights from a module while tasks are flown', () => {
  const n = index.cells + 3, tile = (h: number): Tile => ({ heights: new Uint16Array(n * n).fill(h * 10), water: new Uint8Array(Math.ceil((n * n) / 8)) });
  const l = joined.terrain.levels[0], i = l.files.indexOf('/maps/west/terrain/10/new'), x = index.raster.x + (l.x0 + (i % l.nx) + 0.5) * size(0), z = index.raster.z + (l.y0 + Math.floor(i / l.nx) + 0.5) * size(0);
  const c = joined.terrain.levels[far], j = Math.floor((z - index.raster.z) / size(far) - c.y0) * c.nx + Math.floor((x - index.raster.x) / size(far) - c.x0);
  both.setTile(0, i, tile(700));
  both.setTile(far, j, tile(500));
  expect(both.groundAt(x, z)).toBe(700);
  both.basic = true;
  expect(both.groundAt(x, z)).toBe(500);
  both.basic = false;
});
