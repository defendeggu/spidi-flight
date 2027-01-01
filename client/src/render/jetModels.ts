import * as THREE from 'three';
import { BLACK, FleetModel, STEEL } from './fleetModel';
import { S, fuselage, onSide, planform, rod, smoothStations, turnedBody, type Rib, type Station } from '../kit/loft';
import { pod, wheel } from './looks';
import { M, blade, glazing, person, type Brush, type Pt } from './skin';
import { buildFin, buildStab, buildWing } from './wings';

/** F-5E Tiger, F-35A and An-225, after three-view drawings and photos. Body axes as in the physics: x right, y up, nose at −z. */
export class JetModel extends FleetModel {
  protected override build() {
    if (this.spec.id === 'tiger') this.tiger();
    else if (this.spec.id === 'f35') this.lightning();
    else this.mriya();
  }

  /** All-moving half of a tailplane that turns about z. */
  private stab(ribs: Rib[], s: number, y: number, z: number, color: string) {
    const g = new THREE.Group();
    blade(this.kit, onSide(ribs.map((r) => ({ ...r, le: r.le - z })), s), color, undefined, 'gloss', g);
    g.position.set(0, y, z);
    this.root.add(g);
    this.stabs.push(g);
  }
  /** Nozzle of overlapping petals from [radius, z]; dark inside. */
  private nozzle(x: number, y: number, pts: Pt[], petals: number, color = '#4b4a48') {
    const [r0, z0] = pts[0], [r1, z1] = pts[pts.length - 1];
    this.put(turnedBody(pts, 28).translate(x, y, 0), color, 'metal');
    this.put(turnedBody([[r1 * 0.95, z1 - 0.01], [r0 * 0.88, z0 + (z1 - z0) * 0.3], [r0 * 0.7, z0], [0.01, z0 - 0.02]], 24).translate(x, y, 0), '#1b1a19', 'matt');
    const at = (r: number, z: number, i: number): [number, number, number] => [x + Math.cos((i / petals) * Math.PI * 2) * r, y + Math.sin((i / petals) * Math.PI * 2) * r, z], [r2, z2] = pts[pts.length - 2];
    for (let i = 0; i < petals; i++) this.put(rod(at(r2 + 0.004, z2, i), at(r1 + 0.004, z1, i), r0 * 0.028), '#2c2b2a', 'matt');
  }
  /** Ejection seat with pilot, panel and head-up display. */
  private office(head: [number, number, number], wide: number, hud: boolean) {
    const [, y, z] = head;
    this.put(new THREE.BoxGeometry(wide, 0.28, 0.3).translate(0, y - 0.42, z - 0.92), '#1b1d20', 'matt');
    if (hud) this.put(new THREE.BoxGeometry(0.15, 0.17, 0.02).rotateX(-0.4).translate(0, y - 0.2, z - 0.86), '#6d8a80', 'gloss');
    person(this.kit, head, 'helmet', undefined, '#2a2c2f');
    this.put(new THREE.BoxGeometry(0.34, 0.46, 0.18).translate(0, y - 0.12, z + 0.32), '#26282b', 'matt');
  }

