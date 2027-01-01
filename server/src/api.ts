import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { aircraftById, MAX_PROFILES, mergeLogs, parseProfile, parseSubmission, type Profile } from '@spidi-flight/shared';
import { version } from '../package.json';
import { Board } from './board';
import { sameOrigin } from './hub';
import { JsonFile } from './jsonFile';
import { ServerUpdater, type UpdateOptions } from './kit/updateServer';
import type { MapStore } from './maps';
import { fromApp, type SpidiLink, type SpidiState } from './spidiLink';
import type { ServerTerrain } from './terrain';
import { Verifier } from './verify';

type Link = Pick<SpidiLink, 'changed' | 'state'>;

/** the longest flight with a stick that never rests */
const MAX_BODY = 1024 * 1024;
/** changes (flights, profiles) per address: this many at once, one more every RATE_MS */
const RATE_BURST = 12;
const RATE_MS = 5000;

export interface ApiOptions {
  dataDir: string;
  profiles: boolean;
  ip: (req: IncomingMessage) => string;
  /** null without a built client: flights cannot be checked then */
  terrain: ServerTerrain | null;
  update?: UpdateOptions;
  maps: MapStore;
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** From the same computer, without a proxy in between. */
const isLocal = (req: IncomingMessage) => /^(?:127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for'];

/** Permanent data under /api/: ranking, ghosts and profiles (concept 6.4). */
export function createApi({ dataDir, profiles: profilesOn, ip, terrain, update, maps }: ApiOptions) {
  const updater = new ServerUpdater(dataDir, version, update);
  const board = new Board(dataDir), verifier = terrain && new Verifier(board, terrain);
  const profiles = new JsonFile<Profile[]>(join(dataDir, 'profiles.json'), (raw) => (Array.isArray(raw) ? raw.map(parseProfile).filter((p) => p !== null) : []));

  /** to the Spidi Hub, only in Docker and only if one is set up */
  let link: Link | null = null;

  /** changes left per address and when they were counted */
  const budget = new Map<string, { left: number; at: number }>();
  function allow(who: string) {
    const now = Date.now();
    for (const [k, b] of budget) if (now - b.at > RATE_BURST * RATE_MS) budget.delete(k);
    const b = budget.get(who) ?? { left: RATE_BURST, at: now };
    b.left = Math.min(RATE_BURST, b.left + (now - b.at) / RATE_MS);
    b.at = now;
    budget.set(who, b);
    if (b.left < 1) return false;
    b.left--;
    return true;
  }

  /** Reads the JSON body of a change after checking where it comes from. */
  async function change(req: IncomingMessage): Promise<unknown> {
    if (!sameOrigin(req)) throw new HttpError(403, 'Fremde Herkunft');
    // a foreign page cannot send this type without asking first
    if (!/^application\/json\b/.test(String(req.headers['content-type']))) throw new HttpError(415, 'JSON erwartet');
    if (!allow(ip(req))) throw new HttpError(429, 'Zu viele Anfragen, bitte kurz warten');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req as AsyncIterable<Buffer>) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413, 'Zu gross');
      chunks.push(c);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, 'Kein gültiges JSON');
    }
  }

  /** The badges over all games; the apps get nothing of it. */
  const spidi = (req: IncomingMessage): SpidiState => (link && !fromApp(req.headers['user-agent']) ? link.state() : { on: false });

  async function answer(req: IncomingMessage, url: URL): Promise<unknown> {
    const get = (k: string) => url.searchParams.get(k) ?? '';
    switch (`${req.method} ${url.pathname}`) {
      case 'GET /api/ranking': {
        const mode = get('mode');
        if (!aircraftById(get('aircraft')) || (mode !== 'easy' && mode !== 'pilot')) throw new HttpError(400, 'Unbekanntes Flugzeug oder unbekannte Steuerung');
        return { entries: board.top({ task: get('task'), aircraft: get('aircraft'), mode }) };
      }
      case 'GET /api/ghost': {
        const g = board.ghost(get('id'));
        if (!g) throw new HttpError(404, 'Kein Geist vorhanden');
        return g;
      }
      case 'POST /api/flights': {
        const body = await change(req);
        if (!verifier) throw new HttpError(503, 'Dieser Server kann keine Flüge prüfen');
        const sub = parseSubmission(body, terrain.tasks);
        if (!sub) throw new HttpError(400, 'Ungültiger Flug oder andere Version. Bitte die Seite neu laden.');
        if (verifier.busy) throw new HttpError(503, 'Zu viele Flüge in Prüfung');
        return verifier.submit(sub);
      }
      case 'GET /api/profiles':
        return { enabled: profilesOn, profiles: profilesOn ? profiles.value : [] };
      case 'POST /api/profiles': {
        if (!profilesOn) throw new HttpError(403, 'Profile auf dem Server sind ausgeschaltet');
        const p = parseProfile(await change(req));
        if (!p) throw new HttpError(400, 'Ungültiges Profil');
        const old = profiles.value.find((x) => x.id === p.id), list = profiles.value.filter((x) => x !== old);
        if (list.length >= MAX_PROFILES) throw new HttpError(409, `Höchstens ${MAX_PROFILES} Profile`);
        // flown with on another device in the meantime: nothing gets lost
        const kept = old ? { ...p, log: mergeLogs(old.log, p.log) } : p;
        profiles.value = [...list, kept];
        profiles.save();
        link?.changed();
        return { profile: kept };
      }
      case 'DELETE /api/profiles': {
        if (!profilesOn) throw new HttpError(403, 'Profile auf dem Server sind ausgeschaltet');
        const { id } = ((await change(req)) ?? {}) as { id?: unknown };
        profiles.value = profiles.value.filter((x) => x.id !== id);
        profiles.save();
        link?.changed();
        return { ok: true };
      }
      case 'GET /api/spidi':
        return spidi(req);
      case 'GET /api/maps':
        return maps.info(isLocal(req));
      case 'POST /api/maps': {
        const no = maps.change(await change(req), isLocal(req));
        if (no) throw new HttpError(no.status, no.error);
        return maps.info(isLocal(req));
      }
      case 'GET /api/update':
        return updater.info();
      case 'POST /api/update': {
        const { password } = ((await change(req)) ?? {}) as { password?: unknown };
        const { status, body } = updater.ask(password);
        if ('error' in body) throw new HttpError(status, body.error);
        return body;
      }
      default:
        throw new HttpError(404, 'Nicht gefunden');
    }
  }

  return {
    async handle(req: IncomingMessage, res: ServerResponse, url: URL) {
      let status = 200, body: unknown;
      try {
        body = await answer(req, url);
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        status = e.status;
        body = { error: e.message };
      }
      if (res.destroyed) return;
      // the rest of a refused upload is not read any more
      if (status === 413) res.setHeader('connection', 'close');
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
    },

    /** The profiles as they are now. */
    profiles: (): readonly Profile[] => (profilesOn ? profiles.value : []),

    /** From now on the hub hears of changed profiles, and the browsers of badges. */
    connect(to: Link) {
      link = to;
    },

    flushSync() {
      board.flush();
      profiles.flush();
    },
  };
}
