import { describe, expect, it } from 'vitest';
import { PLANES, TRAINER } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { density, G, stallSpeed } from '../flight/model';
import { TUNING as T } from '../flight/tuning';
import { vec3 } from '../math';
import { FlightSim, type FlightMode } from '../sim/sim';
import { loadTestField } from '../terrain/testField';
import { TaskBot } from './bot';
import { ghostAt, GhostRecorder, validGhost } from './ghost';
import { scoreLanding } from './landing';
import { passRing, turnNeeded, type Ring } from './rings';
import { TaskRun } from './run';
import { createTasks, fits, taskWind, type Task } from './tasks';

const { field } = loadTestField(), tasks = createTasks(field.runways);
const start = (t: Task, s = TRAINER, mode: FlightMode = 'easy') => {
  const runway = field.runways.find((r) => r.spec.id === t.runway)!;
  return new TaskRun(t, new FlightSim(s, mode, t.start, field, runway, taskWind(t, runway)));
};

describe('rings', () => {
  const ring: Ring = { x: 0, y: 100, z: 0, heading: 0, r: 20 };

  it('tells through, past, wrong way round and not there yet', () => {
    expect(passRing(ring, vec3(5, 105, 1), vec3(5, 105, -1))).toBe('hit');
    expect(passRing(ring, vec3(25, 100, 1), vec3(25, 100, -1))).toBe('miss');
    expect(passRing(ring, vec3(5, 105, -1), vec3(5, 105, 1))).toBeNull();
    expect(passRing(ring, vec3(5, 105, 9), vec3(5, 105, 8))).toBeNull();
  });

  it('pylons: between them, touched, over them and past them', () => {
    const gate: Ring = { ...ring, gate: { half: 18, low: -16, high: 14 } }, at = (x: number, y: number) => passRing(gate, vec3(x, y, 1), vec3(x, y, -1));
    expect([at(17, 100), at(-21, 100), at(21, 100), at(0, 115), at(0, 83), at(25, 100)]).toEqual(['hit', 'pylon', 'pylon', 'miss', 'miss', 'miss']);
  });

  it.each(tasks.filter((t) => t.rings.length).map((t) => [t.id, t] as const))('%s: turns are wide enough, nothing stands in the way', (_, t) => {
    let from = typeof t.start === 'object' ? t.start : null;
    for (const g of t.rings) {
      expect(g.y - (g.gate ? -g.gate.low : g.r) - field.topAt(g.x, g.z), `${g.x}`).toBeGreaterThan(1);
      if (from) for (const s of PLANES.filter((p) => fits(t, p))) {
        const v = stallSpeed(s, density(g.y)) * T.easyCruise;
        expect(turnNeeded(from, g)).toBeGreaterThan((v * v) / (G * Math.tan(t.pylons ? s.easyBank! : T.easyBank)) * (t.pylons ? 1.1 : 1.5));
      }
      from = g;
    }
  });
});

describe('the bot solves every task', () => {
  it.each(tasks.filter((t) => PLANES.some((p) => fits(t, p)) && !t.tour).flatMap((t) => t.modes.map((m) => [t.id, m, t] as const)))('%s, %s', (_, mode, t) => {
    for (const s of PLANES.filter((p) => fits(t, p))) for (const fast of t.kind === 'rings' && !t.pylons ? [false, true] : [false]) {
      const run = start(t, s, mode), bot = new TaskBot(run, fast);
      while (!run.over && run.ticks < 400 * 60) bot.step();
      const what = `${s.id} ${fast}`;
      expect(run.failed, what).toBe(false);
      expect(run.result, what).not.toBeNull();
      expect(run.missed, what).toBe(0);
      expect(run.result!.stars, what).toBeGreaterThanOrEqual(t.kind === 'rings' ? (fast ? 3 : t.pylons ? 2 : 1) : 2);
      if (t.kind === 'lesson') expect(run.ticks / 60, what).toBeLessThan(180);
    }
  }, 30000);
});

describe('landing', () => {
  const good = { sink: 0.4, centre: 0.5, point: 10, straight: 0.01, bounces: 0 };

  it('gives points as in the concept', () => {
    expect(scoreLanding(good, true).total).toBe(100);
    expect(scoreLanding({ ...good, sink: 3.5 }, true).total).toBe(60);
    expect(scoreLanding({ ...good, bounces: 3, centre: 10 }, true).total).toBe(70);
    expect(scoreLanding(good, false).total).toBeLessThan(40);
  });

  it.each(PLANES.map((a) => [a.id, a] as const))('%s: the landing aid finds the runway while «slower» is held', (_, s) => {
    for (const t of tasks.filter((t) => t.kind === 'landing')) {
      const run = start(t, s);
      while (!run.over && run.ticks < 200 * 60) {
        run.sim.step({ ...NO_INPUT, gas: -1, guide: true });
        run.step();
      }
      expect(run.result?.landing?.onRunway).toBe(true);
      expect(run.result!.stars).toBeGreaterThanOrEqual(2);
    }
  });

  it('landing in a field does not count, a crash ends the attempt', () => {
    const t = tasks.find((t) => t.id === 'land-buttwil')!, run = start(t);
    while (!run.over && run.ticks < 200 * 60) {
      run.sim.step({ ...NO_INPUT, gas: -1, pitch: -1, roll: run.ticks < 300 ? 0.5 : 0 });
      run.step();
    }
    expect(run.result?.landing?.onRunway).toBe(false);
    expect(run.result?.stars).toBe(0);
    const down = start(t, TRAINER, 'pilot');
    while (!down.over && down.ticks < 200 * 60) {
      down.sim.step({ ...NO_INPUT, pitch: down.ticks < 60 ? -1 : 0 });
      down.step();
    }
    expect(down.failed).toBe(true);
  });
});

describe('ghost', () => {
  it('flies the recorded path', () => {
    const sim = new FlightSim(TRAINER, 'easy', 'air', field, field.runways[0]), rec = new GhostRecorder(), seen = [];
    for (let i = 0; i < 600; i++) {
      rec.step(sim.state);
      seen.push({ ...sim.state.pos });
      sim.step({ ...NO_INPUT, roll: 0.7 });
    }
    expect(validGhost(rec.data)).toBe(true);
    for (const i of [0, 7, 333, 580]) {
      const g = ghostAt(rec.data, i)!;
      expect(Math.hypot(g.pos.x - seen[i].x, g.pos.y - seen[i].y, g.pos.z - seen[i].z)).toBeLessThan(0.6);
    }
    expect(ghostAt(rec.data, 9999)).toBeNull();
    expect(validGhost([1, 2])).toBe(false);
  });
});
