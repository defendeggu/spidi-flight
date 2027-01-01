import { afterEach, expect, it, vi } from 'vitest';

const badge = { id: 'winter', icon: '❄️', title: 'Winter', level: 1 };
const answer = { on: true, looks: {}, players: [{ id: '1', name: 'Anna', color: '', profiles: ['aaaaaaaa'], items: [], open: [], badges: [badge], emblem: badge }, { id: '2', name: 'Ben', color: '', profiles: ['bbbbbbbb'], items: [], open: [] }] };
async function load(link: boolean) {
  vi.resetModules();
  const store = new Map<string, string>(), fetched = vi.fn(async () => Response.json(answer));
  vi.stubGlobal('__SPIDI_LINK__', link);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('fetch', fetched);
  const badges = await import('./badges');
  return { ...badges, fetched, changed: await badges.refreshBadges() };
}
afterEach(() => vi.unstubAllGlobals());

it('shows badges and announces each one once', async () => {
  const x = await load(true), people = [{ id: 'aaaaaaaa', name: 'Anna' }, { id: 'bbbbbbbb', name: 'Ben' }];
  expect(x.changed).toBe(true);
  expect(await x.refreshBadges()).toBe(false);
  expect([x.emblemOf('aaaaaaaa'), x.emblemOf('bbbbbbbb'), x.emblemOf(null)]).toEqual(['❄️', undefined, undefined]);
  expect(String(x.badgeRow('aaaaaaaa'))).toContain('❄️ Winter');
  expect(x.badgeRow('bbbbbbbb')).toBe('');
  expect(x.newBadges(people)).toEqual(['❄️ Anna hat den Badge «Winter» in Bronze.']);
  expect(x.newBadges(people)).toEqual([]);
});

it('does nothing at all in the apps', async () => {
  const x = await load(false);
  expect(x.fetched).not.toHaveBeenCalled();
  expect([x.changed, x.emblemOf('aaaaaaaa'), x.badgeRow('aaaaaaaa'), x.newBadges([{ id: 'aaaaaaaa', name: 'Anna' }])]).toEqual([false, undefined, '', []]);
});
