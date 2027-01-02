import { useState, type FormEvent } from 'react';
import { Crosshair, MapPin, ShieldCheck, X } from 'lucide-react';
import type { RescuePointType } from '../data/routes';
import type { TranslationDict } from '../i18n/translations';
import { isValidKyrgyzstanCoord } from '../utils/reports';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

const AUTHOR_STORAGE_KEY = 'alatoo_guard_author_name';
const CARRIER_CHIPS = ['O!', 'Beeline', 'Mega', '2G/SMS', '4G/LTE'];

const TYPE_STYLE: Record<RescuePointType, { dot: string; activeRing: string }> = {
  signal: { dot: '#38BDF8', activeRing: 'ring-sky-400/50 bg-sky-500/12 text-white' },
  shelter: { dot: '#22C55E', activeRing: 'ring-emerald-400/50 bg-emerald-500/12 text-white' },
  water: { dot: '#06B6D4', activeRing: 'ring-cyan-400/50 bg-cyan-500/12 text-white' },
  hazard: { dot: '#FF3B30', activeRing: 'ring-red-400/60 bg-[#FF3B30]/15 text-white' }
};

export interface ReportDraftPayload {
  type: RescuePointType;
  lat: number;
  lon: number;
  elevationM: number;
  title: string;
  note: string;
  operatorInfo: string;
  authorName: string;
}

interface ReportPointModalProps {
  t: TranslationDict['map'];
  initialCoords: { lat: number; lon: number; elevationM: number };
  initialDraft?: Partial<ReportDraftPayload>;
  /** null: there is no map to pick on. */
  onRequestPickOnMap: ((currentDraft: Partial<ReportDraftPayload>) => void) | null;
  onUseGps: (() => { lat: number; lon: number; elevationM: number } | null) | null;
  onSubmit: (draft: ReportDraftPayload) => Promise<void>;
  onClose: () => void;
}

