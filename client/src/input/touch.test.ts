import { expect, it } from 'vitest';
import { TILT_DEAD, TILT_FULL, tiltStick } from './touch';

it('tilting is a stick with a dead zone', () => {
  expect(tiltStick(TILT_DEAD)).toBeCloseTo(0);
  expect(tiltStick(TILT_FULL)).toBe(1);
  expect(tiltStick(-90)).toBe(-1);
  expect(tiltStick(-10)).toBeCloseTo(-7 / 25);
});
