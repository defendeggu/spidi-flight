import * as THREE from 'three';
import type { AircraftSpec, FlightState, Controls } from '@spidi-flight/shared';

/**
 * Aircraft built from code (concept 8): lofted fuselage, wings with moving surfaces, painted textures.
 * Body axes as in the physics: x right, y up, nose at −z, origin at the centre of mass.
 */
interface Station {
  z: number;
  /** half width, top and bottom */
  w: number;
  top: number;
  bottom: number;
}

interface Look {
  body: Station[];
  /** exponent of the cross-section: 2 = ellipse, larger = boxier */
  box: number;
  glass: { z0: number; z1: number; y0: number; y1: number; w: number; wBack: number; front: number };
  wing: { z: number; y: number; chord: number; span: number; tip: number; round: boolean; dihedral: number };
  tail: { z: number; y: number; span: number; chord: number; finHeight: number; finChord: number; finSweep: number; round: boolean };
  prop: { z: number; r: number; blades: number; spinner: number; y: number };
  strut: { x: number; z: number };
  wheel: number;
  freeWheel: number;
  paint: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  fin: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  wingTop: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  wingUnder?: string;
  tailColor: string;
  extra?: (g: THREE.Group, m: Materials) => void;
}

type Materials = Record<'white' | 'dark' | 'metal' | 'glass' | 'tire' | 'red', THREE.Material>;

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  const c = el.getContext('2d')!;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const fill = (c: CanvasRenderingContext2D, color: string, pts: [number, number][]) => {
  c.fillStyle = color;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};

/** Swiss cross without the shield, centred. */
function cross(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.fillStyle = '#fff';
  c.fillRect(x - s / 2, y - s / 6, s, s / 3);
  c.fillRect(x - s / 6, y - s / 2, s / 3, s);
}

const RAINBOW = ['#e2231a', '#f26a1b', '#ffd21f', '#1fa77a', '#1766b5', '#3b2a55'];

