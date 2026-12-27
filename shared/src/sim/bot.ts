import type { AircraftSpec } from '../aircraft/spec';
import { flareSink, follow, groundBelow, rotatePitch } from '../flight/assist';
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
    const { height, rise } = groundBelow(st, s, env), top = runway.surface(0) + 170;
    const track = Math.hypot(st.vel.x, st.vel.z) > 3 ? Math.atan2(st.vel.x, -st.vel.z) : heading;
    const turnTo = (h: number, max = 30 * DEG) => clamp(1.6 * angleDiff(track, h), -max, max);
    const hold = (y: number) => clamp((y - st.pos.y) * 0.012, -6 * DEG, 7 * DEG);
    const wide = 900, far = half + 1500;

    switch (this.phase) {
      case 'takeoff': {
        if (height > 15) this.phase = 'climb';
        const c = follow(st, s, env, { climb: 6 * DEG, bank: 0, speed: 0, flaps: 0.5, boost: true });
        const line = clamp(angleDiff(heading, rw) * 2 - across * 0.03, -0.6, 0.6);
        return st.onGround ? { ...c, roll: 0, pitch: speed > vs * 1.05 ? rotatePitch(st, c.pitch) : 0, yaw: line } : c;
      }
      case 'climb':
        if (along > half + 500) this.phase = 'crosswind';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw), speed: vs * 1.6, flaps: 0, boost: st.pos.y < top - 30 });
      case 'crosswind':
        if (off > wide - 350) this.phase = 'downwind';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw + (side * Math.PI) / 2), speed: vs * 1.6, flaps: 0 });
      case 'downwind':
        if (along < -far + 300) this.phase = 'base';
        return follow(st, s, env, { climb: hold(top), bank: turnTo(rw + Math.PI + side * clamp((off - wide) * 0.002, -0.5, 0.5)), speed: vs * 1.6, flaps: 0 });
      case 'base':
        if (off < 420) this.phase = 'final';
        return follow(st, s, env, { climb: hold(top - 40), bank: turnTo(rw - (side * Math.PI) / 2), speed: vs * 1.45, flaps: 0.5 });
      case 'final': {
        if (st.onGround) this.phase = 'rollout';
        const aim = -half + 70, path = runway.surface(aim) + Math.max(0, aim - along) * Math.tan(4 * DEG) - s.wheels[0].y;
        let climb = clamp(-4 * DEG + (path - st.pos.y) * 0.012, -9 * DEG, 3 * DEG);
        if (height < 40) climb = Math.max(climb, Math.atan2(rise + flareSink(height), speed));
        const c = follow(st, s, env, { climb, bank: turnTo(rw - clamp(across * 0.006, -0.7, 0.7), height < 15 ? 8 * DEG : 30 * DEG), speed: vs * 1.25, flaps: 1 });
        if (height < 4) c.throttle = 0;
        return c;
      }
      default:
        if (speed < 0.5) this.phase = 'done';
        return { roll: -bank, pitch: 0, yaw: clamp(angleDiff(heading, rw) * 2 - across * 0.03, -0.6, 0.6), throttle: 0, flaps: 1, brake: true };
    }
  }
}
