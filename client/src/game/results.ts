import { validGhost, type FlightMode, type TaskResult, type TaskRun } from '@spidi-flight/shared';

const KEY = 'spidi-flight-results';

/** Best attempt at a task with one aircraft and one way of flying. */
export interface Best {
  ticks: number;
  stars: number;
  /** landing, 0 otherwise */
  points: number;
  splits: number[];
  /** only of the courses */
  ghost: number[] | null;
}

const numbers = (v: unknown): v is number[] => Array.isArray(v) && v.length < 100 && v.every(Number.isFinite);

export function parseResults(raw: string | null): Record<string, Best> {
  const out: Record<string, Best> = {};
  try {
    for (const [k, v] of Object.entries(JSON.parse(raw ?? '{}') as Record<string, Partial<Best>>))
      if (v && Number.isFinite(v.ticks) && [0, 1, 2, 3].includes(v.stars!) && Number.isFinite(v.points) && numbers(v.splits))
        out[k] = { ticks: v.ticks!, stars: v.stars!, points: v.points!, splits: v.splits, ghost: validGhost(v.ghost) ? v.ghost : null };
  } catch {
    /* broken: start again */
  }
  return out;
}

export function better(a: Best, b: Best | undefined) {
  if (!b || a.stars !== b.stars) return !b || a.stars > b.stars;
  return a.points !== b.points ? a.points > b.points : a.ticks < b.ticks;
}

/** Best results of a player on this device; the ranking for everybody lies on the server. */
export class Results {
  private all: Record<string, Best>;

  /** `profile`: every player has his own; null: whoever flies without one */
  constructor(private profile: string | null = null) {
    this.all = parseResults(localStorage.getItem(this.place));
  }

  private get place() {
    return this.profile ? `${KEY}-${this.profile}` : KEY;
  }

  /** The first profile on a device takes over what was flown there before; returns the stars as in a logbook. */
  static adopt(profile: string) {
    const raw = localStorage.getItem(KEY), stars: Record<string, number> = {};
    if (raw) localStorage.setItem(`${KEY}-${profile}`, raw);
    for (const [k, b] of Object.entries(parseResults(raw))) {
      const [task, mode] = k.split('|');
      if (b.stars) stars[`${task}:${mode}`] = Math.max(stars[`${task}:${mode}`] ?? 0, b.stars);
    }
    return stars;
  }


  private key = (task: string, mode: FlightMode, aircraft: string) => `${task}|${mode}|${aircraft}`;

  best(task: string, mode: FlightMode, aircraft: string): Best | undefined {
    return this.all[this.key(task, mode, aircraft)];
  }

  /** most stars with any aircraft */
  stars(task: string, mode: FlightMode) {
    return Math.max(0, ...Object.entries(this.all).flatMap(([k, b]) => (k.startsWith(`${task}|${mode}|`) ? [b.stars] : [])));
  }

  /** Keeps the attempt if it is the best one so far. */
  add(run: TaskRun, r: TaskResult) {
    const { task, sim } = run, b: Best = { ticks: r.ticks, stars: r.stars, points: r.landing?.total ?? 0, splits: run.splits, ghost: task.kind === 'rings' ? run.ghost.data : null };
    const k = this.key(task.id, sim.mode, sim.spec.id);
    if (!r.stars || !better(b, this.all[k])) return false;
    this.all[k] = b;
    try {
      localStorage.setItem(this.place, JSON.stringify(this.all));
    } catch {
      /* full or forbidden: only for this visit */
    }
    return true;
  }
}
