import { describe, expect, it } from 'vitest';
import { AIRLINER, ATLAS, FLEET, HORNET, isBig, LIGHTNING, MRIYA, PC21, TIGER, TRAINER } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { leverFor, soundSpeed, thrust } from '../flight/model';
import { attitude } from '../math';
import { TaskBot } from '../tasks/bot';
import { topSpeed, TaskRun } from '../tasks/run';
import { createTasks, fits, taskWind } from '../tasks/tasks';
import { loadTestField } from '../terrain/testField';
import { runwayFor, usable } from '../terrain/runway';
import { CircuitBot } from './bot';
import { FlightSim } from './sim';

const { field } = loadTestField(), { runways } = field, tasks = createTasks(runways), on = (id: string) => runways.find((r) => r.spec.id === id)!;
const fleet = FLEET.map((s) => [s.id, s] as const);
const places = FLEET.flatMap((s) => runways.filter((r) => usable(r, s)).map((r) => [s.id, r.spec.id, s, r] as const));

describe('aircraft that need a long runway', () => {
  it('start in Emmen and Buochs only, the PC-21 where there is room', () => {
    for (const s of [AIRLINER, TIGER, HORNET, LIGHTNING, ATLAS]) expect(runways.filter((r) => usable(r, s)).map((r) => r.spec.id).sort()).toEqual(['buochs', 'emmen']);
    expect(runways.filter((r) => usable(r, MRIYA)).map((r) => r.spec.id)).toEqual(['emmen']);
    expect(runways.filter((r) => usable(r, PC21)).map((r) => r.spec.id).sort()).toEqual(['alpnach', 'buochs', 'emmen', 'kaegiswil']);
    expect(runwayFor(runways, 'buttwil', HORNET).spec.id).toBe('emmen');
    expect(runwayFor(runways, 'buttwil', TRAINER).spec.id).toBe('buttwil');
  });

  it.each(places)('%s takes off from %s, with both ways of flying, and pulls in the wheels', (_, _id, s, r) => {
    const easy = new FlightSim(s, 'easy', 'runway', field, r);
    for (let i = 0; i < 80 * 60; i++) easy.step({ ...NO_INPUT, gas: 1, pitch: 0.5 });
    expect([easy.state.crashed, easy.state.onGround, easy.state.gear]).toEqual([false, false, 0]);
    expect(easy.state.pos.y - field.heightAt(easy.state.pos.x, easy.state.pos.z)).toBeGreaterThan(100);
    const sim = new FlightSim(s, 'pilot', 'runway', field, r), bot = new CircuitBot(s, sim.env, r);
    let lift = Infinity;
    for (let i = 0; i < 90 * 60 && ['takeoff', 'climb'].includes(bot.phase); i++) {
      sim.fly(bot.step(sim.state));
      if (!sim.state.onGround && i > 60) lift = Math.min(lift, r.local(sim.state.pos.x, sim.state.pos.z).along + r.spec.length / 2);
    }
    expect([sim.state.crashed, bot.phase]).toEqual([false, 'crosswind']);
    expect(lift).toBeLessThan(r.spec.length * 0.6);
  });

  it.each(fleet)('%s: whole circuit in Emmen, on both sides', (_, s) => {
    for (const side of [1, -1] as const) {
      const r = on('emmen'), sim = new FlightSim(s, 'pilot', 'runway', field, r), bot = new CircuitBot(s, sim.env, r, side);
      for (let i = 0; i < 600 * 60 && bot.phase !== 'done' && !sim.state.crashed; i++) sim.fly(bot.step(sim.state));
      expect([sim.state.crashed, bot.phase, sim.state.gear]).toEqual([false, 'done', 1]);
      expect(r.contains(sim.state.pos.x, sim.state.pos.z)).toBe(true);
      expect(sim.state.touchdown).toBeLessThan(2);
    }
  });

  it.each(fleet)('%s: the bot solves all its tasks, and the landing aid helps', (_, s) => {
    for (const t of tasks.filter((t) => fits(t, s) && !t.tour)) for (const mode of t.modes) for (const aid of t.kind === 'landing' && mode === 'easy' ? [false, true] : [false]) {
      const r = on(t.runway), run = new TaskRun(t, new FlightSim(s, mode, t.start, field, r, taskWind(t, r))), bot = new TaskBot(run), what = `${t.id} ${mode} ${aid}`;
      while (!run.over && run.ticks < 300 * 60) {
        if (!aid) bot.step();
        else {
          run.sim.step({ ...NO_INPUT, gas: -1, guide: true });
          run.step();
        }
      }
      expect(run.failed, what).toBe(false);
      expect(run.missed, what).toBe(0);
      expect(run.result?.stars, what).toBeGreaterThanOrEqual(2);
    }
  }, 30000);

  it.each(fleet)('%s with «Einfach» and full power gets over the Pilatus', (_, s) => {
    for (const z of [2000, 6000, 10000]) {
      const sim = new FlightSim(s, 'easy', { x: -300, y: 900, z, heading: Math.PI }, field, on('emmen'));
      let low = Infinity;
      for (let i = 0; i < 150 * 60; i++) {
        sim.step({ ...NO_INPUT, gas: 1 });
        low = Math.min(low, sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z));
      }
      expect(low, `${z}`).toBeGreaterThan(5);
      expect(sim.state.pos.z).toBeGreaterThan(18000);
    }
  });

  it.each(fleet)('%s survives five minutes of wild sticks', (_, s) => {
    const sim = new FlightSim(s, 'easy', 'air', field, on('emmen'));
    for (let i = 0; i < 300 * 60; i++) {
      const k = Math.floor(i / 50);
      sim.step({ ...NO_INPUT, roll: Math.sin(k * 12.9898), pitch: Math.sin(k * 78.233) - 0.2, yaw: Math.sin(k * 37.719), gas: Math.sin(k * 3.7), boost: k % 5 === 0, brake: k % 11 === 0 });
      const { pos, vel, crashed } = sim.state;
      if (crashed || !Number.isFinite(pos.x + pos.y + vel.x) || pos.y < field.heightAt(pos.x, pos.z) - 1 || Math.hypot(vel.x, vel.y, vel.z) > (s.jet?.mach ? 560 : 340)) throw new Error(`${i} ${JSON.stringify(sim.state)}`);
    }
  });
});

