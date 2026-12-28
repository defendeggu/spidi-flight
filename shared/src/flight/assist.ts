import { isBig, type AircraftSpec } from '../aircraft/spec';
import { angleDiff, attitude, clamp, DEG } from '../math';
import type { Runway } from '../terrain/runway';
import { assistHeli, isHeli } from './heli';
import { afloat, airData, clMaxAt, density, dragCoefficient, G, leverFor, liftSlope, stallAngle, stallSpeed, waveDrag, type Controls, type Env, type FlightState } from './model';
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

  const turnUp = clamp(T.easyPathGain * (aim.climb - path), (-0.6 * G) / v, ((s.pull ?? 1.2) * G) / v);
  const load = ((v * turnUp) / G + Math.cos(path)) / Math.max(0.35, Math.cos(bank));
  const need = ((load * s.mass * G) / q - extra) / liftSlope(s) - T.alpha0;
  const target = clamp(need, -7 * DEG, stallAngle(s) - 3 * DEG);
  const turn = (G * Math.tan(clamp(bank, -70 * DEG, 70 * DEG))) / v;
  let pitch = T.easyAlphaGain * (target - alpha) + turnUp * Math.cos(bank) + turn * Math.sin(bank);
  // a long tail stays clear of the runway
  if (isBig(s) && st.pos.y + s.wheels[0].y - env.field.heightAt(st.pos.x, st.pos.z) < 6) pitch = Math.min(pitch, (TAIL - attitude(st.q).pitch) * 1.5);

  const cl = clamp((load * s.mass * G) / q, 0, clMaxAt(s, st.flaps));
  const drag = q * (s.gearDrag === undefined ? dragCoefficient(s, cl, target, st.flaps) : dragCoefficient(s, cl, target, st.flaps) + waveDrag(s, v, st.pos.y) + s.gearDrag * (st.gear ?? 0)) + s.mass * G * Math.sin(aim.climb);
  return {
    roll: clamp((T.easyBankGain * (aim.bank - bank)) / s.rollRate, -1, 1),
    pitch: clamp(pitch / s.pitchRate, -1, 1),
    yaw: clamp((turn * Math.cos(bank)) / s.yawRate, -1, 1),
    throttle: aim.boost ? 1 : clamp(leverFor(s, v, drag) + 0.12 * (aim.speed - speed), 0, 1),
    flaps: aim.flaps,
    brake: false,
    ...(s.gearDrag !== undefined && { gear: gearOut(st, s, env, speed / stallSpeed(s, rho)) }),
  };
}

/** Wheels for those who do not think of them: in once it is fast and off the ground, out for the approach. `fast`: multiple of the stall speed */
export function gearOut(st: FlightState, s: AircraftSpec, env: Env, fast: number) {
  const { x, z } = st.pos;
  if (s.floats) {
    // out only for land: low over a meadow, or lined up with a runway
    if (st.onGround) return !afloat(st, s, env.field);
    const up = st.pos.y + s.wheels[0].y - env.field.heightAt(x, z);
    return (up < 60 && !env.field.isWater(x, z) && !env.field.isWater(x + st.vel.x * 3, z + st.vel.z * 3)) || (up < 250 && fast < 1.7 && !!runwayAhead(st, env.field.runways));
  }
  const out = (st.gear ?? 1) > 0.5, h = st.pos.y + s.wheels[0].y - env.field.heightAt(st.pos.x, st.pos.z);
  return out ? h < 20 || fast < 1.55 : fast < 1.48 && h < 500;
}

/** Lowest allowed climb rate close to the ground: the lower, the gentler (flare). `height`: wheels above the ground. */
export const flareSink = (height: number) => -Math.max(0.45, height * 0.27);

/** Height of the lowest wheel above the ground, and how fast the ground rises under the flight path (m/s). */
export function groundBelow(st: FlightState, s: AircraftSpec, env: Env) {
  const { field } = env, h0 = field.heightAt(st.pos.x, st.pos.z);
  const rise = (field.heightAt(st.pos.x + st.vel.x, st.pos.z + st.vel.z) - h0);
  return { height: st.pos.y + s.wheels[0].y - h0, rise };
}

