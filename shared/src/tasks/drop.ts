import { G, DT, type FlightState } from '../flight/model';
import { clamp, copy3, vec3, type Vec3 } from '../math';
import type { HeightField } from '../terrain/heightField';

/** Parachutists: they fall, open by themselves and drift with the wind. Nobody steers and nobody gets hurt. */
export interface DropPlan {
  /** middle of the target on the ground */
  target: Vec3;
  jumpers: number;
}
export interface Jumper {
  pos: Vec3;
  vel: Vec3;
  phase: 'fall' | 'chute' | 'down';
  /** from the target once down (m) */
  far: number;
}

/** speed of the free fall and under the canopy (m/s) */
const FALL = 52, SINK = 6;
/** the canopy opens at this height above the ground (m); nobody jumps from lower than JUMP_MIN */
export const OPEN = 220;
export const JUMP_MIN = 300;
/** ticks between two of them */
const GAP = 40;
/** all points up to, none from (m) */
export const DROP_FULL = 20, DROP_NONE = 220;

export const jumpPoints = (far: number) => clamp((DROP_NONE - far) / (DROP_NONE - DROP_FULL), 0, 1);

function move(j: Jumper, wind: Vec3, ground: number, h: number) {
  const x = j.vel.x - wind.x, y = j.vel.y - wind.y, z = j.vel.z - wind.z;
  if (j.phase === 'fall' && j.pos.y - ground < OPEN) j.phase = 'chute';
  if (j.phase === 'fall') {
    const k = (G * Math.hypot(x, y, z)) / (FALL * FALL);
    j.vel = vec3(j.vel.x - x * k * h, j.vel.y - (G + y * k) * h, j.vel.z - z * k * h);
  } else {
    const k = Math.min(1, 1.4 * h);
    j.vel = vec3(j.vel.x - x * k, j.vel.y - (y + SINK) * k, j.vel.z - z * k);
  }
  j.pos = vec3(j.pos.x + j.vel.x * h, j.pos.y + j.vel.y * h, j.pos.z + j.vel.z * h);
}

const leave = (st: FlightState): Jumper => ({ pos: vec3(st.pos.x, st.pos.y - 2, st.pos.z), vel: copy3(st.vel), phase: 'fall', far: 0 });

/** Where somebody comes down who jumps now. */
export function landingPlace(st: FlightState, field: HeightField, wind: Vec3): Vec3 {
  const j = leave(st);
  for (let i = 0; i < 1500; i++) {
    const ground = field.heightAt(j.pos.x, j.pos.z);
    if (j.pos.y <= ground) break;
    move(j, wind, ground, 0.1);
  }
  return vec3(j.pos.x, field.heightAt(j.pos.x, j.pos.z), j.pos.z);
}

export type DropEvent = 'jump' | 'low' | 'landed';

/** `plan` null: jumping for fun in a free flight. */
export class DropRun {
  readonly jumpers: Jumper[] = [];
  /** how far from the target the last one landed (m) */
  last = 0;
  private wait = 0;
  private held = false;

  constructor(readonly plan: DropPlan | null, readonly seats: number) {}

  get left() {
    return this.seats - this.jumpers.length;
  }

  get done() {
    return this.left === 0 && this.jumpers.every((j) => j.phase === 'down');
  }

  /** 0..100 */
  get points() {
    return Math.round((this.jumpers.reduce((sum, j) => sum + (j.phase === 'down' ? jumpPoints(j.far) : 0), 0) / this.seats) * 100);
  }

  get stars() {
    return this.points >= 75 ? 3 : this.points >= 45 ? 2 : this.points >= 10 ? 1 : 0;
  }

  /** `drop`: the button is held */
  step(st: FlightState, drop: boolean, field: HeightField, wind: Vec3): DropEvent | null {
    let e: DropEvent | null = null;
    if (this.wait > 0) this.wait--;
    if (drop && this.left > 0 && !this.wait && !st.crashed) {
      if (st.pos.y - field.heightAt(st.pos.x, st.pos.z) >= JUMP_MIN) {
        this.jumpers.push(leave(st));
        this.wait = GAP;
        e = 'jump';
      } else if (!this.held) e = 'low';
    }
    this.held = drop;
    for (const j of this.jumpers) {
      if (j.phase === 'down') continue;
      const ground = field.heightAt(j.pos.x, j.pos.z);
      move(j, wind, ground, DT);
      if (j.pos.y > ground) continue;
      j.phase = 'down';
      j.pos.y = ground;
      j.vel = vec3();
      if (this.plan) j.far = Math.hypot(j.pos.x - this.plan.target.x, j.pos.z - this.plan.target.z);
      this.last = j.far;
      e ??= 'landed';
    }
    return e;
  }
}
