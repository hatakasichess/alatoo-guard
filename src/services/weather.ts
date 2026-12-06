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

export function formatTimeHM(iso: string): string {
  if (!iso || !iso.includes('T')) return '18:00';
  return iso.split('T')[1].slice(0, 5);
}

/**
 * Turn-back deadline = sunset minus half of estimated hike duration (minimum 1.5h before dark).
 */
export function computeTurnBackTime(sunsetIso: string, estimatedHours: number): {
  turnBackHM: string;
  isPastDeadline: boolean;
} {
  const hm = formatTimeHM(sunsetIso);
  const [hStr, mStr] = hm.split(':');
  const sunsetDate = new Date();
  sunsetDate.setHours(Number(hStr), Number(mStr), 0, 0);

  const descentHours = Math.max(1.5, estimatedHours * 0.45);
  const turnBackMs = sunsetDate.getTime() - descentHours * 3600 * 1000;
  const turnBackDate = new Date(turnBackMs);
  const turnBackHM = `${String(turnBackDate.getHours()).padStart(2, '0')}:${String(
    turnBackDate.getMinutes()
  ).padStart(2, '0')}`;

  return {
    turnBackHM,
    isPastDeadline: Date.now() > turnBackMs
  };
}
