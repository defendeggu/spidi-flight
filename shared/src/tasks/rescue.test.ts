import { describe, expect, it } from 'vitest';
import { HELICOPTER, TRAINER } from '../aircraft/index';
import { HOOK_REACH } from './rescue';
import { loadTestField } from '../terrain/testField';
import { attempt, parseSubmission, PHYSICS } from '../ranking';
import { encodeInputs } from '../replay';
import { TaskBot } from './bot';
import { createTasks, fits } from './tasks';

const { field } = loadTestField(), tasks = createTasks(field.runways), rescues = tasks.filter((t) => t.kind === 'rescue');

describe('rescues', () => {
  it('five of them, on real ground', () => {
    expect(rescues).toHaveLength(5);
    for (const { id, rescue } of rescues) {
      const { pad, people } = rescue!;
      expect(Math.abs(field.heightAt(pad.x, pad.z) - pad.y), id).toBeLessThan(3);
      expect(field.normalAt(pad.x, pad.z).y, id).toBeGreaterThan(Math.cos((6 * Math.PI) / 180));
      for (const p of people) {
        expect(Math.abs(field.heightAt(p.x, p.z) - p.y), id).toBeLessThan(3);
        expect(field.inWood(p.x, p.z) || field.isWater(p.x, p.z), id).toBe(false);
      }
    }
  });

  it.each(rescues.map((t) => [t.id, t] as const))('%s: solved with «Einfach» in less than five minutes', (_, t) => {
    const run = attempt(field, t, 'helicopter', 'easy'), bot = new TaskBot(run);
    while (!run.over && run.ticks < 300 * 60) bot.step();
    const { pos, onGround } = run.sim.state;
    expect(run.result, `${run.ticks / 60} s, ${run.rescue!.where}, ${Math.round(pos.x)} ${Math.round(pos.y)} ${Math.round(pos.z)} ${onGround}`).not.toBeNull();
    console.log(t.id, (run.ticks / 60).toFixed(0), run.result!.stars);
    expect(run.result!.stars).toBeGreaterThanOrEqual(2);
  });

  it('nobody is picked up from too far away', () => {
    const run = attempt(field, rescues[1], 'helicopter', 'easy'), { x, y, z } = rescues[1].rescue!.people[0], st = run.sim.state;
    Object.assign(st, { pos: { x: x + HOOK_REACH + 1, y: y + 20, z }, vel: { x: 0, y: 0, z: 0 }, flaps: 0.5, onGround: false });
    for (let i = 0; i < 200; i++) expect(run.rescue!.step(st, field)).toBeNull();
    st.pos.x = x;
    const got: unknown[] = [];
    for (let i = 0; i < 60; i++) got.push(run.rescue!.step(st, field));
    expect(got.filter(Boolean)).toEqual(['hook']);
  });

  it('only the helicopter flies them, and it does not take lessons', () => {
    for (const t of tasks) expect(fits(t, HELICOPTER), t.id).toBe(['rescue', 'rings', 'tour'].includes(t.kind));
    for (const t of tasks) expect(fits(t, TRAINER), t.id).toBe(t.kind !== 'rescue' && t.kind !== 'soar');
    const sub = { physics: PHYSICS, name: 'Anna', task: 'rescue-hike', mode: 'easy', nr: 0, ticks: 100, points: 0, inputs: encodeInputs([1, 2, 3]) };
    expect(parseSubmission({ ...sub, aircraft: 'helicopter' }, tasks)).not.toBeNull();
    expect(parseSubmission({ ...sub, aircraft: 'trainer' }, tasks)).toBeNull();
  });

  it.each(tasks.filter((t) => t.kind === 'rings').map((t) => [t.id, t] as const))('%s: rings with the helicopter', (_, t) => {
    for (const fast of [false, true]) {
      const run = attempt(field, t, 'helicopter', 'easy'), bot = new TaskBot(run, fast);
      while (!run.over && run.ticks < 400 * 60) bot.step();
      console.log(t.id, fast, run.ticks / 60, run.missed, run.result?.stars);
      expect(run.missed).toBeLessThan(2);
      expect(run.result!.stars).toBeGreaterThanOrEqual(1);
    }
  });
});
