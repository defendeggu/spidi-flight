import * as THREE from 'three';
import { clamp, type HeightField, type Runway } from '@spidi-flight/shared';
import { lowGraphics } from '../renderer';

/** Chunks of 1280 m, vertices every 20 m (near the runway 10 m), three index buffers per size for the distance. */
const CHUNK = 1280;
const FAR = [2600, 6000];
const SKIRT = 40;

const C = (hex: number) => new THREE.Color(hex);
const MEADOW = [C(0x7fb24a), C(0x93bf55), C(0x6ea544), C(0xb9c063), C(0xd3c06f), C(0x86a94e)];
const FOREST = C(0x2f6237), ROCK = C(0x8d8a80), WATER = C(0x2f7fb8), SHORE = C(0x9fb87a);

/** cheap deterministic noise 0..1 */
export function hash(x: number, z: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - xi), v = s(z - zi);
  return (hash(xi, zi) * (1 - u) + hash(xi + 1, zi) * u) * (1 - v) + (hash(xi, zi + 1) * (1 - u) + hash(xi + 1, zi + 1) * u) * v;
}

/** Placeholder for the land use of M3: woods on steep ground and in patches, away from lakes and the airfield. */
export function isForest(field: HeightField, runway: Runway, x: number, z: number, slope: number) {
  if (runway.contains(x, z, 260)) return false;
  const n = noise(x / 420, z / 420) * 0.7 + noise(x / 130, z / 130) * 0.3;
  return n + clamp(slope * 1.1, 0, 0.35) > 0.72 && !field.isWater(x, z);
}

