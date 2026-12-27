import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAD_RADIUS, type HeightField, type RescueRun } from '@spidi-flight/shared';

/** the winch above the right door, seen from the centre of mass (as in helicopter.ts) */
const WINCH = new THREE.Vector3(1.25, 0.8, -0.4);
const JACKETS = [0xf2542d, 0x2fa8e0, 0xf6c21b], SKIN = 0xe8b995;
/** people are drawn larger, to be found from the air */
const SIZE = 1.5;

const coloured = (g: THREE.BufferGeometry, hex: number) => {
  const c = new THREE.Color(hex), n = g.getAttribute('position').count;
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return g;
};

/** Hiker with a rucksack; the arms are a part of their own, for waving. Origin between the feet. */
function person(jacket: number, mat: THREE.Material) {
  const root = new THREE.Group(), body = mergeGeometries([
    ...[-0.1, 0.1].map((x) => coloured(new THREE.CylinderGeometry(0.08, 0.07, 0.8, 7).translate(x, 0.4, 0), 0x3a4660)),
    coloured(new THREE.CapsuleGeometry(0.21, 0.42, 4, 10).translate(0, 1.08, 0), jacket), coloured(new THREE.BoxGeometry(0.34, 0.46, 0.2).translate(0, 1.12, 0.26), 0x5a4632),
    coloured(new THREE.SphereGeometry(0.14, 12, 9).translate(0, 1.58, 0), SKIN), coloured(new THREE.SphereGeometry(0.15, 12, 6, 0, 7, 0, 1.5).translate(0, 1.61, 0), 0xffffff),
  ].map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const arm = new THREE.CapsuleGeometry(0.06, 0.5, 3, 7).translate(0, 0.3, 0);
  coloured(arm, jacket);
  root.add(new THREE.Mesh(body, mat));
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Mesh(arm, mat);
    a.position.set(s * 0.24, 1.32, 0);
    root.add(a);
    return a;
  });
  root.traverse((o) => (o.castShadow = true));
  root.scale.setScalar(SIZE);
  return { root, arms };
}

/** What belongs to a helicopter in the scene: rope and hook, and in a rescue the people and the landing place. */
export class RescueView {
  private group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private rope: THREE.Mesh;
  private hook: THREE.Mesh;
  private people: ReturnType<typeof person>[] = [];
  private beacons: THREE.Mesh[] = [];
  /** the hook lags behind */
  private sway = new THREE.Vector3();
  private last: THREE.Vector3 | null = null;
  private time = 0;

  constructor(private scene: THREE.Scene, field: HeightField, private run: RescueRun | null) {
    const dark = new THREE.MeshLambertMaterial({ color: 0x1c2028 });
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, -0.5, 0), dark);
    this.hook = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffc21a }));
    this.group.add(this.rope, this.hook);
    if (run) {
      const { pad, people } = run.plan;
      people.forEach((p, i) => {
        const one = person(JACKETS[i % JACKETS.length], this.mat);
        one.root.position.set(p.x, field.heightAt(p.x, p.z), p.z);
        // a pale column shows the place from far away
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 90, 12, 1, true).translate(0, 47, 0), new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        beam.position.copy(one.root.position);
        beam.renderOrder = 4;
        this.people.push(one);
        this.beacons.push(beam);
        this.group.add(one.root, beam);
      });
      this.group.add(this.pad(pad, field));
    }
    scene.add(this.group);
  }

  /** White H in a circle, laid over the ground. */
  private pad(at: { x: number; z: number }, field: HeightField) {
    const el = document.createElement('canvas');
    el.width = el.height = 256;
    const g = el.getContext('2d')!;
    g.fillStyle = 'rgba(70, 76, 84, 0.9)';
    g.beginPath();
    g.arc(128, 128, 126, 0, 7);
    g.fill();
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(128, 128, 112, 0, 7);
    g.stroke();
    for (const [x, y, w, h] of [[78, 66, 24, 124], [154, 66, 24, 124], [100, 116, 58, 24]]) g.fillRect(x, y, w, h);
    const map = new THREE.CanvasTexture(el);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(PAD_RADIUS * 1.2, PAD_RADIUS * 1.2, 12, 12).rotateX(-Math.PI / 2), p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, field.heightAt(at.x + p.getX(i), at.z + p.getZ(i)) + 0.12);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    m.position.set(at.x, 0, at.z);
    m.renderOrder = 2;
    return m;
  }

  reset() {
    this.last = null;
    this.sway.set(0, 0, 0);
  }

  /** `rope`: metres let out */
  update(pos: THREE.Vector3, quat: THREE.Quaternion, rope: number, dt: number) {
    this.time += dt;
    const top = WINCH.clone().applyQuaternion(quat).add(pos), out = rope > 0.05;
    if (this.last && dt > 0) {
      const drag = this.last.clone().sub(pos).setY(0).multiplyScalar(0.12 / dt).clampLength(0, 1);
      this.sway.lerp(drag.multiplyScalar(rope * 0.35), Math.min(1, dt * 1.6));
    }
    this.last = pos.clone();
    const end = new THREE.Vector3(top.x, pos.y - rope, top.z).add(this.sway), d = top.clone().sub(end);
    this.rope.visible = this.hook.visible = out;
    if (out) {
      this.rope.position.copy(top);
      this.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      this.rope.scale.y = d.length();
      this.hook.position.copy(end);
    }
    this.people.forEach(({ root, arms }, i) => {
      const where = this.run!.where[i], wave = Math.sin(this.time * 6 + i);
      root.visible = where !== 'aboard';
      this.beacons[i].visible = where === 'waiting' && Math.hypot(root.position.x - pos.x, root.position.z - pos.z) > 60;
      if (where === 'waiting') {
        arms[0].rotation.z = 0.5 + wave * 0.35;
        arms[1].rotation.z = -0.5 + wave * 0.35;
        root.rotation.y = Math.atan2(root.position.x - pos.x, root.position.z - pos.z);
      } else {
        // holds on to the hook with both hands
        arms.forEach((a) => (a.rotation.z = 0));
        root.position.copy(end).y -= 2 * SIZE;
      }
    });
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.MeshLambertMaterial).map?.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
