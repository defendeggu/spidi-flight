import { clamp, type Quat, type Vec3 } from '../math';
import { NET, type NetState } from '../protocol';

/** Without news an aircraft flies on in a straight line for this long (ticks). */
const GUESS = 24;
const DELAY = (NET.delayMs / 1000) * 60;

/** Aircraft of another device: keeps the last states and shows it a little in the past, smoothly between them. */
export class RemoteAircraft {
  private list: NetState[] = [];

  push(s: NetState) {
    const last = this.list[this.list.length - 1];
    if (last && s.tick <= last.tick) return;
    this.list.push(s);
    if (this.list.length > 20) this.list.shift();
  }

  /** `tick`: race tick right now, with fraction. Null before the first state. */
  at(tick: number): NetState | null {
    const { list } = this, want = tick - DELAY, last = list[list.length - 1];
    if (!last) return null;
    const i = list.findIndex((s) => s.tick > want);
    if (i === 0) return list[0];
    if (i < 0) {
      const t = clamp(want - last.tick, 0, GUESS) / 60, go = last.crashed || last.onGround ? 0 : t;
      return { ...last, pos: { x: last.pos.x + last.vel.x * go, y: last.pos.y + last.vel.y * go, z: last.pos.z + last.vel.z * go } };
    }
    const a = list[i - 1], b = list[i], t = (want - a.tick) / (b.tick - a.tick), dt = (b.tick - a.tick) / 60;
    // jumps (turned round at the edge of the world, start again) are not flown through
    if (b.crashed || Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z) > 400 * dt + 20) return t < 0.5 ? a : b;
    return { ...(t < 0.5 ? a : b), pos: { x: hermite('x'), y: hermite('y'), z: hermite('z') }, vel: b.vel, q: nlerp(a.q, b.q, t), throttle: a.throttle + (b.throttle - a.throttle) * t };

    /** through both places with both speeds */
    function hermite(k: keyof Vec3) {
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * a.pos[k] + (t3 - 2 * t2 + t) * dt * a.vel[k] + (3 * t2 - 2 * t3) * b.pos[k] + (t3 - t2) * dt * b.vel[k];
    }
  }
}

function nlerp(a: Quat, b: Quat, t: number): Quat {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1, m = (k: keyof Quat) => a[k] * (1 - t) + b[k] * s * t;
  const x = m('x'), y = m('y'), z = m('z'), w = m('w'), l = Math.hypot(x, y, z, w) || 1;
  return { x: x / l, y: y / l, z: z / l, w: w / l };
}
