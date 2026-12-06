import { describe, expect, it } from 'vitest';
import { exportBreadcrumbsToGpx, parseGpxFileToRoutes, parseGpxToRoute } from './gpx';

describe('GPX parser & exporter', () => {
  it('parses <trkpt> tracks with elevations and <wpt> waypoints', () => {
    const sampleGpx = `<?xml version="1.0" encoding="UTF-8"?>
      <gpx version="1.1">
        <wpt lat="42.5561" lon="74.4926">
          <ele>2290</ele>
          <name><![CDATA[Broken Heart Landmark]]></name>
        </wpt>
        <trk>
          <name>Ak-Sai Test Trail</name>
          <trkseg>
            <trkpt lat="42.5625" lon="74.4822"><ele>2115</ele></trkpt>
            <trkpt lat="42.5561" lon="74.4926"><ele>2290</ele></trkpt>
            <trkpt lat="42.5433" lon="74.5138"><ele>2660</ele></trkpt>
          </trkseg>
        </trk>
      </gpx>`;

    const route = parseGpxToRoute(sampleGpx);
    expect(route.name.en).toBe('Ak-Sai Test Trail');
    expect(route.isCustom).toBe(true);
    expect(route.regionCode).toBe('custom');
    expect(route.polyline).toHaveLength(3);
    expect(route.minElevationM).toBe(2115);
    expect(route.maxElevationM).toBe(2660);
    expect(route.distanceKm).toBeGreaterThan(2);
    expect(route.rescuePoints).toHaveLength(1);
    expect(route.rescuePoints[0].name.en).toBe('Broken Heart Landmark');
  });

  it('falls back to <rtept> when <trkpt> is absent and supports self-closing tags', () => {
    const rteGpx = `<?xml version="1.0"?>
      <gpx>
        <rte>
          <name>Kegeti Route</name>
          <rtept lat='42.5738' lon='75.0412' />
          <rtept lat='42.5486' lon='75.0748' />
        </rte>
      </gpx>`;

    const route = parseGpxToRoute(rteGpx);
    expect(route.name.ru).toBe('Kegeti Route');
    expect(route.polyline).toEqual([
      [75.0412, 42.5738],
      [75.0748, 42.5486]
    ]);
  });

  it('round-trips exported breadcrumbs back through parseGpxToRoute', () => {
    const breadcrumbs = [
      { lat: 42.5625, lon: 74.4822, alt: 2115, timestamp: 1700000000000 },
      { lat: 42.558, lon: 74.489, alt: 2240, timestamp: 1700000600000 },
      { lat: 42.551, lon: 74.499, alt: 2410, timestamp: 1700001200000 }
    ];

    const xml = exportBreadcrumbsToGpx(breadcrumbs, 'Ala-Archa & Test');
    expect(xml).toContain('Ala-Archa &amp; Test');
    const parsed = parseGpxToRoute(xml);
    expect(parsed.name.en).toBe('Ala-Archa & Test');
    expect(parsed.polyline).toHaveLength(3);
    expect(parsed.minElevationM).toBe(2115);
    expect(parsed.maxElevationM).toBe(2410);
  });

  it('throws clear errors for empty or invalid GPX input', () => {
    expect(() => parseGpxToRoute('not xml')).toThrow('INVALID_GPX');
    expect(() => parseGpxToRoute('<gpx><trk><trkseg></trkseg></trk></gpx>')).toThrow('EMPTY_GPX');
  });

  it('parses multi-<trk> GPX exports into multiple route variations', () => {
    const multiGpx = `<?xml version="1.0" encoding="UTF-8"?>
      <gpx version="1.1">
        <trk>
          <name>Boz-Uchuk Classic</name>
          <trkseg>
            <trkpt lat="42.5210" lon="78.8810"><ele>2450</ele></trkpt>
            <trkpt lat="42.5320" lon="78.8950"><ele>3450</ele></trkpt>
          </trkseg>
        </trk>
        <trk>
          <name>Boz-Uchuk Ridge Pass</name>
          <trkseg>
            <trkpt lat="42.5210" lon="78.8810"><ele>2450</ele></trkpt>
            <trkpt lat="42.5400" lon="78.9020"><ele>3620</ele></trkpt>
          </trkseg>
        </trk>
      </gpx>`;

    const routes = parseGpxFileToRoutes(multiGpx, 'Boz-Uchuk Pack');
    expect(routes).toHaveLength(2);
    expect(routes[0].name.en).toBe('Boz-Uchuk Classic');
    expect(routes[1].name.en).toBe('Boz-Uchuk Ridge Pass');
    expect(routes[0].id).not.toBe(routes[1].id);
  });
});
