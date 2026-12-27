import { clamp, NET, packState, type FlightSim, type NetResult, type NetSlot, type ServerMsg, type TaskRun } from '@spidi-flight/shared';
import type { Net } from './net';

type Start = Extract<ServerMsg, { type: 'start' }>;

/** the own clock moves towards a better estimate this fast (ms per picture), so aircraft never jump */
const SLEW_MS = 0.5;

/** Network side of a running race: the common clock, reports of the own aircraft, news of the others. */
export class NetRace {
  readonly course: string;
  readonly own: NetSlot[];
  readonly others: NetSlot[];
  /** by place in the race; of every aircraft its place 1.. */
  places: number[] = [];
  onRow: (idx: number, row: number[]) => void = () => {};
  onFinish: (r: NetResult) => void = () => {};
  private offset: number;
  private rings: number[];
  private stop: () => void;

  constructor(readonly net: Net, private readonly start: Start) {
    this.course = start.settings.course;
    this.own = start.slots.filter((s) => s.owner === net.id);
    this.others = start.slots.filter((s) => s.owner !== net.id);
    this.rings = this.own.map(() => 0);
    this.offset = net.clock.offset;
    this.stop = net.on((m) => {
      if (m.type === 'snap') {
        this.places = m.places;
        for (const s of this.others) if (m.rows[s.idx]) this.onRow(s.idx, m.rows[s.idx]!);
      } else if (m.type === 'finish') this.onFinish(m.result);
    });
  }

  /** Once per picture. */
  adjust() {
    this.offset += clamp(this.net.clock.offset - this.offset, -SLEW_MS, SLEW_MS);
  }

  /** Race tick right now, with fraction; negative during the countdown. */
  tick() {
    return ((performance.now() + this.offset - this.start.startAt) / 1000) * 60;
  }

  /** After every tick of the own aircraft k: regularly, and exactly when a ring is passed. */
  report(k: number, sim: FlightSim, run: TaskRun | null, tick: number) {
    const ring = run?.next ?? 0, passed = ring !== this.rings[k];
    this.rings[k] = ring;
    if (passed || tick % NET.stateEvery === 0) this.net.send({ type: 'state', k, row: packState(sim.state, sim.controls.throttle, tick) });
  }

  dispose() {
    this.stop();
  }
}
