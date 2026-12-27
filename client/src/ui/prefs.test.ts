import { expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from './prefs';

it('keeps good values and replaces broken ones', () => {
  expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
  expect(parsePrefs('{kaputt')).toEqual(DEFAULT_PREFS);
  expect(parsePrefs(JSON.stringify({ aircraft: 'piper', mode: 'pilot', camera: 'x', calm: 1, units: 'aviation' })))
    .toEqual({ ...DEFAULT_PREFS, aircraft: 'piper', mode: 'pilot', units: 'aviation' });
  expect(parsePrefs(JSON.stringify({ aircraft: 'ufo' })).aircraft).toBe(DEFAULT_PREFS.aircraft);
});

it('keeps the runway of versions up to 0.3.0, ignores broken values', () => {
  expect(parsePrefs('{"start":"runway"}').start).toBe('buttwil');
  expect(parsePrefs('{"start":"beromuenster","time":"evening","volume":0.3}')).toMatchObject({ start: 'beromuenster', time: 'evening', volume: 0.3 });
  expect(parsePrefs('{"start":"Mond 7","time":7,"volume":9}')).toMatchObject({ start: 'air', time: 'noon', volume: 0.6 });
});
