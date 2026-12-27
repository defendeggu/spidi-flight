import { aircraftById, TRAINER, type FlightMode } from '@spidi-flight/shared';

/** graphics: 'auto' = low on phones and tablets, medium elsewhere (concept 7.4) */
export type GraphicsLevel = 'auto' | 'high' | 'medium' | 'low';

export type CameraMode = 'chase' | 'nose';

/** over the lake, or on a runway (id in terrain/index.json) */
export const STARTS = ['air', 'buttwil', 'beromuenster'] as const;
export type Start = (typeof STARTS)[number];
export const TIMES = ['morning', 'noon', 'evening'] as const;
export type DayTime = (typeof TIMES)[number];

export interface Prefs {
  aircraft: string;
  mode: FlightMode;
  start: Start;
  time: DayTime;
  /** 0 (off) .. 1 */
  volume: number;
  camera: CameraMode;
  /** no shaking, rolling along or widening */
  calm: boolean;
  /** «Pilot»: stick up raises the nose */
  invert: boolean;
  /** «Einfach»: flaps automatically or by hand */
  flaps: 'auto' | 'hand';
  /** «Einfach»: led to the runway while flying slowly towards it */
  guide: boolean;
  units: 'metric' | 'aviation';
  graphics: GraphicsLevel;
  /** gamepad stick dead zone (0..0.5) */
  deadZone: number;
}

const KEY = 'spidi-flight-prefs';

export const DEFAULT_PREFS: Readonly<Prefs> = Object.freeze({
  aircraft: TRAINER.id, mode: 'easy', start: 'air', time: 'noon', volume: 0.6, camera: 'chase', calm: false, invert: false, flaps: 'auto', guide: true, units: 'metric', graphics: 'auto', deadZone: 0.15,
});

/** Reads stored prefs; unknown or broken values fall back to the defaults. */
export function parsePrefs(raw: string | null): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS };
  if (!raw) return p;
  try {
    const o = JSON.parse(raw) as Partial<Prefs>;
    if (o.graphics && ['auto', 'high', 'medium', 'low'].includes(o.graphics)) p.graphics = o.graphics;
    if (typeof o.aircraft === 'string' && aircraftById(o.aircraft)) p.aircraft = o.aircraft;
    if (o.mode === 'easy' || o.mode === 'pilot') p.mode = o.mode;
    if (STARTS.includes(o.start!)) p.start = o.start!;
    // up to 0.3.0 there was only one runway
    else if ((o.start as string) === 'runway') p.start = 'buttwil';
    if (TIMES.includes(o.time!)) p.time = o.time!;
    if (typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1) p.volume = o.volume;
    if (o.camera === 'chase' || o.camera === 'nose') p.camera = o.camera;
    if (typeof o.calm === 'boolean') p.calm = o.calm;
    if (typeof o.invert === 'boolean') p.invert = o.invert;
    if (o.flaps === 'auto' || o.flaps === 'hand') p.flaps = o.flaps;
    if (typeof o.guide === 'boolean') p.guide = o.guide;
    if (o.units === 'metric' || o.units === 'aviation') p.units = o.units;
    if (typeof o.deadZone === 'number' && o.deadZone >= 0 && o.deadZone <= 0.5) p.deadZone = o.deadZone;
  } catch {
    /* broken: defaults */
  }
  return p;
}

export function loadPrefs(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return parsePrefs(null);
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
