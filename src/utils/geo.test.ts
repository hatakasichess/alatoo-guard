import { describe, expect, it } from 'vitest';
import {
  buildEmercomBrief,
  buildRouteDirectionChevrons,
  buildRouteShareUrl,
  buildSmsHref,
  extractPhoneNumber,
  buildCheckInMessage,
  buildSosSmsBody,
  buildTacticalGridGeoJSON,
  calculateBearing,
  computeTightRouteBounds,
  distanceToPolylineMeters,
  extractRouteIdFromUrl,
  formatBishkekDateTime,
  formatDMS,
  haversineMeters,
  isAppleMobilePlatform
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

  it('marks SOS SMS as NOGPS route start, without altitude or map pin, when there is no GPS fix', () => {
    const body = buildSosSmsBody({
      lat: 42.56187,
      lon: 74.48316,
      altitudeM: 2159,
      batteryPct: 91,
      routeCode: 'ALA-AKSAI',
      issueCode: 'LOST',
      noFix: true
    });

    expect(body).toBe('SOS! LOST NOGPS BAT:91% ALA-AKSAI START:42.56187,74.48316');
    expect(body).not.toContain('ALT:');
    expect(body).not.toContain('maps.google.com');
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

  it('computes tight route bounds ignoring distant outliers and enforcing minimum span', () => {
    const poly: Array<[number, number]> = [
      [74.482, 42.562],
      [74.492, 42.555],
      [74.505, 42.548]
    ];
    const bounds = computeTightRouteBounds(poly, [
      { lat: 42.556, lon: 74.494 }, // near trail (< 1.5 km) -> included
      { lat: 41.0, lon: 76.0 } // distant outlier -> ignored
    ]);
    expect(bounds[0]).toBeCloseTo(74.482, 3);
    expect(bounds[2]).toBeCloseTo(74.505, 3);
    expect(bounds[1]).toBeCloseTo(42.548, 3);
    expect(bounds[3]).toBeCloseTo(42.562, 3);

    // Single-point / near-zero span fallback stays strictly positive
    const single = computeTightRouteBounds([[74.482, 42.562]]);
    expect(single[2] - single[0]).toBeGreaterThanOrEqual(0.0024);
    expect(single[3] - single[1]).toBeGreaterThanOrEqual(0.0024);
  });

  it('generates valid directional chevrons and tactical coordinate grid GeoJSON', () => {
    const poly: Array<[number, number]> = [
      [74.482, 42.562],
      [74.495, 42.554],
      [74.51, 42.545]
    ];
    const chevrons = buildRouteDirectionChevrons(poly, 700);
    expect(chevrons.length).toBeGreaterThanOrEqual(2);
    for (const c of chevrons) {
      expect(c).toHaveLength(3);
      for (const [lon, lat] of c) {
        expect(Number.isFinite(lon)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
      }
    }
    expect(buildRouteDirectionChevrons([], 700)).toEqual([]);

    const grid = buildTacticalGridGeoJSON([74.48, 42.54, 74.51, 42.56]);
    expect(grid.type).toBe('FeatureCollection');
    expect(grid.features.length).toBeGreaterThan(10);
    expect(grid.features[0].geometry.type).toBe('LineString');
  });

  it('builds platform-correct SMS URIs for iOS/iPadOS vs Android/desktop', () => {
    const iphoneUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15';
    const ipadDesktopUa = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
    const androidUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36';

    expect(isAppleMobilePlatform(iphoneUa, 'iPhone', 5)).toBe(true);
    expect(isAppleMobilePlatform(ipadDesktopUa, 'MacIntel', 5)).toBe(true);
    expect(isAppleMobilePlatform(ipadDesktopUa, 'MacIntel', 0)).toBe(false);
    expect(isAppleMobilePlatform(androidUa, 'Linux armv8l', 5)).toBe(false);

    expect(buildSmsHref('SOS! 42.5,74.4', iphoneUa, 'iPhone', 5)).toMatch(/^sms:&body=/);
    expect(buildSmsHref('SOS! 42.5,74.4', ipadDesktopUa, 'MacIntel', 5)).toMatch(/^sms:&body=/);
    expect(buildSmsHref('SOS! 42.5,74.4', androidUa, 'Linux armv8l', 5)).toMatch(/^sms:\?body=/);
    expect(buildSmsHref('SOS! 42.5,74.4', ipadDesktopUa, 'MacIntel', 0)).toMatch(/^sms:\?body=/);
  });

  it('parses and formats shareable route deep-links without colliding with rescue links', () => {
    expect(extractRouteIdFromUrl('#/route/karakol-alakul', '')).toBe('karakol-alakul');
    expect(extractRouteIdFromUrl('#/route/gpx-my_trail_1?utm=tg', '')).toBe('gpx-my_trail_1');
    expect(extractRouteIdFromUrl('', '?route=ala-archa-ratsek')).toBe('ala-archa-ratsek');
    expect(extractRouteIdFromUrl('#/rescue/abc123456', '')).toBeNull();
    expect(extractRouteIdFromUrl('#/route/../etc/passwd', '')).toBeNull();

    expect(buildRouteShareUrl('https://alatoo-guard.pages.dev/', 'karakol-alakul')).toBe(
      'https://alatoo-guard.pages.dev/route/karakol-alakul/'
    );
    expect(buildRouteShareUrl('https://alatoo-guard.pages.dev', 'karakol-alakul', 'en')).toBe(
      'https://alatoo-guard.pages.dev/en/route/karakol-alakul/'
    );
    expect(buildRouteShareUrl('https://alatoo-guard.pages.dev', 'karakol-alakul', 'ky')).toBe(
      'https://alatoo-guard.pages.dev/ky/route/karakol-alakul/'
    );
    // A user's own GPX route has no public page: the app link opens it on the map.
    expect(buildRouteShareUrl('https://alatoo-guard.pages.dev', 'custom-1', 'ru', false)).toBe(
      'https://alatoo-guard.pages.dev/#/route/custom-1'
    );
  });

  it('omits elevation range in 112 EMERCOM brief when minElevM/maxElevM are null (custom GPX)', () => {
    const brief = buildEmercomBrief({
      hikerName: 'Тимур',
      routeName: 'Custom GPX Track',
      minElevM: null,
      maxElevM: null,
      deadlineAt: Date.UTC(2026, 11, 3, 12, 30),
      clothingDesc: 'Зелёная куртка',
      rescueUrl: 'https://alatoo-guard.pages.dev/#/rescue/xyz789'
    });
    expect(brief).toContain('Маршрут: Custom GPX Track\n');
    expect(brief).not.toContain('null');
    expect(brief).not.toContain('undefined');
  });
});

describe('SOS SMS recipient', () => {
  it('extracts dialable numbers from the timer contact field', () => {
    expect(extractPhoneNumber('+996 555 12-34-56')).toBe('+996555123456');
    expect(extractPhoneNumber('0555 123 456')).toBe('+996555123456');
    expect(extractPhoneNumber('Мама 0700-11-22-33')).toBe('+996700112233');
    expect(extractPhoneNumber('996 770 123 456')).toBe('+996770123456');
    expect(extractPhoneNumber('+7 (912) 345-67-89')).toBe('+79123456789');
  });

  it('ignores Telegram handles, links and junk', () => {
    expect(extractPhoneNumber('@aibek_kg')).toBeNull();
    expect(extractPhoneNumber('https://t.me/aibek')).toBeNull();
    expect(extractPhoneNumber('Айбек')).toBeNull();
    expect(extractPhoneNumber('12345')).toBeNull();
    expect(extractPhoneNumber('')).toBeNull();
    expect(extractPhoneNumber(undefined)).toBeNull();
  });

  it('puts the recipient before the body delimiter', () => {
    const iphoneUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)';
    expect(buildSmsHref('SOS', iphoneUa, 'iPhone', 5, '+996555123456')).toBe('sms:+996555123456&body=SOS');
    expect(buildSmsHref('SOS', 'Android', 'Linux armv8l', 5, '+996555123456')).toBe('sms:+996555123456?body=SOS');
    expect(buildSmsHref('SOS', 'Android', 'Linux armv8l', 5, null)).toBe('sms:?body=SOS');
  });
});

describe('check-in message', () => {
  it('has coordinates, altitude, route, Bishkek time and a map link', () => {
    const text = buildCheckInMessage({
      lat: 42.560851,
      lon: 74.484031,
      altitudeM: 2201.6,
      routeName: 'Ала-Арча — Водопад Ак-Сай',
      nowMs: Date.parse('2026-07-10T09:05:00Z'),
      lang: 'ru'
    });
    expect(text).toBe(
      'Я в порядке. Сейчас здесь: 42.56085, 74.48403 (2202 м), маршрут «Ала-Арча — Водопад Ак-Сай», 15:05. Карта: https://maps.google.com/?q=42.56085,74.48403'
    );
  });

  it('skips a missing altitude', () => {
    const text = buildCheckInMessage({ lat: 42.5, lon: 74.4, altitudeM: null, routeName: 'X', nowMs: 0, lang: 'en' });
    expect(text).not.toMatch(/\d m\)/);
    expect(text).toContain('https://maps.google.com/?q=42.50000,74.40000');
  });
});

it('includes the hiking group size in the 112 brief only for groups', () => {
  const hike = { hikerName: 'Айбек', routeName: 'Ак-Сай', deadlineAt: 0, clothingDesc: '', rescueUrl: '' };
  expect(buildEmercomBrief({ ...hike, groupSize: 12 })).toContain('Человек в группе: 12');
  expect(buildEmercomBrief({ ...hike, groupSize: 1 })).not.toContain('Человек в группе');
});
