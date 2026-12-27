import * as THREE from 'three';
import { LIVERIES, type AircraftSpec, type FlightState, type Controls } from '@spidi-flight/shared';
import { lowGraphics } from '../renderer';
import { fuselage, hoop, ribAt, smoothStations, wing as wingPart, wingRibs, type Rib, type Station } from './loft';

/**
 * Aircraft built from code (concept 8): lofted fuselage, wings with moving surfaces, painted textures.
 * Body axes as in the physics: x right, y up, nose at −z, origin at the centre of mass.
 */
interface Look {
  body: Station[];
  /** exponent of the cross-section: 2 = ellipse, larger = boxier */
  box: number;
  glass: { z0: number; z1: number; y0: number; y1: number; w: number; wBack: number; front: number };
  wing: { z: number; y: number; chord: number; span: number; tip: number; round: boolean; dihedral: number };
  tail: { z: number; y: number; span: number; chord: number; finHeight: number; finChord: number; finSweep: number; round: boolean };
  prop: { z: number; r: number; blades: number; spinner: number; y: number };
  strut: { x: number; z: number } | null;
  /** round canopy of one piece without a roof */
  bubble?: boolean;
  /** fairings around the main wheels */
  pants?: boolean;
  wheel: number;
  freeWheel: number;
  paint: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  fin: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  wingTop: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  wingUnder?: string;
  tailColor: string;
  extra?: (g: THREE.Group, m: Materials) => void;
}

type Materials = Record<'white' | 'dark' | 'metal' | 'glass' | 'tire' | 'red' | 'seat', THREE.Material>;

export function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  const c = el.getContext('2d')!;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const fill = (c: CanvasRenderingContext2D, color: string, pts: [number, number][]) => {
  c.fillStyle = color;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};

/** Swiss cross without the shield, centred. */
export function cross(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.fillStyle = '#fff';
  c.fillRect(x - s / 2, y - s / 6, s, s / 3);
  c.fillRect(x - s / 6, y - s / 2, s / 3, s);
}

const RAINBOW = ['#e2231a', '#f26a1b', '#ffd21f', '#1fa77a', '#1766b5', '#3b2a55'];

const LOOKS: Record<string, Look> = {
  trainer: {
    box: 3,
    body: [
      { z: -2.32, w: 0.36, top: 0.06, bottom: -0.44 }, { z: -2.1, w: 0.47, top: 0.13, bottom: -0.58 }, { z: -1.7, w: 0.55, top: 0.2, bottom: -0.69 }, { z: -1.05, w: 0.58, top: 0.27, bottom: -0.74 },
      { z: 1.1, w: 0.58, top: 0.3, bottom: -0.7 }, { z: 2.6, w: 0.36, top: 0.22, bottom: -0.45 }, { z: 4.9, w: 0.1, top: 0.1, bottom: -0.12 },
    ],
    glass: { z0: -1.15, z1: 1.35, y0: 0.24, y1: 0.86, w: 0.55, wBack: 0.4, front: 0.65 },
    wing: { z: -0.45, y: 0.9, chord: 1.5, span: 10.9, tip: 0.75, round: false, dihedral: 0.03 },
    tail: { z: 4.2, y: 0.05, span: 3.4, chord: 0.95, finHeight: 1.5, finChord: 1.1, finSweep: 0.75, round: false },
    prop: { z: -2.45, r: 0.95, blades: 2, spinner: 0.2, y: -0.18 },
    strut: { x: 2.4, z: -0.15 },
    wheel: 0.24, freeWheel: 0.22, pants: true,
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
      { z: -1.9, w: 0.27, top: 0.04, bottom: -0.42 }, { z: -1.72, w: 0.36, top: 0.13, bottom: -0.55 }, { z: -1.5, w: 0.4, top: 0.18, bottom: -0.61 }, { z: -1.15, w: 0.4, top: 0.24, bottom: -0.68 },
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
      { z: -4.3, w: 0.27, top: 0.13, bottom: -0.38 }, { z: -4.05, w: 0.31, top: 0.17, bottom: -0.45 }, { z: -3.6, w: 0.36, top: 0.24, bottom: -0.56 }, { z: -2.2, w: 0.52, top: 0.34, bottom: -0.8 },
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

/** Rays of the sun behind the wing, for the aerobatic aircraft. */
function rays(c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, color: string) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = a + Math.PI / n;
    fill(c, color, [[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(b) * r, y + Math.sin(b) * r]]);
  }
}
LOOKS.aerobat = {
  box: 2.5,
  body: [
    { z: -2.05, w: 0.34, top: 0.1, bottom: -0.36 }, { z: -1.85, w: 0.44, top: 0.2, bottom: -0.46 }, { z: -1.4, w: 0.47, top: 0.27, bottom: -0.52 }, { z: -0.8, w: 0.46, top: 0.3, bottom: -0.54 },
    { z: 0.9, w: 0.42, top: 0.3, bottom: -0.48 }, { z: 2.3, w: 0.26, top: 0.24, bottom: -0.3 }, { z: 4.15, w: 0.06, top: 0.12, bottom: -0.08 },
  ],
  glass: { z0: -0.75, z1: 1.5, y0: 0.26, y1: 0.74, w: 0.34, wBack: 0.24, front: 0.6 },
  wing: { z: -0.75, y: -0.12, chord: 1.62, span: 7.6, tip: 0.6, round: false, dihedral: 0 },
  tail: { z: 3.5, y: 0.1, span: 2.7, chord: 0.95, finHeight: 1.25, finChord: 1.1, finSweep: 0.45, round: false },
  prop: { z: -2.2, r: 0.98, blades: 3, spinner: 0.24, y: -0.12 },
  strut: null, pants: true,
  wheel: 0.2, freeWheel: 0.09,
  tailColor: '#ffd21f',
  paint(c, w, h) {
    c.fillStyle = '#ffd21f';
    c.fillRect(0, 0, w, h);
    fill(c, '#123a6b', [[0, h * 0.62], [w * 0.4, h * 0.6], [w, h * 0.2], [w, h], [0, h]]);
    fill(c, '#ff3b3b', [[0, h * 0.54], [w * 0.4, h * 0.52], [w, h * 0.1], [w, h * 0.2], [w * 0.4, h * 0.6], [0, h * 0.62]]);
    c.fillStyle = '#ffffff';
    c.font = `italic 900 ${h * 0.24}px Arial Black, Arial, sans-serif`;
    c.fillText('SPIDI', w * 0.5, h * 0.82);
  },
  fin(c, w, h) {
    c.fillStyle = '#123a6b';
    c.fillRect(0, 0, w, h);
    fill(c, '#ff3b3b', [[0, h], [w, h * 0.35], [w, h * 0.6], [w * 0.4, h]]);
    cross(c, w * 0.6, h * 0.32, h * 0.26);
  },
  wingTop(c, w, h) {
    c.fillStyle = '#ffd21f';
    c.fillRect(0, 0, w, h);
    for (const s of [0, 1]) {
      const x = s ? w : 0;
      fill(c, '#123a6b', [[x, 0], [x + (s ? -1 : 1) * w * 0.2, 0], [x + (s ? -1 : 1) * w * 0.1, h], [x, h]]);
    }
    rays(c, w / 2, h, w * 0.32, 26, '#ff3b3b');
  },
};

