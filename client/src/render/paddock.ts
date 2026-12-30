import * as THREE from 'three';
import type { HeightField } from '@spidi-flight/shared';
import { beam, box, mesh, paint } from './landmarks';

/**
 * Easter egg: the horse of the farm Rottertswil beside the airfield of Emmen, running about in its paddock.
 * Local axes: x towards the road (east), z along it (south), origin in the middle of the paddock.
 */
const PLACE = { x: 4033.4, z: 3288.9, turn: 0.2023, wide: 6, long: 13 };
/** drawn within this distance (m) */
const SEEN = 1800;
const COAT = 0xdcbf94, LIGHT = 0xf4ead4, WOOD = 0x4a4136, CHIPS = 0x8a5b40, HOOF = 0x3a322b;

type Ring = [y: number, z: number, wide: number, thick: number];
/** Smooth body along a line in the middle plane; every ring stands across the line. */
function limb(rings: Ring[], colour: number, x = 0, n = 12) {
  const line = new THREE.CatmullRomCurve3(rings.map(([y, z]) => new THREE.Vector3(0, y, z))), size = new THREE.CatmullRomCurve3(rings.map(([, , w, t]) => new THREE.Vector3(w, t, 0)));
  const steps = (rings.length - 1) * 4, at: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, p = line.getPoint(u), d = line.getTangent(u), s = size.getPoint(u);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, t = Math.sin(a) * s.y;
      at.push(x + Math.cos(a) * s.x, p.y - d.z * t, p.z + d.y * t);
      if (i) index.push((i - 1) * n + k, (i - 1) * n + ((k + 1) % n), i * n + k, (i - 1) * n + ((k + 1) % n), i * n + ((k + 1) % n), i * n + k);
    }
  }
  for (const [i, p] of [[0, line.getPoint(0)], [steps, line.getPoint(1)]] as const) {
    const c = at.length / 3;
    at.push(x, p.y, p.z);
    for (let k = 0; k < n; k++) index.push(c, i * n + k, i * n + ((k + 1) % n));
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return paint(g, colour);
}

interface HorseLeg { hip: THREE.Group; knee: THREE.Group; front: boolean; gallop: number; trot: number }

/** Beige horse with a light mane, about 1.5 m high at the withers, nose at −z. */
class Horse {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private neck = new THREE.Group();
  private tail = new THREE.Group();
  private legs: HorseLeg[] = [];