const LOOKS: Record<string, Look> = {
  trainer: {
    box: 3,
    body: [
      { z: -2.35, w: 0.42, top: 0.12, bottom: -0.5 }, { z: -1.9, w: 0.55, top: 0.2, bottom: -0.68 }, { z: -1.05, w: 0.58, top: 0.27, bottom: -0.74 },
      { z: 1.1, w: 0.58, top: 0.3, bottom: -0.7 }, { z: 2.6, w: 0.36, top: 0.22, bottom: -0.45 }, { z: 4.9, w: 0.1, top: 0.1, bottom: -0.12 },
    ],
    glass: { z0: -1.15, z1: 1.35, y0: 0.24, y1: 0.86, w: 0.55, wBack: 0.4, front: 0.65 },
    wing: { z: -0.45, y: 0.9, chord: 1.5, span: 10.9, tip: 0.75, round: false, dihedral: 0.03 },
    tail: { z: 4.2, y: 0.05, span: 3.4, chord: 0.95, finHeight: 1.5, finChord: 1.1, finSweep: 0.75, round: false },
    prop: { z: -2.45, r: 0.95, blades: 2, spinner: 0.2, y: -0.18 },
    strut: { x: 2.4, z: -0.15 },
    wheel: 0.24, freeWheel: 0.22,
    tailColor: '#ffffff',
    paint(c, w, h) {
      c.fillStyle = '#fbfbf7';
      c.fillRect(0, 0, w, h);
      fill(c, '#ff3b3b', [[0, h * 0.5], [w * 0.55, h * 0.5], [w, h * 0.3], [w, h * 0.42], [w * 0.6, h * 0.68], [0, h * 0.68]]);
      fill(c, '#1b3f86', [[0, h * 0.72], [w * 0.6, h * 0.72], [w, h * 0.46], [w, h * 0.52], [w * 0.6, h * 0.82], [0, h * 0.82]]);
      c.fillStyle = '#1b3f86';
      c.font = `italic 900 ${h * 0.3}px Arial Black, Arial, sans-serif`;
      c.fillText('SPIDI', w * 0.56, h * 0.36);
    },
    fin(c, w, h) {
      c.fillStyle = '#ff3b3b';
      c.fillRect(0, 0, w, h);
      cross(c, w * 0.55, h * 0.45, h * 0.32);
    },
    wingTop(c, w, h) {
      c.fillStyle = '#fbfbf7';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ff3b3b';
      c.fillRect(0, 0, w * 0.09, h);
      c.fillRect(w * 0.91, 0, w * 0.09, h);
    },
  },
  piper: {
    box: 3.4,
    body: [
      { z: -1.95, w: 0.28, top: 0.05, bottom: -0.45 }, { z: -1.75, w: 0.4, top: 0.16, bottom: -0.58 }, { z: -1.15, w: 0.4, top: 0.24, bottom: -0.68 },
      { z: 0.9, w: 0.38, top: 0.24, bottom: -0.66 }, { z: 2.4, w: 0.27, top: 0.24, bottom: -0.44 }, { z: 4.45, w: 0.05, top: 0.05, bottom: -0.16 },
    ],
    glass: { z0: -1.0, z1: 1.75, y0: 0.18, y1: 0.82, w: 0.37, wBack: 0.28, front: 0.55 },
    wing: { z: -0.35, y: 0.86, chord: 1.6, span: 10.7, tip: 1, round: true, dihedral: 0.015 },
    tail: { z: 3.95, y: 0.02, span: 2.9, chord: 1.0, finHeight: 1.25, finChord: 1.05, finSweep: 0.35, round: true },
    prop: { z: -2.02, r: 0.92, blades: 2, spinner: 0.08, y: -0.1 },
    strut: { x: 2.7, z: 0.0 },
    wheel: 0.33, freeWheel: 0.1,
    tailColor: '#fafaf5',
    paint(c, w, h) {
      c.fillStyle = '#fafaf5';
      c.fillRect(0, 0, w, h);
      // rainbow, rising from below the tail to the engine cowling
      RAINBOW.forEach((color, i) => {
        const y0 = h * (0.2 + i * 0.1), end = w * (0.17 + i * 0.022), t = h * 0.1;
        fill(c, color, [[end, y0], [end + w * 0.012, y0 + t], [w * (0.79 - i * 0.055), h * 1.0], [w * (0.85 - i * 0.055), h * 1.0]]);
      });
      c.fillStyle = '#c8102e';
      c.fillRect(w * 0.125, h * 0.2, w * 0.03, h * 0.16);
      c.fillStyle = '#15171c';
      c.font = `bold ${h * 0.3}px Arial, sans-serif`;
      c.fillText('HB-ODH', w * 0.62, h * 0.42);
    },
    fin(c, w, h) {
      c.fillStyle = '#fafaf5';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e2231a';
      c.fillRect(0, h * 0.27, w, h * 0.42);
      cross(c, w * 0.6, h * 0.48, h * 0.28);
    },
    wingTop(c, w, h) {
      c.fillStyle = '#fafaf5';
      c.fillRect(0, 0, w, h);
      for (const s of [0, 1]) RAINBOW.slice().reverse().forEach((color, i) => {
        c.fillStyle = color;
        const x = 0.2 + i * 0.012;
        c.fillRect(w * (s ? 1 - x - 0.012 : x), 0, w * 0.0125, h);
      });
    },
    extra(g, m) {
      // open cylinders of the flat four
      for (const sx of [-1, 1]) for (const z of [-1.72, -1.45]) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 10), m.dark);
        c.rotation.z = Math.PI / 2;
        c.position.set(sx * 0.46, -0.08, z);
        g.add(c);
      }
    },
  },
  porter: {
    box: 4,
    body: [
      { z: -4.35, w: 0.24, top: 0.12, bottom: -0.36 }, { z: -3.6, w: 0.36, top: 0.24, bottom: -0.56 }, { z: -2.2, w: 0.52, top: 0.34, bottom: -0.8 },
      { z: -1.2, w: 0.62, top: 0.42, bottom: -0.95 }, { z: 2.1, w: 0.62, top: 0.62, bottom: -0.9 }, { z: 4.0, w: 0.4, top: 0.42, bottom: -0.65 }, { z: 6.3, w: 0.12, top: 0.2, bottom: -0.4 },
    ],
    glass: { z0: -2.05, z1: 0.0, y0: 0.32, y1: 0.98, w: 0.6, wBack: 0.6, front: 0.75 },
    wing: { z: -0.4, y: 1.02, chord: 1.9, span: 15.87, tip: 1, round: false, dihedral: 0.02 },
    tail: { z: 5.7, y: 0.12, span: 5.2, chord: 1.25, finHeight: 2.1, finChord: 1.45, finSweep: 0.3, round: false },
    prop: { z: -4.45, r: 1.28, blades: 3, spinner: 0.27, y: -0.12 },
    strut: { x: 3.1, z: -0.35 },
    wheel: 0.42, freeWheel: 0.2,
    tailColor: '#f7f7f4',
    wingUnder: '#d3202c',
    paint(c, w, h) {
      c.fillStyle = '#f7f7f4';
      c.fillRect(0, 0, w, h);
      // red belly rising towards the tail, thin line above
      fill(c, '#d3202c', [[w * 0.26, h], [w * 0.33, h * 0.68], [w, h * 0.55], [w, h]]);
      fill(c, '#d3202c', [[w * 0.1, h * 0.58], [w * 0.4, h * 0.52], [w, h * 0.36], [w, h * 0.44], [w * 0.4, h * 0.59], [w * 0.1, h * 0.61]]);
      c.fillStyle = '#a3162a';
      c.font = `italic bold ${h * 0.2}px Georgia, serif`;
      c.fillText('Felix', w * 0.14, h * 0.38);
    },
    fin(c, w, h) {
      c.fillStyle = '#f7f7f4';
      c.fillRect(0, 0, w, h);
      fill(c, '#d3202c', [[0, h], [w * 0.55, h * 0.62], [w * 0.95, 0], [w, 0], [w, h]]);
      c.strokeStyle = '#d3202c';
      c.lineWidth = w * 0.035;
      c.beginPath();
      c.moveTo(w * 0.2, h * 0.72);
      c.quadraticCurveTo(w * 0.62, h * 0.45, w * 0.8, 0);
      c.stroke();
      cross(c, w * 0.74, h * 0.72, h * 0.26);
      c.fillStyle = '#15171c';
      c.font = `bold ${h * 0.12}px Arial, sans-serif`;
      c.fillText('V-622', w * 0.12, h * 0.16);
    },
    wingTop(c, w, h) {
      c.fillStyle = '#f7f7f4';
      c.fillRect(0, 0, w, h);
      for (const s of [0, 1]) {
        const x = (v: number) => (s ? 1 - v : v) * w;
        fill(c, '#d3202c', [[x(0), 0], [x(0.16), 0], [x(0.08), h], [x(0), h]]);
        fill(c, '#d3202c', [[x(0.19), 0], [x(0.21), 0], [x(0.13), h], [x(0.11), h]]);
      }
    },
    extra(g, m) {
      for (const sx of [-1, 1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 8), m.dark);
        pipe.rotation.x = Math.PI / 2 - 0.3;
        pipe.position.set(sx * 0.38, 0.0, -3.7);
        g.add(pipe);
        // cabin windows
        for (const z of [0.55, 1.35]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.62), m.glass);
          win.position.set(sx * 0.625, 0.25, z);
          g.add(win);
        }
      }
    },
  },
};

