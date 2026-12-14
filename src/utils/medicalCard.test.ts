import { describe, expect, it } from 'vitest';
import { buildSosSmsBody } from './geo';
import {
  EMPTY_MEDICAL_CARD,
  MEDICAL_CARD_KEY,
  bloodTypeLabel,
  isMedicalCardEmpty,
  loadMedicalCard,
  medicalSmsTag,
  normalizeMedicalCard,
  saveMedicalCard
} from './medicalCard';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map
  };
}

describe('medical card', () => {
  it('keeps only known blood types and trims long or messy text', () => {
    const card = normalizeMedicalCard({
      bloodType: 'C+',
      allergies: '  пенициллин,\n  орехи ',
      medications: 'x'.repeat(500),
      conditions: 42
    });
    expect(card.bloodType).toBe('');
    expect(card.allergies).toBe('пенициллин, орехи');
    expect(card.medications).toHaveLength(160);
    expect(card.conditions).toBe('');
  });

  it('saves to storage, reads back, and removes the entry when cleared', () => {
    const storage = memoryStorage();
    saveMedicalCard({ ...EMPTY_MEDICAL_CARD, bloodType: 'AB-', allergies: 'пчёлы' }, storage);
    expect(loadMedicalCard(storage)).toEqual({ bloodType: 'AB-', allergies: 'пчёлы', medications: '', conditions: '' });
    saveMedicalCard(EMPTY_MEDICAL_CARD, storage);
    expect(storage.map.has(MEDICAL_CARD_KEY)).toBe(false);
    expect(isMedicalCardEmpty(loadMedicalCard(storage))).toBe(true);
  });

  it('survives broken saved data', () => {
    const storage = memoryStorage();
    storage.setItem(MEDICAL_CARD_KEY, '{not json');
    expect(loadMedicalCard(storage)).toEqual(EMPTY_MEDICAL_CARD);
  });

  it('builds a short ASCII tag without the free text', () => {
    expect(medicalSmsTag(EMPTY_MEDICAL_CARD)).toBe('');
    expect(medicalSmsTag({ bloodType: 'B+', allergies: 'пенициллин', medications: 'инсулин', conditions: 'диабет' })).toBe(
      'MED:B+/ALLERGY/RX'
    );
    expect(medicalSmsTag({ ...EMPTY_MEDICAL_CARD, conditions: 'астма' })).toBe('');
  });

  it('labels blood types in the local notation', () => {
    expect(bloodTypeLabel('O+', 'ru')).toBe('0 (I) Rh+');
    expect(bloodTypeLabel('AB-', 'ky')).toBe('AB (IV) Rh−');
    expect(bloodTypeLabel('B-', 'en')).toBe('B-');
  });

  it('puts the tag in the SOS SMS and still fits one 160-character segment', () => {
    const tag = medicalSmsTag({ bloodType: 'AB+', allergies: 'a', medications: 'b', conditions: '' });
    const body = buildSosSmsBody({
      lat: 42.53391,
      lon: 74.53082,
      altitudeM: 3386,
      batteryPct: 14,
      routeCode: 'ALA-RATSEK-LONG',
      issueCode: 'ALTITUDE',
      medicalTag: tag
    });
    expect(body).toContain('MED:AB+/ALLERGY/RX');
    expect(body).toContain('https://maps.google.com/?q=42.53391,74.53082');
    expect(body.length).toBeLessThanOrEqual(160);

    const noFix = buildSosSmsBody({ lat: 42.5, lon: 74.5, routeCode: 'ALA-AKSAI', issueCode: 'INJURY', noFix: true, medicalTag: tag });
    expect(noFix).toContain('MED:AB+/ALLERGY/RX');
    expect(noFix).toContain('START:42.50000,74.50000');
  });

  it('drops the medical tag before the map link when the SMS would be too long', () => {
    const body = buildSosSmsBody({
      lat: 42.53391,
      lon: 74.53082,
      altitudeM: 3386,
      batteryPct: 14,
      routeCode: 'R'.repeat(14),
      issueCode: 'I'.repeat(12),
      medicalTag: 'MED:' + 'X'.repeat(40)
    });
    expect(body.length).toBeLessThanOrEqual(160);
    expect(body).toContain('https://maps.google.com/?q=42.53391,74.53082');
  });
});
