import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, MapPinPlus, X } from 'lucide-react';
import { db } from '../../db/database';
import { submitRouteProposal } from '../../services/routeChecks';
import { recordSubmission } from '../../services/mySubmissions';
import { compareTrackToRoute, trackForUpload } from '../../utils/routeCheck';
import { bishkekDay } from '../../services/dailyPing';
import type { Language } from '../../utils/geo';
import { ROUTE_CHECK_TEXT } from './routeCheckText';
import { ROUTE_PROPOSAL_TEXT } from './routeProposalText';
import { loadGuideProfile, saveGuideProfile } from './guideProfile';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

const MIN_TRACK_POINTS = 20;
const DIFFICULTIES = ['easy', 'moderate', 'hard'] as const;

interface Props {
  lang: Language;
  difficultyLabels: Record<(typeof DIFFICULTIES)[number], string>;
  recordBtnLabel: string;
  mapTabLabel: string;
  onClose: () => void;
}

interface TrackInfo {
  points: Array<{ lat: number; lon: number; alt: number | null }>;
  km: number;
}

/** A guide suggests a route that is not in the app; the recorded track becomes its line. */
export function RouteProposalModal({ lang, difficultyLabels, recordBtnLabel, mapTabLabel, onClose }: Props) {
  useBodyScrollLock();
  const tx = ROUTE_PROPOSAL_TEXT[lang];
  const common = ROUTE_CHECK_TEXT[lang];
  const today = bishkekDay(Date.now());
  const [profile] = useState(loadGuideProfile);
  const [routeName, setRouteName] = useState('');
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number] | null>(null);
  const [description, setDescription] = useState('');
  const [guideName, setGuideName] = useState(profile.name);
  const [guideOrg, setGuideOrg] = useState(profile.org);
  const [guideContact, setGuideContact] = useState(profile.contact);
  const [walkedOn, setWalkedOn] = useState(today);
  const [consent, setConsent] = useState(false);
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const crumbs = await db.breadcrumbs.orderBy('timestamp').toArray();
      if (crumbs.length < MIN_TRACK_POINTS) return;
      const points = crumbs.map((b) => ({ lat: b.lat, lon: b.lon, alt: b.alt }));
      const { km } = compareTrackToRoute(points, []);
      if (alive) setTrack({ points, km });
    })();
    return () => {
      alive = false;
    };
  }, []);

  const canSend =
    routeName.trim().length >= 3 &&
    difficulty !== null &&
    guideName.trim().length >= 2 &&
    guideContact.trim().length >= 3 &&
    track !== null &&
    consent &&
    state === 'idle';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend || !track || !difficulty) return;
    setError(null);
    setState('sending');
    saveGuideProfile({ name: guideName, org: guideOrg, contact: guideContact });
    const { result, id } = await submitRouteProposal({
      routeName: routeName.trim(),
      lang,
      difficulty,
      description: description.trim(),
      guideName: guideName.trim(),
      guideOrg: guideOrg.trim(),
      guideContact: guideContact.trim(),
      walkedOn,
      consent: true,
      track: trackForUpload(track.points),
      trackKm: Number(track.km.toFixed(2))
    });
    if (result === 'ok') {
      const name = routeName.trim();
      if (id) recordSubmission({ id, kind: 'proposal', name: { ky: name, ru: name, en: name }, hasTrack: true });
      setState('sent');
      return;
    }
    setState('idle');
    setError(
      result === 'offline' ? common.errOffline : result === 'rate_limited' ? common.errRateLimited : common.errGeneric
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="route-proposal-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[24px] sm:rounded-2xl bg-[#10151C] ring-1 ring-white/[0.1] p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] space-y-4">
        <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPinPlus className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <h2 id="route-proposal-title" className="text-base font-semibold text-white">
              {tx.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={common.close}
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
              {common.close}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <p className="text-xs text-slate-300 leading-relaxed">{tx.intro}</p>

            <div className="surface-inset p-3 space-y-1.5">
              <div className="text-xs font-medium text-slate-400">{tx.trackTitle}</div>
              <p className={`text-xs leading-relaxed ${track ? 'text-emerald-200' : 'text-amber-200'}`}>
                {track ? tx.trackReady(track.points.length, track.km.toFixed(1)) : tx.trackNone(recordBtnLabel, mapTabLabel)}
              </p>
            </div>

            <div>
              <label htmlFor="rp-route-name" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.routeNameLabel}
              </label>
              <input
                id="rp-route-name"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                placeholder={tx.routeNamePlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>

            <fieldset>
              <legend className="text-xs font-medium text-slate-300 mb-1">{tx.difficultyLabel}</legend>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={difficulty === d}
                    onClick={() => setDifficulty(d)}
                    className={`btn-tactile min-h-11 rounded-xl ring-1 ring-inset px-2 text-xs font-medium cursor-pointer ${
                      difficulty === d
                        ? 'ring-emerald-400/50 bg-emerald-500/12 text-white'
                        : 'ring-white/[0.07] bg-[#090D12] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {difficultyLabels[d]}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="rp-description" className="block text-xs font-medium text-slate-300 mb-1">
                {tx.descriptionLabel}
              </label>
              <textarea
                id="rp-description"
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={tx.descriptionPlaceholder}
                className="field-input w-full p-3"
              />
            </div>

            <div>
              <label htmlFor="rp-name" className="block text-xs font-medium text-slate-300 mb-1">
                {common.nameLabel}
              </label>
              <input
                id="rp-name"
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
              <label htmlFor="rp-org" className="block text-xs font-medium text-slate-300 mb-1">
                {common.orgLabel}
              </label>
              <input
                id="rp-org"
                type="text"
                maxLength={120}
                value={guideOrg}
                onChange={(e) => setGuideOrg(e.target.value)}
                placeholder={common.orgPlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
            <div>
              <label htmlFor="rp-contact" className="block text-xs font-medium text-slate-300 mb-1">
                {common.contactLabel}
              </label>
              <input
                id="rp-contact"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={guideContact}
                onChange={(e) => setGuideContact(e.target.value)}
                placeholder={common.contactPlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
            <div>
              <label htmlFor="rp-date" className="block text-xs font-medium text-slate-300 mb-1">
                {common.dateLabel}
              </label>
              <input
                id="rp-date"
                type="date"
                required
                max={today}
                value={walkedOn}
                onChange={(e) => setWalkedOn(e.target.value)}
                className="field-input w-full min-h-11 px-3"
              />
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
              {state === 'sending' ? common.sending : tx.submit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
