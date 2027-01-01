import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attempt, encodeInputs, PHYSICS, TaskBot, type BoardEntry, type Submission } from '@spidi-flight/shared';
import { loadTestField } from '../../shared/src/terrain/testField';
import { createApp } from './app';
import { ServerTerrain } from './terrain';

const staticDir = fileURLToPath(new URL('../../client/public', import.meta.url));
let app: ReturnType<typeof createApp>, dir = '', base = '', ip = 0;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'spidi-flight-api-'));
  app = createApp({ staticDir, dataDir: dir, trustProxy: ['127.0.0.1'] });
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
});
afterAll(async () => {
  app.hub.close();
  await new Promise((r) => app.server.close(r));
  rmSync(dir, { recursive: true, force: true });
});

/** every call from another device, unless told otherwise */
async function call(path: string, body?: unknown, o: { method?: string; from?: string; headers?: Record<string, string> } = {}) {
  const res = await fetch(base + path, {
    method: o.method ?? (body === undefined ? 'GET' : 'POST'), headers: { 'x-forwarded-for': o.from ?? `10.1.0.${++ip}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...o.headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

// the browser has the whole terrain, the server only what it needs
const { field } = loadTestField(), { tasks } = ServerTerrain.open(staticDir)!;
function flight(id: string, name: string, boost = true): Submission {
  const task = tasks.find((t) => t.id === id)!, run = attempt(field, task, 'trainer', 'easy'), bot = new TaskBot(run, boost);
  while (!run.over) bot.step();
  return { physics: PHYSICS, name, task: id, aircraft: 'trainer', mode: 'easy', nr: 0, ticks: run.result!.ticks, points: run.result!.landing?.total ?? 0, inputs: encodeInputs(run.sim.log) };
}
const ranking = async (task: string) => (await call(`/api/ranking?task=${task}&aircraft=trainer&mode=easy`)).data.entries as BoardEntry[];

describe('ranking', () => {
  it('takes flights the server gets the same result for, best first, with a ghost', async () => {
    const slow = flight('lake', 'Anna', false), fast = flight('lake', 'Ben');
    expect((await call('/api/flights', slow)).data).toMatchObject({ rank: 1 });
    expect((await call('/api/flights', fast)).data).toMatchObject({ rank: 1 });
    expect((await call('/api/flights', slow)).data).toMatchObject({ rank: 0, error: expect.stringContaining('Platz 2') });
    const list = await ranking('lake');
    expect(list.map((e) => [e.name, e.ticks])).toEqual([['Ben', fast.ticks], ['Anna', slow.ticks]]);
    const ghost = await call(`/api/ghost?id=${list[0].id}`);
    expect((ghost.data.flight as number[]).length).toBeGreaterThan(600);
    app.api.flushSync();
    expect(JSON.parse(readFileSync(join(dir, 'ranking.json'), 'utf8')).entries).toHaveLength(2);
  });

  it('landings count by points', async () => {
    const sub = flight('land-buttwil', 'Anna');
    expect((await call('/api/flights', sub)).data).toMatchObject({ rank: 1 });
    expect((await ranking('land-buttwil'))[0].points).toBe(sub.points);
  });

  it('refuses a manipulated best time', async () => {
    const honest = flight('tower', 'Cheat');
    expect((await call('/api/flights', { ...honest, ticks: honest.ticks - 300 })).data).toMatchObject({ rank: 0, error: 'Das Ergebnis passt nicht zum Flug' });
    // the inputs of another course, or only a part of them
    expect((await call('/api/flights', { ...flight('lake', 'Cheat'), task: 'tower' })).data.rank).toBe(0);
    expect((await call('/api/flights', { ...honest, inputs: honest.inputs.slice(0, 200) })).data.rank).toBe(0);
    expect((await call('/api/flights', { ...honest, aircraft: 'aerobat' })).data.rank).toBe(0);
    expect(await ranking('tower')).toEqual([]);
  });

  it('refuses broken requests', async () => {
    expect((await call('/api/flights', { task: 'lake' })).status).toBe(400);
    expect((await call('/api/flights', '{')).status).toBe(400);
    expect((await call('/api/flights', {}, { headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await call('/api/flights', {}, { headers: { origin: 'http://fremd.example' } })).status).toBe(403);
    expect((await call('/api/flights', `"${'x'.repeat(1.2e6)}"`)).status).toBe(413);
    expect((await call('/api/ranking?task=lake&aircraft=ufo&mode=easy')).status).toBe(400);
    expect((await call('/api/ghost?id=../../ranking')).status).toBe(404);
    expect((await call('/api/nichts')).status).toBe(404);
    let status = 0;
    for (let i = 0; i < 20 && status !== 429; i++) ({ status } = await call('/api/profiles', {}, { from: '10.9.9.9' }));
    expect(status).toBe(429);
  });
});

describe('profiles', () => {
  const p = { id: 'abcdef012345', name: 'Mia', livery: 0, log: { seconds: 60, landings: 1, outside: 0, places: ['buttwil'], stars: {}, points: 0, races: 0 } };
  it('are kept, merged and deleted', async () => {
    expect((await call('/api/profiles', p)).status).toBe(200);
    await call('/api/profiles', { ...p, name: 'Mia 2', log: { ...p.log, seconds: 30, places: ['beromuenster'] } });
    const { data } = await call('/api/profiles');
    expect(data.profiles).toEqual([{ ...p, name: 'Mia 2', log: { ...p.log, places: ['buttwil', 'beromuenster'] } }]);
    expect((await call('/api/profiles', { id: 'x' })).status).toBe(400);
    let reports = 0;
    const state = { on: true as const, players: [], looks: {} };
    expect((await call('/api/spidi')).data).toEqual({ on: false });
    app.api.connect({ changed: () => reports++, state: () => state });
    expect((await call('/api/spidi')).data).toEqual(state);
    expect(await (await fetch(`${base}/api/spidi`, { headers: { 'user-agent': 'Mozilla/5.0 SpidiFlightApp/1.0' } })).json()).toEqual({ on: false });
    await call('/api/profiles', p);
    expect(app.api.profiles()[0].log.places).toHaveLength(2);
    await call('/api/profiles', { id: p.id }, { method: 'DELETE' });
    expect(reports).toBe(2);
    expect((await call('/api/profiles')).data.profiles).toEqual([]);
  });
});
