import { describe, expect, it } from 'vitest';
import { ACTIONS, codesFor, expo, KEYS } from './input';

describe('keyboard', () => {
  it('uses every key once; only pause and debug are shared by both players', () => {
    const own: string[] = [];
    for (const k of Object.values(KEYS)) own.push(...k.flat());
    for (const [a, k] of Object.entries(ACTIONS)) own.push(...(a === 'pause' || a === 'debug' ? k[0] : k.flat()));
    expect(new Set(own).size).toBe(own.length);
  });
  it('pauses with Escape for everybody, also for two gamepads', () => {
    for (const keys of [null, 0, 1]) expect(codesFor({ keys, pad: 0 }, ACTIONS.pause)).toContain('Escape');
    expect(codesFor({ keys: null, pad: 0 }, KEYS.boost)).toEqual([]);
    expect(codesFor({ keys: 1, pad: null }, KEYS.boost)).toEqual(['Tab']);
  });
  it('has a stick curve that is fine in the middle and full at the end', () => {
    expect(expo(1)).toBeCloseTo(1);
    expect(expo(-1)).toBeCloseTo(-1);
    expect(expo(0.3)).toBeLessThan(0.3);
  });
});