/** Fuselage from cross-sections; u along the length (0 nose), v from top to bottom, the same on both sides. */
function loft(st: Station[], box: number) {
  const n = 24, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const z0 = st[0].z, len = st[st.length - 1].z - z0;
  const lo = Math.min(...st.map((s) => s.bottom)), hi = Math.max(...st.map((s) => s.top));
  const ring = (s: Station, k = 1) => {
    const mid = (s.top + s.bottom) / 2, h = ((s.top - s.bottom) / 2) * k;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * Math.PI, sx = Math.sin(a), cy = Math.cos(a), e = 2 / box;
      const x = Math.sign(sx) * Math.abs(sx) ** e * s.w * k, y = mid + Math.sign(cy) * Math.abs(cy) ** e * h;
      pos.push(x, y, s.z);
      uv.push((s.z - z0) / len, (y - lo) / (hi - lo));
    }
  };
  ring(st[0], 0.01);
  st.forEach((s) => ring(s));
  ring(st[st.length - 1], 0.01);
  for (let r = 0; r < st.length + 1; r++)
    for (let i = 0; i < n; i++) {
      const a = r * (n + 1) + i, b = a + n + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The writing must read from left to right on both sides: the texture is mirrored on the right half. */
function bodyMeshes(look: Look) {
  const g = loft(look.body, look.box), src = g.index!.array, pos = g.attributes.position, left: number[] = [], right: number[] = [];
  for (let i = 0; i < src.length; i += 3) {
    const x = pos.getX(src[i]) + pos.getX(src[i + 1]) + pos.getX(src[i + 2]);
    (x < 0 ? left : right).push(src[i], src[i + 1], src[i + 2]);
  }
  return [left, right].map((idx, side) => {
    const part = g.clone().setIndex(idx);
    const tex = canvas(1024, 256, (c, w, h) => {
      look.paint(c, w, h);
      if (!side) return;
      // right side: same stripes, but letters turned back: mirror the picture region by region
      mirrorText(c, w, h, look);
    });
    return new THREE.Mesh(part, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, side: THREE.DoubleSide }));
  });
}

