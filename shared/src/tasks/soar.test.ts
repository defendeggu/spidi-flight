import { describe, expect, it } from 'vitest';
import { AIRCRAFT, GLIDER } from '../aircraft/index';
import { quatFromAttitude, vec3 } from '../math';
import { attempt, flyAgain, parseSubmission, PHYSICS } from '../ranking';
import { encodeInputs } from '../replay';
import { loadTestField } from '../terrain/testField';
import { TaskBot } from './bot';
import { LAKE_LEVEL, steamer, TourRun } from './sights';
import { createTasks, fits, ownAircraft } from './tasks';

const { field } = loadTestField(), tasks = createTasks(field.runways), task = (id: string) => tasks.find((t) => t.id === id)!;
function solve(id: string, aircraft: string, seconds: number, mode: 'easy' | 'pilot' = 'easy') {
  const run = attempt(field, task(id), aircraft, mode), bot = new TaskBot(run);
  let top = 0;
  while (!run.over && run.ticks < seconds * 60) {
    bot.step();
    top = Math.max(top, run.sim.state.pos.y);
  }
  const { pos } = run.sim.state, about = `${run.ticks / 60} s, ${Math.round(pos.x)} ${Math.round(pos.y)} ${Math.round(pos.z)}, top ${Math.round(top)}, ${run.next} rings, ${run.soar?.points}`;
  return { run, about };
}

describe('soaring', () => {
  it('without an engine the glider gains height at the Pilatus', () => {
    const { run, about } = solve('soar-ridge', 'glider', 420);
    expect(run.result, about).not.toBeNull();
    expect(run.sim.state.pos.y, about).toBeGreaterThanOrEqual(2300);
    expect(run.result!.stars, about).toBeGreaterThanOrEqual(2);
  });
  it('through the rings behind the tow plane', () => {
    const { run, about } = solve('soar-tow', 'glider', 400);
    expect(run.result, about).not.toBeNull();
    expect(run.missed, about).toBeLessThanOrEqual(1);
  });
  it('the distance ends after its time and can be flown again', () => {
    const { run, about } = solve('soar-far', 'glider', 400), r = run.result!;
    expect(r, about).not.toBeNull();
    expect(r.points, about).toBeGreaterThan(80);
    const sub = parseSubmission({ physics: PHYSICS, name: 'Mia', task: 'soar-far', aircraft: 'glider', mode: 'easy', nr: 0, ticks: r.ticks, points: r.points, inputs: encodeInputs(run.sim.log) }, tasks)!, g = flyAgain(field, sub, () => {});
    let step = g.next();
    while (!step.done) step = g.next();
    expect(step.value.result).toEqual(r);
  });
  it('only the glider soars, and it does nothing else', () => {
    for (const t of tasks) for (const a of AIRCRAFT) if ((t.kind === 'soar') !== (a === GLIDER)) expect(fits(t, a), `${t.id} ${a.id}`).toBe(false);
    expect(ownAircraft(task('soar-far'))).toBe(GLIDER);
  });
});

describe('tours', () => {
  it.each([['tour-luzern', 'trainer'], ['tour-seetal', 'piper'], ['tour-berge', 'porter']])('%s: pictures of every sight', (id, aircraft) => {
    const { run, about } = solve(id, aircraft, 900);
    expect(run.result, `${about} ${run.tour!.taken}`).not.toBeNull();
    expect(run.result!.stars).toBe(3);
  });
  it('a picture needs the sight in front and close', () => {
    const tour = new TourRun([{ id: 'x', name: 'X', at: vec3(0, 500, -500), near: 400 }]), north = quatFromAttitude(0), p = vec3(0, 600, 0);
    expect(tour.look(p, quatFromAttitude(Math.PI), 0)).toBeNull();
    expect(tour.look(vec3(0, 600, 5000), north, 0)).toBeNull();
    expect(tour.look(vec3(0, 600, 900), north, 0)!.stars).toBe(1);
    expect(tour.snap(p, north, 0)!.stars).toBe(3);
    expect(tour.done).toBe(true);
    expect(tour.snap(p, north, 0)).toBeNull();
  });
  it('the steamer stays on the lake and never jumps', () => {
    let last = steamer(0);
    for (let s = 1; s < 4000; s++) {
      const at = steamer(s);
      expect(field.isWater(at.x, at.z), `${s} s, ${Math.round(at.x)} ${Math.round(at.z)}`).toBe(true);
      expect(Math.abs(field.heightAt(at.x, at.z) - LAKE_LEVEL)).toBeLessThan(1);
      expect(Math.hypot(at.x - last.x, at.z - last.z)).toBeLessThan(9);
      last = at;
    }
  });
  it('sights stand on the ground', () => {
    for (const t of tasks) for (const s of t.tour ?? []) if (s.at) expect(Math.abs(s.at.y - field.heightAt(s.at.x, s.at.z)), s.id).toBeLessThan(s.id === 'sender' ? 200 : 60);
  });
});
