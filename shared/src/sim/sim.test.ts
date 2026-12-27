import { describe, expect, it } from 'vitest';
import { PLANES, TRAINER } from '../aircraft/index';
import { NO_INPUT, type PlayerInput } from '../flight/assist';
import { DT, stepFlight } from '../flight/model';
import { attitude, DEG, quatFromAttitude, vec3 } from '../math';
import { LAND, TOWER } from '../terrain/landuse';
import { loadTestField } from '../terrain/testField';
import { CircuitBot } from './bot';
import { FlightSim, startState } from './sim';

const { index, field, runway } = loadTestField();
const planes = PLANES.map((a) => [a.id, a] as const);

/** seeded random numbers */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('on the ground', () => {
  it.each(planes)('%s stands still on the runway', (_, s) => {
    const sim = new FlightSim(s, 'pilot', 'runway', field, runway), p = { ...sim.state.pos };
    for (let i = 0; i < 300; i++) sim.step({ ...NO_INPUT, brake: true });
    expect(sim.state.crashed).toBe(false);
    expect(sim.state.onGround).toBe(true);
    expect(Math.hypot(sim.state.pos.x - p.x, sim.state.pos.y - p.y, sim.state.pos.z - p.z)).toBeLessThan(1.5);
  });
});

describe('«Einfach»', () => {
  it.each(planes)('%s survives 10 minutes of random sticks', (_, s) => {
    for (const seed of [1, 2]) {
      const sim = new FlightSim(s, 'easy', seed === 1 ? 'air' : 'runway', field, runway), rnd = random(seed);
      let input: PlayerInput = { ...NO_INPUT };
      for (let i = 0; i < 300 / DT; i++) {
        if (i % 45 === 0) input = { roll: rnd() * 2 - 1, pitch: rnd() * 2 - 1.2, yaw: rnd() * 2 - 1, gas: rnd() * 2 - 1, boost: rnd() < 0.2, brake: rnd() < 0.1, flaps: 0 };
        sim.step(input);
        const { pos, vel, q } = sim.state;
        if (sim.state.crashed || ![pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, q.w].every(Number.isFinite)) throw new Error(`Tick ${i}`);
        if (pos.y < field.heightAt(pos.x, pos.z) - 1 || pos.y > 6000 || Math.hypot(vel.x, vel.y, vel.z) > 170) throw new Error(`Tick ${i}: ${JSON.stringify(sim.state)}`);
      }
    }
  });

  it.each(planes)('%s flies level and straight without input, also over hills', (_, s) => {
    const sim = new FlightSim(s, 'easy', 'air', field, runway);
    let low = Infinity;
    for (let i = 0; i < 90 / DT; i++) {
      sim.step(NO_INPUT);
      low = Math.min(low, sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z));
    }
    expect(Math.abs(attitude(sim.state.q).bank)).toBeLessThan(2 * DEG);
    expect(low).toBeGreaterThan(10);
  });

  it.each(planes)('%s takes off with the throttle alone and does not bump into the ground when diving', (_, s) => {
    const sim = new FlightSim(s, 'easy', 'runway', field, runway);
    for (let i = 0; i < 40 / DT; i++) sim.step({ ...NO_INPUT, gas: 1 });
    expect(sim.state.onGround).toBe(false);
    for (let i = 0; i < 60 / DT; i++) {
      sim.step({ ...NO_INPUT, pitch: -1 });
      expect(sim.state.onGround).toBe(false);
    }
  });

  it.each(planes)('%s lands softly when the player holds «slow» and points down', (_, s) => {
    const sim = new FlightSim(s, 'easy', 'runway', field, runway), p = runway.world(-1500);
    const st = sim.state = startState(s, 'air', field, runway), v = Math.hypot(st.vel.x, st.vel.z);
    st.pos = vec3(p.x, runway.surface(0) + 110, p.z);
    st.vel = vec3(runway.dx * v, 0, runway.dz * v);
    st.q = startState(TRAINER, 'runway', field, runway).q;
    let i = 0;
    for (; i < 120 / DT && !(sim.state.onGround && Math.hypot(sim.state.vel.x, sim.state.vel.z) < 0.5); i++) sim.step({ ...NO_INPUT, gas: -1, pitch: -0.45 });
    expect(sim.state.onGround).toBe(true);
    expect(sim.state.touchdown).toBeLessThan(1.6);
  });
});

