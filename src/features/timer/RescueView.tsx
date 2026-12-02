import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, MapPin, PhoneCall, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getRouteById } from '../../data/routes';
import { db, type SafetyTimerRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';

interface RescueViewProps {
  lang: Language;
  t: TranslationDict['rescue'];
  token: string;
  onBack: () => void;
}

export function RescueView({ lang, t, token, onBack }: RescueViewProps) {
  const [record, setRecord] = useState<SafetyTimerRecord | null | undefined>(undefined);

  useEffect(() => {
    void (async () => {
      const all = await db.safetyTimers.toArray();
      const match = all.find((item) => item.token === token) ?? null;
      setRecord(match);
    })();
  }, [token]);

  const route = record ? getRouteById(record.routeId) : null;
  const isOverdue =
    record && (record.status === 'overdue' || (record.status === 'active' && Date.now() > record.deadlineAt));

  return (
    <div className="min-h-screen bg-[#0B0F14] text-white p-4">
      <div className="mx-auto max-w-lg space-y-4 pb-10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400 hover:text-sky-300 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.backToApp}
        </button>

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
                <div className="font-mono text-amber-300">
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
              {record.lastLat !== undefined && record.lastLon !== undefined && (
                <div>
                  <div className="text-xs text-slate-400">{t.lastKnown}</div>
                  <div className="font-mono text-white font-bold">
                    {record.lastLat.toFixed(5)}, {record.lastLon.toFixed(5)}
                  </div>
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
            </div>

            <div className="text-xs text-slate-500 text-center">{t.ttlNotice}</div>
          </>
        )}
      </div>
    </div>
  );
}