  // ---------- F-5E in the colours of the Patrouille Suisse
  private tiger() {
    const red = '#d3101c', white = '#f4f5f4', steel = '#7d8287', { kit, root } = this;
    kit.shell({
      ends: [0.03, 0.02], frame: '#c9cccd', inside: '#33373c', glaze: glazing(0x1d262c, 0.34),
      body: [
        S(-8.2, 0.035, -0.42, -0.49, { n: 2 }), S(-7.6, 0.17, -0.3, -0.58, { n: 2 }), S(-7.05, 0.29, -0.18, -0.64, { n: 2.05 }), S(-5.8, 0.42, 0.06, -0.67, { n: 2.1 }), S(-4.75, 0.48, 0.26, -0.68, { n: 2.2, nb: 2.7 }), S(-4.5, 0.485, 0.33, -0.68, { n: 2.1, nb: 2.8, mid: 0.52, roof: 0.92 }), S(-3.75, 0.49, 0.76, -0.68, { n: 2, nb: 3, mid: 0.48, roof: 0.72 }), S(-2.95, 0.49, 0.87, -0.68, { n: 2, nb: 3, mid: 0.46, roof: 0.68 }),
        S(-2.1, 0.5, 0.83, -0.67, { n: 2, nb: 3, mid: 0.46, roof: 0.66 }), S(-0.8, 0.56, 0.73, -0.65, { n: 2.1, nb: 3, mid: 0.47, roof: 0.62 }), S(0.6, 0.72, 0.61, -0.6, { n: 2.2, nb: 3, mid: 0.48, roof: 0.62 }), S(2, 0.79, 0.49, -0.52, { n: 2.4, nb: 2.8, mid: 0.48, roof: 0.7 }), S(3.4, 0.74, 0.37, -0.41, { n: 2.6, mid: 0.48, roof: 0.8 }), S(4.5, 0.61, 0.29, -0.32, { n: 2.8 }), S(5.25, 0.53, 0.25, -0.27, { n: 3 }),
      ],
      glass: [{ pts: [[-4.52, 0.31], [-4.52, 1.1], [-3.76, 1.1], [-3.76, 0.35]], r: 0.05 }, { pts: [[-3.68, 0.35], [-3.68, 1.1], [-2.62, 1.1], [-2.74, 0.44]], r: 0.07 }],
      paint: (b) => {
        b.all(white);
        // red from below, over it a white and a red stripe that run up into the fin
        b.band(red, [[-7.35, -0.5], [-6.3, -0.26], [-5, -0.06], [-3, 0.05], [0, 0.07], [2.5, 0.08], [4.35, 0.15]], [[-7.35, -0.6], [-5, -1], [4.35, -1]]);
        b.band(red, [[-6.9, -0.27], [-5.6, -0.03], [-4.2, 0.15], [-2, 0.25], [0.6, 0.27], [2.4, 0.33], [3.2, 0.42]], [[-6.9, -0.28], [-5.6, -0.08], [-4.2, 0.07], [-2, 0.14], [0.6, 0.15], [2.4, 0.18], [3.2, 0.25]]);
        b.poly(red, [[3, 0.6], [4.35, 0.6], [4.35, 0.1], [3, 0.1]]);
        b.band(white, [[1.5, 0.17], [2.8, 0.22], [3.7, 0.4]], [[1.5, 0.08], [2.8, 0.1], [4.1, 0.4]]);
        // bare metal round the engines
        b.poly(steel, [[4.35, 1], [6, 1], [6, -1], [4.35, -1]]);
        b.poly('#2b2d30', [[-4.72, 1], [-4.5, 1], [-4.5, 0.33], [-4.72, 0.2]]);
        b.text('patrouille suisse', -1.75, 0.42, 0.11, red, 'italic bold');
        b.cross(-5.45, -0.3, 0.2);
        b.lid([[-6.7, -0.2], [-5.7, -0.05], [-5.7, -0.42], [-6.7, -0.45]], 0.04, 1.2);
        // blow-in doors in front of the engines
        b.poly('#2b1214', [[1.95, 0.02], [2.3, 0.02], [2.3, -0.34], [1.95, -0.34]]);
        for (let i = 1; i < 6; i++) b.line('#b30d17', 0.014, [[1.95, 0.02 - i * 0.06], [2.3, 0.02 - i * 0.06]]);
        b.joints([-7.05, -5.82, -4.6, -2.2, -0.8, 1, 2.4, 3.6, 4.35, 4.9], [], 0.7);
        b.lid([[2.6, 0.02], [3, 0.02], [3, -0.18], [2.6, -0.18]], 0.03, 1.2);
      },
    });
    const light = '#e9ebea';
    ({ flaps: this.flaps, ailerons: this.ailerons } = buildWing(kit, root, {
      rows: [[0, -0.98, 2.05, 0.05], [0.9, -0.54, 2.02, 0.05], [1.4, -0.3, 1.97, 0.048], [3.95, 0.93, 1.72, 0.045], [4.02, 0.97, 1.71, 0.04]], y: -0.31, dihedral: 0, thick: 0.048, camber: 0.006, round: 0.03, from: 0.6, cut: 0.72, flap: [0.92, 2.2], aileron: [2.24, 3.15], edge: '#c8cbca',
      paint: (b) => {
        b.all(light);
        for (const s of [-1, 1]) {
          b.line('rgba(20,26,32,0.45)', 0.02, [[s * 1.4, -0.14], [s * 3.95, 1.03]]);
          b.roundel(s * 3, 1.05, 0.28);
          b.lid([[s * 1.5, 0.7], [s * 2, 0.7], [s * 2, 1.2], [s * 1.5, 1.2]], 0.04);
        }
        b.joints([], [0.6], 0.6);
      },
      // below a large white cross on red
      under: (b) => {
        b.all(red);
        b.poly(white, [[-1.75, -0.32], [1.75, -0.32], [1.75, 0.68], [-1.75, 0.68]]);
        b.joints([], [1.1], 0.6);
      },
    }, undefined, { shine: 0.5 }));
    this.hull([S(-1.45, 0.47, -0.55, -0.7, { n: 6 }), S(1.0, 0.47, -0.45, -0.68, { n: 6 }), S(1.8, 0.47, -0.4, -0.6, { n: 6 })], white, 0, [0.02, 0.02]);
    this.hull([S(-0.32, 0.9, -0.5, -0.655, { n: 7 }), S(0.68, 0.86, -0.5, -0.635, { n: 7 })], white, 0, [0.02, 0.02]);
    // root extensions in front of the wing
    const lerx = planform([[0.5, -2.35, 0.4], [0.94, -2.08, 0.4], [1.3, -1.46, 0.4], [1.4, -0.45, 0.4]], { thick: 0.018, y: -0.31, round: 0.02 });
    for (const s of [-1, 1]) {
      blade(kit, onSide(lerx, s), light);
      blade(kit, onSide(lerx.map((r) => ({ ...r, y: r.y - 0.022 })), s), red);
      // D-shaped intakes beside the cockpit
      this.hull([S(-2.62, 0.24, 0, -0.55, { n: 3, nb: 3 }), S(-2.1, 0.27, 0.04, -0.6, { n: 3, nb: 3 }), S(-0.9, 0.28, 0.03, -0.6, { n: 3 }), S(0.7, 0.2, -0.02, -0.54), S(1.9, 0.08, -0.1, -0.4)], red, s * 0.69, [0.02, 0.05]);
      this.put(fuselage(smoothStations([S(-2.665, 0.19, -0.05, -0.5, { n: 3 }), S(-2.63, 0.19, -0.05, -0.5, { n: 3 })]), [0.004, 0.004], 20).translate(s * 0.71, 0, 0), '#0e1012', 'matt');
      this.put(new THREE.BoxGeometry(0.02, 0.6, 0.5).translate(s * 0.505, -0.27, -2.75), '#b30d17');
      this.nozzle(s * 0.255, -0.02, [[0.25, 5.15], [0.262, 5.4], [0.25, 5.65], [0.225, 5.88]], 14, '#6b6863');
      this.flame(s * 0.255, -0.02, 5.8, 0.2);
      // rails at the wing tips, empty
      this.put(pod([S(-0.45, 0.02, -0.29, -0.33), S(0, 0.05, -0.26, -0.36), S(1.6, 0.05, -0.26, -0.36), S(1.78, 0.025, -0.28, -0.34)]).translate(s * 4.07, 0, 0), white);
      this.stab(planform([[0.5, 3.3, 5], [0.76, 3.47, 4.97], [2.1, 4.31, 4.89], [2.15, 4.36, 4.88]], { thick: 0.04, round: 0.03, dihedral: -0.07 }), s, -0.2, 4.4, white);
      const g = this.strut(s < 0 ? 0 : 1, -0.36, 0.28, 0, 1, 'z', -s * 1.45, 0.06);
      this.put(new THREE.BoxGeometry(0.02, 0.62, 0.42).translate(s * 0.12, -0.42, -0.02), white, 'gloss', g);
      this.put(new THREE.BoxGeometry(0.02, 0.36, 0.7).rotateZ(-s * 0.2).translate(-s * 1.12, -0.36, 0), red, 'gloss', g);
      this.put(rod([s * 0.32, -0.22, -6.4], [s * 0.38, -0.2, -6.75], 0.012), STEEL, 'metal');
    }
    this.rudders.push(buildFin(kit, root, {
      rows: [[0.28, 1.6, 5.25, 0.06], [0.5, 2.0, 5.21, 0.1], [0.63, 2.5, 5.18, 0.12], [0.9, 2.78, 5.1, 0.13], [2.4, 3.8, 4.68, 0.05], [2.47, 3.9, 4.64, 0.04]], hinge: (y) => 4.5 - (y - 0.3) * 0.05,
      paint: (b) => {
        b.all(white);
        b.band(red, [[1.6, 0.36], [2.6, 0.56], [3.5, 1.05], [4.1, 1.62], [4.6, 2.35]], [[1.6, 0.27], [2.6, 0.4], [3.5, 0.76], [4.2, 1.3], [4.75, 2.05]]);
        b.band(red, [[2.8, 0.3], [3.7, 0.56], [4.4, 0.98], [5.2, 1.62]], [[2.8, 0.1], [5.4, 0.1]]);
        b.cross(4.68, 0.72, 0.52);
        b.poly(red, [[3.72, 2.02], [3.9, 2.02], [3.9, 1.9], [3.72, 1.9]]);
      },
    }, undefined, { shine: 0.5 }));
    // pitot tube, aerials, brake parachute above the nozzles
    this.put(rod([0, -0.455, -8.2], [0, -0.455, -8.85], 0.02), '#3a3d40', 'metal');
    blade(kit, planform([[0, 0, 0.42], [0.4, 0.34, 0.5]], { thick: 0.1 }), white, M(0, 0.72, -0.9, Math.PI / 2));
    blade(kit, planform([[0, 0, 0.2], [0.16, 0.08, 0.2]], { thick: 0.1 }), red, M(0, -0.66, -5.9, -Math.PI / 2));
    this.hull([S(4.4, 0.09, 0.42, 0.2), S(5.4, 0.1, 0.36, 0.18), S(5.55, 0.08, 0.34, 0.2)], white, 0, [0.05, 0.03]);
    const nose = this.strut(2, -0.55, 0.23, 0, 1, 'x', -1.5, 0.05);
    this.put(new THREE.BoxGeometry(0.02, 0.36, 0.7).rotateZ(-0.2).translate(-0.2, -0.16, -0.3), red, 'gloss', nose);
    this.office([0, 0.52, -3.15], 0.62, true);
    this.put(new THREE.BoxGeometry(0.62, 0.2, 0.5).translate(0, 0.4, -2.5), '#2d3034', 'matt');
    this.lights(0.035, [4.12, -0.31, 0.9], [[0, 0.65, 0.2]]);
  }

