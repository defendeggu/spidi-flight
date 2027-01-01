import * as THREE from 'three';
import type { AircraftSpec, Controls } from '@spidi-flight/shared';
import { Helicopter } from '../kit/helicopter';
import type { Shown } from './aircraftModel';
// sets the graphics level of the kit
import './skin';

/** The rescue helicopter of the Spidi Kit as an aircraft: `root` lies at the centre of mass, the model stands below it on its skids. */
export class HelicopterModel {
  readonly root = new THREE.Group();
  private readonly heli = new Helicopter();
  private power = 0;

  constructor(readonly spec: AircraftSpec) {
    this.heli.root.position.y = spec.wheels[0].y;
    this.root.add(this.heli.root);
  }

  /** The rotors turn, slower on the ground. */
  animate(st: Shown, _c: Controls, dt: number) {
    this.power += ((st.crashed ? 0 : 0.35 + 0.65 * Math.min(1, st.power * 3)) - this.power) * Math.min(1, dt * 1.5);
    this.heli.update(dt, this.power);
  }
  fade(on: boolean) {
    this.heli.fade(on);
  }
  dispose() {
    this.heli.dispose();
  }
}
