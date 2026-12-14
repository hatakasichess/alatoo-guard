/**
 * Medical card: blood type, allergies, medicines and conditions the hiker fills in before the
 * trip. Stored only on this device (localStorage); shown on the SOS screen so rescuers or a
 * 112 operator can read it, and a short ASCII tag goes into the SOS SMS.
 */

export const BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

const RU_GROUP: Record<string, string> = { O: '0 (I)', A: 'A (II)', B: 'B (III)', AB: 'AB (IV)' };

/** "B+" → "B (III) Rh+" in Russian/Kyrgyz notation, kept as "B+" in English. */
export function bloodTypeLabel(code: BloodType, lang: 'ru' | 'ky' | 'en'): string {
  if (lang === 'en') return code;
  const group = code.slice(0, -1);
  return `${RU_GROUP[group] ?? group} Rh${code.endsWith('+') ? '+' : '−'}`;
}

export interface MedicalCard {
  bloodType: BloodType | '';
  allergies: string;
  medications: string;
  conditions: string;
}

export const MEDICAL_CARD_KEY = 'alatoo_guard_medical_card_v1';
export const MEDICAL_TEXT_MAX = 160;

export const EMPTY_MEDICAL_CARD: MedicalCard = {
  bloodType: '',
  allergies: '',
  medications: '',
  conditions: ''
};

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MEDICAL_TEXT_MAX) : '';
}

export function normalizeMedicalCard(raw: unknown): MedicalCard {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_MEDICAL_CARD };
  const r = raw as Record<string, unknown>;
  const blood = BLOOD_TYPES.includes(r.bloodType as BloodType) ? (r.bloodType as BloodType) : '';
  return {
    bloodType: blood,
    allergies: cleanText(r.allergies),
    medications: cleanText(r.medications),
    conditions: cleanText(r.conditions)
  };
}

export function isMedicalCardEmpty(card: MedicalCard): boolean {
  return !card.bloodType && !card.allergies && !card.medications && !card.conditions;
}

export function loadMedicalCard(storage: Pick<Storage, 'getItem'> = localStorage): MedicalCard {
  try {
    const raw = storage.getItem(MEDICAL_CARD_KEY);
    return raw ? normalizeMedicalCard(JSON.parse(raw)) : { ...EMPTY_MEDICAL_CARD };
  } catch {
    return { ...EMPTY_MEDICAL_CARD };
  }
}

export function saveMedicalCard(
  card: MedicalCard,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage
): MedicalCard {
  const clean = normalizeMedicalCard(card);
  if (isMedicalCardEmpty(clean)) storage.removeItem(MEDICAL_CARD_KEY);
  else storage.setItem(MEDICAL_CARD_KEY, JSON.stringify(clean));
  return clean;
}

/**
 * Short ASCII tag for the SOS SMS (the SMS must stay one GSM-7 segment, so free text in
 * Cyrillic cannot go in): blood type plus flags that there are allergies / regular medicines.
 * Example: "MED:B+/ALLERGY/RX". Empty string when the card has nothing to say.
 */
export function medicalSmsTag(card: MedicalCard): string {
  const parts: string[] = [];
  if (card.bloodType) parts.push(card.bloodType);
  if (card.allergies) parts.push('ALLERGY');
  if (card.medications) parts.push('RX');
  return parts.length ? `MED:${parts.join('/')}` : '';
}
