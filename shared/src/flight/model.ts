import { isBig, span, type AircraftSpec } from '../aircraft/spec';
import { clamp, cross, dot, inverse, normalize3, quatIntegrate, quatMul, rotate, vec3, type Quat, type Vec3 } from '../math';
import type { HeightField, Obstacle } from '../terrain/heightField';
import { TOWER, towerHalf } from '../terrain/landuse';
import { isHeli, stepHeli } from './heli';
import { TUNING as T } from './tuning';

export const G = 9.81;
export const DT = 1 / 60;
/** the struts are stiff: several small steps per tick */
const SUB = 4;

/** What the pilot (or the assistant in front) commands. Angles of the stick −1..1. */
export interface Controls {
  /** right positive */
  roll: number;
  /** pull = nose up positive */
  pitch: number;
  /** right positive */
  yaw: number;
  throttle: number;
  /** 0, 0.5, 1 */
  flaps: number;
  brake: boolean;
  /** retractable gear: wheels out? (yes if missing) */
  gear?: boolean;
}

/** ground: flown into it, hard: came down too fast on the wheels */
/** … gear: on the belly along a runway */
export type CrashCause = 'ground' | 'water' | 'hard' | 'gear' | 'wheels' | 'tanker' | Obstacle;

export interface FlightState {
  pos: Vec3;
  vel: Vec3;
  /** body → world */
  q: Quat;
  /** body rates: x nose up, y nose left, z roll left (right-handed) */
  rate: Vec3;
  /** engine 0..1, follows the throttle */
  power: number;
  flaps: number;
  onGround: boolean;
  crashed: boolean;
  /** why, once crashed */
  cause?: CrashCause;
  /** sink rate of the last touchdown (m/s), −1 before the first one */
  touchdown: number;
  /** ticks in the air since the last contact */
  airTicks: number;
  /** retractable gear: 1 = out and locked, 0 = in */
  gear?: number;
  /** glider: hangs on the tow plane */
  tow?: boolean;
}

export interface Air {
  speed: number;
  alpha: number;
  beta: number;
}

export const density = (h: number) => 1.225 * Math.exp(-h / 8500);
export const liftSlope = (s: AircraftSpec) => (2 * Math.PI) / (1 + 2 / s.aspect);
export const clMaxAt = (s: AircraftSpec, flaps: number) => s.clMax + (s.clMaxFlaps - s.clMax) * flaps;
/** Angle of attack at which the wing stalls; flaps add lift at the same angle. */
export const stallAngle = (s: AircraftSpec) => s.clMax / liftSlope(s) - T.alpha0;
export const stallSpeed = (s: AircraftSpec, rho = 1.225, flaps = 0) => Math.sqrt((2 * s.mass * G) / (rho * s.wingArea * clMaxAt(s, flaps)));

export function liftCoefficient(s: AircraftSpec, alpha: number, flaps: number) {
  const a = liftSlope(s), extra = clMaxAt(s, flaps) - s.clMax, limit = stallAngle(s);
  if (alpha > limit) {
    const top = s.clMax + extra, t = clamp((alpha - limit) / T.stallWidth, 0, 1), soft = t * t * (3 - 2 * t);
    const after = top * (1 - (1 - T.stallLift) * soft);
    return after * Math.max(0, Math.cos(clamp(alpha - limit - T.stallWidth, 0, Math.PI / 2)));
  }
  return Math.max(-0.8 * s.clMax, a * (alpha + T.alpha0) + extra);
}

export function dragCoefficient(s: AircraftSpec, cl: number, alpha: number, flaps: number, ground = 1) {
  const over = clamp((Math.abs(alpha) - stallAngle(s)) / T.stallWidth, 0, 4);
  return s.cd0 + (ground * cl * cl) / (Math.PI * s.aspect * s.oswald) + s.cdFlaps * flaps + T.stallDrag * Math.min(1, over * 0.25);
}

