import * as THREE from 'three';
import { aircraftById, FlightSim, TRAINER, type PlayerInput } from '@spidi-flight/shared';
import { FlightCamera } from '../camera/flightCamera';
import { FlightInput } from '../input/input';
import { AircraftModel } from '../render/aircraftModel';
import type { World } from '../render/world';
import { Debug } from '../ui/debug';
import { Hud } from '../ui/hud';
import type { MiniMap } from '../ui/minimap';
import { savePrefs, type Prefs } from '../ui/prefs';
import { Dust } from './dust';

const TICK = 1 / 60;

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
  private rest = 0;
  private time = 0;
  private down = 0;
  private airborne = false;
  private pos = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private last: PlayerInput | null = null;

  constructor(private world: World, view: THREE.PerspectiveCamera, private prefs: Prefs, map: MiniMap, private root: HTMLElement, private onPause: () => void) {
    const spec = aircraftById(prefs.aircraft) ?? TRAINER, { field, runway } = world.terrain;
    this.sim = new FlightSim(spec, prefs.mode, prefs.start, field, runway);
    this.input = new FlightInput(prefs);
    this.model = new AircraftModel(spec);
    this.camera = new FlightCamera(view, spec, field);
    this.dust = new Dust(world.scene);
    world.scene.add(this.model.root);
    this.hud = new Hud(root, prefs, map);
    if (new URLSearchParams(location.search).get('debug') === '1') this.toggleDebug();
    if (prefs.start === 'air') this.hud.say(prefs.mode === 'easy' ? 'Guten Flug!' : 'Du hast das Steuer', 3);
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
  }

  /** `ready`: the terrain around the aircraft is loaded */
  frame(dt: number, ready: boolean) {
    const { sim, input } = this;
    this.last = input.read(dt, sim.mode === 'pilot');
    if (input.take('pause') && !this.paused) {
      input.enabled = false;
      this.onPause();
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
      this.rest = Math.min(this.rest + dt, 0.1);
      while (this.rest >= TICK) {
        this.rest -= TICK;
        sim.step(this.last);
        this.events();
      }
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
        this.hud.say('Hoppla! Gleich geht es weiter …', 2);
      }
      this.down += TICK;
      if (this.down > 2.2) this.restart();
      return;
    }
    if (!st.onGround && st.airTicks > 120) this.airborne = true;
    if (this.airborne && st.onGround && Math.hypot(st.vel.x, st.vel.z) < 2) {
      this.airborne = false;
      const place = sim.runway.contains(st.pos.x, st.pos.z, 5) ? 'auf der Piste' : 'im Gelände', sink = st.touchdown;
      this.hud.say(`${sink < 0.8 ? 'Butterweich gelandet' : sink < 1.8 ? 'Schöne Landung' : 'Gelandet, etwas hart'} ${place} (${sink.toFixed(1)} m/s)`, 6);
    }
  }

  dispose() {
    this.input.dispose();
    this.world.scene.remove(this.model.root);
    this.model.dispose();
    this.dust.dispose();
    this.debug?.el.remove();
    this.root.replaceChildren();
  }
}
