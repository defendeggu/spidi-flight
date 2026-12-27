import { attitude, vec3, type Quat, type Vec3 } from '../math';

/** Something worth a picture (concept 6.1, «Rundflug»). */
export interface Sight {
  id: string;
  name: string;
  /** null: the steamer, which is somewhere on its way */
  at: Vec3 | null;
  /** good distance for a picture (m) */
  near: number;
}

/** Round trip of the paddle steamer on the Vierwaldstättersee, corners in local metres. */
export const STEAMER_WAY: readonly (readonly [number, number])[] = [[4600, 9000], [5300, 9350], [6000, 9750], [6500, 10150], [6900, 10700], [7500, 11200], [8700, 11700], [10000, 11900], [10500, 11650], [10000, 11400], [8700, 11250], [7600, 11050], [7100, 10600], [6700, 10050], [6100, 9600], [5400, 9150]];
/** speed (m/s) and level of the lake */
const KNOTS = 7;
export const LAKE_LEVEL = 433.6;

const legs = STEAMER_WAY.map(([x, z], i) => {
  const [u, v] = STEAMER_WAY[(i + 1) % STEAMER_WAY.length];
  return { x, z, dx: u - x, dz: v - z, length: Math.hypot(u - x, v - z) };
});
const round = legs.reduce((n, l) => n + l.length, 0);

/** Where the steamer is and where it heads, `seconds` after the beginning. */
export function steamer(seconds: number): Vec3 & { heading: number } {
  const spot = (way: number) => {
    let s = ((way % round) + round) % round;
    for (const l of legs) {
      if (s <= l.length) return { x: l.x + (l.dx * s) / l.length, z: l.z + (l.dz * s) / l.length };
      s -= l.length;
    }
    return legs[0];
  };
  // seen from bow and stern: it swings round the corners instead of jumping
  const way = seconds * KNOTS, a = spot(way - 90), b = spot(way + 90);
  return { x: (a.x + b.x) / 2, y: LAKE_LEVEL, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, a.z - b.z) };
}

/** Widest angle beside the middle of the picture (rad), and farthest distance as a multiple of the good one. */
const VIEW = 0.5;
const FAR = 5;

export interface Photo {
  sight: number;
  stars: number;
}

/** Tour without a clock: take a picture of every sight. */
export class TourRun {
  /** stars of the picture of each sight, null: still missing */
  readonly taken: (number | null)[];

  constructor(readonly sights: readonly Sight[]) {
    this.taken = sights.map(() => null);
  }

  place(i: number, seconds: number): Vec3 {
    return this.sights[i].at ?? steamer(seconds);
  }

  /** the nearest one without a picture, −1 when all are done */
  nearest(p: Vec3, seconds: number) {
    let best = -1, far = Infinity;
    this.sights.forEach((_, i) => {
      const q = this.place(i, seconds), d = Math.hypot(q.x - p.x, q.z - p.z);
      if (this.taken[i] === null && d < far) [best, far] = [i, d];
    });
    return best;
  }

  /** What a picture along the nose would show: the best sight in it, or null. */
  look(p: Vec3, q: Quat, seconds: number): Photo | null {
    const { heading } = attitude(q), nose = vec3(Math.sin(heading), 0, -Math.cos(heading));
    let best: Photo | null = null;
    this.sights.forEach((s, i) => {
      if (this.taken[i] !== null) return;
      const at = this.place(i, seconds), dx = at.x - p.x, dz = at.z - p.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, at.y - p.y);
      // sideways as the camera sees it, and not straight below
      const side = Math.acos(Math.min(1, Math.max(-1, (dx * nose.x + dz * nose.z) / Math.max(1, flat)))), below = Math.atan2(p.y - at.y, flat);
      if (d > s.near * FAR || side > VIEW || below > 0.55 || below < -0.5) return;
      const stars = d < s.near * 1.6 && side < 0.26 ? 3 : d < s.near * 3 ? 2 : 1;
      if (!best || stars > best.stars) best = { sight: i, stars };
    });
    return best;
  }

  snap(p: Vec3, q: Quat, seconds: number) {
    const photo = this.look(p, q, seconds);
    if (photo) this.taken[photo.sight] = photo.stars;
    return photo;
  }

  get done() {
    return this.taken.every((t) => t !== null);
  }

  get stars() {
    return Math.round(this.taken.reduce<number>((n, t) => n + (t ?? 0), 0) / this.taken.length);
  }
}
