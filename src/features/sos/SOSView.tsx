import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Battery,
  BatteryLow,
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
import { useEmergencyContact } from '../safety/useEmergencyContact';
import { MedicalCardSos } from '../safety/MedicalCardPanel';
import { loadMedicalCard, medicalSmsTag } from '../../utils/medicalCard';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import {
  bearingToCardinal,
  buildSmsHref,
  buildSosSmsBody,
  findNearestPoint,
  formatDistance,
  formatDMS,
  type Language
} from '../../utils/geo';
import { startSosTorch, stopSosTorch } from '../../utils/flashlight';
import { acquireScreenWakeLock } from '../../utils/wakeLock';
import { addBatterySample, estimateHoursLeft, formatHoursLeft, type BatterySample } from '../../utils/batteryEstimate';
import { SOS_MORSE_PATTERN, startSosWhistle, stopSosWhistle } from '../../utils/whistle';

interface SOSViewProps {
  lang: Language;
  t: TranslationDict['sos'];
  tMedical: TranslationDict['medical'];
  routes: MountainRoute[];
  routeId: string;
  gpsFix: LiveGpsFix | null;
  onExit: () => void;
}

type IssueCode = 'LOST' | 'INJURY' | 'ALTITUDE' | 'COLD';

export function SOSView({ lang, t, tMedical, routes, routeId, gpsFix, onExit }: SOSViewProps) {
  const route = useMemo(
    () => routes.find((r) => r.id === routeId) ?? routes[0],
    [routes, routeId]
  );
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [issueCode, setIssueCode] = useState<IssueCode>('LOST');
  const [copied, setCopied] = useState(false);
  const [whistleOn, setWhistleOn] = useState(false);
  const [whistleStep, setWhistleStep] = useState<number | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchFallbackNotice, setTorchFallbackNotice] = useState(false);
  const [strobeOn, setStrobeOn] = useState(false);
  const [strobeWhite, setStrobeWhite] = useState(false);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [compassEnabled, setCompassEnabled] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Battery saver lets the screen turn off (the wake lock is the biggest drain on this screen).
  const [saverOn, setSaverOn] = useState(false);
  useEffect(() => {
    if (saverOn) {
      setWakeLockActive(false);
      return;
    }
    return acquireScreenWakeLock(setWakeLockActive);
  }, [saverOn]);

  // SOS opens under the finger that held the header button, right where "Exit SOS" is. Lifting
  // that finger must not count as a tap on Exit, so Exit works only after a new touch or click
  // that starts inside this screen (keyboard presses, detail === 0, always work).
  const exitArmedRef = useRef(false);
  const armExit = () => {
    exitArmedRef.current = true;
  };

  // Pre-fill the SOS SMS with the emergency contact from the running "I'm back" timer.
  const smsContact = useEmergencyContact();
  const [medicalCard] = useState(() => loadMedicalCard());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const [batterySamples, setBatterySamples] = useState<BatterySample[]>([]);
  const [dischargingSec, setDischargingSec] = useState<number | null>(null);
  const [batteryKnown, setBatteryKnown] = useState(false);

  useEffect(() => {
    let mounted = true;
    type BatteryLike = EventTarget & { level: number; charging: boolean; dischargingTime: number };
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    if (!nav.getBattery) return;
    let battery: BatteryLike | null = null;
    const read = () => {
      if (!mounted || !battery) return;
      setBatteryKnown(true);
      setBatteryPct(Math.round(battery.level * 100));
      setDischargingSec(battery.charging ? null : battery.dischargingTime);
      const b = battery;
      setBatterySamples((prev) => addBatterySample(prev, { t: Date.now(), level: b.level }, b.charging));
    };
    void nav
      .getBattery()
      .then((b) => {
        battery = b;
        read();
        b.addEventListener('levelchange', read);
        b.addEventListener('chargingchange', read);
        b.addEventListener('dischargingtimechange', read);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      battery?.removeEventListener('levelchange', read);
      battery?.removeEventListener('chargingchange', read);
      battery?.removeEventListener('dischargingtimechange', read);
    };
  }, []);

  const hoursLeft = estimateHoursLeft(batterySamples, dischargingSec);
  const lowBattery = batteryPct !== null && batteryPct <= 30;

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
      setWhistleStep(null);
    } else {
      const ok = await startSosWhistle((step) => setWhistleStep(step));
      setWhistleOn(ok);
      if (!ok) setWhistleStep(null);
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

  // Without a real fix we only know the route's trailhead. It is shown (and sent) explicitly
  // labelled as the route start, never as the caller's position.
  const hasFix = gpsFix !== null;
  const meterUnit = lang === 'en' ? 'm' : 'м';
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

  const nearestSignal = hasFix ? findNearestPoint(effectiveCoord, allSignals) : null;
  const nearestShelter = hasFix ? findNearestPoint(effectiveCoord, allShelters) : null;
  const nearestAny = hasFix ? findNearestPoint(effectiveCoord, safeRouteLandmarks) : null;

  const smsBody = buildSosSmsBody({
    lat: effectiveCoord.lat,
    lon: effectiveCoord.lon,
    altitudeM: effectiveCoord.altitudeM,
    batteryPct,
    routeCode: route.smsCode,
    issueCode,
    noFix: !hasFix,
    medicalTag: medicalSmsTag(medicalCard)
  });

  const handleCopyCoords = async () => {
    const coords = `${effectiveCoord.lat.toFixed(5)}, ${effectiveCoord.lon.toFixed(5)} (${formatDMS(
      effectiveCoord.lat,
      effectiveCoord.lon
    )})`;
    const text = hasFix ? coords : `${t.trailheadLabel}: ${coords}`;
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
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.strobeStop}
        className="fixed inset-0 z-50 bg-white flex flex-col items-center justify-center p-6"
      >
        <button
          type="button"
          onClick={() => setStrobeOn(false)}
          className="btn-tactile min-h-16 px-8 rounded-2xl bg-black text-white font-bold text-lg shadow-xl cursor-pointer"
        >
          {t.strobeStop}
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.emergencyTitle}
      onPointerDown={armExit}
      className="fixed inset-0 z-50 bg-black text-white overflow-y-auto"
    >
      <div className="mx-auto max-w-lg min-h-full px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] flex flex-col gap-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#FF3B30] animate-ping shrink-0" />
            <span className="text-sm font-bold tracking-wide text-[#FF3B30]">
              {t.emergencyTitle}
            </span>
            {wakeLockActive && (
              <span className="rounded-md bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                {t.wakeLockActive}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              if (e.detail !== 0 && !exitArmedRef.current) return;
              stopSosWhistle();
              void stopSosTorch();
              setWhistleOn(false);
              setWhistleStep(null);
              setTorchOn(false);
              setStrobeOn(false);
              onExit();
            }}
            className="btn-tactile min-h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{t.exitSos}</span>
          </button>
        </div>

        {/* Giant 112 Call & SMS */}
        <div className="grid grid-cols-1 gap-2.5">
          <a
            href="tel:112"
            className="btn-tactile min-h-16 rounded-2xl bg-[#FF3B30] hover:bg-[#e5352b] text-white font-bold text-xl flex items-center justify-center gap-3 ring-1 ring-inset ring-white/20"
          >
            <PhoneCall className="w-6 h-6" />
            <span>{t.call112}</span>
          </a>

          <a
            href={buildSmsHref(smsBody, undefined, undefined, undefined, smsContact?.phone)}
            className="btn-tactile min-h-14 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-base flex items-center justify-center gap-2.5"
          >
            <MessageSquareWarning className="w-5 h-5" />
            <span>{t.sendSms}</span>
          </a>
          <p className="text-xs text-zinc-400 text-center -mt-1">
            {smsContact
              ? `${t.smsRecipient}: ${smsContact.name ? `${smsContact.name} · ` : ''}${smsContact.phone}`
              : t.smsNoRecipient}
          </p>
          <p className="text-xs text-amber-200/90 bg-amber-500/10 ring-1 ring-inset ring-amber-400/20 rounded-xl px-3 py-2 leading-relaxed">
            {t.smsNot112Note}
          </p>
        </div>

        {/* High-contrast GPS Readout for reading aloud to 112 operator */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              {t.coordsLabel}
            </span>
            <span className="text-xs text-zinc-400 tabular-nums">
              {gpsFix
                ? `${t.updatedLabel}: ${
                    ageMin && ageMin > 0 ? `${ageMin} ${t.minAgo}` : t.justNow
                  }`
                : t.noGpsYet}
            </span>
          </div>

          {gpsFix?.simulated && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-500/40 px-2.5 py-1 text-xs font-medium text-amber-300">
              {t.simulatedBadge}
            </div>
          )}

          {!hasFix && (
            <div
              role="alert"
              className="rounded-xl bg-amber-500/15 border border-amber-500/50 px-3 py-2.5 text-sm font-semibold leading-snug text-amber-200"
            >
              {t.noFixWarning}
            </div>
          )}

          {!hasFix && (
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              {t.trailheadLabel}
            </div>
          )}

          <div
            className={`font-mono tabular-nums font-bold tracking-tight whitespace-nowrap ${
              hasFix ? 'text-[19px] sm:text-[28px] text-white' : 'text-base sm:text-lg text-zinc-400'
            }`}
          >
            {effectiveCoord.lat.toFixed(5)}° N, {effectiveCoord.lon.toFixed(5)}° E
          </div>
          <div className={`font-mono tabular-nums text-sm ${hasFix ? 'text-amber-300' : 'text-zinc-500'}`}>
            {formatDMS(effectiveCoord.lat, effectiveCoord.lon)}
          </div>

          <div className="grid grid-cols-3 divide-x divide-zinc-800 pt-3 border-t border-zinc-800 text-xs">
            <div className="pr-2.5">
              <div className="text-zinc-400">{t.altitudeLabel}</div>
              <div className="text-base font-semibold tabular-nums text-white mt-0.5">
                {hasFix && effectiveCoord.altitudeM !== null
                  ? `${Math.round(effectiveCoord.altitudeM)} ${meterUnit}`
                  : '—'}
              </div>
            </div>
            <div className="px-2.5">
              <div className="text-zinc-400">{t.accuracyLabel}</div>
              <div className="text-base font-semibold tabular-nums text-white mt-0.5">
                {effectiveCoord.accuracyM !== null
                  ? `±${Math.round(effectiveCoord.accuracyM)} ${meterUnit}`
                  : '—'}
              </div>
            </div>
            <div className="pl-2.5">
              <div className="text-zinc-400 flex items-center gap-1">
                <Battery className="w-3.5 h-3.5" />
                <span>{t.batteryLabel}</span>
              </div>
              <div className="text-base font-semibold tabular-nums text-white mt-0.5">
                {batteryPct !== null ? `${batteryPct}%` : '—'}
              </div>
            </div>
          </div>

          {nearestAny && (
            <div className="pt-2.5 border-t border-zinc-800 text-xs text-zinc-300">
              <span className="text-zinc-400">{t.nearestLandmark}: </span>
              <span className="font-semibold tabular-nums text-white">
                {formatDistance(nearestAny.distanceMeters, lang)} (
                {bearingToCardinal(nearestAny.bearing, lang)}) → {nearestAny.item.name[lang]}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="btn-tactile w-full min-h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t.copied : t.copyCoords}</span>
          </button>
        </div>

        <MedicalCardSos card={medicalCard} t={tMedical} lang={lang} />

        {/* Battery: saver (lets the screen turn off), time left, tips */}
        <section
          aria-labelledby="sos-battery-title"
          className={`rounded-2xl border bg-zinc-950 p-4 space-y-2.5 ${
            lowBattery && !saverOn ? 'border-amber-500/60' : 'border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="sos-battery-title" className="flex items-center gap-2 text-sm font-semibold text-white">
              {lowBattery ? <BatteryLow className="w-4 h-4 text-amber-400" /> : <Battery className="w-4 h-4 text-emerald-400" />}
              {t.batteryTitle}
            </h2>
            <span className="text-base font-semibold tabular-nums text-white">
              {batteryPct !== null ? `${batteryPct}%` : '—'}
            </span>
          </div>
          {batteryKnown && (
            <p className="text-xs text-zinc-300">
              {hoursLeft !== null
                ? t.estimate.replace('{time}', formatHoursLeft(hoursLeft, { h: t.hoursShort, min: t.minutesShort }))
                : t.estimatePending}
            </p>
          )}
          {lowBattery && !saverOn && (
            <p role="status" className="text-xs font-semibold text-amber-300">
              {t.lowBatteryHint}
            </p>
          )}
          <button
            type="button"
            aria-pressed={saverOn}
            onClick={() => setSaverOn((v) => !v)}
            className={`btn-tactile w-full min-h-12 rounded-xl px-3 text-sm font-semibold flex items-center justify-center gap-2 border cursor-pointer ${
              saverOn
                ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-white'
            }`}
          >
            <BatteryLow className="w-4 h-4" />
            <span>{saverOn ? t.saverOn : t.saverOff}</span>
          </button>
          {saverOn && <p className="text-xs text-zinc-400">{t.saverHint}</p>}
          <p className="text-xs text-zinc-400 leading-relaxed">{t.batteryTips}</p>
        </section>

        {/* Emergency Issue Selector + SMS Preview */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-2.5">
          <div className="text-xs font-medium text-zinc-400">{t.issueTypeLabel}</div>
          <div className="grid grid-cols-2 gap-2">
            {(['LOST', 'INJURY', 'ALTITUDE', 'COLD'] as IssueCode[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={issueCode === code}
                onClick={() => setIssueCode(code)}
                className={`btn-tactile min-h-11 rounded-xl text-xs font-medium border px-2 cursor-pointer ${
                  issueCode === code
                    ? 'bg-[#FF3B30]/20 border-[#FF3B30]/70 text-white font-semibold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.issues[code]}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-zinc-400">{t.smsPreview}</div>
          <div className="rounded-xl bg-black border border-zinc-800 p-2.5 font-mono tabular-nums text-[11px] text-amber-200 break-all">
            {smsBody} ({smsBody.length}/160)
          </div>
        </div>

        {/* Offline Rescue Compass */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Compass className="w-4 h-4 text-emerald-400" />
              <span>{t.compassTitle}</span>
            </div>
            {!compassEnabled ? (
              <button
                type="button"
                onClick={() => void enableCompass()}
                className="btn-tactile text-xs font-medium text-sky-400 hover:text-sky-300 underline underline-offset-4 cursor-pointer"
              >
                {t.enableCompass}
              </button>
            ) : (
              <span className="text-xs font-mono tabular-nums text-zinc-400">
                {t.compassHeading}: {headingDeg !== null ? `${Math.round(headingDeg)}°` : '—'}
              </span>
            )}
          </div>

          {!hasFix && <div className="text-xs text-zinc-400">{t.compassNeedsGps}</div>}

          {nearestSignal && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black border border-zinc-800 p-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Radio className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-400">{t.nearestSignal}</div>
                  <div className="text-sm font-semibold text-white truncate">
                    {nearestSignal.item.name[lang]}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-bold tabular-nums text-sky-400">
                  {formatDistance(nearestSignal.distanceMeters, lang)}
                </div>
                <div className="text-xs font-mono tabular-nums text-zinc-300 flex items-center justify-end gap-1">
                  <Navigation
                    className="w-3.5 h-3.5 text-sky-400"
                    style={{
                      transform: `rotate(${nearestSignal.bearing - (headingDeg ?? 0)}deg)`
                    }}
                  />
                  <span>
                    {Math.round(nearestSignal.bearing)}° (
                    {bearingToCardinal(nearestSignal.bearing, lang)})
                  </span>
                </div>
              </div>
            </div>
          )}

          {nearestShelter && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black border border-zinc-800 p-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-400">{t.nearestShelter}</div>
                  <div className="text-sm font-semibold text-white truncate">
                    {nearestShelter.item.name[lang]}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-bold tabular-nums text-emerald-400">
                  {formatDistance(nearestShelter.distanceMeters, lang)}
                </div>
                <div className="text-xs font-mono tabular-nums text-zinc-300 flex items-center justify-end gap-1">
                  <Navigation
                    className="w-3.5 h-3.5 text-emerald-400"
                    style={{
                      transform: `rotate(${nearestShelter.bearing - (headingDeg ?? 0)}deg)`
                    }}
                  />
                  <span>
                    {Math.round(nearestShelter.bearing)}° (
                    {bearingToCardinal(nearestShelter.bearing, lang)})
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Signaling tools */}
        <div className="space-y-2.5">
          {whistleOn && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-zinc-950 border border-[#FF3B30]/60 px-3.5 py-3 space-y-2"
            >
              <div className="text-[11px] font-medium text-red-200 text-center">
                {t.whistleActiveHint}
              </div>
              <div
                aria-hidden="true"
                className="flex items-center justify-center gap-1.5"
              >
                {SOS_MORSE_PATTERN.map((step) => {
                  const isSounding = whistleStep === step.index;
                  const isGroupEnd = step.index === 2 || step.index === 5;
                  return (
                    <span
                      key={step.index}
                      className={`inline-block rounded-full transition-all duration-75 ${
                        step.kind === 'dash' ? 'w-6 h-2.5' : 'w-2.5 h-2.5'
                      } ${isGroupEnd ? 'mr-2' : ''} ${
                        isSounding
                          ? 'bg-[#FF3B30] ring-2 ring-white shadow-[0_0_10px_rgba(255,59,48,0.9)] scale-110'
                          : 'bg-zinc-700/70'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {torchFallbackNotice && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs font-medium text-amber-200">
              {t.torchUnsupported}
            </div>
          )}

          <button
            type="button"
            aria-pressed={torchOn}
            onClick={() => void toggleTorch()}
            className={`btn-tactile w-full min-h-14 rounded-2xl font-semibold text-sm px-4 flex items-center justify-center gap-2 border cursor-pointer ${
              torchOn
                ? 'bg-amber-400 border-amber-200 text-black'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-white'
            }`}
          >
            <Flashlight className="w-5 h-5" />
            <span>{torchOn ? t.torchStop : t.torchStart}</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              aria-pressed={whistleOn}
              onClick={() => void toggleWhistle()}
              className={`btn-tactile min-h-14 rounded-2xl font-semibold text-xs px-3 flex items-center justify-center gap-2 border cursor-pointer ${
                whistleOn
                  ? 'bg-[#FF3B30] border-red-300 text-white'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-white'
              }`}
            >
              {whistleOn ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              <span>{whistleOn ? t.whistleStop : t.whistleStart}</span>
            </button>

            <button
              type="button"
              aria-pressed={strobeOn}
              onClick={() => setStrobeOn((s) => !s)}
              className={`btn-tactile min-h-14 rounded-2xl font-semibold text-xs px-3 flex items-center justify-center gap-2 border cursor-pointer ${
                strobeOn
                  ? 'bg-amber-400 border-amber-200 text-black'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-white'
              }`}
            >
              <Sun className="w-5 h-5" />
              <span>{strobeOn ? t.strobeStop : t.strobeStart}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