/** Paints the right side: letters are drawn mirrored so that they read correctly there. */
function mirrorText(c: CanvasRenderingContext2D, w: number, h: number, look: Look) {
  const real = c.fillText.bind(c);
  c.fillText = (t: string, x: number, y: number) => {
    const m = c.measureText(t).width;
    c.save();
    c.translate(x + m, 0);
    c.scale(-1, 1);
    real(t, 0, y);
    c.restore();
  };
  look.paint(c, w, h);
}

/** Flat slab with rounded leading edge; origin at the leading edge centre. */
function slab(span: number, chord: number, thick: number, tip: number, round: boolean) {
  const s = new THREE.Shape(), b = span / 2, ct = chord * tip;
  s.moveTo(-b + (round ? chord * 0.35 : 0), 0);
  s.lineTo(b - (round ? chord * 0.35 : 0), 0);
  if (round) s.bezierCurveTo(b + 0.05, 0, b + 0.05, -chord * 0.8, b - chord * 0.6, -chord);
  else {
    s.lineTo(b, -(chord - ct) * 0.4);
    s.lineTo(b, -(chord - ct) * 0.4 - ct);
  }
  s.lineTo(-b + (round ? chord * 0.6 : 0), round ? -chord : -(chord - ct) * 0.4 - ct);
  if (round) s.bezierCurveTo(-b - 0.05, -chord * 0.8, -b - 0.05, 0, -b + chord * 0.35, 0);
  else s.lineTo(-b, -(chord - ct) * 0.4);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.4, bevelThickness: thick * 0.35, bevelSegments: 2, curveSegments: 8 });
  // shape plane x/−y → x/z, top side up
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / span + 0.5, 1 - p.getZ(i) / chord);
  return g;
}

function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, flat = 1) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.scale.z = flat;
  return m;
}

export class AircraftModel {
  readonly root = new THREE.Group();
  private prop = new THREE.Group();
  private disc: THREE.Mesh;
  private blades = new THREE.Group();
  private ailerons: THREE.Object3D[] = [];
  private flaps: THREE.Object3D[] = [];
  private elevator: THREE.Object3D;
  private rudder: THREE.Object3D;
  private spin = 0;

