import * as THREE from 'three';
import { HOUSE, ROOF, type HeightField, type House } from '@spidi-flight/shared';
import { graphics, lowGraphics } from '../renderer';
import { DEEP, houseLook, WINDOWS } from './houseLook';
import { MODEL_REACH, type Model, type RealHouses } from './realHouses';

const PATCH = 640;
/** houses prepared per picture */
const PORTION = 350;
export const HOUSE_REACH = graphics === 'high' ? 5200 : lowGraphics ? 1700 : 3400;
const MAX = lowGraphics ? 7000 : graphics === 'high' ? 30000 : 18000;
const CHIMNEYS = lowGraphics ? 0 : 1300;
/** the roof stands out (m) */
const EAVES = 0.6;
const TURN = Math.cos((12 * Math.PI) / 180);
/** wide enough for the picture plus the turn until the next choice */
const VIEW = Math.cos((70 * Math.PI) / 180);

/** One kind of part (walls, roofs, spires) of a patch: 16 numbers per matrix, 3 per colour, 1 for the pattern. */
interface Part {
  m: number[];
  c: number[];
  k: number[];
}
type Parts = [Part, Part, Part, Part];
const none = () => [0, 1, 2, 3].map(() => ({ m: [], c: [], k: [] })) as unknown as Parts;
/** `simple`: houses that are only drawn while their real model is not */
type Patch = { key: string; tile: number; x: number; z: number; parts: Parts; simple: Parts };

/** pattern of a roof: how the unit roof is bent (see roofs) */
const BEND = { saddle: 0, hip: 1, shed: 2 };

