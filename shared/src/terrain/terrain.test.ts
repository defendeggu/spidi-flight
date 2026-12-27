import { describe, expect, it } from 'vitest';
import { BUTTWIL, localFromWgs84 } from './runway';
import { loadTestField } from './testField';
import { decodeTile } from './tiles';

const { index, field, runway, read } = loadTestField();
const at = (e: number, n: number) => field.groundAt(e - index.origin.e, index.origin.n - n);

describe('terrain', () => {
  // reference: height service of swisstopo (api3.geo.admin.ch/rest/services/height), queried 27.12.2026
  it.each([
    [2665287, 1235201, 728.1],
    [2660000, 1230000, 555.4],
    [2668005, 1238005, 444.4],
  ])('matches swisstopo at %i / %i', (e, n, h) => expect(Math.abs(at(e, n) - h)).toBeLessThan(1.5));

  it('has the same heights on shared tile edges, on every level', () => {
    for (const { cell } of index.levels) {
      const tiles = new Map([...read(cell)].map(([k, b]) => [k, decodeTile(b, index.cells)]));
      const n = index.cells + 1;
      for (const [key, t] of tiles) {
        const [x, y] = key.split('_').map(Number), right = tiles.get(`${x + 1}_${y}`), below = tiles.get(`${x}_${y + 1}`);
        for (let i = 0; i < n; i++) {
          if (right && t[i * n + n - 1] !== right[i * n]) throw new Error(`${cell} m: ${key} rechts`);
          if (below && t[(n - 1) * n + i] !== below[i]) throw new Error(`${cell} m: ${key} unten`);
        }
      }
    }
  });

  it('knows the lakes', () => {
    expect(field.lakes.map((l) => l.level)).toEqual([448.7, 463.2]);
    for (const l of field.lakes) expect(field.isWater(l.x, l.z)).toBe(true);
    expect(field.isWater(BUTTWIL.x, BUTTWIL.z)).toBe(false);
  });
});

describe('runway', () => {
  it('converts WGS84 to the local system', () => {
    // Bern, zero point of LV95
    const p = localFromWgs84(46.9510811, 7.4386372, { e: 0, n: 0 });
    expect(Math.abs(p.x - 2600000)).toBeLessThan(2);
    expect(Math.abs(p.z + 1200000)).toBeLessThan(2);
  });

  it('lies on the Lindenberg near 723 m, close to the natural ground', () => {
    expect((BUTTWIL.heading * 180) / Math.PI).toBeCloseTo(160, -1);
    for (let a = -330; a <= 330; a += 30) {
      const p = runway.world(a), h = field.heightAt(p.x, p.z);
      expect(Math.abs(h - 723)).toBeLessThan(15);
      expect(Math.abs(h - field.groundAt(p.x, p.z))).toBeLessThan(4);
      // level across
      const q = runway.world(a, 18);
      expect(field.heightAt(q.x, q.z)).toBeCloseTo(h, 5);
    }
  });

  it('blends into the terrain without a step', () => {
    for (let a = -480; a < 480; a += 2) {
      const p = runway.world(a), q = runway.world(a + 2);
      expect(Math.abs(field.heightAt(p.x, p.z) - field.heightAt(q.x, q.z))).toBeLessThan(0.7);
    }
  });
});
