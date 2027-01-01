import * as THREE from 'three';
import { aerobatic, afloat, aircraftById, aircraftFor, withEmblem, type CrashCause, DROP_FULL, DropRun, type FlightMode, type FigureKind, FlightSim, gearOut, highEnough, JUMP_MIN, type Logbook, NO_INPUT, ownAircraft, PENALTIES, type PlayerInput, ROPE, runwayFor, stallSpeed, type Task, type TaskEvent, type TaskResult, TaskRun, taskWind, TUNING, type Vec3, type Weather, weatherById } from '@spidi-flight/shared';
import { audio } from '../audio/audio';
import { FlightCamera } from '../camera/flightCamera';
import { ALL_DEVICES, FlightInput, type DeviceSlot } from '../input/input';
import type { TouchControls } from '../input/touch';
import { createModel, type Model } from '../render/model';
import { dropTag, nameTag } from '../render/nameTag';
import { DropView } from '../render/dropView';
import { RefuelView } from '../render/refuelView';
import { RescueView } from '../render/rescueView';
import { RingView } from '../render/ringView';
import { SonicView } from '../render/sonicView';
import { WakeView } from '../render/wakeView';
import { TowView } from '../render/towView';
import type { World } from '../render/world';
import { snapshot } from '../renderer';
import { Debug } from '../ui/debug';
import { Hud, scoreText } from '../ui/hud';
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

/** A picture of a tour. */
export interface Shot {
  name: string;
  stars: number;
  /** data: address */
  url: string;
}

export interface Outcome {
  task: Task;
  result: TaskResult;
  /** the best attempt before this one */
  before: Best | null;
  record: boolean;
  /** album of a tour */
  shots: Shot[];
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
  /** favourite badge, shown next to the name */
  emblem?: string;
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
  /** of a free flight */
  weather?: Weather['id'];
  /** best results to beat and to keep; none in a splitscreen */
  results: Results | null;
  calls: Calls;
  touch?: TouchControls | null;
  player?: Player;
  livery?: number;
  /** is kept up to date */
  log?: Logbook | null;
  /** after an entry: a phone may close the game at any time */
  logged?: () => void;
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
  /** geography mode */
  names: boolean;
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
  private tow: TowView | null = null;
  private sonic: SonicView | null = null;
  private wake: WakeView | null = null;
  /** sink rate of a touchdown on water that was not shown yet */
  private splash = 0;
  /** faster than sound */
  private beyond = false;
  private tanker: RefuelView | null = null;
  /** parachutists: of the task, or for fun */
  private jump: DropRun | null = null;
  private jumpView: DropView | null = null;
  private wasTow = false;
  private shots: Shot[] = [];
  /** a picture to be taken with the next frame */
  private aim: { name: string; stars: number; at: Vec3; near: number } | null = null;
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
  /** seconds left to choose a figure with the stick */
  private armed = 0;

