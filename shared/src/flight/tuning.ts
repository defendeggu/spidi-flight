import { DEG } from '../math';

/** All values of the flight feel that do not belong to one aircraft (concept 3). Adjustable in the debug overlay. */
export const TUNING = {
  /** angle of incidence of the wing: lift at zero angle of attack */
  alpha0: 3 * DEG,
  /** width of the soft drop after the stall, and lift that is left (share of clMax) */
  stallWidth: 10 * DEG,
  stallLift: 0.6,
  stallDrag: 1.1,
  /** side force per rad of sideslip */
  sideForce: 0.55,
  sideDrag: 0.3,
  /** how fast the engine follows the throttle (1/s) */
  throttleLag: 2,
  flapSpeed: 0.4,
  /** drag of the air brake */
  airbrakeDrag: 0.07,
  /** rates follow the stick (1/s); full control from `controlSpeed` × stall speed */
  rateLag: 6,
  controlSpeed: 1.25,
  /** how steeply the drag of a jet rises towards its greatest speed */
  waveDrag: 3,
  /** share of the lever from which the afterburner burns */
  burner: 0.9,
  /** retracting the wheels (1/s) */
  gearSpeed: 0.35,
  /** the nose turns into the airflow (1/s per rad) */
  weathervane: 2.6,
  /** beyond the stall the nose drops and a wing dips */
  stallPitch: 2.2,
  stallRoll: 0.7,
  /** wheels */
  strutSag: 0.1,
  strutDamping: 0.75,
  rolling: 0.03,
  braking: 0.42,
  sideGrip: 4,
  groundTurn: 0.75,
  /** floats: how deep the keels lie at rest (m), damping, drag at walking pace, at the hump before they plane, of the water brake */
  floatSag: 0.3,
  floatDamping: 0.6,
  floatDrag: 0.035,
  floatHump: 0.15,
  /** … the speed of the hump (m/s) */
  floatHumpSpeed: 9,
  floatBrake: 0.1,
  /** easy: limits and gains */
  easyBank: 45 * DEG,
  easyClimb: 14 * DEG,
  easyBankGain: 2.6,
  easyPathGain: 1.3,
  easyAlphaGain: 3.2,
  /** easy: ground clearance (m) and how far it looks ahead (s) */
  easyClearance: 22,
  easyLook: 7,
  /** … and the fast ones at full speed */
  easyLookFar: 14,
  /** easy: cruise and slow flight as multiples of the stall speed */
  easyCruise: 1.75,
  easySlow: 1.3,
  /** helicopter: rotor and tilt follow the hands (1/s), the nose turns into the airflow */
  heliLag: 7,
  heliAgility: 7,
  heliTilt: 3,
  heliVane: 1.4,
  /** «Einfach»: height above trees and roofs in fast flight (m) */
  heliClearance: 16,
  /** glider: the tow lets go at this height above the ground (m); «Einfach»: speeds as multiples of the stall speed */
  towHeight: 500,
  towClimb: 9 * DEG,
  soarSlow: 1.2,
  soarCruise: 1.5,
  soarFast: 2.4,
  /** «Einfach»: how strongly the glider trades height for speed (rad per m/s) */
  soarGain: 0.025,
  /** … and its path with the air brakes out */
  soarSink: 5 * DEG,
  /** figures with «Einfach»: lowest height above the ground (m), speeds as multiples of the stall speed, dive for more speed, pull of a loop (g), climb before a roll */
  figureHeight: 800,
  loopSpeed: 2.3,
  rollSpeed: 1.6,
  figureDive: 22 * DEG,
  loopLoad: 5,
  rollClimb: 12 * DEG,
  /** winch (m/s) */
  ropeDown: 8,
  ropeUp: 9,
  /** touchdown harder than this is a crash with «Pilot» (m/s) */
  crashSink: 4,
};
export type Tuning = typeof TUNING;
