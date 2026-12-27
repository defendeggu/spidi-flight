import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** The airliner of the airport in Spidi Race (own project), with its landing gear apart. */

export function colored(geo: THREE.BufferGeometry, color: string) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = c.r;
    arr[i + 1] = c.g;
    arr[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Piecewise curve through (at, value) points with rounded corners. */
function curve(points: [number, number][], smooth = true) {
  return (at: number) => {
    if (at <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i];
      if (at > x1) continue;
      const [x0, y0] = points[i - 1], t = (at - x0) / (x1 - x0 || 1);
      if (!smooth) return y0 + (y1 - y0) * t;
      // monotone cubic: no overshoot between the points
      const slope = (k: number) => {
        if (k <= 0 || k >= points.length - 1) return 0;
        const a = (points[k][1] - points[k - 1][1]) / (points[k][0] - points[k - 1][0] || 1);
        const b = (points[k + 1][1] - points[k][1]) / (points[k + 1][0] - points[k][0] || 1);
        return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
      };
      const h = x1 - x0;
      const first = i === 1 ? (y1 - y0) / h : slope(i - 1), last = i === points.length - 1 ? (y1 - y0) / h : slope(i);
      const t2 = t * t, t3 = t2 * t;
      return y0 * (2 * t3 - 3 * t2 + 1) + first * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + last * h * (t3 - t2);
    }
    return points[points.length - 1][1];
  };
}

/** engine nacelles: side offset, height of the axis and front edge along the plane (nose = 0, −z = back) */
const ENGINE_X = [-6, 6], ENGINE_Y = 1.75, ENGINE_Z = -12.6;
/** radius and axis height of the fuselage along the plane: rounded, slightly drooping nose, tail swept up */
const FUSE_R = curve([[-36.6, 0.28], [-34, 0.95], [-30, 1.62], [-26, 1.95], [-22, 2.05], [-5.6, 2.05], [-3.6, 1.86], [-1.8, 1.4], [-0.7, 0.88], [-0.18, 0.42], [0, 0.02]]);
const FUSE_Y = curve([[-36.6, 4.75], [-32, 4.12], [-26, 3.5], [-22, 3.4], [-6, 3.4], [-2.5, 3.24], [0, 2.95]]);