function colorAt(field: HeightField, runway: Runway, x: number, z: number, ny: number, out: THREE.Color) {
  const slope = Math.sqrt(Math.max(0, 1 - ny * ny)) / ny;
  if (field.isWater(x, z)) return out.copy(WATER);
  if (slope > 0.95) return out.copy(ROCK);
  if (isForest(field, runway, x, z, slope)) return out.copy(FOREST).multiplyScalar(0.9 + 0.2 * hash(x, z));
  if (field.lakes.some((l) => Math.hypot(x - l.x, z - l.z) < 5500 && field.heightAt(x, z) < l.level + 0.8 && field.heightAt(x, z) > l.level - 1)) return out.copy(SHORE);
  // fields: slightly turned cells of about 170 × 120 m
  const a = (x * 0.94 + z * 0.34) / 170, b = (z * 0.94 - x * 0.34) / 120;
  return out.copy(MEADOW[Math.floor(hash(Math.floor(a), Math.floor(b)) * MEADOW.length)]).multiplyScalar(0.95 + 0.1 * noise(x / 60, z / 60));
}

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

  private constructor(private field: HeightField, private runway: Runway) {}

  static async create(field: HeightField, runway: Runway, progress: (share: number) => void) {
    const view = new TerrainView(field, runway), b = field.bounds;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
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
    view.group.add(view.strip());
    if (!lowGraphics) view.group.add(view.trees(9000));
    else view.group.add(view.trees(2500));
    return view;
  }

  private chunk(x0: number, z0: number, n: number) {
    const size = CHUNK / (n - 1), count = n * n;
    const pos = new Float32Array(count * 6), nor = new Float32Array(count * 6), col = new Float32Array(count * 6), c = new THREE.Color();
    let lo = Infinity, hi = -Infinity;
    for (let r = 0, i = 0; r < n; r++)
      for (let k = 0; k < n; k++, i++) {
        const x = x0 + k * size, z = z0 + r * size, h = this.field.heightAt(x, z), nn = this.field.normalAt(x, z, 12);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        colorAt(this.field, this.runway, x, z, nn.y, c);
        for (const [o, y] of [[i, h], [i + count, h - SKIRT]]) {
          pos.set([k * size, y, r * size], o * 3);
          nor.set([nn.x, nn.y, nn.z], o * 3);
          col.set([c.r, c.g, c.b], o * 3);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, lo - SKIRT, 0), new THREE.Vector3(CHUNK, hi, CHUNK));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    return g;
  }

  /** The grass runway: own mesh just above the terrain, mown stripes and white markers. */
  private strip() {
    const { runway, field } = this, { length, width } = runway.spec, g = new THREE.Group();
    const along = 68, across = 8, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= along; i++)
      for (let k = 0; k <= across; k++) {
        const a = (i / along - 0.5) * length, p = runway.world(a, (k / across - 0.5) * width);
        pos.push(p.x - runway.spec.x, field.heightAt(p.x, p.z) + 0.05, p.z - runway.spec.z);
        const c = C(k % 2 ? 0x8fcf55 : 0x7dbd48);
        col.push(c.r, c.g, c.b);
        if (i < along && k < across) {
          const v = i * (across + 1) + k;
          idx.push(v, v + 1, v + across + 1, v + 1, v + across + 2, v + across + 1);
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.position.set(runway.spec.x, 0, runway.spec.z);
    g.add(mesh);
    const marks: [number, number, number, number][] = [];
    for (let a = -length / 2; a <= length / 2 + 1; a += length / 12) for (const s of [-1, 1]) marks.push([a, (s * width) / 2, 6, 0.9]);
    for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) marks.push([s * (length / 2 - 8), k * 5, 12, 1.8]);
    const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), marks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -runway.spec.heading);
    marks.forEach(([a, c, l, w], i) => {
      const p = runway.world(a, c);
      box.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, field.heightAt(p.x, p.z) + 0.08, p.z), q, new THREE.Vector3(w, 1, l)));
    });
    g.add(box);
    return g;
  }

  /** Scattered trees give a sense of height and speed until the real woods come in M3. */
  private trees(max: number) {
    const { field, runway } = this, b = field.bounds, m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const spots: THREE.Vector3[] = [];
    for (let i = 0; spots.length < max && i < max * 12; i++) {
      // half of them near the airfield, where the player flies low
      const wide = i % 2 === 0, R = 3200;
      const x = wide ? b.x0 + hash(i, 1) * (b.x1 - b.x0) : runway.spec.x + (hash(i, 3) - 0.5) * 2 * R;
      const z = wide ? b.z0 + hash(i, 2) * (b.z1 - b.z0) : runway.spec.z + (hash(i, 4) - 0.5) * 2 * R;
      if (field.edge(x, z) < 20 || field.isWater(x, z)) continue;
      const ny = field.normalAt(x, z).y;
      // single trees on the meadows are rare
      if (!isForest(field, runway, x, z, Math.sqrt(1 - ny * ny) / ny) && (hash(i, 5) > 0.06 || runway.contains(x, z, 200))) continue;
      spots.push(new THREE.Vector3(x, field.heightAt(x, z) - 0.5, z));
    }
    const geo = new THREE.ConeGeometry(3.6, 15, 5).translate(0, 7.5, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), spots.length);
    spots.forEach((p, i) => {
      const s = 0.7 + hash(i, 9) * 0.8;
      mesh.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(s, s * (0.85 + 0.4 * hash(i, 10)), s)));
      mesh.setColorAt(i, C(0x2d6a38).offsetHSL((hash(i, 11) - 0.5) * 0.08, 0, (hash(i, 12) - 0.5) * 0.08));
    });
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Chooses the detail of every chunk for this camera. */
  update(camera: THREE.Vector3) {
    for (const { mesh, x, z, lods } of this.chunks) {
      const d = Math.hypot(x - camera.x, z - camera.z), near = lods[0].count > 60000 ? 1 : 0;
      const want = lods[Math.min(2, (d > FAR[0] ? 1 : 0) + (d > FAR[1] ? 1 : 0) + (near && d > FAR[0] ? 1 : 0))];
      if (mesh.geometry.index !== want) mesh.geometry.setIndex(want);
    }
  }
}
