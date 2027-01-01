import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANES } from '../aircraft/index';
import { NO_INPUT } from '../flight/assist';
import { createTasks } from '../tasks/tasks';
import { TaskRun } from '../tasks/run';
import { loadTestField, regionDir } from '../terrain/testField';
import { usable } from '../terrain/runway';
import { FlightSim } from './sim';

/** Map modules lie in data-src/ and not in the repo: this runs where they were made, before they are packed (concept M12). */
const REGIONS = ['bern'].filter((id) => existsSync(new URL('landuse/index.json', regionDir(id))));

if (!REGIONS.length) it.skip('no map modules on this computer', () => {});

describe.each(REGIONS)('map module %s', (id) => {
  const { field, index } = loadTestField(5, id), own = field.runways.filter((r) => r.spec.map === id), hard = own.filter((r) => !r.pad);

  it.each(hard.map((r) => [r.spec.id, r] as const))('takes off from %s and gets away from the mountains', (_, r) => {
    for (const s of PLANES.filter((p) => usable(r, p))) {
      const sim = new FlightSim(s, 'easy', 'runway', field, r);
      for (let i = 0; i < 100 * 60; i++) sim.step({ ...NO_INPUT, gas: 1, pitch: 0.5 });
      expect([sim.state.crashed, sim.state.onGround], s.id).toEqual([false, false]);
      expect(sim.state.pos.y - field.heightAt(sim.state.pos.x, sim.state.pos.z), s.id).toBeGreaterThan(50);
    }
  }, 60_000);

  const landings = createTasks(field.runways).filter((t) => t.kind === 'landing' && hard.some((r) => r.spec.id === t.runway));
  it.each(landings.map((t) => [t.runway, t] as const))('the landing aid brings every plane down at %s', (name, t) => {
    const r = hard.find((h) => h.spec.id === name)!;
    for (const s of PLANES.filter((p) => usable(r, p))) {
      const run = new TaskRun(t, new FlightSim(s, 'easy', t.start!, field, r));
      while (!run.over && run.ticks < 200 * 60) {
        run.sim.step({ ...NO_INPUT, gas: -1, guide: true });
        run.step();
      }
      expect(run.result?.landing?.onRunway, `${s.id} ${run.sim.state.cause ?? ''}`).toBe(true);
    }
  }, 60_000);

  it('no step where one tile ends and another or a coarser level begins', () => {
    const worst: [number, string][] = [];
    index.levels.forEach((l, k) => l.files.forEach((f, i) => {
      if (!f) return;
      const size = l.cell * index.cells, x = index.raster.x + (l.x0 + (i % l.nx)) * size, z = index.raster.z + (l.y0 + Math.floor(i / l.nx)) * size;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let t = 0.01; t < 1; t += 0.049) {
        const px = x + (dx ? (dx > 0 ? size : 0) : t * size), pz = z + (dz ? (dz > 0 ? size : 0) : t * size);
        // only where this level is the finest on this side, and something lies on the other one
        if (field.tileAt(k, px - dx * 0.01, pz - dz * 0.01) !== i || field.finest(px - dx * 0.01, pz - dz * 0.01, 0.001)[0]?.[0] !== k || !field.finest(px + dx * 0.01, pz + dz * 0.01, 0.001).length) continue;
        const step = Math.abs(field.groundAt(px - dx * 0.01, pz - dz * 0.01) - field.groundAt(px + dx * 0.01, pz + dz * 0.01));
        worst.push([step, `${f} ${Math.round(px)} ${Math.round(pz)}`]);
      }
    }));
    worst.sort((a, b) => b[0] - a[0]);
    expect(worst.length).toBeGreaterThan(1000);
    expect(worst.filter((w) => w[0] > 0.5).slice(0, 10)).toEqual([]);
  }, 60_000);
});
