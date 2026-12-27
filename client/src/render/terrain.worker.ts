import { decodeTile, Runway, type RunwaySpec } from '@spidi-flight/shared';

/** Fetches and unpacks tiles beside the game, and prepares what the graphics card needs. */
export interface TileJob {
  id: number;
  url: string;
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
  /** lowest and highest point of 8 × 8 blocks */
  range: Float32Array<ArrayBuffer>;
}

export const BLOCKS = 8;

self.onmessage = async (e: MessageEvent<TileJob>) => {
  const { id, url, cells, cell, x, z, runways } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const { heights, water } = decodeTile(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), cells);
    const n = cells + 3, metres = new Float32Array(n * n), surface = new Uint8Array(n * n * 4), range = new Float32Array(BLOCKS * BLOCKS * 2), size = cells * cell;
    for (let i = 0; i < metres.length; i++) metres[i] = heights[i] / 10;
    for (const spec of runways) {
      if (spec.x < x - 600 || spec.x > x + size + 600 || spec.z < z - 600 || spec.z > z + size + 600) continue;
      const r = new Runway(spec);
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
    const out = { id, heights: heights as Uint16Array<ArrayBuffer>, water: water as Uint8Array<ArrayBuffer>, metres, surface, range };
    self.postMessage(out, { transfer: [heights.buffer as ArrayBuffer, water.buffer as ArrayBuffer, metres.buffer, surface.buffer, range.buffer] });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
