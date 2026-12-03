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
  XCircle
} from 'lucide-react';
import { type MountainRoute } from '../../data/routes';
import { db, type SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import {
  createCloudSession,
  getCloudConfig,
  getCloudRescueSession,
  patchCloudSession
} from '../../services/cloudSync';
import type { LiveGpsFix } from '../../types/gps';
import { formatBishkekDateTime, type Language } from '../../utils/geo';

interface TimerViewProps {
  lang: Language;
  t: TranslationDict['timer'];
  routes: MountainRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  gpsFix: LiveGpsFix | null;
  onOpenRescuePreview: (token: string) => void;
}

function defaultDeadlineInput(): string {
  const d = new Date(Date.now() + 5 * 3600 * 1000);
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

export function TimerView({
  lang,
  t,
  routes,
  selectedRouteId,
  onSelectRoute,
  gpsFix,
  onOpenRescuePreview
}: TimerViewProps) {
  const findRoute = (id: string) => routes.find((r) => r.id === id) ?? routes[0];
  const [hikerName, setHikerName] = useState('');
  const [deadlineStr, setDeadlineStr] = useState(defaultDeadlineInput);
  const [contactName, setContactName] = useState('');
  const [contactChannel, setContactChannel] = useState('');
  const [clothingDesc, setClothingDesc] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);

  const [activeTimer, setActiveTimer] = useState<SafetyTimerRecord | null>(null);
  const [history, setHistory] = useState<SafetyTimerRecord[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [botUsername, setBotUsername] = useState<string | null>(null);

  const loadTimers = async () => {
    const all = await db.safetyTimers.orderBy('createdAt').reverse().toArray();
    const current = all.find((x) => x.status === 'active' || x.status === 'overdue') ?? null;
    setActiveTimer(current);
    setHistory(all.slice(0, 5));
  };

  useEffect(() => {
    void loadTimers();
    void getCloudConfig().then((cfg) => {
      if (cfg?.botUsername) {
        setBotUsername(cfg.botUsername);
      }
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Poll cloud session every 15s while timer is active so telegramLinked updates live when contact taps Start
  useEffect(() => {
    if (!activeTimer) return;
    const poll = () => {
      void getCloudRescueSession(activeTimer.token).then((remote) => {
        if (!remote) return;
        if (remote.telegramLinked && !activeTimer.telegramLinked) {
          void db.safetyTimers
            .update(activeTimer.id, { telegramLinked: true, syncedToCloud: true })
            .then(() => loadTimers());
        }
      });
    };
    const id = window.setInterval(poll, 15000);
    return () => window.clearInterval(id);
  }, [activeTimer]);

  // Automatically mark overdue locally if deadline passed
  useEffect(() => {
    if (activeTimer && activeTimer.status === 'active' && nowTick > activeTimer.deadlineAt) {
      void db.safetyTimers.update(activeTimer.id, { status: 'overdue' }).then(() => loadTimers());
    }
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

    const route = findRoute(selectedRouteId);
    const parsedDeadline = new Date(deadlineStr).getTime();
    const deadlineAt = Number.isFinite(parsedDeadline)
      ? parsedDeadline
      : Date.now() + 4 * 3600 * 1000;

    const record: SafetyTimerRecord = {
      id: crypto.randomUUID(),
      editSecret: `${crypto.randomUUID()}-${crypto.randomUUID()}`,
      token: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      routeId: route.id,
      hikerName: hikerName.trim(),
      contactName: contactName.trim(),
      contactPhoneOrTg: contactChannel.trim(),
      clothingDesc: clothingDesc.trim() || '—',
      photoDataUrl,
      status: 'active',
      deadlineAt,
      createdAt: Date.now(),
      lastLat: gpsFix?.lat ?? route.trailhead.lat,
      lastLon: gpsFix?.lon ?? route.trailhead.lon,
      lastAlt: gpsFix?.altitudeM ?? route.minElevationM,
      lastUpdatedAt: Date.now(),
      syncedToCloud: false,
      telegramLinked: false
    };

    const cloudRes = await createCloudSession(record);
    record.syncedToCloud = cloudRes.ok;
    record.telegramLinked = cloudRes.telegramLinked;

    await db.safetyTimers.put(record);
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
    await loadTimers();
  };

  const handleCheckIn = async () => {
    if (!activeTimer) return;
    await db.safetyTimers.update(activeTimer.id, { status: 'checked_in' });
    if (activeTimer.editSecret) {
      void patchCloudSession(activeTimer.id, activeTimer.editSecret, { status: 'checked_in' });
    }
    await loadTimers();
  };

  const handleExtend = async () => {
    if (!activeTimer) return;
    const nextDeadline = Math.max(Date.now(), activeTimer.deadlineAt) + 3600 * 1000;
    await db.safetyTimers.update(activeTimer.id, {
      deadlineAt: nextDeadline,
      status: 'active'
    });
    if (activeTimer.editSecret) {
      void patchCloudSession(activeTimer.id, activeTimer.editSecret, {
        status: 'active',
        deadlineAt: nextDeadline
      });
    }
    await loadTimers();
  };

  const handleCancel = async () => {
    if (!activeTimer) return;
    await db.safetyTimers.update(activeTimer.id, { status: 'cancelled' });
    if (activeTimer.editSecret) {
      void patchCloudSession(activeTimer.id, activeTimer.editSecret, { status: 'cancelled' });
    }
    await loadTimers();
  };

  const buildShareText = (timer: SafetyTimerRecord): string => {
    const route = findRoute(timer.routeId);
    const deadlineBishkek = formatBishkekDateTime(timer.deadlineAt);
    const rescueUrl = `${window.location.origin}/#/rescue/${timer.token}`;
    const botInvite = botUsername ? `https://t.me/${botUsername}?start=watch_${timer.token}` : null;
    return [
      `AlaToo Guard • Safety Timer`,
      `Hiker: ${timer.hikerName}`,
      `Route: ${route.name[lang]} (${route.minElevationM}-${route.maxElevationM}m)`,
      `Deadline: ${deadlineBishkek}`,
      `Clothing: ${timer.clothingDesc}`,
      `Start GPS: ${timer.lastLat?.toFixed(5)}, ${timer.lastLon?.toFixed(5)}`,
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
      ? `https://t.me/${botUsername}?start=watch_${activeTimer.token}`
      : null;

    return (
      <div className="space-y-4 pb-6">
        <div
          className={`rounded-2xl border-2 p-5 space-y-4 ${
            isOverdue
              ? 'border-[#FF3B30] bg-red-950/40'
              : 'border-emerald-500/60 bg-[#131A22]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider ${
                isOverdue ? 'text-[#FF3B30]' : 'text-emerald-400'
              }`}
            >
              {isOverdue ? (
                <ShieldAlert className="w-4 h-4 animate-ping" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
              {isOverdue ? t.overdueLabel : t.activeTitle}
            </span>
            <span className="text-xs text-slate-400">{route.name[lang]}</span>
          </div>

          <div className="text-center py-2">
            <div className="text-xs text-slate-400 mb-1">{t.remaining}</div>
            <div
              className={`font-mono text-4xl sm:text-5xl font-black tracking-tight ${
                isOverdue ? 'text-[#FF3B30]' : 'text-white'
              }`}
            >
              {formatRemaining(remainingMs)}
            </div>
            <div className="text-[11px] font-mono text-amber-300 mt-1">
              {t.bishkekTimeHint}: {formatBishkekDateTime(activeTimer.deadlineAt)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckIn()}
            className="w-full min-h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base flex items-center justify-center gap-2 shadow-lg cursor-pointer"
          >
            <CheckCircle2 className="w-6 h-6" />
            {t.imSafeBtn}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExtend()}
              className="min-h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t.extendBtn}
            </button>
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="min-h-11 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              {t.cancelBtn}
            </button>
          </div>
        </div>

        {/* Telegram Auto-Alert Link Card */}
        {botDeepLink && (
          <div
            className={`rounded-2xl border p-4 space-y-2.5 ${
              activeTimer.telegramLinked
                ? 'border-emerald-500/40 bg-emerald-950/20'
                : 'border-sky-500/40 bg-[#131A22]'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              <Bot
                className={`w-4 h-4 shrink-0 ${
                  activeTimer.telegramLinked ? 'text-emerald-400' : 'text-sky-400'
                }`}
              />
              <span className={activeTimer.telegramLinked ? 'text-emerald-300' : 'text-sky-200'}>
                {activeTimer.telegramLinked ? t.telegramLinkedBadge : t.connectTelegramBotBtn}
              </span>
            </div>
            {!activeTimer.telegramLinked && (
              <>
                <p className="text-xs text-slate-300 leading-relaxed">{t.telegramBotPendingHint}</p>
                <a
                  href={botDeepLink}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center justify-center gap-2"
                >
                  <Bot className="w-4 h-4" />
                  {t.connectTelegramBotBtn} (@{botUsername})
                </a>
              </>
            )}
          </div>
        )}

        {/* Share card */}
        <div className="rounded-2xl border border-slate-800 bg-[#131A22] p-4 space-y-3">
          <div className="text-sm font-bold text-white">{t.shareCardTitle}</div>
          <div
            className={`text-xs ${
              activeTimer.syncedToCloud ? 'text-emerald-400 font-semibold' : 'text-slate-400'
            }`}
          >
            {activeTimer.syncedToCloud ? t.cloudSynced : t.localOnlyNotice}
          </div>

          <pre className="rounded-xl bg-[#0B0F14] border border-slate-800 p-3 text-xs text-slate-200 whitespace-pre-wrap font-mono leading-relaxed">
            {shareText}
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void copyShareCard(activeTimer)}
              className="min-h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? t.copied : t.copyCardBtn}
            </button>

            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(
                botDeepLink ?? `${window.location.origin}/#/rescue/${activeTimer.token}`
              )}&text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-11 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center justify-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              {t.sendTelegramBtn}
            </a>

            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-11 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              {t.sendWhatsappBtn}
            </a>

            {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(activeTimer.contactPhoneOrTg) && (
              <a
                href={`mailto:${encodeURIComponent(
                  activeTimer.contactPhoneOrTg
                )}?subject=${encodeURIComponent(
                  `AlaToo Guard • ${activeTimer.hikerName}`
                )}&body=${encodeURIComponent(shareText)}`}
                className="min-h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5"
              >
                <Mail className="w-4 h-4 text-sky-400" />
                {t.sendEmailBtn}
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenRescuePreview(activeTimer.token)}
            className="w-full min-h-11 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            {t.previewRescueBtn}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-xl font-bold text-white">{t.title}</h2>
        <p className="text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
      </div>

      <form
        onSubmit={(e) => void handleActivate(e)}
        className="rounded-2xl border border-slate-800 bg-[#131A22] p-4 space-y-3.5"
      >
        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">{t.routeLabel}</label>
          <select
            value={selectedRouteId}
            onChange={(e) => onSelectRoute(e.target.value)}
            className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white"
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name[lang]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">{t.hikerName} *</label>
            <input
              type="text"
              required
              value={hikerName}
              onChange={(e) => setHikerName(e.target.value)}
              placeholder={t.hikerPlaceholder}
              className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {t.deadlineLabel} *
            </label>
            <input
              type="datetime-local"
              required
              value={deadlineStr}
              onChange={(e) => setDeadlineStr(e.target.value)}
              className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white"
            />
            {Number.isFinite(new Date(deadlineStr).getTime()) && (
              <div className="text-[11px] font-mono text-sky-300 mt-1">
                {t.bishkekTimeHint}: {formatBishkekDateTime(new Date(deadlineStr).getTime())}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {t.contactName} *
            </label>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={t.contactPlaceholder}
              className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {t.contactChannel}
            </label>
            <input
              type="text"
              value={contactChannel}
              onChange={(e) => setContactChannel(e.target.value)}
              placeholder={t.contactChannelPlaceholder}
              className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">{t.clothingLabel}</label>
          <textarea
            rows={2}
            value={clothingDesc}
            onChange={(e) => setClothingDesc(e.target.value)}
            placeholder={t.clothingPlaceholder}
            className="w-full rounded-xl bg-[#0B0F14] border border-slate-700 p-3 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">{t.photoLabel}</label>
          <label className="flex items-center gap-3 rounded-xl border border-dashed border-slate-700 bg-[#0B0F14] p-3 cursor-pointer hover:border-slate-500">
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
              className="mt-2 h-28 w-28 rounded-xl object-cover border border-slate-700"
            />
          )}
        </div>

        <button
          type="submit"
          className="w-full min-h-14 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-5 h-5" />
          {t.activateBtn}
        </button>
      </form>

      {history.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {t.historyTitle}
          </h3>
          {history.map((item) => {
            const route = findRoute(item.routeId);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-[#131A22] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold text-white">
                    {item.hikerName} • {route.name[lang]}
                  </div>
                  <div className="text-slate-400">
                    {new Date(item.deadlineAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenRescuePreview(item.token)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 font-semibold text-sky-300 cursor-pointer"
                >
                  {t.statusLabels[item.status]}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
