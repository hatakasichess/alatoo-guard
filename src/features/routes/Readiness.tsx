import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import type { MountainRoute } from '../../data/routes';
import { db, type SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { getMountainWeather, WEATHER_TTL_MS, type WeatherResult } from '../../services/weather';
import type { LiveGpsFix } from '../../types/gps';

interface Props {
  t: TranslationDict['routes'];
  route: MountainRoute;
  fix: LiveGpsFix | null;
  weather?: WeatherResult | null;
  onWeather: (result: WeatherResult) => void;
  percent: number;
  partial: boolean;
  failed: boolean;
  busy: boolean;
  downloading: boolean;
  onDownload: () => void;
  onTimer: () => void;
}

export function Readiness(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group mt-3 rounded-xl bg-white/[0.04] text-sm" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-semibold text-emerald-200">
        {props.t.readyTitle}
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      {open && <Checklist {...props} />}
    </details>
  );
}

function Checklist({ t, route, fix, weather, onWeather, percent, partial, failed, busy, downloading, onDownload, onTimer }: Props) {
  const [now, setNow] = useState(Date.now);
  const [checkedAt, setCheckedAt] = useState(0);
  const [checking, setChecking] = useState(false);
  const [refresh, setRefresh] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [timer, setTimer] = useState<SafetyTimerRecord>();
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 5000);
    const subscription = liveQuery(() => db.safetyTimers.where('status').equals('active')
      .filter(item => item.routeId === route.id).first()).subscribe(setTimer);
    return () => {
      clearInterval(tick);
      subscription.unsubscribe();
    };
  }, [route.id]);

  function checkGps() {
    if (!navigator.geolocation) return;
    setChecking(true);
    navigator.geolocation.getCurrentPosition(position => {
      setNow(Date.now());
      setCheckedAt(position.timestamp);
      setChecking(false);
    }, () => setChecking(false), { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  }

  async function refreshWeather() {
    setRefresh('busy');
    const result = await getMountainWeather(route, true).catch(() => null);
    if (result?.source === 'live') {
      setNow(Date.now());
      onWeather(result);
      setRefresh('idle');
    } else {
      setRefresh('failed');
    }
  }

  const gpsTime = Math.max(checkedAt, fix && !fix.simulated ? fix.timestamp : 0);
  const gps = gpsTime > 0 && now - gpsTime < 60000;
  const age = weather ? Math.max(0, now - weather.fetchedAt) : Infinity;
  const recent = age < WEATHER_TTL_MS;
  const active = timer && timer.deadlineAt > now;
  const linked = active && timer.syncedToCloud && !timer.cloudPending && timer.telegramLinked;
  const button = 'shrink-0 min-h-11 px-2 text-sky-300 font-semibold disabled:opacity-60';
  const row = 'flex items-center justify-between gap-2 min-h-11';
  return (
    <ul className="px-3 pb-2 divide-y divide-white/10">
      <li className={row}>
        <span>{percent === 100 ? '✓' : '○'} {t.mapLabel} · {percent}%{failed && <span className="block text-amber-300">{t.packFailed}</span>}</span>
        {percent < 100 && <button className={button} disabled={busy} onClick={onDownload}>
          {downloading ? t.downloading : partial ? t.resume : t.downloadOffline}
        </button>}
      </li>
      <li className={row}>
        <span>{gps ? '✓ ' + t.gpsOk : '○ ' + t.gpsMissing}</span>
        {!gps && <button className={button} disabled={checking} onClick={checkGps}>{checking ? '…' : t.gpsCheck}</button>}
      </li>
      <li className={row}>
        <span>{recent ? '✓' : '○'} {weather ? t.weatherAge.replace('{n}', String(Math.floor(age / 60000))) : t.weatherUnavailable}
          {weather && !recent && <span className="block text-amber-300">{t.weatherOld}</span>}
          {refresh === 'failed' && <span className="block text-amber-300">{t.refreshFailed}</span>}
        </span>
        <button className={button} disabled={refresh === 'busy'} onClick={refreshWeather}>{refresh === 'busy' ? '…' : t.refresh}</button>
      </li>
      <li className={row}>
        <span>{linked ? '✓ ' + t.timerReady : '○ ' + (active ? t.contactMissing : t.timerMissing)}</span>
        <button className={button} onClick={onTimer}>{t.timerLink}</button>
      </li>
      {route.borderPermitRequired && <li className="py-3 text-amber-300">! {t.borderPermit}</li>}
    </ul>
  );
}
