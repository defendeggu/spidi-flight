import { describe, expect, it } from 'vitest';
import { loadTestField } from './terrain/testField';
import { BADGES, badgesOf, CENTRAL, emptyLog, hubFacts, LIVERIES, mergeLogs, parseProfile } from './profile';

const id = 'abcdef0123456789';
describe('profiles', () => {
  it('keep what is valid and drop the rest', () => {
    const p = parseProfile({ id, name: '  Mia <b> ', livery: 1, log: { seconds: 90, landings: 2.7, places: ['buttwil', 'buttwil', 5, '../x'], stars: { 'lake:easy': 3, 'lake:gott': 3, 'ridge:easy': 9 }, points: 400, races: -3 } })!;
    expect(p).toEqual({ id, name: 'Mia b', livery: 1, log: { seconds: 90, landings: 2, outside: 0, places: ['buttwil'], stars: { 'lake:easy': 3 }, points: 100, races: 0 } });
    for (const v of [null, 5, {}, { id: 'x', name: 'Mia' }, { id, name: '' }]) expect(parseProfile(v)).toBeNull();
  });

  it('locked liveries go back to the first one until there are enough badges', () => {
    const gold = LIVERIES.length - 1;
    expect(parseProfile({ id, name: 'Mia', livery: gold })!.livery).toBe(0);
    const stars = Object.fromEntries(['straight', 'turns', 'climb', 'rings', 'takeoff', 'approach', 'landing', 'crosswind', 'lake', 'ridge', 'tower', 'rescue-hike', 'rescue-wood', 'rescue-esel', 'rescue-ridge', 'rescue-alps', 'soar-ridge', 'pylons', 'drop-buttwil', 'drop-emmen', 'refuel', 'tour-luzern', 'tour-seetal', 'tour-berge'].map((t) => [`${t}:pilot`, 3]));
    const log = { seconds: 4000, landings: 12, outside: 0, places: ['buttwil', 'beromuenster', 'triengen', 'emmen', 'buochs', 'alpnach', 'kaegiswil', 'wangen'], stars, points: 95, races: 5 };
    expect(badgesOf(log)).toHaveLength(BADGES.length);
    expect(parseProfile({ id, name: 'Mia', livery: gold, log })!.livery).toBe(gold);
    expect(badgesOf(emptyLog())).toHaveLength(0);
    expect(Math.max(...LIVERIES.map((l) => l.need))).toBeLessThanOrEqual(BADGES.length);
  });

  it('two devices: the better of both', () => {
    const a = { ...emptyLog(), seconds: 100, places: ['buttwil'], stars: { 'lake:easy': 1 } }, b = { ...emptyLog(), landings: 3, outside: 2, places: ['beromuenster'], stars: { 'lake:easy': 2, 'ridge:easy': 1 } };
    expect(mergeLogs(a, b)).toEqual({ seconds: 100, landings: 3, outside: 2, places: ['buttwil', 'beromuenster'], stars: { 'lake:easy': 2, 'ridge:easy': 1 }, points: 0, races: 0 });
  });
});

it('reports whole figures to the Spidi Hub, counting tasks once', () => {
  const log = { ...emptyLog(), seconds: 12.7, landings: 3, places: ['buttwil', 'emmen'], stars: { 'rescue-hike:easy': 1, 'rescue-hike:pilot': 2, 'crosswind:pilot': 1 } };
  expect(hubFacts(log)).toEqual({ landings: 3, places: 2, races: 0, seconds: 12, badges: 3, rescues: 1, tours: 0, crosswind: 1 });
});

it('«Innerschweizer» counts only the airfields of the basic map', () => {
  expect([...CENTRAL].sort()).toEqual(loadTestField(0).field.runways.map((r) => r.spec.id).sort());
  const has = (places: string[]) => badgesOf({ ...emptyLog(), places }).some((b) => b.id === 'region');
  expect(has([...CENTRAL].slice(0, 8))).toBe(true);
  expect(has([...[...CENTRAL].slice(0, 7), 'belp', 'thun', 'grenchen'])).toBe(false);
});