  constructor(o: FlightSetup) {
    this.setup = o;
    const { world, player, task } = o, prefs = player ? { ...o.prefs, aircraft: player.aircraft, mode: player.mode } : o.prefs;
    [this.world, this.prefs, this.map, this.root, this.task, this.results, this.calls, this.player] = [world, prefs, o.map, o.root, task, o.results, o.calls, player ?? null];
    this.cam = prefs.camera;
    this.names = prefs.names;
    const spec = aircraftFor(task, prefs.aircraft), air = weatherById(o.weather ?? 'fair'), { field, runways } = world.terrain;
    const home = task?.runway ?? prefs.start, runway = runwayFor(runways, home, spec);
    const onLake = prefs.start === 'water' && !!spec.floats, inAir = prefs.start === 'air' || (prefs.start === 'water' && !onLake);
    this.sim = new FlightSim(spec, prefs.mode, task?.start ?? (inAir ? 'air' : onLake ? 'water' : 'runway'), field, runway, task ? taskWind(task, runway) : air.wind, player?.place ?? player?.nr, task ? !!task.weather : air.id !== 'fair');
    this.input = new FlightInput(prefs, player?.slot ?? ALL_DEVICES, o.touch);
    this.input.winch = spec.rotor !== undefined;
    if (spec.rotor) o.touch?.helicopter();
    this.input.shutter = !!task?.tour;
    if (task?.tour) o.touch?.rename('Foto');
    this.input.jumpers = task ? !!task.drop : spec.jumpers !== undefined;
    // the flaps keep their button if somebody needs it
    this.input.jumpButton = this.input.jumpers && (!!task || (prefs.mode === 'easy' && prefs.flaps === 'auto'));
    if (this.input.jumpers) o.touch?.jumpers();
    // only without a task: nobody shall roll in the middle of a race, and the ranking replays nothing but the sticks
    this.input.figures = !task && prefs.mode === 'easy' && aerobatic(spec);
    if (this.input.figures) o.touch?.figures(prefs.flaps === 'auto');
    this.input.gearUp = this.sim.state.gear === 0;
    if (spec.glider) this.tow = new TowView(world.scene, (x, z) => field.heightAt(x, z));
    if (spec.jet?.mach) this.sonic = new SonicView(world.scene, spec);
    if (spec.floats) this.wake = new WakeView(world.scene, spec, field);
    this.model = createModel(spec, player?.livery ?? o.livery);
    this.camera = new FlightCamera(this.view, spec, field);
    this.dust = new Dust(world.scene);
    world.scene.add(this.model.root);
    if (player && player.count > 1) {
      this.tag = nameTag(withEmblem(player.name, player.emblem), player.colour);
      this.model.root.add(this.tag);
    }
    this.hud = this.begin();
    if (new URLSearchParams(location.search).get('debug') === '1') this.toggleDebug();
    if (!task && inAir) this.hud.say(prefs.mode === 'easy' ? 'Guten Flug!' : 'Du hast das Steuer', 3);
  }

