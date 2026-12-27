import { isBig, type AircraftSpec } from '../aircraft/spec';
import { flareSink, follow, glidePath, groundBelow, liftOff, rotatePitch } from '../flight/assist';
import { airData, density, stallSpeed, type Controls, type Env, type FlightState } from '../flight/model';
import { angleDiff, attitude, clamp, DEG } from '../math';
import type { Runway } from '../terrain/runway';

export type BotPhase = 'takeoff' | 'climb' | 'crosswind' | 'downwind' | 'base' | 'final' | 'rollout' | 'done';

/** Flies one circuit: take-off, left- or right-hand pattern, landing. Same physics and controls as «Pilot». */
export class CircuitBot {
  phase: BotPhase = 'takeoff';

  /** side of the pattern: 1 = right of the runway */
  constructor(private s: AircraftSpec, private env: Env, private runway: Runway, private side: 1 | -1 = 1) {}

  step(st: FlightState): Controls {
    const { s, env, runway, side } = this, { length, heading: rw } = runway.spec, half = length / 2;
    const { along, across } = runway.local(st.pos.x, st.pos.z), off = across * side;
    const { speed } = airData(st, env.wind), { heading, bank } = attitude(st.q), vs = stallSpeed(s, density(st.pos.y));
    const { height, rise } = groundBelow(st, s, env), big = isBig(s) ? 3.4 : 1, top = runway.surface(0) + (big > 1 ? 480 : 170);
    const track = Math.hypot(st.vel.x, st.vel.z) > 3 ? Math.atan2(st.vel.x, -st.vel.z) : heading;
    const turnTo = (h: number, max = 30 * DEG) => clamp(1.6 * angleDiff(track, h), -max, max);
    const hold = (y: number) => clamp((y - st.pos.y) * 0.012, -6 * DEG, 7 * DEG);
    const wide = 900 * big, far = half + 1500 * big;

    switch (this.phase) {
      case 'takeoff': {
        if (height > 15) this.phase = 'climb';
        const c = follow(st, s, env, { climb: 6 * DEG, bank: 0, speed: 0, flaps: 0.5, boost: true });
        const line = clamp(angleDiff(heading, rw) * 2 - across * 0.03, -0.6, 0.6);
        return st.onGround ? { ...c, roll: 0, pitch: speed > vs * Math.max(1.05, liftOff(s)) ? rotatePitch(st, c.pitch) : 0, yaw: line } : c;
      }
      case 'climb':
        if (along > half + 500) this.phase = 'crosswind';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw), speed: vs * 1.6, flaps: 0, boost: st.pos.y < top - 30 });
      case 'crosswind':
        if (off > wide - 350 * big) this.phase = 'downwind';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw + (side * Math.PI) / 2), speed: vs * 1.6, flaps: 0 });
      case 'downwind':
        if (along < -far + 300 * big) this.phase = 'base';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw + Math.PI + side * clamp(((off - wide) * 0.002) / big, -0.5, 0.5)), speed: vs * 1.6, flaps: 0 });
      case 'base':
        if (off < 420 * big) this.phase = 'final';
        return follow(st, s, env, { climb: hold(top - 40 * (big > 1 ? 2 : 1)), bank: turnTo(rw - (side * Math.PI) / 2), speed: vs * 1.45, flaps: 0.5 });
      case 'final': {
        if (st.onGround) this.phase = 'rollout';
        const g = glidePath(st, s, runway);
        let { climb } = g;
        if (height < 40) climb = Math.max(climb, Math.atan2(rise + flareSink(height), speed));
        const c = follow(st, s, env, { climb, bank: g.bank, speed: vs * 1.25, flaps: 1 });
        if (height < 4) {
          // straight along the runway, even if the wind comes from the side
          c.throttle = 0;
          c.yaw = clamp(c.yaw + angleDiff(heading, rw) * 4, -1, 1);
        }
        return c;
      }
      default:
        if (speed < 0.5) this.phase = 'done';
        return { roll: -bank, pitch: 0, yaw: clamp(angleDiff(heading, rw) * 2 - across * 0.03, -0.6, 0.6), throttle: 0, flaps: 1, brake: true };
    }
  }
}