/** Tapered, swept surface (wing, tailplane, fin) with a rounded leading edge between two profiles. */
function foil(root: { at: number[]; chord: number; thick: number }, tip: { at: number[]; chord: number; thick: number }, upright = false) {
  const shape = [[0, 0], [0.03, 0.55], [0.12, 0.95], [0.35, 1], [0.7, 0.55], [1, 0.04], [1, -0.04], [0.7, -0.35], [0.35, -0.55], [0.12, -0.6], [0.03, -0.4]];
  const ring = (e: typeof root) => shape.map(([c, t]) => {
    const u = upright ? (t > 0 ? t : t * 1.6) * e.thick * 0.5 : t * e.thick * 0.6;
    return upright ? [e.at[0] + u, e.at[1], e.at[2] - c * e.chord] : [e.at[0], e.at[1] + u, e.at[2] - c * e.chord];
  });
  const a = ring(root), b = ring(tip), pos: number[] = [], n = shape.length;
  const flip = (upright ? tip.at[1] > root.at[1] : tip.at[0] < root.at[0]);
  const tri = (p: number[], q: number[], r: number[]) => pos.push(...p, ...(flip ? r : q), ...(flip ? q : r));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(a[i], b[i], b[j]);
    tri(a[i], b[j], a[j]);
    if (i > 0 && i < n - 1) tri(b[0], b[i + 1], b[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return toCreasedNormals(g, 0.8);
}

/** A patch on the fuselage: z range and angle range (0 = side, π/2 = top), side = ±1. */
function skin(side: number, z0: number | ((a: number) => number), z1: number | ((a: number) => number), a0: number, a1: number, out: number, nz = 1, na = 2) {
  const pos: number[] = [], nor: number[] = [];
  const from = typeof z0 === 'number' ? () => z0 : z0, to = typeof z1 === 'number' ? () => z1 : z1;
  const at = (z: number, a: number) => [side * Math.cos(a) * (FUSE_R(z) + out), FUSE_Y(z) + Math.sin(a) * (FUSE_R(z) + out), z];
  const put = (z: number, a: number) => {
    pos.push(...at(z, a));
    nor.push(side * Math.cos(a), Math.sin(a), 0);
  };
  for (let i = 0; i < nz; i++) for (let k = 0; k < na; k++) {
    const aa = a0 + ((a1 - a0) * k) / na, ab = a0 + ((a1 - a0) * (k + 1)) / na;
    const z = (n: number, a: number) => from(a) + ((to(a) - from(a)) * n) / nz;
    // counter-clockwise seen from outside (z1 > z0, a1 > a0)
    for (const [n, a] of side > 0 ? [[1, aa], [0, aa], [0, ab], [1, aa], [0, ab], [1, ab]] : [[0, aa], [1, aa], [1, ab], [0, aa], [1, ab], [0, ab]]) put(z(i + n, a), a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export const joined = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;

/**
 * An airliner in the proportions of an A320: nose at the origin pointing +z, 37 m long, 34 m span, with sharklets,
 * nacelles, landing gear, doors and window rows. body = neutral parts, livery = tinted (no airline marks), wheels = the landing gear.
 */
export function planeGeometries() {
  const white = '#f4f6f8', wing = '#c3c9cf', dark = '#1c252e', grey = '#8b939a', tyre = '#1b1d1f';
  const zs = [0, -0.05, -0.18, -0.4, -0.7, -1.1, -1.8, -2.7, -3.6, -4.6, -5.6, -14, -22, -24, -26, -28, -30, -32, -34, -35.5, -36.6];
  const fuselage = new THREE.LatheGeometry(zs.map((z) => new THREE.Vector2(FUSE_R(z), z)), 28).rotateX(Math.PI / 2);
  // the lathe turns about z now; bend its axis to the height of the fuselage
  const fp = fuselage.attributes.position;
  for (let i = 0; i < fp.count; i++) fp.setY(i, fp.getY(i) + FUSE_Y(fp.getZ(i)));
  fuselage.computeVertexNormals();
  const wheels: THREE.BufferGeometry[] = [];
  const body: THREE.BufferGeometry[] = [colored(outward(fuselage), white)];
  const livery: THREE.BufferGeometry[] = [];
  // belly fairing between the wings, dark exhaust of the auxiliary power unit
  body.push(colored(new THREE.SphereGeometry(1, 20, 12).scale(2.15, 1.15, 6.2).translate(0, 2.2, -16.8), '#dfe3e7'));
  body.push(colored(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12).rotateX(Math.PI / 2).translate(0, 4.75, -36.62), dark));
  for (const s of [-1, 1]) {
    // wing with a kink at the engine, 5° dihedral, sharklet in the livery colour
    const root = { at: [s * 1.3, 2.35, -11.6], chord: 7.2, thick: 0.95 }, kink = { at: [s * 6.4, 2.72, -14.2], chord: 4.1, thick: 0.55 }, tip = { at: [s * 16.4, 3.55, -19.3], chord: 1.6, thick: 0.22 };
    body.push(colored(foil(root, kink), wing), colored(foil(kink, tip), wing));
    livery.push(colored(foil({ ...tip }, { at: [s * 17, 5.6, -20.9], chord: 0.7, thick: 0.1 }), '#ffffff'));
    for (const [x, z] of [[4.4, -17.6], [8.4, -18.2], [11.6, -19.2]]) body.push(colored(new THREE.CapsuleGeometry(0.16, 1.7, 3, 8).rotateX(Math.PI / 2).translate(s * x, 2.35 + x * 0.055, z), '#aab1b8'));
    body.push(colored(foil({ at: [s * 0.5, 4.5, -31.3], chord: 3.5, thick: 0.4 }, { at: [s * 6.2, 5.0, -34.4], chord: 1.4, thick: 0.16 }), wing));
    // cabin windows, cockpit glass, doors, wing exits
    for (let z = -6.6; z > -29.5; z -= 0.56) {
      if (Math.abs(z + 16.2) < 0.3 || Math.abs(z + 29) < 0.35) continue;
      body.push(colored(skin(s, z - 0.13, z + 0.13, 0.2, 0.37, 0.012, 1, 1), '#2b3a48'));
    }
    for (const [a, b, lo, hi] of [[-2.18, -1.62, 0.5, 1.02], [-2.72, -2.26, 0.47, 0.9], [-3.2, -2.8, 0.47, 0.8]]) body.push(colored(skin(s, a, b, lo, hi, 0.02, 3, 4), dark));
    body.push(colored(skin(s, -2.1, -1.52, 1.06, Math.PI / 2 - 0.03, 0.02, 3, 4), dark));
    for (const z of [-5.0, -30.6]) for (const [a, b, lo, hi] of [[-0.43, -0.39, -0.3, 0.62], [0.39, 0.43, -0.3, 0.62], [-0.43, 0.43, 0.6, 0.62], [-0.43, 0.43, -0.3, -0.28]]) body.push(colored(skin(s, z + a, z + b, lo, hi, 0.012, 1, 5), grey));
    // sweep of colour over the rear fuselage and a thin line below the windows
    livery.push(colored(skin(s, (a) => -34.4 + (a - 0.3) * 1.6, (a) => -31.6 + (a - 0.3) * 4, 0.3, Math.PI / 2, 0.014, 10, 12), '#ffffff'));
    livery.push(colored(skin(s, -28.6, -5.7, -0.02, 0.05, 0.012, 22, 1), '#ffffff'));
  }
  livery.push(colored(foil({ at: [0, 4.6, -28.6], chord: 6.1, thick: 0.55 }, { at: [0, 11.6, -34.2], chord: 2.3, thick: 0.22 }, true), '#ffffff'));
  body.push(colored(foil({ at: [0, 5.2, -25.8], chord: 4, thick: 0.2 }, { at: [0, 6.2, -29.8], chord: 1, thick: 0.2 }, true), white));
  for (const x of ENGINE_X) {
    const lathe = (pts: number[][], color: string) => {
      const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), 24).rotateX(Math.PI / 2).translate(x, ENGINE_Y, ENGINE_Z);
      return colored(outward(g, new THREE.Vector3(x, ENGINE_Y, 0)), color);
    };
    body.push(lathe([[0.98, -0.06], [1.02, -0.18], [1.12, -0.5]], '#e3e7ea'), lathe([[1.12, -0.5], [1.18, -1.2], [1.14, -2.3], [0.98, -3.1]], white));
    body.push(lathe([[0.7, -2.9], [0.6, -3.7], [0.34, -4.5]], grey));
    livery.push(lathe([[1.187, -1.05], [1.19, -1.35], [1.183, -1.65]], '#ffffff'));
    // intake: bright lip, dark fan and spinner
    body.push(colored(new THREE.TorusGeometry(0.93, 0.06, 8, 24).translate(x, ENGINE_Y, ENGINE_Z - 0.06), '#e3e7ea'));
    body.push(colored(new THREE.CircleGeometry(0.93, 24).translate(x, ENGINE_Y, ENGINE_Z - 0.35), '#23292f'));
    body.push(colored(new THREE.ConeGeometry(0.26, 0.42, 12).rotateX(Math.PI / 2).translate(x, ENGINE_Y, ENGINE_Z - 0.16), '#c9ced3'));
    body.push(colored(new THREE.RingGeometry(0.6, 1.0, 24).rotateY(Math.PI).translate(x, ENGINE_Y, ENGINE_Z - 3.05), '#2c3238'));
    body.push(colored(foil({ at: [x, ENGINE_Y + 0.95, ENGINE_Z - 0.9], chord: 4.2, thick: 0.4 }, { at: [x, ENGINE_Y + 1.35, ENGINE_Z - 1.9], chord: 3.4, thick: 0.36 }, true), wing));
  }
  // landing gear: twin wheels on struts
  const gear = (x: number, z: number, r: number, top: number) => {
    wheels.push(colored(new THREE.CylinderGeometry(0.1, 0.12, top - r, 10).translate(x, (top + r) / 2, z), '#b9c0c6'));
    wheels.push(colored(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8).rotateX(0.7).translate(x, r + 0.75, z + 0.38), '#b9c0c6'));
    for (const d of [-0.34, 0.34]) {
      wheels.push(colored(new THREE.CylinderGeometry(r, r, 0.3, 20).rotateZ(Math.PI / 2).translate(x + d, r, z), tyre));
      wheels.push(colored(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.32, 14).rotateZ(Math.PI / 2).translate(x + d, r, z), '#cfd4d8'));
    }
  };
  gear(0, -5.2, 0.4, 1.6);
  gear(-3.6, -17.7, 0.56, 2.4);
  gear(3.6, -17.7, 0.56, 2.4);
  return { body: joined(body), livery: joined(livery), wheels: joined(wheels) };
}

/** Turns lathe faces outwards, away from the axis (x, y) of the part. */
function outward(g: THREE.BufferGeometry, axis?: THREE.Vector3) {
  const flat = g.index ? g.toNonIndexed() : g, pos = flat.attributes.position, nor = flat.attributes.normal;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
  let sum = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const a = v(i), n = v(i + 1).sub(a).cross(v(i + 2).sub(a)), z = a.z;
    sum += n.x * (a.x - (axis?.x ?? 0)) + n.y * (a.y - (axis?.y ?? FUSE_Y(z)));
  }
  if (sum < 0) for (let i = 0; i < pos.count; i += 3) for (const at of [pos, nor]) {
    const b = new THREE.Vector3().fromBufferAttribute(at, i + 1), c = new THREE.Vector3().fromBufferAttribute(at, i + 2);
    at.setXYZ(i + 1, c.x, c.y, c.z);
    at.setXYZ(i + 2, b.x, b.y, b.z);
  }
  // normals must point the same way as the faces
  let agree = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const a = v(i), n = v(i + 1).sub(a).cross(v(i + 2).sub(a));
    agree += n.dot(new THREE.Vector3().fromBufferAttribute(nor, i));
  }
  if (agree < 0) for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  return flat;
}