  constructor() {
    const ball = (r: number, x: number, y: number, z: number, colour: number) => paint(new THREE.SphereGeometry(r, 8, 6).translate(x, y, z), colour);
    this.body.add(mesh([limb([[1.22, -0.84, 0.08, 0.12], [1.2, -0.72, 0.21, 0.29], [1.2, -0.42, 0.27, 0.34], [1.16, 0, 0.31, 0.33], [1.2, 0.4, 0.3, 0.32], [1.25, 0.7, 0.28, 0.31], [1.24, 0.92, 0.19, 0.23], [1.22, 1.02, 0.07, 0.1]], COAT, 0, 16)]));
    const mane: Ring[] = [[0.3, 0.06, 0.03, 0.05], [0.45, -0.06, 0.045, 0.13], [0.7, -0.25, 0.045, 0.14], [0.9, -0.42, 0.04, 0.09], [0.93, -0.55, 0.03, 0.04]];
    this.neck.add(mesh([
      limb([[-0.06, 0.06, 0.15, 0.2], [0.22, -0.16, 0.125, 0.23], [0.52, -0.37, 0.095, 0.165], [0.76, -0.5, 0.08, 0.12]], COAT),
      limb([[0.84, -0.44, 0.06, 0.07], [0.74, -0.58, 0.1, 0.15], [0.58, -0.8, 0.08, 0.115], [0.42, -0.98, 0.066, 0.085], [0.35, -1.05, 0.04, 0.045]], COAT),
      limb([[0.86, -0.62, 0.02, 0.012], [0.68, -0.84, 0.032, 0.02], [0.51, -1.02, 0.03, 0.02]], LIGHT), limb(mane, LIGHT),
      ...[-1, 1].flatMap((s) => [
        paint(new THREE.ConeGeometry(0.04, 0.16, 6).rotateX(-0.25).translate(s * 0.06, 0.94, -0.47), COAT), ball(0.022, s * 0.088, 0.71, -0.68, 0x1c1714), ball(0.014, s * 0.045, 0.42, -1.05, 0x4a3a30),
        // hanging down at both sides
        limb([[0.32, 0.05, 0.02, 0.07], [0.52, -0.14, 0.025, 0.12], [0.74, -0.33, 0.02, 0.08]], LIGHT, s * 0.1, 8),
      ]),
    ]));
    this.neck.position.set(0, 1.32, -0.6);
    this.tail.add(mesh([limb([[0.02, -0.03, 0.04, 0.04], [-0.05, 0.13, 0.06, 0.06], [-0.35, 0.24, 0.085, 0.08], [-0.7, 0.26, 0.06, 0.06], [-0.88, 0.24, 0.015, 0.015]], LIGHT, 0, 10)]));
    this.tail.position.set(0, 1.4, 0.97);
    this.body.add(this.neck, this.tail);
    for (const front of [true, false]) for (const s of [-1, 1]) {
      const hip = new THREE.Group(), knee = new THREE.Group(), top = front ? 1.08 : 1.14, half = front ? 0.56 : 0.6, low = top - half;
      hip.position.set(s * 0.15, top, front ? -0.56 : 0.7);
      hip.add(mesh([limb(front ? [[0.24, 0.02, 0.02, 0.03], [0.1, 0.01, 0.1, 0.16], [-0.15, 0, 0.095, 0.12], [-0.4, 0, 0.062, 0.07], [-half - 0.03, 0, 0.055, 0.06]] : [[0.2, 0.02, 0.02, 0.04], [0.08, 0.02, 0.115, 0.2], [-0.12, 0, 0.12, 0.19], [-0.38, 0.05, 0.068, 0.09], [-half - 0.03, 0.08, 0.05, 0.065]], COAT)]));
      knee.position.set(0, -half, front ? 0 : 0.08);
      knee.add(mesh([limb([[0.04, 0, 0.055, 0.062], [-low * 0.45, 0, 0.038, 0.044], [-low * 0.72, 0, 0.05, 0.056], [-low + 0.08, -0.03, 0.045, 0.05]], LIGHT, 0, 10), paint(new THREE.CylinderGeometry(0.055, 0.078, 0.1, 10).translate(0, -low + 0.05, -0.04), HOOF)]));
      hip.add(knee);
      this.body.add(hip);
      // canter: hind legs, then the fore legs; trot: diagonal pairs
      this.legs.push({ hip, knee, front, gallop: (front ? Math.PI : 0) + (s > 0 ? 0.7 : 0), trot: (s > 0) === front ? 0 : Math.PI });
    }
    this.root.add(this.body);
  }

  /** `stride`: phase of the legs; `run` 0..1 from standing to a trot, `fast` 0..1 on to a gallop, `graze` 0..1 head on the ground. */
  pose(stride: number, run: number, fast: number, graze: number, time: number) {
    for (const l of this.legs) {
      const p = stride + l.trot + (l.gallop - l.trot) * fast, swing = run * (0.42 + 0.3 * fast);
      l.hip.rotation.x = Math.sin(p) * swing;
      l.knee.rotation.x = -Math.max(0, Math.cos(p)) * run * (0.9 + 0.5 * fast) * (l.front ? 1 : 0.85);
    }
    this.body.position.y = run * (0.03 + 0.07 * fast) * (0.5 + 0.5 * Math.sin(stride * (fast > 0.5 ? 1 : 2)));
    this.body.rotation.x = fast * 0.075 * Math.sin(stride + 0.9);
    this.neck.rotation.x = -1.72 * graze - 0.1 * fast + run * 0.07 * Math.sin(stride + 2.2) + (1 - run) * 0.03 * Math.sin(time * 1.3);
    // the root of the neck stays inside the shoulders
    this.neck.position.set(0, 1.32 - 0.17 * graze, -0.6 - 0.1 * graze);
    this.tail.rotation.x = -run * (0.35 + 0.65 * fast) - 0.06 * Math.sin(stride);
    this.tail.rotation.z = (1 - run) * 0.3 * Math.sin(time * 2.1) + run * 0.12 * Math.sin(stride * 0.5);
  }
}

