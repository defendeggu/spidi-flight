import { describe, expect, it } from 'vitest';
import { ACTIONS, expo, KEYS } from './input';

describe('keyboard', () => {
  it('uses every key once', () => {
    const all = [...Object.values(KEYS), ...Object.values(ACTIONS)].flat() as string[];
    expect(new Set(all).size).toBe(all.length);
  });
  it('has a stick curve that is fine in the middle and full at the end', () => {
    expect(expo(1)).toBeCloseTo(1);
    expect(expo(-1)).toBeCloseTo(-1);
    expect(expo(0.3)).toBeLessThan(0.3);
  });
});
