import * as THREE from 'three';
import type { AircraftSpec, HeightField } from '@spidi-flight/shared';
import { canvas } from './skin';

const DROPS = 260, TRAIL = 44;
/** seconds that the foam stays on the water */
const FOAM = 7;
/** faster than this the floats throw up spray (m/s) */
const SPRAY = 4;

interface Mark { x: number; z: number; sx: number; sz: number; age: number; power: number }

/** Behind the floats of a seaplane: two lines of foam on the water, and spray beside the keels. */
export class WakeView {
  private strips: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; marks: Mark[] }[];
  private drops: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private speed = new Float32Array(DROPS * 3);
  private life = new Float32Array(DROPS);
  private next = 0;
  private due = [0, 0];
  private keels: THREE.Vector3[];

  constructor(private scene: THREE.Scene, spec: AircraftSpec, private field: HeightField) {
    this.keels = spec.floats!.slice(0, 2).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.strips = this.keels.map(() => {
      const g = new THREE.BufferGeometry(), index: number[] = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 9), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 12), 4));
      for (let i = 0; i < TRAIL - 1; i++) for (const e of [0, 1]) {
        const a = i * 3 + e;
        index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      return { mesh, marks: [] };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(DROPS * 4), 4));
    const dot = canvas(64, 64, (c, w) => {
      const f = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      f.addColorStop(0, 'rgba(255,255,255,1)');
      f.addColorStop(0.45, 'rgba(255,255,255,0.5)');
      f.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = f;
      c.fillRect(0, 0, w, w);
    });
    this.drops = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, size: 0.75, vertexColors: true, transparent: true, depthWrite: false }));
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 3;
    scene.add(this.drops);
  }

  /** `swims`: the floats touch the water; `splash`: sink rate of a touchdown in this frame, else 0. */
  update(pos: THREE.Vector3, quat: THREE.Quaternion, vel: { x: number; y: number; z: number }, swims: boolean, splash: number, dt: number) {
    if (!dt) return;
    const v = Math.hypot(vel.x, vel.z), dx = v > 0.1 ? vel.x / v : 0, dz = v > 0.1 ? vel.z / v : 0, water = this.field.heightAt(pos.x, pos.z);
    // the floats rise out of the water with speed: most foam at the hump
    const power = swims && v > 0.8 ? Math.min(1, v / 7) * (v > 12 ? Math.max(0.55, 1 - (v - 12) / 40) : 1) : 0;
    this.strips.forEach(({ mesh, marks }, nr) => {
      const at = this.keels[nr].clone().applyQuaternion(quat).add(pos);
      for (const m of marks) m.age += dt;
      while (marks.length && marks[marks.length - 1].age > FOAM) marks.pop();
      const last = marks[1], here = { x: at.x, z: at.z, sx: -dz, sz: dx, age: 0, power };
      if (power || (marks.length && marks[0].power)) {
        // the first mark moves along until the second is far enough behind
        if (!marks.length || (last && Math.hypot(at.x - last.x, at.z - last.z) > Math.max(1.2, (v * FOAM) / TRAIL)) || !last) marks.unshift(here);
        else marks[0] = here;
        if (marks.length > TRAIL) marks.length = TRAIL;
      }
      const p = mesh.geometry.attributes.position as THREE.BufferAttribute, c = mesh.geometry.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < TRAIL; i++) {
        const m = marks[Math.min(i, marks.length - 1)];
        for (let e = -1; e <= 1; e++) {
          const j = i * 3 + e + 1;
          if (!m) {
            p.setXYZ(j, 0, -1000, 0);
            continue;
          }
          const wide = 0.32 + m.age * 0.42;
          p.setXYZ(j, m.x + m.sx * wide * e, water + 0.07, m.z + m.sz * wide * e);
          c.setXYZW(j, 0.95, 0.98, 1, e ? 0 : i < marks.length ? 0.8 * m.power * (1 - m.age / FOAM) ** 1.5 : 0);
        }
      }
      p.needsUpdate = c.needsUpdate = true;
      mesh.visible = marks.length > 1;
      this.due[nr] += (swims && v > SPRAY ? power * 90 : 0) * dt + (splash ? 25 + Math.min(30, splash * 14) : 0);
      for (; this.due[nr] >= 1; this.due[nr]--) this.drop(at, water, dx, dz, v, splash ? 1.5 : 1);
    });
    const p = this.drops.geometry.attributes.position as THREE.BufferAttribute, c = this.drops.geometry.attributes.color as THREE.BufferAttribute;
    let any = false;
    for (let i = 0; i < DROPS; i++) {
      this.life[i] -= dt;
      const on = this.life[i] > 0;
      any ||= on;
      if (on) {
        this.speed[i * 3 + 1] -= 9.81 * dt;
        p.setXYZ(i, p.getX(i) + this.speed[i * 3] * dt, p.getY(i) + this.speed[i * 3 + 1] * dt, p.getZ(i) + this.speed[i * 3 + 2] * dt);
      }
      c.setXYZW(i, 1, 1, 1, on ? Math.min(0.75, this.life[i] * 1.6) : 0);
    }
    this.drops.visible = any;
    p.needsUpdate = c.needsUpdate = true;
  }

  private drop(at: THREE.Vector3, water: number, dx: number, dz: number, v: number, strong: number) {
    const i = (this.next = (this.next + 1) % DROPS), r = Math.random, side = r() < 0.5 ? -1 : 1;
    const back = (r() - 0.35) * 2.2, out = side * (1.2 + r() * 2.4) * strong * Math.min(1.3, 0.5 + v / 18), up = (1.2 + r() * 2.6) * strong * Math.min(1.2, 0.5 + v / 20);
    (this.drops.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, at.x - dx * back - dz * side * 0.4, water + 0.1, at.z - dz * back + dx * side * 0.4);
    this.speed.set([dx * v * 0.35 - dz * out, up, dz * v * 0.35 + dx * out], i * 3);
    this.life[i] = 0.35 + r() * 0.5;
  }

  reset() {
    for (const s of this.strips) s.marks.length = 0;
    this.life.fill(0);
  }

  dispose() {
    for (const m of [...this.strips.map((s) => s.mesh), this.drops]) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.drops.material.map?.dispose();
  }
}
