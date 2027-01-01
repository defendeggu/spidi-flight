import { isBig, type AircraftSpec } from '../aircraft/spec';
import { attitude, clamp, DEG, rotate, vec3 } from '../math';
import { follow, groundBelow } from './assist';
import { isHeli } from './heli';
import { airData, density, DT, G, liftSlope, stallAngle, stallSpeed, type Controls, type Env, type FlightState } from './model';
import { TUNING as T } from './tuning';

export type FigureKind = 'loop' | 'left' | 'right';

/** Aircraft that fly figures with «Einfach»: no helicopter, and of the big ones only the fighter jets. */
export const aerobatic = (s: AircraftSpec) => !isHeli(s) && (!isBig(s) || s.pull !== undefined);

/** Enough air below, here and where the next seconds lead? */
export function highEnough(st: FlightState, s: AircraftSpec, env: Env) {
  const wheels = st.pos.y + s.wheels[0].y;
  if (groundBelow(st, s, env).height < T.figureHeight) return false;
  for (const t of [4, 8, 12]) if (wheels - env.field.topAt(st.pos.x + st.vel.x * t, st.pos.z + st.vel.z * t) < T.figureHeight / 2) return false;
  return true;
}

/**
 * A figure for «Einfach»: gathers speed, flies the loop or the roll with the same rudders as a pilot, and hands the
 * aircraft back to the assistant. Once begun it is flown to its end, so that nobody hangs upside down.
 */
export class Figure {
  private going = false;
  private ticks = 0;
  /** how far it has turned (rad) */
  private turned = 0;

  constructor(readonly kind: FigureKind) {}

  /** The rudders of this tick, or null once the figure is over. */
  step(st: FlightState, s: AircraftSpec, env: Env): Controls | null {
    const { speed, alpha } = airData(st, env.wind), rho = density(st.pos.y), vs = stallSpeed(s, rho), loop = this.kind === 'loop';
    this.ticks++;
    if (!this.going) {
      const need = vs * (loop ? T.loopSpeed : T.rollSpeed), { bank } = attitude(st.q), path = Math.asin(clamp(st.vel.y / Math.max(1, speed), -1, 1));
      if (this.ticks > 20 / DT || groundBelow(st, s, env).height < T.figureHeight * 0.6) return null;
      const ready = speed >= need && Math.abs(bank) < 8 * DEG && (loop ? path > -25 * DEG : path > T.rollClimb * 0.7);
      if (!ready) return { ...follow(st, s, env, { climb: speed < need ? -T.figureDive : loop ? 0 : T.rollClimb, bank: 0, speed: need, flaps: 0, boost: true }), ...(s.gearDrag !== undefined && { gear: false }) };
      this.going = true;
      this.ticks = 0;
    }
    this.turned += (loop ? st.rate.x : Math.abs(st.rate.z)) * DT;
    // a loop begun in a dive ends level
    if (this.turned > (loop ? 2.5 : 1.9) * Math.PI || this.ticks > 90 / DT || (loop && this.turned > 5.2 && st.vel.y > -0.03 * speed)) return null;

    const right = rotate(st.q, vec3(1, 0, 0)), up = rotate(st.q, vec3(0, 1, 0)), v = Math.max(speed, 8), q = 0.5 * rho * v * v * s.wingArea;
    // a loop pulls as hard as wing and pilot can take, a roll only carries the weight
    const load = loop ? T.loopLoad : clamp(up.y, -1, 1);
    const target = clamp((load * s.mass * G) / q / liftSlope(s) - T.alpha0, -8 * DEG, stallAngle(s) - 3 * DEG);
    const lift = Math.min(load, ((target + T.alpha0) * liftSlope(s) * q) / (s.mass * G));
    return {
      roll: loop ? clamp((right.y * (up.y < 0 ? -1 : 1) * 2.5) / s.rollRate, -1, 1) : this.kind === 'left' ? -1 : 1,
      pitch: clamp((T.easyAlphaGain * (target - alpha) + ((lift - up.y) * G) / v) / s.pitchRate, -1, 1),
      yaw: 0,
      // downhill without the engine, otherwise it ends much faster than it began
      throttle: loop && this.turned > 3.6 ? 0.3 : 1,
      flaps: 0,
      brake: false,
      ...(s.gearDrag !== undefined && { gear: false }),
    };
  }
}
