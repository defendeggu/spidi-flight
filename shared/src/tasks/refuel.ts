import { assistLimits, type Lead, type PlayerInput } from '../flight/assist';
import { span } from '../aircraft/spec';
import { crash, G } from '../flight/model';
import { angleDiff, clamp, DEG, inverse, quatFromAttitude, rotate, vec3, type Quat, type Vec3 } from '../math';
import type { FlightSim } from '../sim/sim';

/** Refuelling in the air: a transport flies a large oval, a hose with a basket trails behind its right wing. */
export interface RefuelPlan {
  /** where the tanker is at the beginning, on its first straight */
  from: Vec3;
  heading: number;
  /** m/s */
  speed: number;
  /** length of the straights and radius of the turns (m); it turns left, so that the hose is on the outside */
  straight: number;
  radius: number;
}

export interface TankerPose {
  pos: Vec3;
  heading: number;
  /** right positive (rad) */
  bank: number;
  /** clockwise (rad/s) */
  turn: number;
}

/** The pod under the right wing of the A400M, seen from its centre of mass, and where the basket trails behind it (m). */
export const POD: Readonly<Vec3> = { x: 16.8, y: 1.46, z: 3.9 };
const BEHIND = 22, BELOW = 4.5;
/** ticks to roll into a turn and out of it */
const ROLL = 420;
/** share of fuel at the beginning, seconds from there to full */
const RESERVE = 0.2, FILLING = 35;
/** the hose gives way so far behind, ahead and to the side before the basket comes off (m) */
const SLACK = { back: 9, ahead: 12, side: 7 };
/** fastest closing speed for a contact (m/s) */
export const TOO_FAST = 7;
/** seconds for all points, and seconds and points for the rest */
const PAR = 150, PER_POINT = 3, PER_LOSS = 8;

/** The way of the tanker, one place per tick: the second half is the first one turned round, so it closes exactly. */
export class Oval {
  private half: { x: number; z: number; heading: number; turn: number }[] = [];

  constructor(readonly plan: RefuelPlan) {
    const { from, heading, speed, straight, radius } = plan, step = speed / 60, n = Math.round(straight / step);
    const hold = Math.max(0, Math.round((Math.PI * radius) / step) - ROLL), roll = (t: number) => t * t * (3 - 2 * t);
    const rates = Array.from({ length: hold + 2 * ROLL }, (_, i) => roll(clamp(Math.min(i + 0.5, hold + 2 * ROLL - i - 0.5) / ROLL, 0, 1))), sum = rates.reduce((a, b) => a + b, 0);
    let { x, z } = from, course = heading;
    for (let i = 0; i < n + rates.length; i++) {
      const turn = i < n ? 0 : (-Math.PI * rates[i - n]) / sum;
      this.half.push({ x, z, heading: course, turn: turn * 60 });
      x += Math.sin(course + turn / 2) * step;
      z -= Math.cos(course + turn / 2) * step;
      course += turn;
    }
    this.half.push({ x, z, heading: course, turn: 0 });
  }

  /** ticks of one round */
  get round() {
    return 2 * (this.half.length - 1);
  }

  private place(i: number) {
    const { half } = this, n = half.length - 1, k = ((i % (2 * n)) + 2 * n) % (2 * n), a = half[0], b = half[n];
    if (k < n) return half[k];
    const p = half[k - n];
    return { x: a.x + b.x - p.x, z: a.z + b.z - p.z, heading: p.heading - Math.PI, turn: p.turn };
  }

  /** `t`: ticks, with fraction for the picture */
  pose(t: number): TankerPose {
    const i = Math.floor(t), f = t - i, a = this.place(i), b = this.place(i + 1), turn = a.turn + (b.turn - a.turn) * f;
    return {
      pos: vec3(a.x + (b.x - a.x) * f, this.plan.from.y, a.z + (b.z - a.z) * f), turn,
      heading: a.heading + angleDiff(a.heading, b.heading) * f, bank: Math.atan((this.plan.speed * turn) / G),
    };
  }
}

export const tankerQuat = (p: TankerPose): Quat => quatFromAttitude(p.heading, 0, p.bank);

