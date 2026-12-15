import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Compass, X } from 'lucide-react';
import { db } from '../../db/database';
import { withRouteTrack, type MountainRoute } from '../../data/routes';
import { submitRouteCheck } from '../../services/routeChecks';
import { compareTrackToRoute, trackForUpload } from '../../utils/routeCheck';
import { bishkekDay } from '../../services/dailyPing';
import type { Language } from '../../utils/geo';
import { ROUTE_CHECK_TEXT } from './routeCheckText';

const GUIDE_KEY = 'alatoo_guard_guide_profile';
const MIN_TRACK_POINTS = 20;

interface Props {
  route: MountainRoute;
  lang: Language;
  recordBtnLabel: string;
  mapTabLabel: string;
  onClose: () => void;
}

interface TrackInfo {
  points: Array<{ lat: number; lon: number; alt: number | null }>;
  km: number;
  nearShare: number | null;
}

function savedProfile(): { name: string; org: string; contact: string } {
  try {
    const p = JSON.parse(localStorage.getItem(GUIDE_KEY) ?? '{}');
    return { name: String(p.name ?? ''), org: String(p.org ?? ''), contact: String(p.contact ?? '') };
  } catch {
    return { name: '', org: '', contact: '' };
  }
}

export function RouteCheckModal({ route, lang, recordBtnLabel, mapTabLabel, onClose }: Props) {
  const tx = ROUTE_CHECK_TEXT[lang];
  const today = bishkekDay(Date.now());
  const [profile] = useState(savedProfile);
  const [guideName, setGuideName] = useState(profile.name);
  const [guideOrg, setGuideOrg] = useState(profile.org);
  const [guideContact, setGuideContact] = useState(profile.contact);
  const [walkedOn, setWalkedOn] = useState(today);
  const [verdict, setVerdict] = useState<'matches' | 'differs'>('matches');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [attachTrack, setAttachTrack] = useState(true);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const crumbs = await db.breadcrumbs.orderBy('timestamp').toArray();
      if (crumbs.length < MIN_TRACK_POINTS) return;
      const full = await withRouteTrack(route);
      const points = crumbs.map((b) => ({ lat: b.lat, lon: b.lon, alt: b.alt }));
      const { km, nearShare } = compareTrackToRoute(points, full.polyline);
      if (alive) setTrack({ points, km, nearShare });
    })();
    return () => {
      alive = false;
    };
  }, [route]);

  const canSend = guideName.trim().length >= 2 && guideContact.trim().length >= 3 && consent && state === 'idle';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setError(null);
    setState('sending');
    localStorage.setItem(
      GUIDE_KEY,
      JSON.stringify({ name: guideName.trim(), org: guideOrg.trim(), contact: guideContact.trim() })
    );
    const withTrack = track && attachTrack;
    const result = await submitRouteCheck({
      routeId: route.id,
      routeName: route.name.ru,
      guideName: guideName.trim(),
      guideOrg: guideOrg.trim(),
      guideContact: guideContact.trim(),
      walkedOn,
      verdict,
      note: note.trim(),
      consent: true,
      ...(withTrack
        ? { track: trackForUpload(track.points), trackKm: Number(track.km.toFixed(2)), nearShare: track.nearShare }
        : {})
    });
    if (result === 'ok') {
      setState('sent');
      return;
    }
    setState('idle');
    setError(result === 'offline' ? tx.errOffline : result === 'rate_limited' ? tx.errRateLimited : tx.errGeneric);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="route-check-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[24px] sm:rounded-2xl bg-[#10151C] ring-1 ring-white/[0.1] p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] space-y-4">
        <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Compass className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 id="route-check-title" className="text-base font-semibold text-white">
                {tx.title}
              </h2>
              <div className="text-xs text-slate-400 mt-0.5">{route.name[lang]}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx.close}
            className="btn-tactile h-9 w-9 shrink-0 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {state === 'sent' ? (
          <div className="space-y-4">
            <div role="status" className="flex items-start gap-2.5 rounded-xl bg-emerald-500/10 ring-1 ring-emerald-400/30 px-3 py-3 text-sm text-emerald-100 leading-relaxed">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{tx.sent}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile w-full min-h-12 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-white font-semibold text-sm cursor-pointer"
            >
              {tx.close}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <p className="text-xs text-slate-300 leading-relaxed">{tx.intro}</p>

            <div>
              <label htmlFor="rc-name" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.nameLabel}
              </label>
              <input
                id="rc-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                value={guideName}
                onChange={(e) => setGuideName(e.target.value)}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
            <div>
              <label htmlFor="rc-org" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.orgLabel}
              </label>
              <input
                id="rc-org"
                type="text"
                maxLength={120}
                value={guideOrg}
                onChange={(e) => setGuideOrg(e.target.value)}
                placeholder={tx.orgPlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
            <div>
              <label htmlFor="rc-contact" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.contactLabel}
              </label>
              <input
                id="rc-contact"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={guideContact}
                onChange={(e) => setGuideContact(e.target.value)}
                placeholder={tx.contactPlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
            <div>
              <label htmlFor="rc-date" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.dateLabel}
              </label>
              <input
                id="rc-date"
                type="date"
                required
                max={today}
                value={walkedOn}
                onChange={(e) => setWalkedOn(e.target.value)}
                className="field-input w-full min-h-11 px-3"
              />
            </div>

            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium text-slate-300 mb-1">{tx.verdictLabel}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['matches', 'differs'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={verdict === v}
                    onClick={() => setVerdict(v)}
                    className={`btn-tactile min-h-11 rounded-xl ring-1 ring-inset px-3 text-xs font-medium cursor-pointer ${
                      verdict === v
                        ? v === 'matches'
                          ? 'ring-emerald-400/50 bg-emerald-500/12 text-white'
                          : 'ring-amber-400/50 bg-amber-500/12 text-white'
                        : 'ring-white/[0.07] bg-[#090D12] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {v === 'matches' ? tx.verdictMatches : tx.verdictDiffers}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="rc-note" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.noteLabel}
              </label>
              <textarea
                id="rc-note"
                rows={3}
                maxLength={600}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tx.notePlaceholder}
                className="field-input w-full p-3"
              />
            </div>

            <div className="surface-inset p-3 space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">{tx.trackTitle}</div>
              {track ? (
                <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachTrack}
                    onChange={(e) => setAttachTrack(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-500"
                  />
                  <span>
                    {tx.trackAttach(
                      track.points.length,
                      track.km.toFixed(1),
                      track.nearShare === null ? null : Math.round(track.nearShare * 100)
                    )}
                  </span>
                </label>
              ) : (
                <p className="text-xs text-slate-400 leading-relaxed">{tx.trackNone(recordBtnLabel, mapTabLabel)}</p>
              )}
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-500"
              />
              <span>{tx.consent}</span>
            </label>

            {error && (
              <div role="alert" className="rounded-xl bg-[#FF3B30]/15 ring-1 ring-[#FF3B30]/40 px-3 py-2 text-xs font-medium text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSend}
              className="btn-tactile w-full min-h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {state === 'sending' ? tx.sending : tx.submit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
