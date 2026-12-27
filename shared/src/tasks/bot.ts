import type { AircraftSpec } from '../aircraft/spec';
import { assistLimits, follow, glidePath, NO_INPUT, type PlayerInput } from '../flight/assist';
import { density, stallSpeed } from '../flight/model';
import { CircuitBot } from '../sim/bot';
import { angleDiff, clamp, DEG } from '../math';
import { beyond } from './rings';
import type { TaskRun } from './run';

/** Solves a task, with the sticks of «Einfach» or like a pilot. `boost`: as fast as possible. */
export class TaskBot {
  private circuit: CircuitBot;

  constructor(private run: TaskRun, private boost = false) {
    const { sim } = run;
    this.circuit = new CircuitBot(sim.spec, sim.env, sim.runway);
  }

  /** One tick of the simulation and of the task. */
  step() {
    const { run } = this, { sim, task } = run, { state: st, spec } = sim, easy = sim.mode === 'easy', ring = task.rings[run.next];
    if (task.start === 'runway' && this.circuit.phase === 'takeoff') {
      if (easy) {
        sim.step({ ...NO_INPUT, gas: 1 });
        if (!st.onGround && st.airTicks > 120) this.circuit.phase = 'climb';
      } else sim.fly(this.circuit.step(st));
    } else if (task.land && (!ring || run.next > 0 || task.rings.length === 0)) {
      if (easy) {
        const g = glidePath(st, spec, sim.runway);
        sim.step({ ...NO_INPUT, ...stick(spec, g.climb, g.bank), gas: -1, yaw: st.onGround ? g.yaw : 0 });
      } else {
        if (this.circuit.phase === 'takeoff') this.circuit.phase = 'final';
        sim.fly(this.circuit.step(st));
      }
    } else if (ring) {
      const max = assistLimits(spec).bank - 3 * DEG;
      const dx = ring.x - st.pos.x, dz = ring.z - st.pos.z, d = Math.hypot(dx, dz), bearing = Math.atan2(dx, -dz), track = Math.atan2(st.vel.x, -st.vel.z);
      // arrives in the direction of the ring: swings out a little
      const lead = beyond(ring, st.pos) < 0 ? clamp(0.35 * angleDiff(ring.heading, bearing), -0.4, 0.4) : 0;
      const off = 3 * angleDiff(track, bearing + lead), bank = clamp(off, -max, max), boost = this.boost && Math.abs(off) < max * 1.15, climb = clamp(Math.atan2(ring.y - st.pos.y, Math.max(60, d * 0.8)), -12 * DEG, 12 * DEG);
      if (easy) sim.step({ ...NO_INPUT, ...stick(spec, climb, bank), boost });
      else sim.fly(follow(st, spec, sim.env, { climb, bank, speed: stallSpeed(spec, density(st.pos.y)) * 1.7, flaps: 0, boost }));
    } else sim.step(NO_INPUT);
    return run.step();
  }
}

/** Sticks of «Einfach» for a path. */
const stick = (s: AircraftSpec, climb: number, bank: number): Pick<PlayerInput, 'roll' | 'pitch'> => ({ roll: clamp(bank / assistLimits(s).bank, -1, 1), pitch: clamp(climb / assistLimits(s).climb, -1, 1) });
