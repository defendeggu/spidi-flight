import { ROPE } from '../flight/heli';
import type { FlightState } from '../flight/model';
import { DEG, type Vec3 } from '../math';
import type { HeightField } from '../terrain/heightField';

/** People who want to be fetched, and the place to bring them to. */
export interface RescuePlan {
  people: Vec3[];
  pad: Vec3;
}

/** the hook has to be this close to somebody, sideways (m) and for this long (ticks) */
export const HOOK_REACH = 5;
const HOOK_TICKS = 45;
/** whoever lands this close is walked to (m), and waited for (ticks) */
export const WALK = 30;
const BOARD_TICKS = 60;
/** size of the landing place (m) */
export const PAD_RADIUS = 20;
const steepest = Math.cos(20 * DEG);

export type Where = 'waiting' | 'rope' | 'aboard';

/** Follows a rescue: who hangs on the rope, who is on board, and whether everybody is back. Deterministic. */
export class RescueRun {
  readonly where: Where[];
  private held = 0;
  private near = -1;

  constructor(readonly plan: RescuePlan) {
    this.where = plan.people.map(() => 'waiting');
  }

  get aboard() {
    return this.where.filter((w) => w === 'aboard').length;
  }

  /** nearest one who still waits, then the landing place; null while somebody hangs on the rope */
  target(pos: Vec3): Vec3 {
    let best: Vec3 | null = null, d = Infinity;
    this.plan.people.forEach((p, i) => {
      const far = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (this.where[i] === 'waiting' && far < d) [best, d] = [p, far];
    });
    return best ?? this.plan.pad;
  }

  step(st: FlightState, field: HeightField): 'hook' | 'aboard' | 'done' | null {
    const { where, plan } = this, { pos } = st, rope = st.flaps * ROPE, hanging = where.indexOf('rope');
    if (hanging >= 0) {
      if (rope > 1.5 && !st.onGround) return null;
      where[hanging] = 'aboard';
      return 'aboard';
    }
    const landed = st.onGround && Math.hypot(st.vel.x, st.vel.z) < 1 && field.normalAt(pos.x, pos.z).y > steepest;
    const reach = landed ? WALK : HOOK_REACH;
    let near = plan.people.findIndex((p, i) => where[i] === 'waiting' && Math.hypot(p.x - pos.x, p.z - pos.z) < reach);
    if (near >= 0 && !landed) {
      const feet = field.heightAt(plan.people[near].x, plan.people[near].z);
      if (rope < 3 || pos.y < feet + 4 || pos.y - rope > feet + 3) near = -1;
    }
    if (near >= 0) {
      this.held = near === this.near ? this.held + 1 : 1;
      this.near = near;
      if (this.held < (landed ? BOARD_TICKS : HOOK_TICKS)) return null;
      this.near = -1;
      where[near] = landed ? 'aboard' : 'rope';
      return landed ? 'aboard' : 'hook';
    }
    const home = landed && where.every((w) => w === 'aboard') && Math.hypot(plan.pad.x - pos.x, plan.pad.z - pos.z) < PAD_RADIUS;
    this.near = -1;
    this.held = home ? this.held + 1 : 0;
    return home && this.held >= 30 ? 'done' : null;
  }
}

/** Seconds a good pilot needs: the way, the heights, a stop for everybody and the landing. */
export function parTime({ people, pad }: RescuePlan) {
  let at = pad, way = 0, up = 0;
  for (const p of [...people, pad]) {
    way += Math.hypot(p.x - at.x, p.z - at.z);
    up += Math.abs(p.y - at.y);
    at = p;
  }
  return way / 42 + up / 24 + people.length * 26 + 22;
}
