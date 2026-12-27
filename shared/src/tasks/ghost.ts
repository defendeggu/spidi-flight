import { angleDiff, attitude, lerp, quatFromAttitude, type Quat, type Vec3 } from '../math';
import type { FlightState } from '../flight/model';

/** ticks between two notes, numbers per note: x, y, z (dm), heading, pitch, bank (mrad) */
const EVERY = 10;
const SIZE = 6;

/** Writes down a flight, small enough to keep: six whole numbers, six times a second. */
export class GhostRecorder {
  readonly data: number[] = [];
  private tick = 0;

  step(st: FlightState) {
    if (this.tick++ % EVERY) return;
    const a = attitude(st.q);
    this.data.push(...[st.pos.x * 10, st.pos.y * 10, st.pos.z * 10, a.heading * 1000, a.pitch * 1000, a.bank * 1000].map(Math.round));
  }
}

export const validGhost = (d: unknown): d is number[] => Array.isArray(d) && d.length >= SIZE && d.length < 40000 && d.length % SIZE === 0 && d.every(Number.isFinite);

/** Place and attitude of the ghost after so many ticks; null once it has finished. */
export function ghostAt(d: readonly number[], tick: number): { pos: Vec3; q: Quat } | null {
  const i = Math.floor(tick / EVERY), t = tick / EVERY - i, a = i * SIZE, b = a + SIZE;
  if (i < 0 || b + SIZE > d.length) return null;
  const v = (k: number) => lerp(d[a + k], d[b + k], t) / 10, turn = (k: number) => (d[a + k] / 1000) + angleDiff(d[a + k] / 1000, d[b + k] / 1000) * t;
  return { pos: { x: v(0), y: v(1), z: v(2) }, q: quatFromAttitude(turn(3), turn(4), turn(5)) };
}
