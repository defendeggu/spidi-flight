import { isBig, span, type AircraftSpec } from '../aircraft/spec';
import { aerobatic, Figure, highEnough, type FigureKind } from '../flight/aerobatics';
import { assist, type Lead, type PlayerInput } from '../flight/assist';
import { hoverPower, isHeli } from '../flight/heli';
import { airData, density, floatHeight, soundSpeed, stallSpeed, stepFlight, type Controls, type Env, type FlightState } from '../flight/model';
import { TUNING as T } from '../flight/tuning';
import { airAt } from '../flight/weather';
import { clamp, copy3, quatFromAttitude, rotate, vec3, type Vec3 } from '../math';
import type { HeightField } from '../terrain/heightField';
import { packInput, unpackInput } from './input';
import type { Runway } from '../terrain/runway';

/** «Einfach» or «Pilot» (concept 3.2) */
export type FlightMode = 'easy' | 'pilot';
/** over the lake, on the runway, on the lake (seaplanes), or anywhere in the air */
export type StartPlace = 'air' | 'runway' | 'water' | (Vec3 & { heading: number });

/** inside this distance to the edge of the world the game warns, at TURN it turns the aircraft round */
export const EDGE_WARN = 700;
const EDGE_TURN = 120;
/** longest flight that is kept (ticks) */
const LOG_MAX = 20 * 60 * 60;

/** Side by side in the air: the first in the middle, then to the right and to the left in turn (m). */
const abreast = (nr: number) => 28 * (nr % 2 ? (nr + 1) / 2 : -nr / 2);

/** Where the player `nr` of a group begins in the air. */
export function startPlace(place: StartPlace, nr = 0) {
  // over the northern end of the lake, looking south along it
  const { x, y, z, heading } = typeof place === 'object' ? place : { x: -3650, y: 850, z: -18600, heading: 2.75 };
  return { x: x + Math.cos(heading) * abreast(nr), y, z: z + Math.sin(heading) * abreast(nr), heading };
}

/** `nr`: place of the player in a group, 0 = first */
export function startState(s: AircraftSpec, place: StartPlace, field: HeightField, runway: Runway, nr = 0): FlightState {
  const base = { rate: vec3(), flaps: 0, crashed: false, touchdown: -1, airTicks: 0, ...(s.gearDrag !== undefined && { gear: place === 'runway' ? 1 : 0 }) };
  if (place === 'water' && s.floats) {
    // the northern part of the Hallwilersee, looking along it
    const heading = 2.918, { x, z } = startPlace({ x: -3670, y: 0, z: -19212, heading }, nr);
    return { ...base, pos: vec3(x, field.heightAt(x, z) + floatHeight(s), z), vel: vec3(), q: quatFromAttitude(heading), power: 0, onGround: true };
  }
  if (place !== 'runway') {
    const { x, y, z, heading } = startPlace(place === 'water' ? 'air' : place, nr), v = !isHeli(s) ? stallSpeed(s, density(y)) * T.easyCruise : place === 'air' ? 30 : 0;
    return { ...base, pos: vec3(x, y, z), vel: vec3(Math.sin(heading) * v, 0, -Math.cos(heading) * v), q: quatFromAttitude(heading), power: isHeli(s) ? hoverPower(s, y) : 0.5, onGround: false };
  }
  const from = runway.pad ? 26 * nr : -runway.spec.length / 2 + (isBig(s) ? Math.max(45, span(s) * 0.7) : 25) + (isBig(s) ? Math.max(60, span(s) * 1.1) : 24) * nr, p = runway.world(from), ahead = runway.world(from + 10);
  const y = field.heightAt(p.x, p.z), slope = Math.atan2(field.heightAt(ahead.x, ahead.z) - y, 10);
  // all three wheels on the ground
  const [main, , free] = s.wheels, sit = Math.atan2(free.y - main.y, free.z - main.z);
  const q = quatFromAttitude(runway.spec.heading, slope + (free.z > main.z ? sit : -Math.atan2(free.y - main.y, main.z - free.z)));
  const low = Math.min(...s.wheels.map((w) => rotate(q, w).y));
  return { ...base, pos: vec3(p.x, y - low - T.strutSag, p.z), vel: vec3(), q, power: 0, onGround: true, ...(s.glider && { tow: true }) };
}

/** One aircraft with its player: deterministic, 60 steps per second. */
export class FlightSim {
  state: FlightState;
  prev: FlightState;
  /** lever position with «Pilot» */
  throttle = 0;
  controls: Controls = { roll: 0, pitch: 0, yaw: 0, throttle: 0, flaps: 0, brake: false };
  tick = 0;
  /** a parachutist was sent out with the last inputs */
  drop = false;
  /** inputs since the start, for the replay */
  log: number[] = [];
  /** of this flight, up to the crash: ticks and metres */
  flown = { ticks: 0, metres: 0 };
  /** ticks since the aircraft was turned round at the edge */
  turned = 1e9;
  /** «Einfach»: help behind a tanker, set by its task */
  lead: ((input: PlayerInput) => Lead | null) | null = null;
  /** «Einfach»: a loop or roll that is being flown */
  figure: Figure | null = null;
  readonly env: Env;