export function ReportPointModal({
  t,
  initialCoords,
  initialDraft,
  onRequestPickOnMap,
  onUseGps,
  onSubmit,
  onClose
}: ReportPointModalProps) {
  useBodyScrollLock();
  const c = t.community;
  const [type, setType] = useState<RescuePointType>(initialDraft?.type ?? 'signal');
  const [lat, setLat] = useState<number>(initialCoords.lat);
  const [lon, setLon] = useState<number>(initialCoords.lon);
  const [elevationM, setElevationM] = useState<string>(String(initialCoords.elevationM));
  const [title, setTitle] = useState<string>(initialDraft?.title ?? '');
  const [note, setNote] = useState<string>(initialDraft?.note ?? '');
  const [operatorInfo, setOperatorInfo] = useState<string>(initialDraft?.operatorInfo ?? '');
  const [authorName, setAuthorName] = useState<string>(
    () => initialDraft?.authorName ?? (localStorage.getItem(AUTHOR_STORAGE_KEY) || '')
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleCarrierChip = (chip: string) => {
    const parts = operatorInfo
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.includes(chip);
    const next = exists ? parts.filter((p) => p !== chip) : [...parts, chip];
    setOperatorInfo(next.join(', '));
  };

  const handleUseGpsClick = () => {
    if (!onUseGps) return;
    const fix = onUseGps();
    if (fix) {
      setLat(fix.lat);
      setLon(fix.lon);
      setElevationM(String(fix.elevationM));
      setError(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidKyrgyzstanCoord(lat, lon)) {
      setError(c.invalidCoordsError);
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) return;

    setError(null);
    setSubmitting(true);
    try {
      const cleanAuthor = authorName.trim();
      if (cleanAuthor) {
        localStorage.setItem(AUTHOR_STORAGE_KEY, cleanAuthor);
      }
      const parsedElev = Number(elevationM);
      await onSubmit({
        type,
        lat,
        lon,
        elevationM: Number.isFinite(parsedElev)
          ? Math.max(0, Math.min(7500, Math.round(parsedElev)))
          : 0,
        title: cleanTitle,
        note: note.trim(),
        operatorInfo: type === 'signal' ? operatorInfo.trim() : '',
        authorName: cleanAuthor
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[24px] sm:rounded-2xl bg-surface ring-1 ring-white/[0.1] p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] space-y-4">
        <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 id="report-modal-title" className="text-base font-semibold text-white">
              {c.modalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.cancelPick}
            className="btn-tactile h-9 w-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="border-l-2 border-sky-400/70 pl-3 py-0.5 flex items-start gap-2 text-sm text-slate-300 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>{c.modalSafetyNote}</span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {/* Type selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-300">{c.typeLabel}</div>
            <div className="grid grid-cols-2 gap-2">
              {(['signal', 'shelter', 'water', 'hazard'] as RescuePointType[]).map((item) => {
                const active = type === item;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setType(item)}
                    className={`btn-tactile min-h-11 rounded-xl ring-1 ring-inset px-3 text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      active
                        ? TYPE_STYLE[item].activeRing
                        : 'ring-white/[0.07] bg-inset text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: TYPE_STYLE[item].dot }}
                    />
                    <span>{t.layers[item]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coordinates + Map Picker */}
          <div className="surface-inset p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-slate-400">{c.coordsLabel}</div>
                <div className="font-mono tabular-nums text-xs font-semibold text-emerald-300 mt-0.5">
                  {lat.toFixed(5)}, {lon.toFixed(5)}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {onUseGps && (
                  <button
                    type="button"
                    onClick={handleUseGpsClick}
                    className="btn-tactile min-h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] px-2.5 text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{c.useMyGpsBtn}</span>
                  </button>
                )}
                {onRequestPickOnMap && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestPickOnMap({
                        type,
                        elevationM: Number(elevationM) || initialCoords.elevationM,
                        title,
                        note,
                        operatorInfo,
                        authorName
                      })
                    }
                    className="btn-tactile min-h-9 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 ring-1 ring-inset ring-sky-400/35 px-2.5 text-xs font-medium text-sky-200 flex items-center gap-1 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-sky-400" />
                    <span>{c.pickOnMapBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="report-title-input" className="block text-xs font-medium text-slate-300 mb-1">
              {c.titleLabel}
            </label>
            <input
              id="report-title-input"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={c.titlePlaceholders[type]}
              className="field-input w-full min-h-11 px-3"
            />
          </div>

          {/* Carrier chips (only for signal) */}
          {type === 'signal' && (
            <div className="space-y-2">
              <label htmlFor="report-operator-input" className="block text-xs font-medium text-slate-300">
                {c.operatorLabel}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CARRIER_CHIPS.map((chip) => {
                  const active = operatorInfo.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCarrierChip(chip)}
                      className={`btn-tactile rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 ring-sky-400/50 text-sky-200'
                          : 'bg-inset ring-white/[0.08] text-slate-400 hover:text-white'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <input
                id="report-operator-input"
                type="text"
                maxLength={80}
                value={operatorInfo}
                onChange={(e) => setOperatorInfo(e.target.value)}
                placeholder="O!, Beeline, 2G/SMS"
                className="field-input w-full min-h-11 px-3"
              />
            </div>
          )}

          {/* Elevation & Author */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="report-elev-input" className="block text-xs font-medium text-slate-300 mb-1">
                {c.elevationLabel}
              </label>
              <input
                id="report-elev-input"
                type="number"
                min={0}
                max={7500}
                value={elevationM}
                onChange={(e) => setElevationM(e.target.value)}
                className="field-input tabular-nums w-full min-h-11 px-3"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="report-author-input" className="block text-xs font-medium text-slate-300 mb-1">
                {c.authorLabel}
              </label>
              <input
                id="report-author-input"
                type="text"
                maxLength={80}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder={c.authorPlaceholder}
                className="field-input w-full min-h-11 px-3"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label htmlFor="report-note-input" className="block text-xs font-medium text-slate-300 mb-1">
              {c.noteLabel}
            </label>
            <textarea
              id="report-note-input"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={c.notePlaceholder}
              className="field-input w-full p-3"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-[#FF3B30]/15 ring-1 ring-[#FF3B30]/40 px-3 py-2 text-xs font-medium text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || title.trim().length < 2}
            className="btn-tactile w-full min-h-12 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            {submitting ? c.submittingBtn : c.submitBtn}
          </button>
        </form>
      </div>
    </div>
  );
}
