import type { MountainRoute, RescuePoint } from '../data/routes';
import type { CommunityReportRecord, PendingReportRecord } from '../db/database';

/**
 * Validates that coordinates fall within Kyrgyzstan's bounding box.
 */
export function isValidKyrgyzstanCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    lat >= 39.0 &&
    lat <= 44.0 &&
    Number.isFinite(lon) &&
    lon >= 69.0 &&
    lon <= 81.0
  );
}

/**
 * Checks whether a community report belongs directly to a route or lies within ~4.5 km of its bounding box.
 */
export function isReportNearRoute(
  report: { routeId: string; lat: number; lon: number },
  route: Pick<MountainRoute, 'id' | 'bbox'>
): boolean {
  if (report.routeId === route.id) {
    return true;
  }
  const [minLon, minLat, maxLon, maxLat] = route.bbox;
  const margin = 0.04;
  return (
    report.lon >= minLon - margin &&
    report.lon <= maxLon + margin &&
    report.lat >= minLat - margin &&
    report.lat <= maxLat + margin
  );
}

/**
 * Converts a verified community report into a standard RescuePoint for SOS compass navigation.
 */
export function communityReportToRescuePoint(report: CommunityReportRecord): RescuePoint {
  const noteParts = [report.operatorInfo, report.note].filter((part) => part.trim().length > 0);
  const combinedNote = noteParts.join(' — ');
  return {
    id: report.id,
    type: report.type,
    lat: report.lat,
    lon: report.lon,
    elevationM: report.elevationM,
    name: {
      ky: report.title,
      ru: report.title,
      en: report.title
    },
    note: {
      ky: combinedNote,
      ru: combinedNote,
      en: combinedNote
    }
  };
}

export type CloudReportStatus = 'pending' | 'verified' | 'rejected' | 'not_found';

/**
 * Filters out pending local reports once their IDs appear in the verified cloud list.
 */
export function filterUnsyncedOrUnverifiedPending(
  pending: PendingReportRecord[],
  verified: CommunityReportRecord[]
): PendingReportRecord[] {
  const verifiedIds = new Set(verified.map((r) => r.id));
  return pending.filter((p) => !verifiedIds.has(p.id));
}

/**
 * Resolves which local pending report IDs should be removed once verified,
 * rejected by a moderator, or no longer present in cloud storage.
 */
export function resolvePendingIdsToRemove(
  pending: PendingReportRecord[],
  verified: CommunityReportRecord[],
  statuses: Record<string, CloudReportStatus> | null
): string[] {
  const verifiedIds = new Set(verified.map((r) => r.id));
  const toRemove: string[] = [];

  for (const item of pending) {
    if (verifiedIds.has(item.id)) {
      toRemove.push(item.id);
      continue;
    }
    if (!item.syncedToCloud || !statuses) {
      continue;
    }
    const cloudStatus = statuses[item.id];
    if (cloudStatus === 'rejected' || cloudStatus === 'verified' || cloudStatus === 'not_found') {
      toRemove.push(item.id);
    }
  }

  return toRemove;
}