/** End of the hose at the wing. */
export function podPlace(p: TankerPose): Vec3 {
  const o = rotate(tankerQuat(p), POD);
  return vec3(p.pos.x + o.x, p.pos.y + o.y, p.pos.z + o.z);
}

/** The probe seen from the basket, along the flight of the tanker (m). */
export interface Gap {
  ahead: number;
  right: number;
  up: number;
  /** to the side and in height together */
  off: number;
  far: number;
  /** speed towards the basket (m/s) */
  closing: number;
}

export type RefuelEvent = 'contact' | 'lost' | 'fast' | 'past' | 'near';

/** body and wings of the A400M that must not be touched: from, to (m) */
const BODY: readonly [Vec3, Vec3][] = [
  [vec3(-3, -3.2, -20), vec3(3, 3.4, 23)], [vec3(-21.5, 1, -4), vec3(21.5, 4, 4.5)], [vec3(-9.5, 8.8, 16), vec3(9.5, 10, 24.5)], [vec3(-0.6, 3, 12), vec3(0.6, 9.5, 23)],
];

export class RefuelRun {
  readonly oval: Oval;
  /** 0..1 */
  fuel = RESERVE;
  contact = false;
  /** contacts lost before the tank was full */
  lost = 0;
  private begun: number;
  private last: Gap;
  private warned = false;

  constructor(readonly plan: RefuelPlan, readonly sim: FlightSim) {
    this.oval = new Oval(plan);
    this.begun = sim.tick;
    this.last = this.gap();
    sim.lead = (input) => this.lead(input);
  }

  /** ticks of the tanker: it flies on when the task is over */
  get now() {
    return this.sim.tick - this.begun;
  }
  get full() {
    return this.fuel >= 1;
  }

  /** The basket as it trails freely, a little restless. */
  basket(t = this.now): Vec3 {
    const p = this.oval.pose(t), pod = podPlace(p), s = t / 60, side = 0.2 * Math.sin(s * 1.1), up = 0.15 * Math.sin(s * 0.83 + 1) - BELOW, sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    return vec3(pod.x - sin * BEHIND + cos * side, pod.y + up, pod.z + cos * BEHIND + sin * side);
  }

  probe(): Vec3 {
    const { pos, q } = this.sim.state, o = rotate(q, this.sim.spec.probe!);
    return vec3(pos.x + o.x, pos.y + o.y, pos.z + o.z);
  }

  gap(): Gap {
    const t = this.now, { heading } = this.oval.pose(t), a = this.basket(t), b = this.probe(), v = this.drift(t), { vel } = this.sim.state, sin = Math.sin(heading), cos = Math.cos(heading);
    const dx = b.x - a.x, dz = b.z - a.z, up = b.y - a.y, ahead = dx * sin - dz * cos, right = dx * cos + dz * sin;
    return { ahead, right, up, off: Math.hypot(right, up), far: Math.hypot(ahead, right, up), closing: (vel.x - v.x) * sin - (vel.z - v.z) * cos };
  }

  /** velocity of the basket (m/s) */
  private drift(t: number): Vec3 {
    const a = this.basket(t - 1), b = this.basket(t + 1);
    return vec3((b.x - a.x) * 30, (b.y - a.y) * 30, (b.z - a.z) * 30);
  }

