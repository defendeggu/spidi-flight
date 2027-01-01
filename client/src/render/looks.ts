import * as THREE from 'three';
import { S, fuselage, planform, rod, smoothStations, turnedBody, wing, type Rib, type Station } from './loft';
import { person, type Finish, type Kit, type Pt, type Shell, type Swap } from './skin';
import type { FinShape, StabShape, WingShape } from './wings';

/**
 * Shapes and paint of the light aircraft, in metres and measured from three-view drawings and photos.
 * Body axes as in the physics: x right, y up, nose at −z, origin at the centre of mass.
 */
export interface Leg {
  pivot: THREE.Group;
  /** folds about this axis by this angle */
  axis: 'x' | 'z';
  to: number;
}
export interface Parts {
  k: Kit;
  swap: Swap;
  /** a leg that folds away, with its upper end at this place */
  leg(at: [number, number, number], axis: 'x' | 'z', to: number): THREE.Object3D;
}
export interface Look {
  shell: Omit<Shell, 'swap'>;
  wing: WingShape;
  stab: StabShape;
  fin: FinShape;
  prop?: { z: number; y: number; r: number; blades: number; spinner: Pt; color: string; chord: number };
  lamp: [number, number, number];
  beacon: [number, number, number];
  parts: (p: Parts) => void;
}

const TYRE = '#1a1b1e', STEEL = '#b9bfc6', BLACK = '#17191d', RUBBER = '#2a2c30';

/** Tyre with a round profile and a hub, standing on its contact point. */
export function wheel(k: Kit, to: THREE.Object3D | undefined, x: number, ground: number, z: number, r: number, wide: number, hub = STEEL, finish: Finish = 'metal') {
  const e = wide / 2, y = ground + r, tyre: Pt[] = [[r * 0.56, -e * 0.72], [r * 0.76, -e], [r * 0.93, -e * 0.82], [r, -e * 0.34], [r, e * 0.34], [r * 0.93, e * 0.82], [r * 0.76, e], [r * 0.56, e * 0.72]];
  k.put(turnedBody(tyre, 24).rotateY(Math.PI / 2).translate(x, y, z), TYRE, 'matt', to);
  k.put(new THREE.CylinderGeometry(r * 0.57, r * 0.57, wide * 0.6, 18).rotateZ(Math.PI / 2).translate(x, y, z), hub, finish, to);
  k.put(new THREE.CylinderGeometry(r * 0.2, r * 0.2, wide * 0.86, 10).rotateZ(Math.PI / 2).translate(x, y, z), RUBBER, 'matt', to);
}
/** Teardrop fairing around a wheel. */
function pant(k: Kit, x: number, ground: number, z: number, r: number, color: string, long = 2.7) {
  const st = smoothStations([S(-r * 1.55, r * 0.16, r * 0.26, -r * 0.12), S(-r * 0.9, r * 0.44, r * 0.82, -r * 0.42), S(0, r * 0.52, r * 1.08, -r * 0.5), S(r * 1.2, r * 0.36, r * 0.8, -r * 0.3), S(r * long, r * 0.05, r * 0.3, r * 0.12)], 4);
  k.put(fuselage(st, [r * 0.12, 0.01], 20).translate(x, ground + r, z), color);
}
/** Small wing-like part that stands or lies fixed. */
export function blade(k: Kit, ribs: Rib[], color: string, turn?: THREE.Matrix4, finish: Finish = 'gloss', to?: THREE.Object3D) {
  const w = wing(ribs, 0, 1, 0);
  for (const g of [w.upper, w.lower]) k.put(turn ? g.applyMatrix4(turn) : g, color, finish, to);
}
export const M = (x: number, y: number, z: number, rz = 0) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(rz));
/** Pod: small streamlined body. */
export const pod = (st: Station[], round: Pt = [0.03, 0.02]) => fuselage(smoothStations(st, 3), round, 18);
export const aerial = (k: Kit, z: number, y: number, h: number, color = '#e9ebec', c = 0.14) => blade(k, planform([[0, 0, c], [h, c * 0.6, c * 1.05]], { thick: 0.12 }), color, M(0, y, z, Math.PI / 2));
/** Swing arm of a tail wheel. */
function tailWheel(k: Kit, ground: number, z: number, r: number, from: [number, number, number]) {
  wheel(k, undefined, 0, ground, z, r, r * 0.55);
  for (const s of [-1, 1]) k.put(rod([s * r * 0.42, ground + r, z], [s * 0.03, ground + r * 2.3, z - r * 0.7], 0.012), STEEL, 'metal');
  k.put(rod([0, ground + r * 2.2, z - r * 0.7], from, 0.022, 1.8), STEEL, 'metal');
}
/** Panel with instruments under a dark hood. */
export function panel(k: Kit, z: number, y: number, w: number) {
  k.put(new THREE.BoxGeometry(w * 2, 0.24, 0.05).translate(0, y - 0.1, z), '#24272c', 'matt');
  k.put(new THREE.CylinderGeometry(w * 1.02, w * 1.02, 0.02, 14, 1, false, Math.PI / 2, Math.PI).scale(1, 1, 0.45).translate(0, y + 0.03, z + 0.02), '#15171a', 'matt');
}

const RAINBOW = ['#e2231a', '#f26a1b', '#ffd21f', '#1fa77a', '#1766b5', '#3b2a55'];

