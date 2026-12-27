import * as THREE from 'three';
import { clamp, type HeightField } from '@spidi-flight/shared';
import { gamepads } from '../input/gamepads';
import { readPad } from '../input/padMapping';

/** Free look at the landscape: WASD or left stick to move, arrows, mouse or right stick to turn, R/F up and down. */
export class FreeCamera {
  yaw = 0;
  pitch = -0.2;
  private keys = new Set<string>();
  private off = new AbortController();

  constructor(private camera: THREE.PerspectiveCamera, private field: HeightField, private dead: number) {
    const signal = this.off.signal;
    window.addEventListener('keydown', (e) => this.keys.add(e.code), { signal });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    window.addEventListener('pointermove', (e) => {
      if (e.buttons) this.turn(e.movementX * -0.004, e.movementY * -0.004);
    }, { signal });
  }

  private turn(yaw: number, pitch: number) {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -1.5, 1.2);
  }

  update(dt: number) {
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    const pad = gamepads().find(Boolean), s = pad ? readPad(pad, this.dead) : null;
    this.turn((k('ArrowLeft') - k('ArrowRight') - (s?.camX ?? 0)) * dt * 1.4, (k('ArrowUp') - k('ArrowDown') + (s?.camY ?? 0)) * dt);
    const p = this.camera.position, ground = this.field.heightAt(p.x, p.z);
    // faster high above the ground
    const v = clamp((p.y - ground) * 0.8, 40, 1800) * (k('ShiftLeft') ? 3 : 1) * dt;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    p.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion), (k('KeyW') - k('KeyS') + (s?.moveY ?? 0)) * v);
    p.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion), (k('KeyD') - k('KeyA') + (s?.moveX ?? 0)) * v);
    p.y += (k('KeyR') - k('KeyF') + (s?.gas ?? 0) - (s?.slow ?? 0)) * v;
    const b = this.field.bounds;
    p.x = clamp(p.x, b.x0 + 50, b.x1 - 50);
    p.z = clamp(p.z, b.z0 + 50, b.z1 - 50);
    p.y = clamp(p.y, this.field.heightAt(p.x, p.z) + 3, 6000);
  }

  dispose() {
    this.off.abort();
  }
}
