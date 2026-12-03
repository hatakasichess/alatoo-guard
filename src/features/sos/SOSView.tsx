import { useEffect, useMemo, useState } from 'react';
import {
  Battery,
  Check,
  Compass,
  Copy,
  Flashlight,
  MessageSquareWarning,
  Navigation,
  PhoneCall,
  Radio,
  Sun,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { type MountainRoute } from '../../data/routes';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import {
  bearingToCardinal,
  buildSosSmsBody,
  findNearestPoint,
  formatDistance,
  formatDMS,
  type Language
} from '../../utils/geo';
import { startSosTorch, stopSosTorch } from '../../utils/flashlight';
import { startSosWhistle, stopSosWhistle } from '../../utils/whistle';

interface SOSViewProps {
  lang: Language;
  t: TranslationDict['sos'];
  routes: MountainRoute[];
  routeId: string;
  gpsFix: LiveGpsFix | null;
  onExit: () => void;
}

type IssueCode = 'LOST' | 'INJURY' | 'ALTITUDE' | 'COLD';

export function SOSView({ lang, t, routes, routeId, gpsFix, onExit }: SOSViewProps) {
  const route = useMemo(
    () => routes.find((r) => r.id === routeId) ?? routes[0],
    [routes, routeId]
  );
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [issueCode, setIssueCode] = useState<IssueCode>('LOST');
  const [copied, setCopied] = useState(false);
  const [whistleOn, setWhistleOn] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchFallbackNotice, setTorchFallbackNotice] = useState(false);
  const [strobeOn, setStrobeOn] = useState(false);
  const [strobeWhite, setStrobeWhite] = useState(false);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [compassEnabled, setCompassEnabled] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let mounted = true;
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number }>;
    };
    if (nav.getBattery) {
      void nav
        .getBattery()
        .then((b) => {
          if (mounted) setBatteryPct(Math.round(b.level * 100));
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      stopSosWhistle();
      void stopSosTorch();
    };
  }, []);

  useEffect(() => {
    if (!strobeOn) {
      setStrobeWhite(false);
      return;
    }
    // SOS strobe pattern visual pulse
    const id = window.setInterval(() => {
      setStrobeWhite((prev) => !prev);
    }, 260);
    return () => window.clearInterval(id);
  }, [strobeOn]);

  useEffect(() => {
    if (!compassEnabled) return;
    const handleOrientation = (event: DeviceOrientationEvent) => {
      const webkitEvent = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (typeof webkitEvent.webkitCompassHeading === 'number') {
        setHeadingDeg(webkitEvent.webkitCompassHeading);
      } else if (typeof event.alpha === 'number') {
        setHeadingDeg((360 - event.alpha) % 360);
      }
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [compassEnabled]);

  const enableCompass = async () => {
    const DevOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        if (res === 'granted') setCompassEnabled(true);
      } catch {
        setCompassEnabled(true);
      }
    } else {
      setCompassEnabled(true);
    }
  };

  const toggleWhistle = async () => {
    if (whistleOn) {
      stopSosWhistle();
      setWhistleOn(false);
    } else {
      const ok = await startSosWhistle();
      setWhistleOn(ok);
    }
  };

  const toggleTorch = async () => {
    if (torchOn) {
      await stopSosTorch();
      setTorchOn(false);
      return;
    }
    const mode = await startSosTorch();
    if (mode === 'hardware') {
      setTorchOn(true);
      setTorchFallbackNotice(false);
    } else {
      setTorchOn(false);
      setTorchFallbackNotice(true);
      setStrobeOn(true);
    }
  };

  const effectiveCoord = gpsFix ?? {
    lat: route.trailhead.lat,
    lon: route.trailhead.lon,
    altitudeM: route.minElevationM,
    accuracyM: null,
    timestamp: 0,
    simulated: false
  };

  const allSignals = useMemo(
    () => routes.flatMap((r) => r.rescuePoints).filter((p) => p.type === 'signal'),
    [routes]
  );
  const allShelters = useMemo(
    () => routes.flatMap((r) => r.rescuePoints).filter((p) => p.type === 'shelter'),
    [routes]
  );

  const safeRouteLandmarks = useMemo(
    () => route.rescuePoints.filter((p) => p.type !== 'hazard'),
    [route.rescuePoints]
  );

  const nearestSignal = findNearestPoint(effectiveCoord, allSignals);
  const nearestShelter = findNearestPoint(effectiveCoord, allShelters);
  const nearestAny = findNearestPoint(effectiveCoord, safeRouteLandmarks);

  const smsBody = buildSosSmsBody({
    lat: effectiveCoord.lat,
    lon: effectiveCoord.lon,
    altitudeM: effectiveCoord.altitudeM,
    batteryPct,
    routeCode: route.smsCode,
    issueCode
  });

  const handleCopyCoords = async () => {
    const text = `${effectiveCoord.lat.toFixed(5)}, ${effectiveCoord.lon.toFixed(5)} (${formatDMS(
      effectiveCoord.lat,
      effectiveCoord.lon
    )})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  };

  const ageMin = gpsFix ? Math.floor((nowTick - gpsFix.timestamp) / 60000) : null;

  if (strobeOn && strobeWhite) {
    return (
      <div className="fixed inset-0 z-50 bg-white flex flex-col items-center justify-center p-6">
        <button
          type="button"
          onClick={() => setStrobeOn(false)}
          className="min-h-16 px-8 rounded-2xl bg-black text-white font-black text-xl shadow-2xl cursor-pointer"
        >
          {t.strobeStop}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#000000] text-white overflow-y-auto">
      <div className="mx-auto max-w-lg min-h-full p-4 pb-10 flex flex-col gap-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#FF3B30] animate-ping" />
            <span className="text-sm font-black tracking-wider text-[#FF3B30]">
              {t.emergencyTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopSosWhistle();
              void stopSosTorch();
              setWhistleOn(false);
              setTorchOn(false);
              setStrobeOn(false);
              onExit();
            }}
            className="min-h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            {t.exitSos}
          </button>
        </div>

        {/* Giant 112 Call & SMS */}
        <div className="grid grid-cols-1 gap-3">
          <a
            href="tel:112"
            className="min-h-16 rounded-2xl bg-[#FF3B30] hover:bg-red-600 active:scale-[0.99] text-white font-black text-xl flex items-center justify-center gap-3 shadow-lg shadow-red-950/60"
          >
            <PhoneCall className="w-7 h-7" />
            {t.call112}
          </a>

          <a
            href={`sms:?body=${encodeURIComponent(smsBody)}`}
            className="min-h-14 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-base flex items-center justify-center gap-2.5"
          >
            <MessageSquareWarning className="w-6 h-6" />
            {t.sendSms}
          </a>
        </div>

        {/* High-contrast GPS Readout for reading aloud to 112 operator */}
        <div className="rounded-2xl border-2 border-zinc-700 bg-zinc-950 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wider text-zinc-400 font-bold">
              {t.coordsLabel}
            </span>
            <span className="text-xs text-zinc-400">
              {gpsFix
                ? `${t.updatedLabel}: ${
                    ageMin && ageMin > 0 ? `${ageMin} ${t.minAgo}` : t.justNow
                  }`
                : t.noGpsYet}
            </span>
          </div>

          {gpsFix?.simulated && (
            <div className="rounded-lg bg-amber-500/20 border border-amber-500/50 px-2.5 py-1 text-xs font-bold text-amber-300">
              [SIMULATED GPS ACTIVE]
            </div>
          )}

          <div className="font-mono text-2xl sm:text-3xl font-black tracking-tight text-white">
            {effectiveCoord.lat.toFixed(5)}° N, {effectiveCoord.lon.toFixed(5)}° E
          </div>
          <div className="font-mono text-sm text-amber-300">
            {formatDMS(effectiveCoord.lat, effectiveCoord.lon)}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800 text-xs">
            <div>
              <div className="text-zinc-400">{t.altitudeLabel}</div>
              <div className="text-base font-bold text-white">
                {effectiveCoord.altitudeM !== null
                  ? `${Math.round(effectiveCoord.altitudeM)} м`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-zinc-400">{t.accuracyLabel}</div>
              <div className="text-base font-bold text-white">
                {effectiveCoord.accuracyM !== null
                  ? `±${Math.round(effectiveCoord.accuracyM)} м`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-zinc-400 flex items-center gap-1">
                <Battery className="w-3.5 h-3.5" />
                {t.batteryLabel}
              </div>
              <div className="text-base font-bold text-white">
                {batteryPct !== null ? `${batteryPct}%` : '—'}
              </div>
            </div>
          </div>

          {nearestAny && (
            <div className="pt-2 border-t border-zinc-800 text-xs text-zinc-300">
              <span className="text-zinc-400">{t.nearestLandmark}: </span>
              <span className="font-bold text-white">
                {formatDistance(nearestAny.distanceMeters, lang)} (
                {bearingToCardinal(nearestAny.bearing, lang)}) → {nearestAny.item.name[lang]}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="w-full min-h-11 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? t.copied : t.copyCoords}
          </button>
        </div>

        {/* Emergency Issue Selector + SMS Preview */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-zinc-400">{t.issueTypeLabel}</div>
          <div className="grid grid-cols-2 gap-2">
            {(['LOST', 'INJURY', 'ALTITUDE', 'COLD'] as IssueCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setIssueCode(code)}
                className={`min-h-10 rounded-xl text-xs font-bold border px-2 cursor-pointer ${
                  issueCode === code
                    ? 'bg-red-600/30 border-red-500 text-white'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                }`}
              >
                {t.issues[code]}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-zinc-400">{t.smsPreview}</div>
          <div className="rounded-lg bg-black border border-zinc-800 p-2 font-mono text-[11px] text-amber-200 break-all">
            {smsBody} ({smsBody.length}/160)
          </div>
        </div>

        {/* Offline Rescue Compass */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Compass className="w-5 h-5 text-emerald-400" />
              {t.compassTitle}
            </div>
            {!compassEnabled ? (
              <button
                type="button"
                onClick={() => void enableCompass()}
                className="text-xs font-bold text-sky-400 underline cursor-pointer"
              >
                {t.enableCompass}
              </button>
            ) : (
              <span className="text-xs font-mono text-zinc-400">
                {t.compassHeading}: {headingDeg !== null ? `${Math.round(headingDeg)}°` : '—'}
              </span>
            )}
          </div>

          {nearestSignal && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black border border-zinc-800 p-3">
              <div className="flex items-center gap-2.5">
                <Radio className="w-5 h-5 text-sky-400 shrink-0" />
                <div>
                  <div className="text-xs text-zinc-400">{t.nearestSignal}</div>
                  <div className="text-sm font-bold text-white">{nearestSignal.item.name[lang]}</div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-black text-sky-400">
                  {formatDistance(nearestSignal.distanceMeters, lang)}
                </div>
                <div className="text-xs font-mono text-zinc-300 flex items-center justify-end gap-1">
                  <Navigation
                    className="w-3.5 h-3.5 text-sky-400"
                    style={{
                      transform: `rotate(${
                        nearestSignal.bearing - (headingDeg ?? 0)
                      }deg)`
                    }}
                  />
                  {Math.round(nearestSignal.bearing)}° ({bearingToCardinal(nearestSignal.bearing, lang)})
                </div>
              </div>
            </div>
          )}

          {nearestShelter && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black border border-zinc-800 p-3">
              <div className="flex items-center gap-2.5">
                <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs text-zinc-400">{t.nearestShelter}</div>
                  <div className="text-sm font-bold text-white">
                    {nearestShelter.item.name[lang]}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-black text-emerald-400">
                  {formatDistance(nearestShelter.distanceMeters, lang)}
                </div>
                <div className="text-xs font-mono text-zinc-300 flex items-center justify-end gap-1">
                  <Navigation
                    className="w-3.5 h-3.5 text-emerald-400"
                    style={{
                      transform: `rotate(${
                        nearestShelter.bearing - (headingDeg ?? 0)
                      }deg)`
                    }}
                  />
                  {Math.round(nearestShelter.bearing)}° ({bearingToCardinal(nearestShelter.bearing, lang)})
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Signaling tools */}
        <div className="space-y-2.5">
          {torchFallbackNotice && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs font-semibold text-amber-200">
              {t.torchUnsupported}
            </div>
          )}

          <button
            type="button"
            onClick={() => void toggleTorch()}
            className={`w-full min-h-14 rounded-2xl font-bold text-sm px-4 flex items-center justify-center gap-2 border cursor-pointer ${
              torchOn
                ? 'bg-amber-400 border-amber-200 text-black animate-pulse'
                : 'bg-zinc-900 border-zinc-700 text-white'
            }`}
          >
            <Flashlight className="w-5 h-5" />
            {torchOn ? t.torchStop : t.torchStart}
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void toggleWhistle()}
              className={`min-h-14 rounded-2xl font-bold text-xs px-3 flex items-center justify-center gap-2 border cursor-pointer ${
                whistleOn
                  ? 'bg-red-600 border-red-400 text-white animate-pulse'
                  : 'bg-zinc-900 border-zinc-700 text-white'
              }`}
            >
              {whistleOn ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              {whistleOn ? t.whistleStop : t.whistleStart}
            </button>

            <button
              type="button"
              onClick={() => setStrobeOn((s) => !s)}
              className={`min-h-14 rounded-2xl font-bold text-xs px-3 flex items-center justify-center gap-2 border cursor-pointer ${
                strobeOn
                  ? 'bg-amber-400 border-amber-200 text-black'
                  : 'bg-zinc-900 border-zinc-700 text-white'
              }`}
            >
              <Sun className="w-5 h-5" />
              {strobeOn ? t.strobeStop : t.strobeStart}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
