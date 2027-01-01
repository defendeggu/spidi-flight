import { describe, expect, it } from 'vitest';
import { AIRCRAFT, TRAINER } from '../aircraft/index';
import { attitude, DEG, rotate, vec3 } from '../math';
import { FlightSim } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { aerobatic } from './aerobatics';
import { NO_INPUT, type PlayerInput } from './assist';
import { TUNING } from './tuning';

const { field, runway } = loadTestField();
const high = { x: -3650, y: 1500, z: -12000, heading: 2.75 }, able = AIRCRAFT.filter(aerobatic);
const above = (sim: FlightSim) => sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z);

describe('figures with «Einfach»', () => {
  it('are for everything but the helicopter and the heavy ones', () => {
    expect(AIRCRAFT.filter((s) => !aerobatic(s)).map((s) => s.id).sort()).toEqual(['a400m', 'airliner', 'an225', 'helicopter']);
  });

  it.each(able.flatMap((s) => (['loop', 'left', 'right'] as const).map((k) => [s.id, k, s] as const)))('%s: %s once round, then level again', (_, kind, s) => {
    const sim = new FlightSim(s, 'easy', high, field, runway);
    for (let i = 0; i < 120; i++) sim.step(NO_INPUT);
    const heading = attitude(sim.state.q).heading;
    expect(sim.begin(kind)).toBe(true);
    let upside = 1, low = Infinity, ticks = 0;
    for (; sim.figure && ticks < 60 * 60; ticks++) {
      sim.step(NO_INPUT);
      upside = Math.min(upside, rotate(sim.state.q, vec3(0, 1, 0)).y);
      low = Math.min(low, above(sim));
    }
    expect(sim.figure).toBeNull();
    expect(upside).toBeLessThan(-0.9);
    for (let i = 0; i < 600; i++) {
      sim.step(NO_INPUT);
      low = Math.min(low, above(sim));
    }
    const a = attitude(sim.state.q);
    expect(low).toBeGreaterThan(400);
    expect(Math.abs(a.bank)).toBeLessThan(3 * DEG);
    expect(Math.abs(a.pitch)).toBeLessThan(15 * DEG);
    expect(Math.cos(a.heading - heading)).toBeGreaterThan(0.95);
  });

  it('need 800 m of air below and no pilot', () => {
    const ground = field.heightAt(high.x, high.z), at = (h: number, mode: 'easy' | 'pilot' = 'easy') => new FlightSim(TRAINER, mode, { ...high, y: ground + h }, field, runway).begin('loop');
    expect(at(TUNING.figureHeight - 20)).toBe(false);
    expect(at(TUNING.figureHeight + 20)).toBe(true);
    expect(at(TUNING.figureHeight + 20, 'pilot')).toBe(false);
    expect(new FlightSim(TRAINER, 'easy', 'runway', field, runway).begin('loop')).toBe(false);
  });

  it.each(able.map((s) => [s.id, s] as const))('%s survives ten minutes of figures and wild sticks', (_, s) => {
    const sim = new FlightSim(s, 'easy', high, field, runway);
    let seed = 7, input: PlayerInput = NO_INPUT, flown = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 36_000; i++) {
      // rather upwards, so that there is room for figures
      if (i % 60 === 0) input = { ...NO_INPUT, roll: rnd() * 2 - 1, pitch: rnd() * 2 - 0.6, gas: rnd() * 2 - 0.6, boost: rnd() < 0.3 };
      if (i % 200 === 0 && sim.begin((['loop', 'left', 'right'] as const)[Math.floor(rnd() * 3)])) flown++;
      sim.step(input);
      if (sim.state.crashed || !Number.isFinite(sim.state.pos.y + sim.state.q.w) || above(sim) < 0) throw new Error(`Tick ${i}: ${JSON.stringify(sim.state)}`);
    }
    if (!s.glider) expect(flown).toBeGreaterThan(5);
  });
});