const TAIL = 9 * DEG;
/** Speed for take-off, as a multiple of the stall speed. */
export const liftOff = (s: AircraftSpec) => (isBig(s) ? 1.2 : 1.02);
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
  /** flap steps 0..2 («Pilot», or with `manual`) */
  flaps: number;
  /** «Einfach»: flaps by hand */
  manual?: boolean;
  /** «Pilot»: wheels in */
  gearUp?: boolean;
  /** a parachutist jumps */
  drop?: boolean;
  /** «Einfach»: led to the runway ahead while flying slowly */
  guide?: boolean;
}
export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({ roll: 0, pitch: 0, yaw: 0, gas: 0, boost: false, brake: false, flaps: 0 });

/** slope of the approach, and where on the runway it ends (m from its beginning); the flare carries the aircraft further */
export const GLIDE = 4 * DEG;
export const GLIDE_END = 70;

/** Path to a landing: climb angle and bank towards the centre line and the slope, `yaw` along the runway once rolling. */
export function glidePath(st: FlightState, s: AircraftSpec, runway: Runway) {
  const { length, heading: rw } = runway.spec, { along, across } = runway.local(st.pos.x, st.pos.z), aim = -length / 2 + GLIDE_END;
  const path = runway.surface(aim) + Math.max(0, aim - along) * Math.tan(GLIDE) - s.wheels[0].y, height = st.pos.y + s.wheels[0].y - runway.surface(along);
  const heading = attitude(st.q).heading, track = Math.hypot(st.vel.x, st.vel.z) > 3 ? Math.atan2(st.vel.x, -st.vel.z) : heading;
  const max = height < 15 ? 8 * DEG : 30 * DEG;
  return {
    climb: clamp(-GLIDE + (path - st.pos.y) * 0.012, -9 * DEG, 3 * DEG),
    // the faster, the gentler towards the centre line, otherwise it swings
    bank: clamp((isBig(s) ? 2.8 : 1.6) * angleDiff(track, rw - clamp(across * (isBig(s) ? 0.003 : 0.006), -0.7, 0.7)), -max, max),
    yaw: clamp(angleDiff(heading, rw) * 2 - across * 0.03, -0.6, 0.6),
  };
}

/** The runway the aircraft is lined up with, roughly (landing aid). */
export function runwayAhead(st: FlightState, runways: readonly Runway[]) {
  return runways.find((r) => {
    if (r.pad) return false;
    const { along, across } = r.local(st.pos.x, st.pos.z), half = r.spec.length / 2, far = -half - along;
    return far < 4000 && along < half && Math.abs(across) < 50 + Math.max(0, far) * 0.3 && Math.abs(angleDiff(Math.atan2(st.vel.x, -st.vel.z), r.spec.heading)) < 55 * DEG;
  });
}

export const assistLimits = (s: AircraftSpec) => ({ bank: s.easyBank ?? T.easyBank, climb: T.easyClimb });

/** Help behind another aircraft: its speed, and the closer (`near` 0..1), the more also climb and bank. */
export interface Lead {
  near: number;
  climb: number;
  bank: number;
  speed: number;
}