LOOKS.glider = {
  box: 2.1,
  body: [
    { z: -2.75, w: 0.06, top: -0.12, bottom: -0.26 }, { z: -2.45, w: 0.2, top: 0, bottom: -0.42 }, { z: -1.8, w: 0.31, top: 0.13, bottom: -0.54 }, { z: -0.9, w: 0.34, top: 0.24, bottom: -0.56 },
    { z: 0.2, w: 0.3, top: 0.36, bottom: -0.42 }, { z: 1.4, w: 0.15, top: 0.26, bottom: -0.12 }, { z: 4.2, w: 0.08, top: 0.2, bottom: 0.02 },
  ],
  glass: { z0: -2.0, z1: -0.1, y0: 0.08, y1: 0.42, w: 0.27, wBack: 0.24, front: 0.9 },
  wing: { z: -0.35, y: 0.33, chord: 0.86, span: 15, tip: 0.5, round: false, dihedral: 0.045 },
  tail: { z: 3.75, y: 0.24, span: 2.6, chord: 0.55, finHeight: 1.25, finChord: 0.85, finSweep: 0.3, round: false },
  prop: { z: -2.8, r: 0.1, blades: 0, spinner: 0.01, y: -0.18 },
  strut: null, wheel: 0.2, freeWheel: 0.09,
  tailColor: '#ffffff',
  paint(c, w, h) {
    c.fillStyle = '#fbfbf7';
    c.fillRect(0, 0, w, h);
    fill(c, '#ff3b3b', [[0, h * 0.55], [w * 0.5, h * 0.62], [w, h * 0.5], [w, h * 0.62], [w * 0.5, h * 0.74], [0, h * 0.68]]);
    c.fillStyle = '#1b3f86';
    c.font = `italic 900 ${h * 0.26}px Arial Black, Arial, sans-serif`;
    c.fillText('SPIDI', w * 0.36, h * 0.5);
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
    c.fillRect(0, 0, w * 0.07, h);
    c.fillRect(w * 0.93, 0, w * 0.07, h);
  },
};

LOOKS.racer = {
  box: 2.5,
  body: [
    { z: -2.1, w: 0.32, top: 0.1, bottom: -0.38 }, { z: -1.85, w: 0.41, top: 0.19, bottom: -0.48 }, { z: -1.35, w: 0.43, top: 0.25, bottom: -0.53 }, { z: -0.7, w: 0.41, top: 0.28, bottom: -0.52 },
    { z: 0.8, w: 0.36, top: 0.28, bottom: -0.44 }, { z: 2.2, w: 0.2, top: 0.22, bottom: -0.24 }, { z: 3.95, w: 0.05, top: 0.12, bottom: -0.06 },
  ],
  glass: { z0: -0.6, z1: 1.35, y0: 0.24, y1: 0.68, w: 0.31, wBack: 0.2, front: 0.7 },
  wing: { z: -0.7, y: -0.1, chord: 1.55, span: 7.1, tip: 0.5, round: false, dihedral: 0 },
  tail: { z: 3.3, y: 0.1, span: 2.5, chord: 0.9, finHeight: 1.2, finChord: 1.05, finSweep: 0.55, round: false },
  prop: { z: -2.25, r: 0.95, blades: 3, spinner: 0.26, y: -0.12 },
  strut: null, pants: true, bubble: true,
  wheel: 0.19, freeWheel: 0.08,
  tailColor: '#12161f',
  wingUnder: '#ff7a1a',
  paint(c, w, h) {
    c.fillStyle = '#12161f';
    c.fillRect(0, 0, w, h);
    fill(c, '#ff7a1a', [[0, h * 0.3], [w * 0.3, h * 0.55], [w, h * 0.42], [w, h * 0.7], [w * 0.4, h], [0, h]]);
    fill(c, '#25d0c8', [[0, h * 0.2], [w * 0.3, h * 0.46], [w, h * 0.33], [w, h * 0.42], [w * 0.3, h * 0.55], [0, h * 0.3]]);
    c.fillStyle = '#ffffff';
    c.font = `italic 900 ${h * 0.26}px Arial Black, Arial, sans-serif`;
    c.fillText('SPIDI', w * 0.4, h * 0.76);
  },
  fin(c, w, h) {
    c.fillStyle = '#ff7a1a';
    c.fillRect(0, 0, w, h);
    fill(c, '#12161f', [[0, h], [w * 0.3, 0], [w * 0.55, 0], [w * 0.3, h]]);
    c.fillStyle = '#ffffff';
    c.font = `italic 900 ${h * 0.4}px Arial Black, Arial, sans-serif`;
    c.fillText('7', w * 0.58, h * 0.6);
  },
  wingTop(c, w, h) {
    c.fillStyle = '#12161f';
    c.fillRect(0, 0, w, h);
    for (const s of [0, 1]) {
      const x = (v: number) => (s ? 1 - v : v) * w;
      fill(c, '#ff7a1a', [[x(0), 0], [x(0.2), 0], [x(0.13), h], [x(0), h]]);
      fill(c, '#25d0c8', [[x(0.22), 0], [x(0.25), 0], [x(0.18), h], [x(0.15), h]]);
    }
  },
};

