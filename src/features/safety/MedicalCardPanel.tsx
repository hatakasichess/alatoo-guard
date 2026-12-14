import { useState } from 'react';
import { Check, HeartPulse, Pencil, Trash2 } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';
import {
  BLOOD_TYPES,
  bloodTypeLabel,
  EMPTY_MEDICAL_CARD,
  MEDICAL_TEXT_MAX,
  isMedicalCardEmpty,
  loadMedicalCard,
  saveMedicalCard,
  type BloodType,
  type MedicalCard
} from '../../utils/medicalCard';

function MedicalRows({ card, t, lang, dark }: { card: MedicalCard; t: TranslationDict['medical']; lang: Language; dark?: boolean }) {
  const rows: Array<[string, string]> = [];
  if (card.bloodType) rows.push([t.bloodType, bloodTypeLabel(card.bloodType, lang)]);
  if (card.allergies) rows.push([t.allergies, card.allergies]);
  if (card.medications) rows.push([t.medications, card.medications]);
  if (card.conditions) rows.push([t.conditions, card.conditions]);
  return (
    <dl className="space-y-1.5">
      {rows.map(([label, value]) => (
        <div key={label} className="text-sm leading-snug">
          <dt className={`text-[11px] ${dark ? 'text-zinc-400' : 'text-slate-400'}`}>{label}</dt>
          <dd className="font-semibold text-white break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Editor on the timer tab: filled in before the hike, stored only on this device. */
export function MedicalCardPanel({ t, lang }: { t: TranslationDict['medical']; lang: Language }) {
  const [card, setCard] = useState<MedicalCard>(() => loadMedicalCard());
  const [draft, setDraft] = useState<MedicalCard>(card);
  const [editing, setEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const empty = isMedicalCardEmpty(card);

  const startEdit = () => {
    setDraft(card);
    setEditing(true);
    setJustSaved(false);
  };
  const handleSave = () => {
    setCard(saveMedicalCard(draft));
    setEditing(false);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2500);
  };
  const handleClear = () => {
    setCard(saveMedicalCard(EMPTY_MEDICAL_CARD));
    setDraft(EMPTY_MEDICAL_CARD);
    setEditing(false);
  };

  const textField = (key: 'allergies' | 'medications' | 'conditions', placeholder: string) => (
    <div>
      <label htmlFor={`medical-${key}`} className="block text-xs font-medium text-slate-300 mb-1.5">
        {t[key]}
      </label>
      <input
        id={`medical-${key}`}
        type="text"
        value={draft[key]}
        maxLength={MEDICAL_TEXT_MAX}
        placeholder={placeholder}
        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
        className="field-input w-full min-h-11 px-3"
      />
    </div>
  );

  return (
    <section aria-labelledby="medical-card-title" className="surface-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <HeartPulse className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 id="medical-card-title" className="text-sm font-semibold text-white">
              {t.title}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{t.hint}</p>
          </div>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startEdit}
            className="btn-tactile hover-surface shrink-0 min-h-10 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 px-3 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>{empty ? t.fill : t.edit}</span>
          </button>
        )}
      </div>

      {!editing && !empty && <MedicalRows card={card} t={t} lang={lang} />}
      {!editing && justSaved && (
        <p role="status" className="text-xs text-emerald-300 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" />
          {t.saved}
        </p>
      )}

      {editing && (
        <div className="space-y-3">
          <div>
            <label htmlFor="medical-blood" className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.bloodType}
            </label>
            <select
              id="medical-blood"
              value={draft.bloodType}
              onChange={(e) => setDraft((d) => ({ ...d, bloodType: e.target.value as BloodType | '' }))}
              className="field-input w-full min-h-11 px-3"
            >
              <option value="">{t.bloodUnknown}</option>
              {BLOOD_TYPES.map((code) => (
                <option key={code} value={code}>
                  {bloodTypeLabel(code, lang)}
                </option>
              ))}
            </select>
          </div>
          {textField('allergies', t.allergiesPlaceholder)}
          {textField('medications', t.medicationsPlaceholder)}
          {textField('conditions', t.conditionsPlaceholder)}
          <p className="text-[11px] text-slate-400 leading-relaxed">{t.smsNote}</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="btn-tactile min-h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{t.save}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10 text-sm font-medium text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t.clear}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Read-only block on the SOS screen, for rescuers and the 112 operator. Hidden when empty. */
export function MedicalCardSos({ card, t, lang }: { card: MedicalCard; t: TranslationDict['medical']; lang: Language }) {
  if (isMedicalCardEmpty(card)) return null;
  return (
    <section
      aria-labelledby="sos-medical-title"
      className="rounded-2xl border border-rose-500/40 bg-zinc-950 p-4 space-y-2.5"
    >
      <h2 id="sos-medical-title" className="flex items-center gap-2 text-sm font-semibold text-rose-300">
        <HeartPulse className="w-4 h-4" />
        {t.title}
      </h2>
      <MedicalRows card={card} t={t} lang={lang} dark />
    </section>
  );
}