/** Houses around the camera: walls, roofs and spires, each one draw call. */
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
  private modelled = 0;
  private models = new Map<THREE.BufferGeometry, THREE.Mesh>();

  constructor(private field: HeightField, private real: RealHouses, other?: Houses) {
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
    this.meshes = [mk(box, walls(), MAX), mk(saddle(), roofs(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true })), MAX), mk(new THREE.ConeGeometry(Math.SQRT2, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0), plain, 400), mk(box.clone(), new THREE.MeshLambertMaterial(), 2500)];
    this.meshes[1].customDepthMaterial = roofs(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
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
      let patch = out.get(key);
      if (!patch) out.set(key, (patch = { key, tile, x: (px + 0.5) * PATCH, z: (pz + 0.5) * PATCH, parts: none(), simple: none() }));
      const parts = h.real ? patch.simple : patch.parts, y = this.field.heightAt(h.x, h.z), { wall, roof, light, windows } = houseLook(h.kind, h.height, i, tile);
      const add = (part: number, x: number, at: number, z: number, sx: number, sy: number, sz: number, colour: number, kind = 0, turn = 0) => {
        parts[part].m.push(...m.compose(p.set(x, at, z), q.setFromAxisAngle(up, -h.angle - turn), s.set(sx, sy, sz)).elements);
        c.setHex(colour).multiplyScalar(light);
        parts[part].c.push(c.r, c.g, c.b);
        parts[part].k.push(kind);
      };
      const { kind, rise } = h;
      if (kind === HOUSE.tower) {
        add(0, h.x, y - DEEP, h.z, h.long, h.height + DEEP, h.wide, 0xf4f0e6, h.height > 9 ? 4 : 0);
        if (rise) add(2, h.x, y + h.height, h.z, h.long * 1.1, rise, h.wide * 1.1, 0x8c3b2a);
        continue;
      }
      add(0, h.x, y - DEEP, h.z, h.long, h.height + DEEP, h.wide, wall, kind === HOUSE.hangar ? 2 : kind === HOUSE.church ? 3 : windows ? 1 : 0);
      if (!rise) continue;
      // chimney on the ridge, a little off the middle
      if (rise > 1 && h.roof <= ROOF.hip && (kind === HOUSE.house || kind === HOUSE.block) && h.long > 3.5) {
        const off = (light - 1) * 5 * (h.roof === ROOF.saddle ? h.long : h.roof === ROOF.hip ? h.long - h.wide : h.wide) * 0.9, a = h.angle + (h.roof === ROOF.cross ? Math.PI / 2 : 0);
        add(3, h.x + Math.cos(a) * off, y + h.height + rise * 0.6, h.z + Math.sin(a) * off, 0.42, rise * 0.4 + 1, 0.42, 0x9a7f70);
      }
      // the unit roof has its ridge along x, a shed falls towards z
      const across = h.roof === ROOF.cross || h.roof === ROOF.shedA || h.roof === ROOF.shedB, turn = h.roof === ROOF.shedA ? -Math.PI / 2 : h.roof === ROOF.cross || h.roof === ROOF.shedB ? Math.PI / 2 : h.roof === ROOF.shedD ? Math.PI : 0;
      add(1, h.x, y + h.height - 0.15, h.z, (across ? h.wide : h.long) + EAVES, rise + 0.15, (across ? h.long : h.wide) + EAVES, roof, h.roof >= ROOF.shedA ? BEND.shed : h.roof === ROOF.hip ? BEND.hip : BEND.saddle, turn);
    }
  }

  /** One mesh per patch with real models. */
  private showModels(show: Set<THREE.BufferGeometry>, models: Map<number, Map<string, Model>>) {
    for (const [g, mesh] of this.models) {
      if (show.has(g)) continue;
      this.group.remove(mesh);
      this.models.delete(g);
    }
    for (const tile of models.values())
      for (const { geometry, x, z } of tile.values()) {
        if (!show.has(geometry) || this.models.has(geometry)) continue;
        const mesh = new THREE.Mesh(geometry, this.real.material);
        mesh.position.set(x, 0, z);
        mesh.castShadow = graphics === 'high';
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.models.set(geometry, mesh);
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
    // models of the tiles around, ordered a little before they are needed
    const models = new Map<number, Map<string, Model>>();
    for (const i of this.tiles.keys()) {
      if (!this.real.has(i) || !near.has(i)) continue;
      const x = l.x0 + (i % l.nx), z = l.y0 + Math.floor(i / l.nx), x0 = field.index.raster.x + x * size, z0 = field.index.raster.z + z * size;
      if (Math.hypot(Math.max(x0 - camera.x, 0, camera.x - x0 - size), Math.max(z0 - camera.z, 0, camera.z - z0 - size)) > MODEL_REACH + 600) continue;
      const m = this.real.get(i, x0, z0, PATCH);
      if (m) models.set(i, m);
    }
    this.real.keep((i) => [...this.needs.values()].some((n) => n.has(i)));
    if (models.size !== this.modelled) fresh = true;
    this.modelled = models.size;
    const f = new THREE.Vector2(forward.x, forward.z), steep = f.length() < 0.35;
    f.normalize();
    if (!fresh && this.known === this.tiles.size && this.at.distanceToSquared(camera) < 150 * 150 && f.dot(this.dir) > TURN) return;
    this.known = this.tiles.size;
    this.at.copy(camera);
    this.dir.copy(f);
    const list: { p: Patch; d: number }[] = [], show = new Set<THREE.BufferGeometry>();
    for (const patches of this.tiles.values())
      for (const p of patches) {
        const dx = p.x - camera.x, dz = p.z - camera.z, d = Math.hypot(dx, dz);
        if (d >= HOUSE_REACH || !(steep || d < PATCH * 1.2 || (dx * f.x + dz * f.y) / d > VIEW)) continue;
        const g = d < MODEL_REACH ? models.get(p.tile)?.get(p.key)?.geometry : undefined;
        if (g) show.add(g);
        list.push({ p, d: g ? -d : d });
      }
    this.showModels(show, models);
    // near ones first, in case there are too many
    list.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
    this.meshes.forEach((mesh, part) => {
      const kind = mesh.geometry.attributes.aKind as THREE.InstancedBufferAttribute, max = kind.count;
      let n = 0;
      fill: for (const { p, d } of list) {
        // chimneys are too small to be seen from afar
        if (part === 3 && Math.abs(d) > CHIMNEYS) break;
        // negative: the real models of this patch are there
        for (const { m, c, k } of d < 0 ? [p.parts[part]] : [p.parts[part], p.simple[part]]) {
          if (n + k.length > max) break fill;
          mesh.instanceMatrix.array.set(m, n * 16);
          mesh.instanceColor!.array.set(c, n * 3);
          kind.array.set(k, n);
          n += k.length;
        }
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

/** Bends the saddle into the other roofs: a hip pulls the ends of the ridge in, a shed moves the ridge to one side. */
function roofs<T extends THREE.Material>(mat: T) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      if (position.y > 0.5) {
        if (aKind > 1.5) transformed.z = -1.0;
        else if (aKind > 0.5) transformed.x *= max(0.0, 1.0 - length(instanceMatrix[2].xyz) / length(instanceMatrix[0].xyz));
      }`);
  };
  return mat;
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
      .replace('#include <common>', `#include <common>\nvarying float vKind; varying vec3 vAt; varying vec3 vSize; varying vec3 vSide;${WINDOWS}`)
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
            diffuseColor.rgb = windows(diffuseColor.rgb, u, y, wide, high, fine);
          }
        }`);
  };
  return mat;
}
