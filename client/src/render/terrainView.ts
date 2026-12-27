import * as THREE from 'three';
import type { HeightField, Runway } from '@spidi-flight/shared';
import { terrainMaterial } from './terrainMaterial';
import { Trees } from './trees';

/** Chunks of 1280 m, vertices every 20 m (near the runway 10 m), three index buffers per size for the distance. */
const CHUNK = 1280;
const FAR = [2600, 6000];
const SKIRT = 40;

/** Index buffer of a grid with n × n vertices plus a skirt ring, using every `step`-th vertex. */
function gridIndex(n: number, step: number) {
  const idx: number[] = [], ring: number[] = [];
  for (let r = 0; r + step < n; r += step)
    for (let c = 0; c + step < n; c += step) {
      const a = r * n + c, b = a + step, d = a + step * n, e = d + step;
      idx.push(a, d, b, b, d, e);
    }
  for (let c = 0; c < n - 1; c += step) ring.push(c);
  for (let r = 0; r < n - 1; r += step) ring.push(r * n + n - 1);
  for (let c = n - 1; c > 0; c -= step) ring.push((n - 1) * n + c);
  for (let r = n - 1; r > 0; r -= step) ring.push(r * n);
  const skirt = (i: number) => n * n + i;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    idx.push(a, b, skirt(a), b, skirt(b), skirt(a));
  });
  return new THREE.BufferAttribute(new Uint32Array(idx), 1);
}

export class TerrainView {
  readonly group = new THREE.Group();
  private chunks: { mesh: THREE.Mesh; x: number; z: number; lods: THREE.BufferAttribute[] }[] = [];

  private trees: Trees;

  private constructor(private field: HeightField, private runway: Runway) {
    this.trees = new Trees(field, runway);
  }

  static async create(field: HeightField, runway: Runway, progress: (share: number) => void) {
    const view = new TerrainView(field, runway), b = field.bounds;
    const material = terrainMaterial(field, runway);
    const nx = Math.round((b.x1 - b.x0) / CHUNK), nz = Math.round((b.z1 - b.z0) / CHUNK);
    const lods = new Map([65, 129].map((n) => [n, (n === 129 ? [1, 2, 4] : [1, 2, 4]).map((s) => gridIndex(n, s))]));
    let last = performance.now();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = b.x0 + (i + 0.5) * CHUNK, z = b.z0 + (j + 0.5) * CHUNK;
        const near = Math.hypot(x - runway.spec.x, z - runway.spec.z) < 1500;
        const n = near ? 129 : 65;
        const mesh = new THREE.Mesh(view.chunk(b.x0 + i * CHUNK, b.z0 + j * CHUNK, n), material);
        mesh.position.set(b.x0 + i * CHUNK, 0, b.z0 + j * CHUNK);
        mesh.receiveShadow = true;
        mesh.geometry.setIndex(lods.get(n)![0]);
        view.group.add(mesh);
        view.chunks.push({ mesh, x, z, lods: lods.get(n)! });
        // keep the page alive while building
        if (performance.now() - last > 60) {
          progress((j * nx + i + 1) / (nx * nz));
          await new Promise((r) => setTimeout(r));
          last = performance.now();
        }
      }
    view.group.add(view.markers());
    view.group.add(view.trees.group);
    return view;
  }

  private chunk(x0: number, z0: number, n: number) {
    const size = CHUNK / (n - 1), count = n * n;
    const pos = new Float32Array(count * 6), nor = new Float32Array(count * 6);
    let lo = Infinity, hi = -Infinity;
    for (let r = 0, i = 0; r < n; r++)
      for (let k = 0; k < n; k++, i++) {
        const x = x0 + k * size, z = z0 + r * size, h = this.field.heightAt(x, z), nn = this.field.normalAt(x, z, 12);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        for (const [o, y] of [[i, h], [i + count, h - SKIRT]]) {
          pos.set([k * size, y, r * size], o * 3);
          nor.set([nn.x, nn.y, nn.z], o * 3);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, lo - SKIRT, 0), new THREE.Vector3(CHUNK, hi, CHUNK));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    return g;
  }

  /** White markers beside the grass runway (its mown stripes are part of the ground, see terrainMaterial.ts). */
  private markers() {
    const { runway, field } = this, { length, width } = runway.spec;
    const marks: [number, number, number, number][] = [];
    for (let a = -length / 2; a <= length / 2 + 1; a += length / 12) for (const s of [-1, 1]) marks.push([a, (s * width) / 2, 6, 0.9]);
    for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) marks.push([s * (length / 2 - 8), k * 5, 12, 1.8]);
    const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), marks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -runway.spec.heading);
    marks.forEach(([a, c, l, w], i) => {
      const p = runway.world(a, c);
      box.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, field.heightAt(p.x, p.z) + 0.08, p.z), q, new THREE.Vector3(w, 1, l)));
    });
    box.receiveShadow = true;
    return box;
  }

  /** Chooses the detail of every chunk for this camera. */
  update(camera: THREE.Vector3, forward: THREE.Vector3) {
    this.trees.update(camera, forward);
    for (const { mesh, x, z, lods } of this.chunks) {
      const d = Math.hypot(x - camera.x, z - camera.z), near = lods[0].count > 60000 ? 1 : 0;
      const want = lods[Math.min(2, (d > FAR[0] ? 1 : 0) + (d > FAR[1] ? 1 : 0) + (near && d > FAR[0] ? 1 : 0))];
      if (mesh.geometry.index !== want) mesh.geometry.setIndex(want);
    }
  }
}
