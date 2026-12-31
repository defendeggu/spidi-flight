import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choose, letters, peakReach, townReach, type NameData, type WaterName } from './nameLayout';

const data = JSON.parse(readFileSync(new URL('../../public/names.json', import.meta.url), 'utf8')) as NameData;
const middle = (c: number[]) => [(c[0] + c[9]) / 2, (c[1] + c[10]) / 2, (c[2] + c[11]) / 2];

describe('names on the ground', () => {
  // eastwards, 1000 m long, the north side 10 m higher
  const lake: WaterName = ['Aa b', 0, 100, [0, 0, 410, 400, 500, 0, 410, 400, 1000, 0, 410, 400]], cell = { pad: 0.2, height: 1.5 };
  const there = letters(lake, () => 0.5, cell, false), back = letters(lake, () => 0.5, cell, true);

  it('are spread in the middle of the line, without the gaps', () => {
    expect(there.map((l) => l.char).join('')).toBe('Aab');
    const x = there.map((l) => middle(l.corners)[0]);
    expect(x[0]).toBeGreaterThan(200);
    expect((x[0] + x[2]) / 2).toBeCloseTo(500);
    expect(x[1] - x[0]).toBeGreaterThan(62.5);
  });
  it('have their top in the north when read eastwards and lie on the slope', () => {
    const [left, right, below] = [there[0].corners.slice(0, 3), there[0].corners.slice(3, 6), there[0].corners.slice(6, 9)];
    expect(right[0]).toBeGreaterThan(left[0]);
    expect(left[2]).toBeLessThan(below[2]);
    expect(left[1]).toBeGreaterThan(below[1]);
    expect(middle(there[0].corners)[1]).toBeCloseTo(405);
  });
  it('are turned round for readers on the other side, on the same ground', () => {
    const [left, right, below] = [back[0].corners.slice(0, 3), back[0].corners.slice(3, 6), back[0].corners.slice(6, 9)];
    expect(right[0]).toBeLessThan(left[0]);
    expect(left[2]).toBeGreaterThan(below[2]);
    expect(left[1]).toBeLessThan(below[1]);
    expect(middle(back[0].corners)[0]).toBeGreaterThan(middle(back[2].corners)[0]);
  });
  it('get smaller where the water is too short', () => {
    const short = letters(['Vierwaldstättersee', 0, 100, [0, 0, 400, 400, 300, 0, 400, 400]], () => 0.5, cell, false);
    expect(short[0].corners[0]).toBeGreaterThan(-10);
    expect(short.at(-1)!.corners[3]).toBeLessThan(310);
  });
});

describe('flags', () => {
  const flag = (x: number, y: number, score: number) => ({ x, y, width: 80, score });
  it('do not cover each other, the more important one wins', () => {
    const a = flag(100, 100, 1), b = flag(150, 105, 2), c = flag(150, 140, 1);
    expect(choose([a, b, c], 9, 19, () => true)).toEqual([b, c]);
    expect(choose([a, b, c], 9, 19, (f) => f !== b)).toEqual([a, c]);
    expect(choose([a, b, c], 1, 19, () => true)).toEqual([b]);
  });
  it('of cities and great mountains are seen from further away', () => {
    expect(townReach(86000)).toBeGreaterThan(2.5 * townReach(1000));
    expect(peakReach(950)).toBeGreaterThan(3 * peakReach(100));
  });
});

describe('names.json', () => {
  const near = (list: (readonly [string, number, number, ...unknown[]])[], name: string, x: number, z: number) => list.some((p) => p[0] === name && Math.hypot(p[1] - x, p[2] - z) < 800);
  it('knows the places everybody knows', () => {
    expect(near(data.towns, 'Luzern', 3900, 8900)).toBe(true);
    expect(near(data.towns, 'Hochdorf', 2550, -3800)).toBe(true);
    for (const [n, x, z] of [['Pilatus', -930, 17650], ['Rigi', 17517, 8231], ['Titlis', 14315, 39919], ['Grosser Mythen', 33006, 10984]] as const) expect(near(data.peaks, n, x, z), n).toBe(true);
    const names = new Set(data.waters.map((w) => w[0]));
    for (const n of ['Vierwaldstättersee', 'Hallwilersee', 'Baldeggersee', 'Zugersee', 'Reuss', 'Kleine Emme', 'Muota']) expect(names.has(n), n).toBe(true);
  });
  it('is complete: numbers everywhere, lines of at least two points', () => {
    for (const p of [...data.towns, ...data.peaks]) expect(p[0] && p.slice(1).every(Number.isFinite), p[0]).toBeTruthy();
    for (const w of data.waters) expect(w[3].length >= 8 && w[3].length % 4 === 0 && w[3].every(Number.isFinite), w[0]).toBe(true);
  });
});
