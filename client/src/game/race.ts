/** Result of one player in a race. */
export interface Finish {
  name: string;
  /** with penalties; null: crashed */
  ticks: number | null;
  missed: number;
}

/** Best first; whoever crashed comes last. */
export const ranking = (list: readonly Finish[]) => [...list].sort((a, b) => (a.ticks ?? Infinity) - (b.ticks ?? Infinity) || 0);

/** Counts down before a race: 3, 2, 1, go. Feed it the time of each picture; returns what has just come up. */
export class Countdown {
  private left = 3.999;
  private shown = 4;

  get running() {
    return this.left > 1e-6;
  }

  step(dt: number): 3 | 2 | 1 | 'go' | null {
    if (!this.running) return null;
    this.left = Math.max(0, this.left - Math.min(dt, 0.25));
    // the last second belongs to the flight
    const n = Math.floor(this.left);
    if (n === this.shown) return null;
    this.shown = n;
    if (n > 0) return n as 1 | 2 | 3;
    this.left = 0;
    return 'go';
  }
}
