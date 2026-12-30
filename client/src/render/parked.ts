import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AEROBAT, GLIDER, RACER, TRAINER, type AircraftSpec, type HeightField, type Runway } from '@spidi-flight/shared';
import { graphics } from '../renderer';
import { thin } from './cluster';
import { createModel } from './model';
import { glazing } from './skin';

/**
 * Aircraft standing beside the runways: the models one flies, baked into a few meshes with one picture, without
 * pilots. From afar a row is a single coarse mesh.
 */

/** livery: index in LIVERIES. HB-ODH and «Felix» exist only once, so they are not among them. */
const KINDS: [AircraftSpec, number][] = [[TRAINER, 1], [AEROBAT, 0], [TRAINER, 2], [RACER, 0], [GLIDER, 0]];
const GLIDERS = KINDS.length - 1;
/** the row gets coarse beyond this distance (m) */
const NEAR = { high: 420, medium: 260, low: 130 }[graphics];
const SIZE = 1024;

interface Baked {
  spec: AircraftSpec;
  meshes: [THREE.BufferGeometry, THREE.Material][];
  coarse: THREE.BufferGeometry;
}
let baked: Baked[] | null = null;

type Lacquer = THREE.MeshStandardMaterial;

/** All pictures of a model side by side. Bottom right stays white, for parts without a picture. */
function atlas(maps: THREE.Texture[]) {
  const el = document.createElement('canvas');
  el.width = el.height = SIZE;
  const c = el.getContext('2d', { willReadFrequently: true })!, slots = new Map<THREE.Texture, [number, number, number, number]>();
  let x = 0, y = 0;
  // wide ones first, one below the other; the two of the fin share the last row
  const sized = maps.map((map) => {
    const { width, height } = map.image as HTMLCanvasElement;
    return { map, w: width > height ? SIZE : 256, h: width >= height * 8 ? 128 : 256 };
  }).sort((a, b) => b.w - a.w);
  for (const { map, w, h } of sized) {
    if (x + w > SIZE) [x, y] = [0, y + h];
    c.drawImage(map.image as HTMLCanvasElement, x, y, w, h);
    slots.set(map, [x, y, w, h]);
    x += w;
    if (x >= SIZE) [x, y] = [0, y + h];
  }
  c.fillStyle = '#ffffff';
  c.fillRect(SIZE - 64, SIZE - 64, 64, 64);
  return { el, slots, pixels: c.getImageData(0, 0, SIZE, SIZE).data };
}

function bake(spec: AircraftSpec, livery: number): Baked {
  const model = createModel(spec, livery, true), parts: { mesh: THREE.Mesh<THREE.BufferGeometry, Lacquer>; double: boolean; glass: boolean }[] = [];
  model.animate({ flaps: 0, crashed: false, power: 0, gear: 1 }, { roll: 0, pitch: 0, yaw: 0, throttle: 0, flaps: 0, brake: false }, 0.01);
  model.root.updateMatrixWorld(true);
  model.root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.light) return;
    parts.push({ mesh: o, double: o.material.side === THREE.DoubleSide, glass: o.material.transparent });
  });
  const { el, slots, pixels } = atlas([...new Set(parts.map((p) => p.mesh.material.map).filter((m) => m !== null))]);
  const front: THREE.BufferGeometry[] = [], both: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], outer: THREE.BufferGeometry[] = [];
  const colour = new THREE.Color(), look = new THREE.Color();
  for (const { mesh, double, glass: clear } of parts) {
    const { material: m, geometry: from } = mesh, g = new THREE.BufferGeometry(), old = from.attributes.position, used = new Map<number, number>();
    // meshes of a shell share their corners: take only those this one needs
    const index = Array.from(from.index?.array ?? Array.from({ length: old.count }, (_, i) => i), (i) => {
      if (!used.has(i)) used.set(i, used.size);
      return used.get(i)!;
    });
    const pick = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      const out = new Float32Array(used.size * a.itemSize);
      for (const [i, k] of used) for (let j = 0; j < a.itemSize; j++) out[k * a.itemSize + j] = a.getComponent(i, j);
      return new THREE.BufferAttribute(out, a.itemSize);
    };
    g.setAttribute('position', pick(old));
    g.setAttribute('normal', pick(from.attributes.normal));
    const inside = m.side === THREE.BackSide;
    if (inside) {
      for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
      const n = g.attributes.normal.array;
      for (let i = 0; i < n.length; i++) n[i] = -n[i];
    }
    g.setIndex(index);
    g.applyMatrix4(mesh.matrixWorld);
    if (clear) {
      glass.push(g);
      continue;
    }
    const n = used.size, uv = new Float32Array(n * 2).fill(0), col = new Float32Array(n * 3), seen = new Float32Array(n * 3), slot = m.map && slots.get(m.map);
    const tint = m.vertexColors ? pick(from.attributes.color) : null, at = slot ? pick(from.attributes.uv) : null;
    for (let i = 0; i < n; i++) {
      let px = SIZE - 32, py = SIZE - 32;
      if (slot && at) {
        px = slot[0] + THREE.MathUtils.clamp(at.getX(i) * slot[2], 0.5, slot[2] - 0.5);
        py = slot[1] + THREE.MathUtils.clamp((1 - at.getY(i)) * slot[3], 0.5, slot[3] - 0.5);
      }
      uv.set([px / SIZE, 1 - py / SIZE], i * 2);
      colour.copy(m.color);
      if (tint) colour.multiply(look.setRGB(tint.getX(i), tint.getY(i), tint.getZ(i)));
      col.set([colour.r, colour.g, colour.b], i * 3);
      // from afar: the colour of the picture at this corner, dark where a window is
      const p = (Math.floor(py) * SIZE + Math.floor(px)) * 4;
      if (pixels[p + 3] < 128) look.setHex(0x26333d);
      else look.setRGB(pixels[p] / 255, pixels[p + 1] / 255, pixels[p + 2] / 255, THREE.SRGBColorSpace).multiply(colour);
      seen.set([look.r, look.g, look.b], i * 3);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (double ? both : front).push(g);
    if (inside) continue;
    const o = new THREE.BufferGeometry().setIndex(index);
    o.setAttribute('position', g.attributes.position);
    o.setAttribute('color', new THREE.BufferAttribute(seen, 3));
    outer.push(o);
  }
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const skin = (side: THREE.Side) => new THREE.MeshStandardMaterial({ map, side, vertexColors: true, alphaTest: 0.5, roughness: 0.45, envMapIntensity: 0.6 });
  const meshes: Baked['meshes'] = [[mergeGeometries(front)!, skin(THREE.FrontSide)], [mergeGeometries(both)!, skin(THREE.DoubleSide)]];
  if (glass.length) meshes.push([mergeGeometries(glass)!, glazing()]);
  const whole = mergeGeometries(outer)!, coarse = new THREE.BufferGeometry(), t = thin(whole.attributes.position.array, whole.attributes.color.array, whole.index!.array, 0.34);
  coarse.setAttribute('position', new THREE.BufferAttribute(t.position, 3));
  coarse.setAttribute('color', new THREE.BufferAttribute(t.color, 3));
  coarse.computeVertexNormals();
  model.dispose();
  return { spec, meshes, coarse };
}

