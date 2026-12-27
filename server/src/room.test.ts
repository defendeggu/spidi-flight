import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { attempt, NET, packState, TaskBot, type NetPlayer, type NetSlot, type ServerMsg, type TaskRun } from '@spidi-flight/shared';
import { Pilot } from './pilot';
import { Room, type Peer } from './room';
import { ServerTerrain } from './terrain';

const terrain = ServerTerrain.open(fileURLToPath(new URL('../../client/public', import.meta.url)))!, courses = terrain.tasks.filter((t) => t.kind === 'rings');
const player = (name: string, o: Partial<NetPlayer> = {}): NetPlayer => ({ name, aircraft: 'trainer', mode: 'easy', livery: 0, ...o });
type Of<T extends ServerMsg['type']> = Extract<ServerMsg, { type: T }>;

/** A device: flies its aircraft with the bot and reports like the browser does. */
class Device implements Peer {
  got: ServerMsg[] = [];
  runs: { run: TaskRun; bot: TaskBot }[] = [];
  own: NetSlot[] = [];
  constructor(readonly id: string, private room: Room, players: NetPlayer[], private boost = true) {
    expect(room.add(this, players)).toBeNull();
  }
  send(m: ServerMsg) {
    this.got.push(JSON.parse(JSON.stringify(m)) as ServerMsg);
    if (m.type !== 'start') return;
    this.own = m.slots.filter((s) => s.owner === this.id);
    const task = courses.find((t) => t.id === m.settings.course);
    this.runs = !task ? [] : this.own.map((s) => {
      const run = attempt(terrain.field, task, s.aircraft, s.mode, s.idx);
      return { run, bot: new TaskBot(run, this.boost) };
    });
  }
  last<T extends ServerMsg['type']>(type: T) {
    return this.got.filter((m): m is Of<T> => m.type === type).at(-1);
  }
  say(m: Parameters<Room['handle']>[1]) {
    this.room.handle(this.id, m);
  }
  /** flies up to a race tick */
  until(tick: number) {
    this.runs.forEach(({ run, bot }, k) => {
      while (run.ticks < tick && !run.over) {
        const { x, z } = run.sim.state.pos, rings = run.next;
        if (run.ticks % 30 === 0) terrain.need(x, z);
        bot.step();
        if (run.ticks % NET.stateEvery === 0 || run.next !== rings) this.say({ type: 'state', k, row: packState(run.sim.state, 1, run.ticks) });
      }
    });
  }
}

function setup() {
  let now = 0;
  const room = new Room('TEST', courses, () => now);
  return { room, at: (tick: number) => (now = NET.startDelayMs + (tick / 60) * 1000), wait: (ms: number) => (now += ms) };
}

describe('network race', () => {
  it('three devices: same start, order and times by the server, as the pilots flew them', () => {
    const { room, at } = setup();
    const a = new Device('a', room, [player('Anna', { aircraft: 'aerobat' }), player('Alma')]), b = new Device('b', room, [player('Ben', { aircraft: 'porter' })]), c = new Device('c', room, [player('Cleo')], false);
    b.say({ type: 'start' });
    expect(b.last('start')).toBeUndefined();
    a.say({ type: 'start' });
    expect(a.last('start')!.slots.map((s) => [s.name, s.idx, s.k])).toEqual([['Anna', 0, 0], ['Alma', 1, 1], ['Ben', 2, 0], ['Cleo', 3, 0]]);
    for (let t = 30; t < 400 * 60 && !a.last('end'); t += 30) {
      at(t);
      for (const d of [a, b, c]) d.until(t);
      room.update();
    }
    const end = c.last('end')!;
    expect(end.results.map((r) => r.out)).toEqual([false, false, false, false]);
    for (const [d, k, idx] of [[a, 0, 0], [a, 1, 1], [b, 0, 2], [c, 0, 3]] as const) {
      const r = end.results.find((x) => x.idx === idx)!, { result } = d.runs[k].run;
      expect([r.ticks, r.missed]).toEqual([result!.ticks, result!.missed]);
    }
    expect(end.results[0].name).toBe('Anna');
    expect(end.results.map((r) => r.ticks)).toEqual([...end.results.map((r) => r.ticks)].sort((x, y) => x - y));
    // places while flying: the first one led
    expect(a.got.filter((m): m is Of<'snap'> => m.type === 'snap').at(-1)!.places[0]).toBe(1);
    expect(a.last('room')!.phase).toBe('lobby');
    room.close();
  });

  it('who leaves is out, a silent one is out at the time limit, the host moves on', () => {
    const { room, at } = setup();
    const a = new Device('a', room, [player('Anna')]), b = new Device('b', room, [player('Ben', { aircraft: 'aerobat' })]), c = new Device('c', room, [player('Cleo')]);
    a.say({ type: 'start' });
    let t = 0;
    for (; t < 300 * 60 && !b.last('finish')?.result.ticks; t += 60) {
      at(t);
      b.until(t);
      if (t === 600) room.remove('a');
      room.update();
    }
    expect(b.last('room')!.hostId).toBe('b');
    expect(b.last('end')).toBeUndefined();
    at(t + (NET.waitSeconds + 2) * 60);
    room.update();
    expect(c.last('end')!.results.map((r) => [r.name, r.out])).toEqual([['Ben', false], ['Anna', true], ['Cleo', true]]);
    room.close();
  });

  it('full rooms, foreign commands and free flight', () => {
    const { room, at } = setup();
    const a = new Device('a', room, [player('A'), player('B')]);
    for (let i = 0; i < 3; i++) new Device(`x${i}`, room, [player('C'), player('D')]);
    expect(room.add({ id: 'zuviel', send: () => {} }, [player('E')])).toContain('voll');
    room.handle('fremd', { type: 'start' });
    a.say({ type: 'settings', settings: { course: '' } });
    a.say({ type: 'start' });
    a.say({ type: 'settings', settings: { course: 'lake' } });
    expect(a.last('room')!.settings.course).toBe('');
    // nobody finishes, it lasts until the host ends it
    at(3600 * 60);
    room.update();
    expect(a.last('end')).toBeUndefined();
    a.say({ type: 'abort' });
    expect(a.last('aborted')!.by).toBe('A');
    room.close();
  });
});

