import * as THREE from 'three';
import { LAND, type HeightField } from '@spidi-flight/shared';
import { graphics, lowGraphics } from '../renderer';
import { hash } from './noise';
import { isForest } from './terrainMaterial';

/** Patches of trees around the camera; built once per patch and forgotten when far away. */
const PATCH = 160;
const STEP = 15;
/** patches with the detailed trees */
const NEAR = 1;
const FAR = graphics === 'high' ? 14 : lowGraphics ? 8 : 12;

/** wide enough for the picture plus the turn until the next choice */
const VIEW = Math.cos((72 * Math.PI) / 180);
const TURN = Math.cos((12 * Math.PI) / 180);

/** Ready for the graphics card: 16 numbers per matrix, 3 per colour. */
interface Batch {
  m: Float32Array;
  c: Float32Array;
}
type Patch = Record<'spruce' | 'beech', Batch>;

/** paint: dark inside and below, light on top */
function shade(g: THREE.BufferGeometry, low: number, high: number) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  for (let i = 0; i < p.count; i++) c.fill(low + (high - low) * ((p.getY(i) - min.y) / (max.y - min.y)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

type V = [number, number, number];

/**
 * Trees for close up, after the models of Spidi Race (`nature.ts`): storeys of jagged branches, crowns of several lumps.
 * One brightness per face; the colour comes from the instance.
 */
class Model {
  private pos: number[] = [];
  private col: number[] = [];
  private n = 0;

  private tri(a: V, b: V, c: V, shade: V) {
    this.pos.push(...a, ...b, ...c);
    const k = 0.93 + 0.14 * hash(this.n++, 5);
    for (let i = 0; i < 3; i++) this.col.push(shade[0] * k, shade[1] * k, shade[2] * k);
  }

  trunk(h: number, r: number) {
    for (let i = 0; i < 5; i++) {
      const p = (k: number, y: number, q: number): V => [Math.sin((k / 5) * 6.2832) * q, y, Math.cos((k / 5) * 6.2832) * q];
      this.tri(p(i, 0, r), p(i + 1, 0, r), p(i + 1, h, r * 0.7), [0.8, 0.45, 0.33]);
      this.tri(p(i, 0, r), p(i + 1, h, r * 0.7), p(i, h, r * 0.7), [0.8, 0.45, 0.33]);
    }
    return this;
  }

  /** one storey of a conifer, closed below */
  skirt(y: number, r: number, top: number, shade: number, turn: number) {
    const n = 10, ring = Array.from({ length: n }, (_, i): V => {
      const a = turn + (i / n) * Math.PI * 2, out = r * (i % 2 ? 0.7 : 0.94 + hash(i, y * 7) * 0.12);
      return [Math.sin(a) * out, y + (i % 2 ? r * 0.16 : 0), Math.cos(a) * out];
    });
    for (let i = 0; i < n; i++) this.tri(ring[i], ring[(i + 1) % n], [0, top, 0], [shade, shade * (i % 4 < 2 ? 1 : 1.12), shade]);
    for (let i = 0; i < n; i += 2) this.tri(ring[(i + 2) % n], ring[i], [0, y + r * 0.34, 0], [shade * 0.5, shade * 0.5, shade * 0.5]);
    return this;
  }

  /** a lump of leaves, light on top */
  blob(x: number, y: number, z: number, r: number, h: number) {
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
    const at = (i: number): V => {
      const k = 0.86 + 0.28 * hash(Math.round(p.getX(i) * 50 + x * 9), Math.round(p.getY(i) * 50) * 31 + Math.round(p.getZ(i) * 50));
      return [x + p.getX(i) * r * k, y + p.getY(i) * h * k, z + p.getZ(i) * r * k];
    };
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)], t = 0.62 + 0.62 * Math.max(0, Math.min(1, ((a[1] + b[1] + c[1]) / 3 - 4) / 9));
      this.tri(a, b, c, [t * 0.96, t, t * 0.9]);
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

function shapes() {
  const cone = (r: number, h: number, y: number, n: number, lo: number, hi: number) => shade(new THREE.ConeGeometry(r, h, n, 1, true).translate(0, y + h / 2, 0).toNonIndexed(), lo, hi);
  const spruce = new Model().trunk(2.6, 0.42), leaf = new Model().trunk(5, 0.45);
  for (let k = 0; k < 5; k++) spruce.skirt(1.6 + k * 2.35, 3.5 * (1 - k / 5) ** 0.85, Math.min(15, 1.6 + k * 2.35 + 4.5), 0.62 + 0.13 * k, k * 1.3);
  leaf.blob(0, 8.6, 0, 3.6, 3.6).blob(2.3, 6.7, 0.8, 2.3, 2.1).blob(-2, 7, 1.5, 2.4, 2.2).blob(-0.6, 6.6, -2.3, 2.3, 2).blob(0.6, 11, -0.4, 2.1, 1.9);
  const spruceFar = cone(3.1, 13.5, 1.2, 5, 0.5, 1.15);
  return { spruceNear: spruce.build(), spruceFar, beechNear: leaf.build(), beechFar: shade(new THREE.OctahedronGeometry(4.6, 0).rotateY(0.6).scale(1, 1.05, 1).translate(0, 8, 0), 0.45, 1.2) };
}

export class Trees {
  readonly group = new THREE.Group();
  /** prepared patches and where the views are; shared by the views of a splitscreen */
  private patches: Map<string, Patch>;
  private centres: Map<Trees, [number, number]>;
  private meshes: Record<'spruceNear' | 'spruceFar' | 'beechNear' | 'beechFar', THREE.InstancedMesh>;
  private at = '';
  /** patches at the last filling */
  private shown = 0;
  private dir = new THREE.Vector2();
  private missing: [number, number][] = [];

  constructor(private field: HeightField, other?: Trees) {
    this.patches = other?.patches ?? new Map();
    this.centres = other?.centres ?? new Map();
    const g = shapes(), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), mk = (geo: THREE.BufferGeometry, max: number, shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(m);
      return m;
    };
    const near = 1600, far = lowGraphics ? 9000 : graphics === 'high' ? 26000 : 16000, shadow = graphics === 'high';
    this.meshes = { spruceNear: mk(g.spruceNear, near, shadow), beechNear: mk(g.beechNear, near, shadow), spruceFar: mk(g.spruceFar, far, false), beechFar: mk(g.beechFar, far, false) };
  }

  /** this view is not used any more: its patches may go */
  forget() {
    this.centres.delete(this);
    this.at = '';
  }

  private build(px: number, pz: number): Patch {
    const out = { spruce: { m: [] as number[], c: [] as number[] }, beech: { m: [] as number[], c: [] as number[] } }, { field } = this, n = Math.floor(PATCH / STEP), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const gx = px * n + i, gz = pz * n + j, x = (px + (i + 0.15 + 0.7 * hash(gx, gz)) / n) * PATCH, z = (pz + (j + 0.15 + 0.7 * hash(gx, gz + 7777)) / n) * PATCH;
        if (field.edge(x, z) < 30) continue;
        const ny = field.normalAt(x, z, 12).y, slope = Math.sqrt(1 - ny * ny) / ny, wood = isForest(field, x, z, slope), r = hash(gx + 991, gz), land = field.landAt(x, z);
        // single trees and small groups on the meadows
        if (!wood) {
          const share = land === LAND.orchard ? 0.55 : land === LAND.built ? 0.07 : land === LAND.paved ? 0.015 : land === LAND.farmland ? 0.006 : 0.013;
          if (r > share || field.isWater(x, z) || field.houseTop(x, z) > 0 || field.roadAt(x, z) > 0 || field.runways.some((w) => w.contains(x, z, 130))) continue;
        }
        const spruce = wood ? hash(gx, gz + 31) < 0.35 + 0.5 * hash(Math.floor(gx / 14), Math.floor(gz / 14)) : false;
        const s = (wood ? 1 : land === LAND.orchard ? 0.5 : land === LAND.built ? 0.6 : 0.8) * (0.75 + 0.6 * hash(gx + 5, gz));
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, field.heightAt(x, z) - 0.4, z), q.setFromAxisAngle(up, hash(gx, gz + 3) * 6.28), new THREE.Vector3(s, s * (0.9 + 0.35 * hash(gx + 9, gz)), s));
        const c = new THREE.Color().setHSL(spruce ? 0.35 + 0.03 * r : 0.25 + 0.06 * hash(gx + 2, gz), spruce ? 0.38 : 0.45, (spruce ? 0.16 : 0.25) + 0.07 * hash(gx, gz + 4));
        const list = out[spruce ? 'spruce' : 'beech'];
        list.m.push(...m.elements);
        list.c.push(c.r, c.g, c.b);
      }
    const pack = (b: { m: number[]; c: number[] }): Batch => ({ m: new Float32Array(b.m), c: new Float32Array(b.c) });
    return { spruce: pack(out.spruce), beech: pack(out.beech) };
  }

  /** Follows the camera; a few new patches per picture, so that nothing stutters. */
  update(camera: THREE.Vector3, forward: THREE.Vector3) {
    const f = new THREE.Vector2(forward.x, forward.z), steep = f.length() < 0.35;
    f.normalize();
    const cx = Math.floor(camera.x / PATCH), cz = Math.floor(camera.z / PATCH), key = `${cx}_${cz}`;
    if (key !== this.at) {
      this.at = key;
      this.missing = [];
      for (let j = -FAR; j <= FAR; j++) for (let i = -FAR; i <= FAR; i++) if (Math.hypot(i, j) <= FAR + 0.5 && !this.patches.has(`${cx + i}_${cz + j}`)) this.missing.push([cx + i, cz + j]);
      this.missing.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
      this.centres.set(this, [cx, cz]);
      for (const k of this.patches.keys()) {
        const [x, z] = k.split('_').map(Number);
        if ([...this.centres.values()].every(([a, b]) => Math.hypot(x - a, z - b) > FAR + 5)) this.patches.delete(k);
      }
      this.fill(cx, cz, f, steep);
    } else if (f.dot(this.dir) < TURN) this.fill(cx, cz, f, steep);
    if (!this.missing.length) return;
    const built = this.patches.size, end = performance.now() + (this.patches.size < 120 ? 30 : 1.5);
    // patches whose heights are still on the way wait at the end of the list
    for (let tries = this.missing.length; tries > 0 && performance.now() < end; tries--) {
      const [x, z] = this.missing.shift()!;
      if (this.patches.has(`${x}_${z}`)) continue;
      if (!this.field.ready((x + 0.5) * PATCH, (z + 0.5) * PATCH, PATCH / 2 + 15)) {
        this.missing.push([x, z]);
        continue;
      }
      this.patches.set(`${x}_${z}`, this.build(x, z));
    }
    // writing all instances costs time: once at the end, and now and then while a new area is built
    if (this.patches.size !== built && (!this.missing.length || this.patches.size - this.shown >= 45)) this.fill(cx, cz, f, steep);
  }

  /** Only patches in front of the camera; `steep`: looking straight down, take all. */
  private fill(cx: number, cz: number, f: THREE.Vector2, steep: boolean) {
    this.dir.copy(f);
    this.shown = this.patches.size;
    const n = { spruceNear: 0, spruceFar: 0, beechNear: 0, beechFar: 0 };
    for (const [k, p] of this.patches) {
      const [x, z] = k.split('_').map(Number), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d > FAR + 0.5 || (!steep && d > 2 && (dx * f.x + dz * f.y) / d < VIEW)) continue;
      const kind = Math.max(Math.abs(dx), Math.abs(dz)) <= NEAR ? 'Near' : 'Far';
      for (const s of ['spruce', 'beech'] as const) {
        const name = `${s}${kind}` as const, mesh = this.meshes[name], fit = Math.min(p[s].c.length / 3, mesh.instanceMatrix.count - n[name]);
        mesh.instanceMatrix.array.set(p[s].m.subarray(0, fit * 16), n[name] * 16);
        mesh.instanceColor!.array.set(p[s].c.subarray(0, fit * 3), n[name] * 3);
        n[name] += fit;
      }
    }
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = n[name as keyof typeof n];
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, mesh.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }
}
