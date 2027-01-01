import { createHash, timingSafeEqual } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { mkdir, open, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { parseMapCatalogue, type MapEntry, type MapState, type MapsInfo } from '@spidi-flight/shared';

const MIN_PASSWORD = 8, MAX_WRONG = 10, LOCK_MS = 15 * 60_000;
/** nothing arrives any more for this long: give up (ms) */
const STALL_MS = 60_000;
/** start of the file of a map module, see scripts/pack-region.mjs */
const MAGIC = 'SPIDIMAP1\n';
/** longest list of files (bytes) */
const MAX_HEAD = 8 * 1024 * 1024;
/** tiles west and north of the basic map have negative numbers */
const FILE = /^(?:[a-z0-9]+\/){0,2}-?[a-z0-9]+(?:_-?[0-9]+)?(?:\.[a-f0-9]{8})?\.(?:bin|json)$/;

export interface MapOptions {
  /** needed for every change; without one (or with a short one) nobody can change the maps … */
  password?: string;
  /** … except at the computer of the server itself (Windows app) */
  local?: boolean;
  get?: (url: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Takes a map module apart into a folder. Names that could lead out of the folder are refused. */
export async function unpackMap(file: string, dir: string) {
  const fd = await open(file, 'r');
  try {
    const size = (await fd.stat()).size;
    const read = async (at: number, n: number) => {
      const b = Buffer.alloc(n);
      if (at + n > size || (await fd.read(b, 0, n, at)).bytesRead !== n) throw new Error('Datei zu kurz');
      return b;
    };
    const head = await read(0, MAGIC.length + 4), n = head.readUInt32LE(MAGIC.length);
    if (head.toString('latin1', 0, MAGIC.length) !== MAGIC || n > MAX_HEAD) throw new Error('keine Karte');
    const files = JSON.parse((await read(head.length, n)).toString('utf8')) as [string, number][];
    let at = head.length + n;
    for (const [name, bytes] of files) {
      if (!FILE.test(name) || !Number.isInteger(bytes) || bytes < 0) throw new Error('unerlaubter Dateiname');
      const path = join(dir, name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, await read(at, bytes));
      at += bytes;
    }
    if (at !== size) throw new Error('Datei zu lang');
  } finally {
    await fd.close();
  }
}

/**
 * Map modules in the data folder (Docker and Windows app). Which ones exist, where they are and their checksums is
 * part of the game (maps.json); a visitor can only name one of them. A module is complete or not there at all.
 */
export class MapStore {
  private readonly dir: string;
  private readonly catalogue: MapEntry[];
  private readonly get: NonNullable<MapOptions['get']>;
  private readonly now: () => number;
  private busy: { id: string; share: number } | null = null;
  private errors = new Map<string, string>();
  private wrong = 0;
  private lockedUntil = 0;

  constructor(staticDir: string, dataDir: string, private readonly opts: MapOptions = {}) {
    this.dir = join(dataDir, 'maps');
    this.get = opts.get ?? ((url, init) => fetch(url, init));
    this.now = opts.now ?? Date.now;
    let raw: unknown = null;
    try {
      raw = JSON.parse(readFileSync(join(staticDir, 'maps.json'), 'utf8'));
    } catch {
      /* built without modules */
    }
    this.catalogue = parseMapCatalogue(raw);
    // left over from a stop in the middle of a download
    for (const name of this.folders()) if (name.endsWith('.part')) rmSync(join(this.dir, name), { recursive: true, force: true });
  }

  private folders() {
    return existsSync(this.dir) ? readdirSync(this.dir) : [];
  }
  private folder = (m: MapEntry) => `${m.id}-${m.sha256.slice(0, 8)}`;
  /** Folders of a module, whatever its version. */
  private versions = (id: string) => this.folders().filter((f) => f.startsWith(`${id}-`) && /-[a-f0-9]{8}$/.test(f) && f.length === id.length + 9);

  /** File behind /maps/…, or null. */
  file(pathname: string): string | null {
    const [, folder, name] = /^\/maps\/([a-z0-9]+-[a-f0-9]{8})\/(.+)$/.exec(pathname) ?? [];
    return folder && FILE.test(name) ? join(this.dir, folder, name) : null;
  }

  info(local: boolean): MapsInfo {
    const there = this.folders();
    return {
      change: this.opts.local && local ? 'free' : (this.opts.password?.length ?? 0) >= MIN_PASSWORD ? 'password' : 'no',
      maps: this.catalogue.map((m): MapState => {
        const old = this.versions(m.id).find((f) => f !== this.folder(m)), ready = there.includes(this.folder(m));
        return {
          id: m.id, name: m.name, size: m.size, folder: ready ? this.folder(m) : null, old: !ready && !!old,
          loading: this.busy?.id === m.id ? this.busy.share : null, error: this.errors.get(m.id) ?? null,
        };
      }),
    };
  }

  /** Loads or removes a module. Call it only for requests from the own page. Loading goes on after the answer. */
  change(raw: unknown, local: boolean): { status: number; error: string } | null {
    const o = (raw ?? {}) as { id?: unknown; action?: unknown; password?: unknown }, m = this.catalogue.find((x) => x.id === o.id);
    const no = (status: number, error: string) => ({ status, error });
    const { change } = this.info(local);
    if (change === 'no') return no(403, 'Karten lassen sich auf diesem Server nicht über die Seite ändern');
    if (change === 'password') {
      if (this.lockedUntil > this.now()) return no(429, 'Zu viele falsche Passwörter. Bitte in einer Viertelstunde nochmals versuchen.');
      if (typeof o.password !== 'string' || !timingSafeEqual(digest(o.password), digest(this.opts.password!))) {
        if (++this.wrong >= MAX_WRONG) [this.lockedUntil, this.wrong] = [this.now() + LOCK_MS, 0];
        return no(403, 'Das Passwort stimmt nicht');
      }
      this.wrong = 0;
    }
    if (!m || (o.action !== 'load' && o.action !== 'remove')) return no(400, 'Unbekannte Karte');
    if (this.busy) return no(409, 'Es wird gerade eine Karte geladen');
    this.errors.delete(m.id);
    if (o.action === 'remove') {
      for (const f of this.versions(m.id)) rmSync(join(this.dir, f), { recursive: true, force: true });
      return null;
    }
    if (this.folders().includes(this.folder(m))) return null;
    this.busy = { id: m.id, share: 0 };
    this.load(m).catch((e: Error) => {
      console.warn(`Karte ${m.id}: ${e.message}`);
      this.errors.set(m.id, 'Die Karte liess sich nicht vollständig laden');
    }).finally(() => (this.busy = null));
    return null;
  }

  private async load(m: MapEntry) {
    const target = join(this.dir, this.folder(m)), file = `${target}.file.part`, dir = `${target}.part`, abort = new AbortController();
    let stall = setTimeout(() => abort.abort(), STALL_MS);
    mkdirSync(this.dir, { recursive: true });
    try {
      const res = await this.get(m.url, { signal: abort.signal });
      if (!res.ok || !res.body) throw new Error(`Antwort ${res.status}`);
      const hash = createHash('sha256');
      let size = 0;
      const check = new Transform({
        transform: (chunk: Buffer, _enc, done) => {
          clearTimeout(stall);
          stall = setTimeout(() => abort.abort(), STALL_MS);
          size += chunk.length;
          if (size > m.size) return done(new Error('zu gross'));
          hash.update(chunk);
          this.busy!.share = Math.min(0.97, size / m.size);
          done(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body as ReadableStream), check, createWriteStream(file), { signal: abort.signal });
      if (size !== m.size || hash.digest('hex') !== m.sha256) throw new Error('Prüfsumme stimmt nicht');
      await unpackMap(file, dir);
      renameSync(dir, target);
      for (const f of this.versions(m.id)) if (f !== this.folder(m)) rmSync(join(this.dir, f), { recursive: true, force: true });
    } finally {
      clearTimeout(stall);
      rmSync(file, { force: true });
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
