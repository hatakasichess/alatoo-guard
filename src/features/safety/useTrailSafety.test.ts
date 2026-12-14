import { describe, expect, it } from 'vitest';
import { fillTemplate, lowBatteryThreshold } from './useTrailSafety';

describe('low battery threshold', () => {
  it('warns at 20% and 10% unless charging', () => {
    expect(lowBatteryThreshold(55, false)).toBeNull();
    expect(lowBatteryThreshold(20, false)).toBe(20);
    expect(lowBatteryThreshold(11, false)).toBe(20);
    expect(lowBatteryThreshold(10, false)).toBe(10);
    expect(lowBatteryThreshold(4, true)).toBeNull();
  });
});

describe('fillTemplate', () => {
  it('fills placeholders and blanks unknown ones', () => {
    expect(fillTemplate('До трека {distance}, {bearing}{x}', { distance: '120 м', bearing: 'С' })).toBe('До трека 120 м, С');
  });
});
