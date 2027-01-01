import * as THREE from 'three';
import { aircraftById, RemoteAircraft, unpackState, type HeightField, type NetSlot, withEmblem } from '@spidi-flight/shared';
import { createModel, type Model } from '../render/model';
import { dropTag, nameTag } from '../render/nameTag';

/** closer than this to an own aircraft another one is shown half transparent (m): there are no collisions */
const CLOSE = 45;
const STILL = { roll: 0, pitch: 0, yaw: 0, throttle: 0, flaps: 0, brake: false };

/** Aircraft of another device. */
export class RemoteFlight {
  private states = new RemoteAircraft();
  private model: Model;
  private tag: THREE.Sprite;
  /** wheels: 1 out, 0 in; not sent, but slow ones have them out */
  private gear = 1;

  constructor(readonly slot: NetSlot, readonly colour: string, private scene: THREE.Scene, private field: HeightField) {
    this.model = createModel(aircraftById(slot.aircraft)!, slot.livery);
    this.tag = nameTag(withEmblem(slot.name, slot.emblem), colour);
    this.model.root.add(this.tag);
    this.model.root.visible = false;
    scene.add(this.model.root);
  }

  push(row: number[]) {
    this.states.push(unpackState(row));
  }

  get place() {
    return this.model.root.visible ? this.model.root.position : null;
  }

  /** `tick`: race tick now; `own`: where the aircraft of this device are */
  update(tick: number, dt: number, own: readonly THREE.Vector3[]) {
    const s = this.states.at(tick), { root } = this.model;
    root.visible = !!s && !s.crashed;
    if (!s) return;
    root.position.set(s.pos.x, s.pos.y, s.pos.z);
    root.quaternion.set(s.q.x, s.q.y, s.q.z, s.q.w);
    const spec = aircraftById(this.slot.aircraft)!, wet = !!spec.floats && this.field.isWater(s.pos.x, s.pos.z);
    const out = !wet && (s.onGround || s.flaps > 0.3 || Math.hypot(s.vel.x, s.vel.y, s.vel.z) < 55);
    this.gear = Math.min(1, Math.max(0, this.gear + (out ? 1 : -1) * 0.35 * dt));
    this.model.animate({ flaps: s.flaps, crashed: s.crashed, power: s.throttle, gear: spec.gearDrag === undefined ? undefined : this.gear }, STILL, dt);
    this.model.fade(own.some((p) => p.distanceTo(root.position) < CLOSE));
  }

  dispose() {
    dropTag(this.tag);
    this.scene.remove(this.model.root);
    this.model.dispose();
  }
}
