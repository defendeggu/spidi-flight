import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DROP_FULL, JUMP_MIN, landingPlace, type DropRun, type FlightSim } from '@spidi-flight/shared';
import { colored } from './airliner';

const SUITS = ['#f2542d', '#2fa8e0', '#f6c21b', '#3fb56b', '#c45ad6'];
/** drawn larger, to be seen from the aircraft */
const SIZE = 2.2;
/** seconds between two looks at where somebody would land */
const AIM = 0.1;
/** the camera looks down from this far before the target (m) and seconds of flight */
const CLOSE = 350, AHEAD = 8;

const joined = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;

/** Arms and legs stretched out, belly down (falling); standing under the canopy it hangs upright. */
function figure(suit: string) {
  const limb = (x: number, y: number, a: number, l: number) => colored(new THREE.CapsuleGeometry(0.09, l, 3, 7).rotateZ(a).translate(x, y, 0), suit);
  return joined([colored(new THREE.CapsuleGeometry(0.22, 0.5, 4, 10), suit), limb(-0.42, 0.42, 0.9, 0.45), limb(0.42, 0.42, -0.9, 0.45), limb(-0.24, -0.72, -0.25, 0.6), limb(0.24, -0.72, 0.25, 0.6),
    colored(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 0.62, 0), '#ffffff'), colored(new THREE.BoxGeometry(0.34, 0.5, 0.2).translate(0, 0.08, 0.24), '#2b3038')]);
}
/** Curved rectangular canopy with coloured cells, and its lines. */
function canopy(suit: string) {
  const cells: THREE.BufferGeometry[] = [], n = 8;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n - 0.5) * 1.5;
    cells.push(colored(new THREE.BoxGeometry(0.98, 0.22, 2.4).translate(0, 5, 0).rotateZ(a), i % 2 ? '#ffffff' : suit));
  }
  for (const x of [-1, 1]) for (const z of [-0.9, 0.9]) for (const a of [0.25, 0.62]) {
    const top = new THREE.Vector3(Math.sin(a) * 4.9 * x, Math.cos(a) * 4.9, z), low = new THREE.Vector3(0.2 * x, 0.6, 0), line = new THREE.CylinderGeometry(0.012, 0.012, top.distanceTo(low), 3);
    line.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(low).normalize())).translate((top.x + low.x) / 2, (top.y + low.y) / 2, (top.z + low.z) / 2);
    cells.push(colored(line, '#e8edf2'));
  }
  return joined(cells);
}

/** Parachutists of one aircraft, the target on the ground and, for «Einfach», the place where the next one would land. */
export class DropView {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private people: { body: THREE.Mesh; canopy: THREE.Mesh; open: number }[] = [];
  private aim: THREE.Group | null = null;
  /** ring around the target */
  private halo: THREE.Mesh | null = null;
  /** where the next one would land, seen from the target (m); Infinity: nobody can jump */
  off = Infinity;
  private wait = 0;
  private time = 0;

