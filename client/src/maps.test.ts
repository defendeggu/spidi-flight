import { afterEach, expect, it, vi } from 'vitest';
import type { MapState } from '@spidi-flight/shared';
import { changeMap } from './maps';

afterEach(() => void (vi.unstubAllGlobals(), vi.useRealTimers()));
const bern: MapState = { id: 'bern', name: 'Bern', size: 1, folder: null, old: false, loading: null, error: null };

/** The Android app, which takes an address only some answers later. */
function app(before: Partial<MapState>, after: Partial<MapState>, late: number) {
  vi.useFakeTimers();
  const assign = vi.fn();
  let asked = 0;
  vi.stubGlobal('location', { host: 'appassets.androidplatform.net', assign });
  vi.stubGlobal('fetch', async () => Response.json({ change: 'free', maps: [{ ...bern, ...(assign.mock.calls.length && ++asked > late ? after : before) }] }));
  return assign;
}

it.each([
  ['load', {}, { loading: 0.1 }],
  ['load', { error: 'vorher' }, { loading: 0 }],
  ['load', { old: true }, { folder: 'bern-12345678' }],
  ['remove', { folder: 'bern-12345678' }, {}],
] as const)('Android: waits until the app has taken «%s»', async (action, before, after) => {
  const assign = app(before, after, 12), answer = changeMap('bern', action);
  await vi.advanceTimersByTimeAsync(6000);
  expect((await answer).maps[0]).toEqual({ ...bern, ...after });
  expect(assign.mock.calls).toEqual([[`spidi-flight://map?action=${action}&id=bern`]]);
});
