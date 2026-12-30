import * as THREE from 'three';
import { AIRLINER, BEAVER, LAKE_LEVEL, steamer, TIGER, type AircraftSpec, type HeightField } from '@spidi-flight/shared';
import { beam, box, mesh, paint } from './landmarks';
import { exhibit } from './parked';

/**
 * Sights of Lucerne at their real places (OpenStreetMap), and the paddle steamer on the lake. Built once the ground
 * around them is loaded. Origin of the group: middle of the old town, large numbers would tremble.
 */
const HOME = { x: 3900, z: 8800 };
const WOOD = 0x6d4a30, TILES = 0x9c4a34, STONE = 0xc9bda2, PLASTER = 0xe9e1cc, DARK = 0x2a2420, WHITE = 0xf6f5f0;

const BRIDGE: [number, number][] = [[3953, 9024], [3997.4, 8988.8], [4010.7, 8970.2], [4069.9, 8880.9]];
const TOWER = { x: 4003, z: 8997.5, r: 8, height: 24 };

/** towers of the Museggmauer from west to east: place, half width, height of the wall and of the roof, direction */
const TOWERS: { x: number; z: number; half: number; wall: number; roof: number; turn: number; round?: boolean; clock?: boolean }[] = [
  { x: 3411.9, z: 8787.1, half: 5.5, wall: 20, roof: 8, turn: 0, round: true },
  { x: 3508.8, z: 8754.6, half: 4, wall: 29, roof: 3, turn: 0.32 },
  { x: 3609, z: 8713.7, half: 4, wall: 36, roof: 16, turn: 0.37 },
  { x: 3687.8, z: 8695.5, half: 4.4, wall: 30, roof: 14, turn: 0.36 },
  { x: 3785.1, z: 8657.5, half: 4.6, wall: 22, roof: 9, turn: 0.37, clock: true },
  { x: 3869.8, z: 8614.2, half: 4.2, wall: 21, roof: 6.5, turn: 0.43 },
  { x: 3938.4, z: 8582.3, half: 4.2, wall: 20, roof: 7.5, turn: 0.35 },
  { x: 4009.4, z: 8560.9, half: 4.2, wall: 20, roof: 7.5, turn: -0.3 },
  { x: 4121, z: 8577.6, half: 3.8, wall: 20, roof: 7, turn: 0.46 },
];

/**
 * Aircraft outside the Swiss Museum of Transport, at the places and in the directions of the real ones (aerial
 * picture), shown by models of the game: airliner for the Coronado, Beaver for the DC-3, red and white jet for the
 * ambulance jet.
 */
const MUSEUM: { spec: AircraftSpec; x: number; z: number; heading: number }[] = [
  { spec: AIRLINER, x: 6229.6, z: 8832, heading: -0.408 },
  { spec: BEAVER, x: 6197.9, z: 8836.9, heading: 1.18 },
  { spec: TIGER, x: 6191.7, z: 8909.3, heading: 1.12 },
];
/** they are shown when the camera is this close (m) */
const VISIT = 5000;

/** four- or many-sided roof */
const spire = (x: number, y: number, z: number, r: number, h: number, sides: number, turn: number, colour: number) =>
  paint(new THREE.ConeGeometry(r, h, sides).rotateY((sides === 4 ? Math.PI / 4 : 0) + turn).translate(x, y + h / 2, z), colour);

/** gabled roof along a line */
function ridge(a: THREE.Vector3, b: THREE.Vector3, wide: number, high: number, colour: number) {
  const d = b.clone().sub(a), side = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(wide), up = new THREE.Vector3(0, high, 0);
  const l0 = a.clone().add(side), l1 = b.clone().add(side), r0 = a.clone().sub(side), r1 = b.clone().sub(side), t0 = a.clone().add(up), t1 = b.clone().add(up);
  const g = new THREE.BufferGeometry().setFromPoints([l0, l1, t1, l0, t1, t0, r1, r0, t0, r1, t0, t1, l0, t0, r0, r1, t1, l1]);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2));
  return paint(g, colour);
}