export const thrust = (s: AircraftSpec, speed: number, power: number) => {
  if (s.jet) return s.jet.dry * Math.min(1, power / T.burner) + (s.jet.full - s.jet.dry) * Math.max(0, (power - T.burner) / (1 - T.burner));
  return Math.min(s.thrustMax, (s.power * s.eta) / Math.max(1, speed)) * power;
};
/** Position of the lever for this thrust (N). */
export function leverFor(s: AircraftSpec, speed: number, force: number) {
  if (!s.jet) return force / thrust(s, speed, 1);
  const more = force - s.jet.dry;
  return more <= 0 ? (force / s.jet.dry) * T.burner : s.jet.full > s.jet.dry ? T.burner + (more / (s.jet.full - s.jet.dry)) * (1 - T.burner) : 1;
}
/** Speed of sound (m/s): falls with the temperature up to 11 km. */
export const soundSpeed = (h: number) => 340.3 * Math.sqrt(Math.max(216.65, 288.15 - 0.0065 * h) / 288.15);
/** height from which the greatest Mach number is reached (m) */
const THIN = 12000;

/** Drag coefficient of a jet near its greatest speed, and of the sound barrier for those that get through. */
export function waveDrag(s: AircraftSpec, speed: number, h: number) {
  if (!s.jet) return 0;
  const { mach, limit } = s.jet, over = (top: number) => T.waveDrag * Math.max(0, speed / top - 0.85) ** 2;
  if (!mach) return over(limit);
  const sound = soundSpeed(h), t = clamp((speed / sound - 0.88) / 0.12, 0, 1);
  return mach.barrier * t * t * (3 - 2 * t) + over(sound * (mach.low + (mach.high - mach.low) * clamp(h / THIN, 0, 1)));
}

/** Induced drag shrinks close to the ground (h: height of the wing). */
export function groundEffect(h: number, b: number) {
  const x = (16 * Math.max(0.2, h)) / b;
  return (x * x) / (1 + x * x);
}

export function airData(st: FlightState, wind: Vec3): Air {
  const va = vec3(st.vel.x - wind.x, st.vel.y - wind.y, st.vel.z - wind.z), b = rotate(inverse(st.q), va), speed = Math.hypot(va.x, va.y, va.z);
  if (speed < 0.5) return { speed, alpha: 0, beta: 0 };
  return { speed, alpha: Math.atan2(-b.y, -b.z), beta: Math.asin(clamp(b.x / speed, -1, 1)) };
}

/** Height of the centre of mass with all wheels on level ground. */
export const standHeight = (s: AircraftSpec) => -s.wheels[0].y - T.strutSag;

export interface Env {
  field: HeightField;
  wind: Vec3;
}

/** A seaplane over water: floats carry it there. */
export const afloat = (st: FlightState, s: AircraftSpec, field: HeightField) => s.floats !== undefined && field.isWater(st.pos.x, st.pos.z);
/** Height of the centre of mass at rest on the water. */
export const floatHeight = (s: AircraftSpec) => -s.floats![0].y - T.floatSag * 0.87;

