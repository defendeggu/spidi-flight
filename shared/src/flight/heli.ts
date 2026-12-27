import type { AircraftSpec, RotorSpec } from '../aircraft/spec';
import { attitude, clamp, DEG, quatFromAttitude, rotate, vec3 } from '../math';
import type { PlayerInput } from './assist';
import { avoidTower, crash, density, DT, G, type Controls, type Env, type FlightState } from './model';
import { TUNING as T } from './tuning';

/** Air for which `lift` is given: the height of the Seetal. A function, because model.ts and this file need each other. */
const home = () => density(450);
/** length of the rope of the winch (m); `flaps` is the share that is let out */
export const ROPE = 45;
/** the hook stays this far above the ground */
const HOOK_CLEAR = 0.8;

export interface HeliSpec extends AircraftSpec {
  rotor: RotorSpec;
}
export const isHeli = (s: AircraftSpec): s is HeliSpec => s.rotor !== undefined;

/** Collective that carries the helicopter at this height, wings level. */
export const hoverPower = (s: HeliSpec, height = 450) => home() / density(height) / s.rotor.lift;

/** Speeds along the nose and to the right, level with the ground, relative to the air. */
function drift(st: FlightState, env: Env, heading: number) {
  const x = st.vel.x - env.wind.x, z = st.vel.z - env.wind.z, s = Math.sin(heading), c = Math.cos(heading);
  return { ahead: x * s - z * c, side: x * c + z * s };
}

/**
 * One tick of a helicopter (concept 3.2). The stick sets the tilt of the machine, the lever the lift of the rotor;
 * whoever lets go hovers level but drifts on. Controls as with the aircraft: pitch = nose up, `flaps` = rope of the winch.
 */
export function stepHeli(st: FlightState, c: Controls, s: HeliSpec, env: Env, gentle: boolean) {
  const { rotor } = s, { field } = env, a = attitude(st.q), wasAir = st.airTicks, sink = -st.vel.y;
  st.power += (clamp(c.throttle, 0, 1) - st.power) * Math.min(1, T.heliLag * DT);
  const { ahead, side } = drift(st, env, a.heading), speed = Math.hypot(ahead, side), grounded = st.onGround && st.power < hoverPower(s, st.pos.y);

  // ---------- tilt follows the stick, the tail turns the nose into the wind of the flight
  const pitchTo = grounded ? 0 : clamp(c.pitch, -1, 1) * rotor.tilt, bankTo = grounded ? 0 : clamp(c.roll, -1, 1) * rotor.tilt;
  const yaw = grounded ? 0 : clamp(c.yaw, -1, 1) * s.yawRate + (T.heliVane * side) / Math.max(12, speed) * clamp(ahead / 15, 0, 1);
  const lag = Math.min(1, T.heliAgility * DT);
  st.rate.x += (T.heliTilt * (pitchTo - a.pitch) - st.rate.x) * lag;
  st.rate.z += (-T.heliTilt * (bankTo - a.bank) - st.rate.z) * lag;
  st.rate.y += (-yaw - st.rate.y) * lag;
  const heading = a.heading - st.rate.y * DT;
  st.q = quatFromAttitude(heading, clamp(a.pitch + st.rate.x * DT, -60 * DEG, 60 * DEG), clamp(a.bank - st.rate.z * DT, -60 * DEG, 60 * DEG));

  // ---------- rotor, drag, weight
  const up = rotate(st.q, vec3(0, 1, 0)), lift = st.power * rotor.lift * G * (density(st.pos.y) / home());
  const now = drift(st, env, heading), da = -rotor.drag * now.ahead * Math.abs(now.ahead), ds = -rotor.sideDrag * now.side * Math.abs(now.side) - 0.08 * now.side;
  const sn = Math.sin(heading), cs = Math.cos(heading);
  st.vel.x += (up.x * lift + da * sn + ds * cs) * DT;
  st.vel.z += (up.z * lift - da * cs + ds * sn) * DT;
  st.vel.y += (up.y * lift - G - rotor.climbDrag * st.vel.y) * DT;
  st.pos.x += st.vel.x * DT;
  st.pos.y += st.vel.y * DT;
  st.pos.z += st.vel.z * DT;

  // ---------- skids
  const { x, z } = st.pos, stand = -s.wheels[0].y, water = field.isWater(x, z), ground = field.heightAt(x, z) + (gentle && water ? 3 : 0);
  const touched = st.pos.y - stand <= ground;
  let steep = false;
  if (touched) {
    const n = field.normalAt(x, z), fast = Math.hypot(st.vel.x, st.vel.z);
    if (wasAir > 30) st.touchdown = Math.max(0, sink * n.y - st.vel.x * n.x - st.vel.z * n.z);
    if (!gentle) {
      if (water) return crash(st, 'water');
      if (wasAir > 30 && st.touchdown > T.crashSink) return crash(st, 'hard');
      if (fast > 9 || n.y < Math.cos(28 * DEG) || up.y < Math.cos(24 * DEG)) return crash(st, 'ground');
    }
    st.pos.y = ground + stand;
    // «Einfach» does not settle on a steep slope, it is lifted off again
    steep = n.y < Math.cos(24 * DEG);
    st.vel.y = Math.max(gentle && steep ? 3 : 0, st.vel.y);
    const grip = Math.max(0, 1 - 4 * DT) * (fast < 0.4 && grounded ? 0 : 1);
    st.vel.x *= grip;
    st.vel.z *= grip;
  }
  st.onGround = touched && !(gentle && (water || steep));
  st.airTicks = st.onGround ? 0 : st.airTicks + 1;

  // ---------- rotor and body against what stands around
  if (gentle) {
    if (!touched && field.obstacleAt(st.pos.x, st.pos.y - stand, st.pos.z)) st.vel.y = Math.max(st.vel.y, 4);
    avoidTower(st, field);
  } else {
    const r = rotor.radius * 0.85;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const px = st.pos.x + dx, pz = st.pos.z + dz, y = st.pos.y + (dx || dz ? 1.8 : 0), hit = field.obstacleAt(px, y, pz);
      if (hit) return crash(st, hit);
      if (y < field.heightAt(px, pz)) return crash(st, 'ground');
    }
  }

  // ---------- winch
  const room = clamp((st.pos.y - field.heightAt(st.pos.x, st.pos.z) - HOOK_CLEAR) / ROPE, 0, 1);
  st.flaps = Math.min(room, st.flaps + clamp(clamp(c.flaps, 0, 1) - st.flaps, (-T.ropeUp / ROPE) * DT, (T.ropeDown / ROPE) * DT));
}