// red with a white line, as the Swiss Air Force flies it
LOOKS.pc21 = {
  box: 2.4,
  body: [
    { z: -4.35, w: 0.25, top: 0.1, bottom: -0.32 }, { z: -4.05, w: 0.32, top: 0.18, bottom: -0.44 }, { z: -3.4, w: 0.4, top: 0.27, bottom: -0.58 }, { z: -2.2, w: 0.46, top: 0.36, bottom: -0.7 },
    { z: -0.8, w: 0.5, top: 0.42, bottom: -0.75 }, { z: 1.4, w: 0.47, top: 0.5, bottom: -0.68 }, { z: 3.2, w: 0.3, top: 0.46, bottom: -0.36 }, { z: 5.7, w: 0.07, top: 0.3, bottom: 0 },
  ],
  glass: { z0: -2.1, z1: 1.85, y0: 0.36, y1: 1.12, w: 0.4, wBack: 0.24, front: 1 },
  wing: { z: -0.75, y: -0.45, chord: 2.15, span: 9.1, tip: 0.5, round: false, dihedral: 0.07 },
  tail: { z: 4.5, y: 0.3, span: 3.7, chord: 1.05, finHeight: 1.75, finChord: 1.35, finSweep: 0.7, round: false },
  prop: { z: -4.5, r: 1.18, blades: 5, spinner: 0.28, y: -0.11 },
  strut: null, bubble: true,
  wheel: 0.27, freeWheel: 0.2,
  tailColor: '#d8121f',
  paint(c, w, h) {
    c.fillStyle = '#d8121f';
    c.fillRect(0, 0, w, h);
    fill(c, '#ffffff', [[w * 0.05, h * 0.6], [w * 0.45, h * 0.58], [w * 0.75, h * 0.42], [w, h * 0.34], [w, h * 0.4], [w * 0.75, h * 0.52], [w * 0.45, h * 0.68], [w * 0.05, h * 0.65]]);
    c.fillStyle = '#ffffff';
    c.font = `bold ${h * 0.09}px Arial, sans-serif`;
    c.fillText('PC-21', w * 0.72, h * 0.66);
  },
  fin(c, w, h) {
    c.fillStyle = '#d8121f';
    c.fillRect(0, 0, w, h);
    cross(c, w * 0.62, h * 0.4, h * 0.26);
  },
  wingTop(c, w, h) {
    c.fillStyle = '#d8121f';
    c.fillRect(0, 0, w, h);
    for (const s of [0, 1]) {
      const x = (v: number) => (s ? 1 - v : v) * w;
      fill(c, '#ffffff', [[x(0.03), 0], [x(0.05), 0], [x(0.12), h], [x(0.1), h]]);
    }
  },
  extra(g, m) {
    // exhausts beside the nose
    for (const sx of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.4, 10), m.dark);
      pipe.rotation.x = Math.PI / 2 - 0.25;
      pipe.position.set(sx * 0.36, -0.02, -3.65);
      g.add(pipe);
    }
  },
};

/** Colours of these aircraft that a livery replaces: base, stripe, second. The others are painted like the real ones. */
const REPAINT: Record<string, Record<string, 'base' | 'stripe' | 'second'>> = {
  trainer: { '#fbfbf7': 'base', '#ffffff': 'base', '#ff3b3b': 'stripe', '#1b3f86': 'second' },
  glider: { '#fbfbf7': 'base', '#ffffff': 'base', '#ff3b3b': 'stripe', '#1b3f86': 'second' },
  aerobat: { '#ffd21f': 'base', '#ff3b3b': 'stripe', '#123a6b': 'second' },
};
/** Can this aircraft wear a livery? */
export const canRepaint = (id: string) => id in REPAINT;

/** Paints with exchanged colours. */
function repainted(c: CanvasRenderingContext2D, swap: (colour: string) => string) {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle')!;
  Object.defineProperty(c, 'fillStyle', { configurable: true, get: () => d.get!.call(c), set: (v: unknown) => d.set!.call(c, typeof v === 'string' ? swap(v) : v) });
}

