import * as THREE from 'three';
import { DEEP, houseLook } from './houseLook';

/** Fetches the real models of a tile and prepares them per patch, beside the game. */
export interface ModelJob {
  tile: number;
  url: string;
  /** corner of the tile (local m) and side of a patch */
  x: number;
  z: number;
  patch: number;
}
export interface ModelPatch {
  key: string;
  /** middle of the patch; the positions are relative to it, heights in m above sea */
  x: number;
  z: number;
  position: Float32Array<ArrayBuffer>;
  /** linear RGB and a spare byte */
  colour: Uint8Array<ArrayBuffer>;
  /** place on the wall: along, half width, above the ground, height of the eaves; half width 0: no windows */
  wall: Float32Array<ArrayBuffer>;
}
export interface ModelResult {
  tile: number;
  error?: string;
  patches: ModelPatch[];
}

const GRAVEL = 0x9a9b98;

/** Numbers as in scripts/import-landuse.mjs (models). */
function build(d: Uint16Array, { tile, x, z, patch }: ModelJob): ModelPatch[] {
  const out = new Map<string, { x: number; z: number; p: number[]; c: number[]; w: number[] }>(), colour = new THREE.Color();
  for (let at = 0; at < d.length; ) {
    const [house, kind, cx, cz, ground, eaves, points, roof, walls] = d.subarray(at, at + 9), v = at + 9, t = v + points * 3;
    at = t + (roof + walls) * 3;
    const hx = x + cx / 16, hz = z + cz / 16, px = Math.floor(hx / patch), pz = Math.floor(hz / patch), key = `${px}_${pz}`, look = houseLook(kind, eaves / 16, house, tile);
    let o = out.get(key);
    if (!o) out.set(key, (o = { x: (px + 0.5) * patch, z: (pz + 0.5) * patch, p: [], c: [], w: [] }));
    // the corner points are stored from 200 m before the middle of the house, they may reach over the edge of the tile
    const point = (i: number) => [hx - 200 + d[v + i * 3] / 16, 200 + d[v + i * 3 + 1] / 16, hz - 200 + d[v + i * 3 + 2] / 16], base = 200 + ground / 16;
    let low = Infinity;
    for (let i = 0; i < points; i++) low = Math.min(low, 200 + d[v + i * 3 + 1] / 16);
    const add = (a: number[], hex: number, w: number[]) => {
      // the foot of the walls goes into the ground
      o.p.push(a[0] - o.x, a[1] < low + 0.3 ? Math.min(a[1], base) - DEEP : a[1], a[2] - o.z);
      colour.setHex(hex).multiplyScalar(look.light);
      o.c.push(...[colour.r, colour.g, colour.b].map((k) => Math.round(Math.min(1, k) * 255)), 255);
      o.w.push(...w);
    };
    for (let k = 0; k < roof; k++) {
      const q = [0, 1, 2].map((i) => point(d[t + k * 3 + i])), [m, n] = [1, 2].map((i) => q[i].map((v, j) => v - q[0][j]));
      const nx = m[1] * n[2] - m[2] * n[1], ny = m[2] * n[0] - m[0] * n[2], nz = m[0] * n[1] - m[1] * n[0];
      // flat roofs have gravel, no tiles
      const level = Math.hypot(nx, nz) < 0.12 * Math.abs(ny);
      for (const p of q) add(p, level ? GRAVEL : look.roof, [0, 0, 0, 0]);
    }
    // triangles of the same plane are one wall
    const planes = new Map<string, { ux: number; uz: number; lo: number; hi: number; tris: number[][][] }>();
    for (let k = roof; k < roof + walls; k++) {
      const q = [0, 1, 2].map((i) => point(d[t + k * 3 + i])), [a, b, c] = q;
      // direction along the wall: the longest edge seen from above
      const [dx, dz] = [[b[0] - a[0], b[2] - a[2]], [c[0] - b[0], c[2] - b[2]], [a[0] - c[0], a[2] - c[2]]].sort((m, n) => Math.hypot(n[0], n[1]) - Math.hypot(m[0], m[1]))[0], l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const s = dx < 0 || (dx === 0 && dz < 0) ? -l : l, ux = dx / s, uz = dz / s, id = `${Math.round(Math.atan2(uz, ux) * 30)},${Math.round((-(a[0] - hx) * uz + (a[2] - hz) * ux) * 2)}`;
      let w = planes.get(id);
      if (!w) planes.set(id, (w = { ux, uz, lo: Infinity, hi: -Infinity, tris: [] }));
      for (const p of q) {
        const u = (p[0] - hx) * w.ux + (p[2] - hz) * w.uz;
        w.lo = Math.min(w.lo, u);
        w.hi = Math.max(w.hi, u);
      }
      w.tris.push(q);
    }
    for (const w of planes.values()) {
      const mid = (w.lo + w.hi) / 2, half = look.windows && w.hi - w.lo > 2.4 ? (w.hi - w.lo) / 2 : 0;
      for (const q of w.tris) for (const p of q) add(p, look.wall, [(p[0] - hx) * w.ux + (p[2] - hz) * w.uz - mid, half, p[1] - base, eaves / 16]);
    }
  }
  return [...out].map(([key, o]) => ({ key, x: o.x, z: o.z, position: new Float32Array(o.p), colour: new Uint8Array(o.c), wall: new Float32Array(o.w) }));
}

self.onmessage = async (e: MessageEvent<ModelJob>) => {
  const { tile, url } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const data = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), patches = build(new Uint16Array(data), e.data);
    self.postMessage({ tile, patches } satisfies ModelResult, { transfer: patches.flatMap((p) => [p.position.buffer, p.colour.buffer, p.wall.buffer]) });
  } catch (err) {
    self.postMessage({ tile, patches: [], error: String(err) } satisfies ModelResult);
  }
};
