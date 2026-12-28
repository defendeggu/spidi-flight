import type { AircraftSpec } from '../aircraft/spec';
import { density, dragCoefficient, G, liftSlope, thrust, waveDrag } from '../flight/model';
import type { FlightSim } from '../sim/sim';
import { vec3, type Vec3 } from '../math';
import type { Runway } from '../terrain/runway';
import { TUNING as T } from '../flight/tuning';
import { GhostRecorder } from './ghost';
import { LandingJudge, starsFor, touchPoint, type LandingScore } from './landing';
import { parTime, RescueRun } from './rescue';
import { passRing, PENALTIES, type Pass } from './rings';
import { DropRun, type DropEvent } from './drop';
import { RefuelRun, type RefuelEvent } from './refuel';
import { SoarRun } from './soar';
import { TourRun, type Photo } from './sights';
import type { Task } from './tasks';
import { isHeli } from '../flight/heli';

export interface TaskResult {
  /** with the penalties */
  ticks: number;
  missed: number;
  /** pylons touched */
  pylons?: number;
  stars: number;
  landing: LandingScore | null;
  /** points of a landing, of parachutists or of refuelling, hundreds of metres of a glider, otherwise 0 */
  points: number;
}

/** Fastest level flight at full power (m/s). */
export function topSpeed(s: AircraftSpec, height = 800) {
  if (isHeli(s)) return s.rotor.speed;
  const rho = density(height);
  let lo = 20, hi = s.needs ? 700 : 150;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2, q = 0.5 * rho * v * v * s.wingArea, cl = (s.mass * G) / q;
    if (thrust(s, v, 1) > q * (dragCoefficient(s, cl, cl / liftSlope(s) - T.alpha0, 0) + waveDrag(s, v, height))) lo = v;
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

/** The speed that counts on a course: turns limit the fast ones (m/s). */
export const pace = (t: Task, s: AircraftSpec) => Math.min(topSpeed(s), t.pylons ? 64 : s.pull ? 105 : Infinity);

/** Times for three and two stars on a course (s); every finish earns one. */
export function starTimes(t: Task, s: AircraftSpec): [number, number] {
  if (t.rescue) return [parTime(t.rescue) * 1.15, parTime(t.rescue) * 1.6];
  const best = courseLength(t) / pace(t, s);
  return [best * 1.25, best * 1.5];
}

export type TaskEvent = 'hit' | 'miss' | 'pylon' | DropEvent | RefuelEvent | 'hook' | 'aboard' | 'done' | 'failed';

/** Watches one attempt: call `step` after each tick of the simulation. */
export class TaskRun {
  /** next ring */
  next = 0;
  /** one entry per passed ring */
  passed: Pass[] = [];
  ticks = 0;
  /** ticks at each ring, with the penalties */
  splits: number[] = [];
  result: TaskResult | null = null;
  failed = false;
  readonly ghost = new GhostRecorder();
  readonly runway: Runway;
  readonly rescue: RescueRun | null;
  readonly soar: SoarRun | null;
  readonly tour: TourRun | null;
  readonly drop: DropRun | null;
  readonly refuel: RefuelRun | null;
  private judge: LandingJudge;

  constructor(readonly task: Task, readonly sim: FlightSim) {
    this.runway = sim.runway;
    this.rescue = task.rescue ? new RescueRun(task.rescue) : null;
    this.soar = task.soar ? new SoarRun(task.soar, { ...sim.state.pos }) : null;
    this.drop = task.drop ? new DropRun(task.drop, task.drop.jumpers) : null;
    sim.lead = null;
    this.refuel = task.refuel ? new RefuelRun(task.refuel, sim) : null;
    this.tour = task.tour ? new TourRun(task.tour) : null;
    this.judge = new LandingJudge(sim.runway, touchPoint(sim.spec));
  }

  get missed() {
    return this.passed.filter((p) => p === 'miss').length;
  }

  /** time so far with the penalties (ticks) */
  get time() {
    return this.ticks + (this.task.kind === 'rings' ? this.passed.reduce((sum, p) => sum + PENALTIES[p], 0) * 60 : 0);
  }

  get over() {
    return this.failed || this.result !== null;
  }

  /** seconds since the start, for the steamer */
  get seconds() {
    return this.ticks / 60;
  }

  /** Takes a picture along the nose; the last sight ends the tour. */
  photo(): Photo | null {
    if (this.over || !this.tour) return null;
    const { pos, q } = this.sim.state, p = this.tour.snap(pos, q, this.seconds);
    if (this.tour.done) this.finish(null);
    return p;
  }

  /** where the arrow points */
  target(): Vec3 {
    const next = this.tour?.nearest(this.sim.state.pos, this.seconds) ?? -1;
    if (next >= 0) return this.tour!.place(next, this.seconds);
    if (this.refuel) return this.refuel.basket();
    const g = this.drop?.plan!.target ?? this.rescue?.target(this.sim.state.pos) ?? this.task.rings[this.next];
    if (g) return g;
    const { runway } = this, along = -runway.spec.length / 2 + touchPoint(this.sim.spec), p = runway.world(along);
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
    if (this.drop) {
      const e = this.drop.step(st, sim.drop, sim.field, sim.env.wind);
      return this.drop.done ? this.finish(null) : e;
    }
    if (this.refuel) {
      const e = this.refuel.step();
      if (st.crashed) this.failed = true;
      return st.crashed ? 'failed' : this.refuel.full ? this.finish(null) : e;
    }
    if (this.tour) return null;
    if (this.soar) return this.soar.step(st) ? this.finish(null) : null;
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
    const stars = this.refuel ? this.refuel.stars(ticks) : this.drop ? this.drop.stars : this.soar ? this.soar.stars(ticks) : this.tour ? this.tour.stars : landing ? starsFor(landing.total) : task.kind === 'rings' || task.rescue ? (missed > task.rings.length / 2 ? 0 : ticks <= three * 60 ? 3 : ticks <= two * 60 ? 2 : 1) : Math.max(0, 3 - missed);
    const pylons = this.passed.filter((p) => p === 'pylon').length;
    this.result = { ticks, missed, ...(pylons && { pylons }), stars, landing, points: this.refuel?.points(ticks) ?? this.drop?.points ?? this.soar?.points ?? landing?.total ?? 0 };
    return 'done';
  }
}
