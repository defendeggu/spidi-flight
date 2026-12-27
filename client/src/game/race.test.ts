import { expect, it } from 'vitest';
import { Countdown, ranking } from './race';

it('ranks by time, crashed last', () => {
  const l = [{ name: 'a', ticks: null, missed: 0 }, { name: 'b', ticks: 500, missed: 1 }, { name: 'c', ticks: 400, missed: 0 }];
  expect(ranking(l).map((f) => f.name)).toEqual(['c', 'b', 'a']);
});

it('counts 3, 2, 1, go once each, however slow the pictures are', () => {
  for (const dt of [1 / 60, 0.1, 5]) {
    const c = new Countdown(), seen = [];
    for (let i = 0; i < 1000 && c.running; i++) {
      const s = c.step(dt);
      if (s) seen.push(s);
    }
    expect(seen).toEqual([3, 2, 1, 'go']);
    expect(c.running).toBe(false);
  }
});
