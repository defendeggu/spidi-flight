import * as THREE from 'three';
import { attitude, clamp, type AircraftSpec, type HeightField } from '@spidi-flight/shared';
import type { CameraMode } from '../ui/prefs';

const ROLL = 0.3;

/** Follows the aircraft (concept 4.3): swings after it, rolls along only a little so that the horizon stays readable. */
export class FlightCamera {
  private yaw = 0;
  private climb = 0;
  private roll = 0;
  private fresh = true;
  private above = 0;

  constructor(private camera: THREE.PerspectiveCamera, private spec: AircraftSpec, private field: HeightField) {}

  /** jump instead of swinging (start, restart, edge of the world) */
  reset() {
    this.fresh = true;
  }

  /** the farther the near plane, the finer the depth in the distance */
  private near(v: number) {
    if (this.camera.near === v) return;
    this.camera.near = v;
    this.camera.updateProjectionMatrix();
  }

  update(pos: THREE.Vector3, q: THREE.Quaternion, vel: THREE.Vector3, mode: CameraMode, look: { x: number; y: number }, calm: boolean, dt: number, rope = 0, steady = false) {
    const { camera } = this, a = attitude(q), speed = vel.length();
    const fov = 58 + (calm ? 0 : clamp((speed - 30) * 0.18, 0, 12));
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
      camera.updateProjectionMatrix();
    }
    if (mode !== 'chase') {
      this.near(0.5);
      camera.position.copy(pos).add((this.spec.eye ? new THREE.Vector3(this.spec.eye.x, this.spec.eye.y, this.spec.eye.z) : new THREE.Vector3(0, 0.35, this.spec.rotor ? -4.2 : this.spec.id === 'porter' ? -4.9 : -2.9)).applyQuaternion(q));
      camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(look.y * 0.9, -look.x * 1.8, 0, 'YXZ')));
      return;
    }
    this.near(1.5);
    // a helicopter also flies sideways and straight up: the camera stays behind the tail
    const heli = this.spec.rotor !== undefined, moving = speed > 6 && !heli;
    const wantYaw = moving ? Math.atan2(vel.x, -vel.z) : a.heading, wantClimb = moving ? Math.asin(clamp(vel.y / speed, -1, 1)) : heli ? clamp(vel.y / 70, -0.2, 0.2) : 0;
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 3.2), turn = Math.atan2(Math.sin(wantYaw - this.yaw), Math.cos(wantYaw - this.yaw));
    // in a loop it stays behind instead of turning round at the top
    if (!steady) this.yaw += turn * k;
    this.climb += (wantClimb - this.climb) * k;
    this.roll += ((calm || steady ? 0 : clamp(a.bank, -1.4, 1.4) * ROLL) - this.roll) * k;
    this.fresh = false;
    // the rope of the winch and the target of parachutists are best seen from above
    this.above += ((rope > 2 ? 1 : 0) - this.above) * Math.min(1, dt * 1.6);
    const size = Math.sqrt(this.spec.wingArea * this.spec.aspect), dist = size * 1.25 + 2 + this.above * 13, yaw = this.yaw + look.x * Math.PI, tilt = clamp(this.climb * 0.7 - 0.16 - this.above * 0.78 - look.y * 0.9, -1.3, 1.2);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.cos(yaw) * Math.cos(tilt));
    camera.position.copy(pos).addScaledVector(dir, -dist);
    camera.position.y = Math.max(camera.position.y, this.field.heightAt(camera.position.x, camera.position.z) + 1.2);
    camera.up.set(0, 1, 0);
    camera.lookAt(pos.x + dir.x * 12, pos.y + dir.y * 12 + 1.1, pos.z + dir.z * 12);
    camera.rotateZ(-this.roll);
  }
}
