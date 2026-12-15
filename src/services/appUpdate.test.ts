import { describe, expect, it } from 'vitest';
import { appVersionLabel, dismissUpdate, findNewerApk, parseReleaseBuild } from './appUpdate';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const release = (build: number) => (async () => new Response(JSON.stringify({ body: `Android build\nBuild: ${build}\n` }))) as unknown as typeof fetch;

describe('app version', () => {
  it('shows the build number in the Android app and the commit on the website', () => {
    expect(appVersionLabel(123, 'abc1234')).toBe('1.0.123 (abc1234)');
    expect(appVersionLabel(0, 'abc1234')).toBe('abc1234');
  });

  it('reads the build number from the release text', () => {
    expect(parseReleaseBuild('Automatically built\nBuild: 245\n')).toBe(245);
    expect(parseReleaseBuild('no number')).toBeNull();
    expect(parseReleaseBuild(undefined)).toBeNull();
  });
});

describe('APK update check', () => {
  const DAY = 24 * 3600 * 1000;

  it('offers a newer build, at most one check a day, and not again once dismissed', async () => {
    const s = memory();
    expect(await findNewerApk(120, 1_000_000, s, release(125))).toBe(125);
    expect(await findNewerApk(120, 1_000_000 + DAY / 2, s, release(125))).toBeNull(); // checked today
    dismissUpdate(125, s);
    expect(await findNewerApk(120, 1_000_000 + DAY, s, release(125))).toBeNull();
    expect(await findNewerApk(120, 1_000_000 + 2 * DAY, s, release(126))).toBe(126);
  });

  it('nothing on the website, on the latest build, or when GitHub fails', async () => {
    expect(await findNewerApk(0, 0, memory(), release(125))).toBeNull();
    expect(await findNewerApk(125, 0, memory(), release(125))).toBeNull();
    const failing = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    const s = memory();
    expect(await findNewerApk(120, 0, s, failing)).toBeNull();
    // A failed check is retried next time rather than waiting a day.
    expect(await findNewerApk(120, 1, s, release(125))).toBe(125);
  });
});
