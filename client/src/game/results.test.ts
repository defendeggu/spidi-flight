import { describe, expect, it } from 'vitest';
import { better, parseResults, type Best } from './results';

const b = (o: Partial<Best>): Best => ({ ticks: 600, stars: 2, points: 0, splits: [], ghost: null, ...o });

describe('results', () => {
  it('ignores broken entries', () => {
    expect(parseResults('nonsense')).toEqual({});
    expect(parseResults(null)).toEqual({});
    expect(parseResults(JSON.stringify({ a: { ticks: 'x' }, b: b({ ghost: [1, 2] }) }))).toEqual({ b: b({}) });
  });

  it('stars first, then points, then time', () => {
    expect(better(b({}), undefined)).toBe(true);
    expect(better(b({ stars: 3, ticks: 900 }), b({}))).toBe(true);
    expect(better(b({ points: 80 }), b({ points: 75, ticks: 1 }))).toBe(true);
    expect(better(b({ ticks: 601 }), b({}))).toBe(false);
  });
});
