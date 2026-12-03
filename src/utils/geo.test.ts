import { describe, expect, it } from 'vitest';
import {
  buildEmercomBrief,
  buildSosSmsBody,
  calculateBearing,
  distanceToPolylineMeters,
  formatBishkekDateTime,
  formatDMS,
  haversineMeters
} from './geo';

describe('geo safety utilities', () => {
  it('computes accurate Haversine distance from Ala-Archa Alplager to Ratsek Hut', () => {
    // Alplager ~42.5625, 74.4822 -> Ratsek ~42.5339, 74.5308 (~5.1 km straight-line)
    const dist = haversineMeters(42.5625, 74.4822, 42.5339, 74.5308);
    expect(dist).toBeGreaterThan(4800);
    expect(dist).toBeLessThan(5400);
  });

  it('computes cardinal bearings accurately', () => {
    const north = calculateBearing(42.0, 74.0, 43.0, 74.0);
    const east = calculateBearing(42.0, 74.0, 42.0, 75.0);
    const south = calculateBearing(43.0, 74.0, 42.0, 74.0);
    const west = calculateBearing(42.0, 75.0, 42.0, 74.0);

    expect(north).toBeCloseTo(0, 0);
    expect(east).toBeGreaterThan(88);
    expect(east).toBeLessThan(92);
    expect(south).toBeCloseTo(180, 0);
    expect(west).toBeGreaterThan(268);
    expect(west).toBeLessThan(272);
  });

  it('detects on-trail vs off-trail polyline distance', () => {
    const trail: Array<[number, number]> = [
      [74.4822, 42.5625],
      [74.5138, 42.5433]
    ];

    const onTrail = distanceToPolylineMeters({ lat: 42.5625, lon: 74.4822 }, trail);
    expect(onTrail.distanceMeters).toBeLessThan(1);

    // Shift ~220m north
    const offTrail = distanceToPolylineMeters({ lat: 42.5549, lon: 74.498 }, trail);
    expect(offTrail.distanceMeters).toBeGreaterThan(100);
  });

  it('formats DMS coordinates cleanly', () => {
    const dms = formatDMS(42.5432, 74.4812);
    expect(dms).toMatch(/^42°32'3[56]"N 74°28'52"E$/);
  });

  it('builds ASCII-only single-segment SOS SMS strictly <= 160 chars', () => {
    const body = buildSosSmsBody({
      lat: 42.53391,
      lon: 74.53082,
      altitudeM: 3386,
      batteryPct: 14,
      routeCode: 'ALA-RATSEK',
      issueCode: 'INJURY'
    });

    expect(body.length).toBeLessThanOrEqual(160);
    // ASCII-only GSM-7 check
    expect(/^[\x20-\x7E]+$/.test(body)).toBe(true);
    expect(body).toContain('SOS!');
    expect(body).toContain('42.53391,74.53082');
    expect(body).toContain('ALT:3386m');
  });

  it('formats timestamps strictly in Bishkek UTC+6 and builds standardized 112 SAR brief', () => {
    const utcMs = Date.UTC(2026, 11, 3, 12, 30); // 18:30 in Bishkek (UTC+6)
    const bishkek = formatBishkekDateTime(utcMs);
    expect(bishkek).toBe('03.12, 18:30 (UTC+6)');

    const brief = buildEmercomBrief({
      hikerName: 'Айбек',
      routeName: 'Ала-Арча — Ак-Сай',
      minElevM: 2159,
      maxElevM: 2797,
      deadlineAt: utcMs,
      clothingDesc: 'Красная куртка',
      lastLat: 42.548,
      lastLon: 74.482,
      lastAlt: 2400,
      rescueUrl: 'https://alatoo-guard.pages.dev/#/rescue/abc123'
    });
    expect(brief).toContain('112');
    expect(brief).toContain('03.12, 18:30 (UTC+6)');
    expect(brief).toContain('42.54800, 74.48200');
    expect(brief).toContain('https://maps.google.com/?q=42.548,74.482');
  });
});
