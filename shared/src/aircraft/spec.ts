import type { Vec3 } from '../math';

export interface RotorSpec {
  radius: number;
  /** greatest lift as a multiple of the weight, in the air of the Seetal */
  lift: number;
  /** greatest tilt (rad) */
  tilt: number;
  /** «Einfach»: greatest speed ahead and up (m/s) */
  speed: number;
  climb: number;
  /** drag per speed² ahead and sideways, per speed up and down (1/m, 1/s) */
  drag: number;
  sideDrag: number;
  climbDrag: number;
}

export interface JetSpec {
  /** static thrust without and with the afterburner (N); the same without one */
  dry: number;
  full: number;
  /** the drag rises so steeply towards this speed that nothing gets past it in level flight (m/s) */
  limit: number;
  /** gets through the sound barrier: `limit` counts below it, these Mach numbers near the ground and high up take its place */
  mach?: { low: number; high: number; /** drag coefficient of the barrier */ barrier: number };
}

/** One aircraft: SI units, angles in rad (concept 3.3). Body axes: x right, y up, z back (nose at −z). */
export interface AircraftSpec {
  id: string;
  name: string;
  info: string;
  mass: number;
  wingArea: number;
  aspect: number;
  oswald: number;
  cd0: number;
  clMax: number;
  /** maximum lift with full flaps (same as clMax: no flaps) */
  clMaxFlaps: number;
  cdFlaps: number;
  /** shaft power (W), propeller efficiency, static thrust limit (N) */
  power: number;
  eta: number;
  thrustMax: number;
  /** greatest rates at full stick (rad/s) */
  rollRate: number;
  pitchRate: number;
  yawRate: number;
  /** «Einfach»: greatest bank if not the usual one (rad) */
  easyBank?: number;
  /** a helicopter: flown by flight/heli.ts, the values of the wing do not count */
  rotor?: RotorSpec;
  /** jet engines instead of propellers: `power` and `eta` do not count */
  jet?: JetSpec;
  /** drag of the wheels; the gear can be retracted */
  gearDrag?: number;
  /** shortest runway it can use (m); any if missing */
  needs?: number;
  /** where the wheels should touch, behind the beginning of the runway (m); 160 if missing */
  touch?: number;
  /** «Einfach»: strongest pull beyond level flight (g), 1.2 if missing */
  pull?: number;
  /** parachutists on board */
  jumpers?: number;
  /** tip of the probe for refuelling in the air, seen from the centre of mass; it is always on the right */
  probe?: Vec3;
  /** eye of the pilot seen from the centre of mass, for the view from inside */
  eye?: Vec3;
  /** a glider: power and thrust are those of the tow, and only as long as the rope holds */
  glider?: boolean;
  /** ground contact points of the wheels, the free one (nose or tail) last */
  wheels: [Vec3, Vec3, Vec3];
  /** a seaplane with wheels in its floats: points under the keels, the ones that carry most first; the wheels stand lower */
  floats?: Vec3[];
  /** points of the body that must not touch the ground */
  hull: Vec3[];
}

/** Too fast and too heavy for the courses and lessons over the Seetal. */
export const isBig = (s: AircraftSpec) => (s.needs ?? 0) > 1000;
export const span = (s: AircraftSpec) => Math.sqrt(s.aspect * s.wingArea);