  /** A new attempt: rings, clock and instruments from the beginning. */
  private begin() {
    const { task, sim, prefs, world } = this;
    this.rings?.dispose();
    this.rings = null;
    this.ended = 0;
    this.outcome = this.aim = null;
    this.shots = [];
    this.wasTow = !!sim.state.tow;
    if (task) {
      this.best = this.setup.rival ?? this.results?.best(task.id, sim.mode, sim.spec.id) ?? null;
      this.run = new TaskRun(task, sim);
      this.rings = new RingView(this.run, this.best?.ghost ?? null, sim.spec);
      world.scene.add(this.rings.group);
    }
    this.rescue?.dispose();
    this.rescue = sim.spec.rotor ? new RescueView(world.scene, sim.field, this.run?.rescue ?? null) : null;
    const refuel = this.run?.refuel;
    if (refuel) this.tanker ? this.tanker.renew(refuel) : (this.tanker = new RefuelView(world.scene, refuel, sim.spec));
    this.jumpView?.dispose();
    this.jump = this.run ? this.run.drop : sim.spec.jumpers ? new DropRun(null, sim.spec.jumpers) : null;
    this.jumpView = this.jump && new DropView(world.scene, sim, this.jump);
    const hud = new Hud(this.root, prefs, this.map, sim, this.run, this.best, (this.player?.count ?? 1) > 1, this.jump);
    if (task) {
      const chosen = aircraftById(prefs.aircraft);
      hud.say(chosen !== sim.spec && !ownAircraft(task) ? `Du fliegst «${sim.spec.name}». ${task.hint[sim.mode]}` : task.hint[sim.mode], 9);
    }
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

  /** A menu lies on top: it gets the keys, whoever opened it. */
  halt() {
    this.paused = true;
    this.input.enabled = false;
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
    if (this.jumpView && this.task) this.jumpView.group.visible = own;
    if (this.tag) this.tag.visible = !own;
    if (this.tanker) this.tanker.halo.visible = own && this.tanker.guide;
  }

  restart() {
    this.sim.restart();
    this.armed = 0;
    this.input.flaps = 0;
    this.input.gearUp = this.sim.state.gear === 0;
    this.camera.reset();
    this.down = 0;
    this.airborne = false;
    this.rescue?.reset();
    this.sonic?.reset();
    this.wake?.reset();
    this.beyond = false;
    if (this.task || this.jump) this.hud = this.begin();
  }

  /** `ready`: the terrain around the aircraft is loaded */
  frame(dt: number, ready: boolean) {
    const { sim, input } = this;
    input.gearAuto = sim.spec.floats ? !gearOut(sim.state, sim.spec, sim.env, sim.info().speed / stallSpeed(sim.spec)) : !sim.state.onGround && input.flaps === 0 && sim.state.pos.y - sim.field.heightAt(sim.state.pos.x, sim.state.pos.z) > 40;
    const wanted = input.read(dt, sim.mode === 'pilot');
    // an open menu during a network race
    this.last = input.enabled ? wanted : NO_INPUT;
    if (input.take('pause') && !this.paused) {
      input.enabled = false;
      this.calls.pause();
    }
    if (input.figures && !this.paused && ready) this.figure(this.last, dt);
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
    if (input.take('names')) {
      this.names = !this.names;
      this.hud.say(`Geografie-Modus ${this.names ? 'ein' : 'aus'}`, 2);
      if (!this.player) {
        this.prefs.names = this.names;
        savePrefs(this.prefs);
      }
    }
    if (input.take('photo') && ready && !this.paused && !this.hold) this.photo();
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
      this.jumpView?.update(dt);
    }
    const t = Math.min(1, this.rest / TICK), { prev, state } = sim;
    this.pos.set(prev.pos.x, prev.pos.y, prev.pos.z).lerp(new THREE.Vector3(state.pos.x, state.pos.y, state.pos.z), t);
    this.quat.set(prev.q.x, prev.q.y, prev.q.z, prev.q.w).slerp(new THREE.Quaternion(state.q.x, state.q.y, state.q.z, state.q.w), t);
    this.model.root.position.copy(this.pos);
    this.model.root.quaternion.copy(this.quat);
    if (!this.paused) this.model.animate(state, sim.controls, dt);
    this.rescue?.update(this.pos, this.quat, state.crashed ? 0 : (prev.flaps + (state.flaps - prev.flaps) * t) * ROPE, this.paused ? 0 : dt);
    this.tow?.update(this.pos, this.quat, state, this.paused ? 0 : dt);
    this.tanker?.update(this.pos, this.quat, state.crashed, t, this.paused ? 0 : dt, this.time);
    this.dust.update(this.paused ? 0 : dt);
    this.camera.update(this.pos, this.quat, new THREE.Vector3(state.vel.x, state.vel.y, state.vel.z), state.crashed ? 'chase' : this.cam, input.look, this.prefs.calm, dt, sim.spec.rotor ? state.flaps * ROPE : this.jumpView?.below ? 3 : 0, sim.figure?.kind === 'loop');
    this.rattle(dt);
    this.wake?.update(this.pos, this.quat, state.vel, !state.crashed && state.onGround && afloat(state, sim.spec, sim.field), this.splash, this.paused ? 0 : dt);
    if (!this.paused) this.splash = 0;
    this.hud.now = (this.jumpView?.off ?? Infinity) < DROP_FULL * 2.5;
    this.hud.update(sim, input, this.time, this.cam === 'cockpit' && !state.crashed);
    if (this.paused || !ready) audio.quiet();
    else audio.flight(sim, this.cam !== 'chase', this.player?.nr, this.player?.count);
    this.debug?.update(sim, dt);
  }

  /** «Einfach», high above the ground: the key, then the stick begins a loop or a roll. */
  private figure(stick: PlayerInput, dt: number) {
    const { sim, input } = this;
    if (input.take('gear') && !sim.figure) {
      if (sim.state.onGround || sim.state.tow) return;
      if (!highEnough(sim.state, sim.spec, sim.env)) return this.hud.say(`Kunstflug erst ab ${this.hud.length(TUNING.figureHeight)} über Boden`, 3);
      this.armed = 4;
      this.hud.say('Kunstflug: ziehen = Looping · links oder rechts = Rolle', 4);
    }
    if (this.armed <= 0) return;
    this.armed -= dt;
    const kind: FigureKind | null = stick.pitch > 0.7 ? 'loop' : Math.abs(stick.roll) > 0.7 ? (stick.roll < 0 ? 'left' : 'right') : null;
    if (!kind) return;
    this.armed = 0;
    if (sim.begin(kind)) this.hud.say(kind === 'loop' ? 'Looping!' : 'Rolle!', 2);
  }

