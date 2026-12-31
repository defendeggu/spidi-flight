import { describe, expect, it } from 'vitest';
import { isNewer, parseRelease, parseVersion } from './update';

const sha = 'a'.repeat(64);
const asset = (name: string, more = {}) => ({ name, size: 1000, digest: `sha256:${sha}`, browser_download_url: `https://github.com/defendeggu/spidi-flight/releases/download/v1.10.0/${name}`, ...more });
const exe = 'Spidi-Flight-Setup-1.10.0.exe', apk = 'Spidi-Flight-1.10.0.apk';
const release = (assets: unknown, more = {}) => ({ tag_name: 'v1.10.0', draft: false, prerelease: false, assets, ...more });

describe('versions', () => {
  it('compares by number, not by text', () => {
    expect(isNewer('1.10.0', '1.9.1')).toBe(true);
    expect(isNewer('1.9.1', '1.10.0')).toBe(false);
    expect(isNewer('2.0.0', '1.99.99')).toBe(true);
    expect(isNewer('1.9.1', '1.9.1')).toBe(false);
  });
  it('never calls something newer that is no version', () => {
    for (const v of ['', '1.2', 'v2.0.0', '2.0.0-beta', '2.0.0\n', '02.0.0']) {
      expect(parseVersion(v)).toBeNull();
      expect(isNewer(v, '1.0.0')).toBe(false);
    }
  });
});

describe('release on GitHub', () => {
  it('finds the file of each device', () => {
    const r = parseRelease(release([asset(exe), asset(apk), asset('notes.txt')]))!;
    expect(r.version).toBe('1.10.0');
    expect(r.files.windows).toEqual({ name: exe, size: 1000, sha256: sha, url: asset(exe).browser_download_url });
    expect(r.files.android?.name).toBe(apk);
  });
  it('leaves out files from elsewhere, without a checksum or with a strange size', () => {
    for (const bad of [{ browser_download_url: `https://example.com/${exe}` }, { digest: null }, { digest: 'sha256:xyz' }, { size: 0 }, { size: 1e12 }, { size: '1000' }])
      expect(parseRelease(release([asset(exe, bad)]))!.files).toEqual({});
  });
  it('refuses drafts, pre-releases and nonsense', () => {
    for (const raw of [null, 5, {}, release([], { draft: true }), release([], { prerelease: true }), release([], { tag_name: '1.10.0' }), release([], { tag_name: 'v1.10' })])
      expect(parseRelease(raw)).toBeNull();
    expect(parseRelease(release('x'))).toEqual({ version: '1.10.0', files: {} });
  });
});
