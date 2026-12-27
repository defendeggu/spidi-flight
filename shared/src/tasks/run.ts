import type { AircraftSpec } from '../aircraft/spec';
import { density, dragCoefficient, G, liftSlope, thrust } from '../flight/model';
import type { FlightSim } from '../sim/sim';
import { vec3, type Vec3 } from '../math';
import type { Runway } from '../terrain/runway';
import { TUNING as T } from '../flight/tuning';
import { GhostRecorder } from './ghost';
import { LandingJudge, starsFor, TOUCH_POINT, type LandingScore } from './landing';
import { parTime, RescueRun } from './rescue';
import { passRing } from './rings';
import type { Task } from './tasks';
import { isHeli } from '../flight/heli';

/** a missed ring costs this much on a course (s) */
export const PENALTY = 5;

export interface TaskResult {
  /** with the penalties */
  ticks: number;
  missed: number;
  stars: number;
  landing: LandingScore | null;
}

/** Fastest level flight at full power (m/s). */
export function topSpeed(s: AircraftSpec, height = 800) {
  if (isHeli(s)) return s.rotor.speed;
  const rho = density(height);
  let lo = 20, hi = 150;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2, q = 0.5 * rho * v * v * s.wingArea, cl = (s.mass * G) / q;
    if (thrust(s, v, 1) > q * dragCoefficient(s, cl, cl / liftSlope(s) - T.alpha0, 0)) lo = v;
    else hi = v;
  }
  return lo;
}

/** Length of a course from the start through all rings (m). */
export function courseLength(t: Task) {
  let at: Vec3 | null = typeof t.start === 'object' ? t.start : null, sum = 0;
  for (const r of t.rings) {
    if (at) sum += Math.hypot(r.x - at.x, r.y - at.y, r.z - at.z);
    at = r;
  }
  return sum;
}

/** Times for three and two stars on a course (s); every finish earns one. */
export function starTimes(t: Task, s: AircraftSpec): [number, number] {
  if (t.rescue) return [parTime(t.rescue) * 1.15, parTime(t.rescue) * 1.6];
  const best = courseLength(t) / topSpeed(s);
  return [best * 1.25, best * 1.5];
}

export type TaskEvent = 'hit' | 'miss' | 'hook' | 'aboard' | 'done' | 'failed';

/** Watches one attempt: call `step` after each tick of the simulation. */
export class TaskRun {
  /** next ring */
  next = 0;
  /** one entry per passed ring */
  passed: ('hit' | 'miss')[] = [];
  ticks = 0;
  /** ticks at each ring, with the penalties */
  splits: number[] = [];
  result: TaskResult | null = null;
  failed = false;
  readonly ghost = new GhostRecorder();
  readonly runway: Runway;
  readonly rescue: RescueRun | null;
  private judge: LandingJudge;

  constructor(readonly task: Task, readonly sim: FlightSim) {
    this.runway = sim.runway;
    this.rescue = task.rescue ? new RescueRun(task.rescue) : null;
    this.judge = new LandingJudge(sim.runway);
  }

  get missed() {
    return this.passed.filter((p) => p === 'miss').length;
  }

  /** time so far with the penalties (ticks) */
  get time() {
    return this.ticks + (this.task.kind === 'rings' ? this.missed * PENALTY * 60 : 0);
  }

  get over() {
    return this.failed || this.result !== null;
  }

  /** where the arrow points */
  target(): Vec3 {
    const g = this.rescue?.target(this.sim.state.pos) ?? this.task.rings[this.next];
    if (g) return g;
    const { runway } = this, along = -runway.spec.length / 2 + TOUCH_POINT, p = runway.world(along);
    return vec3(p.x, runway.surface(along), p.z);
  }

  step(): TaskEvent | null {
    if (this.over) return null;
    const { task, sim } = this, { state: st, prev } = sim;
    this.ghost.step(st);
    this.ticks++;
    if (st.crashed) {
      this.failed = true;
      return 'failed';
    }
    if (this.rescue) {
      const e = this.rescue.step(st, sim.field);
      if (e === 'aboard') this.splits.push(this.ticks);
      return e === 'done' ? this.finish(null) : e;
    }
    const ring = task.rings[this.next], pass = ring && passRing(ring, prev.pos, st.pos);
    if (pass) {
      this.next++;
      this.passed.push(pass);
      this.splits.push(this.time);
      if (this.next === task.rings.length && !task.land) return this.finish(null);
      return pass;
    }
    if (task.land) {
      const score = this.judge.step(st);
      if (score) return this.finish(score);
      // on the ground the rings are behind
      if (this.judge.touched) this.next = task.rings.length;
    }
    return null;
  }

  private finish(landing: LandingScore | null): TaskEvent {
    const { task, missed, time: ticks } = this, [three, two] = starTimes(task, this.sim.spec);
    // on a course the time counts, in the lessons the rings; three missed ones are too many
    const stars = landing ? starsFor(landing.total) : task.kind === 'rings' || task.rescue ? (missed > task.rings.length / 2 ? 0 : ticks <= three * 60 ? 3 : ticks <= two * 60 ? 2 : 1) : Math.max(0, 3 - missed);
    this.result = { ticks, missed, stars, landing };
    return 'done';
  }
}
