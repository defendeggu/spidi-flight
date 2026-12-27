import { decodeLanduse, decodeTile, LAND, Runway, type House, type RunwaySpec } from '@spidi-flight/shared';

/** Fetches and unpacks tiles beside the game, and prepares what the graphics card needs. */
export interface TileJob {
  id: number;
  url: string;
  /** file with the land use, if there is one */
  land: string | null;
  /** points per cell of the road picture */
  roadScale: 1 | 2;
  cells: number;
  cell: number;
  /** local position of the first point without margin */
  x: number;
  z: number;
  runways: RunwaySpec[];
}
export interface TileResult {
  id: number;
  error?: string;
  heights: Uint16Array<ArrayBuffer>;
  water: Uint8Array<ArrayBuffer>;
  /** heights in metres with runways */
  metres: Float32Array<ArrayBuffer>;
  /** normal x, normal z, water, spare */
  surface: Uint8Array<ArrayBuffer>;
  /** land use: woods, settlement, fields, known at all */
  cover: Uint8Array<ArrayBuffer>;
  /** road and railway */
  lines: Uint8Array<ArrayBuffer>;
  /** for the game: class per point, roads as in the file, houses */
  land: { cover: Uint8Array<ArrayBuffer>; roads: Uint8Array<ArrayBuffer>; houses: House[] } | null;
  /** lowest and highest point of 8 × 8 blocks */
  range: Float32Array<ArrayBuffer>;
}

export const BLOCKS = 8;

async function unpack(url: string) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

self.onmessage = async (e: MessageEvent<TileJob>) => {
  const { id, url, land, roadScale, cells, cell, x, z, runways } = e.data;
  try {
    const [tile, use] = await Promise.all([unpack(url), land ? unpack(land) : null]), { heights, water } = decodeTile(tile, cells), known = use && decodeLanduse(use, cells, x, z);
    const n = cells + 3, metres = new Float32Array(n * n), surface = new Uint8Array(n * n * 4), range = new Float32Array(BLOCKS * BLOCKS * 2), size = cells * cell;
    for (let i = 0; i < metres.length; i++) metres[i] = heights[i] / 10;
    for (const spec of runways) {
      const r = new Runway(spec), far = r.reach + 2 * cell;
      if (spec.x < x - far || spec.x > x + size + far || spec.z < z - far || spec.z > z + size + far) continue;
      for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) metres[i] = r.blend(x + (k - 1) * cell, z + (j - 1) * cell, metres[i]);
    }
    const wet = (i: number) => (water[i >> 3] >> (i & 7)) & 1;
    for (let j = 0, i = 0; j < n; j++)
      for (let k = 0; k < n; k++, i++) {
        const l = k ? i - 1 : i, r = k < n - 1 ? i + 1 : i, u = j ? i - n : i, d = j < n - 1 ? i + n : i;
        const nx = (metres[l] - metres[r]) / ((r - l) * cell), nz = (metres[u] - metres[d]) / (((d - u) / n) * cell), len = Math.hypot(nx, 1, nz);
        surface[i * 4] = Math.round(127.5 + (nx / len) * 127.5);
        surface[i * 4 + 1] = Math.round(127.5 + (nz / len) * 127.5);
        // softened, so that the shore becomes a smooth line
        surface[i * 4 + 2] = Math.round((255 * (wet(i) * 4 + (wet(l) + wet(r) + wet(u) + wet(d)) * 2 + wet(u - (k ? 1 : 0)) + wet(u + (k < n - 1 ? 1 : 0)) + wet(d - (k ? 1 : 0)) + wet(d + (k < n - 1 ? 1 : 0)))) / 16);
      }
    const b = cells / BLOCKS;
    for (let j = 0; j < BLOCKS; j++)
      for (let k = 0; k < BLOCKS; k++) {
        let lo = Infinity, hi = -Infinity;
        for (let r = j * b; r <= (j + 1) * b; r++) for (let c = k * b; c <= (k + 1) * b; c++) {
          const h = metres[(r + 1) * n + c + 1];
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
        range.set([lo, hi], (j * BLOCKS + k) * 2);
      }
    const cover = new Uint8Array(n * n * 4), lines = new Uint8Array((n * roadScale) ** 2 * 2);
    if (known) {
      const is = (i: number, c: number) => (known.cover[i] === c ? 1 : 0);
      // softened like the shore: 1 2 1 / 2 4 2 / 1 2 1
      for (let j = 0, i = 0; j < n; j++)
        for (let k = 0; k < n; k++, i++) {
          const l = k ? -1 : 0, r = k < n - 1 ? 1 : 0, u = j ? -n : 0, d = j < n - 1 ? n : 0;
          const soft = (c: number) => is(i, c) * 4 + (is(i + l, c) + is(i + r, c) + is(i + u, c) + is(i + d, c)) * 2 + is(i + u + l, c) + is(i + u + r, c) + is(i + d + l, c) + is(i + d + r, c);
          cover[i * 4] = Math.round((soft(LAND.forest) * 255) / 16);
          cover[i * 4 + 1] = Math.round((soft(LAND.built) * 128 + soft(LAND.paved) * 255) / 16);
          cover[i * 4 + 2] = Math.round((soft(LAND.farmland) * 255) / 16);
          cover[i * 4 + 3] = 255;
        }
      const w = n * roadScale, step = 2 / roadScale;
      if (known.roads.length)
        for (let j = 0; j < w; j++)
          for (let k = 0; k < w; k++) {
            let a = 0, b = 0;
            for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) {
              const r = known.roads[(j * step + v) * n * 2 + k * step + u];
              a += r >> 4;
              b += r & 15;
            }
            lines[(j * w + k) * 2] = (a * 17) / (step * step);
            lines[(j * w + k) * 2 + 1] = (b * 17) / (step * step);
          }
    }
    const out: TileResult = { id, cover, lines, land: known && { cover: known.cover as Uint8Array<ArrayBuffer>, roads: known.roads as Uint8Array<ArrayBuffer>, houses: known.houses }, heights: heights as Uint16Array<ArrayBuffer>, water: water as Uint8Array<ArrayBuffer>, metres, surface, range };
    self.postMessage(out, { transfer: [heights.buffer as ArrayBuffer, water.buffer as ArrayBuffer, metres.buffer, surface.buffer, range.buffer, cover.buffer, lines.buffer] });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
