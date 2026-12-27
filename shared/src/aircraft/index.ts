import { DEG } from '../math';
import type { AircraftSpec } from './spec';

export * from './spec';

/** High-wing trainer with a nose wheel. */
export const TRAINER: AircraftSpec = {
  id: 'trainer', name: 'Schulflugzeug', info: 'Gutmütiger Hochdecker mit Bugrad',
  mass: 1100, wingArea: 16.2, aspect: 7.4, oswald: 0.75, cd0: 0.032, clMax: 1.6, clMaxFlaps: 2.1, cdFlaps: 0.045,
  power: 134000, eta: 0.75, thrustMax: 2900,
  rollRate: 75 * DEG, pitchRate: 40 * DEG, yawRate: 22 * DEG,
  wheels: [{ x: -1.25, y: -1.3, z: 0.45 }, { x: 1.25, y: -1.3, z: 0.45 }, { x: 0, y: -1.3, z: -1.35 }],
  hull: [{ x: -5.4, y: 0.75, z: 0 }, { x: 5.4, y: 0.75, z: 0 }, { x: 0, y: -0.75, z: -2.5 }, { x: 0, y: -0.1, z: 5 }],
};

/** 1940s taildragger, white with a rainbow. */
export const PIPER: AircraftSpec = {
  id: 'piper', name: 'Piper L-4 HB-ODH', info: 'Oldtimer mit Spornrad, langsam und leicht',
  mass: 550, wingArea: 16.6, aspect: 7, oswald: 0.75, cd0: 0.036, clMax: 1.6, clMaxFlaps: 1.6, cdFlaps: 0,
  power: 63000, eta: 0.7, thrustMax: 1650,
  rollRate: 65 * DEG, pitchRate: 42 * DEG, yawRate: 26 * DEG,
  wheels: [{ x: -0.9, y: -1.35, z: -0.55 }, { x: 0.9, y: -1.35, z: -0.55 }, { x: 0, y: -0.38, z: 4.25 }],
  hull: [{ x: -5.3, y: 0.72, z: 0 }, { x: 5.3, y: 0.72, z: 0 }, { x: 0, y: -0.7, z: -2.1 }],
};

/** Turboprop taildragger with short take-offs, in the red and white of the display team. */
export const PORTER: AircraftSpec = {
  id: 'porter', name: 'PC-6 «Felix»', info: 'Turbo Porter der Schweizer Luftwaffe, startet fast aus dem Stand',
  mass: 2200, wingArea: 30.15, aspect: 8.35, oswald: 0.75, cd0: 0.052, clMax: 1.7, clMaxFlaps: 2.5, cdFlaps: 0.07,
  power: 410000, eta: 0.76, thrustMax: 9500,
  rollRate: 60 * DEG, pitchRate: 38 * DEG, yawRate: 22 * DEG,
  wheels: [{ x: -1.5, y: -1.75, z: -0.85 }, { x: 1.5, y: -1.75, z: -0.85 }, { x: 0, y: -0.62, z: 5.9 }],
  hull: [{ x: -7.8, y: 0.95, z: 0 }, { x: 7.8, y: 0.95, z: 0 }, { x: 0, y: -0.7, z: -4.6 }],
};

/** Small low-wing aerobatic aircraft, for rings and races. */
export const AEROBAT: AircraftSpec = {
  id: 'aerobat', name: 'Kunstflugzeug', info: 'Wendig und stark, für Ringe und Rennen',
  mass: 800, wingArea: 10.5, aspect: 5.5, oswald: 0.78, cd0: 0.03, clMax: 1.6, clMaxFlaps: 1.6, cdFlaps: 0,
  power: 235000, eta: 0.78, thrustMax: 4800,
  rollRate: 230 * DEG, pitchRate: 80 * DEG, yawRate: 32 * DEG, easyBank: 62 * DEG,
  wheels: [{ x: -0.95, y: -1.15, z: -0.6 }, { x: 0.95, y: -1.15, z: -0.6 }, { x: 0, y: -0.3, z: 4 }],
  hull: [{ x: -3.7, y: -0.1, z: 0 }, { x: 3.7, y: -0.1, z: 0 }, { x: 0, y: -0.55, z: -2 }],
};

/** Rescue helicopter from Spidi Ski, about the size of an EC 145. Span and area are those of the rotor. */
export const HELICOPTER: AircraftSpec = {
  id: 'helicopter', name: 'Rettungshelikopter', info: 'Schwebt, dreht auf der Stelle und hat eine Winde',
  mass: 3000, wingArea: 11, aspect: 11, oswald: 1, cd0: 0, clMax: 1, clMaxFlaps: 1, cdFlaps: 0, power: 0, eta: 0, thrustMax: 0,
  rollRate: 60 * DEG, pitchRate: 50 * DEG, yawRate: 65 * DEG,
  rotor: { radius: 5.5, lift: 2.4, tilt: 35 * DEG, speed: 60, climb: 18, drag: 0.0011, sideDrag: 0.004, climbDrag: 0.6 },
  wheels: [{ x: -1.1, y: -1.7, z: 1.2 }, { x: 1.1, y: -1.7, z: 1.2 }, { x: 0, y: -1.7, z: -2.4 }],
  hull: [{ x: 0, y: 0.9, z: 6.5 }],
};

/** Single-seat glider with 15 m of span: glides 35 m far for every metre it sinks. */
export const GLIDER: AircraftSpec = {
  id: 'glider', name: 'Segelflugzeug', info: 'Ohne Motor: Schleppstart, dann trägt der Wind am Hang',
  mass: 380, wingArea: 11, aspect: 20.5, oswald: 0.9, cd0: 0.011, clMax: 1.5, clMaxFlaps: 1.5, cdFlaps: 0,
  power: 33000, eta: 0.75, thrustMax: 1300,
  rollRate: 55 * DEG, pitchRate: 36 * DEG, yawRate: 24 * DEG, glider: true,
  wheels: [{ x: -0.7, y: -0.8, z: -0.3 }, { x: 0.7, y: -0.8, z: -0.3 }, { x: 0, y: -0.42, z: 4 }],
  hull: [{ x: -7.4, y: 0.55, z: 0 }, { x: 7.4, y: 0.55, z: 0 }, { x: 0, y: -0.4, z: -2.6 }],
};

/** the ones with wings and an engine */
export const PLANES = [TRAINER, PIPER, PORTER, AEROBAT] as const;
export const AIRCRAFT = [...PLANES, HELICOPTER, GLIDER] as const;
export const aircraftById = (id: string) => AIRCRAFT.find((a) => a.id === id);
