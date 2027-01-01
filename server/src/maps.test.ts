import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MapsInfo } from '@spidi-flight/shared';
import { createApp } from './app';
import { MapStore, type MapOptions } from './maps';

let dir = '';
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'spidi-flight-maps-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const data = () => join(dir, 'data'), maps = () => (existsSync(join(data(), 'maps')) ? readdirSync(join(data(), 'maps')) : []);

function pack(files: [string, string][]) {
  const list = Buffer.from(JSON.stringify(files.map(([n, c]) => [n, Buffer.byteLength(c)]))), size = Buffer.alloc(4);
  size.writeUInt32LE(list.length);
  return Buffer.concat([Buffer.from('SPIDIMAP1\n'), size, list, ...files.map((f) => Buffer.from(f[1]))]);
}
const GOOD = pack([['module.json', '{"id":"bern"}'], ['terrain/10/-3_-4.0123abcd.bin', 'Berg'], ['landuse/real/5_12.0123abcd.bin', 'Haus']]);
/** a game that knows one module */
function game(file = GOOD, change: { size?: number; sha256?: string } = {}) {
  const sha256 = createHash('sha256').update(file).digest('hex');
  writeFileSync(join(dir, 'maps.json'), JSON.stringify([{ id: 'bern', name: 'Bern', url: 'https://example.org/bern', size: file.length, sha256, ...change }]));
  return `bern-${(change.sha256 ?? sha256).slice(0, 8)}`;
}
const store = (opts: MapOptions = {}) => new MapStore(dir, data(), { local: true, get: async () => new Response(new Uint8Array(GOOD)), ...opts });
async function done(s: MapStore) {
  for (let i = 0; i < 400 && s.info(true).maps[0].loading !== null; i++) await new Promise((r) => setTimeout(r, 5));
  return s.info(true).maps[0];
}

