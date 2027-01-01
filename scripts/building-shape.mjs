/**
 * Führt ein Gebäude aus swissBUILDINGS3D auf die einfache Form des Spiels zurück: Rechteck, Traufe, First, Dachform.
 * Reine Rechnung ohne Dateien. Koordinaten lokal: x = Ost, z = Süd, y = m ü. M.
 */

/** wie ROOF in shared/src/terrain/landuse.ts; `cross`: First quer zur Länge, Pultdach: wohin es fällt (Länge +/−, Breite +/−) */
export const ROOF = { flat: 0, saddle: 1, cross: 2, hip: 3, shedA: 4, shedB: 5, shedC: 6, shedD: 7 };

const DEG = Math.PI / 180;
/** flacher als das gilt eine Dachfläche als eben */
const LEVEL = 8 * DEG;

/** Kanten, die nur zu einem Dreieck gehören: der Umriss einer Dreiecksfläche, als [[xa, za], [xb, zb]] in der Umlaufrichtung. */
export function outline(tris) {
  const key = (x, z) => `${Math.round(x * 50)},${Math.round(z * 50)}`, edges = new Map();
  for (const t of tris) {
    const p = [[t[0], t[2]], [t[3], t[5]], [t[6], t[8]]];
    // alle gleich herum
    if ((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]) < 0) p.reverse();
    for (let i = 0; i < 3; i++) {
      const a = p[i], b = p[(i + 1) % 3], ka = key(...a), kb = key(...b);
      if (ka === kb) continue;
      if (edges.has(`${kb}|${ka}`)) edges.delete(`${kb}|${ka}`);
      else edges.set(`${ka}|${kb}`, [a, b]);
    }
  }
  return [...edges.values()];
}

/** Fläche im Grundriss */
const plan = (t) => Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) / 2;

/** kleinstes Rechteck um den Umriss, flächentreu verkleinert; `long` ist die längere Hälfte */
export function rectangle(edges, area) {
  let best = null;
  for (const [[xa, za], [xb, zb]] of edges) {
    const l = Math.hypot(xb - xa, zb - za);
    if (l < 1) continue;
    const ux = (xb - xa) / l, uz = (zb - za) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [[x, z]] of edges) {
      const a = x * ux + z * uz, b = -x * uz + z * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const f = (a1 - a0) * (b1 - b0);
    if (!best || f < best.f - 0.01) best = { f, ux, uz, a0, a1, b0, b1 };
  }
  if (!best) return null;
  const { ux, uz, a0, a1, b0, b1, f } = best, a = (a0 + a1) / 2, b = (b0 + b1) / 2, k = Math.sqrt(Math.min(1, area / f));
  let long = ((a1 - a0) / 2) * k, wide = ((b1 - b0) / 2) * k, angle = Math.atan2(uz, ux);
  if (wide > long) [long, wide, angle] = [wide, long, angle + Math.PI / 2];
  return { x: a * ux - b * uz, z: a * uz + b * ux, long, wide, angle: ((angle % Math.PI) + Math.PI) % Math.PI, fill: Math.min(1, area / f) };
}

/**
 * `roof`, `floor`: Dreiecke als [x, y, z, x, y, z, x, y, z]. Ohne Grundriss zählt der Umriss des Dachs.
 * Liefert null für alles, was im Spiel nicht zu sehen wäre.
 */
export function shapeOf(roof, floor) {
  const base = floor.length ? floor : roof, area = base.reduce((s, t) => s + plan(t), 0);
  if (area < 12 || !roof.length) return null;
  const r = rectangle(outline(base), area);
  if (!r || r.wide < 1) return null;
  const c = Math.cos(r.angle), s = Math.sin(r.angle);
  // Fläche im Grundriss nach Fallrichtung: Länge +, Länge −, Breite +, Breite −
  const falls = [0, 0, 0, 0], heights = [];
  let total = 0, level = 0, sum = 0;
  for (const t of roof) {
    const f = plan(t);
    if (f < 0.01) continue;
    const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (ny < 0) [nx, ny, nz] = [-nx, -ny, -nz];
    total += f;
    sum += (f * (t[1] + t[4] + t[7])) / 3;
    heights.push([t[1], f / 3], [t[4], f / 3], [t[7], f / 3]);
    if (Math.atan2(Math.hypot(nx, nz), ny) < LEVEL) {
      level += f;
      continue;
    }
    const along = nx * c + nz * s, across = -nx * s + nz * c;
    if (Math.abs(along) > Math.abs(across)) falls[along > 0 ? 0 : 1] += f;
    else falls[across > 0 ? 2 : 3] += f;
  }
  if (!total) return null;
  const mean = sum / total;
  heights.sort((a, b) => a[0] - b[0]);
  const at = (q) => {
    let n = 0;
    for (const [h, f] of heights) if ((n += f) >= q * total) return h;
    return heights.at(-1)[0];
  };
  const flat = { ...r, area, roof: ROOF.flat, eaves: mean, ridge: mean };
  const steep = total - level;
  if (steep < total * 0.45) return flat;
  const [a, b, d, e] = falls.map((f) => f / steep), ridge = at(0.97), most = Math.max(a, b, d, e);
  // Traufe so, dass das Volumen stimmt; nicht tiefer als das Dach wirklich reicht
  const eaves = (share) => Math.min(ridge - 0.3, Math.max(heights[0][0], (mean - ridge * share) / (1 - share)));
  if (most > 0.72) return { ...r, area, roof: ROOF.shedA + [a, b, d, e].indexOf(most), eaves: eaves(0.5), ridge };
  if (Math.min(a, b) > 0.07 && Math.min(d, e) > 0.07 && r.fill > 0.75) return { ...r, area, roof: ROOF.hip, eaves: eaves(0.5 - r.wide / r.long / 6), ridge };
  return { ...r, area, roof: d + e >= a + b ? ROOF.saddle : ROOF.cross, eaves: eaves(0.5), ridge };
}

/**
 * Der Kirchturm steckt in den Daten meist im selben Gebäude wie das Schiff: alles, was weit über das übrige Dach
 * hinausragt. `rest` sind die Dachflächen ohne ihn. Null, wenn kein Turm zu erkennen ist.
 */
export function towerOf(roof) {
  const list = roof.map((t) => ({ t, f: plan(t), top: Math.max(t[1], t[4], t[7]), low: Math.min(t[1], t[4], t[7]) })).sort((a, b) => a.top - b.top);
  const total = list.reduce((s, r) => s + r.f, 0), peak = list.at(-1);
  if (!peak || !total) return null;
  const tip = [1, 4, 7].find((i) => peak.t[i] === peak.top), px = peak.t[tip - 1], pz = peak.t[tip + 1];
  // Dach ohne die nahe Umgebung der höchsten Stelle
  const near = (r) => [0, 3, 6].every((i) => Math.hypot(r.t[i] - px, r.t[i + 2] - pz) < 7.5), others = list.filter((r) => !near(r)), nave = others.length ? Math.max(...others.map((r) => r.top)) : -Infinity;
  const high = list.filter((r) => near(r) && r.top > nave + 1), area = high.reduce((s, r) => s + r.f, 0);
  if (others.length && peak.top < nave + 3) return null;
  if (!others.length && peak.top - list[0].low < 5) return null;
  if (area < 1.5 || area > 170) return null;
  const edges = outline(high.map((r) => r.t)), r = rectangle(edges, area);
  if (!r) return null;
  return { x: r.x, z: r.z, half: Math.sqrt(r.long * r.wide), eaves: Math.min(...high.map((h) => h.low)), top: peak.top, rest: list.filter((h) => !high.includes(h)).map((h) => h.t) };
}
