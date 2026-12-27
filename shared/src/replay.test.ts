import { describe, expect, it } from 'vitest';
import { decodeInputs, encodeInputs } from './replay';
import { NO_INPUT, type PlayerInput } from './flight/assist';
import { packInput, unpackInput } from './sim/input';

const input = (o: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, manual: false, guide: true, ...o });

describe('replay format', () => {
  it('packs every input: the rounded one survives unchanged, the stick stays close', () => {
    for (const i of [input({}), input({ roll: -1, pitch: 1, yaw: -1, gas: 1, flaps: 2, boost: true, brake: true, manual: true, guide: false }), input({ roll: 0.31, pitch: -0.77, yaw: 0.4, gas: -0.2, flaps: 1 })]) {
      const once = unpackInput(packInput(i));
      expect(unpackInput(packInput(once))).toEqual(once);
      for (const k of ['roll', 'pitch', 'yaw', 'gas'] as const) expect(Math.abs(once[k] - i[k])).toBeLessThan(0.034);
      expect([once.flaps, once.boost, once.brake, once.manual, once.guide]).toEqual([i.flaps, i.boost, i.brake, i.manual, i.guide]);
    }
    expect(unpackInput(packInput(input({ roll: 0, pitch: 0, yaw: 0, gas: 0 })))).toEqual(input({}));
  });

  it('survives encoding, long and short runs', () => {
    const log = Array.from({ length: 3000 }, (_, k) => packInput(input({ roll: k < 1000 ? 0.5 : Math.sin(k / 9), boost: k % 300 < 200, flaps: k % 50 ? 0 : 1 })));
    expect(decodeInputs(encodeInputs(log))).toEqual(log);
    expect(decodeInputs('')).toEqual([]);
  });

  it('refuses broken and too long data', () => {
    const long = encodeInputs(Array(1001).fill(5));
    expect(decodeInputs(long, 1000)).toBeNull();
    expect(decodeInputs(long, 1001)).toHaveLength(1001);
    for (const bad of [null, 7, {}, 'ä', 'AAAA', '====', 'AAAAAAA', 'x'.repeat(1e6)]) expect(decodeInputs(bad)).toBeNull();
  });

  it('keeps any 32 bit number within the allowed range', () => {
    for (const p of [0xffffffff, 0, 0x55555555, 0xaaaaaaaa]) {
      const i = unpackInput(p);
      for (const k of ['roll', 'pitch', 'yaw', 'gas'] as const) expect(Math.abs(i[k])).toBeLessThanOrEqual(1);
      expect([0, 1, 2]).toContain(i.flaps);
    }
    expect(unpackInput(packInput(input({ roll: NaN, pitch: 7 })))).toMatchObject({ roll: 0, pitch: 1 });
  });
});