describe('what the server does not believe', () => {
  const slot: NetSlot = { ...player('Cheat'), idx: 0, owner: 'x', k: 0 }, task = courses[0], from = task.start as { x: number; y: number; z: number; heading: number };
  const row = (tick: number, x: number, y: number, z: number, v = 50) => [tick, x, y, z, v, 0, 0, 0, 0, 0, 1, 1, 0, 0];

  it('jumps, ticks from the future or the past, impossible speed', () => {
    const p = new Pilot(slot, task, from);
    expect(p.report(row(3, from.x, from.y, from.z), 3)).toBe(true);
    expect(p.report(row(6, from.x + 3000, from.y, from.z), 6)).toBe(false);
    expect(p.report(row(600, from.x, from.y, from.z), 6)).toBe(false);
    expect(p.report(row(3, from.x, from.y, from.z), 9)).toBe(false);
    expect(p.report(row(9, from.x, from.y, from.z, 400), 9)).toBe(false);
    expect(p.refused).toBe(4);
    expect(p.report(row(12, from.x, from.y, from.z), 12)).toBe(true);
  });

  it('in free flight a crash may put the aircraft back to its start', () => {
    const pilot = new Pilot({ idx: 0, owner: 'a', k: 0, ...player('Anna') } as NetSlot, null, { x: 0, y: 500, z: 0 });
    expect(pilot.report(row(60, 40, 500, 0), 60)).toBe(true);
    expect(pilot.report(row(66, 9000, 500, 0), 66)).toBe(true);
    expect(pilot.report(row(72, 9000, 500, 0, 5000), 72)).toBe(false);
  });

  it('jumping from ring to ring brings nothing', () => {
    const p = new Pilot(slot, task, from);
    let t = 3;
    for (const g of task.rings) for (const d of [-1, 1]) p.report(row((t += 3), g.x + Math.sin(g.heading) * d, g.y, g.z - Math.cos(g.heading) * d), t);
    expect(p.next).toBe(0);
    expect(p.finished).toBe(false);
  });

  it('a slow clock does not make a fast time', () => {
    const p = new Pilot(slot, task, from), way = [from, ...task.rings];
    // flies three times as fast as it says
    let tick = 0;
    for (let i = 1; i < way.length; i++) {
      const a = way[i - 1], g = way[i], end = { x: g.x + Math.sin(g.heading), y: g.y, z: g.z - Math.cos(g.heading) }, n = Math.ceil(Math.hypot(end.x - a.x, end.y - a.y, end.z - a.z) / 3);
      for (let k = 1; k <= n; k++) p.report(row((tick += 3), a.x + ((end.x - a.x) * k) / n, a.y + ((end.y - a.y) * k) / n, a.z + ((end.z - a.z) * k) / n), tick * 3);
    }
    expect(p.finished).toBe(true);
    expect(p.ticks).toBeGreaterThan(tick * 3 - 200);
  });
});