export const LOOKS: Record<string, Look> = {
  // after the three-view drawing of a Cessna 172
  trainer: {
    shell: {
      ends: [0.11, 0.04], frame: '#3a3d42', inside: '#5b5f66',
      body: [
        S(-2.12, 0.36, 0.18, -0.4, { n: 2.7 }), S(-1.95, 0.45, 0.26, -0.54, { n: 2.9 }), S(-1.5, 0.53, 0.32, -0.65, { n: 3.2 }), S(-1.04, 0.57, 0.36, -0.69, { n: 3.6 }), S(-0.74, 0.585, 0.66, -0.7, { n: 3.2, nb: 3.8, mid: 0.45, roof: 0.84 }), S(-0.38, 0.595, 0.92, -0.7, { n: 4, mid: 0.44, roof: 0.88 }),
        S(0.95, 0.575, 0.95, -0.67, { n: 4, mid: 0.45, roof: 0.88 }), S(1.45, 0.5, 0.72, -0.59, { n: 3.2, nb: 3.6, mid: 0.5, roof: 0.86 }), S(1.95, 0.42, 0.46, -0.48, { n: 2.8, nb: 3.2 }), S(3.2, 0.27, 0.44, -0.27, { n: 2.6 }), S(5, 0.085, 0.42, 0.03), S(5.42, 0.04, 0.4, 0.1),
      ],
      glass: [
        { pts: [[-1.06, 0.34], [-1.06, 1.2], [-0.53, 1.2], [-0.5, 0.78], [-0.31, 0.62], [-0.5, 0.3], [-0.78, 0.3]], r: 0.06 },
        { pts: [[-0.36, 0.17], [-0.2, 0.64], [0.6, 0.64], [0.62, 0.17]], r: 0.07 }, { pts: [[0.74, 0.18], [0.74, 0.64], [1.22, 0.6], [1.5, 0.22]], r: 0.07 },
        { pts: [[1.12, 0.84], [1.12, 1.2], [2.02, 1.2], [1.95, 0.4], [1.72, 0.44], [1.42, 0.66]], r: 0.06 },
      ],
      paint(b) {
        b.all('#fbfbf7');
        b.band('#1b3f86', [[-2.3, -0.16], [-1, -0.17], [1, -0.2], [3, 0.02], [5.6, 0.44]], [[-2.3, -0.42], [-1, -0.44], [1, -0.45], [3, -0.15], [5.6, 0.3]]);
        b.band('#ff3b3b', [[-2.3, -0.02], [-1, -0.05], [1, -0.09], [3, 0.12], [5.6, 0.52]], [[-2.3, -0.12], [-1, -0.13], [1, -0.16], [3, 0.06], [5.6, 0.46]]);
        b.text('SPIDI', 2.15, 0.2, 0.17, '#1b3f86', 'italic bold');
        b.joints([-1.02, 1.62, 2.35, 3.1, 3.8, 4.5], [0.05]);
        b.lid([[-0.42, 0.7], [0.66, 0.7], [0.68, -0.5], [0.5, -0.58], [-0.5, -0.58]], 0.09);
        b.lid([[1.3, 0.12], [1.75, 0.12], [1.72, -0.36], [1.3, -0.36]]);
        b.line('rgba(12,18,30,0.45)', 0.01, [[-2.1, 0.02], [-1.02, 0.02]]);
        b.poly('#3a3d42', [[0.5, 0.03], [0.62, 0.03], [0.62, 0], [0.5, 0]]);
      },
    },
    wing: {
      rows: [[0, -0.52, 1.11], [2.45, -0.52, 1.11], [5.3, -0.36, 0.78], [5.46, -0.28, 0.74]], y: 0.77, dihedral: 0.03, thick: 0.125, cut: 0.75, flap: [0.62, 2.5], aileron: [2.54, 5.1], edge: '#fbfbf7',
      paint(b) {
        b.all('#fbfbf7');
        for (const s of [-1, 1]) {
          b.poly('#ff3b3b', [[s * 4.75, -1], [s * 6, -1], [s * 6, 2], [s * 4.45, 2]]);
          b.poly('#1b3f86', [[s * 4.5, -1], [s * 4.64, -1], [s * 4.34, 2], [s * 4.2, 2]]);
          b.disc('#c9ccd0', s * 1.5, 0.05, 0.06);
          for (const [x, z] of [[1.9, 0.25], [3.2, 0.3], [4.1, 0.3]]) b.lid([[s * x - 0.14, z - 0.1], [s * x + 0.14, z - 0.1], [s * x + 0.14, z + 0.1], [s * x - 0.14, z + 0.1]]);
        }
      },
    },
    stab: { rows: [[0, 3.98, 5.12], [0.3, 3.99, 5.1], [1.52, 4.12, 4.94], [1.7, 4.26, 4.9]], y: 0.4, hinge: 4.63, color: '#ffffff', round: 0.12 },
    fin: {
      rows: [[0.12, 4.9, 5.46, 0.06], [0.43, 2, 5.53, 0.12], [0.6, 3.3, 5.6, 0.13], [0.76, 4.38, 5.66, 0.13], [1.76, 5.33, 5.98, 0.08]], hinge: (y) => 5.02 + (y - 0.44) * 0.5,
      paint(b) {
        b.all('#fbfbf7');
        b.poly('#ff3b3b', [[4, 0.62], [6.2, 0.98], [6.2, 2], [4, 2]]);
        b.poly('#1b3f86', [[4, 0.46], [6.2, 0.82], [6.2, 0.92], [4, 0.56]]);
        b.cross(5.52, 1.28, 0.34);
      },
    },
    prop: { z: -2.27, y: -0.05, r: 0.95, blades: 2, spinner: [0.17, 0.3], color: '#f2f2ee', chord: 0.15 },
    lamp: [5.46, 0.94, 0.05], beacon: [0, 1.83, 5.7],
    parts({ k, swap }) {
      const white = swap('#ffffff');
      for (const s of [-1, 1]) {
        k.put(rod([s * 0.56, -0.52, 0.06], [s * 2.4, 0.76, 0.1], 0.036, 2.3), white);
        k.put(rod([s * 0.4, -0.64, 0.34], [s * 1.25, -1.06, 0.45], 0.05, 1.7, 0.032), white);
        wheel(k, undefined, s * 1.25, -1.3, 0.45, 0.2, 0.15);
        pant(k, s * 1.25, -1.3, 0.45, 0.22, white);
        // air intakes, step, hinges of the flaps
        k.put(new THREE.SphereGeometry(1, 14, 8).scale(0.115, 0.062, 0.03).translate(s * 0.2, -0.02, -2.205), BLACK, 'matt');
        k.put(new THREE.BoxGeometry(0.16, 0.02, 0.12).translate(s * 0.72, -0.76, 0.36), RUBBER, 'matt');
        for (const x of [1, 2.2]) k.put(pod([S(0.55, 0.015, 0.72, 0.66), S(0.8, 0.03, 0.74, 0.6), S(1.2, 0.012, 0.74, 0.68)]).translate(s * x, x * 0.03, 0), white);
        k.put(new THREE.SphereGeometry(0.06, 8, 6).scale(1, 0.7, 0.5).translate(s * 0.2, -0.42, -2.2), '#f4f0dc');
      }
      k.put(rod([0, -1.02, -1.35], [0, -0.55, -1.42], 0.036), STEEL, 'metal');
      wheel(k, undefined, 0, -1.3, -1.35, 0.18, 0.13);
      pant(k, 0, -1.3, -1.35, 0.2, white);
      k.put(rod([0.16, -0.62, -1.62], [0.16, -0.8, -1.48], 0.035), '#5b5148', 'metal');
      k.put(rod([-2.1, 0.68, -0.4], [-2.1, 0.62, -0.62], 0.012), STEEL, 'metal');
      aerial(k, 0.7, 0.93, 0.26);
      aerial(k, 1.55, 0.62, 0.22);
      panel(k, -0.72, 0.28, 0.5);
      person(k, [-0.26, 0.42, 0.12], 'spidi');
      k.put([new THREE.BoxGeometry(0.42, 0.62, 0.08).translate(0.26, 0.02, 0.32), new THREE.BoxGeometry(0.42, 0.1, 0.46).translate(0.26, -0.28, 0.06), new THREE.BoxGeometry(0.98, 0.6, 0.08).translate(0, 0.04, 1.15)], '#3a3d42', 'matt');
    },
  },

  // after the rigging diagram of a Piper L-4
  piper: {
    shell: {
      ends: [0.07, 0.03], frame: '#6b6f74', inside: '#6a5a45', shine: 0.2, roughness: 0.62,
      body: [
        S(-1.86, 0.24, 0.14, -0.36, { n: 2.3 }), S(-1.72, 0.3, 0.18, -0.45, { n: 2.4 }), S(-1.4, 0.345, 0.21, -0.54, { n: 2.8 }), S(-1.12, 0.36, 0.24, -0.57, { n: 3.4, nb: 3.6 }), S(-0.86, 0.365, 0.44, -0.59, { n: 3.2, nb: 4.5, mid: 0.5, roof: 0.72 }), S(-0.42, 0.37, 0.7, -0.61, { n: 4.5, mid: 0.5, roof: 0.84 }),
        S(0.3, 0.365, 0.72, -0.6, { n: 5, mid: 0.5, roof: 0.86 }), S(1.5, 0.3, 0.53, -0.37, { n: 5, mid: 0.6, roof: 0.72 }), S(3.2, 0.155, 0.47, -0.09, { n: 4, mid: 0.6, roof: 0.6 }), S(4.15, 0.035, 0.42, 0.06, { n: 3 }),
      ],
      glass: [
        { pts: [[-1.16, 0.22], [-1.16, 1], [-0.63, 1], [-0.6, 0.62], [-0.48, 0.54], [-0.8, 0.16]], r: 0.05 }, { pts: [[-0.72, 0.13], [-0.4, 0.55], [0.3, 0.55], [0.3, 0.13]], r: 0.04 },
        { pts: [[0.38, 0.13], [0.38, 0.55], [1.1, 0.51], [1.72, 0.4], [1.2, 0.17]], r: 0.04 }, { pts: [[1, 0.58], [1, 1], [1.62, 1], [1.62, 0.47]], r: 0.03 },
      ],
      paint(b) {
        b.all('#f4f3ec');
        // rainbow, running down from the cowling to the belly
        RAINBOW.forEach((color, i) => {
          const z = -1.22 + i * 0.1, y = 0.13 - i * 0.088, za = 3.55 - i * 0.42, ya = -0.03 - i * 0.068;
          b.poly(color, [[z, y], [z + 0.03, y - 0.09], [za - 0.42, ya - 0.075], [za, ya]]);
        });
        b.poly('#c8102e', [[-1.5, 0.12], [-1.3, 0.12], [-1.3, -0.02], [-1.5, -0.02]]);
        b.cross(-1.4, 0.05, 0.11);
        b.text('HB-ODH', 1.98, 0.12, 0.27, '#15171c');
        b.joints([-1.7, -1.12], [], 1.2);
        // stringers under the fabric
        for (const y of [0.3, -0.02, -0.24]) b.line('rgba(20,28,45,0.1)', 0.012, [[0.4, y], [4.2, y * 0.35 + 0.2]]);
        b.lid([[-0.62, 0.1], [0.34, 0.1], [0.34, -0.42], [-0.62, -0.42]]);
      },
    },
    wing: {
      rows: [[0, -0.62, 0.98], [5.36, -0.62, 0.98]], y: 0.655, dihedral: 0.014, thick: 0.115, round: 1.05, cut: 0.79, aileron: [2.55, 4.55], edge: '#f4f3ec', ribs: 0.36,
      paint(b) {
        b.all('#f4f3ec');
        for (const s of [-1, 1]) RAINBOW.forEach((color, i) => b.poly(color, [[s * (3.7 - i * 0.12), -1], [s * (3.58 - i * 0.12), -1], [s * (3.58 - i * 0.12), 2], [s * (3.7 - i * 0.12), 2]]));
      },
    },
    stab: { rows: [[0, 3.42, 4.62], [0.55, 3.46, 4.64], [1.46, 3.62, 4.46]], y: 0.4, hinge: 4.06, color: '#f4f3ec', round: 0.95 },
    fin: {
      rows: [[-0.06, 4.13, 4.32, 0.04], [0.06, 4.13, 4.62, 0.05], [0.3, 4.05, 4.71, 0.05], [0.5, 3.3, 4.72, 0.06], [0.66, 3.6, 4.71, 0.06], [0.95, 3.82, 4.66, 0.05], [1.2, 4, 4.58, 0.05], [1.35, 4.1, 4.5, 0.04], [1.43, 4.18, 4.4, 0.02]], hinge: () => 4.17,
      paint(b) {
        b.all('#f4f3ec');
        b.poly('#d8121f', [[3, 0.55], [5, 0.55], [5, 1.16], [3, 1.16]]);
        b.cross(4.36, 0.86, 0.34);
      },
    },
    prop: { z: -2, y: -0.03, r: 0.91, blades: 2, spinner: [0.055, 0.07], color: '#6b4a2b', chord: 0.14 },
    lamp: [5.3, 0.72, 0.2], beacon: [0, 1.46, 4.3],
    parts({ k }) {
      const white = '#f4f3ec';
      for (const s of [-1, 1]) {
        // V struts with the small ones halfway, bungee gear, open cylinders of the flat four
        k.put([rod([s * 0.35, -0.56, -0.28], [s * 2.95, 0.66, -0.2], 0.026, 2), rod([s * 0.35, -0.56, 0.12], [s * 2.85, 0.66, 0.5], 0.022, 2), rod([s * 1.75, 0.09, -0.24], [s * 1.78, 0.62, -0.2], 0.012), rod([s * 1.75, 0.11, 0.33], [s * 1.78, 0.62, 0.34], 0.012), rod([s * 1.75, 0.1, -0.24], [s * 1.75, 0.1, 0.33], 0.01)], white);
        k.put([rod([s * 0.9, -1.12, -0.55], [s * 0.34, -0.58, -0.6], 0.026, 1.6), rod([s * 0.9, -1.12, -0.55], [s * 0.34, -0.58, 0.02], 0.024, 1.6)], white);
        k.put(rod([s * 0.84, -1.1, -0.53], [s * 0.05, -0.82, -0.4], 0.018), BLACK, 'matt');
        k.put(new THREE.BufferGeometry().setFromPoints([[0.88, -1.1, -0.53], [0.35, -0.6, -0.58], [0.35, -0.6, 0.0]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z))).setIndex([0, 1, 2]), white);
        k.put(rod([0, -0.62, -0.42], [s * 0.05, -0.82, -0.4], 0.016), BLACK, 'matt');
        wheel(k, undefined, s * 0.9, -1.35, -0.55, 0.25, 0.2, white, 'gloss');
        for (const z of [-1.66, -1.38]) {
          for (let i = 0; i < 6; i++) k.put(new THREE.CylinderGeometry(0.095, 0.095, 0.012, 12).rotateZ(Math.PI / 2).translate(s * (0.3 + i * 0.032), -0.03, z), '#54585d', 'metal');
          k.put(new THREE.BoxGeometry(0.06, 0.15, 0.17).translate(s * 0.5, -0.03, z), BLACK);
          k.put(rod([s * 0.4, -0.11, z], [s * 0.3, -0.36, z + 0.16], 0.022), '#6b5a4c', 'metal');
        }
        // bracing wires of the tail
        k.put([rod([0, 1, 4.1], [s * 0.95, 0.41, 4.02], 0.006), rod([0, 0.02, 4.1], [s * 0.95, 0.39, 4.02], 0.006)], STEEL, 'metal');
      }
      k.put(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12).rotateX(Math.PI / 2).translate(0, -0.03, -1.94), '#54585d', 'metal');
      k.put(rod([0, 0.22, -1.32], [0, 0.42, -1.34], 0.006), STEEL, 'metal');
      tailWheel(k, -0.36, 4.35, 0.09, [0, 0.07, 4.05]);
      panel(k, -0.72, 0.2, 0.3);
      person(k, [0, 0.36, -0.12], 'spidi');
      k.put([new THREE.BoxGeometry(0.42, 0.6, 0.06).translate(0, -0.05, 0.95), new THREE.BoxGeometry(0.42, 0.08, 0.42).translate(0, -0.34, 0.72)], '#5a4632', 'matt');
    },
  },

  // after the three-view drawing of a DHC-2, floats after photos
  beaver: {
    shell: {
      ends: [0.1, 0.03], frame: '#2c2f34', inside: '#565a60',
      body: [
        S(-2.2, 0.47, 0.47, -0.47, { n: 2 }), S(-2.08, 0.57, 0.57, -0.57, { n: 2 }), S(-1.75, 0.615, 0.615, -0.62, { n: 2.05 }), S(-1.3, 0.6, 0.6, -0.64, { n: 2.3 }), S(-1.1, 0.61, 0.64, -0.66, { n: 2.9, nb: 3.2 }), S(-0.84, 0.625, 0.84, -0.67, { n: 3.2, nb: 4, mid: 0.5, roof: 0.82 }), S(-0.55, 0.63, 1.04, -0.67, { n: 4.2, nb: 4.5, mid: 0.5, roof: 0.86 }),
        S(1.1, 0.63, 1.02, -0.67, { n: 4.6, mid: 0.5, roof: 0.88 }), S(1.7, 0.57, 0.93, -0.6, { n: 4, mid: 0.5, roof: 0.88 }), S(3, 0.42, 0.77, -0.43, { n: 3.4 }), S(4.6, 0.24, 0.58, -0.22, { n: 3 }), S(6.37, 0.07, 0.4, 0, { n: 2.6 }), S(6.55, 0.04, 0.34, 0.08),
      ],
      glass: [
        { pts: [[-1.12, 0.66], [-1.12, 1.2], [-0.6, 1.2], [-0.52, 0.94], [-0.72, 0.62], [-0.9, 0.6]], r: 0.05 },
        { pts: [[-0.74, 0.3], [-0.5, 0.88], [-0.02, 0.88], [-0.02, 0.3]], r: 0.08 },
        { pts: [[0.24, 0.42], [0.38, 0.76], [0.98, 0.76], [1.06, 0.6], [1.02, 0.3], [0.24, 0.3]], r: 0.11 },
        { pts: Array.from({ length: 12 }, (_, i): Pt => [1.42 + 0.13 * Math.cos((i * Math.PI) / 6), 0.62 + 0.14 * Math.sin((i * Math.PI) / 6)]), r: 0.02 },
      ],
      paint(b) {
        b.all('#f4b71c');
        // white ring around the engine, white line with dark edges along the side
        b.band('#f6f5f0', [[-2.5, 1], [-1.98, 1]], [[-2.5, -1], [-1.98, -1]]);
        b.band('#23303f', [[-1.98, 0.19], [0, 0.13], [3, 0.14], [6.7, 0.25]], [[-1.98, -0.09], [0, -0.13], [3, -0.02], [6.7, 0.16]]);
        b.band('#f6f5f0', [[-1.98, 0.16], [0, 0.1], [3, 0.12], [6.7, 0.235]], [[-1.98, -0.06], [0, -0.1], [3, 0], [6.7, 0.175]]);
        b.text('SPIDI', 2.35, 0.32, 0.24, '#23303f', 'italic bold');
        b.joints([-1.28, 1.72, 2.6, 3.5, 4.4, 5.3], [-0.42]);
        b.lid([[-0.8, 0.24], [-0.52, 0.94], [0.04, 0.94], [0.04, -0.52], [-0.62, -0.52]], 0.08);
        b.lid([[0.14, 0.84], [1.14, 0.84], [1.14, -0.52], [0.14, -0.52]], 0.09);
        b.poly('#3a3d42', [[-0.12, 0.2], [0.0, 0.2], [0.0, 0.17], [-0.12, 0.17]]);
        for (const [z0, z1] of [[-1.27, -1.14]]) b.poly('#1d1f23', [[z0, 0.42], [z1, 0.42], [z1, -0.4], [z0, -0.4]]);
      },
    },
    wing: {
      rows: [[0, -0.62, 1.05], [6.85, -0.62, 1.05], [7.32, -0.36, 0.9]], y: 1, dihedral: 0.024, thick: 0.13, round: 0.2, cut: 0.76, flap: [0.66, 3.88], aileron: [3.92, 6.85], edge: '#f4b71c',
      paint(b) {
        b.all('#f4b71c');
        for (const s of [-1, 1]) {
          b.poly('#f6f5f0', [[s * 3.2, -1], [s * 4.3, -1], [s * 4.3, 2], [s * 3.2, 2]]);
          for (const x of [3.12, 4.32]) b.poly('#23303f', [[s * x, -1], [s * (x + 0.06), -1], [s * (x + 0.06), 2], [s * x, 2]]);
          b.disc('#c9ccd0', s * 5.4, 0.05, 0.06);
          for (const x of [1.6, 2.6, 5]) b.lid([[s * x - 0.16, 0.1], [s * x + 0.16, 0.1], [s * x + 0.16, 0.32], [s * x - 0.16, 0.32]], 0.05);
        }
        b.joints([], [-0.3]);
      },
    },
    stab: { rows: [[0, 5.5, 6.58], [2.1, 5.65, 6.4], [2.36, 5.84, 6.3]], y: 0.19, hinge: 6.04, color: '#f4b71c', round: 0.08 },
    fin: {
      rows: [[0.34, 5.1, 6.37, 0.07], [0.77, 3.03, 6.3, 0.08], [0.92, 4.46, 6.24, 0.1], [1.3, 4.98, 6.16, 0.12], [1.72, 5.28, 6.12, 0.11], [1.93, 5.42, 6.08, 0.1], [2.03, 5.6, 5.98, 0.08]], hinge: () => 5.74,
      paint(b) {
        b.all('#f4b71c');
        b.band('#23303f', [[4, 1.56], [7, 1.56]], [[4, 1.18], [7, 1.18]]);
        b.band('#f6f5f0', [[4, 1.53], [7, 1.53]], [[4, 1.21], [7, 1.21]]);
        b.cross(5.5, 1.37, 0.24);
      },
    },
    prop: { z: -2.52, y: 0, r: 1.3, blades: 3, spinner: [0.13, 0.24], color: '#26282c', chord: 0.19 },
    lamp: [7.32, 1.18, 0.2], beacon: [0, 2.03, 5.78],
    parts({ k, leg }) {
      const yellow = '#f4b71c', alu = '#c3c8cd', red = '#c8202c';
      // nine cylinders in the dark opening of the cowling
      k.put(new THREE.CircleGeometry(0.46, 28).rotateY(Math.PI).translate(0, 0, -2.305), '#141518', 'matt');
      for (let i = 0; i < 9; i++) {
        const a = (i * Math.PI * 2) / 9, at = (r: number, z: number): [number, number, number] => [Math.sin(a) * r, Math.cos(a) * r, z];
        k.put(rod(at(0.14, -2.33), at(0.42, -2.33), 0.066), '#4a4d52', 'metal');
        for (const r of [0.2, 0.25, 0.3, 0.35]) k.put(rod(at(r, -2.33), at(r + 0.014, -2.33), 0.082), '#74787e', 'metal');
        k.put(rod(at(0.16, -2.4), at(0.4, -2.38), 0.012), STEEL, 'metal');
      }
      k.put(new THREE.SphereGeometry(0.17, 18, 10).scale(1, 1, 0.75).translate(0, 0, -2.36), '#5f646b', 'metal');
      k.put(new THREE.TorusGeometry(0.475, 0.035, 10, 36).translate(0, 0, -2.29), '#f6f5f0');
      k.put(rod([0.34, -0.6, -1.3], [0.42, -0.78, -0.98], 0.07), '#51473f', 'metal');
      for (const s of [-1, 1]) {
        k.put(rod([s * 0.6, -0.43, 0.05], [s * 3, 0.97, 0.05], 0.045, 2.3), yellow);
        for (const x of [1.2, 2.4, 3.7, 5, 6.4]) k.put(pod([S(0.35, 0.014, 0.96, 0.84), S(0.7, 0.024, 0.98, 0.83), S(0.95, 0.012, 0.98, 0.9)]).translate(s * x, x * 0.024, 0), yellow);
        // float: flat deck, keel in a V, step behind the centre of mass
        const x = s * 1.45, f = (z: number, w: number, top: number, low: number, nb = 1.35) => S(z, w, top, low, { n: 5, nb });
        k.put(fuselage(smoothStations([f(-3.12, 0.12, -1.62, -1.84, 2), f(-2.95, 0.24, -1.55, -1.98, 1.7), f(-2.4, 0.37, -1.5, -2.17), f(-1.4, 0.43, -1.48, -2.29), f(-0.2, 0.44, -1.48, -2.32), f(0.62, 0.44, -1.48, -2.32)], 4), [0.1, 0.01], 28).translate(x, 0, 0), alu, 'metal');
        k.put(fuselage(smoothStations([f(0.6, 0.43, -1.49, -2.17), f(1.6, 0.4, -1.49, -2.12), f(2.9, 0.29, -1.5, -1.98), f(4.1, 0.11, -1.52, -1.74, 2)], 4), [0.01, 0.05], 28).translate(x, 0, 0), alu, 'metal');
        k.put(new THREE.SphereGeometry(1, 14, 10).scale(0.13, 0.12, 0.12).translate(x, -1.73, -3.16), BLACK, 'matt');
        // walkway, red stripes across the deck, hatches, cleats
        k.put(new THREE.BoxGeometry(0.34, 0.012, 3.1).translate(x, -1.478, 0.1), '#4b4f55', 'matt');
        for (const z of [-2.1, -1.85]) k.put(new THREE.BoxGeometry(0.6, 0.014, 0.12).translate(x, -1.481, z), red);
        for (const z of [-1.2, 1.9, 2.7]) k.put(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14).translate(x, -1.47, z), '#8d939a', 'metal');
        for (const z of [-2.55, 3.2]) k.put(rod([x, -1.45, z - 0.09], [x, -1.45, z + 0.09], 0.016), STEEL, 'metal');
        // water rudder
        k.put(new THREE.BoxGeometry(0.025, 0.42, 0.26).translate(x, -1.82, 4.28), '#8d939a', 'metal');
        k.put(rod([x, -1.58, 4.05], [x, -1.6, 4.32], 0.025), STEEL, 'metal');
        // struts to the fuselage, ladder at the door
        for (const [z, to] of [[-1.55, -1.05], [0.95, 0.95]]) k.put(rod([x * 0.94, -1.48, z], [s * 0.5, -0.6, to], 0.042, 2), alu, 'metal');
        k.put(rod([x * 0.94, -1.48, 0.75], [s * 0.5, -0.6, -0.85], 0.032, 2), alu, 'metal');
        for (const z of [-0.42, -0.12]) k.put(rod([s * 1.2, -1.48, z], [s * 0.66, -0.55, z], 0.014), STEEL, 'metal');
        for (const t of [0.22, 0.48, 0.74]) k.put(rod([s * (1.2 - 0.54 * t), -1.48 + 0.93 * t, -0.42], [s * (1.2 - 0.54 * t), -1.48 + 0.93 * t, -0.12], 0.02), STEEL, 'metal');
        // wheels: they fold backwards into the float
        const main = leg([x, -1.86, 0.78], 'x', -1.6);
        for (const e of [-1, 1]) {
          k.put(rod([e * 0.07, 0, 0], [e * 0.07, -0.5, 0], 0.024), STEEL, 'metal', main);
          wheel(k, main, e * 0.15, -0.79, 0, 0.27, 0.13);
        }
        const bow = leg([x, -1.75, -2.62], 'x', -1.6);
        k.put(rod([0, 0, 0], [0, -0.7, 0], 0.028), STEEL, 'metal', bow);
        wheel(k, bow, 0, -0.9, 0, 0.18, 0.13);
      }
      for (const z of [-1.55, 0.95]) k.put(rod([-1.2, -1.56, z], [1.2, -1.56, z], 0.045, 1.8), alu, 'metal');
      for (const s of [-1, 1]) k.put(rod([s * 1.15, -1.5, -1.5], [-s * 1.15, -1.5, 0.9], 0.008), STEEL, 'metal');
      aerial(k, 0.3, 1.04, 0.36);
      aerial(k, 1.75, 0.92, 0.24);
      k.put(rod([-5.8, 1.08, -0.5], [-5.8, 1.02, -0.9], 0.013), STEEL, 'metal');
      panel(k, -0.82, 0.5, 0.52);
      person(k, [-0.3, 0.56, -0.22], 'spidi');
      k.put([new THREE.BoxGeometry(0.42, 0.62, 0.08).translate(0.3, 0.14, 0), new THREE.BoxGeometry(1.1, 0.42, 0.42).translate(0, -0.32, 0.75)], '#3a3d42', 'matt');
    },
  },
  // after the three-view drawing of the PC-6
  porter: {
    shell: {
      ends: [0.04, 0.03], frame: '#2c2f34', inside: '#565a60',
      body: [
        S(-3.52, 0.25, 0.0, -0.5, { n: 2.2 }), S(-3.42, 0.28, 0.03, -0.55, { n: 2.3 }), S(-2.82, 0.37, 0.14, -0.72, { n: 2.8 }), S(-1.42, 0.6, 0.29, -0.81, { n: 4.2 }), S(-1, 0.62, 0.35, -0.82, { n: 4.5, nb: 5 }), S(-0.76, 0.62, 0.62, -0.82, { n: 4, nb: 5, mid: 0.6, roof: 0.86 }), S(-0.46, 0.62, 0.84, -0.82, { n: 5.5, mid: 0.6, roof: 0.92 }),
        S(1.46, 0.62, 0.8, -0.82, { n: 6, mid: 0.6, roof: 0.95 }), S(2.17, 0.6, 0.7, -0.81, { n: 5, mid: 0.6, roof: 0.92 }), S(4, 0.37, 0.53, -0.55, { n: 4.2, mid: 0.6, roof: 0.85 }), S(6.36, 0.09, 0.33, -0.2, { n: 3 }),
      ],
      glass: [
        { pts: [[-1.05, 0.33], [-1.05, 1.2], [-0.52, 1.2], [-0.5, 0.78], [-0.42, 0.72], [-0.68, 0.56], [-0.86, 0.32]], r: 0.04 }, { pts: [[-0.72, -0.08], [-0.6, 0.47], [-0.42, 0.58], [-0.2, 0.56], [-0.28, -0.08]], r: 0.09 },
        { pts: [[0.05, 0.06], [0.05, 0.44], [0.72, 0.44], [0.72, 0.06]], r: 0.15 }, { pts: [[0.83, 0.06], [0.83, 0.44], [1.54, 0.44], [1.54, 0.06]], r: 0.15 }, { pts: [[1.72, 0.14], [1.72, 0.44], [2.02, 0.44], [2.02, 0.14]], r: 0.15 },
      ],
      paint(b) {
        b.all('#f3f3ef');
        // red belly rising towards the tail, thin line above
        b.band('#cf1a28', [[-2.2, -0.9], [-1.4, -0.52], [0.2, -0.42], [2.5, -0.3], [6.6, 0.12]], [[-2.2, -1], [0, -1], [3, -1], [6.6, -1]]);
        b.band('#cf1a28', [[-3.2, -0.2], [-1, -0.24], [1.6, -0.18], [6.6, 0.24]], [[-3.2, -0.24], [-1, -0.33], [1.6, -0.27], [6.6, 0.17]]);
        b.text('Felix', -2.62, -0.13, 0.22, '#a3162a', 'italic bold', 'Georgia, serif');
        b.joints([-2.8, -1.42, -0.98, 2.17, 3.1, 4, 4.9, 5.5], [-0.62]);
        b.lid([[-2.75, 0.1], [-1.5, 0.22], [-1.5, -0.5], [-2.75, -0.45]]);
        b.lid([[0, 0.52], [0.76, 0.52], [0.76, -0.6], [0, -0.6]], 0.06);
        b.lid([[0.79, 0.52], [1.6, 0.52], [1.6, -0.6], [0.79, -0.6]], 0.06);
        b.lid([[-0.8, -0.14], [-0.66, 0.54], [-0.14, 0.62], [-0.14, -0.4], [-0.6, -0.5]], 0.12);
      },
    },
    wing: {
      rows: [[0, -0.51, 1.42], [7.5, -0.51, 1.42], [7.93, -0.34, 1.42]], y: 0.84, dihedral: 0.016, thick: 0.13, round: 0.2, cut: 0.76, flap: [0.66, 4.1], aileron: [4.14, 7.55], edge: '#cf1a28',
      paint(b) {
        b.all('#f3f3ef');
        for (const s of [-1, 1]) {
          b.poly('#cf1a28', [[s * 5.4, -1], [s * 8, -1], [s * 8, 2], [s * 6.7, 2]]);
          b.poly('#cf1a28', [[s * 5, -1], [s * 5.25, -1], [s * 6.55, 2], [s * 6.3, 2]]);
          for (const x of [1.35, 2.2]) b.lid([[s * x - 0.3, 0.05], [s * x + 0.3, 0.05], [s * x + 0.3, 0.34], [s * x - 0.3, 0.34]], 0.08);
        }
        b.joints([], [-0.1, 0.42]);
      },
      under(b) {
        b.all('#cf1a28');
        for (const s of [-1, 1]) b.cross(s * 5.2, 0.42, 1.1);
        b.joints([], [-0.1, 0.42]);
      },
    },
    stab: { rows: [[0, 5.5, 6.68], [2.42, 5.5, 6.68], [2.56, 5.95, 6.68]], y: 0.3, hinge: 6.2, color: '#f3f3ef', elevator: '#cf1a28', round: 0.06 },
    fin: {
      rows: [[0.2, 5.1, 6.1, 0.08], [0.6, 3.07, 6.12, 0.1], [0.86, 4.05, 6.14, 0.11], [1.13, 5.03, 6.15, 0.12], [2.27, 5.03, 6.19, 0.11], [2.43, 5.44, 6.2, 0.09]], hinge: () => 5.66,
      paint(b) {
        b.all('#f3f3ef');
        b.band('#cf1a28', [[4.6, 0.2], [5.3, 0.95], [5.85, 1.7], [6.05, 2.5]], [[4.6, -1], [6.3, -1], [6.4, 1], [6.4, 2.5]]);
        b.band('#cf1a28', [[4.9, 0.9], [5.3, 1.35], [5.65, 1.95], [5.85, 2.5]], [[4.95, 0.78], [5.36, 1.27], [5.72, 1.9], [5.93, 2.5]]);
        b.cross(5.9, 0.95, 0.36);
        b.text('V-622', 5.1, 2, 0.13, '#15171c');
      },
    },
    prop: { z: -3.66, y: -0.26, r: 1.27, blades: 3, spinner: [0.25, 0.44], color: '#cf1a28', chord: 0.2 },
    lamp: [7.93, 0.97, 0.2], beacon: [0, 2.47, 5.9],
    parts({ k }) {
      const white = '#f3f3ef';
      for (const s of [-1, 1]) {
        // exhausts, intake below, wing struts
        k.put(rod([s * 0.2, -0.24, -3.2], [s * 0.44, -0.2, -2.98], 0.075, 1.2), '#51473f', 'metal');
        k.put(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 12).rotateZ(Math.PI / 2 - 0.5).translate(s * 0.443, -0.2, -2.975), '#0c0d0f', 'matt');
        k.put(rod([s * 0.6, -0.72, 0.02], [s * 3.5, 0.82, 0], 0.045, 2.2), white);
        k.put(rod([s * 3.42, 0.76, 0], [s * 3.62, 0.86, 0], 0.07, 2.4), white);
        // oleo legs with the big tyres
        k.put([rod([s * 1.45, -1.36, -0.85], [s * 0.6, 0.02, -0.9], 0.042), rod([s * 1.45, -1.38, -0.83], [s * 0.45, -0.8, 0], 0.035, 1.5), rod([s * 1.45, -1.38, -0.85], [s * 0.3, -0.8, -0.85], 0.03, 1.5)], white);
        k.put(rod([s * 1.06, -0.73, -0.87], [s * 0.72, -0.17, -0.9], 0.06), STEEL, 'metal');
        wheel(k, undefined, s * 1.5, -1.75, -0.85, 0.36, 0.24, '#d9dbd8', 'gloss');
        // brackets of flaps and ailerons
        for (const x of [1.1, 2.5, 3.9, 5.6, 7.2]) k.put(pod([S(0.5, 0.014, 0.76, 0.68), S(0.9, 0.022, 0.77, 0.62), S(1.1, 0.012, 0.76, 0.68)]).translate(s * x, x * 0.016, 0), white);
        k.put(new THREE.BoxGeometry(0.3, 0.025, 0.24).translate(s * 0.78, -0.95, 0.35), RUBBER, 'matt');
      }
      k.put(new THREE.SphereGeometry(1, 14, 8).scale(0.17, 0.075, 0.04).translate(0, -0.47, -3.52), BLACK, 'matt');
      k.put(rod([-6.4, 0.86, -0.4], [-6.4, 0.8, -0.8], 0.014), STEEL, 'metal');
      aerial(k, 1.9, 0.72, 0.26);
      aerial(k, 2.9, 0.6, 0.2);
      tailWheel(k, -0.51, 6.55, 0.16, [0, -0.12, 6.28]);
      panel(k, -0.78, 0.32, 0.54);
      person(k, [-0.3, 0.44, -0.26], 'spidi');
      k.put([new THREE.BoxGeometry(0.42, 0.62, 0.08).translate(0.3, 0.02, -0.06), new THREE.BoxGeometry(1.15, 0.4, 0.4).translate(0, -0.45, 0.9)], '#3a3d42', 'matt');
    },
  },

  // two-seat unlimited aerobatic aircraft: symmetric tapered wing, ailerons over the whole span
  aerobat: {
    shell: {
      ends: [0.12, 0.03], frame: '#1a2230', inside: '#3a3d44',
      body: [
        S(-1.98, 0.34, 0.13, -0.38, { n: 2.2 }), S(-1.78, 0.42, 0.21, -0.49, { n: 2.3 }), S(-1.3, 0.465, 0.28, -0.56), S(-0.76, 0.46, 0.33, -0.58, { n: 2.5 }), S(-0.3, 0.45, 0.64, -0.58, { n: 2.1, nb: 2.7, mid: 0.52, roof: 0.72 }), S(0.35, 0.43, 0.82, -0.56, { n: 2.1, nb: 2.7, mid: 0.5, roof: 0.7 }),
        S(1.1, 0.38, 0.74, -0.5, { n: 2.1, nb: 2.6, mid: 0.52, roof: 0.68 }), S(1.8, 0.31, 0.49, -0.43, { n: 2.2, mid: 0.55, roof: 0.85 }), S(2.7, 0.2, 0.35, -0.31, { n: 2.2 }), S(4, 0.05, 0.22, -0.08, { n: 2.2 }),
      ],
      glass: [{ pts: [[-0.8, 0.31], [-0.8, 1.1], [-0.33, 1.1], [-0.38, 0.35]], r: 0.04 }, { pts: [[-0.31, 0.35], [-0.26, 1.1], [1.86, 1.1], [1.72, 0.44], [1.3, 0.37]], r: 0.07 }],
      paint(b) {
        b.all('#ffd21f');
        b.band('#123a6b', [[-2.2, -0.12], [-0.8, -0.16], [1, -0.12], [2.6, 0.08], [4.2, 0.3]], [[-2.2, -1], [0, -1], [4.2, -1]]);
        b.band('#ff3b3b', [[-2.2, 0.0], [-0.8, -0.05], [1, -0.02], [2.6, 0.16], [4.2, 0.36]], [[-2.2, -0.12], [-0.8, -0.16], [1, -0.12], [2.6, 0.08], [4.2, 0.3]]);
        b.text('SPIDI', 1.5, -0.2, 0.2, '#ffffff', 'italic 900');
        b.joints([-1.3, -0.78, 2, 2.9], [0.02]);
        b.lid([[-1.24, 0.18], [-0.84, 0.22], [-0.84, -0.4], [-1.24, -0.38]]);
        b.lid([[2.1, 0.12], [2.75, 0.1], [2.75, -0.16], [2.1, -0.24]]);
      },
    },
    wing: {
      rows: [[0, -1.06, 0.72], [0.4, -1.05, 0.7], [3.72, -0.72, 0.1], [3.8, -0.68, 0.1]], y: -0.27, from: 0.36, dihedral: 0.005, thick: 0.145, round: 0.07, cut: 0.74, aileron: [0.62, 3.62], edge: '#ffd21f',
      paint(b) {
        b.all('#ffd21f');
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2, d = Math.PI / 26;
          b.poly('#ff3b3b', [[0, 0.9], [Math.cos(a) * 3, 0.9 + Math.sin(a) * 3], [Math.cos(a + d) * 3, 0.9 + Math.sin(a + d) * 3]]);
        }
        for (const s of [-1, 1]) {
          b.poly('#123a6b', [[s * 2.75, -2], [s * 4, -2], [s * 4, 2], [s * 2.45, 2]]);
          b.poly('#ffffff', [[s * 2.62, -2], [s * 2.75, -2], [s * 2.45, 2], [s * 2.32, 2]]);
        }
        b.joints([], [-0.62, 0.1]);
      },
      under(b) {
        b.all('#ffd21f');
        for (let x = -3.6; x < 3.8; x += 0.8) b.poly('#123a6b', [[x, -2], [x + 0.4, -2], [x + 0.4, 2], [x, 2]]);
      },
    },
    stab: { rows: [[0, 3.02, 4.02], [1.24, 3.24, 3.92], [1.32, 3.3, 3.9]], y: 0.16, hinge: 3.52, color: '#ffd21f', elevator: '#123a6b', round: 0.05 },
    fin: {
      rows: [[-0.12, 3.7, 4.12, 0.05], [0.16, 3.68, 4.24, 0.07], [0.24, 2.7, 4.26, 0.08], [0.42, 3.05, 4.27, 0.1], [1.42, 3.5, 4.08, 0.06]], hinge: (y) => 3.74 + y * 0.03,
      paint(b) {
        b.all('#123a6b');
        b.poly('#ff3b3b', [[2.6, 0.1], [4.6, 0.62], [4.6, 0.84], [2.6, 0.32]]);
        b.cross(3.86, 1.05, 0.3);
      },
    },
    prop: { z: -2.2, y: -0.12, r: 0.98, blades: 3, spinner: [0.2, 0.42], color: '#ff3b3b', chord: 0.17 },
    lamp: [3.8, -0.24, -0.5], beacon: [0, 1.45, 3.8],
    parts({ k, swap }) {
      const main = swap('#ffd21f'), blue = swap('#123a6b');
      for (const s of [-1, 1]) {
        k.put(rod([s * 0.26, -0.5, -0.82], [s * 0.93, -0.98, -0.6], 0.05, 1.6, 0.03), main);
        wheel(k, undefined, s * 0.95, -1.15, -0.6, 0.18, 0.12);
        pant(k, s * 0.95, -1.15, -0.6, 0.2, main);
        k.put(new THREE.SphereGeometry(1, 14, 8).scale(0.105, 0.07, 0.03).translate(s * 0.21, -0.1, -2.075), BLACK, 'matt');
        // spades of the ailerons, sighting device on the left tip
        k.put(rod([s * 2, -0.34, 0.12], [s * 2, -0.52, -0.02], 0.012), STEEL, 'metal');
        k.put(new THREE.BoxGeometry(0.3, 0.012, 0.18).rotateX(0.12).translate(s * 2, -0.53, -0.06), blue);
        k.put(rod([s * 0.12, -0.56, -1.4], [s * 0.12, -0.66, -1.2], 0.035), '#5b5148', 'metal');
      }
      k.put([rod([-3.82, -0.25, -0.3], [-4.05, 0.05, -0.3], 0.008), rod([-3.82, -0.25, -0.3], [-4.05, -0.55, -0.3], 0.008), rod([-4.05, 0.05, -0.3], [-4.05, -0.55, -0.3], 0.008), rod([-4.05, -0.25, -0.62], [-4.05, -0.25, 0.02], 0.008)], STEEL, 'metal');
      tailWheel(k, -0.3, 4, 0.075, [0, -0.06, 3.75]);
      panel(k, -0.42, 0.3, 0.32);
      panel(k, 0.46, 0.34, 0.3);
      k.put(new THREE.BoxGeometry(0.4, 0.6, 0.06).rotateX(0.2).translate(0, 0.05, 0.34), '#2f3238', 'matt');
      person(k, [0, 0.56, 1], 'helmet', undefined, '#2f3238', '#a3202a');
    },
  },

  // after photos of the Edge 540: turtle deck behind a tiny canopy, square tail
  racer: {
    shell: {
      ends: [0.12, 0.03], frame: '#0c0f14', inside: '#2c3036',
      body: [
        S(-1.98, 0.31, 0.12, -0.36, { n: 2.2 }), S(-1.78, 0.39, 0.18, -0.46, { n: 2.3 }), S(-1.25, 0.42, 0.24, -0.52), S(-0.36, 0.4, 0.3, -0.53, { n: 2.4 }), S(0, 0.38, 0.47, -0.52, { n: 2.1, nb: 2.6, mid: 0.52, roof: 0.8 }), S(0.36, 0.36, 0.56, -0.5, { n: 2.1, nb: 2.6, mid: 0.52, roof: 0.76 }),
        S(0.9, 0.32, 0.53, -0.43, { n: 2.1, nb: 2.6, mid: 0.5, roof: 0.72 }), S(2.2, 0.18, 0.31, -0.25, { n: 2.1, mid: 0.5, roof: 0.8 }), S(3.25, 0.05, 0.13, -0.09, { n: 2.2 }),
      ],
      glass: [{ pts: [[-0.4, 0.27], [-0.4, 0.9], [0.62, 0.9], [0.56, 0.42], [0.34, 0.2], [0.05, 0.14], [-0.2, 0.18]], r: 0.08 }],
      paint(b) {
        b.all('#12161f');
        b.band('#ff7a1a', [[-2.2, 0.02], [-0.8, -0.1], [0.8, -0.1], [3.4, 0.09]], [[-2.2, -0.24], [-0.8, -0.34], [0.8, -0.32], [3.4, -0.05]]);
        b.band('#25d0c8', [[-2.2, 0.08], [-0.8, -0.04], [0.8, -0.04], [3.4, 0.13]], [[-2.2, 0.05], [-0.8, -0.075], [0.8, -0.075], [3.4, 0.11]]);
        b.text('SPIDI', 0.95, -0.26, 0.17, '#ffffff', 'italic 900');
        b.joints([-1.25, -0.6, 1.6, 2.2], [0.03]);
        b.lid([[-1.2, 0.16], [-0.66, 0.2], [-0.66, -0.4], [-1.2, -0.4]]);
      },
    },
    wing: {
      rows: [[0, -1.02, 0.4], [0.36, -1.01, 0.38], [3.42, -0.74, 0.12], [3.5, -0.7, 0.12]], y: -0.12, from: 0.32, dihedral: 0, thick: 0.14, round: 0.06, cut: 0.73, aileron: [0.56, 3.34], edge: '#12161f',
      paint(b) {
        b.all('#12161f');
        for (const s of [-1, 1]) {
          b.poly('#ff7a1a', [[s * 2.2, -2], [s * 4, -2], [s * 4, 2], [s * 1.7, 2]]);
          b.poly('#25d0c8', [[s * 2, -2], [s * 2.09, -2], [s * 1.59, 2], [s * 1.5, 2]]);
        }
        b.text('7', 2.6, 0.02, 0.5, '#ffffff', 'italic 900');
        b.joints([], [-0.6, 0]);
      },
      under(b) {
        b.all('#ff7a1a');
        for (const s of [-1, 1]) b.poly('#12161f', [[s * 2.6, -2], [s * 3.1, -2], [s * 2.8, 2], [s * 2.3, 2]]);
      },
    },
    stab: { rows: [[0, 2.42, 3.12], [1.14, 2.6, 3.06], [1.2, 2.64, 3.05]], y: 0.05, hinge: 2.8, color: '#12161f', elevator: '#ff7a1a', round: 0.04 },
    fin: {
      rows: [[-0.12, 3.08, 3.58, 0.05], [0.12, 3.06, 3.62, 0.06], [0.18, 2.3, 3.63, 0.07], [0.36, 2.52, 3.62, 0.08], [1.18, 2.92, 3.42, 0.05]], hinge: (y) => 3.12 + y * 0.02,
      paint(b) {
        b.all('#ff7a1a');
        b.poly('#12161f', [[2, -0.3], [4, 0.2], [4, 0.42], [2, -0.02]]);
        b.poly('#25d0c8', [[2, 0.02], [4, 0.46], [4, 0.5], [2, 0.07]]);
        b.text('7', 3.02, 0.62, 0.32, '#ffffff', 'italic 900');
      },
    },
    prop: { z: -2.2, y: -0.12, r: 0.95, blades: 3, spinner: [0.2, 0.46], color: '#12161f', chord: 0.18 },
    lamp: [3.5, -0.1, -0.5], beacon: [0, 1.2, 3.15],
    parts({ k }) {
      for (const s of [-1, 1]) {
        k.put(rod([s * 0.24, -0.48, -0.86], [s * 0.93, -0.98, -0.6], 0.045, 1.7, 0.026), '#aab0b7', 'metal');
        wheel(k, undefined, s * 0.95, -1.15, -0.6, 0.17, 0.11);
        pant(k, s * 0.95, -1.15, -0.6, 0.19, '#12161f', 3.1);
        k.put(new THREE.SphereGeometry(1, 14, 8).scale(0.1, 0.06, 0.03).translate(s * 0.2, -0.1, -2.075), '#050608', 'matt');
        k.put([rod([0, 0.86, 2.95], [s * 0.8, 0.07, 2.76], 0.006), rod([0, 0.86, 3.08], [s * 0.8, 0.07, 2.9], 0.006), rod([0, -0.1, 2.7], [s * 0.8, 0.03, 2.8], 0.012, 2)], STEEL, 'metal');
        // small plates at the wing tips
        blade(k, planform([[-0.09, -0.72, 0.16], [0.22, -0.4, 0.14]], { thick: 0.05, round: 0.04 }), '#25d0c8', M(s * 3.51, -0.12, 0, Math.PI / 2 - s * 0.12));
        k.put(rod([s * 0.13, -0.5, -1.45], [s * 0.13, -0.62, -1.25], 0.035), '#5b5148', 'metal');
      }
      tailWheel(k, -0.33, 3.55, 0.07, [0, -0.09, 3.2]);
      panel(k, -0.16, 0.27, 0.24);
      person(k, [0, 0.35, 0.36], 'helmet', undefined, '#24272c', '#20242c', 0.45);
    },
  },

  // after photos of the PC-21 of the Swiss Air Force: red with a white line
  pc21: {
    shell: {
      ends: [0.05, 0.03], frame: '#7c0b14', inside: '#33373d',
      body: [
        S(-4.32, 0.25, 0.33, -0.2, { n: 2.1 }), S(-4.1, 0.29, 0.38, -0.33, { n: 2.2 }), S(-3.2, 0.38, 0.47, -0.55), S(-2, 0.45, 0.57, -0.68, { n: 2.6 }), S(-1.46, 0.47, 0.62, -0.71, { n: 2.7 }), S(-0.7, 0.47, 1.16, -0.73, { n: 2.05, nb: 3, mid: 0.52, roof: 0.62 }), S(0.35, 0.46, 1.4, -0.74, { n: 2.05, nb: 3, mid: 0.5, roof: 0.6 }),
        S(1.45, 0.42, 1.24, -0.7, { n: 2.05, nb: 3, mid: 0.52, roof: 0.6 }), S(2.35, 0.35, 0.9, -0.58, { n: 2.2, nb: 2.7, mid: 0.55, roof: 0.72 }), S(3.5, 0.25, 0.72, -0.34, { n: 2.2, mid: 0.5, roof: 0.8 }), S(5.2, 0.13, 0.6, 0.02, { n: 2.2 }), S(6.2, 0.05, 0.52, 0.18, { n: 2.2 }),
      ],
      glass: [
        { pts: [[-1.52, 0.6], [-1.52, 1.8], [-0.68, 1.8], [-0.76, 0.66]], r: 0.05 }, { pts: [[-0.68, 0.67], [-0.6, 1.8], [0.68, 1.8], [0.68, 0.72]], r: 0.06 }, { pts: [[0.76, 0.72], [0.76, 1.8], [2.34, 1.8], [2.06, 0.84]], r: 0.09 },
      ],
      paint(b) {
        b.all('#d3101c');
        b.band('#ffffff', [[-4.2, -0.02], [-2, 0.04], [0.6, 0.26], [2.6, 0.5], [6.3, 0.56]], [[-3.2, -0.08], [-1.8, -0.12], [0.6, 0.08], [2.6, 0.38], [6.3, 0.5]]);
        b.text('PC-21', 3.2, 0.14, 0.16, '#ffffff');
        b.joints([-3.2, -2, -1.5, 2.4, 3.4, 4.4, 5.3], [-0.42]);
        b.lid([[-3.1, 0.36], [-2.06, 0.44], [-2.06, -0.5], [-3.1, -0.38]]);
        for (const z of [-0.95, 1]) b.line('#ffffff', 0.012, [[z, 0.54], [z + 0.12, 0.54], [z + 0.06, 0.44]], true);
        for (let i = 0; i < 5; i++) b.line('#2a0507', 0.014, [[4.02, 0.32 - i * 0.05], [4.3, 0.32 - i * 0.05]]);
      },
    },
    wing: {
      rows: [[0, -1.36, 1.02], [0.5, -1.3, 1.02], [4.42, -0.38, 0.72], [4.56, -0.2, 0.7]], y: -0.5, from: 0.36, dihedral: 0.085, thick: 0.14, round: 0.1, cut: 0.75, flap: [0.62, 2.45], aileron: [2.5, 4.28], edge: '#d3101c',
      paint(b) {
        b.all('#d3101c');
        for (const s of [-1, 1]) {
          b.band('#ffffff', [[s * 2.2, -1.6], [s * 3, -0.6], [s * 3.9, 0.1], [s * 4.7, 0.4]], [[s * 1.9, -1.6], [s * 2.8, -0.52], [s * 3.8, 0.24], [s * 4.7, 0.5]]);
          b.poly(BLACK, [[s * 0.5, -0.9], [s * 0.78, -0.86], [s * 0.78, 0.5], [s * 0.5, 0.5]], 0.05);
          b.roundel(s * 3.3, 0.3, 0.24);
        }
        b.joints([], [-0.7, 0.25]);
      },
      under(b) {
        b.all('#d3101c');
        for (const s of [-1, 1]) {
          b.band('#ffffff', [[s * 2.2, -1.6], [s * 3, -0.6], [s * 3.9, 0.1], [s * 4.7, 0.4]], [[s * 1.9, -1.6], [s * 2.8, -0.52], [s * 3.8, 0.24], [s * 4.7, 0.5]]);
          b.lid([[s * 0.45, 0.35], [s * 1.4, 0.45], [s * 1.4, 0.75], [s * 0.45, 0.85]]);
        }
      },
    },
    stab: { rows: [[0, 4.72, 6.04], [1.78, 5.2, 5.94], [1.88, 5.28, 5.92]], y: 0.42, hinge: 5.62, color: '#d3101c', round: 0.08 },
    fin: {
      rows: [[0.16, 6, 6.5, 0.06], [0.52, 5.98, 6.55, 0.09], [0.6, 3.1, 6.56, 0.12], [0.8, 4.15, 6.56, 0.13], [1, 4.86, 6.56, 0.14], [2.3, 5.72, 6.46, 0.09], [2.38, 5.84, 6.45, 0.06]], hinge: () => 6.04,
      paint(b) {
        b.all('#d3101c');
        b.cross(5.86, 1.86, 0.34);
      },
    },
    prop: { z: -4.48, y: 0.07, r: 1.19, blades: 5, spinner: [0.25, 0.46], color: '#d3101c', chord: 0.22 },
    lamp: [4.56, -0.1, 0.1], beacon: [0, 2.42, 6.1],
    parts({ k, leg }) {
      const red = '#d3101c';
      for (const s of [-1, 1]) {
        k.put(rod([s * 0.22, 0.12, -4.05], [s * 0.46, 0.14, -3.72], 0.085, 1.3), '#8b8178', 'metal');
        k.put(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 12).rotateZ(Math.PI / 2 - 0.6).translate(s * 0.464, 0.14, -3.715), '#0c0d0f', 'matt');
        const g = leg([s * 1.35, -0.42, 0.6], 'z', -s * 1.5);
        k.put(rod([0, 0, 0], [0, -0.82, 0], 0.045), '#e8e9ea', 'gloss', g);
        k.put(rod([0, -0.34, 0.05], [0, -0.75, 0.13], 0.02), STEEL, 'metal', g);
        k.put(new THREE.BoxGeometry(0.02, 0.62, 0.42).translate(s * 0.1, -0.34, 0), red, 'gloss', g);
        wheel(k, g, 0, -1.08, 0, 0.25, 0.17);
        blade(k, planform([[0, 3.6, 4.9], [0.32, 4.3, 5]], { thick: 0.03, round: 0.03 }), red, M(s * 0.08, -0.12, 0, -Math.PI / 2 + s * 0.5));
        k.put(rod([s * 4.2, -0.13, -0.38], [s * 4.2, -0.13, -0.75], 0.012), STEEL, 'metal');
      }
      const n = leg([0, -0.5, -2.3], 'x', -1.55);
      k.put(rod([0, 0, 0], [0, -0.78, 0], 0.04), '#e8e9ea', 'gloss', n);
      for (const s of [-1, 1]) k.put(new THREE.BoxGeometry(0.015, 0.42, 0.62).translate(s * 0.17, -0.16, 0.12), red, 'gloss', n);
      wheel(k, n, 0, -1, 0, 0.2, 0.13);
      k.put(new THREE.SphereGeometry(1, 12, 8).scale(0.17, 0.07, 0.03).translate(0, -0.13, -4.36), BLACK, 'matt');
      aerial(k, 2.9, 0.78, 0.24, red);
      panel(k, -0.72, 0.68, 0.36);
      panel(k, 0.72, 0.82, 0.34);
      person(k, [0, 0.95, 0.02], 'helmet');
      person(k, [0, 1.08, 1.32], 'helmet');
    },
  },

  // after the drawing of a Discus: T-tail, laminar wing with a leading edge bent back
  glider: {
    shell: {
      ends: [0.03, 0.02], frame: '#c9ccd0', inside: '#8d9095', shine: 0.8, roughness: 0.32,
      body: [
        S(-2.16, 0.05, -0.27, -0.37, { n: 2 }), S(-1.95, 0.15, -0.14, -0.47, { n: 2 }), S(-1.6, 0.235, 0.0, -0.55, { n: 2 }), S(-1.15, 0.29, 0.13, -0.58, { n: 2 }), S(-0.6, 0.31, 0.22, -0.57, { n: 2 }), S(0.1, 0.28, 0.21, -0.5, { n: 2 }), S(0.92, 0.18, 0.07, -0.42, { n: 2 }), S(1.7, 0.115, -0.06, -0.39, { n: 2 }), S(3.2, 0.075, -0.17, -0.37, { n: 2 }), S(4, 0.05, -0.2, -0.36, { n: 2 }),
      ],
      glass: [{ pts: [[-1.8, -0.06], [-1.8, 0.5], [-0.26, 0.5], [-0.27, 0.12], [-0.42, -0.14], [-1.5, -0.2]], r: 0.09 }],
      paint(b) {
        b.all('#fbfbf7');
        b.band('#ff3b3b', [[-2.3, -0.1], [-1.98, -0.1], [-1.9, -0.6]], [[-2.3, -0.7], [-1.95, -0.7]]);
        b.band('#1b3f86', [[-1.7, -0.33], [0.2, -0.3], [2, -0.24], [4.2, -0.24]], [[-1.7, -0.35], [0.2, -0.33], [2, -0.26], [4.2, -0.26]]);
        b.text('SPIDI', 0.75, -0.17, 0.14, '#1b3f86', 'italic bold');
        b.joints([0.62], [], 0.6);
      },
    },
    wing: {
      rows: [[0, -0.42, 0.52], [3.4, -0.36, 0.44], [6, -0.18, 0.36], [7.1, 0.02, 0.33], [7.45, 0.12, 0.33]], y: 0.03, from: 0.2, dihedral: 0.068, thick: 0.15, round: 0.1, cut: 0.8, aileron: [3.7, 7.1], edge: '#fbfbf7', ribs: 0,
      paint(b) {
        b.all('#fbfbf7');
        for (const s of [-1, 1]) b.poly('#ff3b3b', [[s * 6.75, -1], [s * 7.6, -1], [s * 7.6, 1], [s * 6.6, 1]]);
      },
    },
    stab: { rows: [[0, 3.72, 4.26], [0.9, 3.8, 4.22], [1.15, 3.9, 4.2]], y: 0.86, hinge: 4.09, color: '#ffffff', round: 0.12 },
    fin: {
      rows: [[-0.34, 3.55, 4.34, 0.08], [-0.16, 3.36, 4.35, 0.1], [0.84, 3.76, 4.4, 0.08], [0.9, 3.8, 4.4, 0.07]], hinge: (y) => 4.02 + y * 0.12,
      paint(b) {
        b.all('#fbfbf7');
        b.poly('#ff3b3b', [[3, 0.42], [5, 0.62], [5, 0.9], [3, 0.72]]);
        b.cross(3.9, 0.28, 0.2, '#ff3b3b');
      },
    },
    lamp: [7.45, 0.54, 0.2], beacon: [0, 0.96, 4],
    parts({ k, swap }) {
      const white = swap('#ffffff'), red = swap('#ff3b3b');
      wheel(k, undefined, 0, -0.8, -0.3, 0.2, 0.13);
      for (const s of [-1, 1]) {
        k.put(new THREE.BoxGeometry(0.012, 0.16, 0.5).rotateZ(s * 0.25).translate(s * 0.12, -0.6, -0.26), white);
        blade(k, planform([[0, 0.08, 0.34], [0.36, 0.3, 0.42]], { thick: 0.09, round: 0.05 }), red, M(s * 7.44, 0.53, 0, Math.PI / 2 - s * 0.32));
      }
      wheel(k, undefined, 0, -0.42, 4, 0.07, 0.05);
      k.put(rod([0, 0.6, 3.72], [0, 0.6, 3.42], 0.008), STEEL, 'metal');
      panel(k, -1.42, -0.12, 0.16);
      person(k, [0, 0.02, -0.72], 'spidi', undefined, '#6d7178', undefined, 1);
    },
  },
};
