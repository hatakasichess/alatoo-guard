import { db, type MountainWeatherData } from '../db/database';
import type { MountainRoute } from '../data/routes';

export interface WeatherResult {
  data: MountainWeatherData;
  source: 'live' | 'cache';
  fetchedAt: number;
}

const WEATHER_TTL_MS = 30 * 60 * 1000;
const inflightWeather = new Map<string, Promise<WeatherResult | null>>();
const memoryWeatherGrid = new Map<string, WeatherResult>();

function weatherGridKey(route: MountainRoute): string {
  const elevBucket = Math.round(route.maxElevationM / 150) * 150;
  return `${route.summit.lat.toFixed(2)}_${route.summit.lon.toFixed(2)}_${elevBucket}`;
}

/**
 * Fetches summit-level weather from Open-Meteo (free, no API key) using the route's maxElevationM,
 * deduplicates overlapping corridor/grid queries in memory, and caches in IndexedDB for offline access.
 */
export async function getMountainWeather(route: MountainRoute): Promise<WeatherResult | null> {
  const now = Date.now();
  const gridKey = weatherGridKey(route);

  const mem = memoryWeatherGrid.get(gridKey);
  if (mem && now - mem.fetchedAt < WEATHER_TTL_MS) {
    return mem;
  }

  const cached = await db.weatherCache.get(route.id);
  if (cached && now - cached.fetchedAt < WEATHER_TTL_MS) {
    const result: WeatherResult = { data: cached.data, source: 'cache', fetchedAt: cached.fetchedAt };
    memoryWeatherGrid.set(gridKey, result);
    return result;
  }

  if (!navigator.onLine) {
    return cached ? { data: cached.data, source: 'cache', fetchedAt: cached.fetchedAt } : null;
  }

  const existingInflight = inflightWeather.get(gridKey);
  if (existingInflight) {
    return existingInflight;
  }

  const promise = (async (): Promise<WeatherResult | null> => {
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', route.summit.lat.toFixed(4));
      url.searchParams.set('longitude', route.summit.lon.toFixed(4));
      url.searchParams.set('elevation', String(route.maxElevationM));
      url.searchParams.set('current', 'temperature_2m,wind_speed_10m,weather_code');
      url.searchParams.set(
        'daily',
        'temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
      );
      url.searchParams.set('timezone', 'Asia/Bishkek');
      url.searchParams.set('forecast_days', '2');

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const json = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
        daily?: {
          temperature_2m_min?: number[];
          temperature_2m_max?: number[];
          precipitation_probability_max?: number[];
          sunrise?: string[];
          sunset?: string[];
        };
      };

      // Never invent weather: an incomplete answer falls back to the cache (or "unavailable").
      if (
        typeof json.current?.temperature_2m !== 'number' ||
        typeof json.current?.wind_speed_10m !== 'number' ||
        typeof json.daily?.temperature_2m_min?.[0] !== 'number'
      ) {
        throw new Error('Incomplete forecast');
      }

      const data: MountainWeatherData = {
        elevationM: route.maxElevationM,
        currentTempC: Math.round(json.current?.temperature_2m ?? 0),
        windSpeedKmh: Math.round(json.current?.wind_speed_10m ?? 0),
        weatherCode: json.current?.weather_code ?? 0,
        minTempTonightC: Math.round(json.daily?.temperature_2m_min?.[0] ?? -5),
        maxTempTodayC: Math.round(json.daily?.temperature_2m_max?.[0] ?? 5),
        precipitationProbMax: Math.round(json.daily?.precipitation_probability_max?.[0] ?? 0),
        sunriseIso: json.daily?.sunrise?.[0] ?? '',
        sunsetIso: json.daily?.sunset?.[0] ?? ''
      };

      const fetchedAt = Date.now();
      await db.weatherCache.put({
        routeId: route.id,
        fetchedAt,
        data
      });

      const result: WeatherResult = { data, source: 'live', fetchedAt };
      memoryWeatherGrid.set(gridKey, result);
      return result;
    } catch {
      return cached ? { data: cached.data, source: 'cache', fetchedAt: cached.fetchedAt } : null;
    } finally {
      inflightWeather.delete(gridKey);
    }
  })();

  inflightWeather.set(gridKey, promise);
  return promise;
}

const BISHKEK_UTC_OFFSET_MS = 6 * 3600 * 1000; // Asia/Bishkek is UTC+6 all year (no DST)

/** "HH:MM" from an Open-Meteo local ISO time (already in Asia/Bishkek), or "—" when missing. */
export function formatTimeHM(iso: string): string {
  const match = /T(\d{2}:\d{2})/.exec(iso ?? '');
  return match ? match[1] : '—';
}

function formatBishkekHM(ms: number): string {
  return new Date(ms + BISHKEK_UTC_OFFSET_MS).toISOString().slice(11, 16);
}

/**
 * Turn-back deadline = today's sunset minus ~45% of the estimated hike duration
 * (at least 1.5 h before dark). Sunset comes from Open-Meteo in Bishkek local time, so the
 * deadline is computed and shown in Bishkek time too, whatever time zone the device is set to.
 * Returns null when the forecast has no sunset time.
 */
export function computeTurnBackTime(
  sunsetIso: string,
  estimatedHours: number,
  nowMs: number = Date.now()
): {
  turnBackHM: string;
  isPastDeadline: boolean;
} | null {
  const hm = formatTimeHM(sunsetIso);
  if (hm === '—') return null;

  const todayInBishkek = new Date(nowMs + BISHKEK_UTC_OFFSET_MS).toISOString().slice(0, 10);
  const sunsetMs = Date.parse(`${todayInBishkek}T${hm}:00+06:00`);
  if (!Number.isFinite(sunsetMs)) return null;

  const descentHours = Math.max(1.5, estimatedHours * 0.45);
  const turnBackMs = sunsetMs - descentHours * 3600 * 1000;

  return {
    turnBackHM: formatBishkekHM(turnBackMs),
    isPastDeadline: nowMs > turnBackMs
  };
}
