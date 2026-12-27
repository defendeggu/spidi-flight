import * as THREE from 'three';

/** Building blocks of the aircraft: smooth fuselages and real wing profiles instead of boxes. */
export interface Station {
  z: number;
  /** half width, top and bottom */
  w: number;
  top: number;
  bottom: number;
}

/** Catmull-Rom through the stations (z stays monotone because it is interpolated linearly). */
export function smoothStations(st: Station[], per = 6): Station[] {
  const out: Station[] = [], at = (i: number) => st[Math.max(0, Math.min(st.length - 1, i))];
  for (let i = 0; i < st.length - 1; i++)
    for (let k = 0; k < per; k++) {
      const t = k / per, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const f = (key: 'w' | 'top' | 'bottom') => {
        // slopes per metre, so that unequal distances do not make waves
        const m1 = ((c[key] - a[key]) / Math.max(1e-6, c.z - a.z)) * (c.z - b.z), m2 = ((d[key] - b[key]) / Math.max(1e-6, d.z - b.z)) * (c.z - b.z);
        const t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * b[key] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * c[key] + (t3 - t2) * m2;
      };
      out.push({ z: b.z + (c.z - b.z) * t, w: f('w'), top: f('top'), bottom: f('bottom') });
    }
  out.push(st[st.length - 1]);
  return out;
}

export function stationAt(st: Station[], z: number): Station {
  const i = Math.max(0, Math.min(st.length - 2, st.findIndex((s) => s.z > z) - 1)), a = st[i], b = st[i + 1], t = Math.max(0, Math.min(1, (z - a.z) / (b.z - a.z)));
  const mix = (p: number, q: number) => p + (q - p) * t;
  return { z, w: mix(a.w, b.w), top: mix(a.top, b.top), bottom: mix(a.bottom, b.bottom) };
}

/** Points of a cross-section, clockwise from the top; `box` 2 = ellipse, larger = boxier. */
function section(s: Station, box: number, n: number, k = 1) {
  const mid = (s.top + s.bottom) / 2, h = ((s.top - s.bottom) / 2) * k, e = 2 / box;
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * 2 * Math.PI, sx = Math.sin(a), cy = Math.cos(a);
    return [Math.sign(sx) * Math.abs(sx) ** e * s.w * k, mid + Math.sign(cy) * Math.abs(cy) ** e * h] as const;
  });
}

