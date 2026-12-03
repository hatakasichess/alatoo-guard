import { describe, expect, it } from 'vitest';
import type { MountainRoute } from '../data/routes';
import type { CommunityReportRecord, PendingReportRecord } from '../db/database';
import {
  communityReportToRescuePoint,
  filterUnsyncedOrUnverifiedPending,
  isReportNearRoute,
  isValidKyrgyzstanCoord,
  resolvePendingIdsToRemove
} from './reports';

const SAMPLE_ROUTE: Pick<MountainRoute, 'id' | 'bbox'> = {
  id: 'ala-archa-aksai',
  bbox: [74.47, 42.53, 74.51, 42.57]
};

describe('reports helpers', () => {
  it('validates Kyrgyzstan geographic coordinates', () => {
    expect(isValidKyrgyzstanCoord(42.548, 74.482)).toBe(true); // Ala-Archa
    expect(isValidKyrgyzstanCoord(41.2, 75.0)).toBe(true); // Naryn
    expect(isValidKyrgyzstanCoord(0, 0)).toBe(false);
    expect(isValidKyrgyzstanCoord(55.75, 37.61)).toBe(false); // Moscow
    expect(isValidKyrgyzstanCoord(Number.NaN, 74.5)).toBe(false);
  });

  it('matches reports on the same route or within nearby route bbox', () => {
    expect(
      isReportNearRoute({ routeId: 'ala-archa-aksai', lat: 40.5, lon: 72.8 }, SAMPLE_ROUTE)
    ).toBe(true);
    expect(
      isReportNearRoute({ routeId: 'ala-archa-ratsek', lat: 42.55, lon: 74.49 }, SAMPLE_ROUTE)
    ).toBe(true);
    expect(
      isReportNearRoute({ routeId: 'karakol-alakul', lat: 42.3, lon: 78.5 }, SAMPLE_ROUTE)
    ).toBe(false);
  });

  it('converts verified community report to trilingual RescuePoint', () => {
    const verified: CommunityReportRecord = {
      id: 'rep-1',
      routeId: 'ala-archa-aksai',
      type: 'signal',
      lat: 42.555,
      lon: 74.495,
      elevationM: 2850,
      title: 'Скала связи',
      note: 'Стабильный 2G/SMS у большого камня',
      operatorInfo: 'O!, Beeline',
      authorName: 'Азамат',
      confirmations: 3,
      expiresAt: null,
      createdAt: 1700000000000
    };

    const point = communityReportToRescuePoint(verified);
    expect(point.id).toBe('rep-1');
    expect(point.type).toBe('signal');
    expect(point.elevationM).toBe(2850);
    expect(point.name.ru).toBe('Скала связи');
    expect(point.note.en).toBe('O!, Beeline — Стабильный 2G/SMS у большого камня');
  });

  it('deduplicates pending reports once verified in cloud list', () => {
    const pending: PendingReportRecord[] = [
      {
        id: 'rep-1',
        routeId: 'ala-archa-aksai',
        type: 'hazard',
        lat: 42.54,
        lon: 74.48,
        elevationM: 2300,
        title: 'Смыло мостик',
        note: '',
        operatorInfo: '',
        authorName: 'Турист',
        createdAt: 1000,
        syncedToCloud: true
      },
      {
        id: 'rep-2',
        routeId: 'ala-archa-aksai',
        type: 'water',
        lat: 42.55,
        lon: 74.49,
        elevationM: 2500,
        title: 'Чистый родник',
        note: '',
        operatorInfo: '',
        authorName: 'Турист',
        createdAt: 2000,
        syncedToCloud: false
      }
    ];

    const verified: CommunityReportRecord[] = [
      {
        id: 'rep-1',
        routeId: 'ala-archa-aksai',
        type: 'hazard',
        lat: 42.54,
        lon: 74.48,
        elevationM: 2300,
        title: 'Смыло мостик',
        note: '',
        operatorInfo: '',
        authorName: 'Турист',
        confirmations: 1,
        expiresAt: 5000000,
        createdAt: 1000
      }
    ];

    const remaining = filterUnsyncedOrUnverifiedPending(pending, verified);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('rep-2');
  });

  it('removes synced pending reports when rejected or not_found while keeping unsynced and pending items', () => {
    const base: PendingReportRecord = {
      id: 'x',
      routeId: 'ala-archa-aksai',
      type: 'hazard',
      lat: 42.54,
      lon: 74.48,
      elevationM: 2300,
      title: 'Test',
      note: '',
      operatorInfo: '',
      authorName: 'Guide',
      createdAt: 1000,
      syncedToCloud: true
    };

    const pending: PendingReportRecord[] = [
      { ...base, id: 'rep-pending', syncedToCloud: true },
      { ...base, id: 'rep-rejected', syncedToCloud: true },
      { ...base, id: 'rep-gone', syncedToCloud: true },
      { ...base, id: 'rep-offline', syncedToCloud: false }
    ];

    const idsToRemove = resolvePendingIdsToRemove(pending, [], {
      'rep-pending': 'pending',
      'rep-rejected': 'rejected',
      'rep-gone': 'not_found',
      'rep-offline': 'not_found'
    });

    expect(idsToRemove).toEqual(['rep-rejected', 'rep-gone']);
  });
});