/** One tick of 1/60 s. `gentle`: no crashes, the ground pushes the aircraft away («Einfach»). */
export function stepFlight(st: FlightState, c: Controls, s: AircraftSpec, env: Env, gentle: boolean) {
  if (st.crashed) return;
  if (isHeli(s)) return stepHeli(st, c, s, env, gentle);
  if (s.glider) holdTow(st, c, s, env.field);
  const h = DT / SUB, { field, wind } = env;
  st.power += (clamp(c.throttle, 0, 1) - st.power) * Math.min(1, T.throttleLag * DT);
  st.flaps += clamp(clamp(c.flaps, 0, 1) - st.flaps, -T.flapSpeed * DT, T.flapSpeed * DT);
  if (s.gearDrag !== undefined) {
    // on the ground the lever is locked, floating it is free
    const out = c.gear !== false || (st.onGround && !afloat(st, s, field));
    st.gear = clamp((st.gear ?? 1) + (out ? 1 : -1) * T.gearSpeed * DT, 0, 1);
  }
  const wasAir = st.airTicks, sinkBefore = -st.vel.y;
  let touched = false;
  for (let i = 0; i < SUB && !st.crashed; i++) touched = substep(st, c, s, field, wind, h, gentle) || touched;
  if (touched) {
    const n = field.normalAt(st.pos.x, st.pos.z);
    // a hop of less than half a second is part of the same landing
    if (wasAir > 30) {
      // sink rate towards the ground, also on a slope
      st.touchdown = Math.max(0, sinkBefore * n.y - st.vel.x * n.x - st.vel.z * n.z);
      // wheels that are out turn a seaplane over
      if (!gentle && field.isWater(st.pos.x, st.pos.z) && (!s.floats || st.gear! > 0.05)) crash(st, s.floats ? 'wheels' : 'water');
      else if (!gentle && st.touchdown > T.crashSink) crash(st, 'hard');
    }
    st.airTicks = 0;
  } else st.airTicks++;
  st.onGround = touched;
  if (gentle) avoidTower(st, field);
  else if (!st.crashed) {
    const wing = rotate(st.q, vec3(span(s) * 0.48, 0, 0)), { x, y, z } = st.pos;
    for (const k of [0, 1, -1]) {
      const hit = field.obstacleAt(x + wing.x * k, y + wing.y * k, z + wing.z * k);
      if (hit) return crash(st, hit);
    }
  }
}

/** The rope lets go high enough or with the brake; standing on a runway the glider is hooked up again. */
function holdTow(st: FlightState, c: Controls, s: AircraftSpec, field: HeightField) {
  const { x, y, z } = st.pos;
  if (st.tow && !st.onGround && (c.brake || y + s.wheels[0].y - field.heightAt(x, z) > T.towHeight)) st.tow = false;
  else if (!st.tow && st.onGround && Math.hypot(st.vel.x, st.vel.z) < 0.5 && field.runways.some((r) => r.contains(x, z, 0))) st.tow = true;
}

/** «Einfach»: the aircraft is led around the tower, and pushed away if it still gets too close. */
export function avoidTower(st: FlightState, field: HeightField) {
  const dx = st.pos.x - TOWER.x, dz = st.pos.z - TOWER.z, d = Math.hypot(dx, dz);
  if (d > 160) return;
  const h = st.pos.y - field.heightAt(TOWER.x, TOWER.z);
  if (h > TOWER.height + 15) return;
  const keep = towerHalf(Math.min(h, TOWER.height)) * 1.42 + 14, v = Math.hypot(st.vel.x, st.vel.z) || 1, ux = st.vel.x / v, uz = st.vel.z / v;
  // side on which the tower is passed: miss > 0 leaves it on the left
  const ahead = -(dx * ux + dz * uz), miss = dz * ux - dx * uz;
  if (ahead > 0 && Math.abs(miss) < keep + 8) {
    const a = (miss < 0 ? 1 : -1) * 1.2 * DT, c = Math.cos(a), k = Math.sin(a);
    st.vel = vec3(st.vel.x * c + st.vel.z * k, st.vel.y, st.vel.z * c - st.vel.x * k);
    st.q = quatMul({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }, st.q);
  }
  if (d >= keep || d < 0.01) return;
  const nx = dx / d, nz = dz / d, into = Math.min(0, st.vel.x * nx + st.vel.z * nz);
  st.pos.x = TOWER.x + nx * keep;
  st.pos.z = TOWER.z + nz * keep;
  st.vel.x -= nx * into;
  st.vel.z -= nz * into;
}

export function crash(st: FlightState, cause: CrashCause) {
  st.crashed = true;
  st.cause = cause;
  st.vel = vec3();
  st.rate = vec3();
}

