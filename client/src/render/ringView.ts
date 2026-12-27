import * as THREE from 'three';
import { ghostAt, PYLON, touchPoint, type AircraftSpec, type TaskRun } from '@spidi-flight/shared';
import { colored, joined } from './airliner';
import { createModel, type Model } from './model';

const NEXT = new THREE.Color(0xffc21a), LATER = new THREE.Color(0xf4f8ff), HIT = new THREE.Color(0x3fd07a), MISS = new THREE.Color(0xff3b3b);
/** a passed ring grows and disappears within (s) */
const FADE = 0.7;
const HOT = new THREE.Color(0xffd23a), PLAIN = new THREE.Color(0xffffff);

/** Inflated pylon with red and white bands, 1 m high and 1 m thick at the foot. */
function pylon() {
  const n = 7, r = (t: number) => 0.5 - 0.3 * t;
  return joined(Array.from({ length: n }, (_, i) => colored(new THREE.CylinderGeometry(r((i + 1) / n), r(i / n), 1 / n, 20, 1, i < n - 1).translate(0, (i + 0.5) / n, 0), i % 2 ? '#ffffff' : '#f0412c')));
}

/** Rings of a task, the mark for the touchdown and the ghost of the best attempt. */
export class RingView {
  readonly group = new THREE.Group();
  private rings: THREE.InstancedMesh | null = null;
  /** two per gate */
  private pylons: THREE.InstancedMesh | null = null;
  /** between the pylons of the next gate */
  private veil: THREE.Mesh | null = null;
  /** height of each pylon, a touched one loses its air */
  private air: number[] = [];
  private ghost: Model | null = null;
  private since: number[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(private run: TaskRun, private best: number[] | null, spec: AircraftSpec) {
    const { rings, land } = run.task;
    if (rings[0]?.gate) {
      this.pylons = new THREE.InstancedMesh(pylon(), new THREE.MeshLambertMaterial({ vertexColors: true }), rings.length * 2);
      this.pylons.frustumCulled = false;
      this.pylons.castShadow = true;
      this.pylons.setColorAt(0, PLAIN);
      this.air = Array(rings.length * 2).fill(1);
      this.veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      this.veil.renderOrder = 4;
      this.group.add(this.pylons, this.veil);
    } else if (rings.length) {
      // inner radius 1: the tube lies outside of it
      this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1.04, 0.04, 6, 40), new THREE.MeshBasicMaterial({ fog: false }), rings.length);
      this.rings.frustumCulled = false;
      this.rings.setColorAt(0, NEXT);
      this.group.add(this.rings);
    }
    if (land) {
      const { runway } = run, along = -runway.spec.length / 2 + touchPoint(spec), p = runway.world(along), y = runway.surface(along);
      const g = new THREE.PlaneGeometry(runway.spec.width * 0.75, 7).rotateX(-Math.PI / 2);
      const mark = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      mark.position.set(p.x, y + 0.12, p.z);
      mark.rotation.y = -runway.spec.heading;
      // after the ground, which is drawn last
      mark.renderOrder = 2;
      this.group.add(mark);
    }
    if (best) {
      this.ghost = createModel(spec);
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
    if (this.pylons) this.gates(dt, time);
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

  private gates(dt: number, time: number) {
    const { run, pylons } = this, { field, state } = run.sim;
    run.task.rings.forEach((g, i) => {
      const { half, high } = g.gate!, cos = Math.cos(g.heading), sin = Math.sin(g.heading), next = i === run.next;
      for (const s of [0, 1]) {
        const k = i * 2 + s, d = (s ? 1 : -1) * (half + PYLON / 2), x = g.x + cos * d, z = g.z + sin * d, y = field.heightAt(x, z);
        // the touched one is the nearer one
        if (run.passed[i] === 'pylon' && (this.since[k] ?? ((state.pos.x - g.x) * cos + (state.pos.z - g.z) * sin) * d) > 0) {
          this.since[k] = 1;
          this.air[k] += (0.3 - this.air[k]) * Math.min(1, dt * 2.5);
        } else if (run.passed[i]) this.since[k] ??= -1;
        this.q.setFromAxisAngle(this.up, -g.heading);
        pylons!.setMatrixAt(k, this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(PYLON, (g.y + high - y) * this.air[k], PYLON)));
        pylons!.setColorAt(k, next ? HOT : PLAIN);
      }
      if (next) {
        const { low } = g.gate!;
        this.veil!.position.set(g.x, g.y + (low + high) / 2, g.z);
        this.veil!.rotation.y = -g.heading;
        this.veil!.scale.set(half * 2, high - low, 1);
        (this.veil!.material as THREE.MeshBasicMaterial).opacity = 0.17 + 0.06 * Math.sin(time * 5);
      }
    });
    this.veil!.visible = run.next < run.task.rings.length;
    pylons!.instanceMatrix.needsUpdate = true;
    pylons!.instanceColor!.needsUpdate = true;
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
    this.pylons?.dispose();
    this.ghost?.dispose();
  }
}
