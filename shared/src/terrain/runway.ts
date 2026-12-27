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
  /** heights along it: a + b·t + c·t², t = −1..1 from one end to the other (fitted by import-terrain.mjs) */
  profile: [number, number, number];
}

/** beyond the runway: level across for `SHOULDER` m, then blended into the terrain over `BLEND` m */
const SHOULDER = 15;
const BLEND = 90;

/** A runway: level across, along it a smooth parabola through the natural ground. */
export class Runway {
  readonly spec: RunwaySpec;
  /** unit vector along the runway */
  readonly dx: number;
  readonly dz: number;

  constructor(s: RunwaySpec) {
    this.spec = s;
    this.dx = Math.sin(s.heading);
    this.dz = -Math.cos(s.heading);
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
    const half = this.spec.length / 2, t = along / half, [a, b, c] = this.spec.profile;
    // beyond the ends straight on
    const e = clamp(t, -1, 1);
    return a + b * e + c * e * e + (t - e) * (b + 2 * c * e);
  }

  blend(x: number, z: number, h: number) {
    const reach = this.spec.length / 2 + SHOULDER + BLEND;
    if (Math.abs(x - this.spec.x) > reach || Math.abs(z - this.spec.z) > reach) return h;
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