  constructor(spec: AircraftSpec) {
    const look = LOOKS[spec.id] ?? LOOKS.trainer, { root } = this, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const std = (color: string | number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const m: Materials = {
      white: std(look.tailColor), dark: std(0x22252b), metal: std(0xb9c0c8, 0.35, 0.6), tire: std(0x16171a, 0.9), red: std(0xd3202c),
      glass: new THREE.MeshStandardMaterial({ color: 0x17324a, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.62 }),
    };
    root.add(...bodyMeshes(look));

    // ---------- cabin: glass prism with sloped front and rear
    const g = look.glass, cab = new THREE.BufferGeometry();
    const f0 = g.z0, f1 = g.z0 + g.front, b1 = g.z1 - 0.5, b0 = g.z1;
    const c = [[-g.w, g.y0, f0], [g.w, g.y0, f0], [g.w * 0.85, g.y1, f1], [-g.w * 0.85, g.y1, f1], [-g.wBack, g.y0, b0], [g.wBack, g.y0, b0], [g.wBack * 0.9, g.y1, b1], [-g.wBack * 0.9, g.y1, b1]].flat();
    cab.setAttribute('position', new THREE.Float32BufferAttribute(c, 3));
    cab.setIndex([0, 2, 1, 0, 3, 2, 0, 4, 7, 0, 7, 3, 1, 6, 5, 1, 2, 6, 4, 5, 6, 4, 6, 7]);
    const cabin = cab.toNonIndexed();
    cabin.computeVertexNormals();
    (m.glass as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    root.add(new THREE.Mesh(cabin, m.glass));
    for (const sx of [-1, 1]) {
      root.add(rod(V(sx * g.w, g.y0, f0), V(sx * g.w * 0.85, g.y1, f1), 0.03, m.white));
      root.add(rod(V(sx * g.w * 0.92, g.y0, f1 + 0.55), V(sx * g.w * 0.86, g.y1, f1 + 0.55), 0.03, m.white));
    }

    // ---------- Spidi at the stick: red cap, friendly face
    const head = new THREE.Group();
    const skin = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), std(0xf0b98d));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.red);
    cap.position.y = 0.03;
    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.15), m.red);
    peak.position.set(0, 0.05, -0.19);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.4, 10), std(0x1b3f86));
    torso.position.y = -0.33;
    head.add(skin, cap, peak, torso);
    head.position.set(g.w > 0.45 ? -0.22 : 0, g.y0 + 0.28, f1 + 0.25);
    root.add(head);

    // ---------- wing with ailerons and flaps
    const w = look.wing, thick = w.chord * 0.1;
    const wingTex = canvas(1024, 128, look.wingTop);
    const top = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.5 });
    const wing = new THREE.Group();
    wing.position.set(0, w.y, w.z);
    const fixed = new THREE.Mesh(slab(w.span, w.chord * 0.78, thick, w.tip === 1 ? 1 : 0.85, w.round), top);
    wing.add(fixed);
    if (look.wingUnder) {
      const under = new THREE.Mesh(new THREE.BoxGeometry(w.span * 0.98, 0.01, w.chord * 0.74), std(look.wingUnder));
      under.position.set(0, -thick * 0.4, w.chord * 0.39);
      wing.add(under);
    }
    const surface = (x0: number, x1: number, chord: number, mat: THREE.Material) => {
      const hinge = new THREE.Group(), s = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, thick * 0.55, chord).translate(0, 0, chord / 2), mat);
      hinge.add(s);
      hinge.position.set((x0 + x1) / 2, thick * 0.5, w.chord * 0.78);
      return hinge;
    };
    const b = w.span / 2, inner = 0.75, tipGap = w.round ? w.chord * 0.6 : 0.15;
    for (const sx of [-1, 1]) {
      const at = (a: number, z: number) => (sx > 0 ? surface(a, z, w.chord * 0.24, m.white) : surface(-z, -a, w.chord * 0.24, m.white));
      const flap = at(inner, b * 0.55), ail = at(b * 0.56, b - tipGap);
      this.flaps.push(flap);
      this.ailerons.push(ail);
      wing.add(flap, ail);
      root.add(rod(V(sx * 0.5, look.body[2].bottom + 0.1, look.strut.z), V(sx * look.strut.x, w.y + 0.02, look.strut.z), 0.055, m.white, 1.8));
      if (spec.id === 'piper') root.add(rod(V(sx * 0.5, look.body[2].bottom + 0.1, look.strut.z), V(sx * look.strut.x, w.y + 0.02, look.strut.z + 0.85), 0.045, m.white, 1.8));
    }
    root.add(wing);

    // ---------- tail
    const t = look.tail, tail = new THREE.Mesh(slab(t.span, t.chord * 0.55, 0.05, 1, t.round), m.white);
    tail.position.set(0, t.y, t.z);
    this.elevator = new THREE.Group();
    this.elevator.position.set(0, t.y + 0.025, t.z + t.chord * 0.55);
    this.elevator.add(new THREE.Mesh(new THREE.BoxGeometry(t.span * 0.94, 0.045, t.chord * 0.45).translate(0, 0, t.chord * 0.225), spec.id === 'porter' ? m.red : m.white));
    root.add(tail, this.elevator);

    const finShape = new THREE.Shape(), fh = t.finHeight, fc = t.finChord, rud = 0.42;
    // fin in the plane x = along, y = up; one texture over fin and rudder
    finShape.moveTo(-0.35, 0);
    if (t.round) finShape.bezierCurveTo(fc * 0.1, fh * 0.5, fc * 0.15, fh, fc * (1 - rud), fh);
    else {
      finShape.lineTo(0.05, fh * 0.12);
      finShape.lineTo(t.finSweep, fh);
      finShape.lineTo(Math.max(t.finSweep + 0.02, fc * (1 - rud)) + (t.finSweep > 0.5 ? 0.25 : 0), fh);
    }
    finShape.lineTo(fc * (1 - rud), 0);
    const rudShape = new THREE.Shape(), lean = t.finSweep > 0.5 ? 0.28 : 0;
    rudShape.moveTo(0, -0.1);
    rudShape.lineTo(lean, fh);
    if (t.round) rudShape.bezierCurveTo(fc * rud * 1.1, fh, fc * rud * 1.15, fh * 0.2, fc * rud * 0.7, -0.1);
    else {
      rudShape.lineTo(lean + fc * rud * 0.9, fh);
      rudShape.lineTo(fc * rud, -0.1);
    }
    const vertical = (s: THREE.Shape, x0: number) => {
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 10 }), p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x0 + 0.35) / (fc + 0.35 + lean), p.getY(i) / fh);
      // x → z (backwards), thickness across
      return geo.translate(0, 0, -0.03).rotateY(-Math.PI / 2);
    };
    const side = (flip: boolean) => new THREE.MeshStandardMaterial({
      map: canvas(256, 256, (cc, cw, ch) => {
        if (flip) mirrorText(cc, cw, ch, { ...look, paint: look.fin });
        else look.fin(cc, cw, ch);
      }), roughness: 0.5,
    });
    const paintL = side(false), paintR = side(true);
    const twoSided = (geo: THREE.BufferGeometry) => {
      // faces looking right get the mirrored writing
      const flat = geo.index ? geo.toNonIndexed() : geo, nor = flat.attributes.normal, lists: number[][] = [[], []];
      for (let i = 0; i < nor.count; i += 3) lists[nor.getX(i) > 0.5 ? 1 : 0].push(i, i + 1, i + 2);
      return lists.map((l, i) => new THREE.Mesh(flat.clone().setIndex(l), i ? paintR : paintL));
    };
    const fin = new THREE.Group();
    fin.position.set(0, t.y, t.z + t.chord * 0.55 - fc * (1 - rud));
    fin.add(...twoSided(vertical(finShape, 0)));
    this.rudder = new THREE.Group();
    this.rudder.position.set(0, t.y, t.z + t.chord * 0.55);
    this.rudder.add(...twoSided(vertical(rudShape, fc * (1 - rud))));
    root.add(fin, this.rudder);

    // ---------- landing gear
    spec.wheels.forEach((p, i) => {
      const r = i < 2 ? look.wheel : look.freeWheel, tire = new THREE.Group();
      const rubber = new THREE.Mesh(new THREE.TorusGeometry(r * 0.68, r * 0.32, 10, 20), m.tire), hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.3, 12), m.metal);
      hub.rotation.x = Math.PI / 2;
      tire.add(rubber, hub);
      tire.rotation.y = Math.PI / 2;
      tire.position.set(p.x, p.y + r, p.z);
      root.add(tire);
      const axle = V(p.x * 0.88, p.y + r, p.z);
      if (i < 2) {
        root.add(rod(axle, V(Math.sign(p.x) * 0.3, look.body[2].bottom + 0.15, p.z), 0.05, m.white));
        if (spec.id !== 'trainer') root.add(rod(axle, V(Math.sign(p.x) * 0.35, look.body[2].bottom + 0.15, p.z + 0.85), 0.04, m.white));
        if (spec.id === 'porter') root.add(rod(axle, V(Math.sign(p.x) * 0.62, 0.2, p.z - 0.1), 0.05, m.white));
      } else root.add(rod(V(0, p.y + r, p.z), V(0, p.y + r + (p.z > 0 ? 0.35 : 0.75), p.z - (p.z > 0 ? 0.5 : 0)), 0.04, m.dark));
    });

    // ---------- propeller
    const p = look.prop;
    this.prop.position.set(0, p.y, p.z);
    for (let i = 0; i < p.blades; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, p.r, 0.035).translate(0, p.r / 2, 0), m.dark), arm = new THREE.Group();
      const tipMark = new THREE.Mesh(new THREE.BoxGeometry(0.155, p.r * 0.1, 0.04).translate(0, p.r * 0.95, 0), new THREE.MeshStandardMaterial({ color: 0xffd23f }));
      blade.rotation.y = tipMark.rotation.y = 0.35;
      arm.add(blade, tipMark);
      arm.rotation.z = (i / p.blades) * Math.PI * 2;
      this.blades.add(arm);
    }
    const spinner = new THREE.Mesh(new THREE.SphereGeometry(p.spinner, 14, 10).scale(1, 1, 1.5), m.metal);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40), new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    this.prop.add(this.blades, spinner, this.disc);
    root.add(this.prop);
    look.extra?.(root, m);

    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== this.disc) o.castShadow = o.receiveShadow = true;
    });
  }

  /** Moves propeller and control surfaces. */
  animate(st: FlightState, c: Controls, dt: number) {
    const k = Math.min(1, dt * 12), ease = (o: THREE.Object3D, axis: 'x' | 'y', to: number) => (o.rotation[axis] += (to - o.rotation[axis]) * k);
    this.ailerons.forEach((a, i) => ease(a, 'x', (i ? -1 : 1) * c.roll * 0.35));
    this.flaps.forEach((f) => (f.rotation.x = st.flaps * 0.6));
    ease(this.elevator, 'x', -c.pitch * 0.4);
    ease(this.rudder, 'y', c.yaw * 0.4);
    const turns = st.crashed ? 0 : 1.2 + st.power * 9;
    this.spin += turns * dt * Math.PI * 2;
    this.blades.rotation.z = this.spin;
    this.blades.visible = turns < 5 || st.crashed;
    this.disc.visible = !this.blades.visible || turns > 2;
  }

  dispose() {
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        m.map?.dispose();
        m.dispose();
      }
    });
  }
}
