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
  const of = (i: MapsInfo | null) => i?.maps.find((m) => m.id === id), failed = of(await ask().catch(() => null))?.error;
  location.assign(`spidi-flight://map?action=${action}&id=${encodeURIComponent(id)}`);
  // the app takes the address a moment later, on a slow device after seconds: only an answer that shows it counts
  for (const end = performance.now() + 15_000; performance.now() < end; ) {
    await new Promise((r) => setTimeout(r, 300));
    const info = await ask().catch(() => null), m = of(info);
    if (info && m && (action === 'remove' ? !m.folder && !m.old : m.loading !== null || m.folder || (m.error && !failed))) return info;
  }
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
