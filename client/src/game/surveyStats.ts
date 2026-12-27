/** Collects the times of the pictures; without DOM. */
export class SurveyStats {
  private times: number[] = [];
  private work = 0;
  /** longest computing time of one picture */
  peak = 0;
  triangles = 0;
  calls = 0;
  /** most tiles on their way at the same time, and pictures in which the ground below was missing */
  waiting = 0;
  missing = 0;

  /** `ms`: since the last picture; `work`: computing time of the game itself */
  add(ms: number, work: number, triangles: number, calls: number, waiting: number, ready: boolean) {
    this.times.push(ms);
    this.work += work;
    this.peak = Math.max(this.peak, work);
    this.triangles = Math.max(this.triangles, triangles);
    this.calls = Math.max(this.calls, calls);
    this.waiting = Math.max(this.waiting, waiting);
    if (!ready) this.missing++;
  }

  result() {
    const n = this.times.length, sorted = [...this.times].sort((a, b) => b - a), sum = sorted.reduce((a, b) => a + b, 0), slow = sorted.slice(0, Math.max(1, Math.ceil(n / 100)));
    if (!n) return { frames: 0, fps: 0, low: 0, longest: 0, over50: 0, work: 0 };
    return {
      frames: n,
      fps: (n * 1000) / sum,
      /** rate during the slowest hundredth of the pictures */
      low: (slow.length * 1000) / slow.reduce((a, b) => a + b, 0),
      longest: sorted[0],
      over50: sorted.filter((t) => t > 50).length,
      work: this.work / n,
    };
  }
}
