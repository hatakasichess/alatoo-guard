import type { MountainRoute } from '../data/routes';
import type { Language } from './geo';

/** Opens the bot with the route's high point and the hike date; it sends that day's forecast at 18:00 the day before. */
export function forecastReminderLink(route: Pick<MountainRoute, 'summit' | 'maxElevationM'>, date: string, lang: Language): string {
  const lat = Math.round(route.summit.lat * 1e4);
  const lon = Math.round(route.summit.lon * 1e4);
  const elev = Math.max(0, Math.round(route.maxElevationM));
  return `https://t.me/AlaTooGuardBot?start=wx_${lat}_${lon}_${elev}_${date.replace(/-/g, '')}_${lang}`;
}
