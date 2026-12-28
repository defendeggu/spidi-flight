import * as THREE from 'three';
import { span, type AircraftSpec } from '@spidi-flight/shared';
import { canvas } from './skin';

/** seconds that the ring needs from the nose past the camera */
const RING = 0.9;
/** seconds of thick mist after the bang */
const MIST = 1.6;

/** Soft white streaks along v, open at both ends. */
function mist() {
  return canvas(512, 128, (g, w, h) => {
    const d = g.createImageData(w, h);
    // sums of waves that fit around once: no seam
    const wave = Array.from({ length: 14 }, (_, i) => [1 + ((i * 7) % 29), i * 2.1, 1 / (1 + i * 0.12)]);
    for (let x = 0; x < w; x++) {
      const a = (x / w) * Math.PI * 2, n = wave.reduce((s, [k, p, m]) => s + Math.sin(a * k + p) * m, 0) / 9;
      for (let y = 0; y < h; y++) {
        const v = y / h, i = (y * w + x) * 4;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
        d.data[i + 3] = 255 * Math.max(0, Math.min(1, Math.sin(Math.PI * v ** 0.8) * (0.85 + 0.55 * n)));
      }
    }
    g.putImageData(d, 0, 0);
  });
}

/** At the speed of sound: a cone of mist around the aircraft, and a ring that runs back over it with the bang. */
export class SonicView {
  readonly group = new THREE.Group();
  private map = mist();
  private cones: THREE.Mesh<THREE.LatheGeometry, THREE.MeshBasicMaterial>[] = [];
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private age = 9;
  private wide: number;
  /** 0..1, jolts the camera */
  shake = 0;

  constructor(private scene: THREE.Scene, spec: AircraftSpec) {
    const w = (this.wide = span(spec) / 2), white = () => new THREE.MeshBasicMaterial({ map: this.map, color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    // nearly a disc over the wings in two layers, and a smaller one behind the cockpit; the axis points backwards
    for (const [z, from, to, long] of [[-0.6, 0.7, w * 1.4, 4.4], [0.5, 0.7, w * 1.15, 4], [-4.2, 0.6, w * 0.6, 2]]) {
      const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector2(from + (to - from) * (i / 8), (i / 8) ** 2.2 * long));
      const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 48).rotateX(Math.PI / 2).translate(0, 0, z), white());
      m.renderOrder = 5;
      this.cones.push(m);
    }
    const g = new THREE.RingGeometry(0.7, 1, 72, 8), at = g.attributes.position, fade = new Float32Array(at.count * 4);
    // sharp outside, fading inwards
    for (let i = 0; i < at.count; i++) fade.set([1, 1, 1, Math.max(0, (Math.hypot(at.getX(i), at.getY(i)) - 0.7) / 0.3) ** 1.6], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(fade, 4));
    this.ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.renderOrder = 6;
    this.group.add(...this.cones, this.ring);
    scene.add(this.group);
  }

  /** Through the barrier right now. */
  bang() {
    this.age = 0;
  }
  reset() {
    this.age = 9;
  }

  update(pos: THREE.Vector3, quat: THREE.Quaternion, mach: number, dt: number) {
    this.age += dt;
    this.group.position.copy(pos);
    this.group.quaternion.copy(quat);
    // damp air condenses only close to the speed of sound; right after the bang it is thickest
    const near = Math.exp(-(((mach - 1) / 0.03) ** 2)) * 0.45, burst = Math.max(0, 1 - this.age / MIST), thick = Math.max(near, burst ** 0.7);
    this.cones.forEach((c, i) => {
      c.visible = thick > 0.02;
      c.material.opacity = Math.min(1, thick * (i ? 0.75 : 1));
      c.rotation.z += dt * [-1.4, 1.9, 2.5][i];
      const wide = 0.8 + 0.35 * thick + 0.03 * Math.sin(this.age * 40);
      c.scale.set(wide, wide, 0.8 + 0.4 * thick);
    });
    const t = this.age / RING;
    this.ring.visible = t < 1;
    if (t < 1) {
      this.ring.position.z = -11 + t * 34;
      this.ring.scale.setScalar(this.wide * (0.35 + t * 2.6));
      this.ring.material.opacity = 0.95 * (1 - t) ** 0.7;
    }
    this.shake = Math.max(near * 0.35, Math.max(0, 1 - this.age / 0.7));
  }

  hide() {
    this.cones.forEach((c) => (c.visible = false));
    this.ring.visible = false;
    this.shake = 0;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const m of [...this.cones, this.ring]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.map.dispose();
  }
}
