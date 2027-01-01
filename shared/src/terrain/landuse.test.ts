import { expect, it } from 'vitest';
import { decodeLanduse, HOUSE, HouseGrid, houseHeight, ROOF, type House } from './landuse';

it('rejects broken files', () => {
  expect(() => decodeLanduse(new ArrayBuffer(10), 256, 0, 0)).toThrow();
  expect(() => decodeLanduse(new ArrayBuffer(259 * 259 * 5 + 4), 256, 0, 0)).toThrow();
});

it('finds the roof of a turned house, also across the squares of the grid', () => {
  // 20 × 10 m, turned by 90°, right on the border of a square
  const h: House = { x: 64, z: 64, long: 10, wide: 5, height: 6, angle: Math.PI / 2, kind: HOUSE.house, roof: ROOF.saddle, rise: 4, real: false }, g = new HouseGrid([h], 0, 0);
  expect(g.top(64, 64)).toBeCloseTo(10);
  expect(g.top(68, 64)).toBeGreaterThan(6);
  expect(g.top(64, 73)).toBeCloseTo(10);
  expect(g.top(73, 64)).toBe(0);
  expect(g.top(64, 75)).toBe(0);
});

it('knows the shapes of the roofs', () => {
  const h = (roof: number, kind: number = HOUSE.house): House => ({ x: 0, z: 0, long: 10, wide: 5, height: 6, angle: 0, kind, roof, rise: 4, real: false });
  const at = (roof: number, a: number, b: number) => houseHeight(h(roof), a, b);
  expect([at(ROOF.flat, 0, 0), at(ROOF.saddle, 10, 0), at(ROOF.saddle, 0, 5), at(ROOF.cross, 0, 5), at(ROOF.cross, 10, 0)]).toEqual([6, 10, 6, 10, 6]);
  // hip: the ridge ends half a width before the gables
  expect([at(ROOF.hip, 0, 0), at(ROOF.hip, 5, 0), at(ROOF.hip, 10, 0), at(ROOF.hip, 0, 5)]).toEqual([10, 10, 6, 6]);
  // sheds are low where they fall to
  expect([at(ROOF.shedA, 10, 0), at(ROOF.shedB, -10, 0), at(ROOF.shedC, 0, 5), at(ROOF.shedD, 0, -5)]).toEqual([6, 6, 6, 6]);
  expect([at(ROOF.shedA, -10, 0), at(ROOF.shedB, 10, 0), at(ROOF.shedC, 0, -5), at(ROOF.shedD, 0, 5)]).toEqual([10, 10, 10, 10]);
  expect([houseHeight(h(0, HOUSE.tower), 0, 0), houseHeight(h(0, HOUSE.tower), 10, 0)]).toEqual([10, 6]);
});
