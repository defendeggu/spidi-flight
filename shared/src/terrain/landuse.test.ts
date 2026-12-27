import { expect, it } from 'vitest';
import { decodeLanduse, HOUSE, HouseGrid, type House } from './landuse';

it('rejects broken files', () => {
  expect(() => decodeLanduse(new ArrayBuffer(10), 256, 0, 0)).toThrow();
  expect(() => decodeLanduse(new ArrayBuffer(259 * 259 * 5 + 4), 256, 0, 0)).toThrow();
});

it('finds the roof of a turned house, also across the squares of the grid', () => {
  // 20 × 10 m, turned by 90°, right on the border of a square
  const h: House = { x: 64, z: 64, long: 10, wide: 5, height: 6, angle: Math.PI / 2, kind: HOUSE.house }, g = new HouseGrid([h], 0, 0);
  expect(g.top(64, 64)).toBeCloseTo(10);
  expect(g.top(68, 64)).toBeGreaterThan(6);
  expect(g.top(64, 73)).toBeCloseTo(10);
  expect(g.top(73, 64)).toBe(0);
  expect(g.top(64, 75)).toBe(0);
});
