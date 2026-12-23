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
import { lookupCloudRescueSession } from '../../services/cloudSync';
import {
  buildEmercomBrief,
  formatBishkekDateTime,
  type Language
} from '../../utils/geo';
import { publicAppOrigin } from '../../utils/publicOrigin';

interface RescueViewProps {
  groupLabel: string;
  lang: Language;
  t: TranslationDict['rescue'];
  routes: MountainRoute[];
  token: string;
  onBack: () => void;
}

interface RescueDisplayData {
  token: string;
  routeId: string;
  routeName?: string;
  hikerName: string;
  groupSize?: number;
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

export function RescueView({ groupLabel, lang, t, routes, token, onBack }: RescueViewProps) {
  const [record, setRecord] = useState<RescueDisplayData | null | undefined>(undefined);
  /** The last cloud check got no answer (the card shown, if any, may be out of date). */
  const [unreachable, setUnreachable] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const lookup = await lookupCloudRescueSession(token);
      if (!active) return;
      setUnreachable(lookup.kind === 'unreachable');
      if (lookup.kind === 'found') {
        const remote = lookup.session;
        setRecord({
          token: remote.token,
          routeId: remote.routeId,
          routeName: remote.routeName,
          hikerName: remote.hikerName,
          groupSize: remote.groupSize,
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
        const fromLocal: RescueDisplayData = {
          token: local.token,
          routeId: local.routeId,
          routeName: local.routeName,
          hikerName: local.hikerName,
          groupSize: local.groupSize,
          clothingDesc: local.clothingDesc,
          photoDataUrl: local.photoDataUrl ?? null,
          status: local.status,
          deadlineAt: local.deadlineAt,
          lastLat: local.lastLat ?? null,
          lastLon: local.lastLon ?? null,
          lastAlt: local.lastAlt ?? null,
          lastUpdatedAt: local.lastUpdatedAt ?? null,
          fromCloud: false
        };
        // A cloud card already on screen stays: a dropped connection must not replace it
        setRecord((prev) => (lookup.kind === 'unreachable' && prev?.fromCloud ? prev : fromLocal));
      } else if (lookup.kind === 'missing') {
        setRecord(null);
      } else {
        // No connection: keep what is shown; with nothing shown yet, say there is no connection
        setRecord((prev) => (prev === undefined ? null : prev));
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

  const matchedRoute = record ? routes.find((r) => r.id === record.routeId) ?? null : null;
  const resolvedRouteName = record
    ? matchedRoute
      ? matchedRoute.name[lang]
      : record.routeName || record.routeId
    : '';
  const isOverdue =
    record &&
    (record.status === 'overdue' ||
      (record.status === 'active' && Date.now() > record.deadlineAt));
  const isCalm = record !== null && record !== undefined && (record.status === 'checked_in' || record.status === 'cancelled');
  const contactInviteUrl = `${publicAppOrigin()}/?ref=contact`;

  const emercomBrief = record
    ? buildEmercomBrief({
        hikerName: record.hikerName,
        groupSize: record.groupSize,
        routeName: resolvedRouteName,
        minElevM: matchedRoute?.minElevationM ?? null,
        maxElevM: matchedRoute?.maxElevationM ?? null,
        deadlineAt: record.deadlineAt,
        clothingDesc: record.clothingDesc,
        lastLat: record.lastLat,
        lastLon: record.lastLon,
        lastAlt: record.lastAlt,
        rescueUrl: `${publicAppOrigin()}/#/rescue/${record.token}`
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
    <div className="min-h-screen bg-canvas text-slate-100 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="btn-tactile min-h-10 inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.backToApp}</span>
          </button>

          {record?.fromCloud && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Cloud className="w-3.5 h-3.5" />
              <span>{t.liveCloudBadge}</span>
            </span>
          )}
        </div>

        {record !== null && <h1 className="text-sm font-semibold text-amber-400">{t.title}</h1>}

        {record === undefined ? null : record === null ? (
          <div className="surface-card p-5 space-y-3">
            <p className="text-sm font-semibold text-slate-100">{unreachable ? t.noConnection : t.notFound}</p>
            <p className="text-sm text-slate-300 leading-relaxed">{unreachable ? t.noConnectionHelp : t.notFoundHelp}</p>
            <a
              href="tel:112"
              className="on-dark btn-tactile min-h-11 rounded-xl bg-[#D70015] hover:bg-[#C00013] text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <PhoneCall className="w-4 h-4" aria-hidden="true" />
              <span>{t.callRescueBtn}</span>
            </a>
          </div>
        ) : (
          <>
            {unreachable && (
              <p role="status" className="rounded-xl bg-amber-500/[0.08] ring-1 ring-inset ring-amber-500/25 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                {t.staleNote}
              </p>
            )}
            {/* Status Banner */}
            <div
              className={`surface-card p-4 flex items-center gap-3 ${
                record.status === 'checked_in'
                  ? 'ring-1 ring-emerald-500/45 bg-emerald-500/[0.06] text-emerald-200'
                  : record.status === 'cancelled'
                    ? 'ring-1 ring-white/15 bg-white/[0.04] text-slate-200'
                    : isOverdue
                      ? 'ring-1 ring-[#FF3B30]/70 bg-[#FF3B30]/[0.08] text-red-100'
                      : 'ring-1 ring-amber-500/45 bg-amber-500/[0.06] text-amber-100'
              }`}
            >
              {record.status === 'checked_in' || record.status === 'cancelled' ? (
                <ShieldCheck
                  className={`w-6 h-6 shrink-0 ${
                    record.status === 'checked_in' ? 'text-emerald-400' : 'text-slate-300'
                  }`}
                />
              ) : (
                <ShieldAlert
                  className={`w-6 h-6 shrink-0 ${
                    isOverdue ? 'text-danger' : 'text-amber-400'
                  }`}
                />
              )}
              <div className="text-sm font-semibold">
                {record.status === 'checked_in'
                  ? t.statusSafe
                  : record.status === 'cancelled'
                    ? t.statusCancelled
                    : isOverdue
                      ? t.statusOverdue
                      : t.statusActive}
              </div>
            </div>

            {/* Structured Key-Value Incident Table */}
            <div className="surface-card divide-y divide-white/[0.06] overflow-hidden text-sm">
              <div className="px-4 py-3">
                <div className="text-xs text-slate-400">{t.hiker}</div>
                <div className="font-semibold text-white text-base mt-0.5">{record.hikerName}</div>
                {record.groupSize && record.groupSize > 1 ? (
                  <div className="mt-1 font-semibold text-white">{groupLabel}: {record.groupSize}</div>
                ) : null}
              </div>

              {resolvedRouteName && (
                <div className="px-4 py-3">
                  <div className="text-xs text-slate-400">{t.route}</div>
                  <div className="font-medium text-white mt-0.5">{resolvedRouteName}</div>
                </div>
              )}

              <div className="px-4 py-3">
                <div className="text-xs text-slate-400">{t.deadline}</div>
                <div className="font-mono tabular-nums text-amber-300 font-semibold mt-0.5">
                  {formatBishkekDateTime(record.deadlineAt)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                  {new Date(record.deadlineAt).toLocaleString()}
                </div>
              </div>

              {/* The server leaves clothes, photo and position out once the hiker is back */}
              {(record.clothingDesc || record.photoDataUrl) && (
                <div className="px-4 py-3">
                  <div className="text-xs text-slate-400">{t.clothing}</div>
                  <div className="text-slate-200 mt-0.5">{record.clothingDesc}</div>
                  {record.photoDataUrl && (
                    <img
                      src={record.photoDataUrl}
                      alt="Hiker clothing"
                      className="mt-2.5 h-40 w-40 rounded-xl object-cover ring-1 ring-white/15"
                    />
                  )}
                </div>
              )}

              {record.lastLat !== undefined &&
              record.lastLat !== null &&
              record.lastLon !== undefined &&
              record.lastLon !== null ? (
                  <div className="px-4 py-3">
                    <div className="text-xs text-slate-400">{t.lastKnown}</div>
                    <div className="font-mono tabular-nums text-white font-semibold mt-0.5">
                      {record.lastLat.toFixed(5)}, {record.lastLon.toFixed(5)}
                      {record.lastAlt ? ` (${Math.round(record.lastAlt)} ${lang === 'en' ? 'm' : 'м'})` : ''}
                    </div>
                    {record.lastUpdatedAt && (
                      <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                        {t.lastUpdatedLabel}: {new Date(record.lastUpdatedAt).toLocaleString()}
                      </div>
                    )}
                    <a
                      href={`https://maps.google.com/?q=${record.lastLat},${record.lastLon}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-tactile mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>{t.openGoogleMaps}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ) : (
                  matchedRoute && (
                    <div className="px-4 py-3">
                      <div className="text-xs text-slate-400">{t.routeStartNoGps}</div>
                      <div className="font-mono tabular-nums text-white font-semibold mt-0.5">
                        {matchedRoute.trailhead.lat.toFixed(5)}, {matchedRoute.trailhead.lon.toFixed(5)}
                      </div>
                      <a
                        href={`https://maps.google.com/?q=${matchedRoute.trailhead.lat},${matchedRoute.trailhead.lon}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-tactile mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] px-3.5 py-2 text-xs font-semibold text-slate-100"
                      >
                        <MapPin className="w-4 h-4" />
                        <span>{t.openGoogleMaps}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )
                )}
            </div>

            {/* 112 Dispatcher Action Card */}
            <div className="surface-card ring-1 ring-[#FF3B30]/35 p-4 sm:p-5 space-y-3.5">
              <div className="text-sm font-semibold text-white">{t.emercomTitle}</div>
              <ol className="space-y-2 text-sm text-slate-200 list-decimal pl-5 leading-relaxed">
                {t.emercomSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>

              <a
                href="tel:112"
                className="on-dark btn-tactile w-full min-h-14 rounded-xl bg-[#FF3B30] hover:bg-[#e5352b] text-white font-bold text-base flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-5 h-5" />
                <span>{t.call112}</span>
              </a>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void copyBrief()}
                  className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {briefCopied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4 text-slate-400" />
                  )}
                  <span>{briefCopied ? t.briefCopied : t.copyEmercomBriefBtn}</span>
                </button>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(emercomBrief)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-tactile min-h-11 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 ring-1 ring-inset ring-emerald-500/30 text-xs font-medium text-emerald-200 flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  <span>{t.shareWhatsapp112Btn}</span>
                </a>
              </div>
            </div>

            {isCalm && (
              <div className="surface-card ring-1 ring-emerald-500/30 bg-emerald-500/[0.05] p-4 sm:p-5 space-y-3">
                <div className="text-sm font-semibold text-white">{t.planOwnHikeTitle}</div>
                <p className="text-sm text-slate-300 leading-relaxed">{t.planOwnHikeDesc}</p>
                <a
                  href={contactInviteUrl}
                  className="btn-tactile min-h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>{t.planOwnHikeBtn}</span>
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="text-xs text-slate-400 text-center">{t.ttlNotice}</div>
          </>
        )}
      </div>
    </div>
  );
}