  constructor(readonly spec: AircraftSpec, readonly mode: FlightMode, readonly place: StartPlace, readonly field: HeightField, readonly runway: Runway, private wind: Vec3 = vec3(), readonly nr = 0, private flow = false) {
    this.env = { field, wind };
    this.state = this.prev = startState(spec, place, field, runway, nr);
    this.restart();
  }

  restart() {
    this.state = startState(this.spec, this.place, this.field, this.runway, this.nr);
    this.prev = this.copy();
    this.throttle = this.place === 'runway' || (this.place === 'water' && this.spec.floats) ? 0 : isHeli(this.spec) ? hoverPower(this.spec, this.state.pos.y) : 0.6;
    this.turned = 1e9;
    this.figure = null;
    this.log = [];
    this.flown = { ticks: 0, metres: 0 };
  }

  private copy(): FlightState {
    const s = this.state;
    return { ...s, pos: copy3(s.pos), vel: copy3(s.vel), q: { ...s.q }, rate: copy3(s.rate) };
  }

  /** The air at this place: with `flow` the wind follows the mountains. */
  private blow() {
    if (this.flow) this.env.wind = airAt(this.field, this.wind, this.state.pos);
  }

  /** Flies with the rounded inputs (sim/input.ts) and keeps them: the same log always gives the same flight. */
  step(wanted: PlayerInput) {
    const packed = packInput(wanted), input = unpackInput(packed);
    if (this.log.length < LOG_MAX) this.log.push(packed);
    this.drop = !!input.drop;
    // the assistant feels the air of this tick
    this.blow();
    if (this.mode === 'easy') {
      const figure = this.figure?.step(this.state, this.spec, this.env) ?? null;
      if (!figure) this.figure = null;
      this.fly(figure ?? assist(this.state, this.spec, this.env, input, this.lead?.(input)));
    }
    else {
      const heli = isHeli(this.spec);
      // the tow plane has no lever: it pulls as soon as the glider is ready
      if (this.spec.glider) this.throttle = this.state.tow && (!this.state.onGround || input.gas > 0.1 || input.boost || this.throttle > 0) ? 1 : 0;
      else this.throttle = input.boost && !heli ? 1 : clamp(this.throttle + input.gas * 0.6 / 60, 0, 1);
      this.fly({ roll: input.roll, pitch: input.pitch, yaw: input.yaw, throttle: this.throttle, flaps: heli ? Number(input.boost) : input.flaps / 2, brake: input.brake, gear: !input.gearUp });
    }
  }

  /**
   * Begins a loop or a roll with «Einfach»; false if this aircraft cannot or the ground is too close. Not part of the
   * inputs, so only for flights without a task: a replay would not know about it.
   */
  begin(kind: FigureKind) {
    if (this.mode !== 'easy' || this.figure || !aerobatic(this.spec) || this.state.onGround || this.state.tow || !highEnough(this.state, this.spec, this.env)) return false;
    this.figure = new Figure(kind);
    return true;
  }

  /** One tick with these rudders (players come through `step`). */
  fly(controls: Controls) {
    this.blow();
    this.prev = this.copy();
    this.tick++;
    this.turned++;
    this.controls = controls;
    const st = this.state;
    stepFlight(st, this.controls, this.spec, this.env, this.mode === 'easy');
    if (!st.crashed) {
      this.flown.ticks++;
      this.flown.metres += Math.hypot(st.pos.x - this.prev.pos.x, st.pos.y - this.prev.pos.y, st.pos.z - this.prev.pos.z);
    }
    this.keepInside();
  }

  /** At the edge of the world the aircraft turns round on the spot. */
  private keepInside() {
    const st = this.state, { pos, vel } = st;
    const ahead = this.field.edge(pos.x + vel.x, pos.z + vel.z);
    if (this.field.edge(pos.x, pos.z) > EDGE_TURN || ahead >= this.field.edge(pos.x, pos.z)) return;
    [vel.x, vel.z] = [-vel.x, -vel.z];
    // half a turn about the vertical axis
    const { x, y, z, w } = st.q;
    st.q = { x: z, y: w, z: -x, w: -y };
    this.prev = this.copy();
    this.figure = null;
    this.turned = 0;
  }

  /** Values for the instruments. */
  info() {
    const st = this.state, air = airData(st, this.env.wind), vs = stallSpeed(this.spec, density(st.pos.y), st.flaps);
    return { ...air, mach: air.speed / soundSpeed(st.pos.y), stall: vs, warning: !isHeli(this.spec) && !st.onGround && (air.speed < vs * 1.08 || air.alpha > this.spec.clMax / 6), edge: this.field.edge(st.pos.x, st.pos.z) };
  }
}
