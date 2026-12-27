import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aircraftById, BOARD_SIZE, compareEntries, GHOSTS_KEPT, PHYSICS, publicName, validGhost, type BoardEntry, type SubmitResult } from '@spidi-flight/shared';
import { JsonFile } from './jsonFile';

/** A flight whose result the server has worked out itself. */
export type VerifiedFlight = Omit<BoardEntry, 'id' | 'date' | 'physics' | 'ghost'> & {
  /** places and attitudes, see GhostRecorder */
  flight: number[];
};

const ID = /^[0-9a-f-]{36}$/;
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function parseEntry(v: unknown): BoardEntry | null {
  const e = v as BoardEntry | null;
  if (!e || typeof e !== 'object' || !ID.test(String(e.id)) || !positive(e.ticks) || !e.ticks || typeof e.task !== 'string' || !aircraftById(e.aircraft) || (e.mode !== 'easy' && e.mode !== 'pilot')) return null;
  return {
    id: e.id, name: publicName(e.name), task: e.task, aircraft: e.aircraft, mode: e.mode, ticks: e.ticks, missed: positive(e.missed) ? e.missed : 0, points: positive(e.points) ? e.points : 0,
    splits: Array.isArray(e.splits) ? e.splits.filter(positive) : [], date: String(e.date ?? '').slice(0, 10), physics: positive(e.physics) ? e.physics : 0,
    // flights over other terrain or with other physics are no fair opponents
    ghost: e.ghost === true && e.physics === PHYSICS,
  };
}

/**
 * Permanent ranking (concept 6.4): the best flight per name for every task, aircraft and way of flying, the best
 * BOARD_SIZE of them. The flights of the first GHOSTS_KEPT lie as single files beside it.
 */
export class Board {
  private readonly file: JsonFile<{ version: 1; entries: BoardEntry[] }>;
  private readonly dir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'ghosts');
    this.file = new JsonFile(join(dataDir, 'ranking.json'), (raw) => {
      const list = (raw as { entries?: unknown } | null)?.entries;
      return { version: 1, entries: Array.isArray(list) ? list.map(parseEntry).filter((e) => e !== null) : [] };
    });
  }

  /** Entries of one list, best first. */
  top({ task, aircraft, mode }: Pick<BoardEntry, 'task' | 'aircraft' | 'mode'>) {
    return this.file.value.entries.filter((e) => e.task === task && e.aircraft === aircraft && e.mode === mode).sort((a, b) => compareEntries(a, b) || a.date.localeCompare(b.date));
  }

  add(f: VerifiedFlight): SubmitResult {
    const { flight, ...rest } = f, board = this.top(f), old = board.find((e) => e.name.toLowerCase() === f.name.toLowerCase());
    if (old && compareEntries(old, f) <= 0) return { rank: 0, id: '', error: `Deine Bestleistung bleibt auf Platz ${board.indexOf(old) + 1}` };
    const entry: BoardEntry = { ...rest, id: randomUUID(), date: new Date().toISOString().slice(0, 10), physics: PHYSICS, ghost: false };
    const next = [...board.filter((e) => e !== old), entry].sort(compareEntries), rank = next.indexOf(entry) + 1;
    if (rank > BOARD_SIZE) return { rank: 0, id: '', error: `Nicht unter den besten ${BOARD_SIZE}` };
    if (rank <= GHOSTS_KEPT && validGhost(flight)) entry.ghost = this.write(entry.id, flight);
    const kept = next.slice(0, BOARD_SIZE);
    for (const e of [...board, ...next]) {
      const place = kept.indexOf(e);
      if (e.ghost && (place < 0 || place >= GHOSTS_KEPT)) {
        e.ghost = false;
        rmSync(join(this.dir, `${e.id}.json`), { force: true });
      }
    }
    const others = this.file.value.entries.filter((e) => !board.includes(e));
    this.file.value.entries = [...others, ...kept];
    this.file.save();
    return { rank, id: entry.id };
  }

  private write(id: string, flight: number[]) {
    try {
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(join(this.dir, `${id}.json`), JSON.stringify(flight));
      return true;
    } catch (e) {
      console.error('[rangliste] Geist kann nicht gespeichert werden:', e);
      return false;
    }
  }

  /** Entry with its flight, null if there is none. */
  ghost(id: string): (BoardEntry & { flight: number[] }) | null {
    const entry = this.file.value.entries.find((e) => e.id === id && e.ghost);
    if (!entry) return null;
    try {
      const flight: unknown = JSON.parse(readFileSync(join(this.dir, `${entry.id}.json`), 'utf8'));
      return validGhost(flight) ? { ...entry, flight } : null;
    } catch {
      return null;
    }
  }

  flush() {
    this.file.flush();
  }
}
