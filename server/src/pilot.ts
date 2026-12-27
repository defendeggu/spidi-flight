import { aircraftById, NET, passRing, PENALTIES, topSpeed, unpackState, type NetResult, type NetSlot, type Task, type Vec3 } from '@spidi-flight/shared';

/** ticks a report may be ahead of the server's clock: the clocks do not agree exactly */
const AHEAD = 30;
/** … and behind it, before the server's clock counts instead: slow connections, terrain that is still loading */
const BEHIND = 180;
/** nobody dives faster than this many times the top speed in level flight */
const DIVE = 1.8;

/** One aircraft in a race, as far as the server believes its reports (concept 6.3). */
export class Pilot {
  /** newest accepted state, null before the first one */
  row: number[] | null = null;
  next = 0;
  missed = 0;
  /** for rings and pylons (s) */
  private penalty = 0;
  /** race tick at the last ring */
  private end = 0;
  finished = false;
  out = false;
  /** reports that were left out */
  refused = 0;
  private last: { tick: number; pos: Vec3 };
  private readonly fastest: number;

  constructor(readonly slot: NetSlot, private readonly task: Task | null, start: Vec3) {
    this.last = { tick: 0, pos: start };
    this.fastest = topSpeed(aircraftById(slot.aircraft)!) * DIVE;
  }

  get done() {
    return this.finished || this.out;
  }

  /**
   * `now`: race tick by the server's clock. False: this cannot be, nothing has changed.
   * In free flight nothing is at stake and a crash puts the aircraft back to its start: jumps are allowed.
   */
  report(row: number[], now: number): boolean {
    const s = unpackState(row), { last } = this, dt = (s.tick - last.tick) / 60;
    const way = Math.hypot(s.pos.x - last.pos.x, s.pos.y - last.pos.y, s.pos.z - last.pos.z);
    if (dt <= 0 || s.tick > now + AHEAD || (this.task && way > this.fastest * dt + 2) || Math.hypot(s.vel.x, s.vel.y, s.vel.z) > this.fastest) {
      this.refused++;
      return false;
    }
    this.row = row;
    this.last = { tick: s.tick, pos: s.pos };
    if (this.done) return true;
    for (let ring = this.task?.rings[this.next]; ring; ring = this.task?.rings[this.next]) {
      const pass = passRing(ring, last.pos, s.pos);
      if (!pass) break;
      this.next++;
      if (pass === 'miss') this.missed++;
      this.penalty += PENALTIES[pass];
      // whoever lets his clock run slowly gets the time of the server
      this.end = Math.max(s.tick, now - BEHIND);
      if (this.next === this.task!.rings.length) this.finished = true;
    }
    if (s.crashed && this.task && !this.finished) this.out = true;
    return true;
  }

  /** With penalties, as shown to the players. */
  get ticks() {
    return this.end + this.penalty * 60;
  }

  /** How far he has got, the larger the further ahead. */
  progress() {
    if (this.finished) return 1e9 - this.ticks;
    const ring = this.task?.rings[this.next], { pos } = this.last;
    return this.next * 1e5 - (ring ? Math.hypot(ring.x - pos.x, ring.y - pos.y, ring.z - pos.z) : 0) - (this.out ? 1e9 : 0);
  }

  result(): NetResult {
    return { idx: this.slot.idx, name: this.slot.name, ticks: this.finished ? this.ticks : 0, missed: this.missed, out: !this.finished };
  }
}

export const order = (a: NetResult, b: NetResult) => Number(a.out) - Number(b.out) || a.ticks - b.ticks || a.idx - b.idx;
export const LIMITS = { waitTicks: NET.waitSeconds * 60, maxTicks: NET.maxSeconds * 60 };
