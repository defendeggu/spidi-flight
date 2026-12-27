import * as THREE from 'three';
import type { Vec3 } from '@spidi-flight/shared';

const N = 26;

/** The cloud of dust that stands for a crash: no wreck, nobody gets hurt. */
export class Dust {
  private group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ color: 0xe6d9bb, transparent: true, opacity: 0, depthWrite: false });
  private geo = new THREE.IcosahedronGeometry(1, 1);
  private age = 9;

  constructor(private scene: THREE.Scene) {
    for (let i = 0; i < N; i++) this.group.add(new THREE.Mesh(this.geo, this.mat));
    this.group.visible = false;
    scene.add(this.group);
  }

  burst(at: Vec3) {
    this.group.position.set(at.x, at.y, at.z);
    this.age = 0;
    this.group.visible = true;
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.age += dt;
    const out = 1 - Math.exp(-this.age * 2.2);
    this.group.children.forEach((p, i) => {
      const a = i * 2.4, r = 2 + (i % 7) * 1.5;
      p.position.set(Math.cos(a) * r * out * 1.6, (0.5 + (i % 5) * 1.3) * out + this.age * 0.8, Math.sin(a) * r * out * 1.6);
      p.scale.setScalar((0.8 + (i % 4) * 0.6) * (0.4 + out * 2));
    });
    this.mat.opacity = Math.max(0, 0.85 - this.age * 0.4);
    if (this.mat.opacity === 0) this.group.visible = false;
  }

  dispose() {
    this.scene.remove(this.group);
    this.geo.dispose();
    this.mat.dispose();
  }
}
