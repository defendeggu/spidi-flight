import { aircraftById, cleanName, TRAINER, WEATHERS, type FlightMode, type Weather } from '@spidi-flight/shared';

/** graphics: 'auto' = low on phones and tablets, medium elsewhere (concept 7.4) */
export type GraphicsLevel = 'auto' | 'high' | 'medium' | 'low';

export const CAMERAS = ['chase', 'cockpit', 'nose'] as const;
export type CameraMode = (typeof CAMERAS)[number];

/** One place in the splitscreen. */
export interface Seat {
  aircraft: string;
  mode: FlightMode;
  /** id of a profile */
  profile: string | null;
}

/** over the lake, or on a runway (id in terrain/index.json) */
export const TIMES = ['morning', 'noon', 'evening'] as const;
export type DayTime = (typeof TIMES)[number];

export interface Prefs {
  aircraft: string;
  mode: FlightMode;
  /** `air` or the id of an airfield (terrain/index.json); an unknown one means Buttwil */
  start: string;
  time: DayTime;
  /** of the free flight; tasks bring their own */
  weather: Weather['id'];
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
  /** splitscreen: one above the other or side by side, and what each place flies */
  split: 'stacked' | 'side';
  seats: Seat[];
  /** touch: tilt the device instead of using the stick on the screen */
  tilt: boolean;
  /** in the network without a profile */
  name: string;
  /** geography mode: names of communities, mountains, lakes and rivers */
  names: boolean;
  units: 'metric' | 'aviation';
  graphics: GraphicsLevel;
  /** gamepad stick dead zone (0..0.5) */
  deadZone: number;
}

const KEY = 'spidi-flight-prefs';

export const DEFAULT_PREFS: Readonly<Prefs> = Object.freeze({
  aircraft: TRAINER.id, mode: 'easy', start: 'air', time: 'noon', weather: 'fair', volume: 0.6, camera: 'chase', calm: false, invert: false, flaps: 'auto', guide: true, split: 'stacked', seats: [{ aircraft: 'trainer', mode: 'easy', profile: null }, { aircraft: 'porter', mode: 'easy', profile: null }] as Seat[], tilt: false, name: '', names: false, units: 'metric', graphics: 'auto', deadZone: 0.15,
});

/** Reads stored prefs; unknown or broken values fall back to the defaults. */
export function parsePrefs(raw: string | null): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS, seats: DEFAULT_PREFS.seats.map((s) => ({ ...s })) };
  if (!raw) return p;
  try {
    const o = JSON.parse(raw) as Partial<Prefs>;
    if (o.graphics && ['auto', 'high', 'medium', 'low'].includes(o.graphics)) p.graphics = o.graphics;
    if (typeof o.aircraft === 'string' && aircraftById(o.aircraft)) p.aircraft = o.aircraft;
    if (o.mode === 'easy' || o.mode === 'pilot') p.mode = o.mode;
    // up to 0.3.0 there was only one runway
    if (o.start === 'runway') p.start = 'buttwil';
    else if (typeof o.start === 'string' && /^[a-z]{1,20}$/.test(o.start)) p.start = o.start;
    if (TIMES.includes(o.time!)) p.time = o.time!;
    if (WEATHERS.some((w) => w.id === o.weather)) p.weather = o.weather!;
    if (typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1) p.volume = o.volume;
    if (CAMERAS.includes(o.camera!)) p.camera = o.camera!;
    if (o.split === 'stacked' || o.split === 'side') p.split = o.split;
    if (typeof o.name === 'string') p.name = cleanName(o.name);
    if (typeof o.names === 'boolean') p.names = o.names;
    if (typeof o.tilt === 'boolean') p.tilt = o.tilt;
    if (Array.isArray(o.seats)) p.seats = p.seats.map((s, i) => {
      const q = o.seats![i] as Partial<Seat> | undefined;
      return { aircraft: typeof q?.aircraft === 'string' && aircraftById(q.aircraft) ? q.aircraft : s.aircraft, mode: q?.mode === 'pilot' || q?.mode === 'easy' ? q.mode : s.mode, profile: typeof q?.profile === 'string' ? q.profile : null };
    });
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
