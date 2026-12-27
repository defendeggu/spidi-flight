import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWER, towerHalf, type HeightField, type Runway, type Vec3 } from '@spidi-flight/shared';
import { hash } from './noise';

export const paint = (g: THREE.BufferGeometry, colour: number) => {
  const out = g.index ? g.toNonIndexed() : g, c = new THREE.Color(colour), n = out.attributes.position.count;
  out.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  out.deleteAttribute('uv');
  return out;
};
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number, turn = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z), colour);
/** thin beam between two points */
export function beam(a: THREE.Vector3, b: THREE.Vector3, r: number, colour: number) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 4, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour);
}
export const mesh = (parts: THREE.BufferGeometry[]) => {
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true;
  return m;
};

const GREEN = 0x4d6152, RED = 0xc23127, WHITE = 0xf2f2ee;
/** Blosenbergturm: lattice, green below, red and white above, round cabin at three quarters, thin aerial on top. */
export function transmitter(field: HeightField) {
  const parts: THREE.BufferGeometry[] = [], cabin = 166, v = (h: number, k: number) => {
    const w = towerHalf(h);
    return new THREE.Vector3([-w, w, w, -w][k & 3], h, [-w, -w, w, w][k & 3]);
  };
  const colour = (h: number) => (h < 84 ? GREEN : h < 117 ? RED : h < 148 ? WHITE : h < 168 ? RED : h < 180 ? WHITE : h < 193 ? RED : h < 205 ? WHITE : RED);
  // panels get shorter towards the top
  for (let h = 0; h < TOWER.height - 0.5; ) {
    const next = Math.min(TOWER.height, h + Math.max(4.5, towerHalf(h) * 2.1)), thick = h < cabin ? 0.16 + towerHalf(h) * 0.028 : 0.16, c = colour(h);
    for (let k = 0; k < 4; k++) {
      parts.push(beam(v(h, k), v(next, k), thick * 1.35, c), beam(v(next, k), v(next, k + 1), thick * 0.8, c));
      // the lowest panel is an open arch
      const from = h === 0 ? v(next, k).lerp(v(next, k + 1), 0.5) : null;
      if (from) parts.push(beam(v(0, k), from, thick, c), beam(v(0, k + 1), from, thick, c));
      else parts.push(beam(v(h, k), v(next, k + 1), thick * 0.7, c), beam(v(h, k + 1), v(next, k), thick * 0.7, c));
    }
    h = next;
  }
  parts.push(
    paint(new THREE.CylinderGeometry(3.3, 3.3, 3, 16).translate(0, cabin, 0), WHITE),
    paint(new THREE.CylinderGeometry(3.1, 3.1, 1.3, 16).translate(0, cabin + 2.1, 0), 0x27343c),
    paint(new THREE.CylinderGeometry(2.6, 3.6, 0.8, 16).translate(0, cabin + 3.1, 0), WHITE),
    paint(new THREE.CylinderGeometry(3.3, 1.8, 1.6, 16).translate(0, cabin - 2.3, 0), WHITE),
    box(8, 3, 6, 0, 1.5, 0, 0x6b6257),
  );
  for (let k = 0; k < 8; k++) parts.push(beam(new THREE.Vector3(0, TOWER.height, 0), new THREE.Vector3(Math.cos((k * Math.PI) / 4) * 3.4, TOWER.height + 0.6, Math.sin((k * Math.PI) / 4) * 3.4), 0.08, WHITE));
  const m = mesh(parts);
  m.position.set(TOWER.x, field.heightAt(TOWER.x, TOWER.z) - 0.3, TOWER.z);
  return m;
}

/** A small parked aircraft: body, wings, tail; not one to fly. */
function parked(x: number, y: number, z: number, turn: number, colour: number) {
  const parts = [
    box(1.1, 1.1, 5, 0, 1.3, -0.4, 0xf4f4f0), box(0.6, 0.6, 3, 0, 1.45, 3.2, 0xf4f4f0), box(1.0, 0.55, 1.7, 0, 2, -0.3, 0x3a4c58), box(10.4, 0.16, 1.45, 0, 2.32, -0.4, colour),
    box(3.2, 0.1, 0.9, 0, 1.55, 4.3, colour), box(0.12, 1.5, 1.1, 0, 2.3, 4.4, colour), box(0.08, 1.9, 0.14, 0, 1.3, -3, 0x222222), box(0.2, 0.5, 0.5, -1.1, 0.28, 0, 0x222222), box(0.2, 0.5, 0.5, 1.1, 0.28, 0, 0x222222), box(0.2, 0.4, 0.4, 0, 0.25, -2.3, 0x222222),
  ];
  return parts.map((g) => g.rotateY(turn).translate(x, y, z));
}

