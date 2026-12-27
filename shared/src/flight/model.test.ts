import { describe, expect, it } from 'vitest';
import { AIRCRAFT, PIPER, PORTER, TRAINER, type AircraftSpec } from '../aircraft/index';
import { attitude, DEG, quatFromAttitude, vec3 } from '../math';
import type { HeightField } from '../terrain/heightField';
import { follow } from './assist';
import { airData, dragCoefficient, DT, G, stallAngle, stallSpeed, stepFlight, type Env, type FlightState } from './model';

/** flat ground far below, sea level air */
const env: Env = { field: { heightAt: () => -5000, normalAt: () => vec3(0, 1, 0), isWater: () => false, topAt: () => -5000, obstacleAt: () => null } as unknown as HeightField, wind: vec3() };
const flying = (v: number, pitch = 0): FlightState => ({ pos: vec3(), vel: vec3(0, 0, -v), q: quatFromAttitude(0, pitch), rate: vec3(), power: 0, flaps: 0, onGround: false, crashed: false, touchdown: -1, airTicks: 0 });
const kmh = (v: number) => v * 3.6;
const within = (value: number, want: number, share = 0.05) => expect(Math.abs(value - want), `${value} statt ${want}`).toBeLessThan(Math.abs(want) * share);

/** Flies until the values settle; keeps the height near sea level so that the density stays the same. */
function settle(s: AircraftSpec, climb: (st: FlightState) => number, v0: number, throttle: number, seconds = 60) {
  const st = flying(v0);
  st.power = throttle;
  for (let i = 0; i < seconds / DT; i++) {
    stepFlight(st, { ...follow(st, s, env, { climb: climb(st), bank: 0, speed: 0, flaps: 0 }), throttle }, s, env, false);
    st.pos.y = 0;
  }
  return st;
}
/** Holds a speed by the climb angle. */
const holdSpeed = (v: number) => {
  let sum = 0;
  return (st: FlightState) => {
    const e = airData(st, env.wind).speed - v;
    sum = Math.max(-40, Math.min(40, sum + e * DT));
    return e * 0.02 + sum * 0.006;
  };
};

describe('trainer (concept 3.3)', () => {
  it('stalls at 94 km/h, with flaps at 82 km/h', () => {
    within(kmh(stallSpeed(TRAINER)), 94);
    within(kmh(stallSpeed(TRAINER, 1.225, 1)), 82);
  });
  it('reaches 236 km/h', () => within(kmh(airData(settle(TRAINER, () => 0, 60, 1), env.wind).speed), 236));
  it('climbs with 6.3 m/s', () => within(settle(TRAINER, holdSpeed(125 / 3.6), 125 / 3.6, 1).vel.y, 6.3));
  it('glides 11.7 : 1 at 137 km/h', () => {
    const st = settle(TRAINER, holdSpeed(137 / 3.6), 137 / 3.6, 0);
    within(Math.hypot(st.vel.x, st.vel.z) / -st.vel.y, 11.7);
  });
});

describe('all aircraft', () => {
  it.each(AIRCRAFT.map((a) => [a.id, a] as const))('%s: top speed is where thrust and drag meet', (_, s) => {
    const v = airData(settle(s, () => 0, 50, 1), env.wind).speed, q = 0.5 * 1.225 * v * v * s.wingArea;
    within(q * dragCoefficient(s, (s.mass * G) / q, 0, 0) * v, s.power * s.eta);
  });

  it('are what they stand for: slow Piper, strong Porter', () => {
    expect(kmh(stallSpeed(PIPER))).toBeLessThan(70);
    expect(kmh(airData(settle(PIPER, () => 0, 40, 1), env.wind).speed)).toBeLessThan(175);
    expect(settle(PORTER, holdSpeed(38), 38, 1).vel.y).toBeGreaterThan(8);
  });

  it.each(AIRCRAFT.map((a) => [a.id, a] as const))('%s: total energy never grows without engine and wind', (_, s) => {
    const st = flying(70, 0.1);
    const energy = () => (st.vel.x ** 2 + st.vel.y ** 2 + st.vel.z ** 2) / 2 + G * st.pos.y;
    let last = energy();
    for (let i = 0; i < 3600; i++) {
      const c = { roll: Math.sin(i / 50), pitch: Math.sin(i / 71), yaw: Math.sin(i / 33) * 0.5, throttle: 0, flaps: 0, brake: false };
      stepFlight(st, c, s, env, false);
      expect(energy()).toBeLessThanOrEqual(last + 0.02);
      last = energy();
    }
  });
});

describe('handling', () => {
  it('stick right banks right and turns right, pulling raises the nose', () => {
    const st = flying(50);
    for (let i = 0; i < 30; i++) stepFlight(st, { roll: 1, pitch: 0, yaw: 0, throttle: 0.6, flaps: 0, brake: false }, TRAINER, env, false);
    expect(attitude(st.q).bank).toBeGreaterThan(20 * DEG);
    for (let i = 0; i < 120; i++) stepFlight(st, { roll: 0, pitch: 0.4, yaw: 0, throttle: 0.6, flaps: 0, brake: false }, TRAINER, env, false);
    const h = attitude(st.q).heading;
    expect(h).toBeGreaterThan(5 * DEG);
    expect(h).toBeLessThan(Math.PI);
    const up = flying(50);
    for (let i = 0; i < 30; i++) stepFlight(up, { roll: 0, pitch: 1, yaw: 0, throttle: 0.6, flaps: 0, brake: false }, TRAINER, env, false);
    expect(attitude(up.q).pitch).toBeGreaterThan(5 * DEG);
  });

  it('stalls when pulled slowly, and recovers after letting go', () => {
    const st = flying(35);
    let worst = 0;
    for (let i = 0; i < 480; i++) {
      stepFlight(st, { roll: 0, pitch: 0.5, yaw: 0, throttle: 0, flaps: 0, brake: false }, TRAINER, env, false);
      worst = Math.max(worst, airData(st, env.wind).alpha);
    }
    expect(worst).toBeGreaterThan(stallAngle(TRAINER));
    for (let i = 0; i < 480; i++) stepFlight(st, follow(st, TRAINER, env, { climb: 0, bank: 0, speed: 45, flaps: 0 }), TRAINER, env, false);
    expect(airData(st, env.wind).alpha).toBeLessThan(stallAngle(TRAINER));
    expect(airData(st, env.wind).speed).toBeGreaterThan(stallSpeed(TRAINER));
  });
});
