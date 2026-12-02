import type { SafetyTimerRecord } from '../db/database';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY ?? '',
    Authorization: `Bearer ${SUPABASE_ANON_KEY ?? ''}`,
    Prefer: 'resolution=merge-duplicates,return=minimal'
  };
}

export async function syncTimerToCloud(timer: SafetyTimerRecord): Promise<boolean> {
  if (!isCloudConfigured() || !navigator.onLine) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/safety_sessions`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        id: timer.id,
        rescue_token: timer.token,
        route_id: timer.routeId,
        hiker_name: timer.hikerName,
        contact_name: timer.contactName,
        contact_channel: timer.contactPhoneOrTg,
        clothing_desc: timer.clothingDesc,
        photo_data_url: timer.photoDataUrl ?? null,
        status: timer.status,
        deadline_at: new Date(timer.deadlineAt).toISOString(),
        last_lat: timer.lastLat ?? null,
        last_lon: timer.lastLon ?? null,
        last_alt: timer.lastAlt ?? null
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function updateCloudTimerStatus(
  id: string,
  status: SafetyTimerRecord['status'],
  deadlineAt?: number
): Promise<boolean> {
  if (!isCloudConfigured() || !navigator.onLine) return false;
  try {
    const payload: Record<string, unknown> = { status };
    if (deadlineAt !== undefined) {
      payload.deadline_at = new Date(deadlineAt).toISOString();
    }
    const res = await fetch(`${SUPABASE_URL}/rest/v1/safety_sessions?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch {
    return false;
  }
}
