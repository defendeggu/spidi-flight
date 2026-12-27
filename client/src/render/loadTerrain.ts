import { BUTTWIL, HeightField, Runway, type TerrainIndex } from '@spidi-flight/shared';

export interface Terrain {
  field: HeightField;
  runway: Runway;
}

async function unpack(url: string) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Loads the finest level completely (M1: 36 tiles, 2 MB); from M2 on tiles are streamed. */
export async function loadTerrain(progress: (share: number) => void): Promise<Terrain> {
  const res = await fetch('/terrain/index.json');
  if (!res.ok) throw new Error(`Gelände: HTTP ${res.status}`);
  const index = (await res.json()) as TerrainIndex;
  const files = Object.entries(index.levels.find((l) => l.cell === index.area.cell)!.tiles);
  let done = 0;
  const tiles = new Map(
    await Promise.all(files.map(async ([key, file]) => {
      const data = await unpack(`/terrain/${file}`);
      progress(++done / files.length);
      return [key, data] as const;
    })),
  );
  const field = new HeightField(index, tiles);
  const runway = new Runway(BUTTWIL, (x, z) => field.groundAt(x, z));
  field.addRunway(runway);
  return { field, runway };
}
