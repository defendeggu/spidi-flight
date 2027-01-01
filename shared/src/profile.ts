import { cleanName } from './names';

/** Player profiles (concept 6.4): name, livery and logbook. Kept in the browser, on request on the server too. */

export interface Livery {
  name: string;
  /** fuselage and wings, stripes, letters; null: as the aircraft comes from the factory */
  paint: { base: string; stripe: string; second: string } | null;
  /** badges needed */
  need: number;
}
/** For the trainer and the aerobatic aircraft; the Piper and the PC-6 keep the colours of the real ones. */
export const LIVERIES: readonly Livery[] = [
  { name: 'Original', paint: null, need: 0 },
  { name: 'Himmelblau', paint: { base: '#f7fbff', stripe: '#2f9be8', second: '#0f3f7a' }, need: 0 },
  { name: 'Waldgrün', paint: { base: '#f6f4e8', stripe: '#2f9a4f', second: '#14492b' }, need: 0 },
  { name: 'Abendrot', paint: { base: '#ffb35c', stripe: '#d9366a', second: '#5b1f6e' }, need: 2 },
  { name: 'Gletscher', paint: { base: '#dff3fb', stripe: '#12b5b0', second: '#1a5f7a' }, need: 4 },
  { name: 'Nachtflug', paint: { base: '#1c2540', stripe: '#ffd23f', second: '#8fdcff' }, need: 6 },
  { name: 'Gold', paint: { base: '#d9a520', stripe: '#fff3c4', second: '#5a3a06' }, need: 8 },
];

export interface Logbook {
  /** flight time (s) */
  seconds: number;
  /** on a runway */
  landings: number;
  /** in the fields or on water */
  outside: number;
  /** ids of the runways landed on */
  places: string[];
  /** best stars per `task:mode` */
  stars: Record<string, number>;
  /** best points of a scored landing */
  points: number;
  races: number;
}

export interface Profile {
  id: string;
  name: string;
  /** index in LIVERIES */
  livery: number;
  log: Logbook;
}

export const MAX_PROFILES = 50;
export const emptyLog = (): Logbook => ({ seconds: 0, landings: 0, outside: 0, places: [], stars: {}, points: 0, races: 0 });

const starred = (l: Logbook, ids: readonly string[], n: number) => ids.filter((id) => Math.max(l.stars[`${id}:easy`] ?? 0, l.stars[`${id}:pilot`] ?? 0) >= n).length;
const LESSONS = ['straight', 'turns', 'climb', 'rings', 'takeoff', 'approach', 'landing', 'crosswind'], COURSES = ['lake', 'ridge', 'tower'];
const TOURS = ['tour-luzern', 'tour-seetal', 'tour-berge'];
const RESCUES = ['rescue-hike', 'rescue-wood', 'rescue-esel', 'rescue-ridge', 'rescue-alps'];

export interface Badge {
  id: string;
  name: string;
  info: string;
  earned: (l: Logbook) => boolean;
}
/** Each one stands for something a player can do or has seen; none can be lost again. */
/** the airfields of the basic map; those of the map modules do not count for «Innerschweizer» */
export const CENTRAL: ReadonlySet<string> = new Set(['buttwil', 'beromuenster', 'triengen', 'emmen', 'buochs', 'alpnach', 'kaegiswil', 'wangen', 'pfaffnau', 'schindellegi', 'erstfeld']);

