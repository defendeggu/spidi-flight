import type { AircraftSpec } from '../aircraft/spec';
import { attitude, clamp, DEG } from '../math';
import { airData, clMaxAt, density, dragCoefficient, G, liftSlope, stallAngle, stallSpeed, thrust, type Controls, type Env, type FlightState } from './model';
import { TUNING as T } from './tuning';

/** Where the aircraft should go; `follow` turns it into stick movements. */
export interface Aim {
  /** climb angle of the path (rad) */
  climb: number;
  /** bank, right positive (rad) */
  bank: number;
  speed: number;
  flaps: number;
  /** full power, whatever the speed */
  boost?: boolean;
}

/**
 * Controller in front of the physics (concept 3.2): computes the angle of attack a flight path needs and never
 * asks for more than the wing can do. Used by «Einfach» and by the bot.
 */
export function follow(st: FlightState, s: AircraftSpec, env: Env, aim: Aim): Controls {
  const { speed, alpha } = airData(st, env.wind), { bank } = attitude(st.q), rho = density(st.pos.y);
  const v = Math.max(speed, 8), path = Math.asin(clamp(st.vel.y / Math.max(8, Math.hypot(st.vel.x, st.vel.y, st.vel.z)), -1, 1));
  const q = 0.5 * rho * v * v * s.wingArea, extra = clMaxAt(s, st.flaps) - s.clMax;

  const turnUp = clamp(T.easyPathGain * (aim.climb - path), (-0.6 * G) / v, (1.2 * G) / v);
  const load = ((v * turnUp) / G + Math.cos(path)) / Math.max(0.35, Math.cos(bank));
  const need = ((load * s.mass * G) / q - extra) / liftSlope(s) - T.alpha0;
  const target = clamp(need, -7 * DEG, stallAngle(s) - 3 * DEG);
  const turn = (G * Math.tan(clamp(bank, -70 * DEG, 70 * DEG))) / v;
  const pitch = T.easyAlphaGain * (target - alpha) + turnUp * Math.cos(bank) + turn * Math.sin(bank);

  const cl = clamp((load * s.mass * G) / q, 0, clMaxAt(s, st.flaps));
  const drag = q * dragCoefficient(s, cl, target, st.flaps) + s.mass * G * Math.sin(aim.climb);
  return {
    roll: clamp((T.easyBankGain * (aim.bank - bank)) / s.rollRate, -1, 1),
    pitch: clamp(pitch / s.pitchRate, -1, 1),
    yaw: clamp((turn * Math.cos(bank)) / s.yawRate, -1, 1),
    throttle: aim.boost ? 1 : clamp(drag / thrust(s, v, 1) + 0.12 * (aim.speed - speed), 0, 1),
    flaps: aim.flaps,
    brake: false,
  };
}

/** Lowest allowed climb rate close to the ground: the lower, the gentler (flare). `height`: wheels above the ground. */
export const flareSink = (height: number) => -Math.max(0.45, height * 0.27);

/** Height of the lowest wheel above the ground, and how fast the ground rises under the flight path (m/s). */
export function groundBelow(st: FlightState, s: AircraftSpec, env: Env) {
  const { field } = env, h0 = field.heightAt(st.pos.x, st.pos.z);
  const rise = (field.heightAt(st.pos.x + st.vel.x, st.pos.z + st.vel.z) - h0);
  return { height: st.pos.y + s.wheels[0].y - h0, rise };
}

/** Raising the nose for take-off, not so far that the tail hits the runway. */
export const rotatePitch = (st: FlightState, pitch: number) => Math.min(pitch, (11 * DEG - attitude(st.q).pitch) * 4);

/** What the sticks and buttons say, the same for both ways of flying. */
export interface PlayerInput {
  /** right positive */
  roll: number;
  /** up = climb («Einfach») or pull («Pilot») positive */
  pitch: number;
  yaw: number;
  /** more / less power −1..1 */
  gas: number;
  boost: boolean;
  brake: boolean;
  /** flap steps 0..2 («Pilot») */
  flaps: number;
}
export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({ roll: 0, pitch: 0, yaw: 0, gas: 0, boost: false, brake: false, flaps: 0 });

/** «Einfach»: the sticks set bank and climb, everything else is automatic. */
export function assist(st: FlightState, s: AircraftSpec, env: Env, input: PlayerInput): Controls {
  const { speed } = airData(st, env.wind), vs = stallSpeed(s, density(st.pos.y)), { field } = env;
  const slow = clamp(Math.max(-input.gas, input.brake ? 1 : 0), 0, 1), fast = input.boost || input.gas > 0.1;

  if (st.onGround) {
    // stays put until the player opens the throttle, then takes off by itself
    const c = follow(st, s, env, { climb: 7 * DEG, bank: 0, speed: vs * T.easyCruise, flaps: 0.5, boost: true });
    const lift = fast && speed > vs * 1.02;
    return { ...c, roll: 0, pitch: lift ? rotatePitch(st, c.pitch) : 0, yaw: clamp(input.roll + input.yaw, -1, 1), throttle: fast ? 1 : 0, flaps: 0.5, brake: slow > 0.3 };
  }

  const { height, rise } = groundBelow(st, s, env), overWater = field.isWater(st.pos.x, st.pos.z);
  const landing = slow > 0.3 && !overWater;
  let climb = input.pitch * T.easyClimb;
  // look ahead along the path and climb in time
  const v = Math.max(10, Math.hypot(st.vel.x, st.vel.z)), room = landing ? 0 : T.easyClearance;
  for (let t = 0.5; t <= T.easyLook; t += 0.5) {
    const h = field.heightAt(st.pos.x + st.vel.x * t, st.pos.z + st.vel.z * t) + room * Math.min(1, t / 2) - s.wheels[0].y;
    if (!landing || t <= 3) climb = Math.max(climb, Math.min(20 * DEG, Math.atan2(h - st.pos.y, v * t)));
  }
  if (landing && height < 80) climb = Math.max(climb, Math.atan2(rise + flareSink(height), v));
  // never slower than the wing allows
  climb = Math.min(climb, Math.max(-12 * DEG, (speed / vs - 1.12) * 1.1));
  // close to the ground the wings stay level enough
  const bank = clamp(input.roll, -1, 1) * T.easyBank * clamp(height / 25, 0.12, 1);
  const cruise = vs * (T.easyCruise + (T.easySlow - T.easyCruise) * slow);
  const c = follow(st, s, env, { climb, bank, speed: cruise, flaps: slow > 0.3 ? (height < 150 ? 1 : 0.5) : speed < vs * 1.35 ? 0.5 : 0, boost: fast });
  if (landing && height < 4) c.throttle = 0;
  c.brake = slow > 0.3 && speed > vs * 1.6;
  c.yaw = clamp(c.yaw + input.yaw * 0.5, -1, 1);
  return c;
}
