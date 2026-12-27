import * as THREE from 'three';
import { aircraftById, FlightSim, HELICOPTER, ROPE, TaskRun, taskWind, TRAINER, type CrashCause, type FlightMode, type Logbook, type PlayerInput, NO_INPUT, type Task, type TaskResult } from '@spidi-flight/shared';
import { audio } from '../audio/audio';
import { FlightCamera } from '../camera/flightCamera';
import { ALL_DEVICES, FlightInput, type DeviceSlot } from '../input/input';
import type { TouchControls } from '../input/touch';
import { createModel, type Model } from '../render/model';
import { dropTag, nameTag } from '../render/nameTag';
import { RescueView } from '../render/rescueView';
import { RingView } from '../render/ringView';
import type { World } from '../render/world';
import { Debug } from '../ui/debug';
import { Hud } from '../ui/hud';
import type { MiniMap } from '../ui/minimap';
import { CAMERAS, savePrefs, type CameraMode, type Prefs } from '../ui/prefs';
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

/** One of several players on this device. */
export interface Player {
  nr: number;
  count: number;
  name: string;
  colour: string;
  aircraft: string;
  mode: FlightMode;
  slot: DeviceSlot;
  livery: number;
  /** id of his profile */
  profile: string | null;
  /** place at the start; its number on the device if missing */
  place?: number;
}

export interface FlightSetup {
  world: World;
  prefs: Prefs;
  map: MiniMap;
  /** for the instruments */
  root: HTMLElement;
  task: Task | null;
  /** best results to beat and to keep; none in a splitscreen */
  results: Results | null;
  calls: Calls;
  touch?: TouchControls | null;
  player?: Player;
  livery?: number;
  /** is kept up to date */
  log?: Logbook | null;
  /** somebody else's flight to beat instead of the own best one */
  rival?: Best | null;
  /** network race: ticks since the start signal, with fraction */
  clock?: () => number;
  /** after every tick */
  ticked?: (ticks: number) => void;
}

/** One flight of one player: fixed steps, picture in between, camera, instruments. */
export class Flight {
  readonly view = new THREE.PerspectiveCamera(55, 1, 1.5, 160000);
  readonly input: FlightInput;
  readonly sim: FlightSim;
  paused = false;
  /** waits for the start of a race */
  hold = false;
  readonly player: Player | null;
  run: TaskRun | null = null;
  /** ticks flown since the beginning, the clock of a network race */
  private count = 0;
  private setup: FlightSetup;
  private world: World;
  private prefs: Prefs;
  readonly map: MiniMap;
  private root: HTMLElement;
  private task: Task | null;
  private results: Results | null;
  private calls: Calls;
  private cam: CameraMode;
  private tag: THREE.Sprite | null = null;
  private model: Model;
  private camera: FlightCamera;
  private hud: Hud;
  private debug: Debug | null = null;
  private dust: Dust;
  private rings: RingView | null = null;
  private rescue: RescueView | null = null;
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

  constructor(o: FlightSetup) {
    this.setup = o;
    const { world, player, task } = o, prefs = player ? { ...o.prefs, aircraft: player.aircraft, mode: player.mode } : o.prefs;
    [this.world, this.prefs, this.map, this.root, this.task, this.results, this.calls, this.player] = [world, prefs, o.map, o.root, task, o.results, o.calls, player ?? null];
    this.cam = prefs.camera;
    const spec = task?.rescue ? HELICOPTER : aircraftById(prefs.aircraft) ?? TRAINER, { field, runways } = world.terrain;
    const home = task?.runway ?? prefs.start, runway = runways.find((r) => r.spec.id === home) ?? runways[0];
    this.sim = new FlightSim(spec, prefs.mode, task?.start ?? (prefs.start === 'air' ? 'air' : 'runway'), field, runway, task ? taskWind(task, runway) : undefined, player?.place ?? player?.nr);
    this.input = new FlightInput(prefs, player?.slot ?? ALL_DEVICES, o.touch);
    this.input.winch = spec.rotor !== undefined;
    if (spec.rotor) o.touch?.helicopter();
    this.model = createModel(spec, player?.livery ?? o.livery);
    this.camera = new FlightCamera(this.view, spec, field);
    this.dust = new Dust(world.scene);
    world.scene.add(this.model.root);
    if (player && player.count > 1) {
      this.tag = nameTag(player.name, player.colour);
      this.model.root.add(this.tag);
    }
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
      this.best = this.setup.rival ?? this.results?.best(task.id, sim.mode, sim.spec.id) ?? null;
      this.run = new TaskRun(task, sim);
      this.rings = new RingView(this.run, this.best?.ghost ?? null, sim.spec);
      world.scene.add(this.rings.group);
    }
    this.rescue?.dispose();
    this.rescue = sim.spec.rotor ? new RescueView(world.scene, sim.field, this.run?.rescue ?? null) : null;
    const hud = new Hud(this.root, prefs, this.map, sim, this.run, this.best, (this.player?.count ?? 1) > 1);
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

