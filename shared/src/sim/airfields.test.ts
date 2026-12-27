import { describe, expect, it } from 'vitest';
import { HELICOPTER, PLANES, TRAINER } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { loadTestField } from '../terrain/testField';
import { runwayFor } from '../terrain/runway';
import { CircuitBot } from './bot';
import { FlightSim } from './sim';

const { field } = loadTestField(), { runways } = field, hard = runways.filter((r) => !r.pad), pads = runways.filter((r) => r.pad);

// landing on each of them: the tasks «land-…» in tasks.test.ts
describe('every airfield', () => {
  it('there are eight for planes and three for helicopters', () => {
    expect([hard.length, pads.length]).toEqual([8, 3]);
    expect(runwayFor(runways, 'erstfeld', TRAINER).spec.id).toBe('buttwil');
    expect(runwayFor(runways, 'erstfeld', HELICOPTER).spec.id).toBe('erstfeld');
  });

  it.each(hard.map((r) => [r.spec.id, r] as const))('«Einfach» takes off from %s and gets away from the mountains', (_, r) => {
    for (const s of PLANES) {
      const sim = new FlightSim(s, 'easy', 'runway', field, r);
      for (let i = 0; i < 100 * 60; i++) sim.step({ ...NO_INPUT, gas: 1, pitch: 0.5 });
      expect(sim.state.crashed, s.id).toBe(false);
      expect(sim.state.onGround, s.id).toBe(false);
      expect(sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z), s.id).toBeGreaterThan(50);
    }
  });

  it.each(hard.map((r) => [r.spec.id, r] as const))('«Pilot» takes off from %s', (_, r) => {
    for (const s of PLANES) {
      const sim = new FlightSim(s, 'pilot', 'runway', field, r), bot = new CircuitBot(s, sim.env, r);
      for (let i = 0; i < 120 * 60 && (bot.phase === 'takeoff' || bot.phase === 'climb'); i++) sim.fly(bot.step(sim.state));
      expect([sim.state.crashed, bot.phase], s.id).toEqual([false, 'crosswind']);
      expect(sim.state.pos.y - r.surface(0), s.id).toBeGreaterThan(40);
    }
  });

  it.each(pads.map((r) => [r.spec.id, r] as const))('the helicopter goes up from %s and comes down again', (_, r) => {
    const sim = new FlightSim(HELICOPTER, 'easy', 'runway', field, r), { state } = sim;
    expect(Math.hypot(state.pos.x - r.spec.x, state.pos.z - r.spec.z)).toBeLessThan(3);
    for (let i = 0; i < 8 * 60; i++) sim.step({ ...NO_INPUT, gas: 1 });
    expect(sim.state.onGround).toBe(false);
    for (let i = 0; i < 40 * 60 && !sim.state.onGround; i++) sim.step({ ...NO_INPUT, gas: -1 });
    expect(sim.state.crashed).toBe(false);
    expect(sim.state.onGround).toBe(true);
    expect(r.contains(sim.state.pos.x, sim.state.pos.z, 5)).toBe(true);
  });

  it('planes stand still on every runway', () => {
    for (const r of hard) {
      const sim = new FlightSim(TRAINER, 'pilot', 'runway', field, r), { x, z } = sim.state.pos;
      for (let i = 0; i < 240; i++) sim.step({ ...NO_INPUT, brake: true });
      expect(Math.hypot(sim.state.pos.x - x, sim.state.pos.z - z), r.spec.id).toBeLessThan(1);
    }
  });
});
