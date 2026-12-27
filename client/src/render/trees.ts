import * as THREE from 'three';
import { LAND, type HeightField } from '@spidi-flight/shared';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { graphics, lowGraphics } from '../renderer';
import { hash } from './noise';
import { isForest } from './terrainMaterial';

/** Patches of trees around the camera; built once per patch and forgotten when far away. */
const PATCH = 160;
const STEP = 15;
const NEAR = 2;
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

function lumpy(r: number, detail: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // same place, same bump: the faces stay closed
    const k = 0.86 + 0.28 * hash(Math.round(v.x * 50) + seed, Math.round(v.y * 50) * 31 + Math.round(v.z * 50));
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  // round shading instead of facets
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function shapes() {
  const trunk = (h: number) => {
    const g = new THREE.CylinderGeometry(0.25, 0.4, h, 5, 1, true).translate(0, h / 2, 0).toNonIndexed(), c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set([0.75, 0.42, 0.3], i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const cone = (r: number, h: number, y: number, n: number, lo: number, hi: number) => shade(new THREE.ConeGeometry(r, h, n, 1, true).translate(0, y + h / 2, 0).toNonIndexed(), lo, hi);
  const spruceNear = mergeGeometries([trunk(3), cone(3.5, 6, 2, 8, 0.45, 0.95), cone(2.8, 5.6, 5.6, 8, 0.5, 1.05), cone(1.9, 5.6, 9.2, 8, 0.6, 1.25)]);
  const spruceFar = cone(3.1, 13.5, 1.2, 5, 0.5, 1.15);
  const crown = (detail: number) => shade(lumpy(4.2, detail, 7).scale(1, 1.05, 1).translate(0, 8, 0), 0.45, 1.2);
  const beechNear = mergeGeometries([trunk(5), crown(1)]);
  return { spruceNear, spruceFar, beechNear, beechFar: shade(new THREE.OctahedronGeometry(4.6, 0).rotateY(0.6).scale(1, 1.05, 1).translate(0, 8, 0), 0.45, 1.2) };
}

export class Trees {
  readonly group = new THREE.Group();
  private patches = new Map<string, Patch>();
  private meshes: Record<'spruceNear' | 'spruceFar' | 'beechNear' | 'beechFar', THREE.InstancedMesh>;
  private at = '';
  /** patches at the last filling */
  private shown = 0;
  private dir = new THREE.Vector2();
  private missing: [number, number][] = [];

  constructor(private field: HeightField) {
    const g = shapes(), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), mk = (geo: THREE.BufferGeometry, max: number, shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(m);
      return m;
    };
    const near = 4500, far = lowGraphics ? 9000 : graphics === 'high' ? 26000 : 16000, shadow = graphics === 'high';
    this.meshes = { spruceNear: mk(g.spruceNear, near, shadow), beechNear: mk(g.beechNear, near, shadow), spruceFar: mk(g.spruceFar, far, false), beechFar: mk(g.beechFar, far, false) };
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
        const c = new THREE.Color().setHSL(spruce ? 0.38 + 0.03 * r : 0.25 + 0.06 * hash(gx + 2, gz), spruce ? 0.38 : 0.45, (spruce ? 0.16 : 0.25) + 0.07 * hash(gx, gz + 4));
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
      for (const k of this.patches.keys()) {
        const [x, z] = k.split('_').map(Number);
        if (Math.hypot(x - cx, z - cz) > FAR + 5) this.patches.delete(k);
      }
      this.fill(cx, cz, f, steep);
    } else if (f.dot(this.dir) < TURN) this.fill(cx, cz, f, steep);
    if (!this.missing.length) return;
    const built = this.patches.size, end = performance.now() + (this.patches.size < 120 ? 30 : 1.5);
    // patches whose heights are still on the way wait at the end of the list
    for (let tries = this.missing.length; tries > 0 && performance.now() < end; tries--) {
      const [x, z] = this.missing.shift()!;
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
      if (d > FAR + 0.5 || (!steep && d > 3 && (dx * f.x + dz * f.y) / d < VIEW)) continue;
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
