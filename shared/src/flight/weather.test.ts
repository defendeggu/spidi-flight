import { describe, expect, it } from 'vitest';
import { GLIDER } from '../aircraft/index';
import { NO_INPUT } from './assist';
import { airAt, AIR, weatherById, WEATHERS } from './weather';
import { airData } from './model';
import { FlightSim } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { vec3 } from '../math';

const { field } = loadTestField(), wind = weatherById('northwest').wind;

describe('air over the mountains', () => {
  it('rises in front of the Pilatus, sinks behind it, fades with the height', () => {
    const at = (z: number, up: number) => airAt(field, wind, vec3(-400, field.heightAt(-400, z) + up, z)).y;
    const north = Array.from({ length: 8 }, (_, i) => at(16500 + i * 100, 120));
    expect(Math.max(...north)).toBeGreaterThan(2);
    expect(Math.min(...Array.from({ length: 10 }, (_, i) => at(17500 + i * 100, 120)))).toBeLessThan(-0.5);
    const k = north.indexOf(Math.max(...north));
    expect(at(16500 + k * 100, 1000)).toBeLessThan(north[k] / 3);
  });
  it('calm weather changes nothing', () => {
    const calm = WEATHERS[0].wind;
    expect(airAt(field, calm, vec3(0, 900, 0))).toBe(calm);
  });
  it('stays within its limits, also over water and at the ground', () => {
    for (const w of WEATHERS) for (let i = 0; i < 400; i++) {
      const x = -4000 + (i % 20) * 700, z = -20000 + Math.floor(i / 20) * 2000, a = airAt(field, w.wind, vec3(x, field.heightAt(x, z) + (i % 7) * 60, z));
      expect(a.y).toBeGreaterThanOrEqual(-AIR.down);
      expect(a.y).toBeLessThanOrEqual(AIR.up);
    }
  });
});

describe('glider', () => {
  const runway = field.runways[0];
  it('glides at least 25 m far per metre in calm air', () => {
    const sim = new FlightSim(GLIDER, 'easy', { x: 0, y: 1500, z: -8000, heading: 0 }, field, runway);
    for (let t = 0; t < 60 * 20; t++) sim.step(NO_INPUT);
    const a = { ...sim.state.pos };
    for (let t = 0; t < 60 * 60; t++) sim.step(NO_INPUT);
    const b = sim.state.pos, ratio = Math.hypot(b.x - a.x, b.z - a.z) / (a.y - b.y);
    expect(ratio).toBeGreaterThan(25);
    expect(ratio).toBeLessThan(45);
  });
  it('is towed up, lets go at the top and lands again without an engine', () => {
    const sim = new FlightSim(GLIDER, 'easy', 'runway', field, runway);
    for (let t = 0; t < 60 * 5; t++) sim.step(NO_INPUT);
    expect(sim.state.onGround).toBe(true);
    let t = 0;
    while (sim.state.tow && t++ < 60 * 200) sim.step({ ...NO_INPUT, gas: 1 });
    expect(t / 60).toBeLessThan(140);
    expect(sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z)).toBeGreaterThan(480);
    for (let i = 0; i < 60 * 600 && !sim.state.onGround; i++) sim.step({ ...NO_INPUT, gas: i > 1800 ? -1 : 0 });
    expect(sim.state.onGround).toBe(true);
    expect(sim.state.crashed).toBe(false);
  });
  it('the brake lets go of the rope', () => {
    const sim = new FlightSim(GLIDER, 'pilot', { x: 0, y: 1000, z: -8000, heading: 0 }, field, runway);
    sim.state.tow = true;
    sim.step({ ...NO_INPUT, brake: true });
    expect(sim.state.tow).toBe(false);
  });
  it('never stalls with «Einfach», whatever the stick does', () => {
    for (const pitch of [1, -1]) {
      const sim = new FlightSim(GLIDER, 'easy', { x: 0, y: 1700, z: -8000, heading: 0 }, field, runway);
      for (let t = 0; t < 60 * 40; t++) {
        sim.step({ ...NO_INPUT, pitch, roll: Math.sin(t / 200) });
        expect(sim.info().warning, `${pitch} ${t}`).toBe(false);
        expect(airData(sim.state, sim.env.wind).speed).toBeLessThan(75);
      }
    }
  });
});
