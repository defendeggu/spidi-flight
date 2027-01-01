import * as THREE from 'three';
import { ATLAS, podPlace, tankerQuat, type AircraftSpec, type Controls, type RefuelRun, type Vec3 } from '@spidi-flight/shared';
import { createModel } from './model';
import { rod } from '../kit/loft';
import { colored, joined } from './skin';

/** pieces of the hose */
const PIECES = 14;
const STILL: Controls = { roll: 0, pitch: 0, yaw: 0, throttle: 0.8, flaps: 0, brake: false };
const UP = new THREE.Vector3(0, 1, 0);
const vec = (v: Vec3) => new THREE.Vector3(v.x, v.y, v.z);

/** Basket: a ring of ribs that opens to the back, with the white canopy at its rim. Origin where the probe holds, back at +z. */
function basket() {
  const parts: THREE.BufferGeometry[] = [colored(new THREE.CylinderGeometry(0.13, 0.1, 0.5, 12).rotateX(Math.PI / 2).translate(0, 0, -0.35), '#3a3f45')];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    parts.push(colored(rod([c * 0.12, s * 0.12, -0.2], [c * 0.52, s * 0.52, 0.55], 0.018), '#c9ced2'));
  }
  parts.push(colored(new THREE.CylinderGeometry(0.62, 0.52, 0.24, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.62), '#f4f4ee'));
  parts.push(colored(new THREE.TorusGeometry(0.62, 0.035, 6, 28).translate(0, 0, 0.74), '#d8402c'));
  return joined(parts);
}

/** Probe of the receiver: folds out of the right side of the nose. Origin at its foot. */
function probe(tip: Vec3) {
  const y = 0.5, z = -2.3, dark = '#4d545b';
  return {
    foot: new THREE.Vector3(tip.x * 0.72, tip.y - y, tip.z - z),
    geo: joined([rod([0, 0, 0], [tip.x * 0.2, y * 0.8, z * 0.4], 0.085), rod([tip.x * 0.2, y * 0.8, z * 0.4], [tip.x * 0.28, y, z * 0.86], 0.07)].map((g) => colored(g, dark))
      .concat(colored(rod([tip.x * 0.28, y, z * 0.86], [tip.x * 0.28, y, z], 0.05), '#d5dade'))),
  };
}

/** The tanker with its hose and basket, and the probe of the aircraft that is refuelled. */
export class RefuelView {
  private tanker = createModel(ATLAS);
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private basket = new THREE.Mesh(basket(), this.mat);
  private hose = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 7), new THREE.MeshLambertMaterial({ color: 0x22262b }), PIECES);
  /** shows from afar where the basket is; only for the one who refuels */
  readonly halo = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.85, fog: false }));
  /** the ring is needed now */
  guide = false;
  private probe: THREE.Mesh;
  private foot: THREE.Vector3;
  /** 0 = folded in, 1 = out */
  private out = 0;
  /** 0 = the basket trails freely, 1 = it sits on the probe */
  private held = 0;
  private all: THREE.Object3D[];

  constructor(private scene: THREE.Scene, private run: RefuelRun, spec: AircraftSpec) {
    const { foot, geo } = probe(spec.probe!);
    this.foot = foot;
    this.probe = new THREE.Mesh(geo, this.mat);
    this.hose.frustumCulled = false;
    this.hose.castShadow = this.basket.castShadow = true;
    this.all = [this.tanker.root, this.basket, this.hose, this.halo, this.probe];
    scene.add(...this.all);
  }

  /** A new attempt. */
  renew(run: RefuelRun) {
    this.run = run;
    this.out = this.held = 0;
  }

  /** `part`: how far the picture is between the last tick and this one; `pos`, `quat` of the receiver */
  update(pos: THREE.Vector3, quat: THREE.Quaternion, crashed: boolean, part: number, dt: number, time: number) {
    const { run, tanker, basket, hose, halo } = this, t = run.now - 1 + part, pose = run.oval.pose(t), q = tankerQuat(pose), g = run.gap();
    tanker.root.position.copy(vec(pose.pos));
    tanker.root.quaternion.set(q.x, q.y, q.z, q.w);
    if (dt > 0) tanker.animate({ flaps: 0, crashed: false, power: 0.8, gear: 0 }, STILL, dt);

    this.out = THREE.MathUtils.clamp(this.out + (g.far < 500 ? dt : -dt) / 1.5, 0, 1);
    this.held = THREE.MathUtils.clamp(this.held + (run.contact ? dt : -dt) / 0.25, 0, 1);
    this.probe.visible = this.out > 0 && !crashed;
    this.probe.position.copy(this.foot).applyQuaternion(quat).add(pos);
    // swings out of the side to the front
    this.probe.quaternion.copy(quat).multiply(new THREE.Quaternion().setFromAxisAngle(UP, (1 - this.out) * 0.5));
    this.probe.scale.setScalar(Math.max(0.01, this.out));

    const free = vec(run.basket(t)), tip = vec(this.run.sim.spec.probe!).applyQuaternion(quat).add(pos), at = free.clone().lerp(tip, this.held), pod = vec(podPlace(pose));
    // the last piece of the hose points at the basket
    const back = at.clone().sub(pod).normalize().lerp(new THREE.Vector3(-Math.sin(pose.heading), 0, Math.cos(pose.heading)), 0.7).normalize();
    basket.position.copy(at);
    basket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), back);
    halo.position.copy(free);
    halo.rotation.y = -pose.heading;
    this.guide = !run.contact && !run.full && g.far > 4;
    halo.scale.setScalar(Math.max(1, g.far / 130) * (1 + 0.05 * Math.sin(time * 4)));

    // it leaves the pod to the back, sinks and levels off at the basket
    const end = at.clone().addScaledVector(back, -0.6), l = pod.distanceTo(end), away = new THREE.Vector3(-Math.sin(pose.heading), -0.12, Math.cos(pose.heading));
    const curve = new THREE.CubicBezierCurve3(pod, pod.clone().addScaledVector(away, l * 0.4), end.clone().addScaledVector(back, -l * 0.35), end), m = new THREE.Matrix4(), turn = new THREE.Quaternion();
    let a = pod;
    for (let i = 0; i < PIECES; i++) {
      const b = curve.getPoint((i + 1) / PIECES), d = b.clone().sub(a), long = d.length();
      hose.setMatrixAt(i, m.compose(a.clone().addScaledVector(d, 0.5), turn.setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, long * 1.04, 1)));
      a = b;
    }
    hose.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(...this.all);
    this.tanker.dispose();
    for (const o of [this.basket, this.hose, this.halo, this.probe]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.hose.dispose();
  }
}
