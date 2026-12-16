import { describe, expect, it } from 'vitest';
import {
  MAX_ROUTE_POINTS,
  buildGuideTrackEntry,
  buildNewRoute,
  classifyRoute,
  namesFrom,
  transliterate,
  cleanTrack,
  estimateHours,
  gpxProfile,
  lineLengthKm,
  parseGpx,
  sampleAlong,
  shareNear,
  simplifyToMax,
  type GpxPoint
} from './guideTrackImport';

/** A wiggly 4 km walk north-east from Ala-Archa, one point every ~10 m. */
function walk(n = 400): GpxPoint[] {
  const pts: GpxPoint[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push([74.48 + 0.03 * t + 0.0008 * Math.sin(t * 40), 42.56 + 0.02 * t, 2100 + 600 * t]);
  }
  return pts;
}

describe('parseGpx', () => {
  it('reads the track and the check written into <metadata>', () => {
    const xml =
      '<?xml version="1.0"?><gpx xmlns:ag="https://alatoo-guard.pages.dev/gpx/1"><metadata><extensions>' +
      '<ag:check id="c1" route="ala-archa-aksai" guide="Бакыт &quot;Бака&quot;" org="Клуб &lt;Т&gt; &amp; Co" walkedOn="2026-12-10"/>' +
      '</extensions></metadata><trk><trkseg><trkpt lat="42.5" lon="74.5"><ele>2100</ele></trkpt><trkpt lat="42.51" lon="74.51"></trkpt></trkseg></trk></gpx>';
    expect(parseGpx(xml)).toEqual({
      points: [
        [74.5, 42.5, 2100],
        [74.51, 42.51, null]
      ],
      meta: { id: 'c1', route: 'ala-archa-aksai', guide: 'Бакыт "Бака"', org: 'Клуб <Т> & Co', walkedOn: '2026-12-10' }
    });
  });

  it('reads GPX from other apps: single quotes, lon before lat, route points', () => {
    expect(parseGpx(`<gpx><trk><trkseg><trkpt lon='74.5' lat='42.5'/></trkseg></trk></gpx>`)).toEqual({
      points: [[74.5, 42.5, null]],
      meta: {}
    });
    expect(parseGpx('<gpx><rte><rtept lat="42.5" lon="74.5"><ele>2000.4</ele></rtept></rte></gpx>').points).toEqual([
      [74.5, 42.5, 2000.4]
    ]);
  });
});

describe('cleanTrack', () => {
  it('drops points outside Kyrgyzstan, repeats and single GPS spikes', () => {
    const base = walk(50);
    const noisy: GpxPoint[] = [[10, 50, null], ...base.slice(0, 20), base[19], [74.6, 42.7, null], ...base.slice(20)];
    expect(cleanTrack(noisy)).toEqual(base);
  });
});

describe('route geometry', () => {
  it('fits the atlas point limit and keeps both ends', () => {
    const line = walk().map((p) => [p[0], p[1]] as [number, number]);
    const short = simplifyToMax(line);
    expect(short.length).toBeLessThanOrEqual(MAX_ROUTE_POINTS);
    expect(short[0]).toEqual(line[0]);
    expect(short.at(-1)).toEqual(line.at(-1));
    expect(shareNear(line, short, 30)).toBe(1);
    expect(lineLengthKm(short)).toBeGreaterThan(lineLengthKm(line) * 0.9);
  });

  it('samples evenly along the line', () => {
    const s = sampleAlong([[74, 42], [74, 42.01]], 3);
    expect(s).toEqual([[74, 42], [74, 42.005], [74, 42.01]]);
  });

  it('uses GPX elevations only when nearly every point has one', () => {
    const pts: GpxPoint[] = Array.from({ length: 31 }, (_, i) => [74.5, 42.5 + i * 0.001, 2100 + i * 20]);
    expect(gpxProfile(pts, 4)).toEqual([2100, 2300, 2500, 2700]);
    expect(gpxProfile(pts.map((p, i) => [p[0], p[1], i % 3 ? p[2] : null] as GpxPoint), 4)).toBeNull();
  });

  it('builds the route entry with the same walking-time rule as the atlas', () => {
    const pts = walk();
    const profile = Array.from({ length: 16 }, (_, i) => 2100 + i * 40);
    const e = buildGuideTrackEntry(pts, profile, { guideName: 'Айгуль', walkedOn: '2026-12-10', checkId: 'c9' });
    expect(e.checkId).toBe('c9');
    expect(e.guideOrg).toBeUndefined();
    expect(e.polyline.length).toBeLessThanOrEqual(MAX_ROUTE_POINTS);
    expect(e.trailhead).toEqual({ lat: 42.56, lon: 74.48 });
    const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
    expect(e.summit).toEqual({ lat: r5(pts.at(-1)![1]), lon: r5(pts.at(-1)![0]) });
    expect([e.minElevationM, e.maxElevationM]).toEqual([2100, 2700]);
    expect(e.distanceKm).toBeGreaterThan(3);
    expect(e.estimatedHours).toBe(estimateHours(e.distanceKm, profile));
    expect(estimateHours(3.2, [2000, 2580, 2500])).toBe(2);
    const [minLon, minLat, maxLon, maxLat] = e.bbox;
    expect(e.polyline.every(([lon, lat]) => lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat)).toBe(true);
  });
});

describe('new routes from guides', () => {
  it('fills the three names from the guide language', () => {
    expect(transliterate('Ущелье Кашка-Суу — Шаркыратма')).toBe('Ushchele Kashka-Suu — Sharkyratma');
    expect(namesFrom('Көк-Жар ашуусу', 'ky')).toEqual({ ky: 'Көк-Жар ашуусу', ru: 'Кок-Жар ашуусу', en: 'Kok-Zhar ashuusu' });
    expect(namesFrom('Ущелье Ала-Тоо', 'ru')).toEqual({ ky: 'Ущелье Ала-Тоо', ru: 'Ущелье Ала-Тоо', en: 'Ushchele Ala-Too' });
    expect(namesFrom('Ala-Too gorge', 'en').en).toBe('Ala-Too gorge');
  });

  it('classifies by name, length and height like the atlas', () => {
    expect(classifyRoute('Озеро Кол-Тор', 5, 2700)).toEqual(['day_hike', 'lake']);
    expect(classifyRoute('Траверс', 20, 3900)).toEqual(['multi_day', 'summit_pass']);
  });

  it('builds a full route with a start point and the guide', () => {
    const r = buildNewRoute(walk(), Array.from({ length: 16 }, (_, i) => 2100 + i * 40), {
      id: 'guide-ab12cd34',
      name: 'Ущелье Тест — водопад',
      lang: 'ru',
      difficulty: 'moderate',
      guideName: 'Айгуль',
      walkedOn: '2026-12-10',
      regionCode: 'chuy',
      region: { ky: 'Чүй облусу', ru: 'Чуйская обл.', en: 'Chuy Region' }
    });
    expect(r).toMatchObject({
      id: 'guide-ab12cd34',
      smsCode: 'G-AB12CD34',
      regionCode: 'chuy',
      difficulty: 'moderate',
      activityTypes: ['day_hike', 'waterfall', 'canyon_gorge'],
      summary: { ru: 'Маршрут, предложенный гидом. Уточните у гида перед выходом.' },
      guideTrack: { guideName: 'Айгуль', walkedOn: '2026-12-10' }
    });
    expect((r.rescuePoints as Array<{ id: string }>)[0].id).toBe('guide-ab12cd34-start-sig');
  });
});