/** How it stands: wheels on the ground, tail wheel down, a glider on one wing. */
function stance({ wheels: [main, , free], hull, glider }: AircraftSpec) {
  const m = new THREE.Matrix4();
  // a glider has one main wheel, in the middle
  const roll = glider ? -Math.atan2(hull[1].y - main.y, hull[1].x) : 0, pitch = free.z > main.z ? Math.atan2(free.y - main.y, free.z - main.z) : 0;
  m.makeRotationFromEuler(new THREE.Euler(pitch, 0, roll, 'ZXY'));
  const foot = new THREE.Vector3(0, main.y, main.z).applyMatrix4(m);
  return m.setPosition(-foot.x, -foot.y, -foot.z);
}

/** One aircraft standing in the open, origin on the ground below its main wheels. */
export function exhibit(spec: AircraftSpec) {
  const { meshes, coarse } = bake(spec, 0), lod = new THREE.LOD(), near = new THREE.Group(), long = Math.sqrt(spec.wingArea * spec.aspect);
  for (const [g, m] of meshes) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = !m.transparent;
    near.add(mesh);
  }
  const far = new THREE.Mesh(coarse, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), foot = stance(spec);
  for (const o of [near, far]) o.applyMatrix4(foot);
  // the big ones are recognised from further away
  lod.addLevel(near, 0).addLevel(far, NEAR * Math.max(1, long / 14), 0.08);
  return lod;
}

/** A row of parked aircraft; `along`, `across`: its middle on the airfield (m). Positions are relative to the runway. */
export function parkedRow(field: HeightField, runway: Runway, nr: number, along: number, across: number) {
  baked ??= KINDS.map(([spec, livery]) => bake(spec, livery));
  const { x: x0, z: z0, heading } = runway.spec, mid = runway.world(along, across), lod = new THREE.LOD(), near = new THREE.Group(), far: THREE.BufferGeometry[] = [];
  const home = new THREE.Vector3(mid.x, field.heightAt(mid.x, mid.z), mid.z);
  // on every other airfield a glider takes the first two places
  const row = nr % 2 ? [-28, -14, 0, 14, 28].map((a, i) => [a, (i + nr) % GLIDERS]) : [[-21, GLIDERS], ...[0, 14, 28].map((a, i) => [a, (i + nr / 2) % GLIDERS])];
  row.forEach(([a, kind], i) => {
    const p = runway.world(along + a, across), y = field.heightAt(p.x, p.z);
    if (field.houseTop(p.x, p.z) || field.isWater(p.x, p.z)) return;
    const { spec, meshes, coarse } = baked![kind], h = (dx: number, dz: number) => field.heightAt(p.x + dx, p.z + dz);
    const up = new THREE.Vector3(h(-2, 0) - h(2, 0), 4, h(0, -2) - h(0, 2)).normalize(), turn = -heading + Math.sign(across) * (Math.PI / 2) + Math.sin(nr * 7.3 + i * 4.1) * 0.12;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
    const at = new THREE.Matrix4().compose(new THREE.Vector3(p.x, y, p.z).sub(home), q, new THREE.Vector3(1, 1, 1)).multiply(stance(spec));
    for (const [g, m] of meshes) {
      const mesh = new THREE.Mesh(g, m);
      mesh.applyMatrix4(at);
      mesh.castShadow = mesh.receiveShadow = !m.transparent;
      near.add(mesh);
    }
    far.push(coarse.clone().applyMatrix4(at));
  });
  lod.position.set(home.x - x0, home.y, home.z - z0);
  if (!far.length) return lod;
  const whole = new THREE.Mesh(mergeGeometries(far)!, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  lod.addLevel(near, 0).addLevel(whole, NEAR, 0.08);
  return lod;
}