describe('jet engines and wheels', () => {
  it('the afterburner is the last part of the lever', () => {
    expect(thrust(HORNET, 100, 0.9)).toBeCloseTo(HORNET.jet!.dry);
    expect(thrust(HORNET, 100, 1)).toBeCloseTo(HORNET.jet!.full);
    for (const p of [0.2, 0.7, 0.95]) expect(leverFor(HORNET, 100, thrust(HORNET, 100, p))).toBeCloseTo(p);
  });

  it('nobody gets faster than the terrain can be loaded', () => {
    for (const s of FLEET) for (const h of [500, 4000, 12000]) expect(topSpeed(s, h)).toBeLessThan(s.jet?.mach ? 540 : 310);
  });

  it('the F/A-18 and the F-35A reach the speeds of the real ones, but only with the afterburner', () => {
    const mach = (s: typeof HORNET, h: number) => topSpeed(s, h) / soundSpeed(h);
    for (const s of [HORNET, LIGHTNING]) {
      expect(topSpeed(s, 0) * 3.6).toBeGreaterThan(1260);
      expect(topSpeed(s, 0) * 3.6).toBeLessThan(1330);
      const dry = { ...s, jet: { ...s.jet!, full: s.jet!.dry } };
      expect(mach(dry, 1000)).toBeGreaterThan(0.9);
      expect(mach(dry, 1000)).toBeLessThan(1);
    }
    expect(topSpeed(HORNET, 12000) * 3.6).toBeGreaterThan(1870);
    expect(topSpeed(HORNET, 12000) * 3.6).toBeLessThan(1950);
    expect(mach(LIGHTNING, 12000)).toBeGreaterThan(1.56);
    expect(mach(LIGHTNING, 12000)).toBeLessThan(1.64);
    expect(mach(TIGER, 800)).toBeLessThan(1);
  });

  it('«Einfach» gets through the sound barrier in level flight, soon enough', () => {
    for (const s of [HORNET, LIGHTNING]) {
      const sim = new FlightSim(s, 'easy', { x: 0, y: 2500, z: -40000, heading: Math.PI }, field, on('emmen'));
      let t = 0;
      while (sim.info().mach < 1 && t < 120 * 60) (sim.step({ ...NO_INPUT, boost: true }), t++);
      expect(t / 60, s.id).toBeLessThan(75);
      expect(sim.state.pos.y).toBeGreaterThan(2300);
    }
  });

  it('«Pilot»: landing with the wheels in ends on the belly', () => {
    const r = on('emmen'), t = tasks.find((t) => t.id === 'land-emmen')!, sim = new FlightSim(PC21, 'pilot', t.start, field, r), bot = new CircuitBot(PC21, sim.env, r);
    bot.phase = 'final';
    for (let i = 0; i < 200 * 60 && !sim.state.crashed && (bot.phase as string) !== 'done'; i++) sim.fly({ ...bot.step(sim.state), gear: false });
    expect(sim.state.cause).toBe('gear');
  });

  it('on the ground the wheels stay out', () => {
    for (const s of FLEET.filter(isBig)) {
      const sim = new FlightSim(s, 'pilot', 'runway', field, runwayFor(runways, 'buochs', s)), { x, z } = sim.state.pos;
      for (let i = 0; i < 300; i++) sim.step({ ...NO_INPUT, gearUp: true, brake: true });
      expect([sim.state.gear, sim.state.crashed]).toEqual([1, false]);
      expect(Math.hypot(sim.state.pos.x - x, sim.state.pos.z - z)).toBeLessThan(1);
      expect(Math.abs(attitude(sim.state.q).bank)).toBeLessThan(0.03);
    }
  });
});
