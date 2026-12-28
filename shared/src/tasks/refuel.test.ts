import { describe, expect, it } from 'vitest';
import { FLEET, HORNET, LIGHTNING, TRAINER } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { angleDiff } from '../math';
import { attempt, flyAgain, ranked } from '../ranking';
import { loadTestField } from '../terrain/testField';
import { TaskBot } from './bot';
import { Oval } from './refuel';
import type { TaskEvent } from './run';
import { aircraftFor, createTasks, fits } from './tasks';

const { field } = loadTestField(), task = createTasks(field.runways).find((t) => t.refuel)!, plan = task.refuel!;
const jets = [['hornet', 'easy'], ['hornet', 'pilot'], ['f35', 'easy'], ['f35', 'pilot']] as const;

describe('the tanker', () => {
  const oval = new Oval(plan);
  it('flies a closed oval at an even speed, without jumps, far above the ground', () => {
    const a = oval.pose(0), b = oval.pose(oval.round);
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeLessThan(0.01);
    expect(oval.round / 3600).toBeGreaterThan(5);
    let most = 0;
    for (let i = 0; i < oval.round; i++) {
      const p = oval.pose(i), q = oval.pose(i + 1), v = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) * 60;
      if (Math.abs(v - plan.speed) > 0.1 || Math.abs(angleDiff(p.heading, q.heading)) > 0.001 || Math.abs(q.bank - p.bank) > 0.003) throw new Error(`${i} ${v}`);
      most = Math.max(most, Math.abs(p.bank));
      if (i % 60 === 0) {
        expect(p.pos.y - field.topAt(p.pos.x, p.pos.z)).toBeGreaterThan(900);
        expect(field.edge(p.pos.x, p.pos.z)).toBeGreaterThan(5000);
      }
      // left turns only
      expect(p.bank).toBeLessThanOrEqual(0);
    }
    expect(most).toBeLessThan(0.5);
  });
});

describe('refuelling', () => {
  it('is for the F/A-18 and the F-35A only', () => {
    expect(FLEET.filter((s) => fits(task, s))).toEqual([HORNET, LIGHTNING]);
    expect([aircraftFor(task, TRAINER.id).id, aircraftFor(task, 'f35').id]).toEqual(['hornet', 'f35']);
    expect(ranked(task)).toBe(true);
  });

  it.each(jets)('%s, %s: the bot fills the tank without losing the basket, also through a turn', (id, mode) => {
    const run = attempt(field, task, id, mode), bot = new TaskBot(run), events: TaskEvent[] = [], { sim } = run;
    while (!run.over && run.ticks < 300 * 60) {
      const e = bot.step();
      if (e) events.push(e);
    }
    expect(events).toEqual(['contact', 'done']);
    expect(run.result).toMatchObject({ stars: 3, points: 100 });
    // stays behind the tanker afterwards, all the way round
    const lead = run.refuel!;
    if (mode === 'easy') for (let i = 0; i < lead.oval.round; i++) sim.step(NO_INPUT);
    if (mode === 'easy') expect(lead.gap().far).toBeLessThan(60);
  });

  it.each(jets)('%s, %s: holds the basket for a whole round', (id, mode) => {
    const run = attempt(field, task, id, mode), bot = new TaskBot(run), { refuel } = run;
    let off = 0;
    for (let i = 0; i < 80 * 60 && !refuel!.contact; i++) bot.step();
    expect(refuel!.contact).toBe(true);
    for (let i = 0; i < refuel!.oval.round; i++) {
      refuel!.fuel = 0.5;
      bot.step();
      if (i > 300) off = Math.max(off, refuel!.gap().far);
    }
    expect(refuel!.lost).toBe(0);
    expect(off).toBeLessThan(3);
  }, 20000);

  it('«Einfach»: hands off catches up and waits behind the basket; tearing away costs points', () => {
    const run = attempt(field, task, 'hornet', 'easy'), refuel = run.refuel!, bot = new TaskBot(run), { sim } = run;
    for (let i = 0; i < 100 * 60; i++) {
      sim.step(NO_INPUT);
      run.step();
    }
    expect(refuel.contact).toBe(false);
    expect(refuel.gap().ahead).toBeLessThan(0);
    expect(refuel.gap().ahead).toBeGreaterThan(-120);
    for (let i = 0; i < 60 * 60 && !refuel.contact; i++) bot.step();
    expect(refuel.contact).toBe(true);
    let e: TaskEvent | null = null;
    for (let i = 0; i < 600 && e !== 'lost'; i++) {
      sim.step({ ...NO_INPUT, roll: 1 });
      e = run.step();
    }
    expect([e, refuel.lost]).toEqual(['lost', 1]);
    while (!run.over && run.ticks < 400 * 60) bot.step();
    expect(run.result!.points).toBeLessThan(93);
    expect(run.result!.stars).toBeGreaterThan(0);
  });

  it('«Pilot»: whoever hits the tanker is out', () => {
    const run = attempt(field, task, 'hornet', 'pilot'), { sim, refuel } = run, p = refuel!.oval.pose(1);
    Object.assign(sim.state.pos, { ...p.pos, z: p.pos.z + 3 });
    sim.fly(sim.controls);
    expect(run.step()).toBe('failed');
    expect([sim.state.crashed, sim.state.cause]).toEqual([true, 'tanker']);
  });

  it('the server gets the same result from the inputs', () => {
    const run = attempt(field, task, 'f35', 'easy'), bot = new TaskBot(run);
    while (!run.over) bot.step();
    const fly = flyAgain(field, { task, aircraft: 'f35', mode: 'easy', nr: 0, log: run.sim.log }, () => {});
    let r = fly.next();
    while (!r.done) r = fly.next();
    expect(r.value.result).toEqual(run.result);
  });
});
