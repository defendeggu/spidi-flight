import { clamp } from '../math';

export interface RunwaySpec {
  id: string;
  name: string;
  /** centre (local m) */
  x: number;
  z: number;
  /** direction of the runway in use, clockwise from north (rad) */
  heading: number;
  length: number;
  width: number;
}

/** WGS84 → LV95 (swisstopo's approximation, better than 1 m), then local: x = E − 2662000, z = 1220500 − N */
export function localFromWgs84(lat: number, lon: number, origin = { e: 2662000, n: 1220500 }) {
  const f = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3;
  return { x: e - origin.e, z: origin.n - n };
}

function spec(id: string, name: string, a: [number, number], b: [number, number], length: number, width: number): RunwaySpec {
  const p = localFromWgs84(...a), q = localFromWgs84(...b);
  return { id, name, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, heading: Math.atan2(q.x - p.x, p.z - q.z), length, width };
}

/** Ends of the grass strip from OpenStreetMap (way 612347700), length as published. */
export const BUTTWIL = spec('buttwil', 'Flugplatz Buttwil', [47.2679333, 8.3008729], [47.2617204, 8.304146], 675, 40);

/** beyond the runway: level across for `SHOULDER` m, then blended into the terrain over `BLEND` m */
const SHOULDER = 15;
const BLEND = 90;

/** A runway: level across, along it a smooth parabola through the natural ground. */
export class Runway {
  readonly spec: RunwaySpec;
  /** unit vector along the runway */
  readonly dx: number;
  readonly dz: number;
  private k: [number, number, number];

  constructor(s: RunwaySpec, ground: (x: number, z: number) => number) {
    this.spec = s;
    this.dx = Math.sin(s.heading);
    this.dz = -Math.cos(s.heading);
    // least squares h = a + b·t + c·t² with t = along / half length, evenly spaced points
    const n = 60;
    let s2 = 0, s4 = 0, h0 = 0, h1 = 0, h2 = 0;
    for (let i = 0; i <= n; i++) {
      const t = (2 * i) / n - 1, a = (t * s.length) / 2;
      const h = ground(s.x + this.dx * a, s.z + this.dz * a);
      s2 += t * t;
      s4 += t ** 4;
      h0 += h;
      h1 += h * t;
      h2 += h * t * t;
    }
    const m = n + 1, c = (h2 - (h0 * s2) / m) / (s4 - (s2 * s2) / m);
    this.k = [(h0 - c * s2) / m, h1 / s2, c];
  }

  /** along (m from the centre, in runway direction) and across (m, right positive) */
  local(x: number, z: number) {
    const rx = x - this.spec.x, rz = z - this.spec.z;
    return { along: rx * this.dx + rz * this.dz, across: -rx * this.dz + rz * this.dx };
  }

  world(along: number, across = 0) {
    return { x: this.spec.x + this.dx * along - this.dz * across, z: this.spec.z + this.dz * along + this.dx * across };
  }

  surface(along: number) {
    const half = this.spec.length / 2, t = along / half, [a, b, c] = this.k;
    // beyond the ends straight on
    const e = clamp(t, -1, 1);
    return a + b * e + c * e * e + (t - e) * (b + 2 * c * e);
  }

  blend(x: number, z: number, h: number) {
    const { along, across } = this.local(x, z);
    const off = Math.max(Math.abs(along) - this.spec.length / 2, Math.abs(across) - this.spec.width / 2) - SHOULDER;
    if (off >= BLEND) return h;
    const s = this.surface(along);
    if (off <= 0) return s;
    const t = off / BLEND;
    return s + (h - s) * t * t * (3 - 2 * t);
  }

  contains(x: number, z: number, margin = 0) {
    const { along, across } = this.local(x, z);
    return Math.abs(along) <= this.spec.length / 2 + margin && Math.abs(across) <= this.spec.width / 2 + margin;
  }
}