function chapelBridge(parts: THREE.BufferGeometry[]) {
  const deck = LAKE_LEVEL + 3, at = (x: number, y: number, z: number) => new THREE.Vector3(x - HOME.x, y, z - HOME.z);
  for (let i = 1; i < BRIDGE.length; i++) {
    const [xa, za] = BRIDGE[i - 1], [xb, zb] = BRIDGE[i], a = at(xa, deck, za), b = at(xb, deck, zb), long = a.distanceTo(b), turn = -Math.atan2(b.z - a.z, b.x - a.x), m = a.clone().add(b).multiplyScalar(0.5);
    parts.push(box(long + 1, 0.4, 3.4, m.x, deck, m.z, WOOD, turn), ridge(a.clone().setY(deck + 2.8), b.clone().setY(deck + 2.8), 2.9, 1.7, TILES));
    for (const s of [-1, 1]) {
      const ox = Math.sin(turn) * 1.6 * s, oz = Math.cos(turn) * 1.6 * s;
      parts.push(box(long, 1, 0.12, m.x + ox, deck + 0.7, m.z + oz, WOOD, turn));
      // flower boxes along the railing
      parts.push(box(long * 0.94, 0.3, 0.3, m.x + ox * 1.16, deck + 1.1, m.z + oz * 1.16, i % 2 ? 0xd6304a : 0xe2577c, turn));
      for (let k = 0; k <= long; k += 4) {
        const p = a.clone().lerp(b, k / long);
        parts.push(box(0.18, 2.7, 0.18, p.x + ox, deck + 1.5, p.z + oz, DARK));
        if (k % 8 < 4) parts.push(box(0.4, 5, 0.4, p.x + ox, deck - 2.5, p.z + oz, DARK));
      }
    }
  }
  const { x, z, r, height } = TOWER, px = x - HOME.x, pz = z - HOME.z;
  parts.push(
    paint(new THREE.CylinderGeometry(r, r * 1.04, height + 6, 8).translate(px, LAKE_LEVEL + height / 2 - 3, pz), STONE),
    paint(new THREE.CylinderGeometry(r * 1.1, r, 2.4, 8).translate(px, LAKE_LEVEL + height - 0.4, pz), WOOD), spire(px, LAKE_LEVEL + height + 0.8, pz, r * 1.22, 11, 8, 0, TILES),
  );
  for (let k = 0; k < 8; k++) for (const h of [9, 16]) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    parts.push(box(0.9, 1.6, 0.4, px + Math.sin(a) * r * 0.95, LAKE_LEVEL + h, pz + Math.cos(a) * r * 0.95, DARK, a));
  }
}

function cityWall(parts: THREE.BufferGeometry[], field: HeightField) {
  TOWERS.forEach((t, i) => {
    const y = field.heightAt(t.x, t.z) - 1.5, x = t.x - HOME.x, z = t.z - HOME.z, high = t.wall + 1.5;
    if (t.round) parts.push(paint(new THREE.CylinderGeometry(t.half, t.half * 1.05, high, 20).translate(x, y + high / 2, z), STONE), spire(x, y + high, z, t.half * 1.12, t.roof, 20, 0, TILES));
    else {
      parts.push(box(t.half * 2, high, t.half * 2, x, y + high / 2, z, i % 3 === 1 ? PLASTER : STONE, t.turn), spire(x, y + high, z, t.half * 1.55, t.roof, 4, t.turn, TILES));
      // battlements around the foot of the roof
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const c = Math.cos(t.turn), k = Math.sin(t.turn), u = a * t.half * 0.9, v = b * t.half * 0.9;
        parts.push(box(1.1, 1.8, 1.1, x + u * c + v * k, y + high + 0.7, z - u * k + v * c, STONE, t.turn));
      }
    }
    if (t.clock) for (const s of [1, -1]) {
      const a = t.turn + (s > 0 ? 0 : Math.PI), out = t.half + 0.12;
      parts.push(paint(new THREE.CylinderGeometry(3, 3, 0.25, 28).rotateX(Math.PI / 2).rotateY(a).translate(x + Math.sin(a) * out, y + high * 0.72, z + Math.cos(a) * out), WHITE));
      parts.push(box(0.35, 2.4, 0.2, x + Math.sin(a) * (out + 0.2), y + high * 0.72 + 1.1, z + Math.cos(a) * (out + 0.2), DARK, a));
    }
    const next = TOWERS[i + 1];
    if (!next) return;
    // the wall follows the ground in short pieces
    const long = Math.hypot(next.x - t.x, next.z - t.z), n = Math.ceil(long / 9), turn = -Math.atan2(next.z - t.z, next.x - t.x);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, wx = t.x + (next.x - t.x) * u, wz = t.z + (next.z - t.z) * u, wy = field.heightAt(wx, wz);
      parts.push(box(long / n + 0.3, 11, 1.7, wx - HOME.x, wy + 3.5, wz - HOME.z, STONE, turn), box(long / n / 2, 1.1, 1.7, wx - HOME.x, wy + 9.5, wz - HOME.z, STONE, turn));
    }
  });
}

