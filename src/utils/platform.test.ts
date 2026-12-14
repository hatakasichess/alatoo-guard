import { describe, expect, it } from 'vitest';
import { installHintKind } from './platform';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_INSTAGRAM = `${IPHONE_SAFARI} Instagram 350.0.0.0.0 (iPhone15,2; iOS 18_1; ru_RU)`;
const ANDROID_INSTAGRAM =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 350.0.0.0';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('install hint', () => {
  it('tells iPhone/iPad users how to add to the home screen', () => {
    expect(installHintKind(IPHONE_SAFARI, 5, false, false)).toBe('ios');
    expect(installHintKind(IPAD, 5, false, false)).toBe('ios');
    expect(installHintKind(IPAD, 0, false, false)).toBeNull(); // a real Mac
  });

  it('asks people in Instagram/Telegram browsers to open Safari or Chrome', () => {
    expect(installHintKind(IPHONE_INSTAGRAM, 5, false, false)).toBe('inApp');
    expect(installHintKind(ANDROID_INSTAGRAM, 5, false, false)).toBe('inApp');
  });

  it('stays quiet when installed, in the app, or where Chrome can install itself', () => {
    expect(installHintKind(IPHONE_SAFARI, 5, true, false)).toBeNull();
    expect(installHintKind(ANDROID_CHROME, 5, false, true)).toBeNull();
    expect(installHintKind(ANDROID_CHROME, 5, false, false)).toBeNull();
  });
});