/** Panel joints, rivets and a door over the paint: small things that show the size. */
export function details(c: CanvasRenderingContext2D, w: number, h: number, joints: number[], door: [number, number] | null) {
  c.strokeStyle = 'rgba(20, 28, 45, 0.28)';
  c.lineWidth = Math.max(1, h / 300);
  for (const u of joints) {
    c.beginPath();
    c.moveTo(u * w, 0);
    c.lineTo(u * w, h);
    c.stroke();
    c.fillStyle = 'rgba(20, 28, 45, 0.22)';
    for (let y = h * 0.03; y < h; y += h * 0.035) c.fillRect(u * w + 4, y, 2, 2);
  }
  if (door) {
    c.lineWidth = Math.max(1.5, h / 200);
    c.strokeRect(door[0] * w, h * 0.28, (door[1] - door[0]) * w, h * 0.56);
    c.fillStyle = 'rgba(30, 36, 50, 0.7)';
    c.fillRect(door[1] * w - w * 0.022, h * 0.42, w * 0.014, h * 0.02);
  }
  // a little dirt towards the belly
  const g = c.createLinearGradient(0, h * 0.7, 0, h);
  g.addColorStop(0, 'rgba(60, 50, 35, 0)');
  g.addColorStop(1, 'rgba(60, 50, 35, 0.22)');
  c.fillStyle = g;
  c.fillRect(0, h * 0.7, w, h * 0.3);
}

const JOINTS: Record<string, { at: number[]; door: [number, number] | null }> = {
  trainer: { at: [0.17, 0.31, 0.5, 0.64, 0.78, 0.9], door: [0.2, 0.33] },
  piper: { at: [0.09, 0.17], door: null },
  glider: { at: [0.3, 0.48, 0.8], door: null },
  aerobat: { at: [0.12, 0.24, 0.6, 0.78], door: null },
  racer: { at: [0.12, 0.24, 0.6, 0.78], door: null },
  pc21: { at: [0.1, 0.2, 0.4, 0.58, 0.72, 0.86], door: null },
  porter: { at: [0.13, 0.24, 0.42, 0.6, 0.72, 0.84], door: [0.27, 0.34] },
};

/** Glossy lacquer; phones get the cheaper material. */
function lacquer(o: THREE.MeshStandardMaterialParameters) {
  const p = { roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.5, ...o };
  return lowGraphics ? new THREE.MeshStandardMaterial(p) : new THREE.MeshPhysicalMaterial({ ...p, clearcoat: 0.45, clearcoatRoughness: 0.12 });
}

/** Splits a geometry by a test on its triangles (index stays, vertices are shared). */
export function split(g: THREE.BufferGeometry, test: (i: number, j: number, k: number) => boolean) {
  const src = g.index!.array, lists: number[][] = [[], []];
  for (let i = 0; i < src.length; i += 3) lists[test(src[i], src[i + 1], src[i + 2]) ? 1 : 0].push(src[i], src[i + 1], src[i + 2]);
  return lists.map((l) => {
    const part = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) part.setAttribute(name, a);
    return part.setIndex(l);
  });
}

/** Paints with the letters mirrored, so that they read correctly on the right side. */
export function mirrored(c: CanvasRenderingContext2D, paint: () => void) {
  const real = c.fillText.bind(c);
  c.fillText = (t: string, x: number, y: number) => {
    const m = c.measureText(t).width;
    c.save();
    c.translate(x + m, 0);
    c.scale(-1, 1);
    real(t, 0, y);
    c.restore();
  };
  paint();
}

function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, flat = 1) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.scale.z = flat;
  return m;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Closes the cut end of a wing part. */