/** «Einfach» with a helicopter: stick up flies ahead, to the sides turns, the lever climbs; without hands it stands still in the air. */
export function assistHeli(st: FlightState, s: HeliSpec, env: Env, input: PlayerInput): Controls {
  const { rotor } = s, { field } = env, { heading } = attitude(st.q), { ahead, side } = drift(st, { ...env, wind: vec3() }, heading);
  const flaps = input.boost ? 1 : 0, rest: Controls = { roll: 0, pitch: 0, yaw: 0, throttle: 0, flaps, brake: false };
  const fast = Math.hypot(st.vel.x, st.vel.z);
  if (st.onGround && input.gas <= 0.1 && fast < 4) return rest;

  // ---------- height: held, unless the lever moves or something is in the way
  const foot = st.pos.y + s.wheels[0].y, under = foot - field.topAt(st.pos.x, st.pos.z);
  // right above the ground it settles by itself
  let climb = under < 1.6 && !input.gas && !input.pitch && !input.boost ? -0.6 : input.gas * rotor.climb;
  climb = Math.max(climb, -Math.max(0.7, under * 0.4));
  const room = T.heliClearance * clamp((fast - 3) / 6, 0, 1);
  let need = -Infinity;
  if (fast > 1) for (let t = 0.5; t <= 10; t += 0.5) need = Math.max(need, (field.topAt(st.pos.x + st.vel.x * t, st.pos.z + st.vel.z * t) + room * Math.min(1, t / 2) - foot) / t);
  climb = clamp(Math.max(climb, need), -rotor.climb, rotor.climb * 1.2);

  // ---------- ahead, sideways, turning; slower where the slope is too steep to climb
  let want = input.brake ? 0 : input.pitch > 0 ? input.pitch * rotor.speed : input.pitch * 9;
  if (need > rotor.climb) want = Math.min(want, (Math.max(fast, 10) * 0.8 * rotor.climb) / need);
  const turn = clamp(input.roll, -1, 1) * Math.min(1, (G * Math.tan(rotor.tilt * 0.9)) / Math.max(1, Math.abs(ahead)));
  const slide = input.brake ? 0 : input.yaw * 7;
  const along = clamp((input.brake ? 1.1 : 0.7) * (want - ahead), need > rotor.climb ? -6.5 : -5, 5) + rotor.drag * ahead * Math.abs(ahead), across = clamp(0.9 * (slide - side), -4, 4) + turn * ahead;
  const rise = clamp(1.6 * (climb - st.vel.y), -6, 7) + rotor.climbDrag * st.vel.y;
  const lift = Math.max(3, G + rise), pitch = -Math.atan2(along, lift), roll = Math.atan2(across, lift);
  const tilt = Math.max(0.5, Math.cos(pitch) * Math.cos(roll));
  return {
    pitch: clamp(pitch / rotor.tilt, -1, 1), roll: clamp(roll / rotor.tilt, -1, 1), yaw: clamp(turn / s.yawRate, -1, 1),
    throttle: clamp(((G + rise) / G / tilt) * hoverPower(s, st.pos.y), 0, 1), flaps, brake: false,
  };
}
