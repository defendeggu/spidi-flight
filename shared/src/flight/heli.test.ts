import { describe, expect, it } from 'vitest';
import { HELICOPTER } from '../aircraft/index';
import { attitude, vec3 } from '../math';
import { FlightSim } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { NO_INPUT } from './assist';
import { ROPE } from './heli';

const { field } = loadTestField(), at = { x: 3336, y: 900, z: -14724, heading: 1 };
const fly = (mode: 'easy' | 'pilot', place: typeof at | 'runway' = at, wind = vec3()) => new FlightSim(HELICOPTER, mode, place, field, field.runways[0], wind);
const run = (sim: FlightSim, seconds: number, input = {}) => { for (let i = 0; i < seconds * 60; i++) sim.step({ ...NO_INPUT, ...input }); return sim.state; };

describe('helicopter', () => {
  it('«Einfach»: stands still in the air without hands, also in the wind', () => {
    for (const wind of [vec3(), vec3(6, 0, 2)]) {
      const st = run(fly('easy', at, wind), 30);
      expect(Math.hypot(st.pos.x - at.x, st.pos.z - at.z)).toBeLessThan(15);
      expect(Math.abs(st.pos.y - at.y)).toBeLessThan(3);
      expect(Math.hypot(st.vel.x, st.vel.z)).toBeLessThan(0.6);
    }
  });

  it('«Einfach»: flies ahead at its speed, holds the height and stops with the brake', () => {
    const sim = fly('easy', { ...at, y: 1300 }), st = run(sim, 25, { pitch: 1 });
    expect(Math.hypot(st.vel.x, st.vel.z)).toBeGreaterThan(55);
    expect(Math.abs(st.pos.y - 1300)).toBeLessThan(8);
    expect(Math.hypot(run(sim, 14, { brake: true }).vel.x, sim.state.vel.z)).toBeLessThan(1.5);
  });

  it('«Einfach»: turns on the spot, lands softly and takes off again', () => {
    const sim = fly('easy'), h = attitude(sim.state.q).heading;
    run(sim, 1, { roll: 1 });
    expect(Math.abs(attitude(sim.state.q).heading - h)).toBeGreaterThan(0.4);
    run(sim, 60, { gas: -1 });
    expect(sim.state.onGround).toBe(true);
    expect(sim.state.touchdown).toBeLessThan(1.5);
    const y = sim.state.pos.y;
    expect(run(sim, 5, { gas: 1 }).pos.y).toBeGreaterThan(y + 25);
  });

  it('«Einfach»: climbs over the Pilatus instead of flying into it', () => {
    const sim = fly('easy', { x: 1200, y: 1300, z: 14500, heading: Math.PI + 0.5 });
    let low = Infinity;
    for (let i = 0; i < 90 * 60; i++) {
      sim.step({ ...NO_INPUT, pitch: 1 });
      low = Math.min(low, sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z));
    }
    expect(low).toBeGreaterThan(3);
  });

  it('«Pilot»: levels off without hands but drifts on, and can crash', () => {
    const sim = fly('pilot');
    run(sim, 6, { pitch: -0.5 });
    const st = run(sim, 2);
    expect(Math.abs(attitude(st.q).pitch)).toBeLessThan(0.05);
    expect(Math.hypot(st.vel.x, st.vel.z)).toBeGreaterThan(12);
    const down = fly('pilot');
    run(down, 60, { gas: -1 });
    expect(down.state.crashed).toBe(true);
  });

  it('«Einfach»: settles by itself once it is right above the ground', () => {
    const st = run(fly('easy', { ...at, y: field.heightAt(at.x, at.z) + 1.7 + 1.2 }), 8);
    expect(st.onGround).toBe(true);
    expect(st.touchdown).toBeLessThan(1);
  });

  it('starts and stands on the runway', () => {
    for (const mode of ['easy', 'pilot'] as const) {
      const st = run(fly(mode, 'runway'), 3);
      expect(st.onGround && !st.crashed).toBe(true);
      expect(Math.hypot(st.vel.x, st.vel.z)).toBeLessThan(0.1);
    }
  });

  it('winch: down while held, never into the ground, up again', () => {
    const sim = fly('easy', { ...at, y: field.heightAt(at.x, at.z) + 25 });
    expect(run(sim, 8, { boost: true }).flaps * ROPE).toBeCloseTo(sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z) - 0.8, 1);
    expect(run(sim, 5).flaps).toBe(0);
  });
});
