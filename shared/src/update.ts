/**
 * Update from GitHub (concept 8): which version is the newest and which file belongs to which device.
 * Pure functions without network, taken from Spidi Ski; the browser and the Windows app use the same rules.
 */

const REPO = 'defendeggu/spidi-flight';
export const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
/** page of the newest release, for people */
export const RELEASE_PAGE = `https://github.com/${REPO}/releases/latest`;
const DOWNLOADS = `https://github.com/${REPO}/releases/download/`;

/** no installer or APK is anywhere near this size (bytes) */
const MAX_FILE = 1024 * 1024 * 1024;
const VERSION = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

export type UpdatePlatform = 'windows' | 'android';

export interface ReleaseFile {
  name: string;
  url: string;
  size: number;
  /** 64 hex digits, lower case */
  sha256: string;
}

export interface Release {
  version: string;
  files: Partial<Record<UpdatePlatform, ReleaseFile>>;
}

export const releaseFileName = (platform: UpdatePlatform, version: string) =>
  platform === 'windows' ? `Spidi-Flight-Setup-${version}.exe` : `Spidi-Flight-${version}.apk`;

/** "1.10.0" as three numbers; null for anything else (no pre-releases). */
export function parseVersion(v: unknown): [number, number, number] | null {
  const m = typeof v === 'string' ? VERSION.exec(v) : null;
  return m && [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Is `candidate` a higher version than `installed`? False if one of them is no version. */
export function isNewer(candidate: string, installed: string) {
  const a = parseVersion(candidate), b = parseVersion(installed);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

function parseFile(raw: unknown, name: string, version: string): ReleaseFile | null {
  const a = raw as { name?: unknown; browser_download_url?: unknown; size?: unknown; digest?: unknown } | null;
  if (!a || a.name !== name) return null;
  const url = `${DOWNLOADS}v${version}/${name}`;
  const sha256 = typeof a.digest === 'string' ? /^sha256:([0-9a-f]{64})$/.exec(a.digest)?.[1] : undefined;
  if (a.browser_download_url !== url || !sha256) return null;
  if (typeof a.size !== 'number' || !Number.isInteger(a.size) || a.size <= 0 || a.size > MAX_FILE) return null;
  return { name, url, size: a.size, sha256 };
}

/** Answer of RELEASE_API; null if it is no finished release. Files with a foreign address or without a checksum are left out. */
export function parseRelease(raw: unknown): Release | null {
  const r = raw as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  if (!r || typeof r !== 'object' || typeof r.tag_name !== 'string' || !r.tag_name.startsWith('v') || r.draft || r.prerelease) return null;
  const version = r.tag_name.slice(1);
  if (!parseVersion(version)) return null;
  const files: Release['files'] = {};
  for (const platform of ['windows', 'android'] as const)
    for (const a of Array.isArray(r.assets) ? r.assets : []) {
      const file = parseFile(a, releaseFileName(platform, version), version);
      if (file) files[platform] = file;
    }
  return { version, files };
}
