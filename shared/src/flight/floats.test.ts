import { describe, expect, it } from 'vitest';
import { BEAVER, PORTER } from '../aircraft/index';
import { attitude } from '../math';
import { FlightSim, type FlightMode, type StartPlace } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { NO_INPUT, type PlayerInput } from './assist';
import { floatHeight } from './model';

const { field, runway } = loadTestField(), LAKE = 449;
const make = (mode: FlightMode, place: StartPlace, s = BEAVER) => new FlightSim(s, mode, place, field, runway);
const run = (sim: FlightSim, seconds: number, input: Partial<PlayerInput>) => { for (let i = 0; i < seconds * 60; i++) sim.step({ ...NO_INPUT, ...input }); };
const speed = (sim: FlightSim) => Math.hypot(sim.state.vel.x, sim.state.vel.z);
/** low over the lake, along it */
const low = (up: number) => ({ x: -3670, y: LAKE + up, z: -19212, heading: 2.918 });

describe('seaplane', () => {
  it('floats at rest: level, dry and at the same place', () => {
    const sim = make('pilot', 'water'), at = { ...sim.state.pos };
    run(sim, 30, { gearUp: true });
    const { pos, q, crashed, onGround, gear } = sim.state, a = attitude(q);
    expect([crashed, onGround, gear]).toEqual([false, true, 0]);
    expect(Math.abs(pos.y - field.heightAt(pos.x, pos.z) - floatHeight(BEAVER))).toBeLessThan(0.08);
    expect(Math.hypot(pos.x - at.x, pos.z - at.z)).toBeLessThan(1);
    expect(Math.abs(a.pitch)).toBeLessThan(0.05);
    expect(Math.abs(a.bank)).toBeLessThan(0.01);
  });

  it.each(['easy', 'pilot'] as const)('%s: takes off from the lake, lands on it again and stops', (mode) => {
    const sim = make(mode, 'water');
    let t = 0;
    while (sim.state.airTicks < 60 && t++ < 60 * 60) sim.step({ ...NO_INPUT, gas: 1, gearUp: true, pitch: mode === 'pilot' && speed(sim) > 33 ? 0.35 : 0 });
    expect(sim.state.crashed).toBe(false);
    expect(t / 60).toBeGreaterThan(8);
    expect(t / 60).toBeLessThan(45);
    const back = make(mode, low(40));
    if (mode === 'easy') run(back, 60, { gas: -1, pitch: -0.5 });
    else {
      // glides down with little power and raises the nose close to the water
      for (let i = 0; i < 90 * 60 && !back.state.crashed; i++) {
        const { pos, vel, q } = back.state, h = pos.y - LAKE - 2.1, want = back.state.onGround ? 0 : Math.max(-0.05, -Math.max(0.4, h * 0.2) / 35), path = vel.y / Math.max(10, speed(back));
        back.step({ ...NO_INPUT, gearUp: true, gas: back.state.onGround ? -1 : (38 - speed(back)) * 0.3 - (back.throttle - 0.4), roll: -attitude(q).bank * 2, pitch: Math.max(-0.3, Math.min(0.5, (want - path) * 4)), brake: back.state.onGround });
      }
    }
    expect([back.state.crashed, back.state.onGround, back.state.gear], back.state.cause).toEqual([false, true, 0]);
    expect(field.isWater(back.state.pos.x, back.state.pos.z)).toBe(true);
    expect(speed(back)).toBeLessThan(2);
  });

  it('«Einfach» puts the wheels out for a runway and in over the lake', () => {
    const p = runway.world(-1500), sim = make('easy', { x: p.x, y: runway.surface(0) + 110, z: p.z, heading: runway.spec.heading });
    run(sim, 70, { gas: -1, guide: true });
    expect([sim.state.gear, sim.state.onGround, runway.contains(sim.state.pos.x, sim.state.pos.z)]).toEqual([1, true, true]);
    run(sim, 1, { gas: -1 });
    expect(speed(sim)).toBeLessThan(1);
  });

  it('«Pilot»: wheels out on the water, wheels in on the runway, or no floats at all end the flight', () => {
    const down = (s: typeof BEAVER, place: StartPlace, input: Partial<PlayerInput>) => {
      const sim = make('pilot', place, s);
      for (let i = 0; i < 40 * 60 && !sim.state.crashed; i++) sim.step({ ...NO_INPUT, gas: -1, pitch: sim.state.vel.y < -1.2 ? 0.12 : 0, ...input });
      return sim.state.cause;
    };
    expect(down(BEAVER, low(12), {})).toBe('wheels');
    expect(down(PORTER, low(12), {})).toBe('water');
    const p = runway.world(-380);
    expect(down(BEAVER, { x: p.x, y: runway.surface(-380) + 5, z: p.z, heading: runway.spec.heading }, { gearUp: true })).toBe('gear');
  });
});