function substep(st: FlightState, c: Controls, s: AircraftSpec, field: HeightField, wind: Vec3, h: number, gentle: boolean) {
  const { speed, alpha, beta } = airData(st, wind), rho = density(st.pos.y), q = 0.5 * rho * speed * speed * s.wingArea;
  const right = rotate(st.q, vec3(1, 0, 0)), nose = rotate(st.q, vec3(0, 0, -1)), up = rotate(st.q, vec3(0, 1, 0));
  const ground = field.heightAt(st.pos.x, st.pos.z);

  // ---------- forces of the air
  const f = vec3(0, -s.mass * G, 0);
  const add = (d: Vec3, k: number) => {
    f.x += d.x * k;
    f.y += d.y * k;
    f.z += d.z * k;
  };
  if (!s.glider || st.tow) add(nose, thrust(s, speed, st.power));
  if (speed > 0.5) {
    const v = vec3((st.vel.x - wind.x) / speed, (st.vel.y - wind.y) / speed, (st.vel.z - wind.z) / speed);
    const cl = liftCoefficient(s, alpha, st.flaps), brake = c.brake ? T.airbrakeDrag : 0;
    const cd = dragCoefficient(s, cl, alpha, st.flaps, groundEffect(st.pos.y + 0.8 - ground, span(s))) + T.sideDrag * beta * beta + brake + waveDrag(s, speed, st.pos.y) + (s.gearDrag ?? 0) * (st.gear ?? 0);
    add(normalize3(cross(right, v)), q * cl);
    add(v, -q * cd);
    add(normalize3(cross(v, up)), -q * T.sideForce * beta);
  }

  // ---------- turning: the stick commands rates, the airflow makes them possible
  const vs = stallSpeed(s, rho), grip = clamp((speed / (vs * T.controlSpeed)) ** 2, 0, 1), lag = Math.min(1, T.rateLag * grip * h);
  const over = clamp((alpha - stallAngle(s)) / T.stallWidth, 0, 1), under = clamp((-alpha - 0.2) / 0.2, 0, 1);
  const want = vec3(
    clamp(c.pitch, -1, 1) * s.pitchRate - over * T.stallPitch + under * T.stallPitch,
    -clamp(c.yaw, -1, 1) * s.yawRate - beta * T.weathervane,
    -clamp(c.roll, -1, 1) * s.rollRate - over * T.stallRoll * (right.y > 0 ? -1 : 1),
  );
  st.rate.x += (want.x - st.rate.x) * lag;
  st.rate.y += (want.y - st.rate.y) * lag;
  st.rate.z += (want.z - st.rate.z) * lag;

  // ---------- wheels: springs along the ground normal
  let touched = false;
  const n = field.normalAt(st.pos.x, st.pos.z, 2), k = (s.mass * G) / 3 / T.strutSag, damp = 2 * T.strutDamping * Math.sqrt((k * s.mass) / 3);
  // radii of gyration grow with the span
  const r = span(s) / 11, inertia = vec3(s.mass * (1.6 * r) ** 2, s.mass * (2 * r) ** 2, s.mass * (1.5 * r) ** 2);
  let load = 0, wet = false;
  const press = (w: Vec3, k: number, damp: number, float: boolean) => {
    const p = rotate(st.q, w), gap = (st.pos.y + p.y - field.heightAt(st.pos.x + p.x, st.pos.z + p.z)) * n.y;
    if (gap >= 0 || (s.floats && field.isWater(st.pos.x + p.x, st.pos.z + p.z) !== float)) return;
    touched = true;
    wet ||= float;
    const turn = cross(rotate(st.q, st.rate), p), into = -dot(n, vec3(st.vel.x + turn.x, st.vel.y + turn.y, st.vel.z + turn.z));
    const push = clamp(k * -gap + damp * into, 0, s.mass * G * 5);
    load += push;
    add(n, push);
    const torque = cross(w, rotate(inverse(st.q), vec3(n.x * push, n.y * push, n.z * push)));
    st.rate.x += (torque.x / inertia.x) * h;
    st.rate.y += (torque.y / inertia.y) * h;
    st.rate.z += (torque.z / inertia.z) * h;
  };
  if (st.pos.y - ground < 12) {
    if ((st.gear ?? 1) > 0.95) for (const w of s.wheels) press(w, k, damp, false);
    // the two keels at the step carry nearly all of it
    const kf = (s.mass * G) / 2 / T.floatSag;
    for (const w of s.floats ?? []) press(w, kf, 2 * T.floatDamping * Math.sqrt((kf * s.mass) / 4), true);
  }
  if (touched) {
    // friction acts on the centre of mass: no ground loops, no nose-overs
    const fwd = normalize3(cross(n, right)), side = normalize3(cross(fwd, n));
    const vf = dot(st.vel, fwd), vs2 = dot(st.vel, side), fast = Math.abs(vf), hump = fast / T.floatHumpSpeed;
    const mu = wet ? T.floatDrag * Math.min(1, fast / 3) + T.floatHump * hump * Math.exp(1 - hump) + (c.brake ? T.floatBrake * Math.min(1, fast / 3) : 0) : T.rolling + (c.brake ? T.braking : 0);
    const stop = (Math.abs(vf) * s.mass) / h;
    add(fwd, -Math.sign(vf) * Math.min(stop, mu * load));
    add(side, clamp(-vs2 * s.mass * T.sideGrip, -load * 0.9, load * 0.9));
    // nose or tail wheel steers, less the faster it rolls
    const steer = -clamp(c.yaw, -1, 1) * T.groundTurn * clamp(vf / 4, -1, 1) * clamp(14 / Math.max(14, Math.abs(vf)), 0, 1);
    st.rate.y += (steer - st.rate.y) * Math.min(1, 5 * h);
    st.rate.z -= st.rate.z * Math.min(1, 2 * h);
    st.rate.x -= st.rate.x * Math.min(1, 2 * h);
  }

  st.vel.x += (f.x / s.mass) * h;
  st.vel.y += (f.y / s.mass) * h;
  st.vel.z += (f.z / s.mass) * h;
  st.pos.x += st.vel.x * h;
  st.pos.y += st.vel.y * h;
  st.pos.z += st.vel.z * h;
  st.q = quatIntegrate(st.q, st.rate, h);

  // ---------- body against the ground
  if (st.pos.y - ground < Math.max(14, isBig(s) ? span(s) * 0.6 : 0)) {
    let deep = 0;
    for (const p0 of s.hull) {
      const p = rotate(st.q, p0);
      deep = Math.max(deep, field.heightAt(st.pos.x + p.x, st.pos.z + p.z) - st.pos.y - p.y);
    }
    // the keels only float on water
    for (const p0 of s.floats ?? []) {
      const p = rotate(st.q, p0), x = st.pos.x + p.x, z = st.pos.z + p.z;
      if (!field.isWater(x, z)) deep = Math.max(deep, field.heightAt(x, z) - st.pos.y - p.y);
    }
    if (deep > 0.05) {
      if (!gentle) crash(st, field.isWater(st.pos.x, st.pos.z) ? 'water' : st.gear !== undefined && st.gear < 0.95 && right.y ** 2 < 0.05 && field.runways.some((r) => r.contains(st.pos.x, st.pos.z, 20)) ? 'gear' : 'ground');
      else {
        // pushed out, bounces and levels off
        st.pos.y += deep;
        const into = dot(st.vel, n);
        if (into < 2) for (const a of ['x', 'y', 'z'] as const) st.vel[a] += n[a] * (2 - into);
        st.rate = vec3(-nose.y * 2, 0, -right.y * 2);
        touched = true;
      }
    }
  }
  return touched;
}