describe('MapStore', () => {
  it('loads a module, serves its files and removes it again', async () => {
    const folder = game(), s = store();
    expect(s.info(true)).toMatchObject({ change: 'free', maps: [{ id: 'bern', folder: null, old: false, loading: null }] });
    expect(s.change({ id: 'bern', action: 'load' }, true)).toBeNull();
    expect(s.change({ id: 'bern', action: 'load' }, true)?.status).toBe(409);
    expect(await done(s)).toMatchObject({ folder, error: null });
    expect(maps()).toEqual([folder]);
    expect(readFileSync(s.file(`/maps/${folder}/terrain/10/-3_-4.0123abcd.bin`)!, 'utf8')).toBe('Berg');
    expect(readFileSync(s.file(`/maps/${folder}/landuse/real/5_12.0123abcd.bin`)!, 'utf8')).toBe('Haus');
    for (const bad of [`/maps/${folder}/../../profiles.json`, `/maps/${folder}/a/../module.json`, '/maps/profiles.json', `/maps/${folder}/`]) expect(s.file(bad)).toBeNull();
    expect(s.change({ id: 'bern', action: 'remove' }, true)).toBeNull();
    expect(maps()).toEqual([]);
  });

  it.each([
    ['a wrong checksum', () => game(GOOD, { sha256: 'a'.repeat(64) }), {}],
    ['a file that is too long', () => game(GOOD, { size: GOOD.length - 1 }), {}],
    ['a file that is too short', () => game(GOOD, { size: GOOD.length + 1 }), {}],
    ['an error of the other side', () => game(), { get: async () => new Response('weg', { status: 404 }) }],
    ['a connection that breaks', () => game(), { get: async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(GOOD.subarray(0, 20))); setTimeout(() => c.error(new Error('weg')), 5); } })) }],
  ] as [string, () => string, MapOptions][])('leaves nothing behind after %s', async (_what, prepare, opts) => {
    prepare();
    const s = store(opts);
    expect(s.change({ id: 'bern', action: 'load' }, true)).toBeNull();
    expect(await done(s)).toMatchObject({ folder: null, error: 'Die Karte liess sich nicht vollständig laden' });
    expect(maps()).toEqual([]);
  });

  it('refuses names that lead out of the folder', async () => {
    for (const name of ['../profiles.json', '/etc/x.json', 'a/b/c/d.bin', 'terrain/..bin', 'x.sh']) {
      const bad = pack([['module.json', '{}'], [name, 'x']]);
      game(bad);
      const s = store({ get: async () => new Response(new Uint8Array(bad)) });
      s.change({ id: 'bern', action: 'load' }, true);
      expect((await done(s)).error, name).not.toBeNull();
      expect(maps()).toEqual([]);
      expect(readdirSync(data())).toEqual(['maps']);
    }
  });

  it('knows an older version, and replaces it only by a complete new one', async () => {
    const folder = game();
    mkdirSync(join(data(), 'maps/bern-00000000'), { recursive: true });
    mkdirSync(join(data(), 'maps/bern-11111111.part'));
    const broken = store({ get: async () => new Response('x') });
    expect(maps()).toEqual(['bern-00000000']);
    expect(broken.info(true).maps[0]).toMatchObject({ folder: null, old: true });
    broken.change({ id: 'bern', action: 'load' }, true);
    await done(broken);
    expect(maps()).toEqual(['bern-00000000']);
    const s = store();
    s.change({ id: 'bern', action: 'load' }, true);
    expect(await done(s)).toMatchObject({ folder, old: false });
    expect(maps()).toEqual([folder]);
  });

  it('asks visitors for the password, and locks after too many wrong ones', () => {
    game();
    let now = 0;
    const s = store({ local: false, password: 'sehr-geheim', now: () => now }), remove = (password?: string) => s.change({ id: 'bern', action: 'remove', password }, true);
    expect(s.info(true).change).toBe('password');
    expect(remove()?.status).toBe(403);
    expect(remove('sehr-geheim')).toBeNull();
    for (let i = 0; i < 10; i++) expect(remove('falsch')?.status).toBe(403);
    expect(remove('sehr-geheim')?.status).toBe(429);
    now += 15 * 60_000 + 1;
    expect(remove('sehr-geheim')).toBeNull();
    expect(store({ local: false }).change({ id: 'bern', action: 'remove', password: '' }, true)?.status).toBe(403);
    // the Windows app: free at the computer itself, not for the others in the network
    expect(store().change({ id: 'bern', action: 'remove' }, false)?.status).toBe(403);
  });

  it('takes only what the game knows', () => {
    game();
    const s = store();
    for (const raw of [null, 7, {}, { id: 'uri', action: 'load' }, { id: 'bern', action: 'https://example.org' }]) expect(s.change(raw, true)?.status).toBe(400);
    writeFileSync(join(dir, 'maps.json'), '[{"id":"../x","name":"x","url":"https://x","size":1,"sha256":"00"}]');
    expect(store().info(true).maps).toEqual([]);
  });
});

it('works through the server, only from its own page', async () => {
  const folder = game(), app = createApp({ staticDir: dir, dataDir: data(), maps: { local: true, get: async () => new Response(new Uint8Array(GOOD)) } });
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  const send = (headers = {}) => fetch(`${url}/api/maps`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{"id":"bern","action":"load"}' });
  try {
    expect((await send({ origin: 'http://evil.example' })).status).toBe(403);
    expect((await send({ 'x-forwarded-for': '10.0.0.7' })).status).toBe(403);
    expect((await send()).status).toBe(200);
    let info: MapsInfo;
    do info = await (await fetch(`${url}/api/maps`)).json() as MapsInfo; while (info.maps[0].loading !== null);
    expect(info.maps[0].folder).toBe(folder);
    expect(await (await fetch(`${url}/maps/${folder}/module.json`)).json()).toEqual({ id: 'bern' });
    expect((await fetch(`${url}/maps/${folder}/fehlt.json`)).status).toBe(404);
  } finally {
    app.hub.close();
    await new Promise((r) => app.server.close(r));
  }
});
