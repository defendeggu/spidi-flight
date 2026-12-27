import * as THREE from 'three';
import { TUNING, type AircraftSpec, type Controls } from '@spidi-flight/shared';
import { lowGraphics } from '../renderer';
import { canvas, cross, details, fill, mirrored, split, type Shown } from './aircraftModel';
import { colored, joined, planeGeometries } from './airliner';
import { fuselage, smoothStations, wing, type Rib, type Station } from './loft';

/**
 * The big ones: airliner, F/A-18 and A400M. All fixed parts of one colour kind are one mesh, only what moves is apart.
 * Body axes as in the physics: x right, y up, nose at −z.
 */
type Geo = THREE.BufferGeometry;
type Paint = (c: CanvasRenderingContext2D, w: number, h: number, u: (z: number) => number, v: (y: number) => number) => void;

const paintwork = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, envMapIntensity: 0.6, ...o });

/** Both sides of a surface from tip to tip. */
function surface(ribs: Rib[], color: string, camber = 0.02): Geo[] {
  const w = wing(ribs, 0, 1, camber, () => [0, 0]);
  return [colored(w.upper, color), colored(w.lower, color)];
}
/** The same ribs on both sides, from the middle outwards. */
const both = (ribs: Rib[]) => [...ribs.filter((r) => r.at > 0).reverse().map((r) => ({ ...r, at: -r.at })), ...ribs];
const body = (st: Station[], box: number, color: string, x = 0) => colored(fuselage(smoothStations(st), box).translate(x, 0, 0), color);
/** round, square or iron cross on a disc */
function mark(draw: (c: CanvasRenderingContext2D, s: number) => void, size: number) {
  const map = canvas(128, 128, (c) => draw(c, 128));
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map, transparent: true, side: THREE.DoubleSide, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
}
const swiss = (c: CanvasRenderingContext2D, s: number) => {
  c.fillStyle = '#d8121f';
  c.beginPath();
  c.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2);
  c.fill();
  cross(c, s / 2, s / 2, s * 0.62);
};
const iron = (c: CanvasRenderingContext2D, s: number) => {
  for (const [colour, k] of [['#ffffff', 0], ['#15171a', 1]] as const) for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(s / 2, s / 2);
    c.rotate((i * Math.PI) / 2);
    const a = s * 0.09 + (k ? 0 : s * 0.05), b = s * 0.17 + (k ? 0 : s * 0.05), l = s * 0.42 + (k ? 0 : s * 0.05);
    fill(c, colour, [[-a, 0], [-b, -l], [b, -l], [a, 0]]);
    c.restore();
  }
};

export class FleetModel {
  readonly root = new THREE.Group();
  /** each leg swings up about its upper end */
  private legs: { pivot: THREE.Group; to: number }[] = [];
  private props: { blades: THREE.Group; disc: THREE.Mesh; way: number }[] = [];
  private flames: THREE.Mesh[] = [];
  private stabs: THREE.Object3D[] = [];
  private flaps: THREE.Object3D[] = [];
  private lamp = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  private time = 0;
  private spin = 0;
  private pale = false;