  constructor(private scene: THREE.Scene, private sim: FlightSim, private run: DropRun) {
    if (run.plan) {
      const { target } = run.plan;
      // rings lie on the ground, a column shows the place from far away
      const flat = (inner: number, outer: number, colour: number) => {
        const g = new THREE.RingGeometry(inner, outer, 48, 3).rotateX(-Math.PI / 2), at = g.attributes.position;
        for (let i = 0; i < at.count; i++) at.setY(i, sim.field.heightAt(target.x + at.getX(i), target.z + at.getZ(i)) + 0.3);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
        m.position.set(target.x, 0, target.z);
        m.renderOrder = 2;
        this.group.add(m);
      };
      flat(0.1, DROP_FULL * 0.35, 0xff3b3b);
      flat(DROP_FULL * 0.35, DROP_FULL * 0.7, 0xffffff);
      flat(DROP_FULL * 0.7, DROP_FULL, 0xff3b3b);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 260, 12, 1, true).translate(0, 130, 0), this.glow(0xff5040, 0.26));
      beam.position.set(target.x, target.y, target.z);
      beam.renderOrder = 4;
      this.halo = new THREE.Mesh(new THREE.RingGeometry(DROP_FULL, DROP_FULL * 1.25, 48).rotateX(-Math.PI / 2), this.glow(0xff3b3b, 0.8));
      (this.halo.material as THREE.Material).depthTest = false;
      this.halo.position.copy(beam.position);
      this.halo.renderOrder = 5;
      this.group.add(beam, this.halo);
    }
    if (sim.mode === 'easy' && run.plan) {
      this.aim = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(9, 14, 40).rotateX(-Math.PI / 2), this.glow(0xffe14a, 0.85)), pole = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 70, 8, 1, true).translate(0, 35, 0), this.glow(0xffe14a, 0.4));
      // always visible, also behind a hump
      for (const m of [ring, pole]) {
        m.material.depthTest = false;
        m.renderOrder = 5;
      }
      this.aim.add(ring, pole);
      this.group.add(this.aim);
    }
    scene.add(this.group);
  }

  private glow(color: number, opacity: number) {
    return new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }

  /** a new attempt of a free flight */
  renew(run: DropRun) {
    this.run = run;
    this.people.forEach((p) => p.body.removeFromParent());
    this.people = [];
  }

  update(dt: number) {
    const { run, sim } = this, { state: st } = sim;
    this.time += dt;
    run.jumpers.forEach((j, i) => {
      let p = this.people[i];
      if (!p) {
        const suit = SUITS[i % SUITS.length], body = new THREE.Mesh(figure(suit), this.mat), top = new THREE.Mesh(canopy(suit), this.mat);
        body.scale.setScalar(SIZE);
        body.castShadow = top.castShadow = true;
        body.add(top);
        this.group.add(body);
        p = this.people[i] = { body, canopy: top, open: 0 };
      }
      p.body.position.set(j.pos.x, j.pos.y + 1.1 * SIZE, j.pos.z);
      if (j.phase !== 'fall') p.open = Math.min(1, p.open + dt * 1.2);
      p.body.rotation.set(-Math.PI / 2 * (1 - p.open), i * 1.3 + (j.phase === 'fall' ? this.time * 0.4 : 0), j.phase === 'chute' ? Math.sin(this.time * 1.4 + i) * 0.08 : 0, 'YXZ');
      p.canopy.visible = j.phase === 'chute';
      p.canopy.scale.setScalar(Math.max(0.05, p.open));
    });
    // both marks grow with the height, to be seen from up there
    const size = Math.max(1, (st.pos.y - sim.field.heightAt(st.pos.x, st.pos.z)) / 300);
    this.halo?.scale.setScalar(size);
    this.aim?.scale.setScalar(size);
    this.off = this.aim?.visible ? this.off : Infinity;
    if (!this.aim) return;
    this.wait -= dt;
    const high = st.pos.y - sim.field.heightAt(st.pos.x, st.pos.z) >= JUMP_MIN;
    this.aim.visible = run.left > 0 && high && !st.crashed;
    if (this.aim.visible && this.wait <= 0) {
      this.wait = AIM;
      const p = landingPlace(st, sim.field, sim.env.wind);
      this.aim.position.set(p.x, p.y + 1.5, p.z);
      this.off = Math.hypot(p.x - run.plan!.target.x, p.z - run.plan!.target.z);
    }
  }

  /** Target and landing place lie below the picture: time to look down. */
  get below() {
    const { run, sim: { state: st } } = this, t = run.plan?.target;
    return !!t && run.left > 0 && !st.crashed && Math.hypot(t.x - st.pos.x, t.z - st.pos.z) < CLOSE + AHEAD * Math.hypot(st.vel.x, st.vel.z);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.mat.dispose();
  }
}
