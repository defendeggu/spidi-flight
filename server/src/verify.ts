import { flyAgain, POINT_TOLERANCE, TICK_TOLERANCE, type CleanSubmission, type SubmitResult, type TaskRun } from '@spidi-flight/shared';
import type { Board } from './board';
import type { ServerTerrain } from './terrain';

/** flights waiting to be checked; more are refused */
const MAX_QUEUE = 10;

/**
 * Flies submitted flights again, one after another (concept 6.4) and in small pieces, so running network races do
 * not notice. Only the result the server works out itself gets into the ranking.
 */
export class Verifier {
  private waiting = 0;
  private last: Promise<unknown> = Promise.resolve();

  constructor(private readonly board: Board, private readonly terrain: ServerTerrain) {}

  get busy() {
    return this.waiting >= MAX_QUEUE;
  }

  submit(sub: CleanSubmission): Promise<SubmitResult> {
    this.waiting++;
    const job = this.last.then(async () => {
      try {
        return this.enter(sub, await this.fly(sub));
      } finally {
        this.waiting--;
      }
    });
    // one broken job must not stop the queue
    this.last = job.catch(() => {});
    return job;
  }

  private async fly(sub: CleanSubmission) {
    const g = flyAgain(this.terrain.field, sub, this.terrain.need);
    for (;;) {
      const step = g.next();
      if (step.done) return step.value;
      await new Promise((r) => setImmediate(r));
    }
  }

  private enter(sub: CleanSubmission, run: TaskRun): SubmitResult {
    const none = (error: string): SubmitResult => ({ rank: 0, id: '', error }), { result: r } = run;
    if (!r) return none('Der Flug endet nicht im Ziel');
    const points = r.landing?.total ?? 0;
    if (Math.abs(r.ticks - sub.ticks) > TICK_TOLERANCE || Math.abs(points - sub.points) > POINT_TOLERANCE) return none('Das Ergebnis passt nicht zum Flug');
    if (!r.stars) return none('Dafür gibt es noch keinen Stern');
    const rings = sub.task.kind === 'rings';
    return this.board.add({ name: sub.name, task: sub.task.id, aircraft: sub.aircraft, mode: sub.mode, ticks: r.ticks, missed: r.missed, points, splits: run.splits, flight: rings ? run.ghost.data : [] });
  }
}
