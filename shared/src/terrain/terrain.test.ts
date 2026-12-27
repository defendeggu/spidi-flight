import { describe, expect, it } from 'vitest';
import { LAND } from './landuse';
import { loadTestField } from './testField';

const { index, field, runway, read, readLand } = loadTestField();
const at = (e: number, n: number) => field.groundAt(e - index.origin.e, index.origin.n - n);

describe('terrain', () => {
  // reference: height service of swisstopo (api3.geo.admin.ch/rest/services/height), queried 27.12.2026
  it.each([
    [2665287, 1235201, 728.1, 1.5],
    [2660000, 1230000, 555.4, 1.5],
    [2668005, 1238005, 444.4, 1.5],
    // Pilatus Tomlishorn: 10 m; ring and far zone are coarser, steep places differ more
    [2661900, 1203400, 2105.4, 12],
    [2679500, 1212000, 1712.4, 30],
    [2640000, 1255000, 567.7, 40],
    [2643700, 1158700, 3778.5, 130],
    // Andermatt: 10 m
    [2688500, 1165500, 1436, 6],
  ])('matches swisstopo at %i / %i', (e, n, h, tolerance) => expect(Math.abs(at(e, n) - h)).toBeLessThan(tolerance));

  it('has the same heights where tiles meet, on every level', () => {
    const n = index.cells + 3, last = index.cells + 1;
    index.levels.forEach((l, k) => {
      const tiles = l.files.map((f, i) => (f ? read(k, i).heights : null));
      for (let y = 0; y < l.ny; y++)
        for (let x = 0; x < l.nx; x++) {
          const t = tiles[y * l.nx + x], right = x + 1 < l.nx ? tiles[y * l.nx + x + 1] : null, below = y + 1 < l.ny ? tiles[(y + 1) * l.nx + x] : null;
          if (!t) continue;
          for (let i = 0; i < n; i++) {
            // the shared line, and the margin beyond it
            for (const d of [0, 1]) {
              if (right && t[i * n + last + d] !== right[i * n + 1 + d]) throw new Error(`${l.cell} m, Kachel ${x}/${y} rechts`);
              if (below && t[(last + d) * n + i] !== below[(1 + d) * n + i]) throw new Error(`${l.cell} m, Kachel ${x}/${y} unten`);
            }
          }
        }
    });
  });

  it('has no step where one zone passes into the next', () => {
    for (const k of [0, 1, 2, 3]) {
      const l = index.levels[k], size = l.cell * index.cells, there = (x: number, y: number) => x >= 0 && y >= 0 && x < l.nx && y < l.ny && !!l.files[y * l.nx + x];
      for (let y = 0; y < l.ny; y++) for (let x = 0; x < l.nx; x++) {
        if (!there(x, y)) continue;
        const x0 = index.raster.x + (l.x0 + x) * size, z0 = index.raster.z + (l.y0 + y) * size;
        for (let t = 0.02; t < 1; t += 0.12) {
          const X = x0 + t * size, Z = z0 + t * size, e = 0.5;
          for (const [open, a, b, c, d] of [[there(x - 1, y), x0 - e, Z, x0 + e, Z], [there(x, y - 1), X, z0 - e, X, z0 + e], [there(x + 1, y), x0 + size - e, Z, x0 + size + e, Z], [there(x, y + 1), X, z0 + size - e, X, z0 + size + e]] as const)
            if (!open) expect(Math.abs(field.groundAt(a, b) - field.groundAt(c, d)), `${l.cell} m ${x}/${y}`).toBeLessThan(5 + k * 2);
        }
      }
    }
  });

  it('is fine around every airfield, and coarse only where there is no valley', () => {
    for (const r of field.runways) for (const [k] of field.finest(r.spec.x, r.spec.z, 1500)) expect(k, r.spec.name).toBe(0);
    // Altdorf, Schwyz, Sarnen, Zug, Einsiedeln, Andermatt
    for (const [e, n] of [[2691500, 1192500], [2692500, 1208500], [2661500, 1194000], [2681500, 1224500], [2699500, 1220500], [2688500, 1165500]]) expect(field.finest(e - index.origin.e, index.origin.n - n, 100)[0][0], `${e}`).toBe(0);
  });

  it('knows the lakes', () => {
    const level = (name: string) => field.lakes.find((l) => l.name === name)!;
    expect(level('Hallwilersee').level).toBeCloseTo(448.7, 1);
    expect(level('Vierwaldstättersee').level).toBeCloseTo(433.6, 1);
    for (const l of field.lakes) {
      expect(field.isWater(l.x, l.z), l.name).toBe(true);
      expect(Math.abs(field.groundAt(l.x, l.z) - l.level)).toBeLessThan(0.2);
    }
    expect(field.isWater(runway.spec.x, runway.spec.z)).toBe(false);
  });

  it('says whether the finest tiles around a place are there', () => {
    const { field: f } = { field: loadTestField(0).field }, { x, z } = runway.spec, need = f.finest(x, z, 1500);
    expect(f.ready(x, z, 1500)).toBe(false);
    expect(need.every(([k]) => k === 0)).toBe(true);
    for (const [k, i] of need) f.setTile(k, i, read(k, i));
    expect(f.ready(x, z, 1500)).toBe(true);
    expect(f.heightAt(x, z)).toBeCloseTo(field.heightAt(x, z), 6);
  });
});