/** White paddle steamer about 60 m long, bow at −z, origin on the water. */
function steamship() {
  const parts: THREE.BufferGeometry[] = [], hull = new THREE.Shape();
  hull.moveTo(0, 30);
  hull.quadraticCurveTo(4.2, 20, 4.2, 8);
  hull.lineTo(4.2, -20);
  hull.quadraticCurveTo(3.8, -28, 0, -30);
  hull.quadraticCurveTo(-3.8, -28, -4.2, -20);
  hull.lineTo(-4.2, 8);
  hull.quadraticCurveTo(-4.2, 20, 0, 30);
  const slab = (scale: number, y: number, h: number, colour: number) => paint(new THREE.ExtrudeGeometry(hull, { depth: h, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2).scale(scale, 1, scale).translate(0, y, 0), colour);
  parts.push(slab(1, -1, 1.5, 0x27343c), slab(1.02, 0.5, 2, WHITE), slab(1.04, 2.5, 0.25, 0xb08a5a));
  // saloon, upper deck with railing, wheelhouse, funnel with a yellow band
  parts.push(box(6.6, 2.4, 34, 0, 3.9, 2, WHITE), box(6.7, 0.9, 32, 0, 4.1, 2, 0x31475a), box(8.4, 0.25, 40, 0, 5.2, 1, 0xb08a5a), box(5, 2.2, 14, 0, 6.4, 6, WHITE), box(5.1, 0.8, 13, 0, 6.6, 6, 0x31475a), box(6, 0.2, 17, 0, 7.6, 6, WHITE));
  parts.push(box(3.4, 2, 2.6, 0, 6.4, -9, WHITE), box(3.5, 0.8, 2.7, 0, 6.8, -9, 0x31475a), paint(new THREE.CylinderGeometry(0.95, 1.05, 7.5, 18).translate(0, 10, -1.5), 0xe8b52a), paint(new THREE.CylinderGeometry(1, 1, 1.4, 18).translate(0, 13.6, -1.5), 0x17181b));
  for (const s of [-1, 1]) {
    parts.push(paint(new THREE.CylinderGeometry(4.3, 4.3, 2.6, 22, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(s * 5.4, 1.4, 0), WHITE));
    parts.push(paint(new THREE.CylinderGeometry(2.2, 2.2, 0.15, 18).rotateZ(Math.PI / 2).translate(s * 6.75, 2.6, 0), 0xd6a52c));
    parts.push(beam(new THREE.Vector3(s * 4.1, 6.2, -18), new THREE.Vector3(s * 4.1, 6.2, 20), 0.07, WHITE));
  }
  // masts, flag at the stern
  parts.push(beam(new THREE.Vector3(0, 3, -22), new THREE.Vector3(0, 14, -21), 0.14, 0xb08a5a), beam(new THREE.Vector3(0, 3, 27), new THREE.Vector3(0, 8, 28.5), 0.08, WHITE), box(0.1, 2.2, 2.6, 0, 7, 29.8, 0xd8232a), box(0.16, 1.3, 0.45, 0, 7, 29.8, WHITE), box(0.16, 0.45, 1.3, 0, 7, 29.8, WHITE));
  const ship = mesh(parts), foam = new THREE.Shape();
  foam.moveTo(0, 34);
  foam.lineTo(17, -110);
  foam.lineTo(6, -100);
  foam.lineTo(0, -160);
  foam.lineTo(-6, -100);
  foam.lineTo(-17, -110);
  const wake = new THREE.Mesh(new THREE.ShapeGeometry(foam).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
  wake.position.y = 0.6;
  wake.renderOrder = 2;
  const group = new THREE.Group();
  group.add(ship, wake);
  return group;
}

/** Aerial on the Rigi, red and white; seen from the whole lake. */
function rigiMast() {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) parts.push(paint(new THREE.CylinderGeometry(1.7 - k * 0.17, 1.9 - k * 0.17, 11.5, 12).translate(0, 5.7 + k * 11.5, 0), k % 2 ? WHITE : 0xc23127));
  parts.push(paint(new THREE.CylinderGeometry(5, 6, 34, 12).translate(0, -12, 0), PLASTER));
  const m = mesh(parts);
  m.position.set(17517, 1794, 8231);
  return m;
}

export class Sights {
  readonly group = new THREE.Group();
  private ship = steamship();
  private town: THREE.Mesh | null = null;
  /** built while loading: in flight it would hold up the picture */
  private museum = new THREE.Group();
  private placed = false;

  constructor(private field: HeightField) {
    this.group.add(this.ship, rigiMast(), this.museum);
    for (const m of MUSEUM) {
      const plane = exhibit(m.spec);
      plane.rotation.y = -m.heading;
      this.museum.add(plane);
    }
  }

  /** `seconds`: clock of the steamer, that of the task while one is running */
  update(camera: THREE.Vector3, seconds: number) {
    const near = Math.hypot(camera.x - HOME.x, camera.z - HOME.z) < 14000;
    if (near && !this.town && this.field.ready(HOME.x, HOME.z, 700)) {
      const parts: THREE.BufferGeometry[] = [];
      chapelBridge(parts);
      cityWall(parts, this.field);
      this.town = mesh(parts);
      this.town.position.set(HOME.x, 0, HOME.z);
      this.group.add(this.town);
    }
    if (this.town) this.town.visible = near;
    const at = MUSEUM[0], visit = Math.hypot(camera.x - at.x, camera.z - at.z) < VISIT;
    if (visit && !this.placed && this.field.ready(at.x, at.z, 200)) {
      this.placed = true;
      MUSEUM.forEach(({ x, z }, i) => this.museum.children[i].position.set(x, this.field.heightAt(x, z), z));
    }
    this.museum.visible = visit && this.placed;
    const s = steamer(seconds);
    this.ship.visible = Math.hypot(camera.x - s.x, camera.z - s.z) < 16000;
    this.ship.position.set(s.x, s.y, s.z);
    this.ship.rotation.y = -s.heading;
  }
}
