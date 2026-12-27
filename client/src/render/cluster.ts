/**
 * Coarse copy of a mesh for the distance: all corners within a cell of the grid become one, with their mean place and
 * colour. Triangles that collapse or lie on each other (upper and lower side of a thin wing) go. Without index.
 */
export function thin(position: ArrayLike<number>, color: ArrayLike<number>, index: ArrayLike<number>, cell: number) {
  const cells = new Map<string, number>(), of: number[] = [], sum: number[][] = [];
  for (let i = 0; i < position.length; i += 3) {
    const p = [position[i], position[i + 1], position[i + 2]], key = p.map((v) => Math.round(v / cell)).join();
    let n = cells.get(key);
    if (n === undefined) {
      cells.set(key, (n = sum.length));
      sum.push([0, 0, 0, 0, 0, 0, 0]);
    }
    of.push(n);
    [...p, color[i], color[i + 1], color[i + 2], 1].forEach((v, k) => (sum[n][k] += v));
  }
  const seen = new Set<string>(), corners: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = [of[index[i]], of[index[i + 1]], of[index[i + 2]]], key = [...t].sort((a, b) => a - b).join();
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || seen.has(key)) continue;
    seen.add(key);
    corners.push(...t);
  }
  const part = (from: number) => new Float32Array(corners.flatMap((n) => [0, 1, 2].map((k) => sum[n][from + k] / sum[n][6])));
  return { position: part(0), color: part(3) };
}
