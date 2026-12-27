import * as THREE from 'three';
import { aircraftById, FlightSim, TaskRun, taskWind, TRAINER, type CrashCause, type PlayerInput, type Task, type TaskResult } from '@spidi-flight/shared';
import { audio } from '../audio/audio';
import { FlightCamera } from '../camera/flightCamera';
import { FlightInput } from '../input/input';
import { AircraftModel } from '../render/aircraftModel';
import { RingView } from '../render/ringView';
import type { World } from '../render/world';
import { Debug } from '../ui/debug';
import { Hud } from '../ui/hud';
import type { MiniMap } from '../ui/minimap';
import { savePrefs, type Prefs } from '../ui/prefs';
import { Dust } from './dust';
import type { Best, Results } from './results';

const TICK = 1 / 60;
/** ?tempo=8: faster than real time, for checking tasks on computers without a graphics card */
const TEMPO = Math.min(20, Math.max(1, Number(new URLSearchParams(location.search).get('tempo')) || 1));
/** pause between the dust and «Game Over» (s) */
const AFTER = 1.8;
/** … and between the end of a task and its result */
const AFTER_TASK = 2;

export interface Crash {
  cause: CrashCause;
  seconds: number;
  metres: number;
}

export interface Outcome {
  task: Task;
  result: TaskResult;
  /** the best attempt before this one */
  before: Best | null;
  record: boolean;
}

interface Calls {
  pause: () => void;
  crash: (c: Crash) => void;
  done: (o: Outcome) => void;
}

/** One flight: fixed steps, picture in between, camera, instruments. */
export class Flight {
  readonly input: FlightInput;
  readonly sim: FlightSim;
  paused = false;
  private model: AircraftModel;
  private camera: FlightCamera;
  private hud: Hud;
  private debug: Debug | null = null;
  private dust: Dust;
  private run: TaskRun | null = null;
  private rings: RingView | null = null;
  private best: Best | null = null;
  private ended = 0;
  private outcome: Outcome | null = null;
  private rest = 0;
  private time = 0;
  private down = 0;
  private airborne = false;
  private wasTicks = 0;
  private pos = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private last: PlayerInput | null = null;

  constructor(private world: World, view: THREE.PerspectiveCamera, private prefs: Prefs, private map: MiniMap, private root: HTMLElement, private task: Task | null, private results: Results, private calls: Calls) {
    const spec = aircraftById(prefs.aircraft) ?? TRAINER, { field, runways } = world.terrain;
    const home = task?.runway ?? prefs.start, runway = runways.find((r) => r.spec.id === home) ?? runways[0];
    this.sim = new FlightSim(spec, prefs.mode, task?.start ?? (prefs.start === 'air' ? 'air' : 'runway'), field, runway, task ? taskWind(task, runway) : undefined);
    this.input = new FlightInput(prefs);
    this.model = new AircraftModel(spec);
    this.camera = new FlightCamera(view, spec, field);
    this.dust = new Dust(world.scene);
    world.scene.add(this.model.root);
    this.hud = this.begin();
    if (new URLSearchParams(location.search).get('debug') === '1') this.toggleDebug();
    if (!task && prefs.start === 'air') this.hud.say(prefs.mode === 'easy' ? 'Guten Flug!' : 'Du hast das Steuer', 3);
  }

  /** A new attempt: rings, clock and instruments from the beginning. */
  private begin() {
    const { task, sim, prefs, world } = this;
    this.rings?.dispose();
    this.rings = null;
    this.ended = 0;
    this.outcome = null;
    if (task) {
      this.best = this.results.best(task.id, sim.mode, sim.spec.id) ?? null;
      this.run = new TaskRun(task, sim);
      this.rings = new RingView(this.run, this.best?.ghost ?? null, sim.spec);
      world.scene.add(this.rings.group);
    }
    const hud = new Hud(this.root, prefs, this.map, sim, this.run, this.best);
    if (task) hud.say(task.hint[sim.mode], 9);
    return hud;
  }

  private toggleDebug() {
    if (this.debug) {
      this.debug.el.remove();
      this.debug = null;
    } else {
      this.debug = new Debug(this.sim.spec, () => {
        const { cache } = this.world.terrain;
        return `${cache.loaded} Kacheln, ${cache.waiting} unterwegs, ${this.world.view.tree.count} Bodenstücke`;
      });
      document.getElementById('app')!.append(this.debug.el);
    }
  }

  /** Back from the pause menu: buttons pressed there do not count. */
  resume() {
    this.input.syncPads();
    this.input.enabled = true;
    this.paused = false;
  }

  private restart() {
    this.sim.restart();
    this.input.flaps = 0;
    this.camera.reset();
    this.model.root.visible = true;
    this.down = 0;
    this.airborne = false;
    if (this.task) this.hud = this.begin();
  }

