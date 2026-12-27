import { startPlace, NET, type ClientMsg, type NetPlayer, type NetSlot, type RoomInfo, type RoomSettings, type ServerMsg, type Task } from '@spidi-flight/shared';
import { LIMITS, order, Pilot } from './pilot';

/** What a room needs from a connection (tests use a stand-in). */
export interface Peer {
  readonly id: string;
  send(msg: ServerMsg): void;
}

interface Member {
  peer: Peer;
  players: NetPlayer[];
  ready: boolean;
}

interface Race {
  task: Task | null;
  pilots: Pilot[];
  startAt: number;
  /** race tick at which everybody still flying is out */
  limit: number;
}

/**
 * One lobby and its race (concept 6.3). The first one is the host, chooses the course and starts; if the host
 * leaves, the next one takes over.
 */
export class Room {
  private members = new Map<string, Member>();
  private settings: RoomSettings;
  private race: Race | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly id: string,
    private readonly courses: readonly Task[],
    /** server time in ms */
    private readonly now: () => number = () => performance.now(),
  ) {
    this.settings = { course: courses[0]?.id ?? '' };
  }

  get empty() {
    return this.members.size === 0;
  }

  /** the first member still here */
  private get hostId() {
    return this.members.keys().next().value ?? '';
  }

  private get pilots() {
    let n = 0;
    for (const m of this.members.values()) n += m.players.length;
    return n;
  }

  info(): RoomInfo {
    return { id: this.id, host: this.members.get(this.hostId)?.players[0].name ?? '', pilots: this.pilots, phase: this.race ? 'race' : 'lobby', course: this.settings.course };
  }

  /** Returns an error text, or null when the players are in. */
  add(peer: Peer, players: NetPlayer[]): string | null {
    if (this.pilots + players.length > NET.maxPilots) return `Raum ${this.id} ist voll (höchstens ${NET.maxPilots} Spieler).`;
    this.members.set(peer.id, { peer, players, ready: false });
    this.sendRoom();
    return null;
  }

  remove(id: string) {
    if (!this.members.delete(id)) return;
    // the race goes on without him
    const { race } = this;
    if (race) {
      for (const p of race.pilots) if (p.slot.owner === id && !p.done) this.finish(p, true);
      if (!race.pilots.some((p) => this.members.has(p.slot.owner))) this.endRace(false);
      else this.checkDone();
    }
    this.sendRoom();
  }

  handle(id: string, msg: ClientMsg) {
    const m = this.members.get(id);
    if (!m) return;
    const host = id === this.hostId;
    switch (msg.type) {
      case 'settings':
        if (!host || this.race) return;
        this.settings = msg.settings;
        this.sendRoom();
        break;
      case 'ready':
        m.ready = msg.ready;
        this.sendRoom();
        break;
      case 'start':
        if (host && !this.race) this.startRace();
        break;
      case 'abort':
        if (!host || !this.race) return;
        this.broadcast({ type: 'aborted', by: m.players[0].name });
        this.endRace(false);
        break;
      case 'state':
        this.state(m, msg.k, msg.row);
        break;
    }
  }

  private broadcast(msg: ServerMsg) {
    for (const m of this.members.values()) m.peer.send(msg);
  }

  private sendRoom() {
    this.broadcast({
      type: 'room', id: this.id, hostId: this.hostId, phase: this.race ? 'race' : 'lobby', settings: this.settings,
      clients: [...this.members.values()].map((m) => ({ id: m.peer.id, players: m.players, ready: m.ready, racing: !!this.race?.pilots.some((p) => p.slot.owner === m.peer.id) })),
    });
  }

  private startRace() {
    const slots: NetSlot[] = [], task = this.courses.find((t) => t.id === this.settings.course) ?? null;
    for (const m of this.members.values()) m.players.forEach((p, k) => slots.push({ ...p, idx: slots.length, owner: m.peer.id, k }));
    const startAt = this.now() + NET.startDelayMs;
    this.race = { task, pilots: slots.map((s) => new Pilot(s, task, startPlace(task?.start ?? 'air', s.idx))), startAt, limit: task ? LIMITS.maxTicks : Infinity };
    this.broadcast({ type: 'start', settings: this.settings, startAt, slots });
    this.sendRoom();
    this.timer = setInterval(() => {
      // a bug in one room must not end the others
      try {
        this.update();
      } catch (e) {
        console.error(`[raum ${this.id}] Rennen abgebrochen:`, e);
        this.broadcast({ type: 'aborted', by: 'Server' });
        this.endRace(false);
      }
    }, NET.snapMs);
  }

  private tick(race: Race) {
    return Math.floor(((this.now() - race.startAt) / 1000) * 60);
  }

  private state(m: Member, k: number, row: number[]) {
    const { race } = this, p = race?.pilots.find((q) => q.slot.owner === m.peer.id && q.slot.k === k);
    if (!race || !p) return;
    const was = p.done;
    p.report(row, this.tick(race));
    if (p.done && !was) this.finish(p, false);
    this.checkDone();
  }

  /** The result of one is settled; the first one through the finish sets the time limit for the others. */
  private finish(p: Pilot, gone: boolean) {
    if (gone) p.out = true;
    const { race } = this;
    if (!race?.task) return;
    if (p.finished) race.limit = Math.min(race.limit, this.tick(race) + LIMITS.waitTicks);
    this.broadcast({ type: 'finish', result: p.result() });
  }

  /** Every NET.snapMs during a race. */
  update() {
    const { race } = this;
    if (!race) return;
    if (this.tick(race) > race.limit) for (const p of race.pilots) if (!p.done) this.finish(p, true);
    this.snap(race);
    this.checkDone();
  }

  private snap(race: Race) {
    const at = race.pilots.map((p) => p.progress());
    this.broadcast({ type: 'snap', rows: race.pilots.map((p) => p.row), places: at.map((v) => 1 + at.filter((w) => w > v).length) });
  }

  private checkDone() {
    if (this.race?.task && this.race.pilots.every((p) => p.done)) this.endRace(true);
  }

  private endRace(results: boolean) {
    const { race } = this;
    if (!race) return;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.race = null;
    if (results) {
      // the last positions first, so everybody sees the last one arrive
      this.snap(race);
      this.broadcast({ type: 'end', results: race.pilots.map((p) => p.result()).sort(order) });
    }
    for (const m of this.members.values()) m.ready = false;
    this.sendRoom();
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.race = null;
  }
}
