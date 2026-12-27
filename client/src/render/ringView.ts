import * as THREE from 'three';
import { ghostAt, TOUCH_POINT, type AircraftSpec, type TaskRun } from '@spidi-flight/shared';
import { AircraftModel } from './aircraftModel';

const NEXT = new THREE.Color(0xffc21a), LATER = new THREE.Color(0xf4f8ff), HIT = new THREE.Color(0x3fd07a), MISS = new THREE.Color(0xff3b3b);
/** a passed ring grows and disappears within (s) */
const FADE = 0.7;

/** Rings of a task, the mark for the touchdown and the ghost of the best attempt. */
export class RingView {
  readonly group = new THREE.Group();
  private rings: THREE.InstancedMesh | null = null;
  private ghost: AircraftModel | null = null;
  private since: number[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(private run: TaskRun, private best: number[] | null, spec: AircraftSpec) {
    const { rings, land } = run.task;
    if (rings.length) {
      // inner radius 1: the tube lies outside of it
      this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1.04, 0.04, 6, 40), new THREE.MeshBasicMaterial({ fog: false }), rings.length);
      this.rings.frustumCulled = false;
      this.rings.setColorAt(0, NEXT);
      this.group.add(this.rings);
    }
    if (land) {
      const { runway } = run, along = -runway.spec.length / 2 + TOUCH_POINT, p = runway.world(along), y = runway.surface(along);
      const g = new THREE.PlaneGeometry(runway.spec.width * 0.75, 7).rotateX(-Math.PI / 2);
      const mark = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      mark.position.set(p.x, y + 0.12, p.z);
      mark.rotation.y = -runway.spec.heading;
      // after the ground, which is drawn last
      mark.renderOrder = 2;
      this.group.add(mark);
    }
    if (best) {
      this.ghost = new AircraftModel(spec);
      this.ghost.root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const pale = (m: THREE.Material) => {
          m.dispose();
          return Object.assign(m.clone(), { transparent: true, opacity: 0.3, depthWrite: false });
        };
        o.material = Array.isArray(o.material) ? o.material.map(pale) : pale(o.material);
        o.castShadow = false;
        o.renderOrder = 3;
      });
      this.group.add(this.ghost.root);
    }
  }

  update(dt: number, time: number) {
    const { run, rings, ghost } = this;
    if (rings) {
      run.task.rings.forEach((g, i) => {
        const done = run.passed[i];
        if (done) this.since[i] = (this.since[i] ?? 0) + dt;
        const t = (this.since[i] ?? 0) / FADE, next = i === run.next;
        const size = done ? (t < 1 ? g.r * (1 + 0.35 * t) * (1 - t * t) : 0) : g.r * (next ? 1 + 0.025 * Math.sin(time * 5) : 1);
        this.q.setFromAxisAngle(this.up, -g.heading);
        rings.setMatrixAt(i, this.m.compose(new THREE.Vector3(g.x, g.y, g.z), this.q, new THREE.Vector3(size, size, size)));
        rings.setColorAt(i, done === 'hit' ? HIT : done ? MISS : next ? NEXT : LATER);
      });
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor!.needsUpdate = true;
    }
    if (ghost) {
      const g = ghostAt(this.best!, run.ticks);
      ghost.root.visible = g !== null;
      if (g) {
        ghost.root.position.set(g.pos.x, g.pos.y, g.pos.z);
        ghost.root.quaternion.set(g.q.x, g.q.y, g.q.z, g.q.w);
      }
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !this.ghost?.root.getObjectById(o.id)) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.rings?.dispose();
    this.ghost?.dispose();
  }
}
