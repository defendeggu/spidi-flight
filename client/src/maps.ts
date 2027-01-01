import type { MapModule, MapsInfo } from '@spidi-flight/shared';
import { isBundled } from './android';

const ask = async (init: RequestInit = {}): Promise<MapsInfo> => {
  const res = await fetch('/api/maps', { cache: 'no-store', signal: AbortSignal.timeout(10_000), ...init }), answer = (await res.json()) as MapsInfo & { error?: string };
  if (!res.ok || !Array.isArray(answer.maps)) throw new Error(answer.error ?? `Karten: HTTP ${res.status}`);
  return answer;
};

/** Which map modules exist and which are there; in the Android app the app itself answers (MainActivity.java). */
export const mapsInfo = () => ask();

/** Loads or removes a module; loading goes on after the answer. */
export async function changeMap(id: string, action: 'load' | 'remove', password?: string): Promise<MapsInfo> {
  if (!isBundled()) return ask({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, action, password }) });
  location.assign(`spidi-flight://map?action=${action}&id=${encodeURIComponent(id)}`);
  // the app takes the address a moment later
  await new Promise((r) => setTimeout(r, 400));
  return ask();
}

/** The modules that are there, with the folder of their files. Without them (or without a server) there is the basic map. */
export async function loadModules(): Promise<{ module: MapModule; folder: string }[]> {
  const info = await mapsInfo().catch(() => null), there = (info?.maps ?? []).flatMap((m) => (m.folder ? [`/maps/${m.folder}`] : []));
  const all = await Promise.all(there.map(async (folder) => {
    try {
      const res = await fetch(`${folder}/module.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { module: (await res.json()) as MapModule, folder };
    } catch (e) {
      console.warn(`Kartenmodul ${folder}:`, e);
      return null;
    }
  }));
  return all.filter((m) => m !== null);
}