  /** `ready`: the terrain around the aircraft is loaded */
  frame(dt: number, ready: boolean) {
    const { sim, input } = this;
    this.last = input.read(dt, sim.mode === 'pilot');
    if (input.take('pause') && !this.paused) {
      input.enabled = false;
      this.calls.pause();
    }
    if (input.take('debug')) this.toggleDebug();
    if (input.take('restart') && !this.paused) this.restart();
    if (input.take('camera')) {
      this.prefs.camera = this.prefs.camera === 'chase' ? 'nose' : 'chase';
      savePrefs(this.prefs);
      this.camera.reset();
    }
    if (!ready) this.hud.say('Gelände wird geladen …', 0.3);
    if (!this.paused && ready) {
      this.time += dt;
      // after a long pause of the browser do not catch up more than a tenth of a second
      this.rest = Math.min(this.rest + dt * TEMPO, 0.1 * TEMPO);
      while (this.rest >= TICK) {
        this.rest -= TICK;
        sim.step(this.last);
        this.events();
        if (this.paused) break;
      }
      this.rings?.update(dt, this.time);
    }
    const t = this.rest / TICK, { prev, state } = sim;
    this.pos.set(prev.pos.x, prev.pos.y, prev.pos.z).lerp(new THREE.Vector3(state.pos.x, state.pos.y, state.pos.z), t);
    this.quat.set(prev.q.x, prev.q.y, prev.q.z, prev.q.w).slerp(new THREE.Quaternion(state.q.x, state.q.y, state.q.z, state.q.w), t);
    this.model.root.position.copy(this.pos);
    this.model.root.quaternion.copy(this.quat);
    if (!this.paused) this.model.animate(state, sim.controls, dt);
    this.dust.update(this.paused ? 0 : dt);
    this.camera.update(this.pos, this.quat, new THREE.Vector3(state.vel.x, state.vel.y, state.vel.z), state.crashed ? 'chase' : this.prefs.camera, input.look, this.prefs.calm, dt);
    this.hud.update(sim, input, this.time);
    if (this.paused || !ready) audio.quiet();
    else audio.flight(sim, this.prefs.camera === 'nose');
    this.debug?.update(sim, dt);
  }

  /** place of the aircraft, for the shadow */
  get focus() {
    return this.pos;
  }

  private events() {
    const { sim } = this, st = sim.state;
    if (sim.turned === 0) {
      this.camera.reset();
      this.hud.say('Hier endet die Welt – umgedreht');
    }
    if (st.crashed) {
      if (this.down === 0) {
        this.dust.burst(st.pos);
        this.model.root.visible = false;
        audio.crash(st.cause === 'water');
      }
      // the task was already solved
      if (this.outcome) return void this.judge();
      this.down += TICK;
      if (this.down > AFTER) {
        this.paused = true;
        this.input.enabled = false;
        this.calls.crash({ cause: st.cause ?? 'ground', seconds: sim.flown.ticks * TICK, metres: sim.flown.metres });
      }
      return;
    }
    if (st.onGround && this.wasTicks > 30) audio.touchdown(st.touchdown);
    this.wasTicks = st.airTicks;
    if (!st.onGround && st.airTicks > 120) this.airborne = true;
    if (this.judge()) return;
    if (!this.run && this.airborne && st.onGround && Math.hypot(st.vel.x, st.vel.z) < 2) {
      this.airborne = false;
      const place = sim.field.runways.some((r) => r.contains(st.pos.x, st.pos.z, 5)) ? 'auf der Piste' : 'im Gelände', sink = st.touchdown;
      this.hud.say(`${sink < 0.8 ? 'Butterweich gelandet' : sink < 1.8 ? 'Schöne Landung' : 'Gelandet, etwas hart'} ${place} (${sink.toFixed(1)} m/s)`, 6);
    }
  }

  /** Follows the task; true once its result is shown. */
  private judge() {
    const { run } = this;
    if (!run) return false;
    if (this.outcome) {
      this.ended += TICK;
      if (this.ended < AFTER_TASK) return false;
      this.paused = true;
      this.input.enabled = false;
      this.calls.done(this.outcome);
      return true;
    }
    const e = run.step();
    if (e === 'hit') audio.ring(run.next);
    else if (e === 'miss') {
      audio.miss();
      this.hud.say(run.task.kind === 'rings' ? 'Verfehlt: 5 Sekunden dazu' : 'Verfehlt', 1.5);
    } else if (e === 'done') {
      const result = run.result!;
      audio.done(result.stars);
      this.hud.say(run.task.land ? 'Gelandet' : 'Geschafft!', 3);
      this.outcome = { task: run.task, result, before: this.best, record: this.results.add(run, result) };
    }
    return false;
  }

  dispose() {
    audio.quiet();
    this.rings?.dispose();
    this.input.dispose();
    this.world.scene.remove(this.model.root);
    this.model.dispose();
    this.dust.dispose();
    this.debug?.el.remove();
    this.root.replaceChildren();
  }
}
