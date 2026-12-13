import { describe, expect, it } from 'vitest';
import { buildGearList } from './gear';

const ids = (list: ReturnType<typeof buildGearList>) => list.map((g) => g.id);

describe('gear checklist', () => {
  it('keeps a summer low day hike short', () => {
    const list = buildGearList(
      { maxElevationM: 1900, estimatedHours: 3, difficulty: 'easy', activityTypes: ['day_hike'] },
      { month: 6 }
    );
    expect(ids(list)).not.toContain('traction');
    expect(ids(list)).not.toContain('camp');
    expect(ids(list)).not.toContain('cold');
    expect(list.find((g) => g.id === 'water')?.text.ru).toBe('Вода: от 1 л');
  });

  it('adds microspikes in winter and cold gear above 3000 m', () => {
    const list = buildGearList(
      { maxElevationM: 3370, estimatedHours: 7.5, difficulty: 'hard' },
      { month: 11 }
    );
    expect(ids(list)).toEqual(expect.arrayContaining(['traction', 'cold', 'poles']));
  });

  it('sizes the sleeping bag from the night forecast on multi-day routes', () => {
    const list = buildGearList(
      { maxElevationM: 3600, estimatedHours: 20, difficulty: 'hard', activityTypes: ['multi_day'] },
      { month: 7, nightTempC: -7 }
    );
    expect(list.find((g) => g.id === 'camp')?.text.ru).toContain('до -15°C');
    expect(ids(list)).toEqual(expect.arrayContaining(['stove', 'altitude', 'traction']));
  });
});
