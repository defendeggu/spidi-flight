import { expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from './prefs';

it('keeps good values and replaces broken ones', () => {
  expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
  expect(parsePrefs('{kaputt')).toEqual(DEFAULT_PREFS);
  expect(parsePrefs(JSON.stringify({ aircraft: 'piper', mode: 'pilot', camera: 'x', calm: 1, units: 'aviation' })))
    .toEqual({ ...DEFAULT_PREFS, aircraft: 'piper', mode: 'pilot', units: 'aviation' });
  expect(parsePrefs(JSON.stringify({ aircraft: 'ufo' })).aircraft).toBe(DEFAULT_PREFS.aircraft);
});