export const BADGES: readonly Badge[] = [
  { id: 'first', name: 'Erste Landung', info: 'Einmal auf einer Piste landen', earned: (l) => l.landings >= 1 },
  { id: 'regular', name: 'Stammgast', info: 'Eine Stunde in der Luft', earned: (l) => l.seconds >= 3600 },
  { id: 'both', name: 'Überlandflug', info: 'Auf zwei verschiedenen Plätzen landen', earned: (l) => l.places.length >= 2 },
  { id: 'region', name: 'Innerschweizer', info: 'Auf acht verschiedenen Plätzen der Innerschweiz landen', earned: (l) => l.places.filter((p) => CENTRAL.has(p)).length >= 8 },
  { id: 'ten', name: 'Zehn Landungen', info: 'Zehnmal auf einer Piste landen', earned: (l) => l.landings >= 10 },
  { id: 'school', name: 'Brevet', info: 'Sieben Lektionen der Flugschule schaffen', earned: (l) => starred(l, LESSONS, 1) >= 7 },
  { id: 'courses', name: 'Ringjäger', info: 'Alle drei Parcours fertig fliegen', earned: (l) => starred(l, COURSES, 1) === COURSES.length },
  { id: 'fast', name: 'Blitz', info: 'Drei Sterne auf einem Parcours', earned: (l) => starred(l, COURSES, 3) >= 1 },
  { id: 'butter', name: 'Butterlandung', info: '90 Punkte in der Landewertung', earned: (l) => l.points >= 90 },
  { id: 'pilot', name: 'Pilotenschein', info: 'Bei Seitenwind landen (nur mit «Pilot»)', earned: (l) => (l.stars['crosswind:pilot'] ?? 0) >= 1 },
  { id: 'rescue', name: 'Bergretter', info: 'Alle fünf Rettungen fliegen', earned: (l) => starred(l, RESCUES, 1) === RESCUES.length },
  { id: 'soaring', name: 'Aufwind', info: 'Ohne Motor am Pilatus steigen', earned: (l) => starred(l, ['soar-ridge'], 1) === 1 },
  { id: 'photos', name: 'Fotoalbum', info: 'Alle drei Rundflüge fotografieren', earned: (l) => starred(l, TOURS, 1) === TOURS.length },
  { id: 'pylons', name: 'Pylonenjäger', info: 'Das Air Race in Emmen fertig fliegen', earned: (l) => starred(l, ['pylons'], 1) === 1 },
  { id: 'drops', name: 'Absetzer', info: 'Beide Absprünge schaffen', earned: (l) => starred(l, ['drop-buttwil', 'drop-emmen'], 1) === 2 },
  { id: 'refuel', name: 'Vollgetankt', info: 'In der Luft hinter der A400M tanken', earned: (l) => starred(l, ['refuel'], 1) === 1 },
  { id: 'racer', name: 'Wettflieger', info: 'Fünf Rennen beenden', earned: (l) => l.races >= 5 },
];
export const badgesOf = (l: Logbook) => BADGES.filter((b) => b.earned(l));

/** Figures of a logbook for the Spidi Hub (spidi-kit): whole numbers that only ever grow. */
export const hubFacts = (l: Logbook): Record<string, number> => ({
  landings: l.landings, places: l.places.length, races: l.races, seconds: Math.floor(l.seconds), badges: badgesOf(l).length,
  rescues: starred(l, RESCUES, 1), tours: starred(l, TOURS, 1), crosswind: starred(l, ['crosswind'], 1),
});

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const count = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);

export function parseLog(v: unknown): Logbook {
  const o = obj(v), stars: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(o.stars)).slice(0, 200)) if (/^[a-z-]{1,30}:(easy|pilot)$/.test(k) && (n === 1 || n === 2 || n === 3)) stars[k] = n;
  const places = Array.isArray(o.places) ? [...new Set(o.places.filter((p): p is string => typeof p === 'string' && /^[a-z-]{1,30}$/.test(p)))].slice(0, 200) : [];
  return { seconds: count(o.seconds, 1e8), landings: Math.floor(count(o.landings, 1e6)), outside: Math.floor(count(o.outside, 1e6)), places, stars, points: Math.round(count(o.points, 100)), races: Math.floor(count(o.races, 1e6)) };
}

export const parseLivery = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && LIVERIES[v] ? v : 0);

/** Reads a profile from storage or the network, null if it is none. */
export function parseProfile(v: unknown): Profile | null {
  const o = obj(v), name = cleanName(o.name);
  if (typeof o.id !== 'string' || !/^[a-z0-9-]{8,40}$/.test(o.id) || !name) return null;
  const log = parseLog(o.log), livery = parseLivery(o.livery);
  // a livery that is not unlocked goes back to the first one
  return { id: o.id, name, livery: LIVERIES[livery].need <= badgesOf(log).length ? livery : 0, log };
}

/** The better of two states of a logbook, for a profile that was flown with on two devices. */
export function mergeLogs(a: Logbook, b: Logbook): Logbook {
  const stars = { ...a.stars };
  for (const [k, n] of Object.entries(b.stars)) stars[k] = Math.max(stars[k] ?? 0, n);
  return {
    seconds: Math.max(a.seconds, b.seconds), landings: Math.max(a.landings, b.landings), outside: Math.max(a.outside, b.outside), places: [...new Set([...a.places, ...b.places])],
    stars, points: Math.max(a.points, b.points), races: Math.max(a.races, b.races),
  };
}
