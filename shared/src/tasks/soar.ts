import type { FlightState } from '../flight/model';
import type { Vec3 } from '../math';

/** What counts in a flight without an engine. */
export interface SoarPlan {
  /** climb to this height (m) … */
  climb?: number;
  /** … or get as far as possible from the start in this time (s) */
  seconds?: number;
  /** result for two and three stars: seconds, or hundreds of metres */
  good: [number, number];
}

/** Watches a soaring flight; the distance counts in steps of 100 m. */
export class SoarRun {
  points = 0;
  private ticks = 0;
  private rest = 0;

  constructor(readonly plan: SoarPlan, private from: Vec3) {}

  /** true when it is over */
  step(st: FlightState) {
    this.ticks++;
    const { climb, seconds } = this.plan;
    if (climb !== undefined) return st.pos.y >= climb;
    this.points = Math.max(this.points, Math.floor(Math.hypot(st.pos.x - this.from.x, st.pos.z - this.from.z) / 100));
    // landed somewhere: that is as far as it goes
    this.rest = st.onGround && Math.hypot(st.vel.x, st.vel.z) < 2 ? this.rest + 1 : 0;
    return this.ticks >= seconds! * 60 || this.rest > 60;
  }

  get left() {
    return Math.max(0, (this.plan.seconds ?? 0) * 60 - this.ticks);
  }

  stars(ticks: number) {
    const [two, three] = this.plan.good;
    if (this.plan.climb !== undefined) return ticks <= three * 60 ? 3 : ticks <= two * 60 ? 2 : 1;
    return this.points >= three ? 3 : this.points >= two ? 2 : this.points >= 10 ? 1 : 0;
  }
}
