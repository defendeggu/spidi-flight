import { parseEmblem } from '@spidi-flight/shared';
// types only, nothing of the server gets into the client
import type { LinkedPlayer, SpidiState } from '../../../server/src/spidiTypes';
import { html, type SafeHtml } from './html';

/**
 * Badges earned over all Spidi games (github.com/defendeggu/spidi-kit). Only the build for the Docker image has
 * this; in the apps Vite removes everything behind LINK.
 */
const LINK = typeof __SPIDI_LINK__ !== 'undefined' && __SPIDI_LINK__;
const SEEN = 'spidi-flight-badges';
const LEVELS = ['', 'Bronze', 'Silber', 'Gold'];

let state: SpidiState = { on: false };

/** Asks the own server; true if something is different now. */
export async function refreshBadges(): Promise<boolean> {
  if (!LINK) return false;
  const before = JSON.stringify(state);
  try {
    const res = await fetch('/api/spidi', { cache: 'no-store' });
    if (res.ok) state = (await res.json()) as SpidiState;
  } catch {
    /* not reachable: what is known stays */
  }
  return JSON.stringify(state) !== before;
}

const playerOf = (profile: string | null | undefined): LinkedPlayer | undefined => (LINK && profile && state.on ? state.players.find((p) => p.profiles.includes(profile)) : undefined);

/** Favourite badge of a profile, for next to the name. */
export const emblemOf = (profile: string | null | undefined) => parseEmblem(playerOf(profile)?.emblem?.icon);

/** All badges, in the profile; the favourite one is chosen on the page of the hub. */
export function badgeRow(profile: string): SafeHtml | '' {
  const badges = playerOf(profile)?.badges;
  return badges?.length ? html`<h3>Spidi-Badges</h3><div class="badges">${badges.map((b) => html`<div class="earned"><b>${b.icon} ${b.title}</b><small>${LEVELS[b.level]}, aus allen Spidi-Spielen</small></div>`)}</div>` : '';
}

/** Texts for badges that were not announced on this device yet; each one comes once. */
export function newBadges(profiles: readonly { id: string; name: string }[]): string[] {
  if (!LINK || !state.on) return [];
  let seen: unknown;
  try {
    seen = JSON.parse(localStorage.getItem(SEEN) ?? '[]');
  } catch {
    /* broken: everything is announced again */
  }
  const known = new Set(Array.isArray(seen) ? seen : []), texts: string[] = [];
  for (const { id, name } of profiles)
    for (const b of playerOf(id)?.badges ?? []) {
      const key = `${id}:${b.id}:${b.level}`;
      if (known.has(key)) continue;
      known.add(key);
      texts.push(`${b.icon} ${name} hat den Badge «${b.title}» in ${LEVELS[b.level]}.`);
    }
  try {
    if (texts.length) localStorage.setItem(SEEN, JSON.stringify([...known]));
  } catch {
    /* forbidden: announced again the next time */
  }
  return texts;
}