  // ---------- F-35A in grey with the roundels of the Swiss Air Force
  private lightning() {
    const grey = '#6f7678', pale = '#858c8d', dark = '#5b6264', { kit, root } = this, finish = { shine: 0, roughness: 0.58 };
    // bands with saw teeth cover the joints of the skin
    const teeth = (b: Brush, z: number, lo: number, hi: number, wide = 0.1) => {
      const n = Math.round((hi - lo) / 0.16), p: Pt[] = [];
      for (let i = 0; i <= n; i++) p.push([z + (i % 2 ? 0.07 : 0), lo + ((hi - lo) * i) / n]);
      for (let i = n; i >= 0; i--) p.push([z + wide + (i % 2 ? 0.07 : 0), lo + ((hi - lo) * i) / n]);
      b.poly(pale, p);
    };
    kit.shell({
      ends: [0.04, 0.03], frame: '#4b5153', inside: '#2b2e31', roughness: 0.58, shine: 0, glaze: glazing(0x4a3716, 0.5),
      body: [
        S(-9.16, 0.03, -0.16, -0.24, { n: 1.9 }), S(-8.7, 0.23, 0.02, -0.42, { n: 1.8 }), S(-8.1, 0.43, 0.18, -0.6, { n: 1.7 }), S(-7.35, 0.6, 0.36, -0.77, { n: 1.7, mid: 0.52 }), S(-7.1, 0.65, 0.46, -0.81, { n: 1.8, mid: 0.52, roof: 0.75 }), S(-6.5, 0.76, 0.87, -0.88, { n: 1.9, mid: 0.46, roof: 0.56 }), S(-5.8, 0.88, 1.13, -0.93, { n: 1.9, mid: 0.43, roof: 0.5 }), S(-4.7, 1.0, 1.06, -0.99, { n: 1.9, nb: 2.2, mid: 0.44, roof: 0.5 }),
        S(-3, 1.1, 0.99, -1.07, { n: 1.9, nb: 2.6, mid: 0.47, roof: 0.6 }), S(0, 1.2, 0.94, -1.18, { n: 2, nb: 3, mid: 0.5, roof: 0.72 }), S(2.3, 1.1, 0.78, -1.2, { n: 2, nb: 2.8, mid: 0.52, roof: 0.8 }), S(3.5, 0.9, 0.58, -1.02, { n: 2, mid: 0.5 }), S(4.15, 0.7, 0.42, -0.9, { n: 2 }),
      ],
      glass: [{ pts: [[-7.22, 0.36], [-7.22, 1.4], [-6.62, 1.4], [-6.52, 0.42]], r: 0.06 }, { pts: [[-6.42, 0.42], [-6.52, 1.4], [-4.72, 1.4], [-4.6, 0.92], [-5.3, 0.5]], r: 0.1 }],
      paint: (b) => {
        b.all(grey);
        b.poly('#7b8182', [[-9.3, -2], [-8.05, -2], [-7.95, 2], [-9.3, 2]]);
        teeth(b, -8.05, -1.3, 1.3, 0.05);
        for (const z of [-4.35, -2.6, 0.2, 2.6]) teeth(b, z, -1.3, 1.2);
        for (const y of [0.72, -0.95]) b.line(pale, 0.07, [[-4.3, y], [2.7, y - 0.1]]);
        // opening for refuelling on the back, hatches with bevelled corners
        b.poly('#e2e4e3', [[-1.7, 1.1], [-1.5, 1.1], [-1.5, 0.86], [-1.7, 0.86]]);
        b.line(pale, 0.05, [[-6.4, -0.05], [-6.15, 0.12], [-5.6, 0.12], [-5.45, -0.1], [-5.6, -0.4], [-6.15, -0.4]], true);
        b.roundel(-7.15, -0.12, 0.17);
        b.text('F-35A', -8.0, -0.3, 0.11, '#3a4042');
        b.joints([-8.05], [], 0.6);
      },
    });
    const paint = (color: string) => (b: Brush) => {
      b.all(color);
      for (const s of [-1, 1]) {
        // pale edge all round, line of the leading edge flap
        b.line(pale, 0.12, [[s * 1.8, -1.32], [s * 5.3, 0.92], [s * 5.3, 2.3], [s * 1.9, 3.12]]);
        b.line(pale, 0.07, [[s * 1.9, -0.75], [s * 5, 1.2]]);
        b.line('rgba(20,26,32,0.4)', 0.02, [[s * 1.9, -0.85], [s * 5.05, 1.13]]);
        b.roundel(s * 4.35, 1.42, 0.27);
      }
      b.joints([], [], 0.4);
    };
    ({ flaps: this.flaps, ailerons: this.ailerons } = buildWing(kit, root, {
      rows: [[0, -2.7, 3.6, 0.05], [1.85, -1.46, 3.24, 0.05], [5.28, 0.79, 2.42, 0.042], [5.36, 0.86, 2.4, 0.035]], y: 0.02, dihedral: 0, thick: 0.05, camber: 0.008, round: 0.03, from: 1.3, cut: 0.8, flap: [1.95, 3.5], aileron: [3.54, 4.75], edge: dark, paint: paint(grey), under: paint('#7b8284'), ribs: 0,
    }, undefined, finish));
    for (const s of [-1, 1]) {
      // shoulders with the slanted intakes, running back into booms that carry the tail
      const lip = (g: THREE.BufferGeometry) => {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const z = p.getZ(i), f = Math.max(0, 1 - (z + 4.7) / 2.4);
          p.setZ(i, z + Math.min(1, f) * (-0.75 * s * p.getX(i) - 0.32 * p.getY(i)));
        }
        g.computeVertexNormals();
        return g.translate(s * 1.23, 0, 0);
      };
      const boom: Station[] = [S(-4.55, 0.4, 0.42, -0.72, { n: 3.4, nb: 2.8 }), S(-3.6, 0.47, 0.5, -0.88, { n: 3.2, nb: 2.8 }), S(-1.6, 0.6, 0.5, -1.02, { n: 2.8 }), S(1.4, 0.66, 0.42, -1.02, { n: 2.8 }), S(3, 0.62, 0.34, -0.78, { n: 2.6 }), S(4.6, 0.46, 0.2, -0.4, { n: 2.4 }), S(6.1, 0.2, 0.04, -0.16, { n: 2.2 })];
      this.put(lip(fuselage(smoothStations(boom, 4), [0.02, 0.05], 28)), grey);
      this.put(lip(fuselage(smoothStations([S(-4.6, 0.33, 0.35, -0.65, { n: 3.4, nb: 2.8 }), S(-4.56, 0.33, 0.35, -0.65, { n: 3.4, nb: 2.8 })]), [0.004, 0.004], 28)), '#0d0f10', 'matt');
      // glove between the intake and the wing
      blade(kit, onSide(planform([[1.3, -4.2, 2], [1.72, -3.5, 2], [1.88, -1.6, 2], [1.96, -1.36, 2]], { thick: 0.03, y: 0.03, round: 0.02 }), s), grey);
      // blister on the right shoulder and its smaller twin on the left, doors below
      this.put(pod([S(-3.9, 0.04, 0.42, 0.3), S(-3, 0.17, 0.62, 0.2), S(-1.4, 0.16, 0.6, 0.2), S(-0.4, 0.04, 0.5, 0.3)]).translate(s * 1.36, 0, 0), s < 0 ? pale : grey);
      this.put(new THREE.BoxGeometry(0.03, 0.02, 3.6).translate(s * 0.9, -1.12, -0.8), pale, 'matt');
      const fin = new THREE.Group();
      fin.position.set(s * 1.5, 0.22, 0);
      fin.rotation.z = -s * 0.36;
      root.add(fin);
      this.rudders.push(buildFin(kit, fin, {
        rows: [[-0.1, 2.35, 4.75, 0.13], [0.15, 2.65, 4.85, 0.13], [2.2, 4.32, 5.72, 0.06], [2.3, 4.44, 5.74, 0.04]], hinge: (y) => 4.1 + y * 0.52,
        paint: (b) => {
          b.all(grey);
          b.line(pale, 0.16, [[2.4, -0.1], [2.7, 0.1], [4.4, 2.26], [5.74, 2.26], [4.85, -0.1]]);
          b.roundel(4.35, 1.15, 0.33);
          b.text('F-35', 4.75, 1.75, 0.16, '#3a4042');
        },
      }, undefined, finish));
      this.stab(planform([[0.85, 4.5, 6.5], [1.05, 4.05, 6.48], [2.3, 4.12, 6.13], [3.6, 5.0, 5.82], [3.67, 5.06, 5.8]], { thick: 0.04, round: 0.03 }), s, -0.05, 5.0, grey);
      const g = this.strut(s < 0 ? 0 : 1, -0.75, 0.4, 0, 1, 'x', -1.5, 0.085);
      this.put(new THREE.BoxGeometry(0.025, 0.62, 1.1).rotateZ(s * 0.18).translate(s * 0.16, -0.24, 0), grey, 'gloss', g);
    }
    this.nozzle(0, -0.26, [[0.68, 4.05], [0.67, 4.3], [0.6, 4.7], [0.5, 5.05]], 15, '#3d3c3c');
    // teeth where the petals end
    for (let i = 0; i < 15; i++) this.put(new THREE.ConeGeometry(0.1, 0.16, 3).rotateX(Math.PI / 2).rotateZ(0.4).translate(Math.cos((i + 0.5) * 0.4189) * 0.48, -0.26 + Math.sin((i + 0.5) * 0.4189) * 0.48, 5.12), '#33322f', 'metal');
    this.flame(0, -0.26, 4.98, 0.44);
    // sensor window of flat panes under the nose
    this.put(new THREE.OctahedronGeometry(0.24, 0).scale(1, 0.62, 1.7).translate(0, -0.62, -7.9), '#2c2f38', 'metal');
    const nose = this.strut(2, -0.75, 0.29, 0.14, 1, 'x', -1.5, 0.065);
    for (const s of [-1, 1]) this.put(new THREE.BoxGeometry(0.02, 0.5, 1).rotateZ(s * 0.2).translate(s * 0.3, -0.16, -0.2), grey, 'gloss', nose);
    this.office([0, 0.74, -5.62], 0.9, false);
    this.put(new THREE.BoxGeometry(0.75, 0.3, 0.7).translate(0, 0.6, -4.95), '#24272a', 'matt');
    this.lights(0.045, [5.38, 0.02, 1.5], [[0, 0.95, -0.6]]);
  }

  // ---------- An-225 in white with a blue and a yellow band
  private mriya() {
    const white = '#f3f4f3', blue = '#1f56a8', yellow = '#f3c31c', grey = '#c9ced1', { kit, root } = this;
    const bands = (b: Brush) => {
      b.band('#b4bcc3', [[-38, -2.7], [-30, -2.9], [-15, -3.4], [0, -3.65], [12, -3.6], [25, -2], [38, 1.5]], [[-38, -6], [0, -6], [38, -6]]);
      b.band(blue, [[-38, -1.35], [-30, -1.35], [-15, -2.1], [0, -2.75], [12, -2.7], [25, -1.2], [38, 2.05], [42, 2.9]], [[-38, -2.75], [-30, -2.95], [-15, -3.4], [0, -3.55], [12, -3.35], [25, -1.75], [38, 1.72], [42, 2.7]]);
      b.band(yellow, [[-38, -0.45], [-30, -0.35], [-15, -1.45], [0, -2.45], [8, -2.65]], [[-38, -1.35], [-30, -1.35], [-15, -2.1], [0, -2.75], [8, -2.75]]);
      b.band(yellow, [[14, -2.8], [25, -1.75], [38, 1.72]], [[14, -2.95], [25, -2], [38, 1.55]]);
    };
    kit.shell({
      ends: [0.35, 0.12], frame: '#5b636a', inside: '#4a4f56', glaze: glazing(0x10181f, 0.84),
      body: [
        S(-36.7, 0.7, -1.35, -2.75, { n: 2 }), S(-35.9, 1.45, -0.55, -3.3, { n: 2 }), S(-34.5, 2.15, 0.4, -3.75, { n: 2.05 }), S(-32.4, 2.75, 1.45, -4.08, { n: 2.1, roof: 0.94 }), S(-31.6, 2.92, 1.85, -4.15, { n: 2.1, mid: 0.45, roof: 0.82 }), S(-30.4, 3.12, 2.95, -4.23, { n: 2.1, nb: 2.3, mid: 0.42, roof: 0.66 }), S(-28.6, 3.38, 3.42, -4.3, { n: 2.1, nb: 2.4, mid: 0.41, roof: 0.64 }), S(-24, 3.72, 3.75, -4.33, { n: 2.2, nb: 2.6, mid: 0.41, roof: 0.72 }), S(-17, 3.86, 3.9, -4.33, { n: 2.3, nb: 2.7, mid: 0.42, roof: 0.76 }),
        S(9, 3.84, 3.9, -4.33, { n: 2.3, nb: 2.7, mid: 0.42, roof: 0.78 }), S(17, 3.62, 3.88, -4.1, { n: 2.3, nb: 2.6, mid: 0.44, roof: 0.8 }), S(24, 3.2, 3.84, -3.1, { n: 2.3, mid: 0.48, roof: 0.84 }), S(31, 2.55, 3.78, -1.05, { n: 2.3, mid: 0.5, roof: 0.9 }), S(37.5, 1.75, 3.65, 1.2, { n: 2.3 }), S(41.4, 1.1, 3.45, 2.25, { n: 2.2 }),
      ],
      glass: [
        { pts: [[-31.75, 1.9], [-31.75, 3.2], [-30.75, 3.2], [-30.65, 2.02]], r: 0.1 }, { pts: [[-30.5, 2.02], [-30.62, 2.68], [-29.95, 2.72], [-29.8, 2.04]], r: 0.1 }, { pts: [[-29.65, 2.05], [-29.8, 2.72], [-29.15, 2.66], [-28.95, 2.1]], r: 0.1 },
      ],
      paint: (b) => {
        b.all(white);
        bands(b);
        // the nose opens upwards along this joint
        b.line('rgba(12,18,30,0.5)', 0.05, [[-29.6, -4.4], [-28.5, -1.2], [-28.4, 1.5], [-31.9, 1.6]]);
        b.text('AN-225', -26.8, 0.55, 0.95, blue);
        b.text('MRIYA', -26.8, -0.65, 0.8, blue, 'italic bold');
        // Ukrainian flag, doors, windows of the rest room for the crews
        b.poly('#1f5fc0', [[27.5, 2.95], [29.7, 2.95], [29.7, 2.25], [27.5, 2.25]]);
        b.poly('#f7d117', [[27.5, 2.25], [29.7, 2.25], [29.7, 1.55], [27.5, 1.55]]);
        for (const z of [-24.5, -19, 19.5]) b.lid([[z, 2.6], [z + 0.9, 2.6], [z + 0.9, 0.9], [z, 0.9]], 0.2, 1.8);
        for (const z of [-23, -21.8, -17.4, -16.2]) b.poly('#26313c', [[z - 0.16, 2.3], [z + 0.16, 2.3], [z + 0.16, 1.9], [z - 0.16, 1.9]], 0.12);
        b.joints([-34.6, -25, -20.5, -15, -10, -4, 2, 8, 14, 20, 25.5, 31, 36], [1.2, -1], 0.7);
      },
    });
    const y0 = 3.25, sag = -0.05, h = (x: number) => y0 + x * sag;
    const paint = (color: string) => (b: Brush) => {
      b.all(color);
      for (const s of [-1, 1]) {
        // bright slats, fence of spoilers
        b.poly('#e6e9ea', [[s * 4, -14], [s * 11, -7.6], [s * 42, 12.4], [s * 42, 13.4], [s * 11, -6.3], [s * 4, -11]]);
        b.line('rgba(20,26,34,0.45)', 0.06, [[s * 4, -11], [s * 11, -6.3], [s * 42, 13.4]]);
        for (let i = 0; i < 9; i++) { const x = 14.5 + i * 2.3, z = 2.9 + (x - 13.8) * 0.43; b.lid([[s * x, z], [s * (x + 2.1), z + 0.9], [s * (x + 2.1), z + 1.9], [s * x, z + 1]], 0.03, 1.2); }
      }
      b.joints([], [-2, 1], 0.5);
    };
    ({ flaps: this.flaps, ailerons: this.ailerons } = buildWing(kit, root, {
      rows: [[0, -13, 7.2, 0.125], [3.5, -12, 7.2, 0.125], [6.5, -9.9, 7.2, 0.125], [11, -7.4, 7.2, 0.12], [13.8, -5.6, 7.2, 0.115], [41.6, 12.5, 17.35, 0.095], [44.1, 14.6, 18.2, 0.08]],
      y: y0, dihedral: sag, thick: 0.12, round: 1.6, cut: 0.77, flap: [4.6, 13.6], flapOut: [13.9, 33.5], aileron: [33.9, 41.4], edge: grey, paint: paint('#d9dddf'), under: paint('#c3c9cd'), ribs: 2.4,
    }));
    // fairing of the wing, long pods on the back that carried the space shuttle
    this.hull([S(-17, 0.8, 3.75, 3.1), S(-13, 2.9, 4.35, 2.4, { n: 2.6 }), S(2, 3.1, 4.4, 2.4, { n: 2.6 }), S(12, 0.9, 3.95, 3)], white, 0, [0.8, 0.5]);
    // belly: one long case for the wheels
    kit.shell({
      ends: [0.4, 0.4], body: [S(-10, 1.6, -2.7, -4.6, { n: 2.6 }), S(-7.6, 4.2, -1.9, -4.95, { n: 3 }), S(-4.5, 4.75, -1.5, -5, { n: 3.2 }), S(8.5, 4.75, -1.5, -5, { n: 3.2 }), S(13, 3.9, -1.9, -4.7, { n: 2.8 }), S(17, 1.2, -2.7, -4.05, { n: 2.4 })],
      paint: (b) => {
        b.all(white);
        bands(b);
        for (let i = 0; i < 7; i++) b.lid([[-5.1 + i * 1.83, -3.7], [-3.4 + i * 1.83, -3.7], [-3.4 + i * 1.83, -5.2], [-5.1 + i * 1.83, -5.2]], 0.1, 1.6);
      },
    });
    for (const s of [-1, 1]) {
      this.hull([S(-10, 0.25, 4.3, 3.9), S(-8.6, 0.72, 5.1, 3.7, { n: 2.6 }), S(-3.6, 0.72, 5.1, 3.7, { n: 2.6 }), S(-1.8, 0.2, 4.4, 3.9)], white, s * 1.95, [0.3, 0.3]);
      for (const [x, z, y] of [[11.7, -13.4, 0.05], [19, -8.5, -0.35], [26.6, -4.35, -0.75]] as const) this.turbofan(s * x, y, z, h(x));
      // fairings of the flap tracks
      for (const x of [6.5, 10.8, 15.6, 20.5, 25.5, 31]) {
        const te = x < 13.8 ? 7.2 : 7.2 + (x - 13.8) * 0.365, c = Math.max(3, 6 - x * 0.09);
        this.put(pod([S(te - c * 0.95, 0.08, -0.35, -0.5), S(te - c * 0.45, 0.32, -0.25, -1.15), S(te + 0.7, 0.07, -0.1, -0.35)]).translate(s * x, h(x), 0), '#e4e7e8');
      }
      // twin fins standing at the ends of the tailplane, leaning inwards
      const fin = new THREE.Group();
      fin.position.set(s * 16.9, 5.4, 0);
      fin.rotation.z = s * 0.14;
      root.add(fin);
      this.rudders.push(buildFin(kit, fin, {
        rows: [[-3.95, 38.7, 43.7, 0.3], [-3.6, 38.1, 43.8, 0.42], [-0.35, 35.4, 44.5, 0.75], [0, 35.5, 44.55, 0.75], [7.6, 42.8, 45.85, 0.34], [7.9, 43.3, 45.9, 0.2]], hinge: (y) => 42.35 + y * 0.24,
        paint: (b) => {
          b.all(white);
          b.band(yellow, [[36.4, 1.1], [39.5, 0.4], [42, 0.35], [46, 1.4]], [[36.4, 1.0], [39.5, 0], [42, -0.3], [46, -0.2]]);
          b.band(blue, [[37.2, 2.4], [39.6, 1.15], [42, 0.95], [46, 2.7]], [[37.2, 2.2], [39.6, 0.55], [42, 0.35], [46, 1.4]]);
          b.disc(blue, 41.6, 4, 0.95);
          b.disc(white, 41.6, 4, 0.74);
          b.text('225', 40.98, 3.78, 0.5, blue);
        },
      }));
      this.put(pod([S(34.2, 0.05, 5.5, 5.35), S(36, 0.42, 5.85, 5), S(43, 0.45, 5.9, 4.95), S(47, 0.05, 5.5, 5.35)]).translate(s * 16.9, 0, 0), white);
      // seven axles on each side, each on its own leg
      const p = this.spec.wheels[s < 0 ? 0 : 1], top = -4.3, ground = p.y - top, r = 0.66;
      for (let i = 0; i < 7; i++) {
        const g = this.leg([p.x, top, p.z + (i - 3) * 1.83], 'z', 0, 1.35);
        this.put(rod([0, 0.5, 0], [0, ground + r, 0], 0.17), '#d9dcde', 'gloss', g);
        this.put(rod([-0.42, ground + r, 0], [0.42, ground + r, 0], 0.12), STEEL, 'metal', g);
        for (const d of [-0.42, 0.42]) wheel(this.kit, g, d, ground, 0, r, 0.42, '#c9cdd0', 'gloss');
      }
      // two nose legs side by side
      const q = this.spec.wheels[2], n = this.leg([s * 0.95, -3.7, q.z], 'x', 1.5), ng = q.y + 3.7;
      this.put(rod([0, 0.1, 0], [0, ng + 0.58, 0], 0.15), '#d9dcde', 'gloss', n);
      this.put(rod([0, -0.1, 1.1], [0, ng + 1.1, 0.05], 0.08), '#d9dcde', 'gloss', n);
      this.put(rod([-0.34, ng + 0.58, 0], [0.34, ng + 0.58, 0], 0.1), STEEL, 'metal', n);
      for (const d of [-0.34, 0.34]) wheel(this.kit, n, d, ng, 0, 0.58, 0.36, '#c9cdd0', 'gloss');
      this.put(new THREE.BoxGeometry(0.06, 0.9, 2.6).rotateZ(s * 0.25).translate(s * 0.75, -0.75, 0.4), white, 'gloss', n);
      this.put(rod([s * 2.55, -1.2, -33.6], [s * 2.85, -1.25, -33.6], 0.05), STEEL, 'metal');
    }
    this.elevators.push(buildStab(kit, root, { rows: [[0, 28.2, 39.9], [2.5, 29.6, 39.4], [16.6, 37.5, 44.3], [16.9, 37.7, 44.4]], y: 3.1, dihedral: 0.135, hinge: 39.05, color: white, thick: 0.09, round: 0.1 }));
    for (const [z, y] of [[-25.5, 3.68], [-14, 4.3], [21, 3.84], [-20, -4.3]] as const) blade(kit, planform([[0, 0, 1], [0.8, 0.55, 1.1]], { thick: 0.12 }), white, M(0, y, z, y > 0 ? Math.PI / 2 : -Math.PI / 2));
    this.hull([S(-19.8, 0.15, 3.95, 3.7), S(-18.6, 0.6, 4.4, 3.6), S(-17.2, 0.12, 4, 3.7)], white, 0, [0.2, 0.2]);
    this.put(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16).rotateX(Math.PI / 2).translate(0, 2.85, 41.5), BLACK, 'matt');
    this.lights(0.2, [44, h(44), 16.6], [[0, 4.55, -4], [0, -5.05, 2]]);
  }

  /** Large turbofan on a pylon under a high wing (its height there: `wing`). */
  private turbofan(x: number, y: number, z: number, wing: number) {
    const at = (g: THREE.BufferGeometry) => g.translate(x, y, z), side = Math.sign(x);
    this.put(at(turnedBody([[1.28, 0.7], [1.26, 0.3], [1.34, 0.05], [1.44, 0], [1.55, 0.12], [1.63, 0.45]], 32)), '#dfe3e6', 'metal');
    this.put(at(turnedBody([[1.63, 0.45], [1.75, 1.3], [1.75, 2.6], [1.6, 3.9], [1.42, 4.7]], 32)), '#f3f4f3');
    this.put(at(turnedBody([[1.752, 1.5], [1.757, 1.75], [1.754, 2]], 32)), '#1f56a8');
    this.put(at(turnedBody([[1.754, 2], [1.757, 2.1], [1.753, 2.2]], 32)), '#f3c31c');
    this.put(at(turnedBody([[1.36, 4.68], [1.05, 4]], 28)), '#33383e', 'matt');
    this.put(at(turnedBody([[1.02, 3.8], [0.96, 5], [0.62, 6]], 24)), '#8d8a86', 'metal');
    this.put(at(turnedBody([[0.56, 5.8], [0.32, 6.4], [0.02, 6.9]], 16)), '#5d5a57', 'metal');
    this.put(at(turnedBody([[1.28, 0.6], [1.26, 1]], 28)), '#8b9198', 'matt');
    this.put(at(new THREE.CircleGeometry(1.26, 28).rotateY(Math.PI).translate(0, 0, 1.05)), '#101215', 'matt');
    for (let i = 0; i < 22; i++) this.put(at(new THREE.BoxGeometry(0.86, 0.016, 0.2).rotateX(0.75).translate(0.8, 0, 0.9).rotateZ((i / 22) * Math.PI * 2)), '#6d747c', 'metal');
    this.put(at(turnedBody([[0.01, 0.4], [0.18, 0.55], [0.36, 0.9]], 16)), '#23272c');
    const up = wing - y - 1.5;
    blade(this.kit, planform([[0, z + 1.3, z + 7.4, 0.06], [up, z + 3.8, z + 10.5, 0.06]], { round: 0.02 }), '#e6e9ec', M(x, y + 1.5, 0, Math.PI / 2 + side * 0.01));
  }
}
