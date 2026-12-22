import { db, type DayForecast, type MountainWeatherData, type ThunderstormOutlook } from '../db/database';
import type { MountainRoute } from '../data/routes';
import { ridgeWindVariable, SNOW_PAST_DAYS, snowOutlook } from '../utils/snow';

export interface WeatherResult {
  data: MountainWeatherData;
  source: 'live' | 'cache';
  fetchedAt: number;
}

export const WEATHER_TTL_MS = 30 * 60 * 1000;
const FORECAST_DAYS = 3;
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
export async function getMountainWeather(route: MountainRoute, refresh = false): Promise<WeatherResult | null> {
  const now = Date.now();
  const gridKey = weatherGridKey(route);

  const mem = memoryWeatherGrid.get(gridKey);
  if (!refresh && mem && now - mem.fetchedAt < WEATHER_TTL_MS) {
    return mem;
  }

  const cached = await db.weatherCache.get(route.id);
  if (!refresh && cached && now - cached.fetchedAt < WEATHER_TTL_MS) {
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
        'temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,weather_code,wind_speed_10m_max,snowfall_sum'
      );
      url.searchParams.set('hourly', `weather_code,cape,precipitation_probability,${ridgeWindVariable(route.maxElevationM)}`);
      url.searchParams.set('timezone', 'Asia/Bishkek');
      url.searchParams.set('past_days', String(SNOW_PAST_DAYS)); // how much snow has just fallen
      url.searchParams.set('forecast_days', String(FORECAST_DAYS));

      const res = await fetch(url.toString(), { cache: 'no-store' });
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
          time?: string[];
          weather_code?: (number | null)[];
          wind_speed_10m_max?: (number | null)[];
          snowfall_sum?: (number | null)[];
        };
        hourly?: HourlyForecast;
      };
      // The answer starts three days back. Today is counted from the end, not looked up by date,
      // so a phone with a wrong clock still gets the server's today.
      const today = Math.max(0, (json.daily?.time?.length ?? 0) - FORECAST_DAYS);

      // Never invent weather: an incomplete answer falls back to the cache (or "unavailable").
      if (
        typeof json.current?.temperature_2m !== 'number' ||
        typeof json.current?.wind_speed_10m !== 'number' ||
        typeof json.daily?.temperature_2m_min?.[today] !== 'number'
      ) {
        throw new Error('Incomplete forecast');
      }

      const data: MountainWeatherData = {
        elevationM: route.maxElevationM,
        currentTempC: Math.round(json.current?.temperature_2m ?? 0),
        windSpeedKmh: Math.round(json.current?.wind_speed_10m ?? 0),
        weatherCode: json.current?.weather_code ?? 0,
        minTempTonightC: Math.round(json.daily?.temperature_2m_min?.[today] ?? -5),
        maxTempTodayC: Math.round(json.daily?.temperature_2m_max?.[today] ?? 5),
        precipitationProbMax: Math.round(json.daily?.precipitation_probability_max?.[today] ?? 0),
        sunriseIso: json.daily?.sunrise?.[today] ?? '',
        sunsetIso: json.daily?.sunset?.[today] ?? '',
        thunderstorm: assessThunderstorm(json.hourly, Date.now()) ?? undefined,
        days: buildDayForecasts(json.daily, json.hourly, today)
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

export interface HourlyForecast {
  time?: string[];
  weather_code?: (number | null)[];
  cape?: (number | null)[];
  precipitation_probability?: (number | null)[];
}

/** WMO weather codes 95, 96, 99: thunderstorm (with or without hail). */
const THUNDER_CODES = new Set([95, 96, 99]);
/** Convective energy that together with a decent rain chance means storms can build. */
const CAPE_STORM_J_KG = 800;
const CAPE_RAIN_PROB = 30;

/**
 * Thunderstorm outlook for the rest of today (Bishkek time, from the current hour to 21:00):
 * "likely" when the model forecasts a thunderstorm code, "possible" when the air is unstable
 * (CAPE) and rain is likely. Afternoon storms on ridges are the classic Tien Shan summer hazard.
 */
export function assessThunderstorm(hourly: HourlyForecast | undefined, nowMs: number): ThunderstormOutlook | null {
  const times = hourly?.time;
  if (!times || times.length === 0) return null;
  const nowLocal = new Date(nowMs + BISHKEK_UTC_OFFSET_MS).toISOString();
  const today = nowLocal.slice(0, 10);
  const currentHour = nowLocal.slice(0, 13);

  let possibleFrom: string | null = null;
  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    if (!time.startsWith(today) || time.slice(0, 13) < currentHour) continue;
    if (Number(time.slice(11, 13)) > 21) continue;
    const code = hourly?.weather_code?.[i];
    if (typeof code === 'number' && THUNDER_CODES.has(code)) {
      return { level: 'likely', fromHM: time.slice(11, 16) };
    }
    const cape = hourly?.cape?.[i];
    const rain = hourly?.precipitation_probability?.[i];
    if (possibleFrom === null && typeof cape === 'number' && cape >= CAPE_STORM_J_KG && typeof rain === 'number' && rain >= CAPE_RAIN_PROB) {
      possibleFrom = time.slice(11, 16);
    }
  }
  return possibleFrom ? { level: 'possible', fromHM: possibleFrom } : null;
}