function endCap(r: Rib, c0: number, c1: number, camber: number) {
  const edge = wingPart([r, { ...r, at: r.at + 1e-4 }], c0, c1, camber, () => [0, 0]), up = edge.upper.attributes.position, lo = edge.lower.attributes.position, n = up.count / 2, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) pos.push(up.getX(i), up.getY(i), up.getZ(i), lo.getX(i), lo.getY(i), lo.getZ(i));
  for (let i = 0; i + 1 < n; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

type Add = (g: THREE.BufferGeometry, mat: THREE.Material, x?: number, y?: number, z?: number, to?: THREE.Object3D) => THREE.Mesh;

/** What a picture needs to know of the state. */
export type Shown = Pick<FlightState, 'flaps' | 'crashed' | 'power' | 'gear'>;

export class AircraftModel {
  readonly root = new THREE.Group();
  private prop = new THREE.Group();
  private disc: THREE.Mesh;
  private blades = new THREE.Group();
  private ailerons: THREE.Object3D[] = [];
  /** air brakes of a glider, on top of the wings */
  private spoilers: THREE.Object3D[] = [];
  private flaps: THREE.Object3D[] = [];
  private elevator = new THREE.Group();
  private rudder = new THREE.Group();
  /** retractable wheels */
  private legs = new THREE.Group();
  private beacon: THREE.MeshBasicMaterial;
  private spin = 0;
  private pale = false;
  private swap: (colour: string) => string;
  private time = 0;

  /** `livery`: index in LIVERIES */
  constructor(readonly spec: AircraftSpec, livery = 0) {
    const { paint: colours } = LIVERIES[livery] ?? LIVERIES[0], swap = (v: string) => { const k = REPAINT[spec.id]?.[v]; return colours && k ? colours[k] : v; };
    this.swap = swap;
    const look = LOOKS[spec.id] ?? LOOKS.trainer, { root } = this, std = (color: string | number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const m: Materials = {
      white: lacquer({ color: swap(look.tailColor) }), dark: std(0x1d2026, 0.7), metal: std(0xc4cad2, 0.25, 0.85), tire: std(0x17181b, 0.92), red: lacquer({ color: 0xd3202c }), seat: std(0x4a3b30, 0.9),
      glass: new THREE.MeshStandardMaterial({ color: 0x1a3346, roughness: 0.04, metalness: 0.2, envMapIntensity: 1.6, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
    };
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = root) => {
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(x, y, z);
      to.add(mesh);
      return mesh;
    };

    // ---------- fuselage
    const stations = smoothStations(look.body), body = fuselage(stations, look.box), at = body.attributes.position, lines = JOINTS[spec.id] ?? JOINTS.trainer;
    split(body, (i, j, k) => at.getX(i) + at.getX(j) + at.getX(k) > 0).forEach((part, right) => {
      const map = canvas(2048, 512, (c, w, h) => {
        repainted(c, swap);
        const paint = () => look.paint(c, w, h);
        if (right) mirrored(c, paint);
        else paint();
        details(c, w, h, lines.at, lines.door);
      });
      add(part, lacquer({ map }));
    });

    this.cabin(look, m, add);

    // ---------- wing: real profile, control surfaces hinged behind it
    const w = look.wing, wing = new THREE.Group(), cut = 0.76;
    wing.position.set(0, w.y, w.z);
    const ribs = wingRibs({ span: w.span, chord: w.chord, thick: 0.13, taperFrom: w.tip < 1 ? 0.52 : 1, tipChord: w.tip, round: w.round, dihedral: w.dihedral });
    const wingUv = (x: number, z: number): [number, number] => [x / w.span + 0.5, 1 - z / w.chord];
    const topPaint = lacquer({ map: canvas(2048, 256, (c, cw, ch) => {
      repainted(c, swap);
      look.wingTop(c, cw, ch);
      c.fillStyle = 'rgba(20, 28, 45, 0.13)';
      // ribs under the fabric or rows of rivets
      for (let x = 0; x < cw; x += cw / (w.span * 2.2)) c.fillRect(x, 0, 2, ch);
      c.fillRect(0, ch * 0.3, cw, 2);
    }) });
    const under = look.wingUnder ? lacquer({ color: look.wingUnder }) : topPaint;
    const piece = (from: number, to: number, c0: number, c1: number, parent: THREE.Object3D, gap = 0) => {
      const inner = ribs.filter((r) => r.at > from + 0.01 && r.at < to - 0.01), part = [ribAt(ribs, from), ...inner, ribAt(ribs, to)];
      const g = wingPart(part, c0 + gap, c1, 0.025, wingUv);
      add(g.upper, topPaint, 0, 0, 0, parent);
      add(g.lower, under, 0, 0, 0, parent);
      if (g.wall) add(g.wall, m.dark, 0, 0, 0, parent);
      // caps at the cut ends
      for (const r of [part[0], part[part.length - 1]]) if (Math.abs(r.at) < w.span / 2 - 0.02) add(endCap(r, c0 + gap, c1, 0.025), m.white, 0, 0, 0, parent);
    };
    piece(-w.span / 2, w.span / 2, 0, cut, wing);
    const b = w.span / 2, out = w.round ? b - w.chord * 0.7 : b - 0.12, mid = b * 0.54;
    piece(-0.72, 0.72, cut, 1, wing);
    for (const s of [-1, 1]) {
      piece(...(s < 0 ? [-b, -out] : [out, b]) as [number, number], cut, 1, wing);
      const hinged = (x0: number, x1: number) => {
        // pivot in the hinge line, geometry shifted back by the same amount
        const r = ribAt(ribs, (s * (x0 + x1)) / 2), hinge = new THREE.Group(), inner = new THREE.Group(), z = r.le + cut * r.chord, y = r.y + 0.02 * r.chord;
        hinge.position.set(0, y, z);
        inner.position.set(0, -y, -z);
        piece(Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), cut, 1, inner, 0.012);
        hinge.add(inner);
        wing.add(hinge);
        return hinge;
      };
      this.flaps.push(hinged(0.74, mid - 0.02));
      this.ailerons.push(hinged(mid, out - 0.02));
      // struts with fairings
      if (look.strut) {
        const foot = V(s * (look.body[3].w * 0.92), look.body[3].bottom + 0.14, look.strut.z), top = V(s * look.strut.x, w.y + 0.02 + look.strut.x * w.dihedral, look.strut.z);
        root.add(rod(foot, top, 0.035, m.white, 2.4));
        if (spec.id === 'piper') root.add(rod(foot, top.clone().add(V(0, 0, 0.85)), 0.03, m.white, 2));
      }
      // lamps: red on the left, green on the right
      add(new THREE.SphereGeometry(0.05, 10, 8).scale(1.6, 0.8, 2), new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff2a2a : 0x2aff66 }), s * (b + 0.0), b * w.dihedral + 0.03, w.chord * 0.3, wing);
    }
    if (spec.glider) for (const s of [-1, 1]) {
      const plate = add(new THREE.BoxGeometry(1.4, 0.2, 0.025).translate(0, 0.1, 0), m.red, s * 2.6, 2.6 * w.dihedral + 0.04, w.chord * 0.5, wing);
      plate.rotation.z = s * w.dihedral;
      this.spoilers.push(plate);
    }
    root.add(wing);

    this.tail(look, spec, m, add);
    this.gear(look, spec, m, add);

    // ---------- propeller: twisted blades, blurred when it turns
    const p = look.prop;
    this.prop.position.set(0, p.y, p.z);
    for (let i = 0; i < p.blades; i++) {
      const arm = new THREE.Group(), blade: Rib[] = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, chord = 0.2 * p.r * (0.55 + 1.1 * t - 1.2 * t * t) * (t > 0.95 ? 0.6 : 1);
        blade.push({ at: p.r * (0.08 + 0.92 * t), le: -chord / 2, chord, thick: 0.16 - 0.09 * t, y: 0 });
      }
      const g = wingPart(blade, 0, 1, 0.03, (x) => [x / p.r, 0]);
      for (const part of [g.upper, g.lower]) {
        // turn every rib by the pitch angle: steep at the hub, flat at the tip
        const q = part.attributes.position, col = new Float32Array(q.count * 3);
        for (let v = 0; v < q.count; v++) {
          const a = 0.95 - 0.65 * (q.getX(v) / p.r), y = q.getY(v), z = q.getZ(v), tip = q.getX(v) > p.r * 0.9;
          q.setXYZ(v, q.getX(v), z * Math.cos(a) - y * Math.sin(a), z * Math.sin(a) + y * Math.cos(a));
          col.set(tip ? [0.9, 0.62, 0.05] : [0.03, 0.035, 0.045], v * 3);
        }
        part.setAttribute('color', new THREE.BufferAttribute(col, 3));
        part.computeVertexNormals();
        add(part, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }), 0, 0, 0, arm);
      }
      arm.rotation.z = (i / p.blades) * Math.PI * 2 + 0.4;
      this.blades.add(arm);
    }
    const cone = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => new THREE.Vector2(p.spinner * Math.sqrt(1 - (i / 12) ** 1.7), (i / 12) * p.spinner * 1.7)), 24).rotateX(-Math.PI / 2);
    add(cone, m.metal, 0, 0, 0.02, this.prop);
    const blur = canvas(256, 256, (c) => {
      const g = c.createRadialGradient(128, 128, 10, 128, 128, 127);
      g.addColorStop(0, 'rgba(40,44,52,0.5)');
      g.addColorStop(0.3, 'rgba(40,44,52,0.22)');
      g.addColorStop(0.88, 'rgba(40,44,52,0.16)');
      g.addColorStop(0.9, 'rgba(255,205,60,0.4)');
      g.addColorStop(0.97, 'rgba(255,205,60,0.3)');
      g.addColorStop(1, 'rgba(255,205,60,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
    });
    this.disc = add(new THREE.CircleGeometry(p.r, 48), new THREE.MeshBasicMaterial({ map: blur, transparent: true, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, this.prop);
    root.add(this.prop);
    this.prop.visible = !spec.glider;

    // beacon on the fin
    this.beacon = new THREE.MeshBasicMaterial({ color: 0xff3020 });
    add(new THREE.SphereGeometry(0.055, 10, 8), this.beacon, 0, look.tail.y + look.tail.finHeight + 0.04, look.tail.z + look.tail.chord * 0.42);
    look.extra?.(root, m);

    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== this.disc) {
        o.castShadow = o.material !== m.glass;
        o.receiveShadow = true;
      }
    });
  }

  private cabin(look: Look, m: Materials, add: Add) {
    const g = look.glass, box = look.bubble ? 2.3 : 5, f1 = g.z0 + g.front, low = g.y0 - 0.12;
    const st: Station[] = [
      { z: g.z0, w: g.w * 0.96, top: g.y0 + 0.02, bottom: low }, { z: g.z0 + g.front * 0.55, w: g.w * 0.98, top: g.y0 + (g.y1 - g.y0) * 0.62, bottom: low },
      { z: f1, w: g.w, top: g.y1, bottom: low }, { z: g.z1 - 0.55, w: g.wBack + (g.w - g.wBack) * 0.35, top: g.y1, bottom: low }, { z: g.z1, w: g.wBack, top: g.y0 + 0.06, bottom: low },
    ];
    const fine = smoothStations(st, 4), glass = add(fuselage(fine, box, [0.01, 0.01]), m.glass);
    glass.renderOrder = 2;
    // window frames and roof
    for (const z of look.bubble ? [f1 + 0.02] : [f1 + 0.02, f1 + (g.z1 - 0.55 - f1) * 0.62, g.z1 - 0.5]) add(hoop(fine, box, z, 0.07), m.white);
    if (!look.bubble) for (const s of [-1, 1]) {
      const pts = fine.filter((q) => q.z <= f1 + 0.02).map((q) => V(s * q.w * 0.86, q.top - 0.035, q.z));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.026, 6), m.white);
    }
    if (!look.bubble) add(new THREE.BoxGeometry(g.w * 1.5, 0.05, g.z1 - 0.6 - f1), m.white, 0, g.y1 - 0.01, (f1 + g.z1 - 0.6) / 2);

    // instrument panel and seats
    add(new THREE.BoxGeometry(g.w * 1.7, 0.2, 0.12), m.dark, 0, g.y0 + 0.02, f1 - 0.12);
    const solo = g.w < 0.45, seats = solo ? [[0, f1 + 0.42], [0, f1 + 1.15]] : [[-0.27, f1 + 0.42], [0.27, f1 + 0.42]];
    for (const [x, z] of seats) {
      const back = add(new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).scale(1.1, 1, 0.4), m.seat, x, g.y0 + 0.08, z + 0.16);
      back.rotation.x = 0.15;
    }

    // ---------- Spidi at the stick: red cap, headset, friendly face
    const spidi = new THREE.Group(), std = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    const skin = std(0xf0b98d), blue = std(0x1b3f86), white = std(0xffffff), black = std(0x15171c);
    add(new THREE.SphereGeometry(0.14, 20, 16).scale(0.95, 1.08, 1), skin, 0, 0, 0, spidi);
    add(new THREE.SphereGeometry(0.152, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), m.red, 0, 0.025, 0.008, spidi);
    add(new THREE.CylinderGeometry(0.12, 0.13, 0.018, 20, 1, false, Math.PI * 0.6, Math.PI * 0.8).scale(1, 1, 1.35), m.red, 0, 0.05, -0.07, spidi);
    add(new THREE.SphereGeometry(0.022, 10, 8), skin, 0, -0.01, -0.145, spidi);
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.03, 12, 10).scale(1, 1.15, 0.5), white, s * 0.052, 0.022, -0.124, spidi);
      add(new THREE.SphereGeometry(0.014, 8, 8), black, s * 0.05, 0.02, -0.138, spidi);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14).rotateZ(Math.PI / 2), black, s * 0.145, 0, 0.01, spidi);
      const arm = rod(V(s * 0.16, -0.26, 0), V(s * 0.09, -0.36, -0.3), 0.045, blue);
      spidi.add(arm);
    }
    add(new THREE.TorusGeometry(0.155, 0.012, 6, 20, Math.PI), black, 0, 0.01, 0.01, spidi);
    add(new THREE.CapsuleGeometry(0.15, 0.24, 6, 14).scale(1.1, 1, 0.75), blue, 0, -0.36, 0.02, spidi);
    spidi.position.set(seats[0][0], g.y0 + 0.36, seats[0][1]);
    this.root.add(spidi);
  }

  private tail(look: Look, spec: AircraftSpec, m: Materials, add: Add) {
    const t = look.tail, { root } = this, cut = 0.56;
    const ribs = wingRibs({ span: t.span, chord: t.chord, thick: 0.09, taperFrom: 0.15, tipChord: t.round ? 1 : 0.78, round: t.round, dihedral: 0 });
    const uv = (): [number, number] => [0, 0], h0 = wingPart(ribs, 0, cut, 0, uv);
    for (const g of [h0.upper, h0.lower]) add(g, m.white, 0, t.y, t.z);
    // every rib has its own hinge point: the elevator turns about the one in the middle
    const e = wingPart(ribs.filter((r) => t.round || Math.abs(r.at) < t.span / 2 - 0.02), cut + 0.015, 1, 0, uv), z = cut * t.chord;
    this.elevator.position.set(0, t.y, t.z + z);
    for (const g of [e.upper, e.lower, e.wall!]) add(g, spec.id === 'porter' ? m.red : m.white, 0, 0, -z, this.elevator);
    root.add(this.elevator);

    // fin and rudder: a wing standing up, painted differently for the two sides
    const fc = t.finChord, fh = t.finHeight, base = t.z + z, lean = t.finSweep > 0.5 ? 0.32 : 0, finCut = 0.58, fin: Rib[] = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14, top = t.round ? Math.sqrt(Math.max(0.02, 1 - Math.max(0, (k - 0.45) / 0.55) ** 2)) : 1, chord = fc * (t.round ? 0.35 + 0.65 * top : 1 - 0.28 * k);
      // the hinge line stays straight, the leading edge sweeps; a fillet runs into the fuselage
      const fillet = Math.max(0, 1 - k * 5) ** 2 * 0.5, total = chord + fillet;
      const hinge = lean * k;
      fin.push({ at: k * fh, le: hinge - finCut * chord - fillet, chord: total, thick: (i === 14 ? 0.01 : 0.08) * (chord / total), y: 0 });
    }
    const z0 = Math.min(...fin.map((r) => r.le)), z1 = Math.max(...fin.map((r) => r.le + r.chord));
    const paint = [false, true].map((right) => lacquer({ map: canvas(512, 512, (c, cw, ch) => {
      repainted(c, this.swap);
      const draw = () => look.fin(c, cw, ch);
      if (right) mirrored(c, draw);
      else draw();
    }) }));
    const stand = (g: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D) => add(g.rotateZ(Math.PI / 2), mat, 0, 0, 0, to);
    const finUv = (x: number, zz: number): [number, number] => [(zz - z0) / (z1 - z0), x / fh];
    // the cut follows the hinge line: share of the chord differs from rib to rib
    const part = (c: (r: Rib) => [number, number]) => fin.map((r) => ({ r, a: c(r)[0], b: c(r)[1] }));
    const share = (r: Rib) => (lean * (r.at / fh) - r.le) / r.chord;
    const build = (rows: { r: Rib; a: number; b: number }[]) => {
      // one strip per pair of neighbours keeps the varying cut simple
      const n = 12, side = (s: 1 | -1) => {
        const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
        rows.forEach(({ r, a, b }, i) => {
          for (let k = 0; k <= n; k++) {
            const q = k / n, cc = a + (b - a) * (a === 0 ? q * q : q), half = 5 * (0.2969 * Math.sqrt(cc) - 0.126 * cc - 0.3516 * cc * cc + 0.2843 * cc ** 3 - 0.1036 * cc ** 4) * r.thick * r.chord;
            pos.push(r.at, s * half, r.le + cc * r.chord);
            uvs.push(...finUv(r.at, r.le + cc * r.chord));
            if (i && k) {
              const v = i * (n + 1) + k;
              idx.push(v - n - 2, v - 1, v - n - 1, v - n - 1, v - 1, v);
            }
          }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(s > 0 ? idx : idx.reverse());
        g.computeVertexNormals();
        return g;
      };
      return [side(1), side(-1)];
    };
    const fixed = new THREE.Group();
    fixed.position.set(0, t.y, base);
    // after standing up the upper side (+y) looks to −x: left
    build(part((r) => [0, share(r)])).forEach((g, i) => stand(g, paint[i], fixed));
    build(part((r) => [share(r) + 0.02, 1])).forEach((g, i) => stand(g, paint[i], this.rudder));
    this.rudder.position.set(0, t.y, base);
    root.add(fixed, this.rudder);
    if (t.round) for (const s of [-1, 1]) root.add(rod(V(0, t.y + fh * 0.55, base - 0.12), V(s * t.span * 0.33, t.y, base - 0.12), 0.008, m.metal), rod(V(0, look.body[look.body.length - 1].bottom, base - 0.12), V(s * t.span * 0.33, t.y, base - 0.12), 0.008, m.metal));
  }

  private gear(look: Look, spec: AircraftSpec, m: Materials, add: Add) {
    const root = this.legs;
    this.root.add(root);
    // the two contact points of a glider are one wheel under the seat
    const wheels = spec.glider ? [{ ...spec.wheels[0], x: 0 }, spec.wheels[2]] : spec.wheels;
    wheels.forEach((p, i) => {
      const main = spec.glider ? i < 1 : i < 2, r = main ? look.wheel : look.freeWheel, s = Math.sign(p.x), y = p.y + r;
      const tire = new THREE.LatheGeometry([[0.52, -0.3], [0.7, -0.36], [0.9, -0.3], [0.985, -0.16], [1, 0], [0.985, 0.16], [0.9, 0.3], [0.7, 0.36], [0.52, 0.3]].map(([a, b]) => new THREE.Vector2(a * r, b * r)), 28).rotateZ(Math.PI / 2);
      add(tire, m.tire, p.x, y, p.z, root);
      add(new THREE.CylinderGeometry(r * 0.54, r * 0.54, r * 0.5, 20).rotateZ(Math.PI / 2), spec.id === 'piper' && main ? m.white : m.metal, p.x, y, p.z, root);
      add(new THREE.CylinderGeometry(r * 0.16, r * 0.16, r * 0.62, 12).rotateZ(Math.PI / 2), m.dark, p.x, y, p.z, root);
      const axle = V(p.x - s * r * 0.3, y, p.z), belly = look.body[3].bottom + 0.12;
      if (look.pants && (main || spec.id === 'trainer')) {
        // wheel pants
        const pants = smoothStations([{ z: -r * 1.45, w: r * 0.16, top: r * 0.3, bottom: -r * 0.2 }, { z: -r * 0.8, w: r * 0.5, top: r * 0.92, bottom: -r * 0.45 }, { z: 0.02, w: r * 0.58, top: r * 1.12, bottom: -r * 0.42 }, { z: r * 1.3, w: r * 0.36, top: r * 0.75, bottom: -r * 0.25 }, { z: r * 2.5, w: r * 0.06, top: r * 0.36, bottom: r * 0.16 }], 5);
        add(fuselage(pants, 2.4, [r * 0.12, 0.01]), m.white, p.x, y, p.z, root);
      }
      if (main && !spec.glider) {
        root.add(rod(axle, V(s * 0.3, belly, p.z + (spec.id === 'trainer' ? 0 : 0.05)), spec.id === 'trainer' ? 0.035 : 0.04, m.white, 2));
        if (spec.id !== 'trainer') root.add(rod(axle, V(s * 0.35, belly, p.z + 0.85), 0.03, m.white, 1.4));
        if (spec.id === 'porter') {
          root.add(rod(axle, V(s * 0.64, 0.25, p.z - 0.1), 0.045, m.white));
          root.add(rod(V(p.x - s * 0.1, y + 0.35, p.z - 0.02), V(s * 0.9, y + 0.95, p.z - 0.06), 0.06, m.metal));
        }
      } else if (p.z < 0) {
        root.add(rod(V(0, y + r * 0.9, p.z), V(0, look.body[2].bottom + 0.12, p.z + 0.06), 0.035, m.metal));
      } else {
        const up = V(0, y + r + 0.28, p.z - 0.5);
        root.add(rod(V(-r * 0.5, y, p.z), up, 0.02, m.dark), rod(V(r * 0.5, y, p.z), up, 0.02, m.dark));
      }
    });
  }

  /** Moves propeller and control surfaces. */
  animate(st: Shown, c: Controls, dt: number) {
    const k = Math.min(1, dt * 12), ease = (o: THREE.Object3D, axis: 'x' | 'y', to: number) => (o.rotation[axis] += (to - o.rotation[axis]) * k);
    this.ailerons.forEach((a, i) => ease(a, 'x', (i ? -1 : 1) * c.roll * 0.35));
    this.flaps.forEach((f) => (f.rotation.x = st.flaps * 0.6));
    for (const p of this.spoilers) p.scale.y += ((c.brake && !st.crashed ? 1 : 0.02) - p.scale.y) * Math.min(1, dt * 6);
    ease(this.elevator, 'x', -c.pitch * 0.4);
    ease(this.rudder, 'y', c.yaw * 0.4);
    const out = st.gear ?? 1;
    this.legs.visible = out > 0.05;
    this.legs.position.y = (1 - out) * 0.8;
    this.time += dt;
    this.beacon.color.setHex(this.time % 1.2 < 0.12 ? 0xff5040 : 0x4a0c08);
    const turns = st.crashed ? 0 : 1.2 + st.power * 9;
    this.spin += turns * dt * Math.PI * 2;
    this.blades.rotation.z = this.spin;
    this.blades.visible = turns < 5 || st.crashed;
    this.disc.visible = !this.blades.visible || turns > 2;
  }

  /** Pale while another aircraft flies through it. */
  fade(on: boolean) {
    if (on === this.pale) return;
    this.pale = on;
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === this.disc) return;
      for (const m of [o.material].flat() as THREE.Material[]) {
        m.userData.solid ??= { transparent: m.transparent, opacity: m.opacity };
        Object.assign(m, on ? { transparent: true, opacity: Math.min(0.35, m.userData.solid.opacity) } : m.userData.solid);
        m.needsUpdate = true;
      }
    });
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
