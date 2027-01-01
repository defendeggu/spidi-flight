import { aircraftById } from './aircraft/index';
import type { FlightState } from './flight/model';
import type { Quat, Vec3 } from './math';
import { cleanName, parseEmblem } from './names';
import { parseLivery } from './profile';
import { MAX_REPLAY_TICKS } from './replay';
import type { FlightMode } from './sim/sim';

/**
 * Network protocol (concept 6.3). Every device flies its own aircraft and reports where it is; the server
 * decides start, rings, order and times and leaves out what cannot be. Ticks on the wire are race ticks:
 * 1 = the first one after the start signal.
 */
export const NET = {
  /** aircraft in one race, and per device (splitscreen and network combined) */
  maxPilots: 8,
  maxPerClient: 2,
  /** clients report their aircraft every this many ticks, the server passes them on every this many ms: 20 times a second */
  stateEvery: 3,
  snapMs: 50,
  /** the others are shown this much later (ms), so that there is always a next state to move towards */
  delayMs: 120,
  /** time between "start" and the start signal (ms): countdown plus loading the terrain */
  startDelayMs: 7000,
  /** everybody still flying after the first one has finished gets this long (s) */
  waitSeconds: 90,
  /** a race never lasts longer (s) */
  maxSeconds: MAX_REPLAY_TICKS / 60,
  pingMs: 2000,
} as const;

/** One player as entered in the room. */
export interface NetPlayer {
  name: string;
  aircraft: string;
  mode: FlightMode;
  livery: number;
  /** favourite badge of the Spidi Hub, shown next to the name */
  emblem?: string;
}

export interface RoomSettings {
  /** id of a course, '' = flying around together */
  course: string;
}

export type ClientMsg =
  /** room null: open a new one */
  | { type: 'join'; room: string | null; players: NetPlayer[] }
  | { type: 'leave' }
  | { type: 'settings'; settings: RoomSettings }
  | { type: 'ready'; ready: boolean }
  /** host only */
  | { type: 'start' }
  | { type: 'abort' }
  | { type: 'ping'; t: number }
  /** state of the own aircraft k (0, 1), see packState */
  | { type: 'state'; k: number; row: number[] };

export interface RoomInfo {
  id: string;
  host: string;
  pilots: number;
  phase: 'lobby' | 'race';
  course: string;
}

export interface RoomClient {
  id: string;
  players: NetPlayer[];
  ready: boolean;
  /** flies in the race that is running right now */
  racing: boolean;
}

export interface NetSlot extends NetPlayer {
  /** index in the race: colour, place at the start, order of the snapshots */
  idx: number;
  owner: string;
  /** which player of its device */
  k: number;
}

export interface NetResult {
  idx: number;
  name: string;
  /** with penalties */
  ticks: number;
  missed: number;
  /** crashed, left or out of time */
  out: boolean;
}

export type ServerMsg =
  | { type: 'welcome'; id: string }
  | { type: 'rooms'; rooms: RoomInfo[] }
  | { type: 'room'; id: string; hostId: string; phase: 'lobby' | 'race'; settings: RoomSettings; clients: RoomClient[] }
  | { type: 'left' }
  | { type: 'error'; text: string }
  | { type: 'pong'; t: number; now: number }
  /** startAt: server time of the start signal */
  | { type: 'start'; settings: RoomSettings; startAt: number; slots: NetSlot[] }
  /** newest state per aircraft (null: none yet) and its place in the race */
  | { type: 'snap'; rows: (number[] | null)[]; places: number[] }
  /** the server's result for one aircraft */
  | { type: 'finish'; result: NetResult }
  | { type: 'end'; results: NetResult[] }
  | { type: 'aborted'; by: string };

/** State of an aircraft as shown on the other devices. */
export interface NetState {
  tick: number;
  pos: Vec3;
  vel: Vec3;
  q: Quat;
  /** 0..1 */
  throttle: number;
  flaps: number;
  onGround: boolean;
  crashed: boolean;
}

const r = (v: number, f: number) => Math.round(v * f) / f;
const SIZE = 14;

/** Row of plain numbers, short on the wire. */
export function packState(st: FlightState, throttle: number, tick: number): number[] {
  const { pos: p, vel: v, q } = st;
  return [tick, r(p.x, 100), r(p.y, 100), r(p.z, 100), r(v.x, 100), r(v.y, 100), r(v.z, 100), r(q.x, 1e4), r(q.y, 1e4), r(q.z, 1e4), r(q.w, 1e4), r(throttle, 100), r(st.flaps, 100), (st.onGround ? 1 : 0) | (st.crashed ? 2 : 0)];
}

export function unpackState(a: readonly number[]): NetState {
  const [tick, x, y, z, vx, vy, vz, qx, qy, qz, qw, throttle, flaps, flags] = a;
  return { tick, pos: { x, y, z }, vel: { x: vx, y: vy, z: vz }, q: { x: qx, y: qy, z: qz, w: qw }, throttle, flaps, onGround: !!(flags & 1), crashed: !!(flags & 2) };
}

// ---------------------------------------------------------------- checking what clients send

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** A row with the right numbers in it; whether the aircraft can be there is another question (server/src/pilot.ts). */
export function parseState(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== SIZE || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const a = v as number[], turn = Math.hypot(a[7], a[8], a[9], a[10]);
  return int(a[0], 1, MAX_REPLAY_TICKS * 10) && a.slice(1, 7).every((n) => Math.abs(n) < 1e6) && Math.abs(turn - 1) < 0.01
    && a[11] >= 0 && a[11] <= 1 && a[12] >= 0 && a[12] <= 1 && int(a[13], 0, 3) ? a : null;
}

/** Reads a message from a client; null for everything that does not follow the protocol exactly. `courses`: ids that can be raced. */
export function parseClientMsg(raw: string, courses: readonly string[]): ClientMsg | null {
  let o: Record<string, unknown> | null;
  try {
    o = obj(JSON.parse(raw));
  } catch {
    return null;
  }
  if (!o) return null;
  switch (o.type) {
    case 'join': {
      if (o.room !== null && (typeof o.room !== 'string' || !/^[A-Z0-9]{1,8}$/.test(o.room))) return null;
      if (!Array.isArray(o.players) || o.players.length < 1 || o.players.length > NET.maxPerClient) return null;
      const players = o.players.map((p, i): NetPlayer | null => {
        const x = obj(p);
        if (!x || typeof x.aircraft !== 'string' || !aircraftById(x.aircraft) || (x.mode !== 'easy' && x.mode !== 'pilot')) return null;
        const emblem = parseEmblem(x.emblem);
        return { name: cleanName(x.name) || `Spieler ${i + 1}`, aircraft: x.aircraft, mode: x.mode, livery: parseLivery(x.livery), ...(emblem && { emblem }) };
      });
      return players.every((p) => p !== null) ? { type: 'join', room: o.room, players } : null;
    }
    case 'leave':
    case 'start':
    case 'abort':
      return { type: o.type };
    case 'settings': {
      const course = obj(o.settings)?.course;
      return typeof course === 'string' && (course === '' || courses.includes(course)) ? { type: 'settings', settings: { course } } : null;
    }
    case 'ready':
      return typeof o.ready === 'boolean' ? { type: 'ready', ready: o.ready } : null;
    case 'ping':
      return typeof o.t === 'number' && Number.isFinite(o.t) ? { type: 'ping', t: o.t } : null;
    case 'state': {
      const row = parseState(o.row);
      return row && int(o.k, 0, NET.maxPerClient - 1) ? { type: 'state', k: o.k, row } : null;
    }
    default:
      return null;
  }
}
