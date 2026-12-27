import type { BoardEntry, FlightMode, Profile, Submission, SubmitResult } from '@spidi-flight/shared';
import { isBundled } from '../android';

/** Permanent data on the game server: ranking, ghosts, profiles. Errors carry a text to show. */
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (isBundled()) throw new Error('Dafür braucht es einen Server (Hauptmenü → Server).');
  let res: Response;
  try {
    res = await fetch(path, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    throw new Error('Der Server ist nicht erreichbar.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Fehler ${res.status}`);
  return data;
}

export const fetchRanking = (task: string, aircraft: string, mode: FlightMode) => call<{ entries: BoardEntry[] }>(`/api/ranking?${new URLSearchParams({ task, aircraft, mode })}`).then((r) => r.entries);
export const fetchGhost = (id: string) => call<BoardEntry & { flight: number[] }>(`/api/ghost?id=${encodeURIComponent(id)}`);
export const submitFlight = (s: Submission) => call<SubmitResult>('/api/flights', 'POST', s);
export const fetchProfiles = () => call<{ enabled: boolean; profiles: Profile[] }>('/api/profiles');
export const storeProfile = (p: Profile) => call<{ profile: Profile }>('/api/profiles', 'POST', p).then((r) => r.profile);
export const removeProfile = (id: string) => call('/api/profiles', 'DELETE', { id });
