import * as THREE from 'three';
import { churchTower, HOUSE, roofHeight, type HeightField, type House } from '@spidi-flight/shared';
import { graphics, lowGraphics } from '../renderer';
import { hash } from './noise';

const PATCH = 640;
/** houses prepared per picture */
const PORTION = 350;
export const HOUSE_REACH = graphics === 'high' ? 5200 : lowGraphics ? 1700 : 3400;
const MAX = lowGraphics ? 7000 : graphics === 'high' ? 30000 : 18000;
const CHIMNEYS = lowGraphics ? 0 : 1300;
/** the walls go this far into the ground, for slopes */
const DEEP = 3;
const TURN = Math.cos((12 * Math.PI) / 180);
/** wide enough for the picture plus the turn until the next choice */
const VIEW = Math.cos((70 * Math.PI) / 180);

const WALLS = [0xf1ead8, 0xe9dfc4, 0xf6f2e8, 0xe5d3b0, 0xd9cdb8, 0xefe0d0, 0xdfe2dc, 0xe8c9a0], ROOFS = [0x855243, 0x74483a, 0x8f6250, 0x6a4f45, 0x5b5350, 0x7a4d3f, 0x866455, 0x66605c], WOOD = [0x6f4f36, 0x7d5a3c, 0x5d4430], METAL = [0xb9c0c4, 0xa9b3b9, 0xc9cbc6];

/** One kind of part (walls, roofs, spires) of a patch: 16 numbers per matrix, 3 per colour, 1 for the pattern. */
interface Part {
  m: number[];
  c: number[];
  k: number[];
}
type Patch = { x: number; z: number; parts: [Part, Part, Part, Part] };

/** Houses around the camera: walls, saddle roofs and spires, each one draw call. */
export class Houses {
  readonly group = new THREE.Group();
  /** prepared tiles and the ones each view needs; shared by the views of a splitscreen */
  private tiles: Map<number, Patch[]>;
  private needs: Map<Houses, Set<number>>;
  /** tile under construction */
  private work: { tile: number; next: number; out: Map<string, Patch> } | null = null;
  private meshes: THREE.InstancedMesh[];
  private at = new THREE.Vector3(1e9, 0, 0);
  private dir = new THREE.Vector2();
  private known = 0;

