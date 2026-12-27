import * as THREE from 'three';
import { PIPER, type Controls, type FlightState } from '@spidi-flight/shared';
import { AircraftModel } from './aircraftModel';

/** length of the rope (m) */
const ROPE = 45;
const STILL: Controls = { roll: 0, pitch: 0, yaw: 0, throttle: 1, flaps: 0, brake: false };

/** The aircraft in front of a glider: flies ahead on the rope, and turns away to the left once it is let go. */
export class TowView {
  private model = new AircraftModel(PIPER);
  private rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5), new THREE.MeshBasicMaterial({ color: 0x20242c }));
  private at = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  /** seconds since the rope was let go */
  private gone = 0;
  /** has pulled at least once */
  private met = false;

  constructor(private scene: THREE.Scene, private ground: (x: number, z: number) => number) {
    scene.add(this.model.root, this.rope);
  }

  update(pos: THREE.Vector3, quat: THREE.Quaternion, st: FlightState, dt: number) {
    const { root } = this.model, nose = new THREE.Vector3(0, 0, -1).applyQuaternion(quat), on = !!st.tow && !st.crashed;
    if (on) {
      const fast = new THREE.Vector3(st.vel.x, st.vel.y, st.vel.z), want = fast.lengthSq() > 25 ? fast.normalize() : nose.clone();
      if (!this.met || this.gone) this.ahead.copy(want);
      this.met = true;
      this.gone = 0;
      this.ahead.lerp(want, Math.min(1, dt * 2)).normalize();
      this.at.copy(pos).addScaledVector(this.ahead, ROPE);
      this.at.y = Math.max(this.at.y, this.ground(this.at.x, this.at.z) - PIPER.wheels[0].y - 0.1);
    } else if (this.met) {
      this.gone += dt;
      // away to the left and down, out of the path of the glider
      this.ahead.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.35).setY(Math.max(-0.15, this.ahead.y - dt * 0.05)).normalize();
      this.at.addScaledVector(this.ahead, dt * 42);
    }
    root.visible = on || (this.met && this.gone < 25);
    if (!root.visible) return void (this.rope.visible = false);
    root.position.copy(this.at);
    root.rotation.set(Math.asin(this.ahead.y), Math.atan2(-this.ahead.x, -this.ahead.z), on ? 0 : 0.5, 'YXZ');
    this.model.animate({ flaps: 0, crashed: false, power: on && st.power < 0.05 ? 0.1 : 1 }, STILL, dt);
    this.rope.visible = on;
    if (!on) return;
    const a = pos.clone().addScaledVector(nose, 3.2), b = this.at.clone().addScaledVector(this.ahead, -4.6);
    this.rope.position.copy(a).add(b).multiplyScalar(0.5);
    this.rope.scale.y = a.distanceTo(b);
    this.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  }

  dispose() {
    this.scene.remove(this.model.root, this.rope);
    this.model.dispose();
    this.rope.geometry.dispose();
    this.rope.material.dispose();
  }
}
