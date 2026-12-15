import { describe, expect, it } from 'vitest';
import { backgroundGpsLimit } from './BackgroundGpsHint';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('background GPS limit', () => {
  it('none in the Android app, iPhone/iPad in Safari, otherwise the browser limit', () => {
    expect(backgroundGpsLimit(true, ANDROID, 5)).toBe('none');
    expect(backgroundGpsLimit(false, IPHONE, 5)).toBe('ios');
    expect(backgroundGpsLimit(false, IPAD, 5)).toBe('ios');
    expect(backgroundGpsLimit(false, IPAD, 0)).toBe('web');
    expect(backgroundGpsLimit(false, ANDROID, 5)).toBe('web');
  });
});
