import { AIRCRAFT, aircraftById } from './aircraft/index';
import { publicName } from './names';
import { decodeInputs } from './replay';
import { FlightSim, type FlightMode } from './sim/sim';
import { unpackInput } from './sim/input';
import { TaskRun } from './tasks/run';
import { fits, taskWind, type Task } from './tasks/tasks';
import type { HeightField } from './terrain/heightField';

/**
 * Version of physics, terrain and tasks. Raise it together with the reference hash in ranking.test.ts
 * whenever flights from before no longer end the same way; older entries then lose their ghost.
 */
export const PHYSICS = 4;

/** entries shown per task, aircraft and controls */
export const BOARD_SIZE = 50;
/** the best ones keep their flight, to race against as a ghost */
export const GHOSTS_KEPT = 10;
/** the claimed result may differ this much from what the server gets: browsers round sines differently */
export const TICK_TOLERANCE = 6;
export const POINT_TOLERANCE = 2;
/** longest flight that is checked (ticks) */
export const MAX_FLIGHT = 20 * 60 * 60;

export interface BoardEntry {
  id: string;
  name: string;
  task: string;
  aircraft: string;
  mode: FlightMode;
  /** time with penalties */
  ticks: number;
  missed: number;
  /** landing, parachutists, or hundreds of metres of a glider, otherwise 0 */
  points: number;
  splits: number[];
  /** ISO date */
  date: string;
  physics: number;
  /** a flight is stored */
  ghost: boolean;
}

/** Best first: landings by points, courses by time. */
export const compareEntries = (a: Pick<BoardEntry, 'points' | 'ticks'>, b: Pick<BoardEntry, 'points' | 'ticks'>) => b.points - a.points || a.ticks - b.ticks;

/** A finished flight of one player, as he claims it. */
export interface Submission {
  physics: number;
  name: string;
  task: string;
  aircraft: string;
  mode: FlightMode;
  /** place at the start of a race */
  nr: number;
  ticks: number;
  points: number;
  /** inputs since the start, as in replay.ts */
  inputs: string;
}

export interface CleanSubmission extends Omit<Submission, 'inputs' | 'task'> {
  task: Task;
  log: number[];
}

/** Answer: place in the ranking, or why there is none. */
export interface SubmitResult {
  /** 0 = not on the board */
  rank: number;
  id: string;
  error?: string;
}

/** Tasks with a ranking; lessons and tours have none. */
export const ranked = (t: Task) => ['rings', 'landing', 'rescue', 'drop', 'refuel'].includes(t.kind) || t.soar !== undefined;

/** Checks the form of a submission; the result is checked by flying it again. */
export function parseSubmission(v: unknown, tasks: readonly Task[]): CleanSubmission | null {
  const o = v as Partial<Submission> | null;
  if (!o || typeof o !== 'object' || o.physics !== PHYSICS) return null;
  const task = tasks.find((t) => t.id === o.task && ranked(t)), mode = task?.modes.find((m) => m === o.mode);
  if (!task || !mode || !AIRCRAFT.some((a) => a.id === o.aircraft && fits(task, a))) return null;
  if (!Number.isInteger(o.nr) || o.nr! < 0 || o.nr! > 7 || !Number.isInteger(o.ticks) || o.ticks! <= 0 || !Number.isInteger(o.points)) return null;
  const log = decodeInputs(o.inputs, MAX_FLIGHT);
  return log?.length ? { physics: PHYSICS, name: publicName(o.name), task, aircraft: o.aircraft!, mode, nr: o.nr!, ticks: o.ticks!, points: o.points!, log } : null;
}

/** The simulation of an attempt at a task, the same in the browser and on the server. */
export function attempt(field: HeightField, task: Task, aircraft: string, mode: FlightMode, nr = 0) {
  const runway = field.runways.find((r) => r.spec.id === task.runway) ?? field.runways[0];
  return new TaskRun(task, new FlightSim(aircraftById(aircraft)!, mode, task.start, field, runway, taskWind(task, runway), nr, task.weather !== undefined));
}

/**
 * Flies a submitted flight again. A generator, so the server can do other things in between: yields every
 * `slice` ticks. `need` has to load the terrain around a place before it is flown over.
 */
export function* flyAgain(field: HeightField, sub: Pick<CleanSubmission, 'task' | 'aircraft' | 'mode' | 'nr' | 'log'>, need: (x: number, z: number) => void, slice = 400): Generator<void, TaskRun> {
  const run = attempt(field, sub.task, sub.aircraft, sub.mode, sub.nr), { sim } = run;
  for (let i = 0; i < sub.log.length && !run.over; i++) {
    // half a second of flight is far less than the reach of `need`
    if (i % 30 === 0) need(sim.state.pos.x, sim.state.pos.z);
    sim.step(unpackInput(sub.log[i]));
    run.step();
    if (i % slice === slice - 1) yield;
  }
  return run;
}