  place(text: string) {
    this.hud.place(text);
  }

  say(text: string, seconds: number) {
    this.hud.say(text, seconds);
  }

  /** Right before a view is drawn: every player sees only his own rings, and not himself from inside. */
  show(own: boolean) {
    const inside = own && this.cam === 'cockpit';
    this.model.root.visible = !this.sim.state.crashed && !inside;
    if (this.rings) this.rings.group.visible = own;
    if (this.tag) this.tag.visible = !own;
  }

  restart() {
    this.sim.restart();
    this.input.flaps = 0;
    this.camera.reset();
    this.down = 0;
    this.airborne = false;
    this.rescue?.reset();
    if (this.task) this.hud = this.begin();
  }

  /** `ready`: the terrain around the aircraft is loaded */
  frame(dt: number, ready: boolean) {
    const { sim, input } = this;
    const wanted = input.read(dt, sim.mode === 'pilot');
    // an open menu during a network race
    this.last = input.enabled ? wanted : NO_INPUT;
    if (input.take('pause') && !this.paused) {
      input.enabled = false;
      this.calls.pause();
    }
    if (input.take('debug')) this.toggleDebug();
    // in a race nobody starts again on his own
    if (input.take('restart') && !this.paused && !(this.player && this.task)) this.restart();
    if (input.take('camera')) {
      this.cam = CAMERAS[(CAMERAS.indexOf(this.cam) + 1) % CAMERAS.length];
      if (!this.player) {
        this.prefs.camera = this.cam;
        savePrefs(this.prefs);
      }
      this.camera.reset();
    }
    if (!ready) this.hud.say('Gelände wird geladen …', 0.3);
    if (!this.paused && ready && !this.hold) {
      this.time += dt;
      // after a long pause of the browser do not catch up more than a tenth of a second
      this.rest = Math.min(this.rest + dt * TEMPO, 0.1 * TEMPO);
      const now = this.setup.clock?.();
      // the race goes on for everybody: after a break the missing ticks are flown a second and a half at a time
      if (now !== undefined) this.rest = Math.max(0, Math.min(now - this.count, 90)) * TICK;
      while (this.rest >= TICK) {
        this.rest -= TICK;
        sim.step(this.last);
        this.count++;
        this.events();
        this.setup.ticked?.(this.count);
        if (this.paused) break;
      }
      this.rings?.update(dt, this.time);
    }
    const t = Math.min(1, this.rest / TICK), { prev, state } = sim;
    this.pos.set(prev.pos.x, prev.pos.y, prev.pos.z).lerp(new THREE.Vector3(state.pos.x, state.pos.y, state.pos.z), t);
    this.quat.set(prev.q.x, prev.q.y, prev.q.z, prev.q.w).slerp(new THREE.Quaternion(state.q.x, state.q.y, state.q.z, state.q.w), t);
    this.model.root.position.copy(this.pos);
    this.model.root.quaternion.copy(this.quat);
    if (!this.paused) this.model.animate(state, sim.controls, dt);
    this.rescue?.update(this.pos, this.quat, state.crashed ? 0 : (prev.flaps + (state.flaps - prev.flaps) * t) * ROPE, this.paused ? 0 : dt);
    this.dust.update(this.paused ? 0 : dt);
    this.camera.update(this.pos, this.quat, new THREE.Vector3(state.vel.x, state.vel.y, state.vel.z), state.crashed ? 'chase' : this.cam, input.look, this.prefs.calm, dt, sim.spec.rotor ? state.flaps * ROPE : 0);
    this.hud.update(sim, input, this.time, this.cam === 'cockpit' && !state.crashed);
    if (this.paused || !ready) audio.quiet();
    else audio.flight(sim, this.cam !== 'chase', this.player?.nr, this.player?.count);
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
        audio.crash(st.cause === 'water');
      }
      // the task was already solved
      if (this.outcome) return void this.judge();
      this.down += TICK;
      if (this.down > AFTER) {
        this.stop();
        this.down = -1e9;
        this.calls.crash({ cause: st.cause ?? 'ground', seconds: sim.flown.ticks * TICK, metres: sim.flown.metres });
      }
      return;
    }
    if (st.onGround && this.wasTicks > 30) audio.touchdown(st.touchdown);
    this.wasTicks = st.airTicks;
    if (this.setup.log && !st.onGround) this.setup.log.seconds += TICK;
    if (!st.onGround && st.airTicks > 120) this.airborne = true;
    if (this.judge()) return;
    if (!this.run && this.airborne && st.onGround && Math.hypot(st.vel.x, st.vel.z) < 2) {
      this.airborne = false;
      const at = sim.field.runways.find((r) => r.contains(st.pos.x, st.pos.z, 5)), place = at ? 'auf der Piste' : 'im Gelände', sink = st.touchdown;
      if (at) this.landed(at.spec.id);
      this.hud.say(`${sink < 0.8 ? 'Butterweich gelandet' : sink < 1.8 ? 'Schöne Landung' : 'Gelandet, etwas hart'} ${place} (${sink.toFixed(1)} m/s)`, 6);
    }
  }

  /** For the logbook. */
  private landed(runway: string) {
    const { log } = this.setup;
    if (!log) return;
    log.landings++;
    if (!log.places.includes(runway)) log.places.push(runway);
  }

  private solved(task: Task, r: TaskResult) {
    const { log } = this.setup, key = `${task.id}:${this.sim.mode}`;
    if (r.landing?.onRunway) this.landed(task.runway);
    if (!log || !r.stars) return;
    log.stars[key] = Math.max(log.stars[key] ?? 0, r.stars);
    log.points = Math.max(log.points, r.landing?.total ?? 0);
  }

  /** The result covers the picture; with several players the others fly on. */
  private stop() {
    if (this.player) return;
    this.paused = true;
    this.input.enabled = false;
  }

  /** Follows the task; true once its result is shown. */
  private judge() {
    const { run } = this;
    if (!run) return false;
    if (this.outcome) {
      this.ended += TICK;
      if (this.ended < AFTER_TASK) return false;
      this.stop();
      this.ended = -1e9;
      this.calls.done(this.outcome);
      return true;
    }
    const e = run.step();
    if (e === 'hit') audio.ring(run.next);
    else if (e === 'miss') {
      audio.miss();
      this.hud.say(run.task.kind === 'rings' ? 'Verfehlt: 5 Sekunden dazu' : 'Verfehlt', 1.5);
    } else if (e === 'hook') {
      audio.ring(1);
      this.hud.say('Angehängt! Loslassen, die Winde zieht das Seil ein', 3);
    } else if (e === 'aboard') {
      audio.ring(4);
      this.hud.say(run.rescue!.where.includes('waiting') ? 'An Bord! Weiter zur nächsten Person' : 'Alle an Bord! Zurück zum Landeplatz', 4);
    } else if (e === 'done') {
      const result = run.result!;
      this.solved(run.task, result);
      audio.done(result.stars);
      this.hud.say(run.rescue ? 'Alle in Sicherheit!' : run.task.land ? 'Gelandet' : 'Geschafft!', 3);
      this.outcome = { task: run.task, result, before: this.best, record: this.results?.add(run, result) ?? false };
    }
    return false;
  }

  dispose() {
    audio.quiet();
    this.rings?.dispose();
    this.rescue?.dispose();
    this.input.dispose();
    if (this.tag) dropTag(this.tag);
    this.world.scene.remove(this.model.root);
    this.model.dispose();
    this.dust.dispose();
    this.debug?.el.remove();
    this.root.replaceChildren();
  }
}
