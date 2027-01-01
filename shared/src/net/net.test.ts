import { describe, expect, it } from 'vitest';
import { quatFromAttitude, vec3 } from '../math';
import { NET, packState, parseClientMsg, parseState, unpackState } from '../protocol';
import { RemoteAircraft } from './remote';

const state = (x: number, vx = 50, o = {}) => ({ pos: vec3(x, 800, -5000), vel: vec3(vx, 0, 0), q: quatFromAttitude(Math.PI / 2), rate: vec3(), flaps: 0.5, power: 1, onGround: false, crashed: false, touchdown: -1, airTicks: 9, ...o });
const parse = (v: unknown) => parseClientMsg(JSON.stringify(v), ['lake']);

describe('protocol', () => {
  it('a state survives the wire', () => {
    const row = packState(state(12.345), 0.7, 99), s = unpackState(parseState(JSON.parse(JSON.stringify(row)))!);
    expect(s).toMatchObject({ tick: 99, throttle: 0.7, flaps: 0.5, onGround: false, crashed: false });
    expect(s.pos.x).toBeCloseTo(12.35, 5);
    expect(JSON.stringify(row).length).toBeLessThan(120);
  });

  it('refuses states with wrong numbers', () => {
    const row = packState(state(0), 1, 5), put = (i: number, v: unknown) => parseState(row.map((x, k) => (k === i ? v : x)));
    for (const bad of [put(0, 0), put(0, 1.5), put(1, null), put(1, 1e9), put(7, 3), put(11, 2), put(13, 9), row.slice(1), [...row, 1], null, 'x']) expect(Array.isArray(bad) && bad !== row && bad.length === 14).toBe(false);
  });

  it('reads only what follows the protocol', () => {
    const p = { name: 'Mia', aircraft: 'piper', mode: 'easy', livery: 99 };
    expect(parse({ type: 'join', room: null, players: [p] })).toEqual({ type: 'join', room: null, players: [{ ...p, livery: 0 }] });
    const joined = (emblem: unknown) => (parse({ type: 'join', room: null, players: [{ ...p, emblem }] }) as { players: { emblem?: string }[] }).players[0].emblem;
    expect([joined('👨‍👩‍👧'), joined('Chef'), joined('<b>'), joined(5)]).toEqual(['👨‍👩‍👧', undefined, undefined, undefined]);
    expect(parse({ type: 'settings', settings: { course: 'lake' } })).not.toBeNull();
    expect(parse({ type: 'settings', settings: { course: '' } })).not.toBeNull();
    for (const bad of [
      { type: 'join', room: 'a b', players: [p] }, { type: 'join', room: null, players: [] }, { type: 'join', room: null, players: [p, p, p] }, { type: 'join', room: null, players: [{ ...p, aircraft: 'ufo' }] },
      { type: 'join', room: null, players: [{ ...p, mode: 1 }] }, { type: 'settings', settings: { course: 'mond' } }, { type: 'settings' }, { type: 'state', k: 2, row: packState(state(0), 1, 5) }, { type: 'state', k: 0, row: [1] },
      { type: 'ready', ready: 1 }, { type: 'ping', t: 'x' }, { type: 'hack' }, null, 5, [],
    ]) expect(parse(bad), JSON.stringify(bad)).toBeNull();
    expect(parseClientMsg('{', [])).toBeNull();
  });
});

describe('aircraft of the others', () => {
  const late = (NET.delayMs / 1000) * 60;
  it('moves smoothly between the states, a little in the past', () => {
    const r = new RemoteAircraft();
    expect(r.at(0)).toBeNull();
    for (let t = 3; t <= 60; t += 3) r.push(unpackState(packState(state((t / 60) * 50), 1, t)));
    for (let t = 20; t < 60; t += 0.7) expect(r.at(t)!.pos.x).toBeCloseTo(((t - late) / 60) * 50, 1);
  });

  it('flies on for a moment without news, then waits; old news do not count', () => {
    const r = new RemoteAircraft();
    r.push(unpackState(packState(state(100), 1, 60)));
    r.push(unpackState(packState(state(0), 1, 30)));
    expect(r.at(60 + late + 12)!.pos.x).toBeCloseTo(110, 1);
    expect(r.at(60 + late + 600)!.pos.x).toBeCloseTo(120, 1);
  });

  it('does not fly through a jump', () => {
    const r = new RemoteAircraft();
    r.push(unpackState(packState(state(0), 1, 60)));
    r.push(unpackState(packState(state(5000), 1, 63)));
    for (let t = 60; t < 63; t += 0.25) expect([0, 5000]).toContain(r.at(t + late)!.pos.x);
  });
});
