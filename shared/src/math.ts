export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const copy3 = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const DEG = Math.PI / 180;

/** Shortest signed difference b − a of two angles (radians), in −π..π. */
export function angleDiff(a: number, b: number) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Quaternion from Euler angles in degrees, order XYZ (the Three.js default, so rendering matches). */
export function quatFromEulerDeg(xDeg = 0, yDeg = 0, zDeg = 0): Quat {
  const [cx, sx] = [Math.cos((xDeg * DEG) / 2), Math.sin((xDeg * DEG) / 2)];
  const [cy, sy] = [Math.cos((yDeg * DEG) / 2), Math.sin((yDeg * DEG) / 2)];
  const [cz, sz] = [Math.cos((zDeg * DEG) / 2), Math.sin((zDeg * DEG) / 2)];
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
}

export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 0 };
}
export const inverse = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** first b, then a */
export const quatMul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

export function rotate(q: Quat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + q.y * tz - q.z * ty, y: v.y + q.w * ty + q.z * tx - q.x * tz, z: v.z + q.w * tz + q.x * ty - q.y * tx };
}

/** Turns q by the body rates `w` (rad/s) for `h` seconds. */
export function quatIntegrate(q: Quat, w: Vec3, h: number): Quat {
  const x = (w.x * h) / 2, y = (w.y * h) / 2, z = (w.z * h) / 2;
  const r = {
    x: q.x + q.w * x + q.y * z - q.z * y,
    y: q.y + q.w * y + q.z * x - q.x * z,
    z: q.z + q.w * z + q.x * y - q.y * x,
    w: q.w - q.x * x - q.y * y - q.z * z,
  };
  const l = Math.hypot(r.x, r.y, r.z, r.w);
  return { x: r.x / l, y: r.y / l, z: r.z / l, w: r.w / l };
}

/** Attitude from heading (clockwise from north), nose up and bank to the right (rad). */
export function quatFromAttitude(heading: number, pitch = 0, bank = 0): Quat {
  const about = (x: number, y: number, z: number, a: number): Quat => ({ x: x * Math.sin(a / 2), y: y * Math.sin(a / 2), z: z * Math.sin(a / 2), w: Math.cos(a / 2) });
  const mul = (a: Quat, b: Quat): Quat => ({
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  });
  return mul(mul(about(0, 1, 0, -heading), about(1, 0, 0, pitch)), about(0, 0, 1, -bank));
}

/** Heading (0..2π, clockwise from north), nose up and bank to the right (rad). */
export function attitude(q: Quat) {
  const nose = rotate(q, { x: 0, y: 0, z: -1 }), right = rotate(q, { x: 1, y: 0, z: 0 }), up = rotate(q, { x: 0, y: 1, z: 0 });
  return { heading: (Math.atan2(nose.x, -nose.z) + 2 * Math.PI) % (2 * Math.PI), pitch: Math.asin(clamp(nose.y, -1, 1)), bank: Math.atan2(-right.y, up.y) };
}