function strips(rings: number[][][], uvs: number[][][] | null) {
  const n = rings[0].length, pos = rings.flat(2), idx: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i + 1 < n; i++) {
      const a = r * n + i, b = a + n;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Makes the normals of a closed ring meet at its seam (first and last point are the same place). */
function closeSeam(g: THREE.BufferGeometry, n: number) {
  const nor = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let r = 0; r * n < nor.count; r++) {
    const a = r * n, b = a + n - 1;
    v.fromBufferAttribute(nor, a).add(w.fromBufferAttribute(nor, b)).normalize();
    nor.setXYZ(a, v.x, v.y, v.z);
    nor.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** Fuselage with rounded ends; u along the length (0 nose), v from bottom to top. */
export function fuselage(st: Station[], box: number, round: [number, number] = [0.12, 0.04]) {
  const n = 40, z0 = st[0].z - round[0], len = st[st.length - 1].z + round[1] - z0;
  const lo = Math.min(...st.map((s) => s.bottom)), hi = Math.max(...st.map((s) => s.top));
  const rings: number[][][] = [], uvs: number[][][] = [];
  const ring = (s: Station, k: number, z: number) => {
    const p = section(s, box, n, k);
    rings.push(p.map(([x, y]) => [x, y, z]));
    uvs.push(p.map(([, y]) => [(z - z0) / len, (y - lo) / (hi - lo)]));
  };
  const cap = [0.001, 0.45, 0.75, 0.92];
  cap.forEach((k) => ring(st[0], k, st[0].z - round[0] * Math.sqrt(1 - k * k)));
  st.forEach((s) => ring(s, 1, s.z));
  const last = st[st.length - 1];
  [...cap].reverse().forEach((k) => ring(last, k, last.z + round[1] * Math.sqrt(1 - k * k)));
  return closeSeam(strips(rings, uvs), n + 1);
}

/** A band around the body, e.g. a window frame. */
export function hoop(st: Station[], box: number, z: number, width: number, k = 1.012) {
  const n = 40, rings = [-0.5, 0.5].map((t) => section(stationAt(st, z + t * width), box, n, k).map(([x, y]) => [x, y, z + t * width]));
  return strips(rings, null);
}

/** One rib of a wing: place along the span, leading edge, chord, thickness (share of the chord), height. */
export interface Rib {
  at: number;
  le: number;
  chord: number;
  thick: number;
  y: number;
}

/** Half thickness of a NACA four-digit profile at the share c of the chord. */
const naca = (c: number) => 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
const camberLine = (c: number, m: number) => (c < 0.4 ? (m / 0.16) * (0.8 * c - c * c) : (m / 0.36) * (0.2 + 0.8 * c - c * c));

/**
 * Lifting surface between the shares c0 and c1 of the chord (fixed part, or a control surface behind it).
 * Built along x with y up and z back. Upper and lower side are returned apart, so they can be painted differently.
 */
export function wing(ribs: Rib[], c0: number, c1: number, camber: number, uv: (x: number, z: number) => [number, number]) {
  const n = 14, side = (s: 1 | -1) => {
    const rings = ribs.map((r) => Array.from({ length: n + 1 }, (_, i) => {
      // more points at the round leading edge
      const t = i / n, c = c0 + (c1 - c0) * (c0 === 0 ? t * t : t);
      return [r.at, r.y + (camberLine(c, camber) + s * naca(c) * r.thick) * r.chord, r.le + c * r.chord];
    }));
    return strips(rings, rings.map((ring) => ring.map(([x, , z]) => uv(x, z))));
  };
  const upper = side(1), lower = side(-1), a = upper.attributes.normal as THREE.BufferAttribute;
  // the strips have opposite winding: turn the lower one round, then join the normals at the leading edge
  const idx = lower.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const k = idx.getX(i);
    idx.setX(i, idx.getX(i + 1));
    idx.setX(i + 1, k);
  }
  lower.computeVertexNormals();
  if (c0 === 0) {
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let r = 0; r < ribs.length; r++) {
      const i = r * (n + 1);
      v.fromBufferAttribute(a, i).add(w.fromBufferAttribute(lower.attributes.normal as THREE.BufferAttribute, i)).normalize();
      a.setXYZ(i, v.x, v.y, v.z);
      (lower.attributes.normal as THREE.BufferAttribute).setXYZ(i, v.x, v.y, v.z);
    }
  }
  // front wall of a control surface
  const wall = c0 > 0 ? strips([1, -1].map((s) => ribs.map((r) => [r.at, r.y + (camberLine(c0, camber) + s * naca(c0) * r.thick) * r.chord, r.le + c0 * r.chord])), null) : null;
  return { upper, lower, wall };
}

/** Ribs from tip to tip: constant chord, optional taper outside, round or square tips. */
export function wingRibs(o: { span: number; chord: number; thick: number; taperFrom?: number; tipChord?: number; round: boolean; dihedral: number }): Rib[] {
  const b = o.span / 2, out: Rib[] = [], from = (o.taperFrom ?? 1) * b, tip = o.tipChord ?? 1;
  const tipLen = o.round ? o.chord * 0.75 : o.chord * 0.07;
  const at = (d: number): Rib => {
    const taper = d > from ? 1 - ((1 - tip) * (d - from)) / Math.max(0.01, b - from) : 1, q = Math.max(0, (d - (b - tipLen)) / tipLen), k = Math.sqrt(Math.max(0, 1 - q * q));
    const plan = o.round ? Math.max(0.12, k) : 1, chord = o.chord * taper * plan;
    // round tips draw in from the back more than from the front
    return { at: d, le: o.chord * (1 - taper) * 0.25 + o.chord * taper * (1 - plan) * 0.4, chord, thick: Math.max(0.004, o.thick * (o.round ? Math.min(1, k * 1.3) : k)), y: d * o.dihedral };
  };
  const ds = [0, from, ...Array.from({ length: 7 }, (_, i) => b - tipLen + tipLen * Math.sin(((i / 6) * Math.PI) / 2))].filter((d, i, l) => d <= b && l.indexOf(d) === i).sort((p, q) => p - q);
  for (const d of ds) out.push(at(d));
  return [...out.slice(1).reverse().map((r) => ({ ...r, at: -r.at })), ...out];
}

/** Interpolates ribs at x (for control surfaces that cover a part of the span). */
export function ribAt(ribs: Rib[], x: number): Rib {
  let i = ribs.findIndex((r) => r.at >= x);
  if (i < 1) i = i === 0 ? 1 : ribs.length - 1;
  const a = ribs[i - 1], b = ribs[i], t = (x - a.at) / (b.at - a.at), mix = (p: number, q: number) => p + (q - p) * t;
  return { at: x, le: mix(a.le, b.le), chord: mix(a.chord, b.chord), thick: mix(a.thick, b.thick), y: mix(a.y, b.y) };
}
