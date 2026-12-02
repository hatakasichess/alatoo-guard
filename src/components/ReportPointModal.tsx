import { useState, type FormEvent } from 'react';
import { Crosshair, MapPin, ShieldCheck, X } from 'lucide-react';
import type { RescuePointType } from '../data/routes';
import type { TranslationDict } from '../i18n/translations';
import { isValidKyrgyzstanCoord } from '../utils/reports';

const AUTHOR_STORAGE_KEY = 'alatoo_guard_author_name';
const CARRIER_CHIPS = ['O!', 'Beeline', 'Mega', '2G/SMS', '4G/LTE'];

const TYPE_STYLE: Record<RescuePointType, { dot: string; activeBorder: string }> = {
  signal: { dot: '#38BDF8', activeBorder: 'border-sky-400 bg-sky-500/15 text-white' },
  shelter: { dot: '#22C55E', activeBorder: 'border-emerald-400 bg-emerald-500/15 text-white' },
  water: { dot: '#06B6D4', activeBorder: 'border-cyan-400 bg-cyan-500/15 text-white' },
  hazard: { dot: '#FF3B30', activeBorder: 'border-red-500 bg-red-500/20 text-white' }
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
  onRequestPickOnMap: (currentDraft: Partial<ReportDraftPayload>) => void;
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-700 bg-[#131A22] p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-base font-black text-white">{c.modalTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.cancelPick}
            className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-2.5 flex items-start gap-2 text-[11px] text-sky-200 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>{c.modalSafetyNote}</span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {/* Type selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-300">{c.typeLabel}</div>
            <div className="grid grid-cols-2 gap-2">
              {(['signal', 'shelter', 'water', 'hazard'] as RescuePointType[]).map((item) => {
                const active = type === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setType(item)}
                    className={`min-h-11 rounded-xl border px-3 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                      active
                        ? TYPE_STYLE[item].activeBorder
                        : 'border-slate-800 bg-[#0B0F14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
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
          <div className="rounded-xl bg-[#0B0F14] border border-slate-800 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-slate-400">{c.coordsLabel}</div>
                <div className="font-mono text-xs font-bold text-emerald-300">
                  {lat.toFixed(5)}, {lon.toFixed(5)}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {onUseGps && (
                  <button
                    type="button"
                    onClick={handleUseGpsClick}
                    className="min-h-9 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 text-[11px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
                    {c.useMyGpsBtn}
                  </button>
                )}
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
                  className="min-h-9 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 px-2.5 text-[11px] font-bold text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-400" />
                  {c.pickOnMapBtn}
                </button>
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">{c.titleLabel}</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={c.titlePlaceholders[type]}
              className="w-full min-h-11 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Carrier chips (only for signal) */}
          {type === 'signal' && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-300">{c.operatorLabel}</label>
              <div className="flex flex-wrap gap-1.5">
                {CARRIER_CHIPS.map((chip) => {
                  const active = operatorInfo.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleCarrierChip(chip)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-[#0B0F14] border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={80}
                value={operatorInfo}
                onChange={(e) => setOperatorInfo(e.target.value)}
                placeholder="O!, Beeline, 2G/SMS"
                className="w-full min-h-10 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {/* Elevation & Author */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {c.elevationLabel}
              </label>
              <input
                type="number"
                min={0}
                max={7500}
                value={elevationM}
                onChange={(e) => setElevationM(e.target.value)}
                className="w-full min-h-10 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">{c.authorLabel}</label>
              <input
                type="text"
                maxLength={80}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder={c.authorPlaceholder}
                className="w-full min-h-10 rounded-xl bg-[#0B0F14] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">{c.noteLabel}</label>
            <textarea
              rows={2}
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={c.notePlaceholder}
              className="w-full rounded-xl bg-[#0B0F14] border border-slate-700 p-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs font-bold text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || title.trim().length < 2}
            className="w-full min-h-12 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-sm cursor-pointer"
          >
            {submitting ? c.submittingBtn : c.submitBtn}
          </button>
        </form>
      </div>
    </div>
  );
}
