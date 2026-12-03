import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  PhoneCall,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import { type MountainRoute } from '../../data/routes';
import { db, type SafetyTimerStatus } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { getCloudRescueSession } from '../../services/cloudSync';
import {
  buildEmercomBrief,
  formatBishkekDateTime,
  type Language
} from '../../utils/geo';

interface RescueViewProps {
  lang: Language;
  t: TranslationDict['rescue'];
  routes: MountainRoute[];
  token: string;
  onBack: () => void;
}

interface RescueDisplayData {
  token: string;
  routeId: string;
  hikerName: string;
  clothingDesc: string;
  photoDataUrl?: string | null;
  status: SafetyTimerStatus;
  deadlineAt: number;
  lastLat?: number | null;
  lastLon?: number | null;
  lastAlt?: number | null;
  lastUpdatedAt?: number | null;
  fromCloud: boolean;
}

export function RescueView({ lang, t, routes, token, onBack }: RescueViewProps) {
  const [record, setRecord] = useState<RescueDisplayData | null | undefined>(undefined);
  const [briefCopied, setBriefCopied] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const remote = await getCloudRescueSession(token);
      if (remote && active) {
        setRecord({
          token: remote.token,
          routeId: remote.routeId,
          hikerName: remote.hikerName,
          clothingDesc: remote.clothingDesc,
          photoDataUrl: remote.photoDataUrl,
          status: remote.status,
          deadlineAt: remote.deadlineAt,
          lastLat: remote.lastLat,
          lastLon: remote.lastLon,
          lastAlt: remote.lastAlt,
          lastUpdatedAt: remote.lastUpdatedAt,
          fromCloud: true
        });
        return;
      }

      const localList = await db.safetyTimers.toArray();
      const local = localList.find((item) => item.token === token);
      if (!active) return;

      if (local) {
        setRecord({
          token: local.token,
          routeId: local.routeId,
          hikerName: local.hikerName,
          clothingDesc: local.clothingDesc,
          photoDataUrl: local.photoDataUrl ?? null,
          status: local.status,
          deadlineAt: local.deadlineAt,
          lastLat: local.lastLat ?? null,
          lastLon: local.lastLon ?? null,
          lastAlt: local.lastAlt ?? null,
          lastUpdatedAt: local.lastUpdatedAt ?? null,
          fromCloud: false
        });
      } else {
        setRecord(null);
      }
    };

    void load();

    const intervalId = window.setInterval(() => {
      void load();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [token]);

  const route = record ? routes.find((r) => r.id === record.routeId) ?? routes[0] : null;
  const isOverdue =
    record &&
    (record.status === 'overdue' ||
      (record.status === 'active' && Date.now() > record.deadlineAt));

  const emercomBrief =
    record && route
      ? buildEmercomBrief({
          hikerName: record.hikerName,
          routeName: route.name[lang],
          minElevM: route.minElevationM,
          maxElevM: route.maxElevationM,
          deadlineAt: record.deadlineAt,
          clothingDesc: record.clothingDesc,
          lastLat: record.lastLat,
          lastLon: record.lastLon,
          lastAlt: record.lastAlt,
          rescueUrl: `${window.location.origin}/#/rescue/${record.token}`
        })
      : '';

  const copyBrief = async () => {
    if (!emercomBrief) return;
    try {
      await navigator.clipboard.writeText(emercomBrief);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-white p-4">
      <div className="mx-auto max-w-lg space-y-4 pb-10">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {t.backToApp}
          </button>

          {record?.fromCloud && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <Cloud className="w-3.5 h-3.5" />
              {t.liveCloudBadge}
            </span>
          )}
        </div>

        <div className="text-xs font-black tracking-wider text-amber-400 uppercase">{t.title}</div>

        {record === undefined ? null : record === null ? (
          <div className="rounded-2xl border border-slate-800 bg-[#131A22] p-5 text-sm text-slate-300">
            {t.notFound}
          </div>
        ) : (
          <>
            <div
              className={`rounded-2xl border-2 p-4 flex items-center gap-3 ${
                record.status === 'checked_in'
                  ? 'border-emerald-500 bg-emerald-950/30 text-emerald-200'
                  : isOverdue
                  ? 'border-[#FF3B30] bg-red-950/40 text-red-200'
                  : 'border-amber-500 bg-amber-950/30 text-amber-200'
              }`}
            >
              {record.status === 'checked_in' ? (
                <ShieldCheck className="w-7 h-7 shrink-0 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-7 h-7 shrink-0 text-[#FF3B30]" />
              )}
              <div className="text-sm font-black">
                {record.status === 'checked_in'
                  ? t.statusSafe
                  : isOverdue
                  ? t.statusOverdue
                  : t.statusActive}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#131A22] p-4 space-y-3 text-sm">
              <div>
                <div className="text-xs text-slate-400">{t.hiker}</div>
                <div className="font-bold text-white text-base">{record.hikerName}</div>
              </div>
              {route && (
                <div>
                  <div className="text-xs text-slate-400">{t.route}</div>
                  <div className="font-bold text-white">{route.name[lang]}</div>
                </div>
              )}
              <div>
                <div className="text-xs text-slate-400">{t.deadline}</div>
                <div className="font-mono text-amber-300 font-bold">
                  {formatBishkekDateTime(record.deadlineAt)}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  {new Date(record.deadlineAt).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">{t.clothing}</div>
                <div className="text-slate-200">{record.clothingDesc}</div>
                {record.photoDataUrl && (
                  <img
                    src={record.photoDataUrl}
                    alt="Hiker clothing"
                    className="mt-2 h-40 w-40 rounded-xl object-cover border border-slate-700"
                  />
                )}
              </div>
              {record.lastLat !== undefined &&
                record.lastLat !== null &&
                record.lastLon !== undefined &&
                record.lastLon !== null && (
                  <div>
                    <div className="text-xs text-slate-400">{t.lastKnown}</div>
                    <div className="font-mono text-white font-bold">
                      {record.lastLat.toFixed(5)}, {record.lastLon.toFixed(5)}
                      {record.lastAlt ? ` (${Math.round(record.lastAlt)} м)` : ''}
                    </div>
                    {record.lastUpdatedAt && (
                      <div className="text-xs text-slate-400 mt-0.5">
                        {t.lastUpdatedLabel}: {new Date(record.lastUpdatedAt).toLocaleString()}
                      </div>
                    )}
                    <a
                      href={`https://maps.google.com/?q=${record.lastLat},${record.lastLon}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 px-3 py-2 text-xs font-bold text-white"
                    >
                      <MapPin className="w-4 h-4" />
                      {t.openGoogleMaps}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
            </div>

            <div className="rounded-2xl border border-red-500/40 bg-[#131A22] p-4 space-y-3">
              <div className="text-sm font-bold text-white">{t.emercomTitle}</div>
              <ol className="space-y-2 text-sm text-slate-200 list-decimal pl-5">
                {t.emercomSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <a
                href="tel:112"
                className="w-full min-h-14 rounded-xl bg-[#FF3B30] hover:bg-red-600 text-white font-black text-base flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-5 h-5" />
                {t.call112}
              </a>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void copyBrief()}
                  className="min-h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {briefCopied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {briefCopied ? t.briefCopied : t.copyEmercomBriefBtn}
                </button>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(emercomBrief)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-11 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  {t.shareWhatsapp112Btn}
                </a>
              </div>
            </div>

            <div className="text-xs text-slate-500 text-center">{t.ttlNotice}</div>
          </>
        )}
      </div>
    </div>
  );
}
