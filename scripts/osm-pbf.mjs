/**
 * Liest einen OpenStreetMap-Auszug (.osm.pbf, z. B. von Geofabrik) ohne fremde Bibliothek.
 * Format: https://wiki.openstreetmap.org/wiki/PBF_Format
 */
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** Felder einer Protobuf-Nachricht: ruft `on(nummer, wert)`, Bytefelder als [von, bis]. */
class Reader {
  constructor(buf, at = 0, end = buf.length) {
    [this.b, this.i, this.end] = [buf, at, end];
  }
  /** Zahlen bis 2^53 */
  varint() {
    let v = 0, k = 1, c;
    do {
      c = this.b[this.i++];
      v += (c & 127) * k;
      k *= 128;
    } while (c & 128);
    return v;
  }
  signed() {
    const v = this.varint();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  fields(on) {
    while (this.i < this.end) {
      const tag = this.varint(), type = tag & 7;
      if (type === 0) on(tag >>> 3, this.varint());
      else if (type === 2) {
        const n = this.varint(), at = this.i;
        this.i += n;
        on(tag >>> 3, [at, at + n]);
      } else if (type === 5) this.i += 4;
      else if (type === 1) this.i += 8;
      else throw new Error(`Protobuf-Typ ${type}`);
    }
  }
}
const list = (b, [at, end], signed, delta) => {
  const r = new Reader(b, at, end), out = [];
  let v = 0;
  while (r.i < end) {
    const x = signed ? r.signed() : r.varint();
    out.push(delta ? (v += x) : x);
  }
  return out;
};

/**
 * `want(tags, art)`: Gruppe eines Weges ('way') oder einer Relation ('relation'), sonst null. `box`: [Süd, West, Nord, Ost];
 * was sie berührt, kommt ganz mit. Ergebnis pro Gruppe: Elemente wie von der Overpass API mit `out geom`.
 * `wantNode(tags)`: dasselbe für einzelne Punkte; ohne sie bleiben die Merkmale der Punkte ungelesen.
 */
export function readOsm(file, box, groups, want, wantNode) {
  const fd = openSync(file, 'r'), size = statSync(file).size, out = Object.fromEntries(groups.map((g) => [g, []]));
  const read = (at, n) => {
    const b = Buffer.allocUnsafe(n);
    readSync(fd, b, 0, n, at);
    return b;
  };
  const block = ({ at, n }) => {
    const b = read(at, n);
    let data = null;
    new Reader(b).fields((f, v) => {
      if (f === 1) data = b.subarray(...v);
      else if (f === 3) data = inflateSync(b.subarray(...v));
    });
    if (!data) throw new Error('Unbekannte Kompression im OSM-Auszug');
    const strings = [], parts = [], o = { data, strings, parts, granularity: 100, lat: 0, lon: 0 };
    new Reader(data).fields((f, v) => {
      if (f === 1) new Reader(data, ...v).fields((_, s) => strings.push(s));
      else if (f === 2) parts.push(v);
      else if (f === 17) o.granularity = v;
      else if (f === 19) o.lat = v;
      else if (f === 20) o.lon = v;
    });
    return o;
  };
  const text = (o, i) => o.data.toString('utf8', ...o.strings[i]);
  const tags = (o, keys, vals) => Object.fromEntries(keys.map((k, i) => [text(o, k), text(o, vals[i])]));

  // Punkte blockweise, nach Nummer geordnet; Wege kommen danach, Relationen am Schluss
  const first = [], ids = [], lats = [], lons = [], ways = [], relations = [];
  for (let at = 0; at < size; ) {
    const n = read(at, 4).readUInt32BE(0), head = read(at + 4, n);
    let type = '', bytes = 0;
    new Reader(head).fields((f, v) => {
      if (f === 1) type = head.toString('latin1', ...v);
      else if (f === 3) bytes = v;
    });
    const place = { at: at + 4 + n, n: bytes };
    at = place.at + bytes;
    if (type !== 'OSMData') continue;
    const o = block(place);
    let hasWays = false;
    for (const part of o.parts) new Reader(o.data, ...part).fields((f, v) => {
      if (f === 2) {
        const d = {};
        new Reader(o.data, ...v).fields((g, w) => (d[g] = w));
        const id = list(o.data, d[1], true, true), scale = o.granularity * 1e-9;
        first.push(id[0]);
        ids.push(Float64Array.from(id));
        lats.push(Float64Array.from(list(o.data, d[8], true, true), (x) => x * scale + o.lat * 1e-9));
        lons.push(Float64Array.from(list(o.data, d[9], true, true), (x) => x * scale + o.lon * 1e-9));
        if (!wantNode || !d[10]) return;
        // Merkmale aller Punkte hintereinander: Schlüssel, Wert, …, 0
        const kv = list(o.data, d[10]);
        for (let i = 0, k = 0; k < id.length; k++, i++) {
          const keys = [], vals = [];
          for (; kv[i]; i += 2) {
            keys.push(kv[i]);
            vals.push(kv[i + 1]);
          }
          if (!keys.length) continue;
          const t = tags(o, keys, vals), group = wantNode(t), lat = lats.at(-1)[k], lon = lons.at(-1)[k];
          if (group && lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3]) out[group].push({ type: 'node', id: id[k], tags: t, lat, lon });
        }
      } else if (f === 3) hasWays = true;
      else if (f === 4) {
        const d = {};
        new Reader(o.data, ...v).fields((g, w) => (d[g] = w));
        if (!d[2]) return;
        const t = tags(o, list(o.data, d[2]), list(o.data, d[3])), group = want(t, 'relation');
        if (!group || !d[9]) return;
        const roles = list(o.data, d[8]), types = list(o.data, d[10]);
        relations.push({ group, id: d[1], tags: t, members: list(o.data, d[9], true, true).flatMap((ref, i) => (types[i] === 1 ? [{ type: 'way', ref, role: text(o, roles[i]) }] : [])), nodes: list(o.data, d[9], true, true).flatMap((ref, i) => (types[i] === 0 ? [{ ref, role: text(o, roles[i]) }] : [])) });
      }
    });
    if (hasWays) ways.push(place);
  }
  const point = (id) => {
    let lo = 0, hi = first.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (first[m] <= id) lo = m;
      else hi = m - 1;
    }
    const a = ids[lo];
    let l = 0, r = a.length - 1;
    while (l < r) {
      const m = (l + r) >> 1;
      if (a[m] < id) l = m + 1;
      else r = m;
    }
    return a[l] === id ? { lat: lats[lo][l], lon: lons[lo][l] } : null;
  };
  const [s, w, n, e] = box, touches = (g) => {
    let a = 90, b = 180, c = -90, d = -180;
    for (const p of g) {
      if (!p) continue;
      a = Math.min(a, p.lat); c = Math.max(c, p.lat);
      b = Math.min(b, p.lon); d = Math.max(d, p.lon);
    }
    return a <= n && c >= s && b <= e && d >= w;
  };
  const members = new Map(relations.flatMap((r) => r.members.map((m) => [m.ref, null])));
  for (const place of ways) {
    const o = block(place);
    for (const part of o.parts) new Reader(o.data, ...part).fields((f, v) => {
      if (f !== 3) return;
      const d = {};
      new Reader(o.data, ...v).fields((g, x) => (d[g] = x));
      const group = d[2] ? want(tags(o, list(o.data, d[2]), list(o.data, d[3])), 'way') : null, member = members.has(d[1]);
      if ((!group && !member) || !d[8]) return;
      const geometry = list(o.data, d[8], true, true).map(point);
      if (member) members.set(d[1], geometry);
      if (group && touches(geometry)) out[group].push({ type: 'way', id: d[1], tags: tags(o, list(o.data, d[2]), list(o.data, d[3])), geometry: geometry.filter(Boolean) });
    });
  }
  closeSync(fd);
  for (const r of relations) {
    const m = r.members.map((x) => ({ ...x, geometry: members.get(x.ref) ?? undefined }));
    if (m.some((x) => x.geometry && touches(x.geometry))) out[r.group].push({ type: 'relation', id: r.id, tags: r.tags, members: m, nodes: r.nodes });
  }
  // feste Reihenfolge: zuerst Relationen, dann Wege, je nach Nummer
  for (const g of groups) out[g].sort((x, y) => (x.type < y.type ? -1 : x.type > y.type ? 1 : x.id - y.id));
  return out;
}
