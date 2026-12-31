import { emptyLog, type Profile } from '@spidi-flight/shared';
import { describe, expect, it } from 'vitest';
import { parseStored, reconcile } from './profiles';

const id = (c: string) => c.repeat(24);
const profile = (c: string, name: string, seconds = 0): Profile => ({ id: id(c), name, livery: 0, log: { ...emptyLog(), seconds } });

describe('profiles of a device', () => {
  it('reads what it has written, and nothing else', () => {
    const data = { active: id('a'), list: [{ profile: profile('a', 'Anna', 60), shared: true }] };
    expect(parseStored(JSON.stringify(data))).toEqual(data);
    for (const raw of [null, '', '{', 'null', '[]', '{"list":[null,{},{"profile":{"id":"x"}}],"active":"x"}']) expect(parseStored(raw)).toEqual({ active: null, list: [] });
  });

  it('new here goes to the server, new there comes here', () => {
    const { list, send } = reconcile([{ profile: profile('a', 'Anna'), shared: false }], [profile('b', 'Ben')]);
    expect(list.map((x) => x.profile.name)).toEqual(['Anna', 'Ben']);
    expect(send.map((p) => p.name)).toEqual(['Anna']);
  });

  it('deleted on another device: gone here too', () => {
    expect(reconcile([{ profile: profile('a', 'Anna'), shared: true }], [])).toEqual({ list: [], send: [] });
  });

  it('the longer logbook counts on both sides', () => {
    const ahead = reconcile([{ profile: profile('a', 'Anna', 90), shared: true }], [profile('a', 'Anna', 60)]);
    expect(ahead.list[0].profile.log.seconds).toBe(90);
    expect(ahead.send).toHaveLength(1);
    const behind = reconcile([{ profile: profile('a', 'Anna', 30), shared: true }], [profile('a', 'Anna', 60)]);
    expect(behind.list[0].profile.log.seconds).toBe(60);
    expect(behind.send).toHaveLength(0);
  });

  it('a flight that began before the server answered keeps its logbook', () => {
    const own = profile('a', 'Anna', 30), { log } = own, { list } = reconcile([{ profile: own, shared: true }], [profile('a', 'Anna', 60)]);
    log.landings++;
    expect(list[0].profile.log).toMatchObject({ seconds: 60, landings: 1 });
  });
});