/** Hiking hours checked for storms on a planned day (Bishkek time). */
const PLAN_STORM_FROM_HOUR = 8;

/** Thunderstorm outlook for one whole hiking day (08:00-21:00), used when planning ahead. */
export function assessThunderstormForDay(
  hourly: HourlyForecast | undefined,
  date: string
): ThunderstormOutlook | null {
  const times = hourly?.time;
  if (!times) return null;
  let possibleFrom: string | null = null;
  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    if (!time.startsWith(date)) continue;
    const hour = Number(time.slice(11, 13));
    if (hour < PLAN_STORM_FROM_HOUR || hour > 21) continue;
    const code = hourly?.weather_code?.[i];
    if (typeof code === 'number' && THUNDER_CODES.has(code)) return { level: 'likely', fromHM: time.slice(11, 16) };
    const cape = hourly?.cape?.[i];
    const rain = hourly?.precipitation_probability?.[i];
    if (possibleFrom === null && typeof cape === 'number' && cape >= CAPE_STORM_J_KG && typeof rain === 'number' && rain >= CAPE_RAIN_PROB) {
      possibleFrom = time.slice(11, 16);
    }
  }
  return possibleFrom ? { level: 'possible', fromHM: possibleFrom } : null;
}

type DailyForecast = {
  time?: string[];
  temperature_2m_min?: number[];
  temperature_2m_max?: number[];
  precipitation_probability_max?: number[];
  sunrise?: string[];
  sunset?: string[];
  weather_code?: (number | null)[];
  wind_speed_10m_max?: (number | null)[];
  snowfall_sum?: (number | null)[];
};

/**
 * Per-day forecast from index `first` (today, tomorrow, the day after); days with missing numbers
 * are skipped. Earlier days are only used to add up the fresh snow.
 */
export function buildDayForecasts(
  daily: DailyForecast | undefined,
  hourly: HourlyForecast | undefined,
  first = 0
): DayForecast[] {
  const days: DayForecast[] = [];
  for (let i = first; i < (daily?.time?.length ?? 0); i++) {
    const date = daily!.time![i];
    const minC = daily?.temperature_2m_min?.[i];
    const maxC = daily?.temperature_2m_max?.[i];
    if (typeof minC !== 'number' || typeof maxC !== 'number') continue;
    days.push({
      date,
      minC: Math.round(minC),
      maxC: Math.round(maxC),
      precipProbMax: Math.round(daily?.precipitation_probability_max?.[i] ?? 0),
      windMaxKmh: Math.round(daily?.wind_speed_10m_max?.[i] ?? 0),
      weatherCode: daily?.weather_code?.[i] ?? 0,
      sunriseIso: daily?.sunrise?.[i] ?? '',
      sunsetIso: daily?.sunset?.[i] ?? '',
      thunderstorm: assessThunderstormForDay(hourly, date),
      snow: snowOutlook(daily, hourly, date)
    });
  }
  return days;
}

export type StartPlan =
  | { kind: 'startBy'; startByHM: string }
  | { kind: 'storm'; startHM: string; stormHM: string }
  | { kind: 'tooLong'; sunriseHM: string; sunsetHM: string }
  | { kind: 'multiDay' }
  | null;

/** Back 30 min before sunset, as for the turn-back reminder. */
const PLAN_SUNSET_BUFFER_MIN = 30;
const MULTI_DAY_HOURS = 20;

/**
 * When to set off on a planned day: late enough is "sunset − 30 min − route time"; on a storm
 * day start at sunrise; if the route does not fit between sunrise and sunset, say so.
 */
export function planStart(day: DayForecast, estimatedHours: number): StartPlan {
  if (estimatedHours >= MULTI_DAY_HOURS) return { kind: 'multiDay' };
  const sunriseHM = formatTimeHM(day.sunriseIso);
  const sunsetHM = formatTimeHM(day.sunsetIso);
  if (sunriseHM === '—' || sunsetHM === '—') return null;
  const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const latest = toMin(sunsetHM) - PLAN_SUNSET_BUFFER_MIN - Math.round(estimatedHours * 60);
  if (latest < toMin(sunriseHM)) return { kind: 'tooLong', sunriseHM, sunsetHM };
  if (day.thunderstorm) return { kind: 'storm', startHM: sunriseHM, stormHM: day.thunderstorm.fromHM };
  // Round down to 15 minutes so the advice reads naturally
  return { kind: 'startBy', startByHM: fromMin(Math.floor(latest / 15) * 15) };
}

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