  /** Mist and jolts near the speed of sound. */
  private rattle(dt: number) {
    const { sonic, sim, view, time } = this;
    if (!sonic) return;
    if (sim.state.crashed) return sonic.hide();
    sonic.update(this.pos, this.quat, sim.info().mach, this.paused ? 0 : dt);
    if (!sonic.shake || this.prefs.calm || this.paused) return;
    const a = sonic.shake * 0.018;
    view.rotateX(Math.sin(time * 61) * a);
    view.rotateY(Math.sin(time * 47 + 1) * a);
    view.rotateZ(Math.sin(time * 38 + 2) * a);
  }

  /** Takes a picture of what lies ahead, if it is one of the sights. */
  private photo() {
    const { run } = this;
    if (!run?.tour || run.over) return;
    const p = run.photo();
    if (!p) return this.hud.say('Kein Motiv im Bild: näher heran, Nase darauf', 2.5);
    const s = run.tour.sights[p.sight];
    this.aim = { name: s.name, stars: p.stars, at: run.tour.place(p.sight, run.seconds), near: s.near };
    audio.shutter();
    if (run.result) this.finish(run);
  }

  /** Draws the picture just taken; right before the frame itself is drawn. */
  develop() {
    const { aim, world } = this;
    if (!aim) return;
    this.aim = null;
    const cam = new THREE.PerspectiveCamera(40, 1.5, 1.5, 160000), at = new THREE.Vector3(aim.at.x, aim.at.y, aim.at.z);
    cam.position.copy(this.pos);
    // far away the lens zooms in
    cam.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((aim.near * 0.25) / this.pos.distanceTo(at))), 5, 50);
    cam.updateProjectionMatrix();
    cam.lookAt(at);
    cam.updateMatrixWorld();
    this.model.root.visible = false;
    world.update(cam, this.pos, this.sim.env.wind, 0, this.run?.seconds);
    const shot = { name: aim.name, stars: aim.stars, url: snapshot(world.scene, cam) };
    this.shots.push(shot);
    this.hud.polaroid(shot);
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
    if (this.sonic) {
      const { mach } = sim.info();
      if (!this.beyond && mach >= 1) {
        this.beyond = true;
        this.sonic.bang();
        audio.boom();
        this.hud.say('Schallmauer durchbrochen!', 3);
      } else if (mach < 0.96) this.beyond = false;
    }
    if (this.wasTow && !st.tow) {
      audio.release();
      this.hud.say('Ausgeklinkt! Jetzt trägt dich nur noch die Luft', 4);
    }
    this.wasTow = !!st.tow;
    if (st.onGround && this.wasTicks > 30) {
      if (afloat(st, sim.spec, sim.field)) audio.splash((this.splash = Math.max(0.3, st.touchdown)));
      else audio.touchdown(st.touchdown);
    }
    this.wasTicks = st.airTicks;
    if (this.setup.log && !st.onGround) this.setup.log.seconds += TICK;
    if (!st.onGround && st.airTicks > 120) this.airborne = true;
    if (this.judge()) return;
    if (!this.run && this.jump) this.freeJump(this.jump);
    if (!this.run && this.airborne && st.onGround && Math.hypot(st.vel.x, st.vel.z) < 2) {
      this.airborne = false;
      const at = sim.field.runways.find((r) => r.contains(st.pos.x, st.pos.z, 5)), place = at ? 'auf der Piste' : afloat(st, sim.spec, sim.field) ? 'auf dem Wasser' : 'im Gelände', sink = st.touchdown;
      this.landed(at?.spec.id ?? null);
      this.hud.say(`${sink < 0.8 ? 'Butterweich gelandet' : sink < 1.8 ? 'Schöne Landung' : 'Gelandet, etwas hart'} ${place} (${sink.toFixed(1)} m/s)${this.setup.log ? ' · im Flugbuch' : this.player ? '' : ' · ohne Profil kein Eintrag im Flugbuch'}`, 6);
    }
  }

  /** Parachutists in a free flight; when all are down the next group is ready. */
  private freeJump(jump: DropRun) {
    const { sim } = this;
    if (sim.drop && jump.done) {
      this.jump = jump = new DropRun(null, jump.seats);
      this.jumpView!.renew(jump);
      this.hud.jump = jump;
    }
    this.jumped(jump.step(sim.state, sim.drop, sim.field, sim.env.wind), jump);
  }

  private jumped(e: TaskEvent | null, jump: DropRun) {
    if (e === 'jump') {
      audio.release();
      this.hud.say(jump.left ? `Abgesprungen! Noch ${jump.left} an Bord` : 'Alle draussen!', 2);
    } else if (e === 'low') this.hud.say(`Zu tief zum Springen: mindestens ${this.hud.length(JUMP_MIN)} über Boden`, 2.5);
    else if (e === 'landed' && jump.plan) {
      audio.ring(jump.jumpers.filter((j) => j.phase === 'down').length);
      this.hud.say(`Gelandet, ${this.hud.length(jump.last)} vom Ziel`, 2);
    }
  }

  /** For the logbook; `runway`: null in the fields or on water. */
  private landed(runway: string | null) {
    const { log } = this.setup;
    if (!log) return;
    if (runway === null) log.outside++;
    else {
      log.landings++;
      if (!log.places.includes(runway)) log.places.push(runway);
    }
    this.setup.logged?.();
  }

  private solved(task: Task, r: TaskResult) {
    const { log } = this.setup, key = `${task.id}:${this.sim.mode}`;
    if (r.landing?.onRunway) this.landed(task.runway);
    if (!log || !r.stars) return;
    // saved by whoever shows the result
    log.stars[key] = Math.max(log.stars[key] ?? 0, r.stars);
    log.points = Math.max(log.points, r.landing?.total ?? 0);
  }

  /** The result covers the picture; with several players the others fly on. */
  private stop() {
    if (!this.player) this.halt();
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
    if (run.drop) this.jumped(e, run.drop);
    if (e === 'hit') audio.ring(run.next);
    else if (e === 'pylon') {
      audio.miss();
      this.hud.say(`Pylon berührt: ${PENALTIES.pylon} Sekunden dazu`, 1.8);
    }
    else if (e === 'miss') {
      audio.miss();
      this.hud.say(run.task.kind === 'rings' ? 'Verfehlt: 5 Sekunden dazu' : 'Verfehlt', 1.5);
    } else if (e === 'contact') {
      audio.ring(2);
      this.hud.say('Kontakt! Ruhig dahinter bleiben, der Tank füllt sich', 4);
    } else if (e === 'lost') {
      audio.miss();
      this.hud.say('Abgerissen! Zurückfallen und nochmals', 3);
    } else if (e === 'fast') {
      audio.miss();
      this.hud.say('Zu schnell für den Korb! Zurückfallen und nochmals', 3);
    } else if (e === 'past') this.hud.say('Knapp daneben! Hinter den Korb zurückfallen', 3);
    else if (e === 'near') this.hud.say('Zu nah am Tanker!', 2);
    else if (e === 'hook') {
      audio.ring(1);
      this.hud.say('Angehängt! Loslassen, die Winde zieht das Seil ein', 3);
    } else if (e === 'aboard') {
      audio.ring(4);
      this.hud.say(run.rescue!.where.includes('waiting') ? 'An Bord! Weiter zur nächsten Person' : 'Alle an Bord! Zurück zum Landeplatz', 4);
    } else if (e === 'done') {
      this.finish(run);
    }
    return false;
  }

  private finish(run: TaskRun) {
    const { task, soar } = run, result = run.result!;
    this.solved(task, result);
    audio.done(result.stars);
    this.hud.say(run.refuel ? 'Vollgetankt! Gut gemacht' : run.drop ? `Alle gelandet: ${result.points} Punkte` : run.rescue ? 'Alle in Sicherheit!' : run.tour ? 'Alle Motive im Kasten!' : soar?.plan.climb ? 'Höhe erreicht!' : soar ? `${scoreText(task, result.points)} weit gekommen` : task.land ? 'Gelandet' : 'Geschafft!', 3);
    this.outcome = { task, result, before: this.best, record: this.results?.add(run, result) ?? false, shots: this.shots };
  }

  dispose() {
    audio.quiet();
    this.rings?.dispose();
    this.rescue?.dispose();
    this.tow?.dispose();
    this.tanker?.dispose();
    this.sonic?.dispose();
    this.wake?.dispose();
    this.jumpView?.dispose();
    this.input.dispose();
    if (this.tag) dropTag(this.tag);
    this.world.scene.remove(this.model.root);
    this.model.dispose();
    this.dust.dispose();
    this.debug?.el.remove();
    this.root.replaceChildren();
  }
}
