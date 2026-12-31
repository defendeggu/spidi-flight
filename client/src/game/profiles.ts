import { emptyLog, mergeLogs, parseProfile, type Profile } from '@spidi-flight/shared';
import { fetchProfiles, removeProfile, storeProfile } from '../net/api';

const KEY = 'spidi-flight-profiles';

interface Stored {
  active: string | null;
  list: { profile: Profile; /** the server has it too */ shared: boolean }[];
}

export function parseStored(raw: string | null): Stored {
  try {
    const o = JSON.parse(raw ?? '{}') as { active?: unknown; list?: unknown };
    const list = (Array.isArray(o.list) ? o.list : []).flatMap((x: { profile?: unknown; shared?: unknown } | null) => {
      const profile = parseProfile(x?.profile);
      return profile ? [{ profile, shared: x!.shared === true }] : [];
    });
    return { active: list.find((x) => x.profile.id === o.active)?.profile.id ?? null, list };
  } catch {
    return { active: null, list: [] };
  }
}

/**
 * What both sides know: the better logbooks count, profiles only known here go to the server, and those the
 * server no longer has were deleted on another device. Returns the new list and what the server is missing.
 */
export function reconcile(here: Stored['list'], there: readonly Profile[]) {
  const list = here.filter((x) => !x.shared || there.some((p) => p.id === x.profile.id)), send: Profile[] = [];
  for (const p of there) {
    const own = list.find((x) => x.profile.id === p.id);
    if (!own) {
      list.push({ profile: p, shared: true });
      continue;
    }
    const log = mergeLogs(own.profile.log, p.log), ahead = JSON.stringify(log) !== JSON.stringify(p.log) || own.profile.name !== p.name || own.profile.livery !== p.livery;
    // into the same object: a flight that is already under way keeps writing into it
    Object.assign(own.profile.log, log);
    own.shared = true;
    if (ahead) send.push(own.profile);
  }
  for (const x of list) if (!x.shared) send.push(x.profile);
  return { list, send };
}

/** Profiles of this device, kept in step with the server as far as it can be reached. */
export class Profiles {
  private data: Stored;

  constructor() {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      /* forbidden: only for this visit */
    }
    this.data = parseStored(raw);
  }

  get all() {
    return this.data.list.map((x) => x.profile);
  }

  get active() {
    return this.get(this.data.active);
  }

  get(id: string | null | undefined) {
    return this.all.find((p) => p.id === id) ?? null;
  }

  choose(id: string | null) {
    this.data.active = this.get(id)?.id ?? null;
    this.keep();
  }

  create(name: string) {
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''), profile: Profile = { id, name, livery: 0, log: emptyLog() };
    this.data.list.push({ profile, shared: false });
    this.data.active = id;
    this.keep();
    return profile;
  }

  /** After every change. */
  save(p: Profile) {
    this.keep();
    void this.send(p);
  }

  private async send(p: Profile) {
    try {
      await storeProfile(p);
      const x = this.data.list.find((y) => y.profile.id === p.id);
      if (x) x.shared = true;
      this.keep();
    } catch {
      /* not reachable: the next visit tries again */
    }
  }

  remove(id: string) {
    const x = this.data.list.find((y) => y.profile.id === id);
    this.data.list = this.data.list.filter((y) => y !== x);
    if (this.data.active === id) this.data.active = null;
    this.keep();
    if (x?.shared) removeProfile(id).catch(() => {});
  }

  /** True if something has come from the server. */
  async sync() {
    try {
      const { enabled, profiles } = await fetchProfiles();
      if (!enabled) return false;
      const there = profiles.map(parseProfile).filter((p) => p !== null), { list, send } = reconcile(this.data.list, there);
      this.data.list = list;
      this.data.active = this.active?.id ?? null;
      this.keep();
      for (const p of send) await this.send(p);
      return true;
    } catch {
      return false;
    }
  }

  private keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* full or forbidden: only for this visit */
    }
  }
}