  constructor(readonly spec: AircraftSpec) {
    if (spec.id === 'hornet') this.hornet();
    else if (spec.id === 'a400m') this.atlas();
    else this.airliner();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.light) return;
      o.castShadow = o.receiveShadow = true;
    });
  }

  private add(g: Geo, m: THREE.Material, to: THREE.Object3D = this.root, light = false) {
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.light = light;
    to.add(mesh);
    return mesh;
  }

  private lights(b: number, y: number, z: number, top: [number, number]) {
    for (const s of [-1, 1]) this.add(new THREE.SphereGeometry(0.12, 8, 6).translate(s * b, y, z), new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff2a2a : 0x2aff66 }), this.root, true);
    this.add(new THREE.SphereGeometry(0.13, 8, 6).translate(0, top[0], top[1]), this.lamp, this.root, true);
  }

  /** Fuselage with its own picture for each side. */
  private painted(st: Station[], box: number, paint: Paint) {
    const smooth = smoothStations(st), g = fuselage(smooth, box), at = g.attributes.position, z0 = st[0].z - 0.12, len = st[st.length - 1].z + 0.04 - z0, lo = Math.min(...smooth.map((s) => s.bottom)), hi = Math.max(...smooth.map((s) => s.top));
    split(g, (i, j, k) => at.getX(i) + at.getX(j) + at.getX(k) > 0).forEach((part, right) => {
      const map = canvas(lowGraphics ? 1024 : 2048, 512, (c, w, h) => {
        const draw = () => paint(c, w, h, (z) => ((z - z0) / len) * w, (y) => ((hi - y) / (hi - lo)) * h);
        if (right) mirrored(c, draw);
        else draw();
        details(c, w, h, [0.12, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.92], null);
      });
      this.add(part, paintwork({ map }));
    });
  }

  /** Wheels at the contact points of the physics; `n`: wheels one behind the other */
  private gear(r: number, top: number, wide: number, n: number, to: number[]) {
    const mat = paintwork({ vertexColors: true });
    this.spec.wheels.forEach((p, i) => {
      const pivot = new THREE.Group(), parts: Geo[] = [], y = p.y + r, main = i < 2, k = main ? r : r * 0.75, axle = p.y + k;
      parts.push(colored(new THREE.CylinderGeometry(k * 0.18, k * 0.22, top - y, 10).translate(0, (y - top) / 2, 0), '#c9ced4'));
      for (let q = 0; q < (main ? n : 1); q++) for (const d of [-1, 1]) {
        const z = (q - ((main ? n : 1) - 1) / 2) * r * 2.3;
        parts.push(colored(new THREE.CylinderGeometry(k, k, k * 0.55, 20).rotateZ(Math.PI / 2).translate(d * wide, axle - top, z), '#1b1d1f'));
        parts.push(colored(new THREE.CylinderGeometry(k * 0.5, k * 0.5, k * 0.6, 14).rotateZ(Math.PI / 2).translate(d * wide, axle - top, z), '#cfd4d8'));
      }
      this.add(joined(parts), mat, pivot);
      pivot.position.set(p.x, top, p.z);
      this.root.add(pivot);
      this.legs.push({ pivot, to: to[main ? 0 : 1] });
    });
  }

  /** Flap behind the wing: hidden inside until it swings out. */
  private flap(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, chord: number, color: string) {
    const mat = paintwork({ vertexColors: true });
    for (const s of [-1, 1]) {
      const hinge = new THREE.Group(), at = (x: number, z: number, y: number): Rib => ({ at: x - x0, le: z - z0, chord, thick: 0.1, y: y - y0 });
      const ribs = [at(x0, z0, y0), at(x1, z1, y1)].map((r) => ({ ...r, at: s * r.at })).sort((a, b) => a.at - b.at);
      this.add(joined(surface(ribs, color)), mat, hinge);
      hinge.position.set(s * x0, y0, z0);
      this.root.add(hinge);
      this.flaps.push(hinge);
    }
  }

  private airliner() {
    const { body: hull, livery, wheels } = planeGeometries(), turn = (g: Geo) => g.rotateY(Math.PI).translate(0, -3.4, -16.3);
    const shine = (color: string) => new THREE.MeshPhongMaterial({ vertexColors: true, color, shininess: 70, specular: '#5a6066' });
    this.add(turn(hull), shine('#ffffff'));
    this.add(turn(livery), shine('#c8202a'));
    const pivot = new THREE.Group();
    this.add(turn(wheels), shine('#ffffff'), pivot);
    this.root.add(pivot);
    // all three legs move straight up into the belly
    this.legs.push({ pivot, to: NaN });
    this.flap(2.4, 11, 2.1, 4.2, -0.95, -0.5, 1.5, '#aeb6bd');
    this.lights(16.9, 1.2, 4, [8.3, 17.5]);
  }

  private hornet() {
    const grey = '#8f9aa3', dark = '#7d8891', metal = '#3b3d40';
    this.painted([
      { z: -8.9, w: 0.04, top: 0.0, bottom: -0.1 }, { z: -8, w: 0.27, top: 0.18, bottom: -0.34 }, { z: -6.9, w: 0.45, top: 0.36, bottom: -0.52 }, { z: -5.4, w: 0.55, top: 0.55, bottom: -0.65 }, { z: -3.6, w: 0.6, top: 0.72, bottom: -0.7 },
      { z: -1.6, w: 0.7, top: 0.84, bottom: -0.74 }, { z: 1, w: 0.95, top: 0.7, bottom: -0.76 }, { z: 4, w: 1.05, top: 0.52, bottom: -0.64 }, { z: 6.6, w: 0.92, top: 0.36, bottom: -0.46 }, { z: 7.2, w: 0.85, top: 0.28, bottom: -0.38 },
    ], 2.5, (c, w, h, u, v) => {
      c.fillStyle = grey;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#a7b1b9';
      c.fillRect(0, v(-0.2), w, h);
      // radar nose, glare shield in front of the cockpit
      fill(c, '#5f6971', [[0, 0], [u(-7.9), 0], [u(-7.9), h], [0, h]]);
      fill(c, '#3c4349', [[u(-7.9), v(0.95)], [u(-5.9), v(0.95)], [u(-5.9), v(0.42)], [u(-7.9), v(0.12)]]);
    });
    const parts: Geo[] = [], wingRibs: Rib[] = [
      { at: 0, le: -1.1, chord: 4.9, thick: 0.05, y: 0.42 }, { at: 0.95, le: -1.1, chord: 4.9, thick: 0.05, y: 0.42 }, { at: 1.5, le: -0.85, chord: 4.3, thick: 0.05, y: 0.41 }, { at: 5.6, le: 1.15, chord: 1.75, thick: 0.04, y: 0.3 }, { at: 5.72, le: 1.2, chord: 1.6, thick: 0.02, y: 0.3 },
    ];
    parts.push(...surface(both(wingRibs), grey));
    // the long edges beside the cockpit
    parts.push(...surface(both([{ at: 0, le: -5.6, chord: 6.6, thick: 0.02, y: 0.4 }, { at: 0.6, le: -5.4, chord: 6.4, thick: 0.02, y: 0.4 }, { at: 0.95, le: -4.3, chord: 5.3, thick: 0.02, y: 0.4 }, { at: 1.3, le: -2.6, chord: 3.6, thick: 0.02, y: 0.4 }, { at: 1.5, le: -1.1, chord: 2, thick: 0.02, y: 0.4 }]), dark, 0));
    const mat = paintwork({ vertexColors: true });
    for (const s of [-1, 1]) {
      // intakes and engines
      parts.push(body([{ z: -1.5, w: 0.36, top: 0.22, bottom: -0.68 }, { z: -0.6, w: 0.42, top: 0.26, bottom: -0.78 }, { z: 2.4, w: 0.42, top: 0.28, bottom: -0.76 }, { z: 6.6, w: 0.3, top: 0.24, bottom: -0.5 }], 3.4, grey, s * 0.98));
      parts.push(colored(new THREE.BoxGeometry(0.6, 0.72, 0.04).translate(s * 0.98, -0.23, -1.64), '#1a1d20'));
      parts.push(colored(new THREE.CylinderGeometry(0.4, 0.5, 1.25, 20, 1, true).rotateX(Math.PI / 2).translate(s * 0.48, -0.06, 7.6), metal));
      parts.push(colored(new THREE.CircleGeometry(0.42, 20).translate(s * 0.48, -0.06, 7.75), '#141414'));
      // rail at the wing tip, empty
      parts.push(colored(new THREE.CapsuleGeometry(0.06, 2.3, 3, 8).rotateX(Math.PI / 2).translate(s * 5.76, 0.3, 1.8), dark));
      // fins leaning outwards
      const fin = surface([{ at: 0, le: 2.5, chord: 3, thick: 0.05, y: 0 }, { at: 2.6, le: 4.35, chord: 1.35, thick: 0.04, y: 0 }], grey, 0);
      for (const g of fin) parts.push(g.rotateZ(Math.PI / 2 - s * 0.35).translate(s * 0.9, 0.4, 0));
      const sign = mark(swiss, 0.85);
      sign.position.set(s * (0.9 + Math.sin(0.35) * 1.45 + 0.07), 0.4 + Math.cos(0.35) * 1.45, 4.7);
      sign.rotation.set(0, Math.PI / 2, 0);
      sign.rotateX(s * 0.35);
      const side = mark(swiss, 0.55);
      side.position.set(s * 0.6, 0.02, -4.6);
      side.rotation.y = (s * Math.PI) / 2;
      const top = mark(swiss, 1.1);
      top.position.set(s * 3.6, 0.5, 1.75);
      top.rotation.x = -Math.PI / 2;
      this.root.add(sign, side, top);
      // the whole tailplane moves
      const stab = new THREE.Group(), ribs = [{ at: 0.85, le: -1.5, chord: 2.6, thick: 0.04, y: 0 }, { at: 3.35, le: 0.35, chord: 1.2, thick: 0.03, y: 0 }].map((r) => ({ ...r, at: s * r.at })).sort((a, b) => a.at - b.at);
      this.add(joined(surface(ribs, dark, 0)), mat, stab);
      stab.position.set(0, -0.12, 6.7);
      this.root.add(stab);
      this.stabs.push(stab);
      // flame of the afterburner
      const flame = this.add(new THREE.ConeGeometry(0.36, 3.4, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.7), new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), this.root, true);
      const core = this.add(new THREE.ConeGeometry(0.2, 2.4, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.2), new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }), flame, true);
      core.renderOrder = 3;
      flame.position.set(s * 0.48, -0.06, 8.1);
      flame.visible = false;
      this.flames.push(flame);
    }
    this.add(joined(parts), mat);
    const glass = fuselage(smoothStations([{ z: -6.7, w: 0.2, top: 0.5, bottom: 0.3 }, { z: -6, w: 0.38, top: 0.98, bottom: 0.3 }, { z: -4.9, w: 0.44, top: 1.3, bottom: 0.3 }, { z: -3.6, w: 0.4, top: 1.16, bottom: 0.4 }, { z: -2.2, w: 0.18, top: 0.86, bottom: 0.5 }]), 2.1);
    this.add(glass, new THREE.MeshStandardMaterial({ color: 0x2b2a22, roughness: 0.05, metalness: 0.4, envMapIntensity: 1.8, transparent: true, opacity: 0.72 }));
    this.gear(0.36, -0.55, 0.14, 1, [1.5, -1.5]);
    this.flap(1.6, 4.1, 2.55, 2.75, 0.36, 0.33, 0.85, dark);
    this.lights(5.7, 0.42, 1.4, [0.9, 1.6]);
  }

  private atlas() {
    const grey = '#8a939b', light = '#9aa3aa', dark = '#22262b';
    this.painted([
      { z: -19.6, w: 0.15, top: -0.55, bottom: -0.95 }, { z: -18.9, w: 0.95, top: 0.2, bottom: -1.75 }, { z: -17.6, w: 1.6, top: 1.35, bottom: -2.35 }, { z: -15.8, w: 2.15, top: 2.25, bottom: -2.75 }, { z: -13, w: 2.45, top: 2.6, bottom: -2.95 },
      { z: 6, w: 2.45, top: 2.6, bottom: -2.95 }, { z: 12, w: 2.2, top: 2.6, bottom: -1.7 }, { z: 18, w: 1.4, top: 2.5, bottom: 0.2 }, { z: 22.5, w: 0.35, top: 2.2, bottom: 1.4 },
    ], 2.25, (c, w, h, u, v) => {
      c.fillStyle = grey;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#7d868e';
      c.fillRect(0, v(-1.8), w, h);
      c.fillStyle = '#4c5359';
      c.fillRect(0, 0, u(-19.1), h);
      // cockpit windows with their posts
      fill(c, dark, [[u(-18.35), v(0.55)], [u(-17.3), v(1.5)], [u(-16.6), v(1.5)], [u(-16.3), v(0.75)], [u(-17), v(0.5)]]);
      c.fillStyle = grey;
      for (const z of [-17.55, -16.95]) c.fillRect(u(z), v(1.6), w * 0.0025, v(0.4) - v(1.6));
      // doors for the jumpers behind the wing
      c.strokeStyle = '#4a5157';
      c.lineWidth = 3;
      for (const z of [-14.6, 7]) c.strokeRect(u(z), v(1), u(1.1) - u(0), v(-1.1) - v(1));
      for (const z of [-11, -6.5, 4]) {
        c.fillStyle = dark;
        c.beginPath();
        c.ellipse(u(z), v(0.7), w * 0.004, h * 0.035, 0, 0, Math.PI * 2);
        c.fill();
      }
    });
    const parts: Geo[] = [], wide = 5.9, outer = 12.2, y = (x: number) => 3.05 - Math.max(0, x - 2.5) * 0.073, le = (x: number) => -3.2 + Math.max(0, x - 2.5) * 0.19;
    const chord = (x: number) => 7.3 - Math.max(0, x - 2.5) * 0.245, rib = (x: number, thick = 0.14): Rib => ({ at: x, le: le(x), chord: chord(x), thick, y: y(x) });
    parts.push(...surface(both([rib(0), rib(2.5), rib(8, 0.13), rib(15, 0.12), rib(20.7, 0.1), { ...rib(21.1), chord: 1.7, le: le(21.1) + 0.6, thick: 0.04 }]), grey));
    // fairing over the fuselage and sponsons of the wheels
    parts.push(body([{ z: -5.5, w: 0.8, top: 2.7, bottom: 2.1 }, { z: -3.4, w: 2.1, top: 3.45, bottom: 1.9 }, { z: 3, w: 2.2, top: 3.5, bottom: 1.9 }, { z: 7, w: 1, top: 2.75, bottom: 2.1 }], 2.5, light));
    for (const s of [-1, 1]) {
      parts.push(body([{ z: -4.4, w: 0.3, top: -1.6, bottom: -2.5 }, { z: -2.6, w: 1.15, top: -1, bottom: -3.2 }, { z: 5.6, w: 1.15, top: -1, bottom: -3.2 }, { z: 8.2, w: 0.3, top: -1.5, bottom: -2.4 }], 3, '#7d868e', s * 2.15));
      for (const [x, way] of [[wide, 1], [outer, -1]] as const) {
        const h = y(x) - 0.35, z = le(x);
        parts.push(colored(fuselage(smoothStations([{ z: z - 2.9, w: 0.5, top: h + 0.42, bottom: h - 0.62 }, { z: z - 1.8, w: 0.72, top: h + 0.6, bottom: h - 0.95 }, { z: z + 1.5, w: 0.7, top: h + 0.55, bottom: h - 0.8 }, { z: z + 4.6, w: 0.18, top: h + 0.2, bottom: h - 0.15 }]), 2.4).translate(s * x, 0, 0), light));
        this.propeller(s * x, h, z - 3.15, way * s);
      }
      // T-tail
      const cross2 = mark(iron, 1.9), up = mark(iron, 2.6);
      cross2.position.set(s * 2.47, 0.2, 8.8);
      cross2.rotation.y = (s * Math.PI) / 2;
      up.position.set(s * 16.5, y(16.5) + 0.35, le(16.5) + 1.7);
      up.rotation.x = -Math.PI / 2;
      const flag = this.add(new THREE.PlaneGeometry(1.3, 0.8), new THREE.MeshStandardMaterial({ map: canvas(64, 48, (c) => ['#15171a', '#d0021b', '#f7c600'].forEach((f, i) => { c.fillStyle = f; c.fillRect(0, i * 16, 64, 16); })), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
      flag.position.set(s * 0.32, 7.2, 18.9);
      flag.rotation.y = (s * Math.PI) / 2;
      this.root.add(cross2, up);
    }
    for (const g of surface([{ at: 0, le: 12.6, chord: 8.2, thick: 0.07, y: 0 }, { at: 1.3, le: 14.4, chord: 6.6, thick: 0.08, y: 0 }, { at: 7.2, le: 18, chord: 4.6, thick: 0.09, y: 0 }], grey, 0)) parts.push(g.rotateZ(Math.PI / 2).translate(0, 2.2, 0));
    parts.push(...surface(both([{ at: 0, le: 17.5, chord: 4.9, thick: 0.1, y: 9.4 }, { at: 9.2, le: 21.8, chord: 2, thick: 0.08, y: 9.4 }]), grey, 0));
    parts.push(body([{ z: 17, w: 0.2, top: 9.5, bottom: 9.2 }, { z: 18.5, w: 0.42, top: 9.75, bottom: 9.05 }, { z: 23.2, w: 0.1, top: 9.5, bottom: 9.3 }], 2, light));
    this.add(joined(parts), paintwork({ vertexColors: true }));
    this.gear(0.62, -2.5, 0.42, 3, [NaN, NaN]);
    this.flap(2.7, 14, 3.1, 1.75, 2.75, 2, 1.5, '#7d868e');
    this.lights(21, 1.8, 1, [9.9, 19]);
  }

  /** eight curved blades; two of the four turn the other way */
  private propeller(x: number, y: number, z: number, way: number) {
    const r = 2.66, hub = new THREE.Group(), blades = new THREE.Group(), parts: Geo[] = [];
    for (let i = 0; i < 8; i++) {
      const ribs: Rib[] = Array.from({ length: 7 }, (_, k) => {
        const t = k / 6, chord = 0.46 * (0.65 + 1.2 * t - 1.45 * t * t);
        return { at: r * (0.12 + 0.88 * t), le: -chord / 2 + 0.55 * t * t, chord, thick: 0.1, y: 0 };
      });
      for (const g of surface(ribs, '#1c1f23', 0)) parts.push(g.rotateX(way * 0.9).rotateZ((i / 8) * Math.PI * 2));
    }
    this.add(joined(parts), paintwork({ vertexColors: true }), blades);
    const cone = Array.from({ length: 9 }, (_, i) => new THREE.Vector2(0.5 * Math.sqrt(1 - (i / 8) ** 1.8), (i / 8) * 0.9));
    this.add(new THREE.LatheGeometry(cone, 20).rotateX(-Math.PI / 2).translate(0, 0, 0.25), paintwork({ color: 0x3a3f45 }), hub);
    const disc = this.add(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x23272d, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }), hub, true);
    hub.add(blades);
    hub.position.set(x, y, z);
    this.root.add(hub);
    this.props.push({ blades, disc, way });
  }

  animate(st: Shown, c: Controls, dt: number) {
    const k = Math.min(1, dt * 12), out = st.gear ?? 1;
    this.time += dt;
    for (const { pivot, to } of this.legs) {
      pivot.visible = out > 0.03;
      if (Number.isFinite(to)) pivot.rotation.x = (1 - out) * to;
      else pivot.scale.y = Math.max(0.05, out);
    }
    for (const f of this.flaps) f.rotation.x += (st.flaps * 0.65 - f.rotation.x) * k;
    this.stabs.forEach((s, i) => (s.rotation.x += (-c.pitch * 0.2 + (i ? 1 : -1) * c.roll * 0.08 - s.rotation.x) * k));
    const burn = st.crashed ? 0 : Math.max(0, (st.power - TUNING.burner) / (1 - TUNING.burner));
    for (const f of this.flames) {
      f.visible = burn > 0.02;
      f.scale.set(1, 1, (0.35 + 0.65 * burn) * (0.93 + 0.07 * Math.sin(this.time * 71)));
    }
    this.spin += (st.crashed ? 0 : 1 + st.power * 5) * dt * Math.PI * 2;
    for (const p of this.props) {
      p.blades.rotation.z = this.spin * p.way;
      p.disc.visible = !st.crashed && st.power > 0.12;
    }
    this.lamp.color.setHex(this.time % 1.2 < 0.12 ? 0xff5040 : 0x4a0c08);
  }

  fade(on: boolean) {
    if (on === this.pale) return;
    this.pale = on;
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.light) return;
      const m = o.material as THREE.Material;
      m.userData.solid ??= { transparent: m.transparent, opacity: m.opacity };
      Object.assign(m, on ? { transparent: true, opacity: Math.min(0.35, m.userData.solid.opacity) } : m.userData.solid);
      m.needsUpdate = true;
    });
  }

  dispose() {
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.dispose();
    });
  }
}
