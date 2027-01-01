import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NO_INPUT } from './flight/assist';
import { attempt, compareEntries, flyAgain, parseSubmission, PHYSICS, type Submission } from './ranking';
import { encodeInputs } from './replay';
import { TaskBot } from './tasks/bot';
import type { TaskRun } from './tasks/run';
import { createTasks } from './tasks/tasks';
import { loadTestField } from './terrain/testField';

const { field } = loadTestField(), tasks = createTasks(field.runways), task = (id: string) => tasks.find((t) => t.id === id)!;
/** the bot flies with the sticks of «Einfach» */
function fly(id: string, aircraft = 'trainer', nr = 0) {
  const run = attempt(field, task(id), aircraft, 'easy', nr), bot = new TaskBot(run, true);
  while (!run.over && run.ticks < 400 * 60) bot.step();
  return run;
}
const claim = (run: TaskRun, o: Partial<Submission> = {}): Submission => ({
  physics: PHYSICS, name: 'Mia', task: run.task.id, aircraft: run.sim.spec.id, mode: run.sim.mode, nr: run.sim.nr, ticks: run.result!.ticks, points: run.result!.points, inputs: encodeInputs(run.sim.log), ...o,
});
function again(s: Submission) {
  const sub = parseSubmission(s, tasks)!, g = flyAgain(field, sub, () => {});
  for (;;) {
    const step = g.next();
    if (step.done) return step.value;
  }
}
const place = (r: TaskRun) => { const { pos, vel } = r.sim.state; return [pos.x, pos.y, pos.z, vel.x, vel.y, vel.z].map((v) => Math.round(v * 100)); };

describe('replay of a flight', () => {
  it.each([['lake', 'trainer', 0], ['ridge', 'aerobat', 3], ['tower', 'porter', 1], ['land-buttwil', 'piper', 0]] as const)('%s with %s ends at the same place and time', (id, aircraft, nr) => {
    const run = fly(id, aircraft, nr), twin = again(claim(run));
    expect(run.result).not.toBeNull();
    expect(twin.result).toEqual(run.result);
    expect(twin.sim.state).toEqual(run.sim.state);
  });

  /**
   * Reference of physics, terrain and tasks. If this changes, results from before no longer fit: raise PHYSICS in
   * ranking.ts and enter the new value here, on purpose.
   */
  it('has not changed since the last PHYSICS', () => {
    const h = createHash('sha256');
    h.update(JSON.stringify([fly('lake'), fly('land-beromuenster', 'porter')].map((r) => { const { points: _, ...result } = r.result!; return [result, place(r)]; })));
    // «Pilot», with a stick that moves all the time
    const run = attempt(field, task('ridge'), 'trainer', 'pilot');
    for (let i = 0; i < 480; i++) run.sim.step({ ...NO_INPUT, roll: Math.sin(i / 50) * 0.3, pitch: 0.12 + Math.sin(i / 70) * 0.1, yaw: Math.sin(i / 90) * 0.2, gas: i < 60 ? 1 : 0 });
    expect(run.sim.state.crashed).toBe(false);
    h.update(JSON.stringify(place(run)));
    expect(`${PHYSICS} ${h.digest('hex').slice(0, 16)}`).toBe('4 d11f44c9fca8eb1a');
  });

  it('a made-up result does not come out of the flight', () => {
    const run = fly('lake'), honest = run.result!.ticks;
    expect(again(claim(run, { ticks: honest - 600 })).result!.ticks).toBe(honest);
    // half of the inputs: never arrives
    expect(again(claim(run, { inputs: encodeInputs(run.sim.log.slice(0, 2000)) })).result).toBeNull();
  });
});

describe('form of a submission', () => {
  const good = { physics: PHYSICS, name: 'Mia', task: 'lake', aircraft: 'trainer', mode: 'easy', nr: 0, ticks: 5000, points: 0, inputs: encodeInputs([1, 2, 3]) };
  it('accepts a complete one', () => expect(parseSubmission(good, tasks)).toMatchObject({ name: 'Mia', log: [1, 2, 3] }));
  it.each([
    ['old physics', { physics: 0 }], ['a lesson', { task: 'turns' }], ['unknown task', { task: 'mond' }], ['unknown aircraft', { aircraft: 'ufo' }], ['unknown mode', { mode: 'gott' }],
    ['place', { nr: 8 }], ['time', { ticks: -1 }], ['no number', { ticks: 'x' }], ['points', { points: 0.5 }], ['no inputs', { inputs: '' }], ['broken inputs', { inputs: '%%%' }],
  ])('refuses: %s', (_, o) => expect(parseSubmission({ ...good, ...o }, tasks)).toBeNull());
  it('refuses everything else', () => {
    for (const v of [null, 1, 'x', [], {}]) expect(parseSubmission(v, tasks)).toBeNull();
    expect(parseSubmission({ ...good, name: 'Fick' }, tasks)!.name).toBe('Gast');
  });
  it('sorts landings by points and courses by time', () => {
    expect([{ points: 80, ticks: 9 }, { points: 95, ticks: 99 }].sort(compareEntries)[0].points).toBe(95);
    expect([{ points: 0, ticks: 99 }, { points: 0, ticks: 9 }].sort(compareEntries)[0].ticks).toBe(9);
  });
});