describe('«Pilot»', () => {
  // the others lie between mountains, without room for a pattern on both sides: airfields.test.ts
  it.each(field.runways.filter((r) => ['buttwil', 'beromuenster', 'emmen', 'wangen'].includes(r.spec.id)).flatMap((r) => planes.map(([id, s]) => [r.spec.id, id, s, r] as const)))('bot flies a circuit at %s with %s: take-off, pattern, landing on the runway', (_, _id, s, runway) => {
    for (const side of [1, -1] as const) {
      const sim = new FlightSim(s, 'pilot', 'runway', field, runway), bot = new CircuitBot(s, sim.env, runway, side), st = sim.state;
      let lift = Infinity, touch = -1;
      for (let i = 0; i < 600 / DT && bot.phase !== 'done' && !st.crashed; i++) {
        stepFlight(st, bot.step(st), s, sim.env, false);
        if (!st.onGround && lift === Infinity && i > 60) lift = runway.local(st.pos.x, st.pos.z).along + runway.spec.length / 2 - 25;
        if (bot.phase === 'final' || touch >= 0) touch = Math.max(touch, st.touchdown);
      }
      expect(st.crashed, `Absturz in ${bot.phase}, ${st.touchdown} m/s`).toBe(false);
      expect(bot.phase).toBe('done');
      expect(lift).toBeLessThan(420);
      expect(st.touchdown).toBeLessThan(1.5);
      expect(runway.contains(st.pos.x, st.pos.z)).toBe(true);
    }
  });

  it('crashes when diving into the hill, and starts again', () => {
    const sim = new FlightSim(TRAINER, 'pilot', 'air', field, runway);
    for (let i = 0; i < 60 / DT && !sim.state.crashed; i++) sim.step({ ...NO_INPUT, pitch: attitude(sim.state.q).pitch > -0.7 ? -0.5 : 0 });
    expect(sim.state.crashed).toBe(true);
    sim.restart();
    expect(sim.state.crashed).toBe(false);
  });
});

describe('world', () => {
  it('turns the aircraft round at the edge', () => {
    const sim = new FlightSim(TRAINER, 'easy', 'air', field, runway), b = field.bounds;
    sim.state.pos = vec3(b.x0 + 300, 1500, -14000);
    const v = 45;
    sim.state.vel = vec3(-v, 0, 0);
    let turned = false;
    for (let i = 0; i < 20 / DT; i++) {
      sim.step(NO_INPUT);
      turned ||= sim.turned === 0;
      expect(field.edge(sim.state.pos.x, sim.state.pos.z)).toBeGreaterThan(0);
    }
    expect(turned).toBe(true);
  });

  it('same inputs, same flight', () => {
    const run = () => {
      const sim = new FlightSim(TRAINER, 'easy', 'air', field, runway);
      for (let i = 0; i < 1800; i++) sim.step({ ...NO_INPUT, roll: Math.sin(i / 90), pitch: Math.cos(i / 130) });
      return JSON.stringify(sim.state);
    };
    expect(run()).toBe(run());
  });
});

describe('obstacles', () => {
  const fly = (mode: 'pilot' | 'easy', x: number, y: number, z: number, heading: number, seconds = 12) => {
    const sim = new FlightSim(TRAINER, mode, 'air', field, runway), v = 50;
    sim.state.pos = vec3(x, y, z);
    sim.state.vel = vec3(Math.sin(heading) * v, 0, -Math.cos(heading) * v);
    sim.state.q = quatFromAttitude(heading);
    for (let i = 0; i < seconds / DT && !sim.state.crashed; i++) sim.step(NO_INPUT);
    return sim;
  };
  const towerTop = field.heightAt(TOWER.x, TOWER.z) + TOWER.height;

  it('«Pilot» crashes into the tower, «Einfach» slides past it', () => {
    expect(fly('pilot', TOWER.x, towerTop - 90, TOWER.z + 250, 0).state.cause).toBe('tower');
    for (const off of [0, 5, -5, 25, -25, 60]) {
      const sim = fly('easy', TOWER.x + off, towerTop - 90, TOWER.z + 250, 0);
      expect(sim.state.crashed).toBe(false);
      expect(sim.state.pos.z, `${off}`).toBeLessThan(TOWER.z - 50);
    }
    expect(fly('pilot', TOWER.x, towerTop + 60, TOWER.z + 250, 0, 7).state.crashed).toBe(false);
  });

  it('knows the reason of a crash and how far the flight went', () => {
    // straight down onto a wood, a lake and a village
    const drop = (x: number, z: number) => {
      const sim = new FlightSim(TRAINER, 'pilot', 'air', field, runway);
      sim.state.pos = vec3(x, field.heightAt(x, z) + 80, z);
      sim.state.vel = vec3(0, -30, 0);
      for (let i = 0; i < 600 && !sim.state.crashed; i++) sim.step(NO_INPUT);
      return sim;
    };
    const lake = index.lakes.find((l) => l.name === 'Hallwilersee')!, wet = drop(lake.x, lake.z);
    expect(wet.state.cause).toBe('water');
    expect(wet.flown.metres).toBeGreaterThan(50);
    let wood: [number, number] | null = null;
    for (let x = 3000; x < 6000 && !wood; x += 50) if ([-60, 0, 60].every((d) => field.landAt(x + d, -12000) === LAND.forest)) wood = [x, -12000];
    expect(drop(...wood!).state.cause).toBe('trees');
  });
});