  constructor(private field: HeightField, other?: Houses) {
    this.tiles = other?.tiles ?? new Map();
    this.needs = other?.needs ?? new Map();
    const box = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0);
    // the bottom is never seen
    box.setIndex([...Array.from(box.index!.array).slice(0, 18), ...Array.from(box.index!.array).slice(24)]);
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material, max: number) => {
      const m = new THREE.InstancedMesh(g, mat, max);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = graphics === 'high';
      m.receiveShadow = true;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
      this.group.add(m);
      return m;
    };
    const plain = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.meshes = [mk(box, walls(), MAX), mk(saddle(), plain, MAX), mk(new THREE.ConeGeometry(Math.SQRT2, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0), plain, 400), mk(box.clone(), new THREE.MeshLambertMaterial(), 2500)];
  }

  forget() {
    this.needs.delete(this);
  }

  /** One portion of a tile: house `from` and the following ones. */
  private build(out: Map<string, Patch>, tile: number, houses: House[], from: number) {
    const up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = from; i < Math.min(houses.length, from + PORTION); i++) {
      const h = houses[i];
      const px = Math.floor(h.x / PATCH), pz = Math.floor(h.z / PATCH), key = `${px}_${pz}`;
      if (!out.has(key)) out.set(key, { x: (px + 0.5) * PATCH, z: (pz + 0.5) * PATCH, parts: [0, 1, 2, 3].map(() => ({ m: [], c: [], k: [] })) as unknown as Patch['parts'] });
      const { parts } = out.get(key)!, y = this.field.heightAt(h.x, h.z), rnd = hash(i, tile + 17), pick = (list: number[]) => list[Math.floor(hash(i, tile + 91) * list.length)];
      q.setFromAxisAngle(up, -h.angle);
      const add = (part: number, x: number, at: number, z: number, sx: number, sy: number, sz: number, colour: number, kind = 0) => {
        parts[part].m.push(...m.compose(p.set(x, at, z), q, s.set(sx, sy, sz)).elements);
        c.setHex(colour).multiplyScalar(0.9 + 0.2 * rnd);
        parts[part].c.push(c.r, c.g, c.b);
        parts[part].k.push(kind);
      };
      const { kind } = h, wall = kind === HOUSE.barn ? pick(WOOD) : kind === HOUSE.hangar || kind === HOUSE.flat ? pick(METAL) : kind === HOUSE.church ? 0xf4f0e6 : pick(WALLS), roof = kind === HOUSE.hangar ? 0x8d989e : kind === HOUSE.block ? 0x6b5a50 : ROOFS[Math.floor(hash(i, tile + 5) * ROOFS.length)];
      add(0, h.x, y - DEEP, h.z, h.long, h.height + DEEP, h.wide, wall, kind === HOUSE.hangar ? 2 : kind === HOUSE.church ? 3 : kind === HOUSE.barn || h.height < 3.5 ? 0 : 1);
      const top = roofHeight(h);
      // chimney on the ridge, a little off the middle
      if (top > 1 && kind !== HOUSE.church && kind !== HOUSE.barn && kind !== HOUSE.hangar && h.long > 3.5) {
        const off = (rnd - 0.5) * h.long * 0.9;
        add(3, h.x + Math.cos(h.angle) * off, y + h.height + top * 0.6, h.z + Math.sin(h.angle) * off, 0.42, top * 0.4 + 1, 0.42, 0x9a7f70);
      }
      if (top) add(1, h.x, y + h.height - 0.15, h.z, h.long + 0.6, top + 0.15, h.wide + 0.6, roof);
      if (kind === HOUSE.church) {
        const t = churchTower(h), tx = h.x + Math.cos(h.angle) * t.along, tz = h.z + Math.sin(h.angle) * t.along;
        add(0, tx, y - DEEP, tz, t.half, t.height * 0.68 + DEEP, t.half, 0xf4f0e6, 4);
        add(2, tx, y + t.height * 0.68, tz, t.half * 1.1, t.height * 0.42, t.half * 1.1, 0x8c3b2a);
      }
    }
  }

  /** Follows the camera; a new tile is built in portions. */
  update(camera: THREE.Vector3, forward: THREE.Vector3) {
    const { field } = this, l = field.index.levels[0], size = l.cell * field.index.cells;
    let fresh = false;
    const near = new Set<number>();
    for (let dz = -HOUSE_REACH; dz < HOUSE_REACH + size; dz += size)
      for (let dx = -HOUSE_REACH; dx < HOUSE_REACH + size; dx += size) {
        const x = camera.x + Math.min(dx, HOUSE_REACH), z = camera.z + Math.min(dz, HOUSE_REACH), i = field.tileAt(0, x, z);
        if (i < 0) continue;
        near.add(i);
        const houses = field.housesIn(i);
        if (houses && !this.work && !this.tiles.has(i)) this.work = { tile: i, next: 0, out: new Map() };
      }
    if (this.work) {
      const { tile, next, out } = this.work, houses = field.housesIn(tile);
      if (!houses || !near.has(tile)) this.work = null;
      else {
        this.build(out, tile, houses, next);
        this.work.next += PORTION;
        if (this.work.next >= houses.length) {
          this.tiles.set(tile, [...out.values()]);
          this.work = null;
          fresh = true;
        }
      }
    }
    this.needs.set(this, near);
    for (const i of this.tiles.keys()) if (![...this.needs.values()].some((n) => n.has(i))) this.tiles.delete(i);
    const f = new THREE.Vector2(forward.x, forward.z), steep = f.length() < 0.35;
    f.normalize();
    if (!fresh && this.known === this.tiles.size && this.at.distanceToSquared(camera) < 150 * 150 && f.dot(this.dir) > TURN) return;
    this.known = this.tiles.size;
    this.at.copy(camera);
    this.dir.copy(f);
    const list: { p: Patch; d: number }[] = [];
    for (const patches of this.tiles.values())
      for (const p of patches) {
        const dx = p.x - camera.x, dz = p.z - camera.z, d = Math.hypot(dx, dz);
        if (d < HOUSE_REACH && (steep || d < PATCH * 1.2 || (dx * f.x + dz * f.y) / d > VIEW)) list.push({ p, d });
      }
    // near ones first, in case there are too many
    list.sort((a, b) => a.d - b.d);
    this.meshes.forEach((mesh, part) => {
      const kind = mesh.geometry.attributes.aKind as THREE.InstancedBufferAttribute, max = kind.count;
      let n = 0;
      for (const { p, d } of list) {
        // chimneys are too small to be seen from afar
        if (part === 3 && d > CHIMNEYS) break;
        const { m, c, k } = p.parts[part];
        if (n + k.length > max) break;
        mesh.instanceMatrix.array.set(m, n * 16);
        mesh.instanceColor!.array.set(c, n * 3);
        kind.array.set(k, n);
        n += k.length;
      }
      mesh.count = n;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!, kind]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    });
  }
}