/** what the horse does, one after the other: speed (m/s) and seconds */
const DAY: [speed: number, seconds: number][] = [[5.4, 16], [2.9, 7], [0, 6], [5.8, 14], [0, 3], [3, 8], [5.6, 18], [0, 8]];

export class Paddock {
  readonly group = new THREE.Group();
  private horse = new Horse();
  private built = false;
  private last = 0;
  private time = 0;
  private act = 0;
  private left = DAY[0][1];
  private way = 1;
  private angle = 0;
  private speed = 0;
  private stride = 0;
  private graze = 0;
  private yaw: number | null = null;

  constructor(private field: HeightField) {
    this.group.rotation.y = PLACE.turn;
    this.group.visible = false;
    this.horse.root.rotation.order = 'YXZ';
    this.group.add(this.horse.root);
  }

  /** height of the ground at a local place, relative to the middle */
  private ground(x: number, z: number) {
    const c = Math.cos(PLACE.turn), s = Math.sin(PLACE.turn);
    return this.field.heightAt(PLACE.x + x * c + z * s, PLACE.z - x * s + z * c) - this.group.position.y;
  }

  private build() {
    const { wide: w, long: l } = PLACE, parts: THREE.BufferGeometry[] = [], at = (x: number, z: number, up: number) => new THREE.Vector3(x, this.ground(x, z) + up, z);
    this.group.position.set(PLACE.x, this.field.heightAt(PLACE.x, PLACE.z), PLACE.z);
    const chips = new THREE.PlaneGeometry(w * 2, l * 2, 6, 12).rotateX(-Math.PI / 2), p = chips.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.ground(p.getX(i), p.getZ(i)) + 0.09);
    chips.computeVertexNormals();
    const floor = new THREE.Mesh(chips, new THREE.MeshLambertMaterial({ color: CHIPS, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    floor.receiveShadow = true;
    // posts with two rails, a board along the ground
    const side = (xa: number, za: number, xb: number, zb: number) => {
      const n = Math.round(Math.hypot(xb - xa, zb - za) / 2.6);
      for (let i = 0; i < n; i++) {
        const a = [xa + ((xb - xa) * i) / n, za + ((zb - za) * i) / n] as const, b = [xa + ((xb - xa) * (i + 1)) / n, za + ((zb - za) * (i + 1)) / n] as const, corner = i === 0;
        parts.push(box(corner ? 0.24 : 0.14, 1.75, corner ? 0.24 : 0.14, a[0], this.ground(...a) + 0.55, a[1], WOOD));
        for (const [h, r] of [[1.25, 0.075], [0.72, 0.065], [0.14, 0.12]]) parts.push(beam(at(...a, h), at(...b, h), r, WOOD));
      }
    };
    side(-w, -l, w, -l);
    side(w, -l, w, l);
    side(w, l, -w, l);
    side(-w, l, -w, -l);
    // shelter with a white roof, open towards the paddock
    const y = this.ground(-w, -4.5);
    parts.push(box(3, 0.14, 4.4, -w - 0.3, y + 2.65, -4.5, 0xf1f1ec), box(0.08, 2.5, 4, -w - 1.6, y + 1.3, -4.5, 0x7a6248));
    for (const z of [-6.45, -2.55]) parts.push(box(0.14, 2.6, 0.14, -w + 1, y + 1.3, z, WOOD), box(2.6, 2.5, 0.08, -w - 0.3, y + 1.3, z, 0x7a6248));
    // silage bales in white film beside it
    for (let i = 0; i < 9; i++) {
      const x = -w + 1 + (i % 3) * 1.3, z = -l - 2.2 - Math.floor(i / 3) * 1.35;
      parts.push(paint(new THREE.CylinderGeometry(0.62, 0.62, 1.2, 14).translate(x, this.ground(x, z) + 0.6, z), i % 4 ? 0xeef0ec : 0xdfe3dc));
    }
    // trees around it
    for (const [x, z, k] of [[-w - 3.4, 2.5, 1], [-w - 3, 11, 1.15], [-w + 2.5, l + 4, 1.5], [-w - 4, -12, 0.95]]) {
      const g = this.ground(x, z);
      parts.push(paint(new THREE.CylinderGeometry(0.16 * k, 0.24 * k, 2.6 * k, 7).translate(x, g + 1.2 * k, z), 0x54432f));
      for (const [dx, dy, dz, r] of [[0, 4.1, 0, 2], [1.1, 3.5, 0.5, 1.4], [-1, 3.6, -0.6, 1.5], [0.1, 5.2, -0.2, 1.3], [-0.2, 3.4, 1.1, 1.3]]) parts.push(paint(new THREE.IcosahedronGeometry(r * k, 1).translate(x + dx * k, g + dy * k, z + dz * k), dy > 4 ? 0x5f8a3c : 0x4f7a34));
    }
    this.group.add(floor, mesh(parts));
  }

  /** `seconds`: any clock that runs on, the same for all views */
  update(camera: THREE.Vector3, seconds: number) {
    const dt = Math.min(0.1, Math.max(0, seconds - this.last)), near = Math.hypot(camera.x - PLACE.x, camera.z - PLACE.z) < SEEN;
    this.last = seconds;
    if (near && !this.built && this.field.ready(PLACE.x, PLACE.z, 40)) {
      this.built = true;
      this.build();
    }
    this.group.visible = near && this.built;
    if (!this.group.visible) return;
    this.time += dt;
    this.left -= dt;
    if (this.left < 0) {
      this.act = (this.act + 1) % DAY.length;
      this.left = DAY[this.act][1];
      // after a rest it may turn round
      if (DAY[this.act][0] && this.act !== 1 && this.act !== 5) this.way = -this.way;
    }
    const want = DAY[this.act][0];
    this.speed += (want - this.speed) * Math.min(1, dt * (want ? 1.3 : 2.4));
    this.graze += ((want || this.left < 1.2 || this.speed > 0.4 ? 0 : 1) - this.graze) * Math.min(1, dt * 2.2);
    // round and round, sometimes wider and sometimes closer
    const rx = 3.2 + 0.7 * Math.sin(this.time * 0.23), rz = 9.6 + 1.3 * Math.sin(this.time * 0.17 + 1), vx = -Math.sin(this.angle) * rx, vz = Math.cos(this.angle) * rz;
    this.angle += (this.way * this.speed * dt) / Math.hypot(vx, vz);
    const x = Math.cos(this.angle) * rx, z = Math.sin(this.angle) * rz, to = Math.atan2(-vx * this.way, -vz * this.way);
    this.yaw ??= to;
    const off = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)), turn = off * Math.min(1, dt * 6) * Math.min(1, this.speed);
    this.yaw += turn;
    this.stride += ((this.speed * dt) / (1.7 + 0.24 * this.speed)) * Math.PI * 2;
    const { root } = this.horse, run = Math.min(1, this.speed / 2.4), fast = Math.min(1, Math.max(0, (this.speed - 3.2) / 1.6));
    root.position.set(x, this.ground(x, z) + 0.09, z);
    root.rotation.set(0, this.yaw, dt ? THREE.MathUtils.clamp((turn / dt) * 0.1, -0.22, 0.22) : root.rotation.z);
    this.horse.pose(this.stride, run, fast, this.graze, this.time);
  }
}
