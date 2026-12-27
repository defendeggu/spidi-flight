import { angleDiff } from '../math';
import type { Vec3 } from '../math';

/** A ring to fly through: centre, direction of flight (clockwise from north), inner radius (m). */
export interface Ring extends Vec3 {
  heading: number;
  r: number;
  /** two pylons instead: half the distance between them, lowest and highest height for passing (m, seen from y) */
  gate?: { half: number; low: number; high: number };
}
/** pylon: through, but touched one */
export type Pass = 'hit' | 'miss' | 'pylon';
/** seconds that a mistake costs */
export const PENALTIES: Record<Pass, number> = { hit: 0, miss: 5, pylon: 3 };
/** thickness of a pylon (m) */
export const PYLON = 6;

/** Rings along a path; each one stands halfway between the directions of arriving and leaving. `from`: start of the path. */
export function ringsAlong(from: Vec3, points: readonly (readonly [x: number, y: number, z: number])[], r: number): Ring[] {
  const at = (i: number) => (i < 0 ? [from.x, from.y, from.z] : points[i]), way = (a: number) => Math.atan2(at(a + 1)[0] - at(a)[0], -(at(a + 1)[2] - at(a)[2]));
  return points.map(([x, y, z], i) => {
    const arrive = way(i - 1), leave = i + 1 < points.length ? way(i) : arrive;
    return { x, y, z, r, heading: arrive + angleDiff(arrive, leave) / 2 };
  });
}

/** Distance to the plane of the ring: negative in front of it, positive behind. */
export const beyond = (g: Ring, p: Vec3) => (p.x - g.x) * Math.sin(g.heading) - (p.z - g.z) * Math.cos(g.heading);

/** What happened between two ticks: flown through, past it, or nothing. */
export function passRing(g: Ring, a: Vec3, b: Vec3): Pass | null {
  const da = beyond(g, a), db = beyond(g, b);
  if (da > 0 || db <= 0) return null;
  const t = da / (da - db), x = a.x + (b.x - a.x) * t - g.x, y = a.y + (b.y - a.y) * t - g.y, z = a.z + (b.z - a.z) * t - g.z;
  if (g.gate) {
    const { half, low, high } = g.gate, side = Math.abs(x * Math.cos(g.heading) + z * Math.sin(g.heading)) - half;
    return y > high || y < low || side > PYLON ? 'miss' : side > 0 ? 'pylon' : 'hit';
  }
  return Math.hypot(x, y, z) <= g.r ? 'hit' : 'miss';
}

/** Radius of the turn needed to get from a place and direction to a point (m); Infinity: straight ahead. */
export function turnNeeded(from: { x: number; z: number; heading: number }, to: { x: number; z: number }) {
  const dx = to.x - from.x, dz = to.z - from.z, off = Math.abs(angleDiff(from.heading, Math.atan2(dx, -dz)));
  return off < 1e-3 ? Infinity : Math.hypot(dx, dz) / (2 * Math.sin(Math.min(off, Math.PI / 2)));
}
