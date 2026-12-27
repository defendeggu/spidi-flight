import { describe, expect, it } from 'vitest';
import { PORTER, RACER, TRAINER } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { vec3 } from '../math';
import { packInput, unpackInput } from '../sim/input';
import { FlightSim } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { DropRun, JUMP_MIN, jumpPoints, landingPlace } from './drop';
import { aircraftFor, createTasks } from './tasks';

const { field, runway } = loadTestField(), tasks = createTasks(field.runways);

describe('parachutists', () => {
  it('land where it was foretold, with and without wind', () => {
    for (const wind of [vec3(), vec3(5, 0, -3)]) {
      const p = runway.world(0, -50), sim = new FlightSim(PORTER, 'easy', { x: p.x, y: 1600, z: p.z, heading: 1 }, field, runway), run = new DropRun(null, 1), st = sim.state, want = landingPlace(st, field, wind);
      expect(run.step(st, true, field, wind)).toBe('jump');
      let n = 0, fast = 0;
      while (!run.done && n++ < 200 * 60) {
        run.step(st, false, field, wind);
        fast = Math.max(fast, -run.jumpers[0].vel.y);
      }
      const [j] = run.jumpers;
      expect(Math.hypot(j.pos.x - want.x, j.pos.z - want.z)).toBeLessThan(12);
      expect(fast).toBeGreaterThan(40);
      expect(fast).toBeLessThan(53);
      expect(n / 60).toBeLessThan(80);
    }
  });

  it('one after the other, and nobody from too low', () => {
    const at = (up: number) => new FlightSim(PORTER, 'easy', { x: 3380, y: field.heightAt(3380, -14740) + up, z: -14740, heading: 1 }, field, runway).state, run = new DropRun(null, 5);
    expect(run.step(at(JUMP_MIN - 20), true, field, vec3())).toBe('low');
    expect(run.step(at(JUMP_MIN - 20), true, field, vec3())).toBeNull();
    for (let i = 0; i < 90; i++) run.step(at(900), true, field, vec3());
    expect(run.jumpers.length).toBe(3);
    expect(run.left).toBe(2);
  });

  it('counts the distance', () => {
    expect([jumpPoints(0), jumpPoints(20), jumpPoints(120), jumpPoints(500)]).toEqual([1, 1, 0.5, 0]);
  });

  it('the button survives the replay, and so does the lever of the wheels', () => {
    const i = { ...NO_INPUT, drop: true, gearUp: true };
    expect(unpackInput(packInput(i))).toMatchObject({ drop: true, gearUp: true });
    expect(packInput(i)).toBeGreaterThan(0);
    expect(unpackInput(packInput(NO_INPUT)).drop).toBeUndefined();
  });

  it('the task brings an aircraft that can do it', () => {
    const drop = tasks.find((t) => t.id === 'drop-buttwil')!, race = tasks.find((t) => t.pylons)!;
    expect([aircraftFor(drop, 'trainer'), aircraftFor(drop, 'a400m').id, aircraftFor(race, 'trainer'), aircraftFor(race, 'aerobat').id]).toEqual([PORTER, 'a400m', RACER, 'aerobat']);
    expect(aircraftFor(null, 'trainer')).toBe(TRAINER);
  });
});
