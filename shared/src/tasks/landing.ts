import type { AircraftSpec } from '../aircraft/spec';
import { angleDiff, attitude, clamp, DEG } from '../math';
import type { FlightState } from '../flight/model';
import type { Runway } from '../terrain/runway';

/** the wheels should touch this far behind the beginning of the runway (m) */
export const TOUCH_POINT = 160;
export const touchPoint = (s: AircraftSpec) => s.touch ?? TOUCH_POINT;
/** share, full points up to, no points from (concept 3.4) */
const RULES = {
  sink: [40, 0.5, 3],
  centre: [20, 1, 10],
  point: [20, 20, 200],
  straight: [10, 2 * DEG, 10 * DEG],
  bounces: [10, 0, 3],
} as const;
export type LandingPart = keyof typeof RULES;
/** a landing beside the runway never counts as passed */
const BESIDE = 39;
/** a hop is longer than this (ticks); in the air for longer than AGAIN it is a new landing */
const HOP = 18;
const AGAIN = 300;

export interface LandingScore {
  /** measured: m/s, m, m, rad, count */
  values: Record<LandingPart, number>;
  points: Record<LandingPart, number>;
  total: number;
  onRunway: boolean;
}

export const starsFor = (points: number) => (points >= 90 ? 3 : points >= 70 ? 2 : points >= 40 ? 1 : 0);

export function scoreLanding(values: Record<LandingPart, number>, onRunway: boolean): LandingScore {
  const points = {} as Record<LandingPart, number>;
  let total = 0;
  for (const k of Object.keys(RULES) as LandingPart[]) {
    const [share, full, none] = RULES[k];
    points[k] = share * clamp((none - values[k]) / (none - full), 0, 1);
    total += points[k];
  }
  total = Math.round(total);
  return { values, points, total: onRunway ? total : Math.min(total, BESIDE), onRunway };
}

/** Watches a landing: first contact, hops, standstill. Call once per tick. */
export class LandingJudge {
  private values: Record<LandingPart, number> | null = null;
  private inside = false;
  private air = 0;

  constructor(private runway: Runway, private touch = TOUCH_POINT) {}

  /** the wheels have touched the ground */
  get touched() {
    return this.values !== null;
  }

  /** The score as soon as the aircraft stands still. */
  step(st: FlightState): LandingScore | null {
    if (!st.onGround) {
      if (++this.air > AGAIN) this.values = null;
      return null;
    }
    if (!this.values) {
      const { along, across } = this.runway.local(st.pos.x, st.pos.z), { heading, bank } = attitude(st.q);
      const slip = Math.abs(angleDiff(heading, Math.atan2(st.vel.x, -st.vel.z)));
      this.inside = this.runway.contains(st.pos.x, st.pos.z, 3);
      this.values = {
        sink: Math.max(0, st.touchdown), centre: Math.abs(across), point: Math.abs(along + this.runway.spec.length / 2 - this.touch),
        straight: Math.max(Math.abs(bank), slip), bounces: 0,
      };
    } else if (this.air > HOP) this.values.bounces++;
    this.air = 0;
    if (Math.hypot(st.vel.x, st.vel.z) > 0.5) return null;
    return scoreLanding(this.values, this.inside && this.runway.contains(st.pos.x, st.pos.z, 3));
  }
}