describe('runway', () => {
  it('lies on the Lindenberg near 723 m, close to the natural ground', () => {
    expect((runway.spec.heading * 180) / Math.PI).toBeCloseTo(160, -1);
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

it('Pilatus can be seen from above Buttwil', () => {
  const { field, runway } = loadTestField(), { x, z } = runway.spec, top = { x: -500, y: 0, z: 17000 };
  // highest point around the mountain
  for (let dz = -2500; dz <= 2500; dz += 50) for (let dx = -2500; dx <= 2500; dx += 50) {
    const h = field.heightAt(dx, 17000 + dz);
    if (h > top.y) Object.assign(top, { x: dx, y: h, z: 17000 + dz });
  }
  expect(top.y).toBeGreaterThan(2090);
  expect(top.y).toBeLessThan(2135);
  const eye = field.heightAt(x, z) + 150;
  for (let t = 0.005; t < 0.99; t += 0.002) expect(field.heightAt(x + (top.x - x) * t, z + (top.z - z) * t), `${t}`).toBeLessThan(eye + (top.y - eye) * t);
});

describe('land use', () => {
  const kinds = (x: number, z: number, r: number) => {
    const n: Record<number, number> = {};
    for (let dz = -r; dz <= r; dz += 20) for (let dx = -r; dx <= r; dx += 20) n[field.landAt(x + dx, z + dz)] = (n[field.landAt(x + dx, z + dz)] ?? 0) + 1;
    return n;
  };
  it('Hochdorf is built up, the far zone unknown', () => {
    // village centre: E 2664500, N 1224500
    const n = kinds(2500, -4000, 500), sum = Object.values(n).reduce((a, b) => a + b, 0);
    expect(((n[LAND.built] ?? 0) + (n[LAND.paved] ?? 0)) / sum).toBeGreaterThan(0.5);
    expect(field.landAt(field.bounds.x0 + 100, 0)).toBe(LAND.unknown);
  });

  it('houses stand on dry land beside the runways', () => {
    let count = 0, wet = 0;
    index.levels[0].files.forEach((f, i) => {
      if (!f) return;
      for (const h of readLand(0, i)!.houses) {
        count++;
        if (field.isWater(h.x, h.z)) wet++;
        for (const r of field.runways) if (r.contains(h.x, h.z, r.pad ? 2 : 10)) throw new Error(`Haus auf ${r.spec.name}`);
      }
    });
    expect(count).toBeGreaterThan(150000);
    // boat houses
    expect(wet / count).toBeLessThan(0.002);
  });
});
