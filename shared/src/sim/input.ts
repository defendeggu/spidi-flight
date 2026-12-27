import type { PlayerInput } from '../flight/assist';
import { clamp } from '../math';

/**
 * One tick of inputs as a whole number. The game always flies with the rounded values that come out of
 * `unpackInput`, so the server can fly the same flight again from its replay (concept 6.4).
 * Bits: roll 7, pitch 7, yaw 5, gas 5, flaps 2, boost, brake, manual, guide, gear up, drop.
 */
export function packInput(i: PlayerInput): number {
  const n = (v: number, max: number) => Math.round(clamp(Number.isFinite(v) ? v : 0, -1, 1) * max) + max;
  return (n(i.roll, 63) | (n(i.pitch, 63) << 7) | (n(i.yaw, 15) << 14) | (n(i.gas, 15) << 19) | (clamp(Math.round(i.flaps), 0, 2) << 24)
    | (i.boost ? 1 << 26 : 0) | (i.brake ? 1 << 27 : 0) | (i.manual ? 1 << 28 : 0) | (i.guide ? 1 << 29 : 0) | (i.gearUp ? 1 << 30 : 0) | (i.drop ? 1 << 31 : 0)) >>> 0;
}

export function unpackInput(p: number): PlayerInput {
  const n = (shift: number, mask: number, max: number) => clamp((((p >>> shift) & mask) - max) / max, -1, 1);
  return {
    roll: n(0, 127, 63), pitch: n(7, 127, 63), yaw: n(14, 31, 15), gas: n(19, 31, 15), flaps: Math.min(2, (p >>> 24) & 3),
    boost: !!(p & (1 << 26)), brake: !!(p & (1 << 27)), manual: !!(p & (1 << 28)), guide: !!(p & (1 << 29)), ...(p & (1 << 30) && { gearUp: true }), ...(p & (1 << 31) && { drop: true }),
  };
}
