import Dexie, { type Table } from 'dexie';
import type { MountainRoute, RescuePointType } from '../data/routes';
import type { SnowOutlook } from '../utils/snow';

export interface BreadcrumbRecord {
  id?: number;
  sessionId: string;
  timestamp: number;
  lat: number;
  lon: number;
  alt: number | null;
  accuracy: number | null;
}

export type SafetyTimerStatus = 'active' | 'checked_in' | 'overdue' | 'cancelled';

export interface SafetyTimerRecord {
  id: string;
  editSecret?: string;
  token: string;
  /** The group's invite code: opens only the limited group view, never the rescue page. */
  groupToken?: string;
  routeId: string;
  routeName?: string;
  hikerName: string;
  groupSize?: number;
  contactName: string;
  contactPhoneOrTg: string;
  clothingDesc: string;
  photoDataUrl?: string;
  status: SafetyTimerStatus;
  deadlineAt: number;
  createdAt: number;
  lastLat?: number;
  lastLon?: number;
  lastAlt?: number | null;
  lastUpdatedAt?: number;
  syncedToCloud?: boolean;
  telegramLinked?: boolean;
  /** The phone was online but the server did not take the timer (down, or out of its daily quota). */
  serverRefused?: boolean;
  /** The bot invited the Telegram contact; they are not linked until they accept. */
  telegramInvited?: boolean;
  /** How many contacts tapped Start in the bot. */
  watchers?: number;
  /** The hiker connected the bot for the 30-minute reminder. */
  hikerLinked?: boolean;
  /** "I am back", "+1 hour" or cancel pressed without a connection: not on the server yet. */
  cloudPending?: TimerCloudChange;
}

export interface TimerCloudChange {
  status?: 'active' | 'checked_in' | 'cancelled';
  deadlineAt?: number;
}

export interface OfflinePackRecord {
  routeId: string;
  tileCount: number;
  expectedTileCount?: number;
  downloadedAt: number;
  zoomLevels: number[];
}

export interface MountainWeatherData {
  elevationM: number;
  currentTempC: number;
  windSpeedKmh: number;
  weatherCode: number;
  minTempTonightC: number;
  maxTempTodayC: number;
  precipitationProbMax: number;
  sunriseIso: string;
  sunsetIso: string;
  /** Thunderstorm outlook for the rest of today (missing in caches older than this field). */
  thunderstorm?: ThunderstormOutlook;
  /** Today, tomorrow and the day after, for planning (missing in older caches). */
  days?: DayForecast[];
}

export interface DayForecast {
  /** "YYYY-MM-DD", Asia/Bishkek */
  date: string;
  minC: number;
  maxC: number;
  precipProbMax: number;
  windMaxKmh: number;
  weatherCode: number;
  sunriseIso: string;
  sunsetIso: string;
  thunderstorm: ThunderstormOutlook | null;
  /** Fresh snow and ridge wind (missing in caches older than this field). */
  snow?: SnowOutlook | null;
}

export interface ThunderstormOutlook {
  level: 'possible' | 'likely';
  /** First risky hour today, "HH:MM" Asia/Bishkek. */
  fromHM: string;
}

export interface WeatherCacheRecord {
  routeId: string;
  fetchedAt: number;
  data: MountainWeatherData;
}

export interface CustomRouteRecord {
  id: string;
  createdAt: number;
  route: MountainRoute;
}

export interface CommunityReportRecord {
  id: string;
  routeId: string;
  type: RescuePointType;
  lat: number;
  lon: number;
  elevationM: number;
  title: string;
  note: string;
  operatorInfo: string;
  authorName: string;
  confirmations: number;
  expiresAt: number | null;
  createdAt: number;
}

export interface PendingReportRecord {
  id: string;
  routeId: string;
  type: RescuePointType;
  lat: number;
  lon: number;
  elevationM: number;
  title: string;
  note: string;
  operatorInfo: string;
  authorName: string;
  createdAt: number;
  syncedToCloud: boolean;
}

class AlaTooGuardDB extends Dexie {
  breadcrumbs!: Table<BreadcrumbRecord, number>;
  safetyTimers!: Table<SafetyTimerRecord, string>;
  offlinePacks!: Table<OfflinePackRecord, string>;
  weatherCache!: Table<WeatherCacheRecord, string>;
  customRoutes!: Table<CustomRouteRecord, string>;
  pendingReports!: Table<PendingReportRecord, string>;
  verifiedReportsCache!: Table<CommunityReportRecord, string>;

  constructor() {
    super('alatoo-guard-db');
    this.version(1).stores({
      breadcrumbs: '++id, sessionId, timestamp, lat, lon, alt, accuracy',
      safetyTimers: 'id, routeId, status, deadlineAt, createdAt',
      offlinePacks: 'routeId, tileCount, downloadedAt',
      weatherCache: 'routeId, fetchedAt'
    });
    this.version(2).stores({
      breadcrumbs: '++id, sessionId, timestamp, lat, lon, alt, accuracy',
      safetyTimers: 'id, token, routeId, status, deadlineAt, createdAt',
      offlinePacks: 'routeId, tileCount, downloadedAt',
      weatherCache: 'routeId, fetchedAt'
    });
    this.version(3).stores({
      breadcrumbs: '++id, sessionId, timestamp, lat, lon, alt, accuracy',
      safetyTimers: 'id, token, routeId, status, deadlineAt, createdAt',
      offlinePacks: 'routeId, tileCount, downloadedAt',
      weatherCache: 'routeId, fetchedAt',
      customRoutes: 'id, createdAt'
    });
    this.version(4).stores({
      breadcrumbs: '++id, sessionId, timestamp, lat, lon, alt, accuracy',
      safetyTimers: 'id, token, routeId, status, deadlineAt, createdAt',
      offlinePacks: 'routeId, tileCount, downloadedAt',
      weatherCache: 'routeId, fetchedAt',
      customRoutes: 'id, createdAt',
      pendingReports: 'id, routeId, syncedToCloud, createdAt',
      verifiedReportsCache: 'id, routeId, createdAt'
    });
  }
}

export const db = new AlaTooGuardDB();