  /**
   * Leads an aircraft to the basket. `input`: «Einfach» – far away only the speed is set, close behind the tanker the
   * sticks move the aircraft sideways and up and down, and the last metres the basket draws it in. Without: all by itself.
   */
  lead(input: PlayerInput | null): Lead | null {
    const { state: st, spec } = this.sim, t = this.now, pose = this.oval.pose(t), g = this.gap(), v = this.drift(t), sin = Math.sin(pose.heading), cos = Math.cos(pose.heading);
    const track = Math.atan2(st.vel.x, -st.vel.z), apart = Math.abs(angleDiff(track, pose.heading));
    if (st.onGround || g.far > 6000 || (g.ahead > 0 && apart > 45 * DEG)) return null;
    const gas = input ? clamp(input.gas + (input.boost ? 1 : 0) - (input.brake ? 1 : 0), -1, 1) : 0, hooked = this.contact;
    // behind the basket it waits until probe and basket are in line
    const goal = this.full ? -30 : hooked ? 0 : g.off < 1.3 || (g.ahead > -3 && g.off < 2) ? 4 : -10, way = goal - (g.ahead < -500 ? -g.far : g.ahead);
    const speed = Math.hypot(v.x, v.z) + clamp(0.25 * way, -12, 4 + clamp(0.045 * (way - 16), 0, 31)) + gas * (hooked ? 1.5 : g.far > 350 ? 20 : 6);
    const near = !input ? 1 : g.ahead > 8 || apart > 45 * DEG ? 0 : clamp((350 - g.far) / 200, 0, 1);
    const draw = !input || hooked ? 1 : clamp((9 - g.off) / 4, 0, 1), reach = input ? 5 : 20;
    const side = (input ? input.roll * 7 : 0) - draw * clamp(0.25 * g.right, -reach, reach), rise = (input ? input.pitch * 6 : 0) - draw * clamp(0.35 * g.up, -reach * 0.6, reach * 0.6);
    // a place behind the basket swings out in a turn
    const swing = clamp(g.ahead, -40, 10) * pose.turn, vx = v.x + cos * (side + swing), vz = v.z + sin * (side + swing), most = Math.min(assistLimits(spec).bank, 50 * DEG);
    return {
      near, speed, climb: clamp(Math.atan2(v.y + rise, this.plan.speed), -12 * DEG, 12 * DEG),
      bank: clamp(pose.bank + 10 * angleDiff(track, Math.atan2(vx, -vz)), -most, most),
    };
  }

  /** Does a wing, the nose or the tail touch the tanker? */
  private touches() {
    const { state: st, spec } = this.sim, p = this.oval.pose(this.now);
    if (Math.hypot(st.pos.x - p.pos.x, st.pos.y - p.pos.y, st.pos.z - p.pos.z) > 45) return false;
    const q = inverse(tankerQuat(p)), w = span(spec) / 2;
    return [vec3(), vec3(0, 0, -8), vec3(0, 0, 7), vec3(-w, 0, 2), vec3(w, 0, 2)].some((o) => {
      const a = rotate(st.q, o), b = rotate(q, vec3(st.pos.x + a.x - p.pos.x, st.pos.y + a.y - p.pos.y, st.pos.z + a.z - p.pos.z));
      return BODY.some(([lo, hi]) => (['x', 'y', 'z'] as const).every((k) => b[k] > lo[k] - 0.6 && b[k] < hi[k] + 0.6));
    });
  }

  /** After each tick of the simulation. */
  step(): RefuelEvent | null {
    const g = this.gap(), was = this.last, easy = this.sim.mode === 'easy';
    this.last = g;
    if (this.touches()) {
      if (!easy) crash(this.sim.state, 'tanker');
      else if (!this.warned) {
        this.warned = true;
        return 'near';
      }
      return null;
    }
    if (g.far > 60) this.warned = false;
    if (this.contact) {
      if (g.ahead < -SLACK.back || g.ahead > SLACK.ahead || g.off > SLACK.side) {
        this.contact = false;
        this.lost++;
        return 'lost';
      }
      this.fuel = Math.min(1, this.fuel + (1 - RESERVE) / FILLING / 60);
      if (this.full) this.contact = false;
      return null;
    }
    // the basket slips over the probe as it comes from behind
    if (was.ahead >= 0 || g.ahead < 0 || g.off > SLACK.side) return null;
    if (g.off > (easy ? 1.6 : 2.2)) return 'past';
    if (g.closing > TOO_FAST) return 'fast';
    this.contact = true;
    return 'contact';
  }

  /** 0..100 */
  points(ticks: number) {
    return Math.round(clamp(100 - this.lost * PER_LOSS - Math.max(0, ticks / 60 - PAR) / PER_POINT, 10, 100));
  }
  stars(ticks: number) {
    const p = this.points(ticks);
    return p >= 80 ? 3 : p >= 50 ? 2 : 1;
  }
}
