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
  id: 'porter', name: 'PC-6 «Felix»', info: 'Turbo Porter der Schweizer Luftwaffe, startet fast aus dem Stand', jumpers: 8,
  mass: 2200, wingArea: 30.15, aspect: 8.35, oswald: 0.75, cd0: 0.052, clMax: 1.7, clMaxFlaps: 2.5, cdFlaps: 0.07,
  power: 410000, eta: 0.76, thrustMax: 9500,
  rollRate: 60 * DEG, pitchRate: 38 * DEG, yawRate: 22 * DEG,
  wheels: [{ x: -1.5, y: -1.75, z: -0.85 }, { x: 1.5, y: -1.75, z: -0.85 }, { x: 0, y: -0.62, z: 5.9 }],
  hull: [{ x: -7.8, y: 0.95, z: 0 }, { x: 7.8, y: 0.95, z: 0 }, { x: 0, y: -0.7, z: -4.6 }],
};

/** Bush plane with a radial engine on floats that hold retractable wheels: lands on lakes and on runways. */
export const BEAVER: AircraftSpec = {
  id: 'beaver', name: 'DHC-2 Beaver', info: 'Buschflugzeug mit Sternmotor, landet auf Seen und auf Pisten',
  mass: 2300, wingArea: 23.2, aspect: 9.2, oswald: 0.75, cd0: 0.056, clMax: 1.75, clMaxFlaps: 2.5, cdFlaps: 0.07,
  power: 336000, eta: 0.76, thrustMax: 8200,
  rollRate: 58 * DEG, pitchRate: 36 * DEG, yawRate: 22 * DEG, gearDrag: 0.004,
  wheels: [{ x: -1.45, y: -2.65, z: 0.75 }, { x: 1.45, y: -2.65, z: 0.75 }, { x: 0, y: -2.65, z: -2.75 }],
  floats: [{ x: -1.45, y: -2.32, z: 0.5 }, { x: 1.45, y: -2.32, z: 0.5 }, { x: -1.45, y: -2.1, z: -2.4 }, { x: 1.45, y: -2.1, z: -2.4 }, { x: -1.45, y: -2.05, z: 3 }, { x: 1.45, y: -2.05, z: 3 }],
  hull: [{ x: -7.2, y: 1.15, z: 0 }, { x: 7.2, y: 1.15, z: 0 }, { x: 0, y: -0.7, z: -2.1 }, { x: 0, y: 0, z: 6.4 }],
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

/** Tiny racer for the pylons of Emmen: rolls once around in a second. */
export const RACER: AircraftSpec = {
  id: 'racer', name: 'Air-Race-Flugzeug', info: 'Klein und extrem wendig, gebaut für die Pylonen in Emmen',
  mass: 700, wingArea: 9.1, aspect: 5.6, oswald: 0.8, cd0: 0.032, clMax: 1.95, clMaxFlaps: 1.95, cdFlaps: 0,
  power: 255000, eta: 0.8, thrustMax: 5600,
  rollRate: 340 * DEG, pitchRate: 100 * DEG, yawRate: 34 * DEG, easyBank: 68 * DEG, pull: 3,
  wheels: [{ x: -0.95, y: -1.15, z: -0.6 }, { x: 0.95, y: -1.15, z: -0.6 }, { x: 0, y: -0.3, z: 3.7 }],
  hull: [{ x: -3.5, y: -0.1, z: 0 }, { x: 3.5, y: -0.1, z: 0 }, { x: 0, y: -0.55, z: -1.9 }],
};

/** Turboprop trainer of the Swiss Air Force. */
export const PC21: AircraftSpec = {
  id: 'pc21', name: 'PC-21', info: 'Trainer der Schweizer Luftwaffe: schnell, wendig, mit Einziehfahrwerk',
  mass: 3100, wingArea: 15.2, aspect: 5.45, oswald: 0.8, cd0: 0.021, clMax: 1.8, clMaxFlaps: 2.4, cdFlaps: 0.06,
  power: 1200000, eta: 0.8, thrustMax: 15500,
  rollRate: 200 * DEG, pitchRate: 65 * DEG, yawRate: 28 * DEG, easyBank: 60 * DEG, pull: 2.5, gearDrag: 0.02, needs: 850, touch: 340,
  wheels: [{ x: -1.35, y: -1.5, z: 0.6 }, { x: 1.35, y: -1.5, z: 0.6 }, { x: 0, y: -1.5, z: -2.3 }],
  hull: [{ x: -4.5, y: -0.1, z: 0.3 }, { x: 4.5, y: -0.1, z: 0.3 }, { x: 0, y: -0.75, z: -3.3 }, { x: 0, y: -0.75, z: 1 }, { x: 0, y: 0, z: 5.4 }],
};

/*
 * The big ones. Their wings carry more than the real ones (slats and flaps count half already in cruise), so that
 * approaches are slow enough to be flown by hand and end on the 1880 m of Buochs.
 */
/** The jet of the airport of Spidi Race, 37 m long. */
export const AIRLINER: AircraftSpec = {
  id: 'airliner', name: 'Verkehrsflugzeug', info: 'Jet mit 150 Plätzen, schwer und träge: früh ans Bremsen denken',
  mass: 62000, wingArea: 122, aspect: 9.5, oswald: 0.8, cd0: 0.021, clMax: 2.3, clMaxFlaps: 2.8, cdFlaps: 0.05,
  power: 0, eta: 0, thrustMax: 0, jet: { dry: 280000, full: 280000, limit: 230 },
  rollRate: 28 * DEG, pitchRate: 16 * DEG, yawRate: 9 * DEG, easyBank: 35 * DEG, gearDrag: 0.018, needs: 1800, touch: 640,
  wheels: [{ x: -3.6, y: -3.4, z: 1.4 }, { x: 3.6, y: -3.4, z: 1.4 }, { x: 0, y: -3.4, z: -11.1 }],
  hull: [{ x: -16.8, y: 0.2, z: 4 }, { x: 16.8, y: 0.2, z: 4 }, { x: 0, y: -2, z: -13 }, { x: 0, y: -2.2, z: 1 }, { x: 0, y: 0, z: 17 }, { x: -6, y: -2.55, z: -3 }, { x: 6, y: -2.55, z: -3 }],
  eye: { x: 0, y: 0.7, z: -14.2 },
};

/** Fighter of the Swiss Air Force, without weapons. */
export const HORNET: AircraftSpec = {
  id: 'hornet', name: 'F/A-18', info: 'Jet der Schweizer Luftwaffe: mit Nachbrenner doppelt so schnell wie ein Verkehrsflugzeug, weit oben bis 1900 km/h',
  mass: 16500, wingArea: 38, aspect: 3.5, oswald: 0.75, cd0: 0.024, clMax: 1.9, clMaxFlaps: 2.4, cdFlaps: 0.07,
  power: 0, eta: 0, thrustMax: 0, jet: { dry: 98000, full: 158000, limit: 285, mach: { low: 1.175, high: 1.83, barrier: 0.02 } },
  rollRate: 180 * DEG, pitchRate: 45 * DEG, yawRate: 18 * DEG, easyBank: 70 * DEG, pull: 5, gearDrag: 0.03, needs: 1800, touch: 520,
  wheels: [{ x: -1.55, y: -2.1, z: 1.2 }, { x: 1.55, y: -2.1, z: 1.2 }, { x: 0, y: -2.1, z: -4.2 }],
  hull: [{ x: -6, y: 0.1, z: 2 }, { x: 6, y: 0.1, z: 2 }, { x: 0, y: -0.7, z: -7 }, { x: 0, y: -1, z: 1 }, { x: 0, y: -0.4, z: 7.3 }],
  eye: { x: 0, y: 1.05, z: -5.2 }, probe: { x: 1.05, y: 1.15, z: -7.6 },
};

/** Four-engined transport of the German Air Force. */
export const ATLAS: AircraftSpec = {
  id: 'a400m', name: 'A400M', info: 'Transporter der deutschen Luftwaffe, vier Propeller und Platz für Fallschirmspringer',
  mass: 105000, wingArea: 221, aspect: 8.1, oswald: 0.8, cd0: 0.028, clMax: 2.4, clMaxFlaps: 3, cdFlaps: 0.07,
  power: 32800000, eta: 0.8, thrustMax: 500000,
  rollRate: 26 * DEG, pitchRate: 15 * DEG, yawRate: 9 * DEG, easyBank: 35 * DEG, gearDrag: 0.015, needs: 1800, touch: 510, jumpers: 16,
  wheels: [{ x: -2.9, y: -4.2, z: 1.8 }, { x: 2.9, y: -4.2, z: 1.8 }, { x: 0, y: -4.2, z: -13 }],
  hull: [{ x: -21, y: 1.6, z: 1 }, { x: 21, y: 1.6, z: 1 }, { x: 0, y: -2.6, z: -15 }, { x: 0, y: -3, z: 2 }, { x: 0, y: 1, z: 20 }],
  eye: { x: 0, y: 1.3, z: -17.3 },
};

/** Light fighter of the Swiss display team, without weapons. */
export const TIGER: AircraftSpec = {
  id: 'tiger', name: 'F-5E Tiger', info: 'Jet der Patrouille Suisse: klein, leicht und sehr wendig',
  mass: 6500, wingArea: 17.3, aspect: 3.82, oswald: 0.75, cd0: 0.023, clMax: 2, clMaxFlaps: 2.6, cdFlaps: 0.07,
  power: 0, eta: 0, thrustMax: 0, jet: { dry: 36000, full: 52000, limit: 270 },
  rollRate: 200 * DEG, pitchRate: 48 * DEG, yawRate: 18 * DEG, easyBank: 70 * DEG, pull: 5, gearDrag: 0.03, needs: 1800, touch: 520,
  wheels: [{ x: -1.85, y: -1.7, z: 0.65 }, { x: 1.85, y: -1.7, z: 0.65 }, { x: 0, y: -1.7, z: -4.5 }],
  hull: [{ x: -4.1, y: -0.35, z: 0.8 }, { x: 4.1, y: -0.35, z: 0.8 }, { x: 0, y: -0.65, z: -6 }, { x: 0, y: -0.7, z: 1 }, { x: 0, y: -0.25, z: 5.8 }],
  eye: { x: 0, y: 0.66, z: -3.95 },
};

/** The next fighter of the Swiss Air Force: one engine, no weapons. */
export const LIGHTNING: AircraftSpec = {
  id: 'f35', name: 'F-35A', info: 'Neuer Jet der Schweizer Luftwaffe: ein Triebwerk mit gewaltigem Schub, weit oben bis 1700 km/h',
  mass: 18500, wingArea: 42.7, aspect: 2.68, oswald: 0.78, cd0: 0.022, clMax: 1.9, clMaxFlaps: 2.4, cdFlaps: 0.07,
  power: 0, eta: 0, thrustMax: 0, jet: { dry: 125000, full: 191000, limit: 285, mach: { low: 1.183, high: 1.57, barrier: 0.028 } },
  rollRate: 170 * DEG, pitchRate: 46 * DEG, yawRate: 18 * DEG, easyBank: 70 * DEG, pull: 5, gearDrag: 0.03, needs: 1800, touch: 520,
  wheels: [{ x: -1.95, y: -2.15, z: 1.2 }, { x: 1.95, y: -2.15, z: 1.2 }, { x: 0, y: -2.15, z: -4.6 }],
  hull: [{ x: -5.3, y: 0, z: 1.6 }, { x: 5.3, y: 0, z: 1.6 }, { x: 0, y: -0.7, z: -7.5 }, { x: 0, y: -1.2, z: 1.5 }, { x: 0, y: -0.7, z: 4.9 }],
  eye: { x: 0, y: 0.86, z: -6.55 }, probe: { x: 1.15, y: 0.95, z: -8.3 },
};

/** The largest aircraft ever built, 84 m long, flying almost empty. Only Emmen has a runway for it. */
export const MRIYA: AircraftSpec = {
  id: 'an225', name: 'An-225', info: 'Das grösste Flugzeug der Welt: sechs Triebwerke, 32 Räder, 88 m Spannweite',
  mass: 350000, wingArea: 905, aspect: 8.63, oswald: 0.8, cd0: 0.022, clMax: 2.2, clMaxFlaps: 2.8, cdFlaps: 0.06,
  power: 0, eta: 0, thrustMax: 0, jet: { dry: 1377000, full: 1377000, limit: 220 },
  rollRate: 20 * DEG, pitchRate: 12 * DEG, yawRate: 7 * DEG, easyBank: 32 * DEG, gearDrag: 0.014, needs: 2200, touch: 560,
  wheels: [{ x: -4.45, y: -5.7, z: 1.4 }, { x: 4.45, y: -5.7, z: 1.4 }, { x: 0, y: -5.7, z: -27.4 }],
  hull: [{ x: -44, y: 1.4, z: 16 }, { x: 44, y: 1.4, z: 16 }, { x: 0, y: -3.8, z: -32 }, { x: 0, y: -4.9, z: 3 }, { x: 0, y: 1.6, z: 38 }, { x: -26.6, y: -2.4, z: -2 }, { x: 26.6, y: -2.4, z: -2 }],
  eye: { x: 0, y: 2.6, z: -31.6 },
};

/** the ones with wings and an engine that start everywhere … */
export const PLANES = [TRAINER, PIPER, PORTER, BEAVER, AEROBAT, RACER] as const;
/** … and those that need a long runway */
export const FLEET = [PC21, TIGER, HORNET, LIGHTNING, AIRLINER, ATLAS, MRIYA] as const;
export const AIRCRAFT = [...PLANES, ...FLEET, HELICOPTER, GLIDER] as const;
export const aircraftById = (id: string) => AIRCRAFT.find((a) => a.id === id);
