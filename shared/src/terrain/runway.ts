import type { AircraftSpec } from '../aircraft/spec';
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
  /** `pad`: landing place for helicopters only */
  surface: 'grass' | 'asphalt' | 'pad';
  /** heights along it: a + b·t + c·t², t = −1..1 from one end to the other (fitted by import-terrain.mjs) */
  profile: [number, number, number];
  /** map module it belongs to; none: basic map */
  map?: string;
}

/** Around a runway (a helipad): level across for `SHOULDER` m, then blended into the terrain over `BLEND` m */
const SHOULDER = [15, 5];
const BLEND = [90, 40];

/** A runway: level across, along it a smooth parabola through the natural ground. */
export class Runway {
  readonly spec: RunwaySpec;
  /** unit vector along the runway */
  readonly dx: number;
  readonly dz: number;
  readonly pad: boolean;
  private shoulder: number;
  private soft: number;
  /** farthest point from the centre where the ground is changed (m) */
  readonly reach: number;

  constructor(s: RunwaySpec) {
    this.spec = s;
    this.dx = Math.sin(s.heading);
    this.dz = -Math.cos(s.heading);
    this.pad = s.surface === 'pad';
    this.shoulder = SHOULDER[Number(this.pad)];
    this.soft = BLEND[Number(this.pad)];
    this.reach = Math.hypot(s.length / 2, s.width / 2) + this.shoulder + this.soft;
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
    const { reach, soft } = this;
    if (Math.abs(x - this.spec.x) > reach || Math.abs(z - this.spec.z) > reach) return h;
    const { along, across } = this.local(x, z);
    const off = Math.max(Math.abs(along) - this.spec.length / 2, Math.abs(across) - this.spec.width / 2) - this.shoulder;
    if (off >= soft) return h;
    const s = this.surface(along);
    if (off <= 0) return s;
    const t = off / soft;
    return s + (h - s) * t * t * (3 - 2 * t);
  }

  contains(x: number, z: number, margin = 0) {
    const { along, across } = this.local(x, z);
    return Math.abs(along) <= this.spec.length / 2 + margin && Math.abs(across) <= this.spec.width / 2 + margin;
  }
}

/** Runway of a flight: the chosen one, or the first if this aircraft cannot use it. */
export const runwayFor = (runways: readonly Runway[], id: string, s: AircraftSpec) => runways.find((r) => r.spec.id === id && usable(r, s)) ?? runways.find((r) => usable(r, s)) ?? runways[0];
/** Can this aircraft start and land here? */
export const usable = (r: Runway, s: AircraftSpec) => (r.pad ? s.rotor !== undefined : r.spec.length >= (s.needs ?? 0));
