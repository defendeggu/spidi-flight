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
  /** a glider: power and thrust are those of the tow, and only as long as the rope holds */
  glider?: boolean;
  /** ground contact points of the wheels, the free one (nose or tail) last */
  wheels: [Vec3, Vec3, Vec3];
  /** points of the body that must not touch the ground */
  hull: Vec3[];
}

export const span = (s: AircraftSpec) => Math.sqrt(s.aspect * s.wingArea);
