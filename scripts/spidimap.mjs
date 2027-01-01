/** Dateiformat der Kartenmodule: «SPIDIMAP1\n», Länge der Liste (Uint32 LE), Liste als JSON [[Name, Bytes], …], dann alle Dateien hintereinander. */
import { createHash } from 'node:crypto';

/** `files`: [Name, Buffer][] */
export function packMap(files) {
  const list = Buffer.from(JSON.stringify(files.map(([name, b]) => [name, b.length]))), size = Buffer.alloc(4);
  size.writeUInt32LE(list.length);
  const pack = Buffer.concat([Buffer.from('SPIDIMAP1\n'), size, list, ...files.map((f) => f[1])]);
  return { pack, sha256: createHash('sha256').update(pack).digest('hex') };
}
