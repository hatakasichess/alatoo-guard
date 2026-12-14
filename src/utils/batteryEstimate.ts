/**
 * Rough "how long will the battery last" for the SOS screen, from what the phone reports
 * (Battery API dischargingTime) or, when it reports nothing useful, from how fast the level
 * actually dropped while the SOS screen was open.
 */

export interface BatterySample {
  /** ms since epoch */
  t: number;
  /** 0..1 */
  level: number;
}

const MIN_SPAN_MS = 5 * 60 * 1000;
const MIN_DROP = 0.02;
const MAX_HOURS = 7 * 24;

export function estimateHoursLeft(samples: BatterySample[], dischargingTimeSec?: number | null): number | null {
  if (typeof dischargingTimeSec === 'number' && Number.isFinite(dischargingTimeSec) && dischargingTimeSec > 0) {
    const h = dischargingTimeSec / 3600;
    if (h <= MAX_HOURS) return h;
  }
  if (samples.length < 2) return null;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const span = last.t - first.t;
  const drop = first.level - last.level;
  if (span < MIN_SPAN_MS || drop < MIN_DROP) return null;
  const perMs = drop / span;
  const h = last.level / perMs / 3_600_000;
  return h > 0 && h <= MAX_HOURS ? h : null;
}

/** Keeps the samples since the last time the phone was charging (charging resets the rate). */
export function addBatterySample(samples: BatterySample[], sample: BatterySample, charging: boolean): BatterySample[] {
  if (charging) return [];
  const prev = samples[samples.length - 1];
  if (prev && sample.level > prev.level + 0.005) return [sample];
  if (prev && prev.level === sample.level) return samples;
  return [...samples, sample].slice(-120);
}

export function formatHoursLeft(hours: number, units: { h: string; min: string }): string {
  const totalMin = Math.max(1, Math.round(hours * 60));
  if (totalMin < 60) return `${totalMin} ${units.min}`;
  if (totalMin >= 10 * 60) return `${Math.round(totalMin / 60)} ${units.h}`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (m === 0) return `${h} ${units.h}`;
  return `${h} ${units.h} ${m} ${units.min}`;
}