/** What belongs to an airfield besides its hangars (those are houses): office with tower, aircraft, spectators, windsock. */
export class Airfield {
  readonly group = new THREE.Group();
  private sock: THREE.Mesh;

  /** `side`: 1 = the hangars are on the right of the runway direction */
  constructor(field: HeightField, runway: Runway, nr: number) {
    const { heading, width } = runway.spec, parts: THREE.BufferGeometry[] = [], turn = -heading;
    const at = (along: number, across: number) => {
      const p = runway.world(along, across);
      return { x: p.x, z: p.z, y: field.heightAt(p.x, p.z) };
    };
    // Buttwil: hangars 100–130 m, Beromünster 78–112 m right of the centre line
    const row = nr === 0 ? { along: -20, across: 78 } : { along: 26, across: 55 }, office = at(nr === 0 ? 32 : 95, nr === 0 ? 92 : 52);
    parts.push(
      box(9, 3.6, 7, office.x, office.y + 1.4, office.z, 0xf0e8d6, turn), box(4.2, 7.4, 4.2, office.x, office.y + 3.4, office.z, 0xe2d6bd, turn),
      box(5.2, 2.2, 5.2, office.x, office.y + 8, office.z, 0x2c4350, turn), box(6, 0.35, 6, office.x, office.y + 9.2, office.z, RED, turn),
    );
    [RED, 0x2a62a8, 0xe9b62e, 0x3b8550, 0xf08a24].forEach((c, i) => {
      const p = at(row.along + i * 14 - 28, row.across);
      parts.push(...parked(p.x, p.y, p.z, turn + Math.PI / 2 + (hash(i, nr) - 0.5) * 0.3, c));
    });
    // spectators behind a fence
    const line = width / 2 + 24;
    for (let i = 0; i < 22; i++) {
      const p = at(row.along - 40 + i * 3.7 + hash(i, 3), line + 3 + hash(i, 4) * 4), h = 1.1 + hash(i, 5) * 0.65;
      parts.push(box(0.5, h * 0.62, 0.32, p.x, p.y + h * 0.5, p.z, [RED, 0x2a62a8, 0xe9b62e, 0x3b8550, 0xf08a24, WHITE][i % 6], turn), box(0.26, 0.28, 0.26, p.x, p.y + h, p.z, 0xe0b08c));
    }
    for (let i = 0; i <= 12; i++) {
      const p = at(row.along - 44 + i * 7.5, line), q = at(row.along - 44 + (i + 1) * 7.5, line);
      parts.push(box(0.12, 1.1, 0.12, p.x, p.y + 0.55, p.z, 0xffffff));
      if (i < 12) parts.push(beam(new THREE.Vector3(p.x, p.y + 1, p.z), new THREE.Vector3(q.x, q.y + 1, q.z), 0.05, 0xffffff));
    }
    const pole = at(-runway.spec.length / 2 + 90, width / 2 + 22);
    parts.push(beam(new THREE.Vector3(pole.x, pole.y, pole.z), new THREE.Vector3(pole.x, pole.y + 7, pole.z), 0.09, 0xffffff));
    // everything relative to the runway: large numbers would tremble
    const { x, z } = runway.spec, all = mesh(parts);
    all.geometry.translate(-x, 0, -z);
    all.position.set(x, 0, z);
    const rings = Array.from({ length: 5 }, (_, i) => paint(new THREE.CylinderGeometry(0.62 - i * 0.07, 0.55 - i * 0.07, 0.8, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.4 + i * 0.8), i % 2 ? WHITE : RED));
    this.sock = mesh(rings);
    this.sock.position.set(pole.x, pole.y + 6.8, pole.z);
    this.group.add(all, this.sock);
  }

  /** The windsock shows the wind of the simulation: limp in calm air, level from about 8 m/s. */
  update(wind: Vec3, time: number) {
    const v = Math.hypot(wind.x, wind.z), droop = 1.25 * (1 - Math.min(1, v / 8));
    this.sock.rotation.set(droop + Math.sin(time * 2.3) * 0.05, v > 0.2 ? Math.atan2(wind.x, wind.z) + Math.sin(time * 1.7) * 0.08 : 0.6, 0, 'YXZ');
  }
}
