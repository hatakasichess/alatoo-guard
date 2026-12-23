import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  XCircle
} from 'lucide-react';
import { type MountainRoute } from '../../data/routes';
import { useKeptState } from '../../hooks/useKeptState';
import { db, type SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import {
  createCloudSession,
  getCloudConfig,
  getCloudRescueSession,
  type CloudRescueSession,
} from '../../services/cloudSync';
import type { LiveGpsFix } from '../../types/gps';
import { formatBishkekDateTime, type Language } from '../../utils/geo';
import { groupRoutesForSelect } from '../../utils/routeGrouping';
import { publicAppOrigin } from '../../utils/publicOrigin';
import { AlarmStatusCard, HikerReminderCard } from './AlarmStatusCard';
import { sendTimerChange, TIMERS_CHANGED_EVENT } from '../../services/timerSync';
import { BackgroundGpsHint } from '../safety/BackgroundGpsHint';
import { GroupShare } from './GroupShare';
import { CheckInShare } from '../safety/CheckInShare';
import { MedicalCardPanel } from '../safety/MedicalCardPanel';

interface TimerViewProps {
  lang: Language;
  t: TranslationDict['timer'];
  tSafety: TranslationDict['safety'];
  tMedical: TranslationDict['medical'];
  telegramPromo: TranslationDict['telegramPromo'];
  routes: MountainRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  gpsFix: LiveGpsFix | null;
  onOpenRescuePreview: (token: string) => void;
  onTimerStateChange?: () => void;
}

/**
 * The suggested return time: in 5 hours, rounded to 5 minutes. If that falls in the night
 * (00:00-06:00 Bishkek), 23:30 the evening before, when there is still time for the walk:
 * a suggestion should not trip the night warning by itself.
 */
export function defaultDeadlineMs(nowMs: number): number {
  const step = 5 * 60_000;
  const d = Math.ceil((nowMs + 5 * 3600_000) / step) * step;
  if (!isNightDeadline(d)) return d;
  const bishkekDayStart = Math.floor((d + 6 * 3600_000) / 86_400_000) * 86_400_000 - 6 * 3600_000;
  const evening = bishkekDayStart - 30 * 60_000;
  return evening >= nowMs + 2 * 3600_000 ? evening : d;
}

function defaultDeadlineInput(): string {
  const d = new Date(defaultDeadlineMs(Date.now()));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

async function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.68));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatRemaining(ms: number): string {
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const s = Math.floor((abs % 60000) / 1000);
  const sign = ms < 0 ? '-' : '';
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )}`;
}

const HISTORY_STATUS_DOT: Record<SafetyTimerRecord['status'], string> = {
  active: 'bg-sky-400',
  overdue: 'bg-[#FF3B30]',
  checked_in: 'bg-emerald-400',
  cancelled: 'bg-slate-500'
};

/** What changed on the server since the app last looked; null when nothing did. */
export function timerPatchFromRemote(
  local: SafetyTimerRecord,
  remote: Pick<CloudRescueSession, 'telegramLinked' | 'watchers' | 'hikerLinked' | 'status' | 'deadlineAt'>
): Partial<SafetyTimerRecord> | null {
  const patch: Partial<SafetyTimerRecord> = {};
  const watchers = remote.watchers ?? (remote.telegramLinked ? 1 : 0);
  if (remote.telegramLinked !== Boolean(local.telegramLinked)) patch.telegramLinked = remote.telegramLinked;
  if (watchers !== (local.watchers ?? (local.telegramLinked ? 1 : 0))) patch.watchers = watchers;
  if (remote.hikerLinked !== undefined && remote.hikerLinked !== Boolean(local.hikerLinked)) patch.hikerLinked = remote.hikerLinked;
  if ((remote.status === 'checked_in' || remote.status === 'cancelled') && remote.status !== local.status) {
    patch.status = remote.status;
  } else if (remote.status === 'active' && remote.deadlineAt > local.deadlineAt) {
    patch.deadlineAt = remote.deadlineAt;
    patch.status = 'active';
  }
  if (Object.keys(patch).length === 0) return null;
  patch.syncedToCloud = true;
  return patch;
}

/** Deadline between 00:00 and 06:00 Bishkek time: contacts are likely asleep when the alarm comes. */
export function isNightDeadline(ms: number): boolean {
  if (!Number.isFinite(ms)) return false;
  return new Date(ms + 6 * 3600 * 1000).getUTCHours() < 6;
}

/** A phone number, not @username or email: the server cannot send the alarm there. */
export function looksLikePhone(value: string): boolean {
  const v = value.trim();
  return !v.includes('@') && v.replace(/\D/g, '').length >= 7 && /^[+\d\s()-]+$/.test(v);
}

export function TimerView({
  lang,
  t,
  tSafety,
  tMedical,
  telegramPromo,
  routes,
  selectedRouteId,
  onSelectRoute,
  gpsFix,
  onOpenRescuePreview,
  onTimerStateChange
}: TimerViewProps) {
  const findRoute = (id: string) => routes.find((r) => r.id === id) ?? null;
  const [groupSize, setGroupSize] = useKeptState('timer.groupSize', '1');
  const [hikerName, setHikerName] = useKeptState('timer.hikerName', '');
  // Kept only once changed, and restored only while still ahead: an untouched deadline counts from now.
  const [deadlineDraft, setDeadlineDraft] = useKeptState<string | null>('timer.deadline', null);
  const [deadlineStr, setDeadlineStr] = useState(() =>
    deadlineDraft && new Date(deadlineDraft).getTime() > Date.now() ? deadlineDraft : defaultDeadlineInput()
  );
  const [contactName, setContactName] = useKeptState('timer.contactName', '');
  const [contactChannel, setContactChannel] = useKeptState('timer.contactChannel', '');
  const [clothingDesc, setClothingDesc] = useKeptState('timer.clothingDesc', '');
  const [photoDataUrl, setPhotoDataUrl] = useKeptState<string | undefined>('timer.photo', undefined);

  const [activeTimer, setActiveTimer] = useState<SafetyTimerRecord | null>(null);
  const [history, setHistory] = useState<SafetyTimerRecord[]>([]);
  const [changeNotSent, setChangeNotSent] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [emailAlerts, setEmailAlerts] = useState(false);

  const loadTimers = async () => {
    const all = await db.safetyTimers.orderBy('createdAt').reverse().toArray();
    const current = all.find((x) => x.status === 'active' || x.status === 'overdue') ?? null;
    setActiveTimer(current);
    setHistory(all.slice(0, 5));
    setChangeNotSent(all.some((x) => x.cloudPending));
    onTimerStateChange?.();
  };

  useEffect(() => {
    void loadTimers();
    void getCloudConfig().then((cfg) => {
      if (cfg?.botUsername) {
        setBotUsername(cfg.botUsername);
      }
      setEmailAlerts(Boolean(cfg?.emailAlerts));
    });
    // loadTimers only reads the database and sets state: once on mount is enough
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const reload = () => void loadTimers();
    window.addEventListener(TIMERS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(TIMERS_CHANGED_EVENT, reload);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadTimers only reads the database
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Poll the cloud session every 15 s while the timer runs: contacts tapping Start, the hiker
  // connecting the bot, and "I am back" / "+1 hour" pressed in Telegram all show up here.
  useEffect(() => {
    if (!activeTimer) return;
    const poll = () => {
      void getCloudRescueSession(activeTimer.token).then((remote) => {
        if (!remote) return;
        const patch = timerPatchFromRemote(activeTimer, remote);
        if (patch) void db.safetyTimers.update(activeTimer.id, patch).then(() => loadTimers());
      });
    };
    const id = window.setInterval(poll, 15000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadTimers only reads the database
  }, [activeTimer]);

  // Automatically mark overdue locally if deadline passed
  useEffect(() => {
    if (activeTimer && activeTimer.status === 'active' && nowTick > activeTimer.deadlineAt) {
      void db.safetyTimers.update(activeTimer.id, { status: 'overdue' }).then(() => loadTimers());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadTimers only reads the database
  }, [activeTimer, nowTick]);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressPhoto(file);
      setPhotoDataUrl(compressed);
    } catch {
      // ignore invalid file
    }
  };

  const handleActivate = async (e: FormEvent) => {
    e.preventDefault();
    if (!hikerName.trim() || !contactName.trim()) return;

    const route = findRoute(selectedRouteId) ?? routes[0];
    const parsedDeadline = new Date(deadlineStr).getTime();
    const deadlineAt = Number.isFinite(parsedDeadline)
      ? parsedDeadline
      : Date.now() + 4 * 3600 * 1000;
    const realFix = gpsFix && !gpsFix.simulated ? gpsFix : null;

    const record: SafetyTimerRecord = {
      id: crypto.randomUUID(),
      editSecret: `${crypto.randomUUID()}-${crypto.randomUUID()}`,
      token: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      groupToken: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      routeId: route.id,
      routeName: route.name[lang],
      hikerName: hikerName.trim(),
      groupSize: Number(groupSize || 1),
      contactName: contactName.trim(),
      contactPhoneOrTg: contactChannel.trim(),
      clothingDesc: clothingDesc.trim() || '—',
      photoDataUrl,
      status: 'active',
      deadlineAt,
      createdAt: Date.now(),
      // Only a real fix: the trailhead sent here would reach the contact as the hiker's position.
      lastLat: realFix?.lat,
      lastLon: realFix?.lon,
      lastAlt: realFix?.altitudeM,
      lastUpdatedAt: Date.now(),
      syncedToCloud: false,
      telegramLinked: false
    };

    const cloudRes = await createCloudSession(record, {
      routeName: route.name[lang],
      lang
    });
    record.syncedToCloud = cloudRes.ok;
    record.telegramLinked = cloudRes.telegramLinked;
    record.serverRefused = Boolean(cloudRes.serverRefused);
    record.telegramInvited = Boolean(cloudRes.invited);

    await db.safetyTimers.put(record);
    setDeadlineDraft(null);
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
    await loadTimers();
  };

  const handleCheckIn = async () => {
    if (!activeTimer) return;
    await db.safetyTimers.update(activeTimer.id, { status: 'checked_in' });
    await loadTimers();
    void sendTimerChange(activeTimer, { status: 'checked_in' }).then(() => loadTimers());
  };

  const handleExtend = async () => {
    if (!activeTimer) return;
    const nextDeadline = Math.max(Date.now(), activeTimer.deadlineAt) + 3600 * 1000;
    await db.safetyTimers.update(activeTimer.id, {
      deadlineAt: nextDeadline,
      status: 'active'
    });
    await loadTimers();
    void sendTimerChange(activeTimer, { status: 'active', deadlineAt: nextDeadline }).then(() => loadTimers());
  };

  const handleCancel = async () => {
    if (!activeTimer) return;
    await db.safetyTimers.update(activeTimer.id, { status: 'cancelled' });
    await loadTimers();
    void sendTimerChange(activeTimer, { status: 'cancelled' }).then(() => loadTimers());
  };

  const buildShareText = (timer: SafetyTimerRecord): string => {
    const route = findRoute(timer.routeId);
    const resolvedName = route ? route.name[lang] : timer.routeName || timer.routeId;
    const elevSuffix = route
      ? ` (${route.minElevationM}-${route.maxElevationM} ${lang === 'en' ? 'm' : 'м'})`
      : '';
    const deadlineBishkek = formatBishkekDateTime(timer.deadlineAt);
    const rescueUrl = `${publicAppOrigin()}/#/rescue/${timer.token}`;
    const botInvite = botUsername
      ? `https://t.me/${botUsername}?start=watch_${timer.token}_${lang}`
      : null;
    // "Start GPS" on the card: the phone's position when known, else the route's trailhead.
    const start =
      timer.lastLat != null && timer.lastLon != null
        ? { lat: timer.lastLat, lon: timer.lastLon }
        : route?.trailhead;
    const coords = start ? `${start.lat.toFixed(5)}, ${start.lon.toFixed(5)}` : '—';

    if (lang === 'ky') {
      return [
        `AlaToo Guard • Коопсуздук таймери`,
        `Турист: ${timer.hikerName}`,
        `Маршрут: ${resolvedName}${elevSuffix}`,
        `Кайтуу мөөнөтү: ${deadlineBishkek}`,
        `Кийим: ${timer.clothingDesc}`,
        `Старт GPS: ${coords}`,
        `Эгер ${deadlineBishkek} чейин байланышка чыкпасам, 112ге (ӨКМ КР) чалыңыз.`,
        `Куткаруу баракчасы: ${rescueUrl}`,
        ...(botInvite ? [`Telegram авто-тревога боту: ${botInvite}`] : [])
      ].join('\n');
    }

    if (lang === 'ru') {
      return [
        `AlaToo Guard • Таймер безопасности`,
        `Турист: ${timer.hikerName}`,
        `Маршрут: ${resolvedName}${elevSuffix}`,
        `Контрольное время: ${deadlineBishkek}`,
        `Одежда: ${timer.clothingDesc}`,
        `Старт GPS: ${coords}`,
        `Если не выйду на связь до ${deadlineBishkek}, звоните 112 (МЧС КР).`,
        `Карточка спасения: ${rescueUrl}`,
        ...(botInvite ? [`Telegram бот авто-тревоги: ${botInvite}`] : [])
      ].join('\n');
    }

    return [
      `AlaToo Guard • Safety Timer`,
      `Hiker: ${timer.hikerName}`,
      `Route: ${resolvedName}${elevSuffix}`,
      `Deadline: ${deadlineBishkek}`,
      `Clothing: ${timer.clothingDesc}`,
      `Start GPS: ${coords}`,
      `If no check-in by ${deadlineBishkek}, call 112 (EMERCOM KG).`,
      `Rescue card: ${rescueUrl}`,
      ...(botInvite ? [`Telegram auto-alert bot: ${botInvite}`] : [])
    ].join('\n');
  };

  const copyShareCard = async (timer: SafetyTimerRecord) => {
    try {
      await navigator.clipboard.writeText(buildShareText(timer));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (activeTimer) {
    const remainingMs = activeTimer.deadlineAt - nowTick;
    const isOverdue = remainingMs <= 0;
    const route = findRoute(activeTimer.routeId);
    const shareText = buildShareText(activeTimer);
    const botDeepLink = botUsername
      ? `https://t.me/${botUsername}?start=watch_${activeTimer.token}_${lang}`
      : null;

    return (
      <div className="space-y-4 pb-6">
        {changeNotSent && (
          <div role="alert" className="surface-card p-4 space-y-1.5 ring-1 ring-amber-400/40 bg-amber-500/[0.06]">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
              <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
              <span>{t.changeNotSentTitle}</span>
            </div>
            <p className="text-sm text-amber-100/90 leading-relaxed">{t.changeNotSentBody}</p>
          </div>
        )}
        {/* Hero Countdown Card */}
        <div
          className={`surface-card p-5 space-y-4 ${
            isOverdue
              ? 'ring-1 ring-[#FF3B30]/70 bg-[#FF3B30]/[0.06]'
              : 'ring-1 ring-emerald-500/35'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-2 text-xs font-semibold ${
                isOverdue ? 'text-danger' : 'text-emerald-400'
              }`}
            >
              {isOverdue ? (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" />
              )}
              <span>{isOverdue ? t.overdueLabel : t.activeTitle}</span>
            </span>
            <span className="text-xs text-slate-400 truncate">
              {route ? route.name[lang] : activeTimer.routeName || activeTimer.routeId}
            </span>
          </div>

          <div className="text-center py-2">
            {(activeTimer.groupSize ?? 1) > 1 && (
              <div className="mb-2 text-sm text-slate-200">{t.groupSize}: {activeTimer.groupSize}</div>
            )}
            <div className="text-xs text-slate-400 mb-1">{t.remaining}</div>
            <div
              className={`font-mono tabular-nums text-4xl sm:text-5xl font-bold tracking-tight ${
                isOverdue ? 'text-danger' : 'text-white'
              }`}
            >
              {formatRemaining(remainingMs)}
            </div>
            <div className="text-xs font-mono tabular-nums text-amber-300 mt-1.5">
              {t.bishkekTimeHint}: {formatBishkekDateTime(activeTimer.deadlineAt)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckIn()}
            className="btn-tactile w-full min-h-13 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>{t.imSafeBtn}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExtend()}
              className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-slate-400" />
              <span>{t.extendBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.07] text-xs font-medium text-slate-400 hover:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>{t.cancelBtn}</span>
            </button>
          </div>
        </div>

        <AlarmStatusCard
          timer={activeTimer}
          botUsername={botUsername}
          botDeepLink={botDeepLink}
          emailAlerts={emailAlerts}
          t={t}
        />

        <HikerReminderCard timer={activeTimer} botUsername={botUsername} lang={lang} t={t} />

        <BackgroundGpsHint t={tSafety} />

        <CheckInShare
          fix={gpsFix}
          routeName={activeTimer.routeName ?? routes.find((r) => r.id === activeTimer.routeId)?.name[lang] ?? ''}
          lang={lang}
          t={tSafety}
        />

        <MedicalCardPanel t={tMedical} lang={lang} />

        {activeTimer.syncedToCloud && activeTimer.groupToken && !isOverdue && activeTimer.status === 'active' && (
          <div className="surface-card p-4">
            <GroupShare label={t.inviteGroup} copied={t.copied}
              url={`${publicAppOrigin()}/?ref=group&lang=${lang}#/group/${activeTimer.groupToken}`} />
            <p className="mt-2 text-xs text-slate-400">{t.groupPrivacy}</p>
          </div>
        )}

        {/* Share card */}
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">{t.shareCardTitle}</h3>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                activeTimer.syncedToCloud ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  activeTimer.syncedToCloud ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
              <span>{activeTimer.syncedToCloud ? t.cloudSynced : t.localOnlyNotice}</span>
            </span>
          </div>

          <pre className="surface-inset p-3 text-sm text-slate-200 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono tabular-nums leading-relaxed">
            {shareText}
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(
                botDeepLink ?? `${publicAppOrigin()}/#/rescue/${activeTimer.token}`
              )}&text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-tactile min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 flex items-center justify-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              <span>{t.sendTelegramBtn}</span>
            </a>

            <button
              type="button"
              onClick={() => void copyShareCard(activeTimer)}
              className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4 text-slate-400" />
              )}
              <span>{copied ? t.copied : t.copyCardBtn}</span>
            </button>

            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-tactile min-h-11 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 ring-1 ring-inset ring-emerald-500/30 text-xs font-medium text-emerald-200 flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>{t.sendWhatsappBtn}</span>
            </a>

            {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(activeTimer.contactPhoneOrTg) && (
              <a
                href={`mailto:${encodeURIComponent(
                  activeTimer.contactPhoneOrTg
                )}?subject=${encodeURIComponent(
                  `AlaToo Guard • ${activeTimer.hikerName}`
                )}&body=${encodeURIComponent(shareText)}`}
                className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5"
              >
                <Mail className="w-4 h-4 text-sky-400" />
                <span>{t.sendEmailBtn}</span>
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenRescuePreview(activeTimer.token)}
            className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08] text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{t.previewRescueBtn}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      {changeNotSent && (
        <div role="alert" className="surface-card p-4 space-y-1.5 ring-1 ring-amber-400/40 bg-amber-500/[0.06]">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
            <span>{t.changeNotSentTitle}</span>
          </div>
          <p className="text-sm text-amber-100/90 leading-relaxed">{t.changeNotSentBody}</p>
        </div>
      )}
      <div>
        <h1 className="text-xl font-semibold text-white">{t.title}</h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
      </div>

      <div className="rounded-xl bg-sky-500/[0.07] ring-1 ring-inset ring-sky-400/25 p-3.5 space-y-3">
        <div className="flex items-start gap-2.5">
          <Bot className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-200 leading-relaxed break-words">{telegramPromo.timerBotHint}</p>
        </div>
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:items-center gap-2">
          <a
            href={`https://t.me/${botUsername || 'AlaTooGuardBot'}`}
            target="_blank"
            rel="noreferrer"
            className="btn-tactile min-h-10 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950 flex items-center justify-center gap-1.5 text-center"
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span>{telegramPromo.openBotBtn}</span>
          </a>
          <a
            href="https://t.me/alatooguard"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-10 rounded-xl bg-surface ring-1 ring-inset ring-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 text-center"
          >
            <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>@alatooguard</span>
          </a>
        </div>
      </div>

      <form onSubmit={(e) => void handleActivate(e)} className="surface-card p-4 sm:p-5 space-y-4">
        <div>
          <label htmlFor="timer-route-select" className="block text-xs font-medium text-slate-300 mb-1.5">
            {t.routeLabel}
          </label>
          <select
            id="timer-route-select"
            value={selectedRouteId}
            onChange={(e) => onSelectRoute(e.target.value)}
            className="field-input w-full min-h-11 px-3"
          >
            {groupRoutesForSelect(routes, lang).map((grp) => (
              <optgroup key={grp.regionCode} label={grp.label}>
                {grp.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name[lang]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="timer-hiker-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.hikerName} *
            </label>
            <input
              id="timer-hiker-input"
              type="text"
              required
              value={hikerName}
              onChange={(e) => setHikerName(e.target.value)}
              placeholder={t.hikerPlaceholder}
              className="field-input w-full min-h-11 px-3"
            />
          </div>

          <div>
            <label htmlFor="timer-group-size" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.groupSize}
            </label>
            <input
              id="timer-group-size"
              type="number"
              min={1}
              max={30}
              step={1}
              inputMode="numeric"
              value={groupSize}
              onChange={e => setGroupSize(e.target.value)}
              className="field-input w-full min-h-11 px-3"
            />
          </div>

          <div>
            <label htmlFor="timer-deadline-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.deadlineLabel} *
            </label>
            <input
              id="timer-deadline-input"
              type="datetime-local"
              required
              value={deadlineStr}
              onChange={(e) => {
                setDeadlineStr(e.target.value);
                setDeadlineDraft(e.target.value);
              }}
              aria-describedby={isNightDeadline(new Date(deadlineStr).getTime()) ? 'timer-night-hint' : undefined}
              className="field-input tabular-nums w-full min-h-11 px-3"
            />
            {Number.isFinite(new Date(deadlineStr).getTime()) && (
              <div className="text-xs font-mono tabular-nums text-sky-400 mt-1.5">
                {t.bishkekTimeHint}: {formatBishkekDateTime(new Date(deadlineStr).getTime())}
              </div>
            )}
            {isNightDeadline(new Date(deadlineStr).getTime()) && (
              <p id="timer-night-hint" className="mt-1.5 text-sm text-amber-200 leading-relaxed">
                {t.nightDeadlineHint}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="timer-contact-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.contactName} *
            </label>
            <input
              id="timer-contact-input"
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={t.contactPlaceholder}
              className="field-input w-full min-h-11 px-3"
            />
          </div>

          <div>
            <label htmlFor="timer-channel-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.contactChannel}
            </label>
            <input
              id="timer-channel-input"
              type="text"
              value={contactChannel}
              onChange={(e) => setContactChannel(e.target.value)}
              placeholder={t.contactChannelPlaceholder}
              className="field-input w-full min-h-11 px-3"
              aria-describedby={looksLikePhone(contactChannel) ? 'timer-channel-phone-hint' : undefined}
            />
            {looksLikePhone(contactChannel) && (
              <p id="timer-channel-phone-hint" className="mt-1.5 text-sm text-amber-200 leading-relaxed">
                {t.contactPhoneHint}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="timer-clothing-input" className="block text-xs font-medium text-slate-300 mb-1.5">
            {t.clothingLabel}
          </label>
          <textarea
            id="timer-clothing-input"
            rows={2}
            value={clothingDesc}
            onChange={(e) => setClothingDesc(e.target.value)}
            placeholder={t.clothingPlaceholder}
            className="field-input w-full p-3"
          />
        </div>

        <div>
          <div className="text-xs font-medium text-slate-300 mb-1.5">{t.photoLabel}</div>
          <label className="surface-inset flex items-center gap-3 border-dashed border-white/[0.14] p-3 cursor-pointer hover:border-white/25 transition-colors">
            <Camera className="w-5 h-5 text-sky-400 shrink-0" />
            <span className="text-xs text-slate-400">{t.photoHint}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
            />
          </label>
          {photoDataUrl && (
            <img
              src={photoDataUrl}
              alt="Gear preview"
              className="mt-2.5 h-28 w-28 rounded-xl object-cover ring-1 ring-white/15"
            />
          )}
        </div>

        <button
          type="submit"
          className="btn-tactile w-full min-h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-5 h-5" />
          <span>{t.activateBtn}</span>
        </button>
      </form>

      <MedicalCardPanel t={tMedical} lang={lang} />

      {history.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-medium text-slate-400 px-0.5">{t.historyTitle}</h2>
          <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
            {history.map((item) => {
              const route = findRoute(item.routeId);
              return (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-white truncate">
                      {item.hikerName} · {route ? route.name[lang] : item.routeName || item.routeId}
                    </div>
                    <div className="text-slate-400 tabular-nums mt-0.5">
                      {new Date(item.deadlineAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRescuePreview(item.token)}
                    className="btn-tactile hover-surface shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] px-2.5 py-1.5 font-medium text-slate-200 cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${HISTORY_STATUS_DOT[item.status]}`}
                    />
                    <span>{t.statusLabels[item.status]}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
