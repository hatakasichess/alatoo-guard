import type { MountainRoute } from '../data/routes';
import type { Language } from './geo';

/**
 * Altitude sickness advice for high routes. Thresholds follow common mountain-medicine guidance
 * (symptoms are common above ~2500 m; on multi-day trips above 3000 m raise the sleeping
 * altitude by no more than ~500 m a day).
 */
export const ALTITUDE_NOTE_FROM_M = 3000;
const MULTI_DAY_HOURS = 20;

export function altitudeAdvice(
  route: Pick<MountainRoute, 'maxElevationM' | 'estimatedHours'>
): { multiDay: boolean } | null {
  if (route.maxElevationM < ALTITUDE_NOTE_FROM_M) return null;
  return { multiDay: route.estimatedHours >= MULTI_DAY_HOURS };
}

export const ALTITUDE_TEXT: Record<
  Language,
  { title: string; signs: string; danger: string; dayTrip: string; multiDay: string }
> = {
  ky: {
    title: 'Тоо оорусу: 3000 м жогору',
    signs: 'Белгилери: баш оору, жүрөк айлануу, алсыздык, баш айлануу, начар уйку.',
    danger:
      'Коркунучтуу: эс-учу чаташса, тең салмагын сактай албаса, тынч турганда деми кысылса же жөтөлсө — дароо ылдый түшүңүз жана 112ге чалыңыз.',
    dayTrip: 'Белгилер күчөсө, жогору чыкпаңыз жана ылдый түшүңүз. Көп суу ичиңиз, шашпаңыз.',
    multiDay:
      'Көп күндүк жол: 3000 м жогору уктай турган бийиктикти күнүнө 300–500 м ашык көтөрбөңүз, ар 3–4 күндө эс алуу күнү.'
  },
  ru: {
    title: 'Горная болезнь: выше 3000 м',
    signs: 'Признаки: головная боль, тошнота, слабость, головокружение, плохой сон.',
    danger:
      'Опасно: спутанность сознания, шаткая походка, одышка в покое или кашель — немедленно спускайтесь и звоните 112.',
    dayTrip: 'Если признаки усиливаются — не поднимайтесь выше и спускайтесь. Пейте больше воды, не спешите.',
    multiDay:
      'Многодневный маршрут: выше 3000 м поднимайте высоту ночёвки не больше чем на 300–500 м в день, каждые 3–4 дня — день отдыха.'
  },
  en: {
    title: 'Altitude sickness: above 3000 m',
    signs: 'Signs: headache, nausea, weakness, dizziness, poor sleep.',
    danger:
      'Danger: confusion, unsteady walking, breathlessness at rest or a cough — descend at once and call 112.',
    dayTrip: 'If symptoms get worse, do not go higher — go down. Drink plenty, keep a steady pace.',
    multiDay:
      'Multi-day route: above 3000 m raise your sleeping altitude by no more than 300–500 m a day, with a rest day every 3–4 days.'
  }
};