/** Roof from −1 to 1 along x, ridge at height 1. */
function saddle() {
  const g = new THREE.BufferGeometry(), a = [-1, 0, -1], b = [1, 0, -1], c = [1, 0, 1], d = [-1, 0, 1], r = [-1, 1, 0], s = [1, 1, 0];
  g.setAttribute('position', new THREE.Float32BufferAttribute([d, c, s, d, s, r, b, a, r, b, r, s, a, d, r, c, b, s].flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** Walls with windows in rows, or with a hangar door; painted by the shader, only near the camera. */
function walls() {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; varying vec3 vAt; varying vec3 vSize; varying vec3 vSide;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vKind = aKind; vSide = normal;
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vAt = position * vSize;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; varying vec3 vAt; varying vec3 vSize; varying vec3 vSide;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        if (vKind > 0.5 && vSide.y < 0.5) {
          bool front = abs(vSide.z) > 0.5;
          float u = front ? vAt.x : vAt.z, wide = front ? vSize.x : vSize.z, y = vAt.y - ${DEEP.toFixed(1)}, high = vSize.y - ${DEEP.toFixed(1)};
          float fine = 1.0 - smoothstep(0.25, 0.9, fwidth(u));
          if (vKind > 3.5) {
            // tower of the church: clock below the spire, narrow windows
            float d = length(vec2(u, y - high + 2.4)), dial = min(wide * 0.62, 1.5);
            float hand = step(abs(u), 0.12) * step(0.0, y - high + 2.4) + step(abs(y - high + 2.4), 0.12) * step(0.0, u);
            if (d < dial) diffuseColor.rgb = mix(vec3(0.93, 0.9, 0.8), vec3(0.08, 0.1, 0.16), max(step(dial - 0.22, d), min(1.0, hand) * step(d, dial * 0.8)));
            else if (abs(u) < 0.45 && y > high - 7.2 && y < high - 4.8) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.11, 0.13), fine);
          } else if (vKind > 2.5) {
            // tall windows with round tops
            float w = 2.0 * wide / max(1.0, floor(2.0 * wide / 4.4)), f = (fract((u + wide) / w) - 0.5) * w, top = high * 0.72;
            float win = step(abs(f), 0.7) * step(high * 0.25, y) * step(y + max(0.0, f * f * 1.4), top);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.13, 0.2), win * fine);
          } else if (vKind > 1.5) {
            if (vSide.z > 0.5 && abs(u) < wide * 0.8 && y < high * 0.85) diffuseColor.rgb *= 0.45 + 0.12 * step(0.5, fract(u / 4.0));
          } else {
            float w = 2.0 * wide / max(1.0, floor(2.0 * wide / 3.2)), f = (fract((u + wide) / w) - 0.5) * w, g = fract(y / 2.8) * 2.8;
            float win = step(abs(f), 0.55) * step(0.9, g) * step(g, 2.2) * step(0.0, y) * step(floor(y / 2.8) * 2.8 + 2.4, high);
            float shut = step(abs(abs(f) - 0.8), 0.22) * step(0.9, g) * step(g, 2.2) * step(0.0, y) * step(floor(y / 2.8) * 2.8 + 2.4, high);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.07, 0.09), win * fine);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.22, 0.13), shut * fine * 0.8);
          }
        }`);
  };
  return mat;
}