/** «Einfach»: the sticks set bank and climb, everything else is automatic. */
export function assist(st: FlightState, s: AircraftSpec, env: Env, input: PlayerInput, lead: Lead | null = null): Controls {
  if (isHeli(s)) return assistHeli(st, s, env, input);
  const { speed } = airData(st, env.wind), vs = stallSpeed(s, density(st.pos.y)), { field } = env;
  const byHand = input.manual ? input.flaps / 2 : null;
  const slow = clamp(Math.max(-input.gas, input.brake ? 1 : 0), 0, 1), fast = input.boost || input.gas > 0.1;

  if (st.onGround) {
    // stays put until the player opens the throttle, then takes off by itself
    const c = follow(st, s, env, { climb: 7 * DEG, bank: 0, speed: vs * T.easyCruise, flaps: 0.5, boost: true });
    const lift = fast && speed > vs * liftOff(s);
    const ahead = input.guide && slow > 0.3 && speed > 3 ? runwayAhead(st, field.runways) : undefined;
    const yaw = ahead ? glidePath(st, s, ahead).yaw : 0;
    return { ...c, roll: 0, pitch: lift ? rotatePitch(st, c.pitch) : 0, yaw: clamp(input.roll + input.yaw + yaw, -1, 1), throttle: fast ? 1 : 0, flaps: byHand ?? 0.5, brake: slow > 0.3 };
  }

  const { height, rise } = groundBelow(st, s, env), overWater = field.isWater(st.pos.x, st.pos.z);
  // over water only towards a runway behind the shore
  const ahead = slow > 0.3 && input.guide ? runwayAhead(st, field.runways) : undefined;
  const landing = slow > 0.3 && (!overWater || !!ahead || !!s.floats);
  let climb = input.pitch * T.easyClimb, stick = input.roll;
  const free = s.glider && !st.tow, sail = vs * (slow > 0.3 ? T.easySlow : T.soarCruise + (input.pitch > 0 ? T.soarSlow - T.soarCruise : T.soarCruise - T.soarFast) * input.pitch);
  // without an engine the sticks set the speed; rising air carries the glider up on top
  const hold = clamp((speed - sail) * T.soarGain - 0.03 + env.wind.y / Math.max(15, speed), -12 * DEG, 16 * DEG);
  // «slower» opens the air brakes and comes down
  if (free) climb = slow > 0.3 ? Math.min(hold, -T.soarSink + climb * 0.3) : hold;
  else if (s.glider) climb = T.towClimb + climb * 0.4;
  if (ahead) {
    // the sticks still count, on top of the way to the runway
    const g = glidePath(st, s, ahead);
    climb = free ? Math.min(g.climb, hold + 2 * DEG) : g.climb + climb * 0.5;
    stick += g.bank / assistLimits(s).bank;
  }
  // look ahead along the path and climb in time
  const v = Math.max(10, Math.hypot(st.vel.x, st.vel.z)), room = landing ? 0 : T.easyClearance;
  const far = s.needs ? clamp(v / 10, T.easyLook, T.easyLookFar) : T.easyLook, steep = isBig(s) ? 35 * DEG : 20 * DEG;
  for (let t = 0.5; t <= far; t += 0.5) {
    const h = field.topAt(st.pos.x + st.vel.x * t, st.pos.z + st.vel.z * t) + room * Math.min(1, t / 2) - s.wheels[0].y;
    if (!landing || t <= 3) climb = Math.max(climb, Math.min(steep, Math.atan2(h - st.pos.y, v * t)));
  }
  // a glider cannot climb over a mountain: it turns to the lower side
  if (free && !landing && climb > hold + 3 * DEG) {
    const side = (a: number) => {
      const c = Math.cos(a), k = Math.sin(a), t = 4;
      return field.topAt(st.pos.x + (st.vel.x * c - st.vel.z * k) * t, st.pos.z + (st.vel.z * c + st.vel.x * k) * t);
    };
    stick += (side(0.9) < side(-0.9) ? 1 : -1) * clamp((climb - hold) / (12 * DEG), 0, 1.5);
  }
  if (landing && height < 80) climb = Math.max(climb, Math.atan2(rise + flareSink(height), v));
  // never slower than the wing allows
  climb = Math.min(climb, Math.max(-12 * DEG, (speed / vs - 1.12) * 1.1));
  // close to the ground the wings stay level enough
  const bank = clamp(stick, -1, 1) * assistLimits(s).bank * clamp(height / 25, 0.12, 1);
  const cruise = vs * (T.easyCruise + (T.easySlow - T.easyCruise) * slow);
  const c = follow(st, s, env, { climb, bank, speed: cruise, flaps: byHand ?? (slow > 0.3 ? (height < 150 ? 1 : 0.5) : speed < vs * 1.35 ? 0.5 : 0), boost: fast });
  if (lead) {
    const mix = (own: number, led: number) => own + (led - own) * lead.near;
    return { ...follow(st, s, env, { climb: mix(climb, lead.climb), bank: mix(bank, lead.bank), speed: lead.speed, flaps: 0 }), brake: speed > lead.speed + 8 };
  }
  if (landing && height < 4) c.throttle = 0;
  c.brake = slow > 0.3 && speed > vs * (free ? T.easySlow : 1.6);
  if (s.glider) {
    c.throttle = 1;
    // letting go of the rope
    if (st.tow) c.brake = input.brake || slow > 0.5;
  }
  c.yaw = clamp(c.yaw + input.yaw * 0.5, -1, 1);
  return c;
}
